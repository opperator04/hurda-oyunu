import test from 'node:test'; import assert from 'node:assert/strict';
import { VEHICLES } from '../src/arac/liste.js'; import { createWorld, DT } from '../src/fizik/cekirdek.js'; import { createGround } from '../src/fizik/zemin.js'; import { createVehicle } from '../src/arac/arac.js';
const n = 201, flat = (statics = []) => createGround({ heights: new Float32Array(n * n), surfaces: new Uint8Array(n * n), statics }, { cell: 2, n, surfaceNames: ['asfalt'] });
const start = (kind, statics, z = 50) => { const w = createWorld(flat(statics)), v = createVehicle(w, VEHICLES[kind].build(), 1); w.bodies.push(v.body); v.place(0, 0, z, 0); return { v, b: v.body, run: (t) => { for (let i = 0; i < t / DT; i++) w.step((b) => b.vehicle.control()); } }; };
/* Her düğümün gövde takımına göre yerinden kayması */
function drift(b) {
  const N = b.def.nodes, P = (i) => [b.p[i * 3], b.p[i * 3 + 1], b.p[i * 3 + 2]], ids = N.map((q, i) => i).filter((i) => N[i].part === 'govde'), out = {};
  const c = [0, 0, 0], r = [0, 0, 0]; for (const i of ids) { const p = P(i), q = [N[i].x, N[i].y, N[i].z]; for (let k = 0; k < 3; k++) { c[k] += p[k] / ids.length; r[k] += q[k] / ids.length; } }
  let num = 0, den = 0; for (const i of ids) { const p = P(i), dy = p[1] - c[1], dz = p[2] - c[2], y = N[i].y - r[1], z = N[i].z - r[2]; num += dy * z - dz * y; den += dy * y + dz * z; } const a = Math.atan2(num, den), C = Math.cos(a), S = Math.sin(a);
  N.forEach((q, i) => { if (!q.part || /^aski/.test(q.part)) return; const p = P(i), dy = p[1] - c[1], dz = p[2] - c[2], e = Math.hypot(p[0] - c[0] - (q.x - r[0]), C * dy - S * dz - (q.y - r[1]), S * dy + C * dz - (q.z - r[2])); out[q.part] = Math.max(out[q.part] || 0, e); });
  return out;
}
for (const kind of Object.keys(VEHICLES)) test(`${kind}: dururken şeklini korur, hasar almaz`, () => {
  const { b, v, run } = start(kind); run(2); const d = drift(b);
  for (const [part, e] of Object.entries(d)) assert.ok(e < 0.02, `${part} ${(e * 1000).toFixed(0)} mm kaydı`);
  assert.equal(b.broken, 0); assert.ok(!b.p.some(Number.isNaN));
});
for (const kind of Object.keys(VEHICLES)) test(`${kind}: 20 m/s duvara çarpınca burun ezilir, hücre ayakta kalır`, () => {
  const { b, run } = start(kind, [{ kind: 'box', x: 0, y: 1.5, z: 60, hx: 6, hy: 1.5, hz: 1, surface: 'beton' }], 54); run(0.3); for (let i = 0; i < b.n; i++) b.v[i * 3 + 2] = 20; for (const q of b.wheels) q.omega = 20 / q.radius;
  run(0.8); assert.ok(b.damage > 1, `hasar ${b.damage}`); assert.ok(!b.p.some(Number.isNaN)); const d = drift(b); assert.ok(Math.max(...Object.values(d)) > 0.15);
});
/* Jöle denetimi: gövde boyları giderken milimetre düzeyinde kalmalı */
for (const kind of Object.keys(VEHICLES)) test(`${kind}: gaz, viraj ve frende gövde esnemez`, () => {
  const { b, v, run } = start(kind, [], -80), N = b.def.nodes, pairs = []; run(1);
  const core = N.map((q, i) => i).filter((i) => N[i].part === 'govde');
  N.forEach((q, i) => { if (!q.part || /^aski|govde|motor/.test(q.part)) return; const far = [...core].sort((a, c) => Math.hypot(N[c].x - q.x, N[c].y - q.y, N[c].z - q.z) - Math.hypot(N[a].x - q.x, N[a].y - q.y, N[a].z - q.z)); for (const j of [far.at(-1), far.at(-4), far.at(-9)]) pairs.push([i, j, Math.hypot(N[i].x - N[j].x, N[i].y - N[j].y, N[i].z - N[j].z)]); });
  let worst = 0, who = ''; const look = () => { for (const [i, j, L] of pairs) { const e = Math.abs(Math.hypot(b.p[i * 3] - b.p[j * 3], b.p[i * 3 + 1] - b.p[j * 3 + 1], b.p[i * 3 + 2] - b.p[j * 3 + 2]) - L); if (e > worst) { worst = e; who = N[i].name; } } };
  const drive = (t, o) => { Object.assign(v.input, o); for (let k = 0; k < t / 0.02; k++) { run(0.02); look(); } };
  drive(4, { throttle: 1, brake: 0, steer: 0 }); drive(1.5, { throttle: 0.4, steer: 0.6 }); drive(1.5, { throttle: 0, brake: 1, steer: 0 });
  assert.ok(worst < 0.02, `${who} ${(worst * 1000).toFixed(0)} mm oynadı`); assert.ok(b.damage < 0.01, `hasar ${b.damage}`);
});
