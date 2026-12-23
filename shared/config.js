export const N = 1024;            // cells per side
export const DX = 0.5;            // metres per cell
export const SIZE = N * DX;
export const TILE = 32;           // cells per tile side
export const NT = N / TILE;
export const H_SCALE = 400;       // height quantisation (2.5 mm)
export const L_SCALE = 50;        // loose soil quantisation (2 cm)
export const WATER_MAX = 12;      // depth range for the 8-bit water code
export const encDepth = d => d < 0.015 ? 0 : Math.max(1, Math.min(255, Math.round(Math.sqrt(d / WATER_MAX) * 255)));
export const decDepth = q => (q / 255) ** 2 * WATER_MAX;
export const COARSE = 8;            // overview map: one sample every 8 cells (4 m)
export const MSG = { INIT: 1, TERRAIN: 2, WATER: 3, SAVE: 4 };
