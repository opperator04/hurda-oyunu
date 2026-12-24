// Görüntü zinciri: sahne (HDR) → ortam gölgelenmesi + hava → parlama → film tonu.
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const vertexShader = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (uniforms, fragmentShader, extra) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra }));

export function createPipeline(renderer, scene, camera, skyTexture, skyTurn) {
  const half = THREE.HalfFloatType;
  const main = new THREE.WebGLRenderTarget(4, 4, { type: half, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
  const lit = new THREE.WebGLRenderTarget(4, 4, { type: half });
  const ao = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RedFormat, depthBuffer: false });
  const inverse = { value: camera.projectionMatrixInverse }, projection = { value: camera.projectionMatrix };
  const depth = { value: main.depthTexture };

  const aoPass = pass({ depth, inverse, projection, px: { value: new THREE.Vector2() } }, `
    varying vec2 vUv; uniform sampler2D depth; uniform mat4 inverse, projection; uniform vec2 px;
    vec3 at(vec2 u){ u = (floor(u / px + .01) + .5) * px; vec4 p = inverse * vec4(vec3(u, texture2D(depth, u).r) * 2. - 1., 1.); return p.xyz / p.w; }
    void main(){
      if (texture2D(depth, vUv).r > .99999) { gl_FragColor = vec4(1.); return; }
      vec3 p = at(vUv);
      vec3 r = at(vUv + vec2(px.x, 0.)) - p, l = p - at(vUv - vec2(px.x, 0.));
      vec3 u = at(vUv + vec2(0., px.y)) - p, d = p - at(vUv - vec2(0., px.y));
      vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
      float rot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853;
      float R = clamp(-p.z * .09, .22, 1.1), scale = projection[1][1] * R / -p.z * .5, occ = 0.;
      for (int i = 0; i < 14; i++) {
        float f = (float(i) + .5) / 14., a = rot + float(i) * 2.3999632;
        vec2 o = vec2(cos(a) * projection[0][0] / projection[1][1], sin(a)) * f * scale;
        vec2 w = vUv + o;
        if (w.x < 0. || w.y < 0. || w.x > 1. || w.y > 1.) continue;
        vec3 v = at(w) - p;
        float len = length(v) + 1e-4;
        occ += max(0., dot(n, v / len) - .12) * smoothstep(R * 1.6, R * .4, len);
      }
      gl_FragColor = vec4(clamp(1. - occ / 14. * 2.5, 0., 1.));
    }`);

  const airPass = pass({
    color: { value: main.texture }, depth, ao: { value: ao.texture }, inverse, px: { value: new THREE.Vector2() },
    world: { value: camera.matrixWorld }, sky: { value: skyTexture }, turn: { value: skyTurn }, useAo: { value: 1 }, skyGain: { value: 1 }, haze: { value: new THREE.Color(0.42, 0.52, 0.66) },
  }, `
    varying vec2 vUv; uniform sampler2D color, depth, ao, sky; uniform mat4 inverse, world; uniform vec2 px; uniform float turn, useAo, skyGain; uniform vec3 haze;
    float lin(vec2 u){ vec4 p = inverse * vec4(vec3(u, texture2D(depth, u).r) * 2. - 1., 1.); return -p.z / p.w; }
    void main(){
      vec4 c = texture2D(color, vUv);
      float dz = texture2D(depth, vUv).r;
      if (dz < .99999) {
        float z = lin(vUv);
        if (useAo > .5) {
          float s = 0., w = 0.;
          for (int i = -2; i < 2; i++) for (int j = -2; j < 2; j++) {
            vec2 u = vUv + (vec2(i, j) + .5) * px;
            float k = 1. / (.02 + abs(lin(u) - z) / z * 12.);
            s += texture2D(ao, u).r * k; w += k;
          }
          float a = mix(1., s / w, smoothstep(120., 50., z));
          float bright = smoothstep(1.2, 3., max(c.r, max(c.g, c.b)));
          // Açık havada gölgeler gökten mavi ışık alır.
          c.rgb *= mix(pow(vec3(a), vec3(1.12, 1., .82)), vec3(1.), bright);
        }
        c.rgb *= min(1., 6. / max(max(c.r, max(c.g, c.b)), .001));   // cam ve kromdaki güneş parıltısı leke gibi taşmasın
        vec4 v = inverse * vec4(vec3(vUv, dz) * 2. - 1., 1.);
        vec3 p = (world * vec4(v.xyz / v.w, 1.)).xyz, cam = world[3].xyz, d = p - cam;
        float dist = length(d); d /= dist;
        vec3 air = haze * skyGain;
        float low = exp(-max(0., (p.y + cam.y) * .5) * .006);
        float f = 1. - exp(-max(0., dist - 40.) * .00062 * low);
        c.rgb = mix(c.rgb, air * mix(vec3(.80, .92, 1.08), vec3(1.), f), f * .92);
      }
      gl_FragColor = vec4(min(c.rgb, vec3(60.)), 1.);
    }`);

  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.6, 1.6);
  const film = pass({ color: { value: lit.texture }, time: { value: 0 }, hurt: { value: 0 } }, `
    varying vec2 vUv; uniform sampler2D color; uniform float time, hurt;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 q = vUv - .5; float r2 = dot(q, q);
      vec2 s = q * r2 * (.002 + hurt * .04);
      vec3 c = vec3(texture2D(color, vUv + s).r, texture2D(color, vUv).g, texture2D(color, vUv - s).b);
      c *= 1. - r2 * .5;
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      vec3 g = gl_FragColor.rgb;
      g = mix(vec3(dot(g, vec3(.2126, .7152, .0722))), g, 1.12);
      g = mix(g, g * g * (3. - 2. * g), .42);
      gl_FragColor.rgb = g + (h(gl_FragCoord.xy + time) - .5) * .012;
    }`, { toneMapped: true });

  const size = new THREE.Vector2();
  let useAo = true;
  return {
    film: film.material.uniforms, air: airPass.material.uniforms,
    setAo(v) { useAo = v; airPass.material.uniforms.useAo.value = v ? 1 : 0; },
    resize() {
      renderer.getDrawingBufferSize(size);
      const { x, y } = size, hx = Math.ceil(x / 2), hy = Math.ceil(y / 2);
      main.setSize(x, y); lit.setSize(x, y); ao.setSize(hx, hy); bloom.setSize(x, y);
      aoPass.material.uniforms.px.value.set(1 / x, 1 / y);
      airPass.material.uniforms.px.value.set(1 / hx, 1 / hy);
    },
    render(time) {
      renderer.setRenderTarget(main); renderer.clear(); renderer.render(scene, camera);
      if (useAo) { renderer.setRenderTarget(ao); aoPass.render(renderer); }
      renderer.setRenderTarget(lit); airPass.render(renderer);
      bloom.render(renderer, null, lit, 0, false);
      film.material.uniforms.time.value = time % 10;
      renderer.setRenderTarget(null); film.render(renderer);
    },
  };
}
