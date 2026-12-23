import { Worker } from 'node:worker_threads';
import { N, NT, TILE, DX, H_SCALE, L_SCALE, MSG, COARSE, encDepth } from '../shared/config.js';
import { MACHINES, JOINT_NAMES } from '../shared/machines.js';
import { World, DT } from './world.js'; import { CTRL } from './shared.js'; import { CHANNEL, riverX } from './terrain.js'; import { Town } from './npcs.js'; import { Jobs } from './jobs.js';
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, W2 = N / 2, WT = TILE / 2, TM = TILE * DX;
const clampN = v => { v = +v; return v > 1 ? 1 : v < -1 ? -1 : v || 0; };
const xf = b => { const p = b.translation(), q = b.rotation(); return [r3(p.x), r3(p.y), r3(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w)]; };
export const CALM_FLOW = 10, MAX_VEHICLES = 14, VIEW = 215, NEAR = 170; // metres: how far detail and moving things are sent

export class Room {
  constructor(code) {
    this.code = code; const w = this.w = new World(), T = w.T; this.h0 = T.h.slice(); this.clients = new Map(); this.nextPid = 1;
    this.job = { phase: 'free', level: 1, t: 0, wet: T.houses.map(() => 0) }; this.last = performance.now(); this.acc = 0; this.frame = 0; this.emptySince = Date.now();
    this.flags = new Uint8Array(N * N); for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) this.flags[i] = Math.round(Math.max(0, Math.min(1, Math.max(CHANNEL + 0.8 - Math.abs(k * DX - riverX(j * DX)), (3.6 - T.roadD[i]) / 1.2))) * 127);
    this.town = new Town(w, (p, m) => this.cast({ t: 'say', id: p.id, m })); this.tasks = new Jobs(w);
    this.water = new Worker(new URL('./water-worker.js', import.meta.url), { workerData: T.v.sab });
    this.water.on('error', e => console.error('water thread', e));
    this.timer = setInterval(() => this.loop(), 8);
  }
  close() { clearInterval(this.timer); this.w.T.v.ctrl[CTRL.stop] = 1; }
  loop() {
    const now = performance.now(); this.acc = Math.min(this.acc + (now - this.last) / 1000, 0.1); this.last = now;
    if (!this.clients.size) { this.acc = 0; return; }
    while (this.acc >= DT) {
      this.acc -= DT; this.w.step(); this.frame++; this.runJob(DT); const f = this.frame; if (f % 6 === 0) this.town.step(); if (f % 30 === 0) this.tasks.step(j => { this.cast({ t: 'done', id: j.id, title: j.title, m: j.thanks }); this.cast({ t: 'say', id: this.w.npcs.find(p => p.name === j.who).id, m: j.thanks }); });
      if (f % 3 === 0) this.sendState(); if (f % 5 === 0) this.sendTerrain(); if (f % 10 === 0) this.sendWater();
    }
  }
  // ---- flood job: the crew calls the storm; the world itself is never reset ----
  startStorm() { if (this.job.phase !== 'free') return; Object.assign(this.job, { phase: 'storm', t: 0, wet: this.job.wet.map(() => 0) }); this.toast(`Storm ${this.job.level} is coming. Hold the river!`); this.town.storm(true); }
  runJob(dt) {
    const j = this.job, W = this.w.W, T = this.w.T; let q = CALM_FLOW, rain = 0;
    if (j.phase === 'storm') {
      j.t += dt; const peak = 60 + 20 * j.level, up = Math.min(1, j.t / 130), dn = Math.min(1, Math.max(0, (j.t - 280) / 60)), s = up * up * (3 - 2 * up) * (1 - dn); q = CALM_FLOW + (peak - CALM_FLOW) * s; rain = Math.min(1, j.t / 25) * (1 - dn);
      if (this.frame % 60 === 0) this.w.floodedHouses().forEach((f, i) => { if (f && !j.wet[i]) { j.wet[i] = 1; this.toast(`House ${i + 1} is flooding`, 'bad'); } });
      if (j.t > 400) { const dry = j.wet.filter(x => !x).length, n = j.wet.length; j.phase = 'free'; j.last = { level: j.level, dry, total: n }; this.cast({ t: 'result', ...j.last }); this.town.storm(false, dry, n); if (dry >= n - 3) j.level++; }
    }
    j.q = q; j.rain = rain; W.inflow = q; W.rain = rain * 2.2e-4; T.wet += ((rain > 0.1 ? 1 : 0) - T.wet) * dt / (rain > 0.1 ? 45 : 120);
  }
  toast(m, k = 'info') { this.cast({ t: 'toast', m, k }); }
  cast(o) { const s = JSON.stringify(o); for (const c of this.clients.values()) if (c.ready && c.ws.bufferedAmount < 4e6) c.ws.send(s); }

  join(ws, name) {
    const id = this.nextPid++, w = this.w, T = w.T, c = { ws, id, ready: false, need: new Uint8Array(NT * NT).fill(1), sent: new Uint8Array(W2 * W2), seen: new Map() }; this.clients.set(id, c); w.addPlayer(id, name);
    ws.on('message', (d, bin) => { if (bin || d.length > 2000) return; let m; try { m = JSON.parse(d); } catch { return; } try { this.onMsg(c, m); } catch (e) { console.error(e); } });
    ws.on('close', () => { this.clients.delete(id); w.removePlayer(id); this.toast(`${name} left`); if (!this.clients.size) this.emptySince = Date.now(); });
    for (const o of w.bodies) c.seen.set(o.id, o.ver || 0);
    ws.send(JSON.stringify({ t: 'hello', id, room: this.code, depot: T.depot, town: T.town, houses: T.houses, structs: T.structs, farm: T.farm, vehicles: w.vehicles.map(v => ({ id: v.id, type: v.type })), npcs: w.npcs.map(p => ({ id: p.id, name: p.name, look: p.npc.look, job: p.npc.job })), tasks: Object.values(this.tasks.all).map(({ id, who, title, ask, x, y, z, r, need, unit, over }) => ({ id, who, title, ask, x, y, z, r, need, unit, over })),
      trees: w.trees.map(t => [t.id, r2(t.x), r2(t.y), r2(t.z), r2(t.s), t.kind, r2(t.yaw), +t.up]), bodies: w.bodies.map(o => ({ ...w.describe(o), at: xf(o.b) })), players: [...w.players.values()].map(p => ({ id: p.id, name: p.name })) }));
    ws.send(this.overview()); c.ready = true; this.sendTerrain(c, 150); this.toast(`${name} joined the crew`); this.cast({ t: 'player', id, name });
  }
  overview() { // the whole valley at 4 m detail; full detail follows for what is near
    const T = this.w.T, S = N / COARSE + 1, buf = Buffer.alloc(4 + S * S * 3); buf[0] = MSG.INIT;
    for (let j = 0, i = 0; j < S; j++) for (let k = 0; k < S; k++, i++) { const q = Math.min(N - 1, j * COARSE) * N + Math.min(N - 1, k * COARSE); buf.writeUInt16LE(T.h[q] * H_SCALE | 0, 4 + i * 2); buf[4 + S * S * 2 + i] = this.flags[q]; } return buf;
  }
  sendTerrain(only, max = 22) { // each player gets the tiles near them, closest first; changes far away wait until they matter
    const T = this.w.T, { net } = T, dirty = []; for (let t = 0; t < NT * NT; t++) if (net[t]) { net[t] = 0; dirty.push(t); } for (const c of this.clients.values()) for (const t of dirty) c.need[t] = 1;
    for (const c of only ? [only] : this.clients.values()) {
      if (!c.ready || c.ws.bufferedAmount > 2e6) continue; const at = this.w.pos(this.w.players.get(c.id)), list = []; c.at = at; for (let t = 0; t < NT * NT; t++) if (c.need[t]) { const d = Math.hypot((t % NT + 0.5) * TM - at.x, ((t / NT | 0) + 0.5) * TM - at.z); if (d < VIEW) list.push([d, t]); }
      if (!list.length) continue; list.sort((a, b) => a[0] - b[0]); list.length = Math.min(list.length, max); const C = TILE * TILE, S = 4 + C * 4, buf = Buffer.alloc(4 + list.length * S); buf[0] = MSG.TERRAIN; buf.writeUInt16LE(list.length, 2);
      list.forEach(([, t], q) => { c.need[t] = 0; let o = 4 + q * S; buf.writeUInt16LE(t, o); o += 4; const k0 = (t % NT) * TILE, j0 = (t / NT | 0) * TILE; for (let j = 0, e = 0; j < TILE; j++) for (let k = 0; k < TILE; k++, e++) { const i = (j0 + j) * N + k0 + k, h = T.h[i]; buf.writeUInt16LE(Math.max(0, Math.min(65535, h * H_SCALE | 0)), o + e * 2); buf[o + C * 2 + e] = Math.min(255, T.loose[i] * L_SCALE); buf[o + C * 3 + e] = this.flags[i] | (Math.abs(h - this.h0[i]) > 0.04 ? 128 : 0); } });
      c.ws.send(buf);
    }
  }
  sendWater() {
    const { d } = this.w.W, enc = this.enc ||= new Uint8Array(NT * NT * WT * WT), { wetTile } = this.w.T.v, live = []; this.wasWet ||= new Uint8Array(NT * NT); const slow = this.frame % 60 === 0;
    for (let t = 0; t < NT * NT; t++) { if (!wetTile[t] && !this.wasWet[t]) continue; let any = 0; const k0 = (t % NT) * WT, j0 = (t / NT | 0) * WT, e0 = t * WT * WT; for (let j = 0, c = 0; j < WT; j++) for (let k = 0; k < WT; k++, c++) { const v = encDepth(d[(j0 + j) * 2 * N + (k0 + k) * 2]); enc[e0 + c] = v; if (v) any = 1; } live.push(t); this.wasWet[t] = any || this.wasWet[t] > 1 ? any * 200 + (this.wasWet[t] > 1 && !any ? this.wasWet[t] - 1 : 0) : 0; }
    for (const c of this.clients.values()) {
      if (!c.ready || c.ws.bufferedAmount > 2e6) continue; const at = c.at || this.w.T.depot, cand = [];
      for (const t of live) { const dist = Math.hypot((t % NT + 0.5) * TM - at.x, ((t / NT | 0) + 0.5) * TM - at.z); if (dist > NEAR && !slow) continue; let diff = 0; const e0 = t * WT * WT; for (let q = 0; q < WT * WT; q++) { const v = enc[e0 + q], s = c.sent[e0 + q], x = Math.abs(v - s) + ((!v) !== (!s) ? 2 : 0); if (x > 1) diff += x; } if (diff) cand.push([diff / (30 + dist), t]); }
      if (!cand.length) continue; cand.sort((a, b) => b[0] - a[0]); const list = cand.slice(0, 90), S = 2 + WT * WT, buf = Buffer.alloc(4 + list.length * S); buf[0] = MSG.WATER; buf.writeUInt16LE(list.length, 2);
      list.forEach(([, t], q) => { const o = 4 + q * S, e0 = t * WT * WT; buf.writeUInt16LE(t, o); for (let e = 0; e < WT * WT; e++) buf[o + 2 + e] = c.sent[e0 + e] = enc[e0 + e]; }); c.ws.send(buf);
    }
  }
  sendState() {
    const w = this.w; while (w.events.length) { const e = w.events.shift(); if (e.e === 'ouch' && !e.npc) e.name = w.players.get(e.id)?.name; this.cast({ t: 'ev', ...e }); }
    for (const o of w.bodies) if (!o.b.isSleeping()) { o.ver = (o.ver || 0) + 1; o.rest = false; } else if (!o.rest) { o.rest = true; o.ver = (o.ver || 0) + 1; }
    const j = this.job, person = p => { const t = w.pos(p), q = p.down > 0 ? p.b.rotation() : null; return [p.id, r2(t.x), r2(t.y), r2(t.z), r2(p.yaw), p.veh?.id || 0, +!!p.air, p.saw || 0, p.tool, q ? [r2(q.x), r2(q.y), r2(q.z), r2(q.w)] : 0, p.carry?.id || 0, r2(p.dirt), (p.swim ? 1 : 0) + (p.cheer > 0 || p.wave > w.time ? 2 : 0) + (p.scare > 0 ? 4 : 0)]; };
    const base = { t: 's', at: Math.round(performance.now()), p: [...w.players.values()].map(person),
      v: w.vehicles.map(v => ({ i: v.id, x: xf(v.b), j: JOINT_NAMES[v.type].map(n => r3(v.j[n])), l: r2(v.load), h: r2(v.hload), r: r2(v.rpm), d: r2(v.digging), o: r2(v.pour), st: r2(v.steer), s: r2(v.spd || 0), k: r2(v.slip), a: v.driver?.id || 0, e: v.seat | (v.legs ? 2 : 0) | (v.grab ? 4 : 0), w: v.wheels.map(q => r2(q.c)) })),
      c: w.cables.map(c => { const A = w.anchorPos(c.a), B = c.b ? w.anchorPos(c.b) : c.p.b.translation(); return [c.id, r2(A.x), r2(A.y), r2(A.z), r2(B.x), r2(B.y), r2(B.z), r2(c.len), c.tension > 2e4 ? 1 : 0]; }),
      g: { ph: j.phase, t: Math.round(j.t), lv: j.level, q: Math.round(j.q || 0), rain: r2(j.rain || 0), wet: r2(w.T.wet), hs: j.wet.join(''), ms: r2(w.T.v.ctrl[CTRL.ms]), jb: this.tasks.list(), jd: this.tasks.done } };
    const npc = w.npcs.map(p => [p.b.translation(), person(p)]);
    for (const c of this.clients.values()) { if (!c.ready || c.ws.bufferedAmount > 4e6) continue; const at = c.at || w.T.depot, b = [];
      for (const o of w.bodies) { if (c.seen.get(o.id) === o.ver) continue; const t = o.b.translation(); if (Math.abs(t.x - at.x) > NEAR || Math.abs(t.z - at.z) > NEAR) continue; c.seen.set(o.id, o.ver); b.push([o.id, ...xf(o.b)]); }
      c.ws.send(JSON.stringify({ ...base, b, n: npc.filter(([t]) => Math.hypot(t.x - at.x, t.z - at.z) < NEAR).map(q => q[1]) })); }
  }
  onMsg(c, m) {
    const w = this.w, p = w.players.get(c.id); if (!p) return;
    if (m.t === 'in') { const i = p.in; i.mx = clampN(m.mx); i.mz = clampN(m.mz); if (Number.isFinite(m.yaw)) i.yaw = m.yaw; i.a = [0, 1, 2, 3, 4, 5].map(k => clampN(m.a?.[k])); i.run = !!m.run; i.jump = !!m.jump; i.brake = !!m.brake; i.auto = !!m.auto; i.reel = clampN(m.reel); if (p.veh) p.veh.seat = m.seat ? 1 : 0; }
    else if (m.t === 'use') { if (!p.veh && !p.down && this.greet(p)) return; w.use(p); } else if (m.t === 'hook') w.hook(p); else if (m.t === 'grab') { if (p.veh) w.toggleGrab(p.veh); else if (!p.down) p.carry ? w.drop(p) : w.pickUp(p); } else if (m.t === 'flip') w.flip(p);
    else if (m.t === 'tool') { if ([0, 1, 2].includes(m.n)) { p.tool = m.n; p.work = 0; if (m.n) w.drop(p); } } else if (m.t === 'wave') p.wave = w.time + 1.6; else if (m.t === 'horn') { const now = Date.now(); if (p.veh && now - (p.honked || 0) > 350) { p.honked = now; const t = w.pos(p); this.cast({ t: 'horn', v: p.veh.id }); this.town.honk(t.x, t.z); } }
    else if (m.t === 'storm') this.startStorm(); else if (m.t === 'ping') { const now = Date.now(); if (now - (p.pinged || 0) > 400 && [m.x, m.y, m.z].every(Number.isFinite)) { p.pinged = now; this.cast({ t: 'ping', id: c.id, x: m.x, y: m.y, z: m.z }); } }
    else if (m.t === 'spawn' && Object.hasOwn(MACHINES, m.type)) this.spawn(m.type, p);
  }
  greet(p) { // talk to whoever is right in front of you; people with a job hand it over
    const t = p.b.translation(); let best = null, bd = 2.6; for (const n of this.w.npcs) { const a = n.b.translation(), d = Math.hypot(a.x - t.x, a.z - t.z); if (d < bd && !n.down) { bd = d; best = n; } } if (!best) return false;
    const j = best.npc.job && this.tasks.all[best.npc.job]; best.quiet = 0; if (j && !j.over) { const fresh = this.tasks.start(j.id); this.town.talk(best, j.ask, 2); if (fresh) this.cast({ t: 'task', id: j.id }); } else this.town.talk(best, j ? j.thanks : ['Nice machine, that.', 'Keep that river in its bed, please.', 'I waved at a digger once. It waved back.', 'Barb at the depot always has work.', 'If it rains, I am off up the hill.'], 2); return true;
  }
  spawn(type, p) {
    const w = this.w, d = w.T.depot; if (w.vehicles.length >= MAX_VEHICLES) return this.toast(`The depot is empty: ${MAX_VEHICLES} machines are already out`, 'bad');
    for (let r = 0; r < 3; r++) for (let a = 0; a < 5; a++) { const x = d.x - 14 + a * 7, z = d.z - 10 + r * 10; if (w.vehicles.every(v => { const t = v.b.translation(); return Math.hypot(t.x - x, t.z - z) > 6.5; }) && w.bodies.every(o => { const t = o.b.translation(); return Math.hypot(t.x - x, t.z - z) > 3; }) && [...w.players.values(), ...w.npcs].every(q => { const t = w.pos(q); return Math.hypot(t.x - x, t.z - z) > 4; })) { const v = w.addVehicle(type, x, z, Math.PI); this.cast({ t: 'ev', e: 'vehicle', id: v.id, type }); return this.toast(`${p.name} brought in: ${MACHINES[type].name}`); } }
    this.toast('No free space at the depot. Move a machine first', 'bad');
  }
}
