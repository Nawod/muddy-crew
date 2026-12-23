// Loose things lying around the valley. half = half size in metres; round = cylinder [radius, half height].
export const PROPS = {
  bag:    { name: 'sandbag',    half: [0.34, 0.12, 0.22], mass: 28, cut: 1, vol: 0.016, carry: 1, block: 1 },
  barrel: { name: 'barrel',     round: [0.3, 0.45], mass: 34, vol: 0.24, carry: 1 },
  crate:  { name: 'crate',      half: [0.4, 0.4, 0.4], mass: 30, brk: 13e3, vol: 0.4, carry: 1 },
  cone:   { name: 'cone',       half: [0.2, 0.32, 0.2], mass: 4, vol: 0.02, carry: 1 },
  bale:   { name: 'hay bale',   round: [0.65, 0.6], side: 1, mass: 230, cut: 1, brk: 2e5, vol: 1.2 },
  fence:  { name: 'fence',      half: [1.25, 0.55, 0.06], mass: 40, brk: 8e3, vol: 0.09 },
  bench:  { name: 'bench',      half: [0.8, 0.42, 0.3], mass: 45, brk: 11e3, vol: 0.09 },
  bin:    { name: 'bin',        round: [0.3, 0.5], mass: 14, vol: 0.22, carry: 1 },
  charge: { name: 'blasting charge', half: [0.13, 0.11, 0.2], mass: 4, vol: 0.004, carry: 1 },
  car:    { name: 'car',        half: [0.85, 0.66, 2.0], mass: 1050, vol: 2.6 },
};
