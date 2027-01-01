// Scanned PBR: loads the packed CC0 scans and holds the shaders for the baked route.
import { FIELD_KEEP, fieldGlsl } from '../../render/lighting/step/night-field/api';
import { receiveRoad } from '../../render/lighting/sun/receive';
import * as THREE from 'three';
import { BIN_CAP, BIN_LEN, type Bake } from './bake';
import type { TracksideHost } from './types';

export const SCAN_BASE = 'tracks/trackside/';

interface ScanMeta { mean: number; sets: Record<string, { metres: number; rough: number }>; props: string[]; bytes?: number; wearBytes?: number }
export interface Scans {
  meta: ScanMeta;
  tarmacA: THREE.Texture; tarmacD: THREE.Texture; propsA: THREE.Texture; propsD: THREE.Texture; wear: THREE.Texture;
  /** Optional second atlas: bound gravel, leaf litter, timber grain, stone. */
  ground?: { a: THREE.Texture; d: THREE.Texture; tile: THREE.Vector4 };
  /** True when the host's shared library replaces the ground atlas. */
  shared?: boolean;
  bytes: number; gpuBytes: number;
}

const gpu = (t: THREE.Texture) => {
  const mips = (t as THREE.CompressedTexture).mipmaps as { data?: ArrayBufferView }[] | undefined;
  const n = mips?.reduce((a, m) => a + (m.data?.byteLength ?? 0), 0);
  const im = t.image as { width: number; height: number };
  return n || (im.width * im.height * 16) / 3;
};

/** Resolves to null when any file is missing or unreadable. */
export async function loadScans(host?: TracksideHost): Promise<Scans | null> {
  if (!host?.loadTexture || !host.loadJson) return null;
  try {
    const meta = await host.loadJson<ScanMeta>(SCAN_BASE + 'materials.json');
    if (!meta?.sets?.tarmac) return null;
    const get = (f: string, srgb: boolean, repeat = false) => host.loadTexture!(`${SCAN_BASE}${f}.ktx2`, srgb, repeat);
    const more = host.loadJson<ScanMeta>(SCAN_BASE + 'materials-r6.json').catch(() => null);
    const lib = host.pbr ? Promise.resolve(host.pbr.ready?.() ?? true) : Promise.resolve(false);
    const none = Promise.resolve(null);
    const [list, extra, shared] = await Promise.all([
      Promise.all([get('tarmac-albedo', true, true), get('tarmac-data', false, true), get('props-albedo', true), get('props-data', false)]),
      Promise.all([more, lib]).then(async ([m, sh]) => (m?.sets?.gravel ? { m, t: await Promise.all([sh ? none : get('ground-albedo', true), sh ? none : get('ground-data', false), get('wear-r6', false)]).catch(() => [null, null, null]) } : null)),
      lib,
    ]);
    const wear = extra?.t[2] ?? (await get('wear', false));
    if (!wear || list.some((t) => !t)) return null;
    const [tarmacA, tarmacD, propsA, propsD] = list as THREE.Texture[];
    const out: Scans = { meta, tarmacA: tarmacA!, tarmacD: tarmacD!, propsA: propsA!, propsD: propsD!, wear, bytes: meta.bytes ?? 0, gpuBytes: list.reduce((a, t) => a + gpu(t!), gpu(wear)), shared };
    if (extra?.t[2]) out.bytes += extra.m.wearBytes ?? 0;
    if (extra?.t[0] && extra.t[1]) {
      const m = (k: string) => extra.m.sets[k]?.metres ?? 1.5;
      out.ground = { a: extra.t[0], d: extra.t[1], tile: new THREE.Vector4(m('gravel'), m('litter'), m('timber'), m('stone')) };
      out.bytes += extra.m.bytes ?? 0; out.gpuBytes += gpu(extra.t[0]) + gpu(extra.t[1]);
    }
    return out;
  } catch {
    return null;
  }
}

/** Fold a long strip of rows into side-by-side columns, each with one guard row at both ends. */
function fold<T extends Uint16Array | Uint8Array>(h: number, w: number, ch: number, make: (n: number) => T, put: (dst: T, o: number, row: number) => void, wrap: number) {
  const R = Math.min(h, 2046), cols = Math.ceil(h / R), W = w * cols, H = R + 2, d = make(W * H * ch);
  for (let c = 0; c < cols; c++) for (let r = -1; r <= R; r++) {
    let j = c * R + r;
    if (j < 0) j = wrap ? wrap - 1 : 0;
    j = Math.min(h - 1, j);
    put(d, ((r + 1) * W + c * w) * ch, j);
  }
  return { d, W, H, layout: new THREE.Vector4(R, cols, W, H) };
}

export function bakeTextures(b: Bake, lap: number) {
  const f = THREE.DataUtils.toHalfFloat, n = b.w * 4, wrap = b.spans[0]!.loop ? Math.round((b.len / b.total) * b.h) : 0;
  // Both maps side by side in each column.
  const L = fold(b.h, b.w * 2, 4, (k) => new Uint16Array(k), (d, o, j) => {
    for (let i = 0; i < n; i++) { d[o + i] = f(b.light[j * n + i]!); d[o + n + i] = f(b.aux[j * n + i]!); }
  }, wrap);
  const bake = new THREE.DataTexture(L.d, L.W, L.H, THREE.RGBAFormat, THREE.HalfFloatType);
  bake.magFilter = bake.minFilter = THREE.LinearFilter; bake.needsUpdate = true;
  const M = fold(b.wh, b.ww, 1, (k) => new Uint8Array(k), (d, o, j) => d.set(b.rubber.subarray(j * b.ww, (j + 1) * b.ww), o), wrap ? Math.round((b.len / b.total) * b.wh) : 0);
  const rub = new THREE.DataTexture(M.d, M.W, M.H, THREE.RedFormat, THREE.UnsignedByteType);
  rub.magFilter = rub.minFilter = THREE.LinearFilter; rub.unpackAlignment = 1; rub.needsUpdate = true;
  const bins = new THREE.DataTexture(b.bins, BIN_CAP * 2, b.nBins, THREE.RGBAFormat, THREE.FloatType);
  bins.needsUpdate = true;
  return {
    uniforms: {
      uBake: { value: bake }, uRub: { value: rub }, uBins: { value: bins }, uSpan: { value: new THREE.Vector4(b.s0, b.total, b.half, lap) },
      uBakeL: { value: L.layout }, uRubL: { value: M.layout }, uSize: { value: new THREE.Vector4(b.w, b.h, b.ww, b.wh) },
    } as Record<string, THREE.IUniform>,
    gpuBytes: L.d.byteLength + M.d.byteLength + b.bins.byteLength,
    dispose() { bake.dispose(); rub.dispose(); bins.dispose(); },
  };
}

const HEAD = /* glsl */ `
uniform sampler2D uWear; uniform float uMean;
// Atlas cell lookup; uv 0..1 with v up.
vec2 tsWear(float cell, vec2 uv, vec2 gx, vec2 gy) {
  vec2 o = vec2(mod(cell, 4.0), 3.0 - floor(cell / 4.0));
  return textureGrad(uWear, (o + clamp(uv, 0.01, 0.99)) * 0.25, gx * 0.25, gy * 0.25).rg;
}
uniform vec4 uGroundTile;
#ifdef PBR_API
// The shared library stands in for the kit's ground atlas, which keeps the sampler count down.
vec4 tsGround(int m, vec2 q, float layer, vec2 gx, vec2 gy) {
  int id = layer < 0.5 ? PBR_GRAVEL : layer < 1.5 ? PBR_SOIL : layer < 2.5 ? PBR_TIMBER_GRAIN : PBR_CAST_STONE;
  vec4 t0 = PBR_T[id * 4], t2 = PBR_T[id * 4 + 2];
  float l = mod(t0.w, 64.0);
  if (layer > 1.5 && layer < 2.5) { q = q.yx; gx = gx.yx; gy = gy.yx; }
  if (m == 0) {
    vec3 rel = textureGrad(pbrAlbedo, vec3(q, l), gx, gy).rgb * t0.rgb;
    rel = mix(vec3(dot(rel, vec3(0.333))), rel, 0.4);
    float k = layer < 0.5 ? 1.3 : layer < 1.5 ? 1.0 : 1.2;
    return vec4(clamp(1.0 + (rel - 1.0) * k, 0.2, 2.5) * uMean, 1.0);
  }
  vec4 d = textureGrad(pbrData, vec3(q, l), gx, gy);
  if (layer > 1.5 && layer < 2.5) d.xy = d.yx;
  return vec4(d.xy, t2.x + (d.z - t2.y), clamp(1.0 - t2.w * max(t2.z - d.w, 0.0), 0.2, 1.0));
}
#define uGroundA 0
#define uGroundD 1
#else
uniform sampler2D uGroundA, uGroundD;
vec4 tsGround(sampler2D m, vec2 q, float layer, vec2 gx, vec2 gy) {
  vec2 o = vec2(mod(layer, 2.0), 1.0 - floor(layer / 2.0));
  vec2 a = gx * 0.5, b = gy * 0.5;
  float lim = max(1.0, max(length(a), length(b)) / 0.02);
  return textureGrad(m, (o + clamp(fract(q), 0.003, 0.997)) * 0.5, a / lim, b / lim);
}
#endif
`;

/** Coloured light of the Supertree show, gathered per vertex since it varies slowly. */
export const SCAN_SPILL_HEAD = /* glsl */ `
varying vec3 vSpill;
uniform vec4 uSpill[TS_SPILL]; uniform float uSpillT;
// Mirrors the palette and timing of the Supertree light show.
vec3 tsShowPal(float i) {
  i = mod(i, 6.0);
  if (i < 0.5) return vec3(0.30, 0.10, 1.00);
  if (i < 1.5) return vec3(0.08, 0.50, 1.00);
  if (i < 2.5) return vec3(1.00, 0.08, 0.50);
  if (i < 3.5) return vec3(0.05, 0.80, 0.50);
  if (i < 4.5) return vec3(1.00, 0.35, 0.06);
  return vec3(0.12, 0.18, 1.00);
}
vec3 tsShow(float k, float id) { return tsShowPal(k + (mod(k, 4.0) > 1.5 ? mod(id, 3.0) : 0.0)); }
vec3 tsSpill(vec3 w) {
  float T = uSpillT / 14.0, k = floor(T), f = smoothstep(0.78, 1.0, fract(T));
  vec3 acc = vec3(0.0);
  for (int i = 0; i < TS_SPILL; i++) {
    vec4 S = uSpill[i];
    float r = length(w.xz - S.xy) / (8.0 + S.z * 0.4);
    if (r > 1.0) continue;
    // Falls off quickly from the foot of each tree.
    float e = exp(-2.5 * r * r) * (1.0 - smoothstep(0.5, 1.0, r)) * (0.8 + 0.2 * sin(uSpillT * 1.3 + S.w * 0.7));
    acc += mix(tsShow(k, S.w), tsShow(k + 1.0, S.w), f) * e;
  }
  float m = max(acc.r, max(acc.g, acc.b));
  acc /= 1.0 + m * 1.5;
  return mix(acc, vec3(dot(acc, vec3(0.333))), 0.5);
}`;
export const SCAN_SPILL_V = /* glsl */ `
vSpill = uNight > 0.0 ? tsSpill((modelMatrix * vec4(transformed, 1.0)).xyz) : vec3(0.0);`;

