import * as THREE from 'three';
import workerCode from 'isci-kodu';
import { loadAssets } from './varliklar.js';
import { createPipeline } from './goruntu.js';
import { createGround } from './fizik/zemin.js';
import { createMap, CELL, N, SURFACES } from './dunya/harita.js';
import { createScenery } from './dunya/gorunum.js';
import { VEHICLES } from './arac/liste.js';
import { PROPS } from './arac/esyalar.js';
import { prepareSpor, createCarView, createPropView, createWheelPool, PAINTS } from './arac/gorunum.js';
import { createCameraRig, LABELS } from './kamera.js';
import { prepareKutu } from './arac/kutugorunum.js';
import { createControls } from './kumanda.js';
import { createInterface } from './arayuz.js';
import { createContactShadows } from './temas.js';
import { createSun } from './golge.js';
import { createSky, sunVisibility } from './dunya/zeminmalzeme.js';
import { createVegetation } from './dunya/bitki.js';
import { createEffects } from './efekt.js';
import { createSound } from './ses.js';
import { createSkeletonView } from './arac/iskelet.js';
import { createMirrors } from './arac/ayna.js';
import { revLimit } from './arac/liste.js';

const $ = (id) => document.getElementById(id), canvas = $('sahne'), body = document.body;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, 0.08, 2600); scene.add(camera);

const map = createMap(), ground = createGround(map, { cell: CELL, n: N, surfaceNames: SURFACES });
const ui = createInterface($('arayuz'), { spawns: map.spawns, paints: PAINTS, vehicles: Object.entries(VEHICLES).map(([id, v]) => ({ id, label: v.label, text: v.text })), on: command });
const [assets] = await Promise.all([loadAssets(renderer, ui.progress), ...[500, 600, 700].map((w) => document.fonts.load(`${w} 20px Barlow`).catch(() => {}))]);
const env = assets.environment, az = Math.atan2(0.35, 0.55), el = env.sunHeight, SUN = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
const TURN = env.sunAngle - az;
scene.environment = env.map; scene.environmentRotation.y = TURN; scene.environmentIntensity = 0.8;
const sky = createSky(assets.skyHigh, TURN, env.haze); scene.add(sky);
const sun = createSun(scene, renderer, SUN, 0xffe9cc, 5.4);
// güneş alan toprağın gölgelere yansıttığı sıcak ışık
scene.add(new THREE.HemisphereLight(0x000000, 0xc9a37c, 1.5));
const pipeline = createPipeline(renderer, scene, camera, env.sky, TURN); pipeline.air.skyGain.value = 1; pipeline.air.haze.value.copy(env.haze);

/* ---------- dünya ---------- */
createScenery(scene, map, assets, ground.height, SUN);
const plants = createVegetation({ map, heightAt: ground.height, plants: assets.plants, sunDirection: SUN, sunAt: sunVisibility(map) }); scene.add(plants.object);
const defs = {}, models = {}, propDefs = {}; for (const k of Object.keys(VEHICLES)) defs[k] = VEHICLES[k].build();
models.spor = prepareSpor(assets.car, defs.spor); for (const k of Object.keys(VEHICLES)) if (k !== 'spor') models[k] = prepareKutu(k, defs[k]);
const pools = {}; for (const k in models) pools[k] = createWheelPool(scene, models[k].wheelSets);

const contact = createContactShadows(scene, ground.height);
const effects = createEffects(scene, { heightAt: ground.height, sunDirection: SUN }), sound = createSound(), skeletonView = createSkeletonView(scene);

