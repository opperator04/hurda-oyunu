// Zemin ve yol malzemeleri: katmanlı kaplama dizisi, yükseklikle karışan sınırlar, gerçek yüzey normali.
import * as THREE from 'three';
import { N, CELL } from './harita.js';

export const LAYERS = ['asfalt', 'beton', 'cim', 'bozkir', 'toprak', 'kuruToprak', 'cakil', 'kaya', 'ucurum'];
const HALF = 600;

// R: yüzey türü, G: güneş görünürlüğü (dağ gölgesi)
const grids = new WeakMap();
/* (x, z) noktasında güneş görünürlüğü 0…1 */
export const sunVisibility = (map) => (x, z) => { const d = grids.get(map); if (!d) return 1; const i = Math.round((x + HALF) / CELL), j = Math.round((z + HALF) / CELL); return i < 0 || j < 0 || i >= N || j >= N ? 1 : d[(j * N + i) * 4 + 1] / 255; };
function surfaceMap(map, heightAt, sun) {
  const data = new Uint8Array(N * N * 4), H = new Float32Array(N * N); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) H[z * N + x] = heightAt(-HALF + x * CELL, -HALF + z * CELL);
  const at = (x, z) => { const X = Math.max(0, Math.min(N - 1.001, x)), Z = Math.max(0, Math.min(N - 1.001, z)), i = X | 0, j = Z | 0, f = X - i, g = Z - j, o = j * N + i; return (H[o] * (1 - f) + H[o + 1] * f) * (1 - g) + (H[o + N] * (1 - f) + H[o + N + 1] * f) * g; };
  const hz = Math.hypot(sun.x, sun.z) || 1, dx = sun.x / hz, dz = sun.z / hz, up = sun.y / hz;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = z * N + x, y = H[i] + 0.4; let vis = 1; for (let d = 3; d < 130; d *= 1.13) { const c = (y + up * d * CELL - at(x + dx * d, z + dz * d)) / (d * CELL); vis = Math.min(vis, c * 26 + 0.5); if (vis <= 0) break; }
    data[i * 4] = map.surfaces[i]; data[i * 4 + 1] = Math.max(0, Math.min(1, vis)) * 255; data[i * 4 + 3] = 255;
  }
  grids.set(map, data); const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}

const NOISE = `
float tH(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float tN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(tH(i), tH(i+vec2(1.,0.)), f.x), mix(tH(i+vec2(0.,1.)), tH(i+vec2(1.,1.)), f.x), f.y); }
float tF(vec2 p){ return tN(p)*.53 + tN(p*2.13+7.)*.29 + tN(p*4.31+19.)*.18; }`;

