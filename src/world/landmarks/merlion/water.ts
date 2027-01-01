import * as THREE from 'three';
import { MeshBuilder, applyMaterialHook, landmarkUniforms, type Surf, type Vec3 } from '../_kit/kit';
import { FAR_JET } from './materials';
import { CUB_MOUTH, JET_T, JET_V, JET_VY, MOUTH, WATER, jetAt } from './layout';

let mat: THREE.MeshLambertMaterial | undefined;

/** Element kinds packed into uv.x. */
const CORE = 0, SPRAY = 1, DROPS = 2, MIST = 3, FOAM = 4, SPLASH = 5;
/** Half width (m) stored at 1 in the vertex alpha. */
const WMAX = 4;

/**
 * Lit, animated water. Every element except foam is a camera-facing ribbon: the vertex sits on the centreline,
 * the normal holds the flow direction and alpha the half width. uv.x = across + 2 * (kind + 8 * seed), uv.y runs
 * along the flow. Vertex colour: r opacity, g night glow, b free parameter.
 */
function waterSurface(): Surf {
  if (!mat) {
    mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    mat.forceSinglePass = true;
    mat.name = 'merlion-water';
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uMTime: landmarkUniforms.uLmTime, uMNight: landmarkUniforms.uLmNight, uMGlow: landmarkUniforms.uLmGlow });
      sh.vertexShader = `varying vec2 vMUv; varying vec4 vMK; varying float vMSeed; uniform float uMTime;\n` + sh.vertexShader
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
float mCode = floor(uv.x * 0.5 + 0.01);
float mKind = mod(mCode, 8.0);
vMSeed = floor(mCode / 8.0 + 0.01);
float mAcross = uv.x - mCode * 2.0;
vMUv = vec2(mAcross * 2.0 - 1.0, uv.y);
vMK = vec4(color.rgb, mKind);
vec3 mOff = vec3(0.0);
if (mKind < 3.5 || mKind > 4.5) {
  vec3 mT = normalize(normal);
  vec3 mV = normalize((inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - position);
  vec3 mSide = cross(mT, mV);
  float mL = length(mSide);
  mSide = mL > 1e-3 ? mSide / mL : vec3(0.0, 0.0, 1.0);
  float mW = color.a * ${WMAX.toFixed(1)};
  if (mKind < 2.5) mW *= 1.0 + 0.08 * uv.y * sin(uv.y * 23.0 - uMTime * 14.0 + vMSeed);
  mOff = mSide * (vMUv.x * mW);
  // Face the light softly from above so the stream is never fully backlit.
  objectNormal = normalize(normalize(cross(mSide, mT)) * 0.45 + mSide * vMUv.x * 0.5 + vec3(0.0, 0.8, 0.0));
}`);
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += mOff;');
      sh.fragmentShader = `varying vec2 vMUv; varying vec4 vMK; varying float vMSeed; uniform float uMTime, uMNight, uMGlow;
float mH(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float mN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.)*f;
  return mix(mix(mH(i), mH(i+vec2(1,0)), f.x), mix(mH(i+vec2(0,1)), mH(i+vec2(1,1)), f.x), f.y); }
