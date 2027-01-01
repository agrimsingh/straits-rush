/** Geometry carried over from the desktop landmarks: Supertree members and planting, conservatory interiors and glazing. */
import * as THREE from 'three';
import { canRelease } from '../../core/releaseCopy';
import type { DecodedDirect, DecodedSet } from './format';
import { frontMaterial } from './front';
import { LIGHT_GLSL, type LandmarkLight } from './material';

export function freeAfterUpload(this: { array: THREE.TypedArray }) {
  const A = this.array.constructor as new (n: number) => THREE.TypedArray;
  this.array = new A(0);
}

function geometry(c: DecodedDirect, pad: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const P = new THREE.InterleavedBuffer(c.p, 4), T = new THREE.InterleavedBuffer(c.t, 4), N = new THREE.InterleavedBuffer(c.n, 4), C = new THREE.InterleavedBuffer(c.c, 8);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(P, 3, 0, false));
  g.setAttribute('aMode', new THREE.InterleavedBufferAttribute(P, 1, 3, false));
  g.setAttribute('aT', new THREE.InterleavedBufferAttribute(T, 4, 0, false));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(N, 3, 0, true));
  g.setAttribute('aDay', new THREE.InterleavedBufferAttribute(C, 3, 0, true));
  g.setAttribute('aGlow', new THREE.InterleavedBufferAttribute(C, 3, 4, true));
  const index = new THREE.BufferAttribute(c.indices, 1);
  g.setIndex(index);
  const { min, size } = c.info;
  g.boundingBox = new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(min[0] + size[0], min[1] + size[1], min[2] + size[2])).expandByScalar(pad);
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  if (canRelease()) for (const b of [P, T, N, C, index]) b.onUpload(freeAfterUpload);
  return g;
}

const HEAD = /* glsl */`
${LIGHT_GLSL}
attribute vec4 aT;
attribute float aMode;
attribute vec3 aDay, aGlow;
uniform vec3 uMin, uSize;
varying vec4 vT;
varying vec3 vDay, vGlow, vN, vW;
varying float vDepth;
flat varying float vMode;
vec3 dec(vec3 c) { return c * c * 8.0; }
`;

const VERT = HEAD + /* glsl */`
void main() {
  vec3 p = uMin + position / 65535.0 * uSize;
  int mode = int(aMode + 0.5);
  vMode = aMode; vT = aT; vN = normal;
  vDay = dec(aDay); vGlow = dec(aGlow);
  if (mode == 5) {
    // Upright card turning about its axis.
    vec2 d = normalize(cameraPosition.xz - p.xz + 1e-4);
    p.xz += vec2(d.y, -d.x) * aT.z;
  } else if (mode == 6) {
    float dist = distance(p, cameraPosition);
    float r = uNight < 0.05 ? 0.0 : max(aT.w, dist * uLm.w * 1.1);
    vGlow *= (aT.w * aT.w) / max(r * r, 1e-6) * 0.7 + 0.3;
    vGlow *= 0.75 + 0.25 * sin(uTime * 1.7 + p.x * 3.1 + p.z * 1.7);
    p += (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * aT.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * aT.y) * r;
  }
  if (mode == 3 || mode == 7) {
    // Slow breathing and a wave climbing through the canopy.
    float id = aT.z;
    float w = 0.5 + 0.5 * sin(uTime * 1.6 - p.y * 0.35 - id * 2.3);
    vGlow *= (0.93 + 0.07 * sin(uTime * 0.9 + id * 1.7)) * (mode == 3 ? 0.85 + 0.35 * w * w : 1.0);
  }
  vW = p;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */`
