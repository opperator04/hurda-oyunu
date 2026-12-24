// Procedural geometry builders for HURDA village, buildings, walls, poles, guard rails, and roads.
import * as THREE from 'three';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function createBucket() {
  return { pos: [], norm: [], uv: [], col: [], idx: [] };
}

export function makeBufferGeo(b, withColor = true) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  if (withColor && b.col && b.col.length === b.pos.length) {
    geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  }
  geo.setIndex(b.idx);
  return geo;
}

/**
 * Compute vertex-colour AO + dirt streak multiplier.
 * localY: height above local ground/base; wallH: height of eave/cap above base (0 if none).
 */
export function computeAO(localY, wallH, wx, wz, r = 1, g = 1, b = 1) {
  const tg = clamp(localY / 0.75, 0, 1);
  const gAO = 0.56 + 0.44 * (tg * tg * (3 - 2 * tg));
  let eAO = 1.0;
  if (wallH > 0.2) {
    const te = clamp((wallH - localY) / 0.55, 0, 1);
    eAO = 1.0 - 0.30 * (1 - te) * (1 - te);
  }
  let dirt = 1.0;
  if (localY < 0.55) {
    const td = 1.0 - localY / 0.55;
    const wave = 0.5 + 0.5 * Math.sin(wx * 4.3 + wz * 5.7) * Math.cos(wx * 9.1 - wz * 3.4);
    dirt = 1.0 - td * (0.12 + 0.18 * wave);
  }
  const ao = gAO * eAO * dirt;
  return [r * ao, g * ao, b * ao];
}

