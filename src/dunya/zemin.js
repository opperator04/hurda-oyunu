// Deterministic math, noise, spline and road-stamping helpers for harita.js.
// Pure JS: no DOM, no three.js, no Math.random.

export function createRng(seed = 133742) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

export function fbm2D(x, z, octaves = 4) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += amp * noise2D(x * freq, z * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return val / norm;
}

function catmullRom1D(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

/**
 * Sample a Catmull-Rom spline through 2D (or 3D with y) control points
 * and resample at approximately uniform arc-length `step`.
 */
export function buildSplinePoints(ctrl, closed, step = 6) {
  const n = ctrl.length;
  if (n < 2) return ctrl.map(p => ({ x: p.x, z: p.z, y: p.y ?? 0 }));

  const dense = [];
  const segs = closed ? n : n - 1;
  const sub = 24;

  for (let i = 0; i < segs; i++) {
    const p0 = closed ? ctrl[(i - 1 + n) % n] : ctrl[Math.max(0, i - 1)];
    const p1 = ctrl[i];
    const p2 = closed ? ctrl[(i + 1) % n] : ctrl[i + 1];
    const p3 = closed ? ctrl[(i + 2) % n] : ctrl[Math.min(n - 1, i + 2)];
    const kEnd = (i === segs - 1 && !closed) ? sub : sub - 1;
    for (let k = 0; k <= kEnd; k++) {
      const t = k / sub;
      dense.push({
        x: catmullRom1D(p0.x, p1.x, p2.x, p3.x, t),
        z: catmullRom1D(p0.z, p1.z, p2.z, p3.z, t),
        y: catmullRom1D(p0.y ?? 0, p1.y ?? 0, p2.y ?? 0, p3.y ?? 0, t),
      });
    }
  }
  if (closed) dense.push({ ...dense[0] });

  // Compute cumulative arc length
  const cum = new Float64Array(dense.length);
  for (let i = 1; i < dense.length; i++) {
    const dx = dense[i].x - dense[i - 1].x;
    const dz = dense[i].z - dense[i - 1].z;
    cum[i] = cum[i - 1] + Math.hypot(dx, dz);
  }
  const totalLen = cum[dense.length - 1] + (closed ? Math.hypot(dense[0].x - dense[dense.length - 1].x, dense[0].z - dense[dense.length - 1].z) : 0);
  const count = Math.max(2, Math.round(totalLen / step));
  const actualStep = totalLen / count;

  const out = [];
  let di = 0;
  const maxOut = closed ? count : count + 1;
  for (let i = 0; i < maxOut; i++) {
    const target = i * actualStep;
    while (di < dense.length - 2 && cum[di + 1] < target) di++;
    const segStart = cum[di];
    const nextPoint = (di + 1 < dense.length) ? dense[di + 1] : dense[0];
    const segEnd = (di + 1 < dense.length) ? cum[di + 1] : totalLen;
    const span = Math.max(1e-6, segEnd - segStart);
    const t = clamp((target - segStart) / span, 0, 1);
    out.push({
      x: lerp(dense[di].x, nextPoint.x, t),
      z: lerp(dense[di].z, nextPoint.z, t),
      y: lerp(dense[di].y, nextPoint.y, t),
    });
  }
  return out;
}

/**
 * Compute tangent and right-hand normal at index i of a polyline.
 * Convention: forward = (tx, tz), right = (-tz, tx).
 */
export function roadFrameAt(pts, i, closed) {
  const n = pts.length;
  const prev = closed ? pts[(i - 1 + n) % n] : pts[Math.max(0, i - 1)];
  const next = closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)];
  const dx = next.x - prev.x;
  const dz = next.z - prev.z;
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len;
  const tz = dz / len;
  return { tx, tz, rx: -tz, rz: tx };
}

/**
 * Stamp a list of roads onto height/surface grids using bounding-box rasterization.
 * Ensures cross-slope = 0 over (width + 2*flatMargin) and smooth terrain blending outside.
 */
export function stampRoadsOntoGrid(heights, surfaces, N, CELL, halfExtent, roadsWithY, surfIndexMap) {
  const total = N * N;
  const bestDist = new Float32Array(total);
  bestDist.fill(1e9);
  const targetH = new Float32Array(total);
  const bestHalfW = new Float32Array(total);
  const bestSurf = new Uint8Array(total);
  bestSurf.fill(255);
  const bestIsAsphalt = new Uint8Array(total);

  const flatMargin = 3.6; // > 1.5 m + 2 m Catmull-Rom stencil margin
  const blendMargin = 10.0;

  for (const road of roadsWithY) {
    const pts = road.points;
    const n = pts.length;
    const segs = road.closed ? n : n - 1;
    const hw = road.width * 0.5;
    const maxR = hw + flatMargin + blendMargin;
    const sIdx = surfIndexMap[road.surface];
    const isAsphalt = road.surface === 'asfalt' ? 1 : 0;

    for (let i = 0; i < segs; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const abLen2 = abx * abx + abz * abz;
      if (abLen2 < 1e-8) continue;

      const minX = Math.max(0, Math.floor((Math.min(a.x, b.x) - maxR + halfExtent) / CELL));
      const maxX = Math.min(N - 1, Math.ceil((Math.max(a.x, b.x) + maxR + halfExtent) / CELL));
      const minZ = Math.max(0, Math.floor((Math.min(a.z, b.z) - maxR + halfExtent) / CELL));
      const maxZ = Math.min(N - 1, Math.ceil((Math.max(a.z, b.z) + maxR + halfExtent) / CELL));

      for (let iz = minZ; iz <= maxZ; iz++) {
        const wz = -halfExtent + iz * CELL;
        const rowOff = iz * N;
        for (let ix = minX; ix <= maxX; ix++) {
          const wx = -halfExtent + ix * CELL;
          const t = clamp(((wx - a.x) * abx + (wz - a.z) * abz) / abLen2, 0, 1);
          const px = a.x + abx * t;
          const pz = a.z + abz * t;
          const dist = Math.hypot(wx - px, wz - pz);
          if (dist > maxR) continue;

          const idx = rowOff + ix;
          // Prefer closer road; normalize by distance from road edge so wider roads win cleanly
          const edgeDist = dist - hw;
          if (edgeDist < bestDist[idx]) {
            bestDist[idx] = edgeDist;
            targetH[idx] = lerp(a.y, b.y, t);
            bestHalfW[idx] = hw;
            bestSurf[idx] = sIdx;
            bestIsAsphalt[idx] = isAsphalt;
          }
        }
      }
    }
  }

  for (let idx = 0; idx < total; idx++) {
    const ed = bestDist[idx];
    if (ed > flatMargin + blendMargin) continue;
    if (ed <= flatMargin) {
      heights[idx] = targetH[idx];
      if (ed <= 0.15) {
        surfaces[idx] = bestSurf[idx];
      }
    } else {
      const w = 1 - smootherstep(flatMargin, flatMargin + blendMargin, ed);
      heights[idx] = lerp(heights[idx], targetH[idx], w);
    }
  }
}
