// Machine data + arm kinematics shared by the physics server and the renderer.
// Body frame: +Z forward, +Y up, origin at the chassis centre. Angles: 0 = forward, + = up.
const D = Math.PI / 180;
const track = (hx, r, zs) => [-1, 1].flatMap(s => zs.map(z => ({ x: s * hx, z, r, side: s })));

export const MACHINES = {
  excavator: {
    name: 'Excavator', kind: 'track', mass: 26000, half: [1.55, 0.55, 2.1], comY: -0.35, rideY: 0.95,
    wheels: track(1.3, 0.45, [-1.7, -0.6, 0.6, 1.7]), speed: 2.6, turn: 1.9, force: 210e3, cap: 2.4, width: 1.6,
    joints: { swing: [0, -1e9, 1e9, 0.95], boom: [35 * D, -48 * D, 62 * D, 0.5], stick: [105 * D, 35 * D, 150 * D, 0.75], bucket: [100 * D, -30 * D, 125 * D, 1.7] },
  },
  dozer: {
    name: 'Bulldozer', kind: 'track', mass: 24000, half: [1.3, 0.75, 2.0], comY: -0.4, rideY: 1.05,
    wheels: track(1.15, 0.48, [-1.6, -0.55, 0.55, 1.6]), speed: 3.4, turn: 2.0, force: 300e3, cap: 0, width: 4.0,
    joints: { blade: [0.7, -0.45, 1.1, 0.7], angle: [0, -25 * D, 25 * D, 0.5], ripper: [0, 0, 1, 0.8] },
  },
  loader: {
    name: 'Wheel loader', kind: 'wheel', mass: 19000, half: [1.2, 0.7, 2.6], comY: -0.35, rideY: 1.35,
    wheels: [[-1.1, 1.6], [1.1, 1.6], [-1.1, -1.6], [1.1, -1.6]].map(([x, z]) => ({ x, z, r: 0.78, side: Math.sign(x), steer: z > 0 ? 0.55 : -0.55, drive: 1 })),
    speed: 8, force: 170e3, cap: 4.2, width: 3.0,
    joints: { arm: [-20 * D, -51 * D, 42 * D, 0.55], tilt: [35 * D, -50 * D, 50 * D, 1.2] },
  },
  tipper: {
    name: 'Tipper truck', kind: 'wheel', mass: 14000, half: [1.2, 0.35, 3.9], comY: -0.2, rideY: 1.1,
    wheels: [[-1.05, 2.7], [1.05, 2.7], [-1.05, -1.4], [1.05, -1.4], [-1.05, -2.75], [1.05, -2.75]].map(([x, z]) => ({ x, z, r: 0.55, side: Math.sign(x), steer: z > 0 ? 0.6 : 0, drive: z > 0 ? 0.4 : 1 })),
    speed: 15, force: 120e3, cap: 14, width: 2.3,
    joints: { bed: [0, 0, 50 * D, 0.3] },
  },
  backhoe: { // loader in front, digging arm behind; the driver turns the seat round
    name: 'Backhoe loader', kind: 'wheel', mass: 9500, half: [1.0, 0.5, 2.0], comY: -0.35, rideY: 1.15,
    wheels: [[-0.9, 1.35, 0.5], [0.9, 1.35, 0.5], [-0.9, -1.0, 0.75], [0.9, -1.0, 0.75]].map(([x, z, r]) => ({ x, z, r, side: Math.sign(x), steer: z > 0 ? 0.65 : 0, drive: z > 0 ? 0.6 : 1.2 })),
    speed: 9, force: 90e3, cap: 1.4, hcap: 0.45, width: 2.2, hwidth: 0.8,
    joints: { arm: [-25 * D, -52 * D, 42 * D, 0.65], tilt: [35 * D, -50 * D, 50 * D, 1.3], swing: [0, -85 * D, 85 * D, 1.0], boom: [68 * D, -45 * D, 72 * D, 0.7], stick: [140 * D, 30 * D, 150 * D, 0.95], bucket: [70 * D, -30 * D, 130 * D, 1.9] },
  },
  grabber: {
    name: 'Log grabber', kind: 'track', mass: 24000, half: [1.55, 0.55, 2.1], comY: -0.4, rideY: 0.95,
    wheels: track(1.3, 0.45, [-1.7, -0.6, 0.6, 1.7]), speed: 3, turn: 1.9, force: 210e3, cap: 0, width: 1.6,
    joints: { swing: [0, -1e9, 1e9, 0.95], boom: [40 * D, -40 * D, 65 * D, 0.5], stick: [90 * D, 25 * D, 150 * D, 0.75], claw: [1, 0, 1, 1.4], spin: [0, -1e9, 1e9, 1.3] },
  },
  hammer: {
    name: 'Rock hammer', kind: 'track', mass: 26500, half: [1.55, 0.55, 2.1], comY: -0.4, rideY: 0.95,
    wheels: track(1.3, 0.45, [-1.7, -0.6, 0.6, 1.7]), speed: 2.6, turn: 1.9, force: 210e3, cap: 0, width: 1.6,
    joints: { swing: [0, -1e9, 1e9, 0.95], boom: [35 * D, -48 * D, 62 * D, 0.5], stick: [105 * D, 35 * D, 150 * D, 0.75], bucket: [20 * D, -30 * D, 110 * D, 1.2], hit: [0, 0, 1, 7] },
  },
  roller: {
    name: 'Compactor', kind: 'wheel', mass: 12000, half: [0.95, 0.5, 2.2], comY: -0.35, rideY: 1.1,
    wheels: [[-0.75, 1.55, 0.7, 1], [0, 1.55, 0.7, 1], [0.75, 1.55, 0.7, 1], [-0.8, -1.35, 0.7], [0.8, -1.35, 0.7]].map(([x, z, r, drum]) => ({ x, z, r, drum, side: Math.sign(x), steer: z > 0 ? 0.42 : -0.3, drive: 1 })),
    speed: 4, force: 95e3, cap: 0, width: 2.1,
    joints: { vibro: [0, 0, 1, 2.5] },
  },
};
export const JOINT_NAMES = Object.fromEntries(Object.entries(MACHINES).map(([k, m]) => [k, Object.keys(m.joints)]));

