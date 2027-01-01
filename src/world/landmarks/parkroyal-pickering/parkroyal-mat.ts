// Material pass for PARKROYAL COLLECTION Pickering: warm taupe precast, deeper ribbed relief, shade under the podium
// and the wings, and slightly bluer glass. Runs inside the landmark's own shader.
import { SC_CODE, SC_PARS } from './parkroyal-mat-sculpt';
import { COURTS, DECK, LZ0, LZ1, SITE, SOFFIT, STRATA, UNDER, WINGS, ZB, ZF } from './plan';

const f = (v: number) => v.toFixed(3);
const v4 = (a: readonly number[]) => `vec4(${a.map(f).join(', ')})`;

/** Surface tags carried in lmU1.w. */
export const TAG = { none: 0, strata: 1, column: 3, soffit: 4, under: 5, core: 6, glass: 7, eastGlass: 8, plain: 9, bed: 10, white: 11, sculpt: 12 };

interface Look {
  /** concrete gain, warmth, rib depth, contrast between courses */
  conc: number[];
  /** shade under the podium, shade under the wings, column gain, hold on direct sun */
  shade: number[];
  /** glass gain, blueness, mullion weight, painted car park slots */
  glass: number[];
  /** soffit gain, core gain, strength of the coarse course relief, drum gain */
  more: number[];
  /** creeper gain, saturation, coverage, shrub gain */
  leaf: number[];
}

const L: Look = { conc: [0.95, 0.7, 1.0, 1.0], shade: [0.5, 0.6, 0.6, 0.35], glass: [0.95, 0.4, 1.0, 1.0], more: [0.55, 0.4, 1.0, 0.75], leaf: [0.72, 1.15, 1.0, 0.85] };
export const PM_LEAF = v4(L.leaf);

// ---------- course schedule ----------
// Courses read off street photos of the drum, from the ground up: [height, tone 0..1, projection in metres, rib kind].
const LOWER: number[][] = [
  [0.75, 0.62, 0, 0], [0.5, 0.15, 0.02, 1], [0.7, 0.8, 0.06, 0], [0.65, 0.5, 0.08, 2], [0.4, 0.35, 0.1, 1],
  [0.75, 0.85, 0.24, 0], [0.55, 0.2, 0.14, 1], [0.8, 0.65, 0.4, 2], [0.55, 0.9, 0.46, 0], [0.45, 0.25, 0.4, 1], [0.6, 0.7, 0.58, 2], [0.5, 0.85, 0.64, 0],
];
const UPPER: number[][] = [
  [1.0, 0.5, -0.2, 2], [0.5, 0.15, -0.15, 1], [0.7, 0.8, 0.05, 0], [0.6, 0.55, 0.1, 2], [0.45, 0.2, 0.05, 1], [0.75, 0.9, 0.3, 0],
  [0.6, 0.5, 0.35, 2], [0.5, 0.15, 0.25, 1], [0.7, 0.75, 0.45, 0], [0.6, 0.55, 0.5, 2], [0.45, 0.2, 0.42, 1], [0.75, 0.85, 0.6, 0], [0.7, 0.6, 0.62, 2],
];
/** Courses of the drum and undercroft: [top, tone 0..1, projection 0..1, rib kind]. */
const COURSES: number[][] = [];
{
  let y = 0;
  for (const [h, t, d, k] of [...LOWER, ...UPPER]) { y += h; COURSES.push([y, t, (d + 0.2) / 0.9, k]); }
  COURSES.push([17, 0.5, 0.9, 0]);
}
const NC = COURSES.length;
// Index of the course at each quarter metre, so the lookup needs no search.
const BINS = 72;
const bins = Array.from({ length: BINS }, (_, i) => Math.max(0, COURSES.findIndex((c) => c[0] > -1 + i * 0.25)));

// Modelled podium courses: [bottom, top].
const pod = STRATA.map((s, i) => {
  const up = STRATA[i + 1], dn = STRATA[i - 1];
  // How far the course above overhangs this one, and how far this one overhangs the course below.
  const over = up ? Math.min(1, Math.max(0.15, (s.inset(170) - up.inset(170)) * 3 + 0.3)) : 0.1;
  const out = dn ? Math.min(1, Math.max(0.15, (dn.inset(170) - s.inset(170)) * 3 + 0.3)) : 1;
  return [s.y0, s.y1, over, s.slot ? 2 : out];
});
const PB = 46;
const podBins = Array.from({ length: PB }, (_, i) => Math.max(0, pod.findIndex((c) => c[1] > UNDER + i * 0.25 + 1e-3)));

const wing = WINGS.map(([a, c]) => `d = max(d, min(min(p.x - ${f(a)}, ${f(c)} - p.x), min(p.z - ${f(ZF)}, ${f(ZB)} - p.z)));`).join('\n  ');

