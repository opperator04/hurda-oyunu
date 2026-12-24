// Aracın görünen yüzü: her köşe en yakın düğümlere bağlıdır, düğümler nereye giderse sac oraya gider.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCockpitView, cabinMaterials, sporPicker, sporCluster, sporMirror, glassWiper } from './kokpit.js';
import { revLimit } from './liste.js';

const PART = (name) => (/^(BodyHood)/.test(name) ? 'kaput' : /^(BodyRear|BodyTail|BodyTurnsignalsRear|BodyWindowsRear|InteriorRear)/.test(name) ? 'arka'
  : /DoorL/.test(name) ? 'kapiL' : /DoorR/.test(name) ? 'kapiR' : /^Engine/.test(name) ? 'motor' : 'govde');

/* Şekil eşleme: komşuların yeni yerlerinden düğümün dönüşünü bulur (Müller 2016). */
class NodeSkeleton extends THREE.Skeleton {
  constructor(def) {
    super(def.nodes.map(() => new THREE.Bone()), def.nodes.map(() => new THREE.Matrix4()));
    const n = def.nodes.length, near = def.nodes.map(() => []);
    for (const b of def.beams) { near[b.a].push(b.b); near[b.b].push(b.a); }
    this.n = n; this.def = def; this.q = new Float32Array(n * 4); for (let i = 0; i < n; i++) this.q[i * 4 + 3] = 1;
    this.near = near.map((l, i) => { const o = def.nodes[i], same = [...new Set(l)].filter((j) => def.nodes[j].part === o.part || o.part.startsWith('aski')); return Int32Array.from(same.length > 3 ? same : [...new Set(l)]); });
    this.strain = new Float32Array(n);
    this.computeBoneTexture();
  }
  update() { if (this.boneTexture) this.boneTexture.needsUpdate = true; }
  // p: düğüm konumları (dünya), o: gövde merkezi
  pose(p, ox, oy, oz) {
    const { near, q, strain } = this, N = this.def.nodes, M = this.boneMatrices;
    for (let i = 0; i < this.n; i++) {
      const r = N[i], l = near[i], px = p[i * 3], py = p[i * 3 + 1], pz = p[i * 3 + 2];
      let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0, k = 0;
      for (let s = 0; s < l.length; s++) {
        const j = l[s], t = N[j], x = t.x - r.x, y = t.y - r.y, z = t.z - r.z, w = 1 / (x * x + y * y + z * z + 1e-3), X = (p[j * 3] - px) * w, Y = (p[j * 3 + 1] - py) * w, Z = (p[j * 3 + 2] - pz) * w;
        a += X * x; b += X * y; c += X * z; d += Y * x; e += Y * y; f += Y * z; g += Z * x; h += Z * y; k += Z * z;
      }
      let x = q[i * 4], y = q[i * 4 + 1], z = q[i * 4 + 2], w = q[i * 4 + 3], m0, m1, m2, m3, m4, m5, m6, m7, m8;
      for (let it = 0; ; it++) {
        m0 = 1 - 2 * (y * y + z * z); m1 = 2 * (x * y - z * w); m2 = 2 * (x * z + y * w); m3 = 2 * (x * y + z * w); m4 = 1 - 2 * (x * x + z * z); m5 = 2 * (y * z - x * w); m6 = 2 * (x * z - y * w); m7 = 2 * (y * z + x * w); m8 = 1 - 2 * (x * x + y * y);
        if (it === 5) break;
        // omega = Σ r_i × a_i / |Σ r_i · a_i|
        const s = 1 / (Math.abs(m0 * a + m3 * d + m6 * g + m1 * b + m4 * e + m7 * h + m2 * c + m5 * f + m8 * k) + 1e-9);
        const ox_ = (m3 * g - m6 * d + m4 * h - m7 * e + m5 * k - m8 * f) * s, oy_ = (m6 * a - m0 * g + m7 * b - m1 * h + m8 * c - m2 * k) * s, oz_ = (m0 * d - m3 * a + m1 * e - m4 * b + m2 * f - m5 * c) * s;
        const an = Math.sqrt(ox_ * ox_ + oy_ * oy_ + oz_ * oz_); if (an < 1e-5) { it = 4; continue; }
        const sn = Math.sin(an / 2) / an, u = ox_ * sn, v = oy_ * sn, t = oz_ * sn, cw = Math.cos(an / 2);
        const nx = cw * x + u * w + v * z - t * y, ny = cw * y - u * z + v * w + t * x, nz = cw * z + u * y - v * x + t * w, nw = cw * w - u * x - v * y - t * z, il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
        x = nx * il; y = ny * il; z = nz * il; w = nw * il;
      }
      q[i * 4] = x; q[i * 4 + 1] = y; q[i * 4 + 2] = z; q[i * 4 + 3] = w;
      const o = i * 16;
      M[o] = m0; M[o + 1] = m3; M[o + 2] = m6; M[o + 3] = strain[i]; M[o + 4] = m1; M[o + 5] = m4; M[o + 6] = m7; M[o + 7] = 0; M[o + 8] = m2; M[o + 9] = m5; M[o + 10] = m8; M[o + 11] = 0;
      M[o + 12] = px - ox - (m0 * r.x + m1 * r.y + m2 * r.z); M[o + 13] = py - oy - (m3 * r.x + m4 * r.y + m5 * r.z); M[o + 14] = pz - oz - (m6 * r.x + m7 * r.y + m8 * r.z); M[o + 15] = 1;
    }
    this.update();
  }
}

