import { workerData } from 'node:worker_threads';
import { Terrain } from './terrain.js'; import { Water } from './water.js'; import { views, WATER_HZ, CTRL } from './shared.js';
const v = views(workerData), W = new Water(new Terrain(v), v), dt = 1 / WATER_HZ; let next = performance.now();
(function loop() {
  if (v.ctrl[CTRL.stop]) process.exit(0);
  const a = performance.now(); W.step(dt); const b = performance.now(); v.ctrl[CTRL.ms] += (b - a - v.ctrl[CTRL.ms]) * 0.05;
  next = Math.max(next + dt * 1000, b - 200); setTimeout(loop, Math.max(0, next - b));
})();