/* ---------- fizik işçisi ---------- */
const cab = { left: false, right: false, stalk: 0, wiper: 0, high: false, lights: false }, mirrors = createMirrors({ renderer, scene, camera });
const worker = new Worker(URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' })));
const views = new Map(), cars = [], recycle = [], ai = new Set(), traffic = new Set(), loose = new Set(); let playerId = 0, busy = true, acc = 0, physMs = 0, home = map.spawns[0];
let headlights = false, slow = 1, paused = false, menu = false, bones = false, peakG = 0, paint = 'kirmizi', gearbox = 'otomatik', aids = { abs: true, tc: true, esc: false, assist: true };
const send = (m) => worker.postMessage(m), paints = Object.keys(PAINTS);
worker.onerror = (e) => { console.error('işçi', e.message); ui.toast('Fizik motoru durdu, sayfayı yenile', true); };
worker.onmessage = ({ data: m }) => {
  if (m.type === 'ready') { m.props.forEach(addProp); spawn('spor', home, { player: true }); busy = false; body.dataset.screen = 'oyun'; }
  else if (m.type === 'prop') { addProp(m); loose.add(m.id); }
  else if (m.type === 'spawned') {
    const v = createCarView(scene, models[m.kind], m.tag.paint, mirrors); Object.assign(v, { id: m.id, kind: m.kind, wheels: [], role: m.tag.role, groups: new Set(), car: carInfo(m.id) }); v.car.maxRpm = revLimit(v.def); v.car.kind = m.kind; views.set(m.id, v);
    if (m.player) { playerId = m.id; setup(m.id); rig.snap(); } else { (m.tag.role === 'trafik' ? traffic : ai).add(m.id); send({ type: 'aids', id: m.id, abs: true, tc: true, esc: true }); }
  } else if (m.type === 'removed') { const v = views.get(m.id); if (held?.id === m.id) { held = null; rope.visible = false; send({ type: 'grab', node: null }); } v?.dispose(); views.delete(m.id); ai.delete(m.id); traffic.delete(m.id); loose.delete(m.id); }
  else if (m.type === 'frame') { busy = false; physMs += (m.ms - physMs) * 0.1; apply(m); }
};
function setup(id) { send({ type: 'gearbox', id, mode: gearbox }); send({ type: 'aids', id, ...aids }); }
function addProp(p) { const def = propDefs[p.kind] ||= PROPS[p.kind](); views.set(p.id, createPropView(scene, def, assets)); }
function spawn(kind, s, { player = false, driver, role, color } = {}) { send({ type: 'spawn', kind, player, driver, x: s.x, y: s.y || 0, z: s.z, yaw: s.yaw, tag: { paint: color || paint, role } }); }
function carInfo(id) { const V = () => new THREE.Vector3(); return { id, player: false, pos: V(), vel: V(), fwd: V(), up: V(), speed: 0, throttle: 0, rpm: 0, maxRpm: 7600, gear: 0, boost: 0, limiter: false, ignition: true, stalled: false, coolant: 90, engineDamage: 0, brakeTemp: [0, 0, 0, 0], hood: V(), exhaust: V(), asleep: false, wheels: [0, 1, 2, 3].map(() => ({ pos: V(), lateral: V(), width: 0.28, load: 0, sliding: 0, surface: 0, contact: false, burst: false, omega: 0 })) }; }
const NAMES = { ontampon: 'Ön tampon ortadan ayrıldı', ontamponL: 'Ön tamponun solu koptu', ontamponR: 'Ön tamponun sağı koptu', camurlukL: 'Sol çamurluk ayrıldı', camurlukR: 'Sağ çamurluk ayrıldı', kaputkilit: 'Kaput kilidi kırıldı', bagajkilit: 'Bagaj kilidi kırıldı', bagajmentese: 'Bagaj menteşesi koptu', akapiLmentese: 'Sol arka kapı koptu', akapiRmentese: 'Sağ arka kapı koptu', akapiLkilit: 'Sol arka kapı kilidi kırıldı', akapiRkilit: 'Sağ arka kapı kilidi kırıldı', kasa: 'Kasa şasiden ayrıldı', panjur: 'Ön panjur koptu', arkaL: 'Sol arka çamurluk ayrıldı', arkaR: 'Sağ arka çamurluk ayrıldı', arkaorta: 'Arka panel ayrıldı', arkatamponL: 'Arka tamponun solu koptu', arkatamponR: 'Arka tamponun sağı koptu', kaputon: 'Ön tampon koptu', kaputmentese: 'Kaput menteşesi koptu', kapiLmentese: 'Sol kapı koptu', kapiRmentese: 'Sağ kapı koptu', kapiLkilit: 'Sol kapı kilidi kırıldı', kapiRkilit: 'Sağ kapı kilidi kırıldı', arkaust: 'Arka kaporta ayrıldı', arkatamponorta: 'Arka tampon koptu' }, WHEEL = ['Sol ön', 'Sağ ön', 'Sol arka', 'Sağ arka'];
function apply(m) {
  for (const k in pools) pools[k].begin();
  for (const b of m.bodies) {
    const v = views.get(b.id); if (!v) continue; if (v.p) recycle.push(v.p);
    if (b.strain && v.setDamage) { v.setDamage(b.strain, b.groups); v.strain = b.strain; if (b.id === playerId) for (const g of b.groups) if (!v.groups.has(g)) { const t = NAMES[v.def.groups[g]]; if (t) ui.toast(t, true); } v.groups = new Set(b.groups); }
    if (b.glass && v.setGlass) v.setGlass(b.glass);
    if (!b.v) { v.update(b.p); continue; }
    v.update(b.p, b.v.pos); const s = v.info = b.v; const old = v.w; v.w = b.w; v.damage = b.damage; v.broken = b.broken; { const me = b.id === playerId; v.lights(s.gear < 0 ? s.input.throttle : s.input.brake, me && headlights && s.ignition ? (cab.high ? 14 : 6) : 0.5, me && cab.left, me && cab.right); }
    if (b.id === playerId) { b.w.forEach((w, i) => { if (old && old[i][7] && !w[7]) ui.toast(`${WHEEL[i]} teker koptu`, true); if (old && !old[i][8] && w[8]) ui.toast(`${WHEEL[i]} lastik patladı`, true); }); peakG = Math.max(peakG * 0.9995, Math.hypot(s.g[0], s.g[1], s.g[2] - 1)); }
    const c = v.car, P = b.p; c.player = b.id === playerId; c.pos.fromArray(s.pos); c.vel.fromArray(s.vel); c.fwd.fromArray(s.fwd); c.up.fromArray(s.up); for (const k of ['speed', 'throttle', 'rpm', 'gear', 'boost', 'limiter', 'ignition', 'stalled', 'coolant', 'engineDamage', 'brakeTemp']) c[k] = s[k];
    c.hood.fromArray(P, v.def.engineNodes.at(-1) * 3); c.leak = s.leak; c.exhaust.fromArray(P, v.def.rearAero[0] * 3); c.exhaust.y -= 0.12;
    b.w.forEach((w, i) => { const q = c.wheels[i], a = w[0] * 3, e = w[1] * 3; q.lateral.set(P[e] - P[a], P[e + 1] - P[a + 1], P[e + 2] - P[a + 2]).normalize(); q.pos.set((P[a] + P[e]) / 2, (P[a + 1] + P[e + 1]) / 2 - w[4], (P[a + 2] + P[e + 2]) / 2); q.load = w[5]; q.sliding = w[6]; q.contact = w[5] > 0; q.burst = !!w[8]; q.omega = w[3]; q.surface = w[11]; });
  }
  cars.length = 0;
  for (const v of views.values()) if (v.w) { cars.push(v.car); v.w.forEach((w, i) => { const p = v.p, a = w[0] * 3, b = w[1] * 3; pools[v.kind].add(i % 2 ? 'R' : 'L', p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2], w[2], w[4], v.def.wheels[i].radius); }); }
  for (const k in pools) pools[k].end();
  const n = m.events.length / 8; if (n) {
    effects.events(m.events, n); sound.events(m.events, n, camera.position);
    for (let i = 0; i < n; i++) if (m.events[i * 8 + 3] === 0 && m.events[i * 8 + 7] === playerId) rig.shake = Math.max(rig.shake, Math.min(1.6, m.events[i * 8 + 4] / 160));
  }
}

