import * as THREE from 'three';

const QUALITY_PRESETS = {
  dusuk: { smoke: 220, sparks: 140, debris: 100, skids: 1536, rate: 0.45 },
  orta:  { smoke: 420, sparks: 260, debris: 200, skids: 2048, rate: 0.72 },
  yuksek:{ smoke: 680, sparks: 420, debris: 320, skids: 2048, rate: 1.0  },
};

// Surface indices from harita.js:
// 0: asfalt, 1: beton, 2: cim, 3: toprak, 4: cakil, 5: kaya, 6: kum
const DUST_COLORS = new Float32Array([
  0.76, 0.76, 0.78, // 0 asfalt (tyre smoke)
  0.74, 0.74, 0.75, // 1 beton (tyre smoke)
  0.42, 0.40, 0.27, // 2 cim
  0.48, 0.36, 0.24, // 3 toprak
  0.55, 0.51, 0.45, // 4 cakil
  0.60, 0.58, 0.53, // 5 kaya
  0.68, 0.59, 0.44, // 6 kum
]);

const SKID_COLORS = new Float32Array([
  0.04, 0.04, 0.045, // 0 asfalt
  0.16, 0.16, 0.165, // 1 beton
  0.20, 0.14, 0.08,  // 2 cim
  0.23, 0.16, 0.09,  // 3 toprak
  0.34, 0.29, 0.22,  // 4 cakil
  0.14, 0.14, 0.14,  // 5 kaya
  0.45, 0.38, 0.27,  // 6 kum
]);

const DEBRIS_PALETTE = new Float32Array([ // koyu plastik, sac, cam ve lamba kırığı
  0.03, 0.03, 0.032,  0.05, 0.05, 0.052,  0.025, 0.025, 0.025,  0.32, 0.33, 0.34,
  0.55, 0.6, 0.6,  0.12, 0.12, 0.125,  0.35, 0.06, 0.03
]);

const GLASS_CAP = 8192;
const PARTS_PER_SECOND = 16;
const REST_SECONDS = 75;
const HARD_HIT = 110;

// --- Shaders (WebGL2 via three 0.188 ShaderMaterial) ---

const SMOKE_VERT = /* glsl */ `
uniform float kabin;
#include <common>
#include <fog_pars_vertex>

attribute vec4 aPosSize;   // xyz = world pos, w = radius
attribute vec4 aColorAlpha;// rgb = base color, a = alpha
attribute vec4 aMeta;      // x = rot, y = ageNorm (0..1), z = seed, w = kind (0 smoke, 1 dust, 2 steam, 3 fireSmoke)

varying vec2 vUv;
varying vec4 vColorAlpha;
varying vec4 vMeta;
varying vec3 vWorldPos;
varying vec3 vViewRight;
varying vec3 vViewUp;

void main() {
  vUv = uv;
  vColorAlpha = aColorAlpha;
  vMeta = aMeta;

  float c = cos(aMeta.x);
  float s = sin(aMeta.x);
  vec2 rotated = vec2(
    position.x * c - position.y * s,
    position.x * s + position.y * c
  );

  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vViewRight = camRight;
  vViewUp = camUp;

  vec3 worldPos = aPosSize.xyz + (camRight * rotated.x + camUp * rotated.y) * aPosSize.w;
  vWorldPos = worldPos;

  vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  if (distance(aPosSize.xyz, cameraPosition) < kabin * 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);

  #include <fog_vertex>
}
`;

const SMOKE_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

uniform vec3 uSunDir;
uniform float uTime;

varying vec2 vUv;
varying vec4 vColorAlpha;
varying vec4 vMeta;
varying vec3 vWorldPos;
varying vec3 vViewRight;
varying vec3 vViewUp;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float puffNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * puffNoise(p);
    p = p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 centered = vUv * 2.0 - 1.0;
  float r2 = dot(centered, centered);
  if (r2 > 1.0) discard;

  float seed = vMeta.z;
  float age = vMeta.y;
  vec2 nUv = centered * 1.9 + vec2(seed * 13.7, seed * 7.3 - age * 0.85);
  float n = fbm(nUv);

  // Soft volumetric puff profile
  float radial = 1.0 - smoothstep(0.18, 0.98, sqrt(r2));
  float density = radial * smoothstep(0.22, 0.82, n + 0.36 * radial);

  // Self-shadow term along sun direction projected onto billboard plane
  vec2 sunProj = vec2(dot(uSunDir, vViewRight), dot(uSunDir, vViewUp));
  float sunLen = length(sunProj);
  vec2 sunStep = sunLen > 0.001 ? (sunProj / sunLen) * 0.28 : vec2(0.15, 0.2);
  float nSun = fbm(nUv + sunStep);
  float lightTerm = clamp(0.55 + 0.65 * (n - nSun) + 0.35 * dot(centered, sunStep * 2.5), 0.22, 1.15);

  vec3 litCol = vColorAlpha.rgb * mix(vec3(0.58, 0.60, 0.65), vec3(1.08, 1.04, 0.98), lightTerm);

  // Soft fade near ground and near camera
  float groundFade = smoothstep(-0.08, 0.32, vWorldPos.y + 0.05);
  float camDist = length(cameraPosition - vWorldPos);
  float camFade = smoothstep(0.9, 3.2, camDist);

  float alpha = density * vColorAlpha.a * groundFade * camFade;
  if (alpha < 0.004) discard;

  gl_FragColor = vec4(litCol, alpha);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SPARK_VERT = /* glsl */ `
uniform float kabin;
#include <common>
#include <fog_pars_vertex>

attribute vec4 aPosScale; // xyz = pos, w = base width
attribute vec4 aVelAge;   // xyz = velocity, w = ageNorm (0..1)
attribute vec4 aColorHdr; // rgb = HDR color, a = alpha

varying vec2 vUv;
varying vec4 vColorHdr;
varying float vAge;

void main() {
  vUv = uv;
  vColorHdr = aColorHdr;
  vAge = aVelAge.w;

  vec3 vel = aVelAge.xyz;
  float speed = length(vel);
  vec3 dir = speed > 0.01 ? vel / speed : vec3(0.0, 1.0, 0.0);

  vec3 toCam = cameraPosition - aPosScale.xyz;
  float camLen = length(toCam);
  vec3 viewDir = camLen > 0.001 ? toCam / camLen : vec3(0.0, 0.0, 1.0);

  vec3 side = cross(dir, viewDir);
  float sideLen = length(side);
  if (sideLen < 0.001) {
    side = cross(dir, vec3(0.0, 1.0, 0.0));
    sideLen = length(side);
    if (sideLen < 0.001) side = vec3(1.0, 0.0, 0.0);
    else side /= sideLen;
  } else {
    side /= sideLen;
  }

  float streakLen = max(aPosScale.w * 2.2, min(speed * 0.055, 1.6));
  float width = aPosScale.w;

  vec3 worldPos = aPosScale.xyz + side * (position.x * width) + dir * (position.y * streakLen);
  vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  if (distance(aPosScale.xyz, cameraPosition) < kabin * 1.6) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);

  #include <fog_vertex>
}
`;

const SPARK_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

varying vec2 vUv;
varying vec4 vColorHdr;
varying float vAge;

void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float along = 1.0 - abs(c.y);
  float across = 1.0 - abs(c.x);
  float core = smoothstep(0.0, 0.85, across) * smoothstep(0.0, 0.5, along);
  float alpha = core * vColorHdr.a;
  if (alpha < 0.005) discard;

  gl_FragColor = vec4(vColorHdr.rgb, alpha);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const DEBRIS_VERT = /* glsl */ `
uniform float kabin;
#include <common>
#include <fog_pars_vertex>

attribute vec4 aPosScale; // xyz = pos, w = size
attribute vec4 aQuat;     // quaternion xyzw
attribute vec4 aColorAlpha;

varying vec3 vNormal;
varying vec4 vColorAlpha;

vec3 rotateQuat(vec3 v, vec4 q) {
  vec3 t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

void main() {
  vColorAlpha = aColorAlpha;
  vec3 localPos = rotateQuat(position * aPosScale.w, aQuat);
  vec3 worldPos = aPosScale.xyz + localPos;
  vNormal = normalize(rotateQuat(normal, aQuat));

  vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  if (distance(aPosScale.xyz, cameraPosition) < kabin * 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);

  #include <fog_vertex>
}
`;

const DEBRIS_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

uniform vec3 uSunDir;

varying vec3 vNormal;
varying vec4 vColorAlpha;

