// Ölçülerden araç iskeleti: köşeli sedan ve kamyonet aynı kalıptan çıkar. Sac biçimi kutugorunum.js içinde.
import { createBuilder, addCorner, innerFaces } from './kurucu.js';
import { createShape } from './bicim.js';

export const OLCU = {
  sedan: { zF: 2.10, zR: -2.12, on: 1.30, arka: -1.22, W: 0.82, y0: 0.23, belt: 0.90, cowl: 0.76, hoodF: 0.79, wsTop: 0.24, roof: 1.37, roofR: -0.84, glassR: -1.30, tailY: 0.89, bPillar: -0.20, doorR: -0.86, bump: [0.36, 0.53], rail: 0.32, yL: 0.21, yU: 0.52, lowY: 0.19, R: 0.30, w: 0.185, track: 0.70, arch: 0.055, bed: false, dash: 0.86 },
  kamyonet: { zF: 2.38, zR: -2.66, on: 1.54, arka: -1.62, W: 0.93, y0: 0.47, belt: 1.17, cowl: 0.84, hoodF: 1.07, wsTop: 0.30, roof: 1.76, roofR: -0.72, glassR: -0.84, tailY: 1.13, bPillar: -0.34, doorR: -0.34, bump: [0.50, 0.70], rail: 0.37, yL: 0.36, yU: 0.70, lowY: 0.31, R: 0.41, w: 0.27, track: 0.79, arch: 0.095, bed: true, bedFloor: 0.80, dash: 1.12 },
  // dik: arka kapaklı gövde, tavan arkaya kadar uzar; hucre: yolcu hücresinin bittiği yer
  hatchback: { zF: 1.84, zR: -1.86, on: 1.14, arka: -1.20, W: 0.81, y0: 0.22, belt: 0.92, cowl: 0.70, hoodF: 0.78, wsTop: 0.10, roof: 1.46, roofR: -1.44, glassR: -1.78, tailY: 0.91, bPillar: -0.28, doorR: -0.86, bump: [0.34, 0.53], rail: 0.31, yL: 0.20, yU: 0.50, lowY: 0.18, R: 0.29, w: 0.18, track: 0.69, arch: 0.05, bed: false, dik: true, hucre: -0.84, burun: 0.22, kuyruk: 0.20, goz: 1.21 },
  kupe: { zF: 2.30, zR: -2.34, on: 1.48, arka: -1.28, W: 0.93, y0: 0.23, belt: 0.92, cowl: 0.66, hoodF: 0.85, wsTop: 0.10, roof: 1.33, roofR: -0.74, glassR: -1.44, tailY: 0.93, bPillar: -0.52, doorR: -0.52, bump: [0.36, 0.52], rail: 0.35, yL: 0.235, yU: 0.565, lowY: 0.215, R: 0.335, w: 0.25, track: 0.775, arch: 0.05, bed: false, tekKapi: true, goz: 1.12, arkaKoltuk: -1.00 },
  suv: { zF: 2.28, zR: -2.26, on: 1.42, arka: -1.32, W: 0.93, y0: 0.36, belt: 1.12, cowl: 0.80, hoodF: 1.02, wsTop: 0.22, roof: 1.70, roofR: -1.80, glassR: -2.16, tailY: 1.11, bPillar: -0.22, doorR: -0.88, bump: [0.47, 0.67], rail: 0.36, yL: 0.31, yU: 0.645, lowY: 0.27, R: 0.375, w: 0.24, track: 0.785, arch: 0.065, bed: false, dik: true, hucre: -0.86, goz: 1.45 },
  minibus: { zF: 2.56, zR: -2.50, on: 1.86, arka: -1.56, W: 0.97, y0: 0.36, belt: 1.24, cowl: 1.40, hoodF: 1.02, wsTop: 0.92, roof: 2.14, roofR: -2.38, glassR: -2.44, tailY: 1.23, bPillar: 0.42, doorR: -0.72, bump: [0.42, 0.63], rail: 0.37, yL: 0.27, yU: 0.60, lowY: 0.235, R: 0.345, w: 0.215, track: 0.83, arch: 0.055, bed: false, dik: true, yuksek: true, hucre: -0.72, goz: 1.61 },
};
export const kapilar = (o) => (o.bed || o.tekKapi ? [['kapi', o.cowl, o.bPillar]] : [['kapi', o.cowl, o.bPillar], ['akapi', o.bPillar, o.doorR]]);
const lerp = (a, b, t) => a + (b - a) * t, sq = (x) => x * x, clamp = (x) => Math.max(0, Math.min(1, x));
export const halfW = (o, z) => o.W - 0.075 * sq(clamp((z - (o.zF - 0.55)) / 0.55)) - 0.05 * sq(clamp(((o.zR + 0.55) - z) / 0.55)) * (o.bed ? 0.4 : 1);
export const topY = (o, z) => (z > o.cowl ? lerp(o.belt, o.hoodF, (z - o.cowl) / (o.zF - o.cowl)) : z < o.glassR ? lerp(o.belt, o.tailY, (o.glassR - z) / (o.glassR - o.zR)) : o.belt);

