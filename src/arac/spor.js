// "Karayel" spor araba: konsept modelin ölçülerine oturan düğüm-kiriş iskeleti.
import { createBuilder, addCorner, innerFaces } from './kurucu.js';

export function buildSpor() {
  const B = createBuilder(); B.centre = [0, 0.55, 0.2, 1.4];
  const F = 'govde', m = 13.2;
  /* taban ve yolcu hücresi */
  for (const [i, z] of [[0, 0.9], [1, 0.36], [2, -0.2], [3, -0.74]]) {
    B.pair('taban' + i, 0.42, 0.13, z, m, F); B.pair('esik' + i, 0.99, 0.17, z, m, F); B.pair('esikust' + i, 0.98, 0.42, z, m * 0.8, F);
  }
  B.pair('onduvar', 0.45, 0.78, 1.06, m, F); B.pair('adirek', 0.84, 0.83, 1.02, m, F);
  B.pair('tavan0', 0.68, 1.075, 0.44, m * 0.7, F); B.pair('tavan1', 0.69, 1.125, -0.15, m * 0.7, F); B.pair('tavan2', 0.68, 1.095, -0.78, m * 0.7, F);
  B.node('tavano0', 0, 1.10, 0.44, m * 0.6, F); B.node('tavano1', 0, 1.145, -0.15, m * 0.6, F); B.node('tavano2', 0, 1.12, -0.78, m * 0.6, F);
  B.pair('bdirek', 0.93, 0.88, -0.74, m, F); B.pair('arkaduvar', 0.5, 0.7, -0.84, m, F);
  /* ön şasi */
  for (const [i, z] of [[0, 1.24], [1, 1.73], [2, 2.10]]) { B.pair('onalt' + i, 0.44, 0.22, z, m, F); B.pair('onust' + i, 0.47, 0.56, z, m, F); }
  B.pair('onkule', 0.60, 0.73, 1.47, m, F); B.pair('onraf', 0.36, 0.30, 1.36, m * 0.8, F);
  B.pair('ontampon', 0.62, 0.40, 2.16, m * 0.6, F); B.node('ontampono', 0, 0.40, 2.26, m * 0.6, F);
  /* arka şasi */
  for (const [i, z] of [[0, -1.08], [1, -1.55]]) { B.pair('arkaalt' + i, 0.44, 0.22, z, m, F); B.pair('arkaust' + i, 0.50, 0.58, z, m, F); }
  B.pair('arkakule', 0.60, 0.77, -1.32, m, F); B.pair('arkaraf', 0.36, 0.30, -1.46, m * 0.8, F);
  B.pair('arkatampon', 0.62, 0.42, -1.78, m * 0.7, F); B.node('arkatampono', 0, 0.42, -1.82, m * 0.7, F);
  const frame = (n) => n.part === F;
  B.mesh(frame, 0.98, (a, b, d) => {
    const z = (a.z + b.z) / 2, zone = z > 1.15 ? 0 : z < -1.0 ? 1 : 2;
    const roof = a.y > 0.95 || b.y > 0.95; if (zone === 0 && d > 0.95) return null;
    const y = roof ? 1.4e4 : zone === 0 ? 0.86e4 * (1 + 1.4 * Math.max(0, 1.9 - z)) : zone === 1 ? 1.0e4 : Math.abs(a.x - b.x) > d * 0.7 ? 2.0e4 : 6.2e4;
    return { k: 1.5e6 / Math.max(0.35, d) * 0.6, d: 900, yt: y * 1.15, yc: y, s: y * (zone === 2 ? 12 : 9), hard: roof ? 1e4 : zone === 2 ? 1.5e5 : 1e4, ms: roof ? 1.7 : 1.5, tear: roof ? Infinity : 1.6 };
  });
  /* motor */
  for (const [i, z] of [[0, 1.42], [1, 1.86]]) { B.pair('motoralt' + i, 0.22, 0.26, z, 22, 'motor', { mu: 0.3 }); B.pair('motorust' + i, 0.22, 0.60, z, 20, 'motor', { mu: 0.3 }); }
  B.mesh((n) => n.part === 'motor', 2, { k: 5e6, d: 900, yt: 4e5, s: Infinity });
  for (const i of [0, 1]) for (const s of ['L', 'R']) for (const h of ['alt', 'ust']) B.mount([`motor${h}${i}${s}`], (n) => /^on(alt|ust|kule)/.test(n.name || ''), 3, { k: 9e5, d: 900, yt: 1.7e4, s: 1.6e5, hard: 1e4, ms: 1.7 });
  for (const s of ['L', 'R']) for (const h of ['alt', 'ust']) { B.stop(`motor${h}0${s}`, 'onduvar' + s, 0.14); B.stop(`motor${h}0${s}`, 'taban0' + s, 0.24); B.stop(`motor${h}1${s}`, 'ontampono', 0.16, { yc: 2e4 }); }

  /* ön kaporta (kaput + çamurluk + tampon) */
  const K = 'kaput', pm = 1.9;
  const col = (p, part, z, list) => list.map(([x, y], j) => { const n = `${p}${j}`; if (x === 0) { B.node(n, 0, y, z, pm, part); return [n, n]; } B.pair(n, x, y, z, pm, part); return [n + 'L', n + 'R']; });
  const row = (c) => [...c.map((v) => v[0]).reverse(), ...c.slice(1).map((v) => v[1])];
  const k0 = row(col('k0', K, 1.20, [[0, 0.935], [0.45, 0.92], [0.86, 0.87], [1.06, 0.80], [1.10, 0.50], [1.08, 0.20]]));
  const k1 = row(col('k1', K, 1.50, [[0, 0.86], [0.45, 0.855], [0.88, 0.86], [1.07, 0.83]]));
  const k2 = row(col('k2', K, 1.80, [[0, 0.81], [0.45, 0.815], [0.85, 0.83], [1.0, 0.79]]));
  const k3 = row(col('k3', K, 2.04, [[0, 0.74], [0.45, 0.76], [0.80, 0.70], [0.94, 0.50], [0.92, 0.20]]));
  const k4 = row(col('k4', K, 2.26, [[0, 0.63], [0.42, 0.63], [0.72, 0.52], [0.74, 0.22]]));
  const k5 = row(col('k5', K, 2.385, [[0, 0.50], [0.40, 0.49]])); const k6 = row(col('k6', K, 2.37, [[0, 0.19], [0.42, 0.19]]));
  const mountK = (names, g, s) => B.mount(names, frame, 4, { k: 3.4e5, d: 110, yt: s * 0.55, yc: 3600, s, hard: 5e3, g, ms: 1.2, tear: g === 'kaputmentese' ? 0.9 : 0.55 });
  mountK(['k00', 'k01L', 'k01R'], 'kaputmentese', 1.5e4); mountK(['k02L', 'k03L', 'k04L', 'k05L'], 'kaputsol', 1.7e4); mountK(['k02R', 'k03R', 'k04R', 'k05R'], 'kaputsag', 1.7e4);
  mountK(['k32L', 'k33L', 'k34L', 'k43L', 'k51L', 'k12L'], 'kaputonsol', 1.6e4); mountK(['k32R', 'k33R', 'k34R', 'k43R', 'k51R', 'k12R'], 'kaputonsag', 1.6e4); mountK(['k30', 'k40', 'k50', 'k60'], 'kaputon', 1.6e4);
  B.strip([k0.slice(2, -2), k1]); B.strip([k1, k2]); B.strip([k2, k3.slice(1, -1)]); B.strip([k3.slice(1, -1), k4.slice(0, 1).concat(k4.slice(1, -1), k4.slice(-1))].map((r) => r.length === 7 ? r : r));
  B.tri('k34L', 'k33L', 'k43L'); B.tri('k34R', 'k33R', 'k43R');
  B.strip([['k42L', 'k41L', 'k40', 'k41R', 'k42R'], ['k42L', 'k51L', 'k50', 'k51R', 'k42R'], ['k43L', 'k61L', 'k60', 'k61R', 'k43R']]);
  B.quad('k04L', 'k03L', 'k13L', 'k13L'); B.quad('k04R', 'k03R', 'k13R', 'k13R');

  const thin = { k: 0.9e5, d: 24, yt: 1500, yc: 1100, hard: 3e3, ms: 1.7 }; B.refine(K, 0.37, { k: 2.0e5, d: 34, y: 3000, bend: 0.2 }); B.mesh((n) => n.part === K && !/_m\d/.test(n.name), 0.62, thin);

  /* arka kaporta */
  const A = 'arka';
  const a0 = row(col('a0', A, -1.00, [[0, 1.10], [0.55, 1.085], [0.90, 1.03], [1.08, 0.80], [1.10, 0.50], [1.05, 0.20]]));
  const a1 = row(col('a1', A, -1.32, [[0, 1.05], [0.55, 1.045], [0.90, 0.97], [1.11, 0.82]]));
  const a2 = row(col('a2', A, -1.62, [[0, 0.975], [0.55, 0.96], [0.88, 0.87], [1.09, 0.75]]));
  const a3 = row(col('a3', A, -1.80, [[0, 0.89], [0.55, 0.85], [0.84, 0.74], [1.05, 0.52], [0.90, 0.20]]));
  const a4 = row(col('a4', A, -1.93, [[0, 0.60], [0.50, 0.58], [0.86, 0.48]])); const a5 = row(col('a5', A, -1.88, [[0, 0.20], [0.50, 0.20]]));
  const mountA = (names, g) => B.mount(names, frame, 3, { k: 4e5, d: 160, yt: 1.1e4, yc: 9500, s: 2.4e4, hard: 1e4, g, ms: 1.2, tear: /tampon/.test(g) ? 0.5 : 0.8 });
  mountA(['a00', 'a01L', 'a01R', 'a10'], 'arkaust'); mountA(['a02L', 'a03L', 'a04L', 'a05L', 'a12L'], 'arkasol'); mountA(['a02R', 'a03R', 'a04R', 'a05R', 'a12R'], 'arkasag');
  mountA(['a33L', 'a34L', 'a32L', 'a42L', 'a51L'], 'arkatamponsol'); mountA(['a33R', 'a34R', 'a32R', 'a42R', 'a51R'], 'arkatamponsag'); mountA(['a30', 'a40', 'a50'], 'arkatamponorta');
  B.strip([a0.slice(2, -2), a1]); B.strip([a1, a2]); B.strip([a2, a3.slice(1, -1)]);
  B.strip([['a32L', 'a31L', 'a30', 'a31R', 'a32R'], ['a42L', 'a41L', 'a40', 'a41R', 'a42R'], ['a34L', 'a51L', 'a50', 'a51R', 'a34R']]);
  B.tri('a32L', 'a33L', 'a42L'); B.tri('a32R', 'a33R', 'a42R'); B.tri('a33L', 'a34L', 'a42L'); B.tri('a33R', 'a34R', 'a42R');
  B.tri('a04L', 'a03L', 'a13L'); B.tri('a04R', 'a03R', 'a13R');

  B.refine(A, 0.40, { k: 2.0e5, d: 34, y: 3000, bend: 0.2 }); B.mesh((n) => n.part === A && !/_m\d/.test(n.name), 0.62, thin);

  /* kapılar */
  for (const s of ['L', 'R']) {
    const D = 'kapi' + s, q = s === 'L' ? 1 : -1, dz = [0.96, 0.15, -0.64], dx = [[1.075, 1.095, 1.06], [1.06, 1.11, 1.085], [1.05, 1.11, 1.07]];
    dz.forEach((z, i) => [0.2, 0.5, 0.8].forEach((y, j) => B.node(`${D}${i}${j}`, q * dx[i][j], y, z, 2.4, D)));
    B.node(D + 'cam0', q * 0.80, 1.06, 0.30, 1.6, D); B.node(D + 'cam1', q * 0.78, 1.075, -0.42, 1.6, D);
    B.strip([0, 1, 2].map((i) => [0, 1, 2].map((j) => `${D}${i}${j}`)), [q, 0, 0]); B.refine(D, 0.34, { k: 2.4e5, d: 45, y: 4800, bend: 0.3 });
    B.mesh((n) => n.part === D && !/_m\d/.test(n.name), 1.1, { k: 3e5, d: 70, yt: 5200, yc: 3200, s: 8e4, hard: 9e3 });
    const fr = (n) => frame(n) && Math.sign(n.x) === q;
    B.mount([`${D}00`, `${D}01`, `${D}02`], fr, 3, { k: 3.5e5, d: 120, yt: 1.5e4, yc: 9000, s: 2.4e4, hard: 1e4, g: D + 'mentese', ms: 1.3 });
    B.mount([`${D}20`, `${D}21`, `${D}22`], fr, 3, { k: 3.0e5, d: 120, yt: 9000, yc: 9000, s: 1.4e4, hard: 1e4, g: D + 'kilit', ms: 1.16 });
    B.mount([`${D}10`, D + 'cam0', D + 'cam1'], fr, 2, { k: 1.5e5, d: 60, type: 1, yt: Infinity, yc: 9000, g: D + 'kilit' });
    B.quad(`${D}02`, `${D}12`, D + 'cam0', D + 'cam0', [q, 0.6, 0]); B.quad(`${D}12`, `${D}22`, D + 'cam1', D + 'cam0', [q, 0.6, 0]);
    // kapı koptuğunda hücrenin yanı da katıdır
    B.quad('esik0' + s, 'esik1' + s, 'esikust1' + s, 'esikust0' + s, [q, 0, 0]); B.quad('esik1' + s, 'esik2' + s, 'esikust2' + s, 'esikust1' + s, [q, 0, 0]); B.quad('esik2' + s, 'esik3' + s, 'esikust3' + s, 'esikust2' + s, [q, 0, 0]);
  }
  /* tavan, ön cam, taban */
  B.strip([['tavan0L', 'tavano0', 'tavan0R'], ['tavan1L', 'tavano1', 'tavan1R'], ['tavan2L', 'tavano2', 'tavan2R']], [0, 1, 0]);
  B.quad('adirekL', 'onduvarL', 'tavano0', 'tavan0L', [0, 1, 0.6]); B.quad('onduvarL', 'onduvarR', 'tavano0', 'tavano0', [0, 1, 0.6]); B.quad('adirekR', 'onduvarR', 'tavano0', 'tavan0R', [0, 1, 0.6]);
  for (let i = 0; i < 3; i++) for (const [a, b] of [['esik', 'taban']]) {
    B.quad(`${a}${i}L`, `${b}${i}L`, `${b}${i + 1}L`, `${a}${i + 1}L`, [0, -1, 0]); B.quad(`${a}${i}R`, `${b}${i}R`, `${b}${i + 1}R`, `${a}${i + 1}R`, [0, -1, 0]); B.quad(`${b}${i}L`, `${b}${i}R`, `${b}${i + 1}R`, `${b}${i + 1}L`, [0, -1, 0]);
  }
  B.quad('onalt0L', 'onalt0R', 'onalt2R', 'onalt2L', [0, -1, 0]); B.quad('arkaalt0L', 'arkaalt0R', 'arkaalt1R', 'arkaalt1L', [0, -1, 0]);

  /* süspansiyon */
  const common = { radius: 0.38, width: 0.28, rim: 0.30, cy: 0.38, mass: 44, tyreK: 2.7e5, tyreD: 2600, grip: 1.16, nominal: 3800, cx0: 26, cy0: 25, armYield: 4.2e4, armBreak: 1.15e5, steerArm: 0.14, bump: 0.085, droop: 0.09 };
  const wheels = [];
  for (const [i, z, s, side] of [[0, 1.486, 'L', 1], [1, 1.486, 'R', -1], [2, -1.314, 'L', 1], [3, -1.314, 'R', -1]]) {
    const front = i < 2, p = front ? 'on' : 'arka';
    wheels.push(addCorner(B, `tk${i}`, { ...common, side, cx: 0.98, cz: z, kingTop: [0.82, 0.56, -0.025], kingLow: [0.88, 0.22, 0.02], tower: `${p}kule${s}`, armTop: [`${p}ust0${s}`, `${p}ust1${s}`], armLow: [`${p}alt0${s}`, `${p}alt1${s}`], rack: `${p}raf${s}`,
      spring: front ? 6.6e4 : 6.4e4, damper: front ? 5200 : 5000, sag: front ? 0.062 : 0.058, grip: front ? 1.13 : 1.2, steered: front }));
  }
  for (const [i, s] of [[0, 'L'], [1, 'R']]) { B.stop(`tk${i}b`, 'esik0' + s, 0.20, { yc: 2.2e4, g: `askitk${i}yay`, soft: 1 }); B.stop(`tk${i}a`, 'taban0' + s, 0.18, { yc: 2.2e4, g: `askitk${i}yay`, soft: 1 }); }
  const outer = B.tris.length; innerFaces(B);
  const I = B.id, PR = (...l) => l.map(([a, b]) => [I(a), I(b)]), glass = [{ name: 'on', lam: true, area: 1.1, pairs: PR(['adirekL', 'tavan0R'], ['adirekR', 'tavan0L'], ['onduvarL', 'tavano0'], ['onduvarR', 'tavano0']) }, { name: 'arka', area: 0.7, pairs: PR(['bdirekL', 'tavan2R'], ['bdirekR', 'tavan2L'], ['arkaduvarL', 'tavano2']) }];
  for (const s of ['L', 'R']) { const D = 'kapi' + s; glass.push({ name: D, part: D, area: 0.35, pairs: PR([D + '02', D + 'cam1'], [D + '22', D + 'cam0'], [D + '02', D + 'cam0'], [D + '22', D + 'cam1']) }); }
  for (const s of ['L', 'R']) glass.push({ name: 'arkayan' + s, part: 'arka', side: s === 'L' ? 1 : -1, area: 0.15, pairs: PR([`a02${s}`, `a13${s}`], [`a03${s}`, `a12${s}`]) });
  const total = B.nodes.reduce((a, n) => a + n.m, 0);
  return {
    kind: 'spor', label: 'Karayel GT', glass, outer, nodes: B.nodes, beams: B.beams, tris: B.tris, wheels, groups: B.groups, names: B.names, mass: total,
    ref: { back: B.id('taban3L'), back2: B.id('taban3R'), front: B.id('taban0L'), front2: B.id('taban0R'), top: B.id('tavano1') },
    driveNodes: ['arkaalt0L', 'arkaalt0R', 'arkaust1L', 'arkaust1R'].map(B.id), driveNodesFront: ['onalt0L', 'onalt0R', 'onust1L', 'onust1R'].map(B.id), engineNodes: B.nodes.flatMap((n, i) => (n.part === 'motor' ? [i] : [])),
    radiator: ['ontampono', 'ontamponL', 'ontamponR'].map(B.id), antiRoll: [2.6e4, 1.7e4], steerLock: 0.60, steerRatio: 1, power: 'spor', dragScale: 0.34,
    downforce: [0.32, 0.62], frontAero: ['ontamponL', 'ontamponR'].map(B.id), rearAero: ['arkatamponL', 'arkatamponR'].map(B.id), eye: [0, 1.0, 0.30], hoodEye: [0, 1.04, 1.12],
  };
}