const NOISE = `
varying float vHasar; varying vec3 vYer;
float hH(vec3 p){ p = fract(p*.3183+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float hN(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
 return mix(mix(mix(hH(i),hH(i+vec3(1,0,0)),f.x),mix(hH(i+vec3(0,1,0)),hH(i+vec3(1,1,0)),f.x),f.y),mix(mix(hH(i+vec3(0,0,1)),hH(i+vec3(1,0,1)),f.x),mix(hH(i+vec3(0,1,1)),hH(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec2 hV(vec2 p){ vec2 n=floor(p), f=fract(p); float a=8.,b=8.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j); vec2 o=vec2(hH(vec3(n+g,1.)),hH(vec3(n+g,7.))); vec2 r=g+o-f; float d=dot(r,r); if(d<a){b=a;a=d;}else if(d<b)b=d; } return vec2(sqrt(a),sqrt(b)); }`;
const VERT = (s) => s.replace('#include <common>', '#include <common>\nvarying float vHasar; varying vec3 vYer;').replace('#include <skinning_vertex>', `vYer = position;
  #ifdef USE_SKINNING
    vHasar = skinWeight.x*boneMatX[0][3] + skinWeight.y*boneMatY[0][3] + skinWeight.z*boneMatZ[0][3] + skinWeight.w*boneMatW[0][3];
  #else
    vHasar = 0.;
  #endif
  #include <skinning_vertex>`);

