// Daytime shading of the garden and glazing pass: a calmer curtain wall laid out in bays of two rooms, deeper and
// warmer shade under the wings, and toned columns. Runs inside the landmark's own shader after the material pass.
import { GEO } from './parkroyal-geo-look';
import { CORE_Y, COURSES, TIER_Y } from './parkroyal-mat-plan';
import { COURTS, SITE, DECK, FL, L6, LZ0, ROOF, SOFFIT, UNDER, WINGS, ZB, ZF } from './plan';

const f = (v: number) => v.toFixed(3);
const v4 = (a: readonly number[]) => `vec4(${a.map(f).join(', ')})`;

const wingDepth = WINGS.map(([a, c]) => `d = max(d, min(min(p.x - ${f(a)}, ${f(c)} - p.x), min(p.z - ${f(ZF)}, ${f(ZB)} - p.z)));`).join('\n  ');

export const PG_PARS = /* glsl */`
const vec4 uPgA = ${v4([GEO.recess, GEO.column, GEO.warm, GEO.soffit])};
const vec4 uPgG = ${v4([GEO.glass, GEO.glassGain, GEO.blue, GEO.rhythm])};
const vec4 uPgB = ${v4([GEO.court, GEO.core, GEO.under, GEO.tier])};
// Tone of the precast course at height y and the position within it.
vec4 pgCourse(float y) {
  int i = SC_I[clamp(int(y / 0.2), 0, ${Math.ceil(28 / 0.2) - 1})];
  if (y > SC_A[i].x && i < ${COURSES.length - 1}) i++;
  float h = SC_B[i].z;
  return vec4(SC_A[i].y, clamp((SC_A[i].x - y) / h, 0.0, 1.0), h, SC_A[i].w);
}
const vec2 uPgM = vec2(${f(GEO.soffitWarm)}, ${f(GEO.model)});
// Position within a podium tier, 0 at its foot and 1 at its lip; -1 in the gaps between tiers.
float pgTier(float y) {
${TIER_Y.map(([a, c]) => `  if (y > ${f(a - 0.05)} && y < ${f(c + 0.05)}) return clamp((y - ${f(a)}) / ${f(c - a)}, 0.0, 1.0);`).join('\n')}
  return -1.0;
}
vec3 pgGlass = vec3(0.0);
float pgGlassK = 0.0;
vec3 pgWarm = vec3(1.0);
// Metres inside the footprint of the wings, or of the link behind the courts.
float pgDepth(vec3 p) {
  float d = -10.0;
  ${wingDepth}
  return max(d, min(min(p.x - ${f(COURTS[0][0])}, ${f(COURTS[1][1])} - p.x), min(p.z - ${f(LZ0 - 4)}, 20.0 - p.z)));
}
vec3 pgSun() {
#ifdef SR_LIT
  if (srBound) return srLightDir;
#endif
#if NUM_DIR_LIGHTS > 0
  return inverseTransformDirection(directionalLights[0].direction, viewMatrix);
#else
  return normalize(vec3(0.6, 0.63, 0.4));
#endif
}
`;

