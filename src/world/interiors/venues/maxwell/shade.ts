import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared';
import { pbrGlsl } from '../../../../render/materials/pbr/glsl';
import { pbrUniforms } from '../../../../render/materials/pbr/store';
import { wearGlsl, wearUniforms } from '../../../../render/materials/wear';
import { AISLES, frameZ, GAP0, GAP1, PITCH, Z0, Z1, type Stall } from './layout';
import { LM } from './lightmap';
import { LAMP_ROWS, LAMP_STEP, LAMP_Y, RUNS } from './plan';

/** Maxwell-only surface patterns. */
export const MP = { floor: 16, food: 17, lantern: 18, crate: 19, pave: 20, card: 21, cane: 22, gusset: 23, broth: 11, noodle: 12, grain: 13, gloss: 24, cloth: 25, top: 26, iron: 27, bag: 28, sky: 29, slat: 30, photo: 31 } as const;
/** Lighting zone carried in the fourth light channel. `stow` is hall stock that leaves when its stall shuts. */
export const ZONE = { hall: 0, stow: 0.2, shutter: 0.4, fan: 0.6, lit: 0.8, stall: 1 } as const;

const f = (n: number) => n.toFixed(3);
const v = (a: number[]) => `vec${a.length}(${a.map(f).join(',')})`;
const pick = <T>(fn: (a: (typeof AISLES)[0], i: number) => T, out: (t: T) => string) =>
  AISLES.map((a, i) => `${i === AISLES.length - 1 ? '' : `if (x > ${f(AISLES[i + 1].x1 + 0.3)}) `}return ${out(fn(a, i))};`).join('\n  ');
const rows = [0, 1, 2, 3, 4].map((r) => ({ x: RUNS[r * 2][0], s: RUNS[r * 2][1], z0: RUNS[r * 2][2], z1: RUNS[r * 2 + 1][3] }));

/** Slot of a stall in the table of trading stalls: 5 rows of 24. */
export const slotOf = (s: Stall) => s.row * 24 + Math.floor((s.z < GAP0 ? GAP0 - s.z : s.z - GAP1) / PITCH) + (s.z > GAP0 ? 12 : 0);
const HOURS = /* glsl */ `
uniform vec4 uOpen[30];
// 1 while the stall at this front and z is trading.
float openAt(float front, float z) {
  int row = ${rows.map((r, i) => `abs(front - ${f(r.x)}) < 0.5 ? ${i} : `).join('')}0;
  float cz = z < ${f(GAP0)} ? ${f(GAP0)} - z : z - ${f(GAP1)};
  int i = row * 24 + clamp(int(floor(cz / ${f(PITCH)})), 0, 11) + (z > ${f(GAP0)} ? 12 : 0);
  return uOpen[i / 4][i % 4];
}
`;

const PARS = /* glsl */ `
varying vec4 vSurf; varying vec4 vLight; varying vec2 vTx; varying vec3 vLp; varying vec3 vLn;
uniform sampler2D uMap;
uniform vec4 uK; // x lamp gain, y daylight gain, z reflection gain, w emissive gain
uniform vec4 uG; // x contrast, y saturation, z warmth, w stall gain
uniform vec4 uE; // x overall gain on interior light, y side daylight gain, z share of stalls trading, w sign gain
${HOURS}
float mH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float mN(vec2 p) { vec2 i = floor(p), c = fract(p); c = c * c * (3.0 - 2.0 * c);
  return mix(mix(mH(i), mH(i + vec2(1, 0)), c.x), mix(mH(i + vec2(0, 1)), mH(i + vec2(1, 1)), c.x), c.y); }
float mF(vec2 p) { return mN(p) * 0.5 + mN(p * 2.07 + 7.1) * 0.3 + mN(p * 4.3 + 3.3) * 0.2; }
float lum(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }
vec4 mMap(vec2 p) { return textureLod(uMap, (p - ${v([LM.x0, LM.z0])}) / ${v([LM.w, LM.h])}, 0.0); }
// aisle: x0, x1, table line A, table line B
vec4 aisleAt(float x) {
  ${pick((a) => [a.x0, a.x1, ...a.lines], v)}
}
vec4 aisleB(float x) { // downlight rows, table radius, table step
  ${pick((a, i) => [...LAMP_ROWS[i], a.r, a.step], v)}
}
// Stall row containing p: front x, facing, and 1 when p lies along a run.
vec3 rowAt(vec3 p) {
  ${rows.map((r) => `{ float d = (${f(r.x)} - p.x) * ${f(r.s)}; if (d > -0.6 && d < 3.05) return vec3(${f(r.x)}, ${f(r.s)}, step(${f(r.z0)}, p.z) * step(p.z, ${f(r.z1)})); }`).join('\n  ')}
  return vec3(0.0, 1.0, 0.0);
}
// Distance from the nearest stall front in this aisle, and the direction toward it.
vec2 frontAt(float x, vec4 A) {
  float a = x - A.x, b = A.y - x;
  return (A.x > -15.0 && a < b) ? vec2(a, -1.0) : vec2(b, 1.0);
}
#if !defined(MW_SIGN) && !defined(MW_FAR)
vec4 mMac(vec2 m, vec2 dx, vec2 dy, float k) {
  if (pbrState.x < 0.5) return vec4(mF(m * k * 6.0), mN(m * k * vec2(20.0, 3.0)), mN(m * k * 14.0 + 3.0), mN(m * k * 5.0 + 9.0));
  return pbrMacro(m * k, dx * k, dy * k);
}
#endif
`;