export const SCAN_ROAD_HEAD = HEAD + /* glsl */ `
uniform sampler2D uScanA, uScanD, uRub; uniform highp sampler2D uBake, uBins;
uniform vec4 uSpan, uBakeL, uRubL, uSize; uniform float uTile, uBakeGain;
// Look up a folded strip. L = rows per column, columns, texture size; S = strip size; k = maps per column.
vec4 tsStrip(sampler2D m, vec2 uv, vec4 L, vec2 S, float k, float which) {
  float y = clamp(uv.y, 0.0, 0.99999) * S.y, c = floor(y / L.x);
  float x = clamp(uv.x * S.x, 0.5, S.x - 0.5) + (c * k + which) * S.x;
  return textureLod(m, vec2(x, y - c * L.x + 1.0) / L.zw, 0.0);
}
vec4 tsLight; vec4 tsAux; float tsSky; float tsSheen; float tsGrit;
#ifdef TS_SPILL
varying vec3 vSpill;
#endif
// Coverage of a thin band, so distant joints fade instead of aliasing.
float tsBand(float d, float hw, float aa) { return clamp((min(d + aa, hw) - max(d - aa, -hw)) / (2.0 * aa), 0.0, 1.0); }
// One or two paving seams at irregular places, fading in and out. Returns (distance across, distance along, strength across, strength along).
vec4 tsSeams(float d, float t, float hw) {
  float run = floor(t / 90.0), h = tsH2(vec2(run, 7.0)), h2 = tsH2(vec2(run, 19.0));
  float at = (h - 0.5) * max(hw, 4.0) * 1.1;
  float along = abs(d - at - (tsN(vec2(t / 9.0, run + 3.0)) - 0.5) * 0.25);
  float ka = step(0.3, h2) * smoothstep(0.35, 0.6, tsN(vec2(t / 13.0, run))) * smoothstep(0.0, 8.0, min(t - run * 90.0, (run + 1.0) * 90.0 - t));
  float ci = floor(t / 55.0), c0 = tsH2(vec2(ci, 3.0));
  float across = abs(t - (ci + 0.15 + 0.7 * fract(c0 * 7.0)) * 55.0 - d * (fract(c0 * 13.0) - 0.5) * 0.12 - (tsN(vec2(d / 2.0, ci)) - 0.5) * 0.12);
  float kc = step(0.55, c0) * smoothstep(0.35, 0.65, tsN(vec2(d / 5.0, ci + 40.0)));
  return vec4(along, across, ka, kc);
}
// Soft tonal patches left by old resurfacing, stretched along the road. About -1..1.
float tsMottle(float d, float t) {
  float a = tsN(vec2(d / 3.2, t / 14.0) + 21.0), b = tsN(vec2(d / 1.3 + 4.0, t / 5.0) + 8.0);
  return smoothstep(0.5, 0.8, a * 0.75 + b * 0.25) - smoothstep(0.5, 0.8, 1.0 - (a * 0.7 + b * 0.3));
}
// Coverage of a repair whose edges have faded into the road around it.
float tsPatch(vec2 l, vec2 p, float mid) {
  vec2 e = abs(l) + (vec2(tsN(p / 1.7 + 3.0), mid) - 0.5) * 0.35;
  return 1.0 - smoothstep(0.35, 0.95, max(e.x, e.y) * 0.6 + length(e) * 0.4);
}
`;

