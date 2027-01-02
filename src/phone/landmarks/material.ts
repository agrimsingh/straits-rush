import * as THREE from 'three';
import type { WorldContext } from '../../core/world-types';
import type { PhoneLook } from '../core/services';
import { UV_SCALE, WIRE_FLOATS, type ChunkInfo } from './format';

type U<T> = { value: T };
export interface LandmarkUniforms {
  uNight: U<number>;
  uSunDir: U<THREE.Vector3>;
  uSunColor: U<THREE.Color>;
  uSkyColor: U<THREE.Color>;
  uGroundColor: U<THREE.Color>;
  uFogColor: U<THREE.Color>;
  uFogRange: U<THREE.Vector2>;
  uTime: U<number>;
}

export const LIGHT_GLSL = /* glsl */`
uniform float uNight, uTime;
uniform vec3 uSunDir, uSunColor, uSkyColor, uGroundColor, uFogColor;
uniform vec2 uFogRange;
uniform vec4 uLm; // x night gain, y day gain, z fog share, w metres per pixel at 1 m
float lmLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 lmAmb(vec3 n) { return mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5); }
vec3 lmFog(vec3 c, float depth) { return mix(c, uFogColor, smoothstep(uFogRange.x, uFogRange.y, depth) * uLm.z); }
`;

const VERT = /* glsl */`
attribute float aKind;
#ifdef LM_DETAIL
attribute vec2 aM;
#endif
uniform vec3 uMin, uSize;
varying vec2 vUv;
varying vec2 vM;
varying vec3 vN;
varying vec3 vW;
varying float vDepth;
flat varying float vKind;
void main() {
  vec3 p = uMin + position.xyz * uSize;
  vUv = uv * ${UV_SCALE.toFixed(6)}; vN = normal; vW = p; vKind = aKind;
#ifdef LM_DETAIL
  vM = aM / 64.0;
#else
  vM = vec2(0.0);
#endif
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */`
${LIGHT_GLSL}
uniform sampler2D uDay, uGlow, uGrain;
uniform vec2 uHave;
varying vec2 vUv;
varying vec2 vM;
varying vec3 vN;
varying vec3 vW;
varying float vDepth;
flat varying float vKind;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// Coverage of a line of half width h every period metres.
float grid(float x, float period, float h, float px) {
  float d = abs(fract(x / period + 0.5) - 0.5) * period, e = max(h, px * 0.5);
  return mix(clamp(0.5 - (d - e) / max(px, 1e-4), 0.0, 1.0) * (h / e), min(1.0, 2.0 * h / period), smoothstep(0.25, 0.7, px / period));
}
vec3 sky(vec3 r) { return mix(uGroundColor * 0.5, mix(uFogColor, uSkyColor * 1.3, smoothstep(0.0, 0.6, r.y)), smoothstep(-0.08, 0.06, r.y)); }

void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 V = normalize(cameraPosition - vW);
  int kind = int(vKind + 0.5);
  float night = clamp(uNight, 0.0, 1.0);
  if (uHave.x < 0.5) night = 1.0; else if (uHave.y < 0.5) night = 0.0;

  // Metric coordinates on the surface for close-range detail.
  vec2 t2 = normalize(vec2(-n.z, n.x) + vec2(1e-5, 0.0));
  bool wall = abs(n.y) < 0.6;
  vec2 q = wall ? vec2(dot(vW.xz, t2), vW.y) : vW.xz;
#ifdef LM_DETAIL
  if (kind == 2 || kind == 5) q = vM;
  if (kind >= 10) q = vec2(vM.x, vM.y - 24.0);
#endif
  vec2 fw = fwidth(q);
  float px = max(max(fw.x, fw.y), 1e-4);
  float near = 1.0 - smoothstep(0.04, 0.22, px);
  vec4 g1 = texture2D(uGrain, q / 7.0), g2 = texture2D(uGrain, q / 1.3);

  float det = 1.0, gloss = 0.0, bar = 0.0;
  // Procedural facade laid over the bake up close: rgb and coverage.
  vec4 fd = vec4(0.0), fn = vec4(0.0);
