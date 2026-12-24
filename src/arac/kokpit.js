// Kokpit: ölçüden üretilen iç mekân ve ayrı hareket eden parçalar (direksiyon, kollar, pedallar, vites, silecek, ayna, saatler).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createCluster } from './gosterge.js';
import { kapilar } from './kutu.js';

const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- dokular ---------- */
// Yükseklik işlevinden (0…1, kenarları birleşen) normal haritası
function relief(size, height, strength) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), im = g.createImageData(size, size), H = new Float32Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) H[j * size + i] = height(i / size, j / size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const dx = (H[j * size + (i + 1) % size] - H[j * size + (i + size - 1) % size]) * strength, dy = (H[((j + 1) % size) * size + i] - H[((j + size - 1) % size) * size + i]) * strength, l = 1 / Math.hypot(dx, dy, 1), k = (j * size + i) * 4;
    im.data[k] = (-dx * l * 0.5 + 0.5) * 255; im.data[k + 1] = (dy * l * 0.5 + 0.5) * 255; im.data[k + 2] = (l * 0.5 + 0.5) * 255; im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
function cells(n, seed) {          // deri dokusu: tekrar eden hücreler
  const P = []; let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); for (let i = 0; i < n * n; i++) P.push([r(), r()]);
  return (u, v) => { const x = u * n, y = v * n, X = Math.floor(x), Y = Math.floor(y); let a = 9, b = 9; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = P[((Y + j + n) % n) * n + (X + i + n) % n], d = Math.hypot(X + i + q[0] - x, Y + j + q[1] - y); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return Math.min(1, (b - a) * 2.4); };
}
let shared = null;
const textures = () => shared ||= {
  deri: relief(512, cells(40, 7), 1.6),
  kumas: relief(256, (u, v) => { const a = Math.sin(u * Math.PI * 64), b = Math.sin(v * Math.PI * 64); return 0.5 + 0.5 * ((Math.floor(u * 32) + Math.floor(v * 32)) % 2 ? Math.abs(a) : Math.abs(b)); }, 1.1),
  hali: relief(256, (() => { const f = cells(60, 91); return (u, v) => 1 - f(u, v); })(), 2.2),
};
// Dokular her parçada aynı büyüklükte dursun: metre cinsinden kutu izdüşümü
const SCALE = { torpido: 11, icplastik: 11, koltuk: 13, koltukyan: 11, hali: 7, tavan: 5 };
export function metric(g, scale = 8) {
  const P = g.attributes.position, N = g.attributes.normal, uv = new Float32Array(P.count * 2);
  for (let i = 0; i < P.count; i++) { const x = Math.abs(N.getX(i)), y = Math.abs(N.getY(i)), z = Math.abs(N.getZ(i)); const [a, b] = y > x && y > z ? [P.getX(i), P.getZ(i)] : x > z ? [P.getZ(i), P.getY(i)] : [P.getX(i), P.getY(i)]; uv[i * 2] = a * scale; uv[i * 2 + 1] = b * scale; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
const RENK = {       // torpido, koltuk, koltuk yanı, halı, tavan
  sedan: [0x2b2622, 0x5a4a3a, 0x32281f, 0x2c2620, 0x9a9488], kamyonet: [0x34332f, 0x4a4640, 0x23221f, 0x1c1c1b, 0x9a9488], hatchback: [0x26282b, 0x3c4654, 0x24282e, 0x1f2124, 0xa4a5a3],
  kupe: [0x161514, 0x6b2416, 0x4a170e, 0x191614, 0x2a2826], suv: [0x24211e, 0x7a6248, 0x54422f, 0x211e1b, 0xa39d92], minibus: [0x3a3c3e, 0x3d4552, 0x2a2e34, 0x232425, 0xa8a69f],
};
export function cabinMaterials(kind) {
  const T = textures(), std = (name, o) => Object.assign(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o }), { name }), n = (k) => new THREE.Vector2(k, k), R = RENK[kind] || RENK.sedan;
  return {
    torpido: std('torpido', { color: R[0], roughness: 0.78, normalMap: T.deri, normalScale: n(0.55) }), plastik: std('icplastik', { color: 0x1b1b1c, roughness: 0.6, normalMap: T.deri, normalScale: n(0.25) }),
    koltuk: std('koltuk', { color: R[1], roughness: 0.95, normalMap: T.kumas, normalScale: n(0.8) }), yan: std('koltukyan', { color: R[2], roughness: 0.72, normalMap: T.deri, normalScale: n(0.6) }),
    hali: std('hali', { color: R[3], roughness: 1, normalMap: T.hali, normalScale: n(1) }), tavan: std('tavan', { color: R[4], roughness: 0.98, normalMap: T.kumas, normalScale: n(0.25) }),
    krom: std('ickrom', { color: 0xd0d2d4, metalness: 1, roughness: 0.2 }), siyah: std('icsiyah', { color: 0x070707, roughness: 0.5 }), celik: std('iccelik', { color: 0x55585c, metalness: 0.85, roughness: 0.42 }), lastik: std('iclastik', { color: 0x121212, roughness: 0.92 }), yazi: std('icyazi', { color: 0xc9c6bb, roughness: 0.6 }), kirmizi: std('ickirmizi', { color: 0xa81408, roughness: 0.4 }), agac: std('icahsap', { color: 0x4b2a14, roughness: 0.35 }),
  };
}

/* ---------- geometri yardımcıları ---------- */
const rbox = (x, y, z, sx, sy, sz, r = 0.01, rot) => { const g = new RoundedBoxGeometry(sx, sy, sz, 3, Math.min(r, sx / 2.01, sy / 2.01, sz / 2.01)); if (rot) g.rotateX(rot); return g.translate(x, y, z); };
const rod = (pts, r, seg = 20, rad = 12) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), false, 'catmullrom', 0.3), seg, r, rad);
const disc = (r, h, x, y, z, seg = 28) => new THREE.CylinderGeometry(r, r, h, seg).rotateX(Math.PI / 2).translate(x, y, z);
/* Sürücüye bakan düzlem: x sürücünün sağı, y yukarı, z sürücüye doğru; a: arkaya yatıklık */
const facing = (a) => new THREE.Matrix4().makeBasis(V(-1, 0, 0), V(0, Math.cos(a), Math.sin(a)), V(0, Math.sin(a), -Math.cos(a)));
function gather(list) {            // [malzeme, geometri] listesi → malzeme başına tek ağ
  const by = new Map(); for (const [m, g] of list) { const q = g.index ? g.toNonIndexed() : g.clone(); for (const a of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(a)) q.deleteAttribute(a); if (!by.has(m)) by.set(m, []); by.get(m).push(q); }
  return [...by].map(([material, l]) => ({ material, geometry: mergeGeometries(l) }));
}

