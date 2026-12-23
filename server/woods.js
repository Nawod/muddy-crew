// Trees, logs, stumps and the ropes people pull them with. A tree is only ever brought down by something that is stronger
// than its roots or than the wood that is left, so size, species, wet ground, digging and cutting all matter.
import RAPIER from '@dimforge/rapier3d-compat';
import { SPECIES, CUT_AT, radiusAt, woodNeed, rootHold, trunkHold } from '../shared/nature.js'; import { T_ } from '../shared/tools.js';
const DT = 1 / 60, clamp = (v, a, b) => v < a ? a : v > b ? b : v, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }), sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }), len = a => Math.hypot(a.x, a.y, a.z);
const rot = (q, v) => { const { x, y, z, w } = q, tx = 2 * (y * v.z - z * v.y), ty = 2 * (z * v.x - x * v.z), tz = 2 * (x * v.y - y * v.x); return { x: v.x + w * tx + y * tz - z * ty, y: v.y + w * ty + z * tx - x * tz, z: v.z + w * tz + x * ty - y * tx }; }, unrot = (q, v) => rot({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, v);
const tiltQ = (x, z) => { const a = Math.hypot(x, z); if (a < 1e-5) return { x: 0, y: 0, z: 0, w: 1 }; const s = Math.sin(a / 2) / a; return { x: z * s, y: 0, z: -x * s, w: Math.cos(a / 2) }; };
const total = o => o.cuts.reduce((s, c) => s + c.d, 0);
export const SOLID = 2, FIXED = 32, ALL = 0xffff; const G_TREE = (SOLID | FIXED) << 16 | ALL, G_LOG = SOLID << 16 | ALL;
export const ROPE = { rope: 25e3, cable: 180e3, chain: 420e3 }, HAUL = 1600; // breaking strength; what one person can pull, N
const ARM = { excavator: 120e3, grabber: 110e3, hammer: 120e3, backhoe: 45e3 };

export const Woods = {
  plant(id, x, z, kind, q, yaw) {
    const S = SPECIES[kind], r = S.r[0] + (S.r[1] - S.r[0]) * q ** 1.5, s = S.s[0] + (S.s[1] - S.s[0]) * q, t = { id, x, z, y: this.T.heightAt(x, z) - 0.1, kind, r, s, H: S.H * s, yaw, up: true, stump: 0, cuts: [], sw: 0, lx: 0, lz: 0, px: 0, pz: 0, mx: 0, mz: 0 };
    this.standCollider(t); this.trees.push(t); return t;
  },
  standCollider(t) { if (t.c) this.dropCollider(t); t.c = this.P.createCollider(this.loud(RAPIER.ColliderDesc.cylinder(3, t.r * 0.9), 3000).setTranslation(t.x, t.y + 3, t.z).setCollisionGroups(G_TREE), this.ground); this.treeOf.set(t.c.handle, t); },
  stumpCollider(t) { t.c = this.P.createCollider(this.loud(RAPIER.ColliderDesc.cylinder(t.stump / 2, t.r * 0.95), 3000).setTranslation(t.x, t.y + t.stump / 2, t.z).setCollisionGroups(G_TREE), this.ground); this.treeOf.set(t.c.handle, t); },
  dropCollider(t) { if (!t.c) return; this.treeOf.delete(t.c.handle); this.P.removeCollider(t.c, false); t.c = null; },
  treeRow(t) { return [t.id, r2(t.x), r2(t.y), r2(t.z), r2(t.s), t.kind, r2(t.yaw), +t.up, r3(t.r), t.stump, t.cuts.map(c => [r2(c.y), r2(c.a), r2(c.d), c.saw]), r3(t.px), r3(t.pz), t.end || 0]; },

  // ---- strength ------------------------------------------------------------------------------
  holdOf(t) { // [moment it can take, what gives way first]
    const T = this.T; let soil = 0; for (let i = 0; i < 6; i++) { const a = i * 1.047, d = t.r + 0.7; soil += clamp((T.heightAt(t.x + Math.cos(a) * d, t.z + Math.sin(a) * d) - t.y + 0.65) / 0.7, 0.1, 1) / 6; }
    const root = rootHold(t.kind, t.r) * soil * (1 - T.wet * 0.3) * (1 - 0.8 * t.sw); if (!t.up) return [root * 0.45, 'root'];
    const wood = trunkHold(t.r, total(t)); return wood < root ? [wood, 'snap'] : [root, 'root'];
  },
  loadTree(t, fx, fz, h, who, v) { t.mx += fx * h; t.mz += fz * h; if (who) t.who = who; if (v) t.by = v; this.loaded.add(t); },
  bump(t, col, F) { // something leans on the trunk, or runs into it
    const o = this.own.get(col?.parent()?.handle); if (!o) return; const p = o.b.translation(), at = o.kind === 'log' ? this.nearOnLog(o, { x: t.x, y: p.y, z: t.z }) : p; let dx = t.x - at.x, dz = t.z - at.z, l = Math.hypot(dx, dz) || 1, v = o.vel; dx /= l; dz /= l;
    const sp = v ? Math.hypot(v.x, v.z) : 0; if (sp > 0.3 && v.x * dx + v.z * dz > 0) { dx = v.x / sp; dz = v.z / sp; } const h = o.M?.wheels ? clamp(p.y - t.y + 0.2, 0.4, 2.2) : clamp(at.y - t.y, 0.3, 6);
    this.loadTree(t, dx * F, dz * F, t.up ? h : Math.min(h, t.stump), o.driver, o.M?.wheels ? o : null); if ((t.knockT || 0) < this.time) { t.knockT = this.time + 0.5; this.say('wood', { x: at.x + dx, y: at.y, z: at.z + dz }, clamp(F / 2.5e5, 0.15, 1), t.up ? { tree: t.id } : undefined); }
  },
  stepTrees() {
    for (const t of [...this.loaded]) {
      if (!t.up && !t.stump) { this.loaded.delete(t); continue; } const M = Math.hypot(t.mx, t.mz), [hold, how] = this.holdOf(t), pl = Math.hypot(t.px, t.pz), lim = how === 'snap' ? 0.1 : 0.3, ratio = M / (hold * (1 - 0.55 * Math.min(1, pl / 0.3))), dx = M ? t.mx / M : 0, dz = M ? t.mz / M : 0; t.mx = t.mz = 0;
      if (ratio > 1) { const k = (ratio - 1) * 0.6 * DT; t.px += dx * k; t.pz += dz * k; if (t.up && ratio > 1.1 && (t.creakT || 0) < this.time) { t.creakT = this.time + 0.9; this.say('creak', { x: t.x, y: t.y + 1, z: t.z }, 0.6); } }
      const e = Math.min(0.06, 0.05 * ratio); t.lx += (t.px + dx * e - t.lx) * 0.2; t.lz += (t.pz + dz * e - t.lz) * 0.2; const now = Math.hypot(t.px, t.pz), who = t.by?.driver || t.who;
      if (who && ratio > 0.15 && (t.by || ratio >= 1)) this.progress(who, `${this.treeName(t)}: ${ratio < 1 ? t.up ? 'too strong here, try higher up' : 'too strong like this' : how === 'snap' ? 'trunk giving way' : 'roots tearing'}`, ratio < 1 ? ratio * 0.5 : 0.5 + now / lim * 0.5);
      if (now > lim) { // it goes. What the blow had left over keeps the machine moving
        const v = t.by, J = M * DT, need = (lim - pl) / 0.6 * hold; if (v?.vel && J > need * 1.02 && ratio > 8) { const k = clamp(1 - need / J, 0, 0.9); v.b.setLinvel({ x: v.vel.x * k, y: v.vel.y, z: v.vel.z * k }, true); }
        t.up ? this.fell(t, { x: t.px / now, y: 0, z: t.pz / now }, who, how) : this.pullStump(t, who); this.loaded.delete(t); continue;
      }
      if (Math.abs(t.lx - (t.sx || 0)) + Math.abs(t.lz - (t.sz || 0)) > 0.004 && (this.tick % 5 === 0 || !M)) { t.sx = t.lx; t.sz = t.lz; this.events.push({ e: 'lean', tree: t.id, x: r3(t.lx), z: r3(t.lz) }); if (t.up) { const q = tiltQ(t.lx, t.lz), u = rot(q, { x: 0, y: 3, z: 0 }); t.c.setTranslation({ x: t.x + u.x, y: t.y + u.y, z: t.z + u.z }); t.c.setRotation(q); } }
      if (!M && Math.abs(t.lx - t.px) + Math.abs(t.lz - t.pz) < 0.002) { this.loaded.delete(t); t.by = t.who = null; }
    }
  },
  treeName(t) { return `${SPECIES[t.kind].name}${t.up ? '' : ' stump'}, ${Math.round(t.r * 200)} cm`; },
  progress(p, n, v) { p.prog = { n, v: clamp(v, 0, 1), t: this.time }; },

  // ---- coming down ---------------------------------------------------------------------------
  logBody(at, q, L, r0, r1, dens) { // thick at the bottom, thin at the top
    const b = this.P.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setRotation(q).setAngularDamping(0.7).setLinearDamping(0.05)), rm = (r0 + r1) / 2, put = (y, h, r) => this.P.createCollider(this.loud((h > r * 1.05 ? RAPIER.ColliderDesc.capsule(h - r, r) : RAPIER.ColliderDesc.cylinder(h, r)).setTranslation(0, y, 0).setDensity(dens), dens * 3.14 * rm * rm * L * 220).setFriction(0.9).setCollisionGroups(G_LOG), b);
    if (L > 3) { put(-L / 4, L / 4, (r0 + rm) / 2); put(L / 4, L / 4, Math.max(0.11, (r1 + rm) / 2)); } else put(0, L / 2, rm); return b;
  },
  liftLogs() { // a thin end that was driven into the ground comes back up instead of anchoring the whole log
    for (const o of this.bodies) { if (o.kind !== 'log' || o.held || o.b.isSleeping() || o.b.isFixed()) continue; const c = o.b.translation(), a = rot(o.b.rotation(), { x: 0, y: 1, z: 0 }); let up = 0, e = 0;
      for (const s of [-1, 1]) { const x = c.x + a.x * s * o.L / 2, z = c.z + a.z * s * o.L / 2, d = this.T.heightAt(x, z) - c.y - a.y * s * o.L / 2; if (d > up) { up = d; e = s; } } if (up < 0.02) continue;
      o.b.setTranslation({ x: c.x, y: c.y + Math.min(up, 0.06) * 0.5, z: c.z }, true); const P = add(c, { x: a.x * e * o.L / 2, y: a.y * e * o.L / 2, z: a.z * e * o.L / 2 }), v = o.b.velocityAtPoint(P); if (v.y < 0.6) o.b.applyImpulseAtPoint({ x: 0, y: o.b.mass() * 0.12 * (0.6 - v.y), z: 0 }, P, true); }
  },
  addLog(b, kind, L, r0, r1, x = {}) { return this.keep({ id: this.nextId++, kind: 'log', b, L, r0, r1, r: (r0 + r1) / 2, wood: kind, limbs: 0, ends: ['cut', 'cut'], cuts: [], vol: b.mass() / SPECIES[kind].dens, ...x }); },
  crater(t) { const T = this.T, r = Math.max(0.7, t.r * 2.6); let vol = 0; T.each(t.x, t.z, r, (i, d) => { vol += T.cut(i, T.h[i] - 0.4 * (1 - d / r), 9, 9); }); for (let i = 0; i < 8; i++) T.deposit(t.x + Math.cos(i * 0.785) * (r + 0.4), t.z + Math.sin(i * 0.785) * (r + 0.4), vol / 8, 0.6); },
  fell(t, dir, who, how = 'cut') { // how: cut through, snapped off, or root and all
    if (!t.up) return; t.up = false; this.dropCollider(t); const d = Math.hypot(dir.x, dir.z) || 1, S = SPECIES[t.kind], from = how === 'root' ? 0 : t.cuts[0]?.y || (t.cuts.length ? CUT_AT : 1), L = t.H * 0.94 - from, r0 = radiusAt(t.kind, t.r, t.H, from), r1 = radiusAt(t.kind, t.r, t.H, t.H * 0.94), a = Math.max(0.12, Math.hypot(t.px, t.pz)), q = tiltQ(dir.x / d * a, dir.z / d * a), c = rot(q, { x: 0, y: from + L / 2 + 0.05, z: 0 });
    const b = this.logBody({ x: t.x + c.x, y: t.y + c.y, z: t.z + c.z }, q, L, r0, r1, S.dens); b.setAngvel({ x: dir.z / d * 0.35, y: 0, z: -dir.x / d * 0.35 }, true);
    const o = this.addLog(b, t.kind, L, r0, r1, { limbs: 1, ends: [how, 'top'], s: t.s, from, yaw: t.yaw, H: t.H }); if (who?.stats) who.stats.trees++;
    if (how === 'root') { t.stump = 0; this.crater(t); } else { t.stump = r2(from); t.end = how === 'snap' ? 1 : 0; t.px = t.pz = t.lx = t.lz = 0; this.stumpCollider(t); }
    for (const k of this.cables) for (const e of [k.a, k.b]) if (e?.tree === t && (how === 'root' || e.h > from)) { e.l = unrot(q, sub(this.anchorPos(e), b.translation())); e.o = o; e.tree = null; }
    t.log = o; this.events.push({ e: 'fell', tree: t.id, stump: t.stump, end: t.end || 0, how, body: this.describe(o) }); return o;
  },
  pullStump(t, who) {
    const L = t.stump + 0.35, b = this.logBody({ x: t.x, y: t.y + t.stump / 2 + 0.35, z: t.z }, { x: 0, y: 0, z: 0, w: 1 }, L, t.r, t.r * 0.95, SPECIES[t.kind].dens), o = this.addLog(b, t.kind, L, t.r, t.r * 0.95, { ends: ['root', t.end ? 'snap' : 'cut'] }); b.setAngvel({ x: 0.6, y: 0, z: 0.4 }, true);
    for (const k of this.cables) for (const e of [k.a, k.b]) if (e?.tree === t) { e.o = o; e.l = { x: 0, y: L / 2 - 0.15, z: 0 }; e.tree = null; } this.dropCollider(t); t.stump = 0; this.crater(t); this.events.push({ e: 'unstump', tree: t.id, body: this.describe(o) }); return o;
  },

  // ---- cutting -------------------------------------------------------------------------------
  notch(o, y, a, d, saw, span) { let c = o.cuts.find(c => Math.abs(c.y - y) < span && Math.abs(wrap(c.a - a)) < 1.2); if (!c) { if (o.cuts.length > 5) return o.cuts.at(-1); c = { y, a, d: 0, saw }; o.cuts.push(c); } c.d += d; return c; },
  tellCut(o, c, k) { if (c.d - (c.sent || 0) < 0.025) return; c.sent = c.d; this.events.push({ e: 'cut', [k]: o.id, n: o.cuts.indexOf(c), c: [r2(c.y), r2(c.a), r2(c.d), c.saw] }); },
  chop(t, units, p, at, saw) { // at: where the person stands. True once the tree is down
    const need = woodNeed(t.kind, t.r), c = this.notch(t, this.cutSpot(p, t, at), Math.atan2(at.x - t.x, at.z - t.z), units / need, saw, 1), sum = total(t); this.tellCut(t, c, 'tree'); this.progress(p, this.treeName(t), sum);
    if (sum > 0.78 && !t.warned) { t.warned = true; this.say('creak', { x: t.x, y: t.y + 1, z: t.z }, 1, { tree: t.id }); } if (sum < 1) return false;
    this.fell(t, this.fallDir(t, at), p, 'cut'); return true; // it goes where a rope is pulling, or away from the last cut
  },
  chopStump(t, units, p) { t.sw = Math.min(1, t.sw + units / (woodNeed(t.kind, t.r) * 1.3)); this.progress(p, `${this.treeName(t)}: roots`, t.sw); if (t.sw >= 1) { this.pullStump(t, p); return true; } return false; },
  chopLog(o, units, p, at, saw) { // branches first, then through the trunk where you stand
    const S = SPECIES[o.wood], name = `${S.name} log, ${Math.round(o.r * 200)} cm`; if (o.limbs > 0) { const was = o.limbs; o.limbs -= units / (woodNeed(o.wood, o.r0) * 0.55 + 0.25); if (o.limbs <= 0 || (was * 5 | 0) !== (o.limbs * 5 | 0)) { o.limbs = Math.max(0, o.limbs); this.events.push({ e: 'limbs', id: o.id, v: r2(o.limbs) }); } this.progress(p, `${S.name}: cutting off the branches`, 1 - o.limbs); return o.limbs <= 0; }
    if (o.L < 1.7) { this.progress(p, `${name}: short enough to carry or load`, 1); return true; } const { u, a, r } = this.logSpot(p, o, at), c = this.notch(o, u, a, units / Math.max(0.12, woodNeed(o.wood, r) * 0.8), saw, 0.45); this.tellCut(o, c, 'id');
    const sum = o.cuts.reduce((s, k) => s + (Math.abs(k.y - c.y) < 0.45 ? k.d : 0), 0); this.progress(p, name, sum); if (sum < 1) return false; this.splitLog(o, c.y); return true;
  },
  splitLog(o, u = 0) {
    const c = o.b.translation(), q = o.b.rotation(), v = o.b.linvel(), h = o.L / 2, rm = o.r0 + (o.r1 - o.r0) * (u / o.L + 0.5); this.removeBody(o);
    for (const [a, b, ra, rb, ends] of [[-h, u, o.r0, rm, [o.ends[0], 'cut']], [u, h, rm, o.r1, ['cut', o.ends[1]]]]) { const L = b - a - 0.02, m = (a + b) / 2, n = this.addLog(this.logBody(add(c, rot(q, { x: 0, y: m, z: 0 })), q, L, ra, rb, SPECIES[o.wood].dens), o.wood, L, ra, rb, { ends, cuts: o.cuts.filter(k => k.y > a + 0.4 && k.y < b - 0.4).map(k => ({ ...k, y: k.y - m })) }); n.b.setLinvel(v, true); this.events.push({ e: 'body', body: this.describe(n) }); }
  },
  sawing(p, t, speed, two) { // chainsaw, or the long crosscut saw that two people pull faster than twice
    const g = this.target(p, t, 1.5), it = g.tree || (g.o?.kind === 'log' ? g.o : null); p.sawing = it; if (!it) return; p.saw = 2; let k = speed * DT; if (two && [...this.players.values()].some(q => q !== p && q.sawing === it && q.tool === p.tool && q.in.a[0] > 0)) k *= 1.8;
    if (g.tree ? it.up ? this.chop(it, k, p, t, 1) : this.chopStump(it, k * 0.7, p) : this.chopLog(it, k, p, t, 1)) p.sawDone = true;
  },
  pry(p, t, g) { // a long steel bar: small force, big lever
    const f = this.ahead(p, 1); if (g.tree && !g.tree.up) return this.chopStump(g.tree, DT * 0.5, p); if (!g.o) return; if (g.o.fx?.size) return this.undo(p, g.o); const v = g.o.b.linvel(), m = g.o.b.mass(); this.progress(p, `${Math.round(m)} kg`, Math.min(1, 6500 / (m * 9))); if (Math.hypot(v.x, v.z) < 0.9) g.o.b.applyImpulseAtPoint({ x: f.x * 5200 * DT, y: 6500 * DT, z: f.z * 5200 * DT }, add(g.at, { x: -f.x * 0.2, y: -0.1, z: -f.z * 0.2 }), true);
  },

  // ---- arms against trunks -------------------------------------------------------------------
  armTree(v, t, from, to) { const dx = to.x - from.x, dz = to.z - from.z, l = Math.hypot(dx, dz); if (l < 1e-4) return; const F = ARM[v.type] || 0, h = clamp(to.y - t.y, 0.4, 7); this.loadTree(t, dx / l * F, dz / l * F, t.up ? h : Math.min(h, t.stump), v.driver, v); v.b.applyImpulse({ x: -dx / l * F * 0.2 * DT, y: 0, z: -dz / l * F * 0.2 * DT }, true); },

  // ---- ropes, cables and chains ----------------------------------------------------------------
  anchorNear(p, kind) {
    const t = p.b.translation(); let best = null, bd = 3.4;
    for (const v of this.vehicles) { const d = len(sub(v.b.translation(), t)); if (d < bd + 1.4) { const l = unrot(v.b.rotation(), sub(t, v.b.translation())), z = l.z > 0 ? v.M.half[2] : -v.M.half[2]; best = { o: v, l: { x: 0, y: -0.15, z } }; bd = d - 1.4; } }
    for (const o of this.bodies) { const q = o.kind === 'log' ? this.nearOnLog(o, t) : o.b.translation(), d = len(sub(q, t)) - o.r; if (d < Math.min(bd, 2)) { bd = d; best = { o, l: unrot(o.b.rotation(), sub(q, o.b.translation())) }; } }
    for (const q of this.trees) { if (!q.up && !q.stump) continue; const d = Math.hypot(q.x - t.x, q.z - t.z) - q.r - 0.4; if (d < Math.min(bd, 1.9)) { bd = d; best = { tree: q, h: q.up ? (kind === 'rope' ? q.H * 0.5 : Math.min(2.4, q.H * 0.3)) : q.stump * 0.7 }; } } // thrown up high, a rope has the better lever
    return best;
  },
  anchorPos(a) { return a.o ? add(a.o.b.translation(), rot(a.o.b.rotation(), a.l)) : a.tree ? { x: a.tree.x + a.tree.lx * a.h, y: a.tree.y + a.h, z: a.tree.z + a.tree.lz * a.h } : a.w; },
  hook(p) {
    if (p.veh || p.ride || p.down) return; const kind = p.tool === T_.rope ? 'rope' : p.tool === T_.chain ? 'chain' : 'cable';
    if (p.hook) { const c = p.hook, a = this.anchorNear(p, c.kind); p.hook = null; if (a && !(a.o && a.o === c.a.o) && !(a.tree && a.tree === c.a.tree)) { c.b = a; c.len = len(sub(this.anchorPos(c.a), this.anchorPos(a))) + 0.2; delete c.p; this.say('clang', p.b.translation(), 0.15); } else this.cables.splice(this.cables.indexOf(c), 1); return; }
    const t = p.b.translation(), old = this.cables.find(c => c.b && [c.a, c.b].some(e => { const q = this.anchorPos(e); return Math.hypot(q.x - t.x, q.z - t.z) < 2.4; })); if (old) { this.cables.splice(this.cables.indexOf(old), 1); return; }
    const a = this.anchorNear(p, kind); if (a) { p.hook = { id: this.nextId++, kind, a, p, len: { rope: 6, chain: 16, cable: 40 }[kind], reel: 0 }; this.cables.push(p.hook); if (kind === 'rope') p.hook.len = Math.max(6, len(sub(this.anchorPos(a), t)) + 1.5); }
  },
  stepCables() {
    this.cables = this.cables.filter(c => { const ok = [c.a, c.b].every(e => !e?.tree || e.tree.up || e.tree.stump) && (!c.p || (this.players.has(c.p.id) && c.p.hook === c && (c.kind === 'cable' || T_[c.kind] === c.p.tool))); if (!ok && c.p?.hook === c) c.p.hook = null; return ok; });
    for (const p of this.players.values()) p.haul = false;
    for (const c of [...this.cables]) {
      if (!c.b) { if (c.kind === 'rope') this.haul(c); else { const t = c.p.b.translation(); if (len(sub(this.anchorPos(c.a), t)) > c.len + 2) { c.p.hook = null; this.cables.splice(this.cables.indexOf(c), 1); } } continue; } const A = this.anchorPos(c.a), B = this.anchorPos(c.b), d = sub(B, A), L = len(d) || 1, max = ROPE[c.kind] || ROPE.cable;
      let reel = 0; for (const v of [c.a.o, c.b.o]) if (v?.driver) reel += v.driver.in.reel || 0; c.len = clamp(c.len - clamp(reel, -1, 1) * 1.1 * DT, 1.5, 60); c.tension = 0; const x = L - c.len; if (x <= 0) { if (x < -0.5 && reel > 0) c.len = L; continue; }
      const n = { x: d.x / L, y: d.y / L, z: d.z / L }, vel = e => e.o ? e.o.b.velocityAtPoint(this.anchorPos(e)) : { x: 0, y: 0, z: 0 }, dv = sub(vel(c.b), vel(c.a)), rel = dv.x * n.x + dv.y * n.y + dv.z * n.z, ms = [c.a.o, c.b.o].filter(o => o && !o.b.isFixed()).map(o => o.b.mass()), mm = ms.length ? Math.min(...ms) : 0;
      const f = clamp(x * mm * 60 + rel * mm * 7, 0, max * 1.15); c.tension = f; if (f > 2500) for (const e of [c.a, c.b]) if (e.o?.wheels && !e.o.driver) { e.o.towT = this.time + 0.4; e.o.b.wakeUp(); } c.len = Math.max(c.len, L - 1.2); c.over = f > max ? (c.over || 0) + DT : 0; if (c.over > 0.12) { this.cables.splice(this.cables.indexOf(c), 1); this.say('snap', add(A, { x: d.x / 2, y: d.y / 2, z: d.z / 2 }), 1); continue; }
      for (const [e, s, P] of [[c.a, 1, A], [c.b, -1, B]]) if (e.o?.fx?.size && this.strain(e.o, f)) continue; else if (e.o) e.o.b.applyImpulseAtPoint({ x: n.x * s * f * DT, y: n.y * s * f * DT, z: n.z * s * f * DT }, P, true); else if (e.tree) { const v = (e === c.a ? c.b : c.a).o; this.loadTree(e.tree, n.x * s * f, n.z * s * f, e.h, v?.driver, v?.M?.wheels ? v : null); }
    }
  },
  haul(c) { // one end in somebody's hands: walk off with it, or dig your heels in and pull
    const p = c.p, t = p.b.translation(), A = this.anchorPos(c.a), d = sub(add(t, { x: 0, y: 0.1, z: 0 }), A), L = len(d) || 1, n = { x: d.x / L, y: d.y / L, z: d.z / L }; c.tension = 0; if (p.down > 0) return; const pull = p.in.a[1] > 0 && L > 1.8; if (pull) c.len = Math.max(1.8, L - 0.3); // hand over hand: no slack is left behind
    if (!pull) { c.len = clamp(L, c.len, 22); if (L < c.len + 0.3) return; }
    const v0 = p.b.linvel(), h = Math.hypot(n.x, n.z) || 1, av = c.a.o ? c.a.o.b.velocityAtPoint(A) : { x: 0, z: 0 }, out = ((v0.x - av.x) * n.x + (v0.z - av.z) * n.z) / h; if (out > 0) p.b.setLinvel({ x: v0.x - n.x / h * out, y: v0.y, z: v0.z - n.z / h * out }, true); if (L > c.len + 6) { p.hook = null; return; }
    const f = HAUL * (pull ? 1 : 0.8); p.haul = true; c.tension = f; if (c.a.tree) { const tr = c.a.tree; this.loadTree(tr, n.x * f, n.z * f, c.a.h, p); if (pull) { const all = this.cables.filter(k => k.a.tree === tr && k.p?.haul).length, need = Math.max(1, Math.ceil(this.holdOf(tr)[0] / (f * c.a.h * h) - 0.05)); this.progress(p, need > 12 ? `${this.treeName(tr)}: too strong to pull by hand. Notch it with an axe first` : `${this.treeName(tr)}: ${all} pulling, needs about ${need}`, all / need); } return; }
    const o = c.a.o, v = o.b.velocityAtPoint(A); if (o.fx?.size && this.strain(o, f)) return; if (v.x * n.x + v.z * n.z < 1.8) { o.b.applyImpulseAtPoint({ x: n.x * f * DT, y: (Math.max(0, n.y) * f + (o.kind ? Math.min(f * 0.8, o.b.mass() * 3) : 0)) * DT, z: n.z * f * DT }, A, true); }
  },
};
