import { DECAL_NAMES, decalDefs, glslName, layerDefs, SCAN_NAMES, scanDefs } from './catalog';
import { SCAN_LAYERS } from './table';

const f = (v: number) => { const s = (+v.toFixed(5)).toString(); return /[.e]/.test(s) ? s : s + '.0'; };
const v4 = (...v: number[]) => `vec4(${v.map(f).join(',')})`;
const arr = (name: string, rows: string[]) => `const vec4 ${name}[${rows.length}] = vec4[${rows.length}](${rows.join(',')});`;

const table = scanDefs.flatMap((d) => {
  const b = layerDefs[d.layer]!;
  return [
    v4(1 / b.albedo[0], 1 / b.albedo[1], 1 / b.albedo[2], d.layer + d.mode * 64),
    v4(...d.albedo, 1 / d.metres),
    v4(d.rough, b.rough, d.cavity[0], d.cavity[1]),
    v4(d.lattice[0], d.lattice[1], d.lattice[2], Math.round(d.metal * 20) + Math.round(d.macro * 10) * 32),
  ];
});
const dtable = decalDefs.flatMap((d) => [v4(...d.dark, d.rough), v4(...d.light, d.multiply ? -d.opacity : d.opacity)]);

/**
 * Sampling chunk for the shared scans. Bind `pbrUniforms` alongside it. All lookups take explicit
 * derivatives, so they are safe inside branches. Guard with `#ifdef PBR_API` where the chunk is optional.
 * `#define PBR_ONE_SAMPLER` before the chunk binds only pbrData: grey detail derived from relief, no decals.
 */
export const pbrGlsl = /* glsl */ `
#ifndef PBR_API
#define PBR_API
#ifndef PBR_ONE_SAMPLER
uniform highp sampler2DArray pbrAlbedo;
#endif
uniform highp sampler2DArray pbrData;
uniform vec4 pbrBox;   // min xz, max xz
uniform vec4 pbrState; // x ready 0..1, y fade metres, z quality 0..3, w proof strength
${SCAN_NAMES.map((n, i) => `#define PBR_${glslName(n)} ${i}`).join('\n')}
${DECAL_NAMES.map((n, i) => `#define PBRD_${glslName(n)} ${i}`).join('\n')}
${arr('PBR_T', table)}
${arr('PBR_D', dtable)}

struct PbrSample {
  vec3 albedo;   // linear, calibrated
  vec3 rel;      // albedo / mean: multiply onto a host colour to keep its mean
  vec2 normal;   // tangent-space tilt, +x along u, +y along v
  float rough;
  float dRough;  // rough - mean
  float metal;
  float ao;
  float height;  // 0 low .. 1 high
};
struct PbrDecal { vec3 color; float alpha; float rough; float height; float multiply; };

float pbrHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 pbrHash3(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
float pbrNoise(vec2 p) {
  vec2 i = floor(p), t = fract(p); t = t * t * (3.0 - 2.0 * t);
  return mix(mix(pbrHash(i), pbrHash(i + vec2(1, 0)), t.x), mix(pbrHash(i + vec2(0, 1)), pbrHash(i + 1.0), t.x), t.y);
}
float pbrReady() { return pbrState.x; }
/** 0..1 inside the configured region. */
float pbrCover(vec3 w) {
  vec2 e = min(w.xz - pbrBox.xy, pbrBox.zw - w.xz);
  return pbrState.x * clamp(min(e.x, e.y) / max(pbrState.y, 0.01), 0.0, 1.0);
}
/** Tileable masks around 0.5: r broad, g vertical streaks, b medium, a second broad. uv in tiles. */
vec4 pbrMacro(vec2 uv, vec2 dx, vec2 dy) { return textureGrad(pbrData, vec3(uv, ${SCAN_LAYERS}.0), dx, dy); }

struct PbrRaw { vec3 a; vec4 d; };
PbrRaw pbrTap(float l, vec2 uv, vec2 dx, vec2 dy, bool full) {
  PbrRaw r;
  #ifdef PBR_ONE_SAMPLER
  r.d = textureGrad(pbrData, vec3(uv, l), dx, dy);
  r.a = vec3(max(0.2, 1.0 + (r.d.w - 0.5) * 0.8)); // relative albedo from relief
  #else
  r.a = textureGrad(pbrAlbedo, vec3(uv, l), dx, dy).rgb;
  r.d = full ? textureGrad(pbrData, vec3(uv, l), dx, dy) : vec4(-1.0);
  #endif
  return r;
}
PbrRaw pbrTapK(float l, float k, bool rot, vec2 uv, vec2 dx, vec2 dy, bool full) {
  vec3 h = pbrHash3(vec2(mod(k, 251.0) + 3.0, l + 17.0));
  float i = rot ? floor(h.z * 3.999) : 0.0;
  vec2 c = i < 0.5 ? vec2(1, 0) : i < 1.5 ? vec2(0, 1) : i < 2.5 ? vec2(-1, 0) : vec2(0, -1);
  mat2 R = mat2(c.x, c.y, -c.y, c.x);
  PbrRaw r = pbrTap(l, R * uv + h.xy * 7.31, R * dx, R * dy, full);
  if (full) r.d.xy = (transpose(R) * (r.d.xy * 2.0 - 1.0)) * 0.5 + 0.5;
  return r;
}
PbrRaw pbrMix(PbrRaw x, PbrRaw y, float t) { PbrRaw r; r.a = mix(x.a, y.a, t); r.d = mix(x.d, y.d, t); return r; }

PbrRaw pbrScatterTiles(float l, bool rot, vec2 uv, vec2 dx, vec2 dy, bool full) {
  float k = pbrNoise(mat2(0.83, 0.55, -0.55, 0.83) * uv * 1.1 + l) * 6.0;
  float i = floor(k), t = fract(k);
  if (t < 0.4) return pbrTapK(l, i, rot, uv, dx, dy, full);
  if (t > 0.6) return pbrTapK(l, i + 1.0, rot, uv, dx, dy, full);
  PbrRaw x = pbrTapK(l, i, rot, uv, dx, dy, full), y = pbrTapK(l, i + 1.0, rot, uv, dx, dy, full);
  t = (t - 0.4) * 5.0;
  if (full) t = clamp(t + (y.d.a - x.d.a) * (1.0 - abs(2.0 * t - 1.0)), 0.0, 1.0);
  return pbrMix(x, y, t);
}
// Each brick, slab or board is re-dealt from elsewhere in the tile, so joints stay on their lattice.
PbrRaw pbrLaid(float l, vec3 L, bool flipV, vec2 uv, vec2 dx, vec2 dy, bool full) {
  vec2 dim = L.xy;
  float foot = max(length(dx * dim), length(dy * dim));
  if (foot > 0.6 || dim.x * dim.y < 1.5) return pbrTap(l, uv, dx, dy, full);
  vec2 g = uv * dim;
  float row = floor(g.y);
  float u = g.x - fract(row * L.z), col = floor(u);
  vec3 h = pbrHash3(mod(vec2(col, row), 499.0) + 0.5);
  vec2 src = floor(h.xy * dim * 0.999);
  vec2 fl = vec2(h.z < 0.5 && dim.x > 1.5 ? -1.0 : 1.0, flipV && fract(h.z * 7.0) < 0.5 ? -1.0 : 1.0);
  vec2 c = vec2(u - col, g.y - row);
  c = mix(c, 1.0 - c, step(fl, vec2(0.0)));
  PbrRaw r = pbrTap(l, (src + c + vec2(fract(src.y * L.z), 0.0)) / dim, dx * fl, dy * fl, full);
  if (full) r.d.xy = ((r.d.xy * 2.0 - 1.0) * fl) * 0.5 + 0.5;
  float amt = (1.0 - smoothstep(0.25, 0.6, foot)) * (flipV ? 0.05 : 0.03);
  r.a *= 1.0 + (fract(h.z * 13.7 + h.x) - 0.5) * 2.0 * amt;
  if (foot > 0.3) r = pbrMix(r, pbrTap(l, uv, dx, dy, full), (foot - 0.3) / 0.3);
  return r;
}

/** m, dx, dy in metres. detail 0..1 fades the lookup to the mean; below 0.01 no taps are taken. */
PbrSample pbrSampleLod(int id, vec2 m, vec2 dx, vec2 dy, float detail) {
  vec4 t0 = PBR_T[id * 4], t1 = PBR_T[id * 4 + 1], t2 = PBR_T[id * 4 + 2], t3 = PBR_T[id * 4 + 3];
  #ifdef PBR_ONE_SAMPLER
  t0.rgb = vec3(1.0);
  #endif
  PbrSample s;
  s.albedo = t1.rgb; s.rel = vec3(1.0); s.normal = vec2(0.0); s.rough = t2.x; s.dRough = 0.0;
  s.metal = mod(t3.w, 32.0) / 20.0; s.ao = 1.0; s.height = 0.5;
  detail *= pbrState.x;
  if (detail < 0.01) return s;
  float mode = floor(t0.w / 64.0), l = t0.w - mode * 64.0;
  vec2 uv = m * t1.w, gx = dx * t1.w, gy = dy * t1.w;
  float foot = max(length(gx), length(gy));
  bool full = detail > 0.25;
  PbrRaw r;
  if (pbrState.z < 0.5 || foot > 0.2) r = pbrTap(l, uv, gx, gy, full);
  else if (mode > 1.5) r = pbrLaid(l, t3.xyz, mode < 2.5, uv, gx, gy, full);
  else r = pbrScatterTiles(l, mode < 0.5, uv, gx, gy, full);
  s.rel = mix(vec3(1.0), r.a * t0.rgb, detail);
  s.albedo = min(t1.rgb * s.rel, vec3(1.0));
  if (full) {
    float k = smoothstep(0.25, 0.6, detail);
    s.normal = (r.d.xy * 2.0 - 1.0) * k;
    s.dRough = (r.d.z - t2.y) * k * clamp(t2.x / max(t2.y, 0.05), 0.3, 1.5);
    s.rough = clamp(t2.x + s.dRough, 0.04, 1.0);
    s.height = mix(0.5, r.d.w, k);
    s.ao = clamp(1.0 - t2.w * max(t2.z - r.d.w, 0.0) * k, 0.2, 1.0);
  }
  return s;
}
/** Sample scan \`id\` at m metres with derivatives dx, dy (also metres). */
PbrSample pbrSample(int id, vec2 m, vec2 dx, vec2 dy) {
  float fp = sqrt(length(dx) * length(dy));
  return pbrSampleLod(id, m, dx, dy, 1.0 - smoothstep(0.08, 0.25, fp));
}
/**
 * Fill one cell of a host's own layout with the interior of a scanned unit. local is 0..1 inside the
 * cell, size the cell in metres, seed any per-cell value. Continuous scans are offset per cell.
 */
PbrSample pbrSampleCell(int id, vec2 local, vec2 size, vec2 seed, vec2 dx, vec2 dy) {
  vec4 t0 = PBR_T[id * 4], t1 = PBR_T[id * 4 + 1], t2 = PBR_T[id * 4 + 2], t3 = PBR_T[id * 4 + 3];
  #ifdef PBR_ONE_SAMPLER
  t0.rgb = vec3(1.0);
  #endif
  float fp = sqrt(length(dx) * length(dy));
  float detail = (1.0 - smoothstep(0.08, 0.25, fp)) * pbrState.x;
  PbrSample s = pbrSampleLod(id, vec2(0.0), dx, dy, 0.0);
  if (detail < 0.01) return s;
  float mode = floor(t0.w / 64.0), l = t0.w - mode * 64.0;
  vec3 h = pbrHash3(mod(seed, 499.0) + 11.5);
  vec2 uv, gx = dx * t1.w, gy = dy * t1.w;
  if (mode > 1.5) {
    vec2 dim = t3.xy, src = floor(h.xy * dim * 0.999);
    vec2 span = min(size * t1.w * dim, vec2(0.84));
    vec2 k = span / (dim * size);
    gx = dx * k; gy = dy * k;
    vec2 c = 0.08 + (0.84 - span) * fract(h.yz * 5.7) + clamp(local, 0.0, 1.0) * span;
    uv = (src + c + vec2(fract(src.y * t3.z), 0.0)) / dim;
  } else uv = local * size * t1.w + h.xy * 3.1;
  PbrRaw r = pbrTap(l, uv, gx, gy, true);
  s.rel = mix(vec3(1.0), r.a * t0.rgb, detail);
  s.albedo = min(t1.rgb * s.rel, vec3(1.0));
  s.normal = (r.d.xy * 2.0 - 1.0) * detail;
  s.dRough = (r.d.z - t2.y) * detail;
  s.rough = clamp(t2.x + s.dRough, 0.04, 1.0);
  s.height = mix(0.5, r.d.w, detail);
  return s;
}
float pbrMacroAmount(int id) { return floor(PBR_T[id * 4 + 3].w / 32.0) / 10.0; }

/** Broad variation that still reads hundreds of metres away. One tap; mean 1. */
float pbrBroad(vec2 m, vec2 dx, vec2 dy) {
  const mat2 R = mat2(0.8, 0.6, -0.6, 0.8) / 97.0;
  vec4 a = pbrMacro(R * m, R * dx, R * dy);
  return 1.0 + ((a.r - 0.5) * 0.45 + (a.b - 0.5) * 0.3) * pbrState.x;
}

/**
 * Put a sample on a host surface. keep = 1 preserves the host's mean colour, roughness and metalness;
 * keep = 0 uses the scan's own. strength scales detail (1 = as scanned).
 */
void pbrApply(PbrSample s, float strength, float keep, inout vec3 alb, inout float rough, inout float metal) {
  vec3 rel = max(1.0 + (s.rel - 1.0) * strength, vec3(0.05));
  vec3 own = s.albedo / max(s.rel, vec3(0.02));
  alb = mix(own, alb, keep) * rel;
  float base = mix(s.rough - s.dRough, rough, keep);
  rough = clamp(base + s.dRough * strength, 0.04, 1.0);
  metal = mix(s.metal, metal, keep);
}

/** Bend normal n by a tangent tilt. dp and du are screen derivatives of position and uv in the same space as n. */
vec3 pbrPerturb(vec3 n, vec3 dp1, vec3 dp2, vec2 du1, vec2 du2, vec2 b) {
  vec3 p2 = cross(dp2, n), p1 = cross(n, dp1);
  vec3 T = p2 * du1.x + p1 * du2.x, B = p2 * du1.y + p1 * du2.y;
  float det = max(dot(T, T), dot(B, B));
  return det > 0.0 ? normalize(n + (T * b.x + B * b.y) * inversesqrt(det)) : n;
}

/** World-aligned frame for meshes without uvs: T right, B up, m metres. */
vec2 pbrFrame(vec3 w, vec3 n, out vec3 T, out vec3 B) {
  vec3 a = abs(n);
  if (a.y > 0.7) { T = vec3(1, 0, 0); B = vec3(0, 0, -sign(n.y)); }
  else { T = dot(n.xz, n.xz) > 1e-6 ? normalize(vec3(n.z, 0.0, -n.x)) : vec3(1, 0, 0); B = dot(n, n) > 0.25 ? cross(n, T) : vec3(0, 1, 0); }
  return vec2(dot(w, T), dot(w, B));
}

/** Decal \`id\` at uv in 0..1 (v up). */
PbrDecal pbrDecal(int id, vec2 uv, vec2 dx, vec2 dy) {
  vec4 d0 = PBR_D[id * 2], d1 = PBR_D[id * 2 + 1];
  PbrDecal o;
  o.rough = d0.w; o.multiply = d1.w < 0.0 ? 1.0 : 0.0;
  o.color = mix(d0.rgb, d1.rgb, 0.5); o.alpha = 0.0; o.height = 0.5;
  #ifndef PBR_ONE_SAMPLER
  if (pbrState.x <= 0.0 || any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return o;
  int c = id - (id / 4) * 4;
  vec2 cell = vec2(float(c - (c / 2) * 2), float(c / 2));
  vec2 g1 = clamp(dx * 0.5, -0.03, 0.03), g2 = clamp(dy * 0.5, -0.03, 0.03);
  vec3 t = textureGrad(pbrAlbedo, vec3((cell + clamp(uv, 0.01, 0.99)) * 0.5, float(${SCAN_LAYERS} + id / 4)), g1, g2).rgb;
  t = pow(max(t, vec3(0.0)), vec3(1.0 / 2.2)); // stored in the sRGB array
  o.color = mix(d0.rgb, d1.rgb, t.g);
  o.alpha = t.r * abs(d1.w) * pbrState.x;
  o.height = t.b;
  #endif
  return o;
}
/** Composite a decal. \`amount\` multiplies its authored opacity. */
void pbrApplyDecal(PbrDecal d, float amount, inout vec3 alb, inout float rough) {
  float a = clamp(d.alpha * amount, 0.0, 1.0);
  vec3 c = d.multiply > 0.5 ? alb * clamp(d.color * 9.0, 0.2, 1.0) : d.color;
  alb = mix(alb, c, a);
  rough = mix(rough, d.rough, a * 0.8);
}
/**
 * Scatter at most one decal per cell of a metre grid. Returns uv for pbrDecal (outside 0..1 when empty)
 * and a per-cell random in rnd. No taps.
 */
vec2 pbrScatter(vec2 m, vec2 cell, vec2 size, float chance, float seed, out vec3 rnd) {
  vec2 c = floor(m / cell);
  rnd = pbrHash3(mod(c, 487.0) + seed);
  if (rnd.x > chance) return vec2(-1.0);
  vec2 sz = min(size * (0.7 + 0.6 * rnd.y), cell);
  vec2 o = (cell - sz) * fract(rnd.yz * 7.13);
  vec2 uv = (m - c * cell - o) / sz;
  if (rnd.z > 0.5) uv.x = 1.0 - uv.x;
  return uv;
}
/**
 * Steady the specular response of dry ground after dark, where point lights turn fine relief into sparkle
 * and broad roughness swings into blotches. mean is the surface's average roughness, lo the lowest allowed,
 * fp metres per pixel, k 0..1 (usually night). Apply before wetness so rain still shows.
 */
void pbrCalm(float mean, float lo, float fp, float k, inout float rough, inout vec2 tilt) {
  k = clamp(k, 0.0, 1.0);
  float far = smoothstep(0.004, 0.04, fp);
  float r = max(mean, lo) + clamp(rough - mean, -0.3, 0.3) * mix(0.35, 0.15, far) + 0.06 * far;
  rough = mix(rough, clamp(r, lo, 1.0), k);
  tilt *= mix(1.0, mix(0.5, 0.2, far), k);
}
/** Grime and rain streaks for walls, 0..1. above = metres above the wall foot (or < 0 if unknown). One tap. */
float pbrWear(vec2 m, vec2 dx, vec2 dy, float above) {
  const vec2 S = vec2(1.0 / 9.0, 1.0 / 14.0);
  vec4 a = pbrMacro(m * S, dx * S, dy * S);
  float streak = smoothstep(0.55, 0.85, a.g) * smoothstep(0.35, 0.65, a.r);
  float foot = above < 0.0 ? 0.0 : 1.0 - smoothstep(0.0, 0.5 + a.b, above);
  return clamp(streak * 0.6 + foot * 0.8 + smoothstep(0.65, 0.9, a.a) * 0.3, 0.0, 1.0) * pbrState.x;
}
#endif
`;
