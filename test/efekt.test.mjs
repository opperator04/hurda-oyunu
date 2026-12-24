import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEffects } from '../src/efekt.js';

function makeRng(seed = 1234567) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function makeCar(id, x, z, speed = 20, opts = {}) {
  return {
    id,
    player: id === 0,
    pos: new THREE.Vector3(x, 0.5, z),
    vel: new THREE.Vector3(0, 0, speed),
    fwd: new THREE.Vector3(0, 0, 1),
    up: new THREE.Vector3(0, 1, 0),
    speed,
    throttle: opts.throttle ?? 0.8,
    rpm: opts.rpm ?? 6500,
    maxRpm: 7500,
    gear: 3,
    boost: 0,
    limiter: opts.limiter ?? false,
    ignition: true,
    stalled: false,
    coolant: opts.coolant ?? 90,
    engineDamage: opts.engineDamage ?? 0,
    brakeTemp: new Float64Array(4),
    hood: new THREE.Vector3(x, 0.9, z + 1.4),
    exhaust: new THREE.Vector3(x - 0.5, 0.3, z - 2.0),
    asleep: false,
    wheels: [
      { pos: new THREE.Vector3(x + 0.8, 0, z + 1.3), lateral: new THREE.Vector3(1, 0, 0), width: 0.24, load: 3800, sliding: opts.sliding ?? 0, surface: opts.surface ?? 0, contact: true, burst: false, omega: speed / 0.32 },
      { pos: new THREE.Vector3(x - 0.8, 0, z + 1.3), lateral: new THREE.Vector3(1, 0, 0), width: 0.24, load: 3800, sliding: opts.sliding ?? 0, surface: opts.surface ?? 0, contact: true, burst: false, omega: speed / 0.32 },
      { pos: new THREE.Vector3(x + 0.8, 0, z - 1.3), lateral: new THREE.Vector3(1, 0, 0), width: 0.24, load: 4100, sliding: opts.sliding ?? 0, surface: opts.surface ?? 0, contact: true, burst: opts.burst ?? false, omega: speed / 0.32 },
      { pos: new THREE.Vector3(x - 0.8, 0, z - 1.3), lateral: new THREE.Vector3(1, 0, 0), width: 0.24, load: 4100, sliding: opts.sliding ?? 0, surface: opts.surface ?? 0, contact: true, burst: false, omega: speed / 0.32 },
    ],
  };
}

function assertAllFinite(arr, count, label) {
  for (let i = 0; i < count; i++) {
    assert.ok(Number.isFinite(arr[i]), `${label}[${i}] is not finite: ${arr[i]}`);
  }
}

test('API shape, draw call budget (<= 8), and shader chunks', () => {
  const scene = new THREE.Scene();
  const fx = createEffects(scene, {
    heightAt: () => 0,
    sunDirection: new THREE.Vector3(0.55, 0.62, 0.35),
  });

  assert.equal(typeof fx.events, 'function');
  assert.equal(typeof fx.update, 'function');
  assert.equal(typeof fx.clear, 'function');
  assert.equal(typeof fx.setQuality, 'function');

  assert.ok(scene.children.length >= 1 && scene.children.length <= 8, `Expected <= 8 draw calls, got ${scene.children.length}`);
  for (const child of scene.children) {
    assert.ok(child.isMesh, 'Effect child must be a Mesh');
    assert.ok(child.material.isShaderMaterial, 'Effect material must be ShaderMaterial');
    assert.ok(child.material.fog, 'ShaderMaterial must enable fog');
    assert.ok(child.material.toneMapped, 'ShaderMaterial must enable toneMapped');
    assert.ok(child.material.fragmentShader.includes('#include <fog_fragment>'));
    assert.ok(child.material.fragmentShader.includes('#include <tonemapping_fragment>'));
    assert.ok(child.material.fragmentShader.includes('#include <colorspace_fragment>'));
  }
});

