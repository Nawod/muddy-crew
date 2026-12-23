import { Worker } from 'node:worker_threads';
import { N, NT, TILE, DX, H_SCALE, L_SCALE, MSG, COARSE, encDepth } from '../shared/config.js';
import { MACHINES, JOINT_NAMES } from '../shared/machines.js'; import { TOOLS, EMOTES } from '../shared/tools.js';
import { World, DT } from './world.js'; import { SUPPLY } from '../shared/props.js'; import { CTRL } from './shared.js'; import { CHANNEL, riverX } from './terrain.js'; import { Town } from './npcs.js'; import { Jobs } from './jobs.js'; import { Horde } from './horde.js'; import { keyOf, pack, bite } from './save.js'; import { randomBytes } from 'node:crypto'; import { ARMS } from '../shared/tools.js'; import { DUSK, MIDNIGHT } from '../shared/weapons.js';
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, W2 = N / 2, WT = TILE / 2, TM = TILE * DX;
const clampN = v => { v = +v; return v > 1 ? 1 : v < -1 ? -1 : v || 0; };
const xf = b => { const p = b.translation(), q = b.rotation(); return [r3(p.x), r3(p.y), r3(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w)]; };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, n), whole = (v, n) => Math.max(0, Math.min(n, Math.round(+v) || 0));
export const MAX_CREW = 8, DAY = 1200, MODES = ['free', 'storms', 'undead'], SAVE_EVERY = 45; // seconds in a full day and night
export const CALM_FLOW = 10, MAX_VEHICLES = 14, VIEW = 215, NEAR = 170; // metres: how far detail and moving things are sent

