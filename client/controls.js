// Every joint of every machine is its own lever with its own two keys. WASD only ever drives.
import { MACHINES, HOE, LOAD, excavatorFK, loaderFK } from '../shared/machines.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// id, channel, name, [label, keys] for +, [label, keys] for -
const swing = c => ['swing', c, 'Turn arm', ['left', 'ArrowLeft', 'KeyQ'], ['right', 'ArrowRight', 'KeyE']], boom = c => ['boom', c, 'Lift arm', ['up', 'ArrowUp'], ['down', 'ArrowDown']], stick = c => ['stick', c, 'Extend arm', ['pull in', 'KeyK'], ['reach out', 'KeyI']], bucket = c => ['bucket', c, 'Bucket', ['scoop', 'KeyJ'], ['empty', 'KeyL']];
const LEVERS = {
  excavator: [swing(0), boom(1), stick(2), bucket(3)], grabber: [swing(0), boom(1), stick(2), ['claw', 3, 'Claw', ['open', 'KeyL'], ['close', 'KeyJ']], ['spin', 4, 'Twist claw', ['left', 'KeyU'], ['right', 'KeyO']]],
  dozer: [['boom', 0, 'Blade', ['up', 'ArrowUp'], ['down', 'ArrowDown']], ['swing', 1, 'Angle blade', ['left', 'ArrowLeft', 'KeyQ'], ['right', 'ArrowRight', 'KeyE']], ['stick', 2, 'Ripper', ['down', 'KeyK'], ['up', 'KeyI']]],
  loader: [boom(0), bucket(1)], tipper: [['boom', 0, 'Dump bed', ['up', 'ArrowUp'], ['down', 'ArrowDown']]], roller: [['boom', 0, 'Vibration', ['on', 'ArrowUp'], ['off', 'ArrowDown']]],
  backhoe: [boom(0), bucket(1)], backhoeRear: [swing(2), boom(3), stick(4), bucket(5)],
};
const ACTIONS = { fwd: ['Forward', 'KeyW'], back: ['Back', 'KeyS'], left: ['Steer left', 'KeyA'], right: ['Steer right', 'KeyD'], run: ['Run', 'ShiftLeft'], jump: ['Jump, brake, assisted dig', 'Space'], use: ['Get in, get out, talk', 'KeyF'], grab: ['Pick up, put down, hold with arm', 'KeyG'], hook: ['Hook winch cable', 'KeyC'], seat: ['Turn the seat (backhoe)', 'KeyV'], view: ['Cab view', 'KeyT'], horn: ['Horn, wave', 'KeyH'], reelIn: ['Winch in', 'KeyZ'], reelOut: ['Winch out', 'KeyX'], flip: ['Put back on its wheels', 'KeyB'], t0: ['Hands', 'Digit1'], t1: ['Shovel', 'Digit2'], t2: ['Chainsaw', 'Digit3'], yard: ['Yard menu', 'Tab'] };
const NICE = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'Shift', Space: 'Space', ControlLeft: 'Ctrl', AltLeft: 'Alt' }, nice = c => NICE[c] || c.replace(/^(Key|Digit)/, '').replace('Numpad', 'Num ').replace('Bracket', '');
let map = {}; try { map = JSON.parse(localStorage.mcKeys || '{}'); } catch { map = {}; }
const LK = {}; for (const L of Object.values(LEVERS)) for (const [id, , , p, m] of L) { LK[id + '+'] ||= p.slice(1); LK[id + '-'] ||= m.slice(1); }
LK['claw+'] = ['KeyL']; LK['claw-'] = ['KeyJ'];
const codes = a => map[a] ? [map[a]] : ACTIONS[a] ? [ACTIONS[a][1]] : LK[a] || [];
export const keyName = a => nice(codes(a)[0] || '?');

