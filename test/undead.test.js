import test from 'node:test'; import assert from 'node:assert/strict'; import { yard, put } from './yard.js'; import { T_, TOOLS, ARMS } from '../shared/tools.js'; import { Horde } from '../server/horde.js'; import { Town } from '../server/npcs.js'; import { World } from '../server/world.js';
const io = () => { const o = { said: [], ends: [], toast: m => o.said.push(m), cast() {}, store() {}, over: e => o.ends.push(e) }; return o; };
const look = (w, p, to) => { const t = p.b.translation(), o = { x: t.x, y: t.y + 0.55, z: t.z }, d = { x: to.x - o.x, y: to.y - o.y, z: to.z - o.z }, l = Math.hypot(d.x, d.y, d.z); p.in.r = [o.x, o.y, o.z, d.x / l, d.y / l, d.z / l]; p.in.yaw = Math.atan2(d.x, d.z); };
const zed = (w, x, z, hp = 100) => { const q = w.addZombie(0, x, z); q.z.hp = hp; q.b.setTranslation({ x, y: w.T.heightAt(x, z) + 0.95, z }, true); return q; };
const field = () => { const y = yard(); for (const v of y.w.vehicles) v.b.setEnabled(false); y.w.vehicles = []; y.w.issue(y.p); put(y.w, y.p, y.D.x, y.D.z); y.run(0.4); return y; };

test('guns: rounds run out, reloading takes time, headshots count for more, walls stop bullets', () => {
  const { w, D, p, run } = field(); p.arms[T_.pistol] = [2, 3]; p.tool = T_.pistol; const q = zed(w, D.x, D.z + 9, 1000); run(0.3); const hit = up => { const h0 = q.z.hp, c = q.b.translation(); look(w, p, { x: c.x, y: c.y + up, z: c.z }); p.in.a[1] = 1; p.in.a[0] = 1; run(0.05); p.in.a[0] = 0; run(0.4); return h0 - q.z.hp; };
  const body = hit(0), head = hit(0.72); assert.ok(body > 20, `body ${body}`); assert.ok(head > body * 2, `head ${head}`); assert.deepEqual(p.arms[T_.pistol], [0, 3]); assert.equal(hit(0), 0); assert.ok(p.reT, 'an empty gun reloads by itself'); run(1.6); assert.deepEqual(p.arms[T_.pistol], [3, 0]);
  const wall = w.addProp('panel', D.x, D.z + 4); wall.b.setTranslation({ x: D.x, y: p.b.translation().y + 0.2, z: D.z + 4 }, true); w.link(wall, { fixed: true }, 'nail', 4); run(0.1); assert.equal(hit(0), 0, 'the board takes it');
});
test('every weapon does harm, and hands over to a friend', () => {
  const { w, D, p, run } = field(), r = {}; for (const id of ['shotgun', 'smg', 'rifle', 'sniper', 'minigun', 'rockets', 'grenade', 'firebomb']) {
    const n = T_[id], K = TOOLS[n]; put(w, p, D.x, D.z); p.down = 0; run(0.2); const q = zed(w, D.x, D.z + 11, 5000); run(0.1); p.arms[n] = [K.mag || 0, 2]; p.tool = n; look(w, p, { ...q.b.translation(), y: q.b.translation().y + (K.arm === 'throw' ? -1.6 : 0) }); p.in.a[0] = 1; run(1.6); p.in.a[0] = 0; run(3); r[id] = Math.round(5000 - (q.gone ? 0 : q.z.hp)); if (!q.gone) w.removeZombie(q); w.fires.length = 0; for (const o of w.bodies.filter(o => o.bomb)) w.removeBody(o); }
  console.log('harm in 1.6 s:', r); for (const [k, v] of Object.entries(r)) assert.ok(v > 30, `${k} ${v}`);
  const mate = w.addPlayer(2, 'Ben'); w.issue(mate); put(w, p, D.x, D.z); put(w, mate, D.x, D.z + 1.5); run(0.2); p.in.yaw = 0; p.tool = 0; mate.arms = { [T_.rifle]: [0, 0] }; mate.tool = T_.rifle; p.arms = { [T_.rifle]: [30, 70] }; assert.equal(w.give(p).k, 60); assert.deepEqual(mate.arms[T_.rifle], [0, 60]); assert.deepEqual(p.arms[T_.rifle], [30, 10]);
});
test('mines go off under feet, a store runs dry, and nobody carries three big guns', () => {
  const { w, D, p, run } = field(); p.tool = T_.mine; p.arms[T_.mine] = [0, 1]; look(w, p, { x: D.x, y: w.T.heightAt(D.x, D.z + 1.6), z: D.z + 1.6 }); p.in.a[0] = 1; run(0.1); p.in.a[0] = 0; const m = w.bodies.find(o => o.type === 'mine'); assert.ok(m); put(w, p, D.x, D.z - 9); run(2.3); const t = m.b.translation(), q = zed(w, t.x, t.z, 100); run(0.3); assert.ok(q.gone); assert.ok(!w.bodies.includes(m));
  w.addProp('armory', D.x + 2, D.z - 9); run(0.2); const s = { guns: Array(11).fill(1), ammo: Array(11).fill(1) }; assert.ok(w.arm(p, T_.shotgun, s)); assert.ok(w.arm(p, T_.shotgun, s)); assert.equal(p.arms[T_.shotgun][1], 12); assert.ok(!w.arm(p, T_.shotgun, s)); w.arm(p, T_.rifle, s); w.arm(p, T_.sniper, s); assert.equal(Object.keys(p.arms).filter(n => TOOLS[n].big).length, 2); assert.equal(s.guns[T_.rifle - ARMS], 1, 'the rifle went back');
});
test('a bite turns people unless the cure comes first, and the cure brings them back', () => {
  const { w, D, p, run } = field(), mate = w.addPlayer(2, 'Ben'); w.issue(mate); put(w, mate, D.x, D.z + 1.4); run(0.2); const h = new Horde(w, new Town(w, () => {}), io()); h.on = true; w.npcs.length = 11; const inject = q => { look(w, p, q.b.translation()); p.tool = T_.cure; p.in.a[0] = 1; run(1.4); p.in.a[0] = 0; run(0.1); };
  p.arms[T_.cure] = [0, 3]; assert.ok(w.infect(mate)); assert.ok(!w.infect(mate)); inject(mate); assert.equal(mate.inf, 0); assert.ok(!mate.z); assert.ok(!w.infect(mate), 'protected for a while'); w.time += 13; w.infect(mate); w.turn(mate); assert.ok(mate.z); assert.equal(mate.tool, 0); mate.in.a[0] = 1; mate.in.yaw = Math.PI; w.hunting = true; run(0.2); assert.ok(p.inf > 0, 'a turned player bites'); mate.in.a[0] = 0; inject(mate); assert.ok(!mate.z); put(w, mate, D.x + 9, D.z); inject(mate); assert.equal(p.inf, 0, 'and one for yourself'); assert.equal(p.arms[T_.cure][1], 0);
  w.turn(mate); w.wound(mate, 200, { x: 1, y: 0, z: 0 }, p, 0); assert.ok(mate.down > 0 && mate.z, 'bullets only put a friend on the ground');
});