// Digging arms. oz = where the arm turns, along the machine; yaw = which way it faces at rest.
export const EXC = { pivotY: 0.55, z0: 0.55, y0: 1.0, boom: 5.6, stick: 2.9, bucket: 1.45, oz: 0, yaw: 0 };
export const BHO = { pivotY: -0.1, z0: 0.3, y0: 0.3, boom: 2.8, stick: 2.1, bucket: 0.85, oz: -2.3, yaw: Math.PI };
export const CLAW = 1.05; // the log claw hangs this far under the end of the arm
export const HMR = { ...EXC, bucket: 2.0 }; // to the point of the hammer
export const HOE = { excavator: EXC, grabber: EXC, hammer: HMR, backhoe: BHO };
export function excavatorFK(j, E = EXC) {
  const { pivotY, z0, y0, boom, stick, bucket } = E;
  const a1 = j.boom, a2 = a1 - j.stick, a3 = a2 - (j.bucket ?? 0), yaw = E.yaw + j.swing;
  const p0 = [z0, pivotY + y0];
  const p1 = [p0[0] + boom * Math.cos(a1), p0[1] + boom * Math.sin(a1)];
  const p2 = [p1[0] + stick * Math.cos(a2), p1[1] + stick * Math.sin(a2)];
  const p3 = [p2[0] + bucket * Math.cos(a3), p2[1] + bucket * Math.sin(a3)];
  const s = Math.sin(yaw), c = Math.cos(yaw), w = ([r, y]) => ({ x: r * s, y, z: E.oz + r * c });
  if (j.claw !== undefined) { const k = w([p2[0], p2[1] - CLAW]); return { a1, a2, a3: a2, yaw, p0, p1, p2, p3: p2, wrist: w(p2), tip: w([p2[0], p2[1] - CLAW - 0.45]), mid: k }; }
  return { a1, a2, a3, yaw, p0, p1, p2, p3, wrist: w(p2), tip: w(p3), mid: w([(p2[0] + p3[0]) / 2, (p2[1] + p3[1]) / 2]) };
}
export const LDR = { z0: 0.9, y0: 0.95, arm: 2.75, bucket: 1.15, drop: 0.25 };
export const BLD = { z0: 0.55, y0: 0.7, arm: 2.25, bucket: 0.9, drop: 0.2 };
export const LOAD = { loader: LDR, backhoe: BLD };
export function loaderFK(j, L = LDR) {
  const w = { x: 0, y: L.y0 + L.arm * Math.sin(j.arm), z: L.z0 + L.arm * Math.cos(j.arm) };
  const tip = { x: 0, y: w.y - L.drop + L.bucket * Math.sin(j.tilt), z: w.z + L.bucket * Math.cos(j.tilt) };
  return { wrist: w, tip, mid: { x: 0, y: (w.y + tip.y) / 2, z: (w.z + tip.z) / 2 } };
}
export const BED = { hx: 1.15, len: 5.0, h: 1.25, pivotZ: -3.7, pivotY: 0.55 }; // hinge at the tail
export const BLADE = { z: 2.75, h: 1.25 };
