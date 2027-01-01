// Shading of the remodelled east end: many narrow precast courses in grey, taupe and brown, each fin with its own
// tone, and shade under the cantilevered tiers carried per vertex.
import { COURSES } from './parkroyal-mat-plan';

const f = (v: number) => v.toFixed(3);
const v4 = (a: readonly number[]) => `vec4(${a.map(f).join(', ')})`;

/** Kinds of sculpted surface, carried in lmU1.z. */
export const KIND = { drum: 0, tier: 1, core: 2, slot: 3, soffit: 4, glaze: 5, top: 6 };

/** Drum gain, drum contrast, rib depth, warmth. */
const TUNE_A = [0.72, 1.05, 1.1, 0.9];
/** Tier gain, tier contrast, soffit gain, core gain. */
const TUNE_B = [1.1, 1.1, 1.1, 1.0];

const N = COURSES.length;
// [top, tone, warmth, rib]
const A = COURSES.map((c) => [c.y1, c.tone, c.warm, c.rib]);
// [shadow from the course above, exposure of the lower lip, height, seed]
const B = COURSES.map((c, i) => {
  const up = COURSES[i + 1], dn = COURSES[i - 1];
  const over = up ? Math.min(1, Math.max(0, (up.out - c.out) * 6 + 0.25)) : 0.2;
  const lip = dn ? Math.min(1, Math.max(0, (c.out - dn.out) * 6 + 0.2)) : 0.2;
  return [over, lip, c.y1 - c.y0, (i * 0.618) % 1];
});
const BIN = 0.2, NB = Math.ceil(28 / BIN);
const bins = Array.from({ length: NB }, (_, i) => Math.max(0, COURSES.findIndex((c) => c.y1 > i * BIN)));

export const SC_PARS = /* glsl */`
const vec4 uScA = ${v4(TUNE_A)}, uScB = ${v4(TUNE_B)};
const vec4 SC_A[${N}] = vec4[${N}](${A.map(v4).join(', ')});
const vec4 SC_B[${N}] = vec4[${N}](${B.map(v4).join(', ')});
const int SC_I[${NB}] = int[${NB}](${bins.join(', ')});
vec3 scTone(float t, float warm) {
  t = clamp(t, 0.0, 1.1);
  float l = mix(0.03, 0.36, t * t * 0.5 + t * 0.5);
  vec3 w = mix(vec3(1.07, 1.0, 0.93), vec3(1.2, 0.97, 0.84), warm);
  return l * mix(vec3(1.0), w, uScA.w);
}
`;

