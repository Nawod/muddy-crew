import RAPIER from '@dimforge/rapier3d-compat';
import { N, DX, SIZE, TILE, NT } from '../shared/config.js';
import { Terrain, riverX, riverBed, CHANNEL, rng, fbm } from './terrain.js';
import { Water } from './water.js';
import { MACHINES, excavatorFK, loaderFK, BED, BLADE } from '../shared/machines.js';

await RAPIER.init();
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const DT = 1 / 60, G = 9.81;
// collision groups: membership << 16 | filter
const GROUND = 1, SOLID = 2, HULL = 4, PERSON = 8, TOOL = 16;
const grp = (m, f) => (m << 16) | f;
const ALL = 0xffff;
export const rot = (q, v) => {
  const { x, y, z, w } = q, tx = 2 * (y * v.z - z * v.y), ty = 2 * (z * v.x - x * v.z), tz = 2 * (x * v.y - y * v.x);
  return { x: v.x + w * tx + y * tz - z * ty, y: v.y + w * ty + z * tx - x * tz, z: v.z + w * tz + x * ty - y * tx };
};
export const unrot = (q, v) => rot({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, v);
const yawQ = a => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
const pitchQ = a => ({ x: Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) });
const mul = (a, b) => ({ w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z, x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }), sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }), mulS = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const len = a => Math.hypot(a.x, a.y, a.z);
export const SOIL = 1600; // kg/m3 loose

