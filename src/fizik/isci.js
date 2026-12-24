// Web Worker: ana iş parçacığı her karede 'tick' yollar, burası adımları koşar ve durumu geri verir.
import { createSim } from './benzetim.js';
import { createDriver } from './surucu.js';
let sim = null; const pool = [];
self.onmessage = ({ data: m }) => {
  if (m.type === 'init') { sim = createSim({ createDriver }); self.postMessage({ type: 'ready', props: sim.props.map((b) => ({ id: b.id, kind: b.kind })) }); return; }
  if (!sim) return;
  if (m.type === 'batch') { for (const q of m.list) { const r = sim.handle(q); if (r) self.postMessage(r); } return; }
  if (m.type !== 'tick') { const r = sim.handle(m); if (r) self.postMessage(r); return; }
  if (m.recycle) pool.push(...m.recycle);
  const p = sim.vehicles.get(sim.player); if (p && !p.driver) Object.assign(p.input, m.input);
  const t0 = performance.now(), ev = sim.world.events; ev.n = 0;
  const steps = m.dt > 0 ? sim.run(m.dt) : 0, bodies = [], move = [];
  for (const b of sim.world.bodies) {
    if (b.asleep && b.sent && !m.all) continue; b.sent = true;
    let a = null; for (let i = 0; i < pool.length; i++) if (pool[i].length === b.n * 3) { a = pool.splice(i, 1)[0]; break; } a ||= new Float32Array(b.n * 3); a.set(b.p); move.push(a.buffer);
    const o = { id: b.id, kind: b.kind, p: a, damage: b.damage, broken: b.broken, strain: null };
    if (b.damage !== b.sentDamage || m.all) { b.sentDamage = b.damage; o.strain = Float32Array.from(b.strain); o.groups = [...b.groupsBroken]; }
    if (b.glassRev !== b.sentGlass || m.all) { b.sentGlass = b.glassRev; o.glass = b.glass.map((g) => g.state); }
    const v = b.vehicle;
    if (v) {
      const s = v.state, e = v.pt.state;
      o.w = b.wheels.map((w) => [w.a, w.b, w.angle, w.omega, w.R, w.load, w.sliding, w.attached ? 1 : 0, w.burst ? 1 : 0, w.slip, w.slipAngle, w.surface]);
      o.v = { pos: [...s.pos], fwd: [...s.fwd], up: [...s.up], left: [...s.left], vel: [...s.vel], speed: s.speed, side: s.side, yawRate: s.yawRate, g: [s.gx, s.gy, s.gz], steer: s.steer, input: { ...v.input }, ai: !!v.driver,
        rpm: e.rpm, gear: e.gear, gearLabel: e.gearLabel, mode: e.mode, throttle: e.throttle, boost: e.boost, torque: e.engineTorque, power: e.power, stalled: e.stalled, ignition: e.ignition, limiter: e.limiter, coolant: e.coolant, oil: e.oil, brakeTemp: Array.from(e.brakeTemp), fuel: e.fuel, leak: s.leak, engineDamage: e.damage, abs: e.absActive, tc: e.tcActive, esc: e.escActive };
    }
    bodies.push(o);
  }
  self.postMessage({ type: 'frame', bodies, events: ev.data.slice(0, ev.n * 8), steps, ms: performance.now() - t0, player: sim.player }, move);
};
