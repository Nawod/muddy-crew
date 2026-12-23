import * as THREE from 'three';
import { treeGeo, leafMat, barkMat, tex } from './models.js'; import { uni, SAMPLE } from './land.js'; import { SIZE } from '../shared/config.js';
const farMat = k => { const m = new THREE.MeshStandardMaterial({ map: tex(k ? 'leaf_far.webp' : 'fir_far.webp'), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1, color: k ? 0xb9c795 : 0xa9bd98 }); m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); }; return m; };
export class Flora {
  constructor(scene, trees, low) {
    this.trees = trees.map(([id, x, y, z, s, k, yaw, up]) => ({ id, x, y, z, s, k, yaw, up })); this.by = new Map(this.trees.map(t => [t.id, t])); this.near = low ? 55 : 95; this.last = new THREE.Vector3(1e9, 0, 0); this.set = [];
    this.geo = [0, 1].map(treeGeo); this.mats = [0, 1].map(leafMat);
    for (const k of [0, 1]) { const { trunk, leaf, H } = this.geo[k], n = this.trees.filter(t => t.k === k).length + 1, mk = (g, m, sh) => { const i = new THREE.InstancedMesh(g, m, n); i.castShadow = sh; i.receiveShadow = !sh; i.frustumCulled = false; i.count = 0; scene.add(i); return i; };
      const w = k ? 6.4 : 6.2, fg = new THREE.BufferGeometry(), P = [], U = [], I = [], N = []; for (const a of [0, Math.PI / 2]) { const c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2, b = P.length / 3; P.push(-c, 0, -s, c, 0, s, c, H * 1.04, s, -c, H * 1.04, -s); U.push(0, 0, 1, 0, 1, 1, 0, 1); N.push(...Array(4).fill([0.2, 0.9, 0.2]).flat()); I.push(b, b + 1, b + 2, b, b + 2, b + 3); } fg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); fg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); fg.setIndex(I);
      this.set.push({ t: mk(trunk, barkMat(), true), l: mk(leaf, this.mats[k], true), f: mk(fg, farMat(k), false) }); }
    this.grass(scene, low);
  }
  grass(scene, low) {
    const n = low ? 5000 : 17000, R = 34, g = new THREE.InstancedBufferGeometry(), P = [], U = []; for (const a of [0, 2.1]) { const c = Math.cos(a) * 0.42, s = Math.sin(a) * 0.42; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { P.push((u - 0.5) * 2 * c, v * 0.42, (u - 0.5) * 2 * s); U.push(u, v); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) { o[i * 3] = Math.random() * 2 * R; o[i * 3 + 1] = Math.random() * 2 * R; o[i * 3 + 2] = Math.random(); } g.setAttribute('o', new THREE.InstancedBufferAttribute(o, 3)); g.instanceCount = n;
    const m = new THREE.MeshStandardMaterial({ map: tex('tuft.webp'), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9, color: 0xffffff }); m.onBeforeCompile = s => { Object.assign(s.uniforms, uni); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 o; uniform vec3 uCam; varying float vT; ${SAMPLE}`).replace('#include <begin_vertex>', `
      vec2 b=mod(o.xy-uCam.xz,${2 * R}.)-${R}.+uCam.xz; vec4 gd=texture2D(uGround,(b*2.+.5)/1024.); float sl=abs(groundAt(b+vec2(.5,0.))-gd.r)+abs(groundAt(b+vec2(0.,.5))-gd.r); vec4 w=texture2D(uWater,(b+.5)/512.);
      float pt=sin(b.x*.21)*sin(b.y*.17+1.3)+sin(b.x*.07+b.y*.05); float k=step(gd.g,.02)*step(gd.a,.25)*step(gd.b,.3)*step(sl,.42)*step(w.g,.02)*step(-.55,pt-o.z*.8+.3)*smoothstep(${R}.,${R - 9}.,length(b-uCam.xz)); k*=step(2.,b.x)*step(b.x,${SIZE - 2}.); float a=o.z*40.; vec3 p=position*vec3(1.1,1.,1.1)*(.45+o.z*.75)*k; p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz; p.x+=sin(uTime*2.+b.x+b.y*.7)*.05*uv.y*k; vT=o.z; vec3 transformed=vec3(b.x,gd.r-.03,b.y)+p;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vT; uniform float uWet;').replace('#include <color_fragment>', 'diffuseColor.rgb*=mix(vec3(.72,.95,.6),vec3(1.15,1.08,.8),vT)*(1.-.3*uWet);').replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); };
    const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.receiveShadow = true; scene.add(q);
  }
  fell(id) { const t = this.by.get(id); if (t) { t.up = 0; this.last.x = 1e9; } }
  update(cam) {
    if (cam.distanceTo(this.last) < 5) return; this.last.copy(cam); const c = [[0, 0], [0, 0]], m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (const t of this.trees) { if (!t.up) continue; const n = Math.hypot(t.x - cam.x, t.z - cam.z) < this.near, S = this.set[t.k]; m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(Y, t.yaw), s.setScalar(t.s)); if (n) { S.t.setMatrixAt(c[t.k][0], m); S.l.setMatrixAt(c[t.k][0]++, m); } else S.f.setMatrixAt(c[t.k][1]++, m); }
    this.set.forEach((S, k) => { S.t.count = S.l.count = c[k][0]; S.f.count = c[k][1]; for (const i of [S.t, S.l, S.f]) i.instanceMatrix.needsUpdate = true; });
  }
  log(d) { // a felled tree or a cut log, in the physics body's frame (Y along the trunk)
    const g = new THREE.Group(); if (d.tree >= 0) { const { trunk, leaf } = this.geo[d.tree]; for (const [a, m] of [[trunk, barkMat()], [leaf, this.mats[d.tree]]]) { const o = new THREE.Mesh(a, m); o.scale.setScalar(d.s); o.position.y = -(d.L / 2 + 0.3); o.castShadow = true; g.add(o); } }
    else { const o = new THREE.Mesh(new THREE.CylinderGeometry(d.r * 0.92, d.r, d.L, 12), [barkMat(), this.cutM ||= new THREE.MeshStandardMaterial({ color: 0xc79a62, roughness: 0.9 }), this.cutM]); o.castShadow = o.receiveShadow = true; g.add(o); } return g;
  }
}