/* ---------- komutlar ---------- */
const rig = createCameraRig(camera, canvas, ground.height), controls = createControls({ on: command });
const ahead = (d) => { const s = views.get(playerId)?.info; if (!s) return home; const x = s.pos[0] + s.fwd[0] * d, z = s.pos[2] + s.fwd[2] * d; return { x, z, yaw: Math.atan2(s.fwd[0], s.fwd[2]) }; };
const nearestRoute = (x, z) => { let b = 0, bd = Infinity; map.route.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };
const onRoute = (i) => { const n = map.route.length, a = map.route[((i % n) + n) % n], b = map.route[(((i + 1) % n) + n) % n]; return { x: a.x, z: a.z, yaw: Math.atan2(b.x - a.x, b.z - a.z) }; };
function goto(s) { home = s; peakG = 0; send({ type: 'reset', x: s.x, y: 0, z: s.z, yaw: s.yaw }); rig.snap(); effects.clear(); }
function command(name, value) {
  const p = views.get(playerId);
  switch (name) {
    case 'camera': if (value) rig.set(value); else rig.next(); ui.reflect('camera', rig.mode); ui.toast(`Kamera: ${LABELS[rig.mode]}`); break;
    case 'reset': peakG = 0; send({ type: 'reset' }); break;
    case 'home': goto(home); break;
    case 'goto': goto(map.spawns[value]); setMenu(false); break;
    case 'slow': slow = slow === 1 ? 0.25 : slow === 0.25 ? 0.05 : 1; ui.slow(slow, paused); break;
    case 'pause': paused = !paused; ui.slow(slow, paused); sound.setPaused(paused); break;
    case 'menu': setMenu(!menu); break;
    case 'lights': headlights = !headlights; if (!headlights) cab.high = false; sound.control?.('dugme'); break;
    case 'high': if (!headlights) headlights = true; cab.high = !cab.high; sound.control?.('dugme'); ui.toast(`Farlar: ${cab.high ? 'uzun' : 'kısa'}`); break;
    case 'signal': signal = signal === value ? 0 : value; turned = 0; blink = 0; sound.control?.('dugme'); break;
    case 'wiper': cab.wiper = (cab.wiper + 1) % 3; sound.control?.('dugme'); ui.toast(`Silecek: ${['kapalı', 'yavaş', 'hızlı'][cab.wiper]}`); break;
    case 'skeleton': bones = !bones; break;
    case 'hud': body.dataset.hud = body.dataset.hud === 'kapali' ? '' : 'kapali'; break;
    case 'shift': if (gearbox === 'otomatik') { gearbox = 'sirali'; send({ type: 'gearbox', mode: gearbox }); ui.reflect('vites', gearbox); ui.toast('Sıralı vites'); } send({ type: 'shift', dir: value }); break;
    case 'vites': gearbox = value; send({ type: 'gearbox', mode: value }); break;
    case 'aids': aids = value; send({ type: 'aids', ...value }); break;
    case 'ignition': send({ type: 'ignition' }); break;
    case 'boom': send({ type: 'boom', what: value }); break;
    case 'boya': paint = value; p?.setPaint(value); break;
    case 'vehicle': { const s = p?.info; if (!s) break; const at = { x: s.pos[0], z: s.pos[2], yaw: Math.atan2(s.fwd[0], s.fwd[2]) }; send({ type: 'remove', id: playerId }); resetCabin(); spawn(value, at, { player: true }); setMenu(false); break; }
    case 'gravity': send({ type: 'gravity', value }); break;
    case 'volume': sound.setVolume(value / 100); break;
    case 'kalite': setQuality(value); break;
    case 'prop': if (value === 'topla') { for (const id of loose) send({ type: 'remove', id }); send({ type: 'resetProps' }); } else { const a = ahead(9); send({ type: 'prop', kind: value, x: a.x, z: a.z, yaw: a.yaw, y: 1.2 }); } break;
    case 'trafik': { for (const id of traffic) send({ type: 'remove', id }); const c = +value, s = p?.info?.pos || [0, 0, 0], base = nearestRoute(s[0], s[2]), kinds = Object.keys(models); for (let i = 0; i < c; i++) spawn(kinds[(i + 1) % kinds.length], onRoute(base + 12 + i * Math.floor(map.route.length / (c + 1))), { driver: 'trafik', role: 'trafik', color: paints[(i * 3 + 4) % paints.length] }); break; }
    case 'ai': {
      if (value === 'sil') { for (const id of [...ai, ...traffic]) send({ type: 'remove', id }); ui.reflect('trafik', '0'); break; }
      if (ai.size >= 4) { ui.toast('En çok 4 sürücü olabilir'); break; }
      const s = p?.info; if (!s) break; let at = value === 'park' ? ahead(16) : ahead(value === 'kovala' ? -18 : 14); if (value === 'park') at.yaw += Math.PI / 2;
      if (value === 'yaris') { const i = nearestRoute(s.pos[0], s.pos[2]), r = onRoute(i + 2); if (Math.hypot(r.x - s.pos[0], r.z - s.pos[2]) < 60) at = r; else { goto(onRoute(i)); at = onRoute(i + 2); } }
      spawn(Object.keys(models)[ai.size % Object.keys(models).length], at, { driver: value, role: value, color: paints[(ai.size * 2 + 3) % paints.length] }); setMenu(false); break; }
    case 'next': { const l = [...views.values()].filter((v) => v.w).map((v) => v.id); if (l.length < 2) break; const n = l[(l.indexOf(playerId) + 1) % l.length]; send({ type: 'driver', id: n, mode: null }); playerId = n; send({ type: 'player', id: n }); resetCabin(views.get(n)); ai.delete(n); traffic.delete(n); rig.snap(); peakG = 0; break; }
    default: break;
  }
}
/* Kokpit düğmeleri: sinyal direksiyon toplanınca kendiliğinden kapanır */
let signal = 0, blink = 0, turned = 0, lit = false, handOn = false, lastGear = 1;
function cabin(dt, p) {
  const s = p.info, on = s.ignition || signal === 2, w = s.steer / (p.def.steerLock || 0.6); if (signal === 1 || signal === -1) { if (w * signal > 0.3) turned = 1; else if (turned && w * signal < 0.06) { signal = 0; turned = 0; } }
  blink = signal ? (blink + dt * 1.45) % 1 : 0; const now = !!signal && on && blink < 0.5; if (now !== lit) { lit = now; sound.indicator?.(now); }
  cab.left = lit && signal !== -1; cab.right = lit && signal !== 1; cab.stalk = signal === 2 ? 0 : signal; cab.lights = headlights && s.ignition;
  const hand = s.input.handbrake > 0.5; if (hand !== handOn) { handOn = hand; sound.control?.(hand ? 'elfreni' : 'elfreniBirak'); } if (s.gear !== lastGear) { lastGear = s.gear; sound.control?.('vites'); }
  sound.horn?.(controls.horn && !paused, p.kind); sound.wiper?.(s.ignition ? cab.wiper : 0);
}
function resetCabin(p) { signal = blink = turned = 0; lit = false; Object.assign(cab, { left: false, right: false, stalk: 0, wiper: 0, high: false }); headlights = false; handOn = false; lastGear = p?.info?.gear ?? 1; }
function setMenu(v) { menu = v; ui.open(v); controls.enabled = rig.enabled = !v; sound.setPaused(paused); }
let quality = 'yuksek', scale = 1.5;
function setQuality(q) { quality = q; scale = { dusuk: 0.8, orta: 1.1, yuksek: 1.5 }[q]; sun.setSize({ dusuk: 1024, orta: 2048, yuksek: 4096 }[q]); pipeline.setAo(q !== 'dusuk'); effects.setQuality(q); plants.setQuality(q); mirrors.setQuality(q); resize(); }

