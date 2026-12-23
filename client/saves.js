// Unfinished games, kept in this browser. The host's computer gets a fresh copy while playing; nothing stays on the server.
const open = () => new Promise((ok, no) => { const r = indexedDB.open('muddy', 1); r.onupgradeneeded = () => r.result.createObjectStore('games', { keyPath: 'uid' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async (mode, f) => { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction('games', mode), r = f(t.objectStore('games')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } };
const KEEP = 12;
export const list = async () => { try { return ((await run('readonly', s => s.getAll())) || []).sort((a, b) => b.when - a.when); } catch { return []; } };
export const forget = uid => run('readwrite', s => s.delete(uid)).catch(() => {});
export async function put(meta, file) { await run('readwrite', s => s.put({ ...meta, when: Date.now(), file })); for (const g of (await list()).slice(KEEP)) await forget(g.uid); }
export async function send(g) { const r = await fetch('/api/restore', { method: 'POST', body: g.file }), o = await r.json(); if (!r.ok) throw new Error(o.error); return o.code; }
