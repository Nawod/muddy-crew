import test from 'node:test'; import assert from 'node:assert/strict'; import { Room } from '../server/room.js';
test('a storm rises, peaks, falls, scores the houses and leaves the world as it was', () => {
  const r = new Room('T'), seen = []; r.cast = o => o.t && seen.push(o); let peak = 0; const h = r.w.T.h[500000];
  try { r.startStorm(); r.w.floodedHouses = () => r.job.wet.map((_, i) => i === 3 && r.job.t > 200 ? 1 : 0); for (let i = 0; i < 401 * 60 + 60; i++) { r.frame++; r.runJob(1 / 60); peak = Math.max(peak, r.job.q); }
    const e = seen.find(o => o.t === 'result'); assert.deepEqual([e.dry, e.total, r.job.phase, r.job.level], [13, 14, 'free', 2]); assert.equal(Math.round(peak), 80); assert.equal(r.job.q, 10); assert.equal(r.w.T.h[500000], h); } finally { r.close(); }
});