function build(kind, extra) {
  const o = OLCU[kind], B = createBuilder(), F = 'govde', m = 10; B.centre = [0, (o.y0 + o.belt) / 2, (o.cowl + o.roofR) / 2, 1.3];
  // çarpışma düğümleri görünen sacla aynı kıvrımda durur; şasi ve askı bağlantıları yerinde kalır
  const shape = createShape(kind, o, topY), plain = B.node; B.node = (n, x, y, z, ...a) => { if (!/_m\d+$/.test(n) && a[1] !== 'motor' && !/^aski/.test(a[1]) && (a[1] !== F || y > o.belt - 0.15)) [x, y, z] = shape(x, y, z); return plain(n, x, y, z, ...a); };
  const cell = o.hucre ?? o.roofR, S = extra.strength, xs = o.W - 0.09, front = o.on, rear = o.arka, frame = (n) => n.part === F;
  /* yolcu hücresi */
  const zs = [0, 1, 2, 3].map((i) => lerp(o.cowl - 0.05, cell - 0.04, i / 3));
  zs.forEach((z, i) => { B.pair('taban' + i, o.rail + 0.04, o.y0 - 0.02, z, m, F); B.pair('esik' + i, xs, o.y0 + 0.02, z, m, F); B.pair('esikust' + i, xs, o.y0 + 0.26, z, m * 0.8, F); });
  B.pair('onduvar', 0.40, o.belt - 0.09, o.cowl + 0.08, m, F); B.pair('adirek', xs - 0.02, o.belt - 0.05, o.cowl + 0.02, m, F);
  const xr = o.W - 0.21;
  [[0, o.wsTop], [1, (o.wsTop + cell) / 2], [2, cell]].forEach(([i, z]) => { B.pair('tavan' + i, xr, o.roof - 0.03, z, m * 0.6, F); B.node('tavano' + i, 0, o.roof, z, m * 0.6, F); });
  B.pair('bdirek', xs, o.belt - 0.04, o.bPillar, m * 0.8, F); B.pair('cdirek', xs - 0.03, o.belt - 0.04, cell - 0.05, m, F); B.pair('arkaduvar', 0.40, o.belt - 0.12, cell - 0.10, m, F);
  // arka kapaklı gövde: hücrenin arkasında tavan ve bel çizgisi son cama kadar sürer
  let tl = 2, kd = 'cdirek', ka = 'arkaduvar';
  if (o.dik) {
    const n = Math.max(1, Math.ceil((cell - o.roofR) / 0.86)); kd = 'yandirek' + n; ka = 'camalti'; tl = 2 + n;
    for (let i = 1; i <= n; i++) { const t = i / n, z = lerp(cell, o.roofR, t); B.pair('tavan' + (2 + i), xr, o.roof - 0.03, z, m * 0.6, F); B.node('tavano' + (2 + i), 0, o.roof, z, m * 0.6, F); B.pair('yandirek' + i, xs - 0.03, o.belt - 0.04, lerp(cell - 0.05, o.glassR + 0.06, t), m * 0.8, F); }
    B.pair('camalti', 0.40, o.belt - 0.12, o.glassR + 0.07, m * 0.8, F);
  }
  /* ön ve arka şasi */
  [[0, front - 0.245], [1, front + 0.245], [3, (front + 0.245 + o.zF - (o.burun ?? 0.26)) / 2], [2, o.zF - (o.burun ?? 0.26)]].forEach(([i, z]) => { B.pair('onalt' + i, o.rail, o.yL, z, m, F); B.pair('onust' + i, o.rail + 0.03, o.yU, z, m, F); });
  // Rotun iç ucu salıncak eksenleri üstünde durur; yoksa yaylanırken teker kendi kendine döner
  const lowY = o.lowY, topK = o.yU - 0.005, tf = (o.R - 0.06 - lowY) / (topK - lowY), rackX = o.rail + 0.03 * tf, rackY = lerp(o.yL, o.yU, tf);
  const ty = o.R + 0.36, tx = o.track - 0.30;
  B.pair('onkule', tx, ty, front, m, F); B.pair('onraf', rackX, rackY, front - 0.12, m * 0.8, F);
  const by = (o.bump[0] + o.bump[1]) / 2;
  B.pair('ontampon', 0.55, by, o.zF - 0.13, m * 0.6, F); B.node('ontampono', 0, by, o.zF - 0.08, m * 0.6, F);
  [[0, rear + 0.245], [1, rear - 0.245], [2, o.zR + (o.kuyruk ?? 0.28)]].forEach(([i, z]) => { B.pair('arkaalt' + i, o.rail + 0.02, o.yL + (i === 2 ? 0.06 : 0), z, m, F); B.pair('arkaust' + i, o.rail + 0.05, o.yU + 0.02, z, m, F); });
  B.pair('arkakule', tx, ty, rear, m, F); B.pair('arkaraf', rackX + 0.02, rackY, rear - 0.13, m * 0.8, F);
  B.pair('arkatampon', 0.55, by + 0.02, o.zR + 0.13, m * 0.7, F); B.node('arkatampono', 0, by + 0.02, o.zR + 0.09, m * 0.7, F);
  B.mesh(frame, o.yuksek ? 1.36 : 1.02, (a, b, d) => {
    const z = (a.z + b.z) / 2, roof = a.y > o.belt || b.y > o.belt, zone = z > o.cowl + 0.12 ? 0 : z < cell - 0.14 ? 1 : 2; if (d > 1.02 && !(roof && Math.abs(a.y - b.y) > 0.6)) return null;
    if (zone === 0 && !roof && d > (o.bed ? 0.92 : 0.80)) return null;   // uçlarda kısa bağlar: şasi blok gibi değil, öne yakın yerden başlayarak ezilir
    const y = S * (roof ? extra.roof * 0.42 : zone === 0 ? extra.crush * (1 + 1.5 * Math.max(0, front + 0.35 - z)) : zone === 1 ? extra.crush * 1.25 : Math.abs(a.x - b.x) > d * 0.7 ? 1.6e4 * (extra.yan ?? 1) : 5.4e4 * (extra.kafes ?? 1));   // enine bağlar zayıf: yandan darbede kapı ve direk içeri girer
    return { k: 1.5e6 / Math.max(0.35, d) * 0.6, d: 900, yt: y * 1.15, yc: y, s: y * (zone === 2 ? 12 : 9), hard: roof ? 1e4 : zone === 2 ? 1.5e5 : 1e4, ms: roof ? 1.7 : 1.5, tear: roof ? Infinity : 1.6 };
  });
  /* motor */
  const my = o.yL + 0.06, mz = extra.engineZ; mz.forEach((z, i) => { B.pair('motoralt' + i, 0.21, my, z, extra.engineMass, 'motor', { mu: 0.3 }); B.pair('motorust' + i, 0.20, my + 0.33, z, extra.engineMass, 'motor', { mu: 0.3 }); });
  B.mesh((n) => n.part === 'motor', 2, { k: 5e6, d: 900, yt: 4e5, s: Infinity });
  for (const i of [0, 1]) for (const s of ['L', 'R']) for (const h of ['alt', 'ust']) B.mount([`motor${h}${i}${s}`], (n) => /^on(alt|ust|kule)/.test(n.name || ''), 3, { k: 9e5, d: 900, yt: 1.6e4 * S, s: 1.5e5, hard: 1e4, ms: 1.7 });
  // motor geri gelince ön duvara dayanır
  for (const s of ['L', 'R']) for (const h of ['alt', 'ust']) { B.stop(`motor${h}0${s}`, 'onduvar' + s, mz[0] - o.cowl - 0.36); B.stop(`motor${h}0${s}`, 'taban0' + s, mz[0] - o.cowl - 0.26); B.stop(`motor${h}1${s}`, 'ontampono', o.zF - mz[1] - 0.34, { yc: 2e4 }); }

  /* saclar: her satır soldan sağa düğüm dizisi */
  const pm = extra.panelMass, skin = { k: 2.4e5, d: 70, yt: 2300 * S, yc: 1400 * S, s: 5e4, hard: 5e3 };
  const line = (p, part, z, y, xsList) => { const L = []; for (const x of xsList) { if (!x) B.node(p + '0', 0, y, z, pm, part); else B.pair(`${p}_${Math.round(x * 100)}`, x, y, z, pm, part); } for (const x of [...xsList].reverse()) L.push(x ? `${p}_${Math.round(x * 100)}L` : p + '0'); for (const x of xsList) if (x) L.push(`${p}_${Math.round(x * 100)}R`); return L; };
  const mount = (names, g, s, n = 3) => B.mount(names, frame, n, { k: 3.2e5, d: 120, yt: s * 0.5, yc: s * 0.4, s, hard: 5e3, g, ms: 1.2, tear: { kaputkilit: 0.4, ontampon: 0.45, ontamponL: 0.45, ontamponR: 0.45, arkatamponL: 0.45, arkatamponR: 0.45, arkatamponorta: 0.45, panjur: 0.6, bagajkilit: 0.5 }[g] ?? 0.9 });
  const sac = (rows, k = 1, e = {}) => B.sheet(rows, { k: 2.0e5 * k, d: 34, y: 3400 * S * k, bend: 0.16, hard: 2.5e3, ...e });
  const grid = (p, part, us, vs, f, mass, extra2) => us.map((u, i) => vs.map((v, j) => { const n = `${p}${i}_${j}`; B.node(n, ...f(u, v), mass, part, extra2); return n; }));
  // kaput: arkada iki menteşe, önde kilit. Ortadaki kat hafif yüksek: basınç gelince çadır gibi yukarı kırılır
  const hx = o.W - 0.15, hz = [0, 0.2, 0.4, 0.58, 0.78, 1].map((t) => lerp(o.cowl + 0.10, o.zF - 0.06, t)), kx = [1, 0.62, 0.3, 0, -0.3, -0.62, -1];
  const H = grid('kp', 'kaput', hz, kx, (z, x) => [x * hx, topY(o, z) + 0.012 + (Math.abs(z - hz[2]) < 0.01 ? 0.03 : 0), z], pm * 0.26); sac(H, 0.8, { ms: 2 }); B.strip(H, [0, 1, 0]);
  mount([H[0][0], H[0][1], H[0][5], H[0][6]], 'kaputmentese', 1.5e4 * S); mount([H[5][2], H[5][3], H[5][4]], 'kaputkilit', 0.75e4 * S);
  for (const j of [2, 4]) { const s = j < 3 ? 'L' : 'R'; B.stop(H[2][j], 'motorust0' + s, 0.05, { yc: 6e3, k: 2e5 }); B.stop(H[3][j], 'motorust1' + s, 0.05, { yc: 6e3, k: 2e5 }); }
  const KAT = [0, 0.5, 1, 1.5, 2], ice = (v) => (v < 1 ? 0.04 * (1 - v) ** 2 : 0.005 * (v - 1));   // yan sacın katları: omuzda dışta, üstte içeride
  // ön çamurluklar: üst sıra, omuz altı ve tekerlek kemeri
  const w = (z) => halfW(o, z), side = (s) => (s === 'L' ? 1 : -1);
  const zf0 = o.cowl + 0.03, za = front - o.R - o.arch, zb = front + o.R + o.arch, ya = o.R * 2 + o.arch;
  const fz = [zf0, za, (za + front) / 2, front, (front + zb) / 2, zb, o.zF - 0.05], arch = (z) => (Math.abs(z - front) < o.R + o.arch - 0.01 ? o.R + Math.sqrt(sq(o.R + o.arch) - sq(z - front)) : by);
  for (const s of ['L', 'R']) {
    const q = side(s), D = 'camurluk' + s, G = grid('c' + s, D, fz, KAT, (z, v) => { const top = topY(o, z), low = z === zf0 ? o.y0 + 0.04 : arch(z); return [q * (w(z) - ice(v)), lerp(top, low, v / 2), z]; }, pm * 0.15);
    sac(G, 1); B.strip(G, [q, 0, 0]); mount([G[0][0], G[0][4], G[1][0]], D, 1.5e4 * S, 2); mount([G[3][0], G[5][0], G[6][2]], D, 1.1e4 * S, 2);
  }
  // panjur ve farların taşıyıcısı
  const P0 = grid('pj', 'panjur', [topY(o, o.zF) - 0.02, o.bump[1] + 0.01, o.bump[0]], kx, (y, x) => [x * (halfW(o, o.zF) - 0.05), y, o.zF - 0.05 - 0.05 * x * x], pm * 0.2); sac(P0, 0.8); B.strip(P0, [0, 0, 1]);
  mount([P0[0][1], P0[0][3], P0[0][5], P0[1][0], P0[1][6]], 'panjur', 0.9e4 * S, 2);
  // tampon: köşelerden yana dönen kabuk
  const ring = (z0, sgn) => { const R = halfW(o, z0) + 0.03, L = [[1, -0.36], [1, -0.10], [0.80, 0.045], [0.42, 0.058], [0, 0.063]]; return [...L.map(([x, d]) => [x * R, z0 + sgn * d]), ...L.slice(0, 4).reverse().map(([x, d]) => [-x * R, z0 + sgn * d])]; };
  const T0 = grid('tp', 'ontampon', [o.bump[1], (o.bump[0] + o.bump[1]) / 2 - 0.01, o.bump[0] - 0.08], ring(o.zF, 1), (y, p) => [p[0], y, p[1]], pm * 0.22); sac(T0, 1.1, { s: 3e4 }); B.strip(T0, [0, 0, 1]); B.strip(T0.map((r) => r.slice(0, 2)), [1, 0, 0]); B.strip(T0.map((r) => r.slice(-2)), [-1, 0, 0]);
  // panjur ve tampon motorun önünde ezilir, içinden geçmez
  for (const [n, gap] of [...[1, 2, 3, 4, 5].flatMap((j) => [[P0[0][j], 0.10], [P0[1][j], 0.09], [P0[2][j], 0.08]]), ...[3, 4, 5].flatMap((j) => [[T0[0][j], 0.13], [T0[2][j], 0.13]])]) for (const m of ['motoralt1L', 'motoralt1R', 'motorust1L', 'motorust1R']) { const L = B.dist(n, m), dz = B.nodes[B.id(n)].z - B.nodes[B.id(m)].z; B.stop(n, m, dz - gap > 0 ? L - Math.hypot(Math.sqrt(Math.max(0, L * L - dz * dz)), gap) : 0.02, { k: 1.2e5, d: 40, yc: 5e3 }); }
  mount([T0[0][0], T0[0][1], T0[1][2]], 'ontamponL', 1.0e4 * S); mount([T0[0][8], T0[0][7], T0[1][6]], 'ontamponR', 1.0e4 * S); mount([T0[0][4], T0[1][4]], 'ontampon', 1.2e4 * S);

  /* kapılar */
  const doors = o.bed ? [['kapi', o.cowl - 0.02, o.bPillar + 0.03]] : kapilar(o).map(([n, a, b]) => [n, a - 0.02, b + (n === 'kapi' ? 0.02 : 0.01)]);
  for (const [D0, z0, z1] of doors) for (const s of ['L', 'R']) {
    const D = D0 + s, q = s === 'L' ? 1 : -1, zz = [z0, (z0 + z1) / 2, z1], yy = [o.y0 + 0.13, (o.y0 + o.belt) / 2 + 0.06, o.belt - 0.02];
    zz.forEach((z, i) => yy.forEach((y, j) => B.node(`${D}${i}${j}`, q * (w(z) - (j === 2 ? 0.045 : 0.01)), y, z, pm * 1.25, D)));
    const wz = [Math.min(z0, o.wsTop + 0.02) - 0.05, z1 + (D0 === 'akapi' && !o.dik ? 0.06 : 0)]; wz.forEach((z, i) => B.node(D + 'cam' + i, q * (o.W - 0.17), o.roof - 0.09, z, pm * 0.6, D));
    B.strip([0, 1, 2].map((i) => [0, 1, 2].map((j) => `${D}${i}${j}`)), [q, 0, 0]); B.refine(D, 0.26, { k: 2.4e5, d: 45, y: 4200 * S, bend: 0.3 });
    B.mesh((n) => n.part === D && !/_m\d/.test(n.name), 1.15, { k: 3e5, d: 70, yt: 4600 * S, yc: 2900 * S, s: 8e4, hard: 8e3 });
    const fr = (n) => frame(n) && Math.sign(n.x) === q;
    B.mount([0, 1, 2].map((j) => `${D}0${j}`), fr, 3, { k: 3.5e5, d: 120, yt: 1.4e4, yc: 9000, s: 2.3e4 * S, hard: 1e4, g: D + 'mentese', ms: 1.3 });
    B.mount([0, 1, 2].map((j) => `${D}2${j}`), fr, 3, { k: 3.0e5, d: 120, yt: 9000, yc: 9000, s: 1.35e4 * S, hard: 1e4, g: D + 'kilit', ms: 1.16 });
    B.mount([`${D}10`, D + 'cam0', D + 'cam1'], fr, 2, { k: 1.5e5, d: 60, type: 1, yt: Infinity, yc: 9000, g: D + 'kilit' });
    B.quad(`${D}02`, `${D}12`, D + 'cam0', D + 'cam0', [q, 0.6, 0]); B.quad(`${D}12`, `${D}22`, D + 'cam1', D + 'cam0', [q, 0.6, 0]);
  }
  for (const s of ['L', 'R']) for (let i = 0; i < 3; i++) B.quad(`esik${i}${s}`, `esik${i + 1}${s}`, `esikust${i + 1}${s}`, `esikust${i}${s}`, [s === 'L' ? 1 : -1, 0, 0]);
  // tavan sacı: çerçevenin üstünde ayrı ezilir
  const rn = Math.max(4, Math.round((o.wsTop - o.roofR) / 0.30) + 1), RT = grid('tv', 'tavan', Array.from({ length: rn }, (_, i) => lerp(o.wsTop + 0.01, o.roofR - 0.01, i / (rn - 1))), [1, 0.55, 0, -0.55, -1], (z, x) => [x * (o.W - 0.27), o.roof + 0.012 * (1 - x * x), z], pm * 0.24);
  sac(RT, 0.9, { ms: 2 }); B.strip(RT, [0, 1, 0]); mount([...RT[0], ...RT[rn - 1], ...RT.slice(1, -1).flatMap((r) => [r[0], r[4]])], 'tavan', 9e4 * S, 3);
  B.quad('adirekL', 'onduvarL', 'tavano0', 'tavan0L', [0, 1, 0.6]); B.quad('onduvarL', 'onduvarR', 'tavano0', 'tavano0', [0, 1, 0.6]); B.quad('adirekR', 'onduvarR', 'tavano0', 'tavan0R', [0, 1, 0.6]);
  const to = 'tavano' + tl, tk = 'tavan' + tl; for (const s of ['L', 'R']) B.quad(kd + s, ka + s, to, tk + s, [0, 1, -0.6]); B.quad(ka + 'L', ka + 'R', to, to, [0, 1, -0.6]);
  if (o.dik) for (const s of ['L', 'R']) for (let i = 2; i < tl; i++) B.quad(i === 2 ? 'cdirek' + s : `yandirek${i - 2}${s}`, `yandirek${i - 1}${s}`, `tavan${i + 1}${s}`, `tavan${i}${s}`, [s === 'L' ? 1 : -1, 0.2, 0]);

  /* arka çamurluk, tampon, bagaj ya da kasa */
  const zq = o.bed ? o.glassR - 0.10 : o.doorR - 0.03, zc = rear - o.R - o.arch, zd = rear + o.R + o.arch, top = (z) => (o.bed ? o.tailY : topY(o, z)), RS = (s) => (o.bed ? 'kasa' : 'arka' + s);
  const rz = [zq, zd, (zd + rear) / 2, rear, (rear + zc) / 2, zc, o.zR + 0.04], rarch = (z) => (z === zq ? o.y0 + 0.08 : Math.abs(z - rear) < o.R + o.arch - 0.01 ? o.R + Math.sqrt(sq(o.R + o.arch) - sq(z - rear)) : by), heavy = o.bed ? 1.8 : 1;
  for (const s of ['L', 'R']) {
    const q = side(s), G = grid('q' + s, RS(s), rz, KAT, (z, v) => [q * (w(z) - ice(v)), lerp(top(z), rarch(z), v / 2), z], pm * 0.165 * heavy);
    sac(G, 1.1 * heavy); B.strip(G, [q, 0, 0]);
    if (o.bed) mount([G[0][1], G[0][3]], 'kasa', 4.5e4 * S, 3);
    if (!o.bed) { mount([G[0][0], G[0][4], G[1][0]], 'arka' + s, 2.4e4 * S, 2); mount([G[3][0], G[5][0], G[6][2]], 'arka' + s, 1.6e4 * S, 2); }
  }
  const T1 = grid('tr', 'arkatampon', [o.bump[1], (o.bump[0] + o.bump[1]) / 2 - 0.01, o.bump[0] - 0.08], ring(o.zR, -1), (y, p) => [p[0], y, p[1]], pm * 0.22); sac(T1, 1.1, { s: 3e4 }); B.strip(T1, [0, 0, -1]); B.strip(T1.map((r) => r.slice(0, 2)), [1, 0, 0]); B.strip(T1.map((r) => r.slice(-2)), [-1, 0, 0]);
  mount([T1[0][0], T1[0][1], T1[1][2]], 'arkatamponL', 1.0e4 * S); mount([T1[0][8], T1[0][7], T1[1][6]], 'arkatamponR', 1.0e4 * S); mount([T1[0][4], T1[1][4]], 'arkatamponorta', 1.2e4 * S);
  for (const D of ['ontampon', 'arkatampon']) B.mesh((n) => n.part === D, 0.95, { k: 0.9e5, d: 22, yt: 1500 * S, yc: 1200 * S, hard: 3e3, ms: 1.7 });
  const op = (s, g) => ({ k: 3e5, d: 120, yt: s * 0.5, yc: s * 0.4, s, hard: 6e3, g, ms: 1.24 }), tx5 = [1, 0.5, 0, -0.5, -1];
  if (o.bed) {
    const Z = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => lerp(zq, o.zR + 0.06, t)), F0 = grid('kb', 'kasa', Z, tx5, (z, x) => [x * (o.W - 0.12), o.bedFloor, z], pm * 0.8); sac(F0, 2, { bend: 0.4 }); B.strip(F0, [0, 1, 0]);
    B.mesh((n) => n.part === 'kasa', 0.80, { k: 2.4e5, d: 60, yt: 4600, yc: 3400, hard: 5e3, ms: 1.6 }); mount(F0.filter((_, i) => i !== 5).flatMap((r) => [r[1], r[3]]), 'kasa', 4.5e4);
    const T = grid('kk', 'bagaj', [o.bedFloor - 0.02, (o.bedFloor + o.tailY) / 2, o.tailY - 0.02], tx5, (y, x) => [x * (o.W - 0.10), y, o.zR + 0.02], pm * 0.6); sac(T, 1.4, { bend: 0.35 }); B.strip(T, [0, 0, -1]);
    const near = (n) => n.part === 'kasa'; B.mount(T[0], near, 3, op(1.6e4, 'bagajmentese')); B.mount([T[2][0], T[2][4]], near, 3, op(1.0e4, 'bagajkilit'));
  } else {
    const A0 = grid('ao', 'arkaorta', [o.bump[1] + 0.05, o.bump[0]], tx5, (y, x) => [x * (halfW(o, o.zR) - 0.08), y, o.zR + 0.05], pm * 0.25); sac(A0); B.strip(A0, [0, 0, -1]); mount([A0[0][0], A0[0][2], A0[0][4]], 'arkaorta', 1.4e4 * S);
    if (o.dik) {   // arka kapak: üstten menteşeli, alttan kilitli dik sac
      const T = grid('bg', 'bagaj', [0, 0.34, 0.67, 1].map((t) => lerp(o.tailY - 0.02, o.bump[1] + 0.06, t)), [1, 0.62, 0.3, 0, -0.3, -0.62, -1], (y, x) => [x * (o.W - 0.17), y, o.zR + 0.015], pm * 0.32); sac(T, 0.9, { ms: 2 }); B.strip(T, [0, 0, -1]);
      mount([T[0][0], T[0][1], T[0][5], T[0][6]], 'bagajmentese', 2.4e4 * S); mount([T[3][2], T[3][3], T[3][4]], 'bagajkilit', 1.5e4 * S);
    } else {
    const gz = [0, 0.25, 0.5, 0.75, 1].map((t) => lerp(o.glassR - 0.06, o.zR + 0.05, t)), bx = o.W - 0.17, L = [...gz.map((z, i) => [z, topY(o, z) + 0.01 + (i === 2 ? 0.025 : 0)]), [o.zR + 0.01, (o.tailY + o.bump[1]) / 2 + 0.03], [o.zR + 0.01, o.bump[1] + 0.07]];
    const T = grid('bg', 'bagaj', L, [1, 0.62, 0.3, 0, -0.3, -0.62, -1], ([z, y], x) => [x * bx, y, z], pm * 0.2); sac(T, 0.8, { ms: 2 }); B.strip(T, [0, 1, -0.6]);
    for (let j = 0; j < 7; j += 2) B.beam(T[3][j], T[5][j], { k: 1.2e5, d: 30, yt: 1500 * S, yc: 1500 * S, hard: 3e3 });
    mount([T[0][0], T[0][1], T[0][5], T[0][6]], 'bagajmentese', 2.6e4 * S); mount([T[6][2], T[6][3], T[6][4]], 'bagajkilit', 1.6e4 * S);
    }
  }
  for (const s of ['L', 'R']) for (let i = 0; i < 3; i++) B.quad(`esik${i}${s}`, `taban${i}${s}`, `taban${i + 1}${s}`, `esik${i + 1}${s}`, [0, -1, 0]);
  for (let i = 0; i < 3; i++) B.quad(`taban${i}L`, `taban${i}R`, `taban${i + 1}R`, `taban${i + 1}L`, [0, -1, 0]);
  B.quad('onalt0L', 'onalt0R', 'onalt2R', 'onalt2L', [0, -1, 0]); B.quad('arkaalt0L', 'arkaalt0R', 'arkaalt2R', 'arkaalt2L', [0, -1, 0]);

  /* iç yüzeyler: saclar açılınca öbür aracın karşısına şasi, motor ve ön duvar çıkar */
  const outer = B.tris.length; B.inner = innerFaces(B);
  /* kütleyi hedefe getir, yayları statik yüke göre ayarla */
  const wm = extra.wheelMass, sprung = extra.mass - wm * 4, sum = (f) => B.nodes.reduce((a, n) => a + (f(n) ? n.m : 0), 0), fixed = sum((n) => !frame(n)), scale = (sprung - fixed) / sum(frame);
  if (scale < 0.4) throw new Error('Gövde kütlesi çok düşük: ' + scale); B.nodes.forEach((n) => { if (frame(n)) n.m *= scale; });
  const cz = B.nodes.reduce((a, n) => a + n.m * n.z, 0) / sprung, share = (cz - rear) / (front - rear), load = [sprung * 9.81 * share / 2, sprung * 9.81 * (1 - share) / 2];
  const wheels = [];
  for (const [i, s] of [[0, 'L'], [1, 'R'], [2, 'L'], [3, 'R']]) {
    const f = i < 2, p = f ? 'on' : 'arka', k = extra.spring[f ? 0 : 1], z = f ? front : rear;
    const low = [o.track - 0.09, lowY, 0.02], lean = (ty - low[1]) / Math.hypot(ty - low[1], tx - low[0]);
    wheels.push(addCorner(B, `tk${i}`, { side: s === 'L' ? 1 : -1, cx: o.track, cy: o.R, cz: z, radius: o.R, width: o.w, rim: o.R * 0.66, mass: wm, tyreK: extra.tyreK, tyreD: extra.tyreD, grip: extra.grip[f ? 0 : 1], nominal: extra.mass * 9.81 / 4, cx0: extra.cx, cy0: extra.cy, armYield: extra.arm, armBreak: extra.arm * 2.7, steerArm: 0.13,
      kingTop: [o.track - 0.10, topK, -0.02], kingLow: low, tower: `${p}kule${s}`, armTop: [`${p}ust0${s}`, `${p}ust1${s}`], armLow: [`${p}alt0${s}`, `${p}alt1${s}`], rack: `${p}raf${s}`,
      spring: k, damper: extra.damper[f ? 0 : 1], sag: load[f ? 0 : 1] / k / lean / lean, bump: extra.travel[0], droop: Math.max(extra.travel[1], load[f ? 0 : 1] / k / lean / lean + 0.085), steered: f }));
  }
  // teker geri itilince eşiğe, yana itilince şasiye dayanır
  for (const [i, s] of [[0, 'L'], [1, 'R']]) { B.stop(`tk${i}b`, 'esik0' + s, front - o.R - o.cowl + 0.02, { yc: 2.2e4, g: `askitk${i}yay`, soft: 1 }); B.stop(`tk${i}a`, 'taban0' + s, front - o.R - o.cowl, { yc: 2.2e4, g: `askitk${i}yay`, soft: 1 }); }
  const I = B.id, PR = (...l) => l.map(([a, b]) => [I(a), I(b)]);
  const glass = [{ name: 'on', lam: true, area: 1.0, pairs: PR(['adirekL', 'tavan0R'], ['adirekR', 'tavan0L'], ['onduvarL', 'tavano0'], ['onduvarR', 'tavano0']) }, { name: 'arka', area: 0.8, pairs: PR([kd + 'L', tk + 'R'], [kd + 'R', tk + 'L'], [ka + 'L', to]) }];
  for (const [D0] of doors) for (const s of ['L', 'R']) { const D = D0 + s; glass.push({ name: D, part: D, area: 0.35, pairs: PR([D + '02', D + 'cam1'], [D + '22', D + 'cam0'], [D + '02', D + 'cam0'], [D + '22', D + 'cam1']) }); }
  if (o.dik) for (const s of ['L', 'R']) glass.push({ name: 'yan' + s, side: side(s), area: 0.4, pairs: PR(['cdirek' + s, tk + s], [kd + s, 'tavan2' + s]) });
  if (o.bed || o.tekKapi) for (const s of ['L', 'R']) glass.push({ name: 'yan' + s, side: side(s), area: 0.15, pairs: PR(['bdirek' + s, 'tavan2' + s], ['cdirek' + s, 'tavan2' + s]) });
  return { kind, label: extra.label, glass, outer, nodes: B.nodes, beams: B.beams, tris: B.tris, wheels, groups: B.groups, names: B.names, mass: B.nodes.reduce((a, n) => a + n.m, 0),
    ref: { back: B.id('taban3L'), back2: B.id('taban3R'), front: B.id('taban0L'), front2: B.id('taban0R'), top: B.id('tavano1') },
    driveNodes: ['arkaalt0L', 'arkaalt0R', 'arkaust1L', 'arkaust1R'].map(B.id), driveNodesFront: ['onalt0L', 'onalt0R', 'onust1L', 'onust1R'].map(B.id), engineNodes: B.nodes.flatMap((n, i) => (n.part === 'motor' ? [i] : [])),
    radiator: ['ontampono', 'ontamponL', 'ontamponR'].map(B.id), antiRoll: extra.antiRoll, steerLock: 0.62, steerRatio: 1, power: kind, dragScale: extra.drag, downforce: [0.02, 0.03],
    frontAero: ['ontamponL', 'ontamponR'].map(B.id), rearAero: ['arkatamponL', 'arkatamponR'].map(B.id), half: [o.W + 0.19, (o.zF - o.zR) / 2 + 0.23], eye: [0.36, o.goz ?? o.roof - (o.bed ? 0.25 : 0.22), o.wsTop - 0.42], belt: o.belt, cowl: o.cowl, hoodEye: [0, o.belt + 0.14, o.cowl + 0.25] };
}
export const buildSedan = () => build('sedan', { label: 'Bozkır 1600', mass: 1150, strength: 0.82, crush: 0.62e4, roof: 1.5e4, engineZ: [1.22, 1.58], engineMass: 17, panelMass: 1.5, wheelMass: 30, spring: [3.4e4, 2.9e4], damper: [2900, 2500], travel: [0.09, 0.09], tyreK: 2.0e5, tyreD: 1900, grip: [0.98, 0.98], cx: 21, cy: 19, arm: 2.9e4, antiRoll: [1.2e4, 0.8e4], drag: 0.46 });
export const buildKamyonet = () => build('kamyonet', { label: 'Yayla 4x4', mass: 2150, strength: 1.35, crush: 0.80e4, roof: 1.8e4, engineZ: [1.30, 1.84], engineMass: 32, panelMass: 2.2, wheelMass: 58, spring: [6.4e4, 5.6e4], damper: [6200, 5600], travel: [0.13, 0.13], tyreK: 2.9e5, tyreD: 3000, grip: [0.95, 0.95], cx: 19, cy: 16, arm: 6.0e4, antiRoll: [2.2e4, 1.0e4], drag: 0.62 });

