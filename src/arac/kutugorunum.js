// Köşeli araçların sacı, camı, farı, içi ve tekeri: ölçülerden üretilir, sonra düğümlere bağlanır.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { OLCU, halfW, topY, kapilar } from './kutu.js';
import { buildInterior, cockpitParts, cabinMaterials, cabinUV } from './kokpit.js';
import { createShape, bend } from './bicim.js';
import { revLimit } from './liste.js';
import { bindModel, damagePaint, damageGlass, signalLamp } from './gorunum.js';

const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/* Araç başına biçim: çamurluk dudağı, tampon, ızgara, far ve jant farkları buradan gelir */
const STIL = {
  sedan: { krom: true, izgara: 7, far: 'kare', tampon: 'plastik', etek: 'boya', jant: 'celik', jantRenk: 0x9a9da0, cp: 0.17, kapak: 0.52, farIc: 0.56, farDis: 0.86 },
  kamyonet: { izgara: 3, far: 'yuvarlak', tampon: 'celik', etek: 'plastik', jant: 'arazi', jantRenk: 0x5b5e62, cp: 0.09, dudak: true, kapak: 0.52, farIc: 0.56, farDis: 0.86 },
  hatchback: { izgara: 4, far: 'kare', tampon: 'boya', etek: 'plastik', jant: 'bes', jantRenk: 0xb4b7ba, cp: 0.20, kapak: 0.74, farIc: 0.50, farDis: 0.90, spoyler: true },
  kupe: { krom: true, izgara: 9, far: 'cift', tampon: 'krom', etek: 'boya', jant: 'kas', jantRenk: 0xc2c4c6, cp: 0.15, kapak: 0.40, farIc: 0.50, farDis: 0.94, serit: true },
  suv: { izgara: 5, far: 'kare', tampon: 'plastik', etek: 'plastik', jant: 'on', jantRenk: 0x8d9094, cp: 0.22, dudak: true, kapak: 0.72, farIc: 0.54, farDis: 0.92, raylar: true },
  minibus: { izgara: 4, far: 'kare', tampon: 'plastik', etek: 'plastik', jant: 'celik', jantRenk: 0xa4a6a8, cp: 0.13, kapak: 0.84, farIc: 0.56, farDis: 0.92 },
};

