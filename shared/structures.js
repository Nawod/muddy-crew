// Fixed buildings. boxes: collision [x, y, z, half x, half y, half z, tilt about z]. r = keep-clear radius for trees.
const D = 1.25, RAMP = 9, TILT = Math.atan2(D, RAMP), RL = Math.hypot(D, RAMP) / 2;
export const BRIDGE = { half: 10, ramp: RAMP, rise: D, tilt: TILT, ramphalf: RL, w: 2.7, reach: 10 + RAMP };
const rail = s => [[0, D + 0.5, s * 2.75, 10, 0.5, 0.08], [10 + RAMP / 2, D / 2 + 0.45, s * 2.75, RL, 0.45, 0.08, -TILT], [-10 - RAMP / 2, D / 2 + 0.45, s * 2.75, RL, 0.45, 0.08, TILT]];
const posts = (x, z, h, r) => [-1, 1].flatMap(a => [-1, 1].map(b => [a * x, h / 2, b * z, r, h / 2, r]));
export const STRUCT = {
  bridge: { r: 22, boxes: [[0, D - 0.18, 0, 10, 0.18, 2.7], [10 + RAMP / 2, D / 2 - 0.18, 0, RL, 0.18, 2.7, -TILT], [-10 - RAMP / 2, D / 2 - 0.18, 0, RL, 0.18, 2.7, TILT], ...rail(1), ...rail(-1)] },
  chapel: { r: 13, boxes: [[0, 2.6, -1.5, 3.4, 2.6, 6], [0, 5, 5.4, 1.7, 5, 1.7]] },
  shop: { r: 11, boxes: [[0, 2.1, 0, 5.2, 2.1, 3.8]] },
  barn: { r: 13, boxes: [[0, 3, 0, 5, 3, 7]] },
  silo: { r: 5, boxes: [[0, 4.5, 0, 1.7, 4.5, 1.7]] },
  sawmill: { r: 13, boxes: [...posts(5.6, 3.6, 4, 0.16), [0, 4.6, 0, 6.2, 0.2, 4.3], [0, 0.45, 0, 3.6, 0.45, 0.55]] },
  office: { r: 6, boxes: [[0, 1.35, 0, 3, 1.35, 1.25]] },
  tank: { r: 5, boxes: [[0, 1.3, 0, 2, 0.8, 0.75], [-1.3, 0.3, 0, 0.12, 0.35, 0.7], [1.3, 0.3, 0, 0.12, 0.35, 0.7]] },
  watertower: { r: 7, boxes: [...posts(1.6, 1.6, 7, 0.14), [0, 8.7, 0, 2.2, 1.7, 2.2]] },
  pole: { r: 2, boxes: [[0, 4, 0, 0.14, 4, 0.14]] },
  lamp: { r: 2, boxes: [[0, 2.2, 0, 0.08, 2.2, 0.08]] },
  sign: { r: 3, boxes: [[0, 0.8, 0, 0.08, 0.8, 0.08]] },
  well: { r: 4, boxes: [[0, 0.5, 0, 0.9, 0.5, 0.9]] },
  tent: { r: 4, boxes: [[0, 0.6, 0, 1.2, 0.6, 1.5]] },
  campfire: { r: 3, boxes: [] },
};
