// Experience, levels and badges. Kept in this browser; they only change how you look, never what you can do.
import { HATS, HAT_LEVEL } from '../shared/look.js';
let d = {}; try { d = JSON.parse(localStorage.mcXp || '{}'); } catch { d = {}; } d = { xp: 0, b: {}, ...d }; const save = () => { localStorage.mcXp = JSON.stringify(d); };
const need = l => Math.round(90 * (l - 1) ** 1.55), TITLES = ['Puddle jumper', 'Shovel hand', 'Mud mover', 'Digger driver', 'Bank builder', 'River boss', 'Flood fighter', 'Dam legend'];
export const level = () => { let l = 1; while (d.xp >= need(l + 1)) l++; return l; }, title = () => TITLES[Math.min(TITLES.length - 1, (level() - 1) >> 1)], frac = () => { const l = level(); return (d.xp - need(l)) / (need(l + 1) - need(l)); }, hasHat = h => level() >= HAT_LEVEL[h];
export const BADGES = { tree: ['Timber', 'Fell a tree'], boom: ['Big boom', 'Set off a blasting charge'], ride: ['Side step', 'Ride along on a machine'], dirt: ['Earth mover', 'Move 100 m³ of dirt'], rock: ['Rock star', 'Break 20 rocks'], job: ['Good neighbour', 'Finish a job for the town'], dry: ['Dry socks', 'Keep every house dry in a storm'], flop: ['Ouch', 'Get knocked over 10 times'], fleet: ['Try everything', 'Drive all eight machines'], cure: ['Field medic', 'Cure somebody who was bitten'], zed: ['Night watch', 'Put down 25 zombies in one game'], dawn: ['Sunrise', 'Hold the town for all the nights'], crew: ['Full crew', 'Play with four or more people'] };
let onUp = () => {}; export const listen = f => { onUp = f; };
export function xp(n) { if (!(n > 0)) return; const a = level(); d.xp += n; save(); const b = level(); if (b > a) { const h = HATS.filter((_, i) => HAT_LEVEL[i] > a && HAT_LEVEL[i] <= b); onUp(`Level ${b}: ${title()}${h.length ? `. New hat: ${h.join(', ').toLowerCase()}` : ''}`); } }
export function badge(k) { if (d.b[k]) return; d.b[k] = 1; save(); onUp(`Badge: ${BADGES[k][0]}. ${BADGES[k][1]}.`); xp(30); }
export const got = k => !!d.b[k];
let last = null, total = { dirt: 0, rocks: 0, falls: 0 }; const drove = new Set();
export function board(r) { // my line of the crew board, once a second
  if (last) { const x = { dirt: r.dirt - last.dirt, trees: r.trees - last.trees, rocks: r.rocks - last.rocks, kills: (r.kills || 0) - (last.kills || 0), falls: r.falls - last.falls }; if (x.dirt >= 0) { xp(x.dirt * 3 + x.trees * 12 + x.rocks * 8 + Math.max(0, x.kills) * 3); if (x.trees > 0) badge('tree'); for (const k in total) total[k] += Math.max(0, x[k]); } } last = r; if (r.dirt >= 100) badge('dirt'); if (r.rocks >= 20) badge('rock'); if (r.falls >= 10) badge('flop'); if (r.kills >= 25) badge('zed');
}
export function drive(type) { drove.add(type); if (drove.size >= 8) badge('fleet'); }