test('survives 20 s of random events and moving cars without NaN or unbounded growth', () => {
  const scene = new THREE.Scene();
  const heightAt = (x, z) => Math.sin(x * 0.03) * 0.8 + Math.cos(z * 0.03) * 0.8;
  const fx = createEffects(scene, { heightAt, sunDirection: new THREE.Vector3(0.55, 0.62, 0.35) });
  const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1000);
  camera.position.set(0, 8, -15);

  const rand = makeRng(42);
  const evtBuf = new Float32Array(16 * 8);
  const cars = [
    makeCar(0, 0, 0, 28, { sliding: 6, surface: 0, coolant: 118, engineDamage: 0.97, limiter: true }),
    makeCar(1, 10, 5, 22, { sliding: 4, surface: 3, burst: true }),
  ];

  const dt = 1 / 60;
  for (let frame = 0; frame < 1200; frame++) {
    const evtCount = (rand() * 8) | 0;
    for (let e = 0; e < evtCount; e++) {
      const o = e * 8;
      evtBuf[o] = (rand() - 0.5) * 40;
      evtBuf[o + 1] = heightAt(evtBuf[o], 0) + 0.3;
      evtBuf[o + 2] = (rand() - 0.5) * 40;
      evtBuf[o + 3] = (rand() * 5) | 0; // 0..4
      evtBuf[o + 4] = 10 + rand() * 350;
      evtBuf[o + 5] = rand() * 25;
      evtBuf[o + 6] = (rand() * 7) | 0;
      evtBuf[o + 7] = (rand() * 2) | 0;
    }
    fx.events(evtBuf, evtCount);

    for (const car of cars) {
      car.pos.z += car.speed * dt;
      if (car.pos.z > 200) car.pos.z -= 400;
      car.hood.z = car.pos.z + 1.4;
      car.exhaust.z = car.pos.z - 2.0;
      for (let w = 0; w < 4; w++) {
        car.wheels[w].pos.z = car.pos.z + (w < 2 ? 1.3 : -1.3);
        car.wheels[w].pos.y = heightAt(car.wheels[w].pos.x, car.wheels[w].pos.z);
        car.wheels[w].surface = ((frame / 180) | 0) % 7;
      }
    }
    fx.update(dt, cars, camera);
  }

  const smokeMesh = scene.getObjectByName('efekt-duman');
  const sparkMesh = scene.getObjectByName('efekt-kivilcim');
  const debrisMesh = scene.getObjectByName('efekt-dokuntu');
  const skidMesh = scene.getObjectByName('efekt-teker-izi');

  assert.ok(smokeMesh.geometry.instanceCount <= 680);
  assert.ok(sparkMesh.geometry.instanceCount <= 420);
  assert.ok(debrisMesh.geometry.instanceCount <= 320);
  assert.ok(skidMesh.geometry.drawRange.count <= 2048 * 6);
  assert.ok(skidMesh.geometry.drawRange.count > 0);

  assertAllFinite(smokeMesh.geometry.getAttribute('aPosSize').array, smokeMesh.geometry.instanceCount * 4, 'smoke.aPosSize');
  assertAllFinite(smokeMesh.geometry.getAttribute('aColorAlpha').array, smokeMesh.geometry.instanceCount * 4, 'smoke.aColorAlpha');
  assertAllFinite(sparkMesh.geometry.getAttribute('aPosScale').array, sparkMesh.geometry.instanceCount * 4, 'spark.aPosScale');
  assertAllFinite(sparkMesh.geometry.getAttribute('aColorHdr').array, sparkMesh.geometry.instanceCount * 4, 'spark.aColorHdr');
  assertAllFinite(debrisMesh.geometry.getAttribute('aPosScale').array, debrisMesh.geometry.instanceCount * 4, 'debris.aPosScale');
  assertAllFinite(debrisMesh.geometry.getAttribute('aQuat').array, debrisMesh.geometry.instanceCount * 4, 'debris.aQuat');
  assertAllFinite(skidMesh.geometry.getAttribute('position').array, (skidMesh.geometry.drawRange.count / 6) * 12, 'skid.position');
});