export class World {
  // water: pass true to step the water in-process (tests); the server uses a worker thread instead
  constructor({ inlineWater = false } = {}) {
    this.T = new Terrain().generate(); this.W = new Water(this.T).prefill(); this.inlineWater = inlineWater;
    this.P = new RAPIER.World({ x: 0, y: -G, z: 0 }); this.P.timestep = DT; this.P.numSolverIterations = 6;
    this.ground = this.P.createRigidBody(RAPIER.RigidBodyDesc.fixed()); this.tileCol = new Array(NT * NT).fill(null);
    this.T.col.fill(1); this.syncColliders(1e9);
    this.vehicles = []; this.bodies = []; this.trees = []; this.players = new Map(); this.cables = []; this.events = [];
    this.tileSet = new Set(this.tileCol.map(c => c.handle)); this.hullOf = new Set(); this.nextId = 1; this.time = 0; this.tick = 0; this.byCollider = new Map();
    this.populate(); this.T.net.fill(0); this.T.dug.fill(0);
  }
  syncColliders(max = 24) {
    const { col, h } = this.T;
    for (let t = 0; t < NT * NT && max > 0; t++) if (col[t]) {
      col[t] = 0; max--; const k0 = (t % NT) * TILE, j0 = (t / NT | 0) * TILE, a = new Float32Array((TILE + 1) ** 2);
      for (let k = 0; k <= TILE; k++) for (let j = 0; j <= TILE; j++) a[k * (TILE + 1) + j] = h[Math.min(N - 1, j0 + j) * N + Math.min(N - 1, k0 + k)];
      const w = TILE * DX, d = RAPIER.ColliderDesc.heightfield(TILE, TILE, a, { x: w, y: 1, z: w }).setTranslation(k0 * DX + w / 2, 0, j0 * DX + w / 2).setFriction(0.8).setCollisionGroups(grp(GROUND, ALL));
      if (this.tileCol[t]) { this.tileSet?.delete(this.tileCol[t].handle); this.P.removeCollider(this.tileCol[t], true); }
      this.tileCol[t] = this.P.createCollider(d, this.ground); this.tileSet?.add(this.tileCol[t].handle);
    }
  }
  populate() {
    const T = this.T, R = rng(7), { depot, quarry, houses } = T;
    for (const p of houses) this.P.createCollider(RAPIER.ColliderDesc.cuboid(4.2, 2.6, 3.4).setTranslation(p.x, p.y + 2.4, p.z).setRotation(yawQ(p.yaw)).setCollisionGroups(grp(SOLID, ALL)), this.ground);
    const y0 = Math.PI; // machines parked facing the depot exit
    this.addVehicle('excavator', depot.x - 9, depot.z - 9, y0); this.addVehicle('dozer', depot.x - 2, depot.z - 10, y0);
    this.addVehicle('loader', depot.x + 5, depot.z - 9, y0); this.addVehicle('tipper', depot.x + 12, depot.z - 6, y0); this.addVehicle('tipper', depot.x + 12, depot.z + 8, y0);
    this.addVehicle('excavator', T.town.x + 1, 344, Math.PI);
    for (let i = 0; i < 44; i++) { const a = R() * 6.28, r = Math.sqrt(R()) * 15; this.addRock(quarry.x + Math.cos(a) * r, quarry.z + Math.sin(a) * r, 0.4 + R() ** 1.7 * 0.75, i); }
    for (let i = 0; i < 26; i++) { const z = 30 + R() * 300, s = R() < 0.5 ? -1 : 1; this.addRock(riverX(z) + s * (CHANNEL + 1 + R() * 5), z, 0.35 + R() ** 2 * 0.7, 50 + i); }
    let n = 0; for (let tries = 0; tries < 14000 && n < 1500; tries++) {
      const x = 5 + R() * (SIZE - 10), z = 5 + R() * (SIZE - 10), d = Math.abs(x - riverX(z)), i = T.idx(x, z);
      const dens = 0.45 + fbm(x * 0.02 + 50, z * 0.02) * 1.5 + clamp((d - 40) / 60, -0.4, 0.5);
      if (R() > dens || d < CHANNEL + 5 || T.roadD[i] < 6 || Math.hypot(x - depot.x, z - depot.z) < 27 || Math.hypot(x - quarry.x, z - quarry.z) < 20) continue;
      if (houses.some(p => Math.hypot(p.x - x, p.z - z) < 10) || (Math.abs(x - T.town.x) < 26 && z > 345 && z < 440) || T.normalAt(x, z).y < 0.72) continue;
      const kind = R() < clamp((T.h[i] - 26) / 12, 0.12, 0.93) ? 0 : 1, s = 0.75 + R() * 0.6;
      const c = this.P.createCollider(RAPIER.ColliderDesc.cylinder(3, 0.26 * s).setTranslation(x, T.h[i] + 3, z).setCollisionGroups(grp(SOLID, ALL)), this.ground);
      this.trees.push({ id: n++, x, z, y: T.h[i] - 0.1, s, kind, yaw: R() * 6.28, up: true, c });
    }
  }
  addVehicle(type, x, z, yaw) {
    const M = MACHINES[type], y = this.T.heightAt(x, z) + M.rideY + 0.1;
    const b = this.P.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(yawQ(yaw)).setAngularDamping(0.6).setLinearDamping(0.02).setCanSleep(true));
    const [hx, hy, hz] = M.half, v = { id: this.nextId++, type, M, b, j: {}, jv: {}, load: 0, wheels: M.wheels.map(() => ({ c: 0, spin: 0, on: false })), driver: null, steer: 0, slip: 0, digging: 0, pour: 0, rpm: 0, idle: 0, grab: null, tools: {}, auto: 0 };
    for (const [k, a] of Object.entries(M.joints)) { v.j[k] = a[0]; v.jv[k] = 0; }
    // buckets, blades and beds never collide with the ground: the digging code owns that contact
    const col = (d, m = HULL) => this.P.createCollider(d.setDensity(0).setFriction(0.5).setCollisionGroups(grp(m, m === TOOL ? ALL & ~GROUND : ALL)), b);
    col(RAPIER.ColliderDesc.cuboid(hx, hy, hz));
    if (type === 'excavator') { col(RAPIER.ColliderDesc.cuboid(1.35, 0.8, 1.5).setTranslation(0, 1.45, -0.6)); v.tools.bucket = col(RAPIER.ColliderDesc.cuboid(0.75, 0.3, 0.45), TOOL); }
    if (type === 'dozer') { col(RAPIER.ColliderDesc.cuboid(0.85, 0.75, 1).setTranslation(0, 1.4, -0.6)); v.tools.blade = col(RAPIER.ColliderDesc.cuboid(2, 0.55, 0.12), TOOL); }
    if (type === 'loader') { col(RAPIER.ColliderDesc.cuboid(0.8, 0.8, 0.8).setTranslation(0, 1.4, -0.1)); v.tools.bucket = col(RAPIER.ColliderDesc.cuboid(1.5, 0.1, 0.55), TOOL); v.tools.back = col(RAPIER.ColliderDesc.cuboid(1.5, 0.5, 0.08), TOOL); }
    if (type === 'tipper') {
      col(RAPIER.ColliderDesc.cuboid(1.2, 0.95, 0.85).setTranslation(0, 1.2, 2.95));
      for (const [k, a, b2, c] of [['floor', BED.hx, 0.08, BED.len / 2], ['l', 0.06, 0.6, BED.len / 2], ['r', 0.06, 0.6, BED.len / 2], ['front', BED.hx, 0.7, 0.06], ['tail', BED.hx, 0.45, 0.05]]) v.tools[k] = col(RAPIER.ColliderDesc.cuboid(a, b2, c), TOOL);
    }
    this.vehicles.push(v); this.hullOf.add(b.handle); this.setMass(v); this.placeTools(v); return v;
  }
  setMass(v) {
    const M = v.M, [hx, hy, hz] = M.half, m = M.mass, L = v.load * SOIL, tool = this.toolPoint(v), arm = v.type === 'excavator' ? 4200 : v.type === 'loader' ? 1800 : 0;
    const base = m - arm, tot = m + L, p = v.type === 'tipper' ? this.bedPoint(v, 0, 0.6, BED.len / 2) : tool, w = v.type === 'tipper' ? L : L + arm;
    const com = { x: p.x * w / tot, y: (M.comY * base + p.y * w) / tot, z: (v.type === 'dozer' ? 0.4 : 0) + ((v.type === 'excavator' ? -0.7 * Math.cos(v.j.swing) : 0) * base + p.z * w) / tot };
    if (v.type === 'excavator') com.x += -0.7 * Math.sin(v.j.swing) * base / tot;
    const I = (a, b) => tot * (a * a + b * b) / 3 * 1.3;
    v.b.setAdditionalMassProperties(tot, com, { x: I(hy + 0.6, hz), y: I(hx, hz), z: I(hx, hy + 0.6) }, { x: 0, y: 0, z: 0, w: 1 }, true); v.mass = tot; v.com = com;
  }
  bedPoint(v, x, y, z) { const a = v.j.bed, c = Math.cos(a), s = Math.sin(a); return { x, y: BED.pivotY + y * c + z * s, z: BED.pivotZ + z * c - y * s }; }
  toolPoint(v) {
    if (v.type === 'excavator') return excavatorFK(v.j).mid; if (v.type === 'loader') return loaderFK(v.j).mid;
    if (v.type === 'dozer') return { x: 0, y: v.j.blade, z: BLADE.z }; return { x: 0, y: 1, z: -1 };
  }
  placeTools(v) {
    const set = (c, p, q) => { c.setTranslationWrtParent(p); c.setRotationWrtParent(q); };
    if (v.type === 'excavator') { const f = excavatorFK(v.j); set(v.tools.bucket, f.mid, mul(yawQ(v.j.swing), pitchQ(-f.a3))); }
    else if (v.type === 'dozer') set(v.tools.blade, { x: 0, y: v.j.blade - v.M.rideY + 0.62, z: BLADE.z }, { x: 0, y: 0, z: 0, w: 1 });
    else if (v.type === 'loader') { const f = loaderFK(v.j), q = pitchQ(-v.j.tilt); set(v.tools.bucket, { x: 0, y: f.mid.y - 0.1, z: f.mid.z }, q); set(v.tools.back, add(f.wrist, rot(q, { x: 0, y: 0.3, z: 0 })), q); }
    else { const q = pitchQ(-v.j.bed), t = v.tools, L = BED.len; set(t.floor, this.bedPoint(v, 0, 0, L / 2), q); set(t.l, this.bedPoint(v, -BED.hx, 0.6, L / 2), q); set(t.r, this.bedPoint(v, BED.hx, 0.6, L / 2), q); set(t.front, this.bedPoint(v, 0, 0.7, L), q); set(t.tail, this.bedPoint(v, 0, 0.45, 0), q); t.tail.setEnabled(v.j.bed < 0.12); }
  }
  addRock(x, z, r, seed) {
    const R = rng(1000 + seed), pts = [], sc = [0.8 + R() * 0.4, 0.65 + R() * 0.3, 0.8 + R() * 0.4];
    for (let i = 0; i < 26; i++) { const y = 1 - 2 * (i + 0.5) / 26, a = i * 2.39996, q = Math.sqrt(1 - y * y), k = r * (0.86 + R() * 0.24); pts.push(Math.cos(a) * q * k * sc[0], y * k * sc[1], Math.sin(a) * q * k * sc[2]); }
    const b = this.P.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, this.T.heightAt(x, z) + r * 0.6, z).setAngularDamping(0.8).setCcdEnabled(r < 0.5));
    this.P.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(pts)).setDensity(2600).setFriction(0.9).setCollisionGroups(grp(SOLID, ALL)), b);
    const o = { id: this.nextId++, kind: 'rock', r, b, pts: pts.map(v => +v.toFixed(3)), vol: b.mass() / 2600 }; this.bodies.push(o); return o;
  }
  fell(t, dir) {
    if (!t.up) return; t.up = false; this.P.removeCollider(t.c, false);
    const L = (t.kind ? 6.5 : 10) * t.s, r = 0.24 * t.s, tilt = 0.12, ax = { x: dir.z, y: 0, z: -dir.x };
    const q = { x: ax.x * Math.sin(tilt / 2), y: 0, z: ax.z * Math.sin(tilt / 2), w: Math.cos(tilt / 2) }, up = rot(q, { x: 0, y: L / 2 + 0.3, z: 0 });
    const b = this.P.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(t.x + up.x, t.y + up.y, t.z + up.z).setRotation(mul(q, yawQ(t.yaw))).setAngularDamping(0.7).setLinearDamping(0.05).setAngvel({ x: ax.x * 0.35, y: 0, z: ax.z * 0.35 }));
    this.P.createCollider(RAPIER.ColliderDesc.capsule(L / 2 - r, r).setDensity(620).setFriction(0.9).setCollisionGroups(grp(SOLID, ALL)), b);
    const o = { id: this.nextId++, kind: 'log', r, L, b, tree: t.kind, s: t.s, vol: b.mass() / 620 }; this.bodies.push(o);
    this.events.push({ e: 'fell', tree: t.id, body: this.describe(o) }); return o;
  }
  describe(o) { return o.kind === 'rock' ? { id: o.id, kind: 'rock', r: o.r, pts: o.pts } : { id: o.id, kind: 'log', r: o.r, L: o.L, tree: o.tree, s: o.s }; }

  // ---- players -------------------------------------------------------------------------------
  addPlayer(id, name) {
    const d = this.T.depot, n = this.players.size, x = d.x - 6 + n * 1.6, z = d.z + 4;
    const b = this.P.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, this.T.heightAt(x, z) + 1, z).lockRotations().setCanSleep(false).setLinearDamping(0.1));
    this.P.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.33).setMass(85).setFriction(0).setCollisionGroups(grp(PERSON, ALL)), b);
    const p = { id, name, b, veh: null, yaw: Math.PI, in: { mx: 0, mz: 0, yaw: Math.PI, a: [0, 0, 0, 0] }, act: 0, saw: 0, hook: null }; this.players.set(id, p); return p;
  }
  removePlayer(id) { const p = this.players.get(id); if (!p) return; if (p.veh) this.leave(p); this.P.removeRigidBody(p.b); this.players.delete(id); }
  pos(p) { return p.veh ? p.veh.b.translation() : p.b.translation(); }
  use(p) {
    if (p.veh) return this.leave(p); const a = p.b.translation(); let best = null, bd = 5.2;
    for (const v of this.vehicles) if (!v.driver) { const d = len(sub(v.b.translation(), a)); if (d < bd) { bd = d; best = v; } }
    if (best) { p.veh = best; best.driver = p; best.b.wakeUp(); p.b.setEnabled(false); p.hook = null; }
  }
  leave(p) {
    const v = p.veh, q = v.b.rotation(), t = v.b.translation(); let o = null; v.driver = null; v.auto = 0; p.veh = null;
    for (const s of [-1, 1]) { const c = add(t, rot(q, { x: s * (v.M.half[0] + 0.9), y: 0, z: 0.5 })); const g = this.T.heightAt(c.x, c.z); if (!o || this.W.depthAt(c.x, c.z) < this.W.depthAt(o.x, o.z)) o = { x: c.x, y: Math.max(g + 1, t.y), z: c.z }; }
    p.b.setEnabled(true); p.b.setTranslation(o, true); p.b.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }
  stepPlayer(p) {
    if (p.veh) return; const b = p.b, i = p.in, t = b.translation(), v = b.linvel(), g = this.T.heightAt(t.x, t.z), w = this.W.depthAt(t.x, t.z);
    const hit = this.P.castRay(new RAPIER.Ray(t, { x: 0, y: -1, z: 0 }), 1.15, true, undefined, undefined, undefined, b), on = !!hit || t.y - g < 1.0;
    const wade = clamp(1 - w * 0.55, 0.3, 1), sp = (i.run ? 6 : 3.6) * wade, s = Math.sin(i.yaw), c = Math.cos(i.yaw), l = Math.max(1, Math.hypot(i.mx, i.mz));
    let tx = (s * i.mz - c * i.mx) / l * sp, tz = (c * i.mz + s * i.mx) / l * sp; if (tx || tz) p.yaw = Math.atan2(tx, tz);
    const n = this.T.normalAt(t.x, t.z); if (on && n.y < 0.62) { tx += n.x * 5; tz += n.z * 5; }
    const m = 85, k = on ? 0.2 : 0.03; let ix = (tx - v.x) * k * m, iz = (tz - v.z) * k * m, iy = 0;
    if (w > 0.35) { const f = this.W.velAt(t.x, t.z), a = Math.min(1, w * 0.6) * 0.09 * m; ix += (f.x - v.x) * a; iz += (f.z - v.z) * a; const sub2 = clamp((g + w - (t.y - 0.9)) / 1.8, 0, 1); iy += (sub2 * 1.25 * G * DT - v.y * sub2 * 0.06) * m; }
    if (i.jump && on && v.y < 1) iy += m * (4.6 - v.y);
    b.applyImpulse({ x: ix, y: iy, z: iz }, true); if (t.y < g - 0.3) b.setTranslation({ x: t.x, y: g + 1, z: t.z }, true);
    p.air = !on; p.saw = 0; if (!(i.a[0] > 0)) p.sawDone = false;
    if (i.a[0] > 0 && !p.hook && !p.sawDone) { // chainsaw
      const tr = this.trees.find(q => q.up && Math.hypot(q.x - t.x, q.z - t.z) < 2);
      if (tr) { p.saw = 1; tr.cut = (tr.cut || 0) + DT / 2.2; if (tr.cut >= 1) { p.sawDone = true; const d = Math.hypot(tr.x - t.x, tr.z - t.z) || 1; this.fell(tr, { x: (tr.x - t.x) / d, y: 0, z: (tr.z - t.z) / d }); } }
      else { const lg = this.bodies.find(q => q.kind === 'log' && q.L > 3.2 && len(sub(this.nearOnLog(q, t), t)) < 1.6); if (lg) { p.saw = 1; lg.cut = (lg.cut || 0) + DT / 1.6; if (lg.cut >= 1) { p.sawDone = true; this.splitLog(lg); } } }
    }
  }
  nearOnLog(o, p) { const c = o.b.translation(), a = rot(o.b.rotation(), { x: 0, y: 1, z: 0 }), d = sub(p, c), u = clamp(d.x * a.x + d.y * a.y + d.z * a.z, -o.L / 2, o.L / 2); return add(c, mulS(a, u)); }
  splitLog(o) {
    const c = o.b.translation(), q = o.b.rotation(), h = o.L / 2; this.removeBody(o);
    for (const s of [-1, 1]) { const b = this.P.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...Object.values(add(c, rot(q, { x: 0, y: s * (h / 2 + 0.03), z: 0 })))).setRotation(q).setAngularDamping(0.7));
      this.P.createCollider(RAPIER.ColliderDesc.capsule(h / 2 - o.r, o.r).setDensity(620).setFriction(0.9).setCollisionGroups(grp(SOLID, ALL)), b);
      const n = { id: this.nextId++, kind: 'log', r: o.r, L: h, b, tree: -1, s: o.s, vol: b.mass() / 620 }; this.bodies.push(n); this.events.push({ e: 'body', body: this.describe(n) }); }
  }
  removeBody(o) { this.cables = this.cables.filter(c => c.a.o !== o && c.b?.o !== o); for (const v of this.vehicles) if (v.grab === o) v.grab = null; this.P.removeRigidBody(o.b); this.bodies.splice(this.bodies.indexOf(o), 1); this.events.push({ e: 'gone', id: o.id }); }

  // ---- winch cables: first click hooks one end, second click the other ------------------------
  anchorNear(p) {
    const t = p.b.translation(); let best = null, bd = 3.4;
    for (const v of this.vehicles) { const d = len(sub(v.b.translation(), t)); if (d < bd + 1.4) { const l = unrot(v.b.rotation(), sub(t, v.b.translation())), z = l.z > 0 ? v.M.half[2] : -v.M.half[2]; best = { o: v, l: { x: 0, y: -0.15, z } }; bd = d - 1.4; } }
    for (const o of this.bodies) { const q = o.kind === 'log' ? this.nearOnLog(o, t) : o.b.translation(), d = len(sub(q, t)) - o.r; if (d < Math.min(bd, 2)) { bd = d; best = { o, l: unrot(o.b.rotation(), sub(q, o.b.translation())) }; } }
    if (!best) { const tr = this.trees.find(q => q.up && Math.hypot(q.x - t.x, q.z - t.z) < 2.2); if (tr) best = { tree: tr, w: { x: tr.x, y: tr.y + 0.7, z: tr.z } }; }
    return best;
  }
  hook(p) {
    if (p.veh) return; if (p.hook) { const c = p.hook, a = this.anchorNear(p); p.hook = null; if (a && a.o !== c.a.o) { c.b = a; c.len = len(sub(this.anchorPos(c.a), this.anchorPos(a))) + 0.2; delete c.p; } else this.cables.splice(this.cables.indexOf(c), 1); return; }
    const t = p.b.translation(), old = this.cables.find(c => c.b && [c.a, c.b].some(e => len(sub(this.anchorPos(e), t)) < 2.4)); if (old) { this.cables.splice(this.cables.indexOf(old), 1); return; }
    const a = this.anchorNear(p); if (a) { p.hook = { id: this.nextId++, a, p, len: 40, reel: 0 }; this.cables.push(p.hook); }
  }
  anchorPos(a) { return a.o ? add(a.o.b.translation(), rot(a.o.b.rotation(), a.l)) : a.w; }
  stepCables() {
    this.cables = this.cables.filter(c => [c.a, c.b].every(e => !e?.tree || e.tree.up) && (!c.p || this.players.has(c.p.id)));
    for (const c of this.cables) {
      if (!c.b) continue; const A = this.anchorPos(c.a), B = this.anchorPos(c.b), d = sub(B, A), L = len(d) || 1;
      let reel = 0; for (const v of [c.a.o, c.b.o]) if (v?.driver) reel += v.driver.in.reel || 0; c.len = clamp(c.len - clamp(reel, -1, 1) * 1.1 * DT, 1.5, 60); c.tension = 0;
      const x = L - c.len; if (x <= 0) { if (x < -0.5 && reel > 0) c.len = L; continue; }
      const n = mulS(d, 1 / L), vel = e => e.o ? e.o.b.velocityAtPoint(this.anchorPos(e)) : { x: 0, y: 0, z: 0 }, dv = sub(vel(c.b), vel(c.a)), rel = dv.x * n.x + dv.y * n.y + dv.z * n.z;
      const mm = Math.min(...[c.a.o, c.b.o].filter(Boolean).map(o => o.b.mass()));
      const f = clamp(x * mm * 60 + rel * mm * 7, 0, 260e3); c.tension = f; c.len = Math.max(c.len, L - 1.2);
      for (const [e, s, P] of [[c.a, 1, A], [c.b, -1, B]]) if (e.o) e.o.b.applyImpulseAtPoint(mulS(n, s * f * DT), P, true);
    }
  }

  // ---- machines ------------------------------------------------------------------------------
  surface(x, z) { // grip and rolling drag of the ground under a tyre or track
    const T = this.T, i = T.idx(x, z), l = T.loose[i], wet = Math.max(T.wet * 0.75, this.W.d[i] > 0.03 ? 1 : 0), rock = T.h[i] - T.rock[i] < 0.08, road = T.roadD[i] < 3 && l < 0.05;
    if (rock) return { mu: 0.85 - wet * 0.2, drag: 0.02 }; if (road) return { mu: 0.85 - wet * 0.22, drag: 0.02 };
    const s = clamp(l * 3, 0, 1); return { mu: 0.8 - s * 0.18 - wet * (0.24 + s * 0.1), drag: 0.035 + s * 0.08 + wet * 0.05 };
  }
  stepVehicle(v) {
    const { b, M } = v, inp = v.driver?.in; if (!inp) { v.rpm *= 0.95; v.pour = v.digging = 0; if (b.isSleeping()) return; }
    const q = b.rotation(), t = b.translation(), vel = b.linvel(), fwd = rot(q, { x: 0, y: 0, z: 1 }), up = rot(q, { x: 0, y: 1, z: 0 }), T = this.T;
    const thr = inp ? inp.mz : 0, str = inp ? -inp.mx : 0, spd = vel.x * fwd.x + vel.y * fwd.y + vel.z * fwd.z; v.spd = spd;
    v.steer += clamp(str - v.steer, -2.4 * DT, 2.4 * DT); let onN = 0, slip = 0;
    const nW = M.wheels.length, sag = M.kind === 'track' ? 0.045 : 0.1, k = v.mass * G / nW / sag, cd = 2 * 0.55 * Math.sqrt(k * v.mass / nW), trackM = M.kind === 'track', mw = v.mass / nW;
    const top = up.y; if (top > 0.25) for (let i = 0; i < nW; i++) {
      const W = M.wheels[i], w = v.wheels[i], ax = add(t, rot(q, { x: W.x, y: -M.rideY + W.r + 0.35, z: W.z })), g = this.T.heightAt(ax.x, ax.z);
      let dist = (ax.y - g) * 1, n = T.normalAt(ax.x, ax.z), solid = null;
      const hit = this.P.castRayAndGetNormal(new RAPIER.Ray(ax, { x: -up.x, y: -up.y, z: -up.z }), W.r + 0.6, false, undefined, grp(ALL, SOLID), undefined, b); if (hit && hit.timeOfImpact < dist) { dist = hit.timeOfImpact; n = hit.normal; solid = hit.collider.parent(); }
      const comp = W.r + 0.35 + sag - dist; w.c = clamp(comp, -0.25, 0.4); w.on = comp > 0; if (!w.on) { w.spin += (thr * M.speed) * DT / W.r; continue; } onN++;
      const P = { x: ax.x, y: ax.y - dist, z: ax.z }, pv = b.velocityAtPoint(P), vn = pv.x * n.x + pv.y * n.y + pv.z * n.z;
      const Nf = clamp(comp * k + (comp > 0.25 ? (comp - 0.25) * k * 4 : 0) - vn * cd, 0, v.mass * G * 1.5);
      let f = fwd; if (W.steer) f = rot(mul(q, yawQ(v.steer * W.steer * (1 - Math.min(0.55, Math.abs(spd) * 0.035)))), { x: 0, y: 0, z: 1 });
      const fn = f.x * n.x + f.y * n.y + f.z * n.z; f = { x: f.x - n.x * fn, y: f.y - n.y * fn, z: f.z - n.z * fn }; f = mulS(f, 1 / (len(f) || 1));
      const s = { x: n.y * f.z - n.z * f.y, y: n.z * f.x - n.x * f.z, z: n.x * f.y - n.y * f.x }, S = solid ? { mu: 0.7, drag: 0.02 } : this.surface(ax.x, ax.z);
      const vf = pv.x * f.x + pv.y * f.y + pv.z * f.z, vs = pv.x * s.x + pv.y * s.y + pv.z * s.z, lim = S.mu * Nf * (trackM ? 1.12 : 1);
      const target = trackM ? thr * M.speed + str * W.side * -M.turn * (thr < -0.1 ? -1 : 1) * -1 * -1 : thr * M.speed, power = M.force / nW * (trackM ? 1.6 : W.drive * 1.5);
      let ff; if (inp && (Math.abs(target) > 0.02)) { const brake = target * vf < -0.2; ff = clamp((target - vf) * mw * (trackM ? 8 : 3), -(brake ? lim : power), brake ? lim : power); } else ff = clamp(-vf * mw * (inp && !inp.brake && !trackM ? 1.2 : 20), -lim, lim);
      if (inp?.brake) ff = clamp(-vf * mw * 20, -lim, lim);
      ff -= clamp(vf * 6, -1, 1) * Nf * S.drag;
      let fs = clamp(-vs * mw * 14, -lim, lim) * (trackM && Math.abs(str) > 0.05 ? 0.5 : 1); const tot = Math.hypot(ff, fs); if (tot > lim) { ff *= lim / tot; fs *= lim / tot; slip += 1; }
      // parked on a slope: cancel the downhill creep too
      if (!thr && !str && Math.abs(vf) < 0.15 && Math.abs(vs) < 0.15) { const gx = -G * mw; ff -= clamp(gx * f.y, -lim * 0.8, lim * 0.8); fs -= clamp(gx * s.y, -lim * 0.8, lim * 0.8); }
      b.applyImpulseAtPoint({ x: (n.x * Nf + f.x * ff + s.x * fs) * DT, y: (n.y * Nf + f.y * ff + s.y * fs) * DT, z: (n.z * Nf + f.z * ff + s.z * fs) * DT }, P, true);
      const wheelV = tot > lim ? target : vf; w.spin += wheelV * DT / W.r;
      if (!solid && (Math.abs(vf) > 0.15 || tot > lim)) this.rut(ax.x, ax.z, Nf / (v.mass * G / nW), tot > lim);
    }
    v.slip = nW ? slip / nW : 0;
    this.floatVehicle(v, q, t, vel);
    if (inp) this.stepTools(v, inp, q); const eff = Math.max(Math.abs(thr), Math.abs(str) * 0.7, v.work || 0); v.rpm += ((inp ? 0.25 + eff * 0.75 : 0) - v.rpm) * 0.06;
    if (Math.abs(spd) > 0.5) this.knockTrees(v, t, fwd, Math.sign(spd));
    if (v.grab) this.stepGrab(v, q);
  }
  rut(x, z, load, spin) { // wheels firm up loose soil and press ruts into soft or wet ground
    const T = this.T, i = T.idx(x, z), l = T.loose[i]; if (l > 0) { T.loose[i] = Math.max(0, l - 0.012 * load); T.touch(i); }
    if ((l > 0.03 || T.wet > 0.35) && T.roadD[i] > 3 && T.h[i] - T.rock[i] > 0.4) {
      const m = 0.0011 * load * (l > 0.03 ? 1.6 : T.wet) * (spin ? 2 : 1), o = [i - 2, i + 2, i - 2 * N, i + 2 * N].filter(c => c >= 0 && c < N * N && T.h[c] < T.h[i] + 0.16);
      if (o.length === 4) { T.h[i] -= m; T.loose[i] = Math.max(0, T.loose[i] - m); for (const c of o) { T.h[c] += m / 4; T.loose[c] += m / 4; T.touch(c); } T.touch(i); }
    }
  }
  floatVehicle(v, q, t, vel) {
    const w = this.W.depthAt(t.x, t.z); if (w < 0.25) return; const sh = this.T.heightAt(t.x, t.z) + w, [hx, hy, hz] = v.M.half, sb = clamp((sh - (t.y - hy)) / (2 * hy), 0, 1); if (!sb) return;
    const f = this.W.velAt(t.x, t.z), lift = 1000 * 8 * hx * hy * hz * sb * 0.55 * G, dx = f.x - vel.x, dz = f.z - vel.z, dr = 0.5 * 1000 * 1.1 * 2 * hz * hy * 2 * sb * Math.hypot(dx, dz);
    v.b.applyImpulse({ x: clamp(dx * dr, -2e5, 2e5) * DT, y: (lift - vel.y * v.mass * sb) * DT, z: clamp(dz * dr, -2e5, 2e5) * DT }, true);
  }
  knockTrees(v, t, fwd, s) {
    const R = v.M.half[2] + (v.type === 'dozer' && s > 0 ? 1.3 : 0.55), W = v.type === 'dozer' ? 2.1 : v.M.half[0] + 0.2;
    if (v.type === 'tipper' && Math.abs(v.spd) < 6) return;
    for (const tr of this.trees) { if (!tr.up) continue; const dx = tr.x - t.x, dz = tr.z - t.z; if (dx * dx + dz * dz > 30) continue; const a = (dx * fwd.x + dz * fwd.z) * s, c = Math.abs(dx * fwd.z - dz * fwd.x); if (a > 0 && a < R + 0.35 && c < W) { this.fell(tr, { x: fwd.x * s, y: 0, z: fwd.z * s }); v.b.applyImpulse(mulS(fwd, -s * v.mass * 0.35), true); } }
  }
  drive(v, name, input) { // hydraulic joint: ramps up, stops at its limits
    const [, lo, hi, rate] = v.M.joints[name]; v.jv[name] += clamp(input * rate - v.jv[name], -rate * 5 * DT, rate * 5 * DT); const old = v.j[name];
    v.j[name] = clamp(old + v.jv[name] * DT, lo, hi); if (v.j[name] === old) v.jv[name] *= 0.5; return v.j[name] !== old;
  }
  worldPt(v, p) { return add(v.b.translation(), rot(v.b.rotation(), p)); }
  stepTools(v, inp, q) {
    let a = inp.a; v.work = 0; v.digging = 0; v.pour = 0; const old = { ...v.j };
    if (v.type === 'excavator') a = this.autoDig(v, inp, a);
    const names = Object.keys(v.M.joints); let moved = false;
    names.forEach((n, i) => { if (this.drive(v, n, a[i] || 0)) moved = true; }); if (moved) v.work = 0.5;
    if (moved && v.type === 'excavator') moved = !this.armBlocked(v, q, old);
    if (v.type === 'excavator') this.excavate(v, q, old, moved); else if (v.type === 'loader') this.loaderDig(v, q, old); else if (v.type === 'dozer') this.doze(v, q); else this.tip(v, q);
    if (moved) this.placeTools(v); if (moved || v.lastLoad !== v.load) { this.setMass(v); v.lastLoad = v.load; }
  }
  // The arm stalls against trees, houses and machines instead of being forced through them. Keep pushing a tree and it goes over.
  armBlocked(v, q, old) {
    const hit = j => { const f = excavatorFK(j), out = []; this.P.intersectionsWithShape(this.worldPt(v, f.mid), mul(q, mul(yawQ(j.swing), pitchQ(-f.a3))), v.tools.bucket.shape, c => { const b = c.parent(); if (b === this.ground ? !this.tileSet.has(c.handle) : this.hullOf.has(b.handle)) out.push(c); return true; }, undefined, grp(TOOL, SOLID | HULL), undefined, v.b); return out; };
    const h = hit(v.j); if (!h.length) { v.push = 0; return false; }
    const tree = this.trees.find(t => t.up && h.some(c => c.handle === t.c.handle)); v.push = (v.push || 0) + DT; v.work = 1;
    if (tree && v.push > 0.5) { const f = rot(q, { x: Math.cos(v.j.swing) * Math.sign(v.jv.swing || 1), y: 0, z: -Math.sin(v.j.swing) * Math.sign(v.jv.swing || 1) }); this.fell(tree, Math.abs(v.jv.swing) > 0.05 ? f : { x: (tree.x - v.b.translation().x) / 8, y: 0, z: (tree.z - v.b.translation().z) / 8 }); v.push = 0; return false; }
    if (hit(old).length && !tree) { const was = v.j; for (const k in was) if (k !== 'swing' && Math.abs(v.jv[k]) > 0.01) return false; } // already touching: allow lifting clear
    v.j = { ...old }; for (const k in v.jv) v.jv[k] *= 0.3; return true;
  }
  autoDig(v, inp, a) { // hold the assist key: reach, bite, curl, lift. Any manual input cancels it.
    if (!inp.auto || a.some((x, i) => i && x)) { v.auto = 0; return a; }
    const f = excavatorFK(v.j), tip = this.worldPt(v, f.tip), gap = tip.y - this.T.heightAt(tip.x, tip.z), j = v.j, to = (n, x) => clamp((x - j[n]) * 4, -1, 1);
    if (!v.auto) v.auto = v.load > v.M.cap * 0.85 ? 4 : 1;
    if (v.auto === 1) { if (gap < 0.08 && j.stick < 1.3) v.auto = 2; const r = [a[0], j.stick > 1.25 || gap < 0.7 ? 0 : 0, to('stick', 0.95), to('bucket', 0.35)]; r[1] = Math.abs(j.stick - 0.95) < 0.25 ? -1 : j.boom < 0.5 && gap < 1 ? 0.8 : 0; if (gap < 0.08) v.auto = 2; return r; }
    if (v.auto === 2) { if (v.load > v.M.cap * 0.9 || j.stick > 2.1) v.auto = 3; return [a[0], gap < -0.42 ? 0.5 : gap > -0.22 ? -0.8 : 0, 0.62, a3In(f) ? 0.1 : 0.3]; }
    if (v.auto === 3) { if (j.bucket > 2.0 || f.a3 < -3.3) v.auto = 4; return [a[0], 0.55, 0, 1]; }
    return [a[0], j.boom < 0.75 ? 0.9 : 0, 0, f.a3 > -3.1 ? 0.8 : f.a3 < -3.6 ? -0.8 : 0];
    function a3In(k) { return k.a3 < -2; }
  }
  excavate(v, q, old, moved) {
    const T = this.T; let f = excavatorFK(v.j), tip = this.worldPt(v, f.tip), pen = T.heightAt(tip.x, tip.z) - tip.y;
    const dir = rot(q, { x: Math.sin(v.j.swing), y: 0, z: Math.cos(v.j.swing) }), dl = Math.hypot(dir.x, dir.z) || 1, dx = dir.x / dl, dz = dir.z / dl;
    if (pen > 0) {
      const room = v.M.cap - v.load; let got = 0;
      if (room > 0 && moved && !v.grab) T.rect(tip.x, tip.z, dx, dz, v.M.width / 2, 0.5, i => { if (got < room) got += T.cut(i, tip.y, 9 * DT, 3.2 * DT); });
      else if (moved && f.a3 > -2.4) T.rect(tip.x, tip.z, dx, dz, v.M.width / 2, 0.4, i => { const m = T.cut(i, tip.y, 1.5 * DT, 0) / (DX * DX); if (m) { const o = T.idx(tip.x - dx * 1.1, tip.z - dz * 1.1); T.add(o, m); } });
      got = Math.min(got, room); v.load += got; if (got > 0) { v.digging = got / DT; v.work = 1; }
      pen = T.heightAt(tip.x, tip.z) - tip.y;
      if (pen > 0.12) { // the ground pushes back: stalls the arm and can lift the machine
        const f2 = excavatorFK(old), t2 = this.worldPt(v, f2.tip); if (pen > 0.28 && T.heightAt(t2.x, t2.z) - t2.y < pen) { v.j.boom = old.boom; v.j.stick = old.stick; v.j.bucket = old.bucket; if (pen > 0.5) v.j.boom = Math.min(v.M.joints.boom[2], v.j.boom + 0.25 * DT); }
        const pv = v.b.velocityAtPoint(tip), F = clamp((pen - 0.12) * 5e5 - pv.y * 6e4, 0, v.mass * G * 0.55); v.b.applyImpulseAtPoint({ x: -clamp(pv.x * 3e4, -5e4, 5e4) * DT, y: F * DT, z: -clamp(pv.z * 3e4, -5e4, 5e4) * DT }, tip, true); v.work = 1;
      }
    }
    if (v.load > 0) { const open = f.a3 - (-2.35); if (open > 0) this.pour(v, tip, Math.min(v.load, (0.5 + open * 2.4) * DT), 0.8); }
  }
  loaderDig(v, q, old) {
    const T = this.T, f = loaderFK(v.j), tip = this.worldPt(v, f.tip), fw = rot(q, { x: 0, y: 0, z: 1 }), pen = T.heightAt(tip.x, tip.z) - tip.y, pitch = v.j.tilt + Math.asin(clamp(fw.y, -1, 1));
    if (pen > 0) {
      const room = v.M.cap - v.load; let got = 0;
      if (room > 0 && pitch < 0.6 && v.spd > 0.05) T.rect(tip.x, tip.z, fw.x, fw.z, v.M.width / 2, 0.4, i => { if (got < room) got += T.cut(i, tip.y, 6 * DT, 0.7 * DT); });
      got = Math.min(got, room); v.load += got; if (got > 0) { v.digging = got / DT; v.work = 1; }
      v.b.applyImpulseAtPoint(mulS(fw, -clamp(v.spd, -1, 1) * Math.min(pen, 1) * (room > 0 ? 45e3 : 110e3) * DT), tip, true);
      if (pen > 0.2) { const p2 = this.worldPt(v, loaderFK(old).tip); if (T.heightAt(p2.x, p2.z) - p2.y < pen) { v.j.arm = old.arm; if (v.j.tilt < old.tilt) v.j.tilt = old.tilt; } if (pen > 0.35) v.j.arm += 0.15 * DT; }
    }
    if (v.load > 0 && pitch < -0.25) this.pour(v, tip, Math.min(v.load, (-pitch - 0.2) * 9 * DT), 1.2);
  }
  doze(v, q) {
    const T = this.T, fw = rot(q, { x: 0, y: 0, z: 1 }), P = this.worldPt(v, { x: 0, y: v.j.blade - v.M.rideY, z: BLADE.z }), sgn = v.spd > 0.05; if (!sgn) return; P.y -= fw.y * BLADE.z * 0.7; // blade levelling: only part of the machine's nose dip reaches the cut
    let vol = 0; const L = Math.hypot(fw.x, fw.z) || 1, x = fw.x / L, z = fw.z / L;
    T.rect(P.x, P.z, x, z, v.M.width / 2, 0.45, (i) => { vol += T.cut(i, P.y + 0.02, 14 * DT, 1.6 * DT); });
    if (vol > 0) { // dirt rolls into the lowest spots first; a full blade spills past its ends
      const cells = [], wide = v.M.width / 2 + Math.min(1.3, (v.pile || 0) * 0.13), T2 = T.h; T.rect(P.x + x * 1.45, P.z + z * 1.45, x, z, wide, 0.95, i => cells.push(i)); cells.sort((a, b) => T2[a] - T2[b]);
      let left = vol / (DX * DX), n = 1; while (n < cells.length && (T2[cells[n]] - T2[cells[0]]) * n < left + cells.slice(0, n).reduce((q, i) => q + T2[i] - T2[cells[0]], 0)) n++; const level = (left + cells.slice(0, n).reduce((q, i) => q + T2[i], 0)) / n;
      for (let c = 0; c < n; c++) { const add = Math.min(left, Math.max(0, level - T2[cells[c]])); if (add > 0) { T.add(cells[c], add); left -= add; } } if (left > 1e-5) T.add(cells[0], left); v.digging = vol / DT; v.work = 1; }
    let pile = 0; T.rect(P.x + x * 1.2, P.z + z * 1.2, x, z, v.M.width / 2, 0.9, i => { pile += Math.max(0, T.h[i] - P.y) * DX * DX; });
    v.pile = pile; v.b.applyImpulseAtPoint(mulS(fw, -Math.min(pile * SOIL * G * 0.85, 2.2e5) * DT * Math.min(1, v.spd)), P, true);
  }
  tip(v) {
    if (v.load <= 0 || v.j.bed < 0.38) return; const p = this.worldPt(v, this.bedPoint(v, 0, 0.2, -0.45)); this.pour(v, p, Math.min(v.load, (v.j.bed - 0.33) * 11 * DT), 1.15);
  }
  pour(v, p, vol, r) { // dirt lands in a truck bed if one is below, otherwise on the ground
    v.load = Math.max(0, v.load - vol); v.pour = vol / DT; if (v.load < 0.002) { vol += v.load; v.load = 0; }
    for (const t of this.vehicles) if (t.type === 'tipper' && t !== v && t.j.bed < 0.2) {
      const l = unrot(t.b.rotation(), sub(p, t.b.translation())); if (Math.abs(l.x) < BED.hx + 0.35 && l.z > BED.pivotZ - 0.2 && l.z < BED.pivotZ + BED.len + 0.3 && l.y > BED.pivotY) {
        const g = Math.min(vol, t.M.cap - t.load); t.load += g; vol -= g; t.b.wakeUp(); if (t.lastLoad === undefined || Math.abs(t.load - t.lastLoad) > 0.05) { this.setMass(t); t.lastLoad = t.load; } if (vol > 0) this.T.deposit(p.x + BED.hx + 1, p.z, vol, r); return; }
    }
    if (vol > 0) this.T.deposit(p.x, p.z, vol, r);
  }
  toggleGrab(v) {
    if (v.type !== 'excavator') return; if (v.grab) { v.grab.b.setLinearDamping(0.05); v.grab = null; return; }
    const m = this.worldPt(v, excavatorFK(v.j).mid); let bd = 1.5; for (const o of this.bodies) { const c = o.kind === 'log' ? this.nearOnLog(o, m) : o.b.translation(), d = len(sub(c, m)) - o.r; if (d < bd) { bd = d; v.grab = o; v.gl = o.kind === 'log' ? unrot(o.b.rotation(), sub(c, o.b.translation())) : { x: 0, y: 0, z: 0 }; } }
  }
  stepGrab(v, q) {
    const o = v.grab, f = excavatorFK(v.j), hold = this.worldPt(v, { x: f.mid.x, y: f.mid.y - o.r * 0.6, z: f.mid.z }), P = add(o.b.translation(), rot(o.b.rotation(), v.gl)), d = sub(hold, P), m = o.b.mass();
    if (len(d) > 3.5) { v.grab = null; return; } const pv = o.b.velocityAtPoint(P), hv = v.b.velocityAtPoint(hold), F = {}; for (const k of 'xyz') F[k] = (d[k] * 9 + hv[k] - pv[k]) * m * 0.22 / DT; F.y += m * G;
    const l = len(F), mx = 1.6e5; if (l > mx) for (const k of 'xyz') F[k] *= mx / l; o.b.applyImpulseAtPoint(mulS(F, DT), P, true); v.b.applyImpulseAtPoint(mulS(F, -DT), this.worldPt(v, f.mid), true); const w = o.b.angvel(); o.b.setAngvel(mulS(w, 0.93), true);
  }

  // ---- loose bodies in water -----------------------------------------------------------------
  stepBodies() {
    for (const o of this.bodies) {
      const t = o.b.translation(), i = this.T.idx(t.x, t.z), w = this.W.d[i]; if (w < 0.08) continue; const f = this.W.velAt(t.x, t.z), g = this.T.h[i];
      if (o.b.isSleeping() && (o.kind === 'rock' ? Math.hypot(f.x, f.z) < 3 : w < o.r * 1.1)) continue;
      const sh = g + w, m = o.b.mass(), pts = o.kind === 'log' ? [-0.4, 0, 0.4] : [0];
      for (const u of pts) { const p = add(t, rot(o.b.rotation(), { x: 0, y: u * (o.L || 0), z: 0 })), sb = clamp((sh - (p.y - o.r)) / (2 * o.r), 0, 1); if (!sb) continue;
        const v = o.b.velocityAtPoint(p), dx = f.x - v.x, dz = f.z - v.z, A = (o.kind === 'log' ? o.L / 3 * 2 * o.r : 3.1 * o.r * o.r) * sb, dr = 500 * A * Math.hypot(dx, dz), mm = m / pts.length, c = mm * 0.5 / DT;
        o.b.applyImpulseAtPoint({ x: clamp(dx * dr, -c, c) * DT, y: (1000 * o.vol / pts.length * sb * G - v.y * mm * 1.6 * sb) * DT, z: clamp(dz * dr, -c, c) * DT }, p, true); }
    }
  }
  obstacles() { // settled rocks and logs raise the bed for the water, but still leak
    const { obs } = this.W, T = this.T, next = new Map();
    for (const o of this.bodies) {
      const v = o.b.linvel(); if (Math.hypot(v.x, v.y, v.z) > 0.6 || this.vehicles.some(x => x.grab === o)) continue; const c = o.b.translation(), q = o.b.rotation(), n = o.kind === 'log' ? Math.ceil(o.L / 0.5) : 0;
      for (let s = 0; s <= n; s++) { const p = n ? add(c, rot(q, { x: 0, y: (s / n - 0.5) * o.L, z: 0 })) : c;
        T.each(p.x, p.z, Math.max(o.r, 0.36), (i, d) => { const top = p.y + Math.sqrt(Math.max(0, o.r * o.r - d * d)) * 0.9 - T.h[i]; if (top > 0.05 && p.y - o.r < T.h[i] + (next.get(i) || 0) + 0.45) next.set(i, Math.max(next.get(i) || 0, top)); }); }
    }
    for (const i of this.obsCells || []) if (!next.has(i)) obs[i] = 0; for (const [i, h] of next) obs[i] = h; this.obsCells = [...next.keys()];
  }

  step() {
    this.tick++; this.time += DT;
    for (const p of this.players.values()) this.stepPlayer(p); for (const v of this.vehicles) this.stepVehicle(v);
    this.stepCables(); this.stepBodies(); if (this.tick % 3 === 0) { this.T.slump(); this.T.slump(); if (this.inlineWater) this.W.step(0.05); } if (this.tick % 30 === 0) this.obstacles();
    this.syncColliders(); this.P.step();
    if (this.tick % 60 === 0) for (const o of [...this.bodies, ...this.vehicles]) { const t = o.b.translation(), x = clamp(t.x, 3, SIZE - 3), z = clamp(t.z, 3, SIZE - 3), g = this.T.heightAt(x, z); if (o.L && (z !== t.z || x !== t.x)) { this.removeBody(o); continue; } if (x !== t.x || z !== t.z || t.y < g - 2) { o.b.setTranslation({ x, y: g + 1.5, z }, true); o.b.setLinvel({ x: 0, y: 0, z: 0 }, true); } }
  }
  flip(p) { const v = p.veh; if (!v) return; const t = v.b.translation(), f = rot(v.b.rotation(), { x: 0, y: 0, z: 1 }); v.b.setTranslation({ x: t.x, y: this.T.heightAt(t.x, t.z) + v.M.rideY + 0.6, z: t.z }, true); v.b.setRotation(yawQ(Math.atan2(f.x, f.z)), true); v.b.setLinvel({ x: 0, y: 0, z: 0 }, true); v.b.setAngvel({ x: 0, y: 0, z: 0 }, true); }
  floodedHouses() { return this.T.houses.map(p => +[[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].some(([a, b]) => this.W.depthAt(p.x + a, p.z + b) > 0.25)); }
}
