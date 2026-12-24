// Pure map data for HURDA.
// No DOM, no three.js, no Math.random (deterministic).
import { erode } from './erozyon.js';
import {
  createRng,
  clamp,
  lerp,
  smoothstep,
  smootherstep,
  fbm2D,
  buildSplinePoints,
  roadFrameAt,
  stampRoadsOntoGrid,
} from './zemin.js';

export const CELL = 2;
export const N = 601; // covers x, z in [-600, 600]
export const SURFACES = ['asfalt', 'beton', 'cim', 'toprak', 'cakil', 'kaya', 'kum'];

const HALF = 600;
const SURF_IDX = Object.fromEntries(SURFACES.map((s, i) => [s, i]));

function rectDist(x, z, minX, maxX, minZ, maxZ) {
  const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
  const dz = z < minZ ? minZ - z : z > maxZ ? z - maxZ : 0;
  return Math.hypot(dx, dz);
}

function buildMountainRoadPoints() {
  // Smooth switchbacks in NE (x in [180, 425], z in [165, 415])
  // Climbing from y=0 at (150, 150) to y=130 at summit car park (370, 415)
  const ctrl = [
    { x: 150, z: 150 },
    { x: 185, z: 175 },
    { x: 290, z: 178 },
    { x: 395, z: 178 },
    // Hairpin 1 (R ~ 22 m)
    { x: 422, z: 200 },
    { x: 395, z: 222 },
    { x: 290, z: 224 },
    { x: 205, z: 224 },
    // Hairpin 2 (R ~ 22 m)
    { x: 178, z: 246 },
    { x: 205, z: 268 },
    { x: 300, z: 270 },
    { x: 395, z: 270 },
    // Hairpin 3 (R ~ 22 m)
    { x: 422, z: 292 },
    { x: 395, z: 314 },
    { x: 300, z: 316 },
    { x: 215, z: 316 },
    // Hairpin 4 (R ~ 22 m)
    { x: 188, z: 338 },
    { x: 215, z: 360 },
    { x: 305, z: 362 },
    { x: 385, z: 364 },
    // Hairpin 5 into summit car park
    { x: 405, z: 388 },
    { x: 380, z: 408 },
    { x: 370, z: 415 },
  ];

  const pts = buildSplinePoints(ctrl, false, 6.0);
  // Compute arc length
  const cum = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) {
    cum[i] = cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  }
  const totalLen = cum[pts.length - 1];
  // Smooth S-curve elevation: 0 at start, 130 at end, flat transitions at both ends
  // With totalLen ~ 1420 m, max derivative of smootherstep is 1.875/L -> ~17% if full L,
  // so use a linear middle with smooth cubic-blend ends (flat 40 m at start/end, 9.8% middle grade)
  const rampStart = 35;
  const rampEnd = totalLen - 45;
  const span = rampEnd - rampStart;
  const blend = 70; // smooth transition length
  // Integral of trapezoidal grade profile: peak grade g = 130 / (span - blend)
  const g = 130 / (span - blend);

  for (let i = 0; i < pts.length; i++) {
    const s = cum[i];
    let y = 0;
    if (s <= rampStart) {
      y = 0;
    } else if (s >= rampEnd) {
      y = 130;
    } else {
      const u = s - rampStart;
      if (u < blend) {
        y = 0.5 * (g / blend) * u * u;
      } else if (u <= span - blend) {
        y = 0.5 * g * blend + g * (u - blend);
      } else {
        const v = span - u;
        y = 130 - 0.5 * (g / blend) * v * v;
      }
    }
    pts[i].y = y;
  }
  return pts;
}

function buildRingRoadPoints() {
  // Closed loop joining all areas, staying outside test ground, runway, village, off-road, mountain
  const ctrl = [
    { x: -160, z: 132 },
    { x: 0, z: 138 },
    { x: 150, z: 150 },
    { x: 315, z: 105 },
    { x: 465, z: 45 },
    { x: 485, z: -110 },
    { x: 485, z: -220 },
    { x: 485, z: -340 },
    { x: 420, z: -470 },
    { x: 330, z: -485 },
    { x: 120, z: -485 },
    { x: -120, z: -485 },
    { x: -330, z: -485 },
    { x: -455, z: -380 },
    { x: -485, z: -220 },
    { x: -485, z: -60 },
    { x: -360, z: 75 },
  ];
  const pts = buildSplinePoints(ctrl, true, 6.4);
  for (const p of pts) p.y = 0;
  return pts;
}

