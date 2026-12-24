// The assets API with plain stand-ins: no DOM, no files. Used by the Node tests.
import * as THREE from 'three';
const COLORS = { asfalt: 0x4a4b4d, beton: 0x9a978f, betonDuvar: 0x8f8c85, cim: 0x5d6b36, kuruCim: 0x857b4c, toprak: 0x7a5f43, cakil: 0x8a8378,
  kaya: 0x8d8576, sivaBeyaz: 0xd9d4c8, sivaSari: 0xc2a565, tugla: 0x8a5240, kiremit: 0x9a4a30, ahsap: 0x6b4b35,
  tasDuvar: 0x8a8275, yol: 0x3e3f42, kuruToprak: 0x8b7355, bozkir: 0x7c784e, ucurum: 0x787266, sivaEski: 0xc9beaa, parke: 0x7f7b74 };
const SIZES = { bariyer: [2, 0.9, 0.6], varil: [0.6, 0.9, 0.6], lastik: [0.65, 0.22, 0.65], lamba: [0.7, 3.87, 0.39] };
export function createPlainAssets() {
  const cache = new Map();
  const check = (o, n) => { if (!(n in o)) throw new Error(`Unknown asset: ${n}`); };
  return {
    surface(name, { color = 0xffffff } = {}) {
      check(COLORS, name);
      const key = `${name}|${color}`;
      if (!cache.has(key)) {
        const m = new THREE.MeshStandardMaterial({ color: COLORS[name], roughness: 0.9 });
        m.color.multiply(new THREE.Color(color)); cache.set(key, m);
      }
      return cache.get(key);
    },
    textures(name) {
      check(COLORS, name);
      const c = new THREE.Color(COLORS[name]);
      const t = (r, g, b) => { const x = new THREE.DataTexture(new Uint8Array([r * 255, g * 255, b * 255, 255]), 1, 1); x.needsUpdate = true; return x; };
      return { renk: t(c.r, c.g, c.b), normal: t(0.5, 0.5, 1), arm: t(1, 0.9, 0), size: 2 };
    },
    model(name) {
      check(SIZES, name);
      const [w, h, d] = SIZES[name];
      return new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), new THREE.MeshStandardMaterial()));
    },
  };
}
