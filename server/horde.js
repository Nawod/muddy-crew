// Zombie nights. By day the crew digs in; at midnight the undead come out of the woods and walk to whoever is still warm.
// They use the same bodies as everybody else, so walls, slopes, water, machines and falling logs stop or crush them.
import RAPIER from '@dimforge/rapier3d-compat';
import { KINDS, NIGHTS, MIDNIGHT, DUSK, SIDES, WEAPONS } from '../shared/weapons.js'; import { TOOLS, ARMS } from '../shared/tools.js'; import { STRUCT } from '../shared/structures.js'; import { Flow } from './flow.js';
const hyp = Math.hypot, pick = a => a[Math.floor(Math.random() * a.length)], clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const ALIVE = 36, WAVE = 80, AT_ONCE = 100; // most on their feet at a time, seconds over which a night's crowd arrives, most in one night
const FIRST = { guns: [8, 4, 3, 3, 2, 1, 1, 0, 0, 0, 0], ammo: [10, 8, 6, 6, 4, 4, 3, 5, 4, 4, 4] }, DAILY = { guns: [0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], ammo: [6, 6, 5, 5, 3, 3, 2, 4, 3, 3, 3] };
const CRY = ['Help!', 'They are here!', 'Get it off me!', 'Behind you!', 'I knew we should have moved!', 'Not the cardigan!'], BIT = ['It bit me!', 'I do not feel so good...', 'Ow! Was that a tooth?'], THANKS = ['I feel much better. Did I bite anyone?', 'Thank you! I had such a strange dream.', 'Is that my arm? Oh good.'], GROAN = ['Uuurgh...', 'Braaains...', 'Hrrrng.'];
export class Horde {
  constructor(world, town, io) { this.w = world; this.town = town; this.io = io; this.reset(); }
  reset() { this.night = 1; this.phase = 'day'; this.left = 0; this.came = 0; this.next = 0; this.siege = new Map(); this.store = this.stock(FIRST); this.choose(); this.over = null; this.w.killed = 0; }
  get crew() { return Math.max(1, this.w.players.size); }
  stock(d) { const k = 0.6 + 0.4 * this.crew; return { guns: d.guns.map(n => Math.round(n * Math.max(1, k * 0.7))), ammo: d.ammo.map(n => Math.round(n * k)) }; }
  choose() { const n = Math.min(4, [1, 1, 2, 2, 3, 4][this.night] || 4), all = [0, 1, 2, 3].sort(() => Math.random() - 0.5); this.sides = all.slice(0, n).sort(); }
  get size() { return Math.min(AT_ONCE, Math.round((7 + 6 * this.night) * (0.65 + 0.35 * this.crew))); }
  get townsfolk() { return this.w.npcs.filter(p => !p.local); }
  start() { // zombies switched on: hand out the kit and open the stores
    if (this.on) return; this.on = true; const w = this.w; if (!w.bodies.some(o => o.type === 'armory')) { const t = w.T.town, d = w.T.depot; for (const [x, z, a] of [[t.x + 25.5, 378.5, 0.1], [d.x - 11.5, d.z + 3.5, Math.PI / 2]]) { const o = w.addProp('armory', x, z, a); w.events.push({ e: 'body', body: w.describe(o) }); } } for (const p of w.players.values()) if (!p.arms) w.issue(p); this.io.store();
  }
  stop() { if (!this.on) return; this.on = false; this.clear(); const w = this.w; for (const p of w.people()) { if (p.z || p.inf) w.heal(p); if (!p.npc) { p.arms = null; if (p.tool >= ARMS) p.tool = 0; } } for (const o of w.bodies.filter(o => ['armory', 'mine', 'grenade', 'firebomb'].includes(o.type))) w.removeBody(o); this.reset(); this.town.guard = null; }
  clear() { const w = this.w; for (const q of [...w.zombies]) w.removeZombie(q); this.left = 0; w.hunting = false; w.shots.length = 0; for (const f of w.fires) w.events.push({ e: 'fireout', id: f.id }); w.fires.length = 0; }
  again() { this.clear(); for (const p of this.w.people()) { if (p.z || p.inf) this.w.heal(p); if (!p.npc) this.w.issue(p); } this.reset(); this.io.store(); }