/* ---------- fareyle parça çekme (F basılı) ---------- */
let fKey = false, held = null; const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), hv = new THREE.Vector3(), rope = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: 0xf2a516, depthTest: false })); rope.frustumCulled = false; rope.visible = false; rope.renderOrder = 9; scene.add(rope);
addEventListener('keydown', (e) => { if (e.code === 'KeyF') { fKey = true; canvas.style.cursor = 'grab'; } }); addEventListener('keyup', (e) => { if (e.code === 'KeyF') { fKey = false; canvas.style.cursor = ''; } }); addEventListener('blur', () => { fKey = false; });
rig.block = () => fKey;
const toMouse = (e) => mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
canvas.addEventListener('pointerdown', (e) => {
  sound.unlock(); if (!fKey) return; toMouse(e); ray.setFromCamera(mouse, camera); let best = null, score = 0.45;
  for (const [id, v] of views) { if (!v.p || (v.group.position.distanceTo(camera.position) > 60)) continue; for (let i = 0; i < v.def.nodes.length; i++) { hv.fromArray(v.p, i * 3); const d = ray.ray.distanceToPoint(hv), far = hv.distanceTo(camera.position), s = d + far * 0.02; if (d < 0.4 && s < score) { score = s; best = { id, i, far }; } } }
  if (best) { held = best; canvas.setPointerCapture(e.pointerId); }
});
canvas.addEventListener('pointermove', (e) => { if (held) toMouse(e); });
for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { if (held) { held = null; rope.visible = false; send({ type: 'grab', node: null }); } });
canvas.addEventListener('wheel', (e) => { if (held) held.far = Math.max(1, held.far * Math.exp(-e.deltaY * 0.001)); }, { passive: true });
function dragNode() { const v = held && views.get(held.id); if (!v) return; ray.setFromCamera(mouse, camera); ray.ray.at(held.far, hv); send({ type: 'grab', body: held.id, node: held.i, x: hv.x, y: hv.y, z: hv.z }); const a = rope.geometry.attributes.position; a.setXYZ(0, v.p[held.i * 3], v.p[held.i * 3 + 1], v.p[held.i * 3 + 2]); a.setXYZ(1, hv.x, hv.y, hv.z); a.needsUpdate = true; rope.visible = true; }

