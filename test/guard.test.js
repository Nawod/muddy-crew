import test from 'node:test'; import assert from 'node:assert/strict'; import { Room } from '../server/room.js'; import { yard, put } from './yard.js'; import { T_ } from '../shared/tools.js';
const sock = () => { const h = {}, c = { sent: [], closed: false, bufferedAmount: 0, on(k, f) { h[k] = f; }, send(d) { if (typeof d === 'string') c.sent.push(JSON.parse(d)); }, close() { c.closed = true; h.close?.(); } }; return c; };
test('one fault is survived, a broken game closes itself, and the server lives on', () => {
  const r = new Room('TESTS'); clearInterval(r.timer); const s = sock(), quiet = console.error; console.error = () => {}; r.join(s, 'Ann', null, 'a'); r.start(); const step = r.w.step; let bad = 1;
  try { r.w.step = function () { if (bad-- > 0) throw new Error('slip'); return step.call(this); }; for (let i = 0; i < 6; i++) { r.last -= 40; r.guard(); } assert.ok(!r.broken); assert.ok(!s.closed);
    r.w.step = () => { throw new Error('broken world'); }; for (let i = 0; i < 40 && !r.broken; i++) { r.last -= 40; r.guard(); } assert.ok(r.broken); assert.ok(s.closed); assert.ok(s.sent.some(m => m.t === 'full')); assert.equal(r.clients.size, 0); } finally { console.error = quiet; r.close(); } });
test('a rope tied to something that is then destroyed lets go', () => {
  const { w, D, p, run } = yard(); put(w, p, D.x, D.z); const o = w.addProp('crate', D.x, D.z + 1.3); run(0.4); p.tool = T_.chain; w.hook(p); assert.equal(p.hook?.a.o, o); w.removeBody(o); assert.equal(p.hook, null); w.hook(p); run(0.1); });
