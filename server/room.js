import { Worker } from 'node:worker_threads';
import { N, NT, TILE, H_SCALE, L_SCALE, MSG, encDepth } from '../shared/config.js';
import { MACHINES, JOINT_NAMES } from '../shared/machines.js';
import { World, DT } from './world.js'; import { CTRL } from './shared.js'; import { CHANNEL, riverX } from './terrain.js'; import { DX } from '../shared/config.js';
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, W2 = N / 2, WT = TILE / 2;
const clampN = v => { v = +v; return v > 1 ? 1 : v < -1 ? -1 : v || 0; };
export const CALM_FLOW = 10, MAX_VEHICLES = 12;

export class Room {
  constructor(code) {
    this.code = code; this.w = new World(); this.h0 = this.w.T.h.slice(); this.clients = new Map(); this.nextPid = 1;
    this.sent = new Uint8Array(W2 * W2); this.job = { phase: 'free', level: 1, t: 0, wet: this.w.T.houses.map(() => 0) }; this.last = performance.now(); this.acc = 0; this.frame = 0; this.moved = new Set(); this.emptySince = Date.now();
    this.water = new Worker(new URL('./water-worker.js', import.meta.url), { workerData: this.w.T.v.sab });
    this.water.on('error', e => console.error('water thread', e));
    this.timer = setInterval(() => this.loop(), 8);
  }
  close() { clearInterval(this.timer); this.w.T.v.ctrl[CTRL.stop] = 1; }
  loop() {
    const now = performance.now(); this.acc = Math.min(this.acc + (now - this.last) / 1000, 0.1); this.last = now;
    if (!this.clients.size) { this.acc = 0; return; }
    while (this.acc >= DT) { this.acc -= DT; this.w.step(); this.frame++; this.runJob(DT); if (this.frame % 3 === 0) this.sendState(); if (this.frame % 5 === 0) this.sendTerrain(); if (this.frame % 10 === 0) this.sendWater(); }
  }
  // ---- flood job: the crew calls the storm; the world itself is never reset ----
  startStorm() { if (this.job.phase !== 'free') return; Object.assign(this.job, { phase: 'storm', t: 0, wet: this.job.wet.map(() => 0) }); this.toast(`Storm ${this.job.level} is coming. Hold the river!`); }
  runJob(dt) {
    const j = this.job, W = this.w.W, T = this.w.T; let q = CALM_FLOW, rain = 0;
    if (j.phase === 'storm') {
      j.t += dt; const peak = 60 + 20 * j.level, up = Math.min(1, j.t / 130), dn = Math.min(1, Math.max(0, (j.t - 280) / 60)), s = up * up * (3 - 2 * up) * (1 - dn); q = CALM_FLOW + (peak - CALM_FLOW) * s; rain = Math.min(1, j.t / 25) * (1 - dn);
      if (this.frame % 60 === 0) this.w.floodedHouses().forEach((f, i) => { if (f && !j.wet[i]) { j.wet[i] = 1; this.toast(`House ${i + 1} is flooding`, 'bad'); } });
      if (j.t > 400) { const dry = j.wet.filter(x => !x).length, n = j.wet.length; j.phase = 'free'; j.last = { level: j.level, dry, total: n }; this.cast({ t: 'result', ...j.last }); if (dry >= n - 3) j.level++; }
    }
    j.q = q; j.rain = rain; W.inflow = q; W.rain = rain * 2.2e-4; T.wet += ((rain > 0.1 ? 1 : 0) - T.wet) * dt / (rain > 0.1 ? 45 : 120);
  }
  toast(m, k = 'info') { this.cast({ t: 'toast', m, k }); }
  cast(o) { const s = typeof o === 'object' && !Buffer.isBuffer(o) ? JSON.stringify(o) : o; for (const c of this.clients.values()) if (c.ready && (c.ws.bufferedAmount < 4e6)) c.ws.send(s); }

