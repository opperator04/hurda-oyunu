// Zemin: yükseklik ızgarası (Catmull-Rom) ve duran engeller. DOM yok, three yok.
export const SURFACE_PROPS = {            // sürtünme, yuvarlanma direnci, pürüz (m)
  asfalt: [1.05, 0.012, 0], beton: [1.0, 0.012, 0], cim: [0.55, 0.05, 0.008], toprak: [0.68, 0.035, 0.010],
  cakil: [0.6, 0.045, 0.012], kaya: [0.85, 0.03, 0.02], kum: [0.5, 0.12, 0.01], celik: [0.45, 0.01, 0], ahsap: [0.6, 0.02, 0],
};
const DEFAULT = [0.9, 0.015, 0];

export function createGround(map, { cell, n, surfaceNames }) {
  const H = map.heights, S = map.surfaces, half = ((n - 1) * cell) / 2;
  const mu = surfaceNames.map((s) => (SURFACE_PROPS[s] || DEFAULT)[0]);
  const roll = surfaceNames.map((s) => (SURFACE_PROPS[s] || DEFAULT)[1]);
  const rough = surfaceNames.map((s) => (SURFACE_PROPS[s] || DEFAULT)[2]);
  const out = { h: 0, gx: 0, gz: 0 };
  const cx = new Float64Array(4), cz = new Float64Array(4), dx = new Float64Array(4), dz = new Float64Array(4);
  const weights = (t, w, d) => {
    const t2 = t * t, t3 = t2 * t;
    w[0] = -0.5 * t3 + t2 - 0.5 * t; w[1] = 1.5 * t3 - 2.5 * t2 + 1; w[2] = -1.5 * t3 + 2 * t2 + 0.5 * t; w[3] = 0.5 * t3 - 0.5 * t2;
    d[0] = -1.5 * t2 + 2 * t - 0.5; d[1] = 4.5 * t2 - 5 * t; d[2] = -4.5 * t2 + 4 * t + 0.5; d[3] = 1.5 * t2 - t;
  };
  function sample(x, z) {                 // yükseklik ve eğim; paylaşılan nesne döner
    let fx = (x + half) / cell, fz = (z + half) / cell;
    if (!(fx > 1)) fx = 1; else if (fx > n - 2.001) fx = n - 2.001;
    if (!(fz > 1)) fz = 1; else if (fz > n - 2.001) fz = n - 2.001;
    const ix = fx | 0, iz = fz | 0;
    weights(fx - ix, cx, dx); weights(fz - iz, cz, dz);
    let h = 0, gx = 0, gz = 0;
    for (let j = 0; j < 4; j++) {
      const r = (iz + j - 1) * n + ix - 1;
      const a = H[r], b = H[r + 1], c = H[r + 2], d = H[r + 3];
      const v = a * cx[0] + b * cx[1] + c * cx[2] + d * cx[3];
      h += v * cz[j]; gz += v * dz[j];
      gx += (a * dx[0] + b * dx[1] + c * dx[2] + d * dx[3]) * cz[j];
    }
    out.h = h; out.gx = gx / cell; out.gz = gz / cell;
    return out;
  }
  const height = (x, z) => sample(x, z).h;
  function surface(x, z) {
    const ix = Math.max(0, Math.min(n - 1, Math.round((x + half) / cell)));
    const iz = Math.max(0, Math.min(n - 1, Math.round((z + half) / cell)));
    return S[iz * n + ix];
  }

  /* Duran engeller: her biri dönük kutu ya da dik silindir. */
  const statics = map.statics.map((s, id) => {
    const p = SURFACE_PROPS[s.surface] || DEFAULT;
    const o = { id, cyl: s.kind === 'cyl', x: s.x, y: s.y, z: s.z, mu: p[0], roll: p[1], r: s.r || 0, hy: s.kind === 'cyl' ? s.h / 2 : s.hy, hx: s.hx, hz: s.hz, m: null, bound: 0 };
    if (o.cyl) { o.hx = o.hz = o.r; o.ex = o.ez = o.r; o.ey = o.hy; return o; }
    const [sy, cy] = [Math.sin(s.yaw || 0), Math.cos(s.yaw || 0)], [sp, cp] = [Math.sin(s.pitch || 0), Math.cos(s.pitch || 0)], [sr, cr] = [Math.sin(s.roll || 0), Math.cos(s.roll || 0)];
    // R = Ry * Rx * Rz (THREE 'YXZ'); satır düzeni
    const m = o.m = new Float64Array([
      cy * cr + sy * sp * sr, -cy * sr + sy * sp * cr, sy * cp,
      cp * sr, cp * cr, -sp,
      -sy * cr + cy * sp * sr, sy * sr + cy * sp * cr, cy * cp]);
    o.ex = Math.abs(m[0]) * o.hx + Math.abs(m[1]) * o.hy + Math.abs(m[2]) * o.hz;
    o.ey = Math.abs(m[3]) * o.hx + Math.abs(m[4]) * o.hy + Math.abs(m[5]) * o.hz;
    o.ez = Math.abs(m[6]) * o.hx + Math.abs(m[7]) * o.hy + Math.abs(m[8]) * o.hz;
    return o;
  });
  const G = 8, gn = Math.ceil((2 * half) / G) + 1, grid = new Map();
  const gi = (v) => Math.max(0, Math.min(gn - 1, Math.floor((v + half) / G)));
  for (const s of statics) for (let i = gi(s.x - s.ex); i <= gi(s.x + s.ex); i++) for (let j = gi(s.z - s.ez); j <= gi(s.z + s.ez); j++) {
    const k = j * gn + i; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(s);
  }
  const stamp = new Int32Array(statics.length); let tick = 0;
  function query(x0, y0, z0, x1, y1, z1, list) {   // listeyi doldurur, sayıyı döner
    let c = 0; tick++;
    for (let i = gi(x0); i <= gi(x1); i++) for (let j = gi(z0); j <= gi(z1); j++) {
      const l = grid.get(j * gn + i); if (!l) continue;
      for (const s of l) {
        if (stamp[s.id] === tick) continue; stamp[s.id] = tick;
        if (s.x - s.ex > x1 || s.x + s.ex < x0 || s.z - s.ez > z1 || s.z + s.ez < z0 || s.y - s.ey > y1 || s.y + s.ey < y0) continue;
        list[c++] = s;
      }
    }
    return c;
  }
  return { sample, height, surface, query, statics, mu, roll, rough, half };
}