float mF(vec2 p){ return mN(p) * 0.55 + mN(p * 2.13 + 7.1) * 0.3 + mN(p * 4.37 + 3.7) * 0.15; }
` + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  float x = vMUv.x, s = vMUv.y, k = floor(vMK.a + 0.5), sd = floor(vMSeed + 0.5) * 7.31;
  float a = 0.0, n = 0.5, glow = vMK.g;
  // Detail fades with distance so far views keep a steady, soft stream.
  float px = fwidth(x) + fwidth(s) * 4.0;
  float far = smoothstep(0.08, 0.5, px);
  float flow = s - uMTime / ${JET_T.toFixed(3)};
  if (k < 1.5) {
    float brk = smoothstep(0.0, 0.3, s);
    float wob = (mN(vec2(flow * 12.0, sd)) - 0.5) * 0.4 * brk;
    float xx = x + wob;
    // Streaks stretched along the flow, broken into clumps.
    float st = mN(vec2(xx * 4.0 + sd, flow * 14.0)) * 0.6 + mN(vec2(xx * 9.0 + sd, flow * 30.0)) * 0.4;
    float clump = mN(vec2(xx * 3.5 + sd * 2.0, flow * 60.0));
    float fine = mN(vec2(xx * 16.0 + sd, flow * 110.0));
    n = mix(st * 0.45 + clump * 0.35 + fine * 0.2, 0.5, far * 0.7);
    float edge = abs(xx) + (st - 0.5) * mix(0.25, 0.7, brk) + (clump - 0.5) * 0.4 * brk;
    float prof = 1.0 - smoothstep(k < 0.5 ? 0.4 : 0.1, 0.95, edge);
    prof *= 1.0 - smoothstep(0.8, 1.0, abs(x));
    float lo = k < 0.5 ? mix(0.1, 0.36, smoothstep(0.0, 0.6, s)) : mix(0.34, 0.46, brk);
    float body = smoothstep(lo, lo + 0.35, n + (k < 0.5 ? 0.12 * (1.0 - brk) + 0.12 * (1.0 - abs(xx)) : 0.0));
    a = prof * mix(body, k < 0.5 ? 0.7 : 0.35, far);
    a *= smoothstep(0.0, 0.012, s) * (1.0 - smoothstep(0.86, 1.0, s));
  } else if (k < 2.5) {
    // Droplets shed below the arc: sparse dashes in lanes.
    float lanes = 10.0;
    float lx = (x * 0.5 + 0.5) * lanes, id = floor(lx), fx = fract(lx) - 0.5;
    float h = mH(vec2(id, sd));
    float ly = (flow * (0.92 + 0.1 * h)) * 40.0 + h * 10.0;
    float cell = floor(ly), fy = fract(ly);
    float on = step(0.45, mH(vec2(id + cell * 1.7, sd + 3.0)));
    float dash = (1.0 - smoothstep(0.1, 0.4, abs(fx + (h - 0.5) * 0.3))) * smoothstep(0.0, 0.3, fy) * (1.0 - smoothstep(0.5, 1.0, fy));
    float haze = mF(vec2(x * 4.0 + sd, flow * 10.0));
    float prof = (1.0 - smoothstep(0.3, 1.0, abs(x))) * smoothstep(0.0, 0.25, s) * (1.0 - smoothstep(0.85, 1.0, s));
    n = haze;
    a = prof * mix(dash * on * 0.9 + smoothstep(0.45, 0.8, haze) * 0.35, 0.25, far);
  } else if (k < 3.5) {
    // Mist puff drifting along s.
    vec2 q = vec2(x * 1.6 + sd, s * 2.2 - uMTime * 0.35);
    n = mF(q + mN(q * 1.7 + uMTime * 0.2) * 0.6);
    float r = length(vec2(x, s * 2.0 - 1.0));
    a = (1.0 - smoothstep(0.15, 1.0, r + (n - 0.5) * 0.7)) * (1.0 - smoothstep(0.75, 1.0, r)) * (0.45 + 0.9 * n);
  } else if (k < 4.5) {
    // Foam on the water; s runs downwind from the impact.
    vec2 c = vec2(x * 1.0, (s - vMK.b) * 2.2);
    float r = length(vec2(c.x, c.y < 0.0 ? c.y * 1.6 : c.y * 0.75));
    vec2 q = vec2(x * 5.0, s * 9.0 - uMTime * 0.5) + sd;
    float drift = mF(q * 0.6);
    n = drift * 0.5 + mN(q * 3.0 + drift * 2.0) * 0.3 + mN(q * 9.0 - uMTime * 0.4) * 0.2;
    n = mix(n, 0.5, far * 0.6);
    float fall = 1.0 - smoothstep(0.0, 1.0, r + (drift - 0.5) * 0.6);
    a = smoothstep(0.5, 0.95, n * 0.75 + fall * 0.8) * (1.0 - smoothstep(0.7, 1.0, max(abs(x), abs(s * 2.0 - 1.0))));
  } else {
    // Splash crown: bursts thrown up from the impact.
    float up = s - uMTime * 0.9;
    n = mF(vec2(x * 4.0 + sd, up * 4.0));
    float prof = (1.0 - smoothstep(0.2, 1.0, abs(x) + (n - 0.5) * 0.6)) * (1.0 - smoothstep(0.75, 1.0, abs(x)));
    a = prof * smoothstep(0.25, 0.8, n + 0.35 * (1.0 - s) - 0.2 * s) * smoothstep(0.0, 0.12, s) * (1.0 - smoothstep(0.6, 1.0, s));
  }
  vec3 tint = mix(vec3(0.9, 0.94, 0.97), vec3(1.0, 0.9, 0.78), uMNight);
  diffuseColor.rgb = tint * mix(0.75, 0.12, uMNight);
  diffuseColor.a = clamp(a * vMK.r, 0.0, 1.0);
  // Spray scatters skylight, which keeps it bright on the shaded side.
  totalEmissiveRadiance += tint * (0.55 * (1.0 - uMNight) + 0.9 * glow * uMNight * uMGlow) * (0.6 + 0.8 * n);
}`);
    };
    mat.customProgramCacheKey = () => 'merlion-water-3';
    mat = applyMaterialHook(mat, { kind: 'custom', landmark: 'merlion' }) as THREE.MeshLambertMaterial;
  }
  return { material: mat, color: 0xffffff };
}

