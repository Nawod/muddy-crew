// Trunks that can be cut into: real wedges and saw slots, with fresh wood inside. Also stumps, cut logs and root balls.
import * as THREE from 'three';
import { barkMat, leafMat } from './models.js'; import { SPECIES, CUT_AT } from '../shared/nature.js';
const MAX = 6, UP = new THREE.Vector3(0, 1, 0);
function rings() { // end grain: year rings, drying cracks, a darker heart
  if (rings.t) return rings.t; const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); x.fillStyle = '#d9b27c'; x.fillRect(0, 0, S, S); const g = x.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2); g.addColorStop(0, '#a8743f'); g.addColorStop(0.45, '#c9995f'); g.addColorStop(0.9, '#e0bd8a'); g.addColorStop(1, '#8a6238'); x.fillStyle = g; x.fillRect(0, 0, S, S);
  for (let r = 5; r < S / 2; r += 3.5 + Math.random() * 4) { x.beginPath(); for (let a = 0; a <= 6.3; a += 0.15) { const q = r + Math.sin(a * 3 + r) * 1.4 + Math.sin(a * 7) * 0.7; x.lineTo(S / 2 + Math.cos(a) * q, S / 2 + Math.sin(a) * q); } x.strokeStyle = `rgba(110,68,30,${0.25 + Math.random() * 0.35})`; x.lineWidth = 0.8 + Math.random(); x.stroke(); }
  for (let i = 0; i < 7; i++) { const a = Math.random() * 6.28, l = S * (0.15 + Math.random() * 0.25); x.beginPath(); x.moveTo(S / 2 + Math.cos(a) * 6, S / 2 + Math.sin(a) * 6); x.lineTo(S / 2 + Math.cos(a + 0.05) * l, S / 2 + Math.sin(a + 0.05) * l); x.strokeStyle = 'rgba(80,45,18,.55)'; x.lineWidth = 1.2; x.stroke(); }
  const t = rings.t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const wood = () => wood.m ||= new THREE.MeshStandardMaterial({ map: rings(), roughness: 0.85, side: THREE.DoubleSide }), dirt = () => dirt.m ||= new THREE.MeshStandardMaterial({ color: 0x4d3623, roughness: 1 }), root = () => root.m ||= new THREE.MeshStandardMaterial({ color: 0x6d5237, roughness: 0.95 });
