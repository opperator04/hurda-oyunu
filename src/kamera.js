// Kameralar: aracın boyuna göre kurulur; takip kameraları hızla genişler, fareyle çevrilir.
import * as THREE from 'three';
export const MODES = ['takip', 'alcak', 'uzak', 'surucu', 'kaput', 'teker', 'yan', 'yol', 'serbest'];
export const LABELS = { takip: 'Takip', alcak: 'Alçak takip', uzak: 'Uzak takip', surucu: 'Sürücü', kaput: 'Kaput', teker: 'Ön teker', yan: 'Yandan', yol: 'Yol kenarı', serbest: 'Serbest' };
// boy: araç boyunun katı; yuk: bakılan nokta (m); egim: yukarıdan bakış; fov: dururken → hızlıyken
const CHASE = { takip: { boy: 0.98, yuk: 0.98, egim: 0.150, fov: [50, 64] }, alcak: { boy: 0.80, yuk: 0.80, egim: 0.045, fov: [54, 72] }, uzak: { boy: 1.55, yuk: 1.10, egim: 0.235, fov: [48, 58] }, yan: { boy: 1.08, yuk: 0.62, egim: 0.05, fov: [46, 52] } };
const clamp = (x, m) => Math.max(-m, Math.min(m, x));
export function createCameraRig(camera, el, heightAt) {
  let mode = 0, yaw = 0, pitch = 0, who = null, fov = 50, rush = 0, road = null, lift = 0, zoom = 1, idle = 9, heading = 0, pull = 0; const pos = new THREE.Vector3(), look = new THREE.Vector3(), t = new THREE.Vector3(), f = new THREE.Vector3(), up = new THREE.Vector3(), l = new THREE.Vector3(), M = new THREE.Matrix4(), smooth = new THREE.Vector3(), free = new THREE.Vector3(), keys = new Set(); let fy = 0, fp = 0, drag = false, first = true; const rig = { shake: 0, enabled: true, get mode() { return MODES[mode]; } };
  el.addEventListener('pointerdown', (e) => { if (!rig.enabled || rig.block?.(e)) return; drag = true; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => { if (!drag) return; idle = 0; if (rig.mode === 'serbest') { fy -= e.movementX * 0.003; fp = Math.max(-1.5, Math.min(1.5, fp - e.movementY * 0.003)); } else { yaw -= e.movementX * 0.005; pitch = Math.max(-0.35, Math.min(1.3, pitch + e.movementY * 0.004)); } });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => { drag = false; });
  el.addEventListener('wheel', (e) => { if (rig.block?.(e)) return; zoom = Math.max(0.45, Math.min(4, zoom * Math.exp(e.deltaY * 0.0012))); }, { passive: true });
  addEventListener('keydown', (e) => { if (rig.enabled) keys.add(e.code); }); addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  rig.next = () => rig.set((mode + 1) % MODES.length);
  rig.set = (i) => { mode = typeof i === 'string' ? MODES.indexOf(i) : i; yaw = 0; pitch = 0; road = null; if (rig.mode === 'serbest') { free.copy(camera.position); camera.getWorldDirection(t); fy = Math.atan2(t.x, t.z); fp = Math.asin(Math.max(-1, Math.min(1, t.y))); lens(56, 1); } };
  const lens = (v, k) => { fov += (v - fov) * k; if (Math.abs(camera.fov - fov) > 0.02) { camera.fov = fov; camera.updateProjectionMatrix(); } };
  const sizes = new WeakMap(), size = (def) => { if (!sizes.has(def)) { let a = 9, b = -9; for (const n of def.nodes) { a = Math.min(a, n.z); b = Math.max(b, n.z); } sizes.set(def, b - a); } return sizes.get(def); };
  rig.snap = () => { first = true; road = null; };
  rig.update = (dt, s, view) => {
    if (rig.fixed) { camera.up.set(0, 1, 0); camera.position.fromArray(s.pos).add(t.fromArray(rig.fixed)); camera.lookAt(look.fromArray(s.pos).add(t.fromArray(rig.fixed, 3))); return; }
    if (who !== view.id) { who = view.id; first = true; yaw = 0; road = null; }
    const back = keys.has('KeyZ') ? Math.PI : 0, len = size(view.def), v = Math.hypot(s.vel[0], s.vel[1], s.vel[2]);
    idle += dt; f.fromArray(s.fwd); up.fromArray(s.up); l.fromArray(s.left); pos.fromArray(s.pos);
    const kind = rig.mode;
    if (kind === 'serbest') { const v = (keys.has('ShiftLeft') ? 40 : 12) * dt; t.set(Math.sin(fy) * Math.cos(fp), Math.sin(fp), Math.cos(fy) * Math.cos(fp)); if (keys.has('ArrowUp')) free.addScaledVector(t, v); if (keys.has('ArrowDown')) free.addScaledVector(t, -v); l.set(t.z, 0, -t.x).normalize(); if (keys.has('ArrowLeft')) free.addScaledVector(l, v); if (keys.has('ArrowRight')) free.addScaledVector(l, -v); camera.position.copy(free); camera.up.set(0, 1, 0); camera.lookAt(look.copy(free).add(t)); return; }
    rush += (Math.min(1, v / 55) - rush) * (1 - Math.exp(-dt * 2.2)); const cut = first ? 1 : 1 - Math.exp(-dt * 6);
    const N = view.def.nodes, R = view.def.ref, ry = N[R.back].y, rz = (N[R.back].z + N[R.front].z) / 2;
    const seat = (e) => { camera.position.copy(pos).addScaledVector(l, e[0]).addScaledVector(up, e[1] - ry).addScaledVector(f, e[2] - rz); camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 0.12); };
    if (idle > 2.5) { yaw *= Math.exp(-dt * 2.4); if (v > 5) pitch *= Math.exp(-dt * 1.5); }
    if (kind === 'surucu' || kind === 'kaput') {
      const inside = kind === 'surucu'; seat(inside ? view.def.eye : view.def.hoodEye || [0, 1.02, 0.95]);
      // baş, ivmeyle birkaç santim oynar
      if (inside) camera.position.addScaledVector(l, clamp(-s.g[1] * 0.02, 0.035)).addScaledVector(f, clamp(-s.g[0] * 0.025, 0.04));
      t.copy(f).applyAxisAngle(up, yaw + back).addScaledVector(up, (inside ? -0.075 : -0.05) - pitch * 0.8); camera.up.copy(up); camera.lookAt(look.copy(camera.position).add(t)); lens(inside ? 60 + rush * 6 : 58 + rush * 12, cut); first = false; return;
    }
    if (kind === 'teker') { const q = view.def.wheels[0]; seat([(N[q.a].x + N[q.b].x) / 2 + 0.62, 0.72, N[q.a].z - 1.55]); t.copy(f).addScaledVector(l, -0.20).addScaledVector(up, -0.17).applyAxisAngle(up, yaw); camera.up.copy(up); camera.lookAt(look.copy(camera.position).add(t)); lens(62, cut); first = false; return; }
    if (kind === 'yol') { // yol kenarında bekleyen kamera: araç geçince ileride yeni yer seçer
      if (!road || road.distanceTo(pos) > 62 || (v > 3 && t.copy(pos).sub(road).dot(f) > 24)) { const d = clamp(12 + v * 1.5, 46), side = road && road.side < 0 ? 1 : -1; road = new THREE.Vector3(pos.x + f.x * d + l.x * side * 6.5, 0, pos.z + f.z * d + l.z * side * 6.5); road.side = side; road.y = heightAt(road.x, road.z) + 1.15; }
      camera.position.copy(road); look.copy(pos); look.y += 0.45; camera.up.set(0, 1, 0); camera.lookAt(look); lens(clamp(2 * Math.atan(len * 0.85 / Math.max(4, road.distanceTo(pos))) * 57.3, 62), cut); first = false; return;
    }
    const C = CHASE[kind], sp = Math.hypot(s.vel[0], s.vel[2]); let want = Math.atan2(f.x, f.z);
    // savrulurken gidilen yönle aracın baktığı yön arasında durur
    if (sp > 3 && s.speed > 0) { let e = Math.atan2(s.vel[0], s.vel[2]) - want; e = Math.atan2(Math.sin(e), Math.cos(e)); want += e * 0.55 * Math.min(1, (sp - 3) / 6); }
    let d = want - heading; d = Math.atan2(Math.sin(d), Math.cos(d)); if (first) { heading = want; smooth.copy(pos); pull = 0; lift = 0; } else heading += d * (1 - Math.exp(-dt * (up.y > 0.3 ? 5.5 : 0.5)));
    pull += (clamp(s.g[0] * 0.35, 0.55) - pull) * (1 - Math.exp(-dt * 3)); smooth.y = first ? pos.y : smooth.y + (pos.y - smooth.y) * (1 - Math.exp(-dt * 12)); smooth.x = pos.x; smooth.z = pos.z;
    const dist = (len * C.boy + 1.35) * zoom + pull, a = heading + yaw + back + (kind === 'yan' ? Math.PI / 2 : 0), p = Math.max(-0.05, Math.min(1.45, C.egim + pitch));
    look.copy(smooth); look.y += C.yuk; t.set(-Math.sin(a) * Math.cos(p), Math.sin(p), -Math.cos(a) * Math.cos(p));
    // arada tepe varsa kamera yükselir, araç hep görünür
    let need = 0; for (let q = 0.35; q <= 1.001; q += 0.13) need = Math.max(need, (heightAt(look.x + t.x * dist * q, look.z + t.z * dist * q) + 0.4 - (look.y + t.y * dist * q)) / q); lift += (need - lift) * (need > lift ? Math.min(1, dt * 14 + (first ? 1 : 0)) : 1 - Math.exp(-dt * 3));
    camera.position.copy(look).addScaledVector(t, dist); camera.position.y += lift; const h = heightAt(camera.position.x, camera.position.z) + 0.3; if (camera.position.y < h) camera.position.y = h;
    lens(C.fov[0] + (C.fov[1] - C.fov[0]) * rush, cut); first = false;
    if (rig.shake > 0.001) { const k = rig.shake * 0.12; camera.position.x += (Math.random() - 0.5) * k; camera.position.y += (Math.random() - 0.5) * k; rig.shake *= Math.exp(-dt * 7); }
    camera.up.set(0, 1, 0); camera.lookAt(look);
  };
  return rig;
}