test('skid ribbon continuity at 60 m/s with dt = 1/60 and >= 1500 segments capacity', () => {
  const scene = new THREE.Scene();
  const heightAt = (x, z) => Math.sin(z * 0.08) * 0.4;
  const fx = createEffects(scene, { heightAt });
  const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1000);

  // Single-wheel car moving at 60 m/s
  const car = {
    id: 99,
    pos: new THREE.Vector3(0, 0.5, 0),
    vel: new THREE.Vector3(0, 0, 60),
    fwd: new THREE.Vector3(0, 0, 1),
    up: new THREE.Vector3(0, 1, 0),
    speed: 60,
    ignition: false,
    stalled: true,
    coolant: 90,
    engineDamage: 0,
    wheels: [
      { pos: new THREE.Vector3(0, 0, 0), lateral: new THREE.Vector3(1, 0, 0), width: 0.24, load: 4500, sliding: 12, surface: 0, contact: true, burst: false, omega: 0 },
    ],
  };

  const dt = 1 / 60;
  for (let i = 0; i < 30; i++) {
    car.pos.z = i * 60 * dt;
    car.wheels[0].pos.z = car.pos.z;
    car.wheels[0].pos.y = heightAt(0, car.pos.z);
    fx.update(dt, [car], camera);
  }

  const skidMesh = scene.getObjectByName('efekt-teker-izi');
  const segCount = skidMesh.geometry.drawRange.count / 6;
  assert.ok(segCount >= 28, `Expected continuous segments at 60 m/s, got ${segCount}`);
  assert.ok(skidMesh.geometry.getAttribute('position').array.length / 12 >= 1500, 'Skid ring buffer must hold >= 1500 segments');

  // Verify segment i end vertices match segment i+1 start vertices (no gaps)
  const pos = skidMesh.geometry.getAttribute('position').array;
  for (let s = 0; s < segCount - 1; s++) {
    const a = s * 12;
    const b = (s + 1) * 12;
    // end-left (vertex 3: +9,+10,+11) vs next start-left (vertex 0: +0,+1,+2)
    const gapL = Math.hypot(pos[a + 9] - pos[b], pos[a + 10] - pos[b + 1], pos[a + 11] - pos[b + 2]);
    // end-right (vertex 2: +6,+7,+8) vs next start-right (vertex 1: +3,+4,+5)
    const gapR = Math.hypot(pos[a + 6] - pos[b + 3], pos[a + 7] - pos[b + 4], pos[a + 8] - pos[b + 5]);
    assert.ok(gapL < 1e-4, `Skid gap left between seg ${s} and ${s + 1}: ${gapL}`);
    assert.ok(gapR < 1e-4, `Skid gap right between seg ${s} and ${s + 1}: ${gapR}`);
  }
});

test('setQuality scales counts and clear() empties everything', () => {
  const scene = new THREE.Scene();
  const fx = createEffects(scene, { heightAt: () => 0 });
  const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1000);
  const car = makeCar(0, 0, 0, 30, { sliding: 10, surface: 0, coolant: 120, engineDamage: 0.99, limiter: true });

  fx.setQuality('dusuk');
  const evt = new Float32Array([0, 0.5, 0, 0, 300, 10, 0, 0, 0, 0.5, 0, 3, 100, 0, 3, 0]);
  for (let i = 0; i < 60; i++) {
    fx.events(evt, 2);
    car.pos.z += 0.5;
    car.wheels.forEach((w, idx) => { w.pos.z = car.pos.z + (idx < 2 ? 1.3 : -1.3); });
    fx.update(1 / 60, [car], camera);
  }

  const smokeMesh = scene.getObjectByName('efekt-duman');
  const sparkMesh = scene.getObjectByName('efekt-kivilcim');
  const debrisMesh = scene.getObjectByName('efekt-dokuntu');
  const skidMesh = scene.getObjectByName('efekt-teker-izi');

  assert.ok(smokeMesh.geometry.instanceCount <= 220);
  assert.ok(sparkMesh.geometry.instanceCount <= 140);
  assert.ok(debrisMesh.geometry.instanceCount <= 100);
  assert.ok(smokeMesh.geometry.instanceCount > 0);
  assert.ok(debrisMesh.geometry.instanceCount > 0);
  assert.ok(skidMesh.geometry.drawRange.count > 0);

  fx.clear();
  assert.equal(smokeMesh.geometry.instanceCount, 0);
  assert.equal(sparkMesh.geometry.instanceCount, 0);
  assert.equal(debrisMesh.geometry.instanceCount, 0);
  assert.equal(skidMesh.geometry.drawRange.count, 0);
});

test('performance: update averages under 1 ms with 4 active cars', () => {
  const scene = new THREE.Scene();
  const heightAt = (x, z) => Math.sin(x * 0.02) * 0.5;
  const fx = createEffects(scene, { heightAt });
  const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1000);
  camera.position.set(0, 12, -25);

  const cars = [
    makeCar(0, -10, 0, 32, { sliding: 8, surface: 0, coolant: 116, limiter: true }),
    makeCar(1, -3, 5, 26, { sliding: 5, surface: 3, engineDamage: 0.96 }),
    makeCar(2, 4, -5, 29, { sliding: 6, surface: 4 }),
    makeCar(3, 12, 2, 24, { sliding: 4, surface: 2, burst: true }),
  ];

  const dt = 1 / 60;
  for (let i = 0; i < 60; i++) {
    for (const c of cars) {
      c.pos.z += c.speed * dt;
      c.hood.z = c.pos.z + 1.4;
      c.exhaust.z = c.pos.z - 2.0;
      for (let w = 0; w < 4; w++) c.wheels[w].pos.z = c.pos.z + (w < 2 ? 1.3 : -1.3);
    }
    fx.update(dt, cars, camera);
  }

  const frames = 300;
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    for (const c of cars) {
      c.pos.z += c.speed * dt;
      if (c.pos.z > 200) c.pos.z -= 400;
      c.hood.z = c.pos.z + 1.4;
      c.exhaust.z = c.pos.z - 2.0;
      for (let w = 0; w < 4; w++) c.wheels[w].pos.z = c.pos.z + (w < 2 ? 1.3 : -1.3);
    }
    fx.update(dt, cars, camera);
  }
  const avgMs = (performance.now() - t0) / frames;
  assert.ok(avgMs < 1.0, `Expected update < 1.0 ms avg with 4 cars, got ${avgMs.toFixed(3)} ms`);
});

