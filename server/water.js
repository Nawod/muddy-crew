import { N, DX, TILE, NT } from '../shared/config.js';
import { CTRL } from './shared.js';
import { riverX, CHANNEL } from './terrain.js';
// Local-inertial shallow water (Bates et al. 2010, as used by flood models). q = discharge per metre width.
const G = 9.81;
// hf^(7/3) lookup: Manning friction without a cbrt per cell edge
const FR = new Float64Array(2049); for (let i = 0; i < 2049; i++) FR[i] = Math.max(1e-6, (i / 128) ** (7 / 3));
const fr = h => { const v = h * 128; if (v >= 2048) return FR[2048]; const i = v | 0; return FR[i] + (FR[i + 1] - FR[i]) * (v - i); };
export class Water {
  constructor(terrain) {
    const v = terrain.v; this.t = terrain; this.c = v.ctrl;
    for (const k of ['d', 'qx', 'qz', 's', 'obs', 'wetTile']) this[k] = v[k];
    this.on = new Uint8Array(NT * NT); this.list = []; this.tick = 0; if (!this.inflow) this.inflow = 10;
    this.src = []; for (let j = 2; j < 6; j++) for (let k = 0; k < N; k++) if (Math.abs(k * DX - riverX(j * DX)) < CHANNEL - 1.5) this.src.push(j * N + k);
    for (const i of this.src) this.wetTile[(i >> 10 >> 5) * NT + ((i & 1023) >> 5)] = 1;
  }
  get inflow() { return this.c[CTRL.inflow]; } set inflow(x) { this.c[CTRL.inflow] = x; }
  get rain() { return this.c[CTRL.rain]; } set rain(x) { this.c[CTRL.rain] = x; }
  get out() { return this.c[CTRL.out]; } set out(x) { this.c[CTRL.out] = x; }
  prefill() { // start with the river already running
    for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) if (Math.abs(k * DX - riverX(j * DX)) < CHANNEL - 1) { this.d[j * N + k] = 0.5; this.wetTile[(j >> 5) * NT + (k >> 5)] = 1; }
    return this;
  }
  activate() {
    const { on, wetTile, list } = this; on.fill(0); list.length = 0;
    for (let t = 0; t < NT * NT; t++) if (wetTile[t] || (this.rain > 0 && this.t.dug[t])) {
      const k = t % NT, j = t / NT | 0; on[t] = 1;
      if (k) on[t - 1] = 1; if (k < NT - 1) on[t + 1] = 1; if (j) on[t - NT] = 1; if (j < NT - 1) on[t + NT] = 1;
    }
    for (let t = 0; t < NT * NT; t++) if (on[t]) list.push(t);
  }
  step(dt) {
    const { d, qx, qz, s, obs, list } = this, h = this.t.h, nn = 0.042 * 0.042, area = DX * DX;
    this.activate();
    const add = this.inflow * dt / (this.src.length * area); for (const i of this.src) d[i] += add;
    const edge = (q, i, o) => {
      const di = d[i], dn = d[o]; if (di < 5e-4 && dn < 5e-4) return 0;
      const gi = h[i], gn = h[o], oi = obs[i], on = obs[o], bi = gi + (oi < -400 ? -oi - 512 : oi < 0 ? -oi : oi), bn = gn + (on < -400 ? -on - 512 : on < 0 ? -on : on), Hi = gi + di, Hn = gn + dn;
      const hf = (Hi > Hn ? Hi : Hn) - (bi > bn ? bi : bn), sl = (Hn - Hi) / DX;
      let r = 0;
      if (hf > 0.002) {
        r = (q - G * hf * dt * sl) / (1 + G * dt * nn * (q < 0 ? -q : q) / fr(hf));
        if (r * r > 25 * hf * hf * hf) { const lim = 5 * hf * Math.sqrt(hf); r = r > 0 ? lim : -lim; } // Froude cap 1.6
        if (r < 1e-6 && r > -1e-6) r = 0;
      }
      if (oi !== 0 || on !== 0) { // water seeping: between rocks and logs a lot, through sandbags and boards a little, through cement not at all
        const leak = oi < -400 || on < -400 ? 0 : oi < 0 || on < 0 ? 0.12 : 1;
        const under = Math.min((bi > bn ? bi : bn), Hi > Hn ? Hi : Hn) - (gi > gn ? gi : gn);
        if (leak && under > 0.01) { const p = -Math.sign(sl) * under * 0.35 * Math.sqrt(Math.min(4, Math.abs(sl))); r += p * 0.6 * leak; }
      }
      return r;
    };
    for (const t of list) {
      const k0 = (t % NT) * TILE, j0 = (t / NT | 0) * TILE;
      for (let j = j0; j < j0 + TILE; j++) for (let k = k0, i = j * N + k0; k < k0 + TILE; k++, i++) {
        qx[i] = k < N - 1 ? edge(qx[i], i, i + 1) : 0;
        qz[i] = j < N - 1 ? edge(qz[i], i, i + N) : 0;
      }
    }
    for (const t of list) { // never take more water than a cell holds
      const k0 = (t % NT) * TILE, j0 = (t / NT | 0) * TILE;
      for (let j = j0; j < j0 + TILE; j++) for (let k = k0, i = j * N + k0; k < k0 + TILE; k++, i++) {
        if (d[i] === 0) { s[i] = 0; continue; }
        let o = 0; if (qx[i] > 0) o += qx[i]; if (qz[i] > 0) o += qz[i];
        if (k && qx[i - 1] < 0) o -= qx[i - 1]; if (j && qz[i - N] < 0) o -= qz[i - N];
        o *= dt / DX; s[i] = o > d[i] ? d[i] / o : 1;
      }
    }
    for (const t of list) {
      const k0 = (t % NT) * TILE, j0 = (t / NT | 0) * TILE;
      for (let j = j0; j < j0 + TILE; j++) for (let k = k0, i = j * N + k0; k < k0 + TILE; k++, i++) {
        const a = qx[i], b = qz[i]; if (a) qx[i] = a * (a > 0 ? s[i] : s[i + 1]); if (b) qz[i] = b * (b > 0 ? s[i] : s[i + N]);
      }
    }
    const soak = 4e-5 * dt, rain = this.rain * dt, dtx = dt / DX; let gone = 0;
    for (const t of list) {
      const k0 = (t % NT) * TILE, j0 = (t / NT | 0) * TILE; let any = 0;
      for (let j = j0; j < j0 + TILE; j++) for (let k = k0, i = j * N + k0; k < k0 + TILE; k++, i++) {
        let v = d[i] + ((k ? qx[i - 1] : 0) - qx[i] + (j ? qz[i - N] : 0) - qz[i]) * dtx + rain - soak;
        if (v < 0) v = 0; else if (v < 1e-5) v = 0;
        if (j >= N - 3 || k < 2 || k >= N - 2) { gone += v * area * 0.5; v *= 0.5; } // leaves the map
        d[i] = v; if (v > 0.004) any = 1;
      }
      this.wetTile[t] = any;
    }
    for (const i of this.src) this.wetTile[(i >> 10 >> 5) * NT + ((i & 1023) >> 5)] = 1;
    this.out += gone;
    if (++this.tick % 3 === 0) this.erode(dt * 3);
  }
  // Fast water picks soil up and drops it one cell downstream; volume is kept.
  erode(dt) {
    const { d, qx, qz, obs } = this, T = this.t, { h, loose, rock } = T;
    for (const t of this.list) {
      if (!this.wetTile[t]) continue;
      const k0 = (t % NT) * TILE, j0 = (t / NT | 0) * TILE;
      for (let j = Math.max(1, j0); j < Math.min(N - 1, j0 + TILE); j++) for (let k = Math.max(1, k0); k < Math.min(N - 1, k0 + TILE); k++) {
        const i = j * N + k, w = d[i]; if (w < 0.03 || obs[i] > 0 || h[i] - rock[i] < 0.005) continue;
        const u = (qx[i] + qx[i - 1]) * 0.5, v = (qz[i] + qz[i - N]) * 0.5, sp = Math.hypot(u, v) / Math.max(w, 0.08);
        const soft = loose[i] > 0.01, over = sp - (soft ? 0.9 : 2.6); if (over <= 0) continue;
        const o = Math.abs(u) > Math.abs(v) ? (u > 0 ? i + 1 : i - 1) : (v > 0 ? i + N : i - N);
        let m = Math.min(over * (soft ? 0.05 : 0.006) * Math.min(1, w * 3) * dt, soft ? loose[i] : h[i] - rock[i], 0.05);
        if (h[o] > h[i] + 0.3) m *= 0.1; if (m < 2e-5) continue;
        h[i] -= m; if (soft) loose[i] -= m; h[o] += m; loose[o] += m; T.touch(i); T.touch(o);
      }
    }
  }
  depthAt(x, z) { return this.d[this.t.idx(x, z)]; }
  velAt(x, z) { const i = this.t.idx(x, z), w = Math.max(0.1, this.d[i]); return { x: this.qx[i] / w, z: this.qz[i] / w }; }
  volume() { let s = 0; for (let i = 0; i < N * N; i++) s += this.d[i]; return s * DX * DX; }
}
