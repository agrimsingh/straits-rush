// Extended kit material: fine-jointed granolithic ashlar, fluting, the gold veil, windows with rooms behind and interiors.
import { extendUber, surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { ORIGIN, ROT } from './plan';

const f = (v: number) => v.toFixed(4);
export const SK = { plain: 1, ashlar: 2, flute: 3, fluteFar: 4, reed: 5, cross: 6, lattice: 7, veil: 8, copper: 9, boards: 10, coffer: 11, glass: 20, room: 30 } as const;

const PARS = /* glsl */`
flat varying vec2 ngK;
float ngCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = hi - lo;
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float ngIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
float ngBox(vec2 p, vec2 lo, vec2 hi, float w) { return ngIn(p.x, lo.x, hi.x, w) * ngIn(p.y, lo.y, hi.y, w); }
float ngFbm(vec2 p) { return lmN(p) * 0.55 + lmN(p * 2.13 + 5.3) * 0.3 + lmN(p * 4.7 + 1.7) * 0.15; }
`;

const CODE = /* glsl */`
int mode = int(lmU0.x + 0.5);
if (mode > 0) {
vec3 Wd = vLmWorld - vec3(${ORIGIN.map(f).join(', ')});
const float C = ${f(Math.cos(ROT))}, S = ${f(Math.sin(ROT))};
vec3 P = vec3(Wd.x * C - Wd.z * S, Wd.y, Wd.x * S + Wd.z * C);
vec3 N0 = lmWorldN;
vec2 T2 = normalize(vec2(N0.z, -N0.x) + vec2(1e-5, 0.0));
vec3 Tw = vec3(T2.x, 0.0, T2.y), Bw = cross(N0, Tw);
vec3 Tv = mat3(viewMatrix) * Tw, Bv = mat3(viewMatrix) * Bw;
bool wall = abs(N0.y) < 0.7;
float px = max(max(length(dFdx(vLmWorld)), length(dFdy(vLmWorld))) * 0.7, 1e-3);
vec2 fw = max(fwidth(vLmUv), vec2(1e-4));
float night = uLmNight * uLmGlow;
vec2 q = wall ? vec2(dot(P.xz, vec2(T2.x * C - T2.y * S, T2.x * S + T2.y * C)), P.y) : P.xz;

if (mode < 20) {
  float k = 1.0, cav = 1.0, rough = t0.x;
  vec3 hue = vec3(1.0);
  vec2 bump = vec2(0.0);
  float near = 1.0 - smoothstep(0.03, 0.14, px);
  float mid = ngFbm(q * vec2(0.7, 0.6) + 3.0);
  k *= 1.0 + (mid - 0.5) * 0.12 * lmU0.y;
  if (mode == 2 && wall) {
    vec2 cs = lmU1.xy;
    float cy = P.y / cs.y, row = floor(cy);
    float cx = q.x / cs.x + mod(row, 2.0) * 0.5 + (lmH(vec2(row, 2.0)) - 0.5) * 0.2;
    vec2 id = vec2(floor(cx), row), fr = vec2(fract(cx), fract(cy));
    float r1 = lmH(id + 7.0), r2 = lmH(id + 19.0);
    float aa = 1.0 - smoothstep(0.15, 0.7, px / cs.y);
    float jw = lmU1.z;
    float j = max(ngCov(cy, -jw / cs.y, jw / cs.y, px / cs.y), ngCov(cx, -0.007 / cs.x, 0.007 / cs.x, px / cs.x) * 0.8);
    k *= (1.0 + (r1 - 0.5) * 0.12 * aa) * (1.0 - j * lmU1.w);
    hue = mix(vec3(1.0), mix(vec3(0.98, 1.0, 1.02), vec3(1.03, 1.0, 0.97), r2), aa);
    cav *= 1.0 - j * 0.35;
    rough += (r2 - 0.5) * 0.12;
    vec2 e = (fr - step(0.5, fr)) * cs;
    bump -= sign(e) * (1.0 - smoothstep(0.0, 0.03 + px, abs(e))) * near * 0.3;
  } else if (mode == 3 || mode == 4) {
    float cy = P.y / 1.3;
    float j = ngCov(cy, -0.005, 0.005, px / 1.3);
    k *= (1.0 - 0.2 * j) * (0.97 + 0.06 * lmH(vec2(floor(cy), floor(P.x / 2.0))));
    float c = vLmUv.x / 0.2, aa = 1.0 - smoothstep(0.05, 0.2, px);
    float fl = cos(c * 6.2831) * aa;
    if (mode == 3) { float g = 0.5 - 0.5 * cos(c * 6.2831); k *= 1.0 - 0.1 * g * aa; cav *= 1.0 - 0.3 * g * aa; }
    else { k *= 0.92 + 0.1 * fl; cav *= 1.0 + 0.3 * fl; bump.x = -0.6 * sin(c * 6.2831) * aa; }
  } else if (mode == 5) {
    float c = q.x / lmU1.x, aa = 1.0 - smoothstep(0.03, 0.12, px);
    float g = ngCov(c, 0.0, 0.35, px / lmU1.x);
    k *= 1.0 - 0.35 * g; cav *= 1.0 - 0.5 * g;
    bump.x = (fract(c) - 0.6) * 1.2 * aa;
  } else if (mode == 6 || mode == 7) {
    vec2 sz = lmU1.xy, m = fract(vLmUv / sz) * sz, c = m - sz * 0.5, hs = sz * 0.5 - (mode == 6 ? 0.07 : 0.02);
    float w = max(fw.x, fw.y), inner = ngBox(c, -hs, hs, w);
    vec2 dn = normalize(vec2(hs.y, hs.x));
    float d1 = dot(c, dn), d2 = dot(c, vec2(dn.x, -dn.y)), bw = min(hs.x, hs.y) * 0.24;
    float hole = inner * (1.0 - max(ngIn(d1, -bw, bw, w), ngIn(d2, -bw, bw, w)));
    k *= 1.0 - 0.5 * hole; cav *= 1.0 - 0.6 * hole;
    bump += (abs(d1) < abs(d2) ? dn * sign(d1) : vec2(dn.x, -dn.y) * sign(d2)) * (1.0 - smoothstep(0.0, 0.03 + w, abs(min(abs(d1), abs(d2)) - bw))) * inner * near * 0.5;
  } else if (mode == 8) {
    // Staggered perforated aluminium panels in three golds.
    vec2 cs = lmU1.xy;
    float cy = vLmUv.y / cs.y, row = floor(cy), cx = vLmUv.x / cs.x + mod(row, 2.0) * 0.5;
    vec2 id = vec2(floor(cx), row);
    float r = lmH(id + 3.0), aa = 1.0 - smoothstep(0.2, 0.8, px / cs.y);
    vec3 g3 = r < 0.33 ? vec3(1.06, 1.0, 0.9) : r < 0.66 ? vec3(0.93, 0.95, 0.98) : vec3(1.0, 1.02, 1.04);
    hue = mix(vec3(1.0), g3, aa);
    float gap = max(ngCov(cy, 0.0, 0.07, fw.y / cs.y), ngCov(cx, 0.0, 0.015, fw.x / cs.x));
    k *= (1.0 + (lmH(id + 9.0) - 0.5) * 0.22 * aa) * (1.0 - 0.55 * gap);
    cav *= 1.0 - 0.6 * gap;
    rough += (r - 0.5) * 0.18;
    bump += (vec2(r, lmH(id + 5.0)) - 0.5) * 0.08 * aa;
    vec2 pc = vLmUv / 0.05;
    k *= 1.0 - 0.25 * ngCov(pc.x, 0.3, 0.7, px / 0.05) * ngCov(pc.y, 0.3, 0.7, px / 0.05);
  } else if (mode == 9) {
    // Weathered copper with vertical streaks and lapped sheets.
    vec2 d = P.xz - lmU1.xy;
    float a = atan(d.y, d.x) * 6.0;
    float st = ngFbm(vec2(a * 3.0, P.y * 0.25));
    float lap = ngCov(P.y / 1.1, 0.0, 0.03, px / 1.1);
    k *= (0.86 + 0.28 * st) * (1.0 - 0.3 * lap);
    hue = mix(vec3(0.92, 1.0, 1.02), vec3(1.05, 1.0, 0.94), ngFbm(vec2(a * 0.4, P.y * 0.3)));
  } else if (mode == 10) {
    float c = q.y / 0.15, row = floor(c), seg = floor(q.x / 2.4 + lmH(vec2(row, 1.0)) * 5.0);
    float aa = 1.0 - smoothstep(0.03, 0.12, px);
    k *= 1.0 + (lmH(vec2(seg, row)) - 0.5) * 0.3 * aa - 0.4 * ngCov(c, 0.0, 0.08, px / 0.15);
  } else if (mode == 11) {
    vec2 c = P.xz / 1.6;
    float g = ngCov(c.x, 0.14, 0.86, px / 1.6) * ngCov(c.y, 0.14, 0.86, px / 1.6);
    k *= 1.0 - 0.1 * g; cav *= 1.0 - 0.15 * g;
  }
  if (wall && mode <= 7) {
    float streak = smoothstep(0.5, 0.95, lmN(vec2(q.x * 2.2, q.y * 0.15)) * 0.7 + lmN(vec2(q.x * 7.0, q.y * 0.4)) * 0.3);
    float dirt = clamp((streak * 0.25 + exp(-max(P.y, 0.0) / 0.7) * 0.5) * lmU0.y, 0.0, 0.6);
    hue *= mix(vec3(1.0), vec3(0.7, 0.68, 0.64), dirt);
  }
  diffuseColor.rgb *= k * hue;
  roughnessFactor = clamp(roughnessFactor + rough - t0.x, 0.05, 1.0);
  normal = normalize(normal + Tv * bump.x + Bv * bump.y);
  lmOcc *= cav; lmAO *= cav;
  // Fallback wash: fittings sit low, so undersides catch more than tops.
  float dirK = 1.0 + 0.35 * max(-N0.y, 0.0) - 0.7 * max(N0.y, 0.0) - bump.y * 0.6;
  totalEmissiveRadiance *= k * cav * dirK;
#ifdef LM_SCAN_RENDER
  // Fine pieces left out of the lightmap follow the level of the baked surroundings.
  if (lmBakeOn <= 0.0) totalEmissiveRadiance *= mix(1.0, lmU0.z, uLmBakeK.x);
  else lmBakeLight *= cav * clamp(1.0 - bump.y * 0.7, 0.5, 1.5);
#endif
}

if (mode == 20) {
  // uv in metres from the corner of the opening; ngK packs size, glazing bars and room.
  float sz = floor(ngK.x + 0.5);
  vec2 size = max(vec2(mod(sz, 128.0), mod(floor(sz / 128.0), 128.0)) * 0.1, vec2(0.3));
  vec2 cnt = vec2(mod(floor(sz / 16384.0), 16.0), mod(floor(sz / 262144.0), 16.0));
  float rid = floor(ngK.y + 0.5);
  vec2 m = vLmUv;
  float w = max(fw.x, fw.y);
  vec3 V = normalize(vViewPosition);
  vec3 rv = vec3(dot(-V, Tv), dot(-V, Bv), max(dot(V, lmN0), 0.15));
  float r1 = lmH(vec2(rid, 1.7)), r2 = lmH(vec2(rid, 5.3)), r3 = lmH(vec2(rid, 9.1)), r4 = lmH(vec2(rid, 13.7));
  float bars = 0.0;
  if (cnt.x > 0.5) {
    vec2 pc = m / size * cnt, bw = min(0.035 / size * cnt, vec2(0.2));
    bars = max(ngCov(pc.x, -bw.x, bw.x, fw.x / size.x * cnt.x), ngCov(pc.y, -bw.y, bw.y, fw.y / size.y * cnt.y));
    bars = max(bars, 1.0 - ngBox(m, vec2(0.08), size - 0.08, w));
  }
  vec3 rs = vec3(max(size.x + 2.2, 4.0), max(size.y + 1.0, 3.6), 6.0);
  vec3 ro = vec3(m.x + (rs.x - size.x) * 0.5, m.y + max(rs.y - size.y - 0.4, 0.1), 0.0);
  vec3 rd = rv + 1e-4;
  vec3 tw = max((step(0.0, rd) * rs - ro) / rd, 0.0);
  float tt = min(tw.x, min(tw.y, tw.z));
  vec3 hp = ro + rd * tt;
  vec3 lamp = vec3(rs.x * (0.3 + 0.4 * r3), rs.y - 0.6, 3.5);
  float pool = 1.0 / (1.0 + dot(hp - lamp, hp - lamp) * 0.25);
  float room; vec3 rc = mix(vec3(0.95, 0.9, 0.82), vec3(0.82, 0.84, 0.86), r2);
  if (tw.y <= tt) {
    room = rd.y > 0.0 ? 0.7 + 0.8 * pool : 0.3;
    if (rd.y < 0.0) rc = vec3(0.6, 0.45, 0.32);
    else room += 2.5 * ngBox(fract(hp.xz / 2.0), vec2(0.4), vec2(0.6), w * 0.5);
  } else if (tw.z <= tt) {
    room = 0.35 + 1.3 * pool;
    float art = ngBox(hp.xy, vec2(rs.x * 0.5 - 0.7, 1.2), vec2(rs.x * 0.5 + 0.7, 2.2), w) * step(0.35, r4);
    rc = mix(rc, mix(vec3(0.45, 0.3, 0.25), vec3(0.3, 0.4, 0.45), r3), art);
    room *= 1.0 - 0.5 * step(hp.y, 0.8) * step(0.4, lmH(vec2(floor(hp.x / 1.4), rid)));
  } else room = 0.35 + 0.8 * pool - 0.03 * hp.z;
  room = mix(room, 0.75, smoothstep(0.25, 0.9, w));
  vec2 gf = clamp((m + rv.xy / rv.z * 0.1) / size, 0.0, 1.0);
  float blind = lmU0.y * step(0.6, r4) * step(1.0 - fract(r4 * 7.0) * 0.8, gf.y);
  float sheer = lmU0.y * step(0.75, fract(r3 * 5.0)) * 0.6;
  float cover = clamp(max(blind, sheer), 0.0, 1.0);
  float level = max(step(r1, lmU0.z * uLmOccupancy) * (0.4 + 0.9 * r2 * r2), lmU1.x) * lmU0.w;
  vec3 lc = mix(vec3(1.0, 0.55, 0.24), vec3(1.0, 0.72, 0.45), r3);
  float shade = 1.0 - 0.4 * smoothstep(size.y - 0.5, size.y, m.y);
  float fres = pow(1.0 - clamp(dot(lmN0, V), 0.0, 1.0), 4.0);
  float gk = 1.0 - bars;
  vec3 inner = mix(vLmColor.rgb * (0.55 + 0.6 * room), vec3(0.24, 0.23, 0.21), cover * 0.7);
  diffuseColor.rgb = mix(t2.rgb * 0.85, inner * shade, gk);
  roughnessFactor = mix(0.5, 0.07, gk);
  metalnessFactor = clamp((lmU1.y + 0.5 * fres) * (1.0 - cover * 0.6), 0.0, 1.0) * gk;
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metalnessFactor *= 0.35; roughnessFactor = max(roughnessFactor, 0.3);
#endif
  normal = lmN0;
  vec3 em = lc * level * mix(rc * room, vec3(0.45), cover) * (0.6 + 0.4 * shade) + vec3(0.008, 0.007, 0.006);
  totalEmissiveRadiance = mix(t2.rgb * vec3(1.0, 0.8, 0.6) * (lmU1.z + level * 0.08), em, gk) * max(uLmNight, lmU1.w) * uLmGlow;
  lmOcc = 0.85; lmAO = 0.85 * vLmColor.a;
#ifdef LM_SCAN_RENDER
  lmScanMask = 0.0;
#endif
#ifdef SR_LIT
  srWetMask = 0.2; srPorosity = 0.0; srSkyVis = max(vLmColor.a, 0.6);
#endif
}

if (mode == 30) {
  // Interior: vLmInfo.y is the lamp level, vLmColor.a the daylight reaching it.
  float I = vLmInfo.y * lmU0.w;
  vec3 lc = vec3(1.0, 0.72, 0.46);
  vec3 alb = vLmColor.rgb * (0.93 + 0.14 * lmN(q * 1.3));
  if (lmU0.z > 0.5) { float c = q.y / 0.16; alb *= 0.85 + 0.3 * lmH(vec2(floor(c), floor(q.x / 2.0 + lmH(vec2(floor(c), 2.0))))); }
  diffuseColor.rgb = alb;
  normal = lmN0; lmOcc = 1.0; lmAO = 1.0;
#ifdef SR_LIT
  srIndoorMix = 1.0; srWetMask = 0.0; srSkyVis = 0.0;
  float expo = 1.0 / max(srExposure, 0.7);
  srLocalIrradiance = (lc * I * 0.4 + vec3(0.85, 0.92, 1.0) * lmU0.y * vLmColor.a * vLmColor.a * 0.9) * expo * (1.0 - uLmNight);
#endif
  totalEmissiveRadiance = alb * lc * I * 0.35 * night;
#ifndef SR_LIT
  totalEmissiveRadiance += alb * lc * I * 0.12 * (1.0 - uLmNight);
#endif
}
}
`;

const uber = extendUber({
  id: 'national-gallery', pars: PARS, code: CODE, vertexPars: 'flat varying vec2 ngK;', vertexStatic: true,
  // Distant panes lie on their walls: pull them toward the eye so they never fight for depth.
  vertex: 'ngK = lmInfo.yz; if (lmInfo.y > 16383.0 && lmInfo.z < 0.0) { ngK.y = -lmInfo.z; vec3 toEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - transformed; float dist = length(toEye); transformed += toEye / max(dist, 1e-3) * min(dist * 0.002, 2.5); }',
});

/** Every opaque surface shares the one extended material. */
export const S = (spec: SurfaceSpec): Surface => surface((spec.opacity ?? 1) < 1 || spec.doubleSided ? spec : { ...spec, uber });

export const skin = (mode: number, weather = 1, extra: number[] = [], unbaked = 0.4): number[] => [mode, weather, unbaked, 0, ...extra];

/** Window glass over a traced room. */
export const windowGlass = (o: { share: number; gain: number; blinds?: number; floor?: number; reflect?: number; frame?: number; spill?: number; day?: number; color?: number }) => S({
  color: o.color ?? 0x3a4044, color2: o.frame ?? 0xd2d0c8, wet: 0, variation: 0,
  bake: { density: 0, emit: { color: 0xffb878, intensity: o.gain * Math.max(o.share * 0.5, o.floor ?? 0) * 0.8 } },
  params: [SK.glass, o.blinds ?? 1, o.share, o.gain, o.floor ?? 0, o.reflect ?? 0.3, o.spill ?? 0.12, o.day ?? 0],
});
export const packPane = (w: number, h: number, nx: number, ny: number) =>
  Math.min(127, Math.round(w * 10)) + 128 * Math.min(127, Math.round(h * 10)) + 16384 * Math.min(15, nx) + 262144 * Math.min(15, ny);

export const inside = (color: number, o: { day?: number; gain?: number; boards?: boolean; rough?: number } = {}) => S({
  color, roughness: o.rough ?? 0.7, wet: 0, variation: 0, bake: false, params: [SK.room, o.day ?? 0.5, o.boards ? 1 : 0, o.gain ?? 1],
});
