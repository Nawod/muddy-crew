// Small paid-in-sandbags jobs from the townspeople. Progress is measured from the world itself, so any method counts.
import { N, DX } from '../shared/config.js'; import { riverX } from './terrain.js';
export class Jobs {
  constructor(world) {
    const T = world.T, d = T.depot, f = T.farm, m = T.mill, ch = T.structs.find(s => s.type === 'chapel'); this.w = world; this.done = 0;
    this.all = {
      pad: { who: 'Barb', title: 'Raise the loading pad', ask: 'Trucks sink over there. Pile 12 m³ of dirt on my marked spot, would you?', thanks: 'Now that is a proper pile.', x: d.x - 16, z: d.z + 25, r: 6, need: 12, unit: 'm³', kind: 'fill' },
      logs: { who: 'Otto', title: 'Logs for the sawmill', ask: 'No logs, no planks. Bring 4 logs to the yard beside the mill.', thanks: 'Smell that? Fresh planks by Tuesday.', x: m.x + 9, z: m.z - 8, r: 7, need: 4, unit: 'logs', kind: 'log' },
      pond: { who: 'Fern', title: 'Dig a duck pond', ask: 'The ducks are fed up. Dig 25 m³ out of the marked patch.', thanks: 'The ducks say thank you. Loudly.', x: f.x - 6, z: f.z + 28, r: 7, need: 25, unit: 'm³', kind: 'dig' },
      rocks: { who: 'Pip', title: 'Clear the rockfall', ask: 'Rocks came down on the town road. No deliveries until they are gone!', thanks: 'The biscuits can get through!', x: d.x + 1, z: 338, r: 5, need: 6, unit: 'rocks', kind: 'clear' },
      bags: { who: 'Dot', title: 'Protect the chapel', ask: 'I do not trust that river. Put 10 sandbags by the chapel door, dear.', thanks: 'Bless your muddy boots.', x: ch.x - 9.5, z: ch.z, r: 5, need: 10, unit: 'sandbags', kind: 'bag' },
    };
    for (const [k, j] of Object.entries(this.all)) Object.assign(j, { id: k, on: false, got: 0, y: T.heightAt(j.x, j.z) });
  }
  cells(j, fn) { this.w.T.each(j.x, j.z, j.r, fn); }
  start(id) { const j = this.all[id]; if (!j || j.on || j.over) return null; j.on = true; if (j.kind === 'fill' || j.kind === 'dig') { j.h0 = new Map(); this.cells(j, i => j.h0.set(i, this.w.T.h[i])); } this.measure(j); return j; }
  measure(j) {
    const w = this.w, inside = o => { const t = o.b.translation(); return Math.hypot(t.x - j.x, t.z - j.z) < j.r + 0.5; };
    if (j.h0) { let s = 0; for (const [i, h] of j.h0) s += w.T.h[i] - h; j.got = Math.max(0, s * DX * DX * (j.kind === 'dig' ? -1 : 1)); }
    else if (j.kind === 'log') j.got = w.bodies.filter(o => o.kind === 'log' && !w.vehicles.some(v => v.grab === o) && inside(o)).length;
    else if (j.kind === 'bag') j.got = w.bodies.filter(o => o.type === 'bag' && !o.held && inside(o)).length;
    else j.got = j.need - Math.min(j.need, w.bodies.filter(o => o.kind === 'rock' && inside(o)).length);
  }
  step(onDone) { for (const j of Object.values(this.all)) if (j.on) { this.measure(j); if (j.got >= j.need) { j.on = false; j.over = true; this.done++; this.reward(); onDone(j); } } }
  reward() { const w = this.w, d = w.T.depot; for (let i = 0; i < 12; i++) { const o = w.addProp('bag', d.x - 8 + (i % 4) * 0.75, d.z + 13 + (this.done % 3), 0, 0.3 + (i / 4 | 0) * 0.28); w.events.push({ e: 'body', body: w.describe(o) }); } }
  save() { return Object.values(this.all).map(j => ({ id: j.id, on: j.on, over: !!j.over, ...(j.h0 ? { h: [...j.h0.values()].map(v => Math.round(v * 1000) / 1000) } : null) })); }
  load(list) { for (const s of Array.isArray(list) ? list.slice(0, 20) : []) { const j = Object.hasOwn(this.all, s?.id) && this.all[s.id]; if (!j) continue; j.over = !!s.over; j.on = !!s.on && !j.over; if (j.over) this.done++; if (j.on && (j.kind === 'fill' || j.kind === 'dig')) { j.h0 = new Map(); let n = 0; this.cells(j, i => { const v = +s.h?.[n++]; j.h0.set(i, Number.isFinite(v) ? v : this.w.T.h[i]); }); } if (j.on) this.measure(j); } }
  list() { return Object.values(this.all).filter(j => j.on).map(j => [j.id, Math.round(j.got * 10) / 10]); }
}