export const buildHatchback = () => build('hatchback', { label: 'Çakıl 1.2', mass: 960, strength: 0.78, crush: 0.62e4, roof: 1.6e4, engineZ: [1.12, 1.38], engineMass: 14, panelMass: 1.35, wheelMass: 26, spring: [2.9e4, 2.4e4], damper: [2500, 2100], travel: [0.09, 0.09], tyreK: 1.9e5, tyreD: 1700, grip: [0.97, 0.97], cx: 21, cy: 19, arm: 2.6e4, antiRoll: [1.0e4, 0.8e4], drag: 0.40 });
export const buildKupe = () => build('kupe', { label: 'Doruk V8', mass: 1560, yan: 0.7, strength: 1.0, crush: 0.70e4, roof: 1.6e4, engineZ: [1.20, 1.72], engineMass: 28, panelMass: 1.8, wheelMass: 38, spring: [4.4e4, 4.0e4], damper: [3900, 3500], travel: [0.09, 0.09], tyreK: 2.5e5, tyreD: 2300, grip: [1.0, 1.02], cx: 22, cy: 20, arm: 3.8e4, antiRoll: [1.9e4, 1.1e4], drag: 0.46 });
export const buildSuv = () => build('suv', { label: 'Sarp 4x4', mass: 1880, strength: 1.18, crush: 0.76e4, roof: 1.8e4, engineZ: [1.30, 1.70], engineMass: 24, panelMass: 2.0, wheelMass: 46, spring: [5.4e4, 5.0e4], damper: [5400, 5000], travel: [0.12, 0.12], tyreK: 2.7e5, tyreD: 2700, grip: [0.97, 0.97], cx: 20, cy: 18, arm: 5.0e4, antiRoll: [2.6e4, 1.7e4], drag: 0.58 });
export const buildMinibus = () => build('minibus', { label: 'Kervan 2.3', mass: 2250, kafes: 2.2, strength: 1.3, crush: 0.66e4, roof: 1.9e4, engineZ: [1.80, 2.12], engineMass: 28, panelMass: 2.3, wheelMass: 44, spring: [6.2e4, 6.4e4], damper: [6200, 6200], travel: [0.10, 0.11], tyreK: 3.0e5, tyreD: 3000, grip: [0.93, 0.93], cx: 19, cy: 17, arm: 5.4e4, antiRoll: [3.4e4, 2.4e4], drag: 0.74 });
