// Loose things lying around the valley. half = half size in metres; round = cylinder [radius, half height].
// block: 1 keeps water back but leaks, 2 barely leaks. wood: takes nails. bend: what it carries across a gap, N. wall: goes flat against things.
export const PROPS = {
  bag:    { name: 'sandbag',    half: [0.34, 0.12, 0.22], mass: 28, cut: 1, vol: 0.016, carry: 1, block: 2 },
  barrel: { name: 'barrel',     round: [0.3, 0.45], mass: 34, vol: 0.24, carry: 1 },
  crate:  { name: 'crate',      half: [0.4, 0.4, 0.4], mass: 30, brk: 13e3, vol: 0.4, carry: 1, wood: 1 },
  cone:   { name: 'cone',       half: [0.2, 0.32, 0.2], mass: 4, vol: 0.02, carry: 1 },
  bale:   { name: 'hay bale',   round: [0.65, 0.6], side: 1, mass: 230, cut: 1, brk: 2e5, vol: 1.2 },
  fence:  { name: 'fence',      half: [1.25, 0.55, 0.06], mass: 40, brk: 8e3, vol: 0.09, wood: 1 },
  bench:  { name: 'bench',      half: [0.8, 0.42, 0.3], mass: 45, brk: 11e3, vol: 0.09, wood: 1 },
  bin:    { name: 'bin',        round: [0.3, 0.5], mass: 14, vol: 0.22, carry: 1 },
  charge: { name: 'blasting charge', half: [0.13, 0.11, 0.2], mass: 4, vol: 0.004, carry: 1 },
  car:    { name: 'car',        half: [0.85, 0.66, 2.0], mass: 1050, vol: 2.6 },
  plank:  { name: 'plank',      half: [1.25, 0.03, 0.15], mass: 14, brk: 4e4, vol: 0.0225, carry: 1, wood: 1, wall: 1, bend: 9e3 },
  post:   { name: 'post',       half: [0.08, 1.2, 0.08], mass: 20, brk: 7e4, vol: 0.031, carry: 1, wood: 1, bend: 3e4 },
  beam:   { name: 'beam',       half: [1.5, 0.1, 0.1], mass: 44, brk: 1.2e5, vol: 0.12, carry: 1, wood: 1, wall: 1, bend: 5e4 },
  panel:  { name: 'plywood board', half: [1.2, 0.6, 0.03], mass: 26, brk: 5e4, vol: 0.086, carry: 1, wood: 1, wall: 1, block: 2, bend: 7e3 },
  sheet:  { name: 'steel sheet', half: [1.2, 0.6, 0.03], mass: 22, vol: 0.004, carry: 1, wood: 1, wall: 1, block: 2, bend: 5e3 },
  cblock: { name: 'concrete block', half: [0.3, 0.15, 0.15], mass: 42, vol: 0.022, carry: 1, block: 1 },
  brick:  { name: 'brick block', half: [0.3, 0.1, 0.15], mass: 24, vol: 0.018, carry: 1, block: 1 },
  barrier: { name: 'concrete barrier', half: [1, 0.45, 0.3], mass: 1150, vol: 0.5, block: 1 },
  stock:  { name: 'building supplies', half: [0.75, 0.45, 0.6], mass: 420, vol: 0.6 },
  armory: { name: 'weapon store', half: [0.85, 0.5, 0.55], mass: 520, vol: 0.9 },
  grenade: { name: 'grenade',  half: [0.06, 0.07, 0.06], mass: 0.6, vol: 0.0004 },
  firebomb: { name: 'firebomb', half: [0.05, 0.12, 0.05], mass: 0.8, vol: 0.0007 },
  mine:   { name: 'land mine',  half: [0.17, 0.05, 0.17], mass: 7, vol: 0.003 },
};
// What a supply pallet hands out, in picker order.
export const SUPPLY = ['bag', 'plank', 'post', 'beam', 'panel', 'sheet', 'cblock', 'brick', 'crate', 'barrel'];
export const NAILS = 4, MAX_BUILT = 320; // most nails in one joint; most loose pieces the crew can add to one world