/** Runs for sculpted surfaces at every hour. vLmColor: r sky, g sun, b overhang / 6. vLmInfo.z underside above. */
export const SC_CODE = /* glsl */`
if (lmU1.w > 11.5) {
  int kind = int(lmU1.z + 0.5);
  float sky = vLmColor.r, sun = vLmColor.g, over = vLmColor.b * 6.0;
  float day = 1.0 - uLmNight;
  pmOn = day;
  vec3 nightC = vec3(0.25);
  float e = max(fwidth(y), 0.004);
  if (kind == 4 || kind == 6) {
    // Soffits and ledges: smooth pale concrete with faint panel joints.
    vec2 c = prLocal(vLmWorld).xz / vec2(2.4, 1.2), w = fwidth(c);
    float j = max(pmCov(c.x, -0.004, 0.004, w.x), pmCov(c.y, -0.008, 0.008, w.y));
    alb = scTone(kind == 4 ? 0.95 : 0.6, 0.3) * uScB.z * (1.0 - 0.15 * j) * (0.96 + 0.08 * lmH(floor(c)));
    nightC = vec3(kind == 4 ? 0.4 : 0.25);
    pmInd = sky;
    pmDir = sun;
    pmHold = uPmS.w;
  } else if (kind == 3 || kind == 5) {
    // Open car park slot, or a band of glazing in the core.
    float bars = pmCov(uv.x / (kind == 3 ? 2.6 : 1.7), 0.0, kind == 3 ? 0.03 : 0.05, fw.x / 2.0);
    float under = clamp((vLmInfo.z - y) / 1.6, 0.0, 1.0);
    float n = lmN(vec2(uv.x * 0.8, y * 1.5));
    vec3 dark = vec3(0.03, 0.028, 0.026) * (0.5 + 0.9 * under) * (0.7 + 0.6 * n);
    if (kind == 5) {
      float refl = smoothstep(0.35, 0.75, lmN(vec2(uv.x * 0.35 + vViewPosition.x * 0.02, y * 0.6)));
      dark = mix(vec3(0.035, 0.04, 0.045), vec3(0.16, 0.18, 0.2), refl * 0.7) * (0.6 + 0.6 * under);
      roughnessFactor = 0.2; metalnessFactor = 0.5;
    }
    alb = mix(dark, vec3(0.07), bars);
    nightC = vec3(0.04);
    pmInd = 0.7; pmDir = 0.35;
    emit = vec3(1.0, 0.74, 0.5) * 0.05 * (0.4 + n) * (1.0 - bars) * uLmNight * uLmGlow;
  } else {
    int i = SC_I[clamp(int(y / ${f(BIN)}), 0, ${NB - 1})];
    if (y > SC_A[i].x && i < ${N - 1}) i++;
    vec4 c = SC_A[i], d = SC_B[i];
    float hgt = d.z, mt = max(c.x - y, 0.0), m = max(hgt - mt, 0.0);
    bool drum = kind == 0;
    float contrast = drum ? uScA.y : uScB.y;
    float tone = mix(0.6, c.y, contrast);
    // Fins.
    float pitch = c.w < 0.5 ? 0.1 : c.w < 1.5 ? 0.115 : 0.09;
    if (!drum) pitch *= 1.35;
    pitch = hgt / max(floor(hgt / pitch + 0.5), 2.0);
    float rc = m / pitch, w = max(e, fw.x * 0.3) / pitch * 1.4;
    float groove = c.w < 0.5 ? 0.4 : c.w < 1.5 ? 0.5 : 0.36;
    float g = pmCov(rc, 0.0, groove, w);
    float lipL = pmCov(rc, 0.86, 1.0, w);
    float aa = 1.0 - smoothstep(0.25, 0.7, w);
    float rid = floor(rc) + d.w * 91.0;
    float jit = 0.82 + 0.36 * lmH(vec2(rid, 7.0));
    if (c.w > 1.5) jit *= 0.86 + 0.28 * mod(floor(rc), 2.0);
    // Faint lengthwise variation along each fin.
    jit *= 0.92 + 0.16 * lmN(vec2(uv.x * 0.7 + rid * 3.1, rid));
    jit = mix(1.0, jit, aa);
    float rib = max((1.0 - 0.85 * g * min(uScA.z, 1.1)) * jit + 0.3 * lipL * uScA.z, 0.05);
    // Relief of the whole course.
    float reachS = min(0.06 + (drum ? 0.22 : 0.3) * d.x, hgt * 0.6);
    float shadow = (1.0 - smoothstep(reachS * 0.4 - e, reachS + e, mt)) * d.x;
    float lip = (1.0 - smoothstep(0.0, 0.06 + e, m)) * d.y;
    float seam = 1.0 - smoothstep(0.0, 0.025 + e, min(m, mt));
    float coarse = (1.0 - 0.55 * shadow) * (1.0 - 0.25 * lip) * (1.0 - 0.35 * seam * min(1.0, 0.05 / e));
    float jx = uv.x / 4.2 + d.w * 3.0;
    float joint = pmCov(jx, -0.002, 0.002, fw.x / 4.2);
    float unit = 0.95 + 0.1 * lmH(vec2(floor(jx), d.w * 50.0));
    float gain = drum ? uScA.x : kind == 2 ? uScB.w : uScB.x;
    vec3 base = scTone(tone, c.z) * gain;
    alb = base * unit * (1.0 - 0.3 * joint) * mix(1.0, rib, 0.6);
    nightC = vec3(mix(0.08, 0.45, c.y)) * (1.0 - 0.35 * g);
    // Shade cast by the slab above.
    float below = max(vLmInfo.z - y, 0.0);
    float cast_ = over > 0.01 ? (1.0 - smoothstep(over * 0.6, over * 0.9 + 0.3, below)) * smoothstep(0.3, 1.2, over) : 0.0;
    float occS = over > 0.01 ? exp(-below / (0.5 + over * 0.6)) * smoothstep(0.2, 2.5, over) : 0.0;
    float k = sky * (1.0 - 0.45 * occS);
    float kd = sun * (1.0 - 0.7 * cast_);
    pmInd = mix(1.0, rib, 0.5) * max(coarse, 0.2) * k;
    pmDir = mix(1.0, rib, 0.65) * max(coarse, 0.2) * kd;
    bump = vec2(0.0, lipL * 0.6 * aa - g * 0.3 * aa);
    pmHold = uPmS.w;
    if (drum) pmEven = 1.0;
  }
  occ = 1.0;
  if (kind != 5) roughnessFactor = 0.88;
  lmScanMask = 0.2;
  alb = mix(alb, nightC, uLmNight);
}
`;
