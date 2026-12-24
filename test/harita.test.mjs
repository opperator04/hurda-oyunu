import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CELL, N, SURFACES, createMap } from '../src/dunya/harita.js';
import { createScenery } from '../src/dunya/gorunum.js';
import { createPlainAssets } from '../src/yedek.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function makeHeightAt(heights) {
  const clampIdx = (i) => (i < 0 ? 0 : i >= N ? N - 1 : i);
  return function heightAt(x, z) {
    const gx = Math.max(0, Math.min(N - 1.0001, (x + 600) / CELL));
    const gz = Math.max(0, Math.min(N - 1.0001, (z + 600) / CELL));
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const rows = new Float64Array(4);
    for (let dz = -1; dz <= 2; dz++) {
      const rz = clampIdx(iz + dz) * N;
      const p0 = heights[rz + clampIdx(ix - 1)];
      const p1 = heights[rz + clampIdx(ix)];
      const p2 = heights[rz + clampIdx(ix + 1)];
      const p3 = heights[rz + clampIdx(ix + 2)];
      rows[dz + 1] = catmullRom(p0, p1, p2, p3, fx);
    }
    return catmullRom(rows[0], rows[1], rows[2], rows[3], fz);
  };
}

test('createMap shape, determinism, and performance (< 1.5 s)', () => {
  const t0 = performance.now();
  const map1 = createMap();
  const dt = performance.now() - t0;
  assert.ok(dt < 1500, `createMap took ${dt.toFixed(1)} ms (limit 1500 ms)`);

  assert.equal(CELL, 2);
  assert.equal(N, 601);
  assert.deepEqual(SURFACES, ['asfalt', 'beton', 'cim', 'toprak', 'cakil', 'kaya', 'kum']);
  assert.ok(map1.heights instanceof Float32Array);
  assert.equal(map1.heights.length, N * N);
  assert.ok(map1.surfaces instanceof Uint8Array);
  assert.equal(map1.surfaces.length, N * N);

  for (let i = 0; i < map1.heights.length; i++) {
    assert.ok(Number.isFinite(map1.heights[i]), `Non-finite height at ${i}`);
    assert.ok(map1.surfaces[i] < SURFACES.length, `Invalid surface at ${i}`);
  }

  assert.ok(map1.props.length <= 60, `Too many props: ${map1.props.length}`);
  for (const p of map1.props) {
    assert.ok(['koni', 'varil', 'lastik', 'kasa'].includes(p.kind));
  }

  const map2 = createMap();
  assert.deepEqual(map1.heights, map2.heights);
  assert.deepEqual(map1.surfaces, map2.surfaces);
  assert.deepEqual(map1.statics, map2.statics);
  assert.deepEqual(map1.props, map2.props);
  assert.deepEqual(map1.spawns, map2.spawns);
  assert.deepEqual(map1.roads, map2.roads);
  assert.deepEqual(map1.route, map2.route);
});

test('roads obey smoothness, cross-slope, and mountain grade limits', () => {
  const map = createMap();
  const heightAt = makeHeightAt(map.heights);

  for (const road of map.roads) {
    const pts = road.points;
    assert.ok(pts.length >= 2, `Road ${road.id} has too few points`);
    const segs = road.closed ? pts.length : pts.length - 1;
    const hw = road.width * 0.5;

    for (let i = 0; i < segs; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      assert.ok(segLen >= 3.5 && segLen <= 9.0, `Road ${road.id} seg ${i} len=${segLen.toFixed(2)}`);

      const tx = dx / segLen;
      const tz = dz / segLen;
      const rx = -tz;
      const rz = tx;
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;

      // Slope change per 2 m along centre line <= 0.03
      const hPrev = heightAt(mx - tx * 2, mz - tz * 2);
      const hMid = heightAt(mx, mz);
      const hNext = heightAt(mx + tx * 2, mz + tz * 2);
      const slope1 = (hMid - hPrev) / 2;
      const slope2 = (hNext - hMid) / 2;
      const dSlope = Math.abs(slope2 - slope1);
      assert.ok(dSlope <= 0.03, `Road ${road.id} seg ${i} dSlope=${dSlope.toFixed(4)} > 0.03`);

      // Cross slope |dh/dr| < 0.05 over full width + 1.5 m
      const span = hw + 1.5;
      const hLeft = heightAt(mx - rx * span, mz - rz * span);
      const hRight = heightAt(mx + rx * span, mz + rz * span);
      const crossSlope = Math.abs(hRight - hLeft) / (2 * span);
      assert.ok(crossSlope < 0.05, `Road ${road.id} seg ${i} crossSlope=${crossSlope.toFixed(4)} >= 0.05`);

      if (road.id === 'dag-yolu') {
        const grade = Math.abs(hNext - hPrev) / 4;
        assert.ok(grade <= 0.12, `Mountain road grade=${grade.toFixed(4)} > 0.12 at seg ${i}`);
      }
    }
  }
});