// Boya: ezilen yerde buruşma, boya dökülmesi, çıplak metal
export function damagePaint(m) {
  m.userData.ic = { value: new THREE.Vector3() };   // sürücü gözü: x açık, y ve z cam çevresindeki sacın sınırı
  m.onBeforeCompile = (s) => {
    s.uniforms.ic = m.userData.ic; s.vertexShader = VERT(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 ic; float kap;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float hz = clamp(vHasar*1.3, 0., 1.); float hk = hN(vYer*46.)*.55 + hN(vYer*13.)*.45; float kat = 1. - smoothstep(0., .07, abs(hN(vYer*vec3(9.,11.,9.)+5.)-.5)); float soy = smoothstep(.0,.07, hz*.40 + kat*hz*.22 - hk*.92) * step(.05,hz);
        float cizik = smoothstep(.62,.9, hN(vec3(vYer.x*6., vYer.y*150., vYer.z*5.))) * smoothstep(.08,.5,hz)*.6;
        // metalik pul ve etekte yol tozu
        float pul = hN(vYer*900.); diffuseColor.rgb *= .86 + .3*pul;
        float toz = smoothstep(.62,.18, vYer.y + (hN(vYer*7.)-.5)*.22) * (.35+.5*hN(vYer*31.)) * .55; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.27,.22,.165), toz);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36,.355,.35), max(soy, cizik));
        kap = ic.x * step(ic.y, vYer.y) * step(vYer.z, ic.z); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.022,.021,.02), kap);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1. - kap;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .55, max(max(soy, hz*.35), toz)); roughnessFactor = mix(roughnessFactor, .8, kap);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float a = smoothstep(.04,.7,vHasar); if (a > .01) { // sac kırığı: düz yüzeyler arasında keskin katlar
          vec3 P = vYer*vec3(5.2,6.4,5.2) + 3.; P += (vec3(hN(P*.7), hN(P*.7+9.), hN(P*.7+17.))-.5)*1.3; const float E = .035;
          #define KAT(q) (abs(hN(q)-.5)*1.5 + abs(hN((q)*2.3+4.)-.5)*.6)
          float n0 = KAT(P); vec3 g = vec3(KAT(P+vec3(E,0.,0.)), KAT(P+vec3(0.,E,0.)), KAT(P+vec3(0.,0.,E))) - n0; g = clamp(g/E*.34, -1., 1.);
          normal = normalize(normal - (viewMatrix*vec4(g,0.)).xyz * a * .8); } }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.clearcoat *= (1. - max(toz, soy)) * (1. - kap); material.clearcoatRoughness = mix(material.clearcoatRoughness, .5, max(toz, hz*.4));');
  };
  m.customProgramCacheKey = () => 'boya'; return m;
}
// Cam: gerilince çatlar, daha çok gerilince dökülür
export function damageGlass(m) {
  m.userData.kirik = { value: new Float32Array(12) };
  m.onBeforeCompile = (s) => {
    s.uniforms.kirik = m.userData.kirik;
    s.vertexShader = VERT(s.vertexShader).replace('#include <common>', '#include <common>\nattribute float pano; uniform float kirik[12]; varying float vKirik;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vKirik = kirik[int(pano + .5)];');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vKirik;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { if (vKirik > 1.5) discard;                       // dağıldı: taneleri efekt katmanı yere döker
          float h = max(vHasar*1.6, vKirik > .5 ? .22 + vHasar*2.2 : 0.);
          if (h > .1) { vec2 P = vYer.xz+vYer.yy*vec2(.7,.4); vec2 M0 = vec2(hH(vec3(3.)), .9)*.6; vec2 v = hV(P*15.), u = hV(P*4.);
            float ince = 1.-smoothstep(0.,.05, v.y-v.x), kaba = 1.-smoothstep(0.,.018, u.y-u.x), ag = smoothstep(.25,.85,h + (hN(vYer*4.)-.5)*.5);
            float c = max(ince*ag, kaba*smoothstep(.1,.2,h)), sut = ag*.45;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.74,.80,.79), max(c, sut)); diffuseColor.a = mix(diffuseColor.a, .9, max(c, sut*.9)); } }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n if (vKirik > .5) roughnessFactor = max(roughnessFactor, .28);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(.6)); reflectedLight.indirectSpecular = min(reflectedLight.indirectSpecular, vec3(1.5));\n #ifdef USE_CLEARCOAT\n clearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(.6)); clearcoatSpecularIndirect = min(clearcoatSpecularIndirect, vec3(1.5));\n #endif');   // güneş camda büyük bir top gibi parlamasın
  };
  m.customProgramCacheKey = () => 'cam4'; return m;
}