export const SCAN_ROAD = /* glsl */ `
float d = vUvT.x, s = vUvT.y;
float hw = vMat.x; int id = int(vMat.y + 0.5);
// vExt.w carries the path's offset into the maps in steps of 6 m.
float off = floor(vExt.w / 4.0 + 0.01) * 6.0;
float t = off > 0.0 ? s + off : uSpan.w > 0.0 ? mod(s - uSpan.x, uSpan.w) : s - uSpan.x;
vec2 p = vec2(d, t);
vec2 gx = dFdx(vUvT), gy = dFdy(vUvT);
float pxm = max(length(dFdx(vW)), length(dFdy(vW)));
float closeF = 1.0 - smoothstep(0.02, 0.12, pxm);
float farF = 1.0 - smoothstep(30.0, 140.0, dist);
float onRoad = step(0.5, hw);
float edgeD = hw > 0.5 ? hw - abs(d) : 10.0;
vec2 buv = vec2((d + uSpan.z) / (2.0 * uSpan.z), t / uSpan.y);
tsLight = tsStrip(uBake, buv, uBakeL, uSize.xy, 2.0, 0.0);
tsLight.rgb *= uBakeGain;
tsAux = tsStrip(uBake, buv, uBakeL, uSize.xy, 2.0, 1.0);
tsSheen = 0.6;

// Anti-tiling: blend two offset lookups chosen by aperiodic noise.
float broad = tsN(vW.xz / 34.0) * 0.6 + tsN(mat2(0.8, 0.6, -0.6, 0.8) * vW.xz / 9.0 + 7.1) * 0.4;
float mid = tsN(vW.xz / 2.3 + 3.3);
#ifdef TS_HIGH
float sel = tsN(p / 5.0) * 7.0;
#else
float sel = broad * 11.0 + mid * 0.6;
#endif
float si = floor(sel), sf = fract(sel);
float fp = sqrt(length(gx) * length(gy));
// 0 tarmac, 1 loose or bound gravel, 2 unit paving, 3 timber, 4 steel, 5 grass
int fam = id == 14 ? 0 : id >= 13 ? 7 : id <= 2 || id == 9 ? 0 : id == 8 ? 6 : id == 12 || id == 7 ? 1 : id == 5 || id == 10 || id == 11 ? 2 : id == 4 ? 3 : id == 3 ? 4 : 5;
// A slight mip bias steadies fine grain in motion.
#ifdef TS_LOCAL
float tile0 = uTile * 0.8;
#else
float tile0 = uTile * 0.9;
#endif
vec2 q = p / tile0, qx = gx / tile0 * 1.25, qy = gy / tile0 * 1.25;
vec2 oa = vec2(tsH2(vec2(si, 1.0)), tsH2(vec2(si, 2.0))), ob = vec2(tsH2(vec2(si + 1.0, 1.0)), tsH2(vec2(si + 1.0, 2.0)));
// The second lookup is only taken inside the blend.
#ifdef TS_HIGH
float bl0 = smoothstep(0.2, 0.8, sf);
#else
float bl0 = smoothstep(0.35, 0.65, sf);
#endif
vec3 scan = vec3(1.0); vec4 dat = vec4(0.5, 0.5, 0.8, 1.0);
float shared0 = 0.0;
#ifdef PBR_API
shared0 = pbrReady();
#endif
if (fam == 1 || fam == 5 || fam == 6) {
  float gt = fam == 6 ? uGroundTile.x * 0.6 : uGroundTile.x;
  vec2 gq = p / gt, ax = gx / gt * 1.2, ay = gy / gt * 1.2;
  vec2 o1 = bl0 < 1.0 ? oa : ob;
#ifdef PBR_API
  if (fam == 5 && shared0 > 0.5) {
    PbrSample ps = pbrSample(PBR_GRASS, p, gx, gy);
    scan = ps.rel; dat = vec4(ps.normal * 0.5 + 0.5, ps.rough, ps.ao);
  } else
#endif
  {
    dat = tsGround(uGroundD, gq + o1, 0.0, ax, ay);
    scan = tsGround(uGroundA, gq + o1, 0.0, ax, ay).rgb / uMean;
    if (bl0 > 0.0 && bl0 < 1.0) {
      vec4 db = tsGround(uGroundD, gq + ob, 0.0, ax, ay);
      float bl = clamp(bl0 + (dat.a - db.a) * 1.5 * (1.0 - abs(bl0 * 2.0 - 1.0)), 0.0, 1.0);
      scan = mix(scan, tsGround(uGroundA, gq + ob, 0.0, ax, ay).rgb / uMean, bl);
      dat = mix(dat, db, bl);
    }
  }
} else if (fam == 7) {
  float gt = uGroundTile.w * 1.4;
  vec2 gq = p / gt + (bl0 < 0.5 ? oa : ob);
#ifdef PBR_API
  if (shared0 > 0.5) { PbrSample ps = pbrSample(PBR_CONCRETE_FLOOR, p, gx, gy); scan = vec3(clamp(dot(ps.rel, vec3(0.333)), 0.6, 1.5)); dat = vec4(ps.normal * 0.5 + 0.5, ps.rough, 1.0); }
  else
#endif
  { scan = tsGround(uGroundA, gq, 3.0, gx / gt, gy / gt).rgb / uMean; dat = tsGround(uGroundD, gq, 3.0, gx / gt, gy / gt); }
} else if (fam == 0 || fam == 4) {
  vec2 o1 = bl0 < 1.0 ? oa : ob;
  scan = textureGrad(uScanA, q + o1, qx, qy).rgb / uMean;
  dat = textureGrad(uScanD, q + o1, qx, qy);
  if (bl0 > 0.0 && bl0 < 1.0) {
    vec4 db = textureGrad(uScanD, q + ob, qx, qy);
    float bl = clamp(bl0 + (dat.a - db.a) * 1.5 * (1.0 - abs(bl0 * 2.0 - 1.0)), 0.0, 1.0);
    scan = mix(scan, textureGrad(uScanA, q + ob, qx, qy).rgb / uMean, bl);
    dat = mix(dat, db, bl);
  }
}
float grit = dot(scan, vec3(0.333)) - 1.0;
tsGrit = grit;
vec3 base = alb;
vec2 aa2 = abs(gx) + abs(gy) + 0.003;
float rub = tsStrip(uRub, buv, uRubL, uSize.zw, 1.0, 0.0).r * onRoad;
// Isotropic breakup; the long streaks of the rubber map already run along the road.
#ifdef TS_HIGH
float fib = tsN(vec2(d * 5.0, t * 0.6)) * 0.55 + tsN(vec2(d * 1.7, t * 0.3) + 5.0) * 0.45;
#else
float fib = rub > 0.01 ? tsN(vec2(d * 3.0, t * 0.45)) * 0.7 + mid * 0.3 : 0.5;
#endif
float rubRaw = rub;
rub = clamp(rub * (0.6 + 0.8 * fib) - grit * 0.35 * (1.0 - rub), 0.0, 1.0);
float cav = dat.a;
float joint = 0.0;
// Loose material gathers off the line and along the edges.
float loose = (1.0 - smoothstep(0.0, 3.2, edgeD + (mid - 0.5) * 2.0 + (broad - 0.5) * 1.5)) * (1.0 - rub);

if (fam == 0) {
  // A coarser second scale of the same scan keeps aggregate readable from the chase camera.
#ifdef TS_LOCAL
  const float s2 = 0.6, k2 = 0.45;
#else
  const float s2 = 0.62, k2 = 0.55;
#endif
  vec3 scan2 = textureGrad(uScanA, vec2(q.y, -q.x) * s2 + 0.31, vec2(qx.y, -qx.x) * s2, vec2(qy.y, -qy.x) * s2).rgb / uMean;
  scan *= mix(vec3(1.0), scan2, k2 * mix(0.7, 1.0, smoothstep(0.004, 0.03, fp)));
  tsGrit = dot(scan, vec3(0.333)) - 1.0;
#ifdef TS_HIGH
  // Close up, a finer third scale.
  if (closeF > 0.0) scan *= mix(vec3(1.0), textureGrad(uScanA, q * 2.9 + 0.17, qx * 2.9, qy * 2.9).rgb / uMean, 0.5 * closeF);
#ifdef PBR_API
  // Worn patches of a second asphalt from the shared library.
  float wornK = smoothstep(0.55, 0.7, broad) * shared0;
  if (wornK > 0.01) { PbrSample ps = pbrSample(id == 2 ? PBR_CONCRETE_FLOOR : PBR_ASPHALT_WORN, p, gx, gy); scan = mix(scan, ps.rel, wornK * 0.6); dat.rg = mix(dat.rg, ps.normal * 0.5 + 0.5, wornK * 0.5); }
#endif
#endif
  float mot = id == 14 ? 0.4 : 1.0;
  alb = base * mix(vec3(1.0), scan, mot) * (0.8 + 0.4 * broad) * (0.93 + 0.14 * mid) * (1.0 + 0.1 * mot * tsMottle(d, t));
  // Wear along the racing line, even where little rubber has built up.
  float lo = d - vMat.z;
  float lineW = (0.65 * exp(-sq(lo / 2.2)) + 0.35 * exp(-sq((abs(lo) - 0.8) / 0.45))) * onRoad * (0.6 + 0.8 * fib);
  alb *= 1.0 - 0.13 * lineW;
  rgh = dat.b + (broad - 0.5) * 0.18 + (mid - 0.5) * 0.1;
  bmp = (dat.rg * 2.0 - 1.0) * 1.2;
  // Scattered paving joints.
  if (id != 14 && dist < 120.0) {
    vec4 sm = tsSeams(d, t, hw);
    float seam = max(tsBand(sm.x + grit * 0.02, 0.025, aa2.x) * sm.z, tsBand(sm.y + grit * 0.02, 0.03, aa2.y) * sm.w);
    alb *= (1.0 - 0.24 * seam) * (1.0 - 0.05 * sm.z * (1.0 - smoothstep(0.0, 0.35, sm.x + (mid - 0.5) * 0.2)));
    rgh = mix(rgh, 0.7, seam * 0.5);
  }
  if (id == 2) {
    // A deck shows only the odd expansion joint, worn faint by traffic.
    float ci = floor(t / 60.0), h0 = tsH2(vec2(ci, 61.0));
    float jd = abs(t - (ci + 0.2 + 0.6 * fract(h0 * 5.0)) * 60.0);
    joint = tsBand(jd + grit * 0.02, 0.03, aa2.y) * step(0.4, h0) * (0.4 + 0.6 * smoothstep(0.3, 0.7, tsN(vec2(d / 4.0, ci))));
    alb *= 1.0 - 0.3 * joint; cav *= 1.0 - 0.3 * joint;
  }
  if (id == 14) {
    Placed pl = plSurface(14, vec2(d, s), edgeD, hw, aa2);
    alb *= pl.tone * (1.0 - 0.5 * pl.joint) * (1.0 - 0.85 * pl.hole);
    float pk = pl.paint * (0.6 + 0.4 * smoothstep(0.25, 0.6, mid + grit));
    alb = mix(alb, vec3(0.5, 0.33, 0.05) * (1.0 + grit * 0.4), pk); retro = pk * 0.3;
  }
  // Rubber accumulated over many laps fills the hollows first.
#ifdef TS_LOCAL
  alb = mix(alb, base * 0.5 * (1.0 + grit * 0.7), rub * (id == 14 ? 0.5 : 0.6));
#else
  alb = mix(alb, base * 0.44 * (1.0 + grit * 0.6), rub * 0.8);
#endif
  rgh = mix(max(rgh, 0.72), 0.74, rub);
  bmp *= 1.0 - 0.6 * rub;
} else if (fam == 1) {
  // Bound gravel or packed earth: compacted and polished on the line, loose and littered off it.
  vec2 bq = vec2(p.y, -p.x) / (uGroundTile.x * 2.3) + 0.4;
  vec3 scan2 = tsGround(uGroundA, bq, 0.0, vec2(gx.y, -gx.x) / (uGroundTile.x * 2.3), vec2(gy.y, -gy.x) / (uGroundTile.x * 2.3)).rgb / uMean;
  float g2 = dot(scan2, vec3(0.333)) - 1.0;
  vec3 tone = mix(vec3(1.05, 1.0, 0.94), vec3(0.97, 1.0, 1.03), smoothstep(0.3, 0.7, broad * 0.6 + mid * 0.4));
  vec3 earth = base * 0.92;
  alb = earth * tone * (0.74 + 0.52 * broad) * (0.88 + 0.24 * mid) * (1.0 + grit * 1.0 + g2 * 0.7);
  bmp = (dat.rg * 2.0 - 1.0) * 0.9;
  rgh = 0.92 - (mid - 0.5) * 0.1;
  float comp = clamp(rub * 1.3 - g2 * 0.5 * (1.0 - rub), 0.0, 1.0);
  alb = mix(alb, earth * 0.68 * (0.85 + 0.3 * broad) * (1.0 + grit * 0.6 + g2 * 0.4), comp * 0.75);
  rgh = mix(rgh, 0.8, comp); bmp *= 1.0 - 0.5 * comp;
  // Scattered stones.
  float stones = smoothstep(0.25, 0.6, g2 + grit * 0.5) * (1.0 - comp);
  alb = mix(alb, earth * 1.4, stones * 0.5);
#ifdef TS_HIGH
  float litter = smoothstep(0.3, 0.7, loose * 1.15 + smoothstep(0.62, 0.8, tsN(vW.xz / 6.0 + 11.0)) * 0.5 * (1.0 - comp) + (tsN(vW.xz / 1.1) - 0.5) * 0.5 + g2 * 0.4);
#else
  float litter = dist < 70.0 ? smoothstep(0.3, 0.7, loose * 1.15 + g2 * 0.8 + grit * 0.4) : 0.0;
#endif
  if (litter > 0.01) {
    vec2 lq = p / uGroundTile.y, lx = gx / uGroundTile.y, ly = gy / uGroundTile.y;
    vec3 lc = tsGround(uGroundA, lq, 1.0, lx, ly).rgb / uMean;
    vec4 ld = tsGround(uGroundD, lq, 1.0, lx, ly);
    alb = mix(alb, earth * vec3(0.76, 0.7, 0.62) * lc, litter * 0.55);
    bmp = mix(bmp, (ld.rg * 2.0 - 1.0), litter); cav = mix(cav, ld.a, litter);
  }
  tsSheen = 0.25;
} else if (fam == 7) {
  // Matte jointed concrete path.
  Placed pl = plSurface(id, vec2(d, s), edgeD, hw, aa2);
  rub = clamp(rubRaw * (0.6 + 0.8 * fib), 0.0, 1.0);
  float g3 = clamp(grit, -0.4, 0.5);
  alb = base * pl.tint * pl.tone * (0.9 + 0.2 * broad) * (0.97 + 0.06 * mid) * (1.0 + g3 * 0.6);
  float lineW = exp(-sq((d - vMat.z) / 2.6)) * onRoad * (0.6 + 0.6 * fib);
  alb *= 1.0 - 0.26 * rub - 0.09 * lineW;
  joint = pl.joint;
  alb = mix(alb, base * 0.35, joint * 0.8) * (1.0 - 0.9 * pl.hole);
  bmp = (dat.rg * 2.0 - 1.0) * 0.5 * (1.0 - 0.5 * rub) + pl.bump * closeF;
  rgh = 0.9 - 0.08 * rub + (mid - 0.5) * 0.06;
  cav *= 1.0 - 0.4 * joint; tsSheen = 0.25;
  alb = mix(alb, vec3(0.12, 0.112, 0.1) * (1.0 + grit), (1.0 - smoothstep(0.0, 2.6, edgeD + (mid - 0.5) * 1.5)) * (1.0 - rub) * 0.25);
} else if (fam == 6) {
  // Loose sand: fine pale grain, soft ripples and darker, packed wheel ruts.
  float rip = (t * 1.0 + d * 0.35) * 7.0 + mid * 9.0 + broad * 14.0;
  float rk = (1.0 - smoothstep(0.03, 0.12, fp)) * (1.0 - rub);
  float wave = sin(rip);
  alb = base * (0.86 + 0.28 * broad) * (0.92 + 0.16 * mid) * (1.0 + grit * 0.7) * (1.0 + wave * 0.07 * rk);
  float rut = clamp(rubRaw * 1.4 - grit * 0.4, 0.0, 1.0);
  alb = mix(alb, base * vec3(0.7, 0.66, 0.6) * (1.0 + grit * 0.5), rut * 0.75);
  alb = mix(alb, base * 1.12, smoothstep(0.3, 0.6, grit) * 0.5 * closeF);
  bmp = (dat.rg * 2.0 - 1.0) * 0.6 + vec2(0.1, 0.28) * cos(rip) * rk;
  rgh = 0.97 - 0.08 * rut; tsSheen = 0.1;
} else if (fam == 2) {
  // Unit paving: slabs, bricks or setts, each cut from its own patch of stone.
  vec2 sz = id == 5 ? vec2(1.2, 0.6) : id == 10 ? vec2(0.3, 0.15) : vec2(0.6, 0.4);
  float row = floor(t / sz.y);
  vec2 cq = vec2(d / sz.x + mod(row, 2.0) * 0.5 + (id == 11 ? tsH2(vec2(row, 3.0)) : 0.0), t / sz.y);
  vec2 cid = floor(cq), cf = (0.5 - abs(fract(cq) - 0.5)) * sz;
  float hp = tsH2(cid), hp2 = tsH2(cid + 17.0);
  float k = 1.0 - smoothstep(sz.y * 0.15, sz.y * 0.7, max(aa2.x, aa2.y));
  float tile = id == 10 ? 0.8 : uGroundTile.w;
  vec2 uq = p / tile + vec2(hp, hp2) * k;
#ifdef PBR_API
  if (shared0 > 0.5) {
    PbrSample ps = pbrSampleCell(id == 5 ? PBR_GRANITE_GRAIN : id == 10 ? PBR_BRICK : PBR_CAST_STONE, fract(cq), sz, cid, gx, gy);
    scan = clamp(1.0 + (mix(vec3(dot(ps.rel, vec3(0.333))), ps.rel, 0.3) - 1.0) * 1.3, 0.4, 1.8); dat = vec4(ps.normal * 0.5 + 0.5, ps.rough, 1.0);
  } else
#endif
  {
    scan = tsGround(uGroundA, uq, 3.0, gx / tile, gy / tile).rgb / uMean;
    dat = tsGround(uGroundD, uq, 3.0, gx / tile, gy / tile);
  }
  grit = dot(scan, vec3(0.333)) - 1.0; cav = dat.a;
  rub = clamp(rubRaw * (0.6 + 0.8 * fib), 0.0, 1.0);
#ifdef TS_GARDEN
  // Garden granite is laid tight, with faint joints and little change from slab to slab.
  float calmP = id == 5 ? 1.0 : 0.0;
#else
  const float calmP = 0.0;
#endif
  float jw = id == 5 ? mix(0.012, 0.007, calmP) : 0.009;
  joint = max(tsBand(cf.x + grit * 0.006, jw, aa2.x), tsBand(cf.y + grit * 0.006, jw, aa2.y)) * mix(0.4, 1.0, k);
  alb = base * scan * (0.8 + 0.4 * broad) * (1.0 + (hp - 0.5) * mix(0.36, 0.2, calmP) * k);
  alb *= mix(vec3(1.0), vec3(1.02, 1.0, 0.98), hp2 * k);
  alb = mix(alb, vec3(0.05, 0.045, 0.04), joint * mix(0.75, 0.4, calmP));
  float e = min(cf.x, cf.y);
  vec2 dirE = cf.x < cf.y ? vec2(sign(fract(cq.x) - 0.5), 0.0) : vec2(0.0, sign(fract(cq.y) - 0.5));
  bmp = dirE * (1.0 - smoothstep(0.0, 0.04, e)) * mix(0.8, 0.4, calmP) * k + (dat.rg * 2.0 - 1.0) * 0.8 + (vec2(hp, hp2) - 0.5) * 0.06 * k;
  rgh = (id == 10 ? 0.85 : 0.76) + (hp2 - 0.5) * 0.16 * k + (mid - 0.5) * 0.1;
  alb = mix(alb, base * 0.5 * (1.0 + grit * 0.5), rub * mix(0.7, 0.5, calmP));
  rgh = mix(rgh, 0.62, rub);
  cav *= 1.0 - 0.4 * joint;
  tsSheen = 0.5;
} else if (fam == 3) {
  // Timber decking across the direction of travel.
  float pw = 0.24, row = floor(t / pw), o2 = tsH2(vec2(row, 1.0)) * 4.0;
  vec2 cid = vec2(floor((d + o2) / 3.6), row), cf = (0.5 - abs(fract(vec2((d + o2) / 3.6, t / pw)) - 0.5)) * vec2(3.6, pw);
  float hp = tsH2(cid), k = 1.0 - smoothstep(0.04, 0.16, aa2.y);
  vec2 uq = p / uGroundTile.z + vec2(hp, hp * 3.7) * k;
#ifdef PBR_API
  if (shared0 > 0.5) {
    PbrSample ps = pbrSampleCell(PBR_TIMBER_GRAIN, fract(vec2((d + o2) / 3.6, t / pw)).yx, vec2(pw, 3.6), cid, gx.yx, gy.yx);
    scan = vec3(clamp(1.0 + (dot(ps.rel, vec3(0.333)) - 1.0) * 1.3, 0.5, 1.6)); dat = vec4(ps.normal.yx * 0.5 + 0.5, ps.rough, 1.0);
  } else
#endif
  {
    scan = tsGround(uGroundA, uq, 2.0, gx / uGroundTile.z, gy / uGroundTile.z).rgb / uMean;
    dat = tsGround(uGroundD, uq, 2.0, gx / uGroundTile.z, gy / uGroundTile.z);
  }
  grit = dot(scan, vec3(0.333)) - 1.0; cav = dat.a;
  joint = max(tsBand(cf.y, 0.008, aa2.y), tsBand(cf.x, 0.01, aa2.x)) * mix(0.3, 1.0, k);
  vec3 aged = mix(base, vec3(dot(base, vec3(0.333))) * 1.05, 0.1 + 0.2 * broad);
  alb = aged * scan * (1.0 + (hp - 0.5) * 0.3 * k) * (1.0 - 0.8 * joint);
  alb = mix(alb, base * 0.6 * scan, rub * 0.6);
  bmp = (dat.rg * 2.0 - 1.0); rgh = 0.8 - 0.15 * rub; tsSheen = 0.35;
} else if (fam == 4) {
  // Steel deck plate.
  vec2 cs = vec2(2.5, 5.0), cf = (0.5 - abs(fract(p / cs) - 0.5)) * cs;
  vec2 tq = mat2(0.707, 0.707, -0.707, 0.707) * p * 16.0, tc = fract(tq) - 0.5;
  float tread = (1.0 - smoothstep(0.1, 0.25, abs(mod(floor(tq.x) + floor(tq.y), 2.0) > 0.5 ? tc.x : tc.y))) * step(max(abs(tc.x), abs(tc.y)), 0.38) * (1.0 - smoothstep(6.0, 25.0, dist));
  joint = max(tsBand(cf.x, 0.012, aa2.x), tsBand(cf.y, 0.012, aa2.y));
  alb = base * (0.85 + 0.3 * tsH2(floor(p / cs))) * (0.8 + 0.4 * broad) * (1.0 + grit * 0.4) * (1.0 + tread * 0.4) * (1.0 - 0.7 * joint);
  alb = mix(alb, base * 0.55, rub * 0.6);
  met = 0.3; rgh = 0.64 - 0.1 * rub + (mid - 0.5) * 0.18 + (broad - 0.5) * 0.1; bmp = vec2(tread * 0.25, 0.0);
} else {
  // Turf.
  alb = base * (0.65 + 0.7 * broad) * (0.8 + 0.4 * mid) * (1.0 + grit * 1.3);
  alb = mix(alb, vec3(0.13, 0.09, 0.055) * (1.0 + grit), rub * 0.7);
  rgh = 0.95; bmp = (dat.rg * 2.0 - 1.0) * 1.5; tsSheen = 0.0;
}

// Individually placed decals.
int bin = int(clamp(floor(t / ${BIN_LEN.toFixed(1)}), 0.0, ceil(uSpan.y / ${BIN_LEN.toFixed(1)}) - 1.0));
#ifdef TS_HIGH
if (onRoad > 0.5) for (int k = 0; k < ${BIN_CAP}; k++) {
#else
if (onRoad > 0.5 && dist < 70.0) for (int k = 0; k < 5; k++) {
#endif
  vec4 A = texelFetch(uBins, ivec2(k * 2, bin), 0);
  if (A.z <= 0.0) break;
  vec2 rel0 = p - A.xy;
  if (dot(rel0, rel0) > dot(A.zw, A.zw)) continue;
  vec4 B = texelFetch(uBins, ivec2(k * 2 + 1, bin), 0);
  mat2 R = mat2(B.x, B.y, -B.y, B.x);
  vec2 l = (R * (p - A.xy)) / A.zw;
  if (abs(l.x) >= 1.0 || abs(l.y) >= 1.0) continue;
  vec2 w = tsWear(B.z, l * 0.5 + 0.5, (R * gx) / A.zw * 0.5, (R * gy) / A.zw * 0.5);
  float c = w.r * B.w, det = w.g - 0.5;
  int cell = int(B.z + 0.5);
  if (cell <= 2 || cell == 14) {
#ifdef TS_LOCAL
    // A soft pair of wheel tracks that follows the road.
    float tr = abs(abs(l.x) - 0.55) * A.z;
    c = (1.0 - smoothstep(0.08, 0.3, tr + grit * 0.05)) * (1.0 - smoothstep(0.2, 1.0, abs(l.y))) * B.w * (0.5 + 0.7 * fib);
#endif
    c *= clamp(1.0 - grit * 0.8, 0.4, 1.3);
    if (fam == 0) { alb = mix(alb, base * 0.25, c * 0.85); rgh = mix(rgh, 0.6, c); }
    else alb = mix(alb, base * (fam == 6 ? 0.65 : 0.45), c * 0.8);
    bmp *= 1.0 - 0.5 * c;
  } else if (cell <= 5) {
    alb *= 1.0 - (fam == 0 ? 0.55 : 0.35) * c; rgh = mix(rgh, fam == 0 ? 0.5 : 0.7, c); bmp *= 1.0 - 0.5 * c;
  } else if (fam != 0) {
    continue;
  } else if (cell <= 8) {
    alb *= 1.0 - 0.3 * c; cav *= 1.0 - 0.2 * c;
  } else if (cell <= 10) {
    alb = mix(alb, base * 0.4, c * 0.8); rgh = mix(rgh, 0.55, c); bmp *= 1.0 - c;
  } else if (cell <= 12) {
    // An old repair, faded softly into the road around it.
    float inside = tsPatch(l, p, mid) * B.w;
    alb *= mix(1.0, cell == 11 ? 0.8 : 1.14, inside) * (1.0 + det * 0.3 * inside);
    rgh = mix(rgh, cell == 11 ? 0.78 : 0.9, inside);
  } else {
    alb = mix(alb, vec3(0.11, 0.1, 0.09) * (1.0 + det * 2.5), c * 0.7); rgh = mix(rgh, 0.95, c); bmp += det * c * 2.0; cav *= 1.0 - 0.3 * c;
  }
}

if (fam == 0 || fam == 2) {
  // Grit and dust collect off line along the edges.
  float dust = (1.0 - smoothstep(0.0, 2.6, edgeD + (mid - 0.5) * 1.5)) * (1.0 - rub);
  alb = mix(alb, vec3(0.12, 0.112, 0.1) * (1.0 + grit), dust * 0.25);
  // Specks of loose grit.
  alb = mix(alb, vec3(0.2, 0.19, 0.17), smoothstep(0.35, 0.7, grit) * dust * 0.6 * closeF);
  if (id == 2 || id == 9) {
    // Gutter channel along the foot of the barrier.
    float gut = (1.0 - smoothstep(0.1, 0.16 + aa2.x, edgeD)) * onRoad;
    alb = mix(alb, vec3(0.1, 0.1, 0.1) * (1.0 + grit), gut * 0.7);
    alb *= 1.0 - 0.4 * tsBand(edgeD - 0.14, 0.015, aa2.x) * onRoad;
  }
}
#if defined(TS_HIGH) && defined(PBR_API)
if (shared0 > 0.0 && onRoad > 0.5 && dist < 60.0 && (fam == 0 || fam == 2)) {
  // Shared decals: grime along the gutter and scattered stains.
  float gv = edgeD / 0.9;
  if (gv > 0.0 && gv < 1.0) pbrApplyDecal(pbrDecal(PBRD_GUTTER_GRIME, vec2(fract(t / 4.0), gv), gx.yx / vec2(4.0, 0.9), gy.yx / vec2(4.0, 0.9)), 0.6 * shared0, alb, rgh);
  vec3 rnd; vec2 suv = pbrScatter(p, vec2(5.0, 9.0), vec2(1.6, 2.2), 0.35, 7.0, rnd);
  if (suv.x >= 0.0) pbrApplyDecal(pbrDecal(rnd.y > 0.5 ? PBRD_STAIN : PBRD_OIL, suv, gx / 1.8, gy / 1.8), 0.6 * shared0, alb, rgh);
#ifdef TS_ULTRA
  // A second, smaller scatter of stains.
  vec3 rnd2; vec2 suv2 = pbrScatter(p + 3.1, vec2(3.0, 5.0), vec2(0.9, 1.2), 0.3, 19.0, rnd2);
  if (suv2.x >= 0.0) pbrApplyDecal(pbrDecal(PBRD_STAIN, suv2, gx, gy), 0.5 * shared0, alb, rgh);
#endif
}
#endif
#ifdef TS_LOCAL
if (vExt.y < -0.01) {
  // Dissolve joints and pattern where two surfaces meet.
  float jn = smoothstep(0.0, 1.0, -vExt.y + (mid - 0.5) * 0.5 + grit * 0.5);
  alb = mix(alb, base * (0.9 + 0.2 * broad) * (1.0 + grit * 0.4), jn * 0.85);
  bmp *= 1.0 - 0.7 * jn; cav = mix(cav, 1.0, jn);
}
#endif
if (vExt.y > 0.01) {
  float o = -edgeD;
  vec3 pc2 = mod(floor(o / 1.1), 2.0) < 1.0 ? uPaintA : uPaintB;
  float cover = step(0.0, o) * (1.0 - step(2.2, o)) * smoothstep(0.3, 0.6, vExt.y) * smoothstep(-0.6, -0.1, grit + 0.2);
  alb = mix(alb, pc2 * (0.85 + grit * 0.6), cover * 0.85); rgh = mix(rgh, 0.6, cover); retro = cover * 0.2;
}
if ((d > 0.0 ? vExt.x : vExt.z) > 0.5) {
#ifdef TS_LOCAL
  float ln = tsLine(edgeD - 0.4 + grit * 0.02, 0.1 + fw * 0.35, fw * 0.7);
#else
  float ln = tsLine(edgeD - 0.4 + grit * 0.02, 0.17 + fw * 0.35, fw * 0.7);
#endif
  float worn = smoothstep(0.45, 0.85, tsN(vec2(t / 3.0, d)) * 0.7 + mid * 0.4) ;
  ln *= (0.92 - 0.55 * worn) * mix(1.0, smoothstep(-0.6, -0.1, grit + 0.25 - worn * 0.7), closeF) * (1.0 - 0.5 * rub);
  alb = mix(alb, uLine * (0.9 + grit * 0.5), ln);
  rgh = mix(rgh, 0.55, ln); retro = max(retro, ln * 0.6); bmp *= 1.0 - ln * 0.6;
}
#ifdef TS_LOCAL
// Streets between towers keep their bounce light by day.
ao *= mix(1.0, cav, 0.6) * mix(0.5, 1.0, tsLight.a);
alb *= mix(0.85, 1.0, smoothstep(0.6, 1.0, tsLight.a));
tsSky = mix(2.3, 1.6, tsAux.z);
#ifdef TS_WARM
alb *= mix(vec3(0.97, 1.0, 1.03), vec3(0.9, 0.97, 1.1), uNight);
#endif
#else
ao *= mix(1.0, cav, 0.8) * mix(0.15, 1.0, tsLight.a);
alb *= mix(0.7, 1.0, smoothstep(0.6, 1.0, tsLight.a));
tsSky = mix(0.6, 1.1, tsAux.z);
#endif
fillK = 0.5;
#if defined(SR_BAKE_API) && defined(SR_LIT)
// Yield to the shared bake where it covers this point.
tsSky = mix(tsSky, 1.0, srBakeCover(vW));
// This map already holds the kit's own fittings.
srOwnFixtures = 1.0;
#endif
height0 = cav * 0.6;
bmp *= 0.35 + 0.65 * farF;
#ifdef PBR_API
if (uNight > 0.0 && fam != 4) pbrCalm(0.78, 0.62, fp, 0.6 * uNight * (1.0 - retro), rgh, bmp);
#endif
if (uNight > 0.0 && fam == 0) rgh = clamp(rgh - clamp(tsGrit, -0.4, 0.5) * 0.15 * uNight, 0.55, 1.0);
alb *= 1.0 - 0.25 * uNight * retro;
if (uWet > 0.0) { alb *= 1.0 - 0.4 * uWet; rgh = mix(rgh, 0.3, uWet * (1.0 - retro * 0.6)); }
`;

