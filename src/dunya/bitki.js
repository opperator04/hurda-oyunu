// Vegetation and scree for the steppe. The physics bundle keeps only the
// deterministic layout below. Keep all Three.js construction in render helpers.
import * as THREE from 'three';
import { CELL, N, SURFACES } from './harita.js';
import { clamp, createRng, noise2D } from './zemin.js';

const HALF = (N - 1) * CELL / 2;
const GRASS = SURFACES.indexOf('cim'), EARTH = SURFACES.indexOf('toprak');
const SAND = SURFACES.indexOf('kum'), ROCK = SURFACES.indexOf('kaya');
const TAU = 2 * Math.PI;

function sq(x) { return x * x; }

function surfaceAt(map, x, z) {
  return map.surfaces[Math.round((z + HALF) / CELL) * N + Math.round((x + HALF) / CELL)];
}

// Broad phase shared by the offline layout and the streaming grass. Only a
// few segments/footprints can reach any given bucket. Distances are in metres
// from the road edge, including the closing segment of a circuit.
function habitat(map, heightAt) {
  const stride = Math.ceil(2 * HALF / 12) + 1;
  const roads = new Array(stride * stride), obstacles = new Array(stride * stride);
  const cell = x => clamp(Math.floor((x + HALF) / 12), 0, stride - 1);
  function insert(grid, x, z, rx, rz, item) {
    for (let j = cell(z - rz); j <= cell(z + rz); j++) {
      for (let i = cell(x - rx); i <= cell(x + rx); i++) {
        (grid[j * stride + i] ??= []).push(item);
      }
    }
  }
  function segment(x, z, bx, bz, r) {
    const dx = bx - x, dz = bz - z;
    const inv = 1 / (dx * dx + dz * dz);
    if (!Number.isFinite(inv)) return;
    insert(roads, x + dx / 2, z + dz / 2, Math.abs(dx) / 2 + r + 8, Math.abs(dz) / 2 + r + 8,
      { x, z, dx, dz, r, inv });
  }
  for (const { points, closed, width } of map.roads) {
    for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      segment(a.x, a.z, b.x, b.z, width / 2);
    }
  }
  // The village lanes are painted straight onto the surface grid in harita.js.
  for (const x of [-385, -330, -275]) segment(x, -455, x, -345, 4);
  for (const z of [-428, -372]) segment(-425, z, -235, z, 4);

  function verge(x, z) {
    const list = roads[cell(z) * stride + cell(x)];
    let d = 8;
    if (list) for (let i = 0; i < list.length; i++) {
      const s = list[i], a = x - s.x, b = z - s.z;
      const t = clamp((a * s.dx + b * s.dz) * s.inv, 0, 1);
      d = Math.min(d, Math.sqrt(sq(a - t * s.dx) + sq(b - t * s.dz)) - s.r);
    }
    return d;
  }
  function block(s, margin = 0) {
    const { x, z, yaw = 0, pitch = 0, roll = 0 } = s;
    const r = s.r || 0;
    // Project pitch and roll onto the ground before undoing yaw.
    const hx = r || s.hx * Math.abs(Math.cos(roll)) + s.hy * Math.abs(Math.sin(roll));
    const hz = r || s.hz * Math.abs(Math.cos(pitch)) +
      Math.abs(Math.sin(pitch)) * (s.hy * Math.abs(Math.cos(roll)) + s.hx * Math.abs(Math.sin(roll)));
    const radius = Math.hypot(hx, hz) + margin + 5;
    insert(obstacles, x, z, radius, radius, { x, z, hx, hz, r, margin, c: Math.cos(yaw), s: Math.sin(yaw) });
  }
  for (const s of map.statics) block(s);
  for (const s of map.spawns) block({ x: s.x, z: s.z, r: 5 });
  block({ x: 0, z: 0, hx: 130, hz: 90, hy: 0 });

  function blocked(x, z, pad) {
    const list = obstacles[cell(z) * stride + cell(x)];
    if (list) for (let i = 0; i < list.length; i++) {
      const o = list[i], dx = x - o.x, dz = z - o.z, p = pad + o.margin;
      if (o.r ? dx * dx + dz * dz < sq(o.r + p) :
        Math.abs(dx * o.c - dz * o.s) < o.hx + p && Math.abs(dx * o.s + dz * o.c) < o.hz + p) return true;
    }
    return false;
  }
  function clear(x, z, pad, stone) {
    if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 5 - pad) return false;
    const s = surfaceAt(map, x, z);
    return (s === GRASS || s === EARTH || s === SAND || (stone && s === ROCK)) &&
      verge(x, z) >= 3 + pad && !blocked(x, z, pad);
  }
  function grade(x, z) {
    return Math.hypot(heightAt(x + 1, z) - heightAt(x - 1, z),
      heightAt(x, z + 1) - heightAt(x, z - 1)) / 2;
  }
  return { verge, blocked, block, clear, grade };
}

