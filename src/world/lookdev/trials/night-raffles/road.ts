// Carries the shared floodlit road light and a dry, worn asphalt onto the Raffles Avenue stretch.
import * as THREE from 'three';
import { ROAD_LIGHT } from '../fixtures/roadlight';
import { ROAD_PARS } from '../nightfix-road/surface';

export interface Look {
  /** Mean road irradiance. */
  level: number;
  /** How far the light may depart from its mean, in natural-log units. */
  spread: number;
  /** Falloff toward the walls and lift down the road. */
  shape: number;
  lift: number;
  /** Extra slope from the truss side. */
  slope: number;
  /** Contrast of the aggregate, its relief under the floods, and soft tonal variation. */
  grain: number;
  relief: number;
  tone: number;
  /** Strength of the shared lengthwise wear. */
  wear: number;
  /** Paint brightness. */
  paint: number;
  /** Dry sheen of the aggregate. */
  sheen: number;
  /** Shares of the host's live lights, ambient and specular kept. */
  live: number;
  amb: number;
  spec: number;
  /** Shift of the light from neutral toward the faint green of the reference. */
  tint: number;
  /** Share of the circuit grade of the fixtures runs. */
  grade: number;
  /** How far the paint has faded and worn. */
  fade: number;
}

const BASE: Look = { level: 1.8, spread: 0.4, shape: 0.7, lift: 0.35, slope: 0.18, grain: 0.95, relief: 1, tone: 1, wear: 0.35, paint: 1, sheen: 0.5, live: 0.3, amb: 0.5, spec: 0.2, tint: 0.4, grade: 1, fade: 1 };
export const LOOKS: Record<string, Look> = { faded: BASE };
export const UNIFORMS = ['nfA', 'nfB', 'nfC', 'nfD'] as const;
export const pack = (k: Look): [number, number, number, number][] => [
  [k.level, k.spread, k.shape, k.lift], [k.slope, k.grain, k.relief, k.tone], [k.wear, k.paint, k.sheen, k.live], [k.amb, k.spec, k.tint, k.fade],
];

const ALBEDO = 0.095;
const FIELD_MEAN = 2.0, WASH_MEAN = 0.95;
const swap = (s: string, a: string, b: string) => s.replace(a, () => b);

let cache: { n: number; px: Uint8Array } | null = null;
/** Seamless clumping in every channel, centred on 0.5. */
function clumping(n: number): Uint8Array {
  if (cache?.n === n) return cache.px;
  let seed = 0x51ab3d;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const N = n * n, f = new Float32Array(N);
  for (const [c, w] of [[6, 1], [12, 0.7], [24, 0.5], [48, 0.35], [96, 0.25]] as const) {
    const g = Float32Array.from({ length: c * c }, rnd), k = c / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x * k, v = y * k, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, A = a * a * (3 - 2 * a), B = b * b * (3 - 2 * b);
      const i1 = (i + 1) % c, j0 = j * c, j1 = ((j + 1) % c) * c;
      f[y * n + x]! += w * ((g[j0 + i]! * (1 - A) + g[j0 + i1]! * A) * (1 - B) + (g[j1 + i]! * (1 - A) + g[j1 + i1]! * A) * B);
    }
  }
  let m = 0, q = 0; for (let i = 0; i < N; i++) { m += f[i]!; q += f[i]! * f[i]!; }
  m /= N; const sd = Math.sqrt(q / N - m * m);
  const px = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) px.fill(Math.max(0, Math.min(255, Math.round(127.5 + ((f[i]! - m) / sd) * 40))), i * 4, i * 4 + 4);
  cache = { n, px };
  return px;
}

/** The host's texture array with the clumping in one more layer. The road shader has no sampler to spare. */
export function withGrain(host: THREE.DataArrayTexture): THREE.DataArrayTexture | null {
  const { width: n, depth, data } = host.image as { width: number; depth: number; data: Uint8Array };
  if (!data) return null;
  const L = n * n * 4, out = new Uint8Array(L * (depth + 1));
  out.set(data.subarray(0, L * depth));
  out.set(clumping(n), L * depth);
  const t = new THREE.DataArrayTexture(out, n, n, depth + 1);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = host.anisotropy; t.needsUpdate = true;
  return t;
}

