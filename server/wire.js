import zlib from 'node:zlib';
// Some roads to the players (Cloudflare tunnels, for one) drop the compression that browsers and servers agree on, and the game then needs three times the bandwidth.
// For those the server packs everything into one deflate stream itself: [kind, length] + message, over and over. client/wire.js takes it apart again.
export function squeeze(ws) {
  const send = ws.send.bind(ws), close = ws.close.bind(ws), z = zlib.createDeflateRaw({ level: 1, chunkSize: 65536 }); let due = false, over = false;
  const push = () => { due = false; if (!over) z.flush(zlib.constants.Z_SYNC_FLUSH); }; send('z'); z.on('data', b => { if (ws.readyState === 1) send(b); }); z.on('error', e => { console.error('wire', e.message); ws.terminate(); }); ws.on('close', () => { over = true; z.destroy(); });
  ws.send = d => { if (over || ws.readyState !== 1) return; const text = typeof d === 'string', b = text ? Buffer.from(d) : Buffer.isBuffer(d) ? d : ArrayBuffer.isView(d) ? Buffer.from(d.buffer, d.byteOffset, d.byteLength) : Buffer.from(d), h = Buffer.alloc(5); h[0] = text ? 1 : 2; h.writeUInt32LE(b.length, 1); z.write(h); z.write(b); if (!due) { due = true; setImmediate(push); } };
  ws.close = (...a) => { if (over) return close(...a); over = true; z.flush(zlib.constants.Z_SYNC_FLUSH, () => close(...a)); };
}