/* ---------- sabit iç mekân (köşeli araçlar) ---------- */
export function buildInterior({ kind, o, C, add, sheet, X, gx, gy, aZ, cZ, halfW }) {
  const bed = o.bed, B = o.belt, fl = o.y0 + 0.05, dz = o.cowl - 0.16, cx = 0.36, F = 'govde', hip = B - (bed || o.yuksek ? 0.36 : 0.44), sz = o.wsTop - 0.40;
  const put = (m, g, part = F) => add(g, part, m);
  const wide = (z) => halfW(o, z) - 0.085;
  // taban halısı ve vites tüneli
  sheet(F, C.hali, 24, 20, (u, v) => { const x = lerp(-1, 1, u) * (o.W - 0.14), z = lerp(o.cowl + 0.05, o.yuksek ? -1.66 : (o.hucre ?? o.roofR) - (bed ? 0.08 : 0.22), v), a = Math.abs(x); return [x, fl + 0.12 * (1 - THREE.MathUtils.smoothstep(a, 0.10, 0.17)) + (z > o.cowl - 0.12 ? (z - o.cowl + 0.12) * 1.8 : 0), z]; }, [0, 1, 0], { flange: 0 });
  for (const x of [cx, -cx]) put(C.lastik, rbox(x, fl + 0.006, dz - 0.36, 0.40, 0.012, 0.52, 0.005));
  /* torpido: ön cam dibinden sürücüye doğru dolgun bir kesit */
  const prof = new THREE.CatmullRomCurve3([[B - 0.035, o.cowl + 0.07], [B - 0.004, dz + 0.10], [B + 0.004, dz - 0.03], [B - 0.004, dz - 0.115], [B - 0.03, dz - 0.142], [B - 0.075, dz - 0.138], [B - 0.10, dz - 0.118], [B - 0.20, dz - 0.10], [B - 0.255, dz - 0.05], [B - 0.27, dz + 0.06]].map(([y, z]) => V(0, y, z)), false, 'catmullrom', 0.25);
  sheet(F, C.torpido, 40, 44, (u, v) => { const p = prof.getPoint(v), x = lerp(-1, 1, u); return [x * wide(p.z), p.y - 0.012 * x ** 6, p.z]; }, [0, 1, -0.6], { flange: 0 });
  // ön duvar ve ayak yanı kaplaması
  sheet(F, C.hali, 12, 8, (u, v) => [lerp(-1, 1, u) * (o.W - 0.09), lerp(fl, B - 0.03, v), o.cowl + 0.055 - 0.02 * v], [0, 0, -1], { flange: 0 });
  for (const q of [1, -1]) sheet(F, C.plastik, 6, 8, (u, v) => { const z = lerp(o.cowl + 0.06, o.cowl - 0.10, u), y = lerp(o.y0 + 0.02, B - 0.02, v); return [q * (X(y, z) - 0.070), y, z]; }, [-q, 0, 0], { flange: 0 });
  // saat kutusu: göstergeyi güneşten koruyan kemer
  const hood = (r, d0, d1, m) => sheet(F, m, 30, 6, (u, v) => { const a = lerp(Math.PI, 0, u), z = lerp(dz + d0, dz + d1, v), c = Math.cos(a), s = Math.sin(a), k = bed ? 0.34 : 0.5; return [cx + Math.sign(c) * Math.abs(c) ** k * (0.222 + r), B - 0.035 + (0.172 + r) * Math.abs(s) ** (bed ? 0.36 : 0.52) * (v < 0.35 ? lerp(0.72, 1, v / 0.35) : 1), z]; }, [0, 1, 0], { flange: 0.004 });
  hood(0.012, 0.05, -0.165, C.torpido); hood(0, 0.05, -0.160, C.siyah);
  put(C.siyah, rbox(cx, B - 0.038, dz - 0.115, 0.44, 0.012, 0.10, 0.004)); put(C.plastik, rbox(cx, B - 0.085, dz - 0.150, 0.46, 0.085, 0.03, 0.012));
  /* havalandırma ızgarası */
  const vent = (x, y, z, w, h) => { put(C.siyah, rbox(x, y, z + 0.006, w, h, 0.012, 0.004)); for (const [a, b, c, d] of [[0, h / 2, w + 0.012, 0.007], [0, -h / 2, w + 0.012, 0.007], [w / 2, 0, 0.007, h], [-w / 2, 0, 0.007, h]]) put(C.plastik, rbox(x + a, y + b, z - 0.004, c, d, 0.014, 0.003)); const n = Math.round(h / 0.011); for (let i = 1; i < n; i++) put(C.plastik, rbox(x, y - h / 2 + (i * h) / n, z - 0.002, w, 0.0022, 0.013, 0.001, 0.5)); put(C.yazi, rbox(x, y - h * 0.08, z - 0.010, 0.012, 0.005, 0.004, 0.002)); };
  /* orta konsol: ızgara, saat, radyo, kalorifer */
  const fz = dz - 0.152, W0 = 0.25; put(C.plastik, rbox(0, B - 0.165, fz + 0.035, W0, 0.235, 0.075, 0.012)); const f = fz - 0.004;
  for (const x of [0.058, -0.058]) vent(x, B - 0.085, f, 0.098, 0.044);
  put(C.siyah, rbox(0, B - 0.157, f, 0.182, 0.05, 0.010, 0.004)); for (const x of [0.105, -0.105]) { put(C.krom, disc(0.0125, 0.02, x, B - 0.157, f - 0.008)); put(C.siyah, disc(0.0085, 0.024, x, B - 0.157, f - 0.010)); }
  for (let i = 0; i < 5; i++) put(C.krom, rbox((i - 2) * 0.026, B - 0.173, f - 0.007, 0.021, 0.008, 0.008, 0.002));
  for (let i = 0; i < 3; i++) { const y = B - 0.203 - i * 0.017; put(C.siyah, rbox(0, y, f, 0.17, 0.005, 0.008, 0.002)); put(C.yazi, rbox([0.05, -0.02, 0.03][i], y, f - 0.010, 0.013, 0.011, 0.016, 0.003)); }
  put(C.siyah, rbox(0.105, B - 0.212, f, 0.026, 0.022, 0.008, 0.003)); put(C.agac, rbox(-0.45, B - 0.055, dz - 0.143, 0.44, 0.012, 0.006, 0.002));
  /* yan ızgaralar, torpido gözü, düğmeler */
  for (const q of [1, -1]) vent(q * (wide(dz) - 0.075), B - 0.055, dz - 0.146, 0.085, 0.045);
  put(C.torpido, rbox(-0.42, B - 0.155, dz - 0.112, 0.40, 0.115, 0.02, 0.010, 0.2)); put(C.krom, rbox(-0.42, B - 0.115, dz - 0.130, 0.05, 0.016, 0.010, 0.004));
  for (let i = 0; i < 3; i++) { put(C.siyah, rbox(cx + 0.185 - i * 0.034, B - 0.088, dz - 0.168, 0.026, 0.026, 0.012, 0.004)); put(C.yazi, rbox(cx + 0.185 - i * 0.034, B - 0.084, dz - 0.1748, 0.010, 0.003, 0.002, 0.001)); }
  // direksiyon mili kılıfı
  put(C.plastik, rbox(cx, B - 0.075, dz - 0.20, 0.085, 0.085, 0.17, 0.022, 0.32));
  /* vites konsolu */
  put(C.plastik, rbox(0, fl + 0.125, dz - 0.36, 0.17, 0.06, 0.34, 0.02)); put(C.siyah, rbox(0, fl + 0.157, dz - 0.27, 0.10, 0.006, 0.12, 0.003)); if (!bed && !o.yuksek) put(C.plastik, rbox(0, fl + 0.12, sz + 0.02, 0.14, 0.06, 0.50, 0.02));
  /* koltuklar: orta kumaş, yanlarda deri destek */
  const seat = (x, z, w, single) => {
    const n = single ? 5 : 10; for (let i = 0; i < n; i++) { const ww = (w - 0.15) / n, xx = x - (w - 0.15) / 2 + ww * (i + 0.5); put(C.koltuk, rbox(xx, hip + 0.012, z + 0.05, ww * 1.02, 0.13, 0.48, 0.022, -0.09)); put(C.koltuk, rbox(xx, hip + 0.345, z - 0.225, ww * 1.02, 0.56, 0.095, 0.022, -0.22)); }
    for (const q of [1, -1]) { put(C.yan, rbox(x + q * (w / 2 - 0.045), hip + 0.018, z + 0.05, 0.09, 0.165, 0.50, 0.035, -0.09)); put(C.yan, rbox(x + q * (w / 2 - 0.045), hip + 0.335, z - 0.215, 0.09, 0.58, 0.15, 0.035, -0.22)); }
    put(C.yan, rbox(x, hip - 0.05, z + 0.03, w - 0.02, 0.10, 0.50, 0.03)); put(C.yan, rbox(x, hip + 0.33, z - 0.265, w - 0.03, 0.60, 0.07, 0.03, -0.22));
    if (single) { put(C.yan, rbox(x, hip + 0.745, z - 0.315, 0.25, 0.165, 0.095, 0.035, -0.18)); for (const q of [1, -1]) put(C.krom, rod([[x + q * 0.055, hip + 0.58, z - 0.285], [x + q * 0.055, hip + 0.70, z - 0.308]], 0.006, 4, 8)); put(C.siyah, rbox(x, fl + 0.03, z + 0.02, w - 0.12, 0.05, 0.40, 0.01)); }
  };
  for (const x of [cx, -cx]) seat(x, sz, 0.50, true); if (o.yuksek) for (const z of [-0.42, -1.18]) { seat(0.32, z, 1.02, false); seat(-0.56, z, 0.48, true); } else if (!bed) seat(0, o.arkaKoltuk ?? (o.hucre ?? o.roofR) - 0.02, o.tekKapi ? 1.08 : 1.16, false);
  if (o.dik) { const y = o.R + 0.24, z0 = o.yuksek ? -1.62 : o.hucre - 0.42; sheet(F, C.hali, 10, 6, (u, v) => [lerp(-1, 1, u) * (o.W - 0.19), y, lerp(z0, o.glassR + 0.05, v)], [0, 1, 0], { flange: 0 }); for (const q of [1, -1]) sheet(F, C.plastik, 14, 5, (u, v) => { const z = lerp(o.doorR + 0.02, o.glassR + 0.05, u), yy = lerp(y - 0.02, B, v); return [q * (X(yy, z) - 0.085), yy, z]; }, [-q, 0, 0], { flange: 0 }); }
  // emniyet kemeri
  for (const q of [1, -1]) sheet(F, C.siyah, 1, 14, (u, v) => { const z = lerp(o.bPillar + 0.01, o.bPillar - 0.02, v) + (u - 0.5) * 0.045; return [q * (gx(lerp(0.72, -0.5, v), z) - 0.055 - 0.01 * Math.sin(v * 3)), lerp(gy(0.72), fl + 0.22, v), z]; }, [-q, 0, 0], { flange: 0 });
  /* direk kaplamaları, tavan döşemesi, güneşlikler */
  for (const q of [1, -1]) {
    sheet(F, C.plastik, 5, 14, (u, v) => { const z = lerp(aZ(v) + 0.030, aZ(v) - 0.066, u); return [q * (gx(v, aZ(v)) - 0.030 - 0.030 * Math.sin(Math.PI * u) - 0.045 * (1 - u) ** 2), gy(v), z]; }, [-q, 0, 0], { flange: 0 });
    sheet(F, C.plastik, 4, 14, (u, v) => { const z = lerp(o.bPillar + 0.05, o.bPillar - 0.05, u); return [q * (gx(v, z) - 0.045), gy(v), z]; }, [-q, 0, 0], { flange: 0 });
    sheet(F, C.tavan, 16, 4, (u, v) => { const z = lerp(o.wsTop + 0.02, o.roofR, u); return [q * (gx(0.93, z) - 0.03 - 0.05 * v), lerp(gy(0.86), o.roof - 0.042, v), z]; }, [-q, -0.5, 0], { flange: 0 });
    put(C.tavan, rbox(q * 0.34, o.roof - 0.054, o.wsTop - 0.075, 0.36, 0.016, 0.115, 0.007, -0.04)); put(C.siyah, rod([[q * 0.34 - 0.17, o.roof - 0.052, o.wsTop - 0.014], [q * 0.34 + 0.17, o.roof - 0.052, o.wsTop - 0.014]], 0.005, 4, 8));
    put(C.siyah, rod([[q * (gx(0.9, o.bPillar + 0.12) - 0.045), o.roof - 0.085, o.bPillar + 0.03], [q * (gx(0.9, o.bPillar + 0.12) - 0.075), o.roof - 0.105, o.bPillar + 0.12], [q * (gx(0.9, o.bPillar + 0.12) - 0.045), o.roof - 0.085, o.bPillar + 0.21]], 0.010, 14, 8));
  }
  sheet('tavan', C.tavan, 10, 10, (u, v) => { const z = lerp(o.wsTop + 0.01, o.roofR, v), x = lerp(-1, 1, u) * (gx(0.93, z) - 0.06); return [x, o.roof - 0.042, z]; }, [0, -1, 0], { flange: 0 }); put(C.yazi, rbox(0, o.roof - 0.052, (o.wsTop + o.roofR) / 2, 0.09, 0.014, 0.06, 0.005));
  if (bed) sheet(F, C.torpido, 10, 6, (u, v) => { const x = lerp(-1, 1, u) * (o.W - 0.17); return [x, lerp(fl + 0.05, B - 0.01, v), o.roofR - 0.06]; }, [0, 0, 1], { flange: 0 });
  else if (!o.yuksek) sheet(F, C.torpido, 10, 4, (u, v) => { const x = lerp(-1, 1, u) * (o.W - 0.17); return [x, B - 0.02, lerp((o.arkaKoltuk ?? o.hucre ?? o.roofR) - (o.dik ? 0.40 : 0.25), o.glassR + 0.02, v)]; }, [0, 1, 0], { flange: 0 });
  /* kapı içleri */
  const doors = kapilar(o);
  for (const [q, s] of [[1, 'L'], [-1, 'R']]) for (const [D, z0, z1] of doors) {
    const P = D + s, y0 = o.y0 + 0.12, L = z0 - z1, zc = (z0 + z1) / 2 - (D === 'kapi' ? 0.06 : 0), xi = (y) => q * (X(y, zc) - 0.078), ya = lerp(o.y0, B, 0.66), part = (m, g) => put(m, g, P);
    sheet(P, C.torpido, 12, 10, (u, v) => { const z = lerp(z0 - 0.03, z1 + 0.03, u), y = lerp(y0, B + 0.004, v); return [q * (X(y, z) - 0.078 + 0.055 * clamp((v - 0.93) / 0.07)), y, z]; }, [-q, 0, 0], { flange: 0 });
    sheet(P, C.koltuk, 10, 6, (u, v) => { const z = lerp(z0 - 0.12, z1 + 0.08, u), y = lerp(ya + 0.05, B - 0.05, v); return [q * (X(y, z) - 0.086), y, z]; }, [-q, 0, 0], { flange: 0.006 });
    const zf = D === 'kapi' ? (t) => aZ(t) - 0.075 : () => z0 - 0.03, zb = D === 'kapi' || o.dik ? () => z1 + 0.03 : (t) => cZ(t) + 0.17, rim = (t0, t1, zA, zB) => sheet(P, C.siyah, 8, 8, (u, v) => { const t = lerp(t0, t1, v), z = lerp(zA(t), zB(t), u); return [q * (gx(t, z) - 0.020), gy(t), z]; }, [-q, 0, 0], { flange: 0 });
    rim(0, 0.95, (t) => zf(t) + (D === 'kapi' ? 0.088 : 0.03), (t) => zf(t) - 0.040); rim(0, 0.95, (t) => zb(t) + 0.032, (t) => zb(t) - 0.02); rim(0.862, 0.95, zf, zb);
    const a = Math.min(0.46, L * 0.58); part(C.yan, rbox(xi(ya) - q * 0.030, ya, zc, 0.075, 0.055, a, 0.022)); part(C.siyah, rbox(xi(ya) - q * 0.045, ya + 0.028, zc + a * 0.22, 0.030, 0.006, 0.12, 0.002));
    part(C.krom, rbox(xi(B - 0.09) - q * 0.022, B - 0.085, z0 - 0.21, 0.010, 0.016, 0.075, 0.004)); part(C.siyah, rbox(xi(B - 0.09) - q * 0.013, B - 0.085, z0 - 0.21, 0.010, 0.036, 0.10, 0.004));
    const wy = ya - 0.085, wz = zc + 0.10, wx = xi(wy) - q * 0.012; part(C.siyah, new THREE.CylinderGeometry(0.022, 0.024, 0.014, 24).rotateZ(Math.PI / 2).translate(wx, wy, wz)); part(C.krom, rod([[wx - q * 0.010, wy, wz], [wx - q * 0.018, wy + 0.03, wz - 0.04], [wx - q * 0.020, wy + 0.055, wz - 0.075]], 0.0055, 10, 8)); part(C.siyah, new THREE.SphereGeometry(0.013, 14, 10).translate(wx - q * 0.034, wy + 0.057, wz - 0.078));
    if (D === 'kapi') { const sy = o.y0 + 0.24, z = z0 - 0.20, x = xi(sy) - q * 0.006; part(C.siyah, new THREE.CylinderGeometry(0.072, 0.076, 0.012, 32).rotateZ(Math.PI / 2).translate(x, sy, z)); for (let i = -4; i <= 4; i++) part(C.plastik, rbox(x - q * 0.007, sy + i * 0.0145, z, 0.004, 0.005, 2 * Math.sqrt(0.0047 - (i * 0.0145) ** 2), 0.001)); part(C.plastik, rbox(xi(o.y0 + 0.17) - q * 0.03, o.y0 + 0.17, zc - 0.12, 0.055, 0.09, L * 0.42, 0.012)); }
  }
}

