// Gömülü kaplama, model ve gökyüzü dosyalarını açar. Kaynak: Poly Haven (CC0).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import files from 'gomulu';

const NAMES = ['asfalt', 'beton', 'betonDuvar', 'cim', 'kuruCim', 'toprak', 'cakil', 'kaya', 'sivaBeyaz', 'sivaSari', 'tugla', 'kiremit', 'ahsap', 'tasDuvar', 'yol', 'kuruToprak', 'bozkir', 'ucurum', 'sivaEski', 'parke'];
async function image(name) {
  const url = URL.createObjectURL(new Blob([files[name]], { type: 'image/webp' }));
  try { const i = new Image(); i.src = url; await i.decode(); return i; } finally { URL.revokeObjectURL(url); }
}
export async function loadAssets(renderer, progress = () => {}) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()), sizes = files['boylar.json'], maps = {}, models = {}, jobs = [];
  let done = 0; const add = (p) => jobs.push(p.then((v) => { progress(++done / jobs.length); return v; }));
  for (const name of NAMES) {
    const set = maps[name] = { size: sizes[name] };
    for (const kind of ['renk', 'normal', 'arm']) add(image(`${name}_${kind}.webp`).then((img) => {
      const t = new THREE.Texture(img); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (kind === 'renk') t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; set[kind] = t;
    }));
  }
  const gltf = new GLTFLoader();
  let car; add(gltf.parseAsync(files['arac.glb'].slice().buffer, '').then((g) => { car = g; }));
  for (const name of ['bariyer', 'varil', 'lastik', 'lamba']) add(gltf.parseAsync(files[`${name}.glb`].slice().buffer, '').then((g) => {
    const root = new THREE.Group().add(g.scene); if (name === 'lastik') { g.scene.rotation.x = Math.PI / 2; g.scene.scale.setScalar(1.18); }
    root.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(root), c = box.getCenter(new THREE.Vector3()); g.scene.position.add(new THREE.Vector3(-c.x, -box.min.y, -c.z)); root.updateMatrixWorld(true);
    root.traverse((o) => { if (o.isMesh) { o.castShadow = !o.material.transparent; o.receiveShadow = true; } }); models[name] = root;
  }));
  const plants = { atlases: {}, list: files['bitki.json'], rocks: {} };
  for (const k of ['bitki', 'agac']) add(Promise.all(['renk', 'normal', 'alfa'].map((t) => image(`${k}_${t}.webp`))).then(([c, n, a]) => { plants.atlases[k] = { map: cutout(c, a), normalMap: tex(n) }; }));
  function tex(img, srgb) { const t = new THREE.Texture(img); t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }
  // Renk + alfa birleşir; küçük mip'lerde yapraklar incelmesin diye alfa örtüsü korunur
  function cutout(c, a) {
    const W = c.width, H = c.height, px = (i) => { const q = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true }); q.drawImage(i, 0, 0); return q.getImageData(0, 0, W, H).data; }, C = px(c), A = px(a), lin = new Float32Array(256).map((_, i) => Math.pow(i / 255, 2.2));
    let cur = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = (y * W + x) * 4, d = ((H - 1 - y) * W + x) * 4; cur[d] = C[s]; cur[d + 1] = C[s + 1]; cur[d + 2] = C[s + 2]; cur[d + 3] = A[s]; }
    const mips = [{ data: cur, width: W, height: H }]; let cover = 0; for (let i = 3; i < cur.length; i += 4) if (cur[i] > 127) cover++; cover /= W * H;
    for (let w = W / 2, h = H / 2; w >= 1; w /= 2, h /= 2) { const p = mips.at(-1), n = new Uint8Array(w * h * 4), hist = new Uint32Array(256); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = [(y * 2 * p.width + x * 2) * 4, (y * 2 * p.width + x * 2 + 1) * 4, ((y * 2 + 1) * p.width + x * 2) * 4, ((y * 2 + 1) * p.width + x * 2 + 1) * 4], d = (y * w + x) * 4; let al = 0; for (const q of o) al += p.data[q + 3]; for (let k = 0; k < 3; k++) { let v = 0; for (const q of o) v += lin[p.data[q + k]] * (p.data[q + 3] + 4); n[d + k] = Math.pow(v / (al + 16), 1 / 2.2) * 255; } n[d + 3] = al / 4; hist[n[d + 3]]++; }
      let t = 255, s = 0; while (t > 1 && s / (w * h) < cover) s += hist[t--]; const g = Math.min(4, 127.5 / t); for (let i = 3; i < n.length; i += 4) n[i] = Math.min(255, n[i] * g); mips.push({ data: n, width: w, height: h }); }
    const t = new THREE.DataTexture(cur, W, H); t.mipmaps = mips; t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true; return t;
  }
  for (const k of ['kaya1', 'kaya2', 'kaya3', 'tas1']) add(gltf.parseAsync(files[`${k}.glb`].slice().buffer, '').then((g) => { g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (o.isMesh) { const q = o.geometry.clone().applyMatrix4(o.matrixWorld); q.computeBoundingBox(); const c = q.boundingBox.getCenter(new THREE.Vector3()); q.translate(-c.x, -c.y, -c.z); q.computeBoundingBox(); plants.rocks[k] = { geometry: q, material: o.material, size: q.boundingBox.getSize(new THREE.Vector3()) }; } }); }));
  let environment, skyHigh;
  add(image('gok4k.webp').then((i) => { skyHigh = tex(i); skyHigh.wrapS = THREE.RepeatWrapping; skyHigh.minFilter = THREE.LinearFilter; skyHigh.generateMipmaps = false; }));
  add((async () => {
    const data = new HDRLoader().parse(files['gok.hdr'].slice().buffer), t = new THREE.DataTexture(data.data, data.width, data.height, THREE.RGBAFormat, data.type);
    t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.flipY = true; t.needsUpdate = true;
    const half = data.type === THREE.HalfFloatType, get = (i) => (half ? THREE.DataUtils.fromHalfFloat(data.data[i]) : data.data[i]); let best = -1, sunAngle = 0, sunRow = 0;
    for (let y = 0; y < data.height; y++) for (let x = 0; x < data.width; x++) { const l = get((y * data.width + x) * 4); if (l > best) { best = l; sunAngle = ((x + 0.5) / data.width - 0.5) * Math.PI * 2; sunRow = y; } }
    // Güneş diski ortam ışığından çıkar: doğrudan ışığı gölgeli lamba verir
    for (let i = 0; i < data.data.length; i += 4) { const l = Math.max(get(i), get(i + 1), get(i + 2)); if (l > 12) for (let k = 0; k < 3; k++) data.data[i + k] = half ? THREE.DataUtils.toHalfFloat((get(i + k) / l) * 12) : (get(i + k) / l) * 12; }
    let r = 0, g = 0, b = 0, c = 0; for (let y = Math.floor(data.height * 0.44); y < data.height * 0.49; y++) for (let x = 0; x < data.width; x += 3) { const i = (y * data.width + x) * 4; r += Math.min(3, get(i)); g += Math.min(3, get(i + 1)); b += Math.min(3, get(i + 2)); c++; } const haze = new THREE.Color(r / c, g / c, b / c);
    const pmrem = new THREE.PMREMGenerator(renderer); environment = { map: pmrem.fromEquirectangular(t).texture, sky: t, haze, sunAngle, sunHeight: Math.PI / 2 - ((sunRow + 0.5) / data.height) * Math.PI }; pmrem.dispose();
  })());
  await Promise.all(jobs);
  const cache = new Map();
  return {
    // Zemin için kaplama dizisi: her katman bir ton, sRGB renk + GL normal
    arrays(names, S = 1024) {
      const make = (kind) => { const data = new Uint8Array(S * S * 4 * names.length), q = new OffscreenCanvas(S, S).getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; names.forEach((n, i) => { q.drawImage(maps[n][kind].image, 0, 0, S, S); data.set(q.getImageData(0, 0, S, S).data, i * S * S * 4); });
        const t = new THREE.DataArrayTexture(data, S, S, names.length); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; if (kind === 'renk') t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
      return { renk: make('renk'), normal: make('normal') };
    },
    environment, car, plants, skyHigh,
    surface(name, { color = 0xffffff, normalScale = 1 } = {}) {
      const set = maps[name]; if (!set) throw new Error(`Bilinmeyen kaplama: ${name}`); const key = `${name}|${color}|${normalScale}`; let m = cache.get(key);
      if (!m) { const T = (t) => { const c = t.clone(); c.repeat.setScalar(1 / set.size); c.needsUpdate = true; return c; }; set.scaled ||= { renk: T(set.renk), normal: T(set.normal), arm: T(set.arm) }; m = new THREE.MeshStandardMaterial({ color, map: set.scaled.renk, normalMap: set.scaled.normal, roughnessMap: set.scaled.arm, aoMap: set.scaled.arm, metalness: 0 }); m.normalScale.setScalar(normalScale); cache.set(key, m); }
      return m;
    },
    textures(name) { const s = maps[name]; if (!s) throw new Error(`Bilinmeyen kaplama: ${name}`); return s; },
    model(name) { if (!models[name]) throw new Error(`Bilinmeyen model: ${name}`); return new THREE.Group().add(models[name].clone()); },
  };
}
