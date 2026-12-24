// İki kademeli güneş gölgesi. 0: araç çevresi (keskin), 1: geniş alan (yalnız gölge taşır, ışığı sıfır).
import * as THREE from 'three';
const NEAR = 30, FAR = 170;
const a = THREE.ShaderChunk.lights_fragment_begin, line = /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \][^;]*;/;
if (!line.test(a)) throw new Error('three.js gölge satırı değişmiş');
THREE.ShaderChunk.lights_fragment_begin = a.replace(line, (old) => `#if NUM_DIR_LIGHT_SHADOWS == 2 && UNROLLED_LOOP_INDEX == 0
  if (receiveShadow) {
    vec3 c0 = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w; float edge0 = smoothstep(.40, .49, max(abs(c0.x - .5), abs(c0.y - .5))), s0 = 1., s1 = 1.;
    if (edge0 < 1.) s0 = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
    if (edge0 > 0.) s1 = getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] );
    directLight.color *= mix(s0, s1, edge0);
  }
#elif NUM_DIR_LIGHT_SHADOWS != 2
  ${old}
#endif`);

export function createSun(scene, renderer, direction, color, intensity) {
  const make = (half, bias, normalBias, power) => {
    const l = new THREE.DirectionalLight(color, power); l.castShadow = true; Object.assign(l.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 520 });
    l.shadow.bias = bias; l.shadow.normalBias = normalBias; scene.add(l, l.target); return l;
  };
  const near = make(NEAR, -0.00035, 0.035, intensity), far = make(FAR, -0.0012, 0.22, 0); near.shadow.radius = 2.2; far.shadow.radius = 1.4; far.shadow.autoUpdate = false;
  // ışık düzleminde tam piksele oturt: gölge kenarı titremez
  const z = direction.clone().normalize(), x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x); let age = 9;
  const place = (l, p, half) => { const s = 2 * half / l.shadow.mapSize.x, u = Math.round(p.dot(x) / s) * s, v = Math.round(p.dot(y) / s) * s; l.target.position.copy(x).multiplyScalar(u).addScaledVector(y, v).addScaledVector(z, p.dot(z)); l.position.copy(l.target.position).addScaledVector(z, 260); };
  return {
    near, far,
    update(focus, view) {
      place(near, view && view.distanceTo(focus) > 45 ? view : focus, NEAR); age++;
      const c = view ?? focus;
      if (age > 2) { age = 0; place(far, c, FAR); far.shadow.needsUpdate = true; } // hareketli araçların gölgesi geride kalmasın
    },
    setSize(m) { for (const l of [near, far]) if (l.shadow.mapSize.x !== m) { l.shadow.mapSize.set(m, m); l.shadow.map?.dispose(); l.shadow.map = null; } age = 9; },
  };
}
