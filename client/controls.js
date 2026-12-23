// One hand on the mouse, the other around W A S D. Nothing in normal play is further away than that.
// Every joint is its own lever with its own two inputs; W A S D only ever drives.
import { MACHINES, HOE, excavatorFK } from '../shared/machines.js'; import { SET } from './settings.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// id, channel, name, [label, inputs] for +, [label, inputs] for -. Inputs are key codes, or Mouse0, Mouse2, WheelUp, WheelDown.
const swing = c => ['swing', c, 'Turn arm', ['left', 'KeyQ'], ['right', 'KeyE']], boom = c => ['boom', c, 'Lift arm', ['up', 'KeyR'], ['down', 'KeyC']], stick = c => ['stick', c, 'Extend arm', ['in', 'WheelDown', 'KeyZ'], ['out', 'WheelUp', 'KeyX']], bucket = c => ['bucket', c, 'Bucket', ['scoop', 'Mouse0'], ['empty', 'Mouse2']];
const LEVERS = {
  excavator: [swing(0), boom(1), stick(2), bucket(3)], grabber: [swing(0), boom(1), stick(2), ['claw', 3, 'Claw', ['open', 'Mouse2'], ['close', 'Mouse0']], ['spin', 4, 'Twist claw', ['left', 'Digit3'], ['right', 'Digit4']]],
  hammer: [swing(0), boom(1), stick(2), ['hit', 4, 'Hammer', ['strike', 'Mouse0'], ['stop', 'Mouse2']], ['bucket', 3, 'Tilt', ['in', 'Digit3'], ['out', 'Digit4']]],
  dozer: [['boom', 0, 'Blade', ['up', 'KeyR', 'Mouse2'], ['down', 'KeyC', 'Mouse0']], ['swing', 1, 'Angle blade', ['left', 'KeyQ'], ['right', 'KeyE']], ['stick', 2, 'Ripper', ['down', 'WheelDown', 'KeyZ'], ['up', 'WheelUp', 'KeyX']]],
  loader: [boom(0), bucket(1)], tipper: [['boom', 0, 'Dump bed', ['up', 'KeyR', 'Mouse0'], ['down', 'KeyC', 'Mouse2']]], roller: [['boom', 0, 'Vibration', ['on', 'KeyR', 'Mouse0'], ['off', 'KeyC', 'Mouse2']]],
  backhoe: [boom(0), bucket(1)], backhoeRear: [swing(2), boom(3), stick(4), bucket(5)],
};
// name, key, where it works: f on foot, v in a machine, blank both
const ACTIONS = {
  fwd: ['Forward', 'KeyW'], back: ['Back', 'KeyS'], left: ['Steer left', 'KeyA'], right: ['Steer right', 'KeyD'], use: ['Get in, get out, talk', 'KeyF'], jump: ['Jump, brake, assisted dig', 'Space'],
  run: ['Run', 'ShiftLeft', 'f'], arm: ['Mouse works the arm', 'ShiftLeft', 'v'], grab: ['Put down, swap tools and weapons, hold with arm', 'KeyG'], hook: ['Hook winch cable', 'KeyX', 'f'], prev: ['Previous tool, turn a piece left', 'KeyQ', 'f'], next: ['Next tool, turn a piece right', 'KeyE', 'f'], build: ['Reload, building supplies, tip a piece over', 'KeyR', 'f'], emote: ['Emotes', 'KeyV', 'f'], give: ['Hand over or ask for ammunition', 'KeyY', 'f'], seat: ['Turn the seat (backhoe)', 'KeyV', 'v'],
  view: ['Change view', 'KeyT'], horn: ['Horn, wave', 'KeyH'], mic: ['Microphone on or off', 'KeyB'], map: ['Map', 'KeyM'], chat: ['Chat', 'Enter'], yard: ['Yard menu', 'Tab'], reelIn: ['Winch in', 'Digit1', 'v'], reelOut: ['Winch out', 'Digit2', 'v'], flip: ['Put back on its wheels', 'KeyJ', 'v'],
};
const ROW = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(n => 'Digit' + n).concat('Minus', 'Equal', 'BracketLeft', 'KeyZ', 'KeyN', 'KeyC', 'BracketRight'); ROW.forEach((k, i) => { ACTIONS['t' + i] = ['Tool ' + (i + 1), k, 'f']; });
const NICE = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'Shift', Mouse0: 'Left click', Mouse2: 'Right click', WheelUp: 'Wheel ↑', WheelDown: 'Wheel ↓', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']' }, nice = c => NICE[c] || c.replace(/^(Key|Digit)/, '').replace('Numpad', 'Num ').replace('Bracket', '');
let map = {}; try { map = JSON.parse(localStorage.mcKeys3 || '{}'); } catch { map = {}; }
const LK = {}; for (const L of Object.values(LEVERS)) for (const [id, , , p, m] of L) { LK[id + '+'] ||= p.slice(1); LK[id + '-'] ||= m.slice(1); }
const own = (a, def) => map[a] ? [map[a]] : def, codes = a => own(a, ACTIONS[a] ? [ACTIONS[a][1]] : LK[a] || []);
export const keyName = a => nice(codes(a)[0] || '?');
export const levers = (type, seat) => (type === 'backhoe' && seat ? LEVERS.backhoeRear : LEVERS[type]) || [];