void main() {
  float ndl = max(dot(normalize(vNormal), uSunDir), 0.0);
  vec3 lit = vColorAlpha.rgb * (0.35 + 0.75 * ndl);
  gl_FragColor = vec4(lit, vColorAlpha.a);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// All long-lived instances use world-space centres. Cull the whole instance
// from the driver view, including when a window breaks next to the camera.
const PROJECT_INSTANCE = /* glsl */ `
  vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  if (distance(aPosScale.xyz, cameraPosition) < kabin) gl_Position = vec4(2., 2., 2., 1.);
  #include <fog_vertex>
`;

const FINISH_FRAGMENT = /* glsl */ `
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const REFLECTION = /* glsl */ `
#ifdef SKY_CUBE
  uniform samplerCube uSky;
  uniform mat3 uSkyRotation;
#endif
vec3 skyReflection(vec3 r) {
  #ifdef SKY_CUBE
    return textureLod(uSky, uSkyRotation * r, 1.5).rgb;
  #else
    return vec3(0.65, 0.84, 1.) * smoothstep(-0.12, 0.40, r.y);
  #endif
}
`;

const FRAGMENT_VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float kabin;
uniform float uTime;
attribute vec4 aPosScale;
attribute vec4 aQuat;
attribute vec4 aShape; // material, variation, thickness/length, expiry
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vInfo;

void main() {
  vInfo = vec3(aShape.xy, clamp((aShape.w - uTime) * 0.5, 0., 1.));
  vLocal = position;
  vec3 p = position;
  float seed = aShape.y;
  p.y *= aShape.z;
  #ifdef TEMPERED
    // Blunt fracture faces, with a little taper where the glass split.
    p.z *= 0.63 + 0.32 * seed + 0.08 * p.x;
    p.x *= 0.92 + 0.15 * p.z;
    p.y += 0.08 * aShape.z * p.x;
  #else
    // Segmented box stock. Give each end its own torn edge and fold.
    float tip = max(0., p.x - 0.25);
    if (aShape.x < 0.5) {
      p.z *= 0.47 + 0.23 * seed - 0.32 * p.x;
      p.y += tip * (0.29 + 0.55 * seed) + max(0., -p.x - 0.25) * 0.16;
      p.x -= tip * (0.45 + p.z);
    } else if (aShape.x < 1.5) {
      p.z *= 0.08 + 0.13 * seed;
      p.y += abs(p.x) * 0.055 + tip * 0.24;
      p.z += tip * (seed - 0.5);
    } else if (aShape.x < 2.5) {
      p.z *= 0.39 + 0.22 * seed - 0.69 * p.x;
      p.y += p.x * p.x * 0.24;
      p.x *= 0.86 + p.z * 0.31;
    } else {
      p.z *= 0.32 + 0.16 * seed;
      p.x -= tip * 0.82;
      p.y += tip * 0.98;
    }
  #endif
  vec3 t = 2.0 * cross(aQuat.xyz, p);
  vWorld = aPosScale.xyz + (p + aQuat.w * t + cross(aQuat.xyz, t)) * aPosScale.w;
  ${PROJECT_INSTANCE}
}
`;

const FRAGMENT_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${REFLECTION}
uniform vec3 uSunDir;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vInfo;

void main() {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 eye = normalize(cameraPosition - vWorld);
  vec3 reflected = reflect(-eye, n);
  float sky = smoothstep(-0.09, 0.34, reflected.y);
  float sun = max(0., dot(reflected, uSunDir));
  float grazing = pow(1. - clamp(dot(n, eye), 0., 1.), 4.);
  float alpha = vInfo.z;
  vec3 color;
  #ifdef TEMPERED
    // Second-largest local coordinate reaches 0.5 at the edges of a cube.
    vec3 q = abs(vLocal);
    float edge = max(min(q.x, q.y), min(max(q.x, q.y), q.z));
    float rim = smoothstep(0.34, 0.49, edge);
    if (vInfo.x > 0.5) {
      vec2 seam = abs(fract(vLocal.xz * 3. + vInfo.y) - 0.5);
      rim = max(rim, smoothstep(0.39, 0.5, max(seam.x, seam.y)));
    }
    // Internal fracture facets can still catch sunlight when the cubes
    // are sitting flat. They only flash as the viewing angle changes.
    float a = vInfo.y * 63.;
    vec3 facet = normalize(n + vec3(cos(a), 0., sin(a)) * (0.18 + 1.24 * vInfo.y));
    float flash = max(0., dot(reflect(-eye, facet), uSunDir));
    float glint = pow(sun, 78.) + 0.26 * pow(sun, 12.) + pow(flash, 32.);
    color = vec3(0.065, 0.13, 0.11) + 0.68 * skyReflection(reflected);
    color += rim * vec3(0.39, 0.83, 0.62) + glint * vec3(8., 8.5, 8.4);
    alpha *= min(1., 0.29 + rim * 0.46 + grazing * 0.37 + glint);
  #else
    float light = 0.32 + 0.83 * max(dot(n, uSunDir), 0.);
    float sheen = sky * (0.06 + grazing * 0.36) + pow(sun, 65.) * 1.8;
    if (vInfo.x < 0.5) {
      color = vec3(0.024, 0.026, 0.029) * light + 0.16 * sheen;
    } else if (vInfo.x < 1.5) {
      float lip = smoothstep(0.30, 0.36, abs(vLocal.z));
      color = vec3(0.05 + 0.20 * lip) * light + sheen * (0.4 + lip);
    } else if (vInfo.x < 2.5) {
      float flutes = 0.5 + 0.5 * cos(88. * vLocal.x);
      color = vec3(0.34, 0.40, 0.43) * light + sheen + flutes * 0.14;
      alpha *= 0.65 + flutes * 0.18;
    } else {
      if (length((vLocal.xz + vec2(0.32, 0.)) * vec2(1., 0.41)) < 0.072) discard;
      color = vec3(0.15, 0.14, 0.13) * light + sheen * 0.64;
    }
  #endif
  gl_FragColor = vec4(color, alpha);
  ${FINISH_FRAGMENT}
}
`;

const DROP_VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float kabin;
attribute vec4 aPosScale;
attribute vec4 aMotion;
varying vec3 vWorld;
varying vec3 vNormal;

void main() {
  vec3 radii = vec3(aPosScale.w, 0.014 + 0.011 * abs(aMotion.y), aPosScale.w);
  vWorld = aPosScale.xyz + position * radii;
  vNormal = normal;
  ${PROJECT_INSTANCE}
}
`;

const DROP_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec3 uSunDir;
varying vec3 vWorld;
varying vec3 vNormal;

void main() {
  vec3 eye = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vNormal);
  float rim = 1. - max(dot(n, eye), 0.);
  float shine = pow(max(dot(reflect(-eye, n), uSunDir), 0.), 14.);
  gl_FragColor = vec4(vec3(0.038, 0.145, 0.075) + rim * 0.33 + shine * 1.85, 0.76);
  ${FINISH_FRAGMENT}
}
`;

const PUDDLE_VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float kabin;
uniform float uTime;
attribute vec4 aPosScale;
attribute vec4 aSlope;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vPatch;

void main() {
  vec2 offset = vec2(position.x, -position.y) * aPosScale.w;
  vWorld = aPosScale.xyz + vec3(offset.x, dot(offset, aSlope.xy), offset.y);
  vNormal = normalize(vec3(-aSlope.x, 1., -aSlope.y));
  vPatch = vec4(position.xy, aSlope.z, clamp((aSlope.w - uTime) / 6., 0., 1.));
  ${PROJECT_INSTANCE}
}
`;

const PUDDLE_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${REFLECTION}
uniform vec3 uSunDir;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vPatch;

void main() {
  vec2 p = vPatch.xy;
  float s = vPatch.z;
  // Shallow lobes broken up by smaller capillary fingers along the edge.
  float boundary = 0.86 + 0.082 * sin(6. * p.x + s) * cos(4. * p.y - s)
    + 0.048 * sin(dot(p, vec2(9., 7.)) + s)
    + 0.025 * sin(26. * p.y - s) * cos(21. * p.x + s)
    + 0.009 * sin(62. * p.x + s) * cos(79. * p.y + s);
  boundary = min(boundary, 0.998);
  float d = boundary - length(p);
  if (d <= 0.) discard;
  vec3 eye = normalize(cameraPosition - vWorld);
  float lip = 1. - smoothstep(0., 0.065, d);
  vec2 grain = vec2(sin(119. * p.x + 63. * p.y), cos(89. * p.y - 45. * p.x));
  vec3 n = normalize(vNormal + vec3(p.x, 0., -p.y) * lip * 0.22
    + vec3(grain.x, 0., grain.y) * (0.009 + 0.085 * lip));
  vec3 r = reflect(-eye, n);
  float fresnel = pow(1. - clamp(dot(eye, n), 0., 1.), 4.);
  float sun = pow(max(0., dot(r, uSunDir)), 190.);
  vec3 sky = skyReflection(r);
  vec3 film = vec3(0.006, 0.022, 0.011) + lip * vec3(0.005, 0.033, 0.012);
  vec3 color = film + sky * (0.024 + 0.78 * fresnel) + vec3(2.7, 2.5, 2.2) * sun;
  gl_FragColor = vec4(color, vPatch.w * smoothstep(0., 0.024, d) * (0.73 + 0.22 * sun));
  ${FINISH_FRAGMENT}
}
`;

const SKID_VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>

attribute vec4 aColorAlpha;
attribute float aBirth;

varying vec2 vUv;
varying vec4 vColorAlpha;
varying float vBirth;

void main() {
  vUv = uv;
  vColorAlpha = aColorAlpha;
  vBirth = aBirth;

  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  #include <fog_vertex>
}
`;

const SKID_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

uniform float uTime;
uniform float uMaxAge;