// Sinyal camı: sol ve sağ ayrı yanar (araç uzayında x > 0 sol)
export function signalLamp(m) {
  m.userData.yan = { value: new THREE.Vector2() };
  m.onBeforeCompile = (s) => { s.uniforms.yan = m.userData.yan; s.vertexShader = VERT(s.vertexShader); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vYer; uniform vec2 yan;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = emissive * (vYer.x > 0. ? yan.x : yan.y);'); };
  m.customProgramCacheKey = () => 'sinyal'; return m;
}
export const PAINTS = { kirmizi: ['Kor kırmızı', 0x9c0b0b], turuncu: ['Turuncu', 0xc64400], sari: ['Hardal', 0xc08a00], yesil: ['Çam yeşili', 0x0f3b26], mavi: ['Gece mavisi', 0x0b2a63], beyaz: ['Sedef', 0xc9c8c2], gri: ['Kurşun', 0x3d4146], siyah: ['Siyah', 0x0b0c0e] };

function components(geo) {                  // bağlı parçalara ayırır (yan yana köşeler aynı parça)
  const P = geo.attributes.position, I = geo.index.array, key = new Map(), root = new Int32Array(P.count), up = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  for (let i = 0; i < P.count; i++) { const k = `${Math.round(P.getX(i) * 2000)},${Math.round(P.getY(i) * 2000)},${Math.round(P.getZ(i) * 2000)}`; root[i] = key.has(k) ? key.get(k) : (key.set(k, i), i); }
  for (let i = 0; i < I.length; i += 3) { const a = up(I[i]); root[up(I[i + 1])] = a; root[up(I[i + 2])] = a; }
  return { of: up, count: P.count };
}

/* glTF'i bir kez işler: malzeme başına tek, düğümlere bağlı geometri + ayrı tekerler. */
export function prepareSpor(gltf, def) {
  const src = [], wheels = { L: [], R: [] }, pick = sporPicker(), glass = {}; gltf.scene.updateMatrixWorld(true);
  const mats = new Map(), material = (m) => {
    if (mats.has(m)) return mats.get(m); let o; const n = m.name;
    if (/^Paint 1/.test(n)) { o = damagePaint(new THREE.MeshPhysicalMaterial({ color: 0x9c0b0b, metalness: 0.6, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.25, normalMap: m.normalMap, normalScale: m.normalScale?.clone().multiplyScalar(0.35) })); o.name = 'boya1'; }
    else if (/^Paint 2/.test(n)) { o = damagePaint(new THREE.MeshPhysicalMaterial({ color: 0x0d0e10, metalness: 0.4, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.12 })); o.name = 'boya2'; }
    else if (n === 'Glass') { o = damageGlass(new THREE.MeshPhysicalMaterial({ color: 0x0a0f10, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.5, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false })); o.name = 'cam'; }
    else if (n === 'Mirror') o = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.02 });
    else if (/Headlight|Brakelight|Signallight/.test(n)) { o = new THREE.MeshStandardMaterial({ color: n === 'Brakelight' ? 0x2a0202 : 0x888888, roughness: 0.25, emissive: n === 'Brakelight' ? 0xff1408 : n === 'Headlight' ? 0xfff3df : 0xff7a10, emissiveIntensity: 0 }); o.name = n; if (n === 'Signallight') signalLamp(o); }
    else { o = m.clone(); if ('transmission' in o) o.transmission = 0; if (o.name === '') o.name = 'plastik'; if (!o.map && o.color.r + o.color.g + o.color.b < 0.06) o.color.addScalar(0.014); }
    mats.set(m, o); return o;
  };
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return; const path = []; for (let q = o; q; q = q.parent) path.push(q.name); const name = o.name.replace(/_\d+$/, ''), chain = path.join('/');
    const w = path.find((x) => /^Wheel(Front|Rear)[LR]$/.test(x));
    if (w) {
      if (!/Rear/.test(w)) return;            // dört tekerde aynı model kullanılır
      let root = o; while (root.name !== w) root = root.parent; const g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(o.matrixWorld));
      wheels[w.slice(-1)].push({ geometry: g, material: material(o.material), kind: /Brake$/.test(o.material.name) ? 'balata' : /Tire/.test(o.material.name) ? 'lastik' : 'jant' }); return;
    }
    if (/^Axles/.test(name) || /Axles/.test(chain)) return;
    const named = path.map((x) => x.replace(/_\d+$/, '')).find((x) => /^(Body|Interior|Engine)/.test(x)) || name;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    if (/^InteriorSteeringDash$/.test(name) || pick.take(name, g, material(o.material), o)) return;
    if (/Door[LR]Mirror$/.test(name) && o.material.name === 'Mirror') { glass[name.includes('DoorL') ? 'L' : 'R'] = g; return; }
    src.push({ g, part: PART(named), split: /PanelsColor2/.test(named), m: material(o.material), gloss: /^Interior|Underside|Engine/.test(named) });
  });
  const wipers = glassWiper(src.filter((s) => s.m.name === 'cam').map((s) => s.g)), C = cabinMaterials('spor'), extra = [sporCluster(0.80, 1.20, 0.22), sporMirror(C, wipers.height(0, 0.55), 0.55)];
  for (const [s, k] of [['L', 'sol'], ['R', 'sag']]) if (glass[s]) { // aynanın camı: resim sürücünün gördüğü soldan sağa
    const g = glass[s], b = new THREE.Box3().setFromBufferAttribute(g.attributes.position), c = b.getCenter(new THREE.Vector3()), uv = new Float32Array(g.attributes.position.count * 2); for (let i = 0; i < uv.length / 2; i++) { uv[i * 2] = (b.max.x - g.attributes.position.getX(i)) / (b.max.x - b.min.x); uv[i * 2 + 1] = (g.attributes.position.getY(i) - b.min.y) / (b.max.y - b.min.y); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); extra.push({ name: 'ayna' + s, at: c.toArray(), basis: new THREE.Matrix4(), mirror: k, glass: g.translate(-c.x, -c.y, -c.z), part: 'kapi' + s });
  }
  const model = bindModel(def, src, wheels); model.cockpit = pick.finish(C, extra, revLimit(def), wipers); return model;
}

