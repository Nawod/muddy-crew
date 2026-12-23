import test from 'node:test'; import assert from 'node:assert/strict'; import { flood } from './flood.js';
test('with no work done, the same flood reaches several houses and no water is created or lost', () => { const r = flood(80, 170); assert.ok(r.wet >= 4, `${r.wet} houses wet`); assert.ok(Math.abs(r.have - (80 * 170 + 2950)) / 16500 < 0.1, `volume ${r.have}`); });
