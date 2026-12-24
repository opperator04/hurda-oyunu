import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createMap, N, CELL, SURFACES } from '../src/dunya/harita.js';
import { createGround } from '../src/fizik/zemin.js';
import { createVegetation, vegetationStatics } from '../src/dunya/bitki.js';

function fakePlants() {
  const texture = () => new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  const atlases = {
    bitki: { map: texture(), normalMap: texture() },
    agac: { map: texture(), normalMap: texture() },
  };
  const list = [];
  for (const [kind, count, width, height] of [
    ['cim', 3, 1, 0.5], ['ot', 2, 0.84, 0.62], ['cali', 4, 2.3, 1.9],
    ['diken', 3, 0.84, 0.62], ['fidan', 4, 2.1, 2.6],
  ]) {
    for (let i = 0; i < count; i++) {
      const u0 = (i % 4) / 4, v0 = Math.floor(list.length / 4) / 4;
      list.push({ name: kind + i, kind, atlas: 'bitki', width, height, u0, v0, u1: u0 + 0.25, v1: v0 + 0.25 });
    }
  }
  for (const [name, cols, v1, cv] of [['bahce', 4, 1, 0.25], ['cam', 8, 0.5, 0.25]]) {
    list.push({ name, kind: 'agac', atlas: 'agac', width: 5.9, height: 5.9, tall: 4.7, foot: 0.012, cols, u0: 0, v1, cu: 1 / cols, cv });
  }
  const rocks = {};
  for (const name of ['kaya1', 'kaya2', 'kaya3', 'tas1']) {
    const size = new THREE.Vector3(2, 0.9, 1.3);
    rocks[name] = { size, geometry: new THREE.BoxGeometry(...size), material: new THREE.MeshStandardMaterial() };
  }
  return { atlases, list, rocks };
}

const map = createMap();
const ground = createGround(map, { n: N, cell: CELL, surfaceNames: SURFACES });
const heightAt = ground.height;
const plants = fakePlants();
const config = { map, heightAt, plants, sunDirection: new THREE.Vector3(0.55, 0.62, 0.35).normalize() };
const flora = createVegetation(config);
const meadow = new THREE.Vector3(-305, 3, 300);
const meshes = flora.object.children, named = name => flora.object.getObjectByName(name);
const grass = meshes.filter(m => m.name === 'cim');
const dt = 1 / 60;
const count = () => grass.reduce((sum, mesh) => sum + mesh.count, 0);

function settle(target, pos) {
  for (let i = 0; i < 140; i++) target.update(dt, i * dt, pos, []);
}

function eachPosition(mesh, visit, stride = 1) {
  const data = mesh.instanceMatrix.array;
  for (let i = 0; i < mesh.count; i += stride) {
    visit(data[i * 16 + 12], data[i * 16 + 13], data[i * 16 + 14], i);
  }
}

function clear(x, z, gap) {
  assert.ok(Math.abs(x) > 130 || Math.abs(z) > 90);
  for (const s of map.spawns) assert.ok((x - s.x) ** 2 + (z - s.z) ** 2 >= 25);
  for (const s of map.statics) {
    const a = x - s.x, b = z - s.z;
    if (s.kind === 'cyl') assert.ok(a * a + b * b > s.r * s.r);
    else {
      const c = Math.cos(s.yaw), t = Math.sin(s.yaw);
      assert.ok(Math.abs(a * c - b * t) > s.hx || Math.abs(a * t + b * c) > s.hz);
    }
  }
  for (const { points, closed, width } of map.roads) {
    const end = closed ? points.length : points.length - 1;
    for (let i = 0; i < end; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const u = b.x - a.x, v = b.z - a.z;
      const k = Math.max(0, Math.min(1, ((x - a.x) * u + (z - a.z) * v) / (u * u + v * v || 1)));
      const d2 = (x - a.x - k * u) ** 2 + (z - a.z - k * v) ** 2;
      assert.ok(d2 >= (width / 2 + gap) ** 2);
    }
  }
}

