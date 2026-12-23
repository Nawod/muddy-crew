import * as THREE from 'three';
import { N, DX, SIZE, TILE, NT, H_SCALE, L_SCALE, COARSE, decDepth } from '../shared/config.js';
const W2 = N / 2, WT = TILE / 2, CH = 64, NC = N / CH; // draw chunks: 64 cells = 32 m
export const uni = { uGround: { value: null }, uWater: { value: null }, uWet: { value: 0 }, uTime: { value: 0 }, uSky: { value: new THREE.Color(0.6, 0.7, 0.8) }, uSun: { value: new THREE.Vector3(0.4, 0.7, 0.3) }, uSunC: { value: new THREE.Color(1, 0.95, 0.85) }, uMud: { value: 0 }, uNoise: { value: null }, uCam: { value: new THREE.Vector3() } };
export const SAMPLE = `
uniform sampler2D uGround; uniform sampler2D uWater; uniform float uWet; uniform float uTime;
float groundAt(vec2 xz){ return texture2D(uGround,(xz/${DX.toFixed(1)}+.5)/${N}.).r; }`;
import { TIER, ROOMY } from './settings.js';
const HASH = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
${TIER > 1 ? 'float fbm2(vec2 p){return vn(p)*.5+vn(p*2.1+7.)*.3+vn(p*4.3+3.)*.2;}' : 'uniform mediump sampler2D uNoise; float fbm2(vec2 p){return texture2D(uNoise,p/64.).r;}'}`, CHEAP = TIER ? '' : '#define CHEAP\n';

// the same soft noise the desktop works out for every pixel, baked once into a repeating picture
function noiseTex(S = 512, P = 64) {
  let s = 9; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, oct = [1, 2, 4].map(f => ({ n: P * f, g: Float32Array.from({ length: (P * f) ** 2 }, R) })), out = new Uint8Array(S * S * 4), e = f => f * f * (3 - 2 * f);
  const at = ({ n, g }, x, y) => { const u = x * n, v = y * n, i = u | 0, j = v | 0, a = e(u - i), b = e(v - j), G = (p, q) => g[(q % n) * n + p % n]; return (G(i, j) * (1 - a) + G(i + 1, j) * a) * (1 - b) + (G(i, j + 1) * (1 - a) + G(i + 1, j + 1) * a) * b; };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) out[(j * S + i) * 4] = 255 * (at(oct[0], i / S, j / S) * 0.5 + at(oct[1], i / S, j / S) * 0.3 + at(oct[2], i / S, j / S) * 0.2);
  const t = new THREE.DataTexture(out, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
function chunkGeo(seg) { // unit square with a skirt; y = 1 marks skirt vertices
  const p = [], ix = [], n = seg + 3; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = Math.min(seg, Math.max(0, i - 1)), b = Math.min(seg, Math.max(0, j - 1)); p.push(a / seg, i === 0 || j === 0 || i === n - 1 || j === n - 1 ? 1 : 0, b / seg); }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(ix);
  g.setAttribute('off', new THREE.InstancedBufferAttribute(new Float32Array(NC * NC * 2), 2).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0; return g;
}
const loadImg = src => new Promise((r, e) => { const i = new Image(); i.onload = () => r(i); i.onerror = e; i.src = src; });
async function arrayTex(list, srgb, size, alpha) {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d', { willReadFrequently: true }), out = new Uint8Array(size * size * 4 * list.length);
  for (let i = 0; i < list.length; i++) { x.drawImage(await loadImg(list[i]), 0, 0, size, size); const d = x.getImageData(0, 0, size, size).data; if (alpha) { x.drawImage(await loadImg(alpha[i]), 0, 0, size, size); const a = x.getImageData(0, 0, size, size).data; for (let k = 3; k < d.length; k += 4) d[k] = a[k - 3]; } out.set(d, i * size * size * 4); }
  const t = new THREE.DataArrayTexture(out, size, size, list.length); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = TIER ? 8 : 4; t.needsUpdate = true; return t;
}

export class Land {
  constructor(scene) {
    this.scene = scene; this.g = new Float32Array(N * N * 4); this.w = new Float32Array(W2 * W2 * 4); this.h0 = null; this.far = 1e9;
    this.goal = new Float32Array(W2 * W2); this.depth = new Float32Array(W2 * W2); this.wetT = new Uint8Array(NT * NT); this.busy = new Uint8Array(NT * NT); this.cMax = new Float32Array(NC * NC); this.cMin = new Float32Array(NC * NC);
    const tex = (d, s) => { const t = new THREE.DataTexture(d, s, s, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; return t; };
    uni.uGround.value = this.gt = tex(this.g, N); this.sentAll = false; this.gt.onUpdate = () => { this.sentAll = !!this.h0; }; // partial uploads only after one full upload
    uni.uWater.value = this.wt = tex(this.w, W2);
  }
  async load(low) {
    const T = ['leafy_grass', 'brown_mud_dry', 'brown_mud_rocks_01', 'rock_face_03', 'gravelly_sand'], u = (t, s) => `./tex/${t}_${s}.webp`, S = ROOMY ? 1024 : 512; if (TIER < 2) uni.uNoise.value = noiseTex();
    const [diff, nor] = await Promise.all([arrayTex(T.map(t => u(t, 'diff')), true, S, T.map(t => u(t, 'rough'))), arrayTex(T.map(t => u(t, 'nor')), false, low ? 512 : 1024)]); this.build(diff, nor, low);
  }
  build(diff, nor, low) {
    const m = new THREE.MeshStandardMaterial({ roughness: 1 }); m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uni, { uDiff: { value: diff }, uNor: { value: nor } });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec2 off; varying vec3 vW; ${SAMPLE}`).replace('#include <begin_vertex>', `vec2 cell=min(off+position.xz*${CH}.,vec2(${N - 1}.)); vec4 gd=texelFetch(uGround,ivec2(cell+.5),0); vec3 transformed=vec3(cell.x*${DX},gd.r-position.y*1.5,cell.y*${DX}); vW=transformed;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; ${SAMPLE} ${HASH} uniform mediump sampler2DArray uDiff; uniform mediump sampler2DArray uNor; vec3 gN; float gR; vec3 tN;
        ${CHEAP}
        vec4 lay(float l,vec2 uv,float far){
        vec4 a=texture(uDiff,vec3(uv,l)); vec4 b=texture(uDiff,vec3(uv*.23+.37,l)); return mix(a,b,far); }`)
        .replace('#include <map_fragment>', `
        vec2 uvG=(vW.xz/${DX.toFixed(1)}+.5)/${N}.; float e=1./${N}.; vec4 gd=texture2D(uGround,uvG);
        float hx=texture2D(uGround,uvG+vec2(e,0)).r-texture2D(uGround,uvG-vec2(e,0)).r, hz=texture2D(uGround,uvG+vec2(0,e)).r-texture2D(uGround,uvG-vec2(0,e)).r;
        gN=normalize(vec3(-hx,${(DX * 2).toFixed(1)},-hz)); float slope=1.-gN.y, dist=length(vW-cameraPosition), far=smoothstep(12.,70.,dist)*.75;
        float n1=fbm2(vW.xz*.13), n2=fbm2(vW.xz*.9+3.), macro=fbm2(vW.xz*.021+9.);
        float loose=smoothstep(.015,.07,gd.g+(n2-.5)*.03), cut=smoothstep(.35,.65,gd.a+(n2-.5)*.4), road=smoothstep(.25,.75,gd.b+(n2-.5)*.7), rock=max(smoothstep(.27,.42,slope+(n1-.5)*.16)*(1.-loose),smoothstep(1.25,1.7,gd.a));
        float bare=smoothstep(.56,.74,n1+slope*.9)*.75; vec2 uv=vW.xz*.42;
        vec2 ruv=abs(gN.x)>abs(gN.z)?vW.zy*.17:vW.xy*.17;
        #ifdef CHEAP
        vec2 gx=dFdx(uv), gy=dFdy(uv), rx=dFdx(vW.xz+vW.yy)*.12, ry=dFdy(vW.xz+vW.yy)*.12; vec4 cg=vec4(.3),cd=cg,cl=cg,cr=cg,ck=cg; float wd=max(bare,cut), wr=road*(1.-cut); // phones only look up the ground kinds that show
        if((1.-wd)*(1.-wr)*(1.-rock)*(1.-loose)>.01){cg=textureGrad(uDiff,vec3(uv,0.),gx,gy); if(far>.02)cg=mix(cg,textureGrad(uDiff,vec3(uv*.23+.37,0.),gx*.23,gy*.23),far);}
        if(wd*(1.-wr)*(1.-rock)*(1.-loose)>.01)cd=textureGrad(uDiff,vec3(uv*.8,1.),gx*.8,gy*.8); if(wr*(1.-rock)*(1.-loose)>.01)cr=textureGrad(uDiff,vec3(uv*.7,4.),gx*.7,gy*.7); if(loose>.01)cl=textureGrad(uDiff,vec3(uv*.7,2.),gx*.7,gy*.7);
        if(rock*(1.-loose)>.01){ck=textureGrad(uDiff,vec3(ruv,3.),rx,ry); if(far>.02)ck=mix(ck,textureGrad(uDiff,vec3(ruv*.23+.37,3.),rx*.23,ry*.23),far);}
        #else
        vec4 cg=lay(0.,uv,far), cd=lay(1.,uv*.8,far), cl=lay(2.,uv*.7,far), cr=lay(4.,uv*.7,far), ck=lay(3.,ruv,far);
        #endif
        
        cg.rgb*=mix(vec3(.36,.56,.22),vec3(.62,.70,.33),smoothstep(.3,.7,macro)); cd.rgb*=.72; cr.rgb*=.68; cl.rgb=mix(cl.rgb,cl.rgb*vec3(1.6,1.2,.88),.8); ck.rgb=mix(ck.rgb,vec3(dot(ck.rgb,vec3(.33))),.55)*vec3(.98,1.,1.);
        vec4 c=mix(cg,cd,max(bare,cut)); float layer=max(bare,cut)>.5?1.:0.;
        c=mix(c,cr,road*(1.-cut)); if(road*(1.-cut)>.5)layer=4.; c=mix(c,ck,rock); if(rock>.5)layer=3.; c=mix(c,cl,loose); if(loose>.5)layer=2.;
        vec3 dn=texture(uNor,vec3(layer==3.?ruv:uv*(layer==0.?1.:.75),layer)).xyz*2.-1.; tN=normalize(gN+vec3(dn.x,0.,-dn.y)*(.9-.6*far)*(layer==3.?1.3:1.));
        vec4 wt=texture2D(uWater,(vW.xz+.5)/${SIZE.toFixed(1)}); float under=wt.g>.005?wt.r-vW.y:-9., damp=max(smoothstep(-.35,.02,under),uWet*(.55+.45*n2)); float pud=uWet*smoothstep(.6,.72,n2*.5+n1*.35+.18*(1.-slope*8.))*step(slope,.03)*(1.-.6*(1.-max(max(cut,loose),road)));
        c.rgb*=mix(1.,.5,damp); c.rgb=mix(c.rgb,c.rgb*.55,pud); gR=mix(mix(.72,1.,c.a),.42,damp*.8); gR=mix(gR,.06,pud); tN=normalize(mix(tN,vec3(0,1,0),pud*.95)); diffuseColor.rgb*=c.rgb;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize((viewMatrix*vec4(tN,0.)).xyz); vec3 nonPerturbedNormal=normalize((viewMatrix*vec4(gN,0.)).xyz);').replace('#include <normal_fragment_maps>', '');
    };
    this.lods = [[64, 62], [32, 135], [16, 1e9]].map(([s, d]) => { const g = chunkGeo(s), k = new THREE.Mesh(g, m); k.frustumCulled = false; k.receiveShadow = true; this.scene.add(k); return { g, d: d * [0.38, 0.6, 1][TIER] }; });
    const wm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...uni, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) }, fog: true,
      vertexShader: `attribute vec2 off; varying vec3 vW; varying vec4 vF; #include <fog_pars_vertex>
        uniform sampler2D uWater; void main(){ vec2 c=min((off+position.xz*${CH}.)*.5,vec2(${W2 - 1}.)); vF=texelFetch(uWater,ivec2(c+.5),0); vec3 p=vec3(c.x,vF.r,c.y); vW=p; vec4 mvPosition=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mvPosition; #include <fog_vertex>
        }`.replace(/#include/g, '\n#include').replace(/<fog_pars_vertex>/, '<fog_pars_vertex>\n').replace(/<fog_vertex>/, '<fog_vertex>\n'),
      fragmentShader: `${CHEAP}varying vec3 vW; varying vec4 vF; ${SAMPLE} ${HASH} uniform vec3 uSky,uSun,uSunC; uniform float uMud;
        #include <fog_pars_fragment>
        float wv(vec2 p){
        #ifdef CHEAP
        return vn(p*2.2)*.5+vn(p*6.5)*.12;
        #endif
        return fbm2(p*1.9)*.55+.16*vn(p*6.5)+.05*vn(p*17.);} vec2 grad(vec2 p){float e=.07;return vec2(wv(p+vec2(e,0))-wv(p-vec2(e,0)),wv(p+vec2(0,e))-wv(p-vec2(0,e)))/(2.*e);}
        void main(){ float th=vW.y-groundAt(vW.xz); if(th<.006) discard; vec2 fl=vF.zw; float sp=length(fl), t=uTime*.6, a=fract(t), b=fract(t+.5); vec2 q=vW.xz;
          vec2 g=mix(grad(q-fl*a*1.6),grad(q-fl*b*1.6+11.),abs(1.-2.*a)); vec3 V=normalize(cameraPosition-vW); float dist=length(cameraPosition-vW);
          vec3 n=normalize(vec3(-g.x,1./(.05+.075*min(sp,2.5)),-g.y)); n=normalize(mix(n,vec3(0,1,0),smoothstep(30.,220.,dist)*.7)); float fr=.02+.98*pow(1.-max(dot(n,V),0.),5.);
          vec3 deep=mix(vec3(.085,.10,.07),vec3(.20,.125,.065),uMud), shal=mix(vec3(.20,.19,.12),vec3(.30,.20,.11),uMud); vec3 col=mix(shal,deep,smoothstep(0.,1.4,th))*(uSunC*.55+uSky*.55);
          vec3 R=reflect(-V,n); col=mix(col,uSky*(.55+.45*max(R.y,0.)),fr*.7); vec3 H=normalize(uSun+V); col+=uSunC*pow(max(dot(n,H),0.),260.)*1.6;
          float f1=mix(fbm2((q-fl*a*1.6)*2.6),fbm2((q-fl*b*1.6)*2.6+5.),abs(1.-2.*a)); float foam=smoothstep(.66,.95,f1+smoothstep(.8,2.6,sp)*.36+ (1.-smoothstep(.02,.16,th))*.12*step(.3,sp)); col=mix(col,vec3(.78,.74,.66)*(uSunC*.4+uSky*.6),foam*.6);
          float alpha=max(smoothstep(0.,mix(.75,.28,uMud),th)*.96+.12,foam*.8)*smoothstep(.006,.05,th); gl_FragColor=vec4(col,min(alpha,1.));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }` });
    const g = chunkGeo(32); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, 0); this.wg = g; this.wm = new THREE.Mesh(g, wm); this.wm.frustumCulled = false; this.wm.renderOrder = 2; this.scene.add(this.wm);
  }
  init(buf) { // the whole valley, blurry; terrain() sharpens it tile by tile as you get near
    const dv = new DataView(buf), S = N / COARSE + 1, g = this.g, H = new Float32Array(S * S), F = new Float32Array(S * S); this.h0 = true; this.got = new Uint8Array(NT * NT); this.fine = 0; for (let i = 0; i < S * S; i++) { H[i] = dv.getUint16(4 + i * 2, true) / H_SCALE; F[i] = (dv.getUint8(4 + S * S * 2 + i) & 127) / 127; }
    for (let j = 0; j < N; j++) { const v = j / COARSE, b = v | 0, fb = v - b; for (let k = 0; k < N; k++) { const u = k / COARSE, a = u | 0, fa = u - a, q = b * S + a, i = (j * N + k) * 4, L = A => (A[q] * (1 - fa) + A[q + 1] * fa) * (1 - fb) + (A[q + S] * (1 - fa) + A[q + S + 1] * fa) * fb; g[i] = L(H); g[i + 1] = 0; g[i + 2] = L(F); g[i + 3] = 0; } }
    this.cMax.fill(-1e9); this.cMin.fill(1e9); for (let i = 0; i < N * N; i++) { const c = (i >> 10 >> 6) * NC + ((i & 1023) >> 6), y = g[i * 4]; if (y > this.cMax[c]) this.cMax[c] = y; if (y < this.cMin[c]) this.cMin[c] = y; }
    this.goal.fill(0); this.depth.fill(0); for (let t = 0; t < NT * NT; t++) this.surface(t); this.gt.needsUpdate = this.wt.needsUpdate = true;
  }
  terrain(dv) { // the 4th channel: 0 untouched, 1 cut, 2 bare rock somebody has worked on
    const c = dv.getUint16(2, true), g = this.g, C = TILE * TILE; for (let q = 0, o = 4; q < c; q++, o += 4 + C * 4) { const t = dv.getUint16(o, true), k0 = (t % NT) * TILE, j0 = (t / NT | 0) * TILE, cc = (j0 >> 6) * NC + (k0 >> 6); if (!this.got[t]) { this.got[t] = 1; this.fine++; this.fresh = true; }
      for (let j = 0, e = 0; j < TILE; j++) { const r = (j0 + j) * N + k0; for (let k = 0; k < TILE; k++, e++) { const i = (r + k) * 4, y = dv.getUint16(o + 4 + e * 2, true) / H_SCALE, f = dv.getUint8(o + 4 + C * 3 + e); g[i] = y; const lo = dv.getUint8(o + 4 + C * 2 + e); g[i + 1] = lo === 255 ? 0 : lo / L_SCALE; g[i + 2] = (f & 127) / 127; g[i + 3] = lo === 255 ? 2 : f >> 7; if (y > this.cMax[cc]) this.cMax[cc] = y; if (y < this.cMin[cc]) this.cMin[cc] = y; } if (this.sentAll) this.gt.addUpdateRange(r * 4, TILE * 4); }
      this.busy[t] = 1; } this.gt.needsUpdate = true;
  }
  water(dv) { const c = dv.getUint16(2, true); for (let q = 0, o = 4; q < c; q++, o += 2 + WT * WT) { const t = dv.getUint16(o, true), k0 = (t % NT) * WT, j0 = (t / NT | 0) * WT; for (let j = 0, e = 0; j < WT; j++) for (let k = 0; k < WT; k++, e++) this.goal[(j0 + j) * W2 + k0 + k] = decDepth(dv.getUint8(o + 2 + e)); this.busy[t] = 1; } }
  surface(t) { // water surface per vertex; dry cells next to water get a height just under the ground so shorelines close
    const { depth: d, w, g } = this, k0 = (t % NT) * WT, j0 = (t / NT | 0) * WT, G = i => g[((i / W2 | 0) * 2 * N + (i % W2) * 2) * 4]; let any = 0;
    for (let j = j0; j < j0 + WT; j++) for (let k = k0; k < k0 + WT; k++) { const i = j * W2 + k, y = G(i); let s; if (d[i] > 0.012) { s = y + d[i]; any = 1; } else { let c = 0, m = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const jj = j + a, kk = k + b; if (jj < 0 || kk < 0 || jj >= W2 || kk >= W2) continue; const o = jj * W2 + kk; if (d[o] > 0.012) { m += G(o) + d[o]; c++; } } s = c ? Math.min(y - 0.03, m / c) : y - 0.4; } w[i * 4] = s; w[i * 4 + 1] = d[i]; }
    this.wetT[t] = any; if (any) for (let j = Math.max(1, j0); j < Math.min(W2 - 1, j0 + WT); j++) for (let k = Math.max(1, k0); k < Math.min(W2 - 1, k0 + WT); k++) { const i = j * W2 + k; if (d[i] <= 0.012) { w[i * 4 + 2] *= 0.9; w[i * 4 + 3] *= 0.9; continue; } const s = w[i * 4], S = (o) => d[o] > 0.012 ? w[o * 4] : s, gx = (S(i - 1) - S(i + 1)) / 2, gz = (S(i - W2) - S(i + W2)) / 2, m = Math.hypot(gx, gz) || 1e-6, v = Math.min(3, Math.sqrt(m) * Math.min(1, d[i] * 2) ** 0.6 * 9); w[i * 4 + 2] += (gx / m * v - w[i * 4 + 2]) * 0.2; w[i * 4 + 3] += (gz / m * v - w[i * 4 + 3]) * 0.2; }
  }
  tick() { // about 20 Hz (10 on phones): ease towards the server's water
    if (!TIER && (this.odd = !this.odd)) return; const ease = TIER ? 0.3 : 0.5; let up = 0; for (let t = 0; t < NT * NT; t++) { if (!this.busy[t]) continue; let mv = 0; const k0 = (t % NT) * WT, j0 = (t / NT | 0) * WT; for (let j = j0; j < j0 + WT; j++) for (let k = k0; k < k0 + WT; k++) { const i = j * W2 + k, e = this.goal[i] - this.depth[i]; if (e > 0.002 || e < -0.002) { this.depth[i] += e * ease; mv = 1; } else this.depth[i] = this.goal[i]; } this.surface(t); up = 1; if (!mv) this.busy[t] = 0; } if (up) this.wt.needsUpdate = true;
  }
  heightAt(x, z) { const u = Math.min(N - 1.01, Math.max(0, x / DX)), v = Math.min(N - 1.01, Math.max(0, z / DX)), k = u | 0, j = v | 0, a = u - k, b = v - j, i = (j * N + k) * 4, g = this.g; return (g[i] * (1 - a) + g[i + 4] * a) * (1 - b) + (g[i + N * 4] * (1 - a) + g[i + N * 4 + 4] * a) * b; }
  waterAt(x, z) { const i = Math.min(W2 - 1, Math.max(0, Math.round(z))) * W2 + Math.min(W2 - 1, Math.max(0, Math.round(x))); return { d: this.depth[i], y: this.w[i * 4], v: Math.hypot(this.w[i * 4 + 2], this.w[i * 4 + 3]) }; }
  cull(cam) {
    const M = (this._m ||= new THREE.Matrix4()).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), F = (this._f ||= new THREE.Frustum()).setFromProjectionMatrix(M), B = this._b ||= new THREE.Box3(), c = this.lods.map(() => 0); let wc = 0;
    for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) { const q = j * NC + i, s = CH * DX; B.min.set(i * s, this.cMin[q] - 1, j * s); B.max.set(i * s + s, this.cMax[q] + 3, j * s + s); if (!F.intersectsBox(B)) continue; const d = B.distanceToPoint(cam.position); if (d > this.far) continue; const l = this.lods.findIndex(o => d < o.d); this.lods[l].g.attributes.off.setXY(c[l]++, i * CH, j * CH);
      const t = j * 2 * NT + i * 2; if (this.wetT[t] || this.wetT[t + 1] || this.wetT[t + NT] || this.wetT[t + NT + 1]) this.wg.attributes.off.setXY(wc++, i * CH, j * CH); }
    this.lods.forEach((o, i) => { o.g.instanceCount = c[i]; o.g.attributes.off.needsUpdate = true; }); this.wg.instanceCount = wc; this.wg.attributes.off.needsUpdate = true;
  }
}