export class Controls {
  constructor() { this.keys = {}; this.held = {}; this.tapped = {}; this.mv = [0, 0]; this.reach = 0; this.seat = 0; this.stick = [0, 0]; this.move = [0, 0]; this.root = document.querySelector('#levers'); this.shown = ''; this.mark = []; }
  down(list) { return list.some(c => c === 'WheelUp' ? this.reach > 0.05 : c === 'WheelDown' ? this.reach < -0.05 : this.keys[c] || this.tapped[c]); }
  tap(c) { this.tapped[c] = 3; } // a quick press still counts, even if it was over before the next message
  sent() { for (const c in this.tapped) if (--this.tapped[c] < 1) delete this.tapped[c]; }
  on(a) { return this.held[a] || this.tapped[a] || this.down(codes(a)) ? 1 : 0; }
  action(code, veh) { return Object.keys(ACTIONS).find(a => codes(a).includes(code) && ACTIONS[a][2] !== (veh ? 'f' : 'v')); }
  clear() { for (const k in this.keys) this.keys[k] = 0; this.held = {}; this.tapped = {}; this.reach = 0; this.stick = [0, 0]; this.move = [0, 0]; }
  set(type) { return levers(type, this.seat); }
  hoe(type) { return type !== 'backhoe' || this.seat ? HOE[type] : null; }
  get arm() { return !!(this.on('arm') || SET.armMouse && document.pointerLockElement); } // the mouse moves the arm, not the view
  wheel(up) { this.reach = clamp((this.reach * up > 0 ? this.reach : 0) + up * 0.55, -1, 1); }
  read(type, j, pad) { // six lever positions, -1..1
    const a = [0, 0, 0, 0, 0, 0], L = this.set(type), ch = {}, hoe = this.hoe(type); for (const [id, c, , p, m] of L) { ch[id] = c; const wheel = hoe && id === 'stick', f = (sg, l) => { const k = own(id + sg, l.slice(1)); return this.held[id + sg] || this.down(wheel ? k.filter(x => !x.startsWith('Wheel')) : k) ? 1 : 0; }; a[c] = f('+', p) - f('-', m); }
    const dx = this.mv[0], dy = this.mv[1]; this.mv = [0, 0]; this.sx = (this.sx || 0) * 0.55 + dx * 0.45; this.sy = (this.sy || 0) * 0.55 + dy * 0.45; const add = (id, v) => { if (ch[id] !== undefined) a[ch[id]] = clamp(a[ch[id]] + v, -1, 1); };
    let sx = 0, sy = 0; if (this.arm) { sx = this.sx * 0.075; sy = this.sy * 0.16; } sx += this.stick[0]; sy += this.stick[1]; // the touch stick moves the arm the same way the mouse does
    add('swing', -sx); if (hoe) this.straight(type, j, a, ch, this.reach, -sy); else add('boom', -sy * (this.stick[1] ? 1 : 0.6)); this.reach *= 0.88; if (Math.abs(this.reach) < 0.05) this.reach = 0;
    if (pad?.arm) { add('swing', -pad.lx); add('boom', -pad.ry); add('stick', pad.ly); add('bucket', -pad.rx); add('claw', pad.rx); } if (pad) { add('bucket', pad.rb - pad.lb); add('claw', pad.lb - pad.rb); add('spin', pad.dl - pad.dr); }
    return a;
  }
  // move the end of the arm straight out/in and up/down, keeping the bucket level
  straight(type, j, a, ch, vr, vy) {
    if (Math.abs(vr) + Math.abs(vy) < 0.02) return; const E = HOE[type], M = MACHINES[type].joints, b = j[ch.boom], s2 = b - j[ch.stick], r1 = -(E.boom * Math.sin(b) + E.stick * Math.sin(s2)), r2 = E.stick * Math.sin(s2), y1 = E.boom * Math.cos(b) + E.stick * Math.cos(s2), y2 = -E.stick * Math.cos(s2), det = r1 * y2 - r2 * y1; if (Math.abs(det) < 0.6) { a[ch.boom] = clamp(a[ch.boom] + vy, -1, 1); a[ch.stick] = clamp(a[ch.stick] - vr, -1, 1); return; }
    let db = (vr * 2 * y2 - r2 * vy * 2) / det, ds = (r1 * vy * 2 - vr * 2 * y1) / det; db /= M.boom[3]; ds /= M.stick[3]; const k = Math.max(1, Math.abs(db), Math.abs(ds)); a[ch.boom] = clamp(a[ch.boom] + db / k, -1, 1); a[ch.stick] = clamp(a[ch.stick] + ds / k, -1, 1);
    if (ch.bucket !== undefined && !a[ch.bucket]) a[ch.bucket] = clamp((a[ch.boom] * M.boom[3] - a[ch.stick] * M.stick[3]) / M.bucket[3], -1, 1);
  }
  // ---- lever panel: shows where each joint is and which input moves it ----
  panel(type, j, a) {
    const key = type ? type + this.seat : ''; if (key !== this.shown) { this.shown = key; this.build(type); } if (!type) return; const J = Object.values(MACHINES[type].joints);
    this.mark.forEach(({ c, dot, m, p }) => { const [, lo, hi] = J[c]; const f = hi > 1e6 ? 0.5 - Math.atan2(Math.sin(j[c]), Math.cos(j[c])) / Math.PI / 2 : (j[c] - lo) / (hi - lo); dot.style.left = clamp(f, 0, 1) * 100 + '%'; p.classList.toggle('on', a[c] > 0.05); m.classList.toggle('on', a[c] < -0.05); });
  }
  build(type) {
    this.root.replaceChildren(); this.mark = []; this.root.hidden = !type; if (!type) return; for (const [id, c, name, p, m] of this.set(type)) {
      const side = id === 'swing' || id === 'spin', row = document.createElement('div'); row.className = 'lever'; const b = (sg, l) => { const e = document.createElement('button'); e.type = 'button'; e.dataset.lever = id + sg; e.innerHTML = `<kbd>${nice(own(id + sg, l.slice(1))[0])}</kbd><span>${l[0]}</span>`; e.tabIndex = -1; const up = () => { this.held[id + sg] = 0; }; e.onpointerdown = v => { v.preventDefault(); e.setPointerCapture(v.pointerId); this.held[id + sg] = 1; }; e.onpointerup = e.onpointercancel = e.onlostpointercapture = up; return e; };
      const P = b('+', p), Q = b('-', m), n = document.createElement('div'); n.className = 'track'; n.innerHTML = `<b>${name}</b><i><u></u></i>`; side ? row.append(P, n, Q) : row.append(Q, n, P); this.root.append(row); this.mark.push({ c, dot: n.querySelector('u'), p: P, m: Q });
    }
    const tip = document.createElement('p'); tip.textContent = `Hold ${keyName('arm')} and move the mouse: ${this.hoe(type) ? 'the bucket follows your hand.' : 'the lever follows your hand.'}`; this.root.append(tip);
  }
  // ---- key editor ----
  editor(el) {
    const names = { ...Object.fromEntries(Object.entries(ACTIONS).filter(([k]) => !/^t\d+$/.test(k)).map(([k, v]) => [k, v[0]])), 'swing+': 'Turn arm left', 'swing-': 'Turn arm right', 'boom+': 'Lift arm, blade, bed', 'boom-': 'Lower arm, blade, bed', 'stick-': 'Reach out, ripper up', 'stick+': 'Pull in, ripper down', 'bucket+': 'Scoop', 'bucket-': 'Empty the bucket', 'claw-': 'Close claw', 'claw+': 'Open claw', 'spin+': 'Twist claw left', 'spin-': 'Twist claw right' };
    const draw = () => { el.replaceChildren(...Object.entries(names).filter(([a]) => a !== 'yard').map(([a, n]) => { const r = document.createElement('button'); r.type = 'button'; r.innerHTML = `<span>${n}</span><kbd>${keyName(a)}</kbd>`; r.onclick = () => { r.querySelector('kbd').textContent = 'press a key'; const h = e => { e.preventDefault(); e.stopPropagation(); removeEventListener('keydown', h, true); if (e.code !== 'Escape' && e.code !== 'Tab') { map[a] = e.code; localStorage.mcKeys3 = JSON.stringify(map); this.shown = '-'; } draw(); }; addEventListener('keydown', h, true); }; return r; })); const z = document.createElement('button'); z.type = 'button'; z.innerHTML = '<span>Reset all keys</span>'; z.onclick = () => { map = {}; delete localStorage.mcKeys3; this.shown = '-'; draw(); }; el.append(z); }; draw();
  }
}