varying vec2 vUv;
varying vec4 vColorAlpha;
varying float vBirth;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  float age = max(0.0, uTime - vBirth);
  float ageFade = 1.0 - smoothstep(uMaxAge * 0.7, uMaxAge, age);
  float edge = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
  float grain = 0.82 + 0.18 * hash12(vec2(floor(vUv.x * 16.0), floor(vUv.y * 8.0)));
  float alpha = vColorAlpha.a * edge * ageFade * grain;
  if (alpha < 0.004) discard;

  gl_FragColor = vec4(vColorAlpha.rgb, alpha);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function createQuadGeometry() {
  const geo = new THREE.InstancedBufferGeometry();
  const pos = new Float32Array([
    -1, -1, 0,
     1, -1, 0,
     1,  1, 0,
    -1,  1, 0,
  ]);
  const uvs = new Float32Array([
    0, 0,
    1, 0,
    1, 1,
    0, 1,
  ]);
  const idx = new Uint16Array([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

function createShardGeometry() {
  const geo = new THREE.InstancedBufferGeometry();
  // Low-poly flattened 6-vertex diamond/chip shard (8 triangles)
  const rawPos = new Float32Array([
     0.0,  0.18,  0.0,
     0.5,  0.0,   0.35,
    -0.45, 0.0,   0.4,
    -0.5,  0.0,  -0.35,
     0.45, 0.0,  -0.4,
     0.0, -0.18,  0.0,
  ]);
  const faces = [
    0, 1, 2,  0, 2, 3,  0, 3, 4,  0, 4, 1,
    5, 2, 1,  5, 3, 2,  5, 4, 3,  5, 1, 4,
  ];
  const pos = new Float32Array(faces.length * 3);
  const norm = new Float32Array(faces.length * 3);
  const ax = new THREE.Vector3(), bx = new THREE.Vector3(), cx = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3();

  for (let i = 0; i < faces.length; i += 3) {
    const i0 = faces[i] * 3, i1 = faces[i + 1] * 3, i2 = faces[i + 2] * 3;
    ax.set(rawPos[i0], rawPos[i0 + 1], rawPos[i0 + 2]);
    bx.set(rawPos[i1], rawPos[i1 + 1], rawPos[i1 + 2]);
    cx.set(rawPos[i2], rawPos[i2 + 1], rawPos[i2 + 2]);
    ab.subVectors(bx, ax);
    ac.subVectors(cx, ax);
    n.crossVectors(ab, ac).normalize();

    for (let k = 0; k < 3; k++) {
      const dst = (i + k) * 3;
      const src = faces[i + k] * 3;
      pos[dst] = rawPos[src];
      pos[dst + 1] = rawPos[src + 1];
      pos[dst + 2] = rawPos[src + 2];
      norm[dst] = n.x;
      norm[dst + 1] = n.y;
      norm[dst + 2] = n.z;
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  return geo;
}

// A rolling one-second budget also bounds a whole batch of node contacts
// delivered together by the worker.
function emissionBudget(limit) {
  const times = new Float64Array(limit);
  let cursor = 0;
  times.fill(-Infinity);
  return {
    take(now) {
      if (now - times[cursor] < 1) return false;
      times[cursor] = now;
      cursor = (cursor + 1) % limit;
      return true;
    },
    reset() { times.fill(-Infinity); },
  };
}

function instanceData(geo, name, capacity) {
  const attr = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  geo.setAttribute(name, attr.setUsage(THREE.DynamicDrawUsage));
  return attr;
}

// Dense arrays double as GPU buffers. Only moving fragments need integration,
// and a resting field of glass costs no buffer uploads.
function fragmentPool(geo, capacity, glass, heightAt, rand) {
  const pos = instanceData(geo, 'aPosScale', capacity);
  const quat = instanceData(geo, 'aQuat', capacity);
  const shape = instanceData(geo, 'aShape', capacity);
  const velocity = new Float32Array(capacity * 4); // last component is angular speed
  const spin = new Float32Array(capacity * 4);     // unit axis, remaining rebounds
  const up = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3();
  const q = new THREE.Quaternion(), turn = new THREE.Quaternion();

  function spawn(x, y, z, vx, vy, vz, size, kind) {
    if (geo.instanceCount === capacity) return;
    const i = geo.instanceCount++, j = i * 4;
    pos.setXYZW(i, x, y, z, size);
    const thickness = glass ? Math.min(0.9, (0.004 + 0.001 * rand()) / size) : 0.026 + 0.032 * rand();
    shape.setXYZW(i, kind, rand(), thickness, 1e20);
    axis.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    q.setFromAxisAngle(axis, rand() * Math.PI * 2).toArray(quat.array, j);
    axis.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize().toArray(spin, j);
    spin[j + 3] = rand() < 0.54 ? 1 : 2;
    velocity[j] = vx;
    velocity[j + 1] = vy;
    velocity[j + 2] = vz;
    velocity[j + 3] = (glass ? 22 : 9) * (0.6 + rand());
  }

  function update(dt, now) {
    const p = pos.array, v = velocity, drag = Math.exp(-(glass ? 1.32 : 0.51) * dt);
    let changed = false;
    for (let i = 0; i < geo.instanceCount; i++) {
      const j = i * 4;
      if (spin[j + 3] < 0) {
        if (shape.getW(i) > now) continue;
        const last = --geo.instanceCount * 4;
        if (j !== last) {
          p.copyWithin(j, last, last + 4);
          quat.array.copyWithin(j, last, last + 4);
          shape.array.copyWithin(j, last, last + 4);
          v.copyWithin(j, last, last + 4);
          spin.copyWithin(j, last, last + 4);
          changed = true;
          i--;
        }
        continue;
      }
      changed = true;
      v[j] *= drag;
      v[j + 1] -= 9.81 * dt;
      v[j + 2] *= drag;
      const x = p[j] += v[j] * dt, z = p[j + 2] += v[j + 2] * dt;
      p[j + 1] += v[j + 1] * dt;
      turn.setFromAxisAngle(axis.fromArray(spin, j), v[j + 3] * dt);
      q.fromArray(quat.array, j).multiply(turn).normalize();

      const ground = heightAt(x, z);
      const half = 0.5 * p[j + 3] * shape.getZ(i);
      if (p[j + 1] <= ground + half) {
        p[j + 1] = ground + half;
        if (spin[j + 3] > 0 && v[j + 1] < -0.48) {
          spin[j + 3]--;
          v[j] *= 0.44;
          v[j + 1] *= -(0.2 + 0.15 * rand());
          v[j + 2] *= 0.44;
          v[j + 3] *= 0.52;
        } else if (v[j + 1] <= 0) {
          // Align the underside to the local tangent, preserving random yaw.
          const d = Math.max(0.025, p[j + 3] * 0.4);
          axis.set(heightAt(x - d, z) - heightAt(x + d, z), 2 * d,
            heightAt(x, z - d) - heightAt(x, z + d)).normalize();
          q.setFromUnitVectors(up, axis).multiply(turn.setFromAxisAngle(up, shape.getY(i) * Math.PI * 2));
          p[j + 1] = ground + half / axis.y + 0.0006;
          spin[j + 3] = -1;
          shape.setW(i, now + REST_SECONDS);
        }
      }
      q.toArray(quat.array, j);
    }
    if (changed) pos.needsUpdate = quat.needsUpdate = shape.needsUpdate = true;
  }

  return { spawn, update, clear() { geo.instanceCount = 0; } };
}

const MAX_DROPS = 768;
const MAX_PUDDLES = 4096;
const WET_SECONDS = 105;
const PUDDLE_RADIUS = 0.75;
const FILL_SECONDS = 18;

function coolantPool(batch, heightAt, rand) {
  const drops = batch('efekt-damla', new THREE.SphereGeometry(1, 6, 4), DROP_VERT, DROP_FRAG, 8, false);
  const wet = batch('efekt-birikinti', createQuadGeometry(), PUDDLE_VERT, PUDDLE_FRAG, 3, false);
  const pos = instanceData(drops, 'aPosScale', MAX_DROPS);
  const motion = instanceData(drops, 'aMotion', MAX_DROPS);
  const patch = instanceData(wet, 'aPosScale', MAX_PUDDLES);
  const slope = instanceData(wet, 'aSlope', MAX_PUDDLES);
  const growth = PUDDLE_RADIUS ** 2 / FILL_SECONDS;

  function drip(slot, dt, rate, leak, x, y, z, vx, vy, vz) {
    slot.dripAcc += dt * (3 + 37 * leak) * rate;
    slot.flowTime += dt;
    while (slot.dripAcc >= 1) {
      slot.dripAcc--;
      if (drops.instanceCount === MAX_DROPS) continue;
      const i = drops.instanceCount++;
      pos.setXYZW(i, x + (rand() - 0.5) * 0.028, y - rand() * 0.04,
        z + (rand() - 0.5) * 0.028, 0.004 + 0.004 * leak + 0.003 * rand());
      // Collect volume into one landing every ~100 ms. Quality changes the
      // number of airborne beads, never the amount reaching the road.
      const volume = slot.flowTime >= 0.095 ? leak * slot.flowTime : 0;
      if (volume) slot.flowTime = 0;
      motion.setXYZW(i, vx * 0.78 + (rand() - 0.5) * 0.07,
        vy - 0.42 - rand() * 0.35, vz * 0.78 + (rand() - 0.5) * 0.07, volume);
    }
  }

  function deposit(x, y, z, volume, now) {
    // Accumulate area at a fixed world position. Once the car rolls away,
    // subsequent drops start fresh spots instead of towing the puddle.
    let i = wet.instanceCount;
    while (i > 0) {
      i--;
      const dx = x - patch.getX(i), dz = z - patch.getZ(i);
      const r = patch.getW(i);
      if (dx * dx + dz * dz > (0.08 + r * 0.58) ** 2) continue;
      patch.setW(i, Math.min(PUDDLE_RADIUS, Math.sqrt(r * r + growth * volume)));
      slope.setW(i, now + WET_SECONDS);
      return;
    }
    if (wet.instanceCount === MAX_PUDDLES) return;
    i = wet.instanceCount++;
    patch.setXYZW(i, x, y + 0.006, z, Math.min(PUDDLE_RADIUS, Math.sqrt(growth * volume)));
    const d = 0.12;
    slope.setXYZW(i, (heightAt(x + d, z) - heightAt(x - d, z)) / (2 * d),
      (heightAt(x, z + d) - heightAt(x, z - d)) / (2 * d), rand() * 6.28, now + WET_SECONDS);
  }

  function update(dt, now) {
    let changed = false;
    for (let i = wet.instanceCount - 1; i >= 0; i--) {
      if (slope.getW(i) > now) continue;
      const last = --wet.instanceCount;
      patch.copyAt(i, patch, last);
      slope.copyAt(i, slope, last);
      changed = true;
    }
    for (let i = drops.instanceCount - 1; i >= 0; i--) {
      const vy = motion.getY(i) - dt * 9.81;
      const x = pos.getX(i) + dt * motion.getX(i), z = pos.getZ(i) + dt * motion.getZ(i);
      const y = pos.getY(i) + vy * dt;
      const ground = heightAt(x, z);
      if (y > ground) {
        motion.setY(i, vy);
        pos.setXYZ(i, x, y, z);
      } else {
        const volume = motion.getW(i);
        if (volume > 0) {
          deposit(x, ground, z, volume, now);
          changed = true;
        }
        const last = --drops.instanceCount;
        pos.copyAt(i, pos, last);
        motion.copyAt(i, motion, last);
      }
    }
    if (drops.instanceCount) pos.needsUpdate = motion.needsUpdate = true;
    if (changed) patch.needsUpdate = slope.needsUpdate = true;
  }

  return { drip, update, clear() { drops.instanceCount = wet.instanceCount = 0; } };
}

export function createEffects(scene, options = {}) {
  const heightAt = typeof options.heightAt === 'function' ? options.heightAt : () => 0;
  const sunDir = new THREE.Vector3(0.55, 0.62, 0.35);
  if (options.sunDirection) {
    sunDir.set(options.sunDirection.x, options.sunDirection.y, options.sunDirection.z);
  }
  if (sunDir.lengthSq() < 1e-6) sunDir.set(0.55, 0.62, 0.35);
  sunDir.normalize();

  // Deterministic fast PRNG (xorshift32)
  let rngState = 0x9e3779b9;
  function rand() {
    rngState ^= rngState << 13;
    rngState ^= rngState >>> 17;
    rngState ^= rngState << 5;
    return (rngState >>> 0) / 4294967296;
  }

  let quality = 'yuksek';
  let qCfg = QUALITY_PRESETS.yuksek;
  let simTime = 0;

  // --- Max capacities (allocate once at max, scale active cap via quality) ---
  const MAX_SMOKE = QUALITY_PRESETS.yuksek.smoke;
  const MAX_SPARKS = QUALITY_PRESETS.yuksek.sparks;
  const MAX_DEBRIS = QUALITY_PRESETS.yuksek.debris;
  const MAX_SKIDS = QUALITY_PRESETS.yuksek.skids;

  const cabin = { value: 0 };
  const clock = { value: 0 };
  function batch(name, base, vertexShader, fragmentShader, order, depthWrite, defines = {}) {
    const geo = new THREE.InstancedBufferGeometry().copy(base);
    geo.instanceCount = 0;
    const uniforms = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
    uniforms.uSunDir = { value: sunDir };
    uniforms.kabin = cabin;
    uniforms.uTime = clock;
    if (scene.environment?.isCubeTexture && (defines.TEMPERED || fragmentShader === PUDDLE_FRAG)) {
      defines.SKY_CUBE = 1;
      uniforms.uSky = { value: scene.environment };
      const rotation = new THREE.Matrix4().makeRotationFromEuler(scene.environmentRotation);
      uniforms.uSkyRotation = { value: new THREE.Matrix3().setFromMatrix4(rotation).transpose() };
    }
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms, defines, fog: true, toneMapped: true,
      transparent: true, depthWrite,
    }));
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    scene.add(mesh);
    return geo;
  }

  const glass = fragmentPool(batch('efekt-cam', new THREE.BoxGeometry(), FRAGMENT_VERT,
    FRAGMENT_FRAG, 7, false, { TEMPERED: 1 }), GLASS_CAP, true, heightAt, rand);
  const parts = fragmentPool(batch('efekt-parca', new THREE.BoxGeometry(1, 1, 1, 4),
    FRAGMENT_VERT, FRAGMENT_FRAG, 6, true), PARTS_PER_SECOND * (REST_SECONDS + 5), false, heightAt, rand);
  const partBudget = emissionBudget(PARTS_PER_SECOND);
  const dustBudget = emissionBudget(16);
  const coolant = coolantPool(batch, heightAt, rand);

  // events() runs before update() and has no car list. Copy the few pane
  // fields we need so even a first-frame shatter gets the right velocity.
  const windows = new Float32Array(32 * 6);
  let windowEnd = 0;
  function shatter(cars) {
    for (let i = 0; i < windowEnd; i += 6) {
      const x = windows[i], y = windows[i + 1], z = windows[i + 2];
      const area = windows[i + 3], speed = windows[i + 4], id = windows[i + 5];
      let vx = 0, vy = 0, vz = 0;
      for (let c = 0; cars && c < cars.length; c++) {
        const car = cars[c];
        if (!car || (car.id ?? c) !== id) continue;
        vx = car.vel?.x ?? (car.fwd?.x ?? 0) * speed;
        vy = car.vel?.y ?? (car.fwd?.y ?? 0) * speed;
        vz = car.vel?.z ?? (car.fwd?.z ?? 0) * speed;
        break;
      }
      const count = Math.round((100 + 460 * area) * qCfg.rate);
      const spread = Math.sqrt(area) * 0.54;
      for (let k = 0; k < count; k++) {
        const cluster = k % 29 === 0;
        const size = cluster ? 0.016 + rand() * 0.024 : 0.004 + rand() * 0.008;
        const a = rand() * 2 * Math.PI, dx = Math.cos(a), dz = Math.sin(a);
        const r = spread * rand();
        const kick = (0.34 + rand() ** 2 * (3.6 + speed * 0.048)) * (cluster ? 0.72 : 1);
        glass.spawn(x + dx * r, y + (rand() - 0.5) * spread, z + dz * r,
          vx + dx * kick, vy + rand() * 3.4 - 1.1, vz + dz * kick, size, cluster ? 1 : 0);
      }
    }
    windowEnd = 0;
  }

  function hardImpact(x, y, z, power, id) {
    if (!partBudget.take(simTime)) return;
    getCarSlot(id).impactUntil = simTime + 0.7;
    disperseHaze(x, z);
    const strength = Math.min(1, (power - HARD_HIT) / (400 - HARD_HIT));
    const count = Math.max(1, Math.round((2 + strength * 7) * qCfg.rate));
    const first = (rand() * 4) | 0;
    for (let k = 0; k < count && (k === 0 || partBudget.take(simTime)); k++) {
      const angle = (k + rand()) * 2 * Math.PI / count;
      const speed = 1.2 + rand() * (2.2 + 3.1 * strength);
      const kind = (first + k) % 4;
      const size = 0.06 + rand() * (kind === 0 || kind === 1 ? 0.24 : 0.12);
      parts.spawn(x, y + 0.1, z, Math.cos(angle) * speed,
        1.1 + rand() * (2 + 1.5 * strength), Math.sin(angle) * speed, size, kind);
    }
  }

  // --- 1. Smoke / Dust / Steam / Exhaust Haze Pool ---
  const smPos = new Float32Array(MAX_SMOKE * 3);
  const smVel = new Float32Array(MAX_SMOKE * 3);
  const smSize = new Float32Array(MAX_SMOKE * 2);    // startSize, endSize
  const smLife = new Float32Array(MAX_SMOKE * 2);    // age, maxLife
  const smCol = new Float32Array(MAX_SMOKE * 4);     // r, g, b, baseAlpha
  const smMeta = new Float32Array(MAX_SMOKE * 4);    // rot, rotVel, seed, kind
  const smActive = new Uint8Array(MAX_SMOKE);
  const smSortIdx = new Int32Array(MAX_SMOKE);
  const smSortDist = new Float32Array(MAX_SMOKE);
  let smCursor = 0;

  const smGeo = createQuadGeometry();
  const smAttrPosSize = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SMOKE * 4), 4);
  const smAttrColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SMOKE * 4), 4);
  const smAttrMeta = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SMOKE * 4), 4);
  smAttrPosSize.setUsage(THREE.DynamicDrawUsage);
  smAttrColor.setUsage(THREE.DynamicDrawUsage);
  smAttrMeta.setUsage(THREE.DynamicDrawUsage);
  smGeo.setAttribute('aPosSize', smAttrPosSize);
  smGeo.setAttribute('aColorAlpha', smAttrColor);
  smGeo.setAttribute('aMeta', smAttrMeta);
  smGeo.instanceCount = 0;

  const smMat = new THREE.ShaderMaterial({
    vertexShader: SMOKE_VERT,
    fragmentShader: SMOKE_FRAG,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uSunDir: { value: sunDir.clone() },
        uTime: { value: 0 },
      },
    ]),
    transparent: true,
    depthWrite: false,
    fog: true,
    toneMapped: true,
  });
  const smokeMesh = new THREE.Mesh(smGeo, smMat);
  smokeMesh.frustumCulled = false;
  smokeMesh.renderOrder = 10;
  smokeMesh.name = 'efekt-duman';
  scene.add(smokeMesh);

  // --- 2. Sparks & Exhaust Flame Pool ---
  const spPos = new Float32Array(MAX_SPARKS * 3);
  const spVel = new Float32Array(MAX_SPARKS * 3);
  const spLife = new Float32Array(MAX_SPARKS * 2);    // age, maxLife
  const spMisc = new Float32Array(MAX_SPARKS * 2);    // width, bounced (0/1)
  const spActive = new Uint8Array(MAX_SPARKS);
  const spKind = new Uint8Array(MAX_SPARKS);          // 0 spark, 1 flame
  let spCursor = 0;

  const spGeo = createQuadGeometry();
  const spAttrPosScale = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPARKS * 4), 4);
  const spAttrVelAge = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPARKS * 4), 4);
  const spAttrColorHdr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPARKS * 4), 4);
  spAttrPosScale.setUsage(THREE.DynamicDrawUsage);
  spAttrVelAge.setUsage(THREE.DynamicDrawUsage);
  spAttrColorHdr.setUsage(THREE.DynamicDrawUsage);
  spGeo.setAttribute('aPosScale', spAttrPosScale);
  spGeo.setAttribute('aVelAge', spAttrVelAge);
  spGeo.setAttribute('aColorHdr', spAttrColorHdr);
  spGeo.instanceCount = 0;

  const spMat = new THREE.ShaderMaterial({
    vertexShader: SPARK_VERT,
    fragmentShader: SPARK_FRAG,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    transparent: true,
    depthWrite: false,
    fog: true,
    toneMapped: true,
  });
  const sparkMesh = new THREE.Mesh(spGeo, spMat);
  sparkMesh.frustumCulled = false;
  sparkMesh.renderOrder = 11;
  sparkMesh.name = 'efekt-kivilcim';
  scene.add(sparkMesh);

  // --- 3. Impact Debris & Grit Pool ---
  const dbPos = new Float32Array(MAX_DEBRIS * 3);
  const dbVel = new Float32Array(MAX_DEBRIS * 3);
  const dbQuat = new Float32Array(MAX_DEBRIS * 4);
  const dbAng = new Float32Array(MAX_DEBRIS * 3);
  const dbLife = new Float32Array(MAX_DEBRIS * 2);    // age, maxLife
  const dbCol = new Float32Array(MAX_DEBRIS * 3);
  const dbSize = new Float32Array(MAX_DEBRIS);
  const dbResting = new Uint8Array(MAX_DEBRIS);
  const dbActive = new Uint8Array(MAX_DEBRIS);
  let dbCursor = 0;

  const dbGeo = createShardGeometry();
  const dbAttrPosScale = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DEBRIS * 4), 4);
  const dbAttrQuat = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DEBRIS * 4), 4);
  const dbAttrColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DEBRIS * 4), 4);
  dbAttrPosScale.setUsage(THREE.DynamicDrawUsage);
  dbAttrQuat.setUsage(THREE.DynamicDrawUsage);
  dbAttrColor.setUsage(THREE.DynamicDrawUsage);
  dbGeo.setAttribute('aPosScale', dbAttrPosScale);
  dbGeo.setAttribute('aQuat', dbAttrQuat);
  dbGeo.setAttribute('aColorAlpha', dbAttrColor);
  dbGeo.instanceCount = 0;

  const dbMat = new THREE.ShaderMaterial({
    vertexShader: DEBRIS_VERT,
    fragmentShader: DEBRIS_FRAG,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uSunDir: { value: sunDir.clone() } },
    ]),
    transparent: true,
    depthWrite: true,
    fog: true,
    toneMapped: true,
  });
  const debrisMesh = new THREE.Mesh(dbGeo, dbMat);
  debrisMesh.frustumCulled = false;
  debrisMesh.renderOrder = 5;
  debrisMesh.name = 'efekt-dokuntu';
  scene.add(debrisMesh);

  // --- 4. Skid Marks Ribbon Ring Buffer (1 Mesh, >= 1500 segments) ---
  const skVertPos = new Float32Array(MAX_SKIDS * 4 * 3);
  const skVertUv = new Float32Array(MAX_SKIDS * 4 * 2);
  const skVertCol = new Float32Array(MAX_SKIDS * 4 * 4);
  const skVertBirth = new Float32Array(MAX_SKIDS * 4);
  const skIndices = new Uint16Array(MAX_SKIDS * 6);
  for (let i = 0; i < MAX_SKIDS; i++) {
    const v = i * 4;
    const t = i * 6;
    skIndices[t]     = v;
    skIndices[t + 1] = v + 1;
    skIndices[t + 2] = v + 2;
    skIndices[t + 3] = v;
    skIndices[t + 4] = v + 2;
    skIndices[t + 5] = v + 3;

    const u = i * 8;
    skVertUv[u]     = 0; skVertUv[u + 1] = 0;
    skVertUv[u + 2] = 1; skVertUv[u + 3] = 0;
    skVertUv[u + 4] = 1; skVertUv[u + 5] = 1;
    skVertUv[u + 6] = 0; skVertUv[u + 7] = 1;
  }

  const skGeo = new THREE.BufferGeometry();
  const skAttrPos = new THREE.BufferAttribute(skVertPos, 3);
  const skAttrUv = new THREE.BufferAttribute(skVertUv, 2);
  const skAttrCol = new THREE.BufferAttribute(skVertCol, 4);
  const skAttrBirth = new THREE.BufferAttribute(skVertBirth, 1);
  skAttrPos.setUsage(THREE.DynamicDrawUsage);
  skAttrCol.setUsage(THREE.DynamicDrawUsage);
  skAttrBirth.setUsage(THREE.DynamicDrawUsage);
  skGeo.setAttribute('position', skAttrPos);
  skGeo.setAttribute('uv', skAttrUv);
  skGeo.setAttribute('aColorAlpha', skAttrCol);
  skGeo.setAttribute('aBirth', skAttrBirth);
  skGeo.setIndex(new THREE.BufferAttribute(skIndices, 1));
  skGeo.setDrawRange(0, 0);

  const SKID_MAX_AGE = 45.0;
  const skMat = new THREE.ShaderMaterial({
    vertexShader: SKID_VERT,
    fragmentShader: SKID_FRAG,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uMaxAge: { value: SKID_MAX_AGE },
      },
    ]),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: true,
    toneMapped: true,
  });
  const skidMesh = new THREE.Mesh(skGeo, skMat);
  skidMesh.frustumCulled = false;
  skidMesh.renderOrder = 2;
  skidMesh.name = 'efekt-teker-izi';
  scene.add(skidMesh);

  let skHead = 0;
  let skCount = 0;

  // --- Per-car preallocated wheel ribbon & emitter state ---
  const MAX_CAR_SLOTS = 32;
  const carSlots = [];
  for (let c = 0; c < MAX_CAR_SLOTS; c++) {
    const wheels = [];
    for (let w = 0; w < 4; w++) {
      wheels.push({
        hasPrev: false,
        px: 0, py: 0, pz: 0,
        lx: 1, ly: 0, lz: 0,
        halfW: 0.12,
        alpha: 0,
        r: 0.04, g: 0.04, b: 0.04,
        smokeAcc: 0,
        dustAcc: 0,
      });
    }
    carSlots.push({
      id: null, used: -1, impactUntil: 0,
      wheels,
      dripAcc: 0, flowTime: 0,
      steamAcc: 0,
      dmgSmokeAcc: 0,
      exhaustAcc: 0,
      flameAcc: 0,
    });
  }
  function getCarSlot(id) {
    let oldest = carSlots[0];
    for (let i = 0; i < MAX_CAR_SLOTS; i++) {
      const s = carSlots[i];
      if (s.id === id) {
        s.used = simTime;
        return s;
      }
      if (s.used < oldest.used) oldest = s;
    }
    oldest.id = id;
    oldest.used = simTime;
    oldest.impactUntil = 0;
    oldest.dripAcc = oldest.flowTime = 0;
    oldest.steamAcc = oldest.dmgSmokeAcc = oldest.exhaustAcc = oldest.flameAcc = 0;
    for (let w = 0; w < 4; w++) {
      oldest.wheels[w].hasPrev = false;
      oldest.wheels[w].smokeAcc = oldest.wheels[w].dustAcc = 0;
    }
    return oldest;
  }

  // A braking car can arrive at the wall inside its own tyre cloud.
  // Accelerate its fade without restarting the puff animation.
  function disperseHaze(x, z) {
    for (let i = 0; i < qCfg.smoke; i++) {
      if (!smActive[i] || smMeta[i * 4 + 3] >= 2 || smLife[i * 2 + 1] <= 0.7) continue;
      const dx = smPos[i * 3] - x, dz = smPos[i * 3 + 2] - z;
      if (dx * dx + dz * dz > 36) continue;
      smLife[i * 2] *= 0.65 / smLife[i * 2 + 1];
      smLife[i * 2 + 1] = 0.65;
      smCol[i * 4 + 3] *= 0.45;
    }
  }

  // --- Spawners ---
  function spawnSmoke(x, y, z, vx, vy, vz, startSize, endSize, maxLife, r, g, b, alpha, kind) {
    const cap = qCfg.smoke;
    const i = smCursor % cap;
    smCursor = (smCursor + 1) % cap;

    const i3 = i * 3;
    const i2 = i * 2;
    const i4 = i * 4;
    smPos[i3] = x; smPos[i3 + 1] = y; smPos[i3 + 2] = z;
    smVel[i3] = vx; smVel[i3 + 1] = vy; smVel[i3 + 2] = vz;
    smSize[i2] = startSize; smSize[i2 + 1] = endSize;
    smLife[i2] = 0; smLife[i2 + 1] = maxLife;
    smCol[i4] = r; smCol[i4 + 1] = g; smCol[i4 + 2] = b; smCol[i4 + 3] = alpha;
    smMeta[i4] = rand() * Math.PI * 2;
    smMeta[i4 + 1] = (rand() - 0.5) * 0.9;
    smMeta[i4 + 2] = rand() * 100.0;
    smMeta[i4 + 3] = kind;
    smActive[i] = 1;
  }

  function spawnSpark(x, y, z, vx, vy, vz, width, maxLife, kind) {
    const cap = qCfg.sparks;
    const i = spCursor % cap;
    spCursor = (spCursor + 1) % cap;

    const i3 = i * 3;
    const i2 = i * 2;
    spPos[i3] = x; spPos[i3 + 1] = y; spPos[i3 + 2] = z;
    spVel[i3] = vx; spVel[i3 + 1] = vy; spVel[i3 + 2] = vz;
    spLife[i2] = 0; spLife[i2 + 1] = maxLife;
    spMisc[i2] = width; spMisc[i2 + 1] = 0;
    spKind[i] = kind;
    spActive[i] = 1;
  }

  function spawnDebris(x, y, z, vx, vy, vz, size, maxLife, r, g, b) {
    const cap = qCfg.debris;
    const i = dbCursor % cap;
    dbCursor = (dbCursor + 1) % cap;

    const i3 = i * 3;
    const i4 = i * 4;
    const i2 = i * 2;
    dbPos[i3] = x; dbPos[i3 + 1] = y; dbPos[i3 + 2] = z;
    dbVel[i3] = vx; dbVel[i3 + 1] = vy; dbVel[i3 + 2] = vz;

    // Random initial unit quaternion
    const qx = rand() - 0.5, qy = rand() - 0.5, qz = rand() - 0.5, qw = rand() - 0.5;
    const qLen = Math.hypot(qx, qy, qz, qw) || 1;
    dbQuat[i4] = qx / qLen; dbQuat[i4 + 1] = qy / qLen; dbQuat[i4 + 2] = qz / qLen; dbQuat[i4 + 3] = qw / qLen;

    dbAng[i3] = (rand() - 0.5) * 16;
    dbAng[i3 + 1] = (rand() - 0.5) * 16;
    dbAng[i3 + 2] = (rand() - 0.5) * 16;

    dbLife[i2] = 0; dbLife[i2 + 1] = maxLife;
    dbCol[i3] = r; dbCol[i3 + 1] = g; dbCol[i3 + 2] = b;
    dbSize[i] = size;
    dbResting[i] = 0;
    dbActive[i] = 1;
  }

  function pushSkidSegment(
    x0, y0, z0, lx0, ly0, lz0, hw0, r0, g0, b0, a0,
    x1, y1, z1, lx1, ly1, lz1, hw1, r1, g1, b1, a1
  ) {
    const cap = qCfg.skids;
    const idx = skHead % cap;
    skHead = (skHead + 1) % cap;
    if (skCount < cap) skCount++;

    const v3 = idx * 12;
    const v4 = idx * 16;
    const vb = idx * 4;

    // Left/right at start (0, 1) and end (2, 3)
    skVertPos[v3]      = x0 + lx0 * hw0; skVertPos[v3 + 1]  = y0; skVertPos[v3 + 2]  = z0 + lz0 * hw0;
    skVertPos[v3 + 3]  = x0 - lx0 * hw0; skVertPos[v3 + 4]  = y0; skVertPos[v3 + 5]  = z0 - lz0 * hw0;
    skVertPos[v3 + 6]  = x1 - lx1 * hw1; skVertPos[v3 + 7]  = y1; skVertPos[v3 + 8]  = z1 - lz1 * hw1;
    skVertPos[v3 + 9]  = x1 + lx1 * hw1; skVertPos[v3 + 10] = y1; skVertPos[v3 + 11] = z1 + lz1 * hw1;

    skVertCol[v4]      = r0; skVertCol[v4 + 1]  = g0; skVertCol[v4 + 2]  = b0; skVertCol[v4 + 3]  = a0;
    skVertCol[v4 + 4]  = r0; skVertCol[v4 + 5]  = g0; skVertCol[v4 + 6]  = b0; skVertCol[v4 + 7]  = a0;
    skVertCol[v4 + 8]  = r1; skVertCol[v4 + 9]  = g1; skVertCol[v4 + 10] = b1; skVertCol[v4 + 11] = a1;
    skVertCol[v4 + 12] = r1; skVertCol[v4 + 13] = g1; skVertCol[v4 + 14] = b1; skVertCol[v4 + 15] = a1;

    skVertBirth[vb]     = simTime;
    skVertBirth[vb + 1] = simTime;
    skVertBirth[vb + 2] = simTime;
    skVertBirth[vb + 3] = simTime;
  }

  // --- In-place Quicksort for active smoke indices (back-to-front) ---
  function sortSmoke(left, right) {
    if (left >= right) return;
    const pivot = smSortDist[(left + right) >> 1];
    let i = left;
    let j = right;
    while (i <= j) {
      while (smSortDist[i] > pivot) i++;
      while (smSortDist[j] < pivot) j--;
      if (i <= j) {
        const ti = smSortIdx[i]; smSortIdx[i] = smSortIdx[j]; smSortIdx[j] = ti;
        const td = smSortDist[i]; smSortDist[i] = smSortDist[j]; smSortDist[j] = td;
        i++;
        j--;
      }
    }
    if (left < j) sortSmoke(left, j);
    if (i < right) sortSmoke(i, right);
  }

  // --- Public: events(array, count) ---
  function events(array, count) {
    if (!array || !count || count <= 0) return;
    const n = Math.min(count | 0, (array.length / 8) | 0);
    const rate = qCfg.rate;

    for (let e = 0; e < n; e++) {
      const o = e * 8;
      const x = array[o];
      const y = array[o + 1];
      const z = array[o + 2];
      const type = array[o + 3] | 0;
      const power = array[o + 4];
      const slide = array[o + 5];
      const surface = array[o + 6] | 0;

      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(power)) continue;

      if (type === 5 && power > 0 && windowEnd < windows.length) {
        windows[windowEnd++] = x;
        windows[windowEnd++] = y;
        windows[windowEnd++] = z;
        windows[windowEnd++] = Math.min(0.9, Math.max(0.2, power));
        windows[windowEnd++] = Math.min(100, Math.max(0, slide || 0));
        windows[windowEnd++] = array[o + 7];
      } else if (type === 0) {
        if (power >= HARD_HIT) hardImpact(x, y, z, power, array[o + 7]);
        // Impact: debris + sparks on hard hits + dust puff if on ground
        const pNorm = Math.min(Math.max(power / 120, 0.05), 3.0);
        const debCount = power < 12 ? 0 : Math.round((1 + pNorm * 5) * rate);
        for (let k = 0; k < debCount; k++) {
          const pal = ((rand() * 7) | 0) * 3;
          const a = rand() * Math.PI * 2;
          const spd = (0.8 + rand() * 4.2) * Math.min(1.8, 0.5 + pNorm * 0.6);
          spawnDebris(
            x + (rand() - 0.5) * 0.25,
            y + 0.1 + rand() * 0.25,
            z + (rand() - 0.5) * 0.25,
            Math.cos(a) * spd,
            0.8 + rand() * 3.4 * Math.min(1.5, 0.6 + pNorm * 0.4),
            Math.sin(a) * spd,
            0.010 + rand() * rand() * 0.05,
            18.0 + rand() * 4.0,
            DEBRIS_PALETTE[pal], DEBRIS_PALETTE[pal + 1], DEBRIS_PALETTE[pal + 2]
          );
        }
        if (power > 40) {
          const spkCount = Math.max(1, Math.round((1 + pNorm * 5) * rate));
          for (let k = 0; k < spkCount; k++) {
            const a = rand() * Math.PI * 2;
            const spd = 4.0 + rand() * 11.0;
            spawnSpark(
              x, y + 0.08, z,
              Math.cos(a) * spd, 1.5 + rand() * 5.0, Math.sin(a) * spd,
              0.006 + rand() * 0.006, 0.18 + rand() * 0.3, 0
            );
          }
        }
        const loose = surface >= 2 && surface <= 6;
        if (loose || power >= HARD_HIT) {
          const si = loose ? surface * 3 : 15;
          const puffCount = Math.ceil((1 + pNorm * 1.5) * rate);
          const ground = heightAt(x, z);
          for (let k = 0; k < puffCount && dustBudget.take(simTime); k++) {
            const a = rand() * Math.PI * 2;
            const dx = Math.cos(a), dz = Math.sin(a), speed = 1.8 + rand() * 3.8;
            spawnSmoke(
              x + dx * 0.24, ground + 0.12 + rand() * 0.21, z + dz * 0.24,
              dx * speed, 0.15 + rand() * 0.47, dz * speed,
              0.18, 0.52 + rand() * 0.52, 0.35 + rand() * 0.32,
              DUST_COLORS[si], DUST_COLORS[si + 1], DUST_COLORS[si + 2], loose ? 0.22 : 0.13, 1
            );
          }
        }
      } else if (type === 1) {
        // Metal scraping: bright sparks stretched along velocity
        const pNorm = Math.min(Math.max((power * 0.0002) * (0.3 + slide * 0.15), 0.1), 2.5);
        const spkCount = Math.max(1, Math.round((2 + pNorm * 5) * rate));
        for (let k = 0; k < spkCount; k++) {
          const a = rand() * Math.PI * 2;
          const spd = 2.5 + rand() * (4.0 + Math.min(slide, 30) * 0.35);
          spawnSpark(
            x + (rand() - 0.5) * 0.12, y + 0.06, z + (rand() - 0.5) * 0.12,
            Math.cos(a) * spd, 1.2 + rand() * 3.8, Math.sin(a) * spd,
            0.006 + rand() * 0.006, 0.22 + rand() * 0.35, 0
          );
        }
      } else if (type === 2) {
        // Part torn off (1 body panel, 3 wheel)
        const debCount = Math.max(3, Math.round((power >= 2 ? 12 : 8) * rate));
        for (let k = 0; k < debCount; k++) {
          const pal = ((rand() * 7) | 0) * 3;
          const a = rand() * Math.PI * 2;
          const spd = 2.5 + rand() * 6.5;
          spawnDebris(
            x, y + 0.2, z,
            Math.cos(a) * spd, 2.5 + rand() * 4.5, Math.sin(a) * spd,
            0.015 + rand() * 0.045, 19.0 + rand() * 3.0,
            DEBRIS_PALETTE[pal], DEBRIS_PALETTE[pal + 1], DEBRIS_PALETTE[pal + 2]
          );
        }
      } else if (type === 3) {
        // Tyre burst: ring of dust and rubber scraps
        const si = (surface >= 0 && surface <= 6 ? surface : 0) * 3;
        const ringCount = Math.max(4, Math.round(9 * rate));
        for (let k = 0; k < ringCount; k++) {
          const a = (k / ringCount) * Math.PI * 2 + (rand() - 0.5) * 0.25;
          const spd = 3.0 + rand() * 3.5;
          const r = surface >= 2 && surface <= 6 ? DUST_COLORS[si] : 0.45;
          const g = surface >= 2 && surface <= 6 ? DUST_COLORS[si + 1] : 0.44;
          const b = surface >= 2 && surface <= 6 ? DUST_COLORS[si + 2] : 0.42;
          spawnSmoke(
            x + Math.cos(a) * 0.25, y + 0.12, z + Math.sin(a) * 0.25,
            Math.cos(a) * spd, 0.3 + rand() * 0.65, Math.sin(a) * spd,
            0.23, 0.68 + rand() * 0.59, 0.4 + rand() * 0.29,
            r, g, b, 0.24, 1
          );
        }
        const scrapCount = Math.max(4, Math.round(12 * rate));
        for (let k = 0; k < scrapCount; k++) {
          const a = rand() * Math.PI * 2;
          const spd = 3.0 + rand() * 6.0;
          spawnDebris(
            x, y + 0.12, z,
            Math.cos(a) * spd, 2.0 + rand() * 4.0, Math.sin(a) * spd,
            0.04 + rand() * 0.05, 18.0 + rand() * 4.0,
            0.06, 0.06, 0.065
          );
        }
      } else if (type === 4) {
        // Tyre sliding event (power = load N, slide = slip speed m/s)
        if (slide > 1.5 && power > 200) {
          const sIdx = surface >= 0 && surface <= 6 ? surface : 0;
          const si = sIdx * 3;
          const dens = Math.min(0.2, (slide * 0.018) * Math.min(2.0, power / 3500));
          if (rand() < 0.45 * rate) {
            spawnSmoke(
              x + (rand() - 0.5) * 0.2, y + 0.1, z + (rand() - 0.5) * 0.2,
              (rand() - 0.5) * 1.2, 0.3 + rand() * 0.5, (rand() - 0.5) * 1.2,
              0.24, 0.85 + rand() * 0.6, 0.45 + rand() * 0.24,
              DUST_COLORS[si], DUST_COLORS[si + 1], DUST_COLORS[si + 2],
              dens, sIdx <= 1 ? 0 : 1
            );
          }
        }
      }
    }
  }

  // --- Public: update(dt, cars, camera) ---
  function update(rawDt, cars, camera) {
    if (!Number.isFinite(rawDt) || rawDt <= 0) return;
    const dt = rawDt > 0.05 ? 0.05 : rawDt;
    simTime += dt;
    clock.value = simTime;
    if (windowEnd) shatter(cars);
    glass.update(dt, simTime);
    parts.update(dt, simTime);
    smMat.uniforms.uTime.value = simTime;
    skMat.uniforms.uTime.value = simTime;

    const rate = qCfg.rate;

    // 1. Process cars (skids, tyre smoke/dust, steam, engine damage, exhaust)
    if (cars && cars.length > 0) {
      for (let c = 0; c < cars.length; c++) {
        const car = cars[c];
        if (!car) continue;
        const slot = getCarSlot(car.id !== undefined ? car.id : c);
        const fwd = car.fwd;
        const up = car.up;
        const pos = car.pos;
        const vel = car.vel;
        const fx = fwd ? fwd.x : 0, fy = fwd ? fwd.y : 0, fz = fwd ? fwd.z : 1;
        const ux = up ? up.x : 0, uy = up ? up.y : 1, uz = up ? up.z : 0;
        const vx = vel ? vel.x : 0, vy = vel ? vel.y : 0, vz = vel ? vel.z : 0;
        const speed = Number.isFinite(car.speed) ? Math.abs(car.speed) : Math.hypot(vx, vz);

        // Wheels: skid ribbons + tyre smoke / dust
        const wheels = car.wheels;
        if (wheels) {
          const wCount = Math.min(wheels.length, 4);
          for (let w = 0; w < wCount; w++) {
            const wh = wheels[w];
            const ws = slot.wheels[w];
            if (!wh || !wh.pos || !wh.contact) {
              ws.hasPrev = false;
              continue;
            }
            const wx = wh.pos.x;
            const wz = wh.pos.z;
            const wyGround = heightAt(wx, wz);
            const wy = (Number.isFinite(wh.pos.y) && Math.abs(wh.pos.y - wyGround) < 0.35 ? wh.pos.y : wyGround) + 0.015;
            const lat = wh.lateral;
            const lx = lat ? lat.x : 1, ly = lat ? lat.y : 0, lz = lat ? lat.z : 0;
            const slip = Number.isFinite(wh.sliding) ? wh.sliding : 0;
            const load = Number.isFinite(wh.load) ? wh.load : 0;
            const sIdx = (wh.surface >= 0 && wh.surface <= 6) ? (wh.surface | 0) : 0;
            const si = sIdx * 3;
            const isBurst = Boolean(wh.burst);

            // Skid ribbon target color & alpha
            let targetAlpha = 0;
            let sr = SKID_COLORS[si], sg = SKID_COLORS[si + 1], sb = SKID_COLORS[si + 2];
            let halfW = (Number.isFinite(wh.width) && wh.width > 0.05 ? wh.width : 0.22) * 0.5;

            if (isBurst && speed > 1.2) {
              // Bare rim gouge line
              halfW = 0.035;
              sr = 0.42; sg = 0.40; sb = 0.38;
              targetAlpha = Math.min(0.85, 0.35 + speed * 0.03);
            } else if (slip > 0.9 && load > 150) {
              const raw = (slip - 0.9) * 0.09 * Math.min(2.0, load / 3500);
              const maxA = sIdx === 0 ? 0.85 : sIdx === 1 ? 0.32 : (sIdx === 2 || sIdx === 3) ? 0.68 : sIdx === 5 ? 0.24 : 0.52;
              targetAlpha = Math.min(maxA, raw);
            }

            if (targetAlpha > 0.02) {
              if (ws.hasPrev) {
                const dx = wx - ws.px;
                const dz = wz - ws.pz;
                const dist = Math.hypot(dx, dz);
                if (dist > 0.04 && dist < 12.0) {
                  // Subdivide long steps (e.g. 60 m/s) so ribbons follow terrain without gaps or clipping
                  const subSteps = dist > 1.4 ? Math.min(6, Math.ceil(dist / 1.0)) : 1;
                  let sx0 = ws.px, sy0 = ws.py, sz0 = ws.pz;
                  let slx0 = ws.lx, sly0 = ws.ly, slz0 = ws.lz;
                  let shw0 = ws.halfW;
                  let sr0 = ws.r, sg0 = ws.g, sb0 = ws.b, sa0 = ws.alpha;

                  for (let k = 1; k <= subSteps; k++) {
                    const t = k / subSteps;
                    const sx1 = ws.px + dx * t;
                    const sz1 = ws.pz + dz * t;
                    const sy1 = heightAt(sx1, sz1) + 0.015;
                    const sa1 = sa0 + (targetAlpha - sa0) * t;
                    pushSkidSegment(
                      sx0, sy0, sz0, slx0, sly0, slz0, shw0, sr0, sg0, sb0, sa0,
                      sx1, sy1, sz1, lx, ly, lz, halfW, sr, sg, sb, sa1
                    );
                    sx0 = sx1; sy0 = sy1; sz0 = sz1;
                    slx0 = lx; sly0 = ly; slz0 = lz;
                    shw0 = halfW; sr0 = sr; sg0 = sg; sb0 = sb; sa0 = sa1;
                  }
                  ws.px = wx; ws.py = wy; ws.pz = wz;
                  ws.lx = lx; ws.ly = ly; ws.lz = lz;
                  ws.halfW = halfW; ws.r = sr; ws.g = sg; ws.b = sb; ws.alpha = targetAlpha;
                } else if (dist >= 12.0) {
                  ws.px = wx; ws.py = wy; ws.pz = wz;
                  ws.lx = lx; ws.ly = ly; ws.lz = lz;
                  ws.halfW = halfW; ws.r = sr; ws.g = sg; ws.b = sb; ws.alpha = 0;
                }
              } else {
                ws.hasPrev = true;
                ws.px = wx; ws.py = wy; ws.pz = wz;
                ws.lx = lx; ws.ly = ly; ws.lz = lz;
                ws.halfW = halfW; ws.r = sr; ws.g = sg; ws.b = sb; ws.alpha = 0;
              }
            } else {
              ws.hasPrev = false;
              ws.alpha = 0;
            }

            // Short contact puffs already cover the impact itself.
            if (simTime < slot.impactUntil) continue;

            // Tyre smoke on asphalt/concrete (0, 1)
            if (!isBurst && sIdx <= 1 && slip > 1.4 && load > 200) {
              const intensity = Math.min(2.5, (slip - 1.2) * 0.14 * (load / 3500));
              ws.smokeAcc += dt * (12.0 + intensity * 18.0) * rate;
              while (ws.smokeAcc >= 1.0) {
                ws.smokeAcc -= 1.0;
                const omega = Number.isFinite(wh.omega) ? wh.omega : 0;
                const spinKick = -Math.max(-18, Math.min(18, omega * 0.12));
                const dens = Math.min(0.46, 0.14 + intensity * 0.14);
                spawnSmoke(
                  wx + (rand() - 0.5) * 0.25, wy + 0.12, wz + (rand() - 0.5) * 0.25,
                  vx * 0.25 + fx * spinKick + (rand() - 0.5) * 1.1,
                  0.65 + rand() * 0.85,
                  vz * 0.25 + fz * spinKick + (rand() - 0.5) * 1.1,
                  0.38 + rand() * 0.16, 2.6 + rand() * 1.8, 2.1 + rand() * 1.5,
                  DUST_COLORS[si], DUST_COLORS[si + 1], DUST_COLORS[si + 2],
                  dens, 0
                );
              }
            }

            // Dust & thrown grit on grass, dirt, gravel, rock, sand (2..6)
            if (sIdx >= 2 && (slip > 1.2 || speed > 8.0)) {
              const driveDust = speed > 8.0 ? Math.min(1.0, (speed - 8.0) / 28.0) * 0.55 : 0;
              const slipDust = slip > 1.2 ? Math.min(2.0, (slip - 1.0) * 0.14 * (load / 3500)) : 0;
              const totalDust = Math.max(driveDust, slipDust);
              ws.dustAcc += dt * (7.0 + totalDust * 16.0) * rate;
              while (ws.dustAcc >= 1.0) {
                ws.dustAcc -= 1.0;
                const dens = Math.min(0.42, 0.10 + totalDust * 0.16);
                spawnSmoke(
                  wx + (rand() - 0.5) * 0.3, wy + 0.12, wz + (rand() - 0.5) * 0.3,
                  vx * 0.2 - fx * (1.2 + rand() * 1.8) + (rand() - 0.5) * 1.2,
                  0.5 + rand() * 0.9,
                  vz * 0.2 - fz * (1.2 + rand() * 1.8) + (rand() - 0.5) * 1.2,
                  0.42 + rand() * 0.2, 2.4 + rand() * 1.8, 1.7 + rand() * 1.2,
                  DUST_COLORS[si], DUST_COLORS[si + 1], DUST_COLORS[si + 2],
                  dens, 1
                );
                // Thrown grit pebbles on dirt/gravel/sand/grass
                if ((slip > 2.0 || speed > 15.0) && rand() < 0.35 * rate) {
                  spawnDebris(
                    wx, wy + 0.08, wz,
                    vx * 0.3 - fx * (3.0 + rand() * 4.5) + (rand() - 0.5) * 2.2,
                    1.6 + rand() * 2.8,
                    vz * 0.3 - fz * (3.0 + rand() * 4.5) + (rand() - 0.5) * 2.2,
                    0.025 + rand() * 0.03, 4.0 + rand() * 3.0,
                    DUST_COLORS[si] * 0.8, DUST_COLORS[si + 1] * 0.8, DUST_COLORS[si + 2] * 0.8
                  );
                }
              }
            }
          }
        }

        // Hood: steam (>112 C), dark smoke (engineDamage > 0.6), fire + black smoke (> 0.95)
        const hx = car.hood ? car.hood.x : (pos ? pos.x + fx * 1.3 + ux * 0.6 : 0);
        const hy = car.hood ? car.hood.y : (pos ? pos.y + fy * 1.3 + uy * 0.6 : 0);
        const hz = car.hood ? car.hood.z : (pos ? pos.z + fz * 1.3 + uz * 0.6 : 0);

        const leak = Math.min(1, Math.max(0, car.leak || 0));
        if (leak && Number.isFinite(hx) && Number.isFinite(hy) && Number.isFinite(hz)) {
          coolant.drip(slot, dt, rate, leak, hx, hy, hz, vx, vy, vz);
        } else {
          slot.dripAcc = slot.flowTime = 0;
        }

        if ((leak || car.coolant > 112) && Number.isFinite(hx)) {
          const heat = car.coolant > 112 ? Math.min(2.0, (car.coolant - 112) / 18) : 0;
          const steamRate = Math.max(heat ? 8 + heat * 14 : 0, 17 * leak);
          slot.steamAcc += dt * steamRate * rate;
          while (slot.steamAcc >= 1.0) {
            slot.steamAcc -= 1.0;
            spawnSmoke(
              hx + (rand() - 0.5) * 0.35, hy + 0.1, hz + (rand() - 0.5) * 0.35,
              vx * 0.35 + (rand() - 0.5) * 0.8, 1.8 + rand() * 1.4, vz * 0.35 + (rand() - 0.5) * 0.8,
              0.16, 0.78 + rand() * 0.54 + heat * 0.24, 0.85 + rand() * 0.6,
              0.88, 0.90, 0.93, 0.16 + Math.max(heat * 0.11, leak * 0.08), 2
            );
          }
        }

        if (car.engineDamage > 0.6 && Number.isFinite(hx)) {
          const isFire = car.engineDamage > 0.95;
          slot.dmgSmokeAcc += dt * (isFire ? 22 : 11) * rate;
          while (slot.dmgSmokeAcc >= 1.0) {
            slot.dmgSmokeAcc -= 1.0;
            const shade = isFire ? 0.08 : (0.28 - (car.engineDamage - 0.6) * 0.45);
            spawnSmoke(
              hx + (rand() - 0.5) * 0.35, hy + 0.12, hz + (rand() - 0.5) * 0.35,
              vx * 0.3 + (rand() - 0.5) * 0.9, (isFire ? 2.4 : 1.5) + rand() * 1.2, vz * 0.3 + (rand() - 0.5) * 0.9,
              0.32, isFire ? 2.4 : 1.9, isFire ? 2.0 : 1.6,
              shade, shade, shade, isFire ? 0.58 : 0.38, 3
            );
            if (isFire && rand() < 0.7) {
              spawnSpark(
                hx + (rand() - 0.5) * 0.3, hy + 0.1, hz + (rand() - 0.5) * 0.3,
                vx * 0.3 + (rand() - 0.5) * 1.4, 2.2 + rand() * 2.5, vz * 0.3 + (rand() - 0.5) * 1.4,
                0.08 + rand() * 0.07, 0.18 + rand() * 0.16, 1
              );
            }
          }
        }

        // Exhaust: faint haze + limiter flame pops
        if (car.ignition && !car.stalled && !car.asleep) {
          const ex = car.exhaust ? car.exhaust.x : (pos ? pos.x - fx * 2.0 + ux * 0.25 : 0);
          const ey = car.exhaust ? car.exhaust.y : (pos ? pos.y - fy * 2.0 + uy * 0.25 : 0);
          const ez = car.exhaust ? car.exhaust.z : (pos ? pos.z - fz * 2.0 + uz * 0.25 : 0);
          if (Number.isFinite(ex)) {
            const rpmRatio = car.maxRpm > 0 ? Math.min(1.2, (car.rpm || 0) / car.maxRpm) : 0.3;
            slot.exhaustAcc += dt * (4.0 + rpmRatio * 7.0) * rate;
            while (slot.exhaustAcc >= 1.0) {
              slot.exhaustAcc -= 1.0;
              spawnSmoke(
                ex, ey, ez,
                vx * 0.4 - fx * (1.8 + rpmRatio * 2.5) + (rand() - 0.5) * 0.3,
                0.35 + rand() * 0.4,
                vz * 0.4 - fz * (1.8 + rpmRatio * 2.5) + (rand() - 0.5) * 0.3,
                0.12, 0.75 + rand() * 0.4, 0.7 + rand() * 0.4,
                0.55, 0.56, 0.58, 0.09 + (car.throttle || 0) * 0.07, 0
              );
            }
            if (car.limiter) {
              slot.flameAcc += dt * 16.0 * rate;
              while (slot.flameAcc >= 1.0) {
                slot.flameAcc -= 1.0;
                if (rand() < 0.65) {
                  spawnSpark(
                    ex, ey, ez,
                    vx - fx * (8.0 + rand() * 6.0) + (rand() - 0.5) * 0.8,
                    (rand() - 0.3) * 0.8,
                    vz - fz * (8.0 + rand() * 6.0) + (rand() - 0.5) * 0.8,
                    0.065 + rand() * 0.035, 0.07 + rand() * 0.06, 1
                  );
                }
              }
            }
          }
        }
      }
    }

    coolant.update(dt, simTime);

    // 2. Simulate & pack Smoke/Dust
    const camX = camera && camera.position ? camera.position.x : 0;
    const camY = camera && camera.position ? camera.position.y : 5;
    const camZ = camera && camera.position ? camera.position.z : 10;

    let smCount = 0;
    const smCap = qCfg.smoke;
    const dragSmoke = Math.exp(-1.5 * dt);
    for (let i = 0; i < smCap; i++) {
      if (!smActive[i]) continue;
      const i2 = i * 2;
      const age = smLife[i2] + dt;
      const maxLife = smLife[i2 + 1];
      if (age >= maxLife) {
        smActive[i] = 0;
        continue;
      }
      smLife[i2] = age;
      const i3 = i * 3;
      const i4 = i * 4;

      smVel[i3] *= dragSmoke;
      smVel[i3 + 2] *= dragSmoke;
      smVel[i3 + 1] = smVel[i3 + 1] * dragSmoke + 0.32 * dt; // buoyancy

      const px = smPos[i3] + smVel[i3] * dt;
      const py = smPos[i3 + 1] + smVel[i3 + 1] * dt;
      const pz = smPos[i3 + 2] + smVel[i3 + 2] * dt;
      smPos[i3] = px; smPos[i3 + 1] = py; smPos[i3 + 2] = pz;
      smMeta[i4] += smMeta[i4 + 1] * dt;

      const dx = px - camX, dy = py - camY, dz = pz - camZ;
      smSortIdx[smCount] = i;
      smSortDist[smCount] = dx * dx + dy * dy + dz * dz;
      smCount++;
    }

    if (smCount > 1) sortSmoke(0, smCount - 1);

    const smPosOut = smAttrPosSize.array;
    const smColOut = smAttrColor.array;
    const smMetaOut = smAttrMeta.array;
    for (let k = 0; k < smCount; k++) {
      const i = smSortIdx[k];
      const i2 = i * 2, i3 = i * 3, i4 = i * 4, k4 = k * 4;
      const t = smLife[i2] / smLife[i2 + 1];
      const grow = 1.0 - (1.0 - t) * (1.0 - t);
      const size = smSize[i2] + (smSize[i2 + 1] - smSize[i2]) * grow;
      const fadeIn = t < 0.12 ? t / 0.12 : 1.0;
      const fadeOut = (1.0 - t);

      smPosOut[k4] = smPos[i3];
      smPosOut[k4 + 1] = smPos[i3 + 1];
      smPosOut[k4 + 2] = smPos[i3 + 2];
      smPosOut[k4 + 3] = size;

      smColOut[k4] = smCol[i4];
      smColOut[k4 + 1] = smCol[i4 + 1];
      smColOut[k4 + 2] = smCol[i4 + 2];
      smColOut[k4 + 3] = smCol[i4 + 3] * fadeIn * fadeOut * fadeOut;

      smMetaOut[k4] = smMeta[i4];
      smMetaOut[k4 + 1] = t;
      smMetaOut[k4 + 2] = smMeta[i4 + 2];
      smMetaOut[k4 + 3] = smMeta[i4 + 3];
    }
    smGeo.instanceCount = smCount;
    if (smCount > 0) {
      smAttrPosSize.needsUpdate = true;
      smAttrColor.needsUpdate = true;
      smAttrMeta.needsUpdate = true;
    }

    // 3. Simulate & pack Sparks / Flames
    let spCount = 0;
    const spCap = qCfg.sparks;
    const spPosOut = spAttrPosScale.array;
    const spVelOut = spAttrVelAge.array;
    const spColOut = spAttrColorHdr.array;

    for (let i = 0; i < spCap; i++) {
      if (!spActive[i]) continue;
      const i2 = i * 2;
      const age = spLife[i2] + dt;
      const maxLife = spLife[i2 + 1];
      if (age >= maxLife) {
        spActive[i] = 0;
        continue;
      }
      spLife[i2] = age;
      const i3 = i * 3;
      const isFlame = spKind[i] === 1;

      if (!isFlame) {
        spVel[i3 + 1] -= 9.81 * dt;
      } else {
        spVel[i3] *= 0.92;
        spVel[i3 + 1] += 2.5 * dt;
        spVel[i3 + 2] *= 0.92;
      }

      let px = spPos[i3] + spVel[i3] * dt;
      let py = spPos[i3 + 1] + spVel[i3 + 1] * dt;
      let pz = spPos[i3 + 2] + spVel[i3 + 2] * dt;

      if (!isFlame && spVel[i3 + 1] < 0) {
        const gy = heightAt(px, pz);
        if (py <= gy + 0.01) {
          if (spMisc[i2 + 1] < 0.5) {
            py = gy + 0.02;
            spVel[i3 + 1] = -spVel[i3 + 1] * (0.35 + rand() * 0.25);
            spVel[i3] *= 0.72;
            spVel[i3 + 2] *= 0.72;
            spMisc[i2 + 1] = 1;
          } else {
            py = gy + 0.01;
            spVel[i3 + 1] = 0;
            spVel[i3] *= 0.85;
            spVel[i3 + 2] *= 0.85;
          }
        }
      }
      spPos[i3] = px; spPos[i3 + 1] = py; spPos[i3 + 2] = pz;

      const t = age / maxLife;
      const k4 = spCount * 4;
      spPosOut[k4] = px; spPosOut[k4 + 1] = py; spPosOut[k4 + 2] = pz; spPosOut[k4 + 3] = spMisc[i2];
      spVelOut[k4] = spVel[i3]; spVelOut[k4 + 1] = spVel[i3 + 1]; spVelOut[k4 + 2] = spVel[i3 + 2]; spVelOut[k4 + 3] = t;

      // Cooling from white-hot (HDR > 1) to orange-red
      if (isFlame) {
        spColOut[k4]     = 5.5 * (1.0 - t * 0.4);
        spColOut[k4 + 1] = 2.6 * (1.0 - t * 0.7);
        spColOut[k4 + 2] = 0.9 * (1.0 - t);
        spColOut[k4 + 3] = (1.0 - t) * 0.9;
      } else {
        const cool = 1.0 - t;
        spColOut[k4]     = 2.2 + 5.8 * cool;
        spColOut[k4 + 1] = 0.4 + 6.2 * cool * cool;
        spColOut[k4 + 2] = 0.05 + 4.8 * cool * cool * cool;
        spColOut[k4 + 3] = Math.min(1.0, cool * 1.4);
      }
      spCount++;
    }
    spGeo.instanceCount = spCount;
    if (spCount > 0) {
      spAttrPosScale.needsUpdate = true;
      spAttrVelAge.needsUpdate = true;
      spAttrColorHdr.needsUpdate = true;
    }

    // 4. Simulate & pack Debris
    let dbCount = 0;
    const dbCap = qCfg.debris;
    const dbPosOut = dbAttrPosScale.array;
    const dbQuatOut = dbAttrQuat.array;
    const dbColOut = dbAttrColor.array;

    for (let i = 0; i < dbCap; i++) {
      if (!dbActive[i]) continue;
      const i2 = i * 2;
      const age = dbLife[i2] + dt;
      const maxLife = dbLife[i2 + 1];
      if (age >= maxLife) {
        dbActive[i] = 0;
        continue;
      }
      dbLife[i2] = age;

      const i3 = i * 3;
      const i4 = i * 4;
      if (!dbResting[i]) {
        dbVel[i3 + 1] -= 9.81 * dt;
        let px = dbPos[i3] + dbVel[i3] * dt;
        let py = dbPos[i3 + 1] + dbVel[i3 + 1] * dt;
        let pz = dbPos[i3 + 2] + dbVel[i3 + 2] * dt;

        // Integrate quaternion
        const wx = dbAng[i3] * 0.5 * dt;
        const wy = dbAng[i3 + 1] * 0.5 * dt;
        const wz = dbAng[i3 + 2] * 0.5 * dt;
        const qx = dbQuat[i4], qy = dbQuat[i4 + 1], qz = dbQuat[i4 + 2], qw = dbQuat[i4 + 3];
        let nqx = qx + (qw * wx + qy * wz - qz * wy);
        let nqy = qy + (qw * wy - qx * wz + qz * wx);
        let nqz = qz + (qw * wz + qx * wy - qy * wx);
        let nqw = qw - (qx * wx + qy * wy + qz * wz);
        const qLen = Math.hypot(nqx, nqy, nqz, nqw) || 1;
        dbQuat[i4] = nqx / qLen; dbQuat[i4 + 1] = nqy / qLen; dbQuat[i4 + 2] = nqz / qLen; dbQuat[i4 + 3] = nqw / qLen;

        const gy = heightAt(px, pz) + dbSize[i] * 0.22;
        if (py <= gy) {
          py = gy;
          if (Math.abs(dbVel[i3 + 1]) > 1.2) {
            dbVel[i3 + 1] = -dbVel[i3 + 1] * 0.32;
            dbVel[i3] *= 0.55;
            dbVel[i3 + 2] *= 0.55;
            dbAng[i3] *= 0.6;
            dbAng[i3 + 1] *= 0.6;
            dbAng[i3 + 2] *= 0.6;
          } else {
            dbVel[i3] = 0; dbVel[i3 + 1] = 0; dbVel[i3 + 2] = 0;
            dbAng[i3] = 0; dbAng[i3 + 1] = 0; dbAng[i3 + 2] = 0;
            dbResting[i] = 1;
          }
        }
        dbPos[i3] = px; dbPos[i3 + 1] = py; dbPos[i3 + 2] = pz;
      }

      const fade = maxLife - age < 1.5 ? Math.max(0, (maxLife - age) / 1.5) : 1.0;
      const k4 = dbCount * 4;
      dbPosOut[k4] = dbPos[i3]; dbPosOut[k4 + 1] = dbPos[i3 + 1]; dbPosOut[k4 + 2] = dbPos[i3 + 2]; dbPosOut[k4 + 3] = dbSize[i];
      dbQuatOut[k4] = dbQuat[i4]; dbQuatOut[k4 + 1] = dbQuat[i4 + 1]; dbQuatOut[k4 + 2] = dbQuat[i4 + 2]; dbQuatOut[k4 + 3] = dbQuat[i4 + 3];
      dbColOut[k4] = dbCol[i3]; dbColOut[k4 + 1] = dbCol[i3 + 1]; dbColOut[k4 + 2] = dbCol[i3 + 2]; dbColOut[k4 + 3] = fade;
      dbCount++;
    }
    dbGeo.instanceCount = dbCount;
    if (dbCount > 0) {
      dbAttrPosScale.needsUpdate = true;
      dbAttrQuat.needsUpdate = true;
      dbAttrColor.needsUpdate = true;
    }

    // 5. Update skid marks draw range
    skGeo.setDrawRange(0, skCount * 6);
    if (skCount > 0) {
      skAttrPos.needsUpdate = true;
      skAttrCol.needsUpdate = true;
      skAttrBirth.needsUpdate = true;
    }
  }

  // --- Public: clear() ---
  function clear() {
    windowEnd = 0;
    glass.clear();
    parts.clear();
    coolant.clear();
    partBudget.reset();
    dustBudget.reset();
    smActive.fill(0);
    spActive.fill(0);
    dbActive.fill(0);
    smCursor = 0;
    spCursor = 0;
    dbCursor = 0;
    skHead = 0;
    skCount = 0;
    smGeo.instanceCount = 0;
    spGeo.instanceCount = 0;
    dbGeo.instanceCount = 0;
    skGeo.setDrawRange(0, 0);
    for (let c = 0; c < MAX_CAR_SLOTS; c++) {
      const s = carSlots[c];
      s.id = null;
      s.used = -1;
    }
  }

  // --- Public: setQuality(q) ---
  function setQuality(q) {
    if (!QUALITY_PRESETS[q]) return;
    quality = q;
    qCfg = QUALITY_PRESETS[q];
    for (let i = qCfg.smoke; i < MAX_SMOKE; i++) smActive[i] = 0;
    for (let i = qCfg.sparks; i < MAX_SPARKS; i++) spActive[i] = 0;
    for (let i = qCfg.debris; i < MAX_DEBRIS; i++) dbActive[i] = 0;
    if (skCount > qCfg.skids) skCount = qCfg.skids;
  }

  // sürücü gözünde kabine giren parçacıklar çizilmez
  for (const m of [smMat, spMat, dbMat]) m.uniforms.kabin = cabin;
  function setInside(v) { cabin.value = v ? 1.4 : 0; }

  return { events, update, clear, setQuality, setInside };
}