/* ---------- hareketli parçalar (köşeli araçlar) ---------- */
export function cockpitParts({ kind, o, C, glass, slope, mirrorX, maxRpm }) {
  const bed = o.bed, B = o.belt, fl = o.y0 + 0.05, dz = o.cowl - 0.16, cx = 0.36, parts = [], part = (name, at, basis, list, extra) => parts.push({ name, at, basis, meshes: gather(list.map(([m, g]) => [m, metric(g, SCALE[m.name])])), ...extra });
  /* direksiyon */
  const R = bed || o.yuksek ? 0.205 : 0.186, tilt = bed || o.yuksek ? 0.62 : 0.42, wy = B - 0.02, wz = dz - 0.29, ring = new THREE.TorusGeometry(R, bed ? 0.0125 : 0.0145, 16, 72), W = [[C.yan, ring]];
  if (bed) { for (const a of [Math.PI / 2 + 2.05, Math.PI / 2 - 2.05, -Math.PI / 2 + Math.PI]) W.push([C.siyah, rod([[0, 0, -0.030], [Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, -0.022], [Math.cos(a) * R, Math.sin(a) * R, 0]], 0.0095, 12, 10)]); W.push([C.siyah, disc(0.052, 0.045, 0, 0, -0.018, 36)], [C.krom, disc(0.030, 0.006, 0, 0, 0.007, 32)]); }
  else { for (const q of [1, -1]) W.push([C.siyah, rbox(q * R * 0.52, -0.012, -0.014, R * 0.98, 0.034, 0.014, 0.006)]); W.push([C.siyah, rbox(0, -R * 0.52, -0.014, 0.040, R * 0.95, 0.014, 0.006)], [C.plastik, rbox(0, -0.012, -0.006, 0.135, 0.085, 0.036, 0.016)], [C.krom, rbox(0, -0.012, 0.0125, 0.040, 0.012, 0.003, 0.001)]); }
  W.push([C.siyah, disc(0.026, 0.10, 0, 0, -0.065)]); part('direksiyon', [cx, wy, wz], facing(tilt), W);
  const col = facing(tilt), onCol = (x, y, z) => V(x, y, z).applyMatrix4(col).add(V(cx, wy, wz)).toArray();
  const stalk = (q) => [[C.siyah, rod([[0, 0, 0], [q * 0.05, 0.006, 0.004], [q * 0.125, 0.018, 0.016]], 0.0055, 12, 8)], [C.plastik, rod([[q * 0.095, 0.0135, 0.0115], [q * 0.150, 0.0225, 0.021]], 0.0085, 6, 10)]];
  part('sinyalkolu', onCol(-0.038, -0.004, -0.085), col, stalk(-1)); part('silecekkolu', onCol(0.038, -0.004, -0.085), col, stalk(1));
  part('kontak', onCol(0.040, -0.052, -0.100), facing(0.2), [[C.krom, disc(0.013, 0.012, 0, 0, 0)], [C.siyah, rbox(0, 0, 0.022, 0.009, 0.026, 0.026, 0.003)], [C.krom, new THREE.TorusGeometry(0.011, 0.0012, 6, 20).translate(0, -0.024, 0.022)]]);
  /* gösterge ve saat */
  parts.push({ name: 'gosterge', at: [cx, B + 0.045, dz - 0.108], basis: facing(0.24), size: [0.404, 0.1515] }, { name: 'saat', at: [0, B - 0.153, dz - 0.1625], basis: facing(0), size: [0.10, 0.028] });
  /* vites, el freni */
  const gx0 = fl + 0.155, top = bed ? 0.30 : 0.19; part('vites', [0, gx0, dz - 0.27], new THREE.Matrix4(), [[C.celik, rod([[0, 0, 0], [0, top * 0.5, bed ? -0.02 : -0.008], [0, top, bed ? -0.075 : -0.022]], 0.0065, 14, 10)], [C.siyah, new THREE.SphereGeometry(0.025, 24, 18).scale(1, 1.12, 1).translate(0, top + 0.018, bed ? -0.08 : -0.024)], [C.yazi, new THREE.CircleGeometry(0.012, 20).rotateX(-Math.PI / 2).translate(0, top + 0.0465, bed ? -0.08 : -0.024)], [C.yan, new THREE.CylinderGeometry(0.012, 0.045, 0.065, 20, 6).translate(0, 0.03, 0)]]);
  part('elfreni', [bed ? 0.115 : 0, fl + (bed ? 0.12 : 0.155), bed ? dz - 0.50 : o.wsTop - 0.48], new THREE.Matrix4(), [[C.siyah, rod([[0, 0, 0], [0, 0.022, 0.09], [0, 0.034, 0.17]], 0.010, 12, 10)], [C.yan, rod([[0, 0.032, 0.16], [0, 0.048, 0.27]], 0.0155, 8, 14)], [C.krom, disc(0.006, 0.02, 0, 0.050, 0.283)]]);
  /* pedallar: x sürücünün soluna pozitif; debriyaj, fren, gaz */
  const py = fl + 0.40, pz = o.cowl + 0.0; for (const [n, x, w, h] of [['gaz', cx - 0.13, 0.052, 0.12], ['fren', cx - 0.02, 0.078, 0.062], ['debriyaj', cx + 0.10, 0.070, 0.062]]) part(n, [x, py, pz], new THREE.Matrix4(), [[C.celik, rod([[0, 0, 0], [0, -0.13, 0.00], [0, -0.255, -0.055]], 0.007, 14, 8)], [C.lastik, rbox(0, -0.265, -0.066, w, h, 0.016, 0.005, 0.62)], ...Array.from({ length: 4 }, (_, i) => [C.siyah, rbox(0, -0.265 + (i - 1.5) * h * 0.19, -0.073 + (i - 1.5) * h * 0.135, w * 0.86, 0.004, 0.012, 0.001, 0.62)])]);
  /* aynalar */
  const mz = o.cowl - 0.20, bx = mirrorX, mh = bed || o.yuksek ? 0.17 : 0.09, iy = Math.min(o.roof - 0.125, (o.goz ?? 9) + 0.20), iz = o.wsTop + 0.035 + (o.cowl - o.wsTop) * (o.roof - 0.125 - iy) / (o.roof - 0.035 - B); parts.push({ name: 'icayna', at: [0, iy, iz], basis: facing(-0.12), mirror: 'ic', size: [0.235, 0.0585], meshes: gather([[C.siyah, rbox(0, 0, -0.012, 0.252, 0.074, 0.024, 0.010)], [C.siyah, rod([[0, 0.02, -0.02], [0, 0.06, -0.035], [0, 0.085, -0.03]], 0.007, 8, 8)]]) });
  for (const [q, s, k] of [[1, 'L', 'sol'], [-1, 'R', 'sag']]) parts.push({ name: 'ayna' + s, at: [q * bx, B + 0.10, mz - 0.0305], basis: new THREE.Matrix4().makeRotationY(Math.PI - q * 0.12), mirror: k, size: [0.145, mh], part: 'kapi' + s });
  /* silecekler: cam yüzeyinde yürüyen kol ve lastik */
  const wipers = [0.10, -0.44].map((x0) => ({ at: [x0, B, o.cowl + 0.05], point: (r, a, up) => { const x = x0 + r * Math.cos(a), y = 0.012 + r * Math.sin(a), t = y / slope, p = glass(x, t); return [p[0], p[1] + up * 0.77, p[2] + up * 0.64]; }, r0: 0.13, r1: bed ? 0.55 : 0.545, rest: 0.045, end: 1.72 }));
  return { kind, parts, wipers, C, maxRpm, lock: bed ? 5.2 : 4.7 };
}