function surfacePars(read: string, photo: string) {
  let s = ROAD_PARS;
  const sub = (a: string, b: string) => { s = swap(s, a, b); };
  sub('uniform sampler2D nrTex;', `vec4 nfS(vec2 p, vec2 a, vec2 b) { return (${read} - 0.5) * 6.4; }\nvec4 nfP(vec2 p, vec2 a, vec2 b) { return (${photo} - 0.5) * 6.25; }`);
  sub('(textureGrad(nrTex, p, a, b) - 0.5) * 6.4', 'nfS(p, a, b)');
  // Only the lengthwise wear of the shared surface is used here.
  sub('vec4 t1 = nrS(p * F, a * F, b * F), t2 = nrS(T * p * F * 0.71 + 0.37, T * a * F * 0.71, T * b * F * 0.71);', 'vec4 t1 = vec4(0.0), t2 = vec4(0.0);');
  sub('nrWheel = exp(-wq * wq) * (0.6 + 0.6 * nrN(vec2(s / 30.0, id + 7.0)));',
    'nrWheel = exp(-wq * wq) * 1.4 * smoothstep(0.3, 0.8, nrN(vec2(s / 22.0, id * 3.0 + sign(lc) * 1.3 + 7.0)));');
  return s;
}

const lightPars = () => swap(swap(ROAD_LIGHT, 'float x = clamp(0.60 * log(max(e, 1e-3) / want) / 0.25, -6.0, 6.0);', 'float x = clamp(max(0.6, nfA.y * 2.0) * log(max(e, 1e-3) / want) / nfA.y, -6.0, 6.0);'),
  'exp(0.25 * tanh(x))', 'exp(nfA.y * tanh(x))');

const HEAD = /* glsl */ `
uniform vec4 nfA; // level, spread, shape, lift
uniform vec4 nfB; // slope, grain, relief, tone
uniform vec4 nfC; // wear, paint, sheen, live
uniform vec4 nfD; // ambient, specular, tint, faded paint
uniform float nfOn;
float nfK = 0.0, nfVis = 1.0, nfSheen = 0.0;
vec3 nfE = vec3(0.0), nfLive = vec3(0.0);
`;