type P3 = [number, number, number];
const sub = (a: Vec3, b: Vec3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: Vec3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

interface Ribbon { kind: number; seed: number; n: number; at: (t: number) => Vec3; w: (t: number) => number; opacity: number | ((t: number) => number); glow: (t: number) => number }

function ribbon(b: MeshBuilder, s: Surf, r: Ribbon) {
  b.begin(s);
  const code = 2 * (r.kind + 8 * r.seed);
  let prev: number[] = [];
  for (let i = 0; i <= r.n; i++) {
    const t = i / r.n, p = r.at(t), d = norm(sub(r.at(Math.min(1, t + 0.01)), r.at(Math.max(0, t - 0.01))));
    const o = typeof r.opacity === 'number' ? r.opacity : r.opacity(t);
    const cur: number[] = [];
    b.shade({ tint: [o, r.glow(t), 0], ao: r.w(t) / WMAX }, () => {
      for (const u of [0, 1]) cur.push(b.vert(p[0], p[1], p[2], d[0], d[1], d[2], code + u, t));
    });
    if (i) { b.tri(prev[0], cur[0], cur[1]); b.tri(prev[0], cur[1], prev[1]); }
    prev = cur;
  }
}

/** Foam patch centred on the impact, trailing `len` metres along `dir`. */
function foam(b: MeshBuilder, s: Surf, c: Vec3, dir: [number, number], back: number, len: number, hw: number, opacity: number, glow: number, seed: number) {
  b.begin(s);
  const code = 2 * (FOAM + 8 * seed), [dx, dz] = dir;
  b.shade({ tint: [opacity, glow, back / (back + len)] }, () => {
    const V = (u: number, v: number) => {
      const a = -back + v * (back + len), w = (u * 2 - 1) * hw;
      return b.vert(c[0] + dx * a - dz * w, c[1], c[2] + dz * a + dx * w, 0, 1, 0, code + u, v);
    };
    const i = [V(0, 0), V(1, 0), V(1, 1), V(0, 1)];
    b.tri(i[0], i[1], i[2]); b.tri(i[0], i[2], i[3]);
  });
}

/** A slower parcel of water that drops away under the main arc. */
const shed = (k: number, dz: number) => (s: number): Vec3 => {
  const t = s * JET_T;
  return [MOUTH[0] + JET_V * k * t, MOUTH[1] + JET_VY * t - 4.905 * t * t, dz * t * t];
};

const glow = (t: number) => 0.04 + 0.96 * (1 - t) ** 2.0;

/** The water is its own mesh so that spray and foam cast no solid shadow. */
export function buildWater(parent: MeshBuilder) {
  if (parent.lod === 2) { farJet(parent); return; }
  const b = new MeshBuilder(parent.lod, 'merlion-water', parent.tier);
  water(b, waterSurface());
  for (const o of [...b.finish().children]) {
    o.castShadow = false;
    o.userData.lmNoShadow = true;
    o.userData.bake = { exclude: true };
    // Ribbons widen in the shader.
    const g = (o as THREE.Mesh).geometry;
    g.computeBoundingSphere(); g.boundingSphere!.radius += WMAX;
    g.computeBoundingBox(); g.boundingBox!.expandByScalar(WMAX);
    parent.add(o);
  }
}

/** Distant jet inside the shared opaque mesh; the material turns it to the camera. */
function farJet(b: MeshBuilder) {
  b.begin(FAR_JET);
  let prev: number[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, p = jetAt(t);
    const cur = [-1, 1].map((u) => b.vert(p[0], p[1], p[2], 0, 1, 0, 10000 + u, t));
    if (i) { b.tri(prev[0], cur[1], cur[0]); b.tri(prev[0], prev[1], cur[1]); }
    prev = cur;
  }
}

function water(b: MeshBuilder, s: Surf) {
  const n = b.pick(40, 16);
  const e = jetAt(1);
  const wind: [number, number] = [0.96, 0.28];
  const down = (d: number, side: number, h: number): Vec3 => [e[0] + wind[0] * d - wind[1] * side, WATER + h, e[2] + wind[1] * d + wind[0] * side];

  foam(b, s, [e[0], WATER + 0.06, 0], wind, 2.5, 9, 3.6, 0.45, 0.05, 1);
  foam(b, s, [e[0], WATER + 0.08, 0], wind, 1.8, 4, 2.2, 0.9, 0.1, 2);

  // Mist first so the stream draws over it.
  const puffs = b.pick(9, 4);
  for (let i = 0; i < puffs; i++) {
    const f = i / puffs, d = f * 3.5 + b.rand() * 0.6, side = (b.rand() - 0.5) * (1.2 + f * 2), r = 1.1 + f * 0.8 + b.rand() * 0.4;
    ribbon(b, s, { kind: MIST, seed: 10 + i, n: 1, at: (t) => down(d + t * r * 1.2, side, 0.1 + r * 0.25 + t * r * 1.1), w: () => r * 1.3, opacity: 0.14 - 0.1 * f, glow: () => 0.05 });
  }
  const crowns = b.pick(6, 3);
  for (let i = 0; i < crowns; i++) {
    const a = (i / crowns) * Math.PI * 2 + b.rand(), h = 0.9 + b.rand() * 0.8, d = 0.6 + b.rand() * 0.7;
    ribbon(b, s, { kind: SPLASH, seed: 30 + i, n: 4, at: (t) => [e[0] + Math.cos(a) * d * t, WATER - 0.05 + h * t, Math.sin(a) * d * t], w: (t) => 0.4 + 0.5 * t, opacity: 0.45, glow: () => 0.06 });
  }

  const drops = b.pick(5, 2);
  for (let i = 0; i < drops; i++) {
    const f = (i + 0.5) / drops;
    ribbon(b, s, { kind: DROPS, seed: 40 + i, n: n >> 1, at: shed(0.98 - 0.12 * f, (b.rand() - 0.5) * 0.7), w: (t) => 0.05 + 0.45 * t, opacity: 0.6 - 0.3 * f, glow });
  }
  const sprays = b.pick(4, 2);
  for (let i = 0; i < sprays; i++) {
    const k = 1.02 - (0.06 * i) / sprays;
    ribbon(b, s, { kind: SPRAY, seed: 50 + i, n, at: shed(k, (i - (sprays - 1) / 2) * 0.22), w: (t) => 0.09 + 0.42 * t ** 1.1, opacity: 0.5, glow });
  }
  ribbon(b, s, { kind: CORE, seed: 60, n, at: jetAt, w: (t) => 0.08 + 0.26 * t, opacity: (t) => 1 - 0.35 * t, glow });

  if (b.near) {
    const c = CUB_MOUTH, fall = c[1] - 0.51;
    ribbon(b, s, { kind: CORE, seed: 61, n: 12, at: (t) => [c[0] - 1.0 * t, c[1] - fall * t * t, c[2]], w: (t) => 0.012 + 0.035 * t, opacity: 0.85, glow: () => 0.5 });
    ribbon(b, s, { kind: SPRAY, seed: 62, n: 10, at: (t) => [c[0] - 0.96 * t, c[1] - fall * t * t, c[2]], w: (t) => 0.015 + 0.07 * t, opacity: 0.45, glow: () => 0.5 });
    foam(b, s, [c[0] - 1.0, c[1] - fall, c[2]], [-1, 0], 0.35, 0.45, 0.35, 0.7, 0.5, 3);
  }
}