/* ---------- görünüm: araç başına ---------- */
const H_PATTERN = { '-1': [-1, -1], 0: [0, 0], 1: [1, 1], 2: [1, -1], 3: [0, 1], 4: [0, -1], 5: [-1, 1], 6: [-1, -1] };
export function createCockpitView(spec, def, skeleton, group, mirrors) {
  const N = def.nodes, byPart = {}, root = new THREE.Group(), P = {}, C = spec.C; N.forEach((n, i) => (byPart[n.part] ||= []).push(i)); group.add(root);
  /* sacla aynı ağırlıklar: parça, bağlı olduğu yüzeyden ayrılmaz */
  function anchor([x, y, z], part = 'govde') {
    const best = byPart[part].map((j) => [Math.hypot(N[j].x - x, N[j].y - y, N[j].z - z), j]).sort((a, b) => a[0] - b[0]).slice(0, 5), far = (best[4]?.[0] ?? best.at(-1)[0] * 1.5) + 1e-4; let t = 0;
    const w = best.slice(0, 4).map(([d, j]) => { const k = (1 - d / far) ** 2 / (d + 0.02); t += k; return [j, k]; }); return w.map(([j, k]) => [j, k / t]);
  }
  const mounts = [], mount = (at, basis, part) => { const m = new THREE.Group(); m.matrixAutoUpdate = false; root.add(m); mounts.push({ m, w: anchor(at, part), base: new THREE.Matrix4().makeTranslation(...at).multiply(basis || new THREE.Matrix4()) }); return m; };
  const mesh = (g, m, parent) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; parent.add(q); return q; };
  const maxSpeed = { sedan: 180, kamyonet: 160, spor: 340, hatchback: 200, kupe: 260, suv: 220, minibus: 180 }[spec.kind], cluster = createCluster(spec.kind, { maxRpm: spec.maxRpm, maxSpeed }), own = [];
  const face = new THREE.CanvasTexture(cluster.canvas); face.colorSpace = THREE.SRGBColorSpace; face.anisotropy = 8; const faceMat = new THREE.MeshStandardMaterial({ map: face, emissiveMap: face, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.5, envMapIntensity: 0.4 }); own.push(face, faceMat);
  const clockCanvas = document.createElement('canvas'); clockCanvas.width = 256; clockCanvas.height = 72; const cg = clockCanvas.getContext('2d'), clock = new THREE.CanvasTexture(clockCanvas); clock.colorSpace = THREE.SRGBColorSpace; const clockMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissiveMap: clock, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 0.3 }); own.push(clock, clockMat); let minute = '';
  const glassMat = {};
  for (const p of spec.parts) {
    const m = mount(p.at, p.basis, p.part), pivot = new THREE.Group(); m.add(pivot); P[p.name] = pivot; for (const q of p.meshes || []) mesh(q.geometry, q.material, pivot);
    if (p.name === 'gosterge' || p.name === 'saat') { const g = new THREE.PlaneGeometry(...p.size); own.push(g); mesh(g, p.name === 'saat' ? clockMat : faceMat, pivot).castShadow = false; }
    if (p.mirror) {
      const live = new THREE.MeshBasicMaterial({ map: mirrors?.textures[p.mirror] || null, color: 0xe4e8ea }), still = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.03, side: THREE.DoubleSide }); own.push(live, still);
      const g = p.glass || new THREE.PlaneGeometry(...p.size).translate(0, 0, 0.0015), q = mesh(g, still, pivot); q.castShadow = false; q.userData.mirror = true; if (!p.glass) own.push(g); glassMat[p.mirror] = { q, live, still };
    }
  }
  /* silecek şeridi */
  const wipers = spec.wipers.map((w) => {
    const m = mount(w.at, new THREE.Matrix4().makeTranslation(-w.at[0], -w.at[1], -w.at[2])), n = 14, mk = () => { const g = new THREE.BufferGeometry(), idx = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * 12), 3).setUsage(THREE.DynamicDrawUsage)); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + (k + 1) % 4; idx.push(a, b, b + 4, a, b + 4, a + 4); } g.setIndex(idx); return g; };
    const arm = mk(), blade = mk(); own.push(arm, blade); mesh(arm, C.siyah, m); mesh(blade, C.lastik, m); return { ...w, arm, blade, n, last: -1 };
  });
  const a = V(0, 0, 0), b = V(0, 0, 0), side = V(0, 0, 0), rise = V(0, 0, 0);
  function strip(g, n, at, w, h) { const p = g.attributes.position; for (let i = 0; i <= n; i++) { const t = i / n; a.fromArray(at(t, 0)); b.fromArray(at(t, h)); const d = at(t + 0.02, 0), c = at(t - 0.02, 0); side.set(d[0] - c[0], d[1] - c[1], d[2] - c[2]).cross(rise.subVectors(b, a)).normalize().multiplyScalar(w / 2); p.setXYZ(i * 4, a.x + side.x, a.y + side.y, a.z + side.z); p.setXYZ(i * 4 + 1, b.x + side.x, b.y + side.y, b.z + side.z); p.setXYZ(i * 4 + 2, b.x - side.x, b.y - side.y, b.z - side.z); p.setXYZ(i * 4 + 3, a.x - side.x, a.y - side.y, a.z - side.z); } p.needsUpdate = true; g.computeVertexNormals(); }
  function wipe(k) { for (const w of wipers) { if (Math.abs(w.last - k) < 1e-4) continue; w.last = k; const ang = lerp(w.rest, w.end, k); strip(w.blade, w.n, (t, h) => w.point(lerp(w.r0, w.r1, t), ang, 0.002 + h), 0.007, 0.012); strip(w.arm, w.n, (t, h) => w.point(lerp(0, (w.r0 + w.r1) / 2, t), ang - 0.035 * Math.sin(Math.PI * Math.min(1, t)), 0.014 + h), lerp(0.014, 0.014, 0), 0.007); } }
  wipe(0);

  const M = new THREE.Matrix4(), E = M.elements, S = { rpm: 0, speed: 0, steer: 0, gas: 0, brake: 0, clutch: 0, hand: 0, gx: 0, gz: 0, sig: 0, wip: 0, key: 0, padL: 0, padR: 0 }, D = {}; let gear = 1, phase = 0, odo = 41230 + (def.nodes.length * 137) % 60000, trip = 0, sweep = 0;
  const pose = { ic: { position: V(0, 0, 0), target: V(0, 0, 0) }, sol: { position: V(0, 0, 0), target: V(0, 0, 0) }, sag: { position: V(0, 0, 0), target: V(0, 0, 0) }, up: V(0, 1, 0) };
  const view = {
    root, pose, parts: P, cluster, get wiping() { return phase > 0; },
    /* s: araç bilgisi; cab: { left, right, wiper, high, lights } — sinyaller yanıp sönmüş hâliyle */
    update(dt, s, cab, { near, inside }) {
      root.visible = near; if (!near) return;
      const B = skeleton.boneMatrices; for (const { m, w, base } of mounts) { E.fill(0); for (const [j, k] of w) for (let i = 0; i < 16; i++) E[i] += B[j * 16 + i] * k; E[3] = E[7] = E[11] = 0; E[15] = 1; m.matrix.multiplyMatrices(M, base); m.matrixWorldNeedsUpdate = true; }
      const go = (k, v, r) => (S[k] += (v - S[k]) * (1 - Math.exp(-dt * r))), I = s.input;
      go('steer', s.steer / (def.steerLock || 0.6), 18); go('gas', I.throttle, 20); go('brake', I.brake, 20); go('clutch', Math.max(I.clutch || 0, s.shifting ? 1 : 0), 18); go('hand', I.handbrake, 14); go('rpm', s.rpm, 26); go('speed', Math.abs(s.speed) * 3.6, 16);
      if (s.gear !== gear) { S[s.gear > gear ? 'padR' : 'padL'] = 1; gear = s.gear; } go('padL', 0, 9); go('padR', 0, 9); const [hx, hz] = H_PATTERN[gear] || H_PATTERN[0]; go('gx', hx, 14); go('gz', hz, 14); go('sig', (cab.stalk || 0), 20); go('wip', cab.wiper || 0, 20); go('key', s.ignition ? 1 : 0, 16);
      if (P.direksiyon) P.direksiyon.rotation.z = clamp(S.steer, -1, 1) * spec.lock;
      if (P.sinyalkolu) { P.sinyalkolu.rotation.z = S.sig * 0.16; P.silecekkolu.rotation.z = S.wip * 0.11; P.kontak.rotation.z = -S.key * 1.1; }
      if (P.vites) { P.vites.rotation.z = -S.gx * 0.13; P.vites.rotation.x = S.gz * 0.16; } if (P.elfreni) P.elfreni.rotation.x = -S.hand * 0.42;
      if (P.gaz) P.gaz.rotation.x = -S.gas * (spec.pedal || 0.24); if (P.fren) P.fren.rotation.x = -S.brake * (spec.pedal || 0.24); if (P.debriyaj) P.debriyaj.rotation.x = -S.clutch * 0.32;
      if (P.kulakL) { P.kulakL.rotation.x = -S.padL * 0.12; P.kulakR.rotation.x = -S.padR * 0.12; }
      // silecek: durdurulunca başladığı yere kadar yürür
      if (cab.wiper && s.ignition) { const f = phase + dt * (cab.wiper > 1 ? 1.15 : 0.72); phase = f >= 1 ? f - 1 : f; } else if (phase > 0) phase = phase + dt * 0.72 >= 1 ? 0 : phase + dt * 0.72; wipe(0.5 - 0.5 * Math.cos(phase * Math.PI * 2));
      const km = (Math.abs(s.speed) * dt) / 1000; odo += km; trip += km;
      // kontak açılınca ibreler bir kez tarar
      sweep = s.ignition ? Math.min(1, sweep + dt / 1.1) : 0; const show = sweep < 1 ? Math.sin(sweep * Math.PI) : 0;
      Object.assign(D, { rpm: Math.max(S.rpm, show * spec.maxRpm), speed: Math.max(S.speed, show * maxSpeed), gear: s.gearLabel, fuel: s.fuel, coolant: s.coolant, oil: s.oil, boost: s.boost, ignition: s.ignition, stalled: s.stalled || show > 0, lights: !!cab.lights, highBeam: !!cab.high, left: !!cab.left, right: !!cab.right, handbrake: I.handbrake > 0.5, abs: s.abs, tc: s.tc, esc: s.esc, engineDamage: s.engineDamage, odometer: odo, trip });
      if (cluster.draw(D)) face.needsUpdate = true; faceMat.emissiveIntensity = spec.kind === 'spor' ? 1.5 : cab.lights ? 1.0 : 0.42;
      const d = new Date(), now = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; if (now !== minute) { minute = now; cg.fillStyle = '#020302'; cg.fillRect(0, 0, 256, 72); cg.fillStyle = spec.kind === 'kamyonet' ? '#67e08a' : '#ffab3d'; cg.font = '600 62px Barlow, sans-serif'; cg.textAlign = 'center'; cg.textBaseline = 'middle'; cg.fillText(now, 128, 39); clock.needsUpdate = true; }
      for (const g of Object.values(glassMat)) g.q.material = inside && g.live.map ? g.live : g.still;
      pose.up.fromArray(s.up); if (inside) for (const [k, n] of [['ic', 'icayna'], ['sol', 'aynaL'], ['sag', 'aynaR']]) { if (!P[n]) continue; const q = pose[k]; P[n].parent.updateWorldMatrix(true, false); q.position.setFromMatrixPosition(P[n].parent.matrixWorld); const out = k === 'ic' ? 0 : k === 'sol' ? 1 : -1; if (k === 'ic') q.position.addScaledVector(pose.up, spec.rearCam ? spec.rearCam[0] : 0.02); a.fromArray(s.fwd); b.fromArray(s.left); q.target.copy(q.position).addScaledVector(a, -10).addScaledVector(b, out * 1.5); if (k === 'ic' && spec.rearCam) q.position.addScaledVector(a, spec.rearCam[1]); q.target.addScaledVector(pose.up, k === 'ic' ? -0.55 : -0.75); if (out) q.position.addScaledVector(a, -0.05).addScaledVector(b, out * 0.03); }
    },
    dispose() { group.remove(root); own.forEach((x) => x.dispose()); },
  };
  return view;
}

