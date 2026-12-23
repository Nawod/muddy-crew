import { N, NT } from '../shared/config.js';
// One shared block for the physics thread and the water thread. Arrays are staggered so equal
// cells of different arrays do not land in the same cache set.
export const WATER_HZ = 20;
const F = ['h', 'loose', 'rock', 'd', 'qx', 'qz', 's', 'obs'], B = ['net', 'col', 'active', 'dug', 'wetTile'];
export const CTRL = { inflow: 0, rain: 1, out: 2, wet: 3, stop: 4, ms: 5 };
const stride = N * N * 4 + 64 * 9;
export const makeBuffer = () => new SharedArrayBuffer(stride * F.length + 4096 + NT * NT * B.length + 64);
export function views(sab) {
  const v = { sab }; F.forEach((k, i) => { v[k] = new Float32Array(sab, stride * i, N * N); });
  const b = Math.ceil(stride * F.length / 64) * 64; v.ctrl = new Float64Array(sab, b, 8);
  B.forEach((k, i) => { v[k] = new Uint8Array(sab, b + 64 + i * NT * NT, NT * NT); });
  return v;
}