/** Adds the baked map to the host's other lights. */
export const SCAN_ROAD_AFTER = /* glsl */ `
{
  float keep = 1.0 - retro;
  float e = max(tsLight.g, max(tsLight.r, tsLight.b) * 0.6);
  // Less even fill at night, least between the light pools.
  float poolK = smoothstep(0.25, 1.6, e);
  float amb = mix(0.45, 0.85, poolK);
#ifdef TS_LOCAL
  amb = mix(0.68, 0.8, poolK);
  // Take most of the sky's colour cast out of the ambient light on the ground.
  vec3 ambC = reflectedLight.indirectDiffuse;
  float ambL = dot(ambC, vec3(0.2126, 0.7152, 0.0722));
  vec3 albC = material.diffuseContribution;
  vec3 neutral = albC / max(dot(albC, vec3(0.2126, 0.7152, 0.0722)), 1e-3) * ambL;
  reflectedLight.indirectDiffuse = mix(ambC, neutral, mix(0.35, 0.75, uNight));
  tsSky = mix(tsSky, 0.9, smoothstep(0.2, 1.0, uNight));
#endif
  ${receiveRoad('tsSky')}  reflectedLight.indirectDiffuse *= mix(1.0, amb, uNight * keep) * tsSky;
  reflectedLight.indirectSpecular *= mix(1.0, 0.45, uNight) * tsSky;
  if (uNight > 0.0) {
    mat3 toW = transpose(mat3(viewMatrix));
    vec3 Nw = toW * normal, G = toW * nonPerturbedNormal, Vw = normalize(cameraPosition - vW);
    vec3 L = normalize(vec3(tsAux.x, sqrt(max(0.05, 1.0 - dot(tsAux.xy, tsAux.xy))), tsAux.y));
    // Shape the pools: lift the cores, hold the gaps down.
    float shape = mix(0.7, 1.75, smoothstep(0.2, 1.5, e));
#ifdef TS_LOCAL
    shape = mix(0.8, 1.15, smoothstep(0.15, 1.4, e));
#endif
    vec3 E = tsLight.rgb * shape * uNight;${fieldGlsl('E *= '+FIELD_KEEP+'; tsAux.w *= '+FIELD_KEEP+';')}
    float relief = clamp(dot(Nw, L) / max(dot(G, L), 0.2), 0.5, 1.6);
    reflectedLight.directDiffuse += E * relief * material.diffuseContribution * RECIPROCAL_PI;
    reflectedLight.indirectDiffuse += vec3(1.0, 0.96, 0.92) * tsAux.w * uBakeGain * uNight * material.diffuseContribution * RECIPROCAL_PI;
#ifdef TS_SPILL
    reflectedLight.directDiffuse += vSpill * 0.5 * (1.0 - 0.5 * poolK) * uNight * material.diffuseContribution * RECIPROCAL_PI * mix(0.5, 1.0, tsLight.a);
#endif
    // Broad specular lobe from the dominant lamp.
#ifndef TS_HIGH
    if (e > 0.05 && tsSheen > 0.0) {
#endif
    vec3 H = normalize(L + Vw);
    float a = max(material.roughness * material.roughness, 0.08), a2 = a * a;
    float nh = max(dot(Nw, H), 0.0), dd = nh * nh * (a2 - 1.0) + 1.0;
    float D = a2 / (PI * dd * dd);
    float vh = 1.0 - max(dot(Vw, H), 0.0), F0 = 0.04 + 0.96 * sq(sq(vh)) * vh;
#if defined(SR_BAKE_API) && defined(SR_LIT)
    tsSheen *= 1.0 - 0.3 * srProbeCover(vW);
#endif
    reflectedLight.directSpecular += E * min(D * F0 * 0.25 / max(max(dot(Nw, Vw), 0.0), 0.25), 2.0) * tsSheen * clamp(1.0 + tsGrit, 0.7, 1.4);
#ifndef TS_HIGH
    }
#endif
  }
}
`;

