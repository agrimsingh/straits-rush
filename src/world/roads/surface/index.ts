import * as THREE from 'three';
import { rng } from '../kit/geom';
import type { LayerHost, LayerView } from '../kit/layer';
import { G_BLOCKS, G_BRUSH, G_EDGE, GRIDS, G_RING, G_TURF, G_WALK } from './grime';

/** Tileable value noise in two channels. */
function noise(n = 128) {
  const r = rng(4421), out = new Uint8Array(n * n * 4);
  for (let c = 0; c < 2; c++) {
    const acc = new Float32Array(n * n);
    for (const [k, w] of [[4, 0.45], [8, 0.3], [16, 0.17], [32, 0.08]]) {
      const g = Float32Array.from({ length: k * k }, r);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const fx = (x / n) * k, fy = (y / n) * k, i = Math.floor(fx), j = Math.floor(fy);
        let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const G = (a: number, b: number) => g[(b % k) * k + (a % k)];
        acc[y * n + x] += w * ((G(i, j) * (1 - u) + G(i + 1, j) * u) * (1 - v) + (G(i, j + 1) * (1 - u) + G(i + 1, j + 1) * u) * v);
      }
    }
    for (let i = 0; i < n * n; i++) out[i * 4 + c] = Math.max(0, Math.min(255, ((acc[i] - 0.5) * 2.2 + 0.5) * 255));
  }
  const t = new THREE.DataTexture(out, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */ `
attribute vec2 surf;
attribute vec4 color;
varying vec2 vUv;
varying vec2 vW;
varying vec2 vK;
varying vec2 vC;
varying float vD;
void main() {
  vUv = uv; vW = (modelMatrix * vec4(position, 1.0)).xz; vK = surf; vC = color.rg;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vD = max(length(mv.xyz), 0.01);
  gl_Position = projectionMatrix * mv;
  vec4 q = projectionMatrix * vec4(mv.xyz * max(0.5, 1.0 - (0.08 + vD * 0.004) / vD), 1.0);
  gl_Position.z = q.z / q.w * gl_Position.w;
}`;

const FRAG = /* glsl */ `
uniform sampler2D gNoise;
uniform float gGamma;
uniform float rdWet;
varying vec2 vUv;
varying vec2 vW;
varying vec2 vK;
varying vec2 vC;
varying float vD;
const vec3 GRIDS[${GRIDS.length}] = vec3[${GRIDS.length}](${GRIDS.map((g) => `vec3(${g.map((v) => v.toFixed(2)).join(', ')})`).join(', ')});
float gHash(vec2 p) { vec3 q = fract(vec3(mod(p, 509.0).xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void emit(vec3 f) {
  f = mix(f, vec3(1.0), 1.0 - vC.x * (1.0 - smoothstep(30.0, 60.0, vD)));
  if (gGamma < 1.0) f = pow(f, vec3(gGamma));
  gl_FragColor = vec4(f * 0.5, 1.0);
}
void main() {
  int k = int(vK.x + 0.5);
  vec2 duv = fwidth(vUv);
  float px = length(fwidth(vW));
  if (k >= ${G_BLOCKS}) {
    // each block weathers on its own; grit gathers softly along some joints
    vec3 L = GRIDS[k - ${G_BLOCKS}];
    vec2 g = vUv.yx / L.xy;
    g.x += L.z * mod(floor(g.y), 2.0);
    vec2 cell = floor(g), fc = g - cell, e = (0.5 - abs(fc - 0.5)) * L.xy;
    float h = gHash(cell), h2 = gHash(cell + 71.0), h3 = gHash(floor(cell / vec2(3.0, 4.0)) + 13.0);
    float w = max(duv.x, duv.y), near = 1.0 - smoothstep(0.02, 0.08, w);
    float t = 1.0 + ((h - 0.5) * 0.26 + (h3 - 0.5) * 0.1 - step(0.95, h2) * 0.14) * near;
    vec3 f = t * mix(vec3(1.04, 1.0, 0.95), vec3(0.97, 1.0, 1.04), mix(0.5, h2, near));
    float jd = min(e.x, e.y);
    f *= 1.0 - 0.1 * h * (1.0 - smoothstep(0.0, 0.035 + w, jd)) * near;
    vec2 n = texture2D(gNoise, vW * 0.21).rg;
    emit(f * (0.93 + 0.12 * n.r));
    return;
  }
  if (k == ${G_TURF}) {
    // fine clumping and blade-scale speckle over the turf
    vec2 n = texture2D(gNoise, vW * 0.37).rg;
    float a1 = texture2D(gNoise, vec2(vW.x * 5.3 + vW.y * 2.1, vW.y * 2.7 - vW.x * 1.3)).r;
    float a2 = texture2D(gNoise, vec2(vW.x * 3.1 - vW.y * 4.7, vW.y * 6.3 + vW.x * 2.9)).g;
    float fine = 1.0 - smoothstep(0.006, 0.025, px);
    float t = (0.9 + 0.2 * n.r) * (1.0 + ((a1 + a2) - 1.0) * 0.75 * fine);
    emit(t * mix(vec3(0.98, 1.02, 0.98), vec3(1.05, 1.0, 0.96), n.g));
    return;
  }
  vec2 o = vec2(vK.y * 7.3, vK.y * 3.1);
  float a, fw = fwidth(vUv.y);
  if (k == ${G_EDGE}) {
    vec2 n = texture2D(gNoise, vec2(vUv.y * 0.23, vUv.x * 0.12 + 0.3)).rg;
    float x = vUv.x + (n.r - 0.5) * 0.35;
    a = (1.0 - smoothstep(0.0, 0.75, x)) * (0.55 + 0.7 * n.g) * (1.0 - smoothstep(0.8, 1.0, vUv.x));
  } else if (k == ${G_WALK}) {
    // soiling along the line people walk, drawn out in the direction of travel
    vec2 n = texture2D(gNoise, vec2(vUv.x * 0.5, vUv.y * 0.045)).rg;
    float g = texture2D(gNoise, vec2(vUv.x * 1.7, vUv.y * 0.21)).g;
    float x = abs(vUv.x * 2.0 - 1.0 + (n.r - 0.5) * 0.5);
    a = (1.0 - smoothstep(0.05, 0.95, x)) * (0.5 + 0.8 * n.g) * (0.75 + 0.5 * g) * (1.0 - smoothstep(0.75, 1.0, abs(vUv.x * 2.0 - 1.0)));
  } else if (k == ${G_BRUSH}) {
    // broom finish drawn across a cast slab
    float s1 = texture2D(gNoise, vec2(vUv.x * 0.18, vUv.y * 2.6)).r, s2 = texture2D(gNoise, vec2(vUv.x * 0.4 + 0.3, vUv.y * 6.1)).g;
    float fade = 1.0 - smoothstep(0.01, 0.04, fw);
    a = (0.15 + 0.85 * smoothstep(0.35, 0.8, s1 * 0.6 + s2 * 0.4) * fade) * smoothstep(0.0, 0.04, min(vUv.x, 1.0 - vUv.x));
  } else {
    vec2 n = texture2D(gNoise, vUv * 0.8 + o).rg;
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p) + (n.r - 0.5) * 0.3;
    if (k == ${G_RING}) {
      // grime gathered round a square fixture
      float s = max(abs(p.x), abs(p.y)) + (n.r - 0.5) * 0.18;
      a = smoothstep(0.5, 0.66, s) * (1.0 - smoothstep(0.66, 0.92, s));
    } else a = 1.0 - smoothstep(0.15, 0.85, r);
    a *= (0.6 + 0.6 * n.g) * (1.0 - smoothstep(0.85, 1.0, max(abs(p.x), abs(p.y))));
  }
  a = clamp(a * vC.x, 0.0, 1.0) * (1.0 - smoothstep(35.0, 70.0, vD)) * (1.0 - 0.3 * rdWet);
  vec3 f = mix(vec3(1.0), mix(vec3(0.42, 0.42, 0.43), vec3(0.5, 0.45, 0.38), vC.y), a);
  if (gGamma < 1.0) f = pow(f, vec3(gGamma));
  gl_FragColor = vec4(f * 0.5, 1.0);
}`;

function material(host: LayerHost) {
  const gamma = { value: 1 };
  const mat = new THREE.ShaderMaterial({
    name: 'road-grime', vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { gNoise: { value: noise() }, gGamma: gamma, rdWet: host.shared.uniforms.rdWet ?? { value: 0 } },
    transparent: true, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  // Drawn straight to the canvas, the target is already display encoded.
  mat.onBeforeRender = (r) => {
    const t = r.getRenderTarget();
    gamma.value = !t || t.texture.colorSpace === THREE.SRGBColorSpace ? 0.55 : 1;
  };
  return mat;
}

const view: LayerView = { material: (_ch, host) => ({ material: material(host), castShadow: false, receiveShadow: false, renderOrder: 0.6 }) };
export default view;