const SURFACE = /* glsl */ `nfK = tmK * smoothstep(0.5, 1.0, uNight) * (1.0 - uWet) * nfOn;
if (nfK > 0.0) {
  float wear = nrAsphalt(p, gx, gy, vMat.z, 1.0).g / 1.02;
  float x = TM_L - d, lane = floor(x / TM_W);
  float inLane = smoothstep(0.0, 0.4, min(x, 4.0 * TM_W - x));
  if (inLane > 0.0) wear *= nrLane(x - (lane + 0.5) * TM_W, lane, TM_W, inLane);
  wear = mix(1.0, wear / 0.95, nfC.x);

  // Aggregate at two scales. Filtering thins it with distance, so contrast rises with the footprint.
  const mat2 R1 = mat2(0.6, 0.8, -0.8, 0.6);
  const float F1 = 1.0 / 2.4, F2 = 1.0 / 5.3;
  vec4 a1 = nfP(p * F1, gx * F1 * 0.75, gy * F1 * 0.75);
  vec4 a2 = nfP(R1 * p * F2 + 0.31, R1 * gx * F2 * 0.75, R1 * gy * F2 * 0.75);
  const vec2 F3 = vec2(1.0 / 17.0, 1.0 / 90.0), F4 = vec2(1.0 / 7.0, 1.0 / 40.0);
  float c3 = nfS(p * F3 + 0.17, gx * F3, gy * F3).a, c4 = nfS(p * F4 + 0.61, gx * F4, gy * F4).a;
  float far = smoothstep(0.008, 0.06, fp);
  float grit = a1.r * mix(1.3, 2.6, far) + a2.r * mix(0.5, 1.8, far);
  // Stones catch the floods on the side facing the truss.
  float relief = a1.g * mix(1.0, 2.0, far);
  float tone = c3 * 0.85 + c4 * 0.5;
  float g = (grit * 0.24 * nfB.y + relief * 0.08 * nfB.z) * (1.0 + 0.2 * c4);
  vec3 hue = mix(vec3(1.0), vec3(1.03, 1.01, 0.93), nfD.z);
  vec3 tar = hue * ${ALBEDO.toFixed(3)} * max(0.25, 1.0 + g) * wear * (1.0 + 0.07 * tone * nfB.w);
  // Grime along the gutters.
  tar *= 1.0 - 0.15 * (1.0 - smoothstep(0.3, 1.6, edgeD + c4 * 0.3));
  nfSheen = nfC.z * max(0.0, 0.6 + 0.5 * grit + 0.3 * tone);

  float gut = tsBand(edgeD - 0.1, 0.22, aa2.x * 0.6);
  if (gut > 0.0) {
    vec3 con = vec3(0.17, 0.168, 0.162) * (1.0 + g * 0.5) * (1.0 - 0.4 * tsBand((fract(t / 3.0) - 0.5) * 3.0, 0.01, aa2.y));
    vec2 ge = vec2(abs(edgeD - 0.16) - 0.13, abs((fract((t + (d > 0.0 ? 0.0 : 9.0)) / 18.0) - 0.5) * 18.0) - 0.45);
    float gm = max(ge.x, ge.y), grate = 1.0 - smoothstep(-fp, fp, gm);
    float slot = mix(step(0.45, fract(t / 0.09)), 0.55, smoothstep(0.02, 0.07, aa2.y)) * step(gm, -0.03);
    tar = mix(tar, mix(con, mix(vec3(0.05), vec3(0.01), slot), grate), gut);
  }
  float wheel;
  float fade = nfD.w;
  vec3 c = tmMarks(d + grit * 0.006 * fade, t + a2.r * 0.02 * fade, hw, max(aa2 - 0.003, vec2(0.004 + 0.008 * fade)), wheel);
  float cover = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
  if (cover > 0.0) {
    vec3 ink = (c.r * vec3(4.2, 4.2, 4.1) + c.g * vec3(4.4, 2.6, 0.1) + c.b * vec3(2.4, 0.3, 0.24)) / max(c.r + c.g + c.b, 1e-3);
    float keep = 0.96 - 0.12 * smoothstep(0.8, 2.2, -grit + nrWheel);
    if (fade > 0.0) {
      ink = mix(ink, vec3(tmLum(ink)), 0.3 * fade);
      float age = nrN(vec2(p.x / 1.3, p.y / 9.0) + 4.0);
      keep = mix(keep, 0.9 - 0.15 * age - 0.3 * smoothstep(0.2, 1.8, -grit + nrWheel + age * 0.8 + c4 * 0.3), fade);
    }
    tar = mix(tar, ink * ${ALBEDO.toFixed(3)} * nfC.y * (1.0 + g * mix(0.3, 0.5, fade)), cover * keep);
    nfSheen *= 1.0 - cover;
  }
  alb = mix(alb, tar, nfK);
  rgh = mix(rgh, 0.85, nfK); bmp *= 1.0 - nfK; retro *= 1.0 - nfK;
}
`;

const SHAPE = /* glsl */ `
vec3 nfLight(vec3 L, float mean) {
  float d = vUvT.x, hw = vMat.x, e = hw - abs(d);
  vec3 E = evenLight(L / mean, 1.0);
  float along = roadShape(vW, hw, hw) / 1.1, across = roadShape(cameraPosition, e, hw) / 0.8;
  float k = mix(1.0, across, nfA.z) * mix(1.0, along, nfA.w) * mix(0.65, 1.0, smoothstep(0.0, 0.7, e));
  k *= 1.0 + nfB.x * clamp(d / hw, -1.0, 1.0);
  return E * k * nfA.x;
}
`;

