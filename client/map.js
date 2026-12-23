// The valley from above, drawn from the ground the player has actually received. Small in the corner, big on request.
import { N, SIZE } from '../shared/config.js'; import { MACHINES } from '../shared/machines.js'; import { COLORS } from '../shared/look.js';
const RES = 256;
export class ValleyMap {
  constructor(land) { this.land = land; this.base = document.createElement('canvas'); this.base.width = this.base.height = RES; this.age = 1e9; this.mini = document.querySelector('#mini'); this.big = document.querySelector('#bigmap'); }
  paint() { // hill-shaded ground, roads, water, fresh earthworks
    const { g, depth } = this.land, x = this.base.getContext('2d'), im = x.createImageData(RES, RES), d = im.data, s = N / RES, W = N / 2;
    for (let j = 0, o = 0; j < RES; j++) for (let i = 0; i < RES; i++, o += 4) { const q = (j * s * N + i * s) * 4, r = (j * s * N + Math.min(N - 1, i * s + s)) * 4, b = (Math.min(N - 1, j * s + s) * N + i * s) * 4, h = g[q], sh = Math.max(0.45, Math.min(1.5, 1 + (h - g[r]) * 0.16 + (h - g[b]) * 0.16)), t = Math.min(1, Math.max(0, (h - 18) / 60)); let R = (92 + t * 62) * sh, G = (108 + t * 40) * sh, B = (66 + t * 56) * sh; const road = g[q + 2]; if (road > 0.5) { R = 176 * sh; G = 160 * sh; B = 128 * sh; } if (g[q + 3] > 0.5) { R = 138 * sh; G = 92 * sh; B = 56 * sh; } const w = depth[(j * s >> 1) * W + (i * s >> 1)]; if (w > 0.05) { const k = Math.min(1, 0.55 + w * 0.3); R += (54 - R) * k; G += (110 - G) * k; B += (140 - B) * k; } d[o] = R; d[o + 1] = G; d[o + 2] = B; d[o + 3] = 255; }
    x.putImageData(im, 0, 0);
  }
  marks(x, px, S, me, actors, tasks, houses, ping, names) {
    const at = v => v / SIZE * px, dot = (X, Z, r, c) => { x.fillStyle = c; x.beginPath(); x.arc(at(X), at(Z), r, 0, 7); x.fill(); }; const k = names ? 1.5 : 1; x.lineWidth = 1.5; x.strokeStyle = '#17191a';
    houses.forEach((h, i) => { x.fillStyle = S.g.hs[i] === '1' ? '#e2452f' : '#f3efe4'; x.fillRect(at(h.x) - 2 * k, at(h.z) - 2 * k, 4 * k, 4 * k); });
    const used = []; for (const v of S.v) { const X = at(v.x[0]), Z = at(v.x[2]); x.fillStyle = v.a ? '#f5a800' : '#c9a24a'; x.fillRect(X - 3 * k, Z - 3 * k, 6 * k, 6 * k); x.strokeRect(X - 3 * k, Z - 3 * k, 6 * k, 6 * k); if (names && !used.some(u => Math.abs(u[0] - X) < 90 && Math.abs(u[1] - Z) < 13)) { used.push([X, Z]); x.fillStyle = '#17191a'; x.font = '600 12px Bahnschrift, sans-serif'; x.fillText(MACHINES[actors.get(v.i)?.type]?.name || '', X + 8, Z + 4); } }
    for (const t of tasks.values()) if (t.on) { x.strokeStyle = '#f5a800'; x.lineWidth = 2.5; x.beginPath(); x.arc(at(t.x), at(t.z), Math.max(5 * k, at(t.r)), 0, 7); x.stroke(); }
    if (me.undead) { const U = me.undead; for (const s of U.store) { x.fillStyle = '#4f9f63'; x.strokeStyle = '#17191a'; x.lineWidth = 1.5; const X = at(s.x), Z = at(s.z), r = 5 * k; x.fillRect(X - r, Z - r, r * 2, r * 2); x.strokeRect(X - r, Z - r, r * 2, r * 2); x.fillStyle = '#fff'; x.fillRect(X - 1, Z - 3 * k, 2, 6 * k); x.fillRect(X - 3 * k, Z - 1, 6 * k, 2); } if (U.night) for (const z of U.all) dot(z.x, z.z, 2.5 * k, '#e2452f'); const T = me.town, D = [[0, -1], [1, 0], [0, 1], [-1, 0]]; for (let i = 0; i < 4; i++) if (U.sides >> i & 1) { const [a, b] = D[i], X = at(T.x + a * 80), Z = at(T.z + b * 80); x.save(); x.translate(X, Z); x.rotate(Math.atan2(-b, -a)); x.fillStyle = '#e2452f'; x.strokeStyle = '#17191a'; x.beginPath(); x.moveTo(11 * k, 0); x.lineTo(-7 * k, -8 * k); x.lineTo(-7 * k, 8 * k); x.closePath(); x.fill(); x.stroke(); x.restore(); } }
    if (ping) dot(ping.x, ping.z, 4 * k, '#fff');
    for (const p of S.p) { const X = at(p[1]), Z = at(p[3]), c = me.crew.get(p[0]); x.save(); x.translate(X, Z); x.rotate(Math.PI - (p[0] === me.id ? me.yaw : p[4])); x.fillStyle = '#' + (COLORS[c?.look?.[1] ?? 0]).toString(16).padStart(6, '0'); x.strokeStyle = '#17191a'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(0, -7 * k); x.lineTo(5 * k, 6 * k); x.lineTo(0, 3 * k); x.lineTo(-5 * k, 6 * k); x.closePath(); x.fill(); x.stroke(); x.restore(); if (names && c) { x.fillStyle = '#17191a'; x.font = '700 14px Bahnschrift, sans-serif'; x.fillText(c.name, X + 11, Z + 5); } }
  }
  update(S, me, actors, tasks, houses, ping, open) {
    if (++this.age > 25 || open && this.age > 8) { this.age = 0; this.paint(); } const p = S.p.find(q => q[0] === me.id);
    if (p) { const c = this.mini, px = c.width, x = c.getContext('2d'), zoom = 3.4, full = px * zoom; x.save(); x.fillStyle = '#4d5a45'; x.fillRect(0, 0, px, px); x.translate(px / 2 - p[1] / SIZE * full, px / 2 - p[3] / SIZE * full); x.drawImage(this.base, 0, 0, full, full); this.marks(x, full, S, me, actors, tasks, houses, ping, false); x.restore(); }
    if (open) { const c = this.big, x = c.getContext('2d'); x.drawImage(this.base, 0, 0, c.width, c.height); this.marks(x, c.width, S, me, actors, tasks, houses, ping, true); }
  }
}
