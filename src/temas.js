// Aracın altındaki yumuşak temas gölgesi: gövde göğü kestiği için zemin kararır.
import * as THREE from 'three';
const geo = new THREE.PlaneGeometry(2, 2, 6, 10).rotateX(-Math.PI / 2);
const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
  vertexShader: 'attribute float dark; varying vec2 q; varying float k; void main(){ q = position.xz; k = dark; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
  fragmentShader: 'varying vec2 q; varying float k; void main(){ vec2 d = max(abs(q) - vec2(.52, .70), 0.) / vec2(.48, .30); float a = 1. - smoothstep(0., 1., length(d)); gl_FragColor = vec4(vec3(1. - a * a * k), 1.); }' });
export function createContactShadows(scene, heightAt, max = 40) {
  const g = geo.clone(), dark = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); g.setAttribute('dark', dark);
  const m = new THREE.InstancedMesh(g, mat, max); m.frustumCulled = false; m.renderOrder = 1; scene.add(m);
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), M = new THREE.Matrix4();
  return (views) => {
    let n = 0;
    for (const v of views.values()) {
      if (!v.info || n >= max) continue; const p = v.info.pos, f = v.info.fwd, l = Math.hypot(f[0], f[2]) || 1, fx = f[0] / l, fz = f[2] / l, h = heightAt(p[0], p[2]), [hw, hl] = v.def.half || [1.12, 2.45];
      const e = 1.4; Z.set(fx * 2 * e, heightAt(p[0] + fx * e, p[2] + fz * e) - heightAt(p[0] - fx * e, p[2] - fz * e), fz * 2 * e).normalize(); X.set(fz * 2, heightAt(p[0] + fz, p[2] - fx) - heightAt(p[0] - fz, p[2] + fx), -fx * 2).normalize(); Y.crossVectors(Z, X).normalize();
      const lift = p[1] - h, up = v.info.up?.[1] ?? 1; P.set(p[0], h + 0.07, p[2]);
      M.makeBasis(X.multiplyScalar(hw), Y, Z.multiplyScalar(hl)).setPosition(P); m.setMatrixAt(n, M); dark.setX(n, 0.72 * Math.max(0, Math.min(1, 1.6 - lift)) * Math.max(0.3, Math.abs(up))); n++;
    }
    m.count = n; m.instanceMatrix.needsUpdate = true; dark.needsUpdate = true;
  };
}