#ifdef LM_DETAIL
  if (kind >= 10) {
    float cover = 1.0 - smoothstep(0.12, 0.5, min(fw.x, fw.y));
    const float lobbyH = 8.0;
    if (kind == 14) {
      // Layered precast courses.
      float g = q.y / 0.6, row = floor(g), f = g - row;
      det = mix(1.0, (0.78 + 0.4 * hash(vec2(row, 2.0))) * (0.8 + 0.3 * f) * (1.0 - 0.55 * grid(q.y, 0.6, 0.035, fw.y)) * (1.0 - 0.15 * grid(q.y, 0.15, 0.012, fw.y)), cover);
    } else if (q.y < lobbyH && q.y > -1.0) {
      // Glazed lobby between piers.
      const float bay = 9.0; float id = floor(q.x / bay);
      float pier = grid(q.x, bay, 0.55, fw.x), head = smoothstep(lobbyH - 1.2 - fw.y, lobbyH - 1.2, q.y);
      float mull = max(grid(q.x, bay / 5.0, 0.05, fw.x), 1.0 - smoothstep(0.06, 0.06 + fw.y, abs(q.y - 3.4)));
      float solid = max(pier, head);
      vec3 V3 = -V; vec3 T3 = vec3(t2.x, 0.0, t2.y);
      float sl = clamp(dot(V3, T3) / max(-dot(V3, n), 0.2), -2.0, 2.0) * 0.5;
      float ix = q.x + sl * 5.0, iy = q.y + V3.y * 3.0;
      float r = hash(vec2(floor(ix / 3.0), 3.0));
      float inside = 0.35 + 0.5 * smoothstep(0.0, lobbyH, iy) + 0.3 * r;
      inside *= 0.55 + 0.45 * smoothstep(0.9, 1.2, iy + (r - 0.5));
      inside += 1.2 * step(0.8, fract(ix / 2.5)) * step(lobbyH - 2.2, iy);
      float plinth = 1.0 - smoothstep(0.4, 0.4 + fw.y, q.y);
      solid = max(solid, plinth);
      vec3 stone = vec3(0.42, 0.41, 0.39) * (0.9 + 0.2 * g2.g) * (1.0 - 0.3 * grid(q.y, 1.0, 0.015, fw.y));
      vec3 gl = mix(vec3(0.05, 0.06, 0.065) * (0.6 + inside), vec3(0.08), mull);
      fd = vec4(mix(gl, stone, solid), cover * 0.9);
      vec3 warm = vec3(1.0, 0.78, 0.52) * inside * 0.55 * (0.6 + 0.6 * hash(vec2(id, 1.0)));
      fn = vec4(mix(mix(warm, vec3(0.03), mull), vec3(0.16, 0.14, 0.12) * (0.6 + 0.8 * exp(-q.y / 3.0)), solid), cover * 0.85);
      gloss = 0.5 * (1.0 - max(solid, mull)) * cover;
    } else if (q.y >= lobbyH) {
      vec2 cs = kind == 10 ? vec2(1.5, 4.2) : kind == 11 ? vec2(3.0, 4.2) : vec2(1.8, 4.0);
      vec2 c = floor(q / cs), o = fract(q / cs);
      float r = hash(c + 3.1), sp = kind == 10 ? 0.22 : kind == 11 ? 0.38 : 0.3;
      float slab = 1.0 - smoothstep(sp - fw.y / cs.y, sp, o.y);
      float mull = grid(q.x, cs.x, kind == 12 ? 0.18 : 0.05, fw.x);
      float fin = kind == 11 ? grid(q.x + mod(c.y, 2.0) * 1.5, 6.0, 0.3, fw.x) : grid(q.x, cs.x * 4.0, 0.12, fw.x);
      float solid = max(slab, max(mull, fin));
      float shade = 1.0 - 0.45 * smoothstep(0.75, 1.0, o.y);
      vec3 frame = kind == 10 ? vec3(0.16, 0.19, 0.22) : kind == 11 ? vec3(0.26, 0.23, 0.2) : vec3(0.45, 0.44, 0.42);
      if (kind == 11) frame *= 0.75 + 0.35 * step(0.5, fract(q.y / 0.35));
      vec3 gl = vec3(0.06, 0.08, 0.1) * (0.7 + 0.6 * r) * shade + vec3(0.05) * step(0.75, r) * step(0.6, o.y);
      fd = vec4(mix(gl, frame, solid), cover * (kind == 10 ? 0.5 : kind == 11 ? 0.45 : 0.6));
      float on = step(0.72, hash(floor(c / vec2(3.0, 1.0)) + 7.0));
      fn = vec4(mix(vec3(1.0, 0.85, 0.65) * (0.03 + 0.5 * on * (0.6 + 0.6 * r)) * shade, vec3(0.03), solid), cover * 0.6);
      gloss = 0.45 * (1.0 - solid) * cover;
    }
  } else