// Emit a quad (v0,v1,v2,v3 in CCW order) with exact 1:1 metre UVs in the face plane.
function pushQuad(bucket, p0, p1, p2, p3, n, c0, c1, c2, c3, uvOrigin = p0) {
  const nx = n[0], ny = n[1], nz = n[2];
  let tx, ty, tz, bx, by, bz;
  if (Math.abs(ny) > 0.7) {
    // Tangent along X, bitangent in XZ plane
    tx = 1; ty = 0; tz = 0;
    // B = N x T
    bx = ny * tz - nz * ty;
    by = nz * tx - nx * tz;
    bz = nx * ty - ny * tx;
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl; by /= bl; bz /= bl;
    // Re-orthogonalize T = B x N
    tx = by * nz - bz * ny;
    ty = bz * nx - bx * nz;
    tz = bx * ny - by * nx;
  } else {
    // Horizontal tangent: cross((0,1,0), N) = (nz, 0, -nx)
    const tl = Math.hypot(nz, nx) || 1;
    tx = nz / tl; ty = 0; tz = -nx / tl;
    // B = N x T
    bx = ny * tz - nz * ty;
    by = nz * tx - nx * tz;
    bz = nx * ty - ny * tx;
  }

  const base = bucket.pos.length / 3;
  const pts = [p0, p1, p2, p3];
  const cols = [c0, c1, c2, c3];
  for (let i = 0; i < 4; i++) {
    const p = pts[i];
    const c = cols[i];
    bucket.pos.push(p[0], p[1], p[2]);
    bucket.norm.push(nx, ny, nz);
    const dx = p[0] - uvOrigin[0];
    const dy = p[1] - uvOrigin[1];
    const dz = p[2] - uvOrigin[2];
    bucket.uv.push(dx * tx + dy * ty + dz * tz, dx * bx + dy * by + dz * bz);
    bucket.col.push(c[0], c[1], c[2]);
  }
  bucket.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function pushTri(bucket, p0, p1, p2, n, c0, c1, c2, uvOrigin = p0) {
  const nx = n[0], ny = n[1], nz = n[2];
  let tx, ty, tz, bx, by, bz;
  if (Math.abs(ny) > 0.7) {
    tx = 1; ty = 0; tz = 0;
    bx = ny * tz - nz * ty;
    by = nz * tx - nx * tz;
    bz = nx * ty - ny * tx;
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl; by /= bl; bz /= bl;
    tx = by * nz - bz * ny;
    ty = bz * nx - bx * nz;
    tz = bx * ny - by * nx;
  } else {
    const tl = Math.hypot(nz, nx) || 1;
    tx = nz / tl; ty = 0; tz = -nx / tl;
    bx = ny * tz - nz * ty;
    by = nz * tx - nx * tz;
    bz = nx * ty - ny * tx;
  }

  const base = bucket.pos.length / 3;
  const pts = [p0, p1, p2];
  const cols = [c0, c1, c2];
  for (let i = 0; i < 3; i++) {
    const p = pts[i];
    const c = cols[i];
    bucket.pos.push(p[0], p[1], p[2]);
    bucket.norm.push(nx, ny, nz);
    const dx = p[0] - uvOrigin[0];
    const dy = p[1] - uvOrigin[1];
    const dz = p[2] - uvOrigin[2];
    bucket.uv.push(dx * tx + dy * ty + dz * tz, dx * bx + dy * by + dz * bz);
    bucket.col.push(c[0], c[1], c[2]);
  }
  bucket.idx.push(base, base + 1, base + 2);
}

const _rotMat = new THREE.Matrix4();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

function transformPoint(lx, ly, lz, cx, cy, cz, m) {
  if (!m) return [cx + lx, cy + ly, cz + lz];
  const e = m.elements;
  return [
    cx + e[0] * lx + e[4] * ly + e[8] * lz,
    cy + e[1] * lx + e[5] * ly + e[9] * lz,
    cz + e[2] * lx + e[6] * ly + e[10] * lz,
  ];
}

function transformNormal(nx, ny, nz, m) {
  if (!m) return [nx, ny, nz];
  const e = m.elements;
  const rx = e[0] * nx + e[4] * ny + e[8] * nz;
  const ry = e[1] * nx + e[5] * ny + e[9] * nz;
  const rz = e[2] * nx + e[6] * ny + e[10] * nz;
  const l = Math.hypot(rx, ry, rz) || 1;
  return [rx / l, ry / l, rz / l];
}

/**
 * Push a chamfered box with exact 1:1 metre UVs on every face/bevel and vertex-colour AO.
 */
export function pushChamferBox(
  bucket, cx, cy, cz, sx, sy, sz,
  yaw = 0, pitch = 0, roll = 0,
  chamfer = 0.015,
  tint = [1, 1, 1],
  baseWorldY = null,
  eaveTopWorldY = null
) {
  let m = null;
  if (yaw || pitch || roll) {
    _euler.set(pitch, yaw, roll, 'YXZ');
    _rotMat.makeRotationFromEuler(_euler);
    m = _rotMat;
  }

  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const c = Math.min(chamfer, hx * 0.25, hy * 0.25, hz * 0.25);

  const colAt = (wp) => {
    const ly = baseWorldY !== null ? wp[1] - baseWorldY : wp[1] - (cy - hy);
    const wh = eaveTopWorldY !== null ? eaveTopWorldY - baseWorldY : 0;
    return computeAO(ly, wh, wp[0], wp[2], tint[0], tint[1], tint[2]);
  };

  const emitQ = (l0, l1, l2, l3, ln) => {
    const p0 = transformPoint(l0[0], l0[1], l0[2], cx, cy, cz, m);
    const p1 = transformPoint(l1[0], l1[1], l1[2], cx, cy, cz, m);
    const p2 = transformPoint(l2[0], l2[1], l2[2], cx, cy, cz, m);
    const p3 = transformPoint(l3[0], l3[1], l3[2], cx, cy, cz, m);
    const n = transformNormal(ln[0], ln[1], ln[2], m);
    pushQuad(bucket, p0, p1, p2, p3, n, colAt(p0), colAt(p1), colAt(p2), colAt(p3), [cx, cy, cz]);
  };

  if (c <= 0.002) {
    // Plain 6-face box
    emitQ([-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [0, 0, 1]);
    emitQ([hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [0, 0, -1]);
    emitQ([hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [1, 0, 0]);
    emitQ([-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-1, 0, 0]);
    emitQ([-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz], [0, 1, 0]);
    emitQ([-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz], [0, -1, 0]);
    return;
  }

  const ix = hx - c;
  const iy = hy - c;
  const iz = hz - c;

  // 6 main inset faces
  emitQ([-ix, -iy, hz], [ix, -iy, hz], [ix, iy, hz], [-ix, iy, hz], [0, 0, 1]);
  emitQ([ix, -iy, -hz], [-ix, -iy, -hz], [-ix, iy, -hz], [ix, iy, -hz], [0, 0, -1]);
  emitQ([hx, -iy, iz], [hx, -iy, -iz], [hx, iy, -iz], [hx, iy, iz], [1, 0, 0]);
  emitQ([-hx, -iy, -iz], [-hx, -iy, iz], [-hx, iy, iz], [-hx, iy, -iz], [-1, 0, 0]);
  emitQ([-ix, hy, iz], [ix, hy, iz], [ix, hy, -iz], [-ix, hy, -iz], [0, 1, 0]);
  emitQ([-ix, -hy, -iz], [ix, -hy, -iz], [ix, -hy, iz], [-ix, -hy, iz], [0, -1, 0]);

  const s2 = Math.SQRT1_2;
  // 4 vertical edge bevels
  emitQ([ix, -iy, hz], [hx, -iy, iz], [hx, iy, iz], [ix, iy, hz], [s2, 0, s2]);
  emitQ([hx, -iy, -iz], [ix, -iy, -hz], [ix, iy, -hz], [hx, iy, -iz], [s2, 0, -s2]);
  emitQ([-ix, -iy, -hz], [-hx, -iy, -iz], [-hx, iy, -iz], [-ix, iy, -hz], [-s2, 0, -s2]);
  emitQ([-hx, -iy, iz], [-ix, -iy, hz], [-ix, iy, hz], [-hx, iy, iz], [-s2, 0, s2]);

  // 4 top edge bevels
  emitQ([-ix, iy, hz], [ix, iy, hz], [ix, hy, iz], [-ix, hy, iz], [0, s2, s2]);
  emitQ([ix, iy, -hz], [-ix, iy, -hz], [-ix, hy, -iz], [ix, hy, -iz], [0, s2, -s2]);
  emitQ([hx, iy, iz], [hx, iy, -iz], [ix, hy, -iz], [ix, hy, iz], [s2, s2, 0]);
  emitQ([-hx, iy, -iz], [-hx, iy, iz], [-ix, hy, iz], [-ix, hy, -iz], [-s2, s2, 0]);

  // 4 bottom edge bevels
  emitQ([ix, -iy, hz], [-ix, -iy, hz], [-ix, -hy, iz], [ix, -hy, iz], [0, -s2, s2]);
  emitQ([-ix, -iy, -hz], [ix, -iy, -hz], [ix, -hy, -iz], [-ix, -hy, -iz], [0, -s2, -s2]);
  emitQ([hx, -iy, -iz], [hx, -iy, iz], [ix, -hy, iz], [ix, -hy, -iz], [s2, -s2, 0]);
  emitQ([-hx, -iy, iz], [-hx, -iy, -iz], [-ix, -hy, -iz], [-ix, -hy, iz], [-s2, -s2, 0]);

  // 8 corner triangles
  const s3 = 1 / Math.sqrt(3);
  const emitT = (l0, l1, l2, ln) => {
    const p0 = transformPoint(l0[0], l0[1], l0[2], cx, cy, cz, m);
    const p1 = transformPoint(l1[0], l1[1], l1[2], cx, cy, cz, m);
    const p2 = transformPoint(l2[0], l2[1], l2[2], cx, cy, cz, m);
    const n = transformNormal(ln[0], ln[1], ln[2], m);
    pushTri(bucket, p0, p1, p2, n, colAt(p0), colAt(p1), colAt(p2), [cx, cy, cz]);
  };
  emitT([ix, iy, hz], [hx, iy, iz], [ix, hy, iz], [s3, s3, s3]);
  emitT([hx, iy, -iz], [ix, iy, -hz], [ix, hy, -iz], [s3, s3, -s3]);
  emitT([-ix, iy, -hz], [-hx, iy, -iz], [-ix, hy, -iz], [-s3, s3, -s3]);
  emitT([-hx, iy, iz], [-ix, iy, hz], [-ix, hy, iz], [-s3, s3, s3]);

  emitT([hx, -iy, iz], [ix, -iy, hz], [ix, -hy, iz], [s3, -s3, s3]);
  emitT([ix, -iy, -hz], [hx, -iy, -iz], [ix, -hy, -iz], [s3, -s3, -s3]);
  emitT([-hx, -iy, -iz], [-ix, -iy, -hz], [-ix, -hy, -iz], [-s3, -s3, -s3]);
  emitT([-ix, -iy, hz], [-hx, -iy, iz], [-ix, -hy, iz], [-s3, -s3, s3]);
}

// Push a tapered cylinder / frustum (e.g. flower pots, fountain basin/column, insulators, poles)
function pushCylinder(bucket, cx, cy, cz, rTop, rBot, h, segs = 10, tint = [1, 1, 1], baseWorldY = null) {
  const hy = h * 0.5;
  const cTop = (wx, wy, wz) => {
    const ly = baseWorldY !== null ? wy - baseWorldY : wy - (cy - hy);
    return computeAO(ly, 0, wx, wz, tint[0], tint[1], tint[2]);
  };
  const step = (Math.PI * 2) / segs;
  const slope = (rBot - rTop) / (h || 1);
  const ny = slope / Math.hypot(1, slope);
  const nr = 1 / Math.hypot(1, slope);

  for (let i = 0; i < segs; i++) {
    const a0 = i * step;
    const a1 = (i + 1) * step;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const p0 = [cx + c0 * rBot, cy - hy, cz + s0 * rBot];
    const p1 = [cx + c1 * rBot, cy - hy, cz + s1 * rBot];
    const p2 = [cx + c1 * rTop, cy + hy, cz + s1 * rTop];
    const p3 = [cx + c0 * rTop, cy + hy, cz + s0 * rTop];
    const am = (a0 + a1) * 0.5;
    const n = [Math.cos(am) * nr, ny, Math.sin(am) * nr];
    pushQuad(bucket, p0, p1, p2, p3, n, cTop(...p0), cTop(...p1), cTop(...p2), cTop(...p3), [cx, cy, cz]);

    // Top cap
    const pTopC = [cx, cy + hy, cz];
    pushTri(bucket, pTopC, p3, p2, [0, 1, 0], cTop(...pTopC), cTop(...p3), cTop(...p2), [cx, cy, cz]);
  }
}

// House wall tint palettes
const WALL_TINTS = {
  sivaBeyaz: [
    [0.96, 0.94, 0.90],
    [0.92, 0.91, 0.88],
    [0.97, 0.93, 0.85],
    [0.86, 0.90, 0.92],
  ],
  sivaSari: [
    [0.96, 0.88, 0.72],
    [0.94, 0.86, 0.76],
    [0.95, 0.83, 0.68],
  ],
  sivaEski: [
    [0.92, 0.89, 0.84],
    [0.93, 0.86, 0.80],
    [0.88, 0.88, 0.85],
  ],
  tasDuvar: [
    [0.96, 0.94, 0.91],
    [0.91, 0.89, 0.85],
  ],
};

const SHUTTER_TINTS = [
  [0.32, 0.44, 0.36], // sage green
  [0.30, 0.39, 0.46], // slate blue
  [0.45, 0.34, 0.25], // weathered brown
  [0.36, 0.42, 0.38], // muted teal
];

/**
 * Build a wall face with genuine 14 cm deep recessed openings (windows & doors),
 * exact metre UVs, and vertex-colour AO.
 */
function pushWallFaceWithOpenings(
  wallBucket, glassBucket, woodBucket, shutterBucket, stoneBucket, metalBucket,
  h, faceDef, wallW, yBot, yTop, halfDepth, tint, baseY, eaveY, shutterTint, houseIdx
) {
  const { lx0, lz0, dirX, dirZ, tanX, tanZ, yawFace } = faceDef;
  const openings = faceDef.openings || [];
  const wallH = yTop - yBot;
  const recess = 0.14;

  const cos = Math.cos(h.yaw);
  const sin = Math.sin(h.yaw);
  const toWorld = (u, y, dOff) => {
    const lx = lx0 + tanX * u + dirX * dOff;
    const lz = lz0 + tanZ * u + dirZ * dOff;
    return [
      h.x + lx * cos + lz * sin,
      baseY + y,
      h.z - lx * sin + lz * cos,
    ];
  };
  const nWorld = [
    dirX * cos + dirZ * sin,
    0,
    -dirX * sin + dirZ * cos,
  ];
  const nLeft = [-tanX * cos - tanZ * sin, 0, tanX * sin - tanZ * cos];
  const nRight = [tanX * cos + tanZ * sin, 0, -tanX * sin + tanZ * cos];

  const xsSet = new Set([-wallW * 0.5, wallW * 0.5]);
  const ysSet = new Set([yBot, yTop]);
  for (const op of openings) {
    xsSet.add(op.u0);
    xsSet.add(op.u1);
    ysSet.add(op.y0);
    ysSet.add(op.y1);
  }
  const xs = Array.from(xsSet).sort((a, b) => a - b);
  const ys = Array.from(ysSet).sort((a, b) => a - b);

  const wCol = (wp) => computeAO(wp[1] - baseY, eaveY - baseY, wp[0], wp[2], tint[0], tint[1], tint[2]);
  const rCol = (wp) => computeAO(wp[1] - baseY, eaveY - baseY, wp[0], wp[2], tint[0] * 0.62, tint[1] * 0.62, tint[2] * 0.62);

  for (let i = 0; i < xs.length - 1; i++) {
    const u0 = xs[i], u1 = xs[i + 1];
    if (u1 - u0 < 0.005) continue;
    for (let j = 0; j < ys.length - 1; j++) {
      const y0 = ys[j], y1 = ys[j + 1];
      if (y1 - y0 < 0.005) continue;
      const uc = (u0 + u1) * 0.5;
      const yc = (y0 + y1) * 0.5;
      const op = openings.find((o) => uc > o.u0 && uc < o.u1 && yc > o.y0 && yc < o.y1);
      if (!op) {
        const p0 = toWorld(u0, y0, halfDepth);
        const p1 = toWorld(u1, y0, halfDepth);
        const p2 = toWorld(u1, y1, halfDepth);
        const p3 = toWorld(u0, y1, halfDepth);
        pushQuad(wallBucket, p0, p1, p2, p3, nWorld, wCol(p0), wCol(p1), wCol(p2), wCol(p3), [h.x, baseY, h.z]);
      }
    }
  }

  // Emit recesses + window/door details for each opening
  for (let oi = 0; oi < openings.length; oi++) {
    const op = openings[oi];
    const u0 = op.u0, u1 = op.u1, y0 = op.y0, y1 = op.y1;
    const ow = u1 - u0;
    const oh = y1 - y0;
    const um = (u0 + u1) * 0.5;
    const ym = (y0 + y1) * 0.5;

    // 4 reveal quads (14 cm deep)
    // Left jamb
    {
      const p0 = toWorld(u0, y0, halfDepth - recess);
      const p1 = toWorld(u0, y0, halfDepth);
      const p2 = toWorld(u0, y1, halfDepth);
      const p3 = toWorld(u0, y1, halfDepth - recess);
      pushQuad(wallBucket, p0, p1, p2, p3, nRight, rCol(p0), wCol(p1), wCol(p2), rCol(p3), [h.x, baseY, h.z]);
    }
    // Right jamb
    {
      const p0 = toWorld(u1, y0, halfDepth);
      const p1 = toWorld(u1, y0, halfDepth - recess);
      const p2 = toWorld(u1, y1, halfDepth - recess);
      const p3 = toWorld(u1, y1, halfDepth);
      pushQuad(wallBucket, p0, p1, p2, p3, nLeft, wCol(p0), rCol(p1), rCol(p2), wCol(p3), [h.x, baseY, h.z]);
    }
    // Head (lintel)
    {
      const p0 = toWorld(u0, y1, halfDepth - recess);
      const p1 = toWorld(u0, y1, halfDepth);
      const p2 = toWorld(u1, y1, halfDepth);
      const p3 = toWorld(u1, y1, halfDepth - recess);
      pushQuad(wallBucket, p0, p1, p2, p3, [0, -1, 0], rCol(p0), wCol(p1), wCol(p2), rCol(p3), [h.x, baseY, h.z]);
    }
    // Sill reveal
    {
      const p0 = toWorld(u0, y0, halfDepth);
      const p1 = toWorld(u0, y0, halfDepth - recess);
      const p2 = toWorld(u1, y0, halfDepth - recess);
      const p3 = toWorld(u1, y0, halfDepth);
      pushQuad(wallBucket, p0, p1, p2, p3, [0, 1, 0], wCol(p0), rCol(p1), rCol(p2), wCol(p3), [h.x, baseY, h.z]);
    }

    const totalYaw = h.yaw + yawFace;
    const wPos = (u, y, dOff) => toWorld(u, y, dOff);

    if (op.type === 'win') {
      // Recessed glass plane
      const g0 = toWorld(u0 + 0.04, y0 + 0.04, halfDepth - recess + 0.015);
      const g1 = toWorld(u1 - 0.04, y0 + 0.04, halfDepth - recess + 0.015);
      const g2 = toWorld(u1 - 0.04, y1 - 0.04, halfDepth - recess + 0.015);
      const g3 = toWorld(u0 + 0.04, y1 - 0.04, halfDepth - recess + 0.015);
      pushQuad(glassBucket, g0, g1, g2, g3, nWorld, [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], g0);

      // Window frame + muntins (in recess)
      const fDepth = 0.05;
      const fD = halfDepth - recess + 0.035;
      const woodTint = [0.62, 0.48, 0.36];
      const [fx, fy, fz] = wPos(um, ym, fD);
      // Top/bottom/left/right frame bars
      pushChamferBox(woodBucket, ...wPos(um, y1 - 0.025, fD), ow, 0.05, fDepth, totalYaw, 0, 0, 0.008, woodTint, baseY, eaveY);
      pushChamferBox(woodBucket, ...wPos(um, y0 + 0.025, fD), ow, 0.05, fDepth, totalYaw, 0, 0, 0.008, woodTint, baseY, eaveY);
      pushChamferBox(woodBucket, ...wPos(u0 + 0.025, ym, fD), 0.05, oh, fDepth, totalYaw, 0, 0, 0.008, woodTint, baseY, eaveY);
      pushChamferBox(woodBucket, ...wPos(u1 - 0.025, ym, fD), 0.05, oh, fDepth, totalYaw, 0, 0, 0.008, woodTint, baseY, eaveY);
      // Vertical & horizontal muntins
      pushChamferBox(woodBucket, fx, fy, fz, 0.03, oh - 0.08, 0.03, totalYaw, 0, 0, 0.005, woodTint, baseY, eaveY);
      pushChamferBox(woodBucket, ...wPos(um, ym + oh * 0.12, fD), ow - 0.08, 0.03, 0.03, totalYaw, 0, 0, 0.005, woodTint, baseY, eaveY);

      // Protruding stone sill
      pushChamferBox(stoneBucket, ...wPos(um, y0 - 0.035, halfDepth + 0.02), ow + 0.14, 0.07, 0.16, totalYaw, 0, 0, 0.012, [0.92, 0.90, 0.86], baseY, eaveY);

      // Shutters (some closed, most open)
      const closed = (houseIdx + oi) % 5 === 0;
      const shW = ow * 0.48;
      const shH = oh - 0.04;
      if (closed) {
        pushChamferBox(shutterBucket, ...wPos(um - shW * 0.51, ym, halfDepth - 0.02), shW, shH, 0.035, totalYaw, 0, 0, 0.006, shutterTint, baseY, eaveY);
        pushChamferBox(shutterBucket, ...wPos(um + shW * 0.51, ym, halfDepth - 0.02), shW, shH, 0.035, totalYaw, 0, 0, 0.006, shutterTint, baseY, eaveY);
      } else {
        pushChamferBox(shutterBucket, ...wPos(u0 - shW * 0.5 - 0.03, ym, halfDepth + 0.025), shW, shH, 0.035, totalYaw, 0, 0, 0.006, shutterTint, baseY, eaveY);
        pushChamferBox(shutterBucket, ...wPos(u1 + shW * 0.5 + 0.03, ym, halfDepth + 0.025), shW, shH, 0.035, totalYaw, 0, 0, 0.006, shutterTint, baseY, eaveY);
      }
    } else if (op.type === 'door') {
      const dD = halfDepth - recess + 0.04;
      const doorTint = [0.58, 0.42, 0.30];
      const frameTint = [0.45, 0.33, 0.24];
      // Door leaf
      pushChamferBox(woodBucket, ...wPos(um, ym, dD), ow - 0.08, oh - 0.04, 0.05, totalYaw, 0, 0, 0.008, doorTint, baseY, eaveY);
      // Raised door panels (4 panels)
      const pw = (ow - 0.24) * 0.44;
      const phTop = (oh - 0.32) * 0.48;
      const phBot = (oh - 0.32) * 0.36;
      for (const sx of [-1, 1]) {
        pushChamferBox(woodBucket, ...wPos(um + sx * (pw * 0.62), y0 + 0.46, dD + 0.025), pw, phBot, 0.02, totalYaw, 0, 0, 0.005, frameTint, baseY, eaveY);
        pushChamferBox(woodBucket, ...wPos(um + sx * (pw * 0.62), y0 + 1.38, dD + 0.025), pw, phTop, 0.02, totalYaw, 0, 0, 0.005, frameTint, baseY, eaveY);
      }
      // Door frame
      pushChamferBox(woodBucket, ...wPos(u0 + 0.03, ym, dD + 0.02), 0.06, oh, 0.07, totalYaw, 0, 0, 0.008, frameTint, baseY, eaveY);
      pushChamferBox(woodBucket, ...wPos(u1 - 0.03, ym, dD + 0.02), 0.06, oh, 0.07, totalYaw, 0, 0, 0.008, frameTint, baseY, eaveY);
      pushChamferBox(woodBucket, ...wPos(um, y1 - 0.03, dD + 0.02), ow, 0.06, 0.07, totalYaw, 0, 0, 0.008, frameTint, baseY, eaveY);
      // Metal door handle
      pushChamferBox(metalBucket, ...wPos(u1 - 0.16, y0 + 1.0, dD + 0.04), 0.03, 0.12, 0.04, totalYaw, 0, 0, 0.004, [0.8, 0.72, 0.45], baseY, eaveY);
    }
  }
}

/**
 * Build merged meshes for all village houses (single-storey & two-storey cumba variants).
 */
export function buildHousesGroup(houses, assets) {
  const group = new THREE.Group();
  const buckets = {
    sivaBeyaz: createBucket(),
    sivaSari: createBucket(),
    sivaEski: createBucket(),
    tasDuvar: createBucket(),
    kiremit: createBucket(),
    ahsap: createBucket(),
    panjur: createBucket(),
    tugla: createBucket(),
    cam: createBucket(),
    metal: createBucket(),
    bitki: createBucket(),
  };

  for (let hi = 0; hi < houses.length; hi++) {
    const h = houses[hi];
    const w = h.hx * 2;
    const height = h.hy * 2;
    const d = h.hz * 2;
    const baseY = h.y - h.hy;

    const isTwoStorey = h.hy >= 2.3;
    const isFullStone = h.look === 'ev-tas';
    const upperKey =
      h.look === 'ev-sivaSari' ? 'sivaSari'
        : h.look === 'ev-sivaMavi' ? 'sivaEski'
          : isFullStone ? 'tasDuvar'
            : 'sivaBeyaz';

    const tints = WALL_TINTS[upperKey] || WALL_TINTS.sivaBeyaz;
    const upperTint = tints[hi % tints.length];
    const stoneTint = WALL_TINTS.tasDuvar[hi % WALL_TINTS.tasDuvar.length];
    const shutterTint = SHUTTER_TINTS[hi % SHUTTER_TINTS.length];
    const cos = Math.cos(h.yaw);
    const sin = Math.sin(h.yaw);

    const addBox = (key, lx, ly, lz, sx, sy, sz, pitch = 0, roll = 0, yawOff = 0, tint = [1, 1, 1], chamfer = 0.015) => {
      const wx = h.x + lx * cos + lz * sin;
      const wz = h.z - lx * sin + lz * cos;
      pushChamferBox(buckets[key], wx, baseY + ly, wz, sx, sy, sz, h.yaw + yawOff, pitch, roll, chamfer, tint, baseY, baseY + height);
    };

    const gfHeight = isTwoStorey ? 2.65 : height;
    const gfKey = isFullStone ? 'tasDuvar' : (isTwoStorey && hi % 2 === 0 ? 'tasDuvar' : upperKey);
    const gfTint = gfKey === 'tasDuvar' ? stoneTint : upperTint;

    // Plinth (for plaster ground floors)
    if (gfKey !== 'tasDuvar') {
      addBox('tasDuvar', 0, 0.30, 0, w + 0.10, 0.60, d + 0.10, 0, 0, 0, stoneTint, 0.015);
    }

    // Ground floor walls with recessed windows & door
    const gfWinY0 = 1.15;
    const gfWinY1 = 2.25;
    const doorX = w * 0.22;
    const gfFaces = [
      {
        lx0: 0, lz0: 0, dirX: 0, dirZ: 1, tanX: 1, tanZ: 0, yawFace: 0,
        openings: [
          { type: 'win', u0: -w * 0.30 - 0.55, u1: -w * 0.30 + 0.55, y0: gfWinY0, y1: gfWinY1 },
          { type: 'door', u0: doorX - 0.52, u1: doorX + 0.52, y0: 0.35, y1: 2.38 },
        ],
      },
      {
        lx0: 0, lz0: 0, dirX: 0, dirZ: -1, tanX: -1, tanZ: 0, yawFace: Math.PI,
        openings: [
          { type: 'win', u0: -w * 0.25 - 0.52, u1: -w * 0.25 + 0.52, y0: gfWinY0, y1: gfWinY1 },
          { type: 'win', u0: w * 0.25 - 0.52, u1: w * 0.25 + 0.52, y0: gfWinY0, y1: gfWinY1 },
        ],
      },
      {
        lx0: 0, lz0: 0, dirX: 1, dirZ: 0, tanX: 0, tanZ: -1, yawFace: Math.PI * 0.5,
        openings: [
          { type: 'win', u0: -0.52, u1: 0.52, y0: gfWinY0, y1: gfWinY1 },
        ],
      },
      {
        lx0: 0, lz0: 0, dirX: -1, dirZ: 0, tanX: 0, tanZ: 1, yawFace: -Math.PI * 0.5,
        openings: [
          { type: 'win', u0: -0.52, u1: 0.52, y0: gfWinY0, y1: gfWinY1 },
        ],
      },
    ];

    for (let fi = 0; fi < 4; fi++) {
      const f = gfFaces[fi];
      const fw = fi < 2 ? w : d;
      const fd = fi < 2 ? d * 0.5 : w * 0.5;
      pushWallFaceWithOpenings(
        buckets[gfKey], buckets.cam, buckets.ahsap, buckets.panjur, buckets.tasDuvar, buckets.metal,
        h, f, fw, 0, gfHeight, fd, gfTint, baseY, baseY + height, shutterTint, hi
      );
    }

    // Upper floor (with cumba overhang on two-storey houses)
    const upperW = isTwoStorey ? w + 0.16 : w;
    const upperD = isTwoStorey ? d + 0.50 : d; // overhang 0.42 m on front +Z, 0.08 m back
    const upperZOff = isTwoStorey ? 0.17 : 0;

    if (isTwoStorey) {
      const ufY0 = gfHeight;
      const ufY1 = height;
      const ufWinY0 = ufY0 + 0.72;
      const ufWinY1 = ufY0 + 1.88;
      const ufFaces = [
        {
          lx0: 0, lz0: upperZOff, dirX: 0, dirZ: 1, tanX: 1, tanZ: 0, yawFace: 0,
          openings: [
            { type: 'win', u0: -upperW * 0.28 - 0.54, u1: -upperW * 0.28 + 0.54, y0: ufWinY0, y1: ufWinY1 },
            { type: 'win', u0: upperW * 0.28 - 0.54, u1: upperW * 0.28 + 0.54, y0: ufWinY0, y1: ufWinY1 },
          ],
        },
        {
          lx0: 0, lz0: upperZOff, dirX: 0, dirZ: -1, tanX: -1, tanZ: 0, yawFace: Math.PI,
          openings: [
            { type: 'win', u0: -0.52, u1: 0.52, y0: ufWinY0, y1: ufWinY1 },
          ],
        },
        {
          lx0: 0, lz0: upperZOff, dirX: 1, dirZ: 0, tanX: 0, tanZ: -1, yawFace: Math.PI * 0.5,
          openings: [
            { type: 'win', u0: -0.50, u1: 0.50, y0: ufWinY0, y1: ufWinY1 },
          ],
        },
        {
          lx0: 0, lz0: upperZOff, dirX: -1, dirZ: 0, tanX: 0, tanZ: 1, yawFace: -Math.PI * 0.5,
          openings: [
            { type: 'win', u0: -0.50, u1: 0.50, y0: ufWinY0, y1: ufWinY1 },
          ],
        },
      ];
      for (let fi = 0; fi < 4; fi++) {
        const f = ufFaces[fi];
        const fw = fi < 2 ? upperW : upperD;
        const fd = fi < 2 ? upperD * 0.5 : upperW * 0.5;
        pushWallFaceWithOpenings(
          buckets[upperKey], buckets.cam, buckets.ahsap, buckets.panjur, buckets.tasDuvar, buckets.metal,
          h, f, fw, ufY0, ufY1, fd, upperTint, baseY, baseY + height, shutterTint, hi + 7
        );
      }

      // Cumba floor soffit + wooden belt + angled brackets under the overhang
      addBox('ahsap', 0, ufY0 - 0.04, upperZOff, upperW + 0.06, 0.08, upperD + 0.06, 0, 0, 0, [0.55, 0.40, 0.28], 0.01);
      const bracketCount = 4;
      for (let bi = 0; bi < bracketCount; bi++) {
        const bx = -upperW * 0.38 + (upperW * 0.76) * (bi / (bracketCount - 1));
        addBox('ahsap', bx, ufY0 - 0.28, d * 0.5 + 0.16, 0.11, 0.55, 0.11, -0.62, 0, 0, [0.52, 0.38, 0.26], 0.01);
      }
    }

    // Gable triangles under pitched roof (east & west ends)
    const roofSlope = 0.40;
    const roofRise = Math.tan(roofSlope) * (upperD * 0.5);
    const roofPeakY = height + roofRise;
    for (const sxSign of [-1, 1]) {
      const gx = sxSign * (upperW * 0.5);
      const p0 = [h.x + gx * cos + (upperZOff - upperD * 0.5) * sin, baseY + height, h.z - gx * sin + (upperZOff - upperD * 0.5) * cos];
      const p1 = [h.x + gx * cos + (upperZOff + upperD * 0.5) * sin, baseY + height, h.z - gx * sin + (upperZOff + upperD * 0.5) * cos];
      const p2 = [h.x + gx * cos + upperZOff * sin, baseY + roofPeakY, h.z - gx * sin + upperZOff * cos];
      const gn = [sxSign * cos, 0, -sxSign * sin];
      const cG = computeAO(height, height, p0[0], p0[2], ...upperTint);
      if (sxSign > 0) pushTri(buckets[upperKey], p1, p0, p2, gn, cG, cG, cG, [h.x, baseY, h.z]);
      else pushTri(buckets[upperKey], p0, p1, p2, gn, cG, cG, cG, [h.x, baseY, h.z]);
    }

    // Pitched tiled roof with 50 cm eaves
    const eaveOver = 0.50;
    const halfSpan = (upperD * 0.5 + eaveOver) / Math.cos(roofSlope);
    const roofMidY = height + (roofPeakY - height) * 0.5 + 0.06;
    const roofOffZ = (upperD * 0.5 + eaveOver) * 0.5 - Math.tan(roofSlope) * 0.02;
    addBox('kiremit', 0, roofMidY, upperZOff - roofOffZ, upperW + eaveOver * 2, 0.14, halfSpan, -roofSlope, 0, 0, [0.95, 0.92, 0.90], 0.015);
    addBox('kiremit', 0, roofMidY, upperZOff + roofOffZ, upperW + eaveOver * 2, 0.14, halfSpan, roofSlope, 0, 0, [0.95, 0.92, 0.90], 0.015);

    // Ridge tiles along the peak
    addBox('kiremit', 0, roofPeakY + 0.09, upperZOff, upperW + eaveOver * 2 + 0.04, 0.12, 0.24, 0, 0, 0, [0.85, 0.78, 0.74], 0.02);

    // Exposed wooden rafters under the eaves
    const rafterCount = Math.max(6, Math.floor((upperW + eaveOver * 1.6) / 0.65));
    for (let ri = 0; ri < rafterCount; ri++) {
      const rx = -(upperW * 0.5 + eaveOver * 0.75) + (upperW + eaveOver * 1.5) * (ri / (rafterCount - 1));
      addBox('ahsap', rx, height - 0.10, upperZOff + upperD * 0.5 + eaveOver * 0.45, 0.07, 0.10, eaveOver * 1.1, roofSlope, 0, 0, [0.54, 0.40, 0.28], 0.008);
      addBox('ahsap', rx, height - 0.10, upperZOff - upperD * 0.5 - eaveOver * 0.45, 0.07, 0.10, eaveOver * 1.1, -roofSlope, 0, 0, [0.54, 0.40, 0.28], 0.008);
    }

    // Gutters & downpipes (dark zinc)
    const gutterZFront = upperZOff + upperD * 0.5 + eaveOver - 0.05;
    const gutterZBack = upperZOff - upperD * 0.5 - eaveOver + 0.05;
    const gutterY = height - Math.tan(roofSlope) * eaveOver + 0.02;
    addBox('metal', 0, gutterY, gutterZFront, upperW + eaveOver * 2, 0.09, 0.10, 0, 0, 0, [0.42, 0.45, 0.48], 0.01);
    addBox('metal', 0, gutterY, gutterZBack, upperW + eaveOver * 2, 0.09, 0.10, 0, 0, 0, [0.42, 0.45, 0.48], 0.01);
    // Corner downpipe
    addBox('metal', -upperW * 0.5 + 0.08, gutterY * 0.5, d * 0.5 + 0.05, 0.08, gutterY, 0.08, 0, 0, 0, [0.42, 0.45, 0.48], 0.01);

    // Brick chimney with cap
    const chimX = upperW * 0.26;
    const chimZ = upperZOff - upperD * 0.15;
    addBox('tugla', chimX, roofPeakY + 0.45, chimZ, 0.62, 1.35, 0.62, 0, 0, 0, [0.94, 0.90, 0.86], 0.015);
    addBox('tasDuvar', chimX, roofPeakY + 1.16, chimZ, 0.74, 0.10, 0.74, 0, 0, 0, [0.88, 0.86, 0.82], 0.015);

    // Door steps + small door canopy
    addBox('tasDuvar', doorX, 0.14, d * 0.5 + 0.36, 1.45, 0.28, 0.60, 0, 0, 0, stoneTint, 0.015);
    addBox('tasDuvar', doorX, 0.28, d * 0.5 + 0.16, 1.35, 0.28, 0.32, 0, 0, 0, stoneTint, 0.015);
    addBox('kiremit', doorX, 2.55, d * 0.5 + 0.35, 1.65, 0.10, 0.76, 0.28, 0, 0, [0.92, 0.88, 0.85], 0.012);
    addBox('ahsap', doorX - 0.68, 2.34, d * 0.5 + 0.22, 0.08, 0.38, 0.08, -0.65, 0, 0, [0.55, 0.40, 0.28], 0.008);
    addBox('ahsap', doorX + 0.68, 2.34, d * 0.5 + 0.22, 0.08, 0.38, 0.08, -0.65, 0, 0, [0.55, 0.40, 0.28], 0.008);

    // Wall lamp next to front door
    addBox('metal', doorX - 0.68, 2.08, d * 0.5 + 0.10, 0.12, 0.16, 0.16, 0, 0, 0, [0.28, 0.30, 0.33], 0.008);
    addBox('sivaSari', doorX - 0.68, 2.02, d * 0.5 + 0.13, 0.08, 0.08, 0.08, 0, 0, 0, [1.0, 0.92, 0.72], 0.005);

    // Electricity meter box on front wall near corner
    addBox('metal', w * 0.5 - 0.42, 1.45, d * 0.5 + 0.07, 0.28, 0.38, 0.14, 0, 0, 0, [0.65, 0.67, 0.68], 0.01);

    // Bench next to front door (~60% of houses)
    if (hi % 5 !== 2) {
      const bx = doorX - 1.55;
      const bz = d * 0.5 + 0.38;
      addBox('ahsap', bx, 0.44, bz, 1.30, 0.06, 0.42, 0, 0, 0, [0.65, 0.50, 0.36], 0.01);
      addBox('ahsap', bx, 0.74, bz - 0.16, 1.30, 0.26, 0.05, -0.1, 0, 0, [0.65, 0.50, 0.36], 0.008);
      addBox('ahsap', bx - 0.52, 0.22, bz, 0.08, 0.44, 0.36, 0, 0, 0, [0.48, 0.36, 0.26], 0.008);
      addBox('ahsap', bx + 0.52, 0.22, bz, 0.08, 0.44, 0.36, 0, 0, 0, [0.48, 0.36, 0.26], 0.008);
    }

    // Terracotta flower pots near door
    if (hi % 2 === 0) {
      const px = doorX + 0.95;
      const pz = d * 0.5 + 0.32;
      const wx = h.x + px * cos + pz * sin;
      const wz = h.z - px * sin + pz * cos;
      pushCylinder(buckets.tugla, wx, baseY + 0.20, wz, 0.20, 0.14, 0.40, 8, [0.95, 0.85, 0.78], baseY);
      pushCylinder(buckets.bitki, wx, baseY + 0.48, wz, 0.14, 0.24, 0.22, 7, [0.40, 0.55, 0.32], baseY);
    }

    // Satellite dish on a few houses
    if (hi % 4 === 1) {
      const sx = -w * 0.32;
      const sz = d * 0.5 + 0.18;
      addBox('metal', sx, gfHeight - 0.3, sz, 0.06, 0.06, 0.25, 0, 0, 0, [0.68, 0.70, 0.72], 0.005);
      addBox('metal', sx, gfHeight - 0.18, sz + 0.14, 0.65, 0.65, 0.06, -0.45, 0.35, 0, [0.85, 0.87, 0.88], 0.02);
    }

    // Water tank on roof on a couple of houses
    if (hi % 7 === 3) {
      const tx = -upperW * 0.25;
      const tz = upperZOff - upperD * 0.22;
      addBox('metal', tx, roofPeakY + 0.15, tz, 0.95, 0.35, 0.95, 0, 0, 0, [0.35, 0.38, 0.40], 0.01);
      const wx = h.x + tx * cos + tz * sin;
      const wz = h.z - tx * sin + tz * cos;
      pushCylinder(buckets.metal, wx, baseY + roofPeakY + 0.80, wz, 0.48, 0.48, 1.0, 12, [0.82, 0.85, 0.88], baseY);
    }
  }

  const makeMat = (name, extra = {}) => {
    const m = assets.surface(name).clone();
    m.vertexColors = true;
    Object.assign(m, extra);
    return m;
  };

  const matMap = {
    sivaBeyaz: makeMat('sivaBeyaz'),
    sivaSari: makeMat('sivaSari'),
    sivaEski: makeMat('sivaEski'),
    tasDuvar: makeMat('tasDuvar'),
    kiremit: makeMat('kiremit'),
    ahsap: makeMat('ahsap'),
    panjur: makeMat('ahsap'),
    tugla: makeMat('tugla'),
    cam: new THREE.MeshStandardMaterial({
      color: 0x080c12,
      metalness: 0.0,
      roughness: 0.08,
      envMapIntensity: 1.4,
    }),
    metal: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.65,
      vertexColors: true,
    }),
    bitki: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
      vertexColors: true,
    }),
  };

  const wallKeys = new Set(['sivaBeyaz', 'sivaSari', 'sivaEski', 'tasDuvar']);
  for (const [key, b] of Object.entries(buckets)) {
    if (b.idx.length === 0) continue;
    const mesh = new THREE.Mesh(makeBufferGeo(b, key !== 'cam'), matMap[key]);
    if (wallKeys.has(key)) mesh.name = `house-wall-${key}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/**
 * Build merged garden/field dry stone walls ('tasDuvar') with uneven top edge & capping stones.
 */
export function buildWallsGroup(walls, assets) {
  const group = new THREE.Group();
  if (walls.length === 0) return group;

  const wallB = createBucket();
  const capB = createBucket();

  for (let wi = 0; wi < walls.length; wi++) {
    const w = walls[wi];
    const fullLen = w.hx * 2;
    const fullH = w.hy * 2;
    const thick = w.hz * 2;
    const baseY = w.y - w.hy;
    const cos = Math.cos(w.yaw);
    const sin = Math.sin(w.yaw);

    const segs = Math.max(3, Math.round(fullLen / 1.8));
    const segLen = fullLen / segs;

    for (let si = 0; si < segs; si++) {
      const lx = -w.hx + segLen * (si + 0.5);
      const jitterH = 0.035 * Math.sin(wi * 3.1 + si * 2.3);
      const segH = fullH - 0.07 + jitterH;
      const wx = w.x + lx * cos;
      const wz = w.z - lx * sin;

      // Wall body
      pushChamferBox(
        wallB, wx, baseY + segH * 0.5, wz,
        segLen + 0.005, segH, thick,
        w.yaw, 0, 0, 0.015, [0.96, 0.94, 0.90], baseY, baseY + fullH
      );
      // Capping stone
      pushChamferBox(
        capB, wx, baseY + segH + 0.04, wz,
        segLen - 0.02, 0.08, thick + 0.07,
        w.yaw, 0, 0, 0.015, [0.88, 0.86, 0.82], baseY, baseY + fullH + 0.08
      );
    }
  }

  const wallMat = assets.surface('tasDuvar').clone();
  wallMat.vertexColors = true;
  const wallMesh = new THREE.Mesh(makeBufferGeo(wallB, true), wallMat);
  wallMesh.name = 'garden-wall';
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  group.add(wallMesh);

  const capMat = assets.surface('tasDuvar').clone();
  capMat.vertexColors = true;
  const capMesh = new THREE.Mesh(makeBufferGeo(capB, true), capMat);
  capMesh.name = 'garden-wall';
  capMesh.castShadow = true;
  capMesh.receiveShadow = true;
  group.add(capMesh);

  return group;
}

/**
 * Build village square ('parke' paving following heightAt, stone kerbs, carved fountain with dark reflective water).
 */
export function buildVillageSquare(fountainBasins, fountainPillars, benches, planters, assets, heightAt) {
  const group = new THREE.Group();

  // 1. Cobblestone ('parke') paving at (-330, -400), 32x32 m
  const cx = -330;
  const cz = -400;
  const half = 16;
  const divs = 16;
  const parkeB = createBucket();
  const stride = divs + 1;
  for (let iz = 0; iz <= divs; iz++) {
    const z = cz - half + (iz / divs) * (half * 2);
    for (let ix = 0; ix <= divs; ix++) {
      const x = cx - half + (ix / divs) * (half * 2);
      const y = heightAt(x, z) + 0.035;
      parkeB.pos.push(x, y, z);
      parkeB.norm.push(0, 1, 0);
      parkeB.uv.push(x, z);
      const edge = Math.min(ix, divs - ix, iz, divs - iz) === 0 ? 0.85 : 1.0;
      parkeB.col.push(edge, edge, edge);
    }
  }
  for (let iz = 0; iz < divs; iz++) {
    for (let ix = 0; ix < divs; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      parkeB.idx.push(a, c, b, b, c, d);
    }
  }
  const parkeMat = assets.surface('parke').clone();
  parkeMat.vertexColors = true;
  const parkeMesh = new THREE.Mesh(makeBufferGeo(parkeB, true), parkeMat);
  parkeMesh.receiveShadow = true;
  group.add(parkeMesh);

  // 2. Stone kerbs around the square perimeter (leaving 9 m street openings on N/S/E/W)
  const kerbB = createBucket();
  const addKerbSeg = (x0, z0, x1, z1) => {
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(x1 - x0, z1 - z0) + Math.PI * 0.5;
    const my = heightAt(mx, mz);
    pushChamferBox(kerbB, mx, my + 0.08, mz, len, 0.16, 0.24, yaw, 0, 0, 0.015, [0.92, 0.90, 0.86], my, my + 0.2);
  };
  // 4 corners (each side has two 11.5 m kerb runs leaving 9 m center street opening)
  addKerbSeg(cx - 16, cz - 16, cx - 4.5, cz - 16);
  addKerbSeg(cx + 4.5, cz - 16, cx + 16, cz - 16);
  addKerbSeg(cx - 16, cz + 16, cx - 4.5, cz + 16);
  addKerbSeg(cx + 4.5, cz + 16, cx + 16, cz + 16);
  addKerbSeg(cx - 16, cz - 16, cx - 16, cz - 4.5);
  addKerbSeg(cx - 16, cz + 4.5, cx - 16, cz + 16);
  addKerbSeg(cx + 16, cz - 16, cx + 16, cz - 4.5);
  addKerbSeg(cx + 16, cz + 4.5, cx + 16, cz + 16);

  // 3. Carved fountain
  if (fountainBasins.length > 0) {
    const waterB = createBucket();
    for (const f of fountainBasins) {
      const fy = f.y - 0.35;
      // Octagonal basin rim segments (carved wall + moulded lip)
      const rOuter = 2.15;
      const rInner = 1.80;
      const segs = 8;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2 + Math.PI / segs;
        const rMid = (rOuter + rInner) * 0.5;
        const wx = f.x + Math.sin(a) * rMid;
        const wz = f.z + Math.cos(a) * rMid;
        const segW = 2 * rMid * Math.tan(Math.PI / segs) + 0.08;
        pushChamferBox(kerbB, wx, fy + 0.36, wz, segW, 0.72, rOuter - rInner, a, 0, 0, 0.015, [0.95, 0.93, 0.89], fy, fy + 0.8);
        // Moulded lip
        pushChamferBox(kerbB, wx, fy + 0.74, wz, segW + 0.06, 0.09, rOuter - rInner + 0.12, a, 0, 0, 0.015, [0.88, 0.86, 0.82], fy, fy + 0.8);
      }
      // Basin floor
      pushCylinder(kerbB, f.x, fy + 0.08, f.z, rInner + 0.05, rInner + 0.05, 0.16, 8, [0.75, 0.74, 0.72], fy);

      // Dark reflective water surface
      const wy = fy + 0.58;
      const wSegs = 16;
      const cIdx = waterB.pos.length / 3;
      waterB.pos.push(f.x, wy, f.z);
      waterB.norm.push(0, 1, 0);
      waterB.uv.push(0, 0);
      waterB.col.push(1, 1, 1);
      for (let i = 0; i < wSegs; i++) {
        const a = (i / wSegs) * Math.PI * 2;
        const px = f.x + Math.cos(a) * 1.82;
        const pz = f.z + Math.sin(a) * 1.82;
        waterB.pos.push(px, wy, pz);
        waterB.norm.push(0, 1, 0);
        waterB.uv.push(px, pz);
        waterB.col.push(1, 1, 1);
      }
      for (let i = 0; i < wSegs; i++) {
        waterB.idx.push(cIdx, cIdx + 1 + ((i + 1) % wSegs), cIdx + 1 + i);
      }
    }
    for (const p of fountainPillars) {
      const py = p.y - 0.85;
      pushCylinder(kerbB, p.x, py + 0.25, p.z, 0.48, 0.55, 0.50, 8, [0.92, 0.90, 0.86], py);
      pushCylinder(kerbB, p.x, py + 0.85, p.z, 0.30, 0.36, 0.75, 8, [0.95, 0.93, 0.89], py);
      pushCylinder(kerbB, p.x, py + 1.32, p.z, 0.62, 0.34, 0.20, 8, [0.90, 0.88, 0.84], py);
      pushCylinder(kerbB, p.x, py + 1.62, p.z, 0.16, 0.24, 0.42, 8, [0.95, 0.93, 0.89], py);
    }

    if (waterB.idx.length > 0) {
      const waterMat = new THREE.MeshStandardMaterial({
        color: 0x0b1a1e,
        roughness: 0.05,
        metalness: 0.0,
        envMapIntensity: 1.4,
      });
      const waterMesh = new THREE.Mesh(makeBufferGeo(waterB, false), waterMat);
      waterMesh.receiveShadow = true;
      group.add(waterMesh);
    }
  }

  // 4. Square benches & big planter
  const woodB = createBucket();
  const plantB = createBucket();
  for (const b of benches) {
    const by = b.y - b.hy;
    const cos = Math.cos(b.yaw || 0);
    const sin = Math.sin(b.yaw || 0);
    const addB = (key, lx, ly, lz, sx, sy, sz, pitch = 0, tint = [1, 1, 1]) => {
      const wx = b.x + lx * cos + lz * sin;
      const wz = b.z - lx * sin + lz * cos;
      pushChamferBox(key === 'wood' ? woodB : kerbB, wx, by + ly, wz, sx, sy, sz, b.yaw || 0, pitch, 0, 0.01, tint, by, by + 1);
    };
    addB('kerb', -0.72, 0.20, 0, 0.12, 0.40, 0.46, 0, [0.85, 0.83, 0.80]);
    addB('kerb', 0.72, 0.20, 0, 0.12, 0.40, 0.46, 0, [0.85, 0.83, 0.80]);
    addB('wood', 0, 0.43, 0, 1.80, 0.06, 0.50, 0, [0.72, 0.56, 0.40]);
    addB('wood', 0, 0.76, -0.20, 1.80, 0.28, 0.05, -0.12, [0.72, 0.56, 0.40]);
  }
  for (const pl of planters) {
    const py = pl.y - (pl.h || 0.72) * 0.5;
    // Octagonal stone planter box + soil/shrub
    pushCylinder(kerbB, pl.x, py + 0.32, pl.z, 1.15, 1.05, 0.64, 8, [0.92, 0.90, 0.86], py);
    pushCylinder(kerbB, pl.x, py + 0.66, pl.z, 1.24, 1.20, 0.10, 8, [0.86, 0.84, 0.80], py);
    pushCylinder(plantB, pl.x, py + 0.82, pl.z, 0.65, 0.95, 0.40, 7, [0.36, 0.52, 0.28], py);
  }

  const kerbMat = assets.surface('tasDuvar').clone();
  kerbMat.vertexColors = true;
  const kerbMesh = new THREE.Mesh(makeBufferGeo(kerbB, true), kerbMat);
  kerbMesh.castShadow = true;
  kerbMesh.receiveShadow = true;
  group.add(kerbMesh);

  if (woodB.idx.length > 0) {
    const woodMat = assets.surface('ahsap').clone();
    woodMat.vertexColors = true;
    const woodMesh = new THREE.Mesh(makeBufferGeo(woodB, true), woodMat);
    woodMesh.castShadow = true;
    woodMesh.receiveShadow = true;
    group.add(woodMesh);
  }
  if (plantB.idx.length > 0) {
    const plantMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, vertexColors: true });
    const plantMesh = new THREE.Mesh(makeBufferGeo(plantB, true), plantMat);
    plantMesh.castShadow = true;
    plantMesh.receiveShadow = true;
    group.add(plantMesh);
  }

  return group;
}

/**
 * Build power poles with crossarms, diagonal braces, ceramic insulators, and sagging cables (1 draw call).
 */
export function buildPowerPolesGroup(poles, assets) {
  const group = new THREE.Group();
  if (poles.length === 0) return group;

  const woodB = createBucket();
  const metalB = createBucket();
  const insB = createBucket();
  const cableB = createBucket();

  for (const p of poles) {
    const baseY = p.y - p.h * 0.5;
    // Wooden pole
    pushCylinder(woodB, p.x, p.y, p.z, 0.11, 0.15, p.h, 8, [0.72, 0.62, 0.52], baseY);
    // Crossarm (oriented along Z so wires run along X)
    pushChamferBox(woodB, p.x, p.y + 2.75, p.z, 0.10, 0.10, 1.44, 0, 0, 0, 0.008, [0.68, 0.58, 0.48], baseY);
    // Diagonal metal brace
    pushChamferBox(metalB, p.x, p.y + 2.48, p.z - 0.28, 0.03, 0.03, 0.68, 0, 0.68, 0, 0.003, [0.45, 0.47, 0.50], baseY);
    pushChamferBox(metalB, p.x, p.y + 2.48, p.z + 0.28, 0.03, 0.03, 0.68, 0, -0.68, 0, 0.003, [0.45, 0.47, 0.50], baseY);
    // 3 ceramic insulators
    for (const zOff of [-0.58, 0, 0.58]) {
      pushCylinder(insB, p.x, p.y + 2.86, p.z + zOff, 0.032, 0.045, 0.13, 6, [0.78, 0.85, 0.88], baseY);
    }
  }

  // Group poles into north/south street rows (z < -400 vs z > -400) and connect neighbours with sagging cables
  const rows = [
    poles.filter((p) => p.z < -400).sort((a, b) => a.x - b.x),
    poles.filter((p) => p.z >= -400).sort((a, b) => a.x - b.x),
  ];

  const pushCableSpan = (x0, y0, z0, x1, y1, z1, sag = 0.65, segs = 8) => {
    const r = 0.015;
    const offsets = [
      [0, r],
      [r, 0],
      [0, -r],
      [-r, 0],
    ];
    const ringBase = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const px = x0 + (x1 - x0) * t;
      const pz = z0 + (z1 - z0) * t;
      const py = y0 + (y1 - y0) * t - sag * 4 * t * (1 - t);
      const bIdx = cableB.pos.length / 3;
      ringBase.push(bIdx);
      for (let k = 0; k < 4; k++) {
        cableB.pos.push(px + offsets[k][0], py + offsets[k][1], pz);
        cableB.norm.push(offsets[k][0] / r, offsets[k][1] / r, 0);
        cableB.uv.push(t, k * 0.25);
        cableB.col.push(0.12, 0.12, 0.13);
      }
    }
    for (let s = 0; s < segs; s++) {
      const a = ringBase[s];
      const b = ringBase[s + 1];
      for (let k = 0; k < 4; k++) {
        const kn = (k + 1) % 4;
        cableB.idx.push(a + k, b + k, b + kn, a + k, b + kn, a + kn);
      }
    }
  };

  for (const row of rows) {
    for (let i = 0; i < row.length - 1; i++) {
      const a = row[i];
      const b = row[i + 1];
      if (Math.hypot(b.x - a.x, b.z - a.z) > 65) continue;
      for (const zOff of [-0.58, 0, 0.58]) {
        pushCableSpan(a.x, a.y + 2.91, a.z + zOff, b.x, b.y + 2.91, b.z + zOff, 0.65, 8);
      }
    }
  }

  const woodMat = assets.surface('ahsap').clone();
  woodMat.vertexColors = true;
  const woodMesh = new THREE.Mesh(makeBufferGeo(woodB, true), woodMat);
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  group.add(woodMesh);

  const metalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.65, vertexColors: true });
  const metalMesh = new THREE.Mesh(makeBufferGeo(metalB, true), metalMat);
  metalMesh.castShadow = true;
  group.add(metalMesh);

  const insMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0.1, vertexColors: true });
  const insMesh = new THREE.Mesh(makeBufferGeo(insB, true), insMat);
  group.add(insMesh);

  if (cableB.idx.length > 0) {
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.8, metalness: 0.2 });
    const cableMesh = new THREE.Mesh(makeBufferGeo(cableB, false), cableMat);
    group.add(cableMesh);
  }

  return group;
}

/**
 * Build merged 3D W-profile steel guard rails with posts, spacer blocks, and flared end pieces.
 */
export function buildGuardRailsGroup(guardRails) {
  const group = new THREE.Group();
  if (guardRails.length === 0) return group;

  const steelB = createBucket();
  // W-beam cross section in X-Y (outer face +X, inner face -X)
  const profile = [
    [-0.045, -0.155],
    [0.035, -0.095],
    [-0.015, 0.0],
    [0.035, 0.095],
    [-0.045, 0.155],
  ];
  const thick = 0.014;

  const rotM = new THREE.Matrix4();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  for (let gi = 0; gi < guardRails.length; gi++) {
    const g = guardRails[gi];
    const halfLen = g.hz;
    const cx = g.x;
    const cy = g.y + 0.12;
    const cz = g.z;
    euler.set(g.pitch, g.yaw, g.roll, 'YXZ');
    rotM.makeRotationFromEuler(euler);

    // W-beam front & back faces
    for (let i = 0; i < profile.length - 1; i++) {
      const [x0, y0] = profile[i];
      const [x1, y1] = profile[i + 1];
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy) || 1;
      const nx = dy / len;
      const ny = -dx / len;

      // Front face
      const f0 = transformPoint(x0, y0, -halfLen, cx, cy, cz, rotM);
      const f1 = transformPoint(x1, y1, -halfLen, cx, cy, cz, rotM);
      const f2 = transformPoint(x1, y1, halfLen, cx, cy, cz, rotM);
      const f3 = transformPoint(x0, y0, halfLen, cx, cy, cz, rotM);
      const nf = transformNormal(nx, ny, 0, rotM);
      pushQuad(steelB, f0, f1, f2, f3, nf, [0.85, 0.87, 0.89], [0.85, 0.87, 0.89], [0.85, 0.87, 0.89], [0.85, 0.87, 0.89], f0);

      // Back face
      const b0 = transformPoint(x1 - nx * thick, y1 - ny * thick, -halfLen, cx, cy, cz, rotM);
      const b1 = transformPoint(x0 - nx * thick, y0 - ny * thick, -halfLen, cx, cy, cz, rotM);
      const b2 = transformPoint(x0 - nx * thick, y0 - ny * thick, halfLen, cx, cy, cz, rotM);
      const b3 = transformPoint(x1 - nx * thick, y1 - ny * thick, halfLen, cx, cy, cz, rotM);
      const nb = transformNormal(-nx, -ny, 0, rotM);
      pushQuad(steelB, b0, b1, b2, b3, nb, [0.68, 0.70, 0.72], [0.68, 0.70, 0.72], [0.68, 0.70, 0.72], [0.68, 0.70, 0.72], b0);
    }

    // 2 posts + spacer blocks per segment
    for (const sign of [-0.6, 0.6]) {
      const pPos = transformPoint(-0.11, -0.14, halfLen * sign, cx, cy, cz, rotM);
      pushChamferBox(steelB, pPos[0], g.y - 0.02, pPos[2], 0.10, 0.84, 0.10, g.yaw, 0, 0, 0.01, [0.72, 0.74, 0.76], g.y - 0.44);
      const sPos = transformPoint(-0.06, 0.0, halfLen * sign, cx, cy, cz, rotM);
      pushChamferBox(steelB, sPos[0], sPos[1], sPos[2], 0.08, 0.24, 0.10, g.yaw, 0, 0, 0.008, [0.76, 0.78, 0.80], g.y - 0.44);
    }

    // Flared/turned-down end pieces if neighbour is not contiguous
    const prev = gi > 0 ? guardRails[gi - 1] : null;
    const next = gi < guardRails.length - 1 ? guardRails[gi + 1] : null;
    const isStart = !prev || Math.hypot(g.x - prev.x, g.z - prev.z) > 10;
    const isEnd = !next || Math.hypot(g.x - next.x, g.z - next.z) > 10;
    if (isStart) {
      const ep = transformPoint(-0.06, -0.08, -halfLen - 0.38, cx, cy, cz, rotM);
      pushChamferBox(steelB, ep[0], ep[1], ep[2], 0.07, 0.24, 0.78, g.yaw, g.pitch - 0.28, g.roll - 0.2, 0.01, [0.80, 0.82, 0.84], g.y - 0.44);
    }
    if (isEnd) {
      const ep = transformPoint(-0.06, -0.08, halfLen + 0.38, cx, cy, cz, rotM);
      pushChamferBox(steelB, ep[0], ep[1], ep[2], 0.07, 0.24, 0.78, g.yaw, g.pitch + 0.28, g.roll - 0.2, 0.01, [0.80, 0.82, 0.84], g.y - 0.44);
    }
  }

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.42,
    metalness: 0.68,
    vertexColors: true,
  });
  const mesh = new THREE.Mesh(makeBufferGeo(steelB, true), steelMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

/**
 * Build instanced stacked wood pile geometry with individual log ends visible.
 */
export function buildWoodPilesGroup(woodPiles, assets) {
  const group = new THREE.Group();
  if (woodPiles.length === 0) return group;

  const barkB = createBucket();
  const endB = createBucket();

  // Unit pile in [-1, 1]^3: 3 rows of logs running along X (length 2.0)
  const rows = [
    { y: -0.65, count: 4 },
    { y: -0.02, count: 3 },
    { y: 0.58, count: 2 },
  ];
  const rLog = 0.26;
  const segs = 8;
  const step = (Math.PI * 2) / segs;

  for (const row of rows) {
    for (let li = 0; li < row.count; li++) {
      const zc = (li - (row.count - 1) * 0.5) * (rLog * 2.05);
      const yc = row.y;
      const len = 1.92 + 0.06 * Math.sin(li * 2.7 + row.y * 5.1);
      const hx = len * 0.5;

      // Bark cylinder along X
      for (let s = 0; s < segs; s++) {
        const a0 = s * step;
        const a1 = (s + 1) * step;
        const y0 = yc + Math.cos(a0) * rLog;
        const z0 = zc + Math.sin(a0) * rLog;
        const y1 = yc + Math.cos(a1) * rLog;
        const z1 = zc + Math.sin(a1) * rLog;
        const am = (a0 + a1) * 0.5;
        const n = [0, Math.cos(am), Math.sin(am)];
        const cB = [0.58, 0.45, 0.34];
        pushQuad(barkB, [-hx, y0, z0], [hx, y0, z0], [hx, y1, z1], [-hx, y1, z1], n, cB, cB, cB, cB, [-hx, yc, zc]);

        // Cut log ends (+X and -X) with lighter heartwood color
        const cE = [0.95, 0.84, 0.68];
        pushTri(endB, [hx, yc, zc], [hx, y0, z0], [hx, y1, z1], [1, 0, 0], cE, cE, cE, [hx, yc, zc]);
        pushTri(endB, [-hx, yc, zc], [-hx, y1, z1], [-hx, y0, z0], [-1, 0, 0], cE, cE, cE, [-hx, yc, zc]);
      }
    }
  }

  const barkMat = assets.surface('ahsap').clone();
  barkMat.vertexColors = true;
  const endMat = new THREE.MeshStandardMaterial({ color: 0xd4b68c, roughness: 0.88, vertexColors: true });

  const barkIM = new THREE.InstancedMesh(makeBufferGeo(barkB, true), barkMat, woodPiles.length);
  const endIM = new THREE.InstancedMesh(makeBufferGeo(endB, true), endMat, woodPiles.length);
  barkIM.castShadow = true;
  barkIM.receiveShadow = true;
  endIM.castShadow = true;
  endIM.receiveShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < woodPiles.length; i++) {
    const w = woodPiles[i];
    dummy.position.set(w.x, w.y, w.z);
    dummy.rotation.set(0, w.yaw, 0, 'YXZ');
    dummy.scale.set(w.hx, w.hy, w.hz);
    dummy.updateMatrix();
    barkIM.setMatrixAt(i, dummy.matrix);
    endIM.setMatrixAt(i, dummy.matrix);
  }
  group.add(barkIM, endIM);
  return group;
}

/**
 * Build instanced straw bales with chamfered ends, procedural straw texture, and twine bands.
 */
export function buildStrawBalesGroup(hayBales, assets) {
  const group = new THREE.Group();
  if (hayBales.length === 0) return group;

  const baleB = createBucket();
  const r = 0.78;
  const h = 1.20;
  const hy = h * 0.5;
  const bev = 0.05;
  const segs = 14;
  const step = (Math.PI * 2) / segs;

  for (let i = 0; i < segs; i++) {
    const a0 = i * step;
    const a1 = (i + 1) * step;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const am = (a0 + a1) * 0.5;
    const cm = Math.cos(am), sm = Math.sin(am);

    // Main cylinder wall
    const p0 = [c0 * r, -hy + bev, s0 * r];
    const p1 = [c1 * r, -hy + bev, s1 * r];
    const p2 = [c1 * r, hy - bev, s1 * r];
    const p3 = [c0 * r, hy - bev, s0 * r];
    pushQuad(baleB, p0, p1, p2, p3, [cm, 0, sm], [0.95, 0.85, 0.55], [0.95, 0.85, 0.55], [1.0, 0.92, 0.65], [1.0, 0.92, 0.65], p0);

    // Top bevel
    const t0 = [c0 * (r - bev), hy, s0 * (r - bev)];
    const t1 = [c1 * (r - bev), hy, s1 * (r - bev)];
    pushQuad(baleB, p3, p2, t1, t0, [cm * 0.7, 0.7, sm * 0.7], [1, 0.92, 0.65], [1, 0.92, 0.65], [1, 0.94, 0.68], [1, 0.94, 0.68], p3);
    pushTri(baleB, [0, hy, 0], t0, t1, [0, 1, 0], [0.95, 0.86, 0.58], [1, 0.94, 0.68], [1, 0.94, 0.68], [0, hy, 0]);

    // Bottom bevel
    const b0 = [c0 * (r - bev), -hy, s0 * (r - bev)];
    const b1 = [c1 * (r - bev), -hy, s1 * (r - bev)];
    pushQuad(baleB, b0, b1, p1, p0, [cm * 0.7, -0.7, sm * 0.7], [0.75, 0.65, 0.40], [0.75, 0.65, 0.40], [0.95, 0.85, 0.55], [0.95, 0.85, 0.55], b0);
  }

  const baleMat = assets.surface('kuruCim').clone();
  baleMat.vertexColors = true;
  const baleMesh = new THREE.InstancedMesh(makeBufferGeo(baleB, true), baleMat, hayBales.length);
  baleMesh.castShadow = true;
  baleMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < hayBales.length; i++) {
    const b = hayBales[i];
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    baleMesh.setMatrixAt(i, dummy.matrix);
  }
  group.add(baleMesh);
  return group;
}

/**
 * Build merged chamfered boxes (concrete blocks, stairs, platforms, ramps) with exact metre UVs + AO.
 * Test-area ramps get painted edge stripes and steel edge strips.
 */
export function buildSimpleBoxesGroup(simpleBoxesByMat, assets) {
  const group = new THREE.Group();
  const stripeB = createBucket();
  const steelB = createBucket();

  for (const [matKey, list] of simpleBoxesByMat.entries()) {
    const b = createBucket();
    for (const s of list) {
      const baseY = s.y - s.hy;
      pushChamferBox(
        b, s.x, s.y, s.z, s.hx * 2, s.hy * 2, s.hz * 2,
        s.yaw, s.pitch, s.roll, 0.015, [1, 1, 1], baseY
      );

      // Test-area ramps get painted edge stripes and steel edge strips
      if (s.look === 'rampa' && Math.abs(s.x) < 150 && Math.abs(s.z) < 100) {
        const rotM = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(s.pitch, s.yaw, s.roll, 'YXZ'));
        const addRampPart = (bucket, lx, ly, lz, sx, sy, sz, tint) => {
          const wp = transformPoint(lx, ly, lz, s.x, s.y, s.z, rotM);
          pushChamferBox(bucket, wp[0], wp[1], wp[2], sx, sy, sz, s.yaw, s.pitch, s.roll, 0.005, tint, wp[1] - 0.5);
        };
        // Yellow/amber painted edge stripes along left and right edges
        addRampPart(stripeB, -s.hx + 0.18, s.hy + 0.008, 0, 0.16, 0.016, s.hz * 2 - 0.06, [0.88, 0.65, 0.16]);
        addRampPart(stripeB, s.hx - 0.18, s.hy + 0.008, 0, 0.16, 0.016, s.hz * 2 - 0.06, [0.88, 0.65, 0.16]);
        // Steel edge strips along sides and take-off lip
        addRampPart(steelB, -s.hx + 0.02, s.hy + 0.005, 0, 0.05, 0.03, s.hz * 2, [0.55, 0.58, 0.62]);
        addRampPart(steelB, s.hx - 0.02, s.hy + 0.005, 0, 0.05, 0.03, s.hz * 2, [0.55, 0.58, 0.62]);
        addRampPart(steelB, 0, s.hy + 0.005, s.hz - 0.03, s.hx * 2, 0.03, 0.07, [0.55, 0.58, 0.62]);
      }
    }

    const mat = assets.surface(matKey).clone();
    mat.vertexColors = true;
    const mesh = new THREE.Mesh(makeBufferGeo(b, true), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  if (stripeB.idx.length > 0) {
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, vertexColors: true });
    const stripeMesh = new THREE.Mesh(makeBufferGeo(stripeB, true), stripeMat);
    stripeMesh.receiveShadow = true;
    group.add(stripeMesh);
  }
  if (steelB.idx.length > 0) {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.40, metalness: 0.75, vertexColors: true });
    const steelMesh = new THREE.Mesh(makeBufferGeo(steelB, true), steelMat);
    steelMesh.castShadow = true;
    steelMesh.receiveShadow = true;
    group.add(steelMesh);
  }

  return group;
}

/**
 * Create a natural rock BufferGeometry (radius ~1, deterministic displacement).
 */
export function createNaturalRockGeometry() {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const h = 0.82 + 0.25 * Math.sin(x * 3.7 + y * 2.3) * Math.cos(z * 4.1);
    pos.setXYZ(i, x * h, y * (0.75 + 0.2 * Math.sin(x * 2.1 + z * 1.9)), z * h);
  }
  geo.computeVertexNormals();
  return geo;
}

function minDistToRoad(x, z, other) {
  const pts = other.points;
  const n = pts.length;
  const segs = other.closed ? n : n - 1;
  let minD = Infinity;
  for (let i = 0; i < segs; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const l2 = abx * abx + abz * abz;
    if (l2 < 1e-8) continue;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / l2));
    const d = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * Build a smooth ribbon mesh for a road + gravel shoulder slightly above terrain heightAt.
 * uv.x: [-1..0] left shoulder, [0..1] road surface, [1..2] right shoulder.
 * aLineMask: 0 inside/near another road so edge lines and shoulders do not cross junctions.
 */
export function buildRoadRibbonGeometry(road, heightAt, allRoads = []) {
  const pts = road.points;
  const n = pts.length;
  const hw = road.width * 0.5;
  const shW = road.surface === 'cakil' ? 0.65 : 1.05;
  const cols = 5; // left shoulder, left edge, center, right edge, right shoulder
  const rows = road.closed ? n + 1 : n;

  const pos = new Float32Array(rows * cols * 3);
  const norm = new Float32Array(rows * cols * 3);
  const uv = new Float32Array(rows * cols * 2);
  const lineMask = new Float32Array(rows * cols);
  const idx = [];

  const isMain = road.id === 'cevre-yolu' || road.id === 'ucus-pisti';
  const others = allRoads.filter((r) => r.id !== road.id);

  let cumS = 0;
  for (let r = 0; r < rows; r++) {
    const i = r % n;
    const prev = road.closed ? pts[(i - 1 + n) % n] : pts[Math.max(0, i - 1)];
    const next = road.closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)];
    if (r > 0) {
      const pPrev = pts[(r - 1) % n];
      cumS += Math.hypot(pts[i].x - pPrev.x, pts[i].z - pPrev.z);
    }
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const rx = -dz / len;
    const rz = dx / len;

    const offsets = [-(hw + shW), -hw, 0, hw, hw + shW];
    const uVals = [-1.0, 0.0, 0.5, 1.0, 2.0];
    for (let c = 0; c < cols; c++) {
      const wx = pts[i].x + rx * offsets[c];
      const wz = pts[i].z + rz * offsets[c];
      const isOuter = c === 0 || c === 4;
      let yOff = isOuter ? 0.012 : (isMain ? 0.04 : 0.035);
      let mask = 1.0;

      for (let oi = 0; oi < others.length; oi++) {
        const other = others[oi];
        const ohw = other.width * 0.5;
        const d = minDistToRoad(wx, wz, other);
        if (d < ohw + 1.1) {
          const t = Math.max(0, Math.min(1, (d - (ohw - 0.3)) / 1.4));
          const sm = t * t * (3 - 2 * t);
          if (sm < mask) mask = sm;
          if (!isMain && (other.id === 'cevre-yolu' || other.id === 'ucus-pisti')) {
            yOff -= 0.014 * (1 - sm);
          }
        }
      }

      const wy = heightAt(wx, wz) + yOff;
      const vIdx = r * cols + c;
      pos[vIdx * 3] = wx;
      pos[vIdx * 3 + 1] = wy;
      pos[vIdx * 3 + 2] = wz;
      norm[vIdx * 3] = 0;
      norm[vIdx * 3 + 1] = 1;
      norm[vIdx * 3 + 2] = 0;
      uv[vIdx * 2] = uVals[c];
      uv[vIdx * 2 + 1] = cumS;
      lineMask[vIdx] = mask;
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      idx.push(a, b, d, b, e, d); // yüzü yukarı
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aLineMask', new THREE.BufferAttribute(lineMask, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
