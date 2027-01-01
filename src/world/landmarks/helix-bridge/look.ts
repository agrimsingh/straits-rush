import type * as THREE from 'three';
import { extendUber, surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { LAMP_E, LAMP_H, LAMP_STEP, LED_PITCH, MAGENTA, RIBBON_U, VIOLET, ZONES } from './fixtures';
import { FIT_CODE, FIT_GLASS, FIT_GLASS_LIT, FIT_GLASS_PARS, FIT_LIT, FIT_PARS, fitUniforms, KIND } from './helix-fit';
import { ARC, DECK, HALF, ORIGIN } from './layout';

const f = (v: number) => v.toFixed(5);
const DECK_W = DECK + ORIGIN[1];

const PARS = /* glsl */ `
// Bridge coordinates: x = s along the arc, y = e across it (west +), z = height above the deck.
vec3 hxSEH(vec3 w) {
  vec2 d = w.xz - vec2(${f(ARC.x)}, ${f(ARC.z)});
  return vec3((atan(d.y, d.x) - ${f(ARC.a0)}) * ${f(ARC.r)}, ${f(ARC.r)} - length(d), w.y - ${f(DECK_W)});
}
vec3 hxAcross(vec3 w) { vec2 d = normalize(vec2(${f(ARC.x)}, ${f(ARC.z)}) - w.xz); return vec3(d.x, 0.0, d.y); }

const vec3 HX_MAG = vec3(1.0, 0.17, 0.7);
const vec3 HX_VIO = vec3(0.68, 0.22, 0.95);
const vec3 HX_WHITE = vec3(1.0, 0.9, 0.8);
const vec3 HX_WARM = vec3(1.0, 0.66, 0.38);

// Light is authored in display units so it holds in the game's exposed night and in the preview.
float hxGain() {
#ifdef SR_LIT
  return uLmNight * uLmGlow * 1.25 / max(srExposure, 1.0);
#else
  return uLmNight * uLmGlow * 0.75;
#endif
}

// Spill from each group of lit canopies. x = strength, y = offset along s to the nearest group.
vec2 hxZone(float s) {
  const vec2 Z[4] = vec2[4](${ZONES.map(([s, k]) => `vec2(${f(s)}, ${f(k)})`).join(', ')});
  vec2 o = vec2(0.0, 1e3);
  for (int i = 0; i < 4; i++) {
    float d = Z[i].x - s;
    o.x += Z[i].y * exp(-d * d / 260.0);
    if (abs(d) < abs(o.y)) o.y = d;
  }
  return o;
}
vec3 hxHue(float s) { return mix(HX_MAG, HX_VIO, 0.1 + 0.4 * (0.5 + 0.5 * sin(s * 0.045 + 1.0))); }

// Antialiased periodic line of half width hw.
float hxLine(float x, float period, float hw, float px) {
  float d = abs(fract(x / period + 0.5) - 0.5) * period;
  float w = max(hw, px * 0.5);
  return (1.0 - smoothstep(w - px * 0.5, w + px * 0.5, d)) * (hw / w);
}
`;

const STEEL = /* glsl */ `
float hxSpecK = 1.0;
float hxSunK = 1.0;
float hxRefl = 0.0;

vec3 hxDir(vec3 d, vec3 across) { return normalize(vec3(-across.z, 0.0, across.x) * d.x + across * d.y + vec3(0.0, d.z, 0.0)); }

// Response of a metal to one light: a little diffuse and a lobe that tightens with polish.
float hxLit(vec3 N, vec3 V, vec3 L, float polish) {
  float nl = dot(N, L);
  float nh = max(dot(N, normalize(L + V)), 0.0);
  return max(nl, 0.0) * mix(0.6, 0.3, polish) + pow(nh, mix(8.0, 28.0, polish)) * mix(1.0, 2.4, polish) * step(0.0, nl);
}

vec3 hxLampD(vec3 q, float id) {
  float side = mod(id, 2.0) * 2.0 - 1.0;
  return vec3((id + 0.5) * ${f(LAMP_STEP)} - q.x, side * ${f(LAMP_E)} - q.y, ${f(LAMP_H)} - q.z);
}

// Irradiance of the downlights on a matte surface.
float hxLamps(vec3 q, vec3 n, vec3 across) {
  float k = floor(q.x / ${f(LAMP_STEP)});
  float acc = 0.0;
  for (int i = -1; i <= 1; i++) {
    vec3 d = hxLampD(q, k + float(i));
    float r2 = dot(d, d);
    float cone = smoothstep(0.4, 0.92, d.z / sqrt(r2));
    // Fittings differ slightly in output.
    float vary = 0.82 + 0.36 * lmH(vec2(k + float(i), 3.7));
    acc += vary * cone * max(dot(n, hxDir(d, across)), 0.0) * 30.0 / (r2 + 3.0);
  }
  return acc;
}
`;

const ROLE = { steel: 1, deck: 2, ramp: 3, concrete: 4, cap: 5, lamp: 6, edge: 7, rail: 8, canopy: 9, guide: 11, soffit: 12, sign: 13, paint: 14 } as const;
type Role = keyof typeof ROLE;

const CANOPY = /* glsl */ `
// Fritted canopy glazing. uv: u across the ribbon (0..10.8) plus a step per ribbon, v along it in metres; phase = ribbon length.
vec2 hxRibbon(vec2 uv) { return vec2(uv.x - floor((uv.x + 2.0) / ${f(RIBBON_U)}) * ${f(RIBBON_U)}, uv.y); }
void hxCanopy(vec2 uv, float len, float px, float isMesh, vec3 base, out vec3 col, out float cover, out float frame, out vec3 light) {
  uv = hxRibbon(uv);
  vec2 cell = vec2(2.708, 2.4);
  vec2 g = uv / cell;
  vec2 id = floor(g);
  float r = lmH(id + 3.1);
  float aa = 1.0 - smoothstep(0.08, 0.5, px);
  frame = max(hxLine(uv.x, cell.x, 0.035, px), hxLine(uv.y, cell.y, 0.03, px));
  frame = max(frame, 1.0 - smoothstep(0.05, 0.08 + px, min(min(uv.x, 10.83 - uv.x), min(uv.y, len - uv.y))));
  float t = clamp(uv.y / max(len, 1.0), 0.0, 1.0);
  // Frit density rises toward the edges of the ribbon.
  float dens = isMesh > 0.5 ? 0.6 : 0.42 + 0.25 * smoothstep(0.25, 0.0, min(t, 1.0 - t)) + 0.08 * r;
  float fine = 1.0 - smoothstep(0.004, 0.02, px);
  vec2 dp = fract(uv * (isMesh > 0.5 ? 40.0 : 22.0)) - 0.5;
  float dots = 1.0 - smoothstep(0.3, 0.38, isMesh > 0.5 ? max(abs(dp.x), abs(dp.y)) : length(dp));
  cover = mix(dens, mix(dens * 0.45, min(1.0, dens * 1.7), dots), fine);
  // Dust gathers along the lower frame of each pane.
  vec2 fr = fract(g);
  float dust = smoothstep(0.3, 0.0, fr.y) * (0.5 + 0.5 * lmN(vec2(uv.x * 6.0, uv.y * 0.8))) * aa;
  // Faint rain marks running down each pane.
  float rain = smoothstep(0.55, 0.95, lmN(vec2(uv.x * 9.0, uv.y * 0.7 + r * 9.0))) * aa;
  col = base * (0.9 + 0.18 * mix(0.5, r, aa)) * (1.0 - 0.18 * dust - 0.06 * rain);
  // Beams thrown up the ribbon from three fittings at its lower ends.
  float pool = 0.0;
  for (int i = 0; i < 3; i++) {
    float cu = 1.8 + float(i) * 3.6;
    float up = i == 1 ? len - uv.y : uv.y;
    float vary = 0.7 + 0.5 * lmH(vec2(len * 7.0, float(i)));
    float spread = 0.45 + up * 0.35;
    float du = (uv.x - cu) / spread;
    pool += vary * exp(-du * du * 1.4) * exp(-up / (len * 0.28)) * smoothstep(-0.2, 0.8, up + 0.2);
  }
  vec3 hue = mix(HX_MAG, HX_VIO, 0.2 + smoothstep(0.2, 0.9, t) * 0.5);
  // Light caught by the frit reads softer and paler than the source.
  hue = mix(hue, vec3(0.8, 0.62, 0.8), 0.08);
  light = hue * (0.03 + 0.75 * pool) * (0.85 + 0.3 * mix(0.5, r, aa));
}
`;

const CODE = /* glsl */ `
int role = int(t5.x + 0.5);
vec3 W = vLmWorld;
vec3 q = hxSEH(W);
vec3 N = lmWorldN;
vec3 across = hxAcross(W);
float dist = length(vViewPosition);
float px = max(length(fwidth(W)) * 0.7, 1e-4);
float gain = hxGain();
float onArc = 1.0 - smoothstep(6.0, 9.0, abs(q.y));
float inLen = 1.0 - smoothstep(138.0, 150.0, abs(q.x));
vec3 V = normalize(cameraPosition - W);
vec3 col = diffuseColor.rgb;
vec3 emit = vec3(0.0);
totalEmissiveRadiance -= lmEmit;
float far = smoothstep(80.0, 450.0, dist);
float probe = 0.0;
#if defined(SR_BAKE_API) && defined(SR_LIT)
probe = srProbeCover(vLmWorld);
#endif

if (role == 1) {
  // Stainless steel. lmU0 = polish, LED pitch along u, light response, depth inside the lattice.
  float polish = lmU0.x, inner = lmU0.w;
  // Struts carry no phase, so seed them by bay.
  float seed = vLmInfo.z * 13.0 + floor(q.x / 5.4167) * step(0.7, inner) * 3.1;
  float nearK = 1.0 - smoothstep(0.02, 0.12, px);
  // Lengthwise polishing marks and faint weld seams every 6 m.
  float streak = lmN(vec2(vLmUv.x * 0.6, vLmUv.y * 14.0 + seed));
  float film = lmN(vec2(vLmUv.x * 0.25 + seed, vLmUv.y * 2.0));
  float weld = hxLine(vLmUv.x + seed, 6.0, 0.012, px) * step(0.5, polish);
  // Each rolled length of tube weathers a little differently.
  float seg = lmH(vec2(floor((vLmUv.x + seed) / 6.0), seed + 1.3)) - 0.5;
  // Dust settles on top faces; hands leave smudges within reach of the deck.
  float dust = smoothstep(0.4, 1.0, N.y) * (0.5 + 0.5 * film);
  float touch = smoothstep(2.2, 1.4, q.z) * smoothstep(0.3, 0.9, q.z) * smoothstep(0.5, 0.9, lmN(vLmUv * vec2(5.0, 9.0) + seed)) * nearK;
  roughnessFactor = clamp(roughnessFactor + (streak - 0.5) * 0.12 + (film - 0.5) * 0.1 + seg * 0.1 + weld * 0.15 + dust * 0.1 + touch * 0.12, 0.12, 1.0);
  col *= 1.0 + seg * 0.1;
  col = mix(col, col * vec3(0.9, 0.87, 0.82), dust * 0.5);
#if LM_TIER >= 2
  // Fine brushing and slight out-of-round waviness that bends reflections.
  float brush = lmN(vec2(vLmUv.x * 1.5, vLmUv.y * 90.0 + seed));
  roughnessFactor = clamp(roughnessFactor + (brush - 0.5) * 0.07 * nearK, 0.06, 1.0);
  vec2 wob = vec2(lmN(vec2(vLmUv.x * 1.3 + seed, 1.0)), lmN(vec2(vLmUv.x * 1.1 + seed, 7.0))) - 0.5;
  normal = normalize(normal + (lmTg * wob.x + lmBt * wob.y) * 0.05 * nearK * polish);
#endif
  // Grime on the undersides and salt film near the water.
  float under = smoothstep(0.3, -1.6, q.z) * onArc;
  float down = smoothstep(0.2, -0.9, N.y);
  float salt = smoothstep(5.5, 2.4, W.y) * (0.6 + 0.4 * film);
  col *= (1.0 - 0.22 * under) * (1.0 - 0.1 * down) * (0.96 + 0.08 * film) * (1.0 - 0.35 * weld);
  col = mix(col, col * vec3(0.8, 0.74, 0.66), salt * 0.6);
  col *= mix(vec3(1.0), vec3(1.04, 0.97, 0.88), under);
  roughnessFactor = mix(roughnessFactor, 0.5, salt * 0.6);
  // Members inside the lattice see less of the surroundings.
  float occ = (1.0 - 0.25 * under) * (1.0 - 0.18 * inner * onArc);
  lmAO *= occ;
  vec3 R = reflect(-V, N);
  // Without local probes the sky map is flat: give polished tubes a darker lower hemisphere.
  float horizon = mix(0.6, 1.15, smoothstep(-0.4, 0.3, R.y));
  hxSpecK = occ * mix(mix(1.0, horizon, polish), 1.0, probe) * mix(1.0, 0.8, uLmNight);
  hxSunK = mix(0.9, 1.15, polish);
#ifdef SR_LIT
  srSkyVis *= 1.0 - 0.3 * under;
#endif
  if (gain > 0.0) {
    float resp = lmU0.z;
    float above = smoothstep(-2.0, 0.3, q.z);
    float here = onArc * inLen;
    vec3 L = vec3(0.0);
    // Downlights.
    float k = floor(q.x / ${f(LAMP_STEP)});
#if LM_TIER >= 2
    for (int i = -1; i <= 1; i++) {
#else
    for (int i = 0; i <= 0; i++) {
#endif
      vec3 d = hxLampD(q, k + float(i));
      float r2 = dot(d, d);
      float cone = smoothstep(-0.4, 0.6, d.z / sqrt(r2));
      float vary = 0.82 + 0.36 * lmH(vec2(k + float(i), 3.7));
      L += HX_WHITE * vary * cone * hxLit(N, V, hxDir(d, across), polish) * 14.0 / (r2 + 2.0) * here;
    }
    // Coloured spill from the lit canopies, taken from the nearest point of each group.
    vec2 zn = hxZone(q.x);
    if (zn.x > 0.01) {
      vec3 d = vec3(clamp(zn.y, -4.0, 4.0), -q.y, 3.4 - q.z);
      float r2 = dot(d, d);
      L += hxHue(q.x) * zn.x * hxLit(N, V, hxDir(d, across), polish) * 11.0 / (r2 + 6.0) * above * here;
    }
#if LM_TIER >= 2
    // Reflections of the LED rows on the far side of the lattice.
    vec3 toAxis = normalize(-across * q.y + vec3(0.0, 2.3 - q.z, 0.0) + 1e-3);
    vec2 cellR = vec2(atan(R.z, R.x) * 5.0, R.y * 9.0 + q.x * 0.4);
    vec2 cr = fract(cellR) - 0.5;
    float spark = step(0.72, lmH(floor(cellR))) * exp(-dot(cr, cr) * 30.0);
    L += hxHue(q.x) * spark * 0.7 * polish * smoothstep(-0.2, 0.6, dot(R, toAxis)) * above * here * (1.0 - far);
#endif
    // Below the deck: uplights at the pier feet.
    float qs = (fract((q.x + 97.5) / 65.0 + 0.5) - 0.5) * 65.0;
    if (abs(qs) < 14.0 && abs(q.x) < 130.0 && q.z < 0.0) {
      vec3 d = vec3(-qs, sign(q.y) * 4.4 - q.y, -10.2 - q.z);
      float r2 = dot(d, d);
      L += HX_WARM * hxLit(N, V, hxDir(d, across), polish * 0.6) * 14.0 / (r2 + 3.0);
    }
    // Bounce from the lit deck onto faces turned toward it, and a trace of ambient.
    float bounce = max(dot(N, normalize(-across * q.y * 0.5 + vec3(0.0, -max(q.z, 0.2), 0.0))), 0.0);
    vec3 bounceC = mix(HX_WHITE, hxHue(q.x), 0.35 + 0.4 * min(zn.x, 1.0));
    L += bounceC * bounce * 0.16 * exp(-max(q.z, 0.0) / 4.0) * above * here;
    L += mix(vec3(0.6, 0.56, 0.58), hxHue(q.x), 0.4 * above * here) * (0.04 + 0.12 * far);
    emit += col * L * resp;
    if (lmU0.y > 0.0) {
      // Tight spill of each LED on its own tube.
      float per = lmU0.y;
      float c = (fract(vLmUv.x / per + 0.5) - 0.5) * per;
      float id = floor(vLmUv.x / per + 0.5);
      float rr = lmH(vec2(id, vLmInfo.z * 7.0));
      float outward = 0.35 + 0.65 * smoothstep(-0.3, 0.8, dot(N, normalize(across * q.y + vec3(0.0, q.z - 2.3, 0.0) + 1e-3)));
      float halo = exp(-abs(c) / 0.16) * outward;
      float kk = mix(halo, 0.09, smoothstep(0.3, 1.5, px));
      emit += hxHue(q.x + rr * 20.0) * kk * (0.5 + 0.5 * rr) * (1.0 + 2.0 * far) * smoothstep(0.6, 1.2, q.z);
    }
  }
} else if (role == 2 || role == 3) {
  // Exposed aggregate. On the arc q is used; on links uv = (along, across) and phase = half width.
  bool arc = role == 2;
  float u = arc ? q.x : vLmUv.x, v = arc ? q.y : vLmUv.y;
  float hw = arc ? ${f(HALF)} : vLmInfo.z;
  vec2 gp = W.xz - vec2(848.0, -492.0);
  float nearK = 1.0 - smoothstep(0.003, 0.012, px);
  float midK = 1.0 - smoothstep(0.01, 0.05, px);
  vec2 gq = mat2(0.8, 0.6, -0.6, 0.8) * gp;
  float gA = lmN(gp * 110.0), gB = lmN(gq * 45.0);
  float grain = (gA - 0.5) * 0.6 * nearK + (gB - 0.5) * 0.35 * midK + (lmN(gq * 9.0) - 0.5) * 0.1;
  float mottle = lmN(gp * 0.35) * 0.6 + lmN(gq * 1.7) * 0.4;
  col *= (1.0 + grain) * (0.94 + 0.12 * mottle);
  // Foot traffic polishes the middle; dirt collects along the kerbs.
  float worn = exp(-v * v / 3.5) * (0.7 + 0.6 * lmN(vec2(u * 0.2, v * 1.5)));
  float edgeD = max(hw - abs(v), 0.0);
  float dirt = exp(-edgeD / (0.25 + 0.35 * lmN(vec2(u * 0.8, sign(v) * 3.0))));
  col *= (1.0 + 0.07 * worn) * (1.0 - 0.25 * dirt);
  roughnessFactor = clamp(0.88 + (gA - 0.5) * 0.2 * nearK - 0.16 * worn + 0.05 * dirt, 0.5, 1.0);
#if LM_TIER >= 2
  // Individual stones catch the light.
  vec2 st = gp * 160.0;
  float sh = lmH(floor(st));
  col *= 1.0 + (sh - 0.5) * 0.35 * nearK;
  roughnessFactor -= step(0.93, sh) * 0.35 * nearK;
  normal = normalize(normal + (lmTg * (gA - 0.5) + lmBt * (gB - 0.5)) * 0.25 * midK);
#endif
  // Dark diagonal joints.
  float per = 13.54;
  float chev = u + v * 1.25;
  float band = hxLine(chev, per, 0.09, px);
  float inside = 1.0 - smoothstep(hw - 0.1, hw + 0.1, abs(v));
  band *= inside;
  float slab = lmH(vec2(floor(chev / per), 4.0));
  col *= 0.94 + 0.12 * slab;
  // Scuffs along the walking line.
  float scuff = smoothstep(0.7, 0.95, lmN(vec2(u * 1.2, v * 14.0))) * worn * midK;
  col *= 1.0 - 0.12 * scuff;
  col = mix(col, vec3(0.055, 0.057, 0.062), band * 0.75);
  roughnessFactor = mix(roughnessFactor + (slab - 0.5) * 0.06, 0.7, band);
  lmScanMask = 1.0 - band;
  float ao = mix(0.6, 1.0, smoothstep(0.0, 0.6, abs(hw - abs(v))));
  lmAO *= ao;
#ifdef SR_LIT
  srSkyVis *= ao;
#endif
  col *= mix(0.82, 1.0, ao);
  if (gain > 0.0) {
    // Small lights in the kerb every 5.4 m.
    float kc = (fract(u / 5.4167) - 0.5) * 5.4167;
    float kerb = exp(-(kc * kc) / 0.5 - edgeD / 0.8) * inside;
    vec3 L;
    if (arc) {
      float zone = hxZone(q.x).x;
      L = HX_WHITE * (hxLamps(q, N, across) * 0.75 * inLen + kerb * 0.4 * inLen + 0.06) + hxHue(q.x) * zone * 0.16 * onArc;
      L += HX_WHITE * (1.0 - onArc) * 0.15;
    } else {
      float c = (fract(u / 10.0) - 0.5) * 10.0;
      float side = mod(floor(u / 10.0), 2.0) * 2.0 - 1.0;
      float d2 = c * c + (v - side * hw * 0.6) * (v - side * hw * 0.6);
      L = HX_WHITE * (0.08 + 0.8 * exp(-d2 / 12.0) + kerb * 0.5);
    }
    emit += col * L * 2.0 * ao;
  }
  // Red and green DNA lenses and white markers in the floor.
  if (arc && abs(q.x) < 130.0 && abs(v) < 3.0) {
    float cid = floor(u / 6.77);
    float cu = (cid + 0.5) * 6.77, cv = (lmH(vec2(cid, 9.0)) - 0.5) * 2.6;
    for (int i = 0; i < 2; i++) {
      vec2 d = vec2(u - cu - float(i) * 0.9, v - cv - float(i) * 0.5);
      float r = length(d), rad = 0.055;
      float m = 1.0 - smoothstep(rad, rad + px, r);
      float ring = (1.0 - smoothstep(rad + 0.03, rad + 0.03 + px, r)) - m;
      col = mix(col, vec3(0.45), clamp(ring, 0.0, 1.0) * midK);
      col = mix(col, vec3(0.15), m);
      roughnessFactor = mix(roughnessFactor, 0.2, m);
      lmScanMask *= 1.0 - m;
      bool dna = mod(cid, 2.0) < 0.5;
      vec3 lc = dna ? (i == 0 ? vec3(1.0, 0.16, 0.1) : vec3(0.2, 1.0, 0.4)) : HX_WHITE;
      emit += lc * (m * 2.0 + exp(-r * 7.0) * 0.08);
    }
  }
} else if (role == 4 || role == 12) {
  // Board-marked concrete with rain streaks and a soiled base.
  float vert = 1.0 - abs(N.y);
  float along = W.x + W.z;
  float streak = lmN(vec2(along * 2.2, W.y * 0.22)) * lmN(vec2(along * 0.4, W.y * 0.1 + 3.0));
  col *= 1.0 - 0.25 * smoothstep(0.15, 0.6, streak) * vert;
  col *= mix(0.68, 1.0, smoothstep(3.8, 5.2 + 0.6 * lmN(vec2(along * 0.7, 2.0)), W.y));
  roughnessFactor = clamp(roughnessFactor - 0.1 * streak * vert, 0.5, 1.0);
  float joint = max(hxLine(along, 2.4, 0.012, px), hxLine(W.y - 0.3, 1.2, 0.01, px)) * vert;
  col *= 1.0 - 0.3 * joint;
  col *= 0.95 + 0.1 * lmH(floor(vec2(along / 2.4, (W.y - 0.3) / 1.2)));
  roughnessFactor = clamp(roughnessFactor + (lmN(vec2(along, W.y) * 3.0) - 0.5) * 0.12, 0.5, 1.0);
  if (gain > 0.0) {
    float c = (fract(along / 8.0) - 0.5) * 8.0;
    float scallop = exp(-c * c / 1.5) * exp(-max(W.y - 4.0, 0.0) / 2.5);
    vec3 L = HX_WARM * (t5.z * (0.08 + 1.4 * scallop * vert));
    emit += col * L;
  }
} else if (role == 5) {
  // Pile caps: panel joints, run-off streaks and a tide stain.
  float along = W.x * 0.8 + W.z;
  float vert = 1.0 - abs(N.y);
  float joint = hxLine(along, 1.7, 0.015, px) * vert;
  col *= 1.0 - 0.35 * joint;
  float run = lmN(vec2(along * 5.0, W.y * 0.6)) * vert;
  col *= 1.0 - 0.2 * smoothstep(0.5, 0.9, run);
  float tide = 1.0 - smoothstep(1.1, 1.8 + 0.3 * lmN(vec2(along, 1.0)), W.y);
  col = mix(col, col * vec3(0.45, 0.45, 0.38), tide * 0.8);
  roughnessFactor = mix(roughnessFactor, 0.35, tide);
  if (gain > 0.0) {
    float qs = (fract((q.x + 97.5) / 65.0 + 0.5) - 0.5) * 65.0;
    float pool = exp(-abs(abs(q.y) - 4.4) / 2.5 - abs(qs) / 4.0);
    vec3 L = HX_WARM * (0.12 + 0.8 * pool) * (1.0 - 0.6 * tide);
    emit += col * L;
  }
} else if (role == 6) {
  emit += t3.rgb * vLmInfo.y;
} else if (role == 7) {
  // Short light segments in the deck edge, one per bay.
  float seg = hxLine(vLmUv.x, 5.4167, 0.35, px);
  emit += t3.rgb * vLmInfo.y * seg * (1.0 + 2.0 * far);
} else if (role == 8) {
  // Grind rail: brushed steel with a faint marker every few metres.
  float mark = hxLine(vLmUv.x, 4.0, 0.5, px);
  roughnessFactor = 0.38 + 0.12 * lmN(vec2(vLmUv.x * 2.0, vLmUv.y * 20.0));
  emit += t3.rgb * vLmInfo.y * (0.25 + 0.75 * mark);
} else if (role == 9) {
  vec3 c, L; float cover, frame;
  hxCanopy(vLmUv, vLmInfo.z, px, t5.y, col, c, cover, frame, L);
  col = mix(c * (0.8 + 0.5 * cover), vec3(0.3), frame * 0.7);
  emit += (L + 0.08 * far * hxHue(q.x)) * (1.0 - 0.8 * frame) * vLmInfo.y * 1.1;
} else if (role == 11) {
  // Guidance chevrons on the fork barrier. uv in metres.
  float c = fract((vLmUv.x + abs(vLmUv.y - 0.5) * 0.9) / 1.2);
  float m = step(c, 0.45);
  col = mix(vec3(0.3, 0.08, 0.07), vec3(0.55, 0.54, 0.52), m);
  emit += col * 0.3;
} else if (role == 13) {
  // Information plate. uv in 0..1: a header bar over lines of small print.
  vec2 t = vLmUv;
  float head = step(0.78, t.y) * step(t.y, 0.92);
  float row = floor(t.y * 14.0);
  float len = 0.45 + 0.4 * lmH(vec2(row, vLmInfo.z));
  float ink = step(0.45, fract(t.y * 14.0)) * step(t.x, len) * step(0.15, t.y) * step(t.y, 0.72);
  ink = mix(ink, 0.2 * step(0.15, t.y) * step(t.y, 0.72), smoothstep(0.01, 0.05, px));
  float box = step(0.1, t.x) * step(t.x, 0.9);
  col = mix(vec3(0.62, 0.62, 0.6), vec3(0.08, 0.09, 0.1), ink * box * 0.8);
  col = mix(col, vec3(0.06, 0.16, 0.2), head * box);
  emit += col * 0.12;
} else if (role == 14) {
  // Painted fittings: scuffed edges and dust.
  float n = lmN(vec2(W.x + W.z, W.y) * 8.0);
  col *= 0.92 + 0.14 * n;
  roughnessFactor = clamp(roughnessFactor + (n - 0.5) * 0.25, 0.3, 1.0);
  emit += col * 0.25;
}
diffuseColor.rgb = col;
totalEmissiveRadiance += emit * gain;
`;

const LIT = /* glsl */ `
reflectedLight.indirectSpecular *= hxSpecK;
reflectedLight.directSpecular *= hxSunK;
`;

const GLASS = /* glsl */ `
int role = int(t5.x + 0.5);
vec3 W = vLmWorld;
float px = max(length(fwidth(W)) * 0.7, 1e-4);
float gain = hxGain();
vec3 Vv = normalize(vViewPosition);
float ndv = clamp(abs(dot(lmN0, Vv)), 0.0, 1.0);
float fr = pow(1.0 - ndv, 5.0);
if (role == 9) {
  vec3 c, L; float cover, frame;
  hxCanopy(vLmUv, vLmInfo.z, px, t5.y, vLmColor.rgb, c, cover, frame, L);
  vec2 id = floor(hxRibbon(vLmUv) / vec2(2.708, 2.4));
  float clearK = (1.0 - cover) * (1.0 - frame) * (1.0 - t5.y);
  normal = normalize(lmN0 + (lmTg * (lmH(id + 1.7) - 0.5) + lmBt * (lmH(id + 5.3) - 0.5)) * 0.02 * clearK);
  diffuseColor.rgb = mix(c, vec3(0.3, 0.31, 0.32), frame);
  diffuseColor.a = clamp(mix(0.1 + cover * 0.8 + fr * 0.4, 1.0, frame), 0.0, 1.0);
  roughnessFactor = mix(mix(0.1 + 0.08 * lmH(id + 8.1), 0.45, cover * cover), 0.45, frame);
  metalnessFactor = mix(0.1 * clearK, 0.5, frame);
  hxRefl = clearK * (0.2 + 0.8 * fr);
  totalEmissiveRadiance += L * (1.0 - 0.85 * frame) * vLmInfo.y * (0.6 + cover) * 1.2 * gain;
  diffuseColor.a = mix(diffuseColor.a, max(diffuseColor.a, 0.5), uLmNight);
} else {
  // Balustrade glass: clear with a faint green edge and hand smudges near the rail.
  float h = vLmUv.y;
  float seam = hxLine(vLmUv.x, 1.354, 0.01, px);
  float pane = floor(vLmUv.x / 1.354);
  float smudge = smoothstep(0.55, 0.9, lmN(vLmUv * vec2(2.5, 4.0))) * smoothstep(0.3, 0.9, h);
  float grime = exp(-h * 8.0);
  normal = normalize(lmN0 + lmTg * (lmH(vec2(pane, 2.0)) - 0.5) * 0.015);
  diffuseColor.a = clamp(0.08 + fr * 0.55 + seam * 0.2 + smudge * 0.04 + grime * 0.1, 0.0, 0.85);
  roughnessFactor = 0.06 + 0.06 * lmH(vec2(pane, 6.0)) + 0.14 * smudge + 0.25 * grime;
  hxRefl = (0.4 + 0.8 * fr) * (1.0 - 0.5 * smudge);
}
`;

// Keep reflections visible through clear panes.
const GLASS_LIT = /* glsl */ `
reflectedLight.indirectSpecular *= 1.0 + hxRefl;
`;

let opaque: THREE.Material | undefined, glass: THREE.Material | undefined;
const mats = () => {
  opaque ??= extendUber({ id: 'helix-r3b', pars: PARS + STEEL + CANOPY + FIT_PARS, code: CODE + FIT_CODE, lit: LIT + FIT_LIT, uniforms: fitUniforms });
  glass ??= extendUber({ id: 'helix-r3b-glass', pass: 'glass', pars: PARS + 'float hxRefl = 0.0;\n' + CANOPY + FIT_GLASS_PARS, code: GLASS + FIT_GLASS, lit: GLASS_LIT + FIT_GLASS_LIT, uniforms: fitUniforms });
  return { opaque, glass };
};

interface P { a?: number; b?: number }
/** Surface on the shared Helix shader. a and b are role parameters. */
function sf(role: Role, spec: SurfaceSpec, p: P = {}, clear = false): Surface {
  const m = mats();
  return surface({
    variation: 0.1, grime: 0, ...spec, shift: ROLE[role],
    glow: { color: 0xffffff, intensity: 0, ...spec.glow, mode: 'emit', base: p.a ?? 0, reach: p.b ?? 0 },
    uber: clear ? m.glass : m.opaque,
  });
}

export function materials(lod: number) {
  const far = lod === 2;
  const steel = (kind: keyof typeof KIND, color: number, rough: number, metal: number, polish: number, resp: number, depth: number, led = 0) =>
    sf('steel', {
      color, roughness: far ? 0.45 : rough, metalness: far ? 0.5 : metal, variation: 0.05, params: [polish, led, resp, depth, KIND[kind]],
      ...(!far ? { scan: 'metal-brushed' as const, scanStrength: polish < 0.7 ? 0.6 : 0.35, scanMacro: 0.3 } : {}),
    });
  const lamp = (color: number, i: number, body = 0x8a8c90) => sf('lamp', { color: body, roughness: 0.5, glow: { color, intensity: i } });
  const canopy = (color: number, mesh: boolean) => lod === 0
    ? sf('canopy', { color, opacity: 0.5, roughness: 0.2 }, { a: mesh ? 1 : 0 }, true)
    : sf('canopy', { color, roughness: 0.25, metalness: 0.3 }, { a: mesh ? 1 : 0 });
  const agg = { scan: 'granite' as const, scanScale: 1.6, scanStrength: 1.0, scanMacro: 0.4 };
  const conc = { scan: 'concrete' as const, scanStrength: 0.9, scanMacro: 0.7 };
  return {
    outer: steel('outer', far ? 0xa9adb1 : 0xc2c3c4, lod ? 0.32 : 0.28, lod ? 0.8 : 0.95, 1, 1.0, 0, LED_PITCH),
    lower: steel('lower', 0xb8b8b8, 0.32, 0.95, 0.8, 1.0, 0.3),
    inner: steel('inner', 0xa6a8aa, 0.44, 0.85, 0.3, 1.1, 0.6),
    strut: steel('strut', 0xa0a2a4, 0.4, 0.85, 0.45, 1.1, 0.8),
    cable: steel('cable', 0x8e9092, 0.45, 0.8, 0.3, 0.8, 0.8),
    node: steel('node', 0xaaaaaa, 0.36, 0.9, 0.6, 0.9, 0.3),
    pier: steel('pier', 0xbcbcbb, 0.3, far ? 0.5 : 0.95, 0.9, 1.0, 0),
    trim: steel('trim', 0xa8a9aa, 0.38, 0.85, 0.5, 1.0, 0.3),
    fascia: steel('fascia', 0xaaa9a7, 0.42, 0.8, 0.5, 0.6, 0.2),
    deck: sf('deck', { color: 0x676c78, roughness: 0.85, ...agg, bake: { keep: 0.7 } }),
    ramp: sf('ramp', { color: 0x6c6f77, roughness: 0.85, ...agg, bake: { keep: 0.7 } }),
    concrete: sf('concrete', { color: 0xa09d96, roughness: 0.9, variation: 0.2, ...conc }, { b: 0.5 }),
    soffit: sf('soffit', { color: 0x6a6966, roughness: 0.9, ...conc, bake: { density: 0.5 } }, { b: 0.3 }),
    cap: sf('cap', { color: 0xc6c3bb, roughness: 0.7, variation: 0.12, scan: 'cast-stone', scanStrength: 0.7, bake: { keep: 0.75 } }),
    rubber: sf('concrete', { color: 0x34353a, roughness: 0.8 }, { b: 0.1 }),
    glass: sf('steel', { color: 0xa4b6b3, roughness: 0.06, metalness: 0.3, opacity: 0.15 }, {}, true),
    canopy: canopy(0x7e93a0, false),
    mesh: canopy(0x9a9fa4, true),
    led: lamp(MAGENTA, 3),
    led2: lamp(VIOLET, 3),
    white: lamp(0xfff0e0, 3),
    warm: lamp(0xffc890, 3),
    edge: sf('edge', { color: 0x8a8c8e, roughness: 0.4, glow: { color: 0xfff1e4, intensity: 1.6 } }),
    rail: sf('rail', { color: 0xa8a8ae, roughness: 0.4, metalness: 0.8, glow: { color: 0xc8b8e8, intensity: 0.35 } }),
    sign: sf('sign', { color: 0xa0a09c, roughness: 0.55 }),
    paint: sf('paint', { color: 0x4a4e50, roughness: 0.6, scan: 'metal-painted', scanStrength: 0.6 }),
    housing: sf('paint', { color: 0x8d8f8e, roughness: 0.65, scan: 'metal-painted', scanStrength: 0.6 }),
    guide: sf('guide', { color: 0xffffff, roughness: 0.5 }),
  };
}
export type Mats = ReturnType<typeof materials>;
