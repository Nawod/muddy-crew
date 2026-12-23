// Which way to walk. One spreading wave from the goals over the ground around the town gives every cell its next step, so
// forty of the undead cost no more than one. Built things are not solid here but slow: a gap is used when there is one, and
// when there is none the thinnest spot is where they go to work.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, HALF = 90, S = HALF * 2, NC = S * S, FAR = 60000;
const DIRS = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]], AX = [{ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }];
const rot = (q, v) => { const { x, y, z, w } = q, tx = 2 * (y * v.z - z * v.y), ty = 2 * (z * v.x - x * v.z), tz = 2 * (x * v.y - y * v.x); return { x: v.x + w * tx + y * tz - z * ty, y: v.y + w * ty + z * tx - x * tz, z: v.z + w * tz + x * ty - y * tx }; };
export class Flow {
  constructor(world, solids) { // solids: houses and other fixed buildings, as flat boxes { x, z, yaw, hx, hz }
    this.w = world; const t = world.T.town; this.cx = Math.round(t.x + 8); this.cz = Math.round(t.z); this.h = new Float32Array(NC); this.top = new Float32Array(NC); this.cost = new Uint16Array(NC); this.dist = new Uint32Array(NC); this.next = new Int8Array(NC); this.fixed = new Uint8Array(NC); this.buckets = [];
    for (const o of solids) { const s = Math.sin(o.yaw), c = Math.cos(o.yaw), r = Math.hypot(o.hx, o.hz) + 1; for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) { const i = this.cell(o.x + x, o.z + z); if (i < 0) continue; const u = this.at(i), dx = u.x - o.x, dz = u.z - o.z; if (Math.abs(dx * c - dz * s) < o.hx + 0.35 && Math.abs(dx * s + dz * c) < o.hz + 0.35) this.fixed[i] = 1; } }
  }
  cell(x, z) { const a = Math.floor(x - this.cx + HALF), b = Math.floor(z - this.cz + HALF); return a < 0 || b < 0 || a >= S || b >= S ? -1 : b * S + a; }
  at(i) { return { x: i % S - HALF + this.cx + 0.5, z: (i / S | 0) - HALF + this.cz + 0.5 }; }
  inside(x, z, m = 0) { return Math.abs(x - this.cx) < HALF - m && Math.abs(z - this.cz) < HALF - m; }
  survey(price) { // ground, water, machines and everything the crew built
    const { T, W } = this.w, { h, top, cost, fixed } = this; for (let i = 0; i < NC; i++) { const p = this.at(i), k = T.idx(p.x, p.z); h[i] = T.h[k]; top[i] = 0; cost[i] = fixed[i] ? FAR : 10 + (W.d[k] > 1 ? 60 : W.d[k] > 0.3 ? 12 : 0); }
    const mark = (x, z, y, lo, c) => { const i = this.cell(x, z); if (i < 0 || lo > h[i] + 1.7 || y < h[i] + 0.3) return; const t = y - h[i]; if (t > top[i]) top[i] = t; if (t > 1.02 && cost[i] < FAR) cost[i] = Math.min(FAR - 1, Math.max(cost[i], c)); };
    for (const o of this.w.bodies) { if (o.held) continue; const c = o.b.translation(); if (!this.inside(c.x, c.z)) continue; const d = this.w.dims(o), q = o.b.rotation(), a = AX.map((e, n) => { const v = rot(q, e), s = [d.x, d.y, d.z][n]; return { x: v.x * s, y: v.y * s, z: v.z * s }; }), up = a.reduce((s, v) => s + Math.abs(v.y), 0); a.sort((p, r) => Math.hypot(r.x, r.z) - Math.hypot(p.x, p.z)); const L = Math.hypot(a[0].x, a[0].z), M = Math.hypot(a[1].x, a[1].z), n = Math.max(1, Math.ceil(L / 0.35)), m = Math.max(1, Math.ceil(M / 0.35)), p = price(o); for (let u = -n; u <= n; u++) for (let v = -m; v <= m; v++) { const y = a[0].y * u / n; mark(c.x + a[0].x * u / n + a[1].x * v / m, c.z + a[0].z * u / n + a[1].z * v / m, c.y + y + up - Math.abs(a[0].y), c.y + y - up + Math.abs(a[0].y), p); } }
    for (const v of this.w.vehicles) { const c = v.b.translation(); if (!this.inside(c.x, c.z)) continue; const f = rot(v.b.rotation(), AX[2]), l = Math.hypot(f.x, f.z) || 1, [hx, , hz] = v.M.half; for (let a = -hz; a <= hz; a += 0.7) for (let b = -hx; b <= hx; b += 0.7) mark(c.x + (f.x * a + f.z * b) / l, c.z + (f.z * a - f.x * b) / l, c.y + 1.5, c.y - 1, 900); }
  }
  spread(goals) { // shortest way to the nearest goal, for every cell at once
    const { h, cost, dist, next, buckets: B } = this; dist.fill(4e9); next.fill(-1); for (const b of B) if (b) b.length = 0; const put = (i, d) => { (B[d >> 3] ||= []).push(i); }; let top = 0; for (const g of goals) { const i = this.cell(clamp(g.x, this.cx - HALF + 1, this.cx + HALF - 1), clamp(g.z, this.cz - HALF + 1, this.cz + HALF - 1)); dist[i] = 0; put(i, 0); }
    for (let b = 0; b < B.length; b++) { const list = B[b]; if (!list) continue; for (let n = 0; n < list.length; n++) { const i = list[n], d = dist[i]; if (d >> 3 !== b) continue; const x = i % S, z = i / S | 0; for (let k = 0; k < 8; k++) { const [dx, dz, w] = DIRS[k], u = x + dx, v = z + dz; if (u < 0 || v < 0 || u >= S || v >= S) continue; const j = v * S + u, up = h[i] - h[j]; if (cost[j] >= FAR && d) continue; const e = d + w + cost[j] - 10 + (up > 0.95 ? 150 : up > 0.5 ? 8 : 0) + (up < -2.5 ? 10 : 0); if (e < dist[j] && e < 32000) { dist[j] = e; next[j] = k ^ (k < 4 ? 1 : 3); put(j, e); } } } }
    this.ready = true;
  }
  way(x, z, look = 3) { // unit direction from here, a few cells ahead so the path is smooth. null: nowhere to go
    let i = this.cell(x, z); if (i < 0 || !this.ready) return null; if (this.next[i] < 0) return null; let u = i % S, v = i / S | 0; for (let n = 0; n < look; n++) { const k = this.next[v * S + u]; if (k < 0) break; if (n && this.cost[(v + DIRS[k][1]) * S + u + DIRS[k][0]] > 80) break; u += DIRS[k][0]; v += DIRS[k][1]; } const p = this.at(v * S + u), dx = p.x - x, dz = p.z - z, l = Math.hypot(dx, dz) || 1; return { x: dx / l, z: dz / l, d: this.dist[i] / 10 };
  }
}