/** Shade of the colonnade and of the gap under the wings, shared by both shaders. Returns 0 open .. 1 deep. */
export const PM_SHADE = /* glsl */`
const vec4 uPmS = ${v4(L.shade)};
vec2 pmShelter(vec3 p) {
  float lo = 0.0, hi = 0.0;
  if (p.y < ${f(UNDER + 0.05)}) {
    float d = min(p.z - ${f(SITE.z0)}, ${f(SITE.x1)} - p.x);
    if (p.x < -50.0) d = min(d, ${f(SITE.z1)} - p.z + 1.0);
    // The corner drum stands in the open.
    float drum = smoothstep(70.5, 72.5, p.x) * smoothstep(7.6, 8.6, p.z);
    lo = smoothstep(0.0, 9.0, d) * (0.55 + 0.45 * smoothstep(2.0, 12.0, p.y)) * (1.0 - drum);
    lo = max(lo, 0.35 * smoothstep(9.0, 15.0, p.y) * smoothstep(-0.5, 1.5, d) * (1.0 - drum));
  } else if (p.y > ${f(DECK - 0.2)} && p.y < ${f(SOFFIT + 0.05)}) {
    float d = -10.0;
  ${wing}
    d = max(d, min(min(p.x - ${f(COURTS[0][0])}, ${f(COURTS[1][1])} - p.x), min(p.z - ${f(LZ0 - 1)}, ${f(LZ1 + 3)} - p.z)));
    hi = smoothstep(-1.0, 6.0, d) * (0.6 + 0.4 * smoothstep(${f(DECK)}, ${f(SOFFIT)}, p.y));
  }
  return vec2(lo, hi);
}
`;

const PM_BASE = /* glsl */`
const vec4 uPmC = ${v4(L.conc)}, uPmG = ${v4(L.glass)}, uPmM = ${v4(L.more)};
${PM_SHADE}
float pmInd = 1.0, pmDir = 1.0, pmHold = 0.0, pmOn = 0.0, pmEven = 0.0;
vec3 pmGlassK = vec3(1.0);
const vec4 PM_C[${NC}] = vec4[${NC}](${COURSES.map(v4).join(', ')});
const int PM_B[${BINS}] = int[${BINS}](${bins.join(', ')});
const vec4 PM_P[${pod.length}] = vec4[${pod.length}](${pod.map(v4).join(', ')});
const int PM_PB[${PB}] = int[${PB}](${podBins.join(', ')});
float pmCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  vec2 i = floor(s) * (hi - lo) + min(fract(s), hi - lo);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float pmL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Warm grey of the precast, from charcoal to pale taupe.
vec3 pmTone(float t) {
  t = clamp(t, 0.0, 1.1);
  float l = mix(0.035, 0.4, t * t * 0.55 + t * 0.45);
  vec3 w = mix(vec3(1.0), mix(vec3(1.16, 0.98, 0.82), vec3(1.1, 1.0, 0.89), t), uPmC.y);
  return l * w;
}
// One run of precast fins. Returns light on the fin (x) and tilt of the normal (y).
// Each fin has a deep dark gap at its foot, a flat face and a narrow lit top edge.
vec2 pmRib(float y, float pitch, float groove, float fw) {
  float c = y / pitch, w = fw / pitch * 1.6;
  float g = pmCov(c, 0.0, groove, w);
  float over = pmCov(c, 0.9, 1.0, w);
  float k = 1.0 - 0.82 * g * min(uPmC.z, 1.15) + 0.25 * over * uPmC.z;
  float aa = 1.0 - smoothstep(0.2, 0.6, w);
  return vec2(max(k, 0.06), over * 0.6 * aa);
}
`;

export const PM_PARS = PM_BASE + SC_PARS;

