// İskelet görünümü: bütün düğüm ve kirişler; renk kirişin ne kadar bükülmüş olduğunu gösterir.
import * as THREE from 'three';
export function createSkeletonView(scene) {
  const MAX = 4000, pos = new Float32Array(MAX * 6), col = new Float32Array(MAX * 6), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const line = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.85, toneMapped: false })); line.frustumCulled = false; line.renderOrder = 8; line.visible = false; scene.add(line); let shown = null;
  return { update(v) {
    if (shown && shown !== v) shown.group.children.forEach((c) => { c.visible = true; }); line.visible = !!v; if (!v) { shown = null; return; }
    if (shown !== v) { v.group.children.forEach((c) => { c.visible = !c.isSkinnedMesh; }); shown = v; }
    const { beams, nodes } = v.def, p = v.p; let n = 0;
    for (const b of beams) {
      if (v.broken2.has(b.g) && b.g) continue; const i = b.a * 3, j = b.b * 3, A = nodes[b.a], B = nodes[b.b], L0 = Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z), L = Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1], p[i + 2] - p[j + 2]), e = Math.min(1, Math.abs(L / L0 - 1) * 4); if (L > L0 * 2.4) continue;
      const o = n * 6; for (let k = 0; k < 3; k++) { pos[o + k] = p[i + k]; pos[o + 3 + k] = p[j + k]; } const r = 0.16 + e * 1.0, g = 0.75 - e * 0.55, bl = 0.55 - e * 0.5; col[o] = col[o + 3] = r; col[o + 1] = col[o + 4] = g; col[o + 2] = col[o + 5] = bl; if (++n >= MAX) break;
    }
    geo.setDrawRange(0, n * 2); geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
  } };
}