  // ---- ten times a second ------------------------------------------------------------------------
  step(clock, dt = 0.1) { // clock: 0..1 of a day. Returns a new clock when the night is cut short
    const w = this.w; this.clock = clock; if (!this.on || this.over) { this.town.guard = null; return; } const attack = clock >= MIDNIGHT, late = clock > DUSK - 0.03; this.dt = dt;
    if (attack && this.phase === 'day') this.midnight(); else if (!attack && this.phase === 'night' && clock < 0.5) this.dawn(); if (this.over) return;
    this.town.guard = late || this.phase === 'night' ? p => this.citizen(p) : null; if (late && !this.warned) { this.warned = true; this.io.toast('It is getting dark. The town is gathering at the square', 'bad'); } if ((late || attack) && w.tick % (attack ? 90 : 300) < 6 || !this.home) this.chart(attack);
    for (const p of w.people()) if (p.inf > 0) { p.inf -= dt; if (p.inf <= 0) { p.inf = 0; w.turn(p); if (p.npc) this.town.talk(p, GROAN, 0); } } for (const [v, s] of this.siege) if ((s - dt * 0.4) <= 0) this.siege.delete(v); else this.siege.set(v, s - dt * 0.4);
    if (this.phase === 'night') this.arrive(dt); this.air = [...w.victims()]; for (const q of [...w.foes()]) if (!w.players.has(q.id)) this.think(q, dt); this.verdict(); if (this.over) return;
    if (this.phase === 'night' && !this.left && !w.zombies.length && clock < 0.975) { this.io.toast('Nothing moves out there any more. The rest of the night stays quiet'); return 0.98; }
  }
  midnight() { this.phase = 'night'; this.w.hunting = true; this.left = this.came = this.size; this.next = 0; this.io.toast(`Midnight. ${this.left} of them, from the ${this.sides.map(s => SIDES[s]).join(' and the ')}`, 'bad'); this.io.cast({ t: 'night', on: 1, n: this.night }); }
  dawn() { // the sun does the rest
    const w = this.w; this.phase = 'day'; w.hunting = false; this.left = 0; for (const q of w.zombies) { q.burn = 9; q.z.hp = Math.min(q.z.hp, 5 + Math.random() * 160); } this.warned = false; const safe = this.townsfolk.filter(p => !p.z).length; if (this.night >= NIGHTS) return this.finish('won');
    this.night++; const s = this.stock(DAILY); this.store.guns = this.store.guns.map((n, i) => n + s.guns[i]); this.store.ammo = this.store.ammo.map((n, i) => n + s.ammo[i]); this.choose(); this.io.store(); this.io.cast({ t: 'night', on: 0, n: this.night, safe, all: this.townsfolk.length }); this.io.toast(`Sunrise. You held night ${this.night - 1} of ${NIGHTS}. New ammunition is in the stores`);
  }
  finish(how) { this.over = how; const all = this.townsfolk; this.io.over({ how, night: this.night, safe: all.filter(p => !p.z).length, total: all.length }); this.clear(); for (const p of this.w.people()) if (p.z || p.inf) this.w.heal(p); this.town.guard = null; }
  verdict() { const ps = [...this.w.players.values()]; if (ps.length && ps.every(p => p.z)) return this.finish('crew'); if (this.townsfolk.every(p => p.z)) this.finish('town'); }
  chart(attack) { // maps for the undead and for the townspeople
    const w = this.w; if (!this.flow) { const T = w.T, solids = T.houses.map(h => ({ ...h, hx: 4.2, hz: 3.4 })); for (const s of T.structs) if (['shop', 'chapel', 'barn', 'silo', 'office'].includes(s.type)) for (const [x, , z, hx, , hz] of STRUCT[s.type].boxes) solids.push({ x: s.x + x * Math.cos(s.yaw) + z * Math.sin(s.yaw), z: s.z - x * Math.sin(s.yaw) + z * Math.cos(s.yaw), yaw: s.yaw, hx, hz }); this.flow = new Flow(w, solids); this.home = new Flow(w, solids); }
    if (!attack || w.tick % 600 < 6 || !this.home.ready) { this.home.survey(() => 6000); this.home.spread([{ x: w.T.town.x + 28.5, z: 382 }]); }
    if (attack) { const goals = [...w.victims()].map(p => w.pos(p)).concat([...w.players.values()].filter(p => p.veh).map(p => w.pos(p))).filter(p => this.flow.inside(p.x, p.z, 2)); this.flow.survey(o => (o.kind === 'rock' && o.b.mass() > 700) || o.type === 'barrier' || o.type === 'armory' ? 2500 : Math.min(2400, 40 + w.tough(o) * 0.6)); this.flow.spread(goals.length ? goals : [{ x: w.T.town.x + 28.5, z: 382 }]); }
  }
  arrive(dt) {
    const w = this.w; this.next -= dt; if (!this.left || this.next > 0 || w.zombies.length >= ALIVE) return; this.next = WAVE / this.came * (0.6 + Math.random() * 0.8); const s = pick(this.sides), [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][s], f = this.flow, T = w.T;
    for (let n = 0; n < 14; n++) { const a = (Math.random() - 0.5) * 70, d = 80 - n * 2, x = f.cx + dx * d + dz * a, z = f.cz + dz * d + dx * a; if (w.W.depthAt(x, z) > 0.3 || T.normalAt(x, z).y < 0.72 || [...w.players.values()].some(p => { const t = w.pos(p); return hyp(t.x - x, t.z - z) < 22; }) || w.bodies.some(o => { const t = o.b.translation(); return hyp(t.x - x, t.z - z) < o.r + 1.6; })) continue;
      const r = Math.random(), N = this.night; w.addZombie(N >= 3 && r < 0.04 + N * 0.015 ? 2 : N >= 2 && r < 0.1 + N * 0.07 ? 1 : 0, x, z); this.left--; return; }
  }

