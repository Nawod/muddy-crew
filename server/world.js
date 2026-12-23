import RAPIER from '@dimforge/rapier3d-compat';
import { N, DX, SIZE, TILE, NT } from '../shared/config.js';
import { Terrain, riverX, riverBed, CHANNEL, rng, fbm } from './terrain.js';
import { Water } from './water.js';
import { MACHINES, HOE, LOAD, excavatorFK, loaderFK, BED, BLADE } from '../shared/machines.js';
import { STRUCT } from '../shared/structures.js'; import { PROPS } from '../shared/props.js'; import { TOOLS, T_ } from '../shared/tools.js';
import { ROCKS, rockNeed } from '../shared/nature.js'; import { Woods } from './woods.js'; import { Build } from './build.js'; import { Arms } from './arms.js';

await RAPIER.init();
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const DT = 1 / 60, G = 9.81;
// collision groups: membership << 16 | filter
const GROUND = 1, SOLID = 2, HULL = 4, PERSON = 8, TOOL = 16, FIXED = 32;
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
const PWR = { excavator: 150, dozer: 240, loader: 190, tipper: 270, backhoe: 78, grabber: 150, hammer: 150, roller: 85 }; // engine, kW

export class World {
  // water: pass true to step the water in-process (tests); the server uses a worker thread instead
  constructor({ inlineWater = false } = {}) {
    this.T = new Terrain().generate(); this.W = new Water(this.T).prefill(); this.inlineWater = inlineWater;
    this.P = new RAPIER.World({ x: 0, y: -G, z: 0 }); this.P.timestep = DT; this.P.numSolverIterations = 6;
    this.ground = this.P.createRigidBody(RAPIER.RigidBodyDesc.fixed()); this.tileCol = new Array(NT * NT).fill(null);
    this.T.col.fill(1); this.syncColliders(1e9);
    this.vehicles = []; this.bodies = []; this.trees = []; this.players = new Map(); this.cables = []; this.events = []; this.npcs = []; this.zombies = []; this.shots = []; this.fires = []; this.hunting = false;
    this.tileSet = new Set(this.tileCol.map(c => c.handle)); this.hullOf = new Set(); this.own = new Map(); this.q = new RAPIER.EventQueue(true); this.hits = 0; this.blasting = true; this.nextId = 1; this.time = 0; this.tick = 0; this.treeOf = new Map(); this.loaded = new Set(); this.links = new Set();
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
    for (const o of T.structs) for (const [x, y, z, hx, hy, hz, tilt] of STRUCT[o.type].boxes) {
      const q = mul(yawQ(o.yaw), tilt ? { x: 0, y: 0, z: Math.sin(tilt / 2), w: Math.cos(tilt / 2) } : yawQ(0)), c = rot(yawQ(o.yaw), { x, y, z });
      this.P.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(o.x + c.x, o.y + c.y, o.z + c.z).setRotation(q).setFriction(0.8).setCollisionGroups(grp(SOLID, ALL)), this.ground);
    }
    const y0 = Math.PI; // machines parked facing the depot exit
    this.addVehicle('excavator', depot.x - 9, depot.z - 9, y0); this.addVehicle('dozer', depot.x - 2, depot.z - 10, y0);
    this.addVehicle('loader', depot.x + 5, depot.z - 9, y0); this.addVehicle('tipper', depot.x + 12, depot.z - 6, y0); this.addVehicle('tipper', depot.x + 12, depot.z + 8, y0);
    this.addVehicle('excavator', T.town.x + 1, 344, Math.PI); this.addVehicle('backhoe', depot.x - 14, depot.z - 1, y0); this.addVehicle('grabber', T.mill.x + 10, T.mill.z + 6, 0); this.addVehicle('roller', depot.x + 18, depot.z - 9, y0);
    for (let i = 0; i < 44; i++) { const a = R() * 6.28, r = Math.sqrt(R()) * 15; this.addRock(quarry.x + Math.cos(a) * r, quarry.z + Math.sin(a) * r, 0.4 + R() ** 1.7 * 0.75, i); }
    for (let i = 0; i < 26; i++) { const z = 30 + R() * 300, s = R() < 0.5 ? -1 : 1; this.addRock(riverX(z) + s * (CHANNEL + 1 + R() * 5), z, 0.35 + R() ** 2 * 0.7, 50 + i); }
    this.scatter(R); let n = 0; for (let tries = 0; tries < 14000 && n < 1500; tries++) {
      const x = 5 + R() * (SIZE - 10), z = 5 + R() * (SIZE - 10), d = Math.abs(x - riverX(z)), i = T.idx(x, z);
      const dens = 0.45 + fbm(x * 0.02 + 50, z * 0.02) * 1.5 + clamp((d - 40) / 60, -0.4, 0.5);
      if (R() > dens || d < CHANNEL + 5 || T.roadD[i] < 6 || Math.hypot(x - depot.x, z - depot.z) < 27 || Math.hypot(x - quarry.x, z - quarry.z) < 20) continue;
      if (houses.some(p => Math.hypot(p.x - x, p.z - z) < 10) || (Math.abs(x - T.town.x) < 26 && z > 345 && z < 440) || T.normalAt(x, z).y < 0.72 || (Math.abs(x - T.farm.x + 6) < 32 && Math.abs(z - T.farm.z - 14) < 38) || T.structs.some(o => Math.hypot(o.x - x, o.z - z) < STRUCT[o.type].r)) continue;
      const high = R() < clamp((T.h[i] - 31) / 18, 0.08, 0.93), k = R(), kind = high ? (k < 0.45 ? 0 : 1) : d < 45 ? (k < 0.7 ? 2 : 3) : k < 0.45 ? 2 : 3; // pine and spruce up the hill, birch near the river, oak on the flat
      this.plant(n++, x, z, kind, R(), R() * 6.28);
    }
  }
  scatter(R) { // things people left lying around; all of it can be pushed, carried or washed away
    const T = this.T, { depot, farm, town, mill } = T, P = (t, x, z, yaw = R() * 6.28, lift = 0) => this.addProp(t, x, z, yaw, lift);
    for (let i = 0; i < 18; i++) P('bag', depot.x - 14 + (i % 3) * 0.75, depot.z + 12 + ((i / 3 | 0) % 2) * 0.5, 0, (i / 6 | 0) * 0.25);
    for (let i = 0; i < 6; i++) P('barrel', depot.x + 17 + (i % 3) * 0.75, depot.z + 6 + (i / 3 | 0) * 0.8); for (let i = 0; i < 5; i++) P('crate', depot.x - 12 + (i % 2) * 0.95, depot.z + 15 + (i / 2 | 0), 0.1); for (let i = 0; i < 6; i++) P('cone', depot.x - 5 + i * 2.6, depot.z + 19);
    for (let i = 0; i < 9; i++) P('bale', farm.x + 4 + R() * 16, farm.z + 14 + R() * 22); for (let i = 0; i < 12; i++) P('fence', farm.x + 13, farm.z + 12 + i * 2.6, Math.PI / 2); for (let i = 0; i < 8; i++) P('fence', farm.x + 11 - i * 2.6, farm.z + 11.2, 0);
    T.houses.forEach((h, i) => { const s = Math.sin(h.yaw), c = Math.cos(h.yaw), at = (a, b) => [h.x + c * a + s * b, h.z - s * a + c * b]; if (i % 2) P('bin', ...at(4.6, 4.4)); if (i % 3 === 0) P('bench', ...at(-3, 5.4), h.yaw + Math.PI); if (i % 4 === 1) P('car', ...at(6.4, 1.5), h.yaw + Math.PI); });
    for (const z of [380, 389]) P('bench', town.x + 27, z, z < 384 ? 0 : Math.PI); for (let i = 0; i < 4; i++) P('barrel', mill.x - 7, mill.z - 6 + i * 0.8);
    for (const [x, z, y] of [[depot.x - 7, depot.z + 9, 0.2], [depot.x + 8, depot.z + 13, -0.3], [mill.x - 9, mill.z + 2, 1.5], [T.town.x + 6, 338, 0.1]]) P('stock', x, z, y); for (let i = 0; i < 6; i++) P('barrier', depot.x + 21, depot.z - 3 + i * 1.1, 0); // building supplies
    for (let i = 0; i < 6; i++) this.addRock(depot.x + 1 + (i % 3 - 1) * 1.6, 337 + (i / 3 | 0) * 1.7, 0.55 + R() * 0.3, 90 + i).fall = true; // rockfall across the town road
  }
  addProp(type, x, z, yaw = 0, lift = 0) {
    const M = PROPS[type], [r, hh] = M.round || [], half = M.half || [r, hh, r], h = M.side ? r : half[1], q = M.side ? mul(yawQ(yaw), { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }) : yawQ(yaw);
    const b = this.P.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, this.T.heightAt(x, z) + h + 0.03 + lift, z).setRotation(q).setAngularDamping(type === 'car' ? 1.5 : 0.8).setLinearDamping(type === 'car' ? 0.6 : 0.05));
    this.P.createCollider(this.loud((M.round ? RAPIER.ColliderDesc.cylinder(hh, r) : RAPIER.ColliderDesc.cuboid(...half)).setMass(M.mass), M.brk ? Math.min(M.brk, M.mass * 250) : M.mass * 250).setFriction(type === 'bag' ? 1.1 : ['cblock', 'barrier', 'stock'].includes(type) ? 0.85 : 0.6).setCollisionGroups(grp(SOLID, ALL)), b);
    const o = { id: this.nextId++, kind: 'prop', type, r: M.round ? r : Math.max(0.1, Math.min(half[1], half[2] + 0.1)), top: half[1], b, vol: M.vol, M }; return this.keep(o);
  }
  addVehicle(type, x, z, yaw) {
    const M = MACHINES[type], y = this.T.heightAt(x, z) + M.rideY + 0.1;
    const b = this.P.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(yawQ(yaw)).setAngularDamping(0.6).setLinearDamping(0.02).setCanSleep(true));
    const [hx, hy, hz] = M.half, v = { id: this.nextId++, type, M, b, j: {}, jv: {}, load: 0, wheels: M.wheels.map(() => ({ c: 0, spin: 0, on: false, sink: 0 })), driver: null, steer: 0, slip: 0, digging: 0, pour: 0, rpm: 0, idle: 0, grab: null, tools: {}, auto: 0, hload: 0, seat: 0, E: HOE[type], L: LOAD[type], hk: type === 'backhoe' ? 'hload' : 'load', hcap: M.hcap || M.cap, hw: M.hwidth || M.width };
    for (const [k, a] of Object.entries(M.joints)) { v.j[k] = a[0]; v.jv[k] = 0; }
    // buckets, blades and beds never collide with the ground: the digging code owns that contact
    const col = (d, m = HULL) => this.P.createCollider(d.setDensity(0).setFriction(0.5).setCollisionGroups(grp(m, m === TOOL ? ALL & ~GROUND : ALL)), b);
    col(this.loud(RAPIER.ColliderDesc.cuboid(hx, hy, hz), M.mass * 60));
    if (type === 'excavator' || type === 'grabber' || type === 'hammer') col(RAPIER.ColliderDesc.cuboid(1.35, 0.8, 1.5).setTranslation(0, 1.45, -0.6));
    if (v.E) v.tools.hoe = col(type === 'grabber' ? RAPIER.ColliderDesc.cuboid(0.3, 0.35, 0.3) : type === 'hammer' ? RAPIER.ColliderDesc.cuboid(0.2, 0.2, 0.7) : RAPIER.ColliderDesc.cuboid(v.hw * 0.47, v.E.bucket * 0.2, v.E.bucket * 0.31), TOOL);
    if (type === 'dozer') { col(RAPIER.ColliderDesc.cuboid(0.85, 0.75, 1).setTranslation(0, 1.4, -0.6)); v.tools.blade = col(RAPIER.ColliderDesc.cuboid(2, 0.55, 0.12), TOOL); }
    if (type === 'roller') { col(RAPIER.ColliderDesc.cuboid(0.75, 0.8, 0.8).setTranslation(0, 1.2, -0.7)); }
    if (v.L) { const w = M.width / 2; col(RAPIER.ColliderDesc.cuboid(0.75, 0.8, 0.75).setTranslation(0, 1.35, type === 'backhoe' ? -0.5 : -0.1)); v.tools.bucket = col(RAPIER.ColliderDesc.cuboid(w, 0.1, v.L.bucket * 0.48), TOOL); v.tools.back = col(RAPIER.ColliderDesc.cuboid(w, v.L.bucket * 0.43, 0.08), TOOL); }
    if (type === 'tipper') {
      col(RAPIER.ColliderDesc.cuboid(1.2, 0.95, 0.85).setTranslation(0, 1.2, 2.95));
      for (const [k, a, b2, c] of [['floor', BED.hx, 0.08, BED.len / 2], ['l', 0.06, 0.6, BED.len / 2], ['r', 0.06, 0.6, BED.len / 2], ['front', BED.hx, 0.7, 0.06], ['tail', BED.hx, 0.45, 0.05]]) v.tools[k] = col(RAPIER.ColliderDesc.cuboid(a, b2, c), TOOL);
    }
    this.vehicles.push(v); this.own.set(b.handle, v); this.hullOf.add(b.handle); this.setMass(v); this.placeTools(v); return v;
  }
  setMass(v) { // chassis plus every arm and load as its own weight, so the machine leans the way it should
    const M = v.M, [hx, hy, hz] = M.half, S = { x: 0, y: 0, z: 0 }; let tot = 0; const w = (p, m) => { tot += m; S.x += p.x * m; S.y += p.y * m; S.z += p.z * m; };
    const arm = { excavator: 4200, grabber: 4000, hammer: 4400, loader: 1800, backhoe: 1300 }[v.type] || 0, turn = v.type === 'excavator' || v.type === 'grabber' || v.type === 'hammer' ? -0.7 : 0;
    w({ x: turn * Math.sin(v.j.swing || 0), y: M.comY, z: turn * Math.cos(v.j.swing || 0) + (v.type === 'dozer' ? 0.4 : v.type === 'backhoe' ? 0.15 : 0) }, M.mass - arm);
    if (v.type === 'tipper') w(this.bedPoint(v, 0, 0.6, BED.len / 2), v.load * SOIL);
    if (v.L) w(loaderFK(v.j, v.L).mid, v.load * SOIL + (v.E ? 600 : arm)); if (v.E) w(excavatorFK(v.j, v.E).mid, v[v.hk] * SOIL + (v.L ? 700 : arm));
    const com = mulS(S, 1 / tot), I = (a, b) => tot * (a * a + b * b) / 3 * 1.3;
    v.b.setAdditionalMassProperties(tot, com, { x: I(hy + 0.6, hz), y: I(hx, hz), z: I(hx, hy + 0.6) }, { x: 0, y: 0, z: 0, w: 1 }, true); v.mass = tot; v.com = com;
  }
  bedPoint(v, x, y, z) { const a = v.j.bed, c = Math.cos(a), s = Math.sin(a); return { x, y: BED.pivotY + y * c + z * s, z: BED.pivotZ + z * c - y * s }; }
  toolPoint(v) {
    if (v.E) return excavatorFK(v.j, v.E).mid; if (v.L) return loaderFK(v.j, v.L).mid;
    if (v.type === 'dozer') return { x: 0, y: v.j.blade, z: BLADE.z }; return { x: 0, y: 1, z: -1 };
  }
  placeTools(v) {
    const set = (c, p, q) => { c.setTranslationWrtParent(p); c.setRotationWrtParent(q); };
    if (v.E) { const f = excavatorFK(v.j, v.E); set(v.tools.hoe, f.mid, mul(yawQ(f.yaw), v.type === 'grabber' ? yawQ(v.j.spin) : pitchQ(-f.a3))); }
    if (v.type === 'dozer') set(v.tools.blade, { x: 0, y: v.j.blade - v.M.rideY + 0.62, z: BLADE.z }, yawQ(v.j.angle));
    if (v.L) { const f = loaderFK(v.j, v.L), q = pitchQ(-v.j.tilt); set(v.tools.bucket, { x: 0, y: f.mid.y - 0.1, z: f.mid.z }, q); set(v.tools.back, add(f.wrist, rot(q, { x: 0, y: 0.3, z: 0 })), q); }
    if (v.type === 'tipper') { const q = pitchQ(-v.j.bed), t = v.tools, L = BED.len; set(t.floor, this.bedPoint(v, 0, 0, L / 2), q); set(t.l, this.bedPoint(v, -BED.hx, 0.6, L / 2), q); set(t.r, this.bedPoint(v, BED.hx, 0.6, L / 2), q); set(t.front, this.bedPoint(v, 0, 0.7, L), q); set(t.tail, this.bedPoint(v, 0, 0.45, 0), q); t.tail.setEnabled(v.j.bed < 0.12); }
  }
  addRock(x, z, r, seed, type = [1, 2, 0, 2, 1][seed % 5]) { // sandstone, limestone, granite
    const R = rng(1000 + seed), pts = [], sc = [0.8 + R() * 0.4, 0.65 + R() * 0.3, 0.8 + R() * 0.4];
    for (let i = 0; i < 26; i++) { const y = 1 - 2 * (i + 0.5) / 26, a = i * 2.39996, q = Math.sqrt(1 - y * y), k = r * (0.86 + R() * 0.24); pts.push(Math.cos(a) * q * k * sc[0], y * k * sc[1], Math.sin(a) * q * k * sc[2]); }
    const b = this.P.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, this.T.heightAt(x, z) + r * 0.6, z).setAngularDamping(0.8).setCcdEnabled(r < 0.5));
    this.P.createCollider(this.loud(RAPIER.ColliderDesc.convexHull(new Float32Array(pts)).setDensity(ROCKS[type].dens), 2600 * 3 * r ** 3 * 220).setFriction(0.9).setCollisionGroups(grp(SOLID, ALL)), b);
    const o = { id: this.nextId++, kind: 'rock', type, r, b, seed, pts: pts.map(v => +v.toFixed(3)), vol: b.mass() / ROCKS[type].dens }; return this.keep(o);
  }
  describe(o) {
    const mk = o.marks?.length ? { mk: o.marks } : null; if (o.kind === 'prop') return { id: o.id, kind: 'prop', type: o.type, ...mk }; if (o.kind === 'rock') return { id: o.id, kind: 'rock', r: o.r, pts: o.pts, type: o.type, crack: +(o.crack || 0).toFixed(2), ...mk };
    return { id: o.id, kind: 'log', L: o.L, r0: o.r0, r1: o.r1, wood: o.wood, limbs: o.limbs, ends: o.ends, cuts: o.cuts.map(c => [c.y, c.a, c.d, c.saw].map(v => +(+v).toFixed(2))), s: o.s, from: o.from, yaw: o.yaw, H: o.H, ...mk };
  }

  // ---- players -------------------------------------------------------------------------------
  addPerson(id, name, x, z) {
    const b = this.P.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, this.T.heightAt(x, z) + 1, z).lockRotations().setCanSleep(false).setLinearDamping(0.1).setAngularDamping(1.2));
    const c = this.P.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.33).setMass(85).setFriction(0).setCollisionGroups(grp(PERSON, ALL)), b);
    return { id, name, b, c, veh: null, yaw: Math.PI, in: { mx: 0, mz: 0, yaw: Math.PI, a: [0, 0, 0, 0, 0, 0] }, saw: 0, hook: null, tool: 0, carry: null, dirt: 0, work: 0, down: 0, ride: null, emote: 0, stats: { dirt: 0, trees: 0, rocks: 0, jobs: 0, falls: 0 } };
  }
  addPlayer(id, name) { const d = this.T.depot, n = [0, 1, 2, 3, 4, 5, 6, 7].find(i => ![...this.players.values()].some(q => q.slot === i)) ?? 0, p = this.addPerson(id, name, d.x + [0.6, -0.8, 2, -2.2][n % 4], d.z + 4 + (n >> 2) * 1.7); p.slot = n; this.players.set(id, p); return p; }
  removePlayer(id) { const p = this.players.get(id); if (!p) return; this.drop(p); if (p.veh || p.ride) this.leave(p); this.P.removeRigidBody(p.b); this.players.delete(id); }
  pos(p) { return p.veh ? p.veh.b.translation() : p.ride ? this.worldPt(p.ride.v, p.ride.at) : p.b.translation(); }
  use(p) {
    if (p.down) return; if (p.veh || p.ride) return this.leave(p); const a = p.b.translation(); let best = null, bd = 5.2, seat = null;
    for (const v of this.vehicles) { const side = v.driver && [-1, 1].find(s => ![...this.players.values()].some(q => q.ride?.v === v && q.ride.side === s)); if (v.driver && !side) continue; const d = len(sub(v.b.translation(), a)); if (d < bd) { bd = d; best = v; seat = side; } }
    if (!best) return; this.drop(p); p.hook = null; p.emote = 0; p.b.setEnabled(false);
    if (seat) p.ride = { v: best, side: seat, at: { x: seat * (best.M.half[0] + 0.12), y: 0.95, z: best.type === 'tipper' ? 1.6 : -0.2 } }; // someone is driving: hold on to the side
    else { p.veh = best; best.driver = p; best.b.wakeUp(); }
  }
  leave(p) {
    const v = p.veh || p.ride.v, q = v.b.rotation(), t = v.b.translation(); let o = null; if (p.veh) { v.driver = null; v.auto = 0; } p.veh = p.ride = null;
    for (const s of [-1, 1]) { const c = add(t, rot(q, { x: s * (v.M.half[0] + 0.9), y: 0, z: 0.5 })); const g = this.T.heightAt(c.x, c.z); if (!o || this.W.depthAt(c.x, c.z) < this.W.depthAt(o.x, o.z)) o = { x: c.x, y: Math.max(g + 1, t.y), z: c.z }; }
    p.b.setEnabled(true); p.b.setTranslation(o, true); p.b.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }
  stepPlayer(p) {
    if (p.veh) return; if (p.ride) { const f = rot(p.ride.v.b.rotation(), { x: 0, y: 0, z: 1 }); p.yaw = Math.atan2(f.x, f.z); p.saw = 0; p.air = p.swim = false; p.b.setTranslation(this.worldPt(p.ride.v, p.ride.at), false); if (rot(p.ride.v.b.rotation(), { x: 0, y: 1, z: 0 }).y < 0.4) this.leave(p); return; } const b = p.b, i = p.in, t = b.translation(), v = b.linvel(), g = this.T.heightAt(t.x, t.z), w = this.W.depthAt(t.x, t.z), m = 85;
    p.v0 = v; const water = () => { if (w <= 0.35) return [0, 0, 0]; const f = this.W.velAt(t.x, t.z), a = Math.min(1, w * 0.6) * 0.09 * m, sb = clamp((g + w - (t.y - 0.9)) / 1.8, 0, 1); return [(f.x - v.x) * a, (sb * 1.25 * G * DT - v.y * sb * 0.06) * m, (f.z - v.z) * a]; };
    if (t.y < g - 0.3) b.setTranslation({ x: t.x, y: g + 1, z: t.z }, true); p.saw = 0; p.swim = w > 1.1 && t.y < g + w + 0.4;
    if (p.down > 0) { const [x, y, z] = water(); b.applyImpulse({ x, y, z }, true); p.down -= DT; p.air = false; if (p.down <= 0) this.standUp(p); return; }
    const hit = this.P.castRay(new RAPIER.Ray(t, { x: 0, y: -1, z: 0 }), p.big ? 1.45 : 1.15, true, undefined, undefined, undefined, b), on = !!hit || t.y - g < (p.big ? 1.3 : 1.0);
    // stand on something that moves (a tipper bed, a log in the river) and you move with it
    const under = hit && hit.timeOfImpact < t.y - g - 0.05 ? hit.collider.parent() : null, gv = under?.isDynamic() ? under.velocityAtPoint(t) : { x: 0, y: 0, z: 0 };
    const wade = clamp(1 - w * 0.55, 0.3, 1) * (p.carry ? 1 - Math.min(0.5, p.carry.b.mass() / 200) : 1), soft = this.T.loose[this.T.idx(t.x, t.z)] > 0.12 || (this.T.wet > 0.6 && w < 0.35 && this.T.roadD[this.T.idx(t.x, t.z)] > 3) ? 0.8 : 1;
    const K = TOOLS[p.tool], sp = (p.z ? p.z.pace * (i.run ? 1.5 : 1) : (i.run && !K.slow && !(K.arm && (i.a[0] > 0 || i.a[1] > 0)) ? 6 : 3.6) * (K.slow || 1)) * wade * (under ? 1 : soft), s = Math.sin(i.yaw), c = Math.cos(i.yaw), l = Math.max(1, Math.hypot(i.mx, i.mz));
    let tx = (s * i.mz - c * i.mx) / l * sp, tz = (c * i.mz + s * i.mx) / l * sp; if (i.a[0] || i.a[1] || p.carry) p.yaw = i.yaw; else if (tx || tz) p.yaw = Math.atan2(tx, tz);
    const n = this.T.normalAt(t.x, t.z); if (on && !under && n.y < 0.62) { tx += n.x * 5; tz += n.z * 5; }
    const k = on ? 0.2 : 0.03, [wx, wy, wz] = water(); let iy = wy; if (i.jump && on && v.y - gv.y < 1) iy += m * (4.6 + gv.y - v.y);
    b.applyImpulse({ x: (tx + gv.x - v.x) * k * m + wx, y: iy, z: (tz + gv.z - v.z) * k * m + wz }, true); p.air = !on;
    if (p.npc) return; if (p.z) return this.biting(p, t, i); if (p.carry) this.stepCarry(p, t, v); if (!(i.a[0] > 0)) p.sawDone = false; if (!i.a[0] && !i.a[1]) p.work = 0; if (!i.a[0]) p.sackT = p.cemT = 0; if (tx || tz || i.jump || i.a[0]) p.emote = 0;
    p.sawing = null; if (p.carry) { if (!p.work && (i.a[0] > 0 || i.a[1] > 0)) { p.work = 1; if (i.a[1] > 0) this.drop(p, 6.5); else this.place(p); } } else if (K.arm) this.armed(p, t, i); else if (p.tool === T_.shovel) this.shovel(p, t, i); else if (p.tool === T_.chainsaw) { if (i.a[0] > 0 && !p.sawDone) { p.saw = 1; this.sawing(p, t, 0.36); } } else if (p.tool === T_.rope || p.tool === T_.chain) { if (i.a[0] > 0 && !p.work) { p.work = 1; this.hook(p); } } else if (p.tool > 2 && i.a[0] > 0) this.toolwork(p, t, i); else if (p.tool === 0 && i.a[0] > 0 && !p.work) { p.work = 1; this.pickUp(p); }
  }
  shovel(p, t, i) { // left button: push the blade in, lean on it, lift. Right button throws where you look
    const T = this.T; if (!(i.a[0] > 0 || i.a[1] > 0)) return; const was = p.work;
    if (i.a[0] > 0 && p.dirt < 0.03) {
      p.saw = 3; p.work += DT; const at = p.work % 1; if (was % 1 > 0.42 || at < 0.42 || was === 0) return; const { x, z } = this.spot(p, 1, 2.3), q = T.idx(x, z), l = T.loose[q], P = { x, y: T.h[q], z };
      if (T.h[q] - T.rock[q] < 0.05) { this.say('spark', P, 0.6); return this.progress(p, 'Solid rock: use a pickaxe or the rock breaker', 0); }
      if (l < 0.1) { this.loosen(x, z, 0.45, 0.22, 0.09, 0); this.say('dig', P, 0.5); return this.progress(p, 'Firm ground: loosening it', 0.5); }
      const y = T.heightAt(x, z) - 0.18; T.each(x, z, 0.45, e => { if (p.dirt < 0.06) p.dirt += T.cut(e, y, 0.1, 0); }); p.stats.dirt += p.dirt; this.say('dig', P, 0.3); this.progress(p, 'Full shovel. Right click throws it', 1);
    } else if (i.a[1] > 0 && p.dirt > 0) { if (p.saw !== 7 && !p.throwT) p.throwT = 0.35; p.saw = 7; p.throwT -= DT; if (p.throwT <= 0) { const e = this.spot(p, 1.9, 3.6); T.deposit(e.x, e.z, p.dirt, 0.6); p.dirt = 0; p.throwT = 0; this.say('dig', e, 0.3); } }
  }
  pickUp(p) {
    const o = this.reachFor(p); if (o) { this.hold(p, o); p.refill = null; return; } const h = this.pointing(p)?.o; if (h?.fx?.size) this.note(p, 'It is fixed. Pull the nails with a pry bar first'); else if (h && h.b.mass() > 130) this.note(p, `Too heavy to lift: ${Math.round(h.b.mass())} kg`);
  }
  drop(p, throwAt = 0) {
    const o = p.carry; if (!o) return; p.carry = null; this.letGo(o);
    if (throwAt) { const k = throwAt * Math.min(1, 40 / o.b.mass()), v = p.b.linvel(); o.b.setLinvel({ x: v.x + Math.sin(p.in.yaw) * k, y: 2.6 * k / 6.5, z: v.z + Math.cos(p.in.yaw) * k }, true); } else o.b.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }
  stepCarry(p, t, v) {
    const o = p.carry, q = o.b.translation(), y = p.in.yaw, d = sub(add(t, { x: Math.sin(y) * 0.85, y: 0.12, z: Math.cos(y) * 0.85 }), q); if (len(d) > 2.4) return this.drop(p);
    o.b.setLinvel({ x: d.x * 14 + v.x, y: d.y * 14 + v.y, z: d.z * 14 + v.z }, true); o.b.setAngvel({ x: 0, y: 0, z: 0 }, true); if (o.kind !== 'rock') o.b.setRotation(mul(yawQ(y + (p.turn || 0)), this.tipQ(p)), true);
  }
  // Hit by a machine, a falling tree or a long drop: go limp, tumble, get up again.
  knock(p, sec, push) { if (p.veh || p.ride || p.down > 0) return; this.drop(p); p.down = sec; p.emote = 0; p.stats.falls++; p.hook = null; p.reT = 0; p.c.setFriction(0.7); p.b.lockRotations(false, true); const y = p.yaw; p.b.setRotation(yawQ(y), true); p.b.setAngvel({ x: push.z * 0.9, y: (push.x - push.z) * 0.2, z: -push.x * 0.9 }, true); if (!p.z) this.events.push({ e: 'ouch', id: p.id, npc: +!!p.npc }); }
  standUp(p) { p.down = 0; const t = p.b.translation(); p.c.setFriction(0); p.b.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true); p.b.lockRotations(true, true); p.b.setAngvel({ x: 0, y: 0, z: 0 }, true); p.b.setTranslation({ x: t.x, y: Math.max(t.y + (p.big ? 0.8 : 0.4), this.T.heightAt(t.x, t.z) + (p.big ? 1.25 : 0.95)), z: t.z }, true); }
  checkKnocks() {
    for (const p of [...this.players.values(), ...this.npcs, ...this.zombies]) { if (p.veh || p.ride || p.down > 0 || !p.v0) continue; const v = p.b.linvel(), d = sub(v, p.v0), h = len(d); if (h < 2.4) continue; const t = p.b.translation();
      const near = this.vehicles.some(o => Math.abs(o.spd || 0) > 1.6 && len(sub(o.b.translation(), t)) < 6.5) || this.bodies.some(o => o.b.mass() > 60 && !o.held && len(o.b.linvel()) > 2 && len(sub(o.kind === 'log' ? this.nearOnLog(o, t) : o.b.translation(), t)) < o.r + 1.3);
      if (p.z && (near || len(v) - len(p.v0) > 3)) { let by = null, bd = 9; for (const o of this.vehicles) if (o.driver) { const l = len(sub(o.b.translation(), t)); if (l < bd) { bd = l; by = o.driver; } } this.wound(p, h * 34, { x: 0, y: 0, z: 0 }, by, 0); if (p.gone) continue; }
      if (near || h > 9) this.knock(p, 1.5 + Math.min(1.5, h * 0.12), near ? v : { x: v.x * 0.5, y: 0, z: v.z * 0.5 }); }
  }
  nearOnLog(o, p) { const c = o.b.translation(), a = rot(o.b.rotation(), { x: 0, y: 1, z: 0 }), d = sub(p, c), u = clamp(d.x * a.x + d.y * a.y + d.z * a.z, -o.L / 2, o.L / 2); return add(c, mulS(a, u)); }
  removeBody(o) { this.unfix(o); this.cables = this.cables.filter(c => c.a.o !== o && c.b?.o !== o); for (const v of this.vehicles) if (v.grab === o) v.grab = null; for (const p of this.players.values()) { if (p.carry === o) p.carry = null; if (p.hit?.o === o) p.hit = null; if (p.hook?.a.o === o) p.hook = null; } this.own.delete(o.b.handle); this.P.removeRigidBody(o.b); this.bodies.splice(this.bodies.indexOf(o), 1); this.events.push({ e: 'gone', id: o.id }); }

  // ---- hard knocks: what hits what, how hard, and what breaks ----------------------------------
  loud(d, force) { return d.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(force); }
  keep(o) { this.bodies.push(o); this.own.set(o.b.handle, o); return o; }
  say(k, p, f = 1, x) { if (this.hits++ < 12) this.events.push({ e: 'hit', k, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), f: +f.toFixed(2), ...x }); }
  impacts() {
    this.hits = 0; const T = this.T, list = []; this.q.drainContactForceEvents(e => list.push([e.collider1(), e.collider2(), e.maxForceMagnitude(), e.totalForceMagnitude()])); if (!list.length || this.time < 4) return;
    for (const [h1, h2, F, all] of list) { const c1 = this.P.getCollider(h1), c2 = this.P.getCollider(h2); if (!c1 || !c2) continue; const tr = this.treeOf.get(h1) || this.treeOf.get(h2); if (tr) this.bump(tr, this.treeOf.has(h1) ? c2 : c1, all); const a = this.own.get(c1.parent()?.handle), b = this.own.get(c2.parent()?.handle), ground = this.tileSet.has(h1) || this.tileSet.has(h2);
      if (a?.fx?.size || b?.fx?.size) { if (!(a && b) && !ground) continue; if (a?.fx?.size && b && !b.held) this.hitFixed(a, b, F); if (b?.fx?.size && a && !a.held) this.hitFixed(b, a, F); }
      for (const o of [a, b]) if (o?.M?.brk && F > o.M.brk && !o.held && this.bodies.includes(o)) this.smash(o);
      if ([a, b].some(o => o && this.own.get(o.b.handle) !== o)) continue; // just came apart: there is nothing left to ask
      const o = a && b ? (a.M?.mass || a.b.mass()) < (b.M?.mass || b.b.mass()) ? a : b : a || b; if (!o || o.held || (o.knockT || 0) > this.time) continue; o.knockT = this.time + 0.3; const v = o.b.linvel(), t = o.b.translation(), m = o.b.mass(), s = clamp(F / (m * 1400), 0.08, 1), veh = !!(a?.M?.wheels || b?.M?.wheels);
      this.say(o.kind === 'rock' ? (veh ? 'clang' : 'rock') : o.kind === 'log' || (o.M?.wood && o.type !== 'sheet') ? 'wood' : ['bag', 'bale', 'cone'].includes(o.type) ? 'soft' : ['cblock', 'barrier'].includes(o.type) ? 'rock' : 'clang', t, s);
      if (ground && m > 250 && F > m * 500 && o.kind) { const r = Math.min(1.1, o.r * 0.9), k = Math.min(0.07, F / m * 5e-5); let vol = 0; T.each(t.x, t.z, r, i => { vol += T.cut(i, T.h[i] - k, 1, k); }); if (vol > 0) for (let i = 0; i < 5; i++) T.deposit(t.x + Math.cos(i * 1.257) * (r + 0.35), t.z + Math.sin(i * 1.257) * (r + 0.35), vol / 5, 0.55); } } // heavy things leave a dent
  }
  smash(o) { // props come apart; sandbags and rocks turn back into dirt
    const t = o.b.translation(), v = o.b.linvel(); this.events.push({ e: 'smash', type: o.type || 'rock', x: +t.x.toFixed(2), y: +t.y.toFixed(2), z: +t.z.toFixed(2), vx: +v.x.toFixed(1), vz: +v.z.toFixed(1) }); if (o.type === 'bag') this.T.deposit(t.x, t.z, 0.03, 0.5); this.removeBody(o);
  }
  crackRock(o, blows, who) { // blows of a sledgehammer. Cracks spread as it weakens, then it falls apart along them
    const was = o.crack || 0; o.crack = was + blows / rockNeed(o.type, o.r); const t = o.b.translation(), at = { x: +t.x.toFixed(2), y: +t.y.toFixed(2), z: +t.z.toFixed(2) }; if (who?.stats) this.progress(who, `${ROCKS[o.type].name}, ${Math.round(o.b.mass() / 10) * 10} kg`, o.crack);
    if (o.crack < 1) { if ((was * 12 | 0) !== (o.crack * 12 | 0)) { this.events.push({ e: 'crack', id: o.id, v: +o.crack.toFixed(2) }); if ((was * 3 | 0) !== (o.crack * 3 | 0)) this.say('rock', { ...t, y: t.y + o.r * 0.5 }, 0.8); } return false; }
    if (who?.stats) who.stats.rocks++; const v = o.b.linvel(), over = Math.min(1, o.crack - 1); if (o.r < 0.42) { const vol = o.vol; this.smash(o); this.T.deposit(t.x, t.z, vol, 0.6); return true; }
    this.events.push({ e: 'smash', type: 'rock', ...at, vx: 0, vz: 0 }); const r = o.r, type = o.type, n = r > 0.75 ? 4 : 3, k = n ** (-1 / 3), a0 = this.nextId * 1.7; this.removeBody(o);
    for (let i = 0; i < n; i++) { const a = a0 + i * 6.283 / n, q = this.addRock(t.x, t.z, r * k * (0.93 + (i % 3) * 0.07), (this.nextId * 31) % 9973, type); q.b.setTranslation({ x: t.x + Math.cos(a) * r * 0.62, y: Math.max(t.y, this.T.heightAt(t.x, t.z) + r * k * 0.7) + 0.05, z: t.z + Math.sin(a) * r * 0.62 }, true); q.b.setLinvel({ x: v.x + Math.cos(a) * (0.9 + over * 2), y: 0.6 + over, z: v.z + Math.sin(a) * (0.9 + over * 2) }, true); this.events.push({ e: 'body', body: this.describe(q) }); }
    return true;
  }
  // Bedrock comes away a layer at a time, and gets harder the deeper you go. power: metres a second in weathered stone
  chip(x, z, r, power, who) {
    const T = this.T; let n = 0, s = 0; T.each(x, z, r, (i, d) => { if (T.h[i] - T.rock[i] > 0.3 || T.rock[i] < 3) return; const deep = T.rock0[i] - T.rock[i], hard = 1 + Math.min(1.5, deep * 0.25), m = Math.min(0.25, power * (1.2 - d / r) / hard); T.rock[i] -= m; T.loose[i] = Math.min(T.h[i] - T.rock[i], T.loose[i] + m); T.touch(i); n++; s += deep; });
    if (n && who) this.progress(who, `Bedrock, ${(s / n).toFixed(1)} m down`, (s / n * 2) % 1); return n;
  }
  // a bucket or blade that moves carries whatever it touches along with it
  shove(v, moved) {
    const m = v.type === 'dozer' ? { x: 0, y: v.j.blade - v.M.rideY + 0.62, z: BLADE.z } : this.toolPoint(v), P = this.worldPt(v, m), L = v.lastTool; v.lastTool = P; if (!L || !(moved || Math.abs(v.spd) > 0.3)) return; const u = mulS(sub(P, L), 60), sp = len(u); if (sp < 0.25 || sp > 14) return;
    const c = v.tools.hoe || v.tools.blade || v.tools.bucket, tools = v.type === 'backhoe' ? [v.tools.hoe, v.tools.bucket] : [c]; if (!c || v.type === 'grabber' || v.type === 'hammer') return; const n = mulS(u, 1 / sp);
    for (const t of tools) this.P.intersectionsWithShape(t.translation(), t.rotation(), t.shape, k => { const o = this.own.get(k.parent()?.handle); if (!o || !o.kind || o === v.grab || o.held || o.b.isFixed()) return true; const w = o.b.linvel(), rel = sp - (w.x * n.x + w.y * n.y + w.z * n.z); if (rel > 0.1) { const M = o.b.mass(), J = Math.min(rel * M * 0.35, 2600); o.b.applyImpulse(mulS(n, J), true); v.b.applyImpulse(mulS(n, -J), true); } return true; }, undefined, grp(TOOL, SOLID), undefined, v.b);
  }

  // ---- hand tools ------------------------------------------------------------------------------
  ahead(p, d) { return { x: Math.sin(p.in.yaw) * d, z: Math.cos(p.in.yaw) * d }; }
  target(p, t, reach = 1.5) { // what the tool would hit: tree, log, rock, prop, machine or the ground
    const h = this.pointing(p); if (h?.pt && h.d < reach + 1.1) { if (h.tree && (h.tree.up || h.tree.stump)) return { tree: h.tree, at: h.pt }; if (h.o) return { o: h.o, at: h.pt }; if (h.ground) return { ground: true, at: h.pt }; }
    const f = this.ahead(p, 1), a = { x: t.x + f.x * 0.8, y: t.y - 0.3, z: t.z + f.z * 0.8 }; let best = null, bd = reach;
    for (const tr of this.trees) if (tr.up || tr.stump) { const dx = tr.x - t.x, dz = tr.z - t.z, d = Math.hypot(dx, dz) || 1, g = d - tr.r - 0.25; if (g < reach && dx * f.x + dz * f.z > d * 0.3 && g < bd) { bd = g; best = { tree: tr, at: { x: tr.x - dx / d * tr.r, y: tr.y + (tr.up ? 0.6 : tr.stump), z: tr.z - dz / d * tr.r } }; } }
    for (const o of this.bodies) { if (o.held) continue; const c = o.b.translation(); if (Math.abs(c.x - a.x) > 8 || Math.abs(c.z - a.z) > 8) continue; const q = o.kind === 'log' ? this.nearOnLog(o, a) : c, d = len(sub(q, a)) - Math.max(o.r, o.M?.half ? Math.min(o.M.half[0], 0.9) : 0) * 0.8; if (d < bd - 0.35) { bd = d + 0.35; best = { o, at: q }; } }
    if (!best) for (const v of this.vehicles) { const l = unrot(v.b.rotation(), sub(a, v.b.translation())); if (Math.abs(l.x) < v.M.half[0] + 0.4 && Math.abs(l.z) < v.M.half[2] + 0.4 && Math.abs(l.y) < 2) best = { v, at: a }; }
    return best || { ground: true, at: { x: a.x, y: this.T.heightAt(a.x, a.z), z: a.z } };
  }
  toolwork(p, t, i) {
    const K = TOOLS[p.tool]; if (K.id === 'charge') { if (!p.work) { p.work = 1; this.setCharge(p, t); } return; }
    if (K.id === 'sack') return this.fillBag(p); if (K.id === 'cement') { p.saw = 5; return this.trowel(p); }
    if (K.swing) { p.saw = 4; const was = p.work % K.swing; p.work += DT; const now = p.work % K.swing, h = K.swing * 0.5; if (was < h && (now >= h || now < was)) this.strike(p, t, K.id); return; }
    p.saw = 5; p.work += DT; const g = this.target(p, t), T = this.T, f = this.ahead(p, 1); p.buzz = (p.buzz || 0) + DT;
    if (K.id === 'rammer') { const { x, z } = this.spot(p, 0.8, 2.3); for (let n = 0; n < 2; n++) this.compact(x, z, f, 1); return; }
    if (K.id === 'crosscut') { p.saw = 1; if (!p.sawDone) this.sawing(p, t, 0.15, true); return; } if (K.id === 'bar') { this.pry(p, t, g); return; }
    if (g.o?.kind === 'rock') { p.saw = 6; this.crackRock(g.o, DT * 3.2, p); } else if (g.ground) { p.saw = 6; this.loosen(g.at.x, g.at.z, 0.55, 0.45, DT * 0.9, 0); this.chip(g.at.x, g.at.z, 0.6, DT * 0.24, p); }
  }
  loosen(x, z, r, depth, soil, stone) { const T = this.T; T.each(x, z, r, i => { const d = T.h[i] - T.rock[i]; if (d < depth) T.rock[i] -= stone; T.loose[i] = Math.min(Math.max(0, T.h[i] - T.rock[i]), Math.max(T.loose[i], Math.min(depth, T.loose[i] + soil))); T.touch(i); }); }
  strike(p, t, id) {
    if (id === 'nails') return this.hammerNail(p);
    const g = this.target(p, t, id === 'knife' ? 1.2 : 1.5), at = g.at, wood = g.tree || g.o?.kind === 'log' || !!g.o?.M?.wood;
    if (id === 'knife') { // a cable first, then sandbags and bales
      const c = this.cables.find(c => c.b && (() => { const A = this.anchorPos(c.a), B = this.anchorPos(c.b), d = sub(B, A), l = len(d) || 1, u = clamp(((t.x - A.x) * d.x + (t.z - A.z) * d.z) / (l * l), 0, 1), q = add(A, mulS(d, u)); return Math.hypot(q.x - t.x, q.z - t.z) < 1.4; })()); if (c) { this.cables.splice(this.cables.indexOf(c), 1); return this.say('snap', t, 1); }
      if (g.o?.M?.cut) return this.smash(g.o); return this.say(wood ? 'chop' : g.ground ? 'miss' : 'clang', at, 0.2); }
    const bite = { axe: 0.125, pick: 0.02, sledge: 0.008 }[id]; if (g.tree) { this.say(id === 'axe' ? 'chop' : 'wood', at, 0.9, g.tree.up ? { tree: g.tree.id } : undefined); if (g.tree.up) this.chop(g.tree, bite, p, t, 0); else this.chopStump(g.tree, bite, p); return; }
    if (g.o?.kind === 'log') { this.say('chop', at, 0.7); if (id === 'axe') this.chopLog(g.o, bite, p, t, 0); return; }
    if (g.o?.kind === 'rock') { this.say('spark', at, 1); this.crackRock(g.o, id === 'sledge' ? 1 : id === 'pick' ? 0.55 : 0.05, p); return; }
    if (g.o?.fx?.size && id === 'sledge' && [...g.o.fx].some(l => l.k === 'cement')) { g.o.dmg = (g.o.dmg || 0) + 1; this.say('spark', at, 1); this.progress(p, 'Breaking the cement', g.o.dmg / 4); if (g.o.dmg > 3) { g.o.dmg = 0; this.unfix(g.o, 'cement'); } return; }
    if (g.o) { if (g.o.M.brk && id !== 'pick') { g.o.dmg = (g.o.dmg || 0) + 1; if (g.o.dmg > 1 || id === 'sledge') return this.smash(g.o); } this.say(wood ? 'chop' : 'clang', at, 0.6); const f = this.ahead(p, id === 'sledge' ? 150 : 50); g.o.b.applyImpulse({ x: f.x, y: 30, z: f.z }, true); return; }
    if (g.v) return this.say('clang', at, 0.5);
    if (id === 'pick') { this.loosen(at.x, at.z, 0.6, 0.35, 0.16, 0); this.chip(at.x, at.z, 0.6, 0.05, p); this.say(this.T.h[this.T.idx(at.x, at.z)] - this.T.rock[this.T.idx(at.x, at.z)] < 0.1 ? 'spark' : 'dig', at, 0.8); } else this.say('dig', at, 0.4);
  }
  // ---- blasting ----------------------------------------------------------------------------------
  setCharge(p, t) {
    if (!this.blasting) return this.events.push({ e: 'note', id: p.id, m: 'The host has switched blasting off' }); if ((p.nextCharge || 0) > this.time) return this.events.push({ e: 'note', id: p.id, m: `Next charge in ${Math.ceil(p.nextCharge - this.time)} seconds` });
    p.nextCharge = this.time + 8; const f = this.ahead(p, 0.9), o = this.addProp('charge', t.x + f.x, t.z + f.z, p.in.yaw); o.b.setTranslation({ x: t.x + f.x, y: Math.max(t.y - 0.4, this.T.heightAt(t.x + f.x, t.z + f.z) + 0.15), z: t.z + f.z }, true); o.fuse = 5; o.by = p; this.events.push({ e: 'body', body: this.describe(o) });
  }
  fuses() { for (const o of [...this.bodies]) if (o.fuse !== undefined && (o.fuse -= DT) <= 0) { const t = o.b.translation(); this.removeBody(o); o.bomb ? this.burst(t, o.bomb, o.by) : this.explode(t, o.by); } }
  explode(c, who) {
    const T = this.T, g = T.heightAt(c.x, c.z), near = clamp(1 - (c.y - g) / 3, 0, 1), R = 3.1; this.events.push({ e: 'boom', x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2) }); let vol = 0, stone = 0;
    if (near > 0) { T.each(c.x, c.z, R, (i, d) => { const k = 1.5 * near * (1 - (d / R) ** 2); if (T.h[i] - T.rock[i] < k) { const was = T.rock[i]; T.rock[i] = Math.max(3, was - 1.1 * near, T.h[i] - k); stone += was - T.rock[i]; } vol += T.cut(i, T.h[i] - k, 9, 9); }); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = R + 0.4 + (i % 5) * 0.7; T.deposit(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, vol / 26, 1); } T.each(c.x, c.z, R + 0.6, i => { const l = Math.min(0.15, Math.max(0, T.h[i] - T.rock[i])); if (T.loose[i] < l) T.loose[i] = l; }); for (let n = stone > 9 && this.bodies.length < 220 ? 3 : 0; n > 0; n--) { const a = n * 2.1 + c.x, o = this.addRock(c.x + Math.cos(a), c.z + Math.sin(a), 0.34 + n * 0.07, (this.nextId * 31) % 9973); o.b.setLinvel({ x: Math.cos(a) * 5, y: 7, z: Math.sin(a) * 5 }, true); this.events.push({ e: 'body', body: this.describe(o) }); } if (who?.stats) who.stats.dirt += vol; }
    const push = (b, m, dv, up = 0.7) => { const t = b.translation(), d = sub(t, c), l = Math.max(0.6, len(d)), k = dv * clamp(1 - l / 11, 0, 1) ** 1.5; if (k > 0.05) b.applyImpulse({ x: d.x / l * k * m, y: (d.y / l * 0.4 + up) * k * m, z: d.z / l * k * m }, true); return l; };
    for (const o of [...this.bodies]) { const t = o.b.translation(), l = len(sub(t, c)); if (l > 11) continue; if (o.fuse !== undefined) { o.fuse = Math.min(o.fuse, 0.12 + l * 0.04); continue; } if (o.held) continue; if (o.M?.brk && l < 4.5) { this.smash(o); continue; } if (o.kind === 'rock' && l < 3.2 && this.crackRock(o, 45 * (1 - l / 4), who)) continue; push(o.b, o.b.mass(), 9 * Math.min(1, 700 / o.b.mass())); }
    for (const v of this.vehicles) push(v.b, v.mass, 4.5 * Math.min(1, 9000 / v.mass), 0.8);
    for (const tr of this.trees) if (tr.up || tr.stump) { const dx = tr.x - c.x, dz = tr.z - c.z, d = Math.hypot(dx, dz) || 1; if (d > 7) continue; const [hold, how] = this.holdOf(tr); if (1.9e6 / Math.max(1, d) ** 2 > hold) tr.up ? this.fell(tr, { x: dx / d, y: 0, z: dz / d }, who, how) : this.pullStump(tr, who); else if (tr.up) this.say('wood', { x: tr.x, y: tr.y + 1, z: tr.z }, 0.5, { tree: tr.id }); }
    for (const q of [...this.zombies]) { const d = sub(q.b.translation(), c), l = len(d); if (l < 11) this.wound(q, 520 * (1 - l / 12), mulS(d, 1 / (l || 1)), who, 0); }
    for (const p of [...this.players.values(), ...this.npcs, ...this.zombies]) if (!p.veh && !p.ride) { const t = p.b.translation(), d = sub(t, c), l = len(d); if (l < 8) { this.knock(p, 2.4, { x: d.x / (l || 1) * 5, y: 0, z: d.z / (l || 1) * 5 }); push(p.b, 85, 11, 0.8); p.v0 = null; } }
  }


  // ---- machines ------------------------------------------------------------------------------
  surface(x, z) { // grip and rolling drag of the ground under a tyre or track
    const T = this.T, i = T.idx(x, z), l = T.loose[i], wet = Math.max(T.wet * 0.75, this.W.d[i] > 0.03 ? 1 : 0), rock = T.h[i] - T.rock[i] < 0.08, road = T.roadD[i] < 3 && l < 0.05;
    if (rock) return { mu: 0.85 - wet * 0.2, drag: 0.02 }; if (road) return { mu: 0.85 - wet * 0.22, drag: 0.02 };
    const s = clamp(l * 3, 0, 1); return { mu: 0.8 - s * 0.18 - wet * (0.24 + s * 0.1), drag: 0.035 + s * 0.08 + wet * 0.05 };
  }
  mud(x, z) { // 0 firm, 1 a deep soaking bog
    const T = this.T, i = T.idx(x, z), l = T.loose[i]; if (T.h[i] - T.rock[i] < 0.08 || (T.roadD[i] < 3 && l < 0.05)) return 0; const wet = Math.max(T.wet, this.W.d[i] > 0.04 ? 1 : 0); return clamp(l / 0.45, 0, 1) * (0.1 + 0.9 * wet) + 0.08 * wet;
  }
  stepVehicle(v) {
    const { b, M } = v, inp = v.driver?.in; if (!inp) { v.rpm *= 0.95; v.pour = v.digging = 0; if (b.isSleeping()) return; }
    const q = b.rotation(), t = b.translation(), vel = b.linvel(), fwd = rot(q, { x: 0, y: 0, z: 1 }), up = rot(q, { x: 0, y: 1, z: 0 }), T = this.T;
    const thr = inp ? inp.mz : 0, str = inp ? -inp.mx : 0, spd = vel.x * fwd.x + vel.y * fwd.y + vel.z * fwd.z; v.spd = spd;
    v.steer += clamp(str - v.steer, -2.4 * DT, 2.4 * DT); let onN = 0, slip = 0, bog = 0, pulls = 0; const towed = (v.towT || 0) > this.time;
    const nW = M.wheels.length, sag = M.kind === 'track' ? 0.045 : 0.1, k = v.mass * G / nW / sag, cd = 2 * 0.55 * Math.sqrt(k * v.mass / nW), trackM = M.kind === 'track', mw = v.mass / nW;
    const top = up.y; if (top > 0.25) for (let i = 0; i < nW; i++) {
      const W = M.wheels[i], w = v.wheels[i], ax = add(t, rot(q, { x: W.x, y: -M.rideY + W.r + 0.35, z: W.z })), g = this.T.heightAt(ax.x, ax.z);
      let dist = (ax.y - g) * 1, n = T.normalAt(ax.x, ax.z), solid = null;
      const hit = this.P.castRayAndGetNormal(new RAPIER.Ray(ax, { x: -up.x, y: -up.y, z: -up.z }), W.r + 0.6, false, undefined, grp(ALL, SOLID), undefined, b); if (hit && hit.timeOfImpact < dist) { dist = hit.timeOfImpact; n = hit.normal; solid = hit.collider.parent() || true; }
      { // wheels work their way down into mud, faster when they spin; planks, rock and firm ground carry them
        const speed = Math.abs(spd), goal = solid ? 0 : Math.min(W.r * 0.8, this.mud(ax.x, ax.z) * (trackM ? 0.17 : 0.42) * clamp(v.mass / M.mass, 1, 2) * clamp(1.15 - speed / 7, 0.4, 1)); w.sink += goal > w.sink ? Math.min(goal - w.sink, (0.04 + Math.min(speed, 3) * 0.12 + (w.slid ? 0.16 : 0)) * DT) : -Math.min(w.sink - goal, (0.05 + speed * 0.5 + (solid ? 0.5 : 0)) * DT); dist += w.sink; }
      const comp = W.r + 0.35 + sag - dist; w.c = clamp(comp, -0.25, 0.4); w.on = comp > 0; if (!w.on) { w.spin += (thr * M.speed) * DT / W.r; continue; } onN++;
      const P = { x: ax.x, y: ax.y - dist, z: ax.z }, pv = b.velocityAtPoint(P), vn = pv.x * n.x + pv.y * n.y + pv.z * n.z;
      const Nf = clamp(comp * k + (comp > 0.25 ? (comp - 0.25) * k * 4 : 0) - vn * cd, 0, v.mass * G * 1.5);
      if (solid && solid !== true) { const o = this.own.get(solid.handle); if (o?.kind) this.bears(o, Nf, P); }
      let f = fwd; if (W.steer) f = rot(mul(q, yawQ(v.steer * W.steer * (1 - Math.min(0.55, Math.abs(spd) * 0.035)))), { x: 0, y: 0, z: 1 });
      const fn = f.x * n.x + f.y * n.y + f.z * n.z; f = { x: f.x - n.x * fn, y: f.y - n.y * fn, z: f.z - n.z * fn }; f = mulS(f, 1 / (len(f) || 1));
      const s = { x: n.y * f.z - n.z * f.y, y: n.z * f.x - n.x * f.z, z: n.x * f.y - n.y * f.x }, S = solid ? { mu: 0.7, drag: 0.02 } : this.surface(ax.x, ax.z);
      const vf = pv.x * f.x + pv.y * f.y + pv.z * f.z, vs = pv.x * s.x + pv.y * s.y + pv.z * s.z, lim = S.mu * Nf * (trackM ? 1.12 : 1);
      const target = trackM ? thr * M.speed + str * W.side * -M.turn * (thr < -0.1 ? -1 : 1) * -1 * -1 : thr * M.speed, power = Math.min(M.force / nW * (trackM ? 1.6 : W.drive * 1.5), (PWR[v.type] || 150) * 1300 / nW / Math.max(0.4, Math.abs(vf))); // pulls hard when slow, runs out of power when fast, loaded or uphill
      let ff; if (inp && (Math.abs(target) > 0.02)) { const brake = target * vf < -0.2; ff = clamp((target - vf) * mw * (trackM ? 8 : 3), -(brake ? lim : power), brake ? lim : power); } else ff = clamp(-vf * mw * (towed && !inp?.brake ? 0.15 : inp && !inp.brake && !trackM ? 1.2 : 20), -lim, lim);
      if (inp?.brake || v.legs) ff = clamp(-vf * mw * 20, -lim, lim);
      ff -= clamp(vf * 6, -1, 1) * Nf * S.drag;
      let fs = clamp(-vs * mw * 14, -lim, lim) * (trackM && Math.abs(str) > 0.05 ? 0.5 : 1); const tot = Math.hypot(ff, fs); if (tot > lim) { ff *= lim / tot; fs *= lim / tot; slip += 1; }
      w.slid = tot > lim * 0.98 && Math.abs(target) > 0.02; const hold = Nf * Math.min(1.4, w.sink / W.r * 1.5); if (hold > Nf * 0.05) { pulls += Math.abs(ff); bog += hold; if (Math.abs(ff) <= hold && Math.abs(vf) < 0.35) ff = clamp(-vf * mw * 20, -hold, hold); else ff -= Math.min(hold, Math.abs(vf) * mw * 25) * Math.sign(vf); if (w.slid && this.tick % 4 === i % 4) this.rut(ax.x, ax.z, 1.4, true); } // mud has to be ploughed aside
      // parked on a slope: cancel the downhill creep too
      if (!thr && !str && !towed && Math.abs(vf) < 0.15 && Math.abs(vs) < 0.15) { const gx = -G * mw; ff -= clamp(gx * f.y, -lim * 0.8, lim * 0.8); fs -= clamp(gx * s.y, -lim * 0.8, lim * 0.8); }
      b.applyImpulseAtPoint({ x: (n.x * Nf + f.x * ff + s.x * fs) * DT, y: (n.y * Nf + f.y * ff + s.y * fs) * DT, z: (n.z * Nf + f.z * ff + s.z * fs) * DT }, P, true);
      const wheelV = tot > lim ? target : vf; w.spin += wheelV * DT / W.r;
      if (W.drum) { if (!solid && Math.abs(vf) > 0.1) this.compact(ax.x, ax.z, f, v.j.vibro); } else if (!solid && (Math.abs(vf) > 0.15 || tot > lim)) this.rut(ax.x, ax.z, Nf / (v.mass * G / nW), tot > lim);
    }
    v.slip = nW ? slip / nW : 0; v.bog = bog / (v.mass * G); v.stuckT = inp && Math.abs(thr) > 0.3 && v.bog > 0.2 && Math.abs(spd) < 0.35 ? (v.stuckT || 0) + DT : Math.max(0, Math.min(1, v.stuckT || 0) - DT); v.stuck = v.stuckT > 0.8;
    this.floatVehicle(v, q, t, vel);
    if (inp) this.stepTools(v, inp, q); const eff = Math.max(Math.abs(thr), Math.abs(str) * 0.7, v.work || 0); v.rpm += ((inp ? 0.25 + eff * 0.75 : 0) - v.rpm) * 0.06;
    if (v.grab !== v.was) { // what a claw or bucket holds does not also bump into it
      const set = (o, g) => { if (o && this.bodies.includes(o)) for (let i = 0; i < o.b.numColliders(); i++) o.b.collider(i).setCollisionGroups(g); }; set(v.was, grp(SOLID, ALL)); set(v.grab, grp(SOLID, ALL & ~TOOL)); v.was = v.grab; }
    if (v.grab) this.stepGrab(v, q);
  }
  rut(x, z, load, spin) { // wheels firm up loose soil and press ruts into soft or wet ground
    const T = this.T, i = T.idx(x, z), l = T.loose[i]; if (l > 0) { T.loose[i] = Math.max(0, l - 0.012 * load); T.touch(i); }
    if ((l > 0.03 || T.wet > 0.35) && T.roadD[i] > 3 && T.h[i] - T.rock[i] > 0.4) {
      const m = 0.0011 * load * (l > 0.03 ? 1.6 : T.wet) * (spin ? 2 : 1), o = [i - 2, i + 2, i - 2 * N, i + 2 * N].filter(c => c >= 0 && c < N * N && T.h[c] < T.h[i] + 0.16);
      if (o.length === 4) { T.h[i] -= m; T.loose[i] = Math.max(0, T.loose[i] - m); for (const c of o) { T.h[c] += m / 4; T.loose[c] += m / 4; T.touch(c); } T.touch(i); }
    }
  }
  compact(x, z, f, vib) { // the drum squeezes loose soil firm and levels it; firm soil stands up to fast water
    const T = this.T, c = []; let s = 0; T.rect(x, z, f.x, f.z, 0.55, 0.4, i => { c.push(i); s += T.h[i]; }); if (!c.length) return; const m = s / c.length;
    for (const i of c) { const d = clamp((m - T.h[i]) * 0.12, -0.02, 0.02); if (T.loose[i] > 0.002 || Math.abs(d) > 0.004) { T.h[i] += d; T.loose[i] = Math.max(0, T.loose[i] * (1 - 0.02 - vib * 0.1) - 0.0006); T.touch(i); } }
  }
  floatVehicle(v, q, t, vel) {
    const w = this.W.depthAt(t.x, t.z); if (w < 0.25) return; const sh = this.T.heightAt(t.x, t.z) + w, [hx, hy, hz] = v.M.half, sb = clamp((sh - (t.y - hy)) / (2 * hy), 0, 1); if (!sb) return;
    const f = this.W.velAt(t.x, t.z), lift = 1000 * 8 * hx * hy * hz * sb * 0.55 * G, dx = f.x - vel.x, dz = f.z - vel.z, dr = 0.5 * 1000 * 1.1 * 2 * hz * hy * 2 * sb * Math.hypot(dx, dz);
    v.b.applyImpulse({ x: clamp(dx * dr, -2e5, 2e5) * DT, y: (lift - vel.y * v.mass * sb) * DT, z: clamp(dz * dr, -2e5, 2e5) * DT }, true);
  }
  drive(v, name, input) { // hydraulic joint: ramps up, stops at its limits
    const [, lo, hi, rate] = v.M.joints[name]; v.jv[name] += clamp(input * rate - v.jv[name], -rate * 5 * DT, rate * 5 * DT); const old = v.j[name];
    v.j[name] = clamp(old + v.jv[name] * DT, lo, hi); if (v.j[name] === old) v.jv[name] *= 0.5; return v.j[name] !== old;
  }
  worldPt(v, p) { return add(v.b.translation(), rot(v.b.rotation(), p)); }
  stepTools(v, inp, q) {
    let a = inp.a; if (v.type === 'hammer') a = [a[0], a[1], a[2], a[3], a[4] > 0 ? 1 : -1]; v.scrape = 0; v.work = 0; v.digging = 0; v.pour = 0; const old = { ...v.j };
    if (v.E && v.hcap) a = this.autoDig(v, inp, a);
    const names = Object.keys(v.M.joints); let moved = false, hoe = false;
    names.forEach((n, i) => { if (this.drive(v, n, a[i] || 0)) { moved = true; if (v.E && i >= (v.L ? 2 : 0)) hoe = true; } }); if (moved) v.work = 0.5;
    if (v.type === 'backhoe') { if (hoe) v.legs = 1; else if (inp.mz || inp.mx) v.legs = 0; }
    if (v.tree) this.holdTree(v, old); else if (hoe) hoe = !this.armBlocked(v, q, old);
    if (v.type === 'grabber') this.claw(v, old); else if (v.E) { this.excavate(v, q, old, hoe); if (v.type === 'hammer') this.hammer(v); } if (v.L) this.loaderDig(v, q, old); if (v.type === 'dozer') this.doze(v, q); if (v.type === 'tipper') this.tip(v, q);
    if (moved) this.placeTools(v); this.shove(v, moved); if (v.driver) v.driver.stats.dirt += v.digging * DT; if (moved || v.lastLoad !== v.load + v.hload) { this.setMass(v); v.lastLoad = v.load + v.hload; }
  }
  claw(v, old) { // closing on something holds it, opening lets go
    if ((v.grab || v.tree) && v.j.claw > 0.55 && v.jv.claw > 0) { v.grab = v.tree = null; return; } if (!v.grab && !v.tree && v.j.claw < 0.5 && old.claw >= 0.5) this.toggleGrab(v);
    if ((v.grab || v.tree) && v.j.claw < 0.3) { v.j.claw = 0.3; v.jv.claw = 0; } const f = excavatorFK(v.j, v.E), t = this.worldPt(v, f.tip); if (this.T.heightAt(t.x, t.z) - t.y > 0.15) { v.j.boom = Math.max(old.boom, v.j.boom); if (v.j.stick !== old.stick) v.j.stick = old.stick; v.j.boom += 0.1 * DT; }
  }
  // The arm stalls against trees, houses and machines instead of being forced through them. Keep pushing a tree and it goes over.
  armBlocked(v, q, old) {
    const hit = j => { const f = excavatorFK(j, v.E), out = []; this.P.intersectionsWithShape(this.worldPt(v, f.mid), mul(q, mul(yawQ(f.yaw), pitchQ(-f.a3))), v.tools.hoe.shape, c => { const b = c.parent(); if (b === this.ground ? !this.tileSet.has(c.handle) : this.hullOf.has(b.handle)) out.push(c); return true; }, undefined, grp(TOOL, SOLID | HULL), undefined, v.b); return out; };
    const h = hit(v.j); if (!h.length) { v.push = 0; return false; }
    const tree = h.map(c => this.treeOf.get(c.handle)).find(Boolean); v.push = (v.push || 0) + DT; v.work = 1;
    if (tree) { const from = this.worldPt(v, excavatorFK(old, v.E).mid), to = this.worldPt(v, excavatorFK(v.j, v.E).mid); if ((to.x - from.x) * (tree.x - from.x) + (to.z - from.z) * (tree.z - from.z) < 0) return false; this.armTree(v, tree, from, to); }
    else if (hit(old).length) { const was = v.j; for (const k in was) if (k !== 'swing' && Math.abs(v.jv[k]) > 0.01) return false; } // already touching: allow lifting clear
    v.j = { ...old }; for (const k in v.jv) v.jv[k] *= tree ? 0.8 : 0.3; return true;
  }
  autoDig(v, inp, a) { // hold the assist key: reach, bite, curl, lift. Any manual input cancels it.
    const o = v.L ? 2 : 0, E = v.E, cap = v.hcap, load = v[v.hk]; if (!inp.auto || a.some((x, i) => i > o && x) || (v.L && !v.seat)) { v.auto = 0; return a; }
    const k = E.boom / 5.6, R = (...r) => [...a.slice(0, o), a[o], ...r]; const f = excavatorFK(v.j, E), tip = this.worldPt(v, f.tip), gap = tip.y - this.T.heightAt(tip.x, tip.z), j = v.j, to = (n, x) => clamp((x - j[n]) * 4, -1, 1);
    if (!v.auto) v.auto = load > cap * 0.85 ? 4 : 1;
    if (v.auto === 1) { const st = Math.abs(j.stick - 0.95) < 0.25; if (gap < 0.08) v.auto = 2; return R(st ? -1 : j.boom < 0.5 && gap < 1 ? 0.8 : 0, to('stick', 0.95), to('bucket', 0.35)); }
    if (v.auto === 2) { if (load > cap * 0.9 || j.stick > 2.1) v.auto = 3; return R(gap < -0.42 * k ? 0.5 : gap > -0.22 * k ? -0.8 : 0, 0.62, f.a3 < -2 ? 0.1 : 0.3); }
    if (v.auto === 3) { if (j.bucket > v.M.joints.bucket[2] - 0.06 || f.a3 < -3.3) v.auto = 4; return R(f.a3 > -2.5 && gap < 0 ? 0.12 : 0.55, 0, 1); }
    return R(j.boom < 0.75 ? 0.9 : 0, 0, f.a3 > -3.1 ? 0.8 : f.a3 < -3.6 ? -0.8 : 0);
  }
  excavate(v, q, old, moved) {
    const T = this.T; const K = v.hk, y0 = v.E.yaw + v.j.swing; let f = excavatorFK(v.j, v.E), tip = this.worldPt(v, f.tip), pen = T.heightAt(tip.x, tip.z) - tip.y;
    const dir = rot(q, { x: Math.sin(y0), y: 0, z: Math.cos(y0) }), dl = Math.hypot(dir.x, dir.z) || 1, dx = dir.x / dl, dz = dir.z / dl;
    if (pen > 0) {
      const room = v.hcap - v[K]; let got = 0;
      if (room > 0 && moved && !v.grab) T.rect(tip.x, tip.z, dx, dz, v.hw / 2, 0.5, i => { if (got < room) got += T.cut(i, tip.y, 9 * DT, 1.9 * DT); });
      if (moved && !v.grab && room > 0 && this.stoneAt(tip)) { this.chip(tip.x, tip.z, v.hw * 0.55, 0.05 * v.E.boom / 5.6 * DT, v.driver); v.scrape = 1; }
      else if (moved && f.a3 > -2.4) T.rect(tip.x, tip.z, dx, dz, v.hw / 2, 0.4, i => { const m = T.cut(i, tip.y, 1.5 * DT, 0) / (DX * DX); if (m) { const o = T.idx(tip.x - dx * 1.1, tip.z - dz * 1.1); T.add(o, m); } });
      got = Math.min(got, room); v[K] += got; if (got > 0) { v.digging = got / DT; v.work = 1; }
      pen = T.heightAt(tip.x, tip.z) - tip.y;
      if (pen > 0.12) { // the ground pushes back: stalls the arm and can lift the machine
        const f2 = excavatorFK(old, v.E), t2 = this.worldPt(v, f2.tip); if (pen > 0.28 && T.heightAt(t2.x, t2.z) - t2.y < pen) { v.j.boom = old.boom; v.j.stick = old.stick; v.j.bucket = old.bucket; if (pen > 0.5) v.j.boom = Math.min(v.M.joints.boom[2], v.j.boom + 0.25 * DT); }
        const pv = v.b.velocityAtPoint(tip), F = clamp((pen - 0.12) * v.mass * 19 - pv.y * 6e4, 0, v.mass * G * 0.55); v.b.applyImpulseAtPoint({ x: -clamp(pv.x * 3e4, -5e4, 5e4) * DT, y: F * DT, z: -clamp(pv.z * 3e4, -5e4, 5e4) * DT }, tip, true); v.work = 1;
      }
    }
    if (v[K] > 0) { const open = f.a3 - (-2.35); if (open > 0 && (v.jv.bucket < 0 || pen < -0.4)) this.pour(v, tip, Math.min(v[K], (0.5 + open * 2.4) * DT), 0.8, K); }
  }
  stoneAt(p) { const T = this.T, i = T.idx(p.x, p.z); return T.h[i] - T.rock[i] < 0.06 && T.h[i] > p.y; }
  hammer(v) { // a steel point driven by hydraulics: twelve blows a second for as long as the button is held
    const on = v.driver?.in.a[4] > 0; v.hitting = false; if (!on) return; v.work = 1; const tip = this.worldPt(v, excavatorFK(v.j, v.E).tip), T = this.T; let best = null, bd = 0.5;
    for (const o of this.bodies) if (o.kind === 'rock') { const d = len(sub(o.b.translation(), tip)) - o.r; if (d < bd) { bd = d; best = o; } } if (best) { v.hitting = true; this.crackRock(best, DT * 14, v.driver); return; }
    if (T.heightAt(tip.x, tip.z) - tip.y < -0.12) return; v.hitting = true; this.loosen(tip.x, tip.z, 0.8, 0.6, DT * 1.2, 0); const n = this.chip(tip.x, tip.z, 1.1, DT * 0.75, v.driver); v.digging = n ? 0.6 : 0.3;
  }
  loaderDig(v, q, old) {
    const T = this.T, f = loaderFK(v.j, v.L), tip = this.worldPt(v, f.tip), fw = rot(q, { x: 0, y: 0, z: 1 }), pen = T.heightAt(tip.x, tip.z) - tip.y, pitch = v.j.tilt + Math.asin(clamp(fw.y, -1, 1));
    if (pen > 0) {
      const room = v.M.cap - v.load; let got = 0;
      if (room > 0 && pitch < 0.6 && v.spd > 0.05) T.rect(tip.x, tip.z, fw.x, fw.z, v.M.width / 2, 0.4, i => { if (got < room) got += T.cut(i, tip.y, 6 * DT, 0.7 * DT); });
      got = Math.min(got, room); v.load += got; if (got > 0) { v.digging = got / DT; v.work = 1; }
      v.b.applyImpulseAtPoint(mulS(fw, -clamp(v.spd, -1, 1) * Math.min(pen, 1) * v.mass * (room > 0 ? 2.3 : 5.8) * DT), tip, true);
      if (pen > 0.2) { const p2 = this.worldPt(v, loaderFK(old, v.L).tip); if (T.heightAt(p2.x, p2.z) - p2.y < pen) { v.j.arm = old.arm; if (v.j.tilt < old.tilt) v.j.tilt = old.tilt; } if (pen > 0.35) v.j.arm += 0.15 * DT; }
    }
    if (v.load > 0 && pitch < -0.25) this.pour(v, tip, Math.min(v.load, (-pitch - 0.2) * 9 * DT), 1.2);
  }
  doze(v, q) {
    const T = this.T, fw = rot(q, { x: 0, y: 0, z: 1 }), P = this.worldPt(v, { x: 0, y: v.j.blade - v.M.rideY, z: BLADE.z }), sgn = v.spd > 0.05; this.rip(v, fw); if (!sgn) return; P.y -= fw.y * BLADE.z * 0.7; // blade levelling: only part of the machine's nose dip reaches the cut
    let vol = 0; const L = Math.hypot(fw.x, fw.z) || 1, x = fw.x / L, z = fw.z / L, sa = Math.sin(v.j.angle), ca = Math.cos(v.j.angle), bx = x * ca + z * sa, bz = z * ca - x * sa; // blade direction once it is angled
    T.rect(P.x, P.z, bx, bz, v.M.width / 2, 0.45, (i) => { vol += T.cut(i, P.y + 0.02, 14 * DT, 1.6 * DT); });
    if (vol > 0) { // dirt rolls into the lowest spots first; a full blade spills past its ends
      const cells = [], wide = v.M.width / 2 + Math.min(1.3, (v.pile || 0) * 0.13), T2 = T.h; const side = sa * 2.6; T.rect(P.x + bx * 1.45 + bz * side, P.z + bz * 1.45 - bx * side, bx, bz, wide, 0.95, i => cells.push(i)); cells.sort((a, b) => T2[a] - T2[b]);
      let left = vol / (DX * DX), n = 1; while (n < cells.length && (T2[cells[n]] - T2[cells[0]]) * n < left + cells.slice(0, n).reduce((q, i) => q + T2[i] - T2[cells[0]], 0)) n++; const level = (left + cells.slice(0, n).reduce((q, i) => q + T2[i], 0)) / n;
      for (let c = 0; c < n; c++) { const add = Math.min(left, Math.max(0, level - T2[cells[c]])); if (add > 0) { T.add(cells[c], add); left -= add; } } if (left > 1e-5) T.add(cells[0], left); v.digging = vol / DT; v.work = 1; }
    let pile = 0; T.rect(P.x + x * 1.2, P.z + z * 1.2, x, z, v.M.width / 2, 0.9, i => { pile += Math.max(0, T.h[i] - P.y) * DX * DX; });
    v.pile = pile; v.b.applyImpulseAtPoint(mulS(fw, -Math.min(pile * SOIL * G * 0.85, 2.2e5) * DT * Math.min(1, v.spd)), P, true);
  }
  rip(v, fw) { // three steel shanks break hard ground, even weathered rock, into loose soil
    if (v.j.ripper < 0.35 || v.spd < 0.05) return; const T = this.T, s = { x: -fw.z, z: fw.x }, d = 0.45 * v.j.ripper; v.work = 1;
    for (const o of [-0.9, 0, 0.9]) { const p = add(this.worldPt(v, { x: 0, y: 0, z: -2.9 }), { x: s.x * o, y: 0, z: s.z * o }); T.each(p.x, p.z, 0.5, i => { const k = Math.min(1, DT * 4); if (T.h[i] - T.rock[i] < d) T.rock[i] -= 0.3 * DT / (1 + Math.min(1.5, (T.rock0[i] - T.rock[i]) * 0.25)); T.loose[i] = Math.min(Math.max(0, T.h[i] - T.rock[i]), Math.max(T.loose[i], T.loose[i] + (d - T.loose[i]) * k)); T.touch(i); }); }
    v.b.applyImpulse(mulS(fw, -v.j.ripper * 45e3 * DT * Math.min(1, v.spd)), true);
  }
  tip(v) {
    if (v.load <= 0 || v.j.bed < 0.38) return; const p = this.worldPt(v, this.bedPoint(v, 0, 0.2, -0.45)); this.pour(v, p, Math.min(v.load, (v.j.bed - 0.33) * 11 * DT), 1.15);
  }
  pour(v, p, vol, r, K = 'load') { // dirt lands in a truck bed if one is below, otherwise on the ground
    v[K] = Math.max(0, v[K] - vol); v.pour = vol / DT; if (v[K] < 0.002) { vol += v[K]; v[K] = 0; }
    for (const t of this.vehicles) if (t.type === 'tipper' && t !== v && t.j.bed < 0.2) {
      const l = unrot(t.b.rotation(), sub(p, t.b.translation())); if (Math.abs(l.x) < BED.hx + 0.35 && l.z > BED.pivotZ - 0.2 && l.z < BED.pivotZ + BED.len + 0.3 && l.y > BED.pivotY) {
        const g = Math.min(vol, t.M.cap - t.load); t.load += g; vol -= g; t.b.wakeUp(); if (t.lastLoad === undefined || Math.abs(t.load - t.lastLoad) > 0.05) { this.setMass(t); t.lastLoad = t.load; } if (vol > 0) this.T.deposit(p.x + BED.hx + 1, p.z, vol, r); return; }
    }
    if (vol > 0) this.T.deposit(p.x, p.z, vol, r);
  }
  holdTree(v, old) { // the claw round a trunk: every move of the arm or tracks works on the roots
    const t = v.tree; if (t.log) { v.tree = null; t.log.b.wakeUp(); const o = t.log, c = this.nearOnLog(o, this.worldPt(v, excavatorFK(v.j, v.E).mid)); if (this.bodies.includes(o)) { v.grab = o; v.gl = unrot(o.b.rotation(), sub(c, o.b.translation())); } return; } if (!t.up) { v.tree = null; return; }
    const m = this.worldPt(v, excavatorFK(v.j, v.E).mid), h = v.treeH, dx = m.x - t.x - t.lx * h, dz = m.z - t.z - t.lz * h, d = Math.hypot(dx, dz) || 1, up = m.y - t.y - h, F = clamp((d - 0.15) * 2.2e5, 0, 1.3e5); v.work = 1; if (d > 0.9 || Math.abs(up) > 0.9) { v.j = { ...old, claw: v.j.claw }; for (const k in v.jv) if (k !== 'claw') v.jv[k] *= 0.5; } if (d > 2.6) { v.tree = null; return; }
    this.loadTree(t, dx / d * F + dx * Math.max(0, up) * 6e4, dz / d * F + dz * Math.max(0, up) * 6e4, h, v.driver, v); v.b.applyImpulseAtPoint({ x: -dx / d * F * 0.8 * DT, y: -clamp(up * 9e4, -4e4, 9e4) * DT, z: -dz / d * F * 0.8 * DT }, m, true);
  }
  toggleGrab(v) {
    if (!v.E || v.type === 'hammer') return; if (v.tree) { v.tree = null; return; } if (v.grab) { v.grab.b.setLinearDamping(0.05); v.grab = null; return; }
    const m = this.worldPt(v, excavatorFK(v.j, v.E).mid); let bd = v.type === 'grabber' ? 1.7 : 1.5; for (const o of this.bodies) { if (o.held || (v.type === 'backhoe' && o.b.mass() > 1500)) continue; const c = o.kind === 'log' ? this.nearOnLog(o, m) : o.b.translation(), d = len(sub(c, m)) - o.r; if (d < bd) { bd = d; v.grab = o; v.gl = o.kind === 'log' ? unrot(o.b.rotation(), sub(c, o.b.translation())) : { x: 0, y: 0, z: 0 }; } }
    if (v.grab?.fx?.size) { const o = v.grab; if (!this.strain(o, 65e3) && o.b.isFixed()) { v.grab = null; if (v.driver) this.note(v.driver, 'That is fixed too well to tear off'); return; } }
    if (!v.grab && v.type === 'grabber') { const t = this.trees.find(t => t.up && Math.hypot(t.x - m.x, t.z - m.z) < 1.3 + t.r); if (t) { v.tree = t; v.treeH = clamp(m.y - t.y, 0.4, t.H * 0.6); this.say('wood', { x: t.x, y: m.y, z: t.z }, 0.6, { tree: t.id }); } }
  }
  stepGrab(v, q) {
    const o = v.grab, f = excavatorFK(v.j, v.E), hold = this.worldPt(v, { x: f.mid.x, y: f.mid.y - o.r * 0.6, z: f.mid.z }), P = add(o.b.translation(), rot(o.b.rotation(), v.gl)), d = sub(hold, P), m = o.b.mass();
    if (len(d) > 3.5) { v.grab = null; return; } const pv = o.b.velocityAtPoint(P), hv = v.b.velocityAtPoint(hold), F = {}; for (const k of 'xyz') F[k] = (d[k] * 9 + hv[k] - pv[k]) * m * 0.22 / DT; F.y += m * G;
    const l = len(F), mx = Math.min(1.6e5, m * G * 3.5 + 4e3); if (l > mx) for (const k of 'xyz') F[k] *= mx / l; o.b.applyImpulseAtPoint(mulS(F, DT), P, true); v.b.applyImpulseAtPoint(mulS(F, -DT), this.worldPt(v, f.mid), true); const w = o.b.angvel(); o.b.setAngvel(mulS(w, 0.93), true);
    if (v.type === 'grabber' && o.kind === 'log') { // the claw turns the log
      const y = f.yaw + v.j.spin, a = rot(o.b.rotation(), { x: 0, y: 1, z: 0 }); let t = rot(q, { x: Math.cos(y), y: 0, z: -Math.sin(y) }); if (a.x * t.x + a.y * t.y + a.z * t.z < 0) t = mulS(t, -1);
      o.b.setAngvel({ x: (a.y * t.z - a.z * t.y) * 4, y: (a.z * t.x - a.x * t.z) * 4, z: (a.x * t.y - a.y * t.x) * 4 }, true); }
  }

  // ---- loose bodies in water -----------------------------------------------------------------
  stepBodies() {
    for (const o of this.bodies) {
      if (o.held || o.b.isFixed()) continue; const t = o.b.translation(), i = this.T.idx(t.x, t.z), w = this.W.d[i]; if (w > 0.3 && t.y - o.r < this.T.h[i] + w) { if (!o.wet) { o.wet = true; const vy = o.b.linvel().y; if (vy < -1.6) this.say('splash', t, Math.min(1, o.r * -vy * 0.25)); } } else o.wet = false; if (w < 0.08) continue; const f = this.W.velAt(t.x, t.z), g = this.T.h[i];
      if (o.b.isSleeping() && (o.kind === 'rock' || o.M?.block ? Math.hypot(f.x, f.z) < 3 : w < o.r * 1.1)) continue;
      const sh = g + w, m = o.b.mass(), pts = o.kind === 'log' ? [-0.4, 0, 0.4] : [0];
      for (const u of pts) { const p = add(t, rot(o.b.rotation(), { x: 0, y: u * (o.L || 0), z: 0 })), sb = clamp((sh - (p.y - o.r)) / (2 * o.r), 0, 1); if (!sb) continue;
        const v = o.b.velocityAtPoint(p), dx = f.x - v.x, dz = f.z - v.z, A = (o.kind === 'log' ? o.L / 3 * 2 * o.r : 3.1 * o.r * o.r) * sb, dr = 500 * A * Math.hypot(dx, dz), mm = m / pts.length, c = mm * 0.5 / DT;
        o.b.applyImpulseAtPoint({ x: clamp(dx * dr, -c, c) * DT, y: (1000 * o.vol / pts.length * sb * G - v.y * mm * 1.6 * sb) * DT, z: clamp(dz * dr, -c, c) * DT }, p, true); }
    }
  }
  obstacles() { // settled rocks and logs raise the bed for the water, but still leak
    const { obs } = this.W, T = this.T, next = new Map();
    const put = (i, top, tight) => { const was = next.get(i); if (!was || top > was[0]) next.set(i, [top, was && top - was[0] < 0.05 ? Math.min(tight, was[1]) : tight]); }, list = this.bodies.filter(o => !(o.held || (o.kind === 'prop' && !o.M.block))); for (const o of list) o.y0 = o.b.translation().y; list.sort((a, b) => a.y0 - b.y0);
    for (const o of list) {
      const v = o.b.linvel(); if (Math.hypot(v.x, v.y, v.z) > 0.6 || this.vehicles.some(x => x.grab === o)) continue; const c = o.b.translation(), q = o.b.rotation(), n = o.kind === 'log' ? Math.ceil(o.L / 0.5) : 0, tight = o.fx?.size && [...o.fx].some(l => l.k === 'cement' && l.cure > 0.1) ? 2 : o.M?.block === 2 ? 1 : 0;
      if (o.M?.half) { // boxes: the footprint as it lies, one cell wide at least
        const h = { x: o.M.half[0], y: o.M.half[1], z: o.M.half[2] }, ax = ['x', 'y', 'z'].map(k => { const e = { x: 0, y: 0, z: 0 }; e[k] = h[k]; return rot(q, e); }).sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z)), up = Math.abs(ax[0].y) + Math.abs(ax[1].y) + Math.abs(ax[2].y), l = Math.hypot(ax[0].x, ax[0].z), f = { x: ax[0].x / l, z: ax[0].z / l }, side = Math.max(...ax.slice(1).map(a => Math.abs(a.x * f.z - a.z * f.x)));
        T.rect(c.x, c.z, f.x, f.z, Math.max(side, 0.3), Math.max(l, 0.3), i => { const top = c.y + up - T.h[i]; if (top > 0.05 && c.y - up < T.h[i] + (next.get(i)?.[0] || 0) + 0.4) put(i, top, tight); }); continue; }
      for (let s = 0; s <= n; s++) { const p = n ? add(c, rot(q, { x: 0, y: (s / n - 0.5) * o.L, z: 0 })) : c;
        T.each(p.x, p.z, Math.max(o.r, 0.36), (i, d) => { const top = p.y + (o.top ?? Math.sqrt(Math.max(0, o.r * o.r - d * d)) * 0.9) - T.h[i]; if (top > 0.05 && p.y - o.r < T.h[i] + (next.get(i)?.[0] || 0) + 0.45) put(i, top, tight); }); }
    }
    for (const i of this.obsCells || []) if (!next.has(i)) obs[i] = 0; for (const [i, [h, k]] of next) obs[i] = k === 2 ? -h - 512 : k ? -h : h; /* see water.js: how much each kind leaks */ this.obsCells = [...next.keys()];
    for (const t of this.trees) if (t.up) { const h = T.heightAt(t.x, t.z), deep = this.W.depthAt(t.x, t.z), f = deep > 1 ? this.W.velAt(t.x, t.z) : null; if (h < t.y - 0.65 || (f && Math.hypot(f.x, f.z) * deep > 4.5)) { const n = T.normalAt(t.x, t.z), l = Math.hypot(n.x, n.z) || 1; this.fell(t, f ? { x: f.x, y: 0, z: f.z } : { x: n.x / l, y: 0, z: n.z / l }, null, 'root'); } } // roots washed out or dug away
  }

  step() {
    this.tick++; this.time += DT;
    for (const p of this.players.values()) this.stepPlayer(p); for (const p of this.npcs) this.stepPlayer(p); for (const p of this.zombies) this.stepPlayer(p); for (const v of this.vehicles) { v.vel = v.b.linvel(); this.stepVehicle(v); }
    this.stepCables(); this.stepTrees(); this.liftLogs(); this.stepBodies(); if (this.tick % 3 === 0) { this.T.slump(); this.T.slump(); if (this.inlineWater) this.W.step(0.05); } if (this.tick % 30 === 0) { this.obstacles(); this.stepBuild(); }
    this.syncColliders(); this.fuses(); this.stepArms(); this.P.step(this.q); this.impacts(); this.checkKnocks();
    if (this.tick % 60 === 0) for (const o of [...this.bodies, ...this.vehicles]) { if (o.held || o.b.isFixed()) continue; const t = o.b.translation(), x = clamp(t.x, 3, SIZE - 3), z = clamp(t.z, 3, SIZE - 3), g = this.T.heightAt(x, z); if (o.L && (z !== t.z || x !== t.x)) { this.removeBody(o); continue; } if (x !== t.x || z !== t.z || t.y < g - 2) { o.b.setTranslation({ x, y: g + 1.5, z }, true); o.b.setLinvel({ x: 0, y: 0, z: 0 }, true); } }
  }
  flip(p) { const v = p.veh; if (!v) return; const t = v.b.translation(), f = rot(v.b.rotation(), { x: 0, y: 0, z: 1 }); v.b.setTranslation({ x: t.x, y: this.T.heightAt(t.x, t.z) + v.M.rideY + 0.6, z: t.z }, true); v.b.setRotation(yawQ(Math.atan2(f.x, f.z)), true); v.b.setLinvel({ x: 0, y: 0, z: 0 }, true); v.b.setAngvel({ x: 0, y: 0, z: 0 }, true); for (const k of v.wheels) k.sink = 0; }
  floodedHouses() { return this.T.houses.map(p => +[[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].some(([a, b]) => this.W.depthAt(p.x + a, p.z + b) > 0.25)); }
}
for (const [name, part] of [['woods', Woods], ['build', Build], ['arms', Arms]]) { for (const k in part) if (k in World.prototype) throw new Error(`${name}.js defines ${k}, which already exists`); Object.assign(World.prototype, part); }