/* Tek kollu silecek: ön camın üstten görünüşünden yükseklik tablosu çıkarılır, kol onun üstünde yürür */
export function glassWiper(list) {
  const n = 96, x0 = -0.75, w = 1.5, z0 = 0.2, d = 1.6, H = new Float32Array(n * n).fill(-1), a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0);
  for (const g of list) { const P = g.attributes.position, I = g.index; for (let t = 0; t < (I ? I.count : P.count); t += 3) { const q = [0, 1, 2].map((k) => (I ? I.getX(t + k) : t + k)); a.fromBufferAttribute(P, q[0]); b.fromBufferAttribute(P, q[1]); c.fromBufferAttribute(P, q[2]); const D = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z); if (Math.abs(D) < 1e-9) continue; const col = (x) => ((x - x0) / w) * (n - 1), row = (z) => ((z - z0) / d) * (n - 1);
    for (let j = Math.max(0, Math.ceil(row(Math.min(a.z, b.z, c.z)))); j <= Math.min(n - 1, row(Math.max(a.z, b.z, c.z))); j++) for (let i = Math.max(0, Math.ceil(col(Math.min(a.x, b.x, c.x)))); i <= Math.min(n - 1, col(Math.max(a.x, b.x, c.x))); i++) { const x = x0 + (i / (n - 1)) * w, z = z0 + (j / (n - 1)) * d, u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / D, v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / D; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) H[j * n + i] = Math.max(H[j * n + i], u * a.y + v * b.y + (1 - u - v) * c.y); } } }
  const raw = H.slice(), at = (T, x, z) => { const u = clamp((x - x0) / w) * (n - 1), v = clamp((z - z0) / d) * (n - 1), i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v)); return lerp(lerp(T[j * n + i], T[j * n + i + 1], u - i), lerp(T[(j + 1) * n + i], T[(j + 1) * n + i + 1], u - i), v - j); };
  let base = 0; const mid = n >> 1; for (let j = 0; j < n; j++) if (raw[j * n + mid] > 0) base = j; if (!base) return []; const zb = z0 + (base / (n - 1)) * d + 0.01;
  for (let k = 0; k < 24; k++) { const T = H.slice(); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (T[j * n + i] < 0) { let s = 0, m = 0; for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const y = T[(j + q) * n + i + p]; if (i + p >= 0 && i + p < n && j + q >= 0 && j + q < n && y > 0) { s += y; m++; } } if (m) H[j * n + i] = s / m; } }
  const rest = 0.36, end = Math.PI - 0.36; let r1 = 0.75; for (let k = 0; k <= 30; k++) { const an = lerp(rest, end, k / 30); let r = 0.12; while (r < 0.75 && at(raw, r * Math.cos(an), zb - r * Math.sin(an)) > 0.3) r += 0.01; r1 = Math.min(r1, r * 0.95); }
  const f = (x, z) => at(H, x, z); return Object.assign([{ at: [0, f(0, zb), zb], point: (r, an, up) => { const x = r * Math.cos(an), z = zb - r * Math.sin(an); return [x, f(x, z) + 0.004 + up * 0.93, z + up * 0.36]; }, r0: r1 * 0.24, r1, rest, end }], { height: f });
}