function buildOffroadTrackPoints() {
  const ctrl = [
    { x: 330, z: -485 },
    { x: 265, z: -445 },
    { x: 260, z: -375 },
    { x: 340, z: -355 },
    { x: 410, z: -385 },
    { x: 405, z: -448 },
  ];
  const pts = buildSplinePoints(ctrl, true, 6.0);
  for (let i = 0; i < pts.length; i++) {
    // Gentle undulation, flat near (330, -485) where it meets the ring road
    const dRing = Math.hypot(pts[i].x - 330, pts[i].z + 485);
    const w = smoothstep(25, 65, dRing);
    pts[i].y = w * (1.2 + 0.8 * Math.sin(i * 0.35));
  }
  return pts;
}

function buildStraightRoad(x0, z0, y0, x1, z1, y1, step = 6.0) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const count = Math.max(2, Math.round(len / step));
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const w = smootherstep(0.25, 0.9, t);
    pts.push({
      x: lerp(x0, x1, t),
      z: lerp(z0, z1, t),
      y: lerp(y0, y1, w),
    });
  }
  return pts;
}

function createRampStatic(x, z, hx, hy, hz, yaw, theta) {
  // Approach edge at local (0, +hy, -hz) meets y = 0 flush.
  // THREE Euler 'YXZ': pitch = -theta tilts +Z upward.
  const cy = hz * Math.sin(theta) - hy * Math.cos(theta);
  return {
    kind: 'box',
    x,
    y: cy,
    z,
    hx,
    hy,
    hz,
    yaw,
    pitch: -theta,
    roll: 0,
    surface: 'beton',
    look: 'rampa',
  };
}