/** Wear multiplied onto a city road. Output 0.5 leaves the road unchanged. */
export const SCAN_WEAR_V = /* glsl */ `
attribute vec2 aUv; attribute vec4 aMat; attribute vec4 aExt;
varying vec2 vUvT; varying vec4 vMat; varying vec4 vExt; varying vec3 vW;
void main() {
  vUvT = aUv; vMat = aMat; vExt = aExt;
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
export const SCAN_WEAR_F = /* glsl */ `
varying vec2 vUvT; varying vec4 vMat; varying vec4 vExt; varying vec3 vW;
void main() {
  float d = vUvT.x, s = vUvT.y, hw = vMat.x;
  float off = floor(vExt.w / 4.0 + 0.01) * 6.0;
  float t = off > 0.0 ? s + off : uSpan.w > 0.0 ? mod(s - uSpan.x, uSpan.w) : s - uSpan.x;
  vec2 p = vec2(d, t), gx = dFdx(vUvT), gy = dFdy(vUvT), aa2 = abs(gx) + abs(gy) + 0.003;
  float dist = length(cameraPosition - vW);
  float edgeD = hw - abs(d);
  vec2 buv = vec2((d + uSpan.z) / (2.0 * uSpan.z), t / uSpan.y);
  float broad = tsN(vW.xz / 23.0) * 0.6 + tsN(vW.xz / 7.0 + 7.1) * 0.4, mid = tsN(vW.xz / 2.3 + 3.3);
  const float WS = 1.15;
  vec2 q = p / (uTile * WS);
  float grit = dot(textureGrad(uScanA, q, gx / (uTile * WS), gy / (uTile * WS)).rgb / uMean, vec3(0.333)) - 1.0;
  // Centred a little above one, so the layer adds detail without darkening shaded streets.
  vec3 m = vec3((0.98 + 0.24 * broad) * (0.95 + 0.1 * mid) * (1.0 + grit * 0.3) * (1.0 + 0.12 * tsMottle(d, t)));
#ifdef TS_WARM
  m *= mix(vec3(1.3, 1.24, 1.14), vec3(1.0), uNight);
#endif
  vec4 sm = tsSeams(d, t, hw);
  float seam = max(tsBand(sm.x + grit * 0.03, 0.025, aa2.x) * sm.z, tsBand(sm.y + grit * 0.03, 0.03, aa2.y) * sm.w);
  m *= (1.0 - 0.22 * seam) * (1.0 - 0.04 * sm.z * (1.0 - smoothstep(0.0, 0.35, sm.x + (mid - 0.5) * 0.2)));
#ifdef TS_HIGH
  float fib = tsN(vec2(d * 5.0, t * 0.6)) * 0.55 + tsN(vec2(d * 1.7, t * 0.3) + 5.0) * 0.45;
#else
  float fib = mid;
#endif
  float rub = clamp(tsStrip(uRub, buv, uRubL, uSize.zw, 1.0, 0.0).r * (0.8 + 0.6 * fib) - grit * 0.3, 0.0, 1.0);
  m *= (1.0 - 0.32 * rub) * (1.0 - 0.1 * exp(-sq((d - vMat.z) / 2.2)) * (0.6 + 0.8 * fib));
  int bin = int(clamp(floor(t / ${BIN_LEN.toFixed(1)}), 0.0, ceil(uSpan.y / ${BIN_LEN.toFixed(1)}) - 1.0));
#ifdef TS_HIGH
  for (int k = 0; k < ${BIN_CAP}; k++) {
#else
  if (dist < 70.0) for (int k = 0; k < 5; k++) {
#endif
    vec4 A = texelFetch(uBins, ivec2(k * 2, bin), 0);
    if (A.z <= 0.0) break;
    vec2 rel0 = p - A.xy;
    if (dot(rel0, rel0) > dot(A.zw, A.zw)) continue;
    vec4 B = texelFetch(uBins, ivec2(k * 2 + 1, bin), 0);
    mat2 R = mat2(B.x, B.y, -B.y, B.x);
    vec2 l = (R * (p - A.xy)) / A.zw;
    if (abs(l.x) >= 1.0 || abs(l.y) >= 1.0) continue;
    vec2 w = tsWear(B.z, l * 0.5 + 0.5, (R * gx) / A.zw * 0.5, (R * gy) / A.zw * 0.5);
    float c = w.r * B.w;
    int cell = int(B.z + 0.5);
    if (cell == 11 || cell == 12) {
      m *= mix(1.0, cell == 11 ? 0.8 : 1.15, tsPatch(l, p, mid) * B.w);
    } else if (cell == 13) m *= 1.0 + (w.g - 0.5) * 1.5 * c - 0.15 * c;
    else m *= 1.0 - (cell <= 2 || cell == 14 ? 0.5 : 0.55) * c;
  }
  float dust = (1.0 - smoothstep(0.0, 3.0, edgeD + (mid - 0.5) * 1.8)) * (1.0 - rub);
  m *= mix(vec3(1.0), vec3(1.22, 1.18, 1.12) * (1.0 + grit), dust * 0.6);
  m *= 1.0 + smoothstep(0.3, 0.7, grit) * dust * 0.5;
  m *= mix(0.88, 1.0, smoothstep(0.6, 1.0, tsStrip(uBake, buv, uBakeL, uSize.xy, 2.0, 0.0).a));
  float k = vExt.x * smoothstep(0.0, 0.5, edgeD) * (1.0 - smoothstep(120.0, 260.0, dist)) * TS_FOG;
  gl_FragColor = vec4(clamp(mix(vec3(1.0), m, k), 0.0, 1.99) * 0.5, 1.0);
}`;

export const SCAN_PROP_HEAD = HEAD + /* glsl */ `
uniform sampler2D uPropA, uPropD; uniform vec4 uPropTile;
// 2x2 atlas; v runs up.
vec4 tsProp(sampler2D m, vec2 q, float layer, vec2 gx, vec2 gy) {
  vec2 o = vec2(mod(layer, 2.0), 1.0 - floor(layer / 2.0));
  vec2 a = gx * 0.5, b = gy * 0.5;
  float lim = max(1.0, max(length(a), length(b)) / 0.02);
  return textureGrad(m, (o + clamp(fract(q), 0.003, 0.997)) * 0.5, a / lim, b / lim);
}
`;

/** Branch inserted ahead of the procedural prop patterns. */
export const SCAN_PROP = /* glsl */ `
if (pid == 20) {
  // Boost markings as worn road paint: chipped edges, rubber streaks and a low glow.
  vec2 w = vW.xz, wx = dFdx(w) / uPropTile.w, wy = dFdy(w) / uPropTile.w;
  vec4 dat = tsProp(uPropD, w / uPropTile.w, 3.0, wx, wy);
  float grit = dot(tsProp(uPropA, w / uPropTile.w, 3.0, wx, wy).rgb / uMean, vec3(0.333)) - 1.0;
  float edge = vExt.x > 0.0 ? 1.0 - abs(uv.x) / vExt.x : 1.0 - abs(uv.y) / max(vExt.y, 0.01);
  float wearN = tsN(w * 1.3) * 0.55 + tsN(w * 6.0) * 0.45;
  float streak = vExt.x > 0.0 ? 0.0 : smoothstep(0.55, 0.8, tsN(vec2(uv.x * 2.2, floor(vW.z / 20.0))));
  float k = smoothstep(0.15, 0.5, fw);
  float cov = mix(smoothstep(0.45, 0.6, wearN + grit * 0.7 + min(edge, 0.5) * 0.3 - streak * 0.25), 0.8, k);
  vec3 tint = mix(uBoost, vec3(dot(uBoost, vec3(0.3, 0.55, 0.15))), 0.35);
  alb = mix(vec3(0.075, 0.076, 0.08) * (1.0 + grit), tint * 0.26 * (1.0 + grit * 0.6), cov);
  float pulse = 0.75 + 0.25 * sin(uTime * 6.0 - (vW.x + vW.z) * 0.3);
  em = tint * cov * pulse * mix(0.16, 0.22, uNight);
  rgh = 0.62; bmp = (dat.rg * 2.0 - 1.0) * 0.6; retro = 0.3 * cov;
} else if (pid == 8) {
  // Grind rail: brushed steel with a narrow light channel and coupling sleeves.
  // The channel widens with distance so the rail can be found early.
  float reachF = smoothstep(15.0, 90.0, dist);
  float ch = tsLine(fract(uv.x * 2.0) - 0.5, mix(0.14, 0.24, reachF), 0.03 + reachF * 0.05);
  float run = 0.6 + 0.4 * sq(sq(0.5 + 0.5 * sin(uv.y * 0.9 - uTime * 9.0)));
  float sleeve = tsLine((fract(uv.y / 3.0) - 0.5) * 3.0, 0.05, fw);
  vec3 tint = mix(uTrav, vec3(dot(uTrav, vec3(0.333))) * 1.2, mix(0.4, 0.55, uNight));
#ifdef TS_LOCAL
  // Daylight routes keep a bolder channel.
  ch = tsLine(fract(uv.x * 2.0) - 0.5, mix(0.14, 0.24, reachF), 0.03 + reachF * 0.05);
  tint = mix(uTrav, vec3(dot(uTrav, vec3(0.333))) * 1.2, 0.5);
#endif
  alb = mix(mix(vec3(0.3, 0.3, 0.32) * (0.85 + 0.3 * mac.a), vec3(0.08), sleeve), tint * 0.5, ch);
  met = 0.55 * (1.0 - ch); rgh = 0.55 + (mac.a - 0.5) * 0.15;
  em = tint * ch * run * mix(0.9, 1.05, uNight) * (1.0 + 0.5 * reachF) + tint * mix(0.06, 0.13, reachF);
#ifdef TS_LOCAL
  em = tint * ch * run * 1.3 * (1.0 + 0.4 * reachF) + tint * mix(0.09, 0.17, reachF);
#endif
} else if (pid == 9) {
  // Inset pad: bolted steel plates holding narrow diffuser strips.
  float width = vExt.x > 0.0 ? max(vExt.x, 0.3) : 2.5;
  float cells = max(1.0, floor(width / 2.6 + 0.5)), cw = width / cells;
  float lx = (fract((uv.x + width) / (2.0 * cw)) - 0.5) * 2.0 * cw;
  vec2 q = uv / uPropTile.z;
  float grit = dot(tsProp(uPropA, q, 2.0, dFdx(uv) / uPropTile.z, dFdy(uv) / uPropTile.z).rgb / uMean, vec3(0.333)) - 1.0;
  vec4 dat = tsProp(uPropD, q, 2.0, dFdx(uv) / uPropTile.z, dFdy(uv) / uPropTile.z);
  float sl = (uv.y + abs(lx) * 0.7) / 2.4, sw = clamp(fwidth(sl), 0.008, 0.2), far2 = smoothstep(0.15, 0.5, fwidth(sl));
  float span = step(abs(lx), cw - 0.45);
#ifdef TS_LOCAL
  const float pw2 = 1.5, pg2 = 2.0;
#else
  const float pw2 = 1.0, pg2 = 1.0;
#endif
  float slot = tsLine(fract(sl) - 0.5, 0.11 * pw2, sw) * span;
  float on = mix(tsLine(fract(sl) - 0.5, 0.062 * pw2, sw) * span, 0.11 * pw2, far2);
  float led = mix(0.6 + 0.5 * tsLine((fract(lx * 6.0) - 0.5) / 6.0, 0.05, fw), 1.0, smoothstep(0.02, 0.06, fw));
  vec2 pl = fract(uv / vec2(1.25, 1.2));
  vec2 pd = min(pl, 1.0 - pl) * vec2(1.25, 1.2);
  float near2 = 1.0 - smoothstep(0.02, 0.08, fw);
  float gap = tsLine(min(pd.x, pd.y), 0.008, fw) * near2;
  float bolt = (1.0 - smoothstep(0.015, 0.025, length(pd - 0.07))) * near2;
  float grime = tsN(uv * vec2(2.5, 0.5));
  vec3 tint = mix(uBoost, vec3(dot(uBoost, vec3(0.3, 0.55, 0.15))), 0.35);
  vec3 plate = vec3(0.06, 0.061, 0.064) * (1.0 + grit * 1.2) * (0.75 + 0.4 * grime) * (1.0 - 0.6 * gap) + bolt * 0.08;
  alb = mix(mix(plate, vec3(0.012), slot * (1.0 - far2)), tint * 0.4, on * 0.9);
  float w2 = 0.7 + 0.35 * sq(0.5 + 0.5 * sin(uv.y * 0.8 - uTime * 7.0));
  em = tint * on * led * w2 * 0.42 * pg2 * min(vExt.y > 0.0 ? vExt.y : 1.0, 1.1) * (0.8 + 0.3 * grime);
  met = 0.1 * (1.0 - on); rgh = mix(0.75 + (dat.b - 0.48) * 0.5, 0.45, on);
  bmp = (dat.rg * 2.0 - 1.0) * 0.6 * (1.0 - on); ao *= 1.0 - 0.5 * gap;
#ifdef SR_LIT
  srPuddleMask = 0.0;
#endif
} else if (pid == 23) {
  // Anti-slip ramp plate with fine grit and light scuffing along the wheel tracks.
  vec2 gx = dFdx(uv) / uPropTile.w, gy = dFdy(uv) / uPropTile.w;
  vec4 dat = tsProp(uPropD, uv / uPropTile.w, 3.0, gx, gy);
  float grit = dot(tsProp(uPropA, uv / uPropTile.w, 3.0, gx, gy).rgb / uMean, vec3(0.333)) - 1.0;
  float lane = (fract(uv.x / 4.0 + 0.3) - 0.5) * 4.0;
  float tracks = exp(-sq((abs(lane) - 0.65) / 0.35)) * smoothstep(0.25, 0.7, tsN(vec2(uv.x * 6.0, uv.y * 0.5)));
  alb *= (1.0 + grit * 0.3) * (0.96 + 0.08 * mac.r);
  if (vExt.x > 0.5) { float chip = smoothstep(0.5, 0.7, tsN(uv * 5.0) * 0.6 + tsN(uv * 17.0) * 0.4 - grit * 0.5); alb = mix(alb, vec3(0.09, 0.09, 0.092) * (1.0 + grit), clamp(tracks * 0.6 + chip * 0.35, 0.0, 0.6)); }
  else alb *= 1.0 - 0.3 * tracks;
  rgh = 0.85 - 0.12 * tracks; bmp = (dat.rg * 2.0 - 1.0) * 0.45; ao *= mix(1.0, dat.a, 0.5);
} else if (pid == 24) {
  // Weathered hull plating: welded plates, rust blooms and runs below the seams.
  vec2 gx = dFdx(uv) / uPropTile.z, gy = dFdy(uv) / uPropTile.z;
  vec4 dat = tsProp(uPropD, uv / uPropTile.z, 2.0, gx, gy);
  float grit = dot(tsProp(uPropA, uv / uPropTile.z, 2.0, gx, gy).rgb / uMean, vec3(0.333)) - 1.0;
  vec2 cs = vec2(2.4, 1.5), cf = (0.5 - abs(fract(uv / cs) - 0.5)) * cs;
  float weld = max(tsLine(cf.x, 0.012, fw), tsLine(cf.y, 0.012, fw)) * nearF;
  float runs = smoothstep(0.5, 0.85, mac.g) * (0.4 + 0.6 * tsN(vec2(uv.x * 3.0, 2.0)));
  float rust = clamp(smoothstep(0.5, 0.8, mac.a * 0.7 + mac.r * 0.4 + grit * 0.5) * 0.7 + runs * 0.4 + (1.0 - smoothstep(0.0, 0.15, min(cf.x, cf.y))) * 0.25, 0.0, 0.85);
  alb *= (0.88 + 0.24 * tsH2(floor(uv / cs))) * (1.0 + grit * 0.6) * (1.0 - 0.4 * weld);
  alb = mix(alb, vec3(0.13, 0.065, 0.035) * (1.0 + grit), rust);
  met = 0.3 * (1.0 - rust); rgh = mix(0.6 + (dat.b - 0.48), 0.92, rust);
  bmp = (dat.rg * 2.0 - 1.0) * 0.8; ao *= dat.a;
} else if (emode == 0 && (pid == 5 || pid == 17)) {
  // Weathered timber. Grain runs along the longer side of each face.
  vec2 gx = dFdx(uv), gy = dFdy(uv);
  bool turn = pid == 17 || (vExt.w > 0.5 && vExt.w < 1.5);
  vec2 wq = turn ? uv.yx : uv, ax = (turn ? gx.yx : gx) / uGroundTile.z, ay = (turn ? gy.yx : gy) / uGroundTile.z;
  vec3 scan = tsGround(uGroundA, wq / uGroundTile.z, 2.0, ax, ay).rgb / uMean;
  vec4 dat = tsGround(uGroundD, wq / uGroundTile.z, 2.0, ax, ay);
  float age = tsN(vW.xz / 6.0 + vW.y * 0.7);
  float lum = dot(alb, vec3(0.333));
  if (pid == 5 && vExt.w > 1.5) {
    // Painted planking along a hull.
    float b = uv.y / 0.2, k = 1.0 - smoothstep(0.04, 0.12, fw);
    float lap = fract(b);
    alb *= (1.0 + (tsH(vec2(floor(b), 8.0)) - 0.5) * 0.08 * k) * mix(1.0, 0.88 + 0.16 * smoothstep(0.0, 0.5, lap), k) * (1.0 + (dot(scan, vec3(0.333)) - 1.0) * 0.3) * (0.9 + 0.2 * mac.a);
    alb *= 1.0 - 0.3 * tsLine((0.5 - abs(lap - 0.5)) * 0.2, 0.008, fw) * k;
    dat.g += (lap - 0.5) * 0.2 * k;
    rgh = 0.7 + (mac.a - 0.5) * 0.2;
  } else if (pid == 5) {
    alb = mix(alb, vec3(lum) * vec3(1.05, 1.0, 0.95), 0.15 + 0.35 * age) * scan * 1.1;
    rgh = clamp(rgh + (dat.b - 0.82), 0.4, 1.0);
  } else {
    float b = uv.x / 0.16, k = 1.0 - smoothstep(0.03, 0.1, fw);
    alb *= (1.0 + (tsH(vec2(floor(b), 4.0)) - 0.5) * 0.25 * k) * (0.85 + 0.25 * mac.g) * mix(vec3(1.0), scan, 0.6);
    alb *= 1.0 - 0.5 * tsLine((0.5 - abs(fract(b) - 0.5)) * 0.16, 0.006, fw) * k;
    alb = mix(alb, vec3(0.16, 0.1, 0.06) * scan, smoothstep(0.85, 1.0, mac2f.a * 0.6 + g1.r * 0.6) * 0.8 * nearF);
    rgh = 0.75 + (mac.a - 0.5) * 0.2;
  }
  vec2 nb = dat.rg * 2.0 - 1.0;
  bmp = (turn ? nb.yx : nb) * 1.2; ao *= dat.a;
} else if (emode == 0 && (pid == 15 || pid == 22)) {
  // Coursed masonry (15) or one dressed block per face (22).
  vec2 gx = dFdx(uv), gy = dFdy(uv);
  // Smaller blocks of mixed length in each course.
  float row = floor(uv.y / 0.26), rh = tsH2(vec2(row, 5.0));
  vec2 sz = vec2(0.45 + 0.3 * rh, 0.26);
  float ux = uv.x / sz.x + rh * 7.0, pair = floor(ux * 0.5), split = 0.65 + 0.7 * tsH2(vec2(pair, row + 13.0)), lx = ux - pair * 2.0;
  float second = step(split, lx), bw = second > 0.5 ? 2.0 - split : split;
  sz.x *= bw;
  vec2 q = vec2(pair * 2.0 + second + (lx - second * split) / bw, uv.y / sz.y);
  vec2 f = (0.5 - abs(fract(q) - 0.5)) * sz; float e = min(f.x, f.y) + (g1.a - 0.5) * 0.02;
  float k = pid == 15 ? 1.0 - smoothstep(0.05, 0.18, fw) : 0.0;
  float hp = pid == 15 ? tsH2(floor(q)) : 0.5;
  vec2 uq = uv / uGroundTile.w + hp * k;
  vec3 scan = tsGround(uGroundA, uq, 3.0, gx / uGroundTile.w, gy / uGroundTile.w).rgb / uMean;
  vec4 dat = tsGround(uGroundD, uq, 3.0, gx / uGroundTile.w, gy / uGroundTile.w);
  float mortar = (1.0 - smoothstep(0.008, 0.025 + fw, e)) * k;
  alb *= (1.0 + (hp - 0.5) * 0.7 * k) * mix(vec3(1.0), vec3(1.08, 1.0, 0.9), fract(hp * 7.0) * k) * (0.85 + 0.3 * mac.r) * scan * (1.0 + grain * 0.6 * nearF);
  alb = mix(alb, vec3(0.24, 0.235, 0.22) * scan, mortar * 0.6);
  alb = mix(alb, alb * vec3(0.75, 0.82, 0.68), smoothstep(0.6, 0.85, mac.r) * 0.4);
  if (pid == 22 && dist < 90.0) {
    float smear = tsScuff(uv, 6.0, 0.55, 0.4, 0.08, 0.5, 5.0) * smoothstep(0.2, 0.7, mac.g + 0.1);
    alb = mix(alb, vec3(0.04), smear * 0.55);
    alb *= mix(vec3(0.62, 0.6, 0.55), vec3(1.0), smoothstep(0.25, 0.75, uv.y + (mac.a - 0.5) * 0.3));
  }
  vec2 dirE = f.x < f.y ? vec2(sign(fract(q.x) - 0.5), 0.0) : vec2(0.0, sign(fract(q.y) - 0.5));
  bmp = dirE * (1.0 - smoothstep(0.0, 0.05, e)) * k + (dat.rg * 2.0 - 1.0); rgh = dat.b; ao *= dat.a;
} else if (emode == 0 && (pid == 1 || pid == 2 || pid == 4 || pid == 7 || pid == 13 || pid == 19)) {
  vec2 gx = dFdx(uv), gy = dFdy(uv);
  float layer = pid == 1 ? 0.0 : pid == 19 ? 1.0 : pid == 4 ? 3.0 : 2.0;
  float tile = pid == 1 ? uPropTile.x : pid == 19 ? uPropTile.y : pid == 4 ? uPropTile.w : uPropTile.z;
  float unit = pid == 19 ? 2.0 : 4.0;
  float ui = floor(uv.x / unit), uh = tsH2(vec2(ui, 3.0)), uh2 = tsH2(vec2(ui, 11.0));
  vec2 off = layer > 1.5 ? vec2(0.0) : vec2(uh, layer == 1.0 ? uh2 : uh2 * 0.15);
  vec2 q = uv / tile + off;
  vec3 scan = tsProp(uPropA, q, layer, gx / tile, gy / tile).rgb / uMean;
  vec4 dat = tsProp(uPropD, q, layer, gx / tile, gy / tile);
  float grit = dot(scan, vec3(0.333)) - 1.0;
  float weather = tsN(uv / vec2(23.0, 4.0) + vW.x * 0.01);
  vec2 nb = dat.rg * 2.0 - 1.0;
  float cav = dat.a;
  // One scuff decal per stretch of wall, placed by hash.
  float scuff = 0.0, scuffH = 0.0;
#ifdef TS_HIGH
  if (dist < 120.0 && layer < 1.5) {
#else
  if (dist < 60.0 && layer < 1.5) {
#endif
    for (int k = 0; k < 2; k++) {
      float fk = float(k), cl = 7.0 + fk * 4.3, ci = floor((uv.x + fk * 3.0) / cl);
      float h0 = tsH2(vec2(ci, fk + 40.0)), h1 = tsH2(vec2(ci, fk + 70.0));
      if (h0 > 0.4) continue;
      vec2 hs = pid == 19 ? vec2(1.6 + h1, 0.5) : vec2(1.0 + 1.6 * h1, 0.1 + 0.12 * fract(h0 * 9.0));
      vec2 c = vec2((ci + 0.5) * cl - fk * 3.0, pid == 19 ? 0.2 + h1 * 0.8 : 0.6 + 0.45 * fract(h1 * 7.0));
      vec2 l = (uv - c) / hs;
      l.y += l.x * (fract(h0 * 5.0) - 0.5) * 0.8;
      if (abs(l.x) < 1.0 && abs(l.y) < 1.0) { float w = tsWear(14.0, l * 0.5 + 0.5, gx / hs * 0.5, gy / hs * 0.5).r; scuff = max(scuff, w); scuffH = h1; }
    }
  }
  if (pid == 1) {
    // Precast units stay fairly clean; wear comes from the decals.
    alb *= mix(vec3(1.0), scan, 0.6) * (0.9 + 0.18 * weather) * (0.93 + 0.12 * uh);
    alb *= mix(vec3(1.0), vec3(1.03, 1.0, 0.96), uh2);
    float seg = min(uv.x - ui * unit, unit - (uv.x - ui * unit));
    float joint = tsLine(seg + grit * 0.02, 0.008, fw) * (1.0 - smoothstep(60.0, 160.0, dist));
    alb *= 1.0 - 0.4 * joint;
    // Grime runs down from the top of the wall.
    vec2 gl = vec2(fract(uv.x / unit), (uv.y - 0.3) / 1.05);
    if (gl.y > 0.0 && gl.y < 1.0) alb *= mix(vec3(1.0), vec3(0.7, 0.67, 0.62), tsWear(15.0, vec2(uh > 0.5 ? gl.x : 1.0 - gl.x, gl.y), gx / vec2(unit, 1.05), gy / vec2(unit, 1.05)).r * (0.25 + 0.5 * uh2));
    vec3 mark = scuffH > 0.96 ? vec3(0.16, 0.05, 0.04) : vec3(0.04);
    alb = mix(alb, mark, scuff * 0.7);
    alb = mix(alb * vec3(0.66, 0.63, 0.58), alb, smoothstep(0.3, 0.6 + 0.35 * weather + grit * 0.4, uv.y));
#if defined(TS_HIGH) && defined(PBR_API)
    if (dist < 50.0 && pbrCover(vW) > 0.0) {
      // Shared concrete detail and spalling.
      PbrSample ps = pbrSample(PBR_CONCRETE_BARRIER, uv + uh * 7.0, gx, gy);
      alb *= clamp(1.0 + (ps.rel - 1.0) * 0.8, 0.5, 1.6); nb += ps.normal * 0.8;
      float gv = (uv.y - 0.25) / 0.6;
      if (gv > 0.0 && gv < 1.0) { float rr = 0.8; pbrApplyDecal(pbrDecal(PBRD_BASE_GRIME, vec2(fract(uv.x / 2.0), gv), gx / vec2(2.0, 0.6), gy / vec2(2.0, 0.6)), 0.5, alb, rr); }
    }
#endif
    rgh = dat.b - scuff * 0.2 + (weather - 0.5) * 0.1; bmp = nb * 0.9; ao *= cav * (1.0 - 0.4 * joint);
  } else if (pid == 19) {
    // Paint over brushed concrete: worn through on the high points and along the racing edge.
    float edgeW = 1.0 - smoothstep(0.0, 0.7, uv.y);
    float chip = smoothstep(0.8, 1.0, tsN(uv * vec2(3.0, 8.0)) * 0.55 + grit * 0.6 + edgeW * 0.15 + (1.0 - cav) * 0.8);
    vec3 paint = mix(alb, vec3(dot(alb, vec3(0.333))), 0.15) * (0.8 + 0.15 * uh) * (1.0 + grit * 0.5);
    alb = mix(paint, vec3(0.2, 0.19, 0.17) * scan, chip * 0.8);
    alb = mix(alb, vec3(0.025), scuff * 0.6);
    float joint = tsLine(min(uv.x - ui * unit, unit - (uv.x - ui * unit)), 0.008, fw);
    alb *= 1.0 - 0.5 * joint * nearF;
    rgh = mix(dat.b - 0.12, 0.9, chip); bmp = nb; ao *= cav; retro = 0.2;
  } else if (pid == 13) {
    float chip = smoothstep(0.62, 0.9, mac.a * 0.6 + grit * 1.2 + 0.2 + (tsN(uv * 1.3) - 0.5) * 0.4);
    alb = mix(alb * (1.0 + grit * 0.4), vec3(0.1), chip * 0.6 * nearF);
    alb *= 1.0 - 0.4 * (dist < 100.0 ? tsScuff(uv, 11.0, 0.4, 0.8, 0.25, 0.5, 13.0) : 0.0) * hor.g * 1.4;
    rgh = clamp(max(rgh, 0.6) + (mac.r - 0.5) * 0.2 + (dat.b - 0.48) * 0.6, 0.4, 1.0);
    retro = 0.2; bmp = nb * 0.5;
  } else if (pid == 4) {
    alb = alb * scan * (0.8 + 0.6 * mac.a) + vec3(0.01, 0.009, 0.008) * mac.r;
    rgh = dat.b; bmp = nb; ao *= cav;
  } else {
    alb *= mix(vec3(1.0), scan, 0.8) * (0.9 + 0.2 * weather);
    rgh = clamp(max(rgh, 0.45) + (dat.b - 0.48) * 1.3 + (weather - 0.5) * 0.15, 0.3, 0.95);
    bmp = nb * 0.8; ao *= cav;
    if (pid == 7) {
      float rib = abs(fract(uv.y / 0.5) - 0.5), k = 1.0 - smoothstep(0.06, 0.2, fw);
      alb *= mix(1.0, 0.7 + 0.5 * smoothstep(0.3, 0.45, rib), k); bmp.y += (rib - 0.25) * 0.8 * k;
    }
  }
} else
`;

/** Less even fill on hero props at night. */
export const SCAN_PROP_AFTER = /* glsl */ `
fillK = 0.7;
if (emode == 0 && (pid == 0 || pid == 3 || pid == 6)) rgh = clamp(max(rgh, 0.6) + (mac.a - 0.5) * 0.2, 0.4, 1.0);
#ifndef TS_LOCAL
// Pale barriers stay below the lit road at night.
if (emode == 0 && (pid == 1 || pid == 3 || pid == 13 || pid == 19)) { alb *= 1.0 - 0.45 * uNight; fillK = 0.4; }
#endif
`;