const FIELD_AT = 'if (srBound && SRF0.w > 0.0 && dot(srWorldN, srWorldN) > 0.25) {';
const FIELD_GUARD = '#ifdef SR_FIELD_ADOPT_BAND\nif (SRF_TAKE > 0.0)\n#endif\n';
const FIELD_K = 'float fK = srFieldRecv(fN, fL);';
const FIELD_IRR = 'vec3 fIrr = fRad * (fK * fVis);';
const WASH = 'vec3 E = tsLight.rgb * shape * uNight;';
const TOTAL = 'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;';
const END = 'tmGround(vW);';
const TOP = 'bool fam0(int id)';
const LIVE = 'nfLive = reflectedLight.directDiffuse;';

/** Rewrite the compiled road shader of the stretch. `layer` holds the clumping in the baked road array; null reads the host's scan. */
export function patch(src: string, layer: number | null, begin = THREE.ShaderChunk.lights_fragment_begin) {
  const missed = [TOP, END, WASH, TOTAL].filter((a) => !src.includes(a));
  if (missed.length) return { src, missed };
  const read = layer !== null ? `textureGrad(rtTex, vec3(p, ${layer}.0), a, b)` : 'vec4(0.5 + clamp((textureGrad(uScanA, p, a, b).r / uMean - 1.0) * 0.3, -0.45, 0.45))';
  let s = swap(src, TOP, HEAD + surfacePars(read, layer !== null ? 'textureGrad(rtTex, vec3(p, 0.0), a, b)' : read) + lightPars() + SHAPE + TOP);
  s = swap(s, END, SURFACE + END);
  s = swap(s, '#include <lights_fragment_begin>', begin);
  const field = [FIELD_AT, FIELD_K, FIELD_IRR].every((a) => s.includes(a));
  if (field) {
    const at = s.includes(FIELD_GUARD + FIELD_AT) ? FIELD_GUARD + FIELD_AT : FIELD_AT;
    s = swap(s, at, `${LIVE}\n${at}`);
    s = swap(s, FIELD_K, `${FIELD_K}\n    if (nfK > 0.0) nfE = nfLight(fRad * fK / max(SRF0.w, 1e-3), ${FIELD_MEAN.toFixed(2)}) * SRF0.w;`);
    s = swap(s, FIELD_IRR, `${FIELD_IRR}\n    nfVis = fVis;`);
  } else s = swap(s, 'vec3 F = uFill * (vLit.x * fillK) * ao;', `${LIVE}\n  vec3 F = uFill * (vLit.x * fillK) * ao;`);
  // The slope of the stretch's wash across the road, with little of its rhythm between banks.
  s = swap(s, WASH, `${WASH}
    if (nfK > 0.0${field ? ' && srFieldW < 0.5' : ''}) {
      float nfH = vMat.x, nfX = vUvT.x, nfY = vUvT.y;
      float nfW = tmFlood.y * mix(1.2, mix(0.55, 1.0, smoothstep(225.0, 255.0, nfY)), smoothstep(0.0, 18.0, nfH - 1.0 - nfX));
      nfW = mix(nfW, tmWash(nfX, nfY, nfH), 0.25);
      nfE = nfLight(vec3(nfW), ${WASH_MEAN.toFixed(2)}) * uNight; nfVis = tmCast;
    }`);
  s = swap(s, TOTAL, `if (nfK > 0.0) {
  float occ = mix(1.0, tmOcc, 0.8) * tmTouch;
  vec3 lit = nfE * nfVis * material.diffuseContribution * RECIPROCAL_PI;
  float graze = 1.0 - clamp(normalize(cameraPosition - vW).y, 0.0, 1.0);
  vec3 sheen = nfE * nfVis * occ * nfSheen * 0.004 * graze * graze * graze * RECIPROCAL_PI;
  reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, (lit + nfLive * nfC.w) * occ, nfK);
  reflectedLight.indirectDiffuse *= mix(1.0, nfD.x, nfK);
  reflectedLight.directSpecular = mix(reflectedLight.directSpecular, reflectedLight.directSpecular * nfD.y + sheen, nfK);
  reflectedLight.indirectSpecular *= mix(1.0, nfD.y, nfK);
#ifdef SR_FIELD_LIT
  srFieldDim = mix(srFieldDim, 1.0, nfK);
#endif
}
${TOTAL}`);
  return { src: s, missed };
}
