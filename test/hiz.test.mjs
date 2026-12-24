// Kaza hesabı gerçek zamandan hızlı olmalı. Süre ölçer: başka testlerle aynı anda çalıştırma.
import test from 'node:test'; import assert from 'node:assert/strict';
import { VEHICLES } from '../src/arac/liste.js'; import { createWorld, DT } from '../src/fizik/cekirdek.js'; import { createGround } from '../src/fizik/zemin.js'; import { createVehicle } from '../src/arac/arac.js';
const n = 201, wall = { kind: 'box', x: 0, y: 1.5, z: 60, hx: 6, hy: 1.5, hz: 1, surface: 'beton' };
const world = (statics) => { const w = createWorld(createGround({ heights: new Float32Array(n * n), surfaces: new Uint8Array(n * n), statics }, { cell: 2, n, surfaceNames: ['asfalt'] })); return { w, run: (t) => { for (let i = 0; i < t / DT; i++) w.step((b) => b.vehicle.control()); }, add: (k, x, z, yaw) => { const v = createVehicle(w, VEHICLES[k].build(), w.bodies.length + 1); w.bodies.push(v.body); v.place(x, 0, z, yaw); return v; } }; };
const speed = (v, s) => { const b = v.body, f = v.state.fwd; for (let i = 0; i < b.n; i++) for (let k = 0; k < 3; k++) b.v[i * 3 + k] = f[k] * s; for (const q of b.wheels) q.omega = s / q.radius; };
test('ağır kafa kafaya kazada 1 s benzetim 1 s içinde biter', () => {
  const o = world([]), a = o.add('sedan', 0, 40, 0), c = o.add('sedan', 0.2, 54, Math.PI); o.run(0.2); speed(a, 40); speed(c, 40);
  const t0 = performance.now(); o.run(1); const ms = performance.now() - t0; assert.ok(ms < 1000, `${ms.toFixed(0)} ms`);
});