export function createMap() {
  const rng = createRng(20260401);
  const heights = new Float32Array(N * N);
  const surfaces = new Uint8Array(N * N);

  // 1. Base terrain heightfield & surfaces
  for (let iz = 0; iz < N; iz++) {
    const z = -HALF + iz * CELL;
    const rowOff = iz * N;
    for (let ix = 0; ix < N; ix++) {
      const x = -HALF + ix * CELL;
      const idx = rowOff + ix;

      // Natural Anatolian rolling hills
      const n1 = fbm2D((x + 1200) * 0.0045, (z + 1200) * 0.0045, 4);
      const n2 = fbm2D((x - 500) * 0.015, (z + 300) * 0.015, 3);
      let h = (n1 - 0.45) * 22 + (n2 - 0.5) * 5;
      let surf = SURF_IDX.cim;
      if (n2 < 0.36 && n1 < 0.48) surf = SURF_IDX.toprak;

      // Mountain mass in NE (x > 150, z > 150) with ridged noise, gullies and outcrops
      const mWarpX = (fbm2D(x * 0.007 + 4.1, z * 0.007 - 2.3, 3) - 0.5) * 32;
      const mWarpZ = (fbm2D(x * 0.007 - 6.7, z * 0.007 + 8.9, 3) - 0.5) * 32;
      const mdx = (x + mWarpX - 310) / 148;
      const mdz = (z + mWarpZ - 310) / 138;
      const mDist2 = mdx * mdx + mdz * mdz;
      if (mDist2 < 2.35) {
        const mProfile = Math.exp(-mDist2 * 1.42);
        const ridge1 = 1 - Math.abs(fbm2D((x + 200) * 0.011, (z - 100) * 0.011, 4) * 2 - 1);
        const ridge2 = 1 - Math.abs(fbm2D((x - 140) * 0.025, (z + 230) * 0.025, 3) * 2 - 1);
        const gully = fbm2D((x + 400) * 0.018, (z + 400) * 0.018, 3);
        const outcrop = Math.max(0, ridge2 - 0.54) * 26;
        const mh =
          128 * mProfile +
          (ridge1 - 0.45) * 40 * mProfile +
          outcrop * mProfile -
          (1 - gully) * 16 * mProfile;
        if (mh > h) {
          h += (mh - h) * (1 - smootherstep(1.1, 2.35, mDist2)); // etek ovaya yumuşak iner
          if (mh > 48 && (ridge1 > 0.56 || ridge2 > 0.6)) surf = SURF_IDX.kaya;
          else if (mh > 35 && gully < 0.36) surf = SURF_IDX.toprak;
          else surf = SURF_IDX.cim;
        }
      }

      // Summit car park plateau at (370, 415), y = 130
      const dSummit = Math.hypot(x - 370, z - 415);
      if (dSummit < 52) {
        const w = 1 - smootherstep(24, 52, dSummit);
        h = lerp(h, 130, w);
        if (dSummit < 24) surf = SURF_IDX.asfalt;
      }

      // Cliff drop north of summit (z > 436, x in [310, 440]) - stunt spot with craggy rock face
      if (z > 434 && x > 300 && x < 450) {
        const cliffNoise = (fbm2D(x * 0.045 + 1.2, z * 0.045 - 3.4, 3) - 0.5) * 12;
        const edgeX = 1 - smootherstep(34, 70, Math.abs(x - 370) + cliffNoise * 0.4);
        const dropStart = 436 + Math.max(0, cliffNoise * 0.35);
        const dropW = smootherstep(dropStart, 488 + cliffNoise * 0.5, z) * edgeX;
        if (dropW > 0.01) {
          const crag = (1 - Math.abs(fbm2D(x * 0.03, z * 0.03, 3) * 2 - 1)) * 7;
          h = lerp(h, 4 + (n2 - 0.5) * 6 + crag * (1 - dropW), dropW);
          if (dropW > 0.06 && dropW < 0.94) surf = SURF_IDX.kaya;
        }
      }

      // Off-road area (around 350, -430)
      const dOff = rectDist(x, z, 240, 460, -495, -345);
      if (dOff < 28) {
        const w = 1 - smootherstep(0, 28, dOff);
        const mounds = Math.sin(x * 0.14) * Math.cos(z * 0.16) * 1.4 +
          (fbm2D(x * 0.04, z * 0.04, 3) - 0.5) * 3.2;
        const ruts = Math.sin(z * 0.65) * 0.22;
        const offH = 1.2 + mounds + ruts;
        h = lerp(h, offH, w);
        if (dOff < 4) surf = n2 > 0.52 ? SURF_IDX.kum : SURF_IDX.toprak;
      }

      // Village plateau (around -330, -400)
      const dVil = rectDist(x, z, -425, -235, -455, -345);
      if (dVil < 24) {
        const w = 1 - smootherstep(0, 24, dVil);
        h = lerp(h, 2.0, w);
        if (dVil < 2) surf = SURF_IDX.cim;
      }

      // Runway flat corridor (z in [-229, -211], x in [-450, 450])
      const dRun = rectDist(x, z, -452, 452, -231, -209);
      if (dRun < 20) {
        const w = 1 - smootherstep(0, 20, dRun);
        h = lerp(h, 0, w);
        if (dRun < 1) surf = SURF_IDX.asfalt;
      }

      // Test ground flat plateau (260 x 180 centred on 0, 0)
      const dTest = rectDist(x, z, -130, 130, -90, 90);
      if (dTest < 28) {
        const w = 1 - smootherstep(0, 28, dTest);
        h = lerp(h, 0, w);
        if (dTest === 0) {
          // Concrete pads on east/south-east & crash wall zone, asphalt elsewhere
          const inConcrete = (x > 25 && z > -70) || (x > -20 && x < 45 && z > 45);
          surf = inConcrete ? SURF_IDX.beton : SURF_IDX.asfalt;
        }
      }

      // Outer natural border hills (no straight ridge line, varied 25-70 m height, ridges & gullies)
      const edgeMax = Math.max(Math.abs(x), Math.abs(z));
      if (edgeMax > 505) {
        const borderWarp = (fbm2D(x * 0.0055 + 7.3, z * 0.0055 - 4.1, 3) - 0.5) * 32;
        const startEdge = clamp(518 + borderWarp, 508, 542);
        if (edgeMax > startEdge) {
          const ew = smootherstep(startEdge, 600, edgeMax);
          const bRidge = 1 - Math.abs(fbm2D(x * 0.0085 - 2.1, z * 0.0085 + 5.4, 4) * 2 - 1);
          const bGully = fbm2D(x * 0.018 + 11.0, z * 0.018 - 8.0, 3);
          const peakH = 28 + bRidge * 34 + (bGully - 0.5) * 14;
          h += ew * peakH;
          if (ew > 0.25 && (bRidge > 0.58 || bGully < 0.34)) surf = SURF_IDX.kaya;
          else if (ew > 0.2 && bGully < 0.45) surf = SURF_IDX.toprak;
        }
      }

      heights[idx] = h;
      surfaces[idx] = surf;
    }
  }

  // 1b. Erozyon: yalnız doğal yamaçlar; düzlükler, zirve otoparkı ve harita sınırı korunur
  const off = (d, r) => smootherstep(4, r, d);
  erode(heights, N, CELL, HALF, createRng(77), (x, z) => off(rectDist(x, z, 240, 460, -495, -345), 34) * off(rectDist(x, z, -425, -235, -455, -345), 34) * off(rectDist(x, z, -452, 452, -231, -209), 30) * off(rectDist(x, z, -130, 130, -90, 90), 34)
    * smootherstep(24, 46, Math.hypot(x - 370, z - 415)) * (1 - smootherstep(580, 597, Math.max(Math.abs(x), Math.abs(z)))));

  // 2. Roads & Route
  const ringPts = buildRingRoadPoints();
  const mountainPts = buildMountainRoadPoints();
  const offroadPts = buildOffroadTrackPoints();
  const runwayPts = buildStraightRoad(-450, -220, 0, 450, -220, 0, 8.0);
  const testRunwayPts = buildStraightRoad(0, -90, 0, 0, -211, 0, 6.0);
  const testNorthPts = buildStraightRoad(0, 90, 0, 0, 138, 0, 6.0);
  const villageConnPts = buildStraightRoad(-330, -485, 0, -330, -430, 2.0, 5.5);

  const roadsWithY = [
    { id: 'cevre-yolu', width: 9, closed: true, surface: 'asfalt', points: ringPts },
    { id: 'dag-yolu', width: 8, closed: false, surface: 'asfalt', points: mountainPts },
    { id: 'ucus-pisti', width: 18, closed: false, surface: 'asfalt', points: runwayPts },
    { id: 'pist-baglanti', width: 9, closed: false, surface: 'asfalt', points: testRunwayPts },
    { id: 'test-kuzey', width: 9, closed: false, surface: 'asfalt', points: testNorthPts },
    { id: 'koy-baglanti', width: 8, closed: false, surface: 'asfalt', points: villageConnPts },
    { id: 'arazi-parkur', width: 7, closed: true, surface: 'cakil', points: offroadPts },
  ];

  // Stamp roads onto height & surface grids
  stampRoadsOntoGrid(heights, surfaces, N, CELL, HALF, roadsWithY, SURF_IDX);

  // Strip y for exported roads (contract: Array<{x, z}>)
  const roads = roadsWithY.map(r => ({
    id: r.id,
    width: r.width,
    closed: r.closed,
    surface: r.surface,
    points: r.points.map(p => ({ x: p.x, z: p.z })),
  }));

  // Build AI traffic route along right-hand lane of ring road (offset = +2.25 m right)
  const route = ringPts.map((_, i) => {
    const { rx, rz } = roadFrameAt(ringPts, i, true);
    return {
      x: ringPts[i].x + rx * 2.25,
      z: ringPts[i].z + rz * 2.25,
    };
  });

  // Helper to sample grid height cleanly for static placement
  const gridHeight = (x, z) => {
    const gx = clamp((x + HALF) / CELL, 0, N - 1);
    const gz = clamp((z + HALF) / CELL, 0, N - 1);
    const ix = Math.min(N - 2, Math.floor(gx));
    const iz = Math.min(N - 2, Math.floor(gz));
    const fx = gx - ix;
    const fz = gz - iz;
    const h00 = heights[iz * N + ix];
    const h10 = heights[iz * N + ix + 1];
    const h01 = heights[(iz + 1) * N + ix];
    const h11 = heights[(iz + 1) * N + ix + 1];
    return lerp(lerp(h00, h10, fx), lerp(h01, h11, fx), fz);
  };

  // Road clearance check
  const isClearOfRoads = (x, z, pad = 2.0) => {
    for (const r of roadsWithY) {
      const pts = r.points;
      const segs = r.closed ? pts.length : pts.length - 1;
      const minD = r.width * 0.5 + pad;
      for (let i = 0; i < segs; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const len2 = abx * abx + abz * abz;
        if (len2 < 1e-8) continue;
        const t = clamp(((x - a.x) * abx + (z - a.z) * abz) / len2, 0, 1);
        const d = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
        if (d < minD) return false;
      }
    }
    return true;
  };

  // 3. Statics
  const statics = [];
  const addBox = (x, y, z, hx, hy, hz, yaw = 0, pitch = 0, roll = 0, surface = 'beton', look = 'betonDuvar') => {
    statics.push({ kind: 'box', x, y, z, hx, hy, hz, yaw, pitch, roll, surface, look });
  };
  const addCyl = (x, y, z, r, h, surface = 'beton', look = 'direk') => {
    statics.push({ kind: 'cyl', x, y, z, r, h, surface, look });
  };

  // --- Test ground statics ---
  // Crash wall (12 x 3 x 2 m) at (0, 1.5, 75), 120 m clear run-up from z = -46
  addBox(0, 1.5, 75, 6, 1.5, 1, 0, 0, 0, 'beton', 'betonDuvar');

  // Offset half-width wall (6 x 3 x 2 m)
  addBox(24, 1.5, 75, 3, 1.5, 1, 0, 0, 0, 'beton', 'betonDuvar');

  // Steel pole (r 0.25, h 4.0)
  addCyl(38, 2.0, 65, 0.25, 4.0, 'beton', 'direk');

  // Row of jersey barriers (along z = 58, x = -65..-45)
  for (let i = 0; i < 8; i++) {
    addBox(-65 + i * 2.4, 0.45, 58, 1.0, 0.45, 0.3, 0, 0, 0, 'beton', 'bariyer');
  }

  // Launch ramps of 3 sizes (approach edge meets y = 0 without a step)
  statics.push(createRampStatic(52, -16, 3.0, 0.15, 3.5, 0, 0.18));  // Small
  statics.push(createRampStatic(66, -14, 3.5, 0.18, 5.5, 0, 0.22));  // Medium
  statics.push(createRampStatic(82, -12, 4.0, 0.22, 8.0, 0, 0.25));  // Large

  // Set of stairs at (-50, -68)
  for (let i = 0; i < 8; i++) {
    const sh = (i + 1) * 0.16;
    addBox(-50, sh * 0.5, -68 + i * 0.7, 3.0, sh * 0.5, 0.35, 0, 0, 0, 'beton', 'beton');
  }

  // Bump strip at (-88, -60..-40)
  for (let i = 0; i < 7; i++) {
    addBox(-88, 0.06, -60 + i * 3.0, 4.0, 0.06, 0.28, 0, 0, 0, 'asfalt', 'asfalt');
  }

  // 12 m high drop platform at (106, 42) + long ramp from z = -55 to z = 35
  addBox(106, 11.5, 42, 7.0, 0.5, 7.0, 0, 0, 0, 'beton', 'beton');
  addBox(100, 5.5, 36, 0.7, 5.5, 0.7, 0, 0, 0, 'beton', 'betonDuvar');
  addBox(112, 5.5, 36, 0.7, 5.5, 0.7, 0, 0, 0, 'beton', 'betonDuvar');
  addBox(100, 5.5, 48, 0.7, 5.5, 0.7, 0, 0, 0, 'beton', 'betonDuvar');
  addBox(112, 5.5, 48, 0.7, 5.5, 0.7, 0, 0, 0, 'beton', 'betonDuvar');
  // Long ramp: 90 m long, rise 12 m (sin(theta) = 12/90 = 0.1333)
  const longTheta = Math.asin(12 / 90);
  statics.push(createRampStatic(106, -10, 4.0, 0.3, 45.0, 0, longTheta));

  // --- Runway end wall ---
  addBox(454, 2.5, -220, 2, 2.5, 12, 0, 0, 0, 'beton', 'betonDuvar');

  // --- Mountain road guard rails (~50% of outer edges, intentional gaps) ---
  for (let i = 10; i < mountainPts.length - 8; i++) {
    // Intentional gaps: skip every other 6-segment run
    if (Math.floor(i / 6) % 2 === 1) continue;
    const a = mountainPts[i];
    const b = mountainPts[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 1) continue;
    const { rx, rz } = roadFrameAt(mountainPts, i, false);
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    const my = (a.y + b.y) * 0.5;
    // Choose outer (downhill) side
    const hRight = gridHeight(mx + rx * 7, mz + rz * 7);
    const hLeft = gridHeight(mx - rx * 7, mz - rz * 7);
    const sign = hRight <= hLeft ? 1 : -1;
    const gx = mx + rx * sign * 4.35;
    const gz = mz + rz * sign * 4.35;
    const yaw = Math.atan2(dx, dz);
    const pitch = -Math.atan2(b.y - a.y, segLen);
    addBox(gx, my + 0.42, gz, 0.12, 0.42, segLen * 0.48, yaw, pitch, 0, 'beton', 'bariyer-celik');
  }

  // Summit take-off ramp over the cliff at (370, 434), facing +Z
  const cliffTheta = 0.28;
  const cliffRamp = createRampStatic(370, 432, 4.5, 0.2, 6.0, 0, cliffTheta);
  cliffRamp.y += 130;
  statics.push(cliffRamp);

  // --- Village in SW (around -330, -400) ---
  // Street grid: E-W streets at z = -428, -372 (8 m wide); N-S streets at x = -385, -330, -275 (8 m wide); square at (-330, -400)
  // Paint village streets & square onto surfaces
  for (let iz = 0; iz < N; iz++) {
    const z = -HALF + iz * CELL;
    if (z < -455 || z > -345) continue;
    for (let ix = 0; ix < N; ix++) {
      const x = -HALF + ix * CELL;
      if (x < -425 || x > -235) continue;
      const onSquare = Math.abs(x + 330) < 16 && Math.abs(z + 400) < 16;
      const onEW = Math.abs(z + 428) < 4.0 || Math.abs(z + 372) < 4.0;
      const onNS = Math.abs(x + 385) < 4.0 || Math.abs(x + 330) < 4.0 || Math.abs(x + 275) < 4.0;
      if (onSquare) surfaces[iz * N + ix] = SURF_IDX.beton;
      else if (onEW || onNS) surfaces[iz * N + ix] = SURF_IDX.cakil;
    }
  }

  // Houses set closer along the streets, facing the street, keeping >= 7 m street width
  const houseLooks = ['ev-sivaBeyaz', 'ev-sivaSari', 'ev-sivaMavi', 'ev-tas'];
  const houseSpecs = [
    // South of z = -428 street (facing +Z, yaw = 0)
    [-408, -440, 0], [-362, -440, 0], [-348, -440, 0], [-312, -440, 0], [-294, -440, 0], [-254, -440, 0],
    // North of z = -428 street (facing -Z, yaw = Math.PI)
    [-408, -417, Math.PI], [-362, -417, Math.PI], [-298, -417, Math.PI], [-254, -417, Math.PI],
    // South of z = -372 street (facing +Z, yaw = 0)
    [-408, -383, 0], [-362, -383, 0], [-298, -383, 0], [-254, -383, 0],
    // North of z = -372 street (facing -Z, yaw = Math.PI)
    [-408, -360, Math.PI], [-362, -360, Math.PI], [-312, -360, Math.PI], [-294, -360, Math.PI], [-254, -360, Math.PI],
    // Along N-S streets (x = -385 and x = -275)
    [-398, -400, Math.PI * 0.5], [-372, -400, -Math.PI * 0.5],
    [-288, -400, Math.PI * 0.5], [-262, -400, -Math.PI * 0.5],
  ];
  for (let i = 0; i < houseSpecs.length; i++) {
    const [hxPos, hzPos, yaw] = houseSpecs[i];
    if (!isClearOfRoads(hxPos, hzPos, 5.5)) continue;
    const hw = 4.0 + (i % 3) * 0.55;
    // Mix of single-storey (1.7..1.9 m half-height) and two-storey cumba houses (2.65..2.95 m half-height)
    const hh = (i % 2 === 0) ? (2.65 + (i % 3) * 0.15) : (1.70 + (i % 2) * 0.20);
    const hd = 3.5 + ((i + 1) % 3) * 0.45;
    const hyBase = gridHeight(hxPos, hzPos);
    addBox(hxPos, hyBase + hh, hzPos, hw, hh, hd, yaw, 0, 0, 'beton', houseLooks[i % houseLooks.length]);
  }

  // Low stone garden walls along street edges (street stays >= 8.5 m clear between walls)
  const gardenWalls = [
    [-408, -433.2, 4.2, 0], [-362, -433.2, 4.2, 0], [-298, -433.2, 4.2, 0], [-254, -433.2, 4.2, 0],
    [-408, -422.8, 4.2, 0], [-362, -422.8, 4.2, 0], [-298, -422.8, 4.2, 0], [-254, -422.8, 4.2, 0],
    [-408, -377.2, 4.2, 0], [-362, -377.2, 4.2, 0], [-298, -377.2, 4.2, 0], [-254, -377.2, 4.2, 0],
    [-408, -366.8, 4.2, 0], [-362, -366.8, 4.2, 0], [-298, -366.8, 4.2, 0], [-254, -366.8, 4.2, 0],
    [-390.2, -400, 4.2, Math.PI * 0.5], [-269.8, -400, 4.2, Math.PI * 0.5],
  ];
  for (const [wx, wz, whx, wyaw] of gardenWalls) {
    if (!isClearOfRoads(wx, wz, 1.5)) continue;
    const wy = gridHeight(wx, wz);
    addBox(wx, wy + 0.48, wz, whx, 0.48, 0.24, wyaw, 0, 0, 'kaya', 'duvar-tas');
  }

  // Neutral village square fountain at (-330, -390) (10 m north of Köy spawn)
  const fy = gridHeight(-330, -390);
  addCyl(-330, fy + 0.35, -390, 2.1, 0.7, 'kaya', 'cesme-havuz');
  addCyl(-330, fy + 0.85, -390, 0.42, 1.7, 'kaya', 'cesme-sutun');

  // Village square benches (2) and big planter
  const sqB1 = gridHeight(-336, -390);
  addBox(-336, sqB1 + 0.42, -390, 0.9, 0.42, 0.28, Math.PI * 0.5, 0, 0, 'beton', 'meydan-bank');
  const sqB2 = gridHeight(-324, -390);
  addBox(-324, sqB2 + 0.42, -390, 0.9, 0.42, 0.28, -Math.PI * 0.5, 0, 0, 'beton', 'meydan-bank');
  const sqP = gridHeight(-330, -384.5);
  addCyl(-330, sqP + 0.36, -384.5, 1.2, 0.72, 'kaya', 'saksi-buyuk');

  // Wood piles beside houses
  const woodPileSpots = [
    [-400, -445, 0.1], [-354, -445, -0.2], [-306, -445, 0.0],
    [-400, -355, 0.2], [-262, -355, -0.1], [-372, -408, Math.PI * 0.5],
  ];
  for (const [ox, oz, oyaw] of woodPileSpots) {
    if (!isClearOfRoads(ox, oz, 1.5)) continue;
    const oy = gridHeight(ox, oz);
    addBox(ox, oy + 0.42, oz, 1.1, 0.42, 0.55, oyaw, 0, 0, 'toprak', 'odun');
  }

  // Power poles along village streets (outside 7 m street width)
  const powerPoleSpots = [
    [-415, -432.6], [-375, -432.6], [-340, -432.6], [-305, -432.6], [-265, -432.6],
    [-415, -367.4], [-375, -367.4], [-340, -367.4], [-305, -367.4], [-265, -367.4],
  ];
  for (const [px, pz] of powerPoleSpots) {
    if (!isClearOfRoads(px, pz, 1.2)) continue;
    const py = gridHeight(px, pz);
    addCyl(px, py + 3.1, pz, 0.14, 6.2, 'toprak', 'elektrik-diregi');
  }

  // Street lamps (thin cylinders in statics, h = 3.87 matching assets.model('lamba'))
  const lampSpots = [
    [-345, -415], [-315, -415], [-345, -385], [-315, -385],
    [-380, -423.5], [-280, -423.5], [-380, -376.5], [-280, -376.5],
  ];
  for (const [lx, lz] of lampSpots) {
    const ly = gridHeight(lx, lz);
    addCyl(lx, ly + 1.935, lz, 0.14, 3.87, 'beton', 'lamba');
  }

  // --- Roadside life along the ring road ---
  const ringHW = 4.5;
  for (let i = 0; i < ringPts.length; i += 6) {
    const p = ringPts[i];
    const { tx, tz, rx, rz } = roadFrameAt(ringPts, i, true);
    const side = (i / 6) % 2 === 0 ? 1 : -1;
    const px = p.x + rx * side * (ringHW + 1.45);
    const pz = p.z + rz * side * (ringHW + 1.45);
    if (!isClearOfRoads(px, pz, 1.1)) continue;
    const py = gridHeight(px, pz);
    const yaw = Math.atan2(tx, tz);
    statics.push({ kind: 'cyl', x: px, y: py + 0.48, z: pz, r: 0.08, h: 0.96, yaw, surface: 'beton', look: 'reflektor-direk' });
  }

  // Curve chevrons at sharp bends & triangle warning signs before junctions
  for (let i = 0; i < ringPts.length; i += 3) {
    const pPrev = ringPts[(i - 2 + ringPts.length) % ringPts.length];
    const pCurr = ringPts[i];
    const pNext = ringPts[(i + 2) % ringPts.length];
    const v1x = pCurr.x - pPrev.x;
    const v1z = pCurr.z - pPrev.z;
    const v2x = pNext.x - pCurr.x;
    const v2z = pNext.z - pCurr.z;
    const l1 = Math.hypot(v1x, v1z) || 1;
    const l2 = Math.hypot(v2x, v2z) || 1;
    const cross = (v1x * v2z - v1z * v2x) / (l1 * l2);
    if (Math.abs(cross) > 0.16 && i % 6 === 0) {
      // Outside of the bend
      const { tx, tz, rx, rz } = roadFrameAt(ringPts, i, true);
      const outSign = cross > 0 ? 1 : -1;
      const sx = pCurr.x + rx * outSign * (ringHW + 1.8);
      const sz = pCurr.z + rz * outSign * (ringHW + 1.8);
      if (isClearOfRoads(sx, sz, 1.3)) {
        const sy = gridHeight(sx, sz);
        const yaw = Math.atan2(-tx, -tz);
        statics.push({ kind: 'cyl', x: sx, y: sy + 1.1, z: sz, r: 0.08, h: 2.2, yaw, surface: 'beton', look: 'tabela-viraj' });
      }
    }
  }

  const warningIndices = [12, 34, 68, 102, 136, 170, 204, 238];
  for (const wi of warningIndices) {
    const idx = wi % ringPts.length;
    const p = ringPts[idx];
    const { tx, tz, rx, rz } = roadFrameAt(ringPts, idx, true);
    const sx = p.x + rx * (ringHW + 1.85);
    const sz = p.z + rz * (ringHW + 1.85);
    if (!isClearOfRoads(sx, sz, 1.3)) continue;
    const sy = gridHeight(sx, sz);
    const yaw = Math.atan2(-tx, -tz);
    statics.push({ kind: 'cyl', x: sx, y: sy + 1.1, z: sz, r: 0.08, h: 2.2, yaw, surface: 'beton', look: 'tabela-ucgen' });
  }

  // Hay bales in gentle fields (clusters of 2-3, clear of roads/spawns/test ground)
  const hayClusterCenters = [
    [-210, 280], [-140, 340], [-320, 180], [-250, -110],
    [120, -340], [-120, -340], [210, -120], [-410, 240],
  ];
  for (const [cx, cz] of hayClusterCenters) {
    const count = 2 + Math.floor(rng() * 2);
    for (let k = 0; k < count; k++) {
      const bx = cx + (rng() - 0.5) * 9;
      const bz = cz + (rng() - 0.5) * 9;
      if (!isClearOfRoads(bx, bz, 8)) continue;
      const by = gridHeight(bx, bz);
      addCyl(bx, by + 0.6, bz, 0.78, 1.2, 'cim', 'saman-balyasi');
    }
  }

  // Dry stone walls in fields near ring road
  const fieldWalls = [
    [-230, 148, 5.5, 0.15], [-217, 150, 5.5, 0.1],
    [95, -468, 6.0, 0.05], [108, -467, 5.5, -0.05],
    [-190, -468, 6.0, 0.0], [-468, -140, 5.5, Math.PI * 0.5],
    [-468, -127, 5.5, Math.PI * 0.5], [468, -80, 5.5, Math.PI * 0.5],
  ];
  for (const [fx, fz, fhx, fyaw] of fieldWalls) {
    if (!isClearOfRoads(fx, fz, 6.5)) continue;
    const fyW = gridHeight(fx, fz);
    addBox(fx, fyW + 0.55, fz, fhx, 0.55, 0.35, fyaw, 0, 0, 'kaya', 'duvar-tas');
  }

  // --- Off-road rocks (cylinders/boxes in physics, natural rock meshes visually) ---
  for (let i = 0; i < 16; i++) {
    const rx = 255 + rng() * 195;
    const rz = -480 + rng() * 125;
    if (!isClearOfRoads(rx, rz, 4.5)) continue;
    const ry = gridHeight(rx, rz);
    const rad = 1.0 + rng() * 1.4;
    if (i % 2 === 0) {
      addCyl(rx, ry + rad * 0.6, rz, rad, rad * 1.3, 'kaya', 'kaya');
    } else {
      addBox(rx, ry + rad * 0.55, rz, rad * 1.1, rad * 0.65, rad * 0.9, rng() * Math.PI, 0, 0, 'kaya', 'kaya');
    }
  }

  // 4. Props (max 60)
  const props = [];
  // Slalom cones along x = -28
  for (let i = 0; i < 7; i++) {
    props.push({ kind: 'koni', x: -28, z: -55 + i * 13, yaw: 0 });
  }
  // Extra cones near skid pad
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    props.push({ kind: 'koni', x: -70 + Math.cos(a) * 35, z: Math.sin(a) * 35, yaw: a });
  }
  // Barrels near offset wall
  for (let i = 0; i < 8; i++) {
    props.push({ kind: 'varil', x: 20 + (i % 4) * 1.8, z: 48 + Math.floor(i / 4) * 1.8, yaw: rng() * Math.PI });
  }
  // Tyres near skid pad edge
  for (let i = 0; i < 10; i++) {
    props.push({ kind: 'lastik', x: -35 + (i % 5) * 2.0, z: 40 + Math.floor(i / 5) * 2.0, yaw: rng() * Math.PI });
  }
  // Crates near test ground west
  for (let i = 0; i < 8; i++) {
    props.push({ kind: 'kasa', x: -105 + (i % 4) * 2.2, z: 25 + Math.floor(i / 4) * 2.5, yaw: rng() * 0.4 });
  }

  // 5. Spawns (at least 8, first is Test sahası, 5 m clear of statics, level ground)
  const mStartYaw = Math.atan2(mountainPts[2].x - mountainPts[0].x, mountainPts[2].z - mountainPts[0].z);
  const spawns = [
    { id: 'test', label: 'Test sahası', x: -25, z: -75, yaw: 0 },
    { id: 'carpisma', label: 'Çarpışma duvarı', x: 0, z: -46, yaw: 0 },
    { id: 'atlama', label: 'Atlama rampası', x: 66, z: -65, yaw: 0 },
    { id: 'pist', label: 'Uçuş pisti', x: -430, z: -220, yaw: Math.PI * 0.5 },
    { id: 'dag', label: 'Dağ yolu başlangıcı', x: mountainPts[1].x, z: mountainPts[1].z, yaw: mStartYaw },
    { id: 'zirve', label: 'Zirve uçurumu', x: 370, z: 402, yaw: 0 },
    { id: 'koy', label: 'Köy', x: -330, z: -400, yaw: 0 },
    { id: 'arazi', label: 'Arazi', x: 330, z: -485, yaw: 0 },
  ];

  return { heights, surfaces, statics, props, spawns, roads, route };
}