/** Runs after PM_POST, by day only. */
export const PG_POST = /* glsl */`
if (uLmNight < 0.99 && lmU0.y <= 0.0) {
  float tag = lmU1.w;
  vec3 p = prLocal(vLmWorld);
  vec3 ln = prLocal(vLmWorld + lmWorldN) - p;
  vec3 warmT = mix(vec3(1.0), vec3(1.14, 1.0, 0.8), uPgA.z);
  bool gap = p.y > ${f(DECK - 0.6)} && p.y < ${f(SOFFIT + 0.1)};
  float deep = gap ? smoothstep(0.5, 9.0, pgDepth(p)) : 0.0;
  if (tag > 6.5 && tag < 7.5) {
    // Curtain wall. Each bay of two rooms holds an opaque pier and panes about 1.25 m wide with narrow strips.
    const float RW = 4.29, FH = ${f(FL)};
    float seed = vLmInfo.z;
    vec2 g = vec2(uv.x / RW, (uv.y - ${f(L6)}) / FH);
    vec2 gw = fw / vec2(RW, FH);
    vec2 id = floor(g), q = fract(g);
    float aa = 1.0 - smoothstep(0.1, 0.4, gw.y);
    float r1 = lmH(id + seed * 5.0), r2 = lmH(id + 21.3 + seed);
    float bay = g.x * 0.5;
    float pier = pmCov(bay, 0.0, 0.07, gw.x * 0.5);
    float mull = max(pmCov(g.x * 3.0, -0.03, 0.03, gw.x * 3.0), pmCov(g.x * 3.0, 0.62, 0.66, gw.x * 3.0));
    mull = max(mull, pmCov(g.x, -0.012, 0.012, gw.x));
    float span = pmCov(g.y, 0.0, 0.2, gw.y);
    float tran = max(pmCov(g.y, 0.19, 0.22, gw.y), pmCov(g.y, 0.0, 0.02, gw.y));
    float pane = lmH(vec2(floor(g.x * 3.0), id.y) + seed);
    // The lowest floor and the crown are opaque coated glass.
    float solid = max(1.0 - step(1.0, g.y), step(${f(ROOF)}, uv.y));

    vec3 V = normalize(vViewPosition);
    float ndv = max(dot(V, lmN0), 0.1);
    vec3 rw = inverseTransformDirection(reflect(-V, lmN0), viewMatrix);
    // Broad reflections: cloud drifting across the facade and a soft vertical gradient.
    vec2 cp = vec2(uv.x * 0.04 + seed * 3.7, uv.y * 0.06) + rw.xz * 1.5;
    float cl = smoothstep(0.3, 0.72, lmN(cp) * 0.65 + lmN(cp * 2.6 + 4.0) * 0.35);
    float rise = smoothstep(${f(SOFFIT)}, ${f(ROOF)}, uv.y);
    vec3 sky = mix(vec3(1.3, 0.97, 0.8), vec3(0.8, 0.97, 1.25), uPgG.z);
    vec3 refl = mix(sky * 0.78, mix(sky, vec3(1.0), 0.4) * 1.22, cl) * (0.9 + 0.2 * rise);
    // Neighbouring towers mirror low on the facade.
    float city = 1.0 - smoothstep(0.0, 0.4, rise + (lmN(vec2(uv.x * 0.06 + seed, 2.0)) - 0.5) * 0.6);
    refl *= 1.0 - 0.15 * city;
    float sunK = clamp(dot(lmWorldN, pgSun()), 0.0, 1.0);
    refl *= 1.0 - 0.25 * sunK;

    // Rooms: most blinds drawn, a few open and dark.
    float rh = uPgG.w;
    float drawn = step(0.15, r1) * step(1.0 - (0.55 + 0.45 * r2), q.y);
    drawn = mix(0.55, drawn, aa);
    float coat = clamp(0.6 + 0.3 * pow(1.0 - ndv, 2.0), 0.0, 0.9);
    vec3 c = refl * mix(1.0, mix(0.72, 1.2, drawn), (1.0 - coat) * 1.6 * rh);
    c *= 1.0 + (pane - 0.5) * 0.12 * aa;
    c = mix(c, refl * (1.0 - 0.25 * rh), span);
    c = mix(c, refl * (1.0 - 0.12 * rh) * (1.0 - 0.15 * rh * span) * (1.0 + (pane - 0.5) * 0.12 * aa), solid);
    c = mix(c, refl * (1.0 - 0.3 * rh), pier);
    c *= max(0.2, 1.0 - 0.7 * rh * max(mull, tran));
    // Glass inside the courts sees less sky.
    float inCourt = step(19.0, seed);
    float side = step(0.5, abs(ln.x)) * step(${f(WINGS[0][1] - 0.5)}, p.x) * step(p.x, ${f(WINGS[2][0] + 0.5)});
    inCourt = max(inCourt, side * smoothstep(${f(ZF - 4)}, ${f(LZ0 + 4)}, p.z));
    pgGlass = c * mix(1.0, uPgB.x, inCourt) * uPgG.y;
    pgGlassK = uPgG.x;
    // Calm the original surface underneath.
    float day = 1.0 - uLmNight;
    float calm = uPgG.x * day;
    alb = mix(alb, vLmColor.rgb * 0.92, calm);
    roughnessFactor = mix(roughnessFactor, 0.12, calm);
    metalnessFactor = mix(metalnessFactor, 0.85, calm);
    bump *= 1.0 - calm;
    prRoom *= 1.0 - calm;
    prTint = mix(prTint, vLmColor.rgb, calm);
    pmGlassK = mix(pmGlassK, vec3(1.0), calm);
  } else if (tag > 2.5 && tag < 3.5) {
    // Columns: warm beige concrete, falling into shade deeper under the slab.
    float k = uPgA.y * (1.0 - uPgA.x * deep);
    if (p.y < ${f(UNDER + 3)}) k = mix(1.0, uPgA.y, 0.75) * mix(0.6, 1.0, smoothstep(0.0, 7.0, ${f(UNDER)} - p.y));
    pgWarm = warmT * k;
  } else if (tag > 3.5 && tag < 5.5 && !gap && p.y > ${f(SOFFIT)}) {
    pgWarm = warmT * mix(vec3(1.0), vec3(1.12, 1.0, 0.86), uPgM.x) * uPgA.w;
  } else if (tag > 3.5 && tag < 6.5 && gap) {
    pgWarm = mix(warmT, warmT * warmT, 0.6) * (tag < 5.5 ? uPgA.w * mix(vec3(1.0), vec3(1.12, 1.0, 0.86), uPgM.x) : vec3(1.0)) * (1.0 - uPgA.x * deep);
  } else if (tag > 8.5 && tag < 10.5 && gap) {
    pgWarm = vec3(1.0 - uPgA.x * deep);
  } else if (tag < 0.5 && gap && p.y < ${f(SOFFIT - 1)}) {
    pmOn = 1.0 - uLmNight;
    pgWarm = vec3(1.0 - uPgA.x * deep);
  } else if (tag > 11.5) {
    int kind = int(lmU1.z + 0.5);
    // How far inside the envelope of the podium.
    float inset = smoothstep(-0.5, 6.0, min(p.z - ${f(SITE.z0)}, ${f(SITE.x1)} - p.x));
    // Ledges and undersides between the courses of the core share its shade. Those of the drum stay as they are.
    bool flat_ = kind == 4 || kind == 6;
    bool onDrum = flat_ && p.y < ${f(UNDER - 0.05)} && p.x > 62.0 && p.z > 8.0;
    bool inCore = flat_ && !onDrum && p.y < ${f(CORE_Y.head - 0.05)};
    if (onDrum) pgWarm = vec3(1.0);
    else if (kind == 2 || kind == 5 || inCore) pgWarm = vec3(uPgB.y * (inCore ? 0.85 : 1.0)) * mix(vec3(1.0), warmT, 0.5);
    else if (kind == 4) pgWarm = mix(vec3(1.0), warmT, 0.5) * (p.y < ${f(UNDER + 0.1)} ? mix(min(1.0, uPgB.z * 1.1), uPgB.z * 0.75, inset) : mix(1.0, uPgB.z, 0.6 + 0.3 * uPgM.y));
    else if (kind == 3) pgWarm = vec3(0.6);
    else if (kind == 6) pgWarm = p.y < ${f(UNDER)} ? vec3(uPgB.z) : mix(vec3(1.0), warmT, 0.5);
    else if (kind == 1) {
      vec4 cs = pgCourse(p.y);
      // Paler faces and darker recessed courses, with a shadow line under each course.
      float k = 1.0 + uPgB.w * (cs.x - 0.5) * 1.1;
      k *= 1.0 - 0.35 * uPgB.w * (1.0 - smoothstep(0.0, 0.35, cs.y));
      if (p.y < ${f(UNDER)}) k *= mix(uPgB.z * 1.1, uPgB.z * 0.75, smoothstep(${f(UNDER)}, ${f(UNDER - 3)}, p.y));
      else {
        // Each tier turns under toward its foot; the walls set back between tiers stay in shade.
        float t = pgTier(p.y);
        k *= 1.08 * (t < 0.0 ? 1.0 - 0.45 * uPgM.y : mix(1.0, mix(0.62, 1.3, smoothstep(0.0, 0.75, t)), uPgM.y));
      }
      pgWarm = mix(vec3(1.0), warmT, 0.5) * max(k, 0.2);
    }
  } else if (p.y < ${f(UNDER - 0.1)} && p.x > 20.0 && p.z < ${f(SITE.z1 - 0.3)} && !(p.x > 70.0 && p.z > 7.5)) {
    // Everything else under the east end of the podium falls into the same shade.
    float inset = smoothstep(0.0, 8.0, min(p.z - ${f(SITE.z0)}, ${f(SITE.x1)} - p.x)) * smoothstep(20.0, 32.0, p.x);
    pmOn = 1.0 - uLmNight;
    pgWarm = vec3(mix(1.0, mix(uPgB.z, uPgB.y, 0.5), inset));
  }
}
`;

export const PG_LIT = /* glsl */`
if (pmOn > 0.0) {
  vec3 w = mix(vec3(1.0), pgWarm, pmOn);
  reflectedLight.directDiffuse *= w; reflectedLight.indirectDiffuse *= w;
  reflectedLight.directSpecular *= w; reflectedLight.indirectSpecular *= w;
  if (pgGlassK > 0.0) {
    vec3 g = mix(vec3(1.0), pgGlass, pgGlassK * pmOn);
    reflectedLight.directDiffuse *= g; reflectedLight.indirectDiffuse *= g;
    reflectedLight.directSpecular *= g; reflectedLight.indirectSpecular *= g;
  }
}
`;
