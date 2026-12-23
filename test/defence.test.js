// The promise of the game: earthworks change what the flood does. Peak flow of storm 1 for about 3 minutes.
import test from 'node:test'; import assert from 'node:assert/strict'; import { flood } from './flood.js'; import { riverX } from '../server/terrain.js';
const T0 = (T, x, z) => (T.orig ||= T.h.slice(), T.heightAt(x, z, T.orig));
test('an earth bank beside the river, tied into the hill upstream, keeps the town dry in a flood that otherwise wets it', () => {
  const r = flood(80, 170, T => { const line = []; for (let z = 300; z < 490; z += 0.5) line.push([riverX(z) + 11, z]); for (let u = 11; u < 110; u += 0.5) line.push([riverX(300) + u, 300]); for (const [x, z] of line) { const y = T0(T, x, z); T.each(x, z, 3.5, (i, d) => { const want = y + 2.6 - d * 0.55; if (T.h[i] < want) T.h[i] = want; }); } });
  assert.ok(r.wet <= 1, `${r.wet} houses wet`);
});