/* ---------- spor aracın hazır modelinden alınan hareketli parçalar ---------- */
const PICK = [[/^InteriorSteeringWheel0/, 'direksiyon'], [/^InteriorSteeringHandleL/, 'kulakL'], [/^InteriorSteeringHandleR/, 'kulakR'], [/^InteriorPedalAccel/, 'gaz'], [/^InteriorPedalBrake/, 'fren']];
export function sporPicker() {
  const got = {}, axis = V(0, 0, 0), centre = V(0, 0, 0);
  return {
    take(name, geometry, material, node) { const k = PICK.find(([r]) => r.test(name))?.[1]; if (!k) return false; (got[k] ||= []).push([material, geometry]); if (k === 'direksiyon' && /Wheel01/.test(name)) { axis.set(0, 1, 0).transformDirection(node.matrixWorld); centre.setFromMatrixPosition(node.matrixWorld); } return true; },
    finish(C, extra, maxRpm, wipers = []) {
      if (axis.z > 0) axis.negate(); const tilt = Math.asin(clamp(axis.y, -1, 1)), parts = [], bounds = (l) => l.reduce((q, [, g]) => { g.computeBoundingBox(); return q.union(g.boundingBox); }, new THREE.Box3());
      const push = (name, at, basis) => { if (!got[name]) return; const inv = new THREE.Matrix4().makeTranslation(...at).multiply(basis).invert(); parts.push({ name, at, basis, meshes: gather(got[name].map(([m, g]) => [m, g.clone().applyMatrix4(inv)])) }); };
      push('direksiyon', centre.toArray(), facing(tilt)); const I = new THREE.Matrix4(); for (const k of ['kulakL', 'kulakR']) if (got[k]) { const b = bounds(got[k]), c = b.getCenter(V(0, 0, 0)); push(k, [c.x, b.min.y, c.z], I); }
      for (const k of ['gaz', 'fren']) if (got[k]) { const b = bounds(got[k]), c = b.getCenter(V(0, 0, 0)); push(k, [c.x, b.max.y, b.max.z], I); }
      return { kind: 'spor', parts: [...parts, ...extra], wipers, C, maxRpm, lock: 2.3, pedal: 0.2, rearCam: [0.10, -2.3] };
    },
  };
}
// arka cam kapalı olduğu için iç ayna, tavandaki arka kameranın ekranıdır
export const sporMirror = (C, y, z) => ({ name: 'icayna', at: [0, y - 0.024, z], basis: facing(-0.30), mirror: 'ic', size: [0.112, 0.028], meshes: gather([[C.siyah, rbox(0, 0, -0.006, 0.119, 0.034, 0.010, 0.005)], [C.siyah, rod([[0, 0.010, -0.008], [0, 0.018, -0.010], [0, 0.024, -0.010]], 0.005, 8, 8)]]) });
export const sporCluster = (y, z, tilt) => ({ name: 'gosterge', at: [0, y, z], basis: facing(tilt), size: [0.36, 0.135] });
export const cabinUV = (g, m) => { if (m.name in SCALE) metric(g, SCALE[m.name]); };