/* Lamba camının içindeki küçük prizmalar */
let prizma, isik; function prism(glow) {
  if (glow) { if (isik) return isik; const n = 64, D = new Uint8Array(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = (i % 16) / 7.5 - 1, b = (j % 16) / 7.5 - 1, k = (j * n + i) * 4; D[k] = D[k + 1] = D[k + 2] = 255 * clamp(1.05 - 0.62 * Math.hypot(a, b)); D[k + 3] = 255; } isik = new THREE.DataTexture(D, n, n); isik.wrapS = isik.wrapT = THREE.RepeatWrapping; isik.repeat.set(26, 26); isik.magFilter = THREE.LinearFilter; isik.minFilter = THREE.LinearMipmapLinearFilter; isik.generateMipmaps = true; isik.needsUpdate = true; return isik; }
  if (prizma) return prizma; const n = 64, D = new Uint8Array(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = ((i % 16) / 16 - 0.47) * 1.5, b = ((j % 16) / 16 - 0.47) * 1.5, l = Math.hypot(a, b, 1), k = (j * n + i) * 4; D[k] = (a / l * 0.5 + 0.5) * 255; D[k + 1] = (b / l * 0.5 + 0.5) * 255; D[k + 2] = (1 / l * 0.5 + 0.5) * 255; D[k + 3] = 255; }
  prizma = new THREE.DataTexture(D, n, n); prizma.wrapS = prizma.wrapT = THREE.RepeatWrapping; prizma.repeat.set(26, 26); prizma.magFilter = THREE.LinearFilter; prizma.minFilter = THREE.LinearMipmapLinearFilter; prizma.generateMipmaps = true; prizma.anisotropy = 8; prizma.needsUpdate = true; return prizma;
}
/* Plaka ve model adı yazıları */
function label(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const PLAKA = { sedan: '06 HRD 412', kamyonet: '42 HRD 078', hatchback: '35 HRD 219', kupe: '34 HRD 500', suv: '07 HRD 644', minibus: '16 HRD 303' }, ADI = { sedan: 'SEDAN', kamyonet: '4x4', hatchback: 'ÇAKIL', kupe: 'DORUK  V8', suv: 'SARP  4x4', minibus: 'KERVAN' };

function materials(kind) {
  const std = (name, o) => Object.assign(new THREE.MeshStandardMaterial(o), { name }), phy = (name, o) => Object.assign(new THREE.MeshPhysicalMaterial(o), { name });
  return {
    boya: damagePaint(phy('boya1', { color: 0x9c0b0b, metalness: 0.5, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.25, side: THREE.DoubleSide })),
    cam: damageGlass(phy('cam', { color: 0x10181a, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.38, envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false })),
    fitil: std('fitil', { color: 0x0b0b0c, roughness: 0.75, side: THREE.DoubleSide }), plastik: std('plastik', { color: 0x17181a, roughness: 0.62, side: THREE.DoubleSide }), krom: std('krom', { color: 0xd4d6d8, metalness: 1, roughness: 0.14, side: THREE.DoubleSide }),
    alt: std('alt', { color: 0x141414, roughness: 0.95, side: THREE.DoubleSide }), celik: std('celik', { color: 0x4b4e52, metalness: 0.8, roughness: 0.5, side: THREE.DoubleSide }), kumas: std('kumas', { color: 0x3a332c, roughness: 0.96 }), ic: std('ic', { color: 0x1d1c1b, roughness: 0.85, side: THREE.DoubleSide }), tavanic: std('tavanic', { color: 0x8a857a, roughness: 0.98, side: THREE.DoubleSide }), ayna: std('ayna', { color: 0xffffff, metalness: 1, roughness: 0.03 }), plaka: std('plaka', { color: 0xd8d8d2, roughness: 0.4 }),
    farcam: phy('farcam', { color: 0xf4f8fa, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.16, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false }), siyah: std('parlaksiyah', { color: 0x050506, roughness: 0.16, side: THREE.DoubleSide }), gun: std('gunduz', { color: 0xffffff, roughness: 0.4, emissive: 0xeaf4ff, emissiveIntensity: 1.7, side: THREE.DoubleSide }),
    plakayazi: std('plakayazi', { roughness: 0.45, map: label(512, 112, (g, w, h) => { g.fillStyle = '#efefe9'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b3f94'; g.fillRect(0, 0, 44, h); g.fillStyle = '#fff'; g.font = '600 26px Arial'; g.textAlign = 'center'; g.fillText('TR', 22, h - 16); g.strokeStyle = '#111'; g.lineWidth = 5; g.strokeRect(3, 3, w - 6, h - 6); g.fillStyle = '#101010'; g.font = '700 84px Arial Narrow, Arial'; g.textBaseline = 'middle'; g.fillText(PLAKA[kind], 278, h / 2 + 5, 440); }) }),
    adi: std('adi', { metalness: 0.9, roughness: 0.25, color: 0xdfe2e4, transparent: true, alphaTest: 0.4, alphaMap: label(512, 80, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'italic 700 62px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ADI[kind], w / 2, h / 2 + 3, w - 16); }) }),
    far: phy('Headlight', { color: 0xe6eaec, metalness: 0.96, roughness: 0.13, side: THREE.DoubleSide, emissive: 0xffedd0, emissiveIntensity: 0 }), stop: phy('Brakelight', { color: 0x74090a, roughness: 0.16, normalMap: prism(), normalScale: new THREE.Vector2(0.55, 0.55), emissiveMap: prism(true), clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0xff1408, emissiveIntensity: 0 }), sinyal: signalLamp(phy('Signallight', { color: 0xb8500a, roughness: 0.16, normalMap: prism(), normalScale: new THREE.Vector2(0.5, 0.5), clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0xff7a10, emissiveIntensity: 0 })),
    lastik: std('Tire', { color: 0x141414, roughness: 0.88 }), jant: std('jant', { color: STIL[kind].jantRenk, metalness: 0.85, roughness: 0.4 }), disk: std('disk', { color: 0x6b6d6f, metalness: 0.9, roughness: 0.38 }),
  };
}

export function prepareKutu(kind, def, bump) {
  const o = OLCU[kind], st = STIL[kind], M = materials(kind), C = cabinMaterials(kind), src = []; if (bump) { M.kumas.normalMap = bump; }
  const add = (g, part, m) => { src.push({ g, part, m }); return g; };
  /* f(u,v) ızgarası; out: dışa bakan yön; flange: kenarları içeri kıvrılır (sac kalınlığı ve panel aralığı) */
  function sheet(part, m, nu, nv, f, out, { flange = 0.018, us, vs } = {}) {
    const U = us || Array.from({ length: nu + 1 }, (_, i) => i / nu), V = vs || Array.from({ length: nv + 1 }, (_, i) => i / nv), P = [], uv = [], I = [], w = U.length;
    for (const v of V) for (const u of U) { const p = f(u, v); P.push(...p); uv.push(p[2] + p[0], p[1] + p[0] * 0.5); }
    for (let j = 0; j + 1 < V.length; j++) for (let i = 0; i + 1 < w; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; I.push(a, b, d, a, d, c); }
    const c = (P.length / 3 >> 1), A = (k) => new THREE.Vector3(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]); let flip = 0; const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), o3 = new THREE.Vector3(...out);
    for (let t = 0; t < I.length; t += 3) { const a = A(I[t]); e1.copy(A(I[t + 1])).sub(a); e2.copy(A(I[t + 2])).sub(a); flip += e1.cross(e2).dot(o3); } if (flip < 0) for (let t = 0; t < I.length; t += 3) { const q = I[t]; I[t] = I[t + 1]; I[t + 1] = q; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(I); g.computeVertexNormals(); add(g, part, m);
    if (flange) {
      const L = []; const h = V.length; for (let i = 0; i < w; i++) L.push(i); for (let j = 1; j < h; j++) L.push(j * w + w - 1); for (let i = w - 2; i >= 0; i--) L.push((h - 1) * w + i); for (let j = h - 2; j > 0; j--) L.push(j * w);
      const N = g.attributes.normal, p2 = [], n2 = [], i2 = [], cen = new THREE.Vector3(); for (const k of L) cen.add(A(k)); cen.divideScalar(L.length);
      L.forEach((k) => { const a = A(k), n = new THREE.Vector3().fromBufferAttribute(N, k), side = a.clone().sub(cen).addScaledVector(n, -a.clone().sub(cen).dot(n)).normalize(); const r = a.clone().addScaledVector(n, -flange).addScaledVector(side, -flange * 0.12), nn = side.clone(); p2.push(a.x, a.y, a.z, r.x, r.y, r.z); const m1 = n.clone().multiplyScalar(0.8).add(nn).normalize(); n2.push(m1.x, m1.y, m1.z, nn.x, nn.y, nn.z); });
      for (let i = 0; i < L.length; i++) { const a = i * 2, b = ((i + 1) % L.length) * 2; i2.push(a, b, b + 1, a, b + 1, a + 1); }
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(n2, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p2.length / 3 * 2), 2)); q.setIndex(i2); add(q, part, m === M.boya ? M.fitil : m);
    }
  }
  const box = (part, m, x, y, z, sx, sy, sz, r = 0.01, rot) => { const g = new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(r, sx / 2.01, sy / 2.01, sz / 2.01)); if (rot) g.rotateX(rot); g.translate(x, y, z); return add(g, part, m); };
  const tube = (part, m, pts, r, seg = 24, closed = false) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', 0.15), seg, r, 10, closed), part, m);
  const yan = (q) => (q > 0 ? 'L' : 'R'), onYan = (q) => 'camurluk' + yan(q), arYan = (q) => (o.bed ? 'kasa' : 'arka' + yan(q)), arOrta = o.bed ? 'kasa' : 'arkaorta';
  const both = (fn) => { fn(1, 'L'); fn(-1, 'R'); }, G = 0.0035;

  /* yan yüzey: omuz çizgisinde en geniş, yukarı ve aşağı hafif toplanır */
  const crease = lerp(o.y0, o.belt, 0.66);
  const X = (y, z) => { const w = halfW(o, z), up = clamp((y - crease) / (o.belt - crease)), dn = clamp((crease - y) / (crease - o.y0)); return w - 0.034 * up ** 1.5 - 0.012 * smooth(0, 0.09, up) - 0.03 * dn ** 2.2 + 0.004 * Math.exp(-(((y - crease) / 0.018) ** 2)); };
  const Ra = o.R + o.arch, low = (z, base) => { let y = base; for (const c of [o.on, o.arka]) { const d = Math.abs(z - c); if (d < Ra) y = Math.max(y, o.R + Math.sqrt(Ra * Ra - d * d)); } return y; };
  const cols = (z0, z1) => { const s = new Set([0, 1]); const n = Math.max(4, Math.round(Math.abs(z1 - z0) / 0.07)); for (let i = 0; i <= n; i++) s.add(i / n); for (const c of [o.on, o.arka]) for (let k = 0; k <= 16; k++) { const z = c + Ra * Math.cos(k / 16 * Math.PI) * (k === 0 || k === 16 ? 0.9999 : 1), t = (z - z0) / (z1 - z0); if (t > 0.002 && t < 0.998) s.add(t); } return [...s].sort((a, b) => a - b).filter((t, i, a) => !i || t - a[i - 1] > 0.004 || t === 1); };
  const rows = Array.from({ length: 29 }, (_, i) => i / 28);
  const flank = (part, z0, z1, base, topF, q) => sheet(part, M.boya, 0, 0, (u, v) => { const z = lerp(z0, z1, u), b = low(z, base), t = topF(z), y = Math.max(b, lerp(base, t, v)); return [q * X(y, z), y, z]; }, [q, 0, 0], { us: cols(z0, z1), vs: rows });
  const sill = o.y0 + 0.10, zHood = o.cowl + 0.03, rearTop = (z) => (o.bed ? o.tailY : topY(o, z)), zq = o.bed ? o.roofR - 0.16 : o.doorR;
  const doors = kapilar(o), sabit = o.bed || o.dik || o.tekKapi, son = doors.at(-1)[2];   // sabit: kapının arkasında açılmayan yan cam var
  /* cam bölümü: t = 0 bel, 1 tavan */
  const beltX = (z) => X(o.belt, z) - 0.012, roofX = o.W - 0.215, gy = (t) => lerp(o.belt, o.roof - 0.035, t), gx = (t, z) => lerp(beltX(z), roofX, Math.max(0, t) ** 1.06), aZ = (t) => lerp(o.cowl, o.wsTop, t), cZ = (t) => lerp(o.glassR, o.roofR, t);
  const pane = (part, m, q, t0, t1, zA, zB, off = 0, nu = 10, nv = 6, fl = 0) => sheet(part, m, nu, nv, (u, v) => { const t = lerp(t0, t1, v), z = lerp(zA(t), zB(t), u); return [q * (gx(t, z) + off), gy(t), z]; }, [q, 0.3, 0], { flange: fl });
  both((q, s) => {
    flank(onYan(q), zHood - 0.01 + G, o.zF - 0.05, o.y0 + 0.02, (z) => topY(o, z) - 0.012, q);
    // çamurluk üstü: yandan kaputa yuvarlanan omuz
    sheet(onYan(q), M.boya, 26, 5, (u, v) => { const z = lerp(zHood - 0.01 + G, o.zF - 0.05, u), a = v * Math.PI / 2, y = topY(o, z) - 0.012; return [q * (X(y, z) - 0.03 * (1 - Math.cos(a)) - 0.075 * v * v), y + 0.016 * Math.sin(a), z]; }, [q * 0.3, 1, 0], { flange: 0.012 });
    for (const [D, z0, z1] of doors) {
      flank(D + s, z0 - G + 0.02, z1 + G, sill, () => o.belt, q);
      const P = D + s, zf = D === 'kapi' ? (t) => aZ(t) - 0.075 : () => z1 + (z0 - z1) - 0.03, zb = D === 'kapi' || sabit ? () => z1 + 0.03 : (t) => cZ(t) + st.cp;
      pane(P, M.cam, q, 0.02, 0.88, (t) => zf(t) - 0.03, (t) => zb(t) + 0.02, -0.008);
      pane(P, M.boya, q, 0.0, 0.94, (t) => zf(t) + 0.004, (t) => zf(t) - 0.034, 0, 2, 8, 0.02); pane(P, M.boya, q, 0.0, 0.94, (t) => zb(t) + 0.026, (t) => zb(t) - 0.004, 0, 2, 8, 0.02); pane(P, M.boya, q, 0.885, 0.945, zf, zb, 0, 14, 1, 0.02);
      pane(P, M.fitil, q, 0.0, 0.035, zf, zb, 0.004, 14, 1, 0.01); pane(P, M.fitil, q, 0.865, 0.885, zf, zb, 0.001, 14, 1, 0.004);
      // iç döşeme, kol, kapı kolu
      sheet(P, M.ic, 8, 6, (u, v) => { const z = lerp(z0 - 0.03, z1 + 0.03, u), y = lerp(sill + 0.02, o.belt - 0.005, v); return [q * (X(y, z) - 0.075), y, z]; }, [-q, 0, 0], { flange: 0 });
      box(P, M.plastik, q * (o.W - 0.115), lerp(o.y0, o.belt, 0.62), (z0 + z1) / 2, 0.06, 0.035, Math.min(0.42, (z0 - z1) * 0.6), 0.014); box(P, st.krom ? M.krom : st.tampon === 'boya' ? M.boya : M.plastik, q * (X(o.belt - 0.10, z1 + 0.13) + 0.012), o.belt - 0.10, z1 + 0.13, 0.026, 0.026, 0.13, 0.01);
      sheet(P, M.fitil, 12, 2, (u, v) => { const z = lerp(z0 + 0.01, z1 + 2 * G, u), y = crease - 0.115 + v * 0.045; return [q * (X(y, z) + 0.009 * Math.sin(Math.PI * clamp(v, 0.08, 0.92))), y, z]; }, [q, 0, 0], { flange: 0.008 });
    }
    if (sabit) {   // kapının arkasındaki sabit parça ve yan cam
      const zk = zq + 0.036; if (o.bed) flank('govde', o.bPillar - G, zk, sill, () => o.belt, q);
      const a = () => son - 0.03, b = (t) => cZ(t) + st.cp - 0.01; pane('govde', M.cam, q, 0.02, 0.9, a, b, -0.008); pane('govde', M.fitil, q, 0, 0.035, a, b, 0.004, 8, 1, 0.01); pane('govde', M.fitil, q, 0.865, 0.885, a, b, 0.002, 8, 1, 0.004); pane('govde', M.boya, q, 0.885, 0.96, a, b, 0, 8, 1, 0.02);
      if (o.yuksek) for (const z of [lerp(son, o.glassR, 0.47)]) pane('govde', M.fitil, q, 0.02, 0.9, () => z + 0.03, () => z - 0.03, 0.003, 2, 6, 0.012);
      if (o.bed) sheet('govde', M.ic, 6, 6, (u, v) => { const z = lerp(o.bPillar, zk, u), y = lerp(sill, o.belt, v); return [q * (X(y, z) - 0.06), y, z]; }, [-q, 0, 0], { flange: 0 });
    }
    // eşik, direkler, tavan kenarı
    sheet('govde', kind === 'suv' ? M.plastik : M.boya, 18, 3, (u, v) => { const z = lerp(o.cowl + 0.02, zq, u), y = lerp(o.y0, sill - 2 * G, v); return [q * (X(y, z) - 0.004), y, z]; }, [q, 0, 0]);
    pane('govde', M.boya, q, 0, 1, (t) => aZ(t), (t) => aZ(t) - 0.071, 0, 3, 12, 0.03);
    pane('govde', M.fitil, q, 0, 0.95, () => o.bPillar + 0.035, () => o.bPillar - 0.035, -0.02, 2, 6, 0.02); if (o.dik) pane('govde', M.fitil, q, 0, 0.95, () => o.doorR + 0.035, () => o.doorR - 0.035, -0.012, 2, 6, 0.02);
    pane('govde', M.boya, q, 0, 1, (t) => cZ(t) + st.cp - 0.004, (t) => cZ(t), 0, 6, 12, 0.03);
    sheet('govde', M.boya, 20, 6, (u, v) => { const z = lerp(o.wsTop, o.roofR, u), a = v * Math.PI / 2; return [q * (roofX + 0.004 - 0.05 * (1 - Math.cos(a)) - 0.02 * v), gy(0.95) + (o.roof - gy(0.95) - 0.006) * Math.sin(a), z]; }, [q, 1, 0], { flange: 0.012 });
    sheet('govde', M.alt, 10, 5, (u, v) => { const z = lerp(o.cowl, zq, u), y = lerp(o.y0 + 0.02, o.belt - 0.02, v); return [q * (o.W - 0.17), y * 0.35 + (o.y0 + 0.03) * 0.65, z]; }, [q, 0, 0], { flange: 0 });
    // dış ayna
    const mz = o.cowl - 0.20, mx = q * (beltX(mz) + 0.11); box('kapi' + s, st.krom ? (kind === 'kupe' ? M.krom : M.plastik) : st.tampon === 'boya' || kind === 'suv' ? M.boya : M.fitil, mx, o.belt + 0.10, mz, 0.17, o.bed || o.yuksek ? 0.20 : 0.115, 0.055, 0.025); box('kapi' + s, M.plastik, q * (beltX(mz) + 0.01), o.belt + 0.05, mz, 0.09, 0.03, 0.035, 0.012);
    // davlumbaz içi ve dudağı
    for (const [c, part] of [[o.on, onYan(q)], [o.arka, arYan(q)]]) {
      sheet(part, M.alt, 18, 4, (u, v) => { const a = lerp(-0.12, Math.PI + 0.12, u); return [q * lerp(X(o.R + Ra, c) - 0.02, o.track - o.w / 2 - 0.10, v), o.R + Math.sin(a) * (Ra + 0.012), c + Math.cos(a) * (Ra + 0.012)]; }, [0, 1, 0], { flange: 0 });
      const lip = st.dudak ? 0.055 : 0.016, thick = st.dudak ? (o.bed ? 0.035 : 0.018) : 0.008; sheet(part, st.dudak ? M.plastik : M.boya, 26, 4, (u, v) => { const a = lerp(0.02, Math.PI - 0.02, u), r = Ra - 0.004 + lip * v, y = o.R + Math.sin(a) * r, z = c + Math.cos(a) * r; return [q * (X(Math.max(o.y0, y), z) + thick * Math.sin(Math.PI * clamp(v * 0.8 + 0.12, 0, 1))), y, z]; }, [q, 0, 0], { flange: 0.02 });
    }
    flank(arYan(q), zq - G, o.zR + 0.02, o.y0 + 0.02, (z) => rearTop(z) - 0.012, q);
  });
  /* kaput */
  const hw = (z) => X(topY(o, z) - 0.012, z) - 0.108 - G, hy = (x, z) => topY(o, z) + 0.006 + 0.022 * (1 - (x / hw(z)) ** 2) + 0.008 * smooth(0.56, 0.36, Math.abs(x)) - 0.012 * smooth(o.zF - 0.12, o.zF - 0.03, z);
  sheet('kaput', M.boya, 34, 26, (u, v) => { const z = lerp(o.cowl + 0.075, o.zF - 0.035, v), x = lerp(-hw(z), hw(z), u); return [x, hy(x, z), z]; }, [0, 1, 0], { flange: 0.02 });
  sheet('kaput', M.alt, 8, 8, (u, v) => { const z = lerp(o.cowl + 0.09, o.zF - 0.06, v), x = lerp(-hw(z), hw(z), u) * 0.97; return [x, hy(x, z) - 0.022, z]; }, [0, -1, 0], { flange: 0 });
  sheet('govde', M.plastik, 20, 3, (u, v) => { const x = lerp(-1, 1, u) * (o.W - 0.13), z = lerp(o.cowl - 0.02, o.cowl + 0.072, v); return [x, o.belt - 0.012 + 0.014 * (1 - (x / o.W) ** 2), z + 0.05 * (1 - (x / o.W) ** 2) * (1 - v)]; }, [0, 1, 0]);
  /* ön ve arka cam, tavan */
  const wx = (t) => gx(t, aZ(t)), rx = (t) => gx(t, cZ(t));
  const wind = (m, u0, u1, t0, t1, off, nu, nv, fl = 0) => sheet('govde', m, nu, nv, (u, v) => { const t = lerp(t0, t1, v), k = lerp(u0, u1, u); return [k * wx(t), gy(t) + 0.02 * t * (1 - k * k), aZ(t) + (0.085 - 0.03 * t) * (1 - k * k) + off]; }, [0, 0.5, 1], { flange: fl });
  wind(M.cam, -0.99, 0.99, 0.0, 1, -0.004, 26, 14); wind(M.fitil, -1, -0.955, 0, 1, 0.001, 2, 12, 0.012); wind(M.fitil, 0.955, 1, 0, 1, 0.001, 2, 12, 0.012); wind(M.fitil, -1, 1, 0.955, 1, 0.001, 22, 1, 0.012); wind(M.fitil, -1, 1, 0, 0.05, 0.001, 22, 1, 0.012);
  const back = (m, u0, u1, t0, t1, off, nu, nv, fl = 0) => sheet('govde', m, nu, nv, (u, v) => { const t = lerp(t0, t1, v), k = lerp(u0, u1, u); return [k * rx(t), gy(t) + 0.012 * t * (1 - k * k), cZ(t) - (o.bed ? 0.012 : o.dik ? 0.03 : 0.05) * (1 - k * k) - off]; }, [0, 0.4, -1], { flange: fl });
  const bt = o.bed ? 0.12 : 0; back(M.cam, -0.9, 0.9, bt, 0.93, -0.004, 22, 10); for (const k of [[-1, -0.88], [0.88, 1]]) back(M.boya, k[0], k[1], 0, 1, 0, 3, 10, 0.012); back(M.boya, -0.9, 0.9, 0.92, 1, 0, 18, 1, 0.012); if (bt) back(M.boya, -0.9, 0.9, 0, bt + 0.01, 0, 18, 1, 0.012);
  for (const k of [[-0.89, -0.865], [0.865, 0.89]]) back(M.fitil, k[0], k[1], bt, 0.93, 0.004, 1, 10, 0.006); back(M.fitil, -0.89, 0.89, 0.905, 0.93, 0.004, 18, 1, 0.006); back(M.fitil, -0.89, 0.89, bt, bt + 0.03, 0.004, 18, 1, 0.006);
  const roofW = roofX - 0.066, roofY = (x, z) => { const t = (z - o.roofR) / (o.wsTop - o.roofR); return o.roof + 0.016 * (1 - (x / roofW) ** 2) + 0.012 * Math.sin(Math.PI * t) - 0.006 + (o.bed ? 0.006 * smooth(0.6, 1, Math.cos(x * 34)) * smooth(0, 0.1, t) * smooth(1, 0.9, t) : 0); };
  sheet('tavan', M.boya, o.bed ? 80 : 30, 24, (u, v) => { const z = lerp(o.wsTop + 0.012, o.roofR - 0.012, v), x = lerp(-roofW, roofW, u); return [x, roofY(x, z), z]; }, [0, 1, 0], { flange: 0.014 });
  sheet('tavan', M.tavanic, 12, 12, (u, v) => { const z = lerp(o.wsTop, o.roofR, v), x = lerp(-roofX, roofX, u); return [x, o.roof - 0.04, z]; }, [0, -1, 0], { flange: 0 });
  /* burun */
  const bow = (x, k = 0.03) => -k * (x / o.W) ** 2 - 0.012 * smooth(o.W - 0.16, o.W, Math.abs(x)), hF = topY(o, o.zF), zN = o.zF - 0.02, xN = halfW(o, o.zF) - 0.035, f0 = o.bump[1] - 0.03, f1 = hF - 0.03, fh = f1 - f0;
  const face = (part, m, x0, x1, y0, y1, off, nu, nv, fl = 0.012) => sheet(part, m, nu, nv, (u, v) => { const x = lerp(x0, x1, u); return [x, lerp(y0, y1, v), zN + bow(x) + (typeof off === 'function' ? off(u, v) : off)]; }, [0, 0, 1], { flange: fl });
  face('panjur', M.alt, -xN, xN, f0 - 0.1, f1, -0.085, 20, 4, 0); sheet('panjur', M.boya, 40, 3, (u, v) => { const x = lerp(-xN, xN, u), top = Math.abs(x) < hw(o.zF - 0.035) ? hy(x, o.zF - 0.035) - 0.012 : hF - 0.004; return [x, lerp(f1 - 0.035, top, v), zN + bow(x) + 0.004 - 0.012 * v * v]; }, [0, 0, 1], { flange: 0.02 }); face('panjur', M.boya, -xN, xN, f0 - 0.02, f0 + 0.035, 0.002, 26, 2);
  const lx0 = xN * st.farIc, lx1 = xN * st.farDis, gyA = f0 + 0.045, gyB = f1 - 0.045; const slats = st.izgara;
  for (let i = 0; i < slats; i++) face('panjur', kind === 'sedan' || kind === 'hatchback' ? M.plastik : M.fitil, -lx0 + 0.015, lx0 - 0.015, lerp(gyA, gyB, (i + 0.22) / slats), lerp(gyA, gyB, (i + 0.78) / slats), -0.004, 20, 1, 0.022);
  face('panjur', M.krom, -lx0 + 0.01, lx0 - 0.01, gyB, gyB + 0.012, 0.006, 20, 1, 0.012); face('panjur', M.krom, -lx0 + 0.01, lx0 - 0.01, gyA - 0.012, gyA, 0.006, 20, 1, 0.012);
  both((q) => {
    const pair = (a, b) => (q > 0 ? [a, b] : [-b, -a]), cy = (gyA + gyB) / 2, H = gyB - gyA; const [a, b] = pair(lx0, lx1); // yuvası, çanak yansıtıcı ve şeffaf dış cam
    face('panjur', st.krom ? M.krom : M.siyah, a, b, gyA, gyB, (u, v) => -0.066 * smooth(1, 0.86, Math.max(Math.abs(u * 2 - 1), Math.abs(v * 2 - 1))), 22, 16, 0.02);
    const bowl = (c, d, e0, e1, dep, rib) => face('panjur', M.far, c, d, e0, e1, (u, v) => { const k = Math.max(Math.abs(u * 2 - 1), Math.abs(v * 2 - 1)), p = Math.hypot(u * 2 - 1, v * 2 - 1) / 1.42; return -0.010 - dep * (1 - (0.6 * p * p + 0.4 * k ** 3)) + (rib ? 0.0022 * Math.cos(u * rib * Math.PI * 2) : 0); }, rib ? 60 : 22, 14, 0.004);
    const bulb = (x, r, off) => { add(new THREE.SphereGeometry(r, 20, 14).translate(x, cy, zN + bow(x) + off), 'panjur', M.far); };
    if (st.far === 'kare') {
      const old = kind === 'sedan' || kind === 'minibus', W2 = Math.abs(b - a), m = (a + b) / 2, e0 = gyA + 0.010, e1 = gyB - 0.010;
      if (old) { bowl(a + 0.010, b - 0.010, e0, e1, 0.046, 11); bulb(m, 0.016, -0.034); }
      else {   // mercekli iki göz ve gündüz ışığı
        for (const [k, r] of [[-1, 0.40], [1, 0.34]]) { const x = m + k * W2 * 0.235, R1 = Math.min((e1 - e0) * r, W2 * 0.21); add(new THREE.TorusGeometry(R1, 0.005, 10, 36).translate(x, cy + 0.008, zN + bow(x) - 0.020), 'panjur', M.krom); add(new THREE.LatheGeometry([[0.008, -0.045], [R1 * 0.55, -0.040], [R1 * 0.85, -0.030], [R1, -0.020]].map((p) => new THREE.Vector2(...p)), 30).rotateX(Math.PI / 2).translate(x, cy + 0.008, zN + bow(x)), 'panjur', M.far); add(new THREE.SphereGeometry(R1 * 0.62, 24, 14).scale(1, 1, 0.55).translate(x, cy + 0.008, zN + bow(x) - 0.034), 'panjur', M.farcam); }
        face('panjur', M.gun, a + 0.014, b - 0.014, gyA + 0.007, gyA + 0.015, -0.014, 12, 1, 0.004); const xo = q > 0 ? b - 0.012 : a + 0.004; face('panjur', M.gun, xo, xo + 0.008, gyA + 0.007, gyB - 0.016, -0.014, 1, 6, 0.004);
      }
      face('panjur', M.farcam, a - 0.001, b + 0.001, gyA - 0.001, gyB + 0.001, (u, v) => 0.004 + 0.007 * (1 - (u * 2 - 1) ** 2) * (1 - (v * 2 - 1) ** 2), 14, 8, 0.012);
    } else for (const k of st.far === 'cift' ? [0.26, 0.74] : [0.5]) {
      const r = st.far === 'cift' ? Math.min(H * 0.47, (lx1 - lx0) * 0.235) : H * 0.47, x = q * lerp(lx0, lx1, k), z = zN + bow(x);
      add(new THREE.LatheGeometry([[0.004, -0.058], [r * 0.35, -0.053], [r * 0.7, -0.034], [r * 0.92, -0.012], [r, 0.004]].map((p) => new THREE.Vector2(...p)), 40).rotateX(Math.PI / 2).translate(x, cy, z), 'panjur', M.far); bulb(x, 0.014, -0.036);
      add(new THREE.SphereGeometry(r * 1.7, 32, 10, 0, Math.PI * 2, 0, 0.63).rotateX(Math.PI / 2).translate(x, cy, z - r * 1.7 * Math.cos(0.63) + 0.006), 'panjur', M.farcam); add(new THREE.TorusGeometry(r, 0.010, 12, 44).translate(x, cy, z + 0.006), 'panjur', M.krom); if (k <= 0.5) face('panjur', M.siyah, Math.min(a, b), Math.max(a, b), gyA, gyB, -0.062, 6, 3, 0);
    }
    const [e, f] = pair(lx1 + 0.012, xN - 0.004); face('panjur', M.sinyal, e, f, gyA, gyB, 0.003, 5, 4, 0.02);
  });
  // köşe kapağı: çamurluğun ucu ile ön/arka yüz arasını kapatır
  const corner = (part, q, zA, x1, zB, y0, top) => { sheet(part, M.boya, 5, 14, (u, v) => { const y = lerp(y0, top, v), xa = X(y, zA) - 0.001, a = u * Math.PI / 2; return [q * lerp(xa, x1, 1 - Math.cos(a)), y, lerp(zA, zB, Math.sin(a))]; }, [q, 0, Math.sign(zB)], { flange: 0 }); sheet(part, M.boya, 6, 3, (u, v) => { const xa = X(top, zA), x = lerp(xa, xa - 0.15, u); return [q * x, top + 0.014 * Math.sin(Math.min(1, u * 1.6) * Math.PI / 2) - 0.003, lerp(zA + Math.sign(zB) * -0.01, zB, v)]; }, [0, 1, 0], { flange: 0 }); };
  both((q) => { corner(onYan(q), q, o.zF - 0.052, xN - 0.006, zN + bow(xN) + 0.004, f0 - 0.02, topY(o, o.zF - 0.052) - 0.010); if (!o.bed) corner(arYan(q), q, o.zR + 0.022, halfW(o, o.zR) - 0.026, o.zR + 0.004, f0 - 0.02, o.tailY - 0.012); });
  /* tamponlar: yatay profil, köşelerden yana döner */
  const bumper = (part, end, sgn, m) => {
    const hwB = halfW(o, end) + 0.028, path = [], wrap = 0.40; for (let i = 0; i <= 8; i++) path.push([-hwB - 0.004, end - sgn * lerp(wrap, 0.10, i / 8), -1, 0]); for (let i = 1; i <= 8; i++) { const a = i / 8 * Math.PI / 2; path.push([-hwB + 0.10 * (1 - Math.cos(a)), end - sgn * (0.10 - 0.10 * Math.sin(a)) + sgn * 0.045 * Math.sin(a), -Math.cos(a), Math.sin(a) * sgn]); } const L = path.length; for (let i = 1; i < 14; i++) { const x = lerp(-hwB + 0.10, 0, i / 14); path.push([x, end + sgn * (0.045 + 0.018 * (1 - (x / hwB) ** 2)), 0, sgn]); } path.push([0, end + sgn * 0.063, 0, sgn]); for (let i = path.length - 2; i >= 0; i--) { const p = path[i]; path.push([-p[0], p[1], -p[2], p[3]]); }
    const y0 = o.bump[0], h = o.bump[1] - y0, prof = [[-0.05, 0.0], [0.012, 0.01], [0.03, 0.05], [0.032, 0.3], [0.028, 0.36], [0.028, 0.62], [0.032, 0.68], [0.03, 0.94], [0.012, 0.99], [-0.05, 1]], n = path.length - 1;
    sheet(part, m, 0, 0, (u, v) => { const p = path[Math.round(u * n)], c = prof[Math.round(v * (prof.length - 1))]; return [p[0] + p[2] * c[0], y0 + h * c[1], p[1] + p[3] * c[0]]; }, [0, 0, sgn], { us: path.map((_, i) => i / n), vs: prof.map((_, i) => i / (prof.length - 1)), flange: 0 });
    // alt etek
    sheet(part, M[st.etek], 24, 3, (u, v) => { const x = lerp(-1, 1, u) * (hwB - 0.07); return [x, lerp(o.y0 - 0.02, y0 + 0.03, v), end + sgn * (bow(x) + 0.0 - 0.06 * (1 - v))]; }, [0, 0, sgn]);
  };
  bumper('ontampon', o.zF, 1, M[st.tampon]); bumper('arkatampon', o.zR, -1, M[st.tampon]);
  box('ontampon', M.plaka, 0, (o.bump[0] + o.bump[1]) / 2, o.zF + 0.10, 0.46, 0.10, 0.008, 0.003); if (o.bed) both((q) => box('ontampon', M.fitil, q * 0.42, o.bump[1] - 0.05, o.zF + 0.08, 0.10, 0.12, 0.05, 0.02));
  if (kind === 'sedan') for (const [part, z, sg] of [['ontampon', o.zF, 1], ['arkatampon', o.zR, -1]]) sheet(part, M.krom, 30, 1, (u, v) => { const x = lerp(-1, 1, u) * (halfW(o, z) - 0.06); return [x, o.bump[0] + (o.bump[1] - o.bump[0]) * (0.44 + v * 0.1), z + sg * (0.045 + 0.018 * (1 - (x / o.W) ** 2) + 0.031)]; }, [0, 0, sg], { flange: 0.004 });

  /* arka */
  const xR = halfW(o, o.zR) - 0.02, zT = o.zR + 0.01, rearFace = (part, m, x0, x1, y0, y1, off, nu, nv, fl = 0.014) => sheet(part, m, nu, nv, (u, v) => { const x = lerp(x0, x1, u); return [x, lerp(y0, y1, v), zT - bow(x, 0.02) - off]; }, [0, 0, -1], { flange: fl });
  if (!o.bed) {
    const lw = xR * st.kapak, ty = (z) => topY(o, z), lt = (z) => X(ty(z) - 0.012, z) - 0.108 - G; const y0 = o.bump[1] + 0.0, y1 = o.tailY - 0.03;
    both((q) => sheet(arYan(q), M.boya, 14, 5, (u, v) => { const z = lerp(o.glassR + 0.10, o.zR + 0.02, u), a = v * Math.PI / 2, y = ty(z) - 0.012; return [q * (X(y, z) - 0.03 * (1 - Math.cos(a)) - 0.075 * v * v), y + 0.016 * Math.sin(a), z]; }, [q * 0.3, 1, 0], { flange: 0.012 }));
    sheet('govde', M.boya, 18, 3, (u, v) => { const x = lerp(-1, 1, u) * (o.W - 0.14), z = lerp(o.glassR + 0.01, o.glassR - 0.05, v); return [x, o.belt - 0.004 + 0.008 * (1 - (x / o.W) ** 2), z - 0.05 * (1 - (x / o.W) ** 2) * (1 - v)]; }, [0, 1, 0]);
    if (o.dik) sheet('bagaj', M.boya, 24, 3, (u, v) => { const x = lerp(-lw + G, lw - G, u); return [x, y1 + 0.012 + 0.022 * v, lerp(zT - bow(x, 0.02), o.glassR - 0.03 * (1 - (x / o.W) ** 2) - 0.004, v)]; }, [0, 1, -0.5], { flange: 0.01 });
    else sheet('bagaj', M.boya, 30, 18, (u, v) => { const z = lerp(o.glassR - 0.055, o.zR + 0.025, v), x = lerp(-lt(z), lt(z), u); return [x, ty(z) + 0.004 + 0.016 * (1 - (x / o.W) ** 2) - 0.03 * smooth(0.93, 1, v) + 0.012 * Math.exp(-(((v - 0.88) / 0.05) ** 2)), z]; }, [0, 1, 0], { flange: 0.02 });
    rearFace('bagaj', M.boya, -lw + G, lw - G, y0 + 0.05, y1 + 0.012, 0, 22, 8); rearFace(arOrta, M.alt, -xR, xR, y0 - 0.05, y1, -0.04, 18, 3, 0); rearFace(arOrta, M.boya, -xR, xR, y0 - 0.02, y0 + 0.042, 0, 24, 2); rearFace('bagaj', M.plaka, -0.24, 0.24, y0 + 0.10, y0 + 0.20, 0.008, 6, 2, 0.006); rearFace('bagaj', M.krom, -0.2, 0.2, y0 + 0.225, y0 + 0.24, 0.012, 8, 1, 0.012);
    both((q) => { const band = (m, k0, k1, a, b) => { const p = [q * lerp(lw + G, xR, k0), q * lerp(lw + G, xR, k1)].sort((x, y) => x - y); rearFace(arYan(q), m, p[0], p[1], lerp(y0 + 0.05, y1, a), lerp(y0 + 0.05, y1, b), 0.006, 8, 4, 0.02); }; band(M.stop, 0, 0.62, 0, 0.66); band(M.stop, 0, 0.62, 0.68, 1); band(M.sinyal, 0.64, 1, 0.4, 1); band(M.plaka, 0.64, 1, 0, 0.38); rearFace(arYan(q), M.boya, ...[q * (lw + G), q * xR].sort((x, y) => x - y), y1 + 0.002, y1 + 0.016, 0.002, 8, 1); });
  } else {
    const bz0 = zq - 0.02, bz1 = o.zR + 0.055, bi = o.W - 0.115, yb = o.bedFloor;
    sheet('govde', M.boya, 20, 6, (u, v) => { const x = lerp(-1, 1, u) * (o.W - 0.05); return [x, lerp(o.y0 + 0.05, o.belt + 0.012, v), o.roofR - 0.125]; }, [0, 0, -1]);
    sheet('kasa', M.plastik, 60, 20, (u, v) => { const x = lerp(-bi, bi, u); return [x, yb + 0.012 + 0.012 * smooth(-0.3, 0.3, Math.cos(x * 48)), lerp(bz0, bz1, v)]; }, [0, 1, 0], { flange: 0.02 });
    both((q) => {
      sheet('kasa', M.plastik, 22, 6, (u, v) => [q * (bi + 0.012 * v), lerp(yb, o.tailY - 0.015, v), lerp(bz0, bz1, u)], [-q, 0, 0], { flange: 0 });
      sheet('kasa', M.boya, 24, 6, (u, v) => { const z = lerp(bz0, bz1, u), a = v * Math.PI, xo = X(o.tailY - 0.012, z), xi = bi + 0.012; return [q * (lerp(xo, xi, (1 - Math.cos(a)) / 2)), o.tailY - 0.012 + 0.022 * Math.sin(a), z]; }, [0, 1, 0], { flange: 0.01 });
      box('kasa', M.plastik, q * (bi - 0.10), yb + 0.11, o.arka, 0.22, 0.22, 0.98, 0.05);
      box('kasa', M.stop, q * (xR - 0.035), lerp(yb, o.tailY, 0.62), zT + 0.002, 0.085, 0.20, 0.05, 0.014); box('kasa', M.sinyal, q * (xR - 0.035), lerp(yb, o.tailY, 0.20), zT + 0.002, 0.085, 0.07, 0.05, 0.014); rearFace('kasa', M.boya, ...[q * (xR - 0.095), q * (xR + 0.012)].sort((a, b) => a - b), o.bump[1] - 0.02, o.tailY + 0.002, -0.012, 3, 8);
      // devrilme çubuğu
      tube('govde', M.fitil, [[q * (bi - 0.09), yb, zq - 0.13], [q * (bi - 0.09), o.roof - 0.06, zq - 0.13], [q * (bi - 0.16), o.roof + 0.01, zq - 0.13], [0, o.roof + 0.015, zq - 0.13]], 0.034, 30); tube('govde', M.fitil, [[q * (bi - 0.09), o.roof - 0.16, zq - 0.13], [q * (bi - 0.09), yb + 0.05, zq - 0.68]], 0.028, 10);
      add(new THREE.CylinderGeometry(0.085, 0.075, 0.06, 24).rotateX(Math.PI / 2).translate(q * 0.32, o.roof + 0.10, zq - 0.10), 'govde', M.fitil); add(new THREE.SphereGeometry(0.11, 24, 8, 0, Math.PI * 2, 0, 0.8).rotateX(Math.PI / 2).translate(q * 0.32, o.roof + 0.10, zq - 0.148), 'govde', M.krom);
    });
    const tw = xR - 0.10; sheet('bagaj', M.boya, 28, 10, (u, v) => { const x = lerp(-tw, tw, u), y = lerp(yb - 0.05, o.tailY + 0.004, v), in_ = smooth(0.12, 0.17, v) * smooth(0.88, 0.83, v) * smooth(0.06, 0.09, u) * smooth(0.94, 0.91, u); return [x, y, zT - 0.012 + 0.014 * in_]; }, [0, 0, -1]); sheet('bagaj', M.plastik, 10, 4, (u, v) => [lerp(-tw, tw, u), lerp(yb - 0.02, o.tailY, v), zT + 0.045], [0, 0, 1], { flange: 0 }); sheet('bagaj', M.boya, 20, 2, (u, v) => [lerp(-tw, tw, u), o.tailY + 0.004, lerp(zT - 0.012, zT + 0.046, v)], [0, 1, 0], { flange: 0 });
    box('bagaj', M.fitil, 0, lerp(yb, o.tailY, 0.80), zT - 0.018, 0.22, 0.07, 0.03, 0.012); box('arkatampon', M.plaka, 0, (o.bump[0] + o.bump[1]) / 2, o.zR - 0.10, 0.46, 0.10, 0.008, 0.003);
  }

  /* plaka yazısı, model adı, anten, egzoz ucu, yakıt kapağı, yan sinyal */
  const sign = (part, m, w, h, x, y, z, back) => { const g = new THREE.PlaneGeometry(w, h, 8, 1); if (back) g.rotateY(Math.PI); g.translate(x, y, z); add(g, part, m); };
  sign('ontampon', M.plakayazi, 0.455, 0.0995, 0, (o.bump[0] + o.bump[1]) / 2, o.zF + 0.1055); if (o.bed) sign('arkatampon', M.plakayazi, 0.455, 0.0995, 0, (o.bump[0] + o.bump[1]) / 2, o.zR - 0.1055, true);
  else { sign('bagaj', M.plakayazi, 0.46, 0.098, 0, o.bump[1] + 0.15, zT - 0.0125, true); }
  { const y = o.bed ? lerp(o.bedFloor, o.tailY, 0.30) : o.tailY - 0.085, x = -xR * (o.dik ? 0.42 : 0.30), z = zT - bow(x, 0.02) - (o.bed ? 0.006 : 0.0045); if (Math.abs(x) < xR * st.kapak - 0.10 || o.bed) sign('bagaj', M.adi, 0.20, 0.032, x, y, z, true); }
  { const x = o.bed ? 0.62 : 0; if (o.bed) tube('camurlukL', M.siyah, [[x, topY(o, o.cowl + 0.12), o.cowl + 0.12], [x + 0.02, o.roof - 0.05, o.cowl - 0.05]], 0.0028, 8); else if (o.dik) { tube('tavan', M.siyah, [[0, o.roof + 0.004, o.roofR + 0.12], [0, o.roof + 0.05, o.roofR + 0.08], [0, o.roof + 0.20, o.roofR - 0.05]], 0.0032, 10); box('tavan', M.siyah, 0, o.roof + 0.012, o.roofR + 0.12, 0.035, 0.022, 0.07, 0.010); } }
  for (const x of kind === 'kupe' ? [0.50, 0.42, -0.42, -0.50] : kind === 'suv' ? [0.52, -0.52] : [-0.46]) { const g = new THREE.LatheGeometry([[0.026, 0.10], [0.032, 0.09], [0.034, 0], [0.030, -0.004], [0.027, 0.0], [0.025, 0.09]].map((p) => new THREE.Vector2(...p)), 26).rotateX(Math.PI / 2).translate(x, o.y0 + 0.01, o.zR - 0.035); add(g, 'arkatampon', M.krom); }
  { const z = lerp(o.arka - Ra, o.zR, o.bed ? 0.35 : 0.30), y = lerp(o.y0, o.belt, o.bed ? 0.70 : 0.80), part = arYan(-1), ring = (m, r0, r1, off, seg = 36) => sheet(part, m, seg, 2, (u, v) => { const a = u * Math.PI * 2, r = lerp(r0, r1, v), yy = y + Math.sin(a) * r, zz = z + Math.cos(a) * r; return [-(X(yy, zz) + off), yy, zz]; }, [-1, 0, 0], { flange: 0 }); ring(M.siyah, 0.066, 0.070, 0.0012); ring(M.boya, 0.0, 0.066, 0.0022); }
  both((q) => { const z = o.on - Ra - 0.055, y = crease + 0.045; if (z > o.cowl + 0.07) sheet(onYan(q), M.sinyal, 6, 3, (u, v) => { const zz = z + (u - 0.5) * 0.052, yy = y + (v - 0.5) * 0.022; return [q * (X(yy, zz) + 0.007 * Math.sin(Math.PI * clamp(v, 0.1, 0.9))), yy, zz]; }, [q, 0, 0], { flange: 0.006 }); });
  if (o.dik) { tube('bagaj', M.siyah, [[0.02, o.belt + 0.02, o.glassR - 0.045], [-0.16, o.belt + 0.05, o.glassR - 0.050], [-0.34, o.belt + 0.065, o.glassR - 0.046]], 0.006, 14); add(new THREE.CylinderGeometry(0.020, 0.022, 0.035, 20).rotateX(Math.PI / 2).translate(0.02, o.belt + 0.02, o.glassR - 0.034), 'bagaj', M.siyah); }

  /* araca özel parçalar */
  if (st.serit) {   // kaput kepçesi, şeritler, arka kanat
    const z0 = lerp(o.cowl, o.zF, 0.30), z1 = lerp(o.cowl, o.zF, 0.66);
    sheet('kaput', M.boya, 14, 12, (u, v) => { const x = lerp(-0.20, 0.20, u), z = lerp(z0, z1, v), k = smooth(0, 0.22, u) * smooth(1, 0.78, u) * smooth(0, 0.35, v); return [x, hy(x, z) + 0.002 + 0.055 * k, z]; }, [0, 1, 0], { flange: 0.004 });
    sheet('kaput', M.fitil, 10, 2, (u, v) => { const x = lerp(-0.155, 0.155, u); return [x, hy(x, z1) + lerp(0.004, 0.048, v), z1 + 0.003]; }, [0, 0, 1], { flange: 0 });
    both((q) => { for (const [p, f, a, b] of [['kaput', hy, o.cowl + 0.08, o.zF - 0.045], ['tavan', roofY, o.roofR - 0.008, o.wsTop + 0.008]]) sheet(p, M.fitil, 4, 26, (u, v) => { const x = q * lerp(0.235, 0.345, u), z = lerp(a, b, v); return [x, f(x, z) + 0.0025, z]; }, [0, 1, 0], { flange: 0 }); sheet('bagaj', M.fitil, 4, 12, (u, v) => { const z = lerp(o.glassR - 0.06, o.zR + 0.06, v), x = q * lerp(0.235, 0.345, u); return [x, topY(o, z) + 0.0075 + 0.016 * (1 - (x / o.W) ** 2) + 0.012 * Math.exp(-(((v - 0.88) / 0.05) ** 2)), z]; }, [0, 1, 0], { flange: 0 }); box('bagaj', M.boya, q * 0.44, o.tailY + 0.055, o.zR + 0.13, 0.03, 0.10, 0.12, 0.012); });
    box('bagaj', M.boya, 0, o.tailY + 0.112, o.zR + 0.115, 1.28, 0.026, 0.17, 0.012, 0.10);
  }
  if (st.spoyler) sheet('govde', M.boya, 22, 5, (u, v) => { const x = lerp(-roofW, roofW, u), k = 1 - (x / roofW) ** 4; return [x, o.roof - 0.004 + 0.012 * k - 0.03 * v * v, o.roofR - 0.01 - 0.13 * v * (0.7 + 0.3 * k)]; }, [0, 1, 0], { flange: 0.016 });
  if (st.raylar) both((q) => { const x = q * (roofX - 0.045), a = o.wsTop - 0.22, b = o.roofR + 0.12; tube('tavan', M.celik, [[x, o.roof - 0.004, a], [x, o.roof + 0.052, a - 0.12], [x, o.roof + 0.052, (a + b) / 2], [x, o.roof + 0.052, b + 0.12], [x, o.roof - 0.004, b]], 0.014, 40); box('tavan', M.celik, x, o.roof + 0.02, (a + b) / 2, 0.024, 0.06, 0.05, 0.008); });
  if (kind === 'suv') for (const [part, z, sg] of [['ontampon', o.zF, 1], ['arkatampon', o.zR, -1]]) sheet(part, M.celik, 20, 3, (u, v) => { const x = lerp(-0.44, 0.44, u); return [x, lerp(o.y0 + 0.0, o.bump[0] + 0.01, v), z + sg * (0.02 - 0.05 * (1 - v))]; }, [0, 0, sg], { flange: 0.014 });
  if (o.yuksek) both((q) => { sheet(arYan(q), M.fitil, 20, 1, (u, v) => { const z = lerp(son - 0.02, o.zR + 0.12, u), y = o.belt - 0.035 + v * 0.022; return [q * (X(y, z) + 0.003), y, z]; }, [q, 0, 0], { flange: 0.006 }); });

  buildInterior({ kind, o, C, add, sheet, X, gx, gy, aZ, cZ, halfW });
  /* alt takım, motor */
  const xe = o.rail + 0.05; for (const q of [1, -1]) { box('govde', M.alt, q * o.rail, o.yL + 0.02, (o.on + o.arka) / 2, 0.08, 0.10, o.on - o.arka + 1.0, 0.012); } sheet('govde', M.alt, 8, 14, (u, v) => [lerp(-xe, xe, u), o.y0 - 0.02, lerp(o.cowl, o.arka + 0.4, v)], [0, -1, 0], { flange: 0 });
  sheet('govde', M.alt, 8, 4, (u, v) => { const x = lerp(-1, 1, u) * (o.W - 0.18); return [x, lerp(o.y0, o.belt - 0.03, v), o.cowl + 0.05]; }, [0, 0, 1], { flange: 0 });
  tube('govde', M.celik, [[0.16, o.y0 - 0.04, o.on - 0.4], [0.16, o.y0 - 0.05, 0], [-0.30, o.y0 - 0.02, o.arka + 0.45], [-0.44, o.R + 0.14, o.arka], [-0.46, o.y0 + 0.02, o.zR + 0.10]], 0.024, 40); if (!o.bed) box('govde', M.alt, 0, 0.40, (o.arka + o.zR) / 2 - 0.05, 1.0, 0.30, 0.5, 0.05); tube('govde', M.celik, [[0, o.R, o.on - 0.3], [0, o.R, o.arka + 0.1]], 0.035, 8);
  const mz = def.engineNodes.reduce((a, i) => a + def.nodes[i].z, 0) / def.engineNodes.length, my = o.yL + 0.23; box('motor', M.celik, 0, my, mz, 0.36, 0.34, 0.50, 0.03); box('motor', M.boya, 0, my + 0.20, mz, 0.22, 0.07, 0.46, 0.025); for (let i = 0; i < 4; i++) tube('motor', M.fitil, [[0.03, my + 0.24, mz - 0.17 + i * 0.11], [0.12, my + 0.27, mz - 0.15 + i * 0.1], [0.20, my + 0.05, mz - 0.10 + i * 0.07]], 0.007, 10); box('panjur', M.fitil, 0, my + 0.06, o.zF - 0.18, 0.62, 0.40, 0.05, 0.01); add(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 28).translate(-0.05, my + 0.27, mz + 0.05), 'motor', M.plastik); box('govde', M.plastik, -0.52, o.yU + 0.12, o.cowl + 0.26, 0.18, 0.18, 0.26, 0.015);

  const shape = createShape(kind, o, topY); for (const s of src) { cabinUV(s.g, s.m); bend(shape, s.g); }
  for (const s of src) if (s.g.index === null) s.g.setIndex([...Array(s.g.attributes.position.count).keys()]);
  const model = bindModel(def, src, wheels(o, M, kind)), glass = (x, t) => { const k = clamp(x / wx(t), -1, 1); return shape(x, gy(t) + 0.02 * t * (1 - k * k), aZ(t) + (0.085 - 0.03 * t) * (1 - k * k)); };
  model.cockpit = cockpitParts({ kind, o, C, glass, slope: Math.hypot(o.roof - 0.035 - o.belt, o.cowl - o.wsTop), mirrorX: beltX(o.cowl - 0.20) + 0.11, maxRpm: revLimit(def) }); for (const p of model.cockpit.parts) p.at = shape(...p.at); return model;
}

/* Tekerler: dış yüz +X (sol), aks X ekseni boyunca */
function wheels(o, M, kind) {
  const jt = STIL[kind].jant;
  const R = o.R, W = o.w, rr = R * { arazi: 0.58, celik: 0.64, bes: 0.66, kas: 0.62, on: 0.66 }[jt], out = { L: [], R: [] }, off = jt === 'arazi', lathe = (pts, seg = 64) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg).rotateZ(-Math.PI / 2);
  const h = W / 2, tyre = [[rr - 0.004, -h * 0.80], [rr + 0.012, -h * 0.90], [lerp(rr, R, 0.42), -h * 1.02], [lerp(rr, R, 0.72), -h * 0.99], [R - 0.022, -h * 0.90], [R - 0.008, -h * 0.80]]; const tread = off ? R - 0.016 : R - 0.001;
  const groove = off ? [] : [-0.55, -0.18, 0.18, 0.55].flatMap((k) => [[tread, h * (k - 0.05)], [tread - 0.007, h * (k - 0.035)], [tread - 0.007, h * (k + 0.035)], [tread, h * (k + 0.05)]]);
  const prof = [...tyre, [tread, -h * 0.70], ...groove, [tread, h * 0.70], ...tyre.map(([r, x]) => [r, -x]).reverse()], T = [lathe(prof, 72)];
  // diş blokları
  const n = off ? 30 : 60; for (let i = 0; i < n; i++) for (const [x, w, a] of off ? [[-0.72, 0.42, 0], [-0.24, 0.36, 0.5], [0.24, 0.36, 0], [0.72, 0.42, 0.5]] : [[-0.80, 0.22, 0], [0.80, 0.22, 0.5]]) { const g = new THREE.BoxGeometry(h * w, off ? 0.024 : 0.010, (Math.PI * 2 * R / n) * (off ? 0.62 : 0.72)); g.rotateY(off ? (x < 0 ? 0.25 : -0.25) : 0.1); g.translate(h * x, R - (off ? 0.012 : 0.010) - (Math.abs(x) > 0.7 ? (off ? 0.008 : 0.003) : 0), 0); g.rotateX(((i + a) / n) * Math.PI * 2); T.push(g); }
  const rimP = [[rr + 0.006, -h * 0.86], [rr - 0.012, -h * 0.80], [rr - 0.03, -h * 0.4], [rr - 0.035, h * 0.3], [rr - 0.014, h * 0.78], [rr + 0.008, h * 0.90], [rr + 0.002, h * 0.93], [rr - 0.016, h * 0.84]], Rm = [], Ch = [], Dk = [];
  Rm.push(lathe(rimP, 56)); const face = h * (off ? 0.34 : 0.52);
  if (off) { for (let i = 0; i < 6; i++) { const g = new RoundedBoxGeometry(0.035, rr - 0.02, 0.085, 2, 0.012); g.translate(face, rr / 2, 0); g.rotateX(i / 6 * Math.PI * 2); Rm.push(g); } Rm.push(lathe([[0.0, face + 0.03], [0.07, face + 0.028], [0.085, face + 0.012], [0.088, face - 0.03]], 32)); }
  else if (jt !== 'celik') {   // kollu alaşım jant
    const cnt = { bes: 5, kas: 5, on: 10 }[jt], L = rr - 0.03, prong = (a, w0, w1, dz) => { const g = new RoundedBoxGeometry(0.034, L, 1, 2, 0.008), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const t = clamp(P.getY(i) / L + 0.5); P.setZ(i, P.getZ(i) * lerp(w0, w1, t) + dz * t); P.setX(i, P.getX(i) + face + 0.016 * Math.sin(t * Math.PI * 0.55) - 0.010 * t); } g.translate(0, L / 2 + 0.012, 0); g.rotateX(a); g.computeVertexNormals(); Rm.push(g); };
    for (let i = 0; i < cnt; i++) { const a = i / cnt * Math.PI * 2; if (jt === 'bes') { prong(a - 0.05, 0.038, 0.026, -0.030); prong(a + 0.05, 0.038, 0.026, 0.030); } else if (jt === 'kas') prong(a, 0.060, 0.094, 0); else prong(a, 0.034, 0.024, 0); }
    Rm.push(lathe([[0.0, face + 0.030], [0.052, face + 0.028], [0.070, face + 0.016], [0.074, face - 0.02]], 32), lathe([[rr - 0.036, face - 0.004], [rr - 0.022, face + 0.014], [rr - 0.006, h * 0.86]], 56)); Ch.push(lathe([[0.0, face + 0.036], [0.026, face + 0.034], [0.030, face + 0.028]], 28));
  }
  else { Rm.push(lathe([[rr - 0.034, h * 0.30], [rr * 0.84, face + 0.012], [rr * 0.70, face + 0.018], [rr * 0.55, face - 0.004], [rr * 0.42, face + 0.006], [0, face + 0.006]], 56)); for (let i = 0; i < 12; i++) Dk.push(new THREE.CylinderGeometry(rr * 0.075, rr * 0.075, 0.004, 14).rotateZ(Math.PI / 2).translate(face + 0.0175, rr * 0.76, 0).rotateX(i / 12 * Math.PI * 2)); Ch.push(lathe([[0.0, face + 0.040], [0.045, face + 0.036], [0.062, face + 0.02], [0.066, face + 0.004]], 32)); }
  const nut = off ? 6 : jt === 'celik' ? 4 : 5; for (let i = 0; i < nut; i++) Ch.push(new THREE.CylinderGeometry(0.0105, 0.0105, 0.022, 6).rotateZ(Math.PI / 2).translate(face + (off ? 0.034 : jt === 'celik' ? 0.016 : 0.028), off ? 0.058 : jt === 'celik' ? rr * 0.46 : 0.050, 0).rotateX(((i + 0.5) / nut) * Math.PI * 2));
  const D = [lathe([[0.05, -0.012], [rr * 0.80, -0.012], [rr * 0.80, 0.012], [0.05, 0.012]], 48)];
  for (const side of ['L', 'R']) for (const [list, m, k] of [[T, M.lastik, 'lastik'], [Rm, M.jant, 'jant'], [Ch, M.krom, 'jant'], [Dk, M.fitil, 'jant'], [D, M.disk, 'jant'], [[new RoundedBoxGeometry(0.08, 0.10, 0.17, 2, 0.02).translate(-0.01, rr * 0.62, 0).rotateX(-1.9)], M.celik, 'balata']]) {
    if (!list.length) continue; const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x.clone()))); if (side === 'R') g.rotateY(Math.PI); g.setIndex([...Array(g.attributes.position.count).keys()]); out[side].push({ geometry: g, material: m, kind: k });
  }
  return out;
}