function advance(fx, seconds, cars = []) {
  for (let i = 0; i < Math.round(seconds * 30); i++) fx.update(1 / 30, cars);
}

test('tempered glass scales with area and quality, follows its own car, bounces and stays put', () => {
  const scene = new THREE.Scene(), fx = createEffects(scene);
  const glass = scene.getObjectByName('efekt-cam').geometry;
  const cars = [makeCar(1, 0, 0, -9), makeCar(7, 0, 0, 0)];
  cars[1].vel.set(12, 0, 0);
  const event = new Float32Array([0, 1.3, 0, 5, 0.9, 12, 0, 7]);
  function shatter(area, quality) {
    fx.clear();
    fx.setQuality(quality);
    event[1] = 1.3;
    event[4] = area;
    fx.events(event, 1);
    event.fill(0, 0, 3); // the worker buffer is reusable
    advance(fx, 0.1, cars);
    return glass.instanceCount;
  }
  const low = shatter(0.9, 'dusuk');
  const small = shatter(0.2, 'yuksek');
  const count = shatter(0.9, 'yuksek');
  assert.ok(small >= 80 && low >= 80 && count > low && count > small * 1.5);
  const p = glass.attributes.aPosScale;
  let clusters = 0, x = 0;
  for (let i = 0; i < count; i++) {
    const width = p.getW(i);
    assert.ok(width >= 0.004 && width <= 0.040);
    if (width > 0.012) clusters++;
    x += p.getX(i);
  }
  assert.ok(clusters > 0 && clusters < count * 0.08);
  assert.ok(x / count > 0.85);
  let bounces = 0, falling = false;
  for (let i = 0; i < 90; i++) {
    const y = p.getY(0);
    advance(fx, 1 / 30);
    if (p.getY(0) < y) falling = true;
    if (falling && p.getY(0) > y + 0.001) { bounces++; falling = false; }
  }
  assert.ok(bounces >= 1 && bounces <= 2);
  const settled = p.array.slice(0, count * 4);
  for (let i = 0; i < count; i++) assert.ok(p.getY(i) >= 0 && p.getY(i) < 0.021);
  advance(fx, 60);
  assert.equal(glass.instanceCount, count);
  assert.deepEqual(p.array.subarray(0, count * 4), settled);
});

test('hard hits scatter limited parts that settle flat on sloped terrain, dust clears by 0.7 s', () => {
  const scene = new THREE.Scene(), heightAt = (x, z) => 2 + 0.18 * x - 0.09 * z;
  const fx = createEffects(scene, { heightAt });
  const pieces = scene.getObjectByName('efekt-parca').geometry;
  const dust = scene.getObjectByName('efekt-duman').geometry;
  const hit = power => fx.events([0, 2.6, 0, 0, power, 0, 3, 1], 1);
  hit(45);
  advance(fx, 0.1);
  assert.equal(pieces.instanceCount, 0);
  hit(140);
  advance(fx, 0.1);
  const moderate = pieces.instanceCount;
  fx.clear();
  hit(400);
  advance(fx, 0.1);
  assert.ok(moderate > 0 && pieces.instanceCount > moderate);
  for (let i = 0; i < 300; i++) hit(400);
  advance(fx, 0.1);
  const count = pieces.instanceCount;
  assert.ok(count <= 20);
  assert.ok(dust.instanceCount > 0 && dust.instanceCount <= 20);
  advance(fx, 0.6);
  assert.equal(dust.instanceCount, 0);
  advance(fx, 3);
  const p = pieces.attributes.aPosScale, q = pieces.attributes.aQuat;
  const normal = new THREE.Vector3(-0.18, 1, 0.09).normalize();
  for (let i = 0; i < count; i++) {
    const height = p.getY(i) - heightAt(p.getX(i), p.getZ(i));
    assert.ok(height >= 0 && height < 0.025);
    assert.ok(p.getW(i) >= 0.06 && p.getW(i) <= 0.30);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().fromArray(q.array, 4 * i));
    assert.ok(up.dot(normal) > 0.9999);
  }
  const resting = p.array.slice(0, count * 4);
  advance(fx, 60);
  assert.equal(pieces.instanceCount, count);
  assert.deepEqual(p.array.subarray(0, count * 4), resting);
  advance(fx, 40);
  assert.equal(pieces.instanceCount, 0);
});