test('statics do not block roads or route', () => {
  const map = createMap();

  const distToRoad = (x, z, pts, closed) => {
    let minD = Infinity;
    const segs = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < segs; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const l2 = abx * abx + abz * abz;
      if (l2 < 1e-8) continue;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / l2));
      const d = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
      if (d < minD) minD = d;
    }
    return minD;
  };

  for (const s of map.statics) {
    const rStatic = s.kind === 'cyl' ? s.r : Math.min(s.hx, s.hz);
    for (const road of map.roads) {
      // Runway end wall intentionally caps the +x end of ucus-pisti
      if (road.id === 'ucus-pisti' && s.x > 450 && Math.abs(s.z + 220) < 1) continue;
      const d = distToRoad(s.x, s.z, road.points, road.closed);
      // Guard rails sit right outside the road edge (hw + 0.35), other statics must stay clear
      const minAllowed = s.look === 'bariyer-celik' ? road.width * 0.5 : road.width * 0.5 + rStatic * 0.5;
      assert.ok(d >= minAllowed - 0.05, `Static ${s.look} at (${s.x.toFixed(1)}, ${s.z.toFixed(1)}) blocks ${road.id} (d=${d.toFixed(2)})`);
    }
    const dRoute = distToRoad(s.x, s.z, map.route, true);
    assert.ok(dRoute >= 2.0, `Static ${s.look} blocks route (d=${dRoute.toFixed(2)})`);
  }
});

test('spawns are clear, level, and complete', () => {
  const map = createMap();
  const heightAt = makeHeightAt(map.heights);

  assert.ok(map.spawns.length >= 8);
  assert.equal(map.spawns[0].label, 'Test sahası');
  const required = [
    'Test sahası', 'Çarpışma duvarı', 'Atlama rampası', 'Uçuş pisti',
    'Dağ yolu başlangıcı', 'Zirve uçurumu', 'Köy', 'Arazi',
  ];
  for (const label of required) {
    assert.ok(map.spawns.some(s => s.label === label), `Missing spawn: ${label}`);
  }

  for (const sp of map.spawns) {
    // Level ground check
    const hx = Math.abs(heightAt(sp.x + 2, sp.z) - heightAt(sp.x - 2, sp.z)) / 4;
    const hz = Math.abs(heightAt(sp.x, sp.z + 2) - heightAt(sp.x, sp.z - 2)) / 4;
    assert.ok(hx < 0.05 && hz < 0.05, `Spawn ${sp.label} not level: slope=(${hx.toFixed(3)}, ${hz.toFixed(3)})`);

    // 5 m clear of statics
    for (const st of map.statics) {
      const r = st.kind === 'cyl' ? st.r : Math.hypot(st.hx, st.hz);
      const d = Math.hypot(sp.x - st.x, sp.z - st.z) - r;
      assert.ok(d >= 4.9, `Spawn ${sp.label} too close to static ${st.look}: d=${d.toFixed(2)}`);
    }
  }
});

test('route is closed with 5-8 m spacing', () => {
  const map = createMap();
  assert.ok(map.route.length > 50);
  for (let i = 0; i < map.route.length; i++) {
    const a = map.route[i];
    const b = map.route[(i + 1) % map.route.length];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    assert.ok(d >= 4.8 && d <= 8.2, `Route segment ${i} spacing ${d.toFixed(2)} m out of range`);
  }
});

test('createScenery builds in Node with valid geometry and within budgets', () => {
  const map = createMap();
  const heightAt = makeHeightAt(map.heights);
  const assets = createPlainAssets();
  const scene = new THREE.Scene();

  createScenery(scene, map, assets, heightAt);

  let drawCalls = 0;
  let triangles = 0;

  scene.traverse((obj) => {
    if (obj.isMesh) {
      drawCalls++;
      const geo = obj.geometry;
      assert.ok(geo, 'Mesh missing geometry');
      const pos = geo.attributes.position;
      assert.ok(pos, 'Geometry missing position');
      for (let i = 0; i < pos.array.length; i++) {
        assert.ok(Number.isFinite(pos.array[i]), 'NaN/Inf in geometry position');
      }
      const norm = geo.attributes.normal;
      if (norm) {
        for (let i = 0; i < norm.array.length; i++) {
          assert.ok(Number.isFinite(norm.array[i]), 'NaN/Inf in geometry normal');
        }
      }
      const baseTris = geo.index ? geo.index.count / 3 : pos.count / 3;
      const mult = obj.isInstancedMesh ? obj.count : 1;
      triangles += baseTris * mult;
    }
  });

  assert.ok(drawCalls <= 90, `Too many draw calls: ${drawCalls} (limit 90)`);
  assert.ok(triangles <= 1000000, `Too many triangles: ${triangles} (limit 1M)`);
});

