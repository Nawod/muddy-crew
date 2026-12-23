// Townspeople. They use the same bodies and movement as players, so they can be shoved, swept off or knocked over.
import RAPIER from '@dimforge/rapier3d-compat';
import { riverX } from './terrain.js'; import { BRIDGE } from '../shared/structures.js';
const pick = (a, r = Math.random) => a[Math.floor(r() * a.length)], hyp = Math.hypot;
export const NPCS = [ // look: which character design; home: house number or place
  { name: 'Barb', look: 'boss', at: 'depot', job: 'pad' }, { name: 'Otto', look: 'logger', at: 'mill', job: 'logs' }, { name: 'Fern', look: 'farmer', at: 'farm', job: 'pond' }, { name: 'Pip', look: 'keeper', at: 'shop', job: 'rocks' }, { name: 'Dot', look: 'granny', at: 'chapel', job: 'bags' },
  { name: 'Hank', look: 'grump', house: 0 }, { name: 'Mabel', look: 'granny', house: 3 }, { name: 'Gus', look: 'grump', house: 4 }, { name: 'Lulu', look: 'kid', house: 5 }, { name: 'Benny', look: 'kid', house: 6 }, { name: 'Rosa', look: 'keeper', house: 8 }, { name: 'Walt', look: 'farmer', house: 9 }, { name: 'Ivy', look: 'lady', house: 11 }, { name: 'Moe', look: 'lady', house: 13 },
];
const SAY = {
  dodge: ['Whoa!', 'Watch it!', 'Mind my toes!', 'Easy, driver!'], ouch: ['Ow, my everything!', 'I felt that.', 'Oof!', 'That was my good hip!'], up: ['I am fine. Probably.', 'Still in one piece.', 'Who parked that there?'],
  chat: ['Nice machine, that.', 'River looks low today.', 'My gran could dig faster.', 'Is that mud on your hat?', 'Lovely day for a hole.', 'I heard they call it a bucket.', 'Smells like diesel. Delicious.'],
  storm: ['To the hill, everyone!', 'Here comes the water!', 'Grab the biscuits and run!', 'Up the hill, quick!'], wet: ['My socks!', 'It is in my boots!', 'Help, I float!'], horn: ['Alright, alright!', 'I heard you!', 'HONK yourself!'], safe: ['You did it!', 'Dry socks for all!', 'Best crew in the valley!'], bad: ['My poor carpet...', 'Well. That was wet.', 'We will need a mop.'],
};
export class Town {
  constructor(world, say) {
    this.w = world; this.say = say; const T = world.T, t = T.town; this.places = {};
    const road = z => ({ x: t.x + 1.5, z }), gate = 384.5, P = (k, x, z, via, zr) => { this.places[k] = { x, z, via, zr }; };
    T.houses.forEach((h, i) => P('h' + i, h.x + Math.sin(h.yaw) * 6.4, h.z + Math.cos(h.yaw) * 6.4 + 1.2, [], h.z + 1.2));
    const E = { x: t.x + 23.5, z: gate }; P('square', t.x + 28.5, 382, [E], gate); P('shop', t.x + 30.5, 373, [E], gate); P('chapel', t.x + 29, 397, [E], gate); P('refuge', T.refuge.x - 2, T.refuge.z, [E, { x: t.x + 34, z: 386 }], gate); P('gate', t.x + 2, 347, [], 347);
    const b = T.structs.find(s => s.type === 'bridge'); P('bridge', b.x + Math.cos(b.yaw) * (BRIDGE.reach + 4), b.z - Math.sin(b.yaw) * (BRIDGE.reach + 4) + 4, [], 345); this.road = road;
    P('depot', T.depot.x - 11, T.depot.z + 9, null); P('mill', T.mill.x + 6, T.mill.z + 4, null); P('farm', T.farm.x + 9, T.farm.z + 6, null);
    NPCS.forEach((n, i) => { const k = n.at || 'h' + n.house, a = this.places[k], p = world.addPerson(100 + i, n.name, a.x, a.z); Object.assign(p, { npc: n, home: k, at: k, path: [], wait: 2 + Math.random() * 14, mood: 0, local: !a.via, stuck: 0, scare: 0, quiet: 0 }); world.npcs.push(p); });
  }
  talk(p, list, gap = 5) { if (this.w.time < p.quiet) return; p.quiet = this.w.time + gap; this.say(p, Array.isArray(list) ? pick(list) : list); }
  send(p, k, run = false) { const a = this.places[p.at] || this.places[p.home], b = this.places[k]; if (!a?.via || !b?.via) return; p.path = [...[...a.via].reverse(), this.road(a.zr), this.road(b.zr), ...b.via, { x: b.x + (Math.random() - 0.5) * 3, z: b.z + (Math.random() - 0.5) * 3 }]; p.at = k; p.run = run; p.wait = 6 + Math.random() * 22; }
  honk(x, z) { for (const p of this.w.npcs) { if (p.z) continue; const t = p.b.translation(); if (hyp(t.x - x, t.z - z) < 16 && !p.down) { p.scare = 0.8; p.in.jump = true; p.hop = 0.12; if (Math.random() < 0.6) this.talk(p, SAY.horn); } } }
  storm(on, dry = 0, all = 14) { for (const p of this.w.npcs) if (!p.local && !p.z) { if (on) { this.send(p, 'refuge', true); if (Math.random() < 0.4) this.talk(p, SAY.storm); } else { p.wait = 4 + Math.random() * 12; p.cheer = dry >= all - 3 ? 7 : 0; if (Math.random() < 0.6) this.talk(p, dry >= all - 3 ? SAY.safe : SAY.bad); } } this.away = on; }
  blocked(p, t, x, z) { for (const y of [-0.45, 0.3]) for (const s of [-0.28, 0.28]) { const h = this.w.P.castRay(new RAPIER.Ray({ x: t.x + z * s, y: t.y + y, z: t.z - x * s }, { x, y: 0, z }), 1, true, undefined, undefined, undefined, p.b); if (h && t.y + y > this.w.T.heightAt(t.x + z * s + x * h.timeOfImpact, t.z - x * s + z * h.timeOfImpact) + 0.12) return true; } return false; }
  step() { // 10 times a second; the bodies themselves move at full rate
    const w = this.w, dt = 0.1;
    for (const p of w.npcs) {
      const t = p.b.translation(), i = p.in; p.hop = Math.max(0, (p.hop || 0) - dt); if (!p.hop) i.jump = false; p.cheer = Math.max(0, (p.cheer || 0) - dt);
      if (p.z) continue; if (p.down > 0) { i.mx = i.mz = 0; if (!p.wasDown) { p.wasDown = true; p.quiet = 0; this.talk(p, SAY.ouch, 2); } continue; } if (p.wasDown) { p.wasDown = false; this.talk(p, SAY.up, 6); }
      if (w.W.depthAt(t.x, t.z) > 0.5) this.talk(p, SAY.wet, 9);
      if (this.guard && !p.local) { const g = this.guard(p); p.stuck = 0; p.path = []; p.at = p.home; p.wait = 3; if (g.go) { const m = hyp(t.x - (p.lx ?? t.x), t.z - (p.lz ?? t.z)); p.jam = m < 0.08 ? (p.jam || 0) + dt : 0; i.yaw = Math.atan2(g.x, g.z); if (p.jam > 0.5) { i.jump = true; p.hop = 0.1; i.yaw += Math.sin(w.time * 0.9 + p.id) * 1.6; } } i.mx = 0; i.mz = g.go ? 1 : 0; i.run = !!g.run; p.lx = t.x; p.lz = t.z; continue; }
      let gx = 0, gz = 0, go = false, near = null, nd = 1e9; for (const q of w.players.values()) { if (q.veh) continue; const a = q.b.translation(), d = hyp(a.x - t.x, a.z - t.z); if (d < nd) { nd = d; near = a; } }
      for (const v of w.vehicles) { const s = Math.abs(v.spd || 0), a = v.b.translation(), dx = t.x - a.x, dz = t.z - a.z, d = hyp(dx, dz); if (s < 0.6 || d > 5 + s * 1.4) continue; const u = v.b.linvel(), l = hyp(u.x, u.z) || 1, along = (dx * u.x + dz * u.z) / l; if (along < -1) continue; const c = (dx * u.z - dz * u.x) / l; if (Math.abs(c) > 3.4) continue; const sd = c >= 0 ? 1 : -1; gx = u.z / l * sd; gz = -u.x / l * sd; go = true; i.run = true; p.scare = 0.6; this.talk(p, SAY.dodge, 7); break; }
      if (!go && p.scare > 0) p.scare -= dt;
      if (!go && p.path.length) {
        const g = p.path[0], d = hyp(g.x - t.x, g.z - t.z); if (d < (p.path.length > 1 ? 1.8 : 0.9)) { p.path.shift(); p.stuck = p.sideT = p.sideN = 0; } else { gx = (g.x - t.x) / d; gz = (g.z - t.z) / d; go = true; i.run = !!p.run; }
        const m = hyp(t.x - (p.lx ?? t.x), t.z - (p.lz ?? t.z)); p.stuck = m < 0.06 ? p.stuck + dt : Math.max(0, p.stuck - dt); if (p.stuck > 0.5 || p.sideT > 0) { // blocked by a thing: walk along it, further each time, first one way, then the other. Blocked by a slope: keep climbing
          const wall = this.blocked(p, t, gx, gz); if (p.sideT > 0) { p.sideT -= dt; if (!wall) p.sideT = Math.min(p.sideT, 0.35); } else if (wall) { p.side = -(p.side || (Math.random() < 0.5 ? 1 : -1)); p.sideT = p.sideN = Math.min(9, (p.sideN || 1.2) * 1.6); p.stuck = 0; } else { i.jump = Math.random() < 0.3; p.hop = 0.1; if (p.stuck > 3) [gx, gz] = [gx + gz * Math.sin(w.time), gz - gx * Math.sin(w.time)]; }
          if (p.sideT > 0) { const f = p.sideN > 4 && p.sideT > p.sideN * 0.75 ? -1.2 : 0.15; [gx, gz] = [gx * f + gz * p.side, gz * f - gx * p.side]; } }
        if (p.stuck > 9 && p.path.length > 1) { p.path.shift(); p.stuck = 0; }
      } else if (!go) {
        p.stuck = 0; p.wait -= dt; if (near && nd < 4) { i.yaw = Math.atan2(near.x - t.x, near.z - t.z); p.yaw += Math.atan2(Math.sin(i.yaw - p.yaw), Math.cos(i.yaw - p.yaw)) * 0.3; if (!p.met && !p.npc.job) { p.met = true; this.talk(p, SAY.chat, 8); } p.wait = Math.max(p.wait, 1); } else if (nd > 12) p.met = false;
        if (p.wait <= 0 && !this.away) { if (p.local || p.npc.job) { const h = this.places[p.home], a = Math.random() * 6.28; p.path = [{ x: h.x + Math.sin(a) * 2.4, z: h.z + Math.cos(a) * 2.4 }]; p.run = false; p.wait = 8 + Math.random() * 16; if (p.at === 'refuge') this.send(p, p.home); } else this.send(p, Math.random() < 0.35 && p.at !== p.home ? p.home : pick(['square', 'shop', 'chapel', 'gate', 'bridge', 'h' + Math.floor(Math.random() * 14)])); }
      }
      if (go) i.yaw = Math.atan2(gx, gz); i.mz = go ? 1 : 0; p.lx = t.x; p.lz = t.z;
    }
  }
}
