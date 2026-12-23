import { World } from '../server/world.js';
// a clear, level spot with one tree of a chosen kind and size on it
export function yard(n = 1) { const w = new World(), D = w.T.depot; for (const o of [...w.bodies]) if (Math.hypot(o.b.translation().x - D.x, o.b.translation().z - D.z) < 45) w.removeBody(o); const crew = Array.from({ length: n }, (_, i) => w.addPlayer(i + 1, 'P' + i)); const run = (s, f) => { for (let i = 0; i < s * 60; i++) { f?.(); w.step(); } }; return { w, D, crew, run, p: crew[0] }; }
export const tree = (w, x, z, kind, r) => { const t = w.plant(9000 + w.trees.length, x, z, kind, 0.5, 0); t.r = r; w.standCollider(t); return t; };
export const put = (w, p, x, z) => { p.b.setTranslation({ x, y: w.T.heightAt(x, z) + 0.95, z }, true); p.b.setLinvel({ x: 0, y: 0, z: 0 }, true); };
export const drive = (w, type, x, z, yaw, p) => { w.vehicles.forEach(v => v.b.setEnabled(false)); w.vehicles = []; const v = w.addVehicle(type, x, z, yaw); p.b.setEnabled(false); p.veh = v; v.driver = p; return v; };