/* Saclar düğümlere bağlanır. src: [{g, part, m, split?}], wheels: {L,R: [{geometry, material, kind}]} */
export function bindModel(def, src, wheels) {
  const N = def.nodes, byPart = {}; N.forEach((n, i) => (byPart[n.part] ||= []).push(i));
  const buckets = new Map();
  for (const s of src) {
    const P = s.g.attributes.position, n = P.count, idx = new Uint16Array(n * 4), wt = new Float32Array(n * 4); let of = null; const partOf = new Map();
    if (s.split) {
      const c = components(s.g); of = c.of; const sum = new Map();
      for (let i = 0; i < n; i++) { const r = of(i); const e = sum.get(r) || [0, 0]; e[0] += P.getZ(i); e[1]++; sum.set(r, e); }
      for (const [r, [z, k]] of sum) partOf.set(r, z / k > 1.1 ? 'kaput' : z / k < -0.95 ? 'arka' : 'govde');
    }
    for (let i = 0; i < n; i++) {
      const L = byPart[of ? partOf.get(of(i)) : s.part], x = P.getX(i), y = P.getY(i), z = P.getZ(i), best = [];
      for (const j of L) { const d = Math.hypot(N[j].x - x, N[j].y - y, N[j].z - z); if (best.length < 5 || d < best[4][0]) { best.push([d, j]); best.sort((a, b) => a[0] - b[0]); best.length = Math.min(5, best.length); } }
      const far = (best[4]?.[0] ?? best.at(-1)[0] * 1.5) + 1e-4; let t = 0;
      for (let k = 0; k < 4; k++) { const e = best[k] || best[0], w = k < best.length ? (1 - e[0] / far) ** 2 / (e[0] + 0.02) : 0; idx[i * 4 + k] = e[1]; wt[i * 4 + k] = w; t += w; }
      if (t < 1e-9) { wt[i * 4] = 1; t = 1; } for (let k = 0; k < 4; k++) wt[i * 4 + k] /= t;
    }
    const g = new THREE.BufferGeometry(); g.setIndex(s.g.index); for (const a of ['position', 'normal']) g.setAttribute(a, s.g.attributes[a]);
    g.setAttribute('uv', s.g.attributes.uv || new THREE.BufferAttribute(new Float32Array(n * 2), 2)); if (s.g.attributes.uv1) g.setAttribute('uv1', s.g.attributes.uv1); else g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(wt, 4));
    if (s.m.name === 'cam') {               // her köşe hangi cama ait: kapı camı parçasından, gövde camları konumdan
      const GL = def.glass || [], pano = new Float32Array(n), C = GL.map((q) => { const l = q.pairs.flat(); return [0, 1, 2].map((k) => l.reduce((a, i) => a + N[i]['xyz'[k]], 0) / l.length); });
      for (let i = 0; i < n; i++) { let best = 0, bd = Infinity; GL.forEach((q, k) => { if ((q.part || 'govde') !== s.part) return; const d = Math.hypot(q.side ? P.getX(i) - q.side * 0.7 : P.getX(i) * 0.2, P.getY(i) - C[k][1], P.getZ(i) - C[k][2]); if (d < bd) { bd = d; best = k; } }); pano[i] = best; }
      g.setAttribute('pano', new THREE.BufferAttribute(pano, 1));
    }
    if (!buckets.has(s.m)) buckets.set(s.m, []); buckets.get(s.m).push(g);
  }
  const norm = (g) => { for (const [k, a] of Object.entries(g.attributes)) if (a.isInterleavedBufferAttribute || a.normalized || !(a.array instanceof Float32Array || k === 'skinIndex')) { const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j); g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize)); } return g; };
  const meshes = [...buckets].map(([m, l]) => ({ material: m, geometry: mergeGeometries(l.map(norm)) }));
  const wheelSets = {}; for (const side of ['L', 'R']) { const b = new Map(); for (const w of wheels[side]) { const k = w.kind + w.material.uuid; if (!b.has(k)) b.set(k, { ...w, list: [] }); const g = norm(w.geometry); for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); b.get(k).list.push(g); } wheelSets[side] = [...b.values()].map((w) => ({ kind: w.kind, material: w.material, geometry: mergeGeometries(w.list) })); }
  return { def, meshes, wheelSets };
}