  join(ws, name) {
    const id = this.nextPid++, w = this.w, c = { ws, id, ready: false }; this.clients.set(id, c); w.addPlayer(id, name);
    ws.on('message', (d, bin) => { if (bin || d.length > 2000) return; let m; try { m = JSON.parse(d); } catch { return; } try { this.onMsg(c, m); } catch (e) { console.error(e); } });
    ws.on('close', () => { this.clients.delete(id); w.removePlayer(id); this.toast(`${name} left`); if (!this.clients.size) this.emptySince = Date.now(); });
    const T = w.T, xf = b => { const p = b.translation(), q = b.rotation(); return [r3(p.x), r3(p.y), r3(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w)]; };
    ws.send(JSON.stringify({ t: 'hello', id, room: this.code, depot: T.depot, town: T.town, houses: T.houses, vehicles: w.vehicles.map(v => ({ id: v.id, type: v.type })),
      trees: w.trees.map(t => [t.id, r2(t.x), r2(t.y), r2(t.z), r2(t.s), t.kind, r2(t.yaw), +t.up]), bodies: w.bodies.map(o => ({ ...w.describe(o), at: xf(o.b) })), players: [...w.players.values()].map(p => ({ id: p.id, name: p.name })) }));
    ws.send(this.snapshot()); c.ready = true; this.toast(`${name} joined the crew`); this.cast({ t: 'player', id, name });
  }
  snapshot() {
    const T = this.w.T, n = N * N, buf = Buffer.alloc(4 + n * 4 + W2 * W2); buf[0] = MSG.INIT; const h = new Uint16Array(buf.buffer, buf.byteOffset + 4, n);
    for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) { h[i] = T.h[i] * H_SCALE; buf[4 + n * 2 + i] = Math.min(255, T.loose[i] * L_SCALE);
      const river = Math.max(0, Math.min(1, CHANNEL + 0.8 - Math.abs(k * DX - riverX(j * DX)))), road = Math.max(0, Math.min(1, (3.6 - T.roadD[i]) / 1.2)); buf[4 + n * 3 + i] = Math.round(Math.max(river, road) * 127) | (Math.abs(T.h[i] - this.h0[i]) > 0.04 ? 128 : 0); }
    for (let j = 0, i = 0; j < W2; j++) for (let k = 0; k < W2; k++, i++) buf[4 + n * 4 + i] = this.sent[i];
    return buf;
  }
  sendTerrain() {
    const { net, h, loose } = this.w.T, list = []; for (let c = 0; c < NT * NT && list.length < 14; c++) { const t = (c + this.frame) % (NT * NT); if (net[t]) { net[t] = 0; list.push(t); } } if (!list.length) return;
    const S = 4 + TILE * TILE * 3, buf = Buffer.alloc(4 + list.length * S); buf[0] = MSG.TERRAIN; buf.writeUInt16LE(list.length, 2);
    list.forEach((t, q) => { let o = 4 + q * S; buf.writeUInt16LE(t, o); o += 4; const k0 = (t % NT) * TILE, j0 = (t / NT | 0) * TILE; for (let j = 0, c = 0; j < TILE; j++) for (let k = 0; k < TILE; k++, c++) { const i = (j0 + j) * N + k0 + k; buf.writeUInt16LE(Math.max(0, Math.min(65535, h[i] * H_SCALE | 0)), o + c * 2); buf[o + TILE * TILE * 2 + c] = Math.min(255, loose[i] * L_SCALE); } });
    this.cast(buf);
  }
  sendWater() {
    const { d } = this.w.W, { sent } = this, cand = [], enc = this.enc ||= new Uint8Array(NT * NT * WT * WT), { wetTile } = this.w.T.v; this.wasWet ||= new Uint8Array(NT * NT);
    for (let t = 0; t < NT * NT; t++) { if (!wetTile[t] && !this.wasWet[t]) continue; let diff = 0, any = 0; const k0 = (t % NT) * WT, j0 = (t / NT | 0) * WT, e0 = t * WT * WT;
      for (let j = 0, c = 0; j < WT; j++) for (let k = 0; k < WT; k++, c++) { const v = encDepth(d[(j0 + j) * 2 * N + (k0 + k) * 2]), s = sent[(j0 + j) * W2 + k0 + k]; enc[e0 + c] = v; if (v) any = 1; const x = Math.abs(v - s) + ((!v) !== (!s) ? 2 : 0); if (x > 1) diff += x; }
      this.wasWet[t] = any || diff ? 1 : 0; if (diff) cand.push([diff, t]); }
    if (!cand.length) return; cand.sort((a, b) => b[0] - a[0]); const list = cand.slice(0, 90), S = 2 + WT * WT, buf = Buffer.alloc(4 + list.length * S); buf[0] = MSG.WATER; buf.writeUInt16LE(list.length, 2);
    list.forEach(([, t], q) => { const o = 4 + q * S, e0 = t * WT * WT, k0 = (t % NT) * WT, j0 = (t / NT | 0) * WT; buf.writeUInt16LE(t, o); for (let c = 0; c < WT * WT; c++) { buf[o + 2 + c] = enc[e0 + c]; sent[(j0 + (c / WT | 0)) * W2 + k0 + c % WT] = enc[e0 + c]; } });
    this.cast(buf);
  }
  sendState() {
    const w = this.w, xf = b => { const p = b.translation(), q = b.rotation(); return [r3(p.x), r3(p.y), r3(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w)]; }; while (w.events.length) this.cast({ t: 'ev', ...w.events.shift() });
    const b = []; for (const o of w.bodies) { const s = o.b.isSleeping(); if (!s || this.moved.has(o.id)) b.push([o.id, ...xf(o.b)]); s ? this.moved.delete(o.id) : this.moved.add(o.id); }
    const j = this.job; this.cast({ t: 's', at: Math.round(performance.now()),
      p: [...w.players.values()].map(p => { const t = w.pos(p); return [p.id, r2(t.x), r2(t.y), r2(t.z), r2(p.yaw), p.veh?.id || 0, +!!p.air, p.saw || 0]; }),
      v: w.vehicles.map(v => ({ i: v.id, x: xf(v.b), j: JOINT_NAMES[v.type].map(n => r3(v.j[n])), l: r2(v.load), r: r2(v.rpm), d: r2(v.digging), o: r2(v.pour), st: r2(v.steer), s: r2(v.spd || 0), k: r2(v.slip), a: v.driver?.id || 0, w: v.wheels.map(q => r2(q.c)) })), b,
      c: w.cables.map(c => { const A = w.anchorPos(c.a), B = c.b ? w.anchorPos(c.b) : c.p.b.translation(); return [c.id, r2(A.x), r2(A.y), r2(A.z), r2(B.x), r2(B.y), r2(B.z), r2(c.len), c.tension > 2e4 ? 1 : 0]; }),
      g: { ph: j.phase, t: Math.round(j.t), lv: j.level, q: Math.round(j.q || 0), rain: r2(j.rain || 0), wet: r2(w.T.wet), hs: j.wet.join(''), ms: r2(w.T.v.ctrl[CTRL.ms]) } });
  }
  onMsg(c, m) {
    const p = this.w.players.get(c.id); if (!p) return;
    if (m.t === 'in') { const i = p.in; i.mx = clampN(m.mx); i.mz = clampN(m.mz); if (Number.isFinite(m.yaw)) i.yaw = m.yaw; i.a = [0, 1, 2, 3].map(k => clampN(m.a?.[k])); i.run = !!m.run; i.jump = !!m.jump; i.brake = !!m.jump; i.auto = !!m.auto; i.reel = clampN(m.reel); }
    else if (m.t === 'use') this.w.use(p); else if (m.t === 'hook') this.w.hook(p); else if (m.t === 'grab') p.veh && this.w.toggleGrab(p.veh); else if (m.t === 'flip') this.w.flip(p);
    else if (m.t === 'storm') this.startStorm(); else if (m.t === 'ping') { const now = Date.now(); if (now - (p.pinged || 0) > 400 && [m.x, m.y, m.z].every(Number.isFinite)) { p.pinged = now; this.cast({ t: 'ping', id: c.id, x: m.x, y: m.y, z: m.z }); } }
    else if (m.t === 'spawn' && Object.hasOwn(MACHINES, m.type)) this.spawn(m.type, p);
  }
  spawn(type, p) {
    const w = this.w, d = w.T.depot; if (w.vehicles.length >= MAX_VEHICLES) return this.toast('The depot is empty: 12 machines are already out', 'bad');
    for (let r = 0; r < 3; r++) for (let a = 0; a < 5; a++) { const x = d.x - 14 + a * 7, z = d.z - 10 + r * 10; if (w.vehicles.every(v => { const t = v.b.translation(); return Math.hypot(t.x - x, t.z - z) > 6.5; }) && [...w.players.values()].every(q => { const t = w.pos(q); return Math.hypot(t.x - x, t.z - z) > 4; })) { const v = w.addVehicle(type, x, z, Math.PI); this.cast({ t: 'ev', e: 'vehicle', id: v.id, type }); return this.toast(`${p.name} brought in: ${MACHINES[type].name}`); } }
    this.toast('No free space at the depot. Move a machine first', 'bad');
  }
}
