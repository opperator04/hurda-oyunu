// Three.js scenery builder for HURDA: chunked terrain shader, roads, statics, flora, distant hills.
// No global lights, sky or fog. Props are drawn by main.js.
import * as THREE from 'three';
import { CELL, N } from './harita.js';
import { createTerrainMaterial, createRoadMaterial } from './zeminmalzeme.js';
import { createRng, fbm2D, smootherstep } from './zemin.js';
import {
  buildHousesGroup,
  buildWallsGroup,
  buildVillageSquare,
  buildPowerPolesGroup,
  buildGuardRailsGroup,
  buildWoodPilesGroup,
  buildStrawBalesGroup,
  buildSimpleBoxesGroup,
  createNaturalRockGeometry,
  buildRoadRibbonGeometry,
} from './binalar.js';

const HALF = 600;
const CHUNKS_PER_SIDE = 6;
const CHUNK_SIZE = (HALF * 2) / CHUNKS_PER_SIDE; // 200 m
const CHUNK_SEGS = 100; // 2 m vertex spacing -> 20000 tris/chunk, 720k tris total

function buildTerrainChunks(mat, heightAt) {
  const group = new THREE.Group();
  const vertsPerRow = CHUNK_SEGS + 1;
  const vCount = vertsPerRow * vertsPerRow;
  const step = CHUNK_SIZE / CHUNK_SEGS;

  // Shared index buffer (Uint16: 10201 verts < 65535)
  const idxArr = new Uint16Array(CHUNK_SEGS * CHUNK_SEGS * 6);
  let ptr = 0;
  for (let iz = 0; iz < CHUNK_SEGS; iz++) {
    for (let ix = 0; ix < CHUNK_SEGS; ix++) {
      const a = iz * vertsPerRow + ix;
      const b = a + 1;
      const d = (iz + 1) * vertsPerRow + ix;
      const e = d + 1;
      idxArr[ptr++] = a;
      idxArr[ptr++] = d;
      idxArr[ptr++] = b;
      idxArr[ptr++] = b;
      idxArr[ptr++] = d;
      idxArr[ptr++] = e;
    }
  }
  const sharedIndex = new THREE.BufferAttribute(idxArr, 1);

  for (let cz = 0; cz < CHUNKS_PER_SIDE; cz++) {
    for (let cx = 0; cx < CHUNKS_PER_SIDE; cx++) {
      const x0 = -HALF + cx * CHUNK_SIZE;
      const z0 = -HALF + cz * CHUNK_SIZE;
      const pos = new Float32Array(vCount * 3);
      const norm = new Float32Array(vCount * 3);
      const uv = new Float32Array(vCount * 2);
      const hGrid = new Float32Array(vCount);

      for (let iz = 0; iz <= CHUNK_SEGS; iz++) {
        const wz = z0 + iz * step;
        for (let ix = 0; ix <= CHUNK_SEGS; ix++) {
          const wx = x0 + ix * step;
          const wy = heightAt(wx, wz);
          const vi = iz * vertsPerRow + ix;
          hGrid[vi] = wy;
          pos[vi * 3] = wx;
          pos[vi * 3 + 1] = wy;
          pos[vi * 3 + 2] = wz;
          uv[vi * 2] = (wx + HALF) / (HALF * 2);
          uv[vi * 2 + 1] = (wz + HALF) / (HALF * 2);
        }
      }

      for (let iz = 0; iz <= CHUNK_SEGS; iz++) {
        const wz = z0 + iz * step;
        for (let ix = 0; ix <= CHUNK_SEGS; ix++) {
          const wx = x0 + ix * step;
          const vi = iz * vertsPerRow + ix;
          const hL = ix > 0 ? hGrid[vi - 1] : heightAt(wx - CELL, wz);
          const hR = ix < CHUNK_SEGS ? hGrid[vi + 1] : heightAt(wx + CELL, wz);
          const hD = iz > 0 ? hGrid[vi - vertsPerRow] : heightAt(wx, wz - CELL);
          const hU = iz < CHUNK_SEGS ? hGrid[vi + vertsPerRow] : heightAt(wx, wz + CELL);
          const nx = hL - hR;
          const ny = 2 * CELL;
          const nz = hD - hU;
          const nl = Math.hypot(nx, ny, nz) || 1;
          norm[vi * 3] = nx / nl;
          norm[vi * 3 + 1] = ny / nl;
          norm[vi * 3 + 2] = nz / nl;
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(sharedIndex);
      geo.computeBoundingBox();
      geo.computeBoundingSphere();

      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      group.add(mesh);
    }
  }
  return group;
}

function buildDistantHills(mat, heightAt) {
  const radSegs = 384; // divisible by 4 -> exact hits on all 4 corners
  const ringSegs = 40;
  const pos = [];
  const uv = [];
  const idx = [];

  for (let ir = 0; ir <= ringSegs; ir++) {
    const t = ir / ringSegs;
    const rOut = 1800 * Math.pow(t, 1.35);
    const hBlend = smootherstep(0, 0.45, t);
    for (let ia = 0; ia <= radSegs; ia++) {
      const a = Math.PI * 0.25 + (ia / radSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const borderScale = HALF / Math.max(Math.abs(ca), Math.abs(sa));
      const bx = ca * borderScale;
      const bz = sa * borderScale;
      const baseH = heightAt(bx, bz);

      const x = bx + ca * rOut;
      const z = bz + sa * rOut;
      const hillN = fbm2D(x * 0.0014 + 3.1, z * 0.0014 - 1.7, 5);
      const ridge = 1.0 - Math.abs(fbm2D(x * 0.0009 - 5.2, z * 0.0009 + 2.8, 3) * 2.0 - 1.0);
      const gully = Math.abs(fbm2D(x * 0.006 + 1.3, z * 0.006 + 8.1, 4) * 2 - 1);
      const targetH = 20 + hillN * 130 + ridge * 95 + gully * 46 * smootherstep(0, 0.12, t);
      const y = baseH + (targetH - baseH) * hBlend;
      pos.push(x, y, z);
      uv.push(x * 0.02, z * 0.02);
    }
  }

  const stride = radSegs + 1;
  for (let ir = 0; ir < ringSegs; ir++) {
    for (let ia = 0; ia < radSegs; ia++) {
      const a = ir * stride + ia;
      const b = a + 1;
      const d = (ir + 1) * stride + ia;
      const e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  mesh.name = 'uzak-tepeler';
  return mesh;
}

function createTriangleSignTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ny = y / (size - 1); // 0 bottom, 1 top
    for (let x = 0; x < size; x++) {
      const nx = Math.abs(x / (size - 1) - 0.5) * 2; // 0 center, 1 edge
      const i = (y * size + x) * 4;
      const inTri = ny >= 0.08 && ny <= 0.92 && nx <= (0.92 - ny) * 1.15;
      const border = ny < 0.18 || nx > (0.92 - ny) * 1.15 - 0.16;
      if (!inTri) {
        data[i] = 200; data[i + 1] = 200; data[i + 2] = 200; data[i + 3] = 0;
      } else if (border) {
        data[i] = 195; data[i + 1] = 38; data[i + 2] = 32; data[i + 3] = 255;
      } else {
        data[i] = 235; data[i + 1] = 225; data[i + 2] = 190; data[i + 3] = 255;
      }
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createChevronSignTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ny = Math.abs(y / (size - 1) - 0.5) * 2; // 0 mid, 1 top/bottom
    for (let x = 0; x < size; x++) {
      const nx = x / (size - 1);
      const i = (y * size + x) * 4;
      const stripe = ((nx * 3.0 + ny * 0.9) % 1.0) < 0.48;
      if (stripe) {
        data[i] = 35; data[i + 1] = 35; data[i + 2] = 38; data[i + 3] = 255;
      } else {
        data[i] = 225; data[i + 1] = 180; data[i + 2] = 45; data[i + 3] = 255;
      }
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildStaticsVisuals(map, assets, heightAt) {
  const getH = heightAt || ((x, z) => {
    const gx = Math.max(0, Math.min(N - 1, (x + HALF) / CELL));
    const gz = Math.max(0, Math.min(N - 1, (z + HALF) / CELL));
    const ix = Math.min(N - 2, Math.floor(gx));
    const iz = Math.min(N - 2, Math.floor(gz));
    const fx = gx - ix;
    const fz = gz - iz;
    const h00 = map.heights[iz * N + ix];
    const h10 = map.heights[iz * N + ix + 1];
    const h01 = map.heights[(iz + 1) * N + ix];
    const h11 = map.heights[(iz + 1) * N + ix + 1];
    return (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz;
  });

  const group = new THREE.Group();
  group.name = 'statics-root';
  const houses = [];
  const walls = [];
  const guardRails = [];
  const rocks = [];
  const woodPiles = [];
  const powerPoles = [];
  const reflectors = [];
  const triSigns = [];
  const chevSigns = [];
  const hayBales = [];
  const fountainBasins = [];
  const fountainPillars = [];
  const squareBenches = [];
  const squarePlanters = [];
  const modelInstances = new Map();
  const simpleBoxesByMat = new Map();
  const simpleCylsByMat = new Map();

  for (const s of map.statics) {
    if (s.look && s.look.startsWith('ev-')) {
      houses.push(s);
    } else if (s.look === 'duvar-tas') {
      walls.push(s);
    } else if (s.look === 'bariyer-celik') {
      guardRails.push(s);
    } else if (s.look === 'kaya') {
      rocks.push(s);
    } else if (s.look === 'odun') {
      woodPiles.push(s);
    } else if (s.look === 'elektrik-diregi') {
      powerPoles.push(s);
    } else if (s.look === 'reflektor-direk') {
      reflectors.push(s);
    } else if (s.look === 'tabela-ucgen') {
      triSigns.push(s);
    } else if (s.look === 'tabela-viraj') {
      chevSigns.push(s);
    } else if (s.look === 'saman-balyasi') {
      hayBales.push(s);
    } else if (s.look === 'cesme-havuz') {
      fountainBasins.push(s);
    } else if (s.look === 'cesme-sutun') {
      fountainPillars.push(s);
    } else if (s.look === 'meydan-bank') {
      squareBenches.push(s);
    } else if (s.look === 'saksi-buyuk') {
      squarePlanters.push(s);
    } else if (s.look === 'bariyer' || s.look === 'lamba') {
      if (!modelInstances.has(s.look)) modelInstances.set(s.look, []);
      modelInstances.get(s.look).push(s);
    } else if (s.kind === 'box') {
      const key = (s.look === 'rampa') ? 'beton' : (s.look || s.surface || 'beton');
      if (!simpleBoxesByMat.has(key)) simpleBoxesByMat.set(key, []);
      simpleBoxesByMat.get(key).push(s);
    } else if (s.kind === 'cyl') {
      const key = s.look === 'direk' ? 'betonDuvar' : (s.surface || 'beton');
      if (!simpleCylsByMat.has(key)) simpleCylsByMat.set(key, []);
      simpleCylsByMat.get(key).push(s);
    }
  }

  // Houses (merged by material)
  if (houses.length > 0) {
    group.add(buildHousesGroup(houses, assets));
  }

  // Garden & field stone walls (merged, 'tasDuvar' with metre UVs + capping stones)
  if (walls.length > 0) {
    group.add(buildWallsGroup(walls, assets));
  }

  // Village square ('parke' paving, stone kerbs, carved fountain, benches, planter)
  if (fountainBasins.length > 0) {
    group.add(buildVillageSquare(fountainBasins, fountainPillars, squareBenches, squarePlanters, assets, getH));
  }

  const dummy = new THREE.Object3D();

  // Instanced asset models ('bariyer', 'lamba')
  const childMat = new THREE.Matrix4();
  for (const [modelName, list] of modelInstances.entries()) {
    const proto = assets.model(modelName);
    proto.updateMatrixWorld(true);
    proto.traverse((child) => {
      if (!child.isMesh) return;
      const im = new THREE.InstancedMesh(child.geometry, child.material, list.length);
      im.castShadow = child.castShadow;
      im.receiveShadow = child.receiveShadow;
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const yBase = s.kind === 'cyl' ? s.y - s.h * 0.5 : s.y - s.hy;
        dummy.position.set(s.x, yBase, s.z);
        dummy.rotation.set(s.pitch || 0, s.yaw || 0, s.roll || 0, 'YXZ');
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        childMat.multiplyMatrices(dummy.matrix, child.matrixWorld);
        im.setMatrixAt(i, childMat);
      }
      group.add(im);
    });
  }

  // Steel guard rails (merged 3D W-profile + posts + spacers + end pieces)
  if (guardRails.length > 0) {
    group.add(buildGuardRailsGroup(guardRails));
  }

  // Natural rock meshes (instanced)
  if (rocks.length > 0) {
    const rockGeo = createNaturalRockGeometry();
    const rockMat = assets.surface('kaya');
    const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
    rockMesh.castShadow = true;
    rockMesh.receiveShadow = true;
    for (let i = 0; i < rocks.length; i++) {
      const r = rocks[i];
      dummy.position.set(r.x, r.y, r.z);
      if (r.kind === 'cyl') {
        dummy.rotation.set(0, i * 1.1, 0);
        dummy.scale.set(r.r, r.h * 0.5, r.r);
      } else {
        dummy.rotation.set(r.pitch, r.yaw, r.roll, 'YXZ');
        dummy.scale.set(r.hx, r.hy, r.hz);
      }
      dummy.updateMatrix();
      rockMesh.setMatrixAt(i, dummy.matrix);
    }
    group.add(rockMesh);
  }

  // Wood piles (instanced stacked logs with visible cut ends)
  if (woodPiles.length > 0) {
    group.add(buildWoodPilesGroup(woodPiles, assets));
  }

  // Power poles + insulators + sagging cables
  if (powerPoles.length > 0) {
    group.add(buildPowerPolesGroup(powerPoles, assets));
  }

  // Roadside reflector posts
  if (reflectors.length > 0) {
    const refGeo = new THREE.BoxGeometry(0.11, 0.96, 0.05);
    const refMat = new THREE.MeshStandardMaterial({ color: 0xe2dfd5, roughness: 0.7 });
    const refBandGeo = new THREE.BoxGeometry(0.115, 0.16, 0.055);
    const refBandMat = new THREE.MeshStandardMaterial({ color: 0xd96b27, roughness: 0.35 });
    const refMesh = new THREE.InstancedMesh(refGeo, refMat, reflectors.length);
    const bandMesh = new THREE.InstancedMesh(refBandGeo, refBandMat, reflectors.length);
    for (let i = 0; i < reflectors.length; i++) {
      const r = reflectors[i];
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(0, r.yaw || 0, 0, 'YXZ');
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      refMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(r.x, r.y + 0.3, r.z);
      dummy.updateMatrix();
      bandMesh.setMatrixAt(i, dummy.matrix);
    }
    group.add(refMesh, bandMesh);
  }

  // Road signs (triangle warning + curve chevrons)
  if (triSigns.length > 0 || chevSigns.length > 0) {
    const allSigns = [...triSigns, ...chevSigns];
    const sPoleGeo = new THREE.CylinderGeometry(0.04, 0.045, 2.2, 6);
    const sPoleMat = new THREE.MeshStandardMaterial({ color: 0x7e8388, roughness: 0.5, metalness: 0.6 });
    const sPoleMesh = new THREE.InstancedMesh(sPoleGeo, sPoleMat, allSigns.length);
    for (let i = 0; i < allSigns.length; i++) {
      const s = allSigns[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sPoleMesh.setMatrixAt(i, dummy.matrix);
    }
    group.add(sPoleMesh);

    if (triSigns.length > 0) {
      const triGeo = new THREE.PlaneGeometry(0.85, 0.85);
      const triMat = new THREE.MeshStandardMaterial({
        map: createTriangleSignTexture(),
        alphaTest: 0.4,
        side: THREE.DoubleSide,
        roughness: 0.55,
      });
      const triMesh = new THREE.InstancedMesh(triGeo, triMat, triSigns.length);
      for (let i = 0; i < triSigns.length; i++) {
        const s = triSigns[i];
        dummy.position.set(s.x, s.y + 0.85, s.z);
        dummy.rotation.set(0, s.yaw || 0, 0, 'YXZ');
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        triMesh.setMatrixAt(i, dummy.matrix);
      }
      group.add(triMesh);
    }

    if (chevSigns.length > 0) {
      const chevGeo = new THREE.PlaneGeometry(0.9, 0.65);
      const chevMat = new THREE.MeshStandardMaterial({
        map: createChevronSignTexture(),
        side: THREE.DoubleSide,
        roughness: 0.55,
      });
      const chevMesh = new THREE.InstancedMesh(chevGeo, chevMat, chevSigns.length);
      for (let i = 0; i < chevSigns.length; i++) {
        const s = chevSigns[i];
        dummy.position.set(s.x, s.y + 0.75, s.z);
        dummy.rotation.set(0, s.yaw || 0, 0, 'YXZ');
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        chevMesh.setMatrixAt(i, dummy.matrix);
      }
      group.add(chevMesh);
    }
  }

  // Hay bales in fields
  if (hayBales.length > 0) {
    group.add(buildStrawBalesGroup(hayBales, assets));
  }

  // Simple boxes (merged per material with chamfered edges & metre UVs)
  if (simpleBoxesByMat.size > 0) {
    group.add(buildSimpleBoxesGroup(simpleBoxesByMat, assets));
  }

  // Simple cylinders (instanced per material)
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  for (const [matKey, list] of simpleCylsByMat.entries()) {
    const mat = assets.surface(matKey);
    const im = new THREE.InstancedMesh(unitCyl, mat, list.length);
    im.castShadow = true;
    im.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(c.r, c.h, c.r);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    group.add(im);
  }

  return group;
}

export function createScenery(scene, map, assets, heightAt, sun = { x: 0.5, y: 0.7, z: 0.4 }) {
  const root = new THREE.Group();

  // 1. Chunked terrain
  const groundMat = createTerrainMaterial(map, assets, heightAt, sun);
  root.add(buildTerrainChunks(groundMat, heightAt));

  // 2. Road strip meshes
  const asphaltRoadMat = createRoadMaterial(assets);
  const runwayRoadMat = createRoadMaterial(assets, { runway: true });
  const gravelRoadMat = createRoadMaterial(assets, { gravel: true });

  for (const road of map.roads) {
    const geo = buildRoadRibbonGeometry(road, heightAt, map.roads);
    const mat =
      road.surface === 'cakil' ? gravelRoadMat
        : road.id === 'ucus-pisti' ? runwayRoadMat
          : asphaltRoadMat;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  // Skid pad painted circle at (-70, 0), radius 35 m
  const skidGeo = new THREE.RingGeometry(34.5, 35.0, 64);
  skidGeo.rotateX(-Math.PI / 2);
  const skidMat = new THREE.MeshStandardMaterial({
    color: 0xd8d2c2,
    roughness: 0.85,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const skidMesh = new THREE.Mesh(skidGeo, skidMat);
  skidMesh.position.set(-70, heightAt(-70, 0) + 0.04, 0);
  skidMesh.receiveShadow = true;
  root.add(skidMesh);

  // 3. Statics visuals
  root.add(buildStaticsVisuals(map, assets, heightAt));

  // 5. Distant hills
  root.add(buildDistantHills(groundMat, heightAt));

  scene.add(root);

  return root;
}
