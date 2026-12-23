import test from 'node:test'; import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import WebSocket from 'ws';
const wait = ms => new Promise(r => setTimeout(r, ms));
function client(name, q = '') { const ws = new WebSocket(`ws://localhost:3079/ws?name=${name}&tok=${name}${q}`), c = { ws, bin: {}, bytes: 0, states: 0, all: [] }; ws.on('message', (d, b) => { c.bytes += d.length; if (b) { c.bin[d[0]] = (c.bin[d[0]] || 0) + 1; return; } const m = JSON.parse(d); if (m.t !== 's') c.all.push(m); if (m.t === 'room') c.room = m; if (m.t === 'full') c.no = m.m; if (m.t === 's') { c.s = m; c.states++; } if (m.t === 'hello') c.hello = m; }); c.send = o => ws.send(JSON.stringify(o)); return c; }
test('two players share one world: same machines, same ground and water', async () => {
  const p = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: '3079', HTTPS: '0' }, stdio: 'inherit' });
  try {
    await wait(2500); const a = client('Ann', '&act=host'); await wait(1500); const b = client('Ben', `&room=${a.hello.room}`); await wait(2500); a.send({ t: 'start' }); await wait(200); assert.ok(a.hello && b.hello); assert.equal(a.bin[1], 1); assert.equal(a.s.p.length, 2);
    const t = a.s.v[0].x, q0 = a.s.p.find(x => x[0] === a.hello.id); assert.ok(q0); b.send({ t: 'spawn', type: 'dozer' }); for (let i = 0; i < 60; i++) { const q = a.s.p.find(x => x[0] === a.hello.id), dx = t[0] - q[1], dz = t[2] - q[3]; if (Math.hypot(dx, dz) < 3.6) break; a.send({ t: 'in', mx: 0, mz: 1, run: true, yaw: Math.atan2(dx, dz), a: [] }); await wait(100); } a.send({ t: 'in', mx: 0, mz: 0, a: [] }); a.send({ t: 'use' }); await wait(300);
    const veh = b.s.p.find(x => x[0] === a.hello.id)[5]; assert.ok(veh, 'Ann is in a machine, seen by Ben'); assert.equal(b.s.v.length, 10); a.send({ t: 'in', mx: 0, mz: 0, a: [0, 0, 0, 0], auto: 1 }); const n0 = b.states, y0 = b.bytes; await wait(6000);
    const v = b.s.v.find(x => x.i === veh); console.log('load seen by Ben', v.l, 'terrain msgs', b.bin[2], 'water msgs', b.bin[3], 'state Hz', (b.states - n0) / 6, 'KB/s (before compression)', (b.bytes - y0) / 6e3 | 0, 'water ms', b.s.g.ms);
    assert.ok(b.bin[3] > 5); a.ws.close(); await wait(400); assert.equal(b.s.p.length, 1); assert.equal(b.s.v.find(x => x.i === veh).a, 0); b.ws.close();
  } finally { p.kill(); }
});

test('rooms: codes, public list, eight places, host rules, chat, rejoining', async () => {
  const p = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: '3079', HTTPS: '0' }, stdio: 'inherit' }), list = () => fetch('http://localhost:3079/api/rooms').then(r => r.json());
  try {
    await wait(2500); const bad = client('Zed', '&room=NOPE'); await wait(300); assert.match(bad.no, /no game with the code/); const a = client('Ann', '&act=host'); await wait(1500); const code = a.hello.room, crew = []; assert.match(code, /^[A-Z]{5}$/); assert.deepEqual(await list(), []);
    a.send({ t: 'opt', o: { pub: true, title: 'Ann digs' } }); await wait(100); const L = await list(); assert.equal(L[0].title, 'Ann digs'); assert.equal(L[0].max, 8);
    for (let i = 1; i < 8; i++) { crew.push(client('P' + i, `&room=${code}`)); await wait(120); } const nine = client('Nine', `&room=${code}`); await wait(900); assert.match(nine.no, /full/); assert.equal(a.room.players.length, 8);
    crew[0].send({ t: 'start' }); crew[0].send({ t: 'opt', o: { late: false } }); await wait(150); assert.equal(a.room.phase, 'lobby'); assert.equal(a.room.opts.late, true); crew[0].send({ t: 'chat', m: ' <b>hi</b>\u202e ' }); await wait(150); assert.equal(a.all.find(m => m.t === 'chat').m, '<b>hi</b>');
    crew[1].send({ t: 'rtc', to: a.hello.id, d: { x: 1 } }); await wait(100); assert.equal(a.all.find(m => m.t === 'rtc').from, crew[1].hello.id); a.send({ t: 'start' }); await wait(200); assert.equal(crew[3].room.phase, 'play');
    a.send({ t: 'kick', id: crew[6].hello.id }); await wait(200); assert.match(crew[6].no, /removed/); const again = client('P7', `&room=${code}`); await wait(200); assert.match(again.no, /removed/); const late = client('Late', `&room=${code}`); await wait(800); assert.equal(late.hello.phase, 'play');
    late.ws.close(); a.send({ t: 'opt', o: { late: false } }); await wait(200); const shut = client('Shut', `&room=${code}`); await wait(200); assert.match(shut.no, /not letting/); const back = client('Late', `&room=${code}`); await wait(800); assert.equal(back.hello?.back, true);
    a.ws.close(); for (let i = 0; i < 40 && crew[0].room.host !== crew[0].hello.id; i++) await wait(50); assert.equal(crew[0].room.host, crew[0].hello.id);
  } finally { p.kill(); }
});