function shaderFor(material, depth = false) {
  const source = depth ? THREE.ShaderLib.depth : THREE.ShaderLib.standard;
  const shader = { ...source, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
}

test('seeded worker shapes and visible trunk/rock centres match, without mutating the map', () => {
  const worker = vegetationStatics(map, heightAt);
  assert.deepEqual(worker, flora.statics);
  assert.deepEqual(worker, vegetationStatics(map, heightAt));
  const trees = worker.filter(s => s.kind === 'cyl'), rocks = worker.filter(s => s.kind === 'box');
  assert.ok(trees.length >= 140 && trees.length <= 220);
  assert.ok(rocks.length >= 60 && rocks.length <= 90);
  assert.equal(named('agac').count, trees.length);
  assert.ok(trees.filter(s => s.x < -315 && s.z > -340 && s.z < -280).length > 20);
  const matrix = new THREE.Matrix4(), size = new THREE.Vector3();
  for (const [i, s] of trees.entries()) {
    named('agac').getMatrixAt(i, matrix);
    const m = matrix.elements;
    assert.ok(s.r >= 0.18 && s.r <= 0.35 && s.surface === 'ahsap');
    assert.ok(m[5] >= 4 && m[5] <= 7);
    assert.ok(Math.hypot(m[12] - s.x, m[13] + s.h / 2 - s.y, m[14] - s.z) < 0.0001);
  }
  for (const [i, s] of rocks.entries()) {
    const mesh = named('kaya' + (i % 3 + 1));
    mesh.getMatrixAt(Math.floor(i / 3), matrix);
    size.setFromMatrixScale(matrix).multiply(plants.rocks[mesh.name].size);
    assert.ok(size.distanceTo(new THREE.Vector3(2 * s.hx, 2 * s.hy, 2 * s.hz)) < 0.0001);
    assert.ok(new THREE.Vector3().setFromMatrixPosition(matrix).distanceTo(s) < 0.0001);
    assert.ok(s.y - s.hy < heightAt(s.x, s.z) && s.surface === 'kaya');
  }
  assert.equal(map.statics.some(s => worker.includes(s)), false);
});

test('map-wide vegetation, stones and grass respect road, surface, slope and obstacle masks', () => {
  for (const mesh of meshes) {
    if (mesh.name === 'cim' || mesh.name === 'tas1') continue;
    eachPosition(mesh, (x, y, z) => {
      clear(x, z, 3);
      assert.ok(!['asfalt', 'beton', 'cakil'].includes(SURFACES[ground.surface(x, z)]));
    });
  }
  const stones = named('tas1');
  let samples = 0;
  for (const [x, z] of [[-330, -400], [335, -416], [255, 180], [0, 0], [-228, 145]]) {
    const camera = new THREE.Vector3(x, 10, z);
    settle(flora, camera);
    eachPosition(stones, (a, y, b) => {
      assert.ok(Math.hypot(a - x, b - z) <= 90);
      clear(a, b, 3);
      samples++;
    });
    for (const mesh of grass) eachPosition(mesh, (a, y, b, i) => {
      assert.ok(['cim', 'toprak', 'kum'].includes(SURFACES[ground.surface(a, b)]));
      const { h, gx, gz } = ground.sample(a, b);
      assert.ok(Math.abs(h - y - 0.034) < 0.001);
      assert.ok(1 / Math.hypot(1, gx, gz) >= 0.8, 'steep grass at ' + a + ', ' + b);
      if (i % 173 === 0) clear(a, b, 0.4);
    });
  }
  assert.ok(samples > 0);
});

test('quality changes density and radius, high fills the meadow under budget', () => {
  let high;
  for (const [quality, fraction, radius] of [['yuksek', 1, 110], ['orta', 0.60, 80], ['dusuk', 0.25, 45]]) {
    flora.setQuality(quality);
    settle(flora, meadow);
    let nearby = 0, visible = 0;
    for (const mesh of grass) {
      const { fadeRange } = shaderFor(mesh.material).uniforms;
      assert.ok(fadeRange.value.y <= radius);
      eachPosition(mesh, (x, y, z) => {
        const d = Math.hypot(x - meadow.x, z - meadow.z);
        if (d <= 15) nearby++;
        if (d <= fadeRange.value.y) visible++;
      });
    }
    if (fraction === 1) {
      high = nearby;
      assert.ok(visible >= 45000);
      assert.ok(grass.reduce((n, m) => n + m.count * m.geometry.index.count / 3, 0) <= 700000);
      // Use production glb triangle counts, not the test boxes.
      const sizes = { kaya1: 3500, kaya2: 4000, kaya3: 3000, tas1: 500 };
      const triangles = meshes.reduce((n, m) => n + m.count * (sizes[m.name] || m.geometry.index.count / 3), 0);
      assert.ok(triangles < 1100000);
      assert.ok(meshes.length + meshes.filter(m => m.castShadow).length <= 16);
    }
    assert.ok(Math.abs(nearby / high - fraction) < 0.04);
    assert.equal(Math.max(...grass.map(m => shaderFor(m.material).uniforms.fadeRange.value.y)), radius);
  }
  flora.setQuality('yuksek');
});

test('every tree uses one species strip and its card stands on the trunk foot', () => {
  const mesh = named('agac'), a = mesh.geometry.attributes.rectA, b = mesh.geometry.attributes.rectB, used = new Set();
  for (let i = 0; i < mesh.count; i++) {
    const s = plants.list.find(v => v.kind === 'agac' && v.v1 === a.getY(i));
    assert.ok(s);
    used.add(s.name);
    assert.deepEqual([a.getX(i), a.getZ(i), a.getW(i), b.getW(i)], [s.u0, s.cu, s.cv, s.cols]);
    assert.ok(a.getY(i) - a.getW(i) * (8 / s.cols) >= 0);
    // Kartın boyu ölçekle çarpılınca ağacın gerçek boyunu verir.
    assert.ok(Math.abs(b.getY(i) - s.height / s.tall) < 1e-6 && Math.abs(b.getZ(i) - s.foot * s.height / s.tall) < 1e-6);
  }
  assert.equal(used.size, 2);
  const { vertexShader, fragmentShader } = shaderFor(mesh.material), depth = shaderFor(mesh.customDepthMaterial, true);
  assert.match(vertexShader, /cameraPosition\.xz - instanceMatrix/);
  assert.match(depth.vertexShader, /toViewer = plantSun\.xz/);
  assert.match(fragmentShader, /texture2D\(plantNormals, treeUv\)/);
});

test('atlas cards use standard lighting, view normals, wind and matching cutout shadows', () => {
  for (const name of ['cim', 'diken', 'cali', 'fidan', 'agac']) {
    const mesh = named(name), mat = mesh.material;
    assert.ok(mat.isMeshStandardMaterial && mat.alphaToCoverage && mesh.receiveShadow);
    assert.ok(mesh.geometry.index.count / 3 >= (name === 'agac' ? 24 : name === 'cim' ? 4 : 24));
    assert.equal(mesh.castShadow, name === 'fidan' || name === 'agac');
    const { vertexShader, fragmentShader, uniforms } = shaderFor(mat);
    assert.match(vertexShader, /blade \* blade/);
    assert.match(fragmentShader, /mat3\(rightAxis, vCardUp, forwardAxis \* faceDirection\)/);
    assert.match(fragmentShader, name === 'agac' ? /fwidth\(viewA\.a\)/ : /fwidth\(a\)/);
    assert.match(fragmentShader, /#include <lights_fragment_begin>/);
    assert.equal(uniforms.plantNormals.value, plants.atlases[name === 'agac' ? 'agac' : 'bitki'].normalMap);
    if (mesh.castShadow) {
      const depth = shaderFor(mesh.customDepthMaterial, true);
      assert.equal(mesh.customDepthMaterial.map, mat.map);
      assert.equal(depth.uniforms.plantTime, uniforms.plantTime);
      assert.match(depth.vertexShader, /float gust/);
      assert.match(depth.fragmentShader, /#include <alphatest_fragment>/);
    }
  }
});

test('a 60 m/s flight keeps both disks populated, stable and finite', t => {
  const camera = new THREE.Vector3(-372, 5, 335);
  settle(flora, camera);
  const reference = createVegetation(config);
  const costs = [];
  for (let frame = 0; frame < 420; frame++) {
    camera.x += 1;
    const start = performance.now();
    flora.update(dt, frame * dt, camera, []);
    costs.push(performance.now() - start);
    for (const mesh of grass) {
      for (const attr of [mesh.instanceMatrix, mesh.instanceColor, mesh.geometry.attributes.rectA]) {
        attr.onUploadCallback();
        attr.clearUpdateRanges();
      }
    }
    if (frame % 60 !== 59) continue;
    assert.ok(count() >= 45000);
    // Independently fill from a stationary camera and compare every root,
    // including the leading edge that would be missing if the queue lagged.
    settle(reference, camera);
    const fresh = reference.object.children.filter(m => m.name === 'cim');
    for (const [i, mesh] of grass.entries()) {
      const roots = new Set();
      eachPosition(mesh, (x, y, z) => roots.add(x * 65536 + z));
      assert.equal(roots.size, mesh.count);
      eachPosition(fresh[i], (x, y, z) => assert.ok(roots.has(x * 65536 + z)));
      assert.equal(mesh.count, fresh[i].count);
    }
  }
  for (const mesh of meshes) {
    assert.ok(mesh.instanceMatrix.array.subarray(0, 16 * mesh.count).every(Number.isFinite));
    if (mesh.instanceColor) assert.ok(mesh.instanceColor.array.subarray(0, 3 * mesh.count).every(Number.isFinite));
  }
  costs.sort((a, b) => a - b);
  const p99 = costs[Math.floor(costs.length * 0.99)];
  t.diagnostic('flight p99 ' + p99.toFixed(3) + ' ms');
  assert.ok(p99 < 1.5);
});

test('wheel and chassis press real tuft roots, tracks stay fixed and decay, steady updates are cheap', t => {
  settle(flora, meadow);
  const { uniforms, vertexShader } = shaderFor(grass[0].material);
  assert.match(vertexShader, /transformed.y \*= 1.0 - 0.86 \* pressure/);
  const pixels = uniforms.tracks.value.image.data;
  const strength = (x, z) => pixels[4 * ((Math.floor(x * 4) & 255) + 256 * (Math.floor(z * 4) & 255)) + 2];
  let root;
  eachPosition(grass[0], (x, y, z) => {
    if (!root && Math.hypot(x - meadow.x, z - meadow.z) < 3) root = new THREE.Vector3(x, y, z);
  });
  assert.ok(root);
  const car = { pos: root.clone().add(new THREE.Vector3(0.8, 0.7, 1.4)),
    speed: 0, fwd: new THREE.Vector3(0, 0, 1), wheels: [{ pos: root }] };
  const cars = [car], versions = grass.map(m => m.instanceMatrix.version);
  const start = performance.now();
  for (let i = 0; i < 1800; i++) flora.update(dt, 10 + i * dt, meadow, cars);
  const mean = (performance.now() - start) / 1800;
  t.diagnostic('steady with car ' + mean.toFixed(4) + ' ms');
  assert.ok(mean < 0.3);
  assert.deepEqual(grass.map(m => m.instanceMatrix.version), versions);
  const pressed = strength(root.x, root.z);
  assert.ok(pressed >= 225);
  assert.ok(strength(car.pos.x, car.pos.z) > 120);
  assert.equal(strength(root.x - 3, root.z), 0);
  const moved = meadow.clone().add(new THREE.Vector3(4, 0, -7));
  flora.update(10, 50, moved, []);
  assert.ok(Math.abs(strength(root.x, root.z) - pressed / 2) < 5);
  flora.update(11, 61, moved, []);
  assert.equal(strength(root.x, root.z), 0);
  flora.update(dt, 62, moved, cars);
  moved.x += 64;
  flora.update(dt, 63, moved, []);
  assert.equal(strength(root.x + 64, root.z), 0);
});
