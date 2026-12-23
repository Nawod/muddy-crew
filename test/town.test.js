import test from 'node:test'; import assert from 'node:assert/strict'; import { Room } from '../server/room.js';
const DT = 1 / 60;
test('townspeople walk about, and all of them reach the hill when the storm is called', () => {
  const r = new Room('T'); try { const w = r.w, at0 = w.npcs.map(p => p.b.translation()); const run = s => { for (let i = 0; i < s * 60; i++) { r.frame++; w.step(); if (r.frame % 6 === 0) r.town.step(); } };
    run(40); const moved = w.npcs.filter((p, i) => { const t = p.b.translation(); return Math.hypot(t.x - at0[i].x, t.z - at0[i].z) > 6; }).length; console.log('moved', moved); assert.ok(moved >= 4);
    r.town.storm(true); run(60); const far = w.npcs.filter(p => !p.local && Math.hypot(p.b.translation().x - w.T.refuge.x, p.b.translation().z - w.T.refuge.z) > 12).map(p => { const t = p.b.translation(); return `${p.name}@${(t.x - w.T.town.x).toFixed(0)},${t.z.toFixed(0)} path${p.path.length}`; }); console.log('not at refuge:', far.join(' ') || 'none'); assert.deepEqual(far, []); } finally { r.close(); }
});
test('jobs count what is really there and pay out once', () => {
  const r = new Room('T'); try { const w = r.w, J = r.tasks, done = []; J.start('pad'); J.start('rocks'); J.step(j => done.push(j.id)); assert.deepEqual(done, []); const n = w.bodies.length; w.T.deposit(J.all.pad.x, J.all.pad.z, 13, 3); w.bodies.filter(b => b.fall).forEach(b => b.b.setTranslation({ x: 300, y: 60, z: 200 }, true)); J.step(j => done.push(j.id)); J.step(j => done.push(j.id)); assert.deepEqual(done.sort(), ['pad', 'rocks']); assert.equal(w.bodies.length, n + 24); } finally { r.close(); }
});