export class Room {
  constructor(code, o = {}) {
    this.code = code; this.phase = 'lobby'; this.host = 0; this.banned = new Set(); this.log = []; this.opts = { title: 'Muddy Crew', pub: false, late: true, mode: 'free', blast: true, night: true, level: 1 }; this.setup(o); this.clock = DAY * 0.12; const w = this.w = new World(), T = w.T; this.h0 = T.h.slice(); this.clients = new Map(); this.nextPid = 1;
    this.job = { phase: 'free', level: 1, t: 0, wet: T.houses.map(() => 0) }; this.last = performance.now(); this.acc = 0; this.frame = 0; this.emptySince = Date.now();
    this.flags = new Uint8Array(N * N); for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) this.flags[i] = Math.round(Math.max(0, Math.min(1, Math.max(CHANNEL + 0.8 - Math.abs(k * DX - riverX(j * DX)), (3.6 - T.roadD[i]) / 1.2))) * 127);
    this.town = new Town(w, (p, m) => this.cast({ t: 'say', id: p.id, m })); this.tasks = new Jobs(w);
    this.day = DAY; this.uid = randomBytes(12).toString('base64url'); this.known = new Map(); this.nextSave = SAVE_EVERY; this.horde = new Horde(w, this.town, { toast: (m, k) => this.toast(m, k), cast: o => { this.cast(o); this.nextSave = Math.min(this.nextSave, 2); }, store: () => this.tellStore(), over: o => this.finish(o), level: () => this.opts.level }); this.setup({});
    this.water = new Worker(new URL('./water-worker.js', import.meta.url), { workerData: T.v.sab });
    this.water.on('error', e => console.error('water thread', e));
    this.timer = setInterval(() => this.guard(), 8);
  }
  setup(o) { if (o.title) this.opts.title = clean(o.title, 28) || this.opts.title; for (const k of ['pub', 'late', 'blast', 'night']) if (typeof o[k] === 'boolean') this.opts[k] = o[k]; if (MODES.includes(o.mode)) this.opts.mode = o.mode; if ([0, 1, 2].includes(o.level)) this.opts.level = o.level; if (this.w) this.w.blasting = this.opts.blast; if (this.horde && this.phase === 'play') this.undead ? this.horde.start() : this.horde.stop(); }
  get undead() { return this.opts.mode === 'undead'; }
  info() { return { code: this.code, title: this.opts.title, players: this.clients.size, max: MAX_CREW, phase: this.phase, mode: this.opts.mode, storm: this.job.phase === 'storm' ? this.job.level : 0 }; }
  // null when this person may come in, otherwise the reason they may not
  refuse(token) { if (this.banned.has(token)) return 'The host removed you from this game.'; if (this.clients.size >= MAX_CREW) return `That crew is full: ${MAX_CREW} players.`; if (this.phase === 'play' && !this.opts.late && this.clients.size && !this.known.has(keyOf(token))) return 'That game has started and the host is not letting anyone else in.'; return null; }
  tellStore() { this.cast({ t: 'store', ...this.horde.store }); }
  tellRoom() { this.cast({ t: 'room', code: this.code, phase: this.phase, host: this.host, opts: this.opts, players: [...this.clients.values()].map(c => ({ id: c.id, name: c.name, look: c.look, ready: c.isReady, mic: c.mic })) }); }
  start() { if (this.phase === 'play') return; this.phase = 'play'; if (!this.saved) this.job.next = this.opts.mode === 'storms' ? 300 : 0; if (this.undead) this.horde.start(); this.nextSave = 5; this.tellRoom(); this.cast({ t: 'start' }); }
  close() { clearInterval(this.timer); this.w.T.v.ctrl[CTRL.stop] = 1; }
  guard() { // a fault in one game must not take the server, or the other games, down with it
    try { this.loop(); if (this.faults > 0) this.faults -= 0.05; } catch (e) {
      this.faults = (this.faults || 0) + 1; if (this.faults < 4) console.error(`room ${this.code}:`, e); if (this.faults < 20) return; // a slip now and then is survivable, a broken world is not
      console.error(`room ${this.code} cannot go on and was closed`); this.broken = true; this.close(); for (const c of [...this.clients.values()]) { c.ws.send(JSON.stringify({ t: 'full', m: 'Something went wrong in this game and it had to close. Sorry! Please host a new one.' })); c.ws.close(); }
    }
  }
  loop() {
    const now = performance.now(); this.acc = Math.min(this.acc + (now - this.last) / 1000, 0.1); this.last = now;
    if (!this.clients.size) { this.acc = 0; return; }
    while (this.acc >= DT) {
      this.acc -= DT; this.w.step(); this.frame++; this.runJob(DT); if ((this.nextSave -= DT) <= 0) this.save(); const f = this.frame; if (f % 6 === 0) { this.town.step(); if (this.undead && this.phase === 'play') { const c = this.horde.step(this.clock / DAY); if (c) this.clock = c * DAY; } } if (f % 30 === 0) this.tasks.step(j => { this.cast({ t: 'done', id: j.id, title: j.title, m: j.thanks }); this.cast({ t: 'say', id: this.w.npcs.find(p => p.name === j.who).id, m: j.thanks }); });
      if (f % 3 === 0) this.sendState(); if (f % 5 === 0) this.sendTerrain(); if (f % 10 === 0) this.sendWater();
    }
  }
  // ---- keeping the game: it goes to the host's computer, never on to our own disk --------------------------
  finish(o) { const crew = this.board(); this.cast({ t: 'result', undead: 1, ...o, crew }); this.cast({ t: 'forget', uid: this.uid }); this.uid = randomBytes(12).toString('base64url'); }
  get worth() { return this.phase === 'play' && !(this.undead && this.horde.over); }
  async save(tell) { // tell: somebody is waiting for it
    if (this.saving || !this.worth) { if (tell) tell(); return; } this.saving = true; this.nextSave = SAVE_EVERY; try { const uid = this.uid, meta = { t: 'save', uid, title: this.opts.title, mode: this.opts.mode, night: this.horde.night, day: Math.round(this.clock / DAY * 100) / 100, crew: [...this.clients.values()].map(c => c.name), when: Date.now() }, b = await pack(this), c = this.clients.get(this.host); if (c?.ready && uid === this.uid && !this.broken) { c.ws.send(JSON.stringify({ ...meta, size: b.length })); c.ws.send(Buffer.concat([Buffer.from([MSG.SAVE, 0, 0, 0]), b])); this.lastSave = b.length; } } catch (e) { console.error('save', e); } this.saving = false; tell?.();
  }
  async farewell() { // the server is being stopped: give the host one last, fresh copy
    while (this.saving) await new Promise(r => setTimeout(r, 20)); const kept = this.worth && this.clients.size; await this.save(); this.toast(kept ? 'The server is closing. The game is saved on the host\'s computer' : 'The server is closing', 'bad'); return kept;
  }
  newHost(id) { this.host = id; if (!id) return; this.toast(`${this.clients.get(id).name} is the host now`); if (this.phase === 'play') this.nextSave = 1; }
  // ---- flood job: the crew calls the storm; the world itself is never reset ----
  startStorm() { if (this.job.phase !== 'free') return; Object.assign(this.job, { phase: 'storm', t: 0, wet: this.job.wet.map(() => 0) }); this.toast(`Storm ${this.job.level} is coming. Hold the river!`); this.town.storm(true); }
  runJob(dt) {
    const j = this.job, W = this.w.W, T = this.w.T; let q = CALM_FLOW, rain = 0; if (this.phase === 'play' && (this.opts.night || this.undead)) this.clock = (this.clock + dt) % DAY; if (this.phase === 'play' && this.opts.mode === 'storms' && j.phase === 'free') { j.next -= dt; if (j.next <= 0) this.startStorm(); }
    if (j.phase === 'storm') {
      j.t += dt; const peak = 60 + 20 * j.level, up = Math.min(1, j.t / 130), dn = Math.min(1, Math.max(0, (j.t - 280) / 60)), s = up * up * (3 - 2 * up) * (1 - dn); q = CALM_FLOW + (peak - CALM_FLOW) * s; rain = Math.min(1, j.t / 25) * (1 - dn);
      if (this.frame % 60 === 0) this.w.floodedHouses().forEach((f, i) => { if (f && !j.wet[i]) { j.wet[i] = 1; this.toast(`House ${i + 1} is flooding`, 'bad'); } });
      if (j.t > 400) { const dry = j.wet.filter(x => !x).length, n = j.wet.length; j.phase = 'free'; j.next = 300; j.last = { level: j.level, dry, total: n, crew: this.board() }; this.cast({ t: 'result', ...j.last }); this.town.storm(false, dry, n); if (dry >= n - 3) j.level++; }
    }
    j.q = q; j.rain = rain; W.inflow = q; W.rain = rain * 2.2e-4; T.wet += ((rain > 0.1 ? 1 : 0) - T.wet) * dt / (rain > 0.1 ? 45 : 120);
  }
  board() { return [...this.w.players.values()].map(p => ({ id: p.id, name: p.name, dirt: Math.round(p.stats.dirt), trees: p.stats.trees, rocks: p.stats.rocks, falls: p.stats.falls, kills: p.stats.kills || 0, cures: p.stats.cures || 0 })); }
  late(c) { return c.ws.bufferedAmount > 1e6 || c.ack !== undefined && c.out - c.ack > 350; } // this player has not taken in what we sent: wait, instead of building up a delay
  toast(m, k = 'info') { this.cast({ t: 'toast', m, k }); }
  cast(o) { const s = JSON.stringify(o); for (const c of this.clients.values()) if (c.ready && c.ws.bufferedAmount < 4e6) c.ws.send(s); }

  join(ws, name, look = [0, 0, 0], token = '') {
    const id = this.nextPid++, w = this.w, T = w.T, c = { ws, id, name, token, look: this.lookOf(look, id), isReady: false, mic: 0, said: [], ready: false, need: new Uint8Array(NT * NT).fill(1), sent: new Uint8Array(W2 * W2), seen: new Map() }; this.clients.set(id, c); const pl = w.addPlayer(id, name), old = this.known.get(keyOf(token)); if (!this.host) this.host = id; if (this.undead && this.phase === 'play') w.issue(pl); if (old) { pl.stats = { ...pl.stats, ...old.stats }; if (old.arms && this.undead) pl.arms = old.arms; if (this.undead) bite(w, pl, old.bit || 0); pl.b.setTranslation({ x: old.x, y: Math.max(old.y, T.heightAt(old.x, old.z) + 1), z: old.z }, true); }
    ws.on('message', (d, bin) => { if (bin) return; const now = Date.now(); if (now - (c.tick || 0) > 1000) { c.tick = now; c.msgs = 0; } if (++c.msgs > 150) return; let m; try { m = JSON.parse(d); } catch { return; } if (!m || typeof m !== 'object' || (d.length > 2000 && m.t !== 'rtc')) return; try { this.onMsg(c, m); } catch (e) { console.error(e); } });
    ws.on('close', () => { if (!this.clients.has(id)) return; if (this.broken) { this.clients.delete(id); return; } const p = w.players.get(id), t = w.pos(p); if (token && this.known.size > 200) this.known.delete(this.known.keys().next().value); if (token) this.known.set(keyOf(token), { name, stats: p.stats, x: t.x, y: t.y + 1, z: t.z, arms: p.arms || null, bit: p.z ? -1 : p.inf > 0 ? p.inf : 0 }); this.clients.delete(id); w.removePlayer(id); this.toast(`${name} left`); if (this.host === id) this.newHost(this.clients.keys().next().value || 0); this.tellRoom(); if (!this.clients.size) this.emptySince = Date.now(); });
    for (const o of w.bodies) c.seen.set(o.id, o.ver || 0);
    ws.send(JSON.stringify({ t: 'hello', id, room: this.code, phase: this.phase, back: !!old, chat: this.log, stun: process.env.STUN || '', depot: T.depot, town: T.town, houses: T.houses, structs: T.structs, farm: T.farm, vehicles: w.vehicles.map(v => ({ id: v.id, type: v.type })), npcs: w.npcs.map(p => ({ id: p.id, name: p.name, look: p.npc.look, job: p.npc.job })), tasks: Object.values(this.tasks.all).map(({ id, who, title, ask, x, y, z, r, need, unit, over }) => ({ id, who, title, ask, x, y, z, r, need, unit, over })),
      trees: w.trees.map(t => w.treeRow(t)), bodies: w.bodies.map(o => ({ ...w.describe(o), at: xf(o.b) })), players: [...w.players.values()].map(p => ({ id: p.id, name: p.name, look: this.clients.get(p.id).look })) }));
    ws.send(this.overview()); c.ready = true; this.sendTerrain(c, 150); this.toast(`${name} ${old ? 'is back' : 'joined the crew'}`); this.cast({ t: 'player', id, name, look: c.look }); this.tellRoom(); if (this.undead) ws.send(JSON.stringify({ t: 'store', ...this.horde.store })); for (const f of w.fires) ws.send(JSON.stringify({ t: 'ev', e: 'fire', id: f.id, x: r2(f.x), y: r2(f.y), z: r2(f.z), r: f.r, s: r2(f.end - w.time) }));
  }
  overview() { // the whole valley at 4 m detail; full detail follows for what is near
    const T = this.w.T, S = N / COARSE + 1, buf = Buffer.alloc(4 + S * S * 3); buf[0] = MSG.INIT;
    for (let j = 0, i = 0; j < S; j++) for (let k = 0; k < S; k++, i++) { const q = Math.min(N - 1, j * COARSE) * N + Math.min(N - 1, k * COARSE); buf.writeUInt16LE(T.h[q] * H_SCALE | 0, 4 + i * 2); buf[4 + S * S * 2 + i] = this.flags[q]; } return buf;
  }
  sendTerrain(only, max = 22) { // each player gets the tiles near them, closest first; changes far away wait until they matter
    const T = this.w.T, { net } = T, dirty = []; for (let t = 0; t < NT * NT; t++) if (net[t]) { net[t] = 0; if (this.visible(t)) dirty.push(t); } for (const c of this.clients.values()) for (const t of dirty) if (!c.need[t]) c.need[t] = 2; // 1: never seen, 2: seen, but changed since
    for (const c of only ? [only] : this.clients.values()) {
      if (!c.ready || this.late(c)) continue; const at = this.w.pos(this.w.players.get(c.id)), list = []; c.at = at; for (let t = 0; t < NT * NT; t++) if (c.need[t]) { const d = Math.hypot((t % NT + 0.5) * TM - at.x, ((t / NT | 0) + 0.5) * TM - at.z); if (d < VIEW && (only || d < 55 || (this.frame + t * 5) % 90 === 0 || c.need[t] === 1)) list.push([d, t]); }
      if (!list.length) continue; list.sort((a, b) => a[0] - b[0]); list.length = Math.min(list.length, max); const C = TILE * TILE, S = 4 + C * 4, buf = Buffer.alloc(4 + list.length * S); buf[0] = MSG.TERRAIN; buf.writeUInt16LE(list.length, 2);
      list.forEach(([, t], q) => { c.need[t] = 0; let o = 4 + q * S; buf.writeUInt16LE(t, o); o += 4; const k0 = (t % NT) * TILE, j0 = (t / NT | 0) * TILE; for (let j = 0, e = 0; j < TILE; j++) for (let k = 0; k < TILE; k++, e++) { const i = (j0 + j) * N + k0 + k, h = T.h[i]; buf.writeUInt16LE(Math.max(0, Math.min(65535, h * H_SCALE | 0)), o + e * 2); buf[o + C * 2 + e] = h - T.rock[i] < 0.03 && T.rock0[i] - T.rock[i] > 0.02 ? 255 : Math.min(254, T.loose[i] * L_SCALE); /* 255: bare rock that has been worked */ buf[o + C * 3 + e] = this.flags[i] | (Math.abs(h - this.h0[i]) > 0.04 ? 128 : 0); } });
      c.ws.send(buf);
    }
  }
  visible(t) { // has this tile changed by more than a player could notice since it was last sent?
    const T = this.w.T, H = this.sentH ||= T.h.slice(), L = this.sentL ||= T.loose.slice(), k0 = (t % NT) * TILE, j0 = (t / NT | 0) * TILE; let big = false; for (let j = 0; j < TILE && !big; j++) for (let i = (j0 + j) * N + k0, e = i + TILE; i < e; i++) if (Math.abs(T.h[i] - H[i]) > 0.02 || Math.abs(T.loose[i] - L[i]) > 0.06) { big = true; break; }
    if (big) for (let j = 0; j < TILE; j++) { const i = (j0 + j) * N + k0; H.set(T.h.subarray(i, i + TILE), i); L.set(T.loose.subarray(i, i + TILE), i); } return big;
  }
  sendWater() {
    const { d } = this.w.W, enc = this.enc ||= new Uint8Array(NT * NT * WT * WT), { wetTile } = this.w.T.v, live = []; this.wasWet ||= new Uint8Array(NT * NT); const slow = this.frame % 60 === 0;
    for (let t = 0; t < NT * NT; t++) { if (!wetTile[t] && !this.wasWet[t]) continue; let any = 0; const k0 = (t % NT) * WT, j0 = (t / NT | 0) * WT, e0 = t * WT * WT; for (let j = 0, c = 0; j < WT; j++) for (let k = 0; k < WT; k++, c++) { const v = encDepth(d[(j0 + j) * 2 * N + (k0 + k) * 2]); enc[e0 + c] = v; if (v) any = 1; } live.push(t); this.wasWet[t] = any || this.wasWet[t] > 1 ? any * 200 + (this.wasWet[t] > 1 && !any ? this.wasWet[t] - 1 : 0) : 0; }
    for (const c of this.clients.values()) {
      if (!c.ready || this.late(c)) continue; const at = c.at || this.w.T.depot, cand = [];
      for (const t of live) { const dist = Math.hypot((t % NT + 0.5) * TM - at.x, ((t / NT | 0) + 0.5) * TM - at.z); if (dist > NEAR && !slow) continue; let diff = 0; const e0 = t * WT * WT; for (let q = 0; q < WT * WT; q++) { const v = enc[e0 + q], s = c.sent[e0 + q], x = Math.abs(v - s) + ((!v) !== (!s) ? 2 : 0); if (x > 1) diff += x; } if (diff) cand.push([diff / (30 + dist), t]); }
      if (!cand.length) continue; cand.sort((a, b) => b[0] - a[0]); const list = cand.slice(0, 90), S = 2 + WT * WT, buf = Buffer.alloc(4 + list.length * S); buf[0] = MSG.WATER; buf.writeUInt16LE(list.length, 2);
      list.forEach(([, t], q) => { const o = 4 + q * S, e0 = t * WT * WT; buf.writeUInt16LE(t, o); for (let e = 0; e < WT * WT; e++) buf[o + 2 + e] = c.sent[e0 + e] = enc[e0 + e]; }); c.ws.send(buf);
    }
  }
  sendState() {
    const w = this.w; while (w.events.length) { const e = w.events.shift(); if (e.e === 'note') { const c = this.clients.get(e.id); c?.ws.send(JSON.stringify({ t: 'toast', m: e.m, k: 'info' })); continue; } if (['ouch', 'turn', 'cured'].includes(e.e) && !e.npc) e.name = w.players.get(e.id)?.name; if (e.e === 'dead') { for (const c of this.clients.values()) { const a = c.at; if (c.ready && a && Math.hypot(a.x - e.x, a.z - e.z) < NEAR) c.ws.send(JSON.stringify({ ...e, t: 'ev' })); } continue; } this.cast({ ...e, t: 'ev' }); }
    for (const o of w.bodies) { const zz = o.b.isSleeping(); if (zz && o.rest) continue; const p = o.b.translation(), q = o.b.rotation(), s = o.sent ||= { x: 1e9, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 }, still = Math.abs(p.x - s.x) + Math.abs(p.y - s.y) + Math.abs(p.z - s.z) < 0.012 && Math.abs(q.x * s.qx + q.y * s.qy + q.z * s.qz + q.w * s.qw) > 0.99997; if (!still || zz !== !!o.rest) { Object.assign(s, { x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w }); if (!still) o.ver = (o.ver || 0) + 1; } o.rest = zz; }
    const j = this.job, person = p => { const t = w.pos(p), q = p.down > 0 ? p.b.rotation() : null; return [p.id, r2(t.x), r2(t.y), r2(t.z), r2(p.yaw), p.veh?.id || 0, +!!p.air, p.haul ? 8 : p.saw || 0, p.tool, q ? [r2(q.x), r2(q.y), r2(q.z), r2(q.w)] : 0, p.carry?.id || 0, r2(p.dirt), (p.swim ? 1 : 0) + (p.cheer > 0 || p.wave > w.time ? 2 : 0) + (p.scare > 0 ? 4 : 0) + (p.ride ? 8 : 0) + (p.emote || 0) * 16, ...(p.z || p.inf > 0 ? [p.z ? 1 : 1 + Math.ceil(p.inf)] : [])]; };
    const base = { t: 's', at: Math.round(performance.now()), p: [...w.players.values()].map(person),
      v: w.vehicles.map(v => ({ i: v.id, x: xf(v.b), j: JOINT_NAMES[v.type].map(n => r3(v.j[n])), l: r2(v.load), h: r2(v.hload), r: r2(v.rpm), d: r2(v.digging), o: r2(v.pour), st: r2(v.steer), s: r2(v.spd || 0), k: r2(v.slip), a: v.driver?.id || 0, e: v.seat | (v.legs ? 2 : 0) | (v.grab || v.tree ? 4 : 0) | (v.hitting ? 8 : 0) | (v.scrape ? 16 : 0) | (v.stuck ? 32 : 0), w: v.wheels.map(q => r2(q.c)) })),
      c: w.cables.map(c => { const A = w.anchorPos(c.a), B = c.b ? w.anchorPos(c.b) : c.p.b.translation(); return [c.id, r2(A.x), r2(A.y), r2(A.z), r2(B.x), r2(B.y), r2(B.z), r2(c.len), c.tension > (c.kind === 'rope' ? 200 : 2e4) ? 1 : 0, { cable: 0, rope: 1, chain: 2 }[c.kind] || 0, c.p?.id || 0]; }),
      g: { ph: j.phase, t: Math.round(j.t), lv: j.level, q: Math.round(j.q || 0), rain: r2(j.rain || 0), wet: r2(w.T.wet), hs: j.wet.join(''), ms: r2(w.T.v.ctrl[CTRL.ms]), jb: this.tasks.list(), jd: this.tasks.done, nx: this.opts.mode === 'storms' && j.phase === 'free' ? Math.ceil(j.next || 0) : 0, tod: Math.round(this.clock / DAY * 1e4) / 1e4 } }; if (this.frame % 60 === 0) base.st = this.board(); if (this.undead && this.phase === 'play') base.g.z = this.horde.state(this.clock / DAY, DAY);
    const slow = this.frame % 6 === 0, dead = slow ? w.zombies.map(q => { const t = q.b.translation(); return [t, [q.id, q.z.kind, r2(t.x), r2(t.y), r2(t.z), r2(q.yaw), (q.saw === 9 ? 1 : 0) + (q.down > 0 ? 2 : 0) + (q.burn > 0 ? 4 : 0)]]; }) : [];
    const npc = w.npcs.map(p => [p.b.translation(), person(p)]);
    for (const c of this.clients.values()) { if (!c.ready || this.late(c) && base.at - c.out < 1500) continue; c.out = base.at; const at = c.at || w.T.depot, b = [];
      for (const o of w.bodies) { if (c.seen.get(o.id) === o.ver) continue; const t = o.b.translation(); if (Math.abs(t.x - at.x) > NEAR || Math.abs(t.z - at.z) > NEAR) continue; c.seen.set(o.id, o.ver); b.push([o.id, ...xf(o.b)]); }
      const me = w.players.get(c.id), pr = me.prog && w.time - me.prog.t < 0.7 ? [me.prog.n, r2(me.prog.v)] : 0, am = w.aim(me), ar = me.arms ? Object.entries(me.arms).map(([n, a]) => [+n, a[0], a[1]]) : undefined, rl = me.reT && me.reTool === me.tool ? r2(1 - (me.reT - w.time) / TOOLS[me.tool].reload) : undefined; c.ws.send(JSON.stringify({ ...base, b, pr, am, ar, rl, ...(slow && this.undead ? { z: dead.filter(([t]) => Math.hypot(t.x - at.x, t.z - at.z) < NEAR).map(q => q[1]) } : null), n: npc.filter(([t]) => Math.hypot(t.x - at.x, t.z - at.z) < NEAR).map(q => q[1]) })); }
  }
  onMsg(c, m) {
    const w = this.w, p = w.players.get(c.id); if (!p) return; if (Number.isFinite(m.at)) c.ack = m.at; const host = c.id === this.host;
    if (m.t === 'chat') { const now = Date.now(), s = clean(m.m, 160); c.said = c.said.filter(t => now - t < 6000); if (!s) return; if (c.said.length > 4) return c.ws.send(JSON.stringify({ t: 'toast', m: 'Slow down a little', k: 'info' })); c.said.push(now); const o = { t: 'chat', id: c.id, name: c.name, m: s }; this.log.push(o); if (this.log.length > 25) this.log.shift(); return this.cast(o); }
    if (m.t === 'rtc') { const to = this.clients.get(m.to); if (to?.ready && m.d) to.ws.send(JSON.stringify({ t: 'rtc', from: c.id, d: m.d })); return; }
    if (m.t === 'mic') { c.mic = whole(m.s, 2); return this.tellRoom(); }
    if (m.t === 'look') { c.look = this.lookOf(m.l, c.id); this.cast({ t: 'look', id: c.id, look: c.look }); return this.tellRoom(); }
    if (m.t === 'ready') { c.isReady = !!m.on; return this.tellRoom(); }
    if (m.t === 'opt') { if (host && m.o && typeof m.o === 'object') { this.setup(m.o); this.tellRoom(); } return; }
    if (m.t === 'start') { if (host) this.start(); return; }
    if (m.t === 'host') { if (host && this.clients.has(m.id)) { this.newHost(m.id); this.tellRoom(); } return; }
    if (m.t === 'kick') { const k = this.clients.get(m.id); if (host && k && k !== c) { if (k.token) this.banned.add(k.token); k.ws.send(JSON.stringify({ t: 'full', m: 'The host removed you from this game.' })); k.ws.close(); } return; }
    if (this.phase !== 'play') return; if (m.t === 'save') { if (host && !(this.asked > Date.now())) { this.asked = Date.now() + 2000; this.save(() => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify({ t: 'saved' })); }); } else c.ws.send(JSON.stringify({ t: 'saved' })); return; }
    if (m.t === 'skip') { if (host && this.undead && this.horde.phase === 'day' && !this.horde.over && this.clock / DAY < 0.8) { this.clock = 0.8 * DAY; this.toast('The host skipped to the night', 'bad'); } return; }
    if (m.t === 'again') { if (host && this.undead && this.horde.over) { this.clock = DAY * 0.12; this.horde.again(); for (const k of this.known.values()) { k.arms = null; k.bit = 0; } /* whoever is away starts afresh too */ this.nextSave = 3; this.toast('A new week begins. Night 1 is coming'); } return; }
    if (p.z && !['in', 'emote', 'wave', 'ping'].includes(m.t)) return; // a player who has turned can only walk and bite
    if (m.t === 'arm') { if (this.undead && Number.isInteger(m.n) && m.n >= ARMS && TOOLS[m.n] && w.arm(p, m.n, this.horde.store)) this.tellStore(); return; }
    if (m.t === 'reload') { w.reload(p); return; }
    if (m.t === 'give') { if (!this.undead || p.veh) return; if (w.mate(p)) { const g = w.give(p); if (g) { const K = TOOLS[g.n], what = K.mag ? `${g.k} rounds for the ${K.name.toLowerCase()}` : `${g.k} ${K.name.toLowerCase()}${g.k > 1 && K.id !== 'cure' ? 's' : ''}`; w.note(p, `You gave ${g.to.name} ${what}`); w.note(g.to, `${p.name} gave you ${what}`); } return; } const now = Date.now(); if (now - (p.begged || 0) < 4000) return; p.begged = now; const K = TOOLS[p.tool], t = w.pos(p), gun = K.arm === 'gun' || K.arm === 'rocket'; this.cast({ t: 'say', id: c.id, m: gun ? `I need ${K.name.toLowerCase()} rounds!` : K.arm ? `I need a ${K.name.toLowerCase()}!` : 'I need ammunition!' }); this.toast(`${p.name} needs ${gun ? K.name.toLowerCase() + ' rounds' : K.arm ? 'a ' + K.name.toLowerCase() : 'ammunition'}`); this.cast({ t: 'ping', id: c.id, x: t.x, y: t.y, z: t.z }); return; }
    if (m.t === 'in') { const i = p.in; i.mx = clampN(m.mx); i.mz = clampN(m.mz); if (Number.isFinite(m.yaw)) i.yaw = m.yaw; i.a = [0, 1, 2, 3, 4, 5].map(k => clampN(m.a?.[k])); i.run = !!m.run; i.jump = !!m.jump; i.brake = !!m.brake; i.auto = !!m.auto; i.reel = clampN(m.reel); i.free = !!m.free; i.r = null; const r = m.r; if (Array.isArray(r) && r.length === 6 && r.every(Number.isFinite)) { const t = w.pos(p), l = Math.hypot(r[3], r[4], r[5]); if (l > 0.5 && l < 2 && Math.hypot(r[0] - t.x, r[1] - t.y, r[2] - t.z) < 12) i.r = [r[0], r[1], r[2], r[3] / l, r[4] / l, r[5] / l]; } if (p.veh) p.veh.seat = m.seat ? 1 : 0; }
    else if (m.t === 'use') { if (!p.veh && !p.down && this.greet(p)) return; w.use(p); } else if (m.t === 'hook') w.hook(p); else if (m.t === 'grab') { if (p.veh) w.toggleGrab(p.veh); else if (!p.down) p.carry ? w.putBack(p) || w.drop(p) : w.pickUp(p); } else if (m.t === 'turn') { if (p.carry && Number.isFinite(m.d)) p.turn = ((p.turn || 0) + Math.max(-1.6, Math.min(1.6, m.d))) % (Math.PI * 2); } else if (m.t === 'tip') { if (p.carry) p.tip = ((p.tip || 0) + 1) % 6; } else if (m.t === 'take') { if (Number.isInteger(m.n) && SUPPLY[m.n]) w.take(p, m.n); } else if (m.t === 'flip') w.flip(p);
    else if (m.t === 'tool') { if (Number.isInteger(m.n) && m.n >= 0 && TOOLS[m.n] && (m.n < ARMS || w.owns(p, m.n))) { p.tool = m.n; p.work = 0; p.reT = 0; p.spin = 0; p.cureT = 0; if (m.n) w.drop(p); } } else if (m.t === 'wave') p.wave = w.time + 1.6; else if (m.t === 'emote') { if (!p.veh && !p.ride && !p.down) { p.emote = whole(m.n, EMOTES.length - 1); if (p.emote === 1) { p.wave = w.time + 1.6; p.emote = 0; } } } else if (m.t === 'horn') { const now = Date.now(); if (p.veh && now - (p.honked || 0) > 350) { p.honked = now; const t = w.pos(p); this.cast({ t: 'horn', v: p.veh.id }); this.town.honk(t.x, t.z); } }
    else if (m.t === 'storm') { if (host || this.opts.mode === 'free') this.startStorm(); } else if (m.t === 'ping') { const now = Date.now(); if (now - (p.pinged || 0) > 400 && [m.x, m.y, m.z].every(Number.isFinite)) { p.pinged = now; this.cast({ t: 'ping', id: c.id, x: m.x, y: m.y, z: m.z }); } }
    else if (m.t === 'spawn' && m.type === 'stock') this.spawnStock(p); else if (m.t === 'spawn' && Object.hasOwn(MACHINES, m.type)) this.spawn(m.type, p);
  }
  lookOf(l, id) { return Array.isArray(l) && l.length === 3 ? [whole(l[0], 5), whole(l[1], 11), whole(l[2], 7)] : [(id - 1) % 4, (id - 1) % 8, 0]; }
  greet(p) { // talk to whoever is right in front of you; people with a job hand it over
    if (this.horde.phase === 'night' && this.undead) return false; const t = p.b.translation(); let best = null, bd = 2.6; for (const n of this.w.npcs) { const a = n.b.translation(), d = Math.hypot(a.x - t.x, a.z - t.z); if (d < bd && !n.down && !n.z) { bd = d; best = n; } } if (!best) return false;
    const j = best.npc.job && this.tasks.all[best.npc.job]; best.quiet = 0; if (j && !j.over) { const fresh = this.tasks.start(j.id); this.town.talk(best, j.ask, 2); if (fresh) this.cast({ t: 'task', id: j.id }); } else this.town.talk(best, j ? j.thanks : ['Nice machine, that.', 'Keep that river in its bed, please.', 'I waved at a digger once. It waved back.', 'Barb at the depot always has work.', 'If it rains, I am off up the hill.'], 2); return true;
  }
  spawnStock(p) { // another pallet of building supplies, on the depot yard
    const w = this.w, d = w.T.depot; if (w.bodies.filter(o => o.type === 'stock').length >= 10) return this.toast('10 supply pallets are already out', 'bad');
    for (let a = 0; a < 12; a++) { const x = d.x - 9 + (a % 6) * 3.2, z = d.z + 16 + (a / 6 | 0) * 2.6; if (w.bodies.every(o => { const t = o.b.translation(); return Math.hypot(t.x - x, t.z - z) > 1.7; }) && w.vehicles.every(v => { const t = v.b.translation(); return Math.hypot(t.x - x, t.z - z) > 4.5; }) && [...w.players.values()].every(q => { const t = w.pos(q); return Math.hypot(t.x - x, t.z - z) > 1.6; })) { const o = w.addProp('stock', x, z, 0); this.cast({ t: 'ev', e: 'body', body: w.describe(o) }); return this.toast(`${p.name} brought in: building supplies`); } } this.toast('No free space at the depot', 'bad');
  }
  spawn(type, p) {
    const w = this.w, d = w.T.depot; if (w.vehicles.length >= MAX_VEHICLES) return this.toast(`The depot is empty: ${MAX_VEHICLES} machines are already out`, 'bad');
    for (let r = 0; r < 3; r++) for (let a = 0; a < 5; a++) { const x = d.x - 14 + a * 7, z = d.z - 10 + r * 10; if (w.vehicles.every(v => { const t = v.b.translation(); return Math.hypot(t.x - x, t.z - z) > 6.5; }) && w.bodies.every(o => { const t = o.b.translation(); return Math.hypot(t.x - x, t.z - z) > 3; }) && [...w.players.values(), ...w.npcs].every(q => { const t = w.pos(q); return Math.hypot(t.x - x, t.z - z) > 4; })) { const v = w.addVehicle(type, x, z, Math.PI); this.cast({ t: 'ev', e: 'vehicle', id: v.id, type }); return this.toast(`${p.name} brought in: ${MACHINES[type].name}`); } }
    this.toast('No free space at the depot. Move a machine first', 'bad');
  }
}