const SURF = /* glsl */ `
int pat = int(vSurf.w * 31.875 + 0.5);
float R = vSurf.x, M = vSurf.y, E = vSurf.z * 7.97;
vec3 alb = diffuseColor.rgb; float occ = 1.0, spec = 1.0;
vec2 tx = vTx, gx = dFdx(tx), gy = dFdy(tx); float fw = max(length(gx), length(gy)) + 1e-5;
float fade = 1.0 - smoothstep(0.004, 0.03, fw);
vec3 lp = vLp, ln = normalize(vLn);
vec3 dp1 = dFdx(lp), dp2 = dFdy(lp);
float heel = smoothstep(0.0, 0.5, lp.y);
bool out_ = vLight.x > 0.98;
int zone = vLight.w > 0.9 ? 3 : vLight.w > 0.7 ? 2 : vLight.w > 0.5 ? 1 : 0;
vec4 A = aisleAt(lp.x), AB = aisleB(lp.x);
vec2 fr = frontAt(lp.x, A);
vec3 tilt = vec3(0.0);
vec3 srow = rowAt(lp);
float shut = srow.z > 0.5 ? 1.0 - openAt(srow.x, lp.z) : 0.0;
vec4 lm = zone == 1 ? vec4(1.0, 0.4, 0.1, 0.15) : mMap(lp.xz + (abs(ln.y) < 0.7 ? ln.xz * 0.25 : vec2(0.0)));
#ifdef MW_FAR
if (pat == ${MP.food} || pat == ${MP.crate} || pat == ${MP.noodle}) alb *= 0.85;
#else
#ifndef MW_SIGN
WearIn w = wearInput(WEAR_NONE, lp, ln);
w.zones = 0.0; w.indoor = out_ ? 0.0 : 1.0; w.above = lp.y; w.k = 0.8;
vec3 T, B; vec2 wm = pbrFrame(lp, ln, T, B);
vec2 wx = vec2(dot(dp1, T), dot(dp1, B)), wy = vec2(dot(dp2, T), dot(dp2, B));
float wfw = sqrt(length(wx) * length(wy)) + 1e-5;
#define SCAN(id, k) pbrSample(id, wm * (k), wx * (k), wy * (k))
#define REL(s, k) max(1.0 + ((s).rel - 1.0) * (k), vec3(0.1))
#define BEND(s, k) tilt += (T * (s).normal.x + B * (s).normal.y) * (k)
#ifdef MW_FLOOR
{
  const float sz = 0.4;
  vec2 g = lp.xz / sz, id = floor(g), c = fract(g) - 0.5;
  float e = (0.5 - max(abs(c.x), abs(c.y))) * sz, aa = max(wfw * 0.8, 0.0006);
  float grout = (1.0 - smoothstep(0.003 - aa, 0.004 + aa, e)) * clamp(0.008 / (aa * 1.6 + 0.004), 0.3, 1.0);
  vec3 h3 = pbrHash3(id + 200.0);
  float zA = lp.z < ${f(GAP0)} ? ${f(GAP0)} - lp.z : lp.z - ${f(GAP1)};
  float cell = floor((abs(zA) + 0.1) / sz), cxm = (id.x + 0.5) * sz;
  // Ochre ground with rust fields and pale cross bands, laid out as photographed in each aisle.
  vec3 cream = vec3(0.4, 0.37, 0.32), rust = vec3(0.2, 0.06, 0.035), ochre = vec3(0.33, 0.245, 0.15);
  float kind = 2.0;
  bool seat = zA > 0.8 && lp.z > -32.4 && lp.z < 39.5;
  float band = mod(cell, 21.0);
  if (seat) {
    if (A.x < -15.0) { if (cxm < -13.2 && cxm > -19.2) kind = band < 2.0 ? 0.0 : 1.0; }
    else if (A.x > 5.0) { if (mod(cell, 25.0) < 2.0) kind = 0.0; }
    else if (lp.z < 0.0) { if (cxm > -3.6 && cxm < -1.6 && band > 1.0) kind = 1.0; }
    else if (cxm < -4.8) kind = 0.0;
    else if (cxm < -0.4) kind = band < 2.0 ? 0.0 : 1.0;
  }
  vec3 base = kind == 0.0 ? cream : kind == 1.0 ? rust : ochre;
  vec4 mac = mMac(lp.xz, dp1.xz, dp2.xz, 0.11), mac2 = mMac(lp.zx + 3.7, dp1.zx, dp2.zx, 0.37);
  PbrSample s = pbrSampleCell(PBR_CONCRETE_WHITE, c + 0.5, vec2(sz * 1.6), id + 200.0, dp1.xz * 1.6, dp2.xz * 1.6);
  alb = base * (0.93 + 0.13 * h3.x) * mix(vec3(1.0), vec3(1.03, 1.0, 0.96), h3.y);
  alb *= mix(vec3(1.0), vec3(lum(s.rel)), 1.1);
  // Foot traffic polishes the walking lines; grime gathers under tables and along stall fronts.
  // The baked contact shade marks where tables stand.
  float under = seat ? clamp((1.0 - lm.r) * 1.8 + (mac2.b - 0.5) * 0.5, 0.0, 1.0) * smoothstep(1.2, 2.0, fr.x) : 0.0;
  float along = zA > 0.0 ? 1.0 - smoothstep(0.2, 0.9, fr.x + (mac.r - 0.5) * 0.5) : 0.0;
  float walk = (1.0 - under) * smoothstep(0.5, 1.2, fr.x);
  float mottle = (mac.r - 0.5) * 0.9 + (mac2.b - 0.5) * 0.7;
  alb *= 1.0 + mottle * 0.22;
  alb *= mix(vec3(1.0), vec3(0.8, 0.77, 0.72), clamp(under * 0.55 + along * 0.7, 0.0, 1.0));
  alb *= 0.93 + 0.07 * smoothstep(0.0, 0.03, e);
  R = 0.42 + (h3.z - 0.5) * 0.1 + mottle * 0.16 + s.dRough * 0.6 - walk * 0.07 + under * 0.1 + along * 0.08 + (kind == 1.0 ? 0.03 : 0.0);
  if (wfw < 0.05) {
    vec3 rnd; vec2 du = pbrScatter(lp.xz, vec2(2.3), vec2(1.1), 0.45, 7.0, rnd);
    if (du.x > 0.0) { float rr = R; pbrApplyDecal(pbrDecal(PBRD_STAIN, du, dp1.xz, dp2.xz), 0.5 + under, alb, rr); R = mix(R, rr, 0.4); }
    du = pbrScatter(lp.zx, vec2(3.1, 1.7), vec2(1.4, 0.45), 0.3, 19.0, rnd);
    if (du.x > 0.0) { float rr = R; pbrApplyDecal(pbrDecal(PBRD_SCUFF, du, dp1.zx / vec2(1.4, 0.45), dp2.zx / vec2(1.4, 0.45)), 0.18 * walk, alb, rr); }
  }
  #ifdef MW_RICH
  // Finer second layer and mop streaks on the upper tiers.
  PbrSample s2 = pbrSampleCell(PBR_MARBLE_GRAIN, c + 0.5, vec2(sz), id + 90.0, dp1.xz, dp2.xz);
  alb *= mix(1.0, lum(s2.rel), 0.5);
  vec4 streak = mMac(lp.xz * vec2(3.0, 0.6), dp1.xz * vec2(3.0, 0.6), dp2.xz * vec2(3.0, 0.6), 0.5);
  R += s2.dRough * 0.5 + (streak.g - 0.5) * 0.1 * walk;
  #endif
  alb = mix(alb, vec3(0.07, 0.062, 0.055), grout * 0.85);
  R = mix(clamp(R, 0.3, 0.8), 0.9, grout); spec = 0.8;
  // Each tile sits a little off true, with eased edges.
  float near = 1.0 - smoothstep(0.006, 0.03, wfw);
  vec2 edge = sign(c) * (1.0 - smoothstep(vec2(0.0), vec2(0.008), (0.5 - abs(c)) * sz));
  tilt = vec3(1, 0, 0) * ((h3.x - 0.5) * 0.012 + edge.x * 0.3 * near + s.normal.x * 0.12) + vec3(0, 0, 1) * ((h3.y - 0.5) * 0.012 + edge.y * 0.3 * near + s.normal.y * 0.12);
  tilt *= 1.0 - smoothstep(0.02, 0.08, wfw);
  // Drain channel along the stall fronts and the odd inspection cover.
  w.cls = WEAR_TILE; w.walk = walk * 0.6; w.panel.x = -1.0; w.cell = id; w.satin = 1.2;
  bool run = srow.z > 0.5 && zA > 0.0;
  if (run && fr.x > 0.3 && fr.x < 0.42) {
    float slot = step(0.5, fract(lp.z / 0.05));
    alb = vec3(0.05, 0.048, 0.045) * (0.6 + 0.8 * mix(0.5, slot, fade)); R = 0.55; M = 0.5; tilt = vec3(0.0);
  }
  vec2 mh = vec2(A.x + 1.1, -12.0 + 24.0 * floor((lp.z + 24.0) / 24.0)) ;
  vec2 mo = abs(lp.xz - mh);
  if (max(mo.x, mo.y) < 0.4 && abs(lp.z) < 30.0) {
    float rim = step(0.37, max(mo.x, mo.y));
    alb = mix(alb * 0.85, vec3(0.12, 0.11, 0.1), rim); M = rim * 0.7; R = mix(R, 0.4, rim);
  }
}
#else
if (pat == 2 || pat == 3) {
  float sz = pat == 2 ? 0.3 : 0.15; vec2 g = wm / sz, id = floor(g), c = fract(g) - 0.5;
  float e = (0.5 - max(abs(c.x), abs(c.y))) * sz, aa = max(wfw * 0.8, 0.0006);
  float grout = (1.0 - smoothstep(0.002 - aa, 0.003 + aa, e)) * clamp(0.006 / (aa * 1.6 + 0.003), 0.25, 1.0);
  vec3 h3 = pbrHash3(id + 300.0);
  vec4 mac = mMac(wm, wx, wy, 0.3);
  PbrSample s = pbrSampleCell(PBR_TILE, c + 0.5, vec2(sz), id + 300.0, wx, wy);
  float grime = clamp((1.0 - smoothstep(0.0, 0.8, lp.y + (mac.r - 0.5) * 0.8)) * 0.5 + smoothstep(0.6, 0.95, mac.g) * 0.15, 0.0, 1.0);
  alb *= (0.96 + 0.07 * h3.x) * (0.94 + 0.12 * mac.b) * REL(s, 0.5);
  alb *= mix(vec3(1.0), vec3(0.72, 0.66, 0.56), grime);
  alb = mix(alb, alb * 0.42, grout * 0.8);
  R = mix(max(R, 0.22) + (h3.z - 0.5) * 0.1 + (mac.a - 0.5) * 0.35 + s.dRough + grime * 0.25, 0.9, grout);
  vec2 tl = (h3.xy - 0.5) * 0.03 * fade + s.normal * 0.5;
  tilt = T * tl.x + B * tl.y;
}
else if (pat == 4) {
  float per = 0.076, c = 1.0 - smoothstep(0.015, 0.05, fw);
  float ph = tx.x / per * 6.2832, w = sin(ph);
  vec4 mac = mMac(tx * vec2(1.0, 0.4), gx, gy, 0.25);
  float sheet = mH(vec2(floor(tx.x / 0.76), floor(tx.y / 4.0)));
  float lap = (1.0 - smoothstep(0.0, 0.03 + fw, abs(fract(tx.x / 0.76 + 0.5) - 0.5) * 0.76)) * c;
  PbrSample s = pbrSample(PBR_PAINTED_METAL, tx.yx * 0.7, gx.yx * 0.7, gy.yx * 0.7);
  alb *= (1.0 + w * 0.16 * c) * (0.94 + 0.1 * sheet) * (0.86 + 0.28 * mac.r) * (1.0 - 0.2 * smoothstep(0.6, 0.95, mac.g)) * (1.0 - 0.2 * lap) * REL(s, 0.6);
  R = clamp(R + (mac.a - 0.5) * 0.4 + s.dRough, 0.35, 1.0);
  tilt = vec3(0.0, 0.0, cos(ph) * 0.45 * c);
}
else if (pat == 5) {
  float per = 0.075, c = 1.0 - smoothstep(0.012, 0.05, fw), ph = fract(tx.y / per);
  float w = smoothstep(0.0, 0.25, ph) * (1.0 - smoothstep(0.75, 1.0, ph));
  vec4 mac = mMac(wm, wx, wy, 0.3);
  PbrSample s = SCAN(PBR_PAINTED_METAL, 1.0);
  float foot = 1.0 - smoothstep(0.0, 0.8, lp.y + (mac.r - 0.5) * 0.6);
  alb *= (0.95 + 0.1 * mac.r) * (0.88 + 0.12 * mix(0.7, w, c)) * (1.0 - 0.22 * foot) * REL(s, 0.25);
  R = 0.55 + (mac.b - 0.5) * 0.2 + s.dRough * 0.4 + foot * 0.15;
  tilt = vec3(0.0, (ph < 0.25 ? -0.5 : ph > 0.75 ? 0.5 : 0.0) * c, 0.0);
}
else if (pat == ${MP.slat}) {
  // Painted aluminium slats: the relief is modelled, so only grime and sheen vary here.
  vec4 mac = mMac(wm, wx, wy, 0.3);
  PbrSample s = SCAN(PBR_PAINTED_METAL, 1.0);
  float foot = 1.0 - smoothstep(0.0, 0.8, lp.y + (mac.r - 0.5) * 0.6);
  alb *= (0.95 + 0.1 * mac.r) * (1.0 - 0.22 * foot) * REL(s, 0.25);
  R = clamp(R + (mac.b - 0.5) * 0.2 + s.dRough * 0.4 + foot * 0.15, 0.3, 0.9);
}
else if (pat == 6) {
  // Stainless: brushed grain, wiped smears, dull patches and a scuffed kick zone.
  PbrSample s = SCAN(PBR_STEEL_BRUSHED, 2.0);
  vec4 mac = mMac(wm, wx, wy, 0.45), fine = mMac(wm.yx, wx.yx, wy.yx, 1.3);
  float grain = (mN(vec2(wm.x * 3.0, wm.y * 400.0)) - 0.5) * (1.0 - smoothstep(0.001, 0.006, wfw));
  float smear = smoothstep(0.4, 0.8, mac.r * 0.65 + fine.b * 0.45);
  float kick = 1.0 - smoothstep(0.05, 0.45, lp.y + (fine.r - 0.5) * 0.3);
  float touch = (1.0 - smoothstep(0.0, 0.25, abs(lp.y - 0.85))) * (1.0 - abs(ln.y));
  R = clamp(R + 0.04 + smear * 0.13 + clamp(s.dRough, -0.1, 0.1) * 0.5 + grain * 0.05 + kick * 0.18 + touch * 0.05, 0.24, 0.8);
  alb *= (1.0 + grain * 0.08) * (0.93 + 0.12 * mac.a) * (1.0 - 0.22 * kick);
  alb *= mix(vec3(1.0), vec3(0.96, 0.92, 0.86), smear * 0.6);
  M *= 1.0 - 0.08 * smear - 0.12 * kick;
  BEND(s, 0.12);
  #ifdef MW_RICH
  R += (mN(wm * 60.0) - 0.5) * 0.05 * fade;
  #endif
}
else if (pat == 7) {
  // Beam uvs run across the member in u and along it in v.
  PbrSample s = pbrSample(PBR_TIMBER_GRAIN, tx.yx, gx.yx, gy.yx);
  vec4 mac = mMac(wm, wx, wy, 0.3);
  alb *= vec3(1.0 + (lum(s.rel) - 1.0) * 0.45) * (0.88 + 0.24 * mac.r);
  R = clamp(R + s.dRough + (mac.b - 0.5) * 0.3, 0.4, 1.0);
}
else if (pat == 8) {
  PbrSample s = SCAN(PBR_PLASTER, 1.0);
  vec4 mac = mMac(wm, wx, wy, 0.2);
  float wr = pbrWear(wm, wx, wy, abs(ln.y) > 0.7 ? -1.0 : lp.y);
  float hand = (1.0 - smoothstep(0.1, 0.5, abs(lp.y - 1.1))) * smoothstep(0.45, 0.8, mac.b);
  alb *= vec3(1.0 + (lum(s.rel) - 1.0) * 0.8) * (0.92 + 0.16 * mac.r) * (1.0 - 0.22 * wr - 0.1 * hand);
  R = clamp(R + s.dRough - hand * 0.2, 0.5, 1.0);
  BEND(s, 0.6);
}
else if (pat == ${MP.pave}) {
  PbrSample s = SCAN(PBR_GRANITE, 1.0);
  alb *= REL(s, 1.0) * s.ao * (0.85 + 0.3 * mMac(wm, wx, wy, 0.1).r); R += s.dRough; BEND(s, 1.0);
}
else if (pat == 9) { float w = smoothstep(0.0, 0.3, fract(tx.y / 0.08)); alb *= 0.45 + 0.55 * w; }
else if (pat == ${MP.sky}) {
  // Daylight through the glazed ridge strip, broken by glazing bars.
  vec2 bar = abs(fract(vec2(lp.z / 1.05, lp.x / 0.75)) - 0.5);
  float mull = smoothstep(0.44, 0.48, max(bar.x, bar.y));
  totalEmissiveRadiance += mix(vec3(lum(srSkyColor)), srSkyColor, 0.4) * 0.6 * uK.y * (1.0 - 0.85 * mull) * (0.85 + 0.3 * mN(lp.xz * 0.8));
  alb *= 0.15;
}
else if (pat == ${MP.food}) {
  float n = mF(tx * 38.0 + lp.xz * 3.0), m = mN(tx * 110.0 + lp.x);
  alb *= 0.55 + 0.85 * n + 0.2 * (m - 0.5) * fade; R = 0.3 + 0.35 * n;
  tilt = (T * (m - 0.5) + B * (n - 0.5)) * 0.8 * fade;
}
else if (pat == ${MP.noodle}) {
  // Tangled strands.
  vec2 q = tx * 60.0; float wq = mN(q * 0.3) * 6.0;
  float st = sin(q.x * 2.0 + wq * 3.0 + sin(q.y * 1.3) * 2.0) * 0.5 + 0.5, st2 = sin(q.y * 2.3 - wq * 2.0) * 0.5 + 0.5;
  float v = mix(st, st2, step(0.5, mN(q * 0.5 + 3.0)));
  alb *= mix(0.9, 0.55 + 0.7 * v, fade); R = 0.35 + 0.2 * v; tilt = (T * (v - 0.5) + B * (st2 - 0.5)) * 0.6 * fade;
}
else if (pat == ${MP.grain}) {
  float n = mN(tx * 260.0), m = mN(tx * 50.0);
  alb *= 0.85 + 0.25 * mix(0.5, n, fade) + 0.1 * (m - 0.5); tilt = (T * (n - 0.5) + B * (m - 0.5)) * 0.7 * fade;
}
else if (pat == ${MP.broth}) {
  float n = mN(lp.xz * 90.0), o = smoothstep(0.62, 0.7, mN(lp.xz * 160.0 + 4.0));
  alb *= 0.9 + 0.2 * n + 0.25 * o * fade; R = 0.14; spec = 1.3;
}
else if (pat == ${MP.gusset}) {
  // Bolt heads on a joint plate.
  vec2 c = (fract(tx / 0.07 + 0.5) - 0.5) * 0.07;
  float bolt = (1.0 - smoothstep(0.008, 0.012 + fw, length(c))) * (1.0 - smoothstep(0.01, 0.04, fw));
  alb *= (0.9 + 0.2 * mN(tx * 12.0)) * (1.0 - 0.6 * bolt);
}
else if (pat == ${MP.lantern}) {
  float ang = atan(ln.z, ln.x); float rib = smoothstep(0.0, 0.25, abs(fract(ang * 1.91) - 0.5));
  float mid = 1.0 - abs(ln.y) * 0.8;
  alb *= 0.6 + 0.4 * rib; E *= (0.5 + 0.6 * mid) * (0.6 + 0.4 * rib) * mix(0.3, 0.9, srNight);
}
else if (pat == ${MP.crate}) {
  vec2 c = abs(fract(tx / vec2(0.08, 0.06)) - 0.5); float hole = (1.0 - smoothstep(0.28, 0.34, max(c.x, c.y))) * (1.0 - smoothstep(0.01, 0.04, fw));
  float n = mN(wm * 9.0);
  alb *= (1.0 - 0.65 * hole) * (0.9 + 0.18 * n) * (0.8 + 0.2 * heel); R = 0.45 + 0.25 * n;
}
else if (pat == ${MP.card}) {
  float n = mN(tx * 90.0); vec4 mac = mMac(wm, wx, wy, 0.8);
  alb *= (0.85 + 0.3 * mac.b) * (0.97 + 0.06 * n * fade);
  float tape = step(abs(tx.x - 0.2), 0.025); alb *= 1.0 + tape * 0.15; R -= tape * 0.45;
}
else if (pat == ${MP.cane}) { float n = abs(fract(tx.y / 0.14) - 0.5); alb *= 0.7 + 0.4 * smoothstep(0.5, 0.42, n) * mN(tx * 20.0); }
else if (pat == ${MP.cloth}) {
  PbrSample s = SCAN(PBR_FABRIC, 1.0);
  alb *= REL(s, 0.6) * (0.88 + 0.22 * mN(wm * 10.0)); R = 0.9; BEND(s, 0.5);
}
else if (pat == ${MP.bag}) {
  // Crinkled plastic.
  vec2 q = wm * 22.0; float a = mN(q), b = mN(q * 1.9 + 5.0);
  alb *= 0.9 + 0.15 * a; R = 0.32 + 0.25 * b; tilt = (T * (a - 0.5) + B * (b - 0.5)) * 0.9;
}
else if (pat == ${MP.top}) {
  // Fibreglass tops: tx holds the offset from the centre in radii.
  float rad = length(tx);
  vec4 mac = mMac(lp.xz, dp1.xz, dp2.xz, 0.9), fine = mMac(lp.zx, dp1.zx, dp2.zx, 3.1);
  w.cls = WEAR_PLASTIC; w.k = 0.5; w.touch = 0.2;
  float rim = smoothstep(0.9, 1.0, rad + (fine.b - 0.5) * 0.12);
  float rub = (1.0 - smoothstep(0.2, 0.8, rad)) * smoothstep(0.35, 0.7, mac.r);
  float age = mH(floor(lp.xz * 1.3));
  alb *= 1.4 * (0.97 + 0.06 * mac.a) * (0.97 + 0.05 * age);
  alb = mix(alb, alb * 0.7 + vec3(0.1, 0.09, 0.08), rim * 0.3 * smoothstep(0.45, 0.75, fine.r));
  float speck = (mN(lp.xz * 300.0) - 0.5) * fade;
  alb *= 1.0 + speck * 0.12;
  // Worn patches and wiped smears break up the gloss.
  float worn = smoothstep(0.45, 0.7, mF(lp.xz * 5.0)) * (1.0 - smoothstep(0.7, 1.0, rad));
  float smear = smoothstep(0.55, 0.8, mN(vec2(tx.x * 9.0 + tx.y * 3.0, tx.y * 2.0) + lp.xz));
  alb = mix(alb, alb * 0.9 + vec3(0.03), worn * 0.2);
  R = clamp(R + (mac.b - 0.5) * 0.1 + (fine.a - 0.5) * 0.08 + rub * 0.06 + worn * 0.06 + smear * 0.04 + rim * 0.12 + speck * 0.04, 0.16, 0.8); spec = 2.05 - worn * 0.25;
}
else if (pat == ${MP.iron}) {
  vec4 mac = mMac(wm, wx, wy, 1.2);
  float scuff = (1.0 - smoothstep(0.05, 0.3, lp.y)) * smoothstep(0.45, 0.75, mac.b);
  alb = mix(alb * (0.9 + 0.25 * mac.r), vec3(0.09, 0.085, 0.08), scuff * 0.35);
  R = clamp(R + (mac.a - 0.5) * 0.2, 0.4, 0.9);
}
else if (pat == ${MP.gloss}) {
  w.cls = WEAR_PLASTIC; R = max(R, 0.24) + 0.05;
}
else if (pat != 0) {
  w.cls = M > 0.5 ? WEAR_METAL : WEAR_PAINT; w.k = 1.2; w.dust = lp.y > 1.5 ? 0.3 : 0.0;
  alb *= 0.82 + 0.18 * heel; R = clamp(R + 0.05, 0.25, 1.0);
}
#endif
{ WearOut wo = wearApply(w, alb, R, M); tilt += wo.tilt; spec *= wo.spec; }
#endif
#endif
#ifdef MW_PHOTO
// Generated photographs carry their own shading; M sets how much of it is kept.
float keep = M; M = 0.0; R = max(R, 0.6); spec = 0.6;
#endif
#ifdef MW_SIGN
// Lit acrylic: faint banding from the tubes behind and a little haze.
if (E > 0.6) { alb *= 0.95 + 0.05 * sin(lp.y * 16.0); R = 0.4; E *= uE.w * (1.0 - 0.95 * shut); }
else R = max(R, 0.45);
#endif
diffuseColor.rgb = alb;
roughnessFactor = clamp(R, 0.12, 1.0); metalnessFactor = M;

const float hc = cos(0.7209), hs = sin(0.7209);
mat3 toL = mat3(hc, 0.0, hs, 0.0, 1.0, 0.0, -hs, 0.0, hc);
mat3 toW = transpose(mat3(viewMatrix));
if (dot(tilt, tilt) > 0.0) normal = normalize(normal + mat3(viewMatrix) * (transpose(toL) * tilt));
vec3 sn = toL * (toW * normal);

float comp = mix(1.0, 1.0 / max(srExposure, 0.6), 0.8);
float skyL = lum(srSkyColor);
vec3 skyN = mix(vec3(skyL), srSkyColor, 0.45);
vec3 dayC = skyN * 2.6 * uK.y;
float lampG = uK.x * comp;
vec3 warm = mix(vec3(1.0, 0.93, 0.85), vec3(1.0, 0.84, 0.66), srNight), cool = vec3(0.93, 0.98, 1.06);
if (zone >= 2) E *= 1.0 - shut;
totalEmissiveRadiance += alb * E * uK.w * comp * (out_ ? mix(0.35, 1.3, srNight) : 1.0);

float ao = vLight.y * occ;
float pool = lm.g * 1.594, spill = lm.b * 1.594;
if (uE.z < 0.99 && spill > 0.0) {
  float fx = fr.y < 0.0 ? A.x : A.y;
  spill *= mix(uE.z, openAt(fx, lp.z) * 0.8 + uE.z * 0.2, 1.0 - smoothstep(1.0, 5.0, fr.x));
}
vec3 irr = vec3(0.0);
float depth = (srow.x - lp.x) * srow.y;
float cz = lp.z < ${f(GAP0)} ? ${f(GAP0)} - lp.z : lp.z - ${f(GAP1)};
float lat = (fract(cz / ${f(PITCH)}) - 0.5) * ${f(PITCH)};
float sid = mH(vec2(floor(cz / ${f(PITCH)}) + step(${f(GAP0)}, lp.z) * 40.0, floor(srow.x)));
if (!out_) {
  if (zone >= 2) {
    // Inside a stall: tubes overhead, darker corners and shadowed space under the counters.
    vec3 tubeC = mix(vec3(1.0, 0.93, 0.84), cool, step(0.3, sid)) ;
    float gain = (0.8 + 0.4 * fract(sid * 7.3)) * uG.w;
    vec3 toT = vec3(-srow.y * (1.3 - depth), 2.7 - lp.y, -lat * (lp.z < ${f(GAP0)} ? -1.0 : 1.0) * 0.6);
    float d2 = dot(toT, toT);
    float ndl = max(dot(sn, toT * inversesqrt(d2 + 0.05)) * 0.6 + 0.4, 0.0);
    float key = 3.2 / (1.6 + d2) * ndl;
    float wallD = ${f(PITCH / 2)} - abs(lat);
    float corner = mix(0.6, 1.0, smoothstep(0.0, 0.7, min(wallD, 3.0 - depth) + 0.25 * (1.0 - abs(sn.y)) * step(0.12, min(wallD, 3.0 - depth))));
    float low = mix(0.5, 1.0, smoothstep(0.1, 0.95, lp.y));
    float deep = mix(1.0, 0.85, smoothstep(0.5, 3.0, depth));
    irr = tubeC * (key * 1.7 + 0.5 * (0.8 + 0.3 * sn.y)) * gain * corner * low * deep * vLight.z * 2.55 / 1.8;
    irr += dayC * 0.25 * (1.0 - smoothstep(-0.3, 1.5, depth)) * (0.3 + lm.a);
    if (zone == 2) irr = vec3(1.0, 0.82, 0.6) * (1.5 + 0.8 * sn.y) * uG.w;
    irr *= lampG * mix(1.0, depth < 0.0 ? 0.3 : 0.08, shut);
    srSkyVis = 0.03; srIndoorMix = 0.85;
  } else {
    float high = smoothstep(3.0, 5.0, lp.y);
    // Downlights: pools on the floor, brighter close beneath each can.
    float lx = abs(lp.x - AB.x) < abs(lp.x - AB.y) ? AB.x : AB.y;
    float lz = ${f(Z0)} + max(1.0, floor((lp.z - ${f(Z0)}) / ${f(LAMP_STEP)} + 0.5)) * ${f(LAMP_STEP)};
    vec3 toLamp = vec3(lx, ${f(LAMP_Y)}, lz) - lp;
    float ld2 = dot(toLamp, toLamp);
    vec3 Ld = toLamp * inversesqrt(ld2 + 0.01);
    float facing = clamp(dot(sn, Ld) * 0.75 + 0.25, 0.0, 1.0);
    float direct = pool * facing * (1.0 + 1.6 * smoothstep(0.0, 3.0, lp.y)) * (1.0 - smoothstep(${f(LAMP_Y - 0.4)}, ${f(LAMP_Y + 0.3)}, lp.y));
    // Spill from the stall fronts.
    vec3 Sd = normalize(vec3(fr.y, (1.9 - lp.y) / max(fr.x, 0.6), 0.0));
    float sf = clamp(dot(sn, Sd) * 0.7 + 0.3, 0.0, 1.0);
    if (fr.x < 0.1) sf = 0.25;
    bool slat = (pat == 5 || pat == ${MP.slat}) && fr.x < 0.2;
    float sp = spill * sf * (1.0 - smoothstep(3.2, 5.5, lp.y)) * mix(0.8, 1.2, smoothstep(0.0, 2.0, lp.y));
    // Daylight enters from the open side and both ends.
    float endS = clamp((lp.z - 3.5) / 6.0, -1.0, 1.0);
    float wEnd = smoothstep(-2.0, 6.0, (lp.x + 21.0) - min(lp.z - ${f(Z0)}, ${f(Z1)} - lp.z));
    vec3 Dd = normalize(mix(vec3(-1.0, 0.35, 0.0), vec3(0.0, 0.35, endS), wEnd));
    float df = clamp(dot(sn, Dd) * 0.6 + 0.45, 0.1, 1.0) + 0.25 * max(sn.y, 0.0);
    float day = lm.a * df * mix(1.0, 0.6, high) * uE.y;
    // Bounce: warm from the floor below, dimmer from the roof above.
    float hemi = 0.5 + 0.5 * sn.y;
    vec3 src = warm * (0.35 + 0.4 * pool) * lampG + cool * spill * 0.5 * lampG + dayC * (0.12 + 0.5 * lm.a);
    vec3 bounce = src * mix(vec3(0.3, 0.26, 0.22), vec3(0.24, 0.23, 0.22), hemi);
    // Light thrown up into the trusses.
    float up = smoothstep(3.3, 4.2, lp.y) * (0.16 + 0.16 * (1.0 - hemi)) * (1.0 - 0.5 * smoothstep(4.5, 7.5, lp.y));
    float night = srNight;
    // Daylight falling through the ridge strip of each bay.
    float ridge = abs(mod(lp.x + 20.625, 13.75) - 6.875);
    float top = (1.0 - smoothstep(0.5, 6.5, ridge)) * (0.35 + 0.65 * hemi + 0.25 * (1.0 - abs(sn.y))) * mix(0.3, 0.65, high);
    // After dark the roof and aisles fall away around the lit stalls.
    irr = dayC * top * 1.1 + (warm * (direct * direct * mix(0.95, 0.6, night) + up * mix(1.5, 0.15, night)) + cool * sp * mix(1.3, 1.5, night)) * lampG + dayC * day * 0.85 + bounce * mix(1.0, 0.3, night);
    // Extra fill in the far half and the narrow aisle, which read too dark.
    irr *= 1.0 + (0.25 * smoothstep(-2.0, 10.0, lp.z) + 0.1 * smoothstep(6.0, 9.0, lp.x)) * (1.0 - night);
    if (pat == ${MP.top}) irr *= 1.0 + 0.85 * (1.0 - night);
    // Pale shutters catch light bounced along the aisle; upward faces of the slats catch more.
    if (slat) irr += (warm * mix(0.55, 0.22, night) * lampG + dayC * 0.1) * clamp(1.0 + 0.6 * sn.y, 0.5, 1.5);
    if (zone == 1) irr = warm * mix(0.5, 0.25, night) * lampG + dayC * 0.2;
    float fl = lp.y < 0.05 && ln.y > 0.7 ? lm.r : mix(mix(0.55, 1.0, lm.r), 1.0, smoothstep(0.0, 0.7, lp.y));
    ao *= fl;
    srSkyVis = 0.12 * lm.a * ao;
    // Sunlight only reaches in near the openings.
    srIndoorMix = zone == 1 ? 1.0 : 1.0 - smoothstep(0.45, 0.8, lm.a);
  }
}
#ifdef MW_PHOTO
if (!out_) {
  // Light photographs more evenly than plain surfaces so their baked shading is not doubled.
  vec3 own = irr * ao;
  float l0 = max(lum(own), 0.02);
  float even = zone == 3 ? 1.7 * uG.w * lampG * (vLight.z * 2.55 / 1.8) * mix(1.0, 0.08, shut) * mix(0.7, 1.0, smoothstep(0.0, 1.0, lp.y)) : zone == 2 ? 2.2 * uG.w * lampG * mix(1.0, 0.08, shut) : mix(l0 * 1.2, 1.25 * lampG, 0.35);
  irr = mix(own, mix(vec3(1.0), own / l0, 0.6) * mix(l0, even, 0.8), keep);
  ao = 1.0;
}
#endif
srLocalIrradiance = irr * ao;
if (!out_) srOwnFixtures = 1.0;
srWetMask = out_ ? 1.0 : 0.0; srPuddleMask = 0.0;
`;