/** Replaces the strata branch. */
const PM_STRATA = /* glsl */`
  float tone, hgt, fy, below, above, kind = 0.0, slot = 0.0, slotE = -1.0;
  float base = pmL(vLmColor.rgb);
  // Authored tones run from 0.07 to 0.47.
  tone = clamp((sqrt(base) - 0.26) / 0.42, 0.0, 1.0);
  if (tg > 1.5 || (lp.x > 57.0 && y < 10.9)) {
    int i = PM_B[clamp(int((y + 1.0) * 4.0), 0, ${BINS - 1})];
    if (y > PM_C[i].x && i < ${NC - 1}) i++;
    vec4 c = PM_C[i];
    float y0 = i > 0 ? PM_C[max(i - 1, 0)].x : -1.0;
    float up = PM_C[min(i + 1, ${NC - 1})].z, dn = PM_C[max(i - 1, 0)].z;
    tone = c.y; hgt = c.x - y0; fy = (y - y0) / hgt; kind = c.w;
    // A course set back behind its neighbour above sits in that neighbour's shadow.
    above = clamp((up - c.z) * 5.0 + 0.2, 0.0, 1.0);
    below = clamp((c.z - dn) * 5.0 + 0.15, 0.0, 1.0);
    if (east) {
      // One recessed band of glazing in the stratified mass behind the colonnade.
      float cell = fract((uv.x + 3.0) / 11.0);
      slot = step(8.7, y) * step(y, 10.0) * smoothstep(0.12, 0.14, cell) * (1.0 - smoothstep(0.8, 0.82, cell));
      slotE = min(y - 8.7, 10.0 - y);
    }
  } else if (y > ${f(UNDER)} && y < ${f(DECK)} && vLmInfo.z > 0.0) {
    int i = PM_PB[clamp(int((y - ${f(UNDER)}) * 4.0), 0, ${PB - 1})];
    if (y > PM_P[i].y && i < ${pod.length - 1}) i++;
    vec4 c = PM_P[i];
    hgt = c.y - c.x; fy = (y - c.x) / hgt;
    float h1 = lmH(vec2(float(i), 3.0));
    kind = floor(h1 * 3.0);
    above = max(c.z, 0.25 + 0.4 * h1); below = c.w > 1.5 ? 0.2 : max(c.w, 0.2 + 0.3 * h1);
    tone = mix(0.15, 0.95, tone);
    // Long recessed openings into the car park between the tiers.
    float run = uv.x / 19.0 + float(i) * 0.37, rc = fract(run), rh = lmH(vec2(floor(run), float(i)));
    float open = smoothstep(0.08, 0.1, rc) * (1.0 - smoothstep(0.55 + 0.3 * rh, 0.57 + 0.3 * rh, rc)) * step(0.2, rh);
    if (c.w > 1.5) slot = open * uPmG.w;
    else if (i == 5) slot = open * step(0.45, rh) * uPmG.w;
  } else {
    hgt = 0.5; fy = fract(y / hgt); kind = floor(lmH(vec2(floor(y / hgt), 1.0)) * 3.0);
    above = 0.45; below = 0.4;
    tone = mix(0.15, 0.95, tone);
  }
  tone = mix(0.5, tone, uPmC.w);
  float pitch = kind < 0.5 ? 0.1 : kind < 1.5 ? 0.12 : 0.14;
  if (tg < 1.5) pitch *= 1.3;
  float groove = kind < 0.5 ? 0.36 : kind < 1.5 ? 0.45 : 0.3;
  // Whole fins per course.
  pitch = hgt / max(floor(hgt / pitch + 0.5), 2.0);
  vec2 rib = pmRib(fy * hgt, pitch, groove, max(fw.y, fw.x * 0.35));
  // Coarse relief of the whole course, which survives at race distance.
  float m = fy * hgt, mt = hgt - m, e = max(fw.y, 0.01);
  float reach = min(0.08 + 0.3 * above, hgt * 0.6);
  float shadow = (1.0 - smoothstep(reach * 0.5 - e, reach + e, mt)) * above;
  float lip = (1.0 - smoothstep(0.0, 0.08 + e, m)) * below;
  float seam = 1.0 - smoothstep(0.0, 0.03 + e, min(m, mt));
  float coarse = (1.0 - 0.55 * shadow * uPmM.z) * (1.0 - 0.25 * lip * uPmM.z) * (1.0 - 0.4 * seam * min(1.0, 0.06 / e));
  // Long precast units with faint joints.
  float jx = uv.x / 3.6 + floor(y / 1.3) * 0.37;
  float joint = pmCov(jx, -0.003, 0.003, fw.x / 3.6);
  float unit = 0.96 + 0.08 * lmH(vec2(floor(jx), floor(y / 1.3)));
  float drift = 0.95 + 0.1 * lmN(vec2(uv.x * 0.12, y * 0.5));
  float gain = tag > 1.5 ? uPmM.w : uPmC.x;
  alb = pmTone(tone) * gain * unit * drift * (1.0 - 0.35 * joint) * mix(1.0, rib.x, 0.6);
  pmInd = mix(1.0, rib.x, 0.5) * max(coarse, 0.2);
  pmDir = mix(1.0, rib.x, 0.6) * max(coarse, 0.2);
  bump = vec2(0.0, rib.y);
  if (slot > 0.0) {
    float edgeK = smoothstep(0.04, 0.1, slotE >= 0.0 ? slotE : min(m, mt));
    float bars = pmCov(uv.x / 1.6, 0.0, 0.05, fw.x / 1.6);
    vec3 dark = vec3(0.022, 0.021, 0.02) * (0.7 + 0.6 * (1.0 - fy)) + bars * 0.03;
    slot *= edgeK;
    alb = mix(alb, dark, slot);
    pmInd = mix(pmInd, 0.6, slot); pmDir = mix(pmDir, 0.25, slot);
  }
  occ = 1.0;
  roughnessFactor = 0.88;
  lmScanMask = 0.25;
  lmU1.x = 0.0;
`;