/* ---------- döngü ---------- */
addEventListener('keydown', () => sound.unlock());
let last = performance.now(), time = 0, fps = 60; const target = new THREE.Vector3(), zones = {};
function resize() { renderer.setPixelRatio(Math.min(devicePixelRatio, scale)); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); pipeline.resize(); }
addEventListener('resize', resize); resize();
const IDLE = { wiper: 0 }, ZONE = { camurlukL: 'on', camurlukR: 'on', panjur: 'on', ontampon: 'on', kasa: 'arka', arkaL: 'arka', arkaR: 'arka', arkatampon: 'arka', arkaorta: 'arka', kaput: 'kaput', govde: 'govde', tavan: 'govde', kapiL: 'kapiL', kapiR: 'kapiR', akapiL: 'kapiL', akapiR: 'kapiR', arka: 'arka', bagaj: 'arka' };
function damageZones(v) {
  for (const k of ['on', ...Object.values(ZONE)]) zones[k] = 0; if (!v.strain) return; const c = {}, N = v.def.nodes;
  for (let i = 0; i < N.length; i++) { let k = ZONE[N[i].part]; if (!k) continue; if (v.kind === 'spor' && k === 'kaput' && N[i].z > 2.0) k = 'on'; zones[k] += Math.min(1.5, v.strain[i]); c[k] = (c[k] || 0) + 1; } for (const k in c) zones[k] = Math.min(1, (zones[k] / c[k]) * 1.6);
}
function frame(now) {
  requestAnimationFrame(frame); const real = Math.min(0.1, (now - last) / 1000); last = now; fps += (1 / Math.max(real, 0.001) - fps) * 0.05; time += real;
  controls.arrows = rig.mode !== 'serbest'; controls.update(real); if (!paused) acc += Math.min(real, 0.05) * slow; if (held) dragNode();
  if (!busy) { busy = true; send({ type: 'tick', dt: acc, input: controls.state, recycle: recycle.splice(0) }); acc = 0; }
  const p = views.get(playerId), sim = paused ? 0 : real * slow;
  if (p?.info) { rig.update(real, p.info, p); target.fromArray(p.info.pos); damageZones(p); ui.update(real, p.info, { maxRpm: p.car.maxRpm, zones, wheels: p.w.map((w, i) => ({ attached: w[7], burst: w[8], temp: p.info.brakeTemp[i] })), peakG, damage: p.damage < 0.05 ? 'yok' : p.damage < 6 ? 'hafif' : p.damage < 22 ? 'ağır' : 'hurda' }); }
  const inside = rig.mode === 'surucu'; effects.setInside(inside); if (p?.info) cabin(sim, p);
  for (const v of views.values()) if (v.cockpit && v.info) { const me = v === p; v.inside(me && inside); const d = v.group.position.distanceTo(camera.position); v.cockpit.update(sim, v.info, me ? cab : IDLE, { near: d < (me ? 60 : 22), inside: me && inside }); }
  if (rig.mode === 'serbest') target.copy(camera.position); sun.update(target, camera.position);
  contact(views); plants.update(sim, time, camera.position, cars); effects.update(sim, cars, camera); sound.update(real, cars, camera); skeletonView.update(bones ? p : null); renderer.info.reset(); mirrors.update(p, { active: inside && !!p?.info, pose: p?.cockpit?.pose }); pipeline.render(time);
}
renderer.info.autoReset = false; requestAnimationFrame(frame); send({ type: 'init' });
window.HURDA = { send, command, views, rig, map, scene, plants, renderer, camera, controls, ground, effects, get player() { return views.get(playerId); }, get stats() { return { fps, physMs, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; } };
