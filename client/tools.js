// Hand tools: small models, how each one is held, and the pictures for the tool belt.
import * as THREE from 'three'; import { Kit } from './models.js';
const M = { // origin at the grip, +Z along the handle or barrel
  axe(k) { k.cyl('wood', 0.02, 0.85, 0, 0, 0.36, 'z', 0.024, 10).prism('steel', [[0.68, -0.04], [0.8, -0.04], [0.85, 0.2], [0.62, 0.2]], 0.035, 0, 0, 0, 0.01).box('red', 0.045, 0.1, 0.13, 0, 0.0, 0.74); },
  pick(k) { k.cyl('wood', 0.021, 0.9, 0, 0, 0.38, 'z', 0.025, 10).prism('steel', [[0.76, -0.4], [0.84, -0.16], [0.86, 0], [0.84, 0.16], [0.74, 0.4], [0.77, 0.14], [0.78, 0], [0.77, -0.14]], 0.045, 0, 0, 0, 0.008); },
  sledge(k) { k.cyl('orange', 0.022, 0.9, 0, 0, 0.36, 'z', 0.024, 10).box('steel', 0.13, 0.3, 0.13, 0, 0, 0.82, 0, 0, 0, 0.02); },
  knife(k) { k.box('dark', 0.035, 0.045, 0.14, 0, 0, 0, 0, 0, 0, 0.012).box('orange', 0.045, 0.06, 0.02, 0, 0, 0.075).prism('chrome', [[0.08, -0.024], [0.27, -0.01], [0.33, 0.026], [0.08, 0.026]], 0.008, 0, 0, 0, 0.002); },
  breaker(k) { k.cyl('yellow', 0.075, 0.42, 0, 0, 0, 'y').cyl('dark', 0.09, 0.09, 0, 0.23, 0, 'y').box('dark', 0.52, 0.045, 0.045, 0, 0.29, 0).cyl('dark', 0.05, 0.12, 0, -0.25, 0, 'y').cyl('steel', 0.022, 0.42, 0, -0.48, 0, 'y', 0.03, 8).box('orange', 0.1, 0.18, 0.05, 0, 0, 0.075); for (const s of [-1, 1]) k.cyl('rubber', 0.032, 0.14, s * 0.2, 0.29, 0, 'x'); },
  rammer(k) { k.box('yellow', 0.24, 0.26, 0.26, 0, 0.05, 0).cyl('dark', 0.085, 0.32, 0, -0.22, 0, 'y', 0.1).box('steel', 0.3, 0.05, 0.36, 0, -0.45, 0.02).cyl('red', 0.09, 0.2, 0, 0.18, 0.14, 'x').tube('dark', [[-0.2, 0.05, -0.12], [-0.22, 0.32, -0.22], [0.22, 0.32, -0.22], [0.2, 0.05, -0.12]], 0.02); },
  crosscut(k) { k.box('chrome', 0.008, 0.13, 1.25, 0, 0.02, 0.68, 0, 0, 0, 0.002); for (let i = 0; i < 26; i++) k.prism('steel', [[0, -0.045], [0.04, -0.045], [0.02, -0.075]], 0.008, 0, 0, 0.08 + i * 0.046, 0.001); for (const z of [0.02, 1.34]) k.cyl('wood', 0.02, 0.26, 0, 0.09, z, 'y', 0.02, 10); },
  bar(k) { k.cyl('dark', 0.017, 1.3, 0, 0, 0.45, 'z', 0.017, 8).prism('steel', [[1.08, -0.02], [1.2, 0.01], [1.26, 0.07], [1.24, 0.08], [1.17, 0.035], [1.08, 0.02]], 0.045, 0, 0, 0, 0.003); },
  nails(k) { k.cyl('wood', 0.017, 0.34, 0, 0, 0.13, 'z', 0.02, 10).cyl('steel', 0.026, 0.13, 0, 0, 0.31, 'y', 0.026, 12).prism('steel', [[0.295, 0.06], [0.325, 0.06], [0.34, 0.13], [0.33, 0.135]], 0.03, 0, 0, 0, 0.004).cyl('orange', 0.022, 0.12, 0, 0, 0.0, 'z', 0.022, 10); },
  cement(k) { k.cyl('wood', 0.018, 0.12, 0, 0.05, 0, 'z', 0.016, 10).cyl('steel', 0.007, 0.09, 0, 0.03, 0.09, 'z', 0.007, 6); k.put('chrome', new THREE.CylinderGeometry(0.115, 0.115, 0.006, 3).scale(0.75, 1, 1.25), 0, 0, 0.23).box('grey', 0.09, 0.02, 0.11, 0, 0.012, 0.22, 0, 0, 0, 0.01); },
  rope(k) { for (let n = 0; n < 5; n++) k.tube('rope', Array.from({ length: 17 }, (_, i) => { const a = i / 16 * 6.283, r = 0.17 + (n % 2) * 0.02; return [Math.cos(a) * r, Math.sin(a) * r * 1.25, (n - 2) * 0.026 + Math.sin(a * 2 + n) * 0.01]; }), 0.016); },
  chain(k) { for (let n = 0; n < 3; n++) for (let i = 0; i < 15; i++) { const a = i / 15 * 6.283 + n * 0.2, r = 0.16; k.put('steel', new THREE.TorusGeometry(0.03, 0.009, 5, 9).scale(1, 1.5, 1), Math.cos(a) * r, Math.sin(a) * r * 1.25, (n - 1) * 0.05, 0, (i % 2) * 1.57, a); } },
  charge(k) { for (const x of [-0.055, 0.055]) for (const y of [-0.045, 0.045]) k.cyl('red', 0.05, 0.36, x, y, 0, 'z', 0.05, 12); k.box('dark', 0.24, 0.21, 0.05, 0, 0, 0.08).box('dark', 0.24, 0.21, 0.05, 0, 0, -0.08).box('yellow', 0.12, 0.06, 0.14, 0, 0.12, 0).cyl('beacon', 0.02, 0.05, 0.03, 0.17, 0, 'y'); },
};
const cache = {}; export const toolModel = id => { if (!M[id]) return null; const g = cache[id] ||= (() => { const k = new Kit(); M[id](k); return k.done(); })(); return g.clone(); };
const I = { // 24 px outline pictures
  hands: 'M7 12V6.5a1.5 1.5 0 0 1 3 0V11m0-1V4.5a1.5 1.5 0 0 1 3 0V11m0-1V5.5a1.5 1.5 0 0 1 3 0V12m0-2a1.5 1.5 0 0 1 3 0v4a7 7 0 0 1-7 7c-3 0-4.500-1.500-6-4l-2.500-4a1.500 1.500 0 0 1 2.500-1.600L7 13',
  shovel: 'M4 4l3-1 1 1-1 3zM7 7l7 7M13 13l3-1 5 6-1 3-3 0-5-5z', chainsaw: 'M3 9h8v8H3zM11 11h9a2 2 0 0 1 0 4h-9M5 9V6h5v3', axe: 'M5 21L15 8M11 4l3-1 7 6-4 4c-1-3-3-5-6-6z', knife: 'M3 21l5-5M7 13l3 3L21 4C15 5 10 9 7 13z', pick: 'M5 21L14 9M6 5c6-3 12 0 14 9-3-5-7-8-14-9z',
  sledge: 'M4 21l9-11M10 5l4-3 7 6-4 4z', breaker: 'M6 4h12M9 4v9h6V4M12 13v8M10 13h4', rammer: 'M7 3h10v3M8 8h8v6H8zM12 14v3M6 17h12v3H6z', crosscut: 'M2 9h20v4l-2 2-2-2-2 2-2-2-2 2-2-2-2 2-2-2-2 2-2-2zM4 9V5M20 9V5', bar: 'M4 21L17 7c1-2 3-3 4-2M17 7l-2-1',
  sack: 'M7 4h10l-1.500 3c3 2 4.500 5 4.500 8 0 4-3 6-8 6s-8-2-8-6c0-3 1.500-6 4.500-8zM8.500 7h7', nails: 'M4 20L13 9M9 5h8l3 3-2 2-4-2-2 2-3-3zM18 14v7M16.500 14h3', cement: 'M3 21l4-4M7 13l4 4M9 15L20 4l1 9-8 4z',
  rope: 'M12 5a7 6 0 1 0 .1 0M12 8a4 3 0 1 0 .1 0M18 14l3 7', chain: 'M4 8a3 3 0 0 1 6 0v3a3 3 0 0 1-6 0zM14 13a3 3 0 0 1 6 0v3a3 3 0 0 1-6 0zM8 10l8 4', charge: 'M6 9h4v11H6zM10 9h4v11h-4zM14 9h4v11h-4zM12 9c0-4 3-5 5-5M19 3l1 1',
};
export const icon = id => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${I[id]}"/></svg>`;