/* Bütün araçların tekerleri birkaç çizim çağrısında */
export function createWheelPool(scene, sets, max = 48) {
  const pool = { L: [], R: [] }, count = { L: 0, R: 0 };
  for (const side of ['L', 'R']) for (const s of sets[side]) { const m = new THREE.InstancedMesh(s.geometry, s.material, max); m.castShadow = s.kind !== 'balata'; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.userData.kind = s.kind; scene.add(m); pool[side].push(m); }
  const B = new THREE.Matrix4(), S = new THREE.Matrix4(), T = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  return {
    begin() { count.L = count.R = 0; },
    // a, b: aks düğümleri (sağdan sola), angle: dönüş, R: anlık lastik yarıçapı
    add(side, ax, ay, az, bx, by, bz, angle, R, radius) {
      const i = count[side]; if (i >= max) return; count[side]++;
      x.set(bx - ax, by - ay, bz - az).normalize(); z.set(0, 0, 1); if (Math.abs(x.z) > 0.8) z.set(1, 0, 0); y.crossVectors(z, x).normalize(); if (y.y < 0) y.negate(); z.crossVectors(x, y);
      B.makeBasis(x, y, z).setPosition((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
      for (const m of pool[side]) {
        const k = m.userData.kind;
        if (k === 'balata') T.copy(B); else { S.makeRotationX(angle); if (k === 'lastik' && R < radius * 0.985) S.scale(T.makeScale(1, 1, 1) && y.set(1.04, (R + 0.004) / radius, (R + 0.004) / radius)); T.multiplyMatrices(B, S); }
        m.setMatrixAt(i, T);
      }
    },
    end() { for (const side of ['L', 'R']) for (const m of pool[side]) { m.count = count[side]; m.instanceMatrix.needsUpdate = true; } },
  };
}

export function createCarView(scene, model, paint = 'kirmizi', mirrors = null) {
  const def = model.def, skeleton = new NodeSkeleton(def), group = new THREE.Group(), own = {}; group.matrixAutoUpdate = true;
  const names = def.names, id = (n) => names.get(n);
  for (const { geometry, material } of model.meshes) {
    let m = material;
    if (/^(cam|boya1|Headlight|Brakelight|Signallight)$/.test(material.name)) { m = material.clone(); m.onBeforeCompile = material.onBeforeCompile; m.customProgramCacheKey = material.customProgramCacheKey; if (material.name === 'Signallight') signalLamp(m); else if (material.name === 'boya1') damagePaint(m); else if (material.name === 'cam') damageGlass(m); own[material.name] = m; }
    const s = new THREE.SkinnedMesh(geometry, m); s.bindMode = 'detached'; s.bind(skeleton, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = material.name !== 'cam'; s.receiveShadow = true; if (material.name === 'cam') s.renderOrder = 3; group.add(s);
  }
  if (own.boya1) own.boya1.color.set(PAINTS[paint]?.[1] ?? paint);
  // görünen süspansiyon kolları
  const rods = def.beams.map((b, i) => [b, i]).filter(([b]) => b.g && /^aski/.test(def.groups[b.g])), rodGeo = new THREE.CylinderGeometry(0.016, 0.016, 1, 7).rotateX(Math.PI / 2), rodMesh = new THREE.InstancedMesh(rodGeo, new THREE.MeshStandardMaterial({ color: 0x24262a, metalness: 0.8, roughness: 0.5 }), rods.length);
  rodMesh.frustumCulled = false; rodMesh.castShadow = true; group.add(rodMesh); scene.add(group);
  const M = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), rodScale = new THREE.Vector3();
  let broken = new Set(); const cockpit = model.cockpit ? createCockpitView(model.cockpit, def, skeleton, group, mirrors) : null;
  const view = {
    cockpit,
    group, def, skeleton, p: null, own, get broken2() { return broken; }, pos: new THREE.Vector3(),
    inside(v) { const d = def.kind !== 'spor' && def.eye; if (own.boya1) own.boya1.userData.ic.value.set(v && d ? 1 : 0, d ? def.belt - 0.004 : 0, d ? def.cowl + 0.035 : 0); },
    setPaint(k) { own.boya1?.color.set(PAINTS[k]?.[1] ?? k); },
    setDamage(strain, groups) { for (let i = 0; i < strain.length; i++) skeleton.strain[i] = Math.min(1.6, strain[i] * 0.55); broken = new Set(groups); },
    setGlass(state) { if (own.cam) own.cam.userData.kirik.value.set(state); },
    update(p, center) {
      view.p = p; group.position.set(center[0], center[1], center[2]); view.pos.copy(group.position); skeleton.pose(p, center[0], center[1], center[2]);
      rods.forEach(([r], i) => {
        a.fromArray(p, r.a * 3).sub(group.position); b.fromArray(p, r.b * 3).sub(group.position); const L = broken.has(r.g) ? 0 : a.distanceTo(b);
        if (!L || L > 1.2) M.makeScale(0, 0, 0); else { M.lookAt(b, a, Math.abs(b.y - a.y) > L * 0.95 ? one : up); const s = r.type === 2 ? 2.6 : 1; M.scale(rodScale.set(s, s, L)).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); } rodMesh.setMatrixAt(i, M);
      }); rodMesh.instanceMatrix.needsUpdate = true;
    },
    lights(brake, head, left, right) { if (own.Brakelight) own.Brakelight.emissiveIntensity = 0.3 + brake * 2.4; if (own.Headlight) own.Headlight.emissiveIntensity = head; if (own.Signallight) { own.Signallight.emissiveIntensity = 1; own.Signallight.userData.yan.value.set(left ? 3.2 : 0, right ? 3.2 : 0); } },
    node: (n, out) => out.fromArray(view.p, id(n) * 3),
    dispose() { scene.remove(group); skeleton.dispose(); cockpit?.dispose(); rodGeo.dispose(); rodMesh.material.dispose(); rodMesh.dispose(); Object.values(own).forEach((m) => m.dispose()); },
  };
  return view;
}

/* Eşyalar: aynı bağlama, basit gövde geometrisi */
export function createPropView(scene, def, assets) {
  const skeleton = new NodeSkeleton(def), k = def.kind, list = []; const F = (g, m) => list.push([g, m]);
  if (k === 'varil') { const o = assets.model('varil'); o.updateMatrixWorld(true); o.traverse((q) => { if (q.isMesh) F(q.geometry.clone().applyMatrix4(q.matrixWorld), q.material); }); }
  else if (k === 'lastik') { const o = assets.model('lastik'); o.updateMatrixWorld(true); o.traverse((q) => { if (q.isMesh) F(q.geometry.clone().applyMatrix4(q.matrixWorld), q.material); }); }
  else if (k === 'koni') {
    const pts = [[0.205, 0], [0.205, 0.025], [0.14, 0.03], [0.13, 0.05]].map((v) => new THREE.Vector2(...v)); for (let i = 1; i <= 10; i++) pts.push(new THREE.Vector2(0.13 - 0.1 * (i / 10), 0.05 + 0.65 * (i / 10))); pts.push(new THREE.Vector2(0.0, 0.705));
    const g = new THREE.LatheGeometry(pts, 20), c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length / 3; i++) { const y = g.attributes.position.getY(i), w = (y > 0.27 && y < 0.4) || (y > 0.5 && y < 0.58); c.set(w ? [0.8, 0.8, 0.78] : [0.75, 0.13, 0.02], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); F(g, propMat.koni ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }));
  } else {
    const s = 0.8; for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const g = new THREE.BoxGeometry(s, s / 4 - 0.012, 0.022, 4, 1, 1); const uv = g.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setXY(q, uv.getX(q) * 0.8 + f * 0.31, uv.getY(q) * 0.2 + i * 0.23 + f * 0.17); g.translate(0, (i - 1.5) * (s / 4), s / 2 - 0.012); if (f < 4) g.rotateY((f * Math.PI) / 2); else g.rotateX(f === 4 ? Math.PI / 2 : -Math.PI / 2); g.translate(0, s / 2, 0); F(g, assets.surface('ahsap')); }
  }
  const group = new THREE.Group(), by = new Map(); for (const [g, m] of list) { if (!by.has(m)) by.set(m, []); const q = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(q.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) q.deleteAttribute(a); by.get(m).push(q); }
  for (const [m, l] of by) {
    const g = l.length > 1 ? mergeGeometries(l) : l[0], P = g.attributes.position, idx = new Uint16Array(P.count * 4), wt = new Float32Array(P.count * 4);
    for (let i = 0; i < P.count; i++) { const o = def.nodes.map((n, j) => [Math.hypot(n.x - P.getX(i), n.y - P.getY(i), n.z - P.getZ(i)), j]).sort((x, y) => x[0] - y[0]); let t = 0; for (let q = 0; q < 4; q++) { const w = 1 / (o[q][0] ** 2 + 0.004); idx[i * 4 + q] = o[q][1]; wt[i * 4 + q] = w; t += w; } for (let q = 0; q < 4; q++) wt[i * 4 + q] /= t; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(wt, 4));
    const s = new THREE.SkinnedMesh(g, m); s.bindMode = 'detached'; s.bind(skeleton, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = s.receiveShadow = true; group.add(s);
  }
  scene.add(group);
  return { group, def, p: null, update(p) { let x = 0, y = 0, z = 0; const n = def.nodes.length; for (let i = 0; i < n; i++) { x += p[i * 3]; y += p[i * 3 + 1]; z += p[i * 3 + 2]; } group.position.set(x / n, y / n, z / n); this.p = p; skeleton.pose(p, x / n, y / n, z / n); }, dispose() { scene.remove(group); skeleton.dispose(); group.children.forEach((m) => m.geometry.dispose()); } };
}
const propMat = {};
