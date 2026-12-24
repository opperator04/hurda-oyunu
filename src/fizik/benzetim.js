// Bütün dünya: araçlar, eşyalar, sürücüler. İşçi bunu çalıştırır; Node testleri doğrudan kullanır.
import { createWorld, createBody, placeBody, resetBody, DT } from './cekirdek.js';
import { createGround } from './zemin.js';
import { vegetationStatics } from '../dunya/bitki.js';
import { createMap, CELL, N, SURFACES } from '../dunya/harita.js';
import { createVehicle } from '../arac/arac.js';
import { VEHICLES } from '../arac/liste.js';
import { PROPS } from '../arac/esyalar.js';

export function createSim({ map = createMap(), createDriver = null } = {}) {
  const grid = { cell: CELL, n: N, surfaceNames: SURFACES }, trunks = vegetationStatics(map, createGround(map, grid).height);
  const ground = createGround({ ...map, statics: [...map.statics, ...trunks] }, grid);
  const world = createWorld(ground), vehicles = new Map(), props = [], defs = {}; let next = 1, grab = null, rest = 0;
  const sim = { map, ground, world, vehicles, props, player: 0, load: 0, handle, run };
  for (const p of map.props) addProp(p.kind, p.x, p.z, p.yaw);
  function addProp(kind, x, z, yaw, y = 0) {
    const b = createBody(defs[kind] ||= PROPS[kind](), next++); placeBody(b, x, y, z, yaw, ground); b.home = [x, z, yaw]; b.canSleep = true; b.asleep = y === 0; world.bodies.push(b); props.push(b);
    // uyuyanların kutusu bir kez hesaplanır ki yaklaşan araç onları uyandırsın
    bounds(b); return b;
  }
  function bounds(b) { const o = b.box; o[0] = o[1] = o[2] = Infinity; o[3] = o[4] = o[5] = -Infinity; for (let i = 0; i < b.n; i++) for (let k = 0; k < 3; k++) { const v = b.p[i * 3 + k]; if (v < o[k]) o[k] = v; if (v > o[k + 3]) o[k + 3] = v; } }
  function spawn(m) {
    const def = defs[m.kind] ||= VEHICLES[m.kind].build(), v = createVehicle(world, def, next++);
    v.place(m.x, m.y || 0, m.z, m.yaw || 0); bounds(v.body); world.bodies.unshift(v.body); vehicles.set(v.id, v);
    if (m.driver === 'park') { v.input.handbrake = 1; v.pt.selectGear(0); v.body.canSleep = true; v.driver = () => { v.input.handbrake = 1; v.input.throttle = v.input.brake = 0; }; } else if (m.driver && createDriver) v.driver = createDriver(sim, v, m.driver);
    if (m.player) sim.player = v.id;
    return v;
  }
  // Sıfırlanan araç başka bir aracın içine konmasın: yakındaki ilk boş yere kayar
  function makeRoom(v) {
    const near = [], [x, , z] = v.state.pos, f = [...v.state.fwd], yaw = Math.atan2(f[0], f[2]);
    for (const [ahead, side] of [[0, 0], [-7, 0], [7, 0], [0, 3.5], [0, -3.5], [-14, 0], [14, 0], [-7, 3.5], [-7, -3.5], [7, 3.5], [7, -3.5]]) {
      if (ahead || side) v.reset(x + f[0] * ahead + f[2] * side, 0, z + f[2] * ahead - f[0] * side, yaw);
      const a = v.body.box; bounds(v.body);
      const hit = [...vehicles.values()].some((q) => { if (q === v) return false; bounds(q.body); const b = q.body.box; return a[0] < b[3] + 0.3 && a[3] > b[0] - 0.3 && a[2] < b[5] + 0.3 && a[5] > b[2] - 0.3 && a[1] < b[4] && a[4] > b[1]; });
      if (!hit && ((!ahead && !side) || !ground.query(a[0], a[1] + 0.3, a[2], a[3], a[4], a[5], near))) return;
    }
    v.reset(x, 0, z, yaw);
  }
  function remove(id) { const v = vehicles.get(id); if (!v) return; vehicles.delete(id); world.bodies.splice(world.bodies.indexOf(v.body), 1); if (grab?.b === v.body) grab = null; }
  function handle(m) {
    const v = vehicles.get(m.id ?? sim.player);
    switch (m.type) {
      case 'spawn': { const r = spawn(m); return { type: 'spawned', id: r.id, kind: m.kind, player: !!m.player, tag: m.tag }; }
      case 'prop': { const b = addProp(m.kind, m.x, m.z, m.yaw || 0, m.y || 0.01); b.asleep = false; return { type: 'prop', id: b.id, kind: m.kind }; }
      case 'remove': remove(m.id); return { type: 'removed', id: m.id };
      case 'player': sim.player = m.id; for (const q of vehicles.values()) { if (!q.driver) Object.assign(q.input, { throttle: 0, brake: 0, steer: 0, handbrake: q.id === m.id ? 0 : 1 }); } break;
      case 'reset': if (v) { v.reset(m.x, m.y, m.z, m.yaw); makeRoom(v); } break;
      case 'hiz': if (v) { const b = v.body, f = v.state.fwd; for (let i = 0; i < b.n; i++) for (let k = 0; k < 3; k++) b.v[i * 3 + k] = f[k] * m.value; b.wheels.forEach((w, i) => { w.omega = m.value / w.radius; if (v.pt.omega) v.pt.omega[i] = w.omega; }); } break;   // sınama: anında hız
      case 'resetProps': for (const b of props) { if (!b.home) continue; resetBody(b); placeBody(b, b.home[0], 0, b.home[1], b.home[2], ground); b.asleep = true; bounds(b); } break;
      case 'driver': if (v) { v.driver = m.mode && createDriver ? createDriver(sim, v, m.mode) : null; if (!v.driver) Object.assign(v.input, { throttle: 0, brake: 0, steer: 0, handbrake: 1 }); } break;
      case 'gravity': world.gravity = m.value; for (const b of world.bodies) world.wake(b); break;
      case 'gearbox': v?.pt.setGearboxMode(m.mode); break;
      case 'shift': v?.pt.shift(m.dir); break;
      case 'aids': v?.pt.setAids(m); if (v && m.assist !== undefined) v.assist = m.assist; break;
      case 'ignition': v?.pt.toggleIgnition(); break;
      case 'grab': {                        // fareyle düğüm tutma
        if (m.node == null) { grab = null; break; }
        const b = world.bodies.find((q) => q.id === m.body); if (!b) break; world.wake(b);
        grab = { b, n: m.node, x: m.x, y: m.y, z: m.z }; break;
      }
      case 'boom': if (v) { const b = v.body; for (const w of b.wheels) if (m.what === 'lastik' && !w.burst) { w.burst = true; w.pressure = 0; world.event(w.cx, w.cy, w.cz, 3, 1, 0, 0, b.id); }
        if (m.what === 'parcala') for (let g = 1; g < b.def.groups.length; g++) if (!/^aski/.test(b.def.groups[g])) world.breakGroup(b, g);
        if (m.what === 'firlat') for (let i = 0; i < b.n; i++) { b.v[i * 3 + 1] += 11; b.v[i * 3] += (b.p[i * 3 + 1] - v.state.pos[1]) * 1.4; } } break;
      default: break;
    }
    return null;
  }
  function hook(b) {
    if (b.vehicle) b.vehicle.control();
    if (grab && grab.b === b) {
      const k = grab.n * 3, { p, v, f } = b, dx = grab.x - p[k], dy = grab.y - p[k + 1], dz = grab.z - p[k + 2], M = Math.min(b.mass, 1500), K = M * 22, D = M * 5, F = Math.hypot(dx, dy, dz) * K, lim = M * 40, s = F > lim ? lim / F : 1;
      // kuvvet komşulara da yayılır ki tek düğüm kopmasın
      const L = b.pull?.n === grab.n ? b.pull.l : (b.pull = { n: grab.n, l: nearest(b, grab.n, Math.min(8, b.n)) }).l;
      for (const i of L) { const j = i * 3; f[j] += (dx * K * s - v[j] * D) / L.length; f[j + 1] += (dy * K * s - v[j + 1] * D) / L.length; f[j + 2] += (dz * K * s - v[j + 2] * D) / L.length; }
    }
  }
  function nearest(b, n, c) { const d = (i) => (b.q[i * 3] - b.q[n * 3]) ** 2 + (b.q[i * 3 + 1] - b.q[n * 3 + 1]) ** 2 + (b.q[i * 3 + 2] - b.q[n * 3 + 2]) ** 2; return [...Array(b.n).keys()].sort((x, y) => d(x) - d(y)).slice(0, c); }
  function run(dt) {
    rest += dt; const n = Math.min(200, Math.floor(rest / DT + 1e-6)); rest = Math.max(0, Math.min(DT, rest - n * DT));
    for (const v of vehicles.values()) v.driver?.(n * DT);
    for (let i = 0; i < n; i++) world.step(hook);
    return n;
  }
  return sim;
}