test('no stray asphalt away from roads, test area, summit, and runway (point 1)', () => {
  const map = createMap();

  const distToRoad = (x, z, pts, closed) => {
    let minD = Infinity;
    const segs = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < segs; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const l2 = abx * abx + abz * abz;
      if (l2 < 1e-8) continue;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / l2));
      const d = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
      if (d < minD) minD = d;
    }
    return minD;
  };

  for (let iz = 0; iz < N; iz++) {
    const z = -600 + iz * CELL;
    for (let ix = 0; ix < N; ix++) {
      const x = -600 + ix * CELL;
      const s = map.surfaces[iz * N + ix];
      assert.ok(Number.isInteger(s) && s >= 0 && s < SURFACES.length, `Invalid surface ${s} at (${x}, ${z})`);
      if (s !== 0) continue; // not asphalt

      const inTest = Math.abs(x) <= 132 && Math.abs(z) <= 92;
      const inRunway = x >= -454 && x <= 454 && z >= -232 && z <= -208;
      const inSummit = Math.hypot(x - 370, z - 415) <= 26;
      if (inTest || inRunway || inSummit) continue;

      let onRoad = false;
      for (const r of map.roads) {
        if (r.surface === 'asfalt' && distToRoad(x, z, r.points, r.closed) <= r.width * 0.5 + 1.0) {
          onRoad = true;
          break;
        }
      }
      assert.ok(onRoad, `Stray asphalt cell at (${x}, ${z})`);
    }
  }
});

test('distant hills border heights equal terrain heights (point 4)', () => {
  const map = createMap();
  const heightAt = makeHeightAt(map.heights);
  const assets = createPlainAssets();
  const scene = new THREE.Scene();
  createScenery(scene, map, assets, heightAt);

  // Find distant hills mesh (vertices on max(|x|,|z|) == 600)
  let borderVerts = 0;
  scene.traverse((obj) => {
    if (obj.name !== 'uzak-tepeler') return;
    const pos = obj.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const m = Math.max(Math.abs(x), Math.abs(z));
      if (Math.abs(m - 600) < 0.01) {
        borderVerts++;
        const expected = heightAt(x, z);
        assert.ok(Math.abs(y - expected) < 0.01, `Border height mismatch at (${x.toFixed(1)}, ${z.toFixed(1)}): ${y.toFixed(3)} vs ${expected.toFixed(3)}`);
      }
    }
  });
  assert.ok(borderVerts >= 128, `Expected >= 128 distant hill border vertices, found ${borderVerts}`);
});

test('village houses and walls keep streets at least 7 m wide (point 9)', () => {
  const map = createMap();
  const ewStreets = [-428, -372];
  const nsStreets = [-385, -330, -275];

  for (const s of map.statics) {
    if (!s.look) continue;
    const isVillageObj = s.look.startsWith('ev-') || s.look === 'duvar-tas' || s.look === 'odun' || s.look === 'elektrik-diregi';
    if (!isVillageObj) continue;
    if (s.x < -430 || s.x > -230 || s.z < -460 || s.z > -340) continue;

    const r = s.kind === 'cyl' ? s.r : Math.max(
      Math.abs(Math.cos(s.yaw || 0)) * s.hx + Math.abs(Math.sin(s.yaw || 0)) * s.hz,
      Math.abs(Math.sin(s.yaw || 0)) * s.hx + Math.abs(Math.cos(s.yaw || 0)) * s.hz
    );

    for (const sz of ewStreets) {
      if (s.x >= -420 && s.x <= -240) {
        const halfClear = Math.abs(s.z - sz) - (s.kind === 'cyl' ? s.r : (Math.abs(Math.sin(s.yaw || 0)) * s.hx + Math.abs(Math.cos(s.yaw || 0)) * s.hz));
        assert.ok(halfClear >= 3.5, `Village ${s.look} at (${s.x}, ${s.z}) narrows E-W street z=${sz} (halfClear=${halfClear.toFixed(2)} m)`);
      }
    }
    for (const sx of nsStreets) {
      if (s.z >= -450 && s.z <= -350) {
        const halfClear = Math.abs(s.x - sx) - (s.kind === 'cyl' ? s.r : (Math.abs(Math.cos(s.yaw || 0)) * s.hx + Math.abs(Math.sin(s.yaw || 0)) * s.hz));
        assert.ok(halfClear >= 3.5, `Village ${s.look} at (${s.x}, ${s.z}) narrows N-S street x=${sx} (halfClear=${halfClear.toFixed(2)} m)`);
      }
    }
  }
});

