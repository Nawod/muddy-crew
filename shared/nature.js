// What trees and rocks are made of. Shared, so both sides agree on size, strength and colour.
// geo: 0 needles, 1 leaves. H: height at scale 1. r: trunk radius range. hard: work to cut it. dens: kg/m3. root: how well it holds on.
export const SPECIES = [
  { name: 'Pine', geo: 0, H: 12, r: [0.14, 0.27], s: [0.7, 1.05], top: 0.16, hard: 0.75, dens: 520, root: 0.8, wide: 0.8, bark: [1.5, 1.05, 0.8], leaf: [0.92, 1.05, 0.8], bare: 4.2 },
  { name: 'Spruce', geo: 0, H: 12, r: [0.18, 0.42], s: [0.75, 1.4], top: 0.13, hard: 1, dens: 480, root: 0.9, wide: 1, bark: [1, 1, 1], leaf: [1, 1, 1], bare: 2 },
  { name: 'Birch', geo: 1, H: 7.5, r: [0.1, 0.19], s: [0.8, 1.2], top: 0.2, hard: 1.15, dens: 650, root: 0.9, wide: 0.72, bark: [3.1, 3.2, 3.3], leaf: [1.12, 1.12, 0.75], bare: 2.9 },
  { name: 'Oak', geo: 1, H: 7.5, r: [0.27, 0.52], s: [1, 1.5], top: 0.26, hard: 1.7, dens: 760, root: 1.2, wide: 1.12, bark: [0.85, 0.82, 0.78], leaf: [0.82, 0.92, 0.78], bare: 2.9 },
];
export const ROCKS = [
  { name: 'Sandstone', hard: 0.55, dens: 2200, tint: [1.12, 0.9, 0.66] }, { name: 'Limestone', hard: 1, dens: 2500, tint: [0.98, 0.98, 0.94] }, { name: 'Granite', hard: 1.9, dens: 2700, tint: [0.66, 0.68, 0.74] },
];
export const CUT_AT = 0.55; // people cut a standing tree this high above the ground
const lerp = (a, b, t) => a + (b - a) * t;
export const radiusAt = (kind, r, H, y) => r * lerp(1, SPECIES[kind].top, Math.min(1, Math.max(0, y / H)));
export const woodNeed = (kind, r) => SPECIES[kind].hard * (r / 0.24) ** 1.7; // 1 = a middling spruce: 8 axe blows
export const rockNeed = (type, r) => 4 * ROCKS[type].hard * (r / 0.5) ** 1.6; // in blows of a sledgehammer
export const rootHold = (kind, r) => 1.6e6 * SPECIES[kind].root * (2 * r) ** 3; // bending moment that tears the roots out, N m
export const trunkHold = (r, cut) => 3.1e7 * r ** 3 * Math.max(0, 1 - cut) ** 2.2; // and the one that snaps what is left of the trunk
