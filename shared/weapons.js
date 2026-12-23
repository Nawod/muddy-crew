// What the crew fights with on zombie nights. These follow the ordinary tools in the belt, in this order; the server alone
// decides what a shot hits. mag: rounds in the gun, carry: spare rounds one person can take along, pack: rounds in one box
// from the store. dmg is per bullet, spread in radians, through: how many bodies one bullet passes.
export const WEAPONS = [
  { id: 'pistol', name: 'Pistol', use: 'Fire', arm: 'gun', mag: 12, carry: 48, pack: 24, dmg: 36, rpm: 330, spread: 0.014, range: 70, reload: 1.3, push: 0.5 },
  { id: 'shotgun', name: 'Shotgun', use: 'Fire', arm: 'gun', big: 1, mag: 6, carry: 24, pack: 12, dmg: 21, n: 9, rpm: 75, spread: 0.055, range: 32, reload: 2.6, push: 0.35 },
  { id: 'smg', name: 'Submachine gun', use: 'Fire, hold for more', arm: 'gun', big: 1, auto: 1, mag: 30, carry: 120, pack: 60, dmg: 21, rpm: 760, spread: 0.026, range: 55, reload: 1.8, push: 0.25 },
  { id: 'rifle', name: 'Assault rifle', use: 'Fire, hold for more', arm: 'gun', big: 1, auto: 1, mag: 30, carry: 120, pack: 60, dmg: 38, rpm: 600, spread: 0.014, range: 130, reload: 2.1, through: 2, push: 0.4 },
  { id: 'sniper', name: 'Hunting rifle', use: 'Fire', arm: 'gun', big: 1, zoom: 26, mag: 5, carry: 25, pack: 10, dmg: 230, rpm: 48, spread: 0.002, range: 200, reload: 2.8, through: 4, push: 1.2 },
  { id: 'minigun', name: 'Minigun', use: 'Six barrels. Hold to spin up', arm: 'gun', big: 1, auto: 1, spin: 0.7, slow: 0.55, mag: 200, carry: 200, pack: 100, dmg: 27, rpm: 1800, spread: 0.034, range: 100, reload: 4.5, push: 0.25 },
  { id: 'rockets', name: 'Multi-barrel launcher', use: 'Eight rockets. Hold for a salvo', arm: 'rocket', big: 1, auto: 1, slow: 0.65, mag: 8, carry: 8, pack: 4, dmg: 420, blast: 6, rpm: 170, spread: 0.02, range: 160, reload: 5 },
  { id: 'grenade', name: 'Grenade', use: 'Throw', arm: 'throw', carry: 6, pack: 2, dmg: 300, blast: 5.5, rpm: 60 },
  { id: 'firebomb', name: 'Firebomb', use: 'Throw. Burns for ten seconds', arm: 'throw', carry: 4, pack: 2, dmg: 45, blast: 3.2, rpm: 55 },
  { id: 'mine', name: 'Land mine', use: 'Place it in their way', arm: 'mine', carry: 4, pack: 2, dmg: 340, blast: 4.5, rpm: 60 },
  { id: 'cure', name: 'Cure', use: 'Hold on somebody bitten, or on yourself', arm: 'cure', carry: 3, pack: 1 },
];
export const BIG_GUNS = 2, NIGHTS = 5, MIDNIGHT = 0.85, DUSK = 0.7; // guns on one back, nights to hold, and when the clock says so
// the undead: health, pace in m/s, what one blow does to a wall
export const KINDS = [
  { id: 'walker', hp: 100, pace: 1.7, hit: 9, size: 1 }, { id: 'runner', hp: 65, pace: 4.5, hit: 6, size: 0.95 }, { id: 'brute', hp: 620, pace: 1.35, hit: 42, size: 1.32 }, { id: 'bitten', hp: 1e9, pace: 2.2, hit: 5, size: 1 },
];
export const SIDES = ['north', 'east', 'south', 'west, across the river'];
