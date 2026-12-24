// Yağmur damlası erozyonu: yamaçlara sel yarığı, sırt ve birikinti etekleri açar. Aynı tohumla hep aynı sonuç.
import { fbm2D, smootherstep } from './zemin.js';

/* protect(x, z): 0 korunur (düzlük, yol sahası) … 1 serbest */
export function erode(H, n, cell, half, rng, protect, drops = 70000) {
  const free = new Float32Array(n * n), start = [], O = H.slice();
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const i = z * n + x, X = x * cell - half, Z = z * cell - half, p = protect(X, Z); if (p <= 0) continue;
    const s = x > 1 && z > 1 && x < n - 2 && z < n - 2 ? Math.hypot(O[i + 1] - O[i - 1], O[i + n] - O[i - n]) / (2 * cell) : 0, high = smootherstep(7, 28, O[i]), k = p * high * smootherstep(0.10, 0.45, s); free[i] = p * (0.12 + 0.88 * high) * smootherstep(0.03, 0.2, s);
    // kaya basamakları ve sırt kırıkları: damlalar bunların arasını oyar
    if (k > 0) { const r = 1 - Math.abs(fbm2D(X * 0.034 + 3.7, Z * 0.034 - 9.1, 4) * 2 - 1), f = fbm2D(X * 0.11 - 5.3, Z * 0.11 + 2.9, 3); H[i] += k * ((r - 0.55) * 15 + (f - 0.5) * 5); }
    if (free[i] > 0.15) start.push(i);
  }
  const D = new Float32Array(n * n), at = (i) => H[i] + D[i] * free[i]; if (!start.length) return;
  for (let d = 0; d < drops; d++) {
    const s = start[(rng() * start.length) | 0]; let x = (s % n) + rng(), z = ((s / n) | 0) + rng(), dx = 0, dz = 0, v = 1, water = 1, load = 0;
    for (let t = 0; t < 44; t++) {
      const ix = x | 0, iz = z | 0; if (ix < 2 || iz < 2 || ix > n - 4 || iz > n - 4) break;
      const u = x - ix, w = z - iz, i = iz * n + ix, a = at(i), b = at(i + 1), c = at(i + n), e = at(i + n + 1), h = (a * (1 - u) + b * u) * (1 - w) + (c * (1 - u) + e * u) * w;
      dx = dx * 0.12 - ((b - a) * (1 - w) + (e - c) * w) * 0.88; dz = dz * 0.12 - ((c - a) * (1 - u) + (e - b) * u) * 0.88; const l = Math.hypot(dx, dz); if (l < 1e-5) break; dx /= l; dz /= l; x += dx; z += dz;
      const jx = x | 0, jz = z | 0; if (jx < 1 || jz < 1 || jx > n - 3 || jz > n - 3) break; const p = x - jx, q = z - jz, j = jz * n + jx, h2 = (at(j) * (1 - p) + at(j + 1) * p) * (1 - q) + (at(j + n) * (1 - p) + at(j + n + 1) * p) * q, fall = h - h2;
      const cap = Math.max(fall, 0.02) * v * water * 3.2;
      if (load > cap || fall < 0) { const k = fall < 0 ? Math.min(load, -fall) : (load - cap) * 0.28; load -= k; D[i] += k * (1 - u) * (1 - w); D[i + 1] += k * u * (1 - w); D[i + n] += k * (1 - u) * w; D[i + n + 1] += k * u * w; }
      else { const k = Math.min((cap - load) * 0.24, fall * 0.6); load += k; const g = k / 8; D[i] -= g * 2; D[i + 1] -= g; D[i - 1] -= g; D[i + n] -= g; D[i - n] -= g; D[i + n + 1] -= g * 0.5; D[i - n - 1] -= g * 0.5; D[i + n - 1] -= g * 0.5; D[i - n + 1] -= g * 0.5; }
      v = Math.sqrt(Math.max(0.05, v * v + fall * 0.9)); if (v > 4) v = 4; water *= 0.975;
    }
  }
  for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) { const i = z * n + x; if (free[i]) H[i] += Math.max(-9, Math.min(5, D[i] * 0.7 + (D[i - 1] + D[i + 1] + D[i - n] + D[i + n]) * 0.075)) * free[i]; }
}
