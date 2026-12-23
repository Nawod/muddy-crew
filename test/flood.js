import { Terrain, riverX } from '../server/terrain.js'; import { Water } from '../server/water.js';
export const isFlooded = (W, p) => [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].some(([a, b]) => W.depthAt(p.x + a, p.z + b) > 0.25);
export function flood(Q, sec, prep = () => {}) {
  const T = new Terrain().generate(), W = new Water(T).prefill(); prep(T, W); W.inflow = Q; const t = performance.now(), log = [];
  for (let i = 1; i <= sec * 20; i++) { W.step(0.05); if (i % 1200 === 0) log.push(`${i / 20}s:${T.houses.filter(p => isFlooded(W, p)).length}/${W.depthAt(riverX(388), 388).toFixed(2)}m`); }
  const r = { Q, which: T.houses.map((p, i) => isFlooded(W, p) ? `${i}@z${p.z}:${W.depthAt(p.x, p.z).toFixed(2)}` : '').filter(Boolean).join(' '), wet: T.houses.filter(p => isFlooded(W, p)).length, have: W.volume() + W.out, msStep: +((performance.now() - t) / sec / 20).toFixed(1), log: log.join(' ') };
  console.log(JSON.stringify(r)); return { ...r, T, W };
}
if (process.argv[2]) flood(+process.argv[2], +process.argv[3]);