${LIGHT_GLSL}
uniform sampler2D uCards, uWall;
varying vec4 vT;
varying vec3 vDay, vGlow, vN, vW;
varying float vDepth;
flat varying float vMode;
float line(float x, float period, float h, float px) { float d = abs(fract(x / period + 0.5) - 0.5) * period, e = max(h, px * 0.5); return mix(clamp(0.5 - (d - e) / max(px, 1e-4), 0.0, 1.0) * (h / e), min(1.0, 2.0 * h / period), smoothstep(0.3, 0.8, px / period)); }
void main() {
  int mode = int(vMode + 0.5);
  vec3 n = normalize(vN);
  vec3 day = vDay, glow = vGlow;
  float k = smoothstep(0.0, 0.7, uNight);
  vec2 dx = dFdx(vT.xy), dy = dFdy(vT.xy);
  if (mode == 1) {
    vec4 t = textureGrad(uCards, vT.xy, dx, dy);
    if (t.a < 0.42) discard;
    day *= t.rgb; glow *= t.rgb;
  } else if (mode == 2) {
    vec3 t = textureGrad(uWall, vT.xy, dx * 0.7, dy * 0.7).rgb * 1.5;
    day *= t; glow *= t * 0.85;
  } else if (mode == 4 || mode == 5) {
    vec4 t = textureGrad(uCards, vT.xy, dx * 0.8, dy * 0.8);
    if (t.a < 0.45) discard;
    vec3 c = t.rgb * 3.0;
    day *= c * 1.4 + vec3(0.01, 0.02, 0.005); glow *= c;
    n = vec3(0.0, 1.0, 0.0);
  } else if (mode == 6) {
    float r = length(vT.xy);
    if (r > 1.0) discard;
    glow *= 1.0 - 0.6 * r;
  } else if (mode == 7) {
    float px = max(fwidth(vT.x), 1e-4), py = max(fwidth(vT.y), 1e-4);
    float seam = max(line(vT.x, 1.0, 0.03, px), line(vT.y, 1.0 / vT.w, 0.006, py));
    float across = 1.0 - abs(fract(vT.x) - 0.5) * 2.0;
    float facing = max(dot(n, normalize(cameraPosition - vW)), 0.0);
    float core = 1.7 - 1.2 * vT.y;
    glow *= (0.7 + 0.5 * across) * (1.0 - 0.6 * seam) * (0.7 + 0.5 * facing) * core;
    day *= 1.0 - 0.3 * seam;
  } else if (!gl_FrontFacing) n = -n;
  vec3 col = vec3(0.0);
  if (k < 0.999) col = day * (lmAmb(n) * 1.3 + uSunColor * (0.15 + 0.6 * max(dot(n, uSunDir), 0.0))) * uLm.y * (1.0 - k);
  if (mode == 0) glow *= 0.7;
  col += glow * uLm.x * k;
  gl_FragColor = vec4(lmFog(col, vDepth), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const GVERT = HEAD + /* glsl */`
void main() {
  vec3 p = uMin + position / 65535.0 * uSize;
  vMode = aMode; vT = aT; vN = normal; vW = p; vDay = vec3(0.0); vGlow = vec3(0.0);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const GFRAG = /* glsl */`
${LIGHT_GLSL}
varying vec4 vT;
varying vec3 vN, vW;
varying float vDepth;
flat varying float vMode;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float grid(float x, float period, float h, float px) { float d = abs(fract(x / period + 0.5) - 0.5) * period, e = max(h, px * 0.5); return mix(clamp(0.5 - (d - e) / max(px, 1e-4), 0.0, 1.0) * (h / e), min(1.0, 2.0 * h / period), smoothstep(0.3, 0.8, px / period)); }
void main() {
  int m = int(vMode + 0.5);
  bool cf = (m & 1) == 1, cap = (m & 2) == 2;
  vec2 q = vT.xy, px = max(fwidth(q), vec2(1e-3));
  vec3 n = normalize(vN), V = normalize(vW - cameraPosition);
  float y = max(vW.y - 4.0, 0.0), hgt = clamp(y / (cf ? 54.0 : 35.0), 0.0, 1.0);
  vec2 cell = vec2(2.5, 1.75), id = floor(q / cell) + vT.z * 7.0;
  float r1 = hash(id), r2 = hash(id + 7.3);
  float k = smoothstep(0.0, 0.7, uNight);
  vec2 tq = q / (cap ? vec2(5.0, 7.0) : vec2(10.0, 10.5));
  float dpx = max(px.x, px.y) / 10.0 * 1.4;
  float low = exp(-y / (cf ? 24.0 : 15.0));
  vec3 warm = vec3(1.0, 0.82, 0.6);
  vec3 c; float a;
  if (gl_FrontFacing) {
    float bw = 0.06;
    float fine = max(grid(q.x, cell.x, bw, px.x), grid(q.y, cell.y, bw * 1.15, px.y));
    float major = cap ? grid(tq.x + tq.y, 1.0, bw / 4.0, dpx) : max(max(grid(q.x, 10.0, bw * 2.6, px.x), 0.7 * grid(q.x, 5.0, bw * 1.6, px.x)), 0.7 * grid(q.y, 10.5, bw * 2.0, px.y));
    if (!cap) major = max(major, 0.35 * max(grid(tq.x + tq.y, 1.0, 0.012, dpx), grid(tq.x - tq.y, 1.0, 0.012, dpx)));
    float bar = max(fine, major);
    vec3 nn = normalize(n + vec3(r1 - 0.5, 0.0, r2 - 0.5) * 0.04);
    float f = pow(1.0 - max(dot(-V, nn), 0.0), 3.0);
    vec3 R = reflect(V, nn);
    vec3 env = mix(uGroundColor * 0.4, mix(uFogColor, uSkyColor, smoothstep(0.0, 0.5, R.y)), smoothstep(-0.1, 0.1, R.y));
    float coat = 1.0 - smoothstep(0.12, 0.65, hgt);
    // Night: faint coat low down, dark members with a little warm spill.
    vec3 nc = (env * (0.25 + 0.6 * f) + vec3(0.012, 0.018, 0.024) * coat) * (0.8 + 0.4 * r1);
    float na = clamp(0.14 + 0.4 * f + 0.14 * coat + (r2 - 0.5) * 0.05, 0.05, 0.9);
    nc = mix(nc, vec3(0.008, 0.009, 0.011) + warm * 0.05 * low * uLm.x, bar);
    na = mix(na, 0.92, bar);
    // Day.
    vec3 dc = mix(env * vec3(0.8, 0.95, 1.0) + uSunColor * pow(max(dot(R, uSunDir), 0.0), 80.0) * 2.0, vec3(0.05, 0.06, 0.06) * (uSkyColor + uSunColor * 0.5), bar);
    float da = mix(clamp(0.3 + 0.5 * f, 0.0, 0.9), 0.9, bar);
    c = mix(dc, nc, k); a = mix(da, na, k);
  } else {
    // Far skin seen through the hall: lit members against the dusk.
    float bw = 0.1;
    float fine = 0.45 * max(grid(q.x, cell.x, bw, px.x), grid(q.y, cell.y, bw, px.y));
    float prim = cap ? 0.0 : grid(q.x, 10.0, 0.45, px.x);
    float major = max(prim, max(0.7 * grid(q.y, 10.5, bw * 2.0, px.y), 0.5 * grid(q.x, 5.0, bw * 1.8, px.x)));
    major = max(major, 0.4 * max(grid(tq.x + tq.y, 1.0, 0.015, dpx), grid(tq.x - tq.y, 1.0, 0.015, dpx)));
    float bar = max(fine, major);
    float e = 0.5 * mix(1.0, 0.5 + hash(vec2(vT.z, 4.4)), 0.5) * mix(0.35, 1.3, low);
    vec3 mem = mix(vec3(0.8, 0.88, 1.0), warm, 0.5) * e * mix(0.6, 1.6, prim) * uLm.x;
    float up = smoothstep(0.15, 0.5, hgt);
    vec3 skyC = uFogColor * 0.8 + warm * 0.03 * low * uLm.x;
    vec3 nc = mix(skyC, mem, bar);
    float na = mix(mix(0.75, 0.4, up), 0.9, bar);
    vec3 dc = mix(uFogColor * 0.8, uFogColor * 0.35, bar);
    c = mix(dc, nc, k); a = mix(mix(0.6, 0.9, bar), na, k);
  }
  gl_FragColor = vec4(lmFog(c, vDepth), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const bounds = (c: DecodedDirect) => ({ uMin: { value: new THREE.Vector3(...c.info.min) }, uSize: { value: new THREE.Vector3(...c.info.size) } });

export function directMeshes(light: LandmarkLight, s: DecodedSet, tex: THREE.Texture[]): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  if (s.set.set === 'front') return s.chunks.map((c) => { const m = new THREE.Mesh(geometry(c, 1), frontMaterial(light, tex[0], c)); m.matrixAutoUpdate = false; return m; });
  const shared = { ...light.u, uCards: { value: tex[0] }, uWall: { value: tex[1] ?? tex[0] } };
  for (const c of s.chunks) {
    const m = new THREE.Mesh(geometry(c, 12), new THREE.ShaderMaterial({ name: 'phone-landmark-direct', vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: { ...shared, ...bounds(c) } }));
    m.matrixAutoUpdate = false; out.push(m);
  }
  if (s.glass) {
    const g = geometry(s.glass, 1);
    // Far skin first, then the near skin over it.
    [THREE.BackSide, THREE.FrontSide].forEach((side, i) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'phone-landmark-glass', vertexShader: GVERT, fragmentShader: GFRAG, side, transparent: true, depthWrite: false, uniforms: { ...light.u, ...bounds(s.glass!) } }));
      m.matrixAutoUpdate = false; m.renderOrder = 1 + i; out.push(m);
    });
  }
  return out;
}