test('coolant falls, pools on the slope, saturates and leaves a persistent trail', () => {
  const scene = new THREE.Scene(), heightAt = (x, z) => x * 0.1 - z * 0.05;
  const fx = createEffects(scene, { heightAt });
  const car = makeCar(1, 0, 0, 0);
  car.ignition = false;
  const drops = scene.getObjectByName('efekt-damla').geometry;
  const wet = scene.getObjectByName('efekt-birikinti').geometry;
  const smoke = scene.getObjectByName('efekt-duman').geometry;
  advance(fx, 1, [car]);
  assert.equal(drops.instanceCount + wet.instanceCount + smoke.instanceCount, 0);
  car.leak = 1;
  advance(fx, 0.2, [car]);
  assert.ok(drops.instanceCount && smoke.instanceCount);
  assert.equal(wet.instanceCount, 0);
  advance(fx, 1, [car]);
  assert.equal(wet.instanceCount, 1);
  const p = wet.attributes.aPosScale, slope = wet.attributes.aSlope;
  const initial = p.getW(0);
  assert.ok(initial > 0 && initial < 0.4);
  assert.ok(Math.abs(p.getY(0) - heightAt(p.getX(0), p.getZ(0))) < 0.015);
  assert.ok(Math.abs(slope.getX(0) - 0.1) < 1e-4 && Math.abs(slope.getY(0) + 0.05) < 1e-4);
  advance(fx, 6, [car]);
  assert.ok(p.getW(0) > initial);
  advance(fx, 25, [car]);
  assert.equal(wet.instanceCount, 1);
  assert.ok(p.getW(0) > 0.68 && p.getW(0) <= 0.75);
  car.vel.x = 3;
  for (let i = 0; i < 50; i++) {
    car.hood.x += 0.1;
    advance(fx, 1 / 30, [car]);
  }
  car.leak = 0;
  advance(fx, 2, [car]);
  assert.equal(drops.instanceCount, 0);
  const count = wet.instanceCount;
  assert.ok(count > 5 && p.getX(count - 1) > 4);
  advance(fx, 90);
  assert.equal(wet.instanceCount, count);
  advance(fx, 40);
  assert.equal(wet.instanceCount, 0);
});

test('cabin switch covers all flying particles, clear also discards queued windows and leaks', () => {
  const scene = new THREE.Scene(), fx = createEffects(scene);
  const car = makeCar(2, 0, 0, 0);
  car.leak = 1;
  const events = [0, 1, 0, 5, 0.6, 0, 0, 2, 0, 0.6, 0, 0, 300, 2, 0, 2];
  fx.events(events, 2);
  advance(fx, 1, [car]);
  fx.setInside(true);
  for (const name of ['efekt-cam', 'efekt-parca', 'efekt-damla']) {
    const mesh = scene.getObjectByName(name);
    assert.ok(mesh.geometry.instanceCount > 0);
    assert.ok(mesh.material.uniforms.kabin.value > 0);
  }
  fx.events(events, 2);
  fx.clear();
  advance(fx, 1);
  for (const mesh of scene.children) {
    const g = mesh.geometry;
    assert.equal(g.isInstancedBufferGeometry ? g.instanceCount : g.drawRange.count, 0, mesh.name);
  }
});

test('a wall strike clears lingering brake smoke only at the crash', () => {
  const scene = new THREE.Scene(), fx = createEffects(scene);
  const cars = [makeCar(1, 0, 0, 0, { sliding: 15 }), makeCar(2, 20, 0, 0, { sliding: 15 })];
  for (const car of cars) car.ignition = false;
  advance(fx, 0.3, cars);
  const smoke = scene.getObjectByName('efekt-duman').geometry;
  assert.ok(smoke.instanceCount > 0);
  fx.events([0, 0.45, 1, 0, 330, 0, 10, 1], 1);
  for (const car of cars) for (const wh of car.wheels) wh.sliding = 0;
  advance(fx, 0.7, cars);
  assert.ok(smoke.instanceCount > 0);
  for (let i = 0; i < smoke.instanceCount; i++) assert.ok(smoke.attributes.aPosSize.getX(i) > 10);
});
