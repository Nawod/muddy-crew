import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws'; import { Room } from './room.js';
const PORT = +process.env.PORT || 3070, DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '../dist'), MAX_ROOMS = +process.env.MAX_ROOMS || 3, MAX_CREW = 4;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.hdr': 'application/octet-stream', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
const rooms = new Map();
const srv = http.createServer((q, s) => {
  let p; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { s.writeHead(400).end(); return; }
  const f = path.join(DIST, p === '/' ? 'index.html' : p); if (!f.startsWith(DIST + path.sep)) { s.writeHead(403).end(); return; }
  fs.stat(f, (e, st) => { if (e || !st.isFile()) { s.writeHead(404).end('Not found'); return; } s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'content-length': st.size, 'cache-control': p.startsWith('/assets/') ? 'max-age=31536000,immutable' : 'no-cache' }); fs.createReadStream(f).pipe(s); });
});
const wss = new WebSocketServer({ server: srv, path: '/ws', maxPayload: 4096, perMessageDeflate: { threshold: 1024, zlibDeflateOptions: { level: 1 } } });
wss.on('connection', (ws, q) => {
  ws.on('error', () => {}); const u = new URL(q.url, 'http://x'), code = (u.searchParams.get('room') || 'CREW').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'CREW', name = (u.searchParams.get('name') || 'Worker').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 16) || 'Worker';
  let r = rooms.get(code); const no = m => { ws.send(JSON.stringify({ t: 'full', m })); ws.close(); };
  if (!r) { if (rooms.size >= MAX_ROOMS) { const idle = [...rooms.values()].find(x => !x.clients.size); if (!idle) return no('This server is running its maximum number of worlds.'); idle.close(); rooms.delete(idle.code); } r = new Room(code); rooms.set(code, r); console.log('room', code); }
  if (r.clients.size >= MAX_CREW) return no('That crew already has four players.'); r.join(ws, name);
});
setInterval(() => { for (const [c, r] of rooms) if (!r.clients.size && Date.now() - r.emptySince > 30 * 60e3) { r.close(); rooms.delete(c); } }, 60e3).unref();
srv.listen(PORT, () => { console.log(`Muddy Crew: http://localhost:${PORT}`); for (const a of Object.values(os.networkInterfaces()).flat()) if (a.family === 'IPv4' && !a.internal) console.log(`  same network: http://${a.address}:${PORT}`); });
