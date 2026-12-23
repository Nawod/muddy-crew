import test from 'node:test'; import assert from 'node:assert/strict'; import { Terrain } from '../server/terrain.js';
test('digging and dumping keeps the same volume, piles slump to a natural slope', () => {
  const T = new Terrain().generate(), v0 = T.volume(), { x, z } = T.depot; let load = 0;
  T.each(x, z, 2, i => { load += T.cut(i, T.h[i] - 1.5, 9, 9); }); assert.ok(load > 15);
  T.deposit(x + 9, z, load, 1); for (let i = 0; i < 1500; i++) T.slump();
  assert.ok(Math.abs(T.volume() - v0) < 1.5, `drift ${T.volume() - v0}`);
  let steep = 0; T.each(x + 9, z, 4, i => { steep = Math.max(steep, Math.abs(T.h[i] - T.h[i + 1])); }); assert.ok(steep < 0.45, `steep ${steep}`);
});
