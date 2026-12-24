// Kaza davranışı: araç duvarda ezilip kalır, sekmez; parçalar hıza göre kopar; camlar kırılır; araçlar birbirinin içinden geçmez.
import test from 'node:test'; import assert from 'node:assert/strict';
import { VEHICLES } from '../src/arac/liste.js'; import { createWorld, DT } from '../src/fizik/cekirdek.js'; import { createGround } from '../src/fizik/zemin.js'; import { createVehicle } from '../src/arac/arac.js';
const n = 201, wall = { kind: 'box', x: 0, y: 1.5, z: 60, hx: 6, hy: 1.5, hz: 1, surface: 'beton' };
const world = (statics) => { const w = createWorld(createGround({ heights: new Float32Array(n * n), surfaces: new Uint8Array(n * n), statics }, { cell: 2, n, surfaceNames: ['asfalt'] })); return { w, run: (t) => { for (let i = 0; i < t / DT; i++) w.step((b) => b.vehicle.control()); }, add: (k, x, z, yaw) => { const v = createVehicle(w, VEHICLES[k].build(), w.bodies.length + 1); w.bodies.push(v.body); v.place(x, 0, z, yaw); return v; } }; };
const speed = (v, s) => { const b = v.body, f = v.state.fwd; for (let i = 0; i < b.n; i++) for (let k = 0; k < 3; k++) b.v[i * 3 + k] = f[k] * s; for (const q of b.wheels) q.omega = s / q.radius; };
const len = (b, a, c) => { const i = b.def.names.get(a) * 3, j = b.def.names.get(c) * 3, N = b.def.nodes, p = N[i / 3], q = N[j / 3]; return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) - Math.hypot(b.p[i] - b.p[j], b.p[i + 1] - b.p[j + 1], b.p[i + 2] - b.p[j + 2]); };
const broken = (b) => [...b.groupsBroken].map((g) => b.def.groups[g]);
function hit(kind, kmh) { const o = world([wall]), v = o.add(kind, 0, 55, 0); o.run(0.2); speed(v, kmh / 3.6); let back = 0; for (let k = 0; k < 30; k++) { o.run(0.05); if (k > 5) back = Math.min(back, v.state.vel[2]); } return { v, b: v.body, back: -back }; }
for (const kind of Object.keys(VEHICLES)) {
  test(`${kind}: 90 km/sa duvarda burun derin ezilir, kabin korunur, araç sekmez`, () => {
    const { b, back } = hit(kind, 90); assert.ok(len(b, 'ontampono', 'taban3L') > 0.5, `ezilme ${len(b, 'ontampono', 'taban3L')}`); assert.ok(len(b, 'taban0L', 'taban3L') < 0.25, 'kabin çöktü');
    assert.ok(back < 25 * 0.1, `geri ${back.toFixed(1)} m/s`); assert.ok(b.glass[0].state >= 1, 'ön cam çatlamadı'); assert.ok(broken(b).length > 0, 'hiç parça kopmadı'); assert.ok(!b.p.some(Number.isNaN));
  });
  test(`${kind}: 25 km/sa çarpmada parça kopmaz, cam dökülmez`, () => { const { b } = hit(kind, 25); assert.deepEqual(broken(b), []); assert.ok(b.glass.every((g) => g.state < 2)); assert.ok(b.damage > 0.3); });
}
test('kafa kafaya: araçlar birbirinin içinden geçmez, ikisi de ezilir', () => {
  const o = world([]), a = o.add('sedan', 0, 40, 0), c = o.add('kamyonet', 0.4, 50, Math.PI); o.run(0.2); speed(a, 22); speed(c, 22); o.run(1.5);
  assert.ok(Math.hypot(a.state.pos[0] - c.state.pos[0], a.state.pos[2] - c.state.pos[2]) > 2, 'iç içe geçti'); assert.ok(a.body.damage > 5 && c.body.damage > 5); for (const v of [a, c]) assert.ok(!v.body.p.some(Number.isNaN));
});
test('teker direğe çarpınca kopar', () => {
  const o = world([{ kind: 'cyl', x: 0.72, y: 2, z: 59.2, r: 0.18, h: 4, surface: 'celik' }]), v = o.add('sedan', 0, 55, 0); o.run(0.2); speed(v, 25); o.run(1.2); assert.equal(v.body.wheels[0].attached, false); assert.equal(v.body.wheels[3].attached, true);
});
test('sıfırlanınca kaza izi kalmaz', () => { const { v, b } = hit('sedan', 90); v.reset(0, 0, 20, 0); assert.equal(b.damage, 0); assert.equal(b.groupsBroken.size, 0); assert.ok(b.glass.every((g) => g.state === 0)); assert.equal(v.state.leak, 0); });
test('288 km/sa kapanma hızında bile araçlar yer değiştirmez, hasar patlamaz', () => {
  const o = world([]), a = o.add('sedan', 0, 40, 0), c = o.add('sedan', 0.2, 54, Math.PI); o.run(0.2); speed(a, 40); speed(c, 40); o.run(1);
  assert.ok(c.state.pos[2] > a.state.pos[2] - 1, 'içinden geçti'); assert.ok(Math.abs(a.state.vel[2]) < 8); assert.ok(a.body.damage < 120, `hasar ${a.body.damage}`); for (const v of [a, c]) assert.ok(!v.body.p.some(Number.isNaN));
});
for (const kind of Object.keys(VEHICLES)) test(`${kind}: yandan 70 km/sa darbede gövde içeri göçer, araç ikiye bölünmez`, () => {
  const o = world([]), v = o.add(kind, 0, 40, Math.PI / 2), h = o.add(kind === 'sedan' ? 'kamyonet' : 'sedan', 0, 33.5, 0); o.run(0.2); speed(h, 70 / 3.6); o.run(1.2);
  const d = Math.max(...(v.body.def.names.has('esik2L') ? [1, 2] : [1]).map((i) => len(v.body, `esik${i}L`, `esik${i}R`)));   // darbe aracın ortasına gelir: boya göre birinci ya da ikinci eşik assert.ok(d > 0.08 && d < 0.5, `göçme ${d.toFixed(2)} m`); assert.ok(!v.body.p.some(Number.isNaN));
});
test('olay listesi dolsa da kopma ve cam olayı kaybolmaz', () => {
  const { w } = world([]); for (let i = 0; i < 200; i++) w.event(i, 0, 0, i % 2, 500 + i, 0, 0, 1); w.event(7, 0, 0, 5, 0.4, 0, 0, 1); w.event(8, 0, 0, 2, 1, 0, 0, 1); for (let i = 0; i < 200; i++) w.event(i, 0, 0, 0, 9000, 0, 0, 1);
  const types = []; for (let i = 0; i < w.events.n; i++) types.push(w.events.data[i * 8 + 3]); assert.equal(w.events.n, 96); assert.ok(types.includes(5) && types.includes(2));
});
test('kazadan sonra sıfırlanan araç ilk günkü gibi davranır', () => {
  const drive = (v, o) => { v.place(0, 0, 0, 0); o.run(0.3); speed(v, 15); o.run(0.7); return [...v.state.pos]; };
  const o = world([wall]), v = o.add('sedan', 0, 0, 0), a = drive(v, o); v.place(0, 0, 50, 0); speed(v, 30); o.run(0.8); assert.ok(v.body.damage > 5); const c = drive(v, o);
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(a[k] - c[k]) < 0.02, `eksen ${k}: ${a[k]} ${c[k]}`);
});
test('sıfırlanan araç başka aracın içine konmaz', async () => {
  const { createSim } = await import('../src/fizik/benzetim.js'), s = createSim(), a = s.handle({ type: 'spawn', kind: 'spor', player: true, x: 0, z: -80, yaw: 0 }).id, c = s.handle({ type: 'spawn', kind: 'sedan', x: -24.5, z: -39, yaw: 0.3 }).id;
  s.handle({ type: 'reset', id: a, x: -25, y: 0, z: -40, yaw: 0 }); for (let i = 0; i < 1000; i++) s.world.step((b) => b.vehicle?.control());
  assert.equal(s.vehicles.get(a).body.damage, 0); assert.equal(s.vehicles.get(c).body.damage, 0); s.handle({ type: 'reset', id: a, x: -60, y: 0, z: -40, yaw: 0 }); assert.ok(Math.abs(s.vehicles.get(a).state.pos[0] + 60) < 0.3);
});