#endif
  if (kind == 2) {
    // Conservatory glazing.
    bar = max(grid(q.x, 2.5, 0.05, fw.x), grid(q.y, 1.75, 0.05, fw.y));
    bar = max(bar, grid(q.x, 10.0, 0.14, fw.x));
    det = 0.9 + 0.2 * hash(floor(q / vec2(2.5, 1.75)));
    gloss = 0.5;
  } else if (kind == 5) {
    // Hotel bays: 22 panes across 61 m, storeys of 3 m.
    vec2 c = vec2(61.0 / 22.0, 3.0);
    float mull = max(grid(q.x, c.x, 0.06, fw.x), grid(q.y, c.y, 0.16, fw.y));
    det = (1.0 - 0.35 * mull) * (0.92 + 0.16 * hash(floor(q / c)));
    gloss = 0.45 * (1.0 - mull);
  } else if (kind == 1) {
    gloss = 0.35;
    det = 1.0 - 0.18 * near * max(grid(q.x, 1.5, 0.03, fw.x), grid(q.y, 4.0, 0.08, fw.y));
  } else if (kind == 3) {
    det = 1.0 + near * ((g2.b - 0.5) * 1.1 + (g1.b - 0.5) * 0.5);
  } else if (kind == 8) {
    det = 1.0;
  } else if (kind == 6 || kind == 7) {
    det = 1.0 + near * (g2.r - 0.5) * 0.12;
    gloss = kind == 7 ? 0.15 : 0.06;
  } else {
    det = 1.0 + near * ((g1.r - 0.5) * 0.22 + (g2.g - 0.5) * 0.22);
    if (kind == 4 && wall) det *= 1.0 - 0.16 * near * max(grid(q.x + floor(q.y / 1.2) * 0.9, 2.4, 0.012, fw.x), grid(q.y, 1.2, 0.012, fw.y));
    if (kind == 9 || (!wall && kind == 0)) det *= 1.0 + near * (g1.g - 0.5) * 0.25;
  }

  vec3 col = vec3(0.0);
  if (night < 0.999) {
    vec3 alb = texture2D(uDay, vUv).rgb * det;
    alb = mix(alb, fd.rgb * (0.75 + 0.8 * lmLum(alb)), fd.a);
    float ndl = max(dot(n, uSunDir), 0.0);
    // The bake holds a little frontal shading, so the sun is applied at reduced strength.
    vec3 lit = alb * (lmAmb(n) * 1.25 + uSunColor * (0.12 + 0.62 * ndl)) * uLm.y;
    if (gloss > 0.0) {
      vec3 r = reflect(-V, n);
      float f = 0.04 + 0.96 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
      lit = mix(lit, sky(r), clamp((0.12 + f) * gloss, 0.0, 0.8)) + uSunColor * pow(max(dot(r, uSunDir), 0.0), 120.0) * 2.0 * gloss;
    }
    lit *= 1.0 - 0.6 * bar;
    col = lit * (1.0 - 0.8 * smoothstep(0.3, 1.0, night));
  }
  if (night > 0.001) {
    vec3 g = texture2D(uGlow, vUv).rgb * 3.0;
    g *= mix(1.0, det, 0.8);
    g = mix(g, fn.rgb, fn.a);
    // Soft shoulder keeps broad lit faces below white.
    g /= 1.0 + 0.5 * max(max(g.r, max(g.g, g.b)) - 0.6, 0.0);
    if (kind == 2) g = mix(g, g * 0.25 + vec3(0.01), bar);
    if (kind == 8) g *= 0.9 + 0.1 * sin(uTime * 0.9 + vW.x * 0.05);
    // A trace of the scene's key light keeps dark masses shaped.
    float shape = 0.75 + 0.35 * max(dot(n, uSunDir), 0.0) + 0.1 * n.y;
    g = g * mix(shape, 1.0, smoothstep(0.05, 0.4, lmLum(g))) + lmAmb(n) * 0.012;
    col += g * uLm.x * smoothstep(0.0, 0.7, night);
  }
  gl_FragColor = vec4(lmFog(col, vDepth), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Tileable noise: r broad, g fine, b cellular leaves. */
function grainTexture(): THREE.DataTexture {
  const N = 128, d = new Uint8Array(N * N * 4);
  let s = 12345; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const lattice = (m: number) => { const a = Float32Array.from({ length: m * m }, rnd); return (x: number, y: number) => {
    const fx = (x / N) * m, fy = (y / N) * m, i = Math.floor(fx), j = Math.floor(fy); let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const at = (p: number, q: number) => a[(q % m) * m + (p % m)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; }; };
  const a = lattice(4), b = lattice(8), c = lattice(16), e = lattice(32);
  const M = 8, pts = Float32Array.from({ length: M * M * 3 }, rnd);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    d[i] = 255 * (a(x, y) * 0.5 + b(x, y) * 0.3 + c(x, y) * 0.2);
    d[i + 1] = 255 * (c(x, y) * 0.4 + e(x, y) * 0.4 + rnd() * 0.2);
    const fx = (x / N) * M, fy = (y / N) * M; let best = 9, val = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ci = Math.floor(fx) + di, cj = Math.floor(fy) + dj, k = (((cj + M) % M) * M + ((ci + M) % M)) * 3;
      const dd = Math.hypot(ci + pts[k] - fx, cj + pts[k + 1] - fy);
      if (dd < best) { best = dd; val = pts[k + 2]; }
    }
    d[i + 2] = 255 * Math.min(1, Math.max(0, 0.25 + val * 0.5 + (0.6 - best) * 0.5));
    d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** Lighting shared by every landmark material of a race. */
export class LandmarkLight {
  readonly u: LandmarkUniforms & { uLm: U<THREE.Vector4> };
  readonly grain = grainTexture();
  private look: (PhoneLook & { exposure?: number }) | undefined;
  private size = new THREE.Vector2();
  constructor(private ctx: WorldContext) {
    this.look = ctx.services.get('phoneLook');
    const base: LandmarkUniforms = this.look?.uniforms ?? {
      uNight: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(1.3, 1.25, 1.15) },
      uSkyColor: { value: new THREE.Color(0.4, 0.46, 0.56) }, uGroundColor: { value: new THREE.Color(0.28, 0.26, 0.23) },
      uFogColor: { value: new THREE.Color() }, uFogRange: { value: new THREE.Vector2(300, 3500) }, uTime: { value: 0 },
    };
    this.u = { ...base, uLm: { value: new THREE.Vector4(1, 1, 1, 0.002) } };
    this.update(0);
  }
  get night() { return this.u.uNight.value; }
  update(time: number) {
    const u = this.u, L = u.uLm.value;
    if (!this.look) {
      const e = this.ctx.env;
      u.uNight.value = e.night;
      u.uSunDir.value.set(e.sunDir.x, Math.max(0.25, e.sunDir.y), e.sunDir.z).normalize();
      const fog = this.ctx.scene.fog;
      if (fog) u.uFogColor.value.copy(fog.color); else u.uFogColor.value.setRGB(0.5, 0.6, 0.7);
      u.uTime.value = time;
    }
    // Night light is stored as it should appear, so undo the scene exposure.
    const ex = this.look?.exposure ?? this.ctx.renderer.toneMappingExposure ?? 1;
    L.x = 1.15 / Math.max(0.3, ex);
    L.z = 0.9 - 0.25 * u.uNight.value;
    const cam = this.ctx.camera, h = this.ctx.renderer.getDrawingBufferSize(this.size).y || 600;
    L.w = 2 / (cam.projectionMatrix.elements[5] * h);
  }
  dispose() { this.grain.dispose(); }
}

export function landmarkMaterial(light: LandmarkLight, day: THREE.Texture | null, glow: THREE.Texture | null, c: ChunkInfo): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'phone-landmark',
    vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
    defines: c.d ? { LM_DETAIL: 1 } : {},
    uniforms: {
      ...light.u,
      uDay: { value: day ?? glow }, uGlow: { value: glow ?? day }, uGrain: { value: light.grain },
      uHave: { value: new THREE.Vector2(day ? 1 : 0, glow ? 1 : 0) },
      uMin: { value: new THREE.Vector3(...c.min) }, uSize: { value: new THREE.Vector3(...c.size) },
    },
  });
}