// Sample a few neighbours of each seed before choosing another seed. A
// positive terrain Laplacian favours sheltered hollows over exposed crests.
function scatter(count, seed, stone, heightAt, sites, place) {
  const rand = createRng(seed);
  let cx, cz, left = 0, made = 0;
  for (let tries = 0; tries < count * 60 && made < count; tries++) {
    if (left === 0) {
      cx = rand() * 1160 - 580;
      cz = rand() * 1160 - 580;
      if (stone) {
        const foot = Math.abs(Math.hypot(cx - 310, cz - 310) - 157) < 75;
        if (rand() > 0.08 + (foot ? 0.65 : 0) + sites.grade(cx, cz) * 0.92) continue;
      } else {
        const hollow = (heightAt(cx + 16, cz) + heightAt(cx - 16, cz) +
          heightAt(cx, cz + 16) + heightAt(cx, cz - 16)) * 0.25 - heightAt(cx, cz);
        const village = Math.hypot(cx + 330, cz + 400) < 172;
        if (rand() > 0.22 + (village ? 0.7 : 0) + clamp(hollow, -0.16, 0.6)) continue;
      }
      left = 1 + Math.floor(rand() * (count > 500 ? 10 : 4));
    }
    left--;
    const spread = stone ? 10 : 18;
    const x = cx + (rand() - rand()) * spread, z = cz + (rand() - rand()) * spread;
    if (place(x, z, rand)) made++;
  }
}

// This is the only generator of collidable positions. Model dimensions are
// fitted to these world-space boxes, so the worker never needs asset metadata.
function layout(map, heightAt) {
  const sites = habitat(map, heightAt);
  const statics = [], trees = [], rocks = [];
  function tree(x, z, rand) {
    if (!sites.clear(x, z, 3.2, false) || sites.grade(x, z) > 0.48) return false;
    const height = 4.15 + rand() * 2.8, yaw = rand() * TAU;
    const y = heightAt(x, z) - 0.1, h = height * 0.5;
    const trunk = { kind: 'cyl', x, y: y + h / 2, z, r: 0.18 + (height - 4) * 0.055,
      h, surface: 'ahsap', look: 'agac' };
    trees.push({ x, y, z, height, yaw });
    statics.push(trunk);
    sites.block(trunk, 0.18);
    return true;
  }
  const orchard = createRng(837);
  for (let row = 0; row < 4; row++) for (let col = 0; col < 9; col++) {
    tree(-410 + col * 10 + row * 0.8 + orchard(), -327 + row * 10 - col * 0.8 + orchard(), orchard);
  }
  scatter(184 - trees.length, 719, false, heightAt, sites, tree);
  scatter(63, 310, true, heightAt, sites, (x, z, rand) => {
    const index = rocks.length % 3;
    const hx = 0.72 + rand() * 1.13;
    const hz = hx * (index === 1 ? 1.22 : 0.58) * (0.86 + rand() * 0.26);
    const hy = hx * (index === 1 ? 0.62 : 0.43) * (0.88 + rand() * 0.36);
    if (!sites.clear(x, z, Math.hypot(hx, hz), true) || sites.grade(x, z) > 1.2) return false;
    const box = { kind: 'box', x, y: heightAt(x, z) + hy * (0.2 + rand() * 0.4), z,
      hx, hy, hz, yaw: rand() * TAU, pitch: (rand() - 0.5) * 0.38, roll: (rand() - 0.5) * 0.33,
      surface: 'kaya', look: 'kaya' };
    rocks.push(box);
    statics.push(box);
    sites.block(box);
    return true;
  });
  return { sites, statics, trees, rocks };
}

export function vegetationStatics(map, heightAt) {
  return layout(map, heightAt).statics;
}