export function createTerrainMaterial(map, assets, heightAt, sun) {
  const size = LAYERS.map((n) => assets.textures(n).size || 4), arr = assets.arrays ? assets.arrays(LAYERS) : { renk: null, normal: null };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  const surf = surfaceMap(map, heightAt, sun);
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSurf: { value: surf }, uRenk: { value: arr.renk }, uNor: { value: arr.normal }, uSz: { value: size } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wP; varying vec3 wN;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nwP = (modelMatrix * vec4(transformed, 1.)).xyz; wN = objectNormal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler2DArray; varying vec3 wP; varying vec3 wN; uniform sampler2D uSurf; uniform sampler2DArray uRenk, uNor; uniform float uSz[9]; ${NOISE}
      vec3 gCol, gNor; float gRgh, gSun, gAo;
      // iki kaydırılmış örnek arasında geçiş: kaplama tekrarı görünmez
      void lay(int L, vec2 p, vec2 dx, vec2 dy, out vec3 c, out vec2 n){
        float z = uSz[L]; vec2 u = p / z; dx /= z; dy /= z;
        float k = tN(p * .11) * 8., i = floor(k), f = k - i; vec2 a = sin(vec2(3., 7.) * i), b = sin(vec2(3., 7.) * (i + 1.));
        vec3 ca = textureGrad(uRenk, vec3(u + a, float(L)), dx, dy).rgb, cb = textureGrad(uRenk, vec3(u + b, float(L)), dx, dy).rgb;
        float m = smoothstep(.2, .8, f - .1 * dot(ca - cb, vec3(1.))); c = mix(ca, cb, m);
        n = mix(textureGrad(uNor, vec3(u + a, float(L)), dx, dy).xy, textureGrad(uNor, vec3(u + b, float(L)), dx, dy).xy, m) * 2. - 1.;
      }
      void tri(int L, vec3 p, vec3 n, vec3 dx, vec3 dy, float z, out vec3 c, out vec3 g){
        vec3 w = pow(abs(n), vec3(5.)); w /= w.x + w.y + w.z; c = vec3(0.); g = vec3(0.); float l = float(L); vec2 t;
        if (w.x > .02) { c += w.x * textureGrad(uRenk, vec3(p.zy / z, l), dx.zy / z, dy.zy / z).rgb; t = textureGrad(uNor, vec3(p.zy / z, l), dx.zy / z, dy.zy / z).xy * 2. - 1.; g += w.x * vec3(0., -t.y, t.x); }
        if (w.y > .02) { c += w.y * textureGrad(uRenk, vec3(p.xz / z, l), dx.xz / z, dy.xz / z).rgb; t = textureGrad(uNor, vec3(p.xz / z, l), dx.xz / z, dy.xz / z).xy * 2. - 1.; g += w.y * vec3(t.x, 0., -t.y); }
        if (w.z > .02) { c += w.z * textureGrad(uRenk, vec3(p.xy / z, l), dx.xy / z, dy.xy / z).rgb; t = textureGrad(uNor, vec3(p.xy / z, l), dx.xy / z, dy.xy / z).xy * 2. - 1.; g += w.z * vec3(t.x, -t.y, 0.); }
      }
      void ground(){
        vec3 P = wP, Ng = normalize(wN), Dx = dFdx(P), Dy = dFdy(P); vec2 p = P.xz, dx = Dx.xz, dy = Dy.xz; float dist = distance(P, cameraPosition);
        vec2 warp = (vec2(tF(p * .42), tF(p * .42 + 41.)) - .5) * 1.7;
        vec2 g = clamp((p + 600.) * .5 + warp * .75, vec2(0.), vec2(599.99)); ivec2 i0 = ivec2(floor(g)); vec2 f = g - vec2(i0);
        float w[9]; for (int i = 0; i < 9; i++) w[i] = 0.;
        float dry = smoothstep(.34, .60, tF(p * .021)), mud = smoothstep(.40, .62, tF(p * .05 + 90.));
        bool paved = (abs(p.x) <= 132. && abs(p.y) <= 92.) || distance(p, vec2(370., 415.)) <= 26., outside = any(greaterThan(abs(p), vec2(599.5)));
        for (int c = 0; c < 4; c++) {
          ivec2 o = ivec2(c & 1, c >> 1); float k = (o.x == 1 ? f.x : 1. - f.x) * (o.y == 1 ? f.y : 1. - f.y); int id = int(texelFetch(uSurf, i0 + o, 0).r * 255. + .5);
          if (id == 0 && !paved) id = 6; if (outside) { float o3 = smoothstep(.25, .75, tF(p * .012 + 31.)); w[3] += k * (1. - o3); w[4] += k * o3; continue; }
          if (id == 0) w[0] += k; else if (id == 1) w[1] += k; else if (id == 2) { w[2] += k * (1. - dry) * .8; w[3] += k * (.2 + .8 * dry); } else if (id == 3) { w[4] += k * (1. - mud); w[5] += k * mud; }
          else if (id == 4) w[6] += k; else if (id == 5) w[7] += k; else { w[4] += k * .7; w[5] += k * .3; }
        }
        // çimle toprak arasında doğal açıklıklar
        float bare = smoothstep(.55, .72, tF(p * .13 + 13.)) * (w[2] + w[3]) * smoothstep(420., 120., dist); w[5] += bare * .8; w[2] *= 1. - bare * .8; w[3] *= 1. - bare * .8;
        float steep = 1. - Ng.y, rock = smoothstep(.17, .36, steep + (tF(p * .2) - .5) * .16); 
        vec3 C[9]; vec2 Nn[9]; float top = 0.;
        for (int i = 0; i < 8; i++) { if (i == 7 || w[i] < .02 || rock > .98) { w[i] = i == 7 ? w[i] : 0.; continue; } lay(i, p, dx, dy, C[i], Nn[i]); float h = dot(C[i], vec3(.33)) * 1.6; w[i] = w[i] * (.25 + h); top = max(top, w[i]); }
        vec3 col = vec3(0.); vec2 nn = vec2(0.); float sum = 0., rough = 0.;
        for (int i = 0; i < 7; i++) { float k = max(0., w[i] - top * mix(.55, .0, smoothstep(60., 320., dist))); if (k <= 0.) continue; vec3 c = C[i]; float r = .93;
          if (i == 0) { r = .84; c *= .92; } else if (i == 1) r = .78; else if (i == 2) c *= vec3(.52, .56, .39); else if (i == 3) c *= vec3(.56, .56, .45); else if (i == 4) c *= vec3(.98, 1.0, .99); else if (i == 5) c *= vec3(.66, .60, .50); else if (i == 6) c *= vec3(.46, .42, .36);
          col += c * k; nn += Nn[i] * k; rough += r * k; sum += k; }
        if (sum > 0.) { col /= sum; nn /= sum; rough /= sum; }
        vec3 n3 = vec3(nn.x, 0., -nn.y); rock = max(rock, w[7] > .02 ? smoothstep(.3, .7, w[7]) : 0.);
        if (rock > .01) {
          vec3 c1, n1, c2, n2; tri(7, P, Ng, Dx, Dy, uSz[7] * 1.6, c1, n1); vec3 q = P * mat3(.8, 0., .6, 0., 1., 0., -.6, 0., .8); vec3 qx = Dx * mat3(.8, 0., .6, 0., 1., 0., -.6, 0., .8), qy = Dy * mat3(.8, 0., .6, 0., 1., 0., -.6, 0., .8);
          tri(8, q, Ng, qx, qy, 34., c2, n2); float far = smoothstep(15., 160., dist); vec3 rc = mix(c1, c1 * (c2 / .34), .55); rc = mix(rc, c2 * vec3(1.0, .93, .84), far * .7);
          rc *= mix(vec3(.70, .69, .67), vec3(.98, .94, .86), tF(vec2(P.y * .10 + tN(p * .03) * 2., p.x * .004))); vec3 rn = n1 * mix(1., .3, far) + n2 * mix(.5, 1.1, far);
          float dust = smoothstep(.62, .86, Ng.y + (dot(c1, vec3(.33)) - .3) * .5); float e = clamp(rock * 1.25 - dust * .35, 0., 1.); col = mix(col, rc, e); n3 = mix(n3, rn, e); rough = mix(rough, .86, e);
        }
        // geniş ölçekli renk ve nem farkı
        float big = tF(p * .0065), midv = tF(p * .055 + 5.); col *= mix(.76, 1.16, big) * mix(.88, 1.09, midv); col = mix(col, col * vec3(1.05, .99, .90), smoothstep(.4, .7, tF(p * .011 + 60.)));
        col *= 1. - .25 * smoothstep(40., 4., dist) * (1. - smoothstep(.10, .30, dot(col, vec3(.33))));
        float ns = mix(1.25, .45, smoothstep(30., 260., dist)); gNor = normalize(Ng + n3 * ns); gCol = col; gRgh = rough;
        vec2 u = clamp((p + 600.) * .5, vec2(0.), vec2(599.99)); ivec2 j = ivec2(floor(u)); vec2 e = fract(u); e = e * e * (3. - 2. * e);
        gSun = mix(mix(texelFetch(uSurf, j, 0).g, texelFetch(uSurf, j + ivec2(1, 0), 0).g, e.x), mix(texelFetch(uSurf, j + ivec2(0, 1), 0).g, texelFetch(uSurf, j + ivec2(1, 1), 0).g, e.x), e.y);
        if (any(greaterThan(abs(p), vec2(600.)))) gSun = 1.;
      }`)
      .replace('#include <map_fragment>', 'ground(); diffuseColor.rgb = gCol;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRgh;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gNor, 0.)).xyz);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= gSun; reflectedLight.directSpecular *= gSun;');
  };
  mat.customProgramCacheKey = () => 'zemin2'; return mat;
}

/* Yol: 'yol' kaplaması, ziftli çatlaklar, yamalar, teker izi, aşınmış boya, stabilize kenar */
export function createRoadMaterial(assets, { gravel = false, runway = false } = {}) {
  const a = assets.textures('yol'), c = assets.textures('cakil');
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0, alphaTest: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uA: { value: a.renk }, uAn: { value: a.normal }, uC: { value: c.renk }, uCn: { value: c.normal }, uSA: { value: a.size || 2 }, uSC: { value: c.size || 2 } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLineMask; varying vec2 rU; varying vec3 rP, rN; varying float rM;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nrU = uv; rP = (modelMatrix * vec4(transformed, 1.)).xyz; rN = objectNormal; rM = aLineMask;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 rU; varying vec3 rP, rN; varying float rM; uniform sampler2D uA, uAn, uC, uCn; uniform float uSA, uSC; ${NOISE} vec3 gN; float gR;
      vec3 two(sampler2D t, vec2 u, float m){ return mix(texture2D(t, u).rgb, texture2D(t, u * .61 + vec2(.37, .71)).rgb, m); }`)
      .replace('#include <map_fragment>', `
        vec2 p = rP.xz; float u = rU.x, m = smoothstep(.35, .65, tF(p * .16)), out_ = max(max(-u, u - 1.), 0.); vec3 col; vec2 nn; gR = .84;
        vec3 gc = two(uC, p / uSC, m) * vec3(.66, .61, .54) * mix(.8, 1.12, tF(p * .3)); vec2 gn = two(uCn, p / uSC, m).xy * 2. - 1.;
        float edge = tF(p * 2.1) * .5 + tF(p * 7.) * .3, al;
        ${gravel ? `
          float rut = exp(-pow((u - .27) * 9., 2.)) + exp(-pow((u - .73) * 9., 2.)); col = gc * mix(1., .80, clamp(rut, 0., 1.)); nn = gn * mix(1., .45, clamp(rut, 0., 1.)); gR = .95;
          col = mix(col, col * vec3(.92, .96, .70), smoothstep(.5, .75, tF(p * .8)) * smoothstep(.16, .04, abs(u - .5)) * .6); al = 1. - smoothstep(.0, .62, out_ + edge - .34);` : `
          vec3 ac = two(uA, p / uSA, m); vec2 an = two(uAn, p / uSA, m).xy * 2. - 1.; float lum = dot(ac, vec3(.33)); col = mix(vec3(lum), ac, .55) * vec3(.80, .81, .84);
          col *= mix(.80, 1.12, tF(p * .06)) * mix(.93, 1.05, tN(vec2(u * 14., rU.y * .22)));
          // onarım yaması: yol boyunca dikdörtgen, koyu ve düzgün
          vec2 cell = vec2(floor(u * 2.), floor(rU.y / 9.)); float r1 = tH(cell + 3.), r2 = tH(cell + 17.); vec2 q = vec2(fract(u * 2.), fract(rU.y / 9.)); vec2 b0 = vec2(.12 + r2 * .2, .15 + r1 * .1), b1 = vec2(.92, .45 + r2 * .45);
          float w = .012, patchM = r1 > .84 ? smoothstep(0., w, q.x - b0.x) * smoothstep(0., w, b1.x - q.x) * smoothstep(0., w, q.y - b0.y) * smoothstep(0., w, b1.y - q.y) : 0.; col = mix(col, vec3(.060, .061, .064) * (.7 + lum * 1.6), patchM * .85); an *= 1. - patchM * .5;
          // zift çekilmiş çatlak
          float wob = (tF(vec2(rU.y * .21, 3.)) - .5) * .16 + (tN(vec2(rU.y * 1.6, 8.)) - .5) * .018, seam = smoothstep(.0055, .0028, abs(u - .515 - wob)) * smoothstep(.45, .55, tN(vec2(rU.y * .035, 1.)));
          float cr = floor(rU.y / 13.), cy = (cr + .5 + (tH(vec2(cr, 5.)) - .5) * .7) * 13. + (tF(vec2(u * 5., cr)) - .5) * 1.4; seam = max(seam, tH(vec2(cr, 9.)) > .45 ? smoothstep(.04, .022, abs(rU.y - cy)) : 0.);
          col = mix(col, vec3(.024), seam * .85); gR = mix(gR, .42, seam);
          float tyre = exp(-pow((u - .19) * 17., 2.)) + exp(-pow((u - .36) * 17., 2.)) + exp(-pow((u - .64) * 17., 2.)) + exp(-pow((u - .81) * 17., 2.)); col *= 1. - clamp(tyre, 0., 1.) * .20; gR -= clamp(tyre, 0., 1.) * .10;
          float oil = exp(-pow((u - .275) * 24., 2.)) + exp(-pow((u - .725) * 24., 2.)); col *= 1. - clamp(oil, 0., 1.) * .15 * tF(p * .4);
          float wear = smoothstep(.30, .62, tF(p * 1.4) * .55 + tF(p * 9.) * .25 + lum * .9), line = ${runway ? 'smoothstep(.013, .010, abs(u - .5)) * step(.45, fract(rU.y / 24.)) + smoothstep(.012, .009, abs(u - .05)) + smoothstep(.012, .009, abs(u - .95))' : 'smoothstep(.0125, .0095, abs(u - .5)) * step(.42, fract(rU.y / 7.5)) + smoothstep(.0115, .0085, abs(u - .055)) + smoothstep(.0115, .0085, abs(u - .945))'};
          line = clamp(line, 0., 1.) * rM; col = mix(col, vec3(.56, .55, .51) * (.75 + lum * .7), line * mix(.92, .25, wear)); gR = mix(gR, .6, line * .6); an *= 1. - line * .35;
          // kenar: ufalanan asfalt, stabilize banket
          float brk = smoothstep(-.012, .004, out_ > 0. ? out_ : max(-u, u - 1.) + (edge - .4) * .035); col = mix(col, gc, brk); nn = mix(an, gn, brk); gR = mix(gR, .95, brk); al = 1. - smoothstep(.05, .85, out_ + edge - .40);`}
        diffuseColor.rgb = col; diffuseColor.a = al * rM; if (u >= 0. && u <= 1.) diffuseColor.a = ${gravel ? 'max(al, .5) * rM' : '1.'};
        gN = normalize(normalize(rN) + vec3(nn.x, 0., -nn.y) * mix(.9, .25, smoothstep(20., 120., distance(rP, cameraPosition))));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;').replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);');
  };
  mat.customProgramCacheKey = () => `yol2${gravel}${runway}`; return mat;
}

/* 4K gökyüzü: renk c/(c+1) karekökü olarak saklanır; ufkun altı pus rengine döner */
export function createSky(texture, turn, haze) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false, uniforms: { t: { value: texture }, turn: { value: turn }, gain: { value: 1 }, haze: { value: haze } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .999999; }',
    fragmentShader: `varying vec3 d; uniform sampler2D t; uniform float turn, gain; uniform vec3 haze; void main(){ vec3 n = normalize(d); float u = (atan(n.z, n.x) + turn) / 6.2831853 + .5, e = asin(clamp(n.y, -1., 1.)) / 3.14159265;
      vec2 w = vec2(fract(u), 1. - clamp((.5 - e) / (1147. / 2048.), 0., .998)); vec3 s = textureLod(t, w, 0.).rgb; s *= s; vec3 c = s / max(vec3(.006), 1. - s); c = mix(c, haze, smoothstep(.035, -.012, n.y) * .85); gl_FragColor = vec4(c * gain, 1.); }` }));
  m.frustumCulled = false; m.renderOrder = -100; return m;
}
