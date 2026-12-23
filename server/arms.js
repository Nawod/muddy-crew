// Guns, bombs, bites and cures. Everything here is worked out on the server: a client only says where it looks and that the
// trigger is down. Bullets are rays, so a wall, a machine or a pile of dirt stops them.
import RAPIER from '@dimforge/rapier3d-compat';
import { TOOLS, T_, ARMS } from '../shared/tools.js'; import { KINDS, BIG_GUNS } from '../shared/weapons.js';
const DT = 1 / 60, GROUND = 1, SOLID = 2, HULL = 4, TOOL = 16, FIXED = 32, ALL = 0xffff, SOLIDS = (ALL << 16) | GROUND | SOLID | HULL | TOOL | FIXED;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, r2 = v => Math.round(v * 100) / 100, P2 = p => ({ x: r2(p.x), y: r2(p.y), z: r2(p.z) });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }), sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }), mulS = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s }), dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z, len = a => Math.hypot(a.x, a.y, a.z);
export const INFECT = { crew: 25, town: 12 }, SAFE = 12; // seconds between a bite and turning; how long a cure protects

export const Arms = {
  *people() { yield* this.players.values(); yield* this.npcs; },
  *foes() { yield* this.zombies; for (const p of this.people()) if (p.z) yield p; },
  *victims() { for (const p of this.people()) if (!p.z && !p.inf && !(p.safe > this.time)) yield p; },

  // ---- carrying weapons ------------------------------------------------------------------------
  issue(p) { p.arms = {}; p.arms[T_.pistol] = [12, 24]; p.arms[T_.cure] = [0, 1]; },
  owns(p, n) { const a = p.arms?.[n]; return !!a && (TOOLS[n].arm === 'gun' || TOOLS[n].arm === 'rocket' || a[1] > 0); },
  room(p, n) { const a = p.arms?.[n]; return TOOLS[n].carry - (a?.[1] || 0); },
  arm(p, n, store) { // take a gun, or a box of ammunition for one, out of the store
    const K = TOOLS[n], gun = K?.arm === 'gun' || K?.arm === 'rocket'; if (!K?.arm || !p.arms || p.z || p.down > 0 || p.veh || p.ride) return false; if (!this.armoryNear(p)) { this.note(p, 'Go to a weapon store for that'); return false; }
    if (gun && !p.arms[n]) {
      if (!(store.guns[n - ARMS] > 0)) { this.note(p, `No ${K.name.toLowerCase()} left in the store`); return false; } const big = Object.keys(p.arms).map(Number).filter(k => TOOLS[k].big);
      if (K.big && big.length >= BIG_GUNS) { const old = big.includes(p.tool) ? p.tool : big[0], a = p.arms[old]; store.guns[old - ARMS]++; store.ammo[old - ARMS] += Math.floor((a[0] + a[1]) / TOOLS[old].pack); delete p.arms[old]; this.note(p, `You put the ${TOOLS[old].name.toLowerCase()} back: two big guns is all one back can take`); }
      store.guns[n - ARMS]--; p.arms[n] = [K.mag, 0]; this.drop(p); p.tool = n; p.reT = 0; this.say('load', p.b.translation(), 0.6); return true;
    }
    const free = this.room(p, n); if (free <= 0) { this.note(p, `You cannot carry more ${gun ? 'rounds for it' : 'of those'}`); return false; } if (!(store.ammo[n - ARMS] > 0)) { this.note(p, `The store is out of ${gun ? `${K.name.toLowerCase()} rounds` : K.name.toLowerCase() + 's'}`); return false; }
    store.ammo[n - ARMS]--; (p.arms[n] ||= [0, 0])[1] += Math.min(free, K.pack); this.say('load', p.b.translation(), 0.4); return true;
  },
  armoryNear(p, r = 3.6) { const t = p.b.translation(); return this.bodies.find(o => o.type === 'armory' && len(sub(o.b.translation(), t)) < r); },
  mate(p, r = 3) { // the crew member right in front of p
    const t = p.b.translation(), f = this.ahead(p, 1); let best = null, bd = r; for (const q of this.players.values()) { if (q === p || q.z || q.veh || q.ride) continue; const d = sub(q.b.translation(), t), l = Math.hypot(d.x, d.z); if (l < bd && Math.abs(d.y) < 2 && (d.x * f.x + d.z * f.z) > l * 0.3) { bd = l; best = q; } } return best;
  },
  give(p) { // one box of what the other person needs. Returns what was handed over
    const q = this.mate(p); if (!q || !p.arms || !q.arms || p.z || p.down > 0) return null; const gun = n => ['gun', 'rocket'].includes(TOOLS[n].arm), fits = n => n >= ARMS && p.arms[n]?.[1] > 0 && this.room(q, n) > 0 && (!gun(n) || q.arms[n]);
    const need = Object.keys(q.arms).map(Number).filter(n => gun(n) && fits(n)).sort((a, b) => q.arms[a][1] / TOOLS[a].carry - q.arms[b][1] / TOOLS[b].carry), n = [q.inf > 0 ? T_.cure : 0, p.tool >= ARMS && !gun(p.tool) ? p.tool : 0, q.tool, p.tool, ...need].find(fits); if (!n) { this.note(p, `You have nothing ${q.name} can use`); return null; }
    const k = Math.min(TOOLS[n].pack, p.arms[n][1], this.room(q, n)); p.arms[n][1] -= k; (q.arms[n] ||= [0, 0])[1] += k; this.say('load', q.b.translation(), 0.5); return { to: q, n, k };
  },
  fallback(p) { const g = Object.keys(p.arms).map(Number).filter(n => TOOLS[n].mag && p.arms[n][0] + p.arms[n][1] > 0).sort((a, b) => !!TOOLS[b].big - !!TOOLS[a].big || !!TOOLS[a].slow - !!TOOLS[b].slow); return g[0] ?? T_.pistol; }, // the last grenade is gone: back to a gun, not to bare hands
  reload(p) { const K = TOOLS[p.tool], a = p.arms?.[p.tool]; if (!K.reload || !a || p.reT || a[0] >= K.mag || a[1] <= 0) return false; p.reT = this.time + K.reload; p.reTool = p.tool; this.say('reload', p.b.translation(), 0.5); return true; },

  // ---- pulling the trigger ---------------------------------------------------------------------
  armed(p, t, i) { // runs every step while a weapon is in hand
    const n = p.tool, K = TOOLS[n], a = p.arms?.[n], fire = i.a[0] > 0; if (!a || !this.owns(p, n)) { p.tool = a ? this.fallback(p) : 0; p.reT = 0; p.trig = true; return; } if (!fire) p.trig = false; if (p.reT && p.reTool !== n) p.reT = 0; p.saw = fire || i.a[1] > 0 ? 10 : 0;
    if (p.reT) { p.saw = 11; if (this.time < p.reT) return; const k = Math.min(K.mag - a[0], a[1]); a[0] += k; a[1] -= k; p.reT = 0; }
    if (K.arm === 'cure') return this.injecting(p, fire); if (K.spin) p.spin = clamp((p.spin || 0) + (fire && a[0] ? DT / K.spin : -DT), 0, 1); if (!fire || (p.trig && !K.auto) || p.nextShot > this.time || (K.spin && p.spin < 1 && a[0])) return; p.trig = true;
    if (K.mag && !a[0]) { if (this.reload(p)) return; if (!(p.dryT > this.time)) { p.dryT = this.time + 0.8; this.say('dry', t, 0.4); this.note(p, 'Out of ammunition. Go to a store, or ask a friend'); } return; }
    const D = this.aimed(p, t); const gap = 60 / K.rpm; p.nextShot = (p.nextShot > this.time - gap * 0.9 ? p.nextShot : this.time) + gap; if (K.mag) a[0]--; else a[1]--;
    if (K.arm === 'gun') this.shoot(p, K, n, D, i.a[1] > 0); else if (K.arm === 'rocket') this.launch(p, K, D); else this.lob(p, K, n, D, t);
  },
  aimed(p, t) { // from the muzzle to whatever is under the crosshair, zombies included
    const y = p.in.yaw, m = { x: t.x + Math.sin(y) * 0.45 - Math.cos(y) * 0.16, y: t.y + 0.5, z: t.z + Math.cos(y) * 0.45 + Math.sin(y) * 0.16 }, r = p.in.r; if (!r) return { m, d: { x: Math.sin(y), y: 0, z: Math.cos(y) } };
    const d = { x: r[3], y: r[4], z: r[5] }, O = { x: r[0], y: r[1], z: r[2] }, s = Math.max(0, dot(sub(t, O), d) + 0.3), o = add(O, mulS(d, s)), h = this.P.castRay(new RAPIER.Ray(o, d), 220, true, undefined, SOLIDS, undefined, p.b); let L = h ? h.timeOfImpact : 220; const z = this.inLine(o, d, L, p)[0]; if (z) L = z.s; const e = sub(add(o, mulS(d, Math.max(L, 1.2))), m), l = len(e) || 1; return { m, d: mulS(e, 1 / l) };
  },
  inLine(o, d, L, not) { // the undead a straight line runs through, nearest first. They are taken where the player saw them, a moment ago
    const out = []; for (const q of this.foes()) { if (q === not || q.veh || q.ride) continue; const c = q.b.translation(), v = q.b.linvel(), k = q.z.size || 1, x = c.x - v.x * 0.12 - o.x, y = c.y - o.y, z = c.z - v.z * 0.12 - o.z, s = x * d.x + y * d.y + z * d.z; if (s < 0 || s > L + 0.4) continue; const ex = d.x * s - x, ey = d.y * s - y, ez = d.z * s - z; if (q.down > 0) { if (Math.hypot(ex, ey, ez) < 0.75 * k) out.push({ q, s }); continue; } if (Math.hypot(ex, ez) < 0.4 * k && ey > -0.92 * k && ey < 0.98 * k) out.push({ q, s, head: ey > 0.55 * k && Math.hypot(ex, ez) < 0.26 * k }); } return out.sort((a, b) => a.s - b.s);
  },
  shoot(p, K, n, { m, d }, steady) {
    const h = [], sp = K.spread * (steady ? 0.45 : 1) * (Math.hypot(p.in.mx, p.in.mz) > 0.1 ? 1.5 : 1); for (let b = 0; b < (K.n || 1); b++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * sp, u = Math.abs(d.y) < 0.95 ? { x: d.z, y: 0, z: -d.x } : { x: 1, y: 0, z: 0 }, ul = len(u) || 1, U = mulS(u, 1 / ul), V = { x: d.y * U.z - d.z * U.y, y: d.z * U.x - d.x * U.z, z: d.x * U.y - d.y * U.x }, e = add(d, add(mulS(U, Math.cos(a) * r), mulS(V, Math.sin(a) * r))), l = len(e), D = mulS(e, 1 / l);
      const hit = this.P.castRay(new RAPIER.Ray(m, D), K.range, true, undefined, SOLIDS, undefined, p.b), L = hit ? hit.timeOfImpact : K.range; let end = L, kind = hit ? (this.tileSet.has(hit.collider.handle) ? 2 : 3) : 0, left = K.through || 1;
      for (const z of this.inLine(m, D, L, p)) { this.wound(z.q, K.dmg * (z.head ? 2.6 : 1) * (K.n ? clamp(1.25 - z.s / K.range, 0.25, 1) : 1), D, p, K.push || 0.3, z.head); h.push([r2(m.x + D.x * z.s), r2(m.y + D.y * z.s), r2(m.z + D.z * z.s), 1]); if (!--left) { end = -1; break; } } if (end < 0) continue;
      const e2 = add(m, mulS(D, end)); if (h.length < 12) h.push([r2(e2.x), r2(e2.y), r2(e2.z), kind]); const o = kind === 3 && this.own.get(hit.collider.parent()?.handle); if (o?.kind && !o.held && o.b.mass() < 300 && o.b.isDynamic()) o.b.applyImpulseAtPoint(mulS(D, Math.min(K.dmg * 0.12, o.b.mass() * 0.4)), e2, true);
    }
    this.events.push({ e: 'shot', id: p.id, n, h }); this.noiseAt = p.b.translation();
  },
  launch(p, K, { m, d }) { const s = K.spread, v = mulS(add(d, { x: (Math.random() - 0.5) * 2 * s, y: (Math.random() - 0.5) * 2 * s + 0.015, z: (Math.random() - 0.5) * 2 * s }), 42), r = { id: this.nextId++, p: add(m, { x: 0, y: 0.25, z: 0 }), v, by: p, t: 0, K }; this.shots.push(r); this.events.push({ e: 'rocket', id: r.id, by: p.id, ...P2(r.p), v: [r2(v.x), r2(v.y), r2(v.z)] }); },
  lob(p, K, n, { d }, t) {
    const f = this.ahead(p, 0.75), mine = K.arm === 'mine', o = this.addProp(K.id, t.x + f.x, t.z + f.z, p.in.yaw); o.by = p; p.work = 1;
    if (mine) { const g = this.spot(p, 1.2, 2.8); o.b.setTranslation({ x: g.x, y: this.floorAt(g.x, t.y + 0.6, g.z, p) + 0.06, z: g.z }, true); o.mine = this.time + 2; } else { o.b.setTranslation({ x: t.x + f.x * 0.7, y: t.y + 0.65, z: t.z + f.z * 0.7 }, true); o.b.enableCcd(true); const v = p.b.linvel(); o.b.setLinvel({ x: d.x * 15 + v.x * 0.6, y: d.y * 15 + 3.4, z: d.z * 15 + v.z * 0.6 }, true); o.b.setAngvel({ x: 7, y: 2, z: 5 }, true); o.fuse = K.id === 'firebomb' ? 5 : 2.8; o.bomb = K; o.t0 = this.time; } this.events.push({ e: 'body', body: this.describe(o) }); this.say(mine ? 'load' : 'swing', t, 0.5);
  },

  // ---- things in flight, on fire or in the ground ------------------------------------------------
  stepArms() {
    for (const r of [...this.shots]) { r.t += DT; r.v.y -= 2.4 * DT; const l = len(r.v) * DT, d = mulS(r.v, DT / l), h = this.P.castRay(new RAPIER.Ray(r.p, d), l, true, undefined, SOLIDS, undefined, r.by?.b), z = this.inLine(r.p, d, l, r.by)[0], s = Math.min(h ? h.timeOfImpact : 9, z ? z.s : 9); r.p = add(r.p, mulS(d, Math.min(l, s))); if (s <= l || r.t > 5) { this.shots.splice(this.shots.indexOf(r), 1); this.burst(r.p, r.K, r.by, r.id); } }
    for (const o of [...this.bodies]) { if (o.bomb?.id === 'firebomb' && this.time - o.t0 > 0.08) { const v = o.b.linvel(), t = o.b.translation(); if ((o.v0 && len(sub(v, o.v0)) > 1.6) || [...this.foes()].some(q => len(sub(q.b.translation(), t)) < 0.8)) o.fuse = 0; o.v0 = v; } }
    if (this.tick % 6) return; const T = this.time;
    for (const o of [...this.bodies]) if (o.mine !== undefined && o.mine < T) { const t = o.b.translation(); for (const q of this.foes()) { const c = q.b.translation(); if (Math.hypot(c.x - t.x, c.z - t.z) < 1 && Math.abs(c.y - t.y) < 1.6) { this.removeBody(o); this.burst(t, TOOLS[T_.mine], o.by); break; } } }
    for (const f of [...this.fires]) { if (T > f.end || this.W.depthAt(f.x, f.z) > 0.25) { this.fires.splice(this.fires.indexOf(f), 1); this.events.push({ e: 'fireout', id: f.id }); continue; } for (const q of this.foes()) { const c = q.b.translation(); if (Math.hypot(c.x - f.x, c.z - f.z) < f.r && Math.abs(c.y - f.y) < 2.4) { q.burn = 3; q.burnBy = f.by; } } for (const q of this.players.values()) if (!q.z && !q.veh) { const c = q.b.translation(); if (Math.hypot(c.x - f.x, c.z - f.z) < f.r - 0.5 && Math.abs(c.y - f.y) < 1.5) this.note(q, 'Hot! Get out of the fire'); } }
    for (const q of [...this.foes()]) if (q.burn > 0) { q.burn -= 0.1; this.wound(q, 4.5, { x: 0, y: 0, z: 0 }, q.burnBy, 0); }
  },
  burst(c, K, who, id) { // a small bomb: hard on bodies and on whatever stands close, easy on the landscape
    const T = this.T, g = T.heightAt(c.x, c.z), R = K.blast; if (K.id === 'firebomb') { const f = { id: this.nextId++, x: c.x, y: Math.max(g, c.y - 0.2), z: c.z, r: R, by: who, end: this.time + 10 }; this.fires.push(f); this.events.push({ e: 'fire', id: f.id, ...P2(f), r: R, s: 10 }); this.say('glass', c, 0.8); }
    else { this.events.push({ e: 'boom', ...P2(c), r: R, ...(id ? { k: id } : null) }); if (c.y - g < 1.2) { let v = 0; const r = R * 0.22; T.each(c.x, c.z, r, (i, d) => { v += T.cut(i, T.h[i] - 0.28 * (1 - (d / r) ** 2), 1, 0.3); }); for (let i = 0; i < 8; i++) T.deposit(c.x + Math.cos(i * 0.785) * (r + 0.5), c.z + Math.sin(i * 0.785) * (r + 0.5), v / 8, 0.6); } }
    for (const q of [...this.foes()]) { const d = sub(q.b.translation(), c), l = len(d); if (l > R + 0.5) continue; const k = clamp(1.25 - l / (R + 0.5), 0.15, 1); this.wound(q, K.dmg * k, mulS(d, 1 / (l || 1)), who, 0); if (q.b.isValid() && K.id !== 'firebomb') { this.knock(q, 1.6 + k, { x: d.x / (l || 1) * 4, y: 0, z: d.z / (l || 1) * 4 }); q.b.applyImpulse({ x: d.x / (l || 1) * 85 * 5 * k, y: 85 * 4 * k, z: d.z / (l || 1) * 85 * 5 * k }, true); q.v0 = null; } }
    if (K.id === 'firebomb') return; this.shake(c, R, who);
  },
  shake(c, R, who) { // what a blast does to everything that is not undead
    for (const o of [...this.bodies]) { if (o.held || !this.bodies.includes(o)) continue; const t = o.b.translation(), d = sub(t, c), l = len(d); if (l > R) continue; const k = 1 - l / R; if (o.fuse !== undefined) { o.fuse = Math.min(o.fuse, 0.1 + l * 0.04); continue; } if (o.mine !== undefined) { o.mine = Math.min(o.mine, 0); continue; } if (o.type === 'armory') continue; if (o.fx?.size && !this.strain(o, 9e4 * k * k)) continue; if (o.M?.brk && l < R * 0.4) { this.smash(o); continue; } if (o.kind === 'rock' && l < R * 0.35) { if (this.crackRock(o, 14 * k, who)) continue; } const m = Math.min(o.b.mass(), 260); o.b.applyImpulse({ x: d.x / (l || 1) * m * 5 * k, y: m * 3 * k, z: d.z / (l || 1) * m * 5 * k }, true); }
    for (const p of this.people()) if (!p.z && !p.veh && !p.ride) { const d = sub(p.b.translation(), c), l = len(d); if (l < R * 0.75) { this.knock(p, 1.5, { x: d.x / (l || 1) * 4, y: 0, z: d.z / (l || 1) * 4 }); p.b.applyImpulse({ x: d.x / (l || 1) * 85 * 3, y: 85 * 3, z: d.z / (l || 1) * 85 * 3 }, true); p.v0 = null; } }
  },

  // ---- the undead -------------------------------------------------------------------------------
  addZombie(kind, x, z) {
    const K = KINDS[kind], p = this.addPerson(this.nextZ = (this.nextZ || 1000) + 1, '', x, z); Object.assign(p, { npc: K, z: { kind, hp: K.hp * (0.85 + Math.random() * 0.3), pace: K.pace * (0.85 + Math.random() * 0.3), size: K.size, stun: 0 } });
    if (K.size > 1.1) { p.b.setTranslation({ x, y: this.T.heightAt(x, z) + 1.35, z }, true); p.c.setShape(new RAPIER.Capsule(0.72, 0.45)); p.c.setMass(210); p.big = 1; } this.zombies.push(p); return p;
  },
  removeZombie(q) { const i = this.zombies.indexOf(q); if (i < 0) return; this.zombies.splice(i, 1); this.P.removeRigidBody(q.b); q.gone = true; },
  wound(q, dmg, dir, who, push = 0.3, head) { // neighbours and friends who were bitten never die of it: they go down for a while, which is the moment to cure them
    if (!q.z || q.gone) return; if (push && !(q.down > 0)) { const m = q.big ? 45 : 85, k = push * Math.min(1, dmg / 30); q.b.applyImpulse({ x: dir.x * m * k, y: 0, z: dir.z * m * k }, true); }
    if (q.z.kind === 3) { q.z.stun += dmg; if (q.z.stun > 70 && !(q.down > 0)) { q.z.stun = 0; this.knock(q, 5, { x: dir.x * 2, y: 0, z: dir.z * 2 }); q.v0 = null; } return; }
    q.z.hp -= dmg; if (q.z.hp > 0) { if (dmg > 45 && !q.big && !(q.down > 0) && Math.random() < 0.35) { this.knock(q, 1.4, { x: dir.x * 3, y: 0, z: dir.z * 3 }); q.v0 = null; } return; }
    const t = q.b.translation(); if (who?.stats) { who.stats.kills = (who.stats.kills || 0) + 1; if (head) who.stats.heads = (who.stats.heads || 0) + 1; } this.killed = (this.killed || 0) + 1; this.events.push({ e: 'dead', id: q.id, ...P2(t), d: [r2(dir.x), r2(dir.z)], b: q.burn > 0 ? 1 : 0, by: who?.id || 0 }); this.removeZombie(q);
  },
  infect(q, by) { if (q.z || q.inf > 0 || q.veh || q.safe > this.time) return false; q.inf = q.npc ? INFECT.town : INFECT.crew; this.events.push({ e: 'bite', id: q.id, npc: +!!q.npc, by: by?.id || 0 }); this.say('bite', q.b.translation(), 1); return true; },
  turn(q) { if (q.veh || q.ride) this.leave(q); this.drop(q); q.inf = 0; q.hook = null; q.tool = 0; q.reT = 0; q.emote = 0; q.path = []; q.z = { kind: 3, hp: 1e9, pace: q.npc ? KINDS[3].pace : 3, size: 1, stun: 0 }; this.events.push({ e: 'turn', id: q.id, npc: +!!q.npc }); },
  heal(q, by) { const was = q.z || q.inf > 0; q.z = null; q.inf = 0; q.burn = 0; q.safe = this.time + SAFE; q.saw = 0; if (q.npc) { q.path = []; q.in.mx = q.in.mz = 0; } if (was) { if (by?.stats && by !== q) by.stats.cures = (by.stats.cures || 0) + 1; this.events.push({ e: 'cured', id: q.id, npc: +!!q.npc, by: by?.id || 0 }); } },
  patient(p) { // who a cure would go to: the bitten person in front, or else yourself
    const t = p.b.translation(), f = this.ahead(p, 1); let best = null, bd = 2.3; for (const q of this.people()) { if (q === p || !(q.z || q.inf > 0) || q.veh) continue; const d = sub(q.b.translation(), t), l = Math.hypot(d.x, d.z); if (l < bd && Math.abs(d.y) < 1.6 && (l < 0.9 || d.x * f.x + d.z * f.z > l * 0.35)) { bd = l; best = q; } } return best || (p.inf > 0 ? p : null);
  },
  injecting(p, fire) { const q = this.patient(p); if (!fire || !q) { p.cureT = 0; if (fire && !p.trig) { p.trig = true; this.note(p, 'Stand in front of somebody who was bitten'); } return; } if (p.trig) return; if (p.cureOn !== q) { p.cureOn = q; p.cureT = 0; } p.saw = 5; p.cureT = (p.cureT || 0) + DT / 1.1; this.progress(p, q === p ? 'Giving yourself the cure' : `Giving ${q.name} the cure`, p.cureT); if (p.cureT < 1) return; p.cureT = 0; p.trig = true; p.arms[p.tool][1]--; this.heal(q, p); this.say('load', q.b.translation(), 0.5); },
  biting(p, t, i) { // all a player who has turned can still do
    p.saw = i.a[0] > 0 ? 9 : 0; if (!(i.a[0] > 0) || p.nextBite > this.time) return; p.nextBite = this.time + 0.9; this.say('growl', t, 0.7); if (!this.hunting) return this.note(p, 'You can only bite between midnight and dawn'); const f = this.ahead(p, 1); let best = null, bd = 1.7; for (const q of this.victims()) { if (q.veh) continue; const d = sub(this.pos(q), t), l = Math.hypot(d.x, d.z); if (l < bd && Math.abs(d.y) < 1.5 && d.x * f.x + d.z * f.z > l * 0.3) { bd = l; best = q; } } if (best) this.infect(best, p);
  },
  // ---- walls against claws ----------------------------------------------------------------------
  tough(o) { const base = o.kind === 'log' ? 160 + 700 * o.r : o.kind === 'rock' ? 400 : ({ bag: 70, plank: 70, panel: 80, sheet: 190, post: 130, beam: 180, cblock: 170, brick: 130, crate: 80, barrel: 70, fence: 60, bench: 60, bale: 160 }[o.type] || 90); return base + (o.fx?.size ? this.capOf(o) / 80 : 0); },
  maul(o, dmg, dir) { // true when they got somewhere
    if (o.M?.wheels || o.type === 'armory' || (!o.fx?.size && o.b.mass() > 700)) return false; const t = o.b.translation(); o.harm = (o.harm || 0) + dmg; this.say(o.kind === 'log' || o.M?.wood ? 'wood' : ['bag', 'bale'].includes(o.type) ? 'soft' : 'rock', t, 0.35); const m = Math.min(o.b.mass(), 160), shove = k => { if (this.bodies.includes(o) && o.b.isDynamic()) o.b.applyImpulse({ x: dir.x * m * k, y: m * k * 0.3, z: dir.z * m * k }, true); };
    if (o.harm < this.tough(o)) { if (!o.fx?.size) shove(0.7 * Math.min(1, dmg / 9)); return true; } o.harm = 0; if (o.fx?.size) { this.say('creak', t, 1); this.unfix(o); shove(2); } else if (o.M?.brk || o.M?.cut) this.smash(o); else shove(2.6); return true;
  },
  clawDirt(q, at) { const T = this.T, t = q.b.translation(), low = t.y - (q.big ? 1.15 : 0.88); let v = 0; const k = q.big ? 0.14 : 0.05; T.each(at.x, at.z, 0.6, i => { v += T.cut(i, Math.max(low, T.h[i] - k), 1, k); }); if (v > 0) T.deposit(t.x - q.gx * 0.3, t.z - q.gz * 0.3, v, 0.8); this.say('dig', at, 0.25); return v > 0; },
};