test('createMap + createScenery runs under 2.5 s in Node', () => {
  const t0 = performance.now();
  const map = createMap();
  const heightAt = makeHeightAt(map.heights);
  const assets = createPlainAssets();
  const scene = new THREE.Scene();
  createScenery(scene, map, assets, heightAt);
  const dt = performance.now() - t0;
  assert.ok(dt < 2500, `createMap + createScenery took ${dt.toFixed(1)} ms (limit 2500 ms)`);
});

test('house walls and garden walls have metre-scale UVs within 20%', () => {
  const map = createMap();
  const heightAt = makeHeightAt(map.heights);
  const assets = createPlainAssets();
  const scene = new THREE.Scene();
  createScenery(scene, map, assets, heightAt);

  let checkedMeshes = 0;
  let checkedTris = 0;
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const dp1 = new THREE.Vector3();
  const dp2 = new THREE.Vector3();
  const tU = new THREE.Vector3();
  const tV = new THREE.Vector3();

  scene.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh) return;
    if (!obj.name.startsWith('house-wall-') && obj.name !== 'garden-wall') return;
    checkedMeshes++;
    const geo = obj.geometry;
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    assert.ok(uv, `Wall mesh ${obj.name} missing UVs`);
    const idx = geo.index;
    const triCount = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      p0.fromBufferAttribute(pos, i0);
      p1.fromBufferAttribute(pos, i1);
      p2.fromBufferAttribute(pos, i2);
      dp1.subVectors(p1, p0);
      dp2.subVectors(p2, p0);
      const u0 = uv.getX(i0), v0 = uv.getY(i0);
      const du1 = uv.getX(i1) - u0, dv1 = uv.getY(i1) - v0;
      const du2 = uv.getX(i2) - u0, dv2 = uv.getY(i2) - v0;
      const det = du1 * dv2 - du2 * dv1;
      if (Math.abs(det) < 1e-8) continue;
      checkedTris++;
      tU.copy(dp1).multiplyScalar(dv2).addScaledVector(dp2, -dv1).divideScalar(det);
      tV.copy(dp2).multiplyScalar(du1).addScaledVector(dp1, -du2).divideScalar(det);
      const scaleU = tU.length();
      const scaleV = tV.length();
      assert.ok(scaleU >= 0.8 && scaleU <= 1.2, `${obj.name} tri ${t} U scale ${scaleU.toFixed(3)} out of [0.8, 1.2]`);
      assert.ok(scaleV >= 0.8 && scaleV <= 1.2, `${obj.name} tri ${t} V scale ${scaleV.toFixed(3)} out of [0.8, 1.2]`);
    }
  });

  assert.ok(checkedMeshes >= 2, `Expected >= 2 wall meshes, found ${checkedMeshes}`);
  assert.ok(checkedTris >= 100, `Expected >= 100 wall triangles, found ${checkedTris}`);
});

test('village and statics stay within 60 draw calls and 450k triangles', () => {
  const map = createMap();
  const heightAt = makeHeightAt(map.heights);
  const assets = createPlainAssets();
  const scene = new THREE.Scene();
  createScenery(scene, map, assets, heightAt);

  let staticsDrawCalls = 0;
  let staticsTris = 0;
  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    // Climb ancestors to see if inside staticsRoot
    let cur = obj;
    let inStatics = false;
    while (cur) {
      if (cur.name === 'statics-root') {
        inStatics = true;
        break;
      }
      cur = cur.parent;
    }
    if (!inStatics) return;
    staticsDrawCalls++;
    const geo = obj.geometry;
    const baseTris = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
    staticsTris += baseTris * (obj.isInstancedMesh ? obj.count : 1);
  });

  assert.ok(staticsDrawCalls > 0, 'Expected statics-root meshes');
  assert.ok(staticsDrawCalls <= 60, `Statics draw calls ${staticsDrawCalls} > 60`);
  assert.ok(staticsTris <= 450000, `Statics triangles ${staticsTris} > 450000`);
});
