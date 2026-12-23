import test from 'node:test'; import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import WebSocket from 'ws';
const wait = ms => new Promise(r => setTimeout(r, ms));
function client(name) { const ws = new WebSocket(`ws://localhost:3079/ws?room=TEST&name=${name}`), c = { ws, bin: {}, bytes: 0, states: 0 }; ws.on('message', (d, b) => { c.bytes += d.length; if (b) { c.bin[d[0]] = (c.bin[d[0]] || 0) + 1; return; } const m = JSON.parse(d); if (m.t === 's') { c.s = m; c.states++; } if (m.t === 'hello') c.hello = m; }); c.send = o => ws.send(JSON.stringify(o)); return c; }
test('two players share one world: same machines, same ground and water', async () => {
  const p = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: '3079' }, stdio: 'inherit' });
  try {
    await wait(1500); const a = client('Ann'), b = client('Ben'); await wait(3500); assert.ok(a.hello && b.hello); assert.equal(a.bin[1], 1); assert.equal(a.s.p.length, 2);
    const t = a.s.v[0].x, q0 = a.s.p.find(x => x[0] === a.hello.id); assert.ok(q0); b.send({ t: 'spawn', type: 'dozer' }); for (let i = 0; i < 60; i++) { const q = a.s.p.find(x => x[0] === a.hello.id), dx = t[0] - q[1], dz = t[2] - q[3]; if (Math.hypot(dx, dz) < 3.6) break; a.send({ t: 'in', mx: 0, mz: 1, run: true, yaw: Math.atan2(dx, dz), a: [] }); await wait(100); } a.send({ t: 'in', mx: 0, mz: 0, a: [] }); a.send({ t: 'use' }); await wait(300);
    const veh = b.s.p.find(x => x[0] === a.hello.id)[5]; assert.ok(veh, 'Ann is in a machine, seen by Ben'); assert.equal(b.s.v.length, 10); a.send({ t: 'in', mx: 0, mz: 0, a: [0, 0, 0, 0], auto: 1 }); const n0 = b.states, y0 = b.bytes; await wait(6000);
    const v = b.s.v.find(x => x.i === veh); console.log('load seen by Ben', v.l, 'terrain msgs', b.bin[2], 'water msgs', b.bin[3], 'state Hz', (b.states - n0) / 6, 'KB/s (before compression)', (b.bytes - y0) / 6e3 | 0, 'water ms', b.s.g.ms);
    assert.ok(b.bin[3] > 5); a.ws.close(); await wait(400); assert.equal(b.s.p.length, 1); assert.equal(b.s.v.find(x => x.i === veh).a, 0); b.ws.close();
  } finally { p.kill(); }
});
