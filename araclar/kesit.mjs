// Araç modelinin dış ölçülerini çıkarır: her kesitte üst, alt ve yan sınırlar. node araclar/kesit.mjs
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
export function loadMeshes(file) {
  const b = readFileSync(file), n = b.readUInt32LE(12), g = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const out = [];
  const read = (i) => { const a = g.accessors[i], v = g.bufferViews[a.bufferView], o = (v.byteOffset || 0) + (a.byteOffset || 0), c = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]; const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType]; const st = v.byteStride || c * T.BYTES_PER_ELEMENT, r = new T(a.count * c); for (let k = 0; k < a.count; k++) for (let j = 0; j < c; j++) r[k * c + j] = new T(bin.buffer.slice(bin.byteOffset + o + k * st + j * T.BYTES_PER_ELEMENT, bin.byteOffset + o + k * st + (j + 1) * T.BYTES_PER_ELEMENT))[0]; return r; };
  const walk = (i, M, path) => {
    const x = g.nodes[i], L = new THREE.Matrix4();
    if (x.matrix) L.fromArray(x.matrix); else L.compose(new THREE.Vector3(...(x.translation || [0, 0, 0])), new THREE.Quaternion(...(x.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(x.scale || [1, 1, 1])));
    const W = M.clone().multiply(L), p = [...path, x.name || '?'];
    if (x.mesh !== undefined) for (const q of g.meshes[x.mesh].primitives) {
      const P = read(q.attributes.POSITION), v = new THREE.Vector3(); for (let k = 0; k < P.length; k += 3) { v.set(P[k], P[k + 1], P[k + 2]).applyMatrix4(W); P[k] = v.x; P[k + 1] = v.y; P[k + 2] = v.z; }
      out.push({ path: p, name: p.at(-1), material: g.materials[q.material]?.name, P, I: read(q.indices) });
    }
    for (const c of x.children || []) walk(c, W, p);
  };
  for (const r of g.scenes[0].nodes) walk(r, new THREE.Matrix4(), []);
  return out;
}
if (process.argv[1].endsWith('kesit.mjs')) {
  const M = loadMeshes('ham/car.glb').filter((m) => /^Body(?!Underside|HoodInt|HoodUnder|Windshield.*(Wip|Gask))/.test(m.name) && !/Mirror|Handle/.test(m.name));
  const tris = []; for (const m of M) for (let i = 0; i < m.I.length; i += 3) tris.push([0, 1, 2].map((k) => m.I[i + k] * 3).map((o) => [m.P[o], m.P[o + 1], m.P[o + 2]]));
  // (u,v) düzleminde ışın: eksen a boyunca min ve max
  const cast = (a, u, v, pu, pv) => { let lo = Infinity, hi = -Infinity; for (const [A, B, C] of tris) { const d = (B[u] - A[u]) * (C[v] - A[v]) - (C[u] - A[u]) * (B[v] - A[v]); if (Math.abs(d) < 1e-9) continue; const s = ((pu - A[u]) * (C[v] - A[v]) - (C[u] - A[u]) * (pv - A[v])) / d, t = ((B[u] - A[u]) * (pv - A[v]) - (pu - A[u]) * (B[v] - A[v])) / d; if (s < 0 || t < 0 || s + t > 1) continue; const h = A[a] + s * (B[a] - A[a]) + t * (C[a] - A[a]); lo = Math.min(lo, h); hi = Math.max(hi, h); } return [lo, hi]; };
  const f = (x) => (Number.isFinite(x) ? x.toFixed(2) : ' -- ');
  console.log('z      üst y: x=0 .3 .5 .7 .85 1.0 | yan x: y=.2 .35 .5 .65 .8 .9 1.0');
  for (let z = 2.38; z > -1.96; z -= 0.15) console.log(z.toFixed(2).padStart(5), [0.01, 0.3, 0.5, 0.7, 0.85, 1.0].map((x) => f(cast(1, 0, 2, x, z)[1])).join(' '), '|', [0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 1.0].map((y) => f(cast(0, 1, 2, y, z)[1])).join(' '));
  console.log('ön z (y .2 .35 .5 .6 | x 0 .5 .9)'); for (const y of [0.2, 0.35, 0.5, 0.6, 0.8]) console.log(y, [0.01, 0.5, 0.9].map((x) => cast(2, 0, 1, x, y).map(f).join('/')).join('  '));
}