// Unit-height, unit-width plants, rooted at y = 0. The capture rig rotated
// the specimen, so the corresponding card rotates by the negative angle.
function cards(kind) {
  const positions = [], normals = [], rights = [], uvs = [], parts = [], indices = [];
  const grass = kind === 'cim', tree = kind === 'agac';
  function sheet(angle, cols, rows, view) {
    const base = positions.length / 3;
    const c = Math.cos(angle), s = Math.sin(angle);
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const u = i / cols, v = j / rows, x = u - 0.5;
      const z = tree ? 0 : 0.56 * x * x * v;
      positions.push(c * x + s * z, v, -s * x + c * z);
      rights.push(c, 0, -s);
      normals.push(s, 0, c);
      uvs.push(u, v);
      parts.push(view, 0, 0);
      if (i && j) {
        const k = base + j * (cols + 1) + i;
        indices.push(k - cols - 2, k - cols - 1, k, k - cols - 2, k, k - 1);
      }
    }
  }
  if (tree) sheet(0, 2, 8, 0);
  else for (let i = 0; i < 2; i++) sheet(-Math.PI * i / 2, grass ? 1 : 2, grass ? 1 : 3, i);
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('cardRight', new THREE.Float32BufferAttribute(rights, 3));
  geometry.setAttribute('cardPart', new THREE.Float32BufferAttribute(parts, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geometry;
}

// Trees were scanned from eight directions (every 45 degrees). The card turns
// to the viewer, or to the sun in the shadow pass, and shows the nearest view;
// around the half-way angle neighbouring views dissolve into each other.
const TREE_VERTEX = depth => /* glsl */`
        float treeYaw = atan(basis[2].x, basis[2].z);
        vec2 toViewer = ${depth ? 'plantSun.xz' : 'cameraPosition.xz - instanceMatrix[3].xz'};
        float localAngle = atan(toViewer.x, toViewer.y) - treeYaw;
        float turn = mod(localAngle / 6.28318531 * 8.0, 8.0), first = min(floor(turn), 7.0);
        vec2 cellA = vec2(mod(first, rectB.w), floor(first / rectB.w + 0.001));
        float second = mod(first + 1.0, 8.0);
        vec2 cellB = vec2(mod(second, rectB.w), floor(second / rectB.w + 0.001));
        vMapUv = vec2(rectA.x + (cellA.x + uv.x) * rectA.z, rectA.y - (cellA.y + 1.0 - uv.y) * rectA.w);
        vTree = vec3(rectA.x + (cellB.x + uv.x) * rectA.z, rectA.y - (cellB.y + 1.0 - uv.y) * rectA.w,
          smoothstep(0.455, 0.545, turn - first));
        vec3 treeRight = vec3(cos(localAngle), 0.0, -sin(localAngle));
        transformed = treeRight * position.x * rectB.x + vec3(0.0, position.y * rectB.y - rectB.z, 0.0);
`;

const TREE_MAP = /* glsl */`
        float dissolve = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec4 viewA = texture2D(map, vMapUv), viewB = texture2D(map, vTree.xy);
        float edgeA = clamp((viewA.a - 0.5) / max(fwidth(viewA.a), 1e-4) + 0.5, 0.0, 1.0);
        float edgeB = clamp((viewB.a - 0.5) / max(fwidth(viewB.a), 1e-4) + 0.5, 0.0, 1.0);
        bool useB = vTree.z > dissolve;
        vec2 treeUv = useB ? vTree.xy : vMapUv;
        diffuseColor *= vec4((useB ? viewB : viewA).rgb, useB ? edgeB : edgeA);
`;

const PLANT_VARYINGS = /* glsl */`
  varying vec3 vCardRight;
  varying vec3 vCardUp;
  varying vec4 vPlant;
`;

// Patch the same UV selection, wind and leaf cutouts into the shadow pass.
// Keep Three's project, world position, lighting and output chunks intact.
function patchCards(material, kind, atlas, uniforms, depth = false) {
  const grass = kind === 'cim', tree = kind === 'agac';
  material.customProgramCacheKey = () => 'steppe-' + kind + (depth ? '-depth' : '');
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.uniforms.plantNormals = { value: atlas.normalMap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */`#include <common>
        ${PLANT_VARYINGS}
        attribute vec3 cardPart;
        attribute vec3 cardRight;
        uniform float plantTime;
        attribute vec4 rectA;
        ${grass ? '' : 'attribute vec4 rectB;'}
        ${tree ? 'uniform vec3 plantSun; varying vec3 vTree;' : ''}
        ${grass ? 'uniform sampler2D tracks; uniform vec2 trackCenter; uniform vec2 fadeRange;' : ''}
      `)
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
        ${tree ? 'mat3 basis = mat3(instanceMatrix);' + TREE_VERTEX(depth) : `vec4 atlasRect = ${grass ? 'rectA' : 'mix(rectA, rectB, cardPart.x)'};
        vMapUv = mix(atlasRect.xy, atlasRect.zw, uv);
        mat3 basis = mat3(instanceMatrix);`}
        vec2 root = instanceMatrix[3].xz;
        float blade = clamp(position.y, 0.0, 1.0);
        float gust = sin(dot(root, vec2(0.32, 0.17)) - plantTime * 1.72)
                   + 0.42 * sin(dot(root, vec2(0.71, -0.28)) - plantTime * 3.07);
        vec2 push = vec2(0.82, 0.38) * (0.35 + gust) * ${tree ? '0.008' : grass ? '0.165' : '0.045'};
        vPlant = vec4(blade, 1.0, cardPart.yz);
        ${grass ? `
          vPlant.y = 1.0 - smoothstep(fadeRange.x, fadeRange.y, distance(cameraPosition.xz, root));
          // Every vertex in a tuft has the same root. Clip prefetched
          // tufts as a whole before they reach the fragment shader.
          if (vPlant.y <= 0.0) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          vec2 offset = abs(root - trackCenter);
          if (max(offset.x, offset.y) < 31.9) {
            vec3 track = texture2D(tracks, root / 64.0).rgb;
            float pressure = track.b * (1.0 - smoothstep(29.0, 31.9, max(offset.x, offset.y)));
            push = mix(push, (track.rg * 2.0 - 1.0) * 0.84, pressure);
            transformed.y *= 1.0 - 0.86 * pressure;
          }
        ` : ''}
        // Convert the world-space bend to the two local horizontal axes.
        push *= blade * blade * basis[1].y / dot(basis[0].xz, basis[0].xz);
        transformed.xz += vec2(dot(basis[0].xz, push), dot(basis[2].xz, push));
        ${depth ? '' : `
          mat3 cardToView = mat3(modelViewMatrix) * basis;
          vCardRight = normalize(cardToView * ${tree ? 'treeRight' : 'cardRight'});
          vCardUp = normalize(cardToView * ${tree ? 'vec3(0.0, 1.0, 0.0)' : 'cross(normal, cardRight)'});
        `}
      `);
    // Kart kendi gölge kartını keser ve ağacın yarısı kararırdı: gölge,
    // tacın güneşe bakan yüzünden okunur.
    if (tree && !depth) shader.vertexShader = shader.vertexShader.replace('#include <worldpos_vertex>', /* glsl */`#include <worldpos_vertex>
        #if defined(USE_SHADOWMAP)
          worldPosition.xyz += plantSun * 0.30 * basis[1].y;
        #endif`);
    if (tree) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', TREE_MAP);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        ${PLANT_VARYINGS}
        uniform sampler2D plantNormals;
        uniform vec3 plantSun;
        ${tree ? 'varying vec3 vTree;' : ''}
      `)
      .replace('#include <alphatest_fragment>', /* glsl */`
        ${depth ? '#include <alphatest_fragment>' : `
          float a = diffuseColor.a;
          ${grass ? `// Kartın düz dip çizgisi yerde çarpı gibi durmasın: dip, saplar hâlinde dağılır.
          float stem = sin(vMapUv.x * 1130.0) * 0.5 + sin(vMapUv.x * 467.0 + 1.7) * 0.5;
          a *= smoothstep(-0.5, 0.35, stem + vPlant.x * 7.0 - 0.75);` : ''}
          ${tree ? '' : 'diffuseColor.a = clamp((a - 0.5) / max(fwidth(a), 1e-4) + 0.5, 0.0, 1.0);'}
          #ifdef ALPHA_TO_COVERAGE
            if (diffuseColor.a <= 0.0) discard;
          #else
            if (diffuseColor.a < alphaTest) discard;
          #endif
          ${grass ? `
            float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            if (grain >= vPlant.y) discard;
          ` : ''}
          // taramadaki kapkara yapraklar kuru saman rengine çekilir
          ${tree ? '' : 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.125, 0.07), 0.85 * smoothstep(0.075, 0.01, dot(diffuseColor.rgb, vec3(0.33))));'}
          diffuseColor.rgb *= ${tree ? 'mix(0.5, 1.0, smoothstep(0.35, 0.95, vPlant.x))' : `mix(${grass ? '0.74' : '0.65'}, 1.04, smoothstep(0.0, 0.78, vPlant.x))`};
        `}
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */`
        vec3 scan = texture2D(plantNormals, ${tree ? 'treeUv' : 'vMapUv'}).xyz * 2.0 - 1.0;
        vec3 forwardAxis = normalize(cross(vCardRight, vCardUp));
        vec3 rightAxis = cross(vCardUp, forwardAxis);
        vec3 leafNormal = mat3(rightAxis, vCardUp, forwardAxis * faceDirection) * scan;
        normal = normalize(mix(leafNormal, viewMatrix[1].xyz, ${grass ? '0.80' : '0.36'}));
      `)
      .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
        float throughBlade = max(0.0, dot(normalize(-vViewPosition), mat3(viewMatrix) * plantSun));
        reflectedLight.directDiffuse *= 1.0 + vec3(0.42, 0.39, 0.18)
          * throughBlade * throughBlade * vPlant.x;
      `);
  };
}

function instances(root, name, geometry, material, capacity, shadow) {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = name;
  mesh.count = 0;
  mesh.receiveShadow = true;
  mesh.castShadow = shadow;
  root.add(mesh);
  return mesh;
}

function cardMesh(root, kind, atlas, capacity, uniforms) {
  const geometry = cards(kind);
  const mat = new THREE.MeshStandardMaterial({
    map: atlas.map, side: THREE.DoubleSide, roughness: 0.94, alphaTest: 0.5, alphaToCoverage: true,
  });
  patchCards(mat, kind, atlas, uniforms);
  const mesh = instances(root, kind, geometry, mat, capacity, kind === 'agac' || kind === 'fidan');
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  geometry.setAttribute('rectA', new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4));
  if (kind !== 'cim') geometry.setAttribute('rectB', new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4));
  if (mesh.castShadow) {
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
      map: atlas.map, side: THREE.DoubleSide, alphaTest: 0.5, depthPacking: THREE.RGBADepthPacking,
    });
    patchCards(mesh.customDepthMaterial, kind, atlas, uniforms, true);
  }
  return mesh;
}

function rect(attr, i, view) {
  attr.setXYZW(i, view.u0, view.v0, view.u1, view.v1);
}

// Multipliers for the photographed albedo, in linear light. Patches share a
// hue while each individual has slightly different brightness.
let sunlit = () => 1; // dağın gölgesinde kalan bitki koyulaşır
function tint(attr, i, x, z, brightness, grass) {
  const wet = noise2D(x * 0.044 + 11, z * 0.044 + 23);
  const straw = Math.max(0, 1 - wet * 1.8), green = Math.max(0, wet * 3 - 2);
  const b = brightness * (grass ? 1.24 : 1) * (0.12 + 0.88 * sunlit(x, z));
  attr.setXYZ(i, b * (1.04 + straw * 0.64 - green * 0.29), b * (1 + green * 0.16),
    b * (0.87 - straw * 0.17 + green * 0.06));
}

function woodyPlants(root, plants, world, heightAt, uniforms) {
  const dummy = new THREE.Object3D();
  const { sites, trees } = world;
  const species = plants.list.filter(v => v.kind === 'agac');
  const tree = cardMesh(root, 'agac', plants.atlases.agac, trees.length, uniforms);
  const rand = createRng(912);
  for (const { x, y, z, yaw, height } of trees) {
    // Köy çevresinde bahçe ağacı (ilk tür), açık arazide öbek öbek ötekiler.
    const village = Math.hypot(x + 330, z + 400) < 172, wood = noise2D(x * 0.012 + 5, z * 0.012 - 9);
    const pick = rand(), wild = species.length > 1 && !village && pick < clamp(wood * 1.6, 0.12, 0.92);
    const s = species[wild ? 1 + Math.floor(rand() * (species.length - 1)) : 0], unit = 1 / s.tall;
    tree.geometry.attributes.rectA.setXYZW(tree.count, s.u0, s.v1, s.cu, s.cv);
    tree.geometry.attributes.rectB.setXYZW(tree.count, s.width * unit, s.height * unit, s.foot * s.height * unit, s.cols);
    dummy.position.set(x, y, z);
    dummy.rotation.y = yaw;
    const conifer = s.tall > 12; dummy.scale.setScalar(height * (conifer ? 1.75 : 1));   // iğne yapraklılar daha uzundur
    dummy.updateMatrix();
    const b = (0.50 + 0.16 * rand()) * (0.12 + 0.88 * sunlit(x, z)), warm = rand() * 0.16;
    const dry = s.name === 'pine_tree_01' ? 0.8 : 1;   // çam taraması fazla kahverengi
    tree.instanceColor.setXYZ(tree.count, b * (0.80 + warm) * dry, b, b * (0.92 - warm * 0.5) * dry);
    tree.setMatrixAt(tree.count++, dummy.matrix);
  }
  for (const [kind, count, seed] of [['fidan', 410, 101], ['cali', 970, 43], ['diken', 1420, 985]]) {
    const pair = plants.list.filter(v => v.kind === kind);
    const mesh = cardMesh(root, kind, plants.atlases.bitki, count, uniforms);
    scatter(count, seed, false, heightAt, sites, (x, z, random) => {
      const index = 2 * Math.floor(random() * Math.floor(pair.length / 2));
      const a = pair[index], b = pair[index + 1];
      const scale = 0.67 + random() * 0.51, w = a.width * scale;
      if (!sites.clear(x, z, w * 0.46, false) || sites.grade(x, z) > 0.68) return false;
      const i = mesh.count++;
      rect(mesh.geometry.attributes.rectA, i, a);
      rect(mesh.geometry.attributes.rectB, i, b);
      dummy.rotation.y = random() * TAU;
      dummy.position.set(x, heightAt(x, z) - a.height * 0.05, z);
      dummy.scale.set(w, a.height * scale, w);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      tint(mesh.instanceColor, i, x, z, (0.82 + 0.37 * random()) * (kind === 'diken' ? 9 : 1), false);
      sites.block({ x, z, r: w * 0.24 });
      return true;
    });
  }
}

function stones(root, plants, world, heightAt) {
  const dummy = new THREE.Object3D();
  const meshes = ['kaya1', 'kaya2', 'kaya3'].map(name => {
    const { geometry, material } = plants.rocks[name];
    return instances(root, name, geometry, material, Math.ceil(world.rocks.length / 3), true);
  });
  world.rocks.forEach((s, i) => {
    const mesh = meshes[i % 3], size = plants.rocks[mesh.name].size;
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(s.pitch, s.yaw, s.roll, 'YXZ');
    dummy.scale.set(2 * s.hx / size.x, 2 * s.hy / size.y, 2 * s.hz / size.z);
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count++, dummy.matrix);
  });

  const { geometry, material, size } = plants.rocks.tas1;
  const count = 1500, transforms = new Float32Array(count * 16);
  const small = instances(root, 'tas1', geometry, material, count, false);
  small.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  small.frustumCulled = false;
  let total = 0;
  scatter(count, 6040, true, heightAt, world.sites, (x, z, rand) => {
    if (!world.sites.clear(x, z, 0.25, true) || world.sites.grade(x, z) > 1.4) return false;
    const scale = (0.13 + rand() * 0.37) / Math.max(size.x, size.y, size.z);
    dummy.position.set(x, heightAt(x, z) + size.y * scale * 0.16, z);
    dummy.rotation.set(rand() - 0.5, rand() * TAU, rand() - 0.5, 'YXZ');
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    dummy.matrix.toArray(transforms, total++ * 16);
    return true;
  });
  let lastX, lastZ;
  return (x, z) => {
    if (x === lastX && z === lastZ) return;
    lastX = x;
    lastZ = z;
    let n = 0, changed = false;
    const out = small.instanceMatrix.array;
    for (let i = 0; i < total * 16; i += 16) {
      if (sq(transforms[i + 12] - x) + sq(transforms[i + 14] - z) > 90 * 90) continue;
      if (out[n * 16 + 12] !== transforms[i + 12] || out[n * 16 + 14] !== transforms[i + 14]) {
        for (let j = 0; j < 16; j++) out[n * 16 + j] = transforms[i + j];
        changed = true;
      }
      n++;
    }
    small.count = n;
    if (changed) small.instanceMatrix.needsUpdate = true;
  };
}

// A toroidal 64 m window. World texels never move. Only clear the strips
// entering the window, otherwise an old tyre print would repeat 64 m away.
// RG stores the direction away from the contact line, B the remaining bend.
function trample(heightAt) {
  const bytes = new Uint8Array(256 * 256 * 4);
  const texture = new THREE.DataTexture(bytes, 256, 256);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const center = new THREE.Vector2();
  let cx = 0, cz = 0, life = 0, elapsed = 0;
  function scroll(x, z) {
    const dx = x - cx, dz = z - cz;
    if (Math.abs(dx) >= 256 || Math.abs(dz) >= 256) {
      bytes.fill(0);
      life = 0;
      return;
    }
    for (let j = Math.min(z, cz); j < Math.max(z, cz); j++) {
      const start = ((j + 128) & 255) * 1024;
      bytes.fill(0, start, start + 1024);
    }
    for (let i = Math.min(x, cx); i < Math.max(x, cx); i++) {
      for (let p = ((i + 128) & 255) * 4 + 2; p < bytes.length; p += 1024) bytes[p] = 0;
    }
  }
  function stamp(x, z, fx, fz, length, width, power) {
    const rx = Math.abs(fx) * length + width, rz = Math.abs(fz) * length + width;
    const x0 = Math.max(cx - 128, Math.floor((x - rx) * 4)), x1 = Math.min(cx + 127, Math.floor((x + rx) * 4));
    const z0 = Math.max(cz - 128, Math.floor((z - rz) * 4)), z1 = Math.min(cz + 127, Math.floor((z + rz) * 4));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const dx = (i + 0.5) / 4 - x, dz = (j + 0.5) / 4 - z;
      const dot = clamp(dx * fx + dz * fz, -length, length);
      const ax = dx - fx * dot, az = dz - fz * dot;
      const d2 = ax * ax + az * az;
      if (d2 >= width * width) continue;
      const p = (((j & 255) << 8) + (i & 255)) * 4;
      const value = Math.round(power * Math.min(1, 1.6 * (1 - d2 / (width * width))));
      if (value < bytes[p + 2]) continue;
      const inv = 127 / Math.sqrt(d2 + 0.0001);
      bytes[p] = 128 + ax * inv;
      bytes[p + 1] = 128 + az * inv;
      bytes[p + 2] = value;
    }
    life = 255;
  }
  function update(dt, x, z, cars) {
    const ix = Math.floor(x * 4), iz = Math.floor(z * 4);
    let dirty = false;
    if (ix !== cx || iz !== cz) {
      if (life) { scroll(ix, iz); dirty = true; }
      cx = ix;
      cz = iz;
      center.set(ix / 4, iz / 4);
    }
    if (life) {
      elapsed += dt * (255 / 20);
      const fade = Math.floor(elapsed);
      if (fade > 0) {
        elapsed -= fade;
        for (let i = 2; i < bytes.length; i += 4) bytes[i] = Math.max(0, bytes[i] - fade);
        life = Math.max(0, life - fade);
        dirty = true;
      }
    }
    for (let i = 0; cars && i < cars.length; i++) {
      const { pos, fwd, speed, wheels } = cars[i];
      if (Math.abs(pos.x - x) > 35 || Math.abs(pos.z - z) > 35 || pos.y > heightAt(pos.x, pos.z) + 2) continue;
      const inv = 1 / (Math.hypot(fwd.x, fwd.z) || 1), fx = fwd.x * inv, fz = fwd.z * inv;
      stamp(pos.x, pos.z, fx, fz, 1.48, 1.14, 184);
      const trail = clamp((speed || 0) * dt * 0.5, -1, 1);
      for (let j = 0; j < wheels.length; j++) {
        const w = wheels[j];
        if (w.contact === false) continue;
        stamp(w.pos.x - fx * trail, w.pos.z - fz * trail, fx, fz, Math.abs(trail), 0.39, 255);
      }
      dirty = true;
    }
    if (dirty) texture.needsUpdate = true;
  }
  return { texture, center, update };
}

const TILE = 6, SIDE = 2 * HALF / TILE;
const QUALITY = { dusuk: [0.25, 45], orta: [0.60, 80], yuksek: [1, 110] };

function hash(n) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}

// A flat, packed instance buffer per density layer. Cell lists let us swap
// the tail into a hole in O(1), even when the tail belongs to the same cell.
// Coalesce dirty blocks and reuse the WebGL upload ranges between frames.
function grassPool(mesh, capacity) {
  const matrix = mesh.instanceMatrix, color = mesh.instanceColor, uv = mesh.geometry.attributes.rectA;
  const attrs = [matrix, color, uv];
  const head = new Int32Array(SIDE * SIDE).fill(-2); // -2 absent, -1 resident but empty
  const owner = new Uint16Array(capacity), prev = new Int32Array(capacity), next = new Int32Array(capacity);
  const blocks = new Uint8Array(Math.ceil(capacity / 64));
  const ranges = attrs.map(attr => {
    attr.setUsage(THREE.DynamicDrawUsage);
    return Array.from({ length: blocks.length }, () => ({ start: 0, count: 0 }));
  });
  matrix.onUpload(() => blocks.fill(0));
  let changed = false;
  function add(key) {
    const slot = mesh.count++, first = head[key];
    if (first >= 0) prev[first] = slot;
    owner[slot] = key;
    next[slot] = first;
    prev[slot] = -1;
    head[key] = slot;
    blocks[slot >> 6] = 1;
    changed = true;
    return slot;
  }
  function remove(key) {
    while (head[key] >= 0) {
      const slot = head[key], last = --mesh.count;
      head[key] = next[slot];
      if (head[key] >= 0) prev[head[key]] = -1;
      if (slot === last) continue;
      const left = prev[last], right = next[last], other = owner[last];
      if (left < 0) head[other] = slot;
      else next[left] = slot;
      if (right >= 0) prev[right] = slot;
      owner[slot] = other;
      prev[slot] = left;
      next[slot] = right;
      matrix.array.copyWithin(slot * 16, last * 16, last * 16 + 16);
      color.array.copyWithin(slot * 3, last * 3, last * 3 + 3);
      uv.array.copyWithin(slot * 4, last * 4, last * 4 + 4);
      blocks[slot >> 6] = 1;
      changed = true;
    }
    head[key] = -2;
  }
  function flush() {
    if (!changed) return;
    changed = false;
    for (let a = 0; a < attrs.length; a++) {
      attrs[a].clearUpdateRanges();
      attrs[a].needsUpdate = true;
    }
    let run = 0;
    for (let b = 0; b * 64 < mesh.count; b++) {
      if (!blocks[b]) continue;
      const start = b * 64;
      while (blocks[b + 1]) b++;
      const end = Math.min(mesh.count, (b + 1) * 64);
      for (let a = 0; a < attrs.length; a++) {
        const range = ranges[a][run], attr = attrs[a];
        range.start = start * attr.itemSize;
        range.count = (end - start) * attr.itemSize;
        attr.updateRanges.push(range);
      }
      run++;
    }
  }
  return { head, add, remove, flush };
}

// The two disks overlap. The second supplies close detail that fades before
// its cells are retired. The outer disk fades from 80 to 110 m on high.
function grassLayer(root, map, heightAt, sites, plants, uniforms, near) {
  const grid = near ? 11 : 9, maxRadius = near ? 52 : 110;
  // Cover the tile diagonal plus three frames of travel at 60 m/s. The
  // capacity bound includes the outer corners of every intersecting tile.
  const apron = 8;
  const maxTiles = Math.ceil(Math.PI * sq((maxRadius + apron) / TILE + Math.SQRT1_2));
  const capacity = maxTiles * grid * grid;
  const fadeRange = { value: new THREE.Vector2() };
  const mesh = cardMesh(root, 'cim', plants.atlases.bitki, capacity, { ...uniforms, fadeRange });
  mesh.frustumCulled = false;
  const pool = grassPool(mesh, capacity);
  const meadow = plants.list.filter(v => v.kind === 'cim'), weeds = plants.list.filter(v => v.kind === 'ot');
  const resident = new Uint16Array(maxTiles), pending = new Uint16Array(maxTiles);
  const retiring = new Uint16Array(maxTiles);
  const offsets = [];
  const reach = Math.ceil((maxRadius + apron) / TILE + 0.5);
  for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
    offsets.push({ i, j, d: i * i + j * j });
  }
  offsets.sort((a, b) => a.d - b.d);
  let size = 0, cursor = 0, pendingCount = 0, retireCount = 0, radius, density;
  let lastX = Infinity, lastZ = Infinity;
  function reset() {
    size = cursor = pendingCount = retireCount = mesh.count = 0;
    pool.head.fill(-2);
    lastX = Infinity;
  }
  function quality(level) {
    const [rate, range] = QUALITY[level];
    density = rate;
    radius = range * (maxRadius / 110);
    fadeRange.value.set(radius * (near ? 0.59 : 80 / 110), radius);
    reset();
  }
  function plan(x, z) {
    const moved = sq(x - lastX) + sq(z - lastZ);
    if (moved < 0.75 * 0.75) return;
    const limit = sq(radius + apron);
    if (moved > 4 * limit) reset();
    lastX = x;
    lastZ = z;
    const gx = (x + HALF) / TILE - 0.5, gz = (z + HALF) / TILE - 0.5;
    const ix = Math.round(gx), iz = Math.round(gz);
    // On a camera cut, removing every old tile at once can be more
    // expensive than filling new ones. Their shader fade is already zero.
    retireCount = 0;
    for (let i = 0; i < size; i++) {
      const key = resident[i];
      if ((sq(key % SIDE - gx) + sq(Math.floor(key / SIDE) - gz)) * TILE * TILE <= limit) continue;
      retiring[retireCount++] = i;
    }
    cursor = pendingCount = 0;
    for (let i = 0; i < offsets.length; i++) {
      const off = offsets[i], a = ix + off.i, b = iz + off.j;
      if (a < 0 || b < 0 || a >= SIDE || b >= SIDE) continue;
      const key = b * SIDE + a;
      if (pool.head[key] !== -2) continue;
      if ((sq(a - gx) + sq(b - gz)) * TILE * TILE <= limit) pending[pendingCount++] = key;
    }
  }
  function grow(key) {
    const x0 = key % SIDE * TILE - HALF, z0 = Math.floor(key / SIDE) * TILE - HALF;
    const m = mesh.instanceMatrix.array, rects = mesh.geometry.attributes.rectA;
    const seed = (key + (near ? SIDE * SIDE : 0)) * 128;
    pool.head[key] = -1;
    resident[size++] = key;
    for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) {
      const id = seed + j * grid + i;
      const jitter = hash(id + 37), roll = hash(id + 0x7180044);
      if ((roll & 65535) >= density * 65536) continue;
      const x = Math.fround(x0 + (i + (jitter & 65535) / 65536) * (TILE / grid));
      const z = Math.fround(z0 + (j + (jitter >>> 16) / 65536) * (TILE / grid));
      const surface = surfaceAt(map, x, z);
      if (surface !== GRASS && surface !== EARTH && surface !== SAND) continue;
      const edge = sites.verge(x, z);
      if (edge < 0.401) continue;
      const patch = noise2D(x * 0.24 + 31, z * 0.24 - 5);
      const chance = (surface === GRASS ? (near ? 1 : 0.9) : surface === EARTH ? 0.22 : 0.095)
        * (0.24 + 0.99 * patch + Math.max(0, 1 - edge / 5.5) * 0.48);
      if ((roll >>> 16) >= chance * 65536 || sites.blocked(x, z, 0.12)) continue;
      // The bicubic mountain surface can be much steeper at the root
      // than across the card. Check the local gradient and the footprint.
      const gx = (heightAt(x + 0.01, z) - heightAt(x - 0.01, z)) * 50;
      const gz = (heightAt(x, z + 0.01) - heightAt(x, z - 0.01)) * 50;
      if (gx * gx + gz * gz > 0.74 * 0.74 || sites.grade(x, z) > 0.75) continue;
      const bits = hash(id + 0xa1fc81), style = hash(id + 0x593e54);
      const variants = weeds.length && (style & 255) < 24 ? weeds : meadow;
      const view = variants[(style >>> 8) % variants.length];
      const angle = (bits & 65535) * (TAU / 65536);
      const width = view.width * (0.82 + ((bits >> 16) & 255) * 0.0016);
      const height = view.height * (0.69 + patch * 0.34 + (bits >>> 24) * 0.0017);
      const a = Math.cos(angle) * width, b = Math.sin(angle) * width;
      const slot = pool.add(key), p = slot * 16;
      // Follow the local tangent plane at both card feet on sloping verges.
      m[p] = a; m[p + 1] = a * gx - b * gz; m[p + 2] = -b;
      m[p + 5] = height;
      m[p + 8] = b; m[p + 9] = b * gx + a * gz; m[p + 10] = a;
      m[p + 12] = x; m[p + 13] = heightAt(x, z) - 0.034; m[p + 14] = z;
      rect(rects, slot, view);
      tint(mesh.instanceColor, slot, x, z, 0.84 + ((bits >>> 16) & 255) * 0.0014, true);
    }
  }
  function step() {
    if (cursor === pendingCount && retireCount === 0) return false;
    // Descending indices keep pending removals valid across tail swaps.
    if (retireCount) {
      const i = retiring[--retireCount];
      pool.remove(resident[i]);
      resident[i] = resident[--size];
    }
    if (cursor < pendingCount) grow(pending[cursor++]);
    return true;
  }
  return { plan, step, quality, flush: pool.flush };
}

export function createVegetation({ map, heightAt, plants, sunDirection, sunAt }) {
  sunlit = sunAt || (() => 1);
  const object = new THREE.Group();
  object.name = 'bitki';
  const world = layout(map, heightAt);
  const field = trample(heightAt);
  const uniforms = {
    plantTime: { value: 0 },
    plantSun: { value: sunDirection || new THREE.Vector3(0.55, 0.62, 0.35).normalize() },
  };
  woodyPlants(object, plants, world, heightAt, uniforms);
  const cullStones = stones(object, plants, world, heightAt);
  const grass = { ...uniforms, tracks: { value: field.texture }, trackCenter: { value: field.center } };
  const outer = grassLayer(object, map, heightAt, world.sites, plants, grass, false);
  const inner = grassLayer(object, map, heightAt, world.sites, plants, grass, true);
  let current;
  function setQuality(level) {
    if (level === current) return;
    current = level;
    inner.quality(level);
    outer.quality(level);
  }
  setQuality('yuksek');

  function update(dt, time, cameraPosition, cars) {
    const deadline = performance.now() + 1.0;
    uniforms.plantTime.value = time;
    const { x, z } = cameraPosition;
    field.update(dt, x, z, cars);
    cullStones(x, z);
    inner.plan(x, z);
    outer.plan(x, z);
    while (performance.now() < deadline) {
      const more = inner.step();
      if (!outer.step() && !more) break;
    }
    inner.flush();
    outer.flush();
  }
  return { object, statics: world.statics, update, setQuality };
}
