import { N, DX, TILE, NT } from '../shared/config.js';
import { BRIDGE } from '../shared/structures.js';
import { views, makeBuffer, CTRL } from './shared.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function hash(x, y) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v) * 2 - 1;
}
export const fbm = (x, y, o = 4) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * noise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 31; a *= 0.5; } return s; };
export function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const curve = pts => v => { if (v <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (v < pts[i][0]) { const [a, p] = pts[i - 1], [b, q] = pts[i]; return lerp(p, q, smooth(0, 1, (v - a) / (b - a)) * 0.5 + (v - a) / (b - a) * 0.5); } return pts.at(-1)[1]; };
export const riverX = z => 245 + 38 * Math.sin(z * 0.0135 + 0.6) + 12 * Math.sin(z * 0.031 + 2);
export const riverBed = curve([[0, 42], [120, 37], [200, 33], [260, 28], [320, 22.6], [440, 21.5], [512, 20.6]]);
const bankH = curve([[0, 2.2], [240, 2.0], [320, 1.4], [350, 0.85], [440, 0.85], [512, 1.2]]);
const floorW = curve([[0, 26], [90, 48], [165, 44], [198, 9], [214, 9], [250, 50], [330, 95], [440, 105], [512, 60]]);
export const CHANNEL = 6;

export class Terrain {
  constructor(v = views(makeBuffer())) {
    this.v = v; for (const k of ['h', 'loose', 'rock', 'net', 'col', 'active', 'dug']) this[k] = v[k];
  }
  get wet() { return this.v.ctrl[CTRL.wet]; } set wet(x) { this.v.ctrl[CTRL.wet] = x; }
  generate() {
    const { h, rock } = this;
    this.depot = { x: riverX(285) + 62, z: 285, y: 29.6 };
    this.town = { x: riverX(388) + 44, z: 388 };
    const slopeAt = z => (riverX(z + 1) - riverX(z - 1)) / 2, BZ = 322, ba = Math.atan(slopeAt(BZ)), bc = { x: riverX(BZ), z: BZ }, bEnd = s => [bc.x + s * BRIDGE.reach * Math.cos(ba), bc.z - s * BRIDGE.reach * Math.sin(ba)];
    this.farm = { x: riverX(352) - 52, z: 352 }; this.mill = { x: riverX(268) - 36, z: 268 };
    const base = (x, z) => {
      const rx = riverX(z), d = Math.abs(x - rx), bed = riverBed(z), bh = bankH(z), fw = floorW(z), cw = CHANNEL;
      let y = bed + bh * smooth(cw - 1, cw + 2.6, d) + Math.max(0, d - cw) * lerp(0.014, 0.004, smooth(300, 350, z));
      const over = Math.max(0, d - fw);
      y += over * lerp(0.1, 0.75, smooth(0, 26, over)) * (1 + 0.35 * fbm(x * 0.013, z * 0.013));
      y += fbm(x * 0.03 + 9, z * 0.03) * smooth(8, 60, d) * (1 + over * 0.08) * (z > 320 && over === 0 ? 0.5 : 2.2) + fbm(x * 0.2, z * 0.2, 2) * 0.12 * smooth(cw, cw + 6, d);
      return Math.min(y, 82 + 10 * fbm(x * 0.02, z * 0.02));
    };
    for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) h[i] = base(k * DX, j * DX);
    const flat = (cx, cz, y, r, b) => this.each(cx, cz, r + b, (i, d) => { h[i] = lerp(h[i], y, 1 - smooth(r, r + b, d)); });
    flat(this.depot.x, this.depot.z, this.depot.y, 21, 16);
    // roads: flattened benches between key places
    const g = { x: riverX(222) + 17, z: 222 }, t = this.town;
    this.quarry = { x: this.depot.x + 52, z: 232 };
    flat(this.quarry.x, this.quarry.z, 36, 16, 14);
    this.roads = [
      [[this.depot.x - 8, 285], [g.x + 8, 250], [g.x, g.z]],
      [[this.depot.x, 300], [this.depot.x + 2, 335], [t.x + 8, 355], [t.x, 388], [t.x - 6, 430]],
      [[this.depot.x + 12, 275], [this.depot.x + 34, 255], [this.quarry.x - 6, this.quarry.z + 4]],
      [[this.depot.x + 1, 322], bEnd(1)], [bEnd(-1), [bEnd(-1)[0] - 8, 322], [this.farm.x + 14, 338], [this.farm.x + 6, 352]], [[bEnd(-1)[0] - 8, 322], [this.mill.x - 2, 296], [this.mill.x, 276]],
    ];
    this.roadD = new Float32Array(N * N).fill(99);
    const bench = line => { for (let s = 0; s < line.length - 1; s++) {
      const [a, b] = [line[s], line[s + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ya = this.heightAt(...a), yb = this.heightAt(...b), src = h.slice();
      const x0 = Math.max(0, (Math.min(a[0], b[0]) - 10) / DX | 0), x1 = Math.min(N - 1, (Math.max(a[0], b[0]) + 10) / DX | 0);
      const z0 = Math.max(0, (Math.min(a[1], b[1]) - 10) / DX | 0), z1 = Math.min(N - 1, (Math.max(a[1], b[1]) + 10) / DX | 0);
      for (let j = z0; j <= z1; j++) for (let k = x0; k <= x1; k++) {
        const x = k * DX, z = j * DX, u = clamp(((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / (len * len), 0, 1);
        const d = Math.hypot(x - a[0] - (b[0] - a[0]) * u, z - a[1] - (b[1] - a[1]) * u), i = j * N + k;
        h[i] = lerp(src[i], lerp(ya, yb, u), 1 - smooth(3, 9, d)); this.roadD[i] = Math.min(this.roadD[i], d);
      }
    } };
    this.roads.forEach(bench);
    this.houses = [];
    for (let r = 0; r < 7; r++) for (const s of [-1, 1]) {
      const x = t.x + s * 13 + (s > 0 ? 4 : 0) + (hash(r, s + 5) - 0.5) * 4, z = 352 + r * 13;
      const y = this.heightAt(x, z) + 0.15; flat(x, z, y, 6, 3);
      this.houses.push({ x, z, y, yaw: s > 0 ? -Math.PI / 2 : Math.PI / 2, v: (r * 2 + (s > 0)) % 4 });
    }
    // everything else that stands in the valley
    const S = this.structs = [], put = (type, x, z, yaw = 0, pad = 0, y) => { if (pad) { const g = this.heightAt(x, z) + 0.1; flat(x, z, g, pad, 3); } S.push({ type, x, z, y: y ?? this.heightAt(x, z), yaw }); };
    S.push({ type: 'bridge', x: bc.x, z: bc.z, y: Math.min(this.heightAt(...bEnd(1)), this.heightAt(...bEnd(-1))), yaw: ba });
    put('shop', t.x + 36, 371, -Math.PI / 2, 7); put('chapel', t.x + 38, 401, -Math.PI / 2, 9); put('well', t.x + 27, 384.5); put('watertower', t.x + 41, 424, 0.3, 4);
    const F = this.farm, M = this.mill, dp = this.depot; put('barn', F.x, F.z, Math.PI / 2, 9); put('silo', F.x - 2, F.z + 11, 0, 3); put('sawmill', M.x, M.z - 4, 0, 9); put('office', dp.x - 17, dp.z + 6, Math.PI / 2); put('tank', dp.x + 20, dp.z + 1, Math.PI / 2);
    for (let q = 0; q < 9; q++) put('pole', t.x + 5.2 + (q < 2 ? 3 - q : 0), 340 + q * 12.5); for (let q = 0; q < 6; q++) put('lamp', t.x - 4.6, 349 + q * 16, Math.PI / 2);
    put('sign', dp.x + 6, 312, Math.PI); put('sign', bEnd(1)[0] + 3, bEnd(1)[1] + 5, Math.PI / 2);
    let rx = t.x + 50; while (rx < 490 && this.heightAt(rx, 386) < this.heightAt(t.x, 386) + 7) rx += 1; this.refuge = { x: rx, z: 386 }; flat(rx, 386, this.heightAt(rx, 386), 7, 5); put('tent', rx + 3, 381, 0.4); put('tent', rx + 4, 391, -0.5); put('campfire', rx, 386);
    const up = [[t.x + 44, 386], [rx - 6, 386]]; this.roads.push(up); bench(up); // the way up: walkable, and wide enough for a machine
    for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) {
      const x = k * DX, z = j * DX, d = Math.abs(x - riverX(z));
      const sx = h[j * N + Math.min(N - 1, k + 1)] - h[j * N + Math.max(0, k - 1)], sz = h[Math.min(N - 1, j + 1) * N + k] - h[Math.max(0, j - 1) * N + k];
      const slope = Math.hypot(sx, sz) / (2 * DX);
      rock[i] = h[i] - (d < CHANNEL ? 0.12 : lerp(5, 0.8, smooth(0.35, 0.8, slope)) * smooth(CHANNEL - 1, CHANNEL + 4, d) - 0.12 * (d < CHANNEL + 1));
      if (rock[i] > h[i]) rock[i] = h[i];
    }
    this.rock0 = rock.slice();
    return this;
  }
  each(cx, cz, r, fn) {
    const x0 = Math.max(0, Math.ceil((cx - r) / DX)), x1 = Math.min(N - 1, Math.floor((cx + r) / DX));
    const z0 = Math.max(0, Math.ceil((cz - r) / DX)), z1 = Math.min(N - 1, Math.floor((cz + r) / DX));
    for (let j = z0; j <= z1; j++) for (let k = x0; k <= x1; k++) { const d = Math.hypot(k * DX - cx, j * DX - cz); if (d <= r) fn(j * N + k, d, k, j); }
  }
  idx(x, z) { return clamp(Math.round(z / DX), 0, N - 1) * N + clamp(Math.round(x / DX), 0, N - 1); }
  heightAt(x, z, a = this.h) {
    const u = clamp(x / DX, 0, N - 1.001), v = clamp(z / DX, 0, N - 1.001), k = u | 0, j = v | 0, fx = u - k, fz = v - j, i = j * N + k;
    return lerp(lerp(a[i], a[i + 1], fx), lerp(a[i + N], a[i + N + 1], fx), fz);
  }
  normalAt(x, z) {
    const e = 0.5, nx = this.heightAt(x - e, z) - this.heightAt(x + e, z), nz = this.heightAt(x, z - e) - this.heightAt(x, z + e), l = Math.hypot(nx, 2 * e, nz);
    return { x: nx / l, y: 2 * e / l, z: nz / l };
  }
  touch(i) {
    const k = i & (N - 1), j = i >> 10, tk = k >> 5, tj = j >> 5, t = tj * NT + tk;
    this.net[t] = this.col[t] = this.active[t] = this.dug[t] = 1;
    const lk = k & 31, lj = j & 31; // neighbours that share an edge vertex, or can slump across it
    if (lk === 0 && tk) this.col[t - 1] = this.active[t - 1] = 1;
    if (lj === 0 && tj) this.col[t - NT] = this.active[t - NT] = 1;
    if (lk === 0 && lj === 0 && tk && tj) this.col[t - NT - 1] = 1;
    if (lk === 31 && tk < NT - 1) this.active[t + 1] = 1;
    if (lj === 31 && tj < NT - 1) this.active[t + NT] = 1;
  }
  // Remove soil from a cell down to height y. Returns volume (m3) taken.
  cut(i, y, maxLoose, maxFirm) {
    let want = this.h[i] - Math.max(y, this.rock[i]); if (want <= 0) return 0;
    const l = Math.min(want, this.loose[i], maxLoose); let f = 0;
    if (l >= this.loose[i] - 1e-6) f = Math.min(want - l, maxFirm);
    this.loose[i] = Math.max(0, this.loose[i] - l); this.h[i] -= l + f;
    if (l + f > 0) this.touch(i);
    return (l + f) * DX * DX;
  }
  add(i, dh) { this.h[i] += dh; this.loose[i] += dh; this.touch(i); }
  // Drop a volume of loose soil around a point; exact volume is kept.
  deposit(x, z, vol, r = 0.9) {
    x = clamp(x, 2, N * DX - 2); z = clamp(z, 2, N * DX - 2);
    let sum = 0; const cells = [];
    this.each(x, z, r, (i, d) => { const w = 1 - d / (r + 0.01); sum += w; cells.push(i, w); });
    for (let c = 0; c < cells.length; c += 2) this.add(cells[c], vol * cells[c + 1] / sum / (DX * DX));
  }
  // Oriented rectangle of cells centred at (x,z); f = unit forward.
  rect(x, z, fx, fz, halfW, halfL, fn) {
    this.each(x, z, Math.hypot(halfW, halfL), (i, _, k, j) => {
      const dx = k * DX - x, dz = j * DX - z; if (Math.abs(dx * fx + dz * fz) <= halfL && Math.abs(dx * fz - dz * fx) <= halfW) fn(i, dx * fx + dz * fz, k, j);
    });
  }
  // Loose soil relaxes to its angle of repose; steep firm cuts crumble.
  slump() {
    const { h, loose, rock, active } = this, repose = lerp(0.36, 0.25, this.wet), cliff = lerp(1.7, 1.25, this.wet);
    for (let t = 0; t < NT * NT; t++) {
      if (!active[t]) continue; let moved = 0;
      const k0 = (t % NT) * TILE, j0 = (t / NT | 0) * TILE;
      for (let j = j0; j < j0 + TILE; j++) for (let k = k0; k < k0 + TILE; k++) {
        const i = j * N + k;
        for (let e = 0; e < 2; e++) {
          if (e ? j === N - 1 : k === N - 1) continue;
          const o = e ? i + N : i + 1, dh = h[i] - h[o], a = dh > 0 ? i : o, b = dh > 0 ? o : i, ad = Math.abs(dh);
          if (ad <= repose) continue;
          let m = Math.min(loose[a], (ad - repose) * 0.25);
          if (m > 0) loose[a] -= m;
          if (ad > cliff && loose[a] < 0.01) { const c = Math.min((ad - cliff) * 0.12, Math.max(0, h[a] - rock[a])); m += c; }
          if (m > 0.0008) { h[a] -= m; h[b] += m; loose[b] += m; moved += m; this.touch(a); this.touch(b); } else if (m > 0) loose[a] += Math.min(m, h[a] - rock[a] - loose[a]);
        }
      }
      if (moved < 0.001) active[t] = 0;
    }
  }
  volume() { let s = 0; for (let i = 0; i < N * N; i++) s += this.h[i]; return s * DX * DX; }
}