export function barkOf(kind) { const c = barkOf.c ||= []; return c[kind] ||= (() => { const m = barkMat().clone(); m.color.setRGB(...SPECIES[kind].bark); return m; })(); }
export function leavesOf(kind) { const c = leavesOf.c ||= []; return c[kind] ||= (() => { const S = SPECIES[kind], m = leafMat(S.geo), [r, g, b] = S.leaf; m.color.r *= r; m.color.g *= g; m.color.b *= b; return m; })(); }
function cutBark(kind) { // the same bark, minus whatever has been cut away
  const m = barkOf(kind).clone(), u = { uC: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) }, uE: { value: Array.from({ length: MAX }, () => new THREE.Vector2()) } }; m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vL; uniform vec4 uC[${MAX}]; uniform vec2 uE[${MAX}];`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nfor(int i=0;i<${MAX};i++){ float a=dot(vL.xz,uC[i].yz)-uC[i].w; if(uE[i].x>0.&&a>0.&&abs(vL.y-uC[i].x)<uE[i].x+a*uE[i].y) discard; }`); };
  m.customProgramCacheKey = () => 'cutbark'; m.u = u; return m;
}
const SAW = [0.017, 0], AXE = [0.004, 0.62]; // half opening at the bottom of the cut, and how it widens towards the bark
function faces(R, y, d, [h, k], a) { // the two sides of a cut and the strip at its bottom
  const e = R - d * R * 2, m = Math.acos(Math.max(-1, Math.min(1, e / R))), P = [], U = [], I = [], n = 16, s = Math.sin(a), c = Math.cos(a), put = (u, v, w) => { const x = u * s + v * c, z = u * c - v * s; P.push(x, w, z); U.push(0.5 + x / R / 2, 0.5 + z / R / 2); return P.length / 3 - 1; };
  for (const q of [-1, 1]) { const o = put(e, 0, y + q * h); let last = -1; for (let i = 0; i <= n; i++) { const t = -m + 2 * m * i / n, u = Math.cos(t) * R, i1 = put(u, Math.sin(t) * R, y + q * (h + (u - e) * k)); if (last >= 0) I.push(o, last, i1); last = i1; } }
  const v = Math.sin(m) * R, A = put(e, -v, y - h), B = put(e, v, y - h), C = put(e, v, y + h), D = put(e, -v, y + h); I.push(A, B, C, A, C, D); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// A trunk whose cuts can still change. rad(y): radius at that height, in the mesh's own space.
export class Trunk {
  constructor(geo, kind, rad) { this.g = new THREE.Group(); this.mat = cutBark(kind); this.o = new THREE.Mesh(geo, this.mat); this.o.castShadow = this.o.receiveShadow = true; this.g.add(this.o); this.rad = rad; this.f = []; }
  set(i, [y, a, d, saw]) { if (i >= MAX) return; const R = this.rad(y), E = saw ? SAW : AXE; d = Math.min(0.97, d); this.mat.u.uC.value[i].set(y, Math.sin(a), Math.cos(a), R - d * R * 2); this.mat.u.uE.value[i].set(...E); if (this.f[i]) { this.g.remove(this.f[i]); this.f[i].geometry.dispose(); } const m = this.f[i] = new THREE.Mesh(faces(R * 0.995, y, d, E, a), wood()); m.receiveShadow = true; this.g.add(m); }
  dispose() { this.o.geometry.dispose(); this.mat.dispose(); for (const f of this.f) f?.geometry.dispose(); }
}
function pipe(r0, r1, L, y = 0) { const g = new THREE.CylinderGeometry(r1, r0, L, 14, Math.max(1, L / 0.6 | 0), true).translate(0, y, 0), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, u.getY(i) * L / 12); return g; }
function splinters(r, up) { const g = new THREE.ConeGeometry(r, r * 2.6, 9, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const h = p.getY(i) / r / 2.6 + 0.5, j = Math.sin(p.getX(i) * 91 + p.getZ(i) * 57); if (h > 0.05) { p.setX(i, p.getX(i) * (1.2 + j * 0.3)); p.setZ(i, p.getZ(i) * (1.2 - j * 0.3)); p.setY(i, p.getY(i) + j * r * 0.7); } } g.computeVertexNormals(); const m = new THREE.Mesh(g, wood()); m.position.y = up * r * 1.25; if (up < 0) m.rotation.x = Math.PI; return m; }
function ball(r) { // torn-out roots with the soil still on them
  const o = new THREE.Group(), g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + 0.16 * Math.sin(x * 7 + z * 5) * Math.cos(y * 6 + x * 3); p.setXYZ(i, x * n, y * n * 0.42, z * n); } g.computeVertexNormals(); const m = new THREE.Mesh(g, dirt()); m.scale.setScalar(Math.max(0.45, r * 2.7)); m.castShadow = true; o.add(m);
  for (let i = 0; i < 9; i++) { const a = i * 0.7 + Math.sin(i * 5) * 0.3, l = r * (3 + Math.sin(i * 3) * 1.2) + 0.25, c = new THREE.Mesh(new THREE.ConeGeometry(r * 0.24, l, 6), root()); c.position.set(Math.sin(a) * l * 0.5, -0.05 - (i % 3) * r * 0.5, Math.cos(a) * l * 0.5); c.quaternion.setFromUnitVectors(UP, new THREE.Vector3(Math.sin(a), -0.35 + (i % 4) * 0.12, Math.cos(a)).normalize()); c.castShadow = true; o.add(c); } return o;
}
function end(kind, r, up) { if (kind === 'root') { const b = ball(r); b.position.y = up * 0.05; return b; } if (kind === 'snap') return splinters(r, up); const m = new THREE.Mesh(new THREE.CircleGeometry(r, 18), wood()); m.rotation.x = -up * Math.PI / 2; m.receiveShadow = true; return m; }
export function stump(kind, r, h, torn) { const g = new THREE.Group(), o = new THREE.Mesh(pipe(r * 1.22, r * 0.97, h + 0.12, (h - 0.12) / 2), barkOf(kind)), c = end(torn ? 'snap' : 'cut', r * 0.97, 1); o.castShadow = o.receiveShadow = true; c.position.y += h; g.add(o, c); return g; }
export function log(d, leaf) { // the physics body's frame: Y along the trunk, thick end down
  const g = new THREE.Group(), S = SPECIES[d.wood], L = d.L, T = new Trunk(pipe(d.r0, d.r1, L), d.wood, y => d.r0 + (d.r1 - d.r0) * (y / L + 0.5)); g.add(T.g); d.cuts.forEach((c, i) => T.set(i, c)); for (const [i, up, r] of [[0, -1, d.r0], [1, 1, d.r1]]) { const e = end(d.ends[i], r, up); e.position.y += up * L / 2; g.add(e); }
  let branches = null, n = 0; if (d.limbs > 0 && leaf) { const b = new THREE.BufferGeometry(); for (const k in leaf.attributes) b.setAttribute(k, leaf.attributes[k]); n = leaf.attributes.position.count; branches = new THREE.Mesh(b, leavesOf(d.wood)); branches.scale.set(d.s * S.wide, d.s, d.s * S.wide); branches.position.y = -(d.from + L / 2); branches.rotation.y = d.yaw; branches.castShadow = true; g.add(branches); }
  g.userData = { trunk: T, limbs(v) { if (!branches) return; if (v <= 0) { g.remove(branches); branches = null; return; } const s = Math.floor(n * (1 - v) / 18) * 18; branches.geometry.setDrawRange(s, n - s); }, end() { T.dispose(); } }; g.userData.limbs(d.limbs); return g;
}
export const cutHeight = CUT_AT;
