// Player settings, kept in this browser. TIER decides how much the graphics card is asked to do.
export const TOUCH = matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0 || new URLSearchParams(location.search).has('touch');
const DEF = { q: 'auto', vol: 0.7, voice: 1, ptt: false, sens: 1, invert: false, fov: 62, shake: 1, armMouse: false, hud: 1, fps: false };
let s = {}; try { s = JSON.parse(localStorage.mcSet || '{}'); } catch { s = {}; }
export const SET = { ...DEF, ...s }; const subs = [];
export const setOpt = (k, v) => { SET[k] = v; localStorage.mcSet = JSON.stringify(SET); subs.forEach(f => f(k, v)); }, onOpt = f => subs.push(f);
export const TIER = { phone: 0, low: 1, high: 2 }[SET.q] ?? (TOUCH ? 0 : 2);
export const GFX = [
  { pr: Math.min(devicePixelRatio, 1.35), min: 0.8, slow: 21, fast: 17.6, sm: 1024, sr: 20, shadowEvery: 3, sky: 420, trees: 210 },
  { pr: 0.9, min: 0.55, slow: 21, fast: 17.2, sm: 1024, sr: 28, shadowEvery: 1, sky: 700, trees: 300 },
  { pr: Math.min(devicePixelRatio, 1.25), min: 0.6, slow: 21, fast: 17.2, sm: 2048, sr: 38, shadowEvery: 1, sky: 1150, trees: 520 },
][TIER];
export const AA = TIER !== 1, ROOMY = !(navigator.deviceMemory < 4); // edge smoothing is nearly free on phones; small phones get smaller textures
