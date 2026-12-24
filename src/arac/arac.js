// Gövde + aktarma + direksiyon: sürülebilir araç. İşçide ve Node'da çalışır.
import { createBody, placeBody, resetBody, DT } from '../fizik/cekirdek.js';
import { createPowertrain, PRESETS } from '../fizik/aktarma.js';

export function createVehicle(world, def, id) {
  const b = createBody(def, id), pt = createPowertrain(PRESETS[def.power]), P = b.p, V = b.v, ref = def.ref;
  const input = { throttle: 0, brake: 0, handbrake: 0, steer: 0, clutch: 0 };       // ham istek (-1..1 direksiyon)
  const drive = { throttle: 0, brake: 0, handbrake: 0, steer: 0, clutch: 0 };       // aktarmaya giden
  const ws = { slipRatio: new Float64Array(4), load: new Float64Array(4), speed: 0, yawRate: 0, lateralAccel: 0, steerAngle: 0 }, road = new Float64Array(4);
  const hubs = b.wheels.map((w) => [w.t, w.l]);
  const s = { fwd: new Float64Array(3), left: new Float64Array(3), up: new Float64Array(3), pos: new Float64Array(3), vel: new Float64Array(3), speed: 0, side: 0, yawRate: 0, gx: 0, gy: 0, gz: 0, steer: 0, dist: 0, parked: true, leak: 0, radiator: 0, engineHurt: 0 };
  let sine = 0, tick = 0, pf = 0, ps = 0, pu = 0;
  const self = { id, body: b, def, pt, input, state: s, place, reset, control, assist: true, driver: null };
  b.canSleep = false; b.vehicle = self;

  function place(x, y, z, yaw) { resetBody(b); placeBody(b, x, y, z, yaw, world.ground); resetDrive(); self.home = [x, z, yaw]; }
  function resetDrive() { pt.reset(); for (let i = 0; i < 4; i++) pt.setWheelAttached(i, true); self.hold = 0; s.steer = 0; sine = 0; s.leak = 0; s.radiator = 0; s.engineHurt = 0; frame(); pf = ps = pu = 0; s.gx = s.gy = s.gz = 0; }
  function reset(x, y, z, yaw) { place(x ?? s.pos[0], y ?? 0, z ?? s.pos[2], yaw ?? Math.atan2(s.fwd[0], s.fwd[2])); }

  function frame() {
    const a = ref.back * 3, c = ref.back2 * 3, d = ref.front * 3, e = ref.front2 * 3;      // a sol arka, c sağ arka
    let fx = P[d] + P[e] - P[a] - P[c], fy = P[d + 1] + P[e + 1] - P[a + 1] - P[c + 1], fz = P[d + 2] + P[e + 2] - P[a + 2] - P[c + 2]; const L = Math.hypot(fx, fy, fz) + 1e-9; fx /= L; fy /= L; fz /= L;
    let lx = P[a] + P[d] - P[c] - P[e], ly = P[a + 1] + P[d + 1] - P[c + 1] - P[e + 1], lz = P[a + 2] + P[d + 2] - P[c + 2] - P[e + 2]; const q = lx * fx + ly * fy + lz * fz; lx -= q * fx; ly -= q * fy; lz -= q * fz; const M = Math.hypot(lx, ly, lz) + 1e-9; lx /= M; ly /= M; lz /= M;
    s.fwd[0] = fx; s.fwd[1] = fy; s.fwd[2] = fz; s.left[0] = lx; s.left[1] = ly; s.left[2] = lz;
    s.up[0] = fy * lz - fz * ly; s.up[1] = fz * lx - fx * lz; s.up[2] = fx * ly - fy * lx;
    for (let k = 0; k < 3; k++) { s.pos[k] = (P[a + k] + P[c + k] + P[d + k] + P[e + k]) / 4; s.vel[k] = (V[a + k] + V[c + k] + V[d + k] + V[e + k]) / 4; }
    s.speed = s.vel[0] * fx + s.vel[1] * fy + s.vel[2] * fz; s.side = s.vel[0] * lx + s.vel[1] * ly + s.vel[2] * lz;
    // yaw > 0: burun sola (+X) döner
    s.yawRate = (((V[d] + V[e] - V[a] - V[c]) * lx + (V[d + 1] + V[e + 1] - V[a + 1] - V[c + 1]) * ly + (V[d + 2] + V[e + 2] - V[a + 2] - V[c + 2]) * lz)) / L;
  }
  function steer() {
    const v = Math.abs(s.speed), lock = def.steerLock; let goal = input.steer * lock;
    if (self.assist) {                       // klavye: hızda lastiğin taşıyabileceği açıyla sınırla, kaymada karşı ver
      const lim = Math.min(lock, Math.atan((2.8 * 11.5) / Math.max(4, v * v)) + 0.075);
      const beta = v > 4 && s.speed > 0 ? Math.atan2(s.side, v) : 0, over = Math.abs(beta) > 0.05 ? beta * 0.85 : 0;
      goal = Math.max(-lock, Math.min(lock, input.steer * lim + over));
    }
    const rate = (self.assist ? 2.2 / (1 + v * 0.018) : 7) * DT * 8; s.steer += Math.max(-rate, Math.min(rate, goal - s.steer));
    const n = Math.sin(s.steer), ds = n - sine; sine = n;
    if (ds) for (const w of b.wheels) if (w.steered) b.L0[w.rod] -= w.side * w.steerArm * ds;
  }
  const f = b.f;
  function control() {
    frame(); tick++;
    if (tick % 8 === 0) {
      steer();
      const lf = s.speed, ls = s.side, lu = s.vel[0] * s.up[0] + s.vel[1] * s.up[1] + s.vel[2] * s.up[2], h = 0.03;   // yavaş ortalama
      const ax = (lf - pf) / (8 * DT) - s.yawRate * ls, ay = (ls - ps) / (8 * DT) + s.yawRate * lf, az = (lu - pu) / (8 * DT); pf = lf; ps = ls; pu = lu;
      s.gx += (ax / 9.81 - s.gx) * h; s.gy += (ay / 9.81 - s.gy) * h; s.gz += (az / 9.81 + s.up[1] - s.gz) * h;
      if (pt.state.mode === 'otomatik') {    // dururken fren = geri vites
        const g = pt.state.gear, slow = Math.abs(s.speed) < 0.9;
        if (g >= 0 && slow && input.brake > 0.1 && input.throttle < 0.05) { if (++self.hold > 60) pt.selectGear(-1); }
        else if (g < 0 && slow && input.throttle > 0.1 && input.brake < 0.05) { if (++self.hold > 30) pt.selectGear(1); }
        else self.hold = 0;
      }
    }
    const back = pt.state.mode === 'otomatik' && pt.state.gear < 0;
    drive.throttle = back ? input.brake : input.throttle; drive.brake = back ? input.throttle : input.brake; drive.handbrake = input.handbrake; drive.clutch = input.clutch; drive.steer = input.steer;
    ws.speed = s.speed; ws.yawRate = s.yawRate; ws.lateralAccel = s.gy * 9.81; ws.steerAngle = s.steer;
    for (let i = 0; i < 4; i++) { const w = b.wheels[i]; ws.slipRatio[i] = w.slip; ws.load[i] = w.load; road[i] = w.road; }
    pt.step(DT, drive, road, ws);
    const T = pt.driveTorque, Q = pt.brakeTorque, l = s.left;
    let tf = T[0] + T[1], tr = T[2] + T[3];
    if (tr > 1 || tr < -1) world.torque(b, def.driveNodes, -tr * l[0], -tr * l[1], -tr * l[2]);
    if (tf > 1 || tf < -1) world.torque(b, def.driveNodesFront, -tf * l[0], -tf * l[1], -tf * l[2]);
    for (let i = 0; i < 4; i++) {
      const w = b.wheels[i]; w.omega = pt.omega[i]; w.angle = (w.angle + w.omega * DT) % (Math.PI * 2);
      if (w.attached && (Q[i] > 1 || Q[i] < -1)) {
        const a = w.a * 3, c = w.b * 3; let x = P[c] - P[a], y = P[c + 1] - P[a + 1], z = P[c + 2] - P[a + 2]; const n = -Q[i] / (Math.sqrt(x * x + y * y + z * z) + 1e-9);
        world.torque(b, hubs[i], x * n, y * n, z * n);
      }
    }
    const er = pt.engineReaction; if (er > 5 || er < -5) world.torque(b, def.engineNodes, er * s.fwd[0] * 0.2, er * s.fwd[1] * 0.2, er * s.fwd[2] * 0.2);
    // viraj demiri
    for (let k = 0; k < 2; k++) {
      const L = b.wheels[k * 2], R = b.wheels[k * 2 + 1]; if (!L.attached || !R.attached) continue;
      const d = travel(L) - travel(R), F = Math.max(-9000, Math.min(9000, def.antiRoll[k] * d)); bar(L, F); bar(R, -F);
    }
    // yere basma kuvveti
    const q = s.speed * s.speed; if (q > 60) for (let k = 0; k < 2; k++) { const N = def.downforce[k] * q / 2, set = k ? def.rearAero : def.frontAero; for (let i = 0; i < 2; i++) { const j = set[i] * 3; f[j] -= s.up[0] * N; f[j + 1] -= s.up[1] * N; f[j + 2] -= s.up[2] * N; } }
    if (tick % 40 === 0) health();
  }
  function travel(w) { const a = w.l * 3, c = w.tower * 3; return Math.hypot(P[a] - P[c], P[a + 1] - P[c + 1], P[a + 2] - P[c + 2]); }   // kısa = sıkışmış
  function bar(w, F) {                       // F > 0: bu taraf daha açık, tekeri gövdeye çek
    const a = w.l * 3, c = w.tower * 3, x = P[c] - P[a], y = P[c + 1] - P[a + 1], z = P[c + 2] - P[a + 2], k = F / (Math.sqrt(x * x + y * y + z * z) + 1e-9);
    f[a] += x * k; f[a + 1] += y * k; f[a + 2] += z * k; f[c] -= x * k; f[c + 1] -= y * k; f[c + 2] -= z * k;
  }
  const g = def.groups, gid = [0, 1, 2, 3].map((i) => ['ust', 'alt', 'yay'].map((n) => g.indexOf(`askitk${i}${n}`)));
  // Bağlantı yerindeki sac yeterince buruşunca cıvata ve menteşe sacdan sıyrılır: parça yarı asılı kalır ya da kopar
  const LIMIT = { kaputkilit: 1.2, kaputmentese: 0.95, ontamponL: 1.9, ontamponR: 1.9, ontampon: 2.2, panjur: 1.75, camurlukL: 1.45, camurlukR: 1.45, kaputon: 1.6, kaputonsol: 1.9, kaputonsag: 1.9, kaputsol: 1.25, kaputsag: 1.25,
    kapiLkilit: 0.4, kapiRkilit: 0.4, akapiLkilit: 0.4, akapiRkilit: 0.4, kapiLmentese: 0.8, kapiRmentese: 0.8, akapiLmentese: 0.8, akapiRmentese: 0.8, arkaL: 1.4, arkaR: 1.4, arkasol: 1.3, arkasag: 1.3, arkaust: 1.4, arkatamponL: 1.5, arkatamponR: 1.5, arkatamponorta: 1.9, arkatamponsol: 1.5, arkatamponsag: 1.5, arkaorta: 1.8, bagajkilit: 1.0, bagajmentese: 1.0 };
  const joints = []; { const set = new Map(); for (const e of def.beams) if (e.g && !e.soft && LIMIT[def.groups[e.g]]) { if (!set.has(e.g)) set.set(e.g, new Set()); set.get(e.g).add(e.a).add(e.b); } for (const [k, q] of set) joints.push({ g: k, limit: LIMIT[def.groups[k]], nodes: Int32Array.from(q) }); }
  function health() {
    for (const j of joints) { if (b.groupsBroken.has(j.g)) continue; let e = 0; for (let i = 0; i < j.nodes.length; i++) e += b.strain[j.nodes[i]]; if (e > j.limit * j.nodes.length) world.breakGroup(b, j.g); }
    for (let i = 0; i < 4; i++) {
      const w = b.wheels[i]; if (!w.attached) continue;
      if (b.groupsBroken.has(gid[i][0]) && b.groupsBroken.has(gid[i][1])) { w.attached = false; world.breakGroup(b, gid[i][2]); world.breakGroup(b, g.indexOf(`askitk${i}rot`)); pt.setWheelAttached(i, false); const k = w.a * 3; world.event(P[k], P[k + 1], P[k + 2], 2, 3, 0, 0, b.id); }
    }
    let r = 0; for (const n of def.radiator) r = Math.max(r, b.strain[n]);
    if (r > 1.6 && r > s.radiator + 0.4) { pt.damageRadiator(Math.min(1, (r - s.radiator) * 0.12)); s.radiator = r; s.leak = Math.min(1, s.leak + 0.35); }
    let e = 0; for (const n of def.engineNodes) e = Math.max(e, b.strain[n]);
    if (e > 0.5 && e > s.engineHurt + 0.15) { pt.damageEngine(Math.min(1, (e - s.engineHurt) * 0.3)); s.engineHurt = e; }
  }
  frame();
  return self;
}
