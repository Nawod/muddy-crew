import { WEAPONS } from './weapons.js';
// Things a crew member can hold, in belt order. The belt leaves the charge out when blasting is off, and everything after it unless there are zombies.
// swing = seconds per swing (the hit lands halfway); hold = runs for as long as the button is down.
export const TOOLS = [
  { id: 'hands', name: 'Hands', use: 'Pick up, place, throw' },
  { id: 'shovel', name: 'Shovel', use: 'Dig', alt: 'Throw the dirt' },
  { id: 'chainsaw', name: 'Chainsaw', use: 'Cut trees and logs', hold: 1 },
  { id: 'axe', name: 'Axe', use: 'Chop trees, split logs, break wood', swing: 0.7 },
  { id: 'knife', name: 'Knife', use: 'Cut cables, open sandbags and bales', swing: 0.4 },
  { id: 'pick', name: 'Pickaxe', use: 'Break hard ground', swing: 0.75 },
  { id: 'sledge', name: 'Sledgehammer', use: 'Smash rocks and crates', swing: 0.9 },
  { id: 'breaker', name: 'Rock breaker', use: 'Drill through rock and hard ground', hold: 1 },
  { id: 'rammer', name: 'Rammer', use: 'Pack loose dirt firm', hold: 1 },
  { id: 'crosscut', name: 'Crosscut saw', use: 'Saw trees and logs, faster with two', hold: 1 },
  { id: 'bar', name: 'Pry bar', use: 'Lever rocks, logs and stumps', hold: 1 },
  { id: 'rope', name: 'Rope', use: 'Tie it to a tree, log or machine', alt: 'Pull, hold it down' },
  { id: 'chain', name: 'Chain', use: 'Tie two things together for heavy pulls' },
  { id: 'sack', name: 'Sandbags', use: 'Fill a bag from the ground, then place it', hold: 1 },
  { id: 'nails', name: 'Hammer and nails', use: 'Nail wood together, drive posts in', swing: 0.5 },
  { id: 'cement', name: 'Cement', use: 'Join anything that touches', hold: 1 },
  { id: 'charge', name: 'Blasting charge', use: 'Set a charge, then run' },
  ...WEAPONS,
];
export const T_ = Object.fromEntries(TOOLS.map((t, i) => [t.id, i]));
export const ARMS = T_.pistol; // everything from here on is a weapon
export const EMOTES = ['', 'Wave', 'Dance', 'Cheer', 'Point', 'Sit', 'Facepalm', 'Flex'];