const siege = (build, nights = 1) => { const w = new World(), town = new Town(w, () => {}), o = io(), p = w.addPlayer(1, 'Ann'), h = new Horde(w, town, o), c = { x: w.T.town.x + 28.5, z: 382 }; put(w, p, c.x + 1, c.z); h.start(); h.night = nights; w.issue(p); build?.(w, c, p); let k = 0.84, step = f => { for (let i = 0; i < 600; i++) { w.step(); if (i % 6 === 0) { town.step(); const n = h.step(k); if (n) k = n; } k = Math.min(k + 1 / 72000, 2); f?.(); if (h.over) return; } }; return { w, town, h, o, p, c, step, get k() { return k; }, set k(v) { k = v; } }; };
test('midnight: they come, they find the town, and an undefended town is bitten', () => {
  const s = siege(); let ms = 0, n = 0; for (let i = 0; i < 17 && !s.h.over; i++) s.step(() => { n++; }); const ok = s.h.townsfolk.filter(p => !p.z).length; console.log('left standing', ok, 'of', s.h.townsfolk.length, 'zombies', s.w.zombies.length, 'over', s.h.over); assert.ok(s.o.said.some(m => /Midnight/.test(m))); assert.ok(ok < s.h.townsfolk.length || s.h.over);
  s.k = 0; if (!s.h.over) { s.step(); assert.equal(s.w.zombies.length, 0, 'the sun finishes them'); assert.equal(s.h.night, 2); }
});
test('a cemented ring holds them for a while, and they work on it', () => {
  const ring = (w, c) => { const R = 7; for (let i = 0; i < 24; i++) for (let y = 0; y < 2; y++) { const a = i / 24 * 6.283, x = c.x + Math.cos(a) * R, z = c.z + Math.sin(a) * R, o = w.addProp('panel', x, z, Math.PI / 2 - a); const g = w.T.heightAt(x, z); o.b.setTranslation({ x, y: g + 0.6 + y * 1.2, z }, true); w.link(o, { ground: true }, 'cement').cure = 1; } };
  const s = siege(ring); s.h.sides = [1]; /* the short way in: from the west they need 100 s */ for (const [i, p] of s.h.townsfolk.entries()) put(s.w, p, s.c.x + Math.cos(i) * 3, s.c.z + Math.sin(i) * 3); let hit = 0, t = 0; const whole = () => s.h.townsfolk.filter(p => !p.z && !p.inf).length, near = () => s.w.zombies.filter(q => { const t = q.b.translation(); return Math.hypot(t.x - s.c.x, t.z - s.c.z) < 11; }).length;
  for (let i = 0; i < 11 && (!hit || t < hit + 900) && !s.h.over; i++) s.step(() => { t++; if (!hit && s.w.bodies.some(o => o.harm > 0)) hit = t; if (hit && t === hit + 900) { console.log('ring: 15 s after the first blow, safe', whole(), 'at the wall', near()); assert.equal(whole(), s.h.townsfolk.length); assert.ok(near() > 0); } }); assert.ok(hit && t >= hit + 900, 'they got to the wall');
});
test('machines crush them, but a cab does not hold for ever', () => {
  const { w, D, p, run } = field(); const v = w.addVehicle('dozer', D.x, D.z - 6, 0); run(0.5); p.b.setEnabled(false); p.veh = v; v.driver = p; for (let i = 0; i < 4; i++) zed(w, D.x - 1 + i * 0.6, D.z + 6 + i); p.in.mz = 1; p.in.run = true; run(6); console.log('crushed', p.stats.kills); assert.ok(p.stats.kills >= 2);
  const h = new Horde(w, new Town(w, () => {}), io()); for (let i = 0; i < 12 && p.veh; i++) h.pound({ z: { size: 1 } }, p); assert.equal(p.veh, null);
});
test('a dam that is taken away stops holding water back', () => {
  const { w, D, run } = field(), v = w.T.v, near = () => { let n = 0; w.T.each(D.x + 6, D.z + 6, 3, i => { if (v.obs[i]) n++; }); return n; }; run(2); assert.equal(near(), 0); const o = w.addProp('barrier', D.x + 6, D.z + 6); run(4); assert.ok(near() > 0, 'it holds water back'); w.removeBody(o); run(2); assert.equal(near(), 0, 'and nothing does once it is gone');
});
test('a machine that smashes something to pieces does not ask the pieces how fast they go', () => {
  const { w, D, run } = field(), v = w.addVehicle('dozer', D.x, D.z, 0), o = w.addProp('crate', D.x + 9, D.z); run(4.2); assert.ok(o.M.brk); const q = w.q; w.q = { drainContactForceEvents: f => f({ collider1: () => v.b.collider(0).handle, collider2: () => o.b.collider(0).handle, maxForceMagnitude: () => 1e7, totalForceMagnitude: () => 1e7 }) }; w.impacts(); w.q = q; assert.ok(!w.bodies.includes(o)); run(0.2);
});
test('dawn brings a cure for everyone who turned, and the zombie setting counts', () => {
  const s = siege(), size = s.h.size; s.o.level = () => 2; assert.ok(s.h.size > size * 1.3); s.o.level = () => 0; assert.ok(s.h.size < size * 0.8); s.h.store.ammo.fill(0); for (const p of s.h.townsfolk.slice(0, 6)) s.w.turn(p); s.h.phase = 'night'; s.h.dawn(); assert.ok(s.h.store.ammo[T_.cure - ARMS] >= 6);
});
test('after the last grenade there is a gun in the hands, not nothing', () => {
  const { w, D, p, run } = field(); p.arms = { [T_.pistol]: [12, 0], [T_.rifle]: [30, 60], [T_.grenade]: [0, 1] }; p.tool = T_.grenade; look(w, p, { x: D.x, y: w.T.heightAt(D.x, D.z) + 1, z: D.z + 20 }); p.in.a[0] = 1; run(0.3); assert.equal(p.tool, T_.rifle); assert.deepEqual(p.arms[T_.rifle], [30, 60], 'and it does not go off by itself');
});