export class Controls {
  constructor(canvas) { this.keys = {}; this.held = {}; this.mouse = {}; this.mv = [0, 0]; this.wheel = 0; this.reach = 0; this.seat = 0; this.pad = null; this.cv = canvas; this.root = document.querySelector('#levers'); this.shown = ''; this.mark = []; }
  on(a) { return this.held[a] || codes(a).some(c => this.keys[c]) ? 1 : 0; }
  action(code) { return Object.keys(ACTIONS).find(a => codes(a).includes(code)); }
  clear() { for (const k in this.keys) this.keys[k] = 0; this.held = {}; this.mouse = {}; this.reach = 0; }
  set(type) { return type === 'backhoe' && this.seat ? LEVERS.backhoeRear : LEVERS[type]; }
  hoe(type) { return type !== 'backhoe' || this.seat ? HOE[type] : null; }
  get arm() { return !!this.mouse[2]; } // right button held: the mouse moves the arm, not the view
  // six lever positions, -1..1
  read(type, j, pad) {
    const a = [0, 0, 0, 0, 0, 0], L = this.set(type), M = MACHINES[type], ch = Object.fromEntries(L.map(l => [l[0], l[1]])); for (const [id, c] of L) a[c] = this.on(id + '+') - this.on(id + '-');
    const dx = this.mv[0], dy = this.mv[1]; this.mv = [0, 0]; this.sx = (this.sx || 0) * 0.55 + dx * 0.45; this.sy = (this.sy || 0) * 0.55 + dy * 0.45; this.reach *= 0.86; const add = (id, v) => { if (ch[id] !== undefined) a[ch[id]] = clamp(a[ch[id]] + v, -1, 1); };
    if (this.mouse[0]) add(ch.claw !== undefined ? 'claw' : 'bucket', ch.claw !== undefined ? -1 : 1);
    if (this.arm) { add('swing', -this.sx * 0.075); if (this.hoe(type)) this.straight(type, j, a, ch, this.reach, -this.sy * 0.16); else add('boom', -this.sy * 0.09); }
    if (pad?.arm) { add('swing', -pad.lx); add('boom', -pad.ry); add('stick', pad.ly); add('bucket', -pad.rx); add('claw', pad.rx); if (ch.stick === undefined) add('boom', -pad.ly * 0); } if (pad) { add('bucket', pad.rb - pad.lb); add('claw', pad.lb - pad.rb); add('spin', pad.dl - pad.dr); }
    return a;
  }
  // move the end of the arm straight out/in and up/down, keeping the bucket level
  straight(type, j, a, ch, vr, vy) {
    if (Math.abs(vr) + Math.abs(vy) < 0.02) return; const E = HOE[type], M = MACHINES[type].joints, b = j[ch.boom], s2 = b - j[ch.stick], r1 = -(E.boom * Math.sin(b) + E.stick * Math.sin(s2)), r2 = E.stick * Math.sin(s2), y1 = E.boom * Math.cos(b) + E.stick * Math.cos(s2), y2 = -E.stick * Math.cos(s2), det = r1 * y2 - r2 * y1; if (Math.abs(det) < 0.6) { a[ch.boom] = clamp(vy, -1, 1); return; }
    let db = (vr * 2 * y2 - r2 * vy * 2) / det, ds = (r1 * vy * 2 - vr * 2 * y1) / det; db /= M.boom[3]; ds /= M.stick[3]; const k = Math.max(1, Math.abs(db), Math.abs(ds)); a[ch.boom] = clamp(a[ch.boom] + db / k, -1, 1); a[ch.stick] = clamp(a[ch.stick] + ds / k, -1, 1);
    if (ch.bucket !== undefined && !a[ch.bucket]) a[ch.bucket] = clamp((a[ch.boom] * M.boom[3] - a[ch.stick] * M.stick[3]) / M.bucket[3], -1, 1);
  }
  // ---- lever panel ----
  panel(type, j, a) {
    const key = type ? type + this.seat : ''; if (key !== this.shown) { this.shown = key; this.build(type); } if (!type) return; const J = Object.values(MACHINES[type].joints);
    this.mark.forEach(({ c, dot, m, p }) => { const [, lo, hi] = J[c]; const f = hi > 1e6 ? 0.5 - Math.atan2(Math.sin(j[c]), Math.cos(j[c])) / Math.PI / 2 : (j[c] - lo) / (hi - lo); dot.style.left = clamp(f, 0, 1) * 100 + '%'; p.classList.toggle('on', a[c] > 0.05); m.classList.toggle('on', a[c] < -0.05); });
  }
  build(type) {
    this.root.replaceChildren(); this.mark = []; this.root.hidden = !type; if (!type) return; for (const [id, c, name, p, m] of this.set(type)) {
      const side = id === 'swing' || id === 'spin', row = document.createElement('div'); row.className = 'lever'; const b = (sg, lab) => { const e = document.createElement('button'); e.type = 'button'; e.innerHTML = `<kbd>${keyName(id + sg)}</kbd><span>${lab}</span>`; e.tabIndex = -1; const up = () => { this.held[id + sg] = 0; }; e.onpointerdown = v => { v.preventDefault(); e.setPointerCapture(v.pointerId); this.held[id + sg] = 1; }; e.onpointerup = e.onpointercancel = e.onlostpointercapture = up; return e; };
      const P = b('+', p[0]), Q = b('-', m[0]), n = document.createElement('div'); n.className = 'track'; n.innerHTML = `<b>${name}</b><i><u></u></i>`; const flip = side; flip ? row.append(P, n, Q) : row.append(Q, n, P); this.root.append(row); this.mark.push({ c, dot: n.querySelector('u'), p: P, m: Q });
    }
    const tip = document.createElement('p'); tip.textContent = HOE[type] && this.hoe(type) ? 'Hold right mouse and move it: the arm follows. Wheel reaches out and in.' : 'Hold right mouse and move it up or down to work the arm.'; this.root.append(tip);
  }
  // ---- key editor in the yard menu ----
  editor(el) {
    const names = { ...Object.fromEntries(Object.entries(ACTIONS).map(([k, v]) => [k, v[0]])), 'swing+': 'Turn arm left', 'swing-': 'Turn arm right', 'boom+': 'Lift arm, blade, bed', 'boom-': 'Lower arm, blade, bed', 'stick-': 'Reach out, ripper up', 'stick+': 'Pull in, ripper down', 'bucket+': 'Scoop', 'bucket-': 'Empty the bucket', 'claw-': 'Close claw', 'claw+': 'Open claw', 'spin+': 'Twist claw left', 'spin-': 'Twist claw right' };
    const draw = () => { el.replaceChildren(...Object.entries(names).filter(([a]) => a !== 'yard').map(([a, n]) => { const r = document.createElement('button'); r.type = 'button'; r.innerHTML = `<span>${n}</span><kbd>${keyName(a)}</kbd>`; r.onclick = () => { r.querySelector('kbd').textContent = 'press a key'; const h = e => { e.preventDefault(); e.stopPropagation(); removeEventListener('keydown', h, true); if (e.code !== 'Escape' && e.code !== 'Tab') { map[a] = e.code; localStorage.mcKeys = JSON.stringify(map); this.shown = '-'; } draw(); }; addEventListener('keydown', h, true); }; return r; })); const z = document.createElement('button'); z.type = 'button'; z.innerHTML = '<span>Reset all keys</span>'; z.onclick = () => { map = {}; delete localStorage.mcKeys; this.shown = '-'; draw(); }; el.append(z); }; draw();
  }
}
