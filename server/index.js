import http from 'node:http'; import https from 'node:https'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url'; import { randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws'; import { Room, MAX_CREW } from './room.js'; import { unpack, restore, MAX_FILE } from './save.js'; import { squeeze } from './wire.js';
const HERE = path.dirname(fileURLToPath(import.meta.url)), PORT = +process.env.PORT || 3070, SPORT = +process.env.HTTPS_PORT || PORT + 373, DIST = path.resolve(HERE, process.env.DIST || '../dist'), MAX_ROOMS = +process.env.MAX_ROOMS || 3;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.webmanifest': 'application/manifest+json' };
const rooms = new Map(), packed = new Map(), LAN = Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254')).map(a => a.address).sort((a, b) => (b.startsWith('192.168.') ? 1 : 0) - (a.startsWith('192.168.') ? 1 : 0)); let secure = false;
const json = (s, o) => s.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(o));
function serve(q, s) {
  let p; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { s.writeHead(400).end(); return; }
  if (p === '/api/rooms') return json(s, [...rooms.values()].filter(r => r.opts.pub && r.clients.size && !(r.phase === 'play' && !r.opts.late)).map(r => r.info()));
  if (p === '/api/restore') return upload(q, s);
  if (p === '/api/info') return json(s, { lan: LAN, port: PORT, sport: secure ? SPORT : 0, max: MAX_CREW });
  const f = path.join(DIST, p === '/' ? 'index.html' : p); if (!f.startsWith(DIST + path.sep)) { s.writeHead(403).end(); return; }
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { s.writeHead(404).end('Not found'); return; } const ext = path.extname(f), h = { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': p.startsWith('/assets/') ? 'max-age=31536000,immutable' : 'no-cache', 'last-modified': st.mtime.toUTCString() };
    if (q.headers['if-modified-since'] === h['last-modified']) { s.writeHead(304, h).end(); return; }
    if (/^\.(js|css|html|svg|hdr|glb)$/.test(ext) && /\bgzip\b/.test(q.headers['accept-encoding'] || '')) { const key = f + st.mtimeMs, send = b => { s.writeHead(200, { ...h, 'content-encoding': 'gzip', 'content-length': b.length, vary: 'accept-encoding' }).end(b); }; if (packed.has(key)) return send(packed.get(key)); fs.readFile(f, (er, b) => er ? s.writeHead(500).end() : zlib.gzip(b, (e2, z) => { if (e2) return s.writeHead(500).end(); packed.set(key, z); send(z); })); return; }
    s.writeHead(200, { ...h, 'content-length': st.size }); fs.createReadStream(f).pipe(s);
  });
}
// A saved game comes back from a player's computer. It becomes a room of its own; whoever sent it joins with the code.
let busy = 0; const same = q => { const o = q.headers.origin; if (!o) return true; try { return new URL(o).host === q.headers.host; } catch { return false; } };
function upload(q, s) {
  const no = (c, m) => { if (!s.headersSent) s.writeHead(c, { 'content-type': 'application/json' }).end(JSON.stringify({ error: m })); }; if (q.method !== 'POST' || !same(q)) return no(405, 'Not allowed'); if (busy > 1) return no(503, 'The server is busy. Try again in a moment'); if (+q.headers['content-length'] > MAX_FILE) return no(413, 'That file is too big');
  busy++; let n = 0, done = false; const parts = [], end = () => { if (!done) { done = true; busy--; } }; q.setTimeout(30e3, () => q.destroy()); q.on('close', () => { if (!q.complete) end(); }); q.on('error', end);
  q.on('data', b => { n += b.length; if (n > MAX_FILE) { no(413, 'That file is too big'); end(); q.destroy(); } else parts.push(b); });
  q.on('end', async () => { let r = null; try { const f = await unpack(Buffer.concat(parts)); sweep(); if (!makeRoom()) return no(503, `This server is already running ${MAX_ROOMS} games. Try again later.`); const code = newCode(); r = takeRoom(code); restore(r, f); r.emptySince = Date.now(); rooms.set(code, r); console.log('room', code, 'continued'); json(s, { code }); } catch (e) { r?.close(); console.error('restore:', e.message); no(400, 'That saved game could not be read'); } finally { end(); } });
}
const wss = new WebSocketServer({ noServer: true, maxPayload: 24576, perMessageDeflate: { threshold: 1024, zlibDeflateOptions: { level: 1 } } });
// A world takes a moment to build, so one is kept ready while nobody is playing.
let spare = null; const prepare = () => { if (!spare && rooms.size < MAX_ROOMS && ![...rooms.values()].some(r => r.clients.size)) spare = new Room(''); };
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ', newCode = () => { for (;;) { const c = Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); if (!rooms.has(c)) return c; } };
const sweep = () => { for (const [k, x] of rooms) if (x.broken) rooms.delete(k); }, makeRoom = () => { if (rooms.size < MAX_ROOMS) return true; const idle = [...rooms.values()].find(x => !x.clients.size); if (!idle) return false; idle.close(); rooms.delete(idle.code); return true; }, takeRoom = code => { const r = spare || new Room(code); spare = null; r.code = code; return r; };
wss.on('connection', (ws, q) => {
  ws.on('error', () => {}); const u = new URL(q.url, 'http://x').searchParams; if (u.get('z') === '1' && !ws.extensions) squeeze(ws); const no = (m, x) => { ws.send(JSON.stringify({ t: 'full', m, ...x })); ws.close(); }, name = (u.get('name') || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 16) || 'Worker', token = (u.get('tok') || '').replace(/[^\w-]/g, '').slice(0, 40), look = (u.get('look') || '').split('.').map(Number);
  let code = (u.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8), r; sweep(); r = rooms.get(code);
  if (u.get('act') === 'host') {
    if (!makeRoom()) return no(`This server is already running ${MAX_ROOMS} games. Join one, or try again later.`);
    code = newCode(); r = takeRoom(code); r.setup({ mode: u.get('mode'), title: u.get('title') || `${name}'s crew`, pub: u.get('pub') === '1' }); r.emptySince = Date.now(); rooms.set(code, r); console.log('room', code);
  } else if (!r) return no(code ? `There is no game with the code ${code}. Check the letters, or host a new one.` : 'Type the code your friend gave you.');
  const why = r.refuse(token); if (why) return no(why); for (const c of r.clients.values()) if (token && c.token === token) c.ws.close(); r.join(ws, name, look.length === 3 && look.every(Number.isFinite) ? look : null, token);
});
const upgrade = (q, sock, head) => { sock.on('error', () => {}); if (!q.url.startsWith('/ws')) return sock.destroy(); const o = q.headers.origin; if (o) { try { if (new URL(o).host !== q.headers.host) return sock.destroy(); } catch { return sock.destroy(); } } wss.handleUpgrade(q, sock, head, ws => wss.emit('connection', ws, q)); };
setInterval(() => { for (const [c, r] of rooms) if (!r.clients.size && Date.now() - r.emptySince > 10 * 60e3) { r.close(); rooms.delete(c); } prepare(); }, 20e3).unref();
const srv = http.createServer(serve).on('upgrade', upgrade); srv.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Muddy Crew is probably still running in another window: close that one first.` : e.message); process.exit(1); });
// Ctrl+C, or the window being closed: the hosts get a last save before the lights go out.
let ending = false; for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, async () => { if (ending) process.exit(0); ending = true; const kept = await Promise.race([Promise.all([...rooms.values()].filter(r => !r.broken).map(r => r.farewell().catch(() => 0))), new Promise(r => setTimeout(r, 3000, []))]); setTimeout(() => { console.log(`Server stopped.${kept.some(Boolean) ? ' The games were saved on their hosts\' computers.' : ''}`); process.exit(0); }, 400); });
srv.listen(PORT, () => { console.log(`Muddy Crew: http://localhost:${PORT}`); for (const a of LAN) console.log(`  same network: http://${a}:${PORT}`); setTimeout(prepare, 200); });
// Browsers only allow the microphone on localhost or https, so the same game is also served with a home-made certificate.
async function certificate() {
  const dir = path.join(HERE, '../.cert'), f = path.join(dir, 'cert.json'); try { const c = JSON.parse(fs.readFileSync(f, 'utf8')); if (c.until > Date.now() + 864e5 && LAN.every(a => c.lan.includes(a))) return c; } catch { /* make a new one */ }
  const { generate } = await import('selfsigned'), until = Date.now() + 300 * 864e5, c = await generate([{ name: 'commonName', value: 'Muddy Crew' }], { keySize: 2048, algorithm: 'sha256', notAfterDate: new Date(until), extensions: [{ name: 'basicConstraints', cA: false }, { name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }, ...['127.0.0.1', ...LAN].map(ip => ({ type: 7, ip }))] }] });
  const out = { key: c.private, cert: c.cert, lan: LAN, until }; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, JSON.stringify(out)); return out;
}
if (process.env.HTTPS !== '0') certificate().then(c => { const t = https.createServer({ key: c.key, cert: c.cert }, serve).on('upgrade', upgrade); t.on('error', e => console.error('secure address not available:', e.message)); t.listen(SPORT, () => { secure = true; for (const a of LAN) console.log(`  with voice chat: https://${a}:${SPORT}`); }); }).catch(e => console.error('secure address not available:', e.message));