// Analytic surroundings for glossy surfaces inside the hall.
const REFL = /* glsl */ `
#if defined(RE_IndirectSpecular)
if (!out_) {
  vec3 flat_ = srLocalIrradiance * RECIPROCAL_PI;
  float rr = material.roughness;
#ifndef MW_FAR
  if (rr < 0.8 || M > 0.3) {
    vec3 Vv = toL * (toW * geometryViewDir);
    vec3 r = reflect(-Vv, sn);
    float a2 = rr * rr;
    vec3 lit = vec3(lampG);
    vec3 day = (skyN * 3.0 + srLightColor * srLightIntensity * 0.12) * uK.y;
    vec3 col;
    if (zone >= 2) {
      // Inside a stall: pale walls broken by shelving, dark lower half, tubes overhead.
      float blur = 0.1 + rr;
      vec2 q = vec2(atan(r.z, r.x) * 3.0, r.y * 4.0) + sid * 10.0;
      float clutter = mix(mN(q) * 0.7 + mN(q * 2.3) * 0.3, 0.5, smoothstep(0.3, 0.8, rr));
      col = mix(vec3(0.1, 0.095, 0.09), vec3(0.42, 0.42, 0.43) * (0.35 + 1.3 * clutter), smoothstep(-0.25 - blur * 0.3, 0.05 + blur * 0.3, r.y));
      float strip = abs(fract(r.x / (r.y + 0.4) * 1.2 + lp.x * 0.3) - 0.5);
      col += vec3(0.95, 1.0, 1.05) * 2.2 * (1.0 - smoothstep(0.03, 0.08 + a2 * 1.5, strip)) * smoothstep(0.3, 0.6, r.y) / (1.0 + a2 * 6.0);
      float outward = r.x * srow.y;
      col = mix(col, vec3(0.3, 0.27, 0.24) + day / max(lampG, 0.1) * 0.15, smoothstep(0.3, 0.9, outward) * 0.7);
      col *= lit * uG.w * mix(0.5, 1.0, smoothstep(0.1, 0.9, lp.y));
    } else {
      float wall = r.x > 0.0 ? A.y : A.x;
      float tw = max((wall - lp.x) / (abs(r.x) < 1e-3 ? 1e-3 : r.x), 0.0);
      float tv = max(r.y > 0.0 ? (5.6 - lp.y) / max(r.y, 1e-3) : -lp.y / min(r.y, -1e-3), 0.0);
      float tz = max(((r.z > 0.0 ? ${f(Z1)} : ${f(Z0)}) - lp.z) / (abs(r.z) < 1e-3 ? 1e-3 : r.z), 0.0);
      float t = min(min(tw, tv), tz);
      float blur = 0.05 + a2 * t * 1.2;
      vec3 h = lp + r * t;
      vec3 amb = lit * vec3(0.16, 0.14, 0.12) + dayC * 0.05;
      if (tz <= t) col = mix(day * 0.8, amb, smoothstep(3.3 - blur, 3.5 + blur, h.y));
      else if (tw <= t) {
        if (wall < -19.0) col = mix(day * 0.7, amb, smoothstep(2.9 - blur, 3.3 + blur, h.y)) * mix(0.5 + 0.5 * step(0.08, fract(h.z / 6.33)), 0.95, clamp(blur, 0.0, 1.0));
        else {
          float hz = h.z < ${f(GAP0)} ? ${f(GAP0)} - h.z : h.z - ${f(GAP1)};
          float id = floor(hz / ${f(PITCH)}), fu = fract(hz / ${f(PITCH)});
          float open = clamp(mMap(vec2(wall + (r.x > 0.0 ? -0.4 : 0.4), h.z)).b * 2.2, 0.0, 1.0) * openAt(wall, h.z);
          float soft = clamp(blur * 0.6, 0.0, 0.8);
          float gapm = mix(smoothstep(0.0, 0.06 + blur * 0.3, min(fu, 1.0 - fu)), 0.9, soft);
          float s = smoothstep(-blur, blur, h.y - 0.9) * (1.0 - smoothstep(-blur, blur, h.y - 1.85));
          float sg = smoothstep(-blur, blur, h.y - 1.9) * (1.0 - smoothstep(-blur, blur, h.y - 3.2));
          vec3 tint = mix(vec3(1.0), 0.65 + 0.5 * cos(vec3(0.0, 2.0, 4.0) + mH(vec2(id + 9.0, wall)) * 6.3), 0.4 * (1.0 - soft));
          col = amb * 0.8 + lit * open * gapm * (s * cool * 0.55 + sg * tint * 1.5) * uG.w;
        }
      } else if (r.y > 0.0) {
        float truss = abs(fract((h.z - ${f(Z0)}) / ${f(frameZ[1] - frameZ[0])} + 0.5) - 0.5);
        col = amb * mix(vec3(0.7, 0.5, 0.4), vec3(1.5), mix(smoothstep(0.06, 0.2, truss), 0.7, clamp(blur * 0.5, 0.0, 1.0)));
        col += day * 0.3 * (1.0 - smoothstep(0.8, 1.4 + blur, abs(mod(h.x + 20.625, 13.75) - 6.875)));
      } else col = lit * vec3(0.2, 0.17, 0.14) + dayC * 0.06 * (0.3 + lm.a);
      // Downlights seen in the floor and on table tops.
      if (r.y > 0.02 && lp.y < ${f(LAMP_Y - 0.5)}) {
        float tl = (${f(LAMP_Y)} - lp.y) / r.y;
        vec3 q = lp + r * tl;
        float qx = abs(q.x - AB.x) < abs(q.x - AB.y) ? AB.x : AB.y;
        float qz = ${f(Z0)} + max(1.0, floor((q.z - ${f(Z0)}) / ${f(LAMP_STEP)} + 0.5)) * ${f(LAMP_STEP)};
        vec2 o = q.xz - vec2(qx, qz);
        // Stretch along the view direction as rough floors do.
        vec2 vd = normalize(r.xz + 1e-4);
        vec2 oo = vec2(dot(o, vd) * 0.45, dot(o, vec2(-vd.y, vd.x)));
        float rad = 0.12 + a2 * tl * 0.9;
        col += lit * warm * 12.0 * exp(-dot(oo, oo) / (rad * rad)) * 0.03 / (rad * rad + 0.03);
      }
    }
    float so = clamp(ao * 1.15, 0.0, 1.0);
    radiance = mix(col * so * uK.z * spec, flat_, smoothstep(0.55, 0.85, rr) * (1.0 - M * 0.6));
  } else
#endif
  radiance = flat_ + M * flat_ * 0.6;
}
#endif`;