  // ---- one of them ---------------------------------------------------------------------------------
  think(q, dt) {
    const w = this.w, t = q.b.translation(), i = q.in, Z = q.z; i.jump = false; q.saw = 0; if (q.down > 0) { i.mz = 0; return; } if (this.phase !== 'night') return this.shuffle(q, t, dt);
    q.look = (q.look || 0) - dt; if (q.look <= 0) { q.look = 0.35 + Math.random() * 0.3; q.prey = this.scent(q, t); } let p = q.prey; if (p && (p.z || p.inf > 0 || p.safe > w.time || !w[p.npc ? 'npcs' : 'players'][p.npc ? 'includes' : 'has'](p.npc ? p : p.id))) p = q.prey = null;
    let gx = 0, gz = 0, go = false; if (p) { const a = w.pos(p), dx = a.x - t.x, dz = a.z - t.z, d = hyp(dx, dz) || 1, near = p.veh ? p.veh.M.half[0] + 1.5 : 1.2 * Z.size + 0.15; gx = dx / d; gz = dz / d; go = true;
      if (d < near + (p.veh ? p.veh.M.half[2] - p.veh.M.half[0] : 0) && Math.abs(a.y - t.y) < (p.veh ? 3 : 1.5)) { i.mz = 0; i.yaw = q.yaw = Math.atan2(gx, gz); q.saw = 9; q.bite = (q.bite || 0) + dt; q.stuck = 0; if (q.bite > 0.7) { q.bite = -0.5; if (p.veh) this.pound(q, p); else if (w.infect(p, q)) { if (p.npc) { p.quiet = 0; this.town.talk(p, BIT, 1); } else this.io.toast(`${p.name} was bitten! A cure within 25 seconds stops it`, 'bad'); q.prey = null; } } return; } }
    q.bite = Math.max(0, (q.bite || 0) - dt); if (!go) { const f = this.flow.way(t.x, t.z); if (f) { gx = f.x; gz = f.z; } else { const h = w.T.town, dx = h.x + 14 - t.x, dz = h.z - t.z, d = hyp(dx, dz) || 1; gx = dx / d; gz = dz / d; } }
    const m = hyp(t.x - (q.lx ?? t.x), t.z - (q.lz ?? t.z)); q.lx = t.x; q.lz = t.z; q.stuck = m < Z.pace * dt * 0.35 ? (q.stuck || 0) + dt : Math.max(0, (q.stuck || 0) - dt * 2); q.gx = gx; q.gz = gz; if (q.sideT > 0) { q.sideT -= dt; [gx, gz] = [gx * 0.2 + gz * q.side, gz * 0.2 - gx * q.side]; } else if (q.stuck > 0.4) { if (this.blocked(q, t, gx, gz, dt)) { i.mz = 0.25; i.yaw = Math.atan2(gx, gz); return; } if (q.sideT > 0) [gx, gz] = [gz * q.side, -gx * q.side]; }
    i.mz = 1; i.mx = 0; i.yaw = Math.atan2(gx, gz) + Math.sin(w.time * 1.3 + q.id) * 0.12;
  }
  scent(q, t) { let best = null, bd = 13; for (const p of this.air) { const a = this.w.pos(p), d = hyp(a.x - t.x, a.z - t.z); if (d < bd && !p.z && (d < 2.2 || this.sees(q, t, a, d))) { bd = d; best = p; } } if (!best || bd > 6) for (const p of this.w.players.values()) if (p.veh && !p.z) { const a = this.w.pos(p), d = hyp(a.x - t.x, a.z - t.z); if (d < Math.min(bd, 12)) { bd = d; best = p; } } return best; }
  sees(q, t, a, d) { const y0 = t.y - 0.1, h = this.w.P.castRay(new RAPIER.Ray({ x: t.x, y: y0, z: t.z }, { x: (a.x - t.x) / d, y: (a.y - 0.1 - y0) / d, z: (a.z - t.z) / d }), Math.max(0.1, d - 0.8), true, undefined, 0xffff0000 | (0xffff & ~8), undefined, q.b); return !h; }
  blocked(q, t, gx, gz, dt) { // what is in the way: jump it, claw at it, dig at it or go round it. True while it is at work
    const w = this.w, k = q.z.size, far = 1.05 * k + 0.15, ray = y => w.P.castRay(new RAPIER.Ray({ x: t.x, y: t.y + y * k, z: t.z }, { x: gx, y: 0, z: gz }), far, true, undefined, 0xffff0000 | (0xffff & ~8), undefined, q.b), hi = ray(0.3) || ray(0.75), lo = ray(-0.15) || ray(-0.6), h = hi || lo; if (!h) { if (q.stuck > 1.2) { q.stuck = 0; q.side = Math.random() < 0.5 ? 1 : -1; q.sideT = 0.5 + Math.random() * 0.5; } return false; }
    if (!hi && q.stuck < 2.6) { q.in.jump = true; return false; } const o = w.own.get(h.collider.parent()?.handle), dirt = w.tileSet.has(h.collider.handle); q.saw = 9; q.swing = (q.swing || 0) + dt; if (q.swing < 0.7) return true; q.swing = 0;
    const did = dirt ? w.clawDirt(q, { x: t.x + gx * (h.timeOfImpact + 0.3), z: t.z + gz * (h.timeOfImpact + 0.3) }) : o ? w.maul(o, KINDS[q.z.kind].hit, { x: gx, y: 0, z: gz }) : false; if (did) { if (dirt) q.in.jump = Math.random() < 0.4; return true; } q.side = -(q.side || (Math.random() < 0.5 ? 1 : -1)); q.sideT = 1.2 + Math.random() * 1.6; q.stuck = 0; return false;
  }
  pound(q, p) { // a cab keeps you safe only for so long
    const v = p.veh, s = (this.siege.get(v) || 0) + (q.big ? 4 : 1); this.w.say('clang', this.w.pos(p), 0.6); if (s < 8) { this.siege.set(v, s); if (s > 4) this.w.note(p, 'They are breaking into the cab! Drive!'); return; } this.siege.delete(v); this.w.leave(p); this.w.knock(p, 1, { x: 1, y: 0, z: 0 }); this.io.toast(`${p.name} was dragged out of the ${v.M.name.toLowerCase()}`, 'bad'); }
  shuffle(q, t, dt) { // daylight: those who were bitten stand about and groan
    const i = q.in; q.idle = (q.idle || 0) - dt; if (q.idle <= 0) { q.idle = 2 + Math.random() * 5; q.amble = Math.random() < 0.45; const h = this.w.T.town, home = hyp(h.x + 20 - t.x, 384 - t.z) > 26; q.dir = home ? Math.atan2(h.x + 20 - t.x, 384 - t.z) : Math.random() * 6.28; if (q.npc && q.z.kind === 3 && Math.random() < 0.2) this.town.talk(q, GROAN, 6); } i.mz = q.amble ? 0.4 : 0; i.mx = 0; if (q.amble) i.yaw = q.dir; }
  citizen(p) { // where one of the townspeople should be heading right now, or null to stay put
    const w = this.w, t = p.b.translation(); let nd = 8, n = null; if (this.phase === 'night') for (const q of w.foes()) { if (q.down > 0) continue; const a = q.b.translation(), d = hyp(a.x - t.x, a.z - t.z); if (d < nd && Math.abs(a.y - t.y) < 2.5) { nd = d; n = a; } }
    const hx = w.T.town.x + 28.5 - t.x, hz = 382 - t.z, hd = hyp(hx, hz) || 1; if (n) { if (nd < 5) this.town.talk(p, CRY, 9); if (p.frozen === undefined || w.time > p.frozen + 9) p.frozen = Math.random() < 0.3 ? w.time : w.time - 5; if (w.time - p.frozen < 1.8) return { x: 0, z: 0, go: false }; const x = (t.x - n.x) / nd + hx / hd * Math.min(0.5, hd / 30), z = (t.z - n.z) / nd + hz / hd * Math.min(0.5, hd / 30), l = hyp(x, z) || 1; return { x: x / l, z: z / l, go: true, run: nd < 3.5 }; }
    if (hd < 5 + (p.id % 4)) return { x: 0, z: 0, go: false }; const f = this.home?.way(t.x, t.z); return f ? { x: f.x, z: f.z, go: true, run: this.phase === 'night' || hd > 30 } : { x: hx / hd, z: hz / hd, go: true, run: true };
  }
  state(clock, day) { const all = this.townsfolk; return [this.night, this.over ? 2 : this.phase === 'night' ? 1 : 0, Math.max(0, Math.round(((this.phase === 'night' ? 1 : MIDNIGHT) - clock) * day)), this.left + this.w.zombies.length, all.filter(p => !p.z).length, all.length, this.sides.reduce((s, k) => s | 1 << k, 0)]; }
  save() { return { on: !!this.on, night: this.night, phase: this.phase, left: this.left + this.w.zombies.length, came: this.came, sides: this.sides, store: this.store, over: this.over }; }
  load(s) { const n = (v, a, b) => clamp(Math.round(+v) || 0, a, b), list = (a, len, top) => Array.from({ length: len }, (_, i) => n(a?.[i], 0, top)); this.night = n(s.night, 1, NIGHTS); this.phase = s.phase === 'night' ? 'night' : 'day'; this.left = n(s.left, 0, AT_ONCE); this.came = Math.max(1, n(s.came, 0, AT_ONCE)); const k = (Array.isArray(s.sides) ? s.sides : []).filter(v => [0, 1, 2, 3].includes(v)); this.sides = k.length ? [...new Set(k)] : [0]; this.store = { guns: list(s.store?.guns, WEAPONS.length, 99), ammo: list(s.store?.ammo, WEAPONS.length, 999) }; this.over = ['won', 'crew', 'town'].includes(s.over) ? s.over : null; this.w.hunting = this.phase === 'night' && !this.over; }
}
