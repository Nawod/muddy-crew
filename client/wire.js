import { Inflate } from 'three/examples/jsm/libs/fflate.module.js';
// Takes the stream of server/wire.js apart: every whole message goes to got(), as text or as an ArrayBuffer, in the order it was sent.
export function unsqueeze(got) {
  let have = [], size = 0; const text = new TextDecoder(), take = n => { const o = new Uint8Array(n); let at = 0; while (at < n) { const c = have[0], k = Math.min(c.length, n - at); o.set(c.subarray(0, k), at); at += k; if (k === c.length) have.shift(); else have[0] = c.subarray(k); } size -= n; return o; }; let head = null;
  const f = new Inflate(b => { if (b.length) { have.push(b); size += b.length; } for (;;) { if (!head) { if (size < 5) return; const h = take(5); head = { text: h[0] === 1, n: new DataView(h.buffer).getUint32(1, true) }; } if (size < head.n) return; const { text: t, n } = head, d = take(n); head = null; got(t ? text.decode(d) : d.buffer); } });
  return b => f.push(new Uint8Array(b));
}