const GRADE = /* glsl */ `
if (!out_) {
  float ex = max(srExposure, 0.3);
  vec3 c = max(outgoingLight, 0.0) * ex;
  float l = max(lum(c), 1e-4);
  c *= pow(l / 0.22, uG.x - 1.0);
  c = max(mix(vec3(lum(c)), c, uG.y), 0.0);
  c *= vec3(1.0 + uG.z, 1.025, 1.0 - uG.z);
  outgoingLight = c / ex * uE.x;
}`;

export interface Shading {
  /** Interior props, the hall floor, distant stand-ins, surfaces outside the roof, and signs. */
  mat: THREE.MeshStandardMaterial; floor: THREE.MeshStandardMaterial; far: THREE.MeshStandardMaterial; outer: THREE.MeshStandardMaterial; sign: THREE.MeshStandardMaterial; photo: THREE.MeshStandardMaterial;
  k: THREE.Vector4; g: THREE.Vector4; e: THREE.Vector4;
  /** Mark which stalls are trading. */
  setOpen(open: (s: Stall) => boolean, list: Stall[]): void;
}

export function makeShading(atlas: THREE.Texture, light: THREE.Texture, rich: boolean, photo: THREE.Texture | null = null): Shading {
  const k = new THREE.Vector4(0.98, 0.9, 0.8, 1.0), g = new THREE.Vector4(1.15, 1.15, 0.0, 1.15), e = new THREE.Vector4(0.67, 1.5, 1, 2.1);
  const open = Array.from({ length: 30 }, () => new THREE.Vector4(1, 1, 1, 1));
  const u: Record<string, THREE.IUniform> = { ...pbrUniforms, ...wearUniforms, uK: { value: k }, uG: { value: g }, uE: { value: e }, uMap: { value: light }, uOpen: { value: open } };
  const make = (mode: 'base' | 'floor' | 'far' | 'outer' | 'sign' | 'photo') => {
    const map = mode === 'sign' ? atlas : mode === 'photo' ? photo : null;
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 1, metalness: 0 });
    m.defines = { ...(m.defines ?? {}), SR_LOCAL_ENV: '' };
    // Under the roof the baked light stands in for street lights and weather.
    if (mode !== 'outer') Object.assign(m.defines, { SR_NO_SURFACE: '', SR_NO_DIRECT: '' });
    else m.defines.SR_SIMPLE_WET = '';
    m.userData.pbr = 'own'; m.userData.wear = 'off';
    const head = mode === 'photo' ? '#define MW_FAR\n#define MW_PHOTO\n' : mode === 'sign' ? '#define MW_SIGN\n' : mode === 'far' ? '#define MW_FAR\n' : pbrGlsl + (rich ? '' : '#define WEAR_LITE\n') + wearGlsl + (mode === 'floor' ? '#define MW_FLOOR\n' : '');
    return extendMaterial(m, {
      id: `maxwell-${mode}` + (rich ? '-rich' : ''), uniforms: u, order: 50,
      apply(sh) {
        sh.vertexShader = 'attribute vec4 aSurf; attribute vec4 aLight; varying vec4 vSurf; varying vec4 vLight; varying vec2 vTx; varying vec3 vLp; varying vec3 vLn;\n' + HOURS +
          inject(sh.vertexShader, 'begin_vertex', 'vSurf = aSurf; vLight = aLight; vTx = uv; vLp = position; vLn = normal;\nif (aLight.w > 0.35 && aLight.w < 0.45 && openAt(position.x, position.z) > 0.5) transformed = vec3(0.0, -50.0, 0.0);\nif (aLight.w > 0.15 && aLight.w < 0.25) { int si = int(aLight.z * 255.0 + 0.5); if (uOpen[si / 4][si % 4] < 0.5) transformed = vec3(0.0, -50.0, 0.0); }');
        let fs = inject(sh.fragmentShader, 'common', head + (rich ? '#define MW_RICH\n' : '') + PARS);
        fs = inject(fs, 'lights_physical_fragment', SURF, 'before');
        // Our reflections go in after the shared indirect hooks.
        const end = (THREE.ShaderChunk as unknown as Record<string, string>).lights_fragment_end, at = end.indexOf('#if defined( RE_IndirectDiffuse )');
        fs = fs.replace('#include <lights_fragment_end>', () => end.slice(0, at) + REFL + '\n' + end.slice(at));
        sh.fragmentShader = inject(fs, 'opaque_fragment', GRADE, 'before');
      },
    });
  };
  return {
    mat: make('base'), floor: make('floor'), far: make('far'), outer: make('outer'), sign: make('sign'), photo: make('photo'), k, g, e,
    setOpen(fn, list) {
      let n = 0, all = 0;
      for (const s of list) { if (!s.open) continue; const i = slotOf(s), o = fn(s) ? 1 : 0; open[i >> 2].setComponent(i & 3, o); n += o; all++; }
      e.z = all ? n / all : 1;
    },
  };
}