/** Glass by day: the same coated curtain wall, shifted toward blue, with a mullion rhythm that holds at distance. */
const PM_GLASS = /* glsl */`
  {
    const float RW = 4.29;
    float gx = uv.x / RW, gw = fw.x / RW;
    float mw = 0.008 * uPmG.z;
    float mull = max(pmCov(gx * 3.0, -mw * 3.0, mw * 3.0, gw * 3.0), pmCov(gx, -mw * 1.5, mw * 1.5, gw));
    vec3 blue = mix(vec3(1.0), vec3(0.86, 1.0, 1.14), uPmG.y);
    pmGlassK = vec3(uPmG.x) * blue * (1.0 - 0.45 * mull);
    prRoom *= mix(1.0, 0.6, 1.0 - uLmNight);
  }
`;

/** After the original branches. */
export const PM_POST = /* glsl */`
${SC_CODE}
else if (uLmNight < 0.99 && lmU0.y <= 0.0 && lmU1.w > 0.5) {
  float tag = lmU1.w;
  vec3 pmOld = alb;
  pmOn = 1.0 - uLmNight;
  vec3 lp = prLocal(vLmWorld);
  vec2 sh = pmShelter(lp);
  float shelter = max(sh.x * uPmS.x, sh.y * uPmS.y);
  vec3 warmC = mix(vec3(1.0), vec3(1.12, 0.99, 0.86), uPmC.y);
  bool east = tag > 7.5 && tag < 8.5 && lp.x > 40.0 && y > 6.5 && y < 15.5;
  if (tag < 2.5 || east) {
    if (abs(lmWorldN.y) < 0.7) {
      float tg = east ? 2.0 : tag;
${PM_STRATA}
      if (east) {
        metalnessFactor *= uLmNight; roughnessFactor = mix(0.88, roughnessFactor, uLmNight);
        prGlass *= uLmNight; emit *= uLmNight;
      }
    } else alb = pmTone(0.5) * uPmC.x;
  } else if (tag < 3.5) {
    // Columns: warm beige concrete, darker toward the soffit.
    alb = vec3(pmL(alb)) * warmC * uPmS.z;
    float head = y < ${f(UNDER + 3)} ? ${f(UNDER)} - y : ${f(SOFFIT)} - y;
    pmInd *= mix(0.65, 1.0, smoothstep(0.0, 4.0, head));
    shelter *= 0.7;
    lmU1.x *= 0.5;
  } else if (tag < 5.5) {
    alb = vec3(pmL(alb)) * warmC * (tag < 4.5 ? uPmM.x : uPmC.x * 0.9);
  } else if (tag < 6.5) {
    alb *= uPmM.y;
  } else if (tag < 7.5) {
    shelter = 0.0;
${PM_GLASS}
  } else if (tag < 8.5) {
    shelter *= 0.8;
  } else if (tag < 9.5) {
    alb *= mix(1.0, uPmC.x * 1.2, 0.8) * mix(vec3(1.0), warmC, 0.6);
    shelter *= 0.5;
  } else if (tag < 10.5) {
    alb *= vec3(0.85, 0.95, 0.75);
  } else {
    alb *= 0.6;
  }
  if (lmWorldN.y < -0.5 && tag < 5.5) shelter = max(shelter, 0.35 * uPmS.x);
  float k = 1.0 - shelter;
  pmInd *= k;
  pmDir *= mix(1.0, k, 0.6);
  pmHold = (tag > 6.5 && tag < 8.5 && !east) ? 0.0 : uPmS.w;
  // The night look stays as it was.
  alb = mix(alb, pmOld, uLmNight);
}
`;

export const PM_LIT = /* glsl */`
if (pmOn > 0.0) {
  float di = mix(1.0, pmInd, pmOn), dd = mix(1.0, pmDir, pmOn);
  // Ease the brightest sunlit concrete.
  float dl = pmL(reflectedLight.directDiffuse) / lmDisplay();
  dd *= 1.0 / (1.0 + pmHold * pmOn * dl * 2.0);
  reflectedLight.directDiffuse *= dd * mix(1.0, 0.6, pmEven * pmOn);
  // The drum stands in broken tree shade; even out sun and shade so its courses read.
  reflectedLight.indirectDiffuse *= di * mix(1.0, 1.7, pmEven * pmOn);
  reflectedLight.directSpecular *= dd;
  reflectedLight.indirectSpecular *= di;
  vec3 gk = mix(vec3(1.0), pmGlassK, pmOn);
  reflectedLight.directDiffuse *= gk; reflectedLight.indirectDiffuse *= gk;
  reflectedLight.directSpecular *= gk; reflectedLight.indirectSpecular *= gk;
}
`;