/** Thin cables drawn as view-facing ribbons that never drop below a pixel. */
export function wireMesh(light: LandmarkLight, w: Float32Array): THREE.Mesh {
  const n = w.length / WIRE_FLOATS;
  const pos = new Float32Array(n * 12), dir = new Float32Array(n * 16), day = new Float32Array(n * 16), glow = new Float32Array(n * 16), idx = new Uint32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const o = i * WIRE_FLOATS, dx = w[o + 3] - w[o], dy = w[o + 4] - w[o + 1], dz = w[o + 5] - w[o + 2], l = Math.hypot(dx, dy, dz) || 1;
    for (let k = 0; k < 4; k++) {
      const e = k >> 1, v = i * 4 + k;
      pos.set(w.subarray(o + e * 3, o + e * 3 + 3), v * 3);
      dir.set([dx / l, dy / l, dz / l, (k & 1 ? 1 : -1) * w[o + 6]], v * 4);
      day.set(w.subarray(o + 7 + e * 8, o + 11 + e * 8), v * 4);
      glow.set(w.subarray(o + 11 + e * 8, o + 15 + e * 8), v * 4);
    }
    idx.set([i * 4, i * 4 + 1, i * 4 + 3, i * 4, i * 4 + 3, i * 4 + 2], i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aDir', new THREE.BufferAttribute(dir, 4));
  g.setAttribute('aDay', new THREE.BufferAttribute(day, 4));
  g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  const m = new THREE.ShaderMaterial({
    name: 'phone-landmark-wire', uniforms: { ...light.u }, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `${LIGHT_GLSL}
attribute vec4 aDir, aDay, aGlow;
varying vec4 vC; varying float vX;
void main() {
  vec4 mv = viewMatrix * vec4(position, 1.0);
  float px = max(-mv.z, 0.5) * uLm.w, w = abs(aDir.w), hw = max(w, px * 1.2) * 0.5 + px * 0.5;
  vec3 s = normalize(cross(aDir.xyz, normalize(cameraPosition - position)) + 1e-6);
  vX = sign(aDir.w);
  float k = smoothstep(0.0, 0.7, uNight), far = 1.0 - smoothstep(250.0, 600.0, -mv.z);
  vec3 c = mix(aDay.rgb * (lmAmb(vec3(0.0, 1.0, 0.0)) + uSunColor * 0.4), aGlow.rgb * uLm.x, k);
  vC = vec4(lmFog(c, -mv.z), mix(aDay.a, aGlow.a * mix(0.15, 1.0, far), k) * clamp(w / px * 2.5, 0.35, 1.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(position + s * vX * hw, 1.0);
}`,
    fragmentShader: `varying vec4 vC; varying float vX;
void main() { gl_FragColor = vec4(vC.rgb, vC.a * (1.0 - smoothstep(0.3, 1.0, abs(vX))));
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.matrixAutoUpdate = false; mesh.renderOrder = 2;
  return mesh;
}
