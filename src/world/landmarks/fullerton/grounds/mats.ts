// Surfaces of the grounds. One extended kit material adds rustication, laid paving, fabric seams, lattice,
// pool water and interior light; scans and baked light come from the shared kit layer.
import { extendUber, surface, type BakeSurface, type Lod, type ScanId, type Surface, type SurfaceSpec } from '../../_kit/kit';
import { M } from '../geom';
import { S } from '../masonry';
import { ORIGIN, eastF } from '../plan';
import { BAY_LIGHT, BAYW, BEAM, BUFFET, CANOPY, FRONT, GZ, NBAY, PATH, PE, PENDANTS, PL, ROOM, UPLIGHTS } from './layout';

const f = (n: number) => n.toFixed(4);
const v2 = (p: readonly number[]) => `vec2(${f(p[0])}, ${f(p[1])})`;
/** Medium on a kit without quality tiers. */
const TIER = /* glsl */`
#ifndef LM_TIER
#define LM_TIER 1
#endif
`;
const MID = (CANOPY.o0 + CANOPY.o1) / 2;

const PARS = TIER + /* glsl */`
float grFab = 0.0;
float grCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  vec2 i = floor(s) * (hi - lo) + min(fract(s), hi - lo);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float grIn = 0.0;
float grFbm(vec2 p) { return lmN(p) * 0.55 + lmN(p * 2.3 + 7.1) * 0.3 + lmN(p * 5.1 + 3.3) * 0.15; }
// Position and direction in the podium's front frame.
vec3 grFront(vec2 d, float y) { return vec3(dot(d, vec2(${f(FRONT.d[0])}, ${f(FRONT.d[1])})), y, dot(d, vec2(${f(FRONT.n[0])}, ${f(FRONT.n[1])}))); }
vec3 grLocal(vec3 w) { vec3 p = w - vec3(${ORIGIN.map(f).join(', ')}); return grFront(p.xz - vec2(${f(FRONT.o[0])}, ${f(FRONT.o[1])}), p.y); }
float grLamp(vec3 p, vec3 n, vec3 l, float r) {
  vec3 d = l - p;
  float q = dot(d, d) / (r * r);
  return (0.2 + 0.8 * max(dot(n, normalize(d)), 0.0)) / ((1.0 + q) * (1.0 + q));
}
vec2 grEast(vec3 w) { vec2 q = (w - vec3(${ORIGIN.map(f).join(', ')})).xz - ${v2(eastF.o)}; return vec2(dot(q, ${v2(eastF.d)}), dot(q, ${v2(eastF.n)})); }
// Strength, warmth and offset of the light in each restaurant bay.
vec3 grBay(float k) {
${BAY_LIGHT.slice(0, -1).map((l, i) => `  if (k < ${f(i + 0.5)}) return vec3(${l.map(f).join(', ')});`).join('\n')}
  return vec3(${BAY_LIGHT[NBAY - 1].map(f).join(', ')});
}
vec3 grHue(float w) { return mix(vec3(1.0, 0.78, 0.56), vec3(1.0, 0.56, 0.24), w); }
float grBeam(float x) { return ${f(BEAM.z)} + ${f(BEAM.amp)} * sin((x - ${f(PE)}) * ${f((Math.PI * 2) / BEAM.len)}); }
// Light from the fittings of the restaurant and the two lobbies, evaluated per pixel so pools stay crisp.
vec3 grPools(vec3 p, vec3 n) {
  if (p.x < ${f(PE)} || p.x > ${f(PL - PE)}) {
    float cx = p.x < ${f(PE)} ? ${f(PE / 2)} : ${f(PL - PE / 2)};
    return grHue(0.5) * 0.9 * (grLamp(p, n, vec3(cx, 3.3, -2.6), 2.0) + grLamp(p, n, vec3(cx, 3.3, -5.6), 2.0));
  }
  vec3 L = vec3(0.0);
  float u = (p.x - ${f(PE)}) / ${f(BAYW)};
  float bay = clamp(floor(u), 0.0, ${f(NBAY - 1)});
  for (int i = -1; i <= 1; i++) {
    float k = bay + float(i);
    if (k < 0.0 || k > ${f(NBAY - 1)}) continue;
    vec3 B = grBay(k);
    float x = ${f(PE)} + (k + 0.5) * ${f(BAYW)} + B.z;
    float l = 2.2 * grLamp(p, n, vec3(x, ${f(PENDANTS[0][0] - 0.4)}, ${f(PENDANTS[0][1])}), 1.35)
      + 1.6 * grLamp(p, n, vec3(x - 2.0 * B.z, ${f(PENDANTS[1][0] - 0.4)}, ${f(PENDANTS[1][1])}), 1.3);
    // Downlights over the buffet counter, cooler than the dining light.
    float dz = (p.z - ${f(BUFFET.counter)}) / 0.9, dx = (p.x - x) / 1.5;
    float buf = exp(-dz * dz - dx * dx) * (0.35 + 0.65 * max(n.y, n.z)) * smoothstep(3.6, 1.6, p.y);
    L += (grHue(B.y) * l + grHue(B.y * 0.4) * buf * 1.5) * B.x;
  }
  // Wall washers behind the buffet, switched unevenly.
  float wx = (p.x - ${f(PE)}) / ${f(BAYW / 3)};
  float dx = (fract(wx) - 0.5) * ${f(BAYW / 3)}, drop = max(4.2 - p.y, 0.0);
  float spread = 0.14 + drop * 0.28, dz = (p.z - ${f(ROOM.back)}) / 0.7;
  float on = step(1.0 - 0.55 * grBay(bay).x, lmH(vec2(floor(wx), 4.0)));
  vec3 here = grBay(bay);
  L += grHue(here.y) * here.x * on * 2.6 * exp(-dx * dx / (spread * spread) - dz * dz) * smoothstep(0.0, 0.4, drop) * exp(-drop / 2.2);
  // Deep falloff between the bays.
  float between = abs(fract(u) - 0.5) * 2.0;
  return L * mix(1.2, 0.25, smoothstep(0.3, 1.0, between));
}
// Light reaching the canopy membrane from the uplights and pendants beneath it.
float grCanopy(vec3 w) {
  vec2 p = grEast(w);
  float L = 0.0;
  vec2 d;
${CANOPY.peaks.map((s) => `  d = p - ${v2([s, MID])}; L += 1.0 * exp(-dot(d, d) / 10.0);`).join('\n')}
${UPLIGHTS.slice(0, 4).map((u) => `  d = p - ${v2([u[0], u[2]])}; L += 0.6 * exp(-dot(d, d) / 3.0);`).join('\n')}
  return L;
}
`;

// lmU0: x mode, y interior light, z/w mode parameters. lmU1: x translucency, y fallback night light, z weathering, w masonry.
const CODE = /* glsl */`
int gm = int(lmU0.x + 0.5);
vec3 alb = diffuseColor.rgb;
vec2 uv = vLmUv;
vec2 fw = max(fwidth(uv), vec2(1e-4));
float px = max(fw.x, fw.y);
vec2 bump = vec2(0.0);
float occ = 1.0;
float wall = 1.0 - smoothstep(0.5, 0.8, abs(lmWorldN.y));
vec3 emit = totalEmissiveRadiance;
// Outdoor fittings are warm white; hold that hue, which compression otherwise smears in dim areas.
// Indoors the hue follows the fittings of each bay.
float baked = dot(lmBakeLight, vec3(0.2126, 0.7152, 0.0722));
vec3 hueB = vec3(1.3, 0.94, 0.64);
if (lmU0.y > 0.0) {
  vec3 h = grHue(grBay(clamp(floor((grLocal(vLmWorld).x - ${f(PE)}) / ${f(BAYW)}), 0.0, ${f(NBAY - 1)})).y);
  hueB = h / dot(h, vec3(0.2126, 0.7152, 0.0722));
}
lmBakeLight = hueB * baked;
bool masonry = lmU1.w > 0.5;

if (gm == 2) {
  // Laid paving and wicker. t1.xy is the unit size.
  vec2 cs = t1.xy;
  float cy = uv.y / cs.y, row = floor(cy);
  float cx = uv.x / cs.x + mod(row, 2.0) * 0.5 + lmH(vec2(row, 3.0)) * 0.25;
  vec2 id = vec2(floor(cx), row), f = vec2(fract(cx), fract(cy));
  float r = lmH(id + 11.0), r2 = lmH(id + 5.0);
  float aa = 1.0 - smoothstep(0.12, 0.6, px / min(cs.x, cs.y));
  float jw = lmU0.z;
  float joint = max(grCov(cy, -jw / cs.y, jw / cs.y, fw.y / cs.y), grCov(cx, -jw / cs.x, jw / cs.x, fw.x / cs.x));
  alb *= 1.0 + (r - 0.5) * lmU0.w * aa;
  alb *= mix(vec3(1.0), lmU0.w > 0.2 ? vec3(1.1, 0.99, 0.88) : vec3(1.04, 1.0, 0.95), r2 * aa);
  alb *= 1.0 - joint * 0.42;
  occ *= 1.0 - joint * 0.5;
  roughnessFactor = clamp(roughnessFactor + (r2 - 0.5) * 0.1 * aa, 0.05, 1.0);
  vec2 e = (vec2(lessThan(f, vec2(0.5))) * f + vec2(greaterThanEqual(f, vec2(0.5))) * (f - 1.0)) * cs;
  vec2 bev = (1.0 - smoothstep(vec2(0.0), vec2(0.025 + px), abs(e))) * aa;
  bump = -sign(e) * bev * 0.45;
  if (cs.x > 0.2) {
    bump += (vec2(r, r2) - 0.5) * 0.05 * aa;
    // Foot traffic wears the walking lines: along the front, out to the steps and through the pergola.
    // Grime settles along the joints.
    float rim = (1.0 - smoothstep(0.0, 0.09, min(abs(e.x), abs(e.y)))) * aa;
    vec2 ep = grEast(vLmWorld);
    float wob = (grFbm(ep * 0.35 + 11.0) - 0.5) * 1.4;
    float line = abs(ep.y - 2.7 + wob);
    if (ep.y > 4.5) line = min(abs(ep.x - ${f(PATH[0][0])} + wob + (ep.y - 14.0) * 0.1), abs(ep.y - 12.6 + wob) + 0.3 * step(22.0, ep.x));
    float worn = vLmWorld.y < 6.0 ? 1.0 - smoothstep(0.3, 1.1, line) : 0.0;
    alb *= (1.0 - 0.1 * rim) * (0.95 + 0.1 * worn);
    roughnessFactor = clamp(roughnessFactor + 0.1 * rim - 0.04 * worn + 0.15 * joint, 0.6, 1.0);
#if LM_TIER >= 2
    float fine = 1.0 - smoothstep(0.004, 0.015, px);
    vec2 q = uv * 38.0 + r * 50.0;
    float g1 = lmN(q), g2 = lmN(q + 7.3);
    bump += (vec2(g1, g2) - 0.5) * 0.35 * fine;
    alb *= 1.0 + (g1 - 0.5) * 0.16 * fine;
    // Occasional hairline cracks.
    float crack = step(0.93, r2) * (1.0 - smoothstep(0.0, 0.006 + px, abs((f.x - f.y + (lmN(uv * 9.0) - 0.5) * 0.25) * cs.y)));
    alb *= 1.0 - 0.35 * crack * aa;
#endif
  }
} else if (gm == 12) {
  // Rusticated courses laid like the hotel base: 1.05 m courses from 0.75 m, 1.6 m blocks. lmU0.z draws the channels.
  float cy = (vLmWorld.y - 4.75) / 1.05, row = floor(cy);
  float cx = uv.x / 1.6 + mod(row, 2.0) * 0.5;
  float r = lmH(vec2(floor(cx), row));
  float aa = 1.0 - smoothstep(0.15, 0.7, px);
  alb *= mix(1.0, (1.0 + (r - 0.5) * 0.14 * aa) * (1.0 - 0.25 * grCov(cx, -0.006, 0.006, fw.x / 1.6)), wall);
  if (lmU0.z > 0.5) {
    float g = grCov(cy, -0.035, 0.035, fw.y / 1.05) * wall;
    alb *= 1.0 - 0.5 * g; occ *= 1.0 - 0.5 * g;
    float dy = fract(cy) - step(0.5, fract(cy));
    bump.y = -sign(dy) * (1.0 - smoothstep(0.025, 0.08, abs(dy))) * 0.7 * aa * wall;
  }
} else if (gm == 3) {
  // Tensile membrane. uv.x runs across the welded panels, uv.y up the slope.
  float c = uv.x / lmU0.z;
  float seam = grCov(c, -0.03 / lmU0.z, 0.03 / lmU0.z, fw.x / lmU0.z);
  alb *= 1.0 - seam * 0.14;
  alb *= 0.96 + 0.07 * lmH(vec2(floor(c), 2.0));
  float cr = lmN(vec2(uv.x * 3.0, uv.y * 0.45)) * 0.6 + lmN(vec2(uv.x * 7.0, uv.y * 0.9)) * 0.4;
  float stain = grFbm(uv * vec2(1.4, 0.35) + 4.0);
  alb *= (0.95 + 0.08 * cr) * (1.0 - 0.1 * smoothstep(0.5, 0.8, stain));
  // Run-off collects toward the eave.
  alb *= mix(vec3(0.86, 0.85, 0.82), vec3(1.0), smoothstep(0.0, 1.2 + stain, uv.y));
  roughnessFactor = clamp(roughnessFactor + (stain - 0.5) * 0.3, 0.3, 1.0);
  bump.x = (cr - 0.5) * 0.3;
#if LM_TIER >= 2
  float fine = 1.0 - smoothstep(0.01, 0.04, px);
  float wr = lmN(vec2(uv.x * 9.0 + uv.y * 2.0, uv.y * 1.5));
  bump += vec2(wr - 0.5, (lmN(uv * vec2(4.0, 6.0)) - 0.5) * 0.6) * 0.5 * fine;
  alb *= 1.0 - 0.08 * grCov(c, 0.05, 0.06, fw.x / lmU0.z);
#endif
} else if (gm == 11) {
  // Turned balusters painted for distance. lmU0.z is the pitch; vLmInfo.z the foot height.
  float c = uv.x / lmU0.z, x = fract(c) - 0.5, y = clamp((vLmWorld.y - 4.0 - vLmInfo.z) / lmU0.w, 0.0, 1.0);
  float hw = mix(0.36, 0.16, smoothstep(0.3, 0.7, y)) + 0.12 * smoothstep(0.85, 0.95, y);
  float bars = grCov(c, 0.5 - hw, 0.5 + hw, fw.x / lmU0.z);
  float aa = 1.0 - smoothstep(0.15, 0.5, fw.x / lmU0.z);
  float side = clamp(x / hw, -1.0, 1.0);
  alb = mix(t2.rgb, alb * (1.0 - 0.3 * side * side * aa), bars);
  occ = mix(0.5, 1.0, bars);
  bump.x = side * 0.8 * aa * bars;
} else if (gm == 4) {
  // Painted lattice for distant screens and balustrades.
  vec2 q = lmU0.w > 0.5 ? vec2(uv.x + uv.y, uv.x - uv.y) * 0.7071 : uv;
  vec2 c = q / lmU0.z, w = fw / lmU0.z;
  float bars = max(grCov(c.x, 0.0, 0.3, w.x), grCov(c.y, 0.0, 0.3, w.y));
  alb = mix(t2.rgb, alb, bars);
  occ = mix(0.5, 1.0, bars);
} else if (gm == 5) {
  // Pool: mixed blue mosaic seen through moving water.
  vec3 V = normalize(vViewPosition);
  vec2 par = vec2(dot(-V, lmTg), dot(-V, lmBt)) / max(dot(V, lmN0), 0.3);
  vec2 rip = vec2(lmN(uv * 1.3 + uLmTime * 0.4), lmN(uv * 2.1 - uLmTime * 0.5)) - 0.5;
  vec2 fl = uv + par * 0.9 + rip * 0.12;
  float fine = 1.0 - smoothstep(0.02, 0.07, px);
  float mos = mix(0.5, lmH(floor(fl / 0.06)), fine) * 0.6 + lmN(fl * 5.0) * 0.4;
  float tile = max(grCov(fl.x / 0.06, 0.0, 0.12, fw.x / 0.06), grCov(fl.y / 0.06, 0.0, 0.12, fw.y / 0.06)) * fine;
  float caus = pow(1.0 - abs(lmN(fl * 1.6 + rip + uLmTime * 0.3) * 2.0 - 1.0), 6.0);
  alb = vLmColor.rgb * mix(vec3(0.7, 0.75, 0.95), vec3(1.35, 1.3, 1.05), mos) * (1.0 - 0.15 * tile) * (0.9 + 0.35 * caus);
  emit = vec3(0.2, 0.55, 1.0) * (0.35 + 0.5 * caus) * lmU0.z * uLmNight * uLmGlow;
  bump = rip * 0.12;
#if LM_TIER >= 2
  vec2 r2 = vec2(lmN(uv * 5.0 + uLmTime * 0.7), lmN(uv * 6.3 - uLmTime * 0.6)) - 0.5;
  bump += r2 * 0.1 * (1.0 - smoothstep(0.02, 0.08, px));
  float c2 = pow(1.0 - abs(lmN(fl * 2.7 - rip - uLmTime * 0.25) * 2.0 - 1.0), 8.0);
  alb *= 1.0 + 0.25 * c2;
#endif
  lmScanMask = 0.0;
} else if (gm == 6) {
  // Distant glazing: white joinery over a room seen in parallax.
  vec2 c = uv / t1.xy, w = fw / t1.xy;
  float bars = max(grCov(c.x, -0.06, 0.06, w.x), grCov(c.y, -0.05, 0.05, w.y));
  vec3 V = -normalize(vViewPosition);
  vec2 par = vec2(dot(V, lmTg), dot(V, lmBt)) / max(-dot(V, lmN0), 0.35);
  vec2 q = uv + par * 3.0;
  float hgt = clamp((q.y - 0.3) / 4.4, 0.0, 1.0);
  vec3 lp = grLocal(vLmWorld);
  float bu = (lp.x - ${f(PE)} + par.x * 2.0) / ${f(BAYW)};
  vec3 B = grBay(clamp(floor(bu), 0.0, ${f(NBAY - 1)}));
  float gap = abs(fract(bu) - 0.5) * 2.0;
  float pools = B.x * mix(1.5, 0.15, smoothstep(0.2, 1.0, gap));
  float furn = mix(0.3, 1.0, smoothstep(0.22, 0.34, hgt + 0.1 * lmN(q * 2.0)));
  // The dark woven ceiling closes the top of the room.
  float lid = mix(1.0, 0.3, smoothstep(0.72, 0.85, hgt));
  float room = (0.4 + 0.8 * hgt) * pools * furn * lid * (0.6 + 0.8 * grFbm(q * vec2(0.7, 1.2)));
  alb = mix(vLmColor.rgb * (0.35 + 0.6 * room), t2.rgb, bars);
  roughnessFactor = mix(0.08, 0.5, bars);
  metalnessFactor = 0.5 * (1.0 - bars);
  emit = (grHue(B.y) * room * lmU0.z * (1.0 - bars) + t2.rgb * vec3(0.22, 0.19, 0.15) * bars) * uLmNight * uLmGlow;
  lmScanMask = bars;
} else if (gm == 7) {
  // Boards.
  float c = uv.y / lmU0.z, row = floor(c);
  float u2 = uv.x / 2.4 + lmH(vec2(row, 1.0));
  float j = max(grCov(c, -0.04, 0.04, fw.y / lmU0.z), grCov(u2, -0.003, 0.003, fw.x / 2.4));
  float rb = lmH(vec2(floor(u2), row));
  alb *= (0.85 + 0.3 * rb) * (1.0 - 0.45 * j);
  roughnessFactor = clamp(roughnessFactor + (rb - 0.5) * 0.2 + 0.3 * j, 0.05, 1.0);
#if LM_TIER >= 2
  float fine = 1.0 - smoothstep(0.005, 0.02, px);
  float grain = lmN(vec2(u2 * 3.0, uv.y * 90.0));
  alb *= 1.0 + (grain - 0.5) * 0.25 * fine;
  bump.y = (grain - 0.5) * 0.2 * fine;
#endif
} else if (gm == 8) {
  // Foliage core.
  float n = grFbm(uv * 7.0), m = lmN(uv * 1.3);
  alb = vLmColor.rgb * (0.55 + 0.9 * n) * mix(vec3(0.85, 1.0, 0.9), vec3(1.15, 1.1, 0.8), m);
  occ = 0.6 + 0.5 * n;
  bump = (vec2(n, lmN(uv * 11.0)) - 0.5) * 1.4;
} else if (gm == 10) {
  // Framed painting.
  vec2 q = uv * 1.5;
  float n = grFbm(q), n2 = grFbm(q * 1.7 + 5.0);
  alb = mix(vLmColor.rgb * 0.5, mix(vec3(0.25, 0.32, 0.36), vec3(0.6, 0.42, 0.25), smoothstep(0.4, 0.6, n2)), smoothstep(0.35, 0.65, n));
} else if (gm == 9) {
  // Dishes laid out on the buffet.
  vec2 c = uv / vec2(0.45, 0.35), id = floor(c), d = (fract(c) - 0.5) * vec2(0.45, 0.35);
  float r = lmH(id), aa = 1.0 - smoothstep(0.03, 0.12, px);
  float dish = (1.0 - smoothstep(0.12, 0.15, length(d * vec2(0.8, 1.0)))) * step(0.15, r);
  vec3 food = mix(mix(vec3(0.5, 0.16, 0.05), vec3(0.6, 0.4, 0.1), fract(r * 7.0)), vec3(0.15, 0.3, 0.06), step(0.75, r));
  alb = mix(vLmColor.rgb, food * (0.7 + 0.6 * lmN(uv * 30.0)), mix(0.3, dish, aa));
} else if (gm == 13) {
  // Woven timber ceiling in front of the curved beam, plaster with downlights behind it.
  vec3 p = grLocal(vLmWorld);
  float inside = step(${f(PE)}, p.x) * step(p.x, ${f(PL - PE)});
  float woven = inside * step(grBeam(p.x), p.z);
  vec2 q = vec2(p.x + p.z, p.x - p.z) * 0.7071 / 0.16, id = floor(q), fq = fract(q);
  float aa = 1.0 - smoothstep(0.04, 0.16, px);
  float over = mod(id.x + id.y, 2.0);
  float across = mix(fq.x, fq.y, over), along = mix(fq.y, fq.x, over);
  float hole = step(0.5, mod(id.x, 2.0)) * step(0.5, mod(id.y, 2.0));
  float slat = (0.55 + 0.6 * sin(across * 3.1416)) * (0.8 + 0.3 * sin(along * 3.1416)) * (0.85 + 0.3 * lmH(vec2(mix(id.x, id.y, over), over)));
  vec3 timber = t2.rgb * mix(0.8, mix(slat, 0.15, hole), aa);
  vec2 c = p.xz / 1.6, d = (fract(c) - 0.5) * 1.6;
  float spot = (1.0 - smoothstep(0.05, 0.07 + px, length(d))) * step(0.35, lmH(floor(c) + 3.0));
  alb = mix(alb, timber, woven);
  emit += grHue(grBay(clamp(floor((p.x - ${f(PE)}) / ${f(BAYW)}), 0.0, ${f(NBAY - 1)})).y) * spot * 2.5 * mix(0.4, 1.0, uLmNight) * uLmGlow;
} else if (gm == 14) {
  // Patterned stone floor: diagonal slabs in two tones with small dark insets.
  vec3 p = grLocal(vLmWorld);
  vec2 q = vec2(p.x + p.z, p.x - p.z) * 0.7071 / 0.7, id = floor(q), fq = fract(q) - 0.5;
  float aa = 1.0 - smoothstep(0.08, 0.4, px);
  float r = lmH(id), chk = mod(id.x + id.y, 2.0);
  vec2 cn = abs(fq) - 0.5;
  float inset = 1.0 - smoothstep(0.1, 0.12 + px, max(-cn.x, -cn.y));
  float joint = max(grCov(q.x, -0.006, 0.006, px / 0.7), grCov(q.y, -0.006, 0.006, px / 0.7));
  float vein = grFbm(p.xz * vec2(2.0, 5.0) + r * 20.0);
  alb = mix(alb, t2.rgb, mix(0.5, chk, aa)) * (0.88 + 0.2 * vein + (r - 0.5) * 0.12 * aa);
  alb *= (1.0 - 0.7 * inset * aa) * (1.0 - 0.3 * joint);
  roughnessFactor = clamp(roughnessFactor + (r - 0.5) * 0.12 * aa + (vein - 0.5) * 0.15, 0.2, 1.0);
} else if (gm == 16) {
  // Worked metal: handling and oxidation vary its sheen. lmU0.z is the spread.
  float n = grFbm(uv * vec2(5.0, 3.0) + vLmWorld.xz * 0.7), s = lmN(uv * vec2(30.0, 4.0));
  roughnessFactor = clamp(roughnessFactor + ((n - 0.5) * 1.6 + (s - 0.5) * 0.4) * lmU0.z, 0.25, 0.9);
  alb *= 0.85 + 0.25 * n;
} else if (gm == 15) {
  // Glazed ceramic: pooling of the glaze and fine crazing.
  float n = grFbm(uv * vec2(9.0, 3.0));
  alb *= 0.8 + 0.4 * n;
  roughnessFactor = clamp(roughnessFactor + (n - 0.5) * 0.16, 0.05, 1.0);
}

// Weathering: damp at the foot of walls, streaks below ledges (vLmInfo.z = ledge height).
if (masonry) {
  // Same weathering as the hotel body, so the two read as one stone.
  float wth = lmU1.z, y = vLmWorld.y - 4.0;
  float macro = grFbm(uv * vec2(0.11, 0.15) + 2.0), mid = grFbm(uv * vec2(0.8, 0.65) + 7.0);
  alb *= 1.0 + ((macro - 0.5) * 0.26 + (mid - 0.5) * 0.13) * wth;
  roughnessFactor = clamp(roughnessFactor + (mid - 0.5) * 0.2 * wth, 0.05, 1.0);
  float near = 1.0 - smoothstep(0.04, 0.16, px);
  float col = lmN(vec2(uv.x * 5.0, 0.5)), len = 0.7 + 2.6 * lmN(vec2(uv.x * 2.5, 9.0));
  float thin = mix(0.5, lmN(vec2(uv.x * 11.0, y * 0.5)) * 0.6 + lmN(vec2(uv.x * 27.0, y * 1.5)) * 0.4, 0.3 + 0.7 * near);
  float streak = smoothstep(0.5, 0.85, col * 0.5 + thin * 0.5 + (lmN(vec2(uv.x * 1.2, y * 0.2)) - 0.5) * 0.3);
  float drip = vLmInfo.z > 0.0 ? exp(-max(vLmInfo.z - y, 0.0) / len) : 0.0;
  float foot = exp(-max(y, 0.0) / 0.8) * 0.7;
  float dirt = clamp((streak * (0.15 + 0.75 * drip) + foot) * wth * (0.7 + 0.6 * mid), 0.0, 0.8);
  alb = mix(alb, alb * vec3(0.6, 0.59, 0.57), dirt * wall);
  roughnessFactor = clamp(roughnessFactor + dirt * 0.1, 0.05, 1.0);
  alb *= mix(1.0, 0.92 + 0.1 * mid, smoothstep(0.6, 0.8, lmWorldN.y));
#if LM_TIER >= 2
  float fine = 1.0 - smoothstep(0.004, 0.018, px);
  float pit = smoothstep(0.78, 0.9, lmN(uv * 55.0)) * fine;
  alb *= 1.0 - 0.25 * pit;
  bump += (vec2(lmN(uv * 30.0), lmN(uv * 30.0 + 4.1)) - 0.5) * 0.3 * fine;
  float run = smoothstep(0.6, 0.95, lmN(vec2(uv.x * 22.0, y * 0.7)));
  alb *= 1.0 - 0.1 * run * drip * wall * near;
#endif
} else if (lmU1.z > 0.0 && wall > 0.0) {
  float h = vLmWorld.y - 4.0;
  float damp = (1.0 - smoothstep(0.0, 0.7 + 0.6 * lmN(uv * 1.5), h)) * lmU1.z;
  float run = lmN(vec2(uv.x * 4.0, uv.y * 0.3)) * 0.6 + lmN(vec2(uv.x * 13.0, uv.y * 0.8)) * 0.4;
  float streak = min(smoothstep(0.52, 0.85, run) * 0.6, 1.0) * lmU1.z;
  alb *= mix(vec3(1.0), vec3(0.72, 0.71, 0.68), clamp(damp * wall, 0.0, 1.0));
  alb *= mix(vec3(1.0), vec3(0.8, 0.79, 0.76), streak * wall);
  roughnessFactor = clamp(roughnessFactor + 0.15 * max(damp, streak) * wall, 0.05, 1.0);
  float grain = (lmN(uv * 60.0) - 0.5) * (1.0 - smoothstep(0.004, 0.02, px));
  alb *= 1.0 + grain * 0.18;
}

// Stand-in for the bake until it has loaded.
float fb = lmU1.y * vLmInfo.y * (1.0 - lmBakeOn);
emit += alb * vec3(1.0, 0.8, 0.6) * fb * uLmNight * uLmGlow;
// Light passing through fabric, strongest over the fittings beneath.
if (lmU1.x > 0.0) {
  float under = 1.0 - smoothstep(-0.2, 0.2, lmWorldN.y);
  grFab = 1.0;
  // Doubled seams let less light through.
  float through = gm == 3 ? (0.1 + 3.6 * grCanopy(vLmWorld)) * (1.0 - 0.35 * grCov(uv.x / lmU0.z, -0.04 / lmU0.z, 0.04 / lmU0.z, fw.x / lmU0.z)) : vLmInfo.y;
  emit += alb * vec3(1.0, 0.64, 0.32) * lmU1.x * through * mix(1.0, 0.5, under * lmBakeOn) * uLmNight * uLmGlow;
#ifdef SR_LIT
  srPuddleMask = 0.0;
#endif
}
if (lmU0.y > 0.0) {
  // Interior: daylight falling off from the glazing plus pools under the fittings, with baked shadows at night.
  grIn = 1.0;
  vec3 p = grLocal(vLmWorld), n = grFront(lmWorldN.xz, lmWorldN.y);
  vec3 pool = grPools(p, n) + grHue(0.6) * vLmInfo.z;
  float depth = exp(-max(${f(GZ)} - p.z, 0.0) / 2.5);
  vec3 day = vec3(1.0, 0.93, 0.82) * (0.04 + 0.14 * depth) + pool * 0.16;
  // The bake supplies shadowed fill; the authored pools keep the contrast between fittings.
  vec3 night = grHue(0.5) * 0.015 + pool * mix(2.5, 2.2, lmBakeOn);
#if LM_TIER >= 3
  // Ultra: small pools from the table lamps.
  vec2 tq = fract(p.xz / 2.3) - 0.5;
  float tbl = exp(-dot(tq, tq) * 14.0) * exp(-(p.y - 1.1) * (p.y - 1.1) / 0.08) * step(0.7, n.y);
  night += grHue(0.8) * 0.8 * tbl;
#endif
  vec3 irr = mix(day, night, uLmNight) * lmU0.y;
#ifdef SR_LIT
  srIndoorMix = 1.0; srWetMask = 0.0;
#ifdef SR_BAKE_API
  // The bake already holds its own shadows; keep most of it out of the occlusion term.
  irr /= mix(1.0, max(lmBakeSky, 0.35), 0.8 * lmBakeOn);
#endif
  srLocalIrradiance += irr;
#else
  emit += alb * irr * 0.3;
#endif
}
diffuseColor.rgb = alb;
normal = normalize(normal + lmTg * bump.x + lmBt * bump.y);
lmOcc *= occ;
lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
totalEmissiveRadiance = emit;
`;

// Street and city light arrives without shadows. Shade it with the baked occlusion and hold it back on
// walls, so the grounds' own fittings carry the night look.
const LIT = /* glsl */`
float occN = mix(1.0, lmBakeSky * lmBakeSky, lmBakeOn);
float keep = grIn > 0.5 ? 0.15 : mix(0.4, 0.75, smoothstep(0.3, 0.8, lmWorldN.y)) * occN;
// Pale fabric would otherwise read as an evenly lit sheet under unshadowed street light.
keep *= mix(1.0, 0.3, grFab);
// Rooms behind glass get little direct sun.
keep = mix(1.0, keep, uLmNight);
float skyK = mix(1.0, mix(1.0, 0.45, grFab), uLmNight);
reflectedLight.indirectDiffuse *= skyK;
reflectedLight.indirectSpecular *= skyK;
reflectedLight.directDiffuse *= keep;
reflectedLight.directSpecular *= keep;
`;
const uber = extendUber({ id: 'fullerton-grounds', pars: PARS, code: CODE, lit: LIT });

// Cut-out leaf clusters for creepers. Each card spans uv -1..1 around an integer centre; vLmInfo.y is its night light.
const leaves = extendUber({
  id: 'fullerton-grounds-leaves', pass: 'double',
  pars: TIER + /* glsl */`
float grLeafK = 0.0;
vec4 grLeaves(vec2 g, vec2 centre, float reach, float lobes) {
  vec2 gi = floor(g), gf = fract(g);
  vec4 best = vec4(-1.0, 0.0, 0.0, 0.0);
  float top = -1.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j));
    float h = lmH(gi + o);
    vec2 p = o + 0.1 + 0.8 * vec2(h, fract(h * 17.13));
    vec2 rad = gi + p - centre;
    float ang = atan(rad.y, rad.x + 1e-4);
    // Lobed outline, so a cluster reads as several sprays.
    float edge = reach * (0.8 + 0.14 * sin(ang * 4.0 + lobes) + 0.35 * (fract(h * 5.7) - 0.5));
    if (length(rad) > edge) continue;
    float an = ang + (h - 0.5) * 2.4;
    vec2 ax = vec2(cos(an), sin(an)), sd = vec2(-ax.y, ax.x), d = gf - p;
    vec2 l = vec2(dot(d, ax) / (0.85 + 0.25 * fract(h * 9.1)), dot(d, sd) / (0.5 + 0.12 * fract(h * 2.3)));
    float inside = (1.0 - l.x * l.x) * (1.0 - 0.35 * l.x) - abs(l.y);
    if (inside > 0.0 && h > top) { top = h; best = vec4(inside, h, ax * l.x + sd * l.y); }
  }
  return best;
}`,
  code: /* glsl */`
float seed = floor(vLmUv.x / 4.0 + 0.5) * 4.0;
vec2 c = vec2(vLmUv.x - seed, vLmUv.y);
vec2 off = vec2(seed * 3.0, seed * 5.0);
float n1 = lmN(c * 2.5 + off);
vec2 tl = c * 0.6 + (vec2(fract(seed * 0.37), fract(seed * 0.61)) - 0.5) * 0.5;
float k, hue;
// About 20 leaves across a card.
float cells = 11.0;
float lim = LM_TIER >= 2 ? 0.1 : 0.07;
if (lmMetre < lim) {
  vec4 lf = grLeaves(c * cells + off, off, cells * 0.84, seed);
  if (lf.x < 0.0) discard;
  hue = fract(lf.y * 7.7);
  float sharp = 1.0 - smoothstep(lim * 0.4, lim, lmMetre);
  k = mix(0.95, (0.5 + 0.95 * hue) * (0.7 + 0.5 * smoothstep(0.0, 0.6, lf.x)), sharp);
  tl += (lf.zw * 0.8 + (vec2(fract(lf.y * 3.3), fract(lf.y * 11.9)) - 0.5) * 0.9) * sharp;
#if LM_TIER >= 2
  float fine = 1.0 - smoothstep(0.004, 0.012, lmMetre);
  k *= 1.0 + (lmN(c * 90.0 + off) - 0.5) * 0.3 * fine;
  roughnessFactor = 0.65 + 0.2 * hue;
#endif
} else {
  float n2 = lmN(c * 14.0 + off);
  float ang = atan(c.y, c.x + 1e-4);
  if (length(c) + (n2 - 0.5) * 0.45 > 0.66 + 0.1 * sin(ang * 4.0 + seed) || n2 < 0.22) discard;
  hue = n2; k = 0.7 + 0.5 * n2;
}
vec3 alb = mix(vLmColor.rgb * vec3(0.85, 1.0, 0.95), vLmColor.rgb * vec3(1.3, 1.15, 0.75), smoothstep(0.3, 0.9, n1 * 0.6 + hue * 0.5)) * k;
alb = mix(alb, t2.rgb * k, step(1.0 - lmU0.x, fract(hue * 13.1) * 0.5 + n1 * 0.6));
alb *= (0.75 + 0.5 * n1) * (0.85 + 0.3 * fract(seed * 0.173));
// After dark foliage loses most of its colour.
float lum = dot(alb, vec3(0.2126, 0.7152, 0.0722));
diffuseColor.rgb = mix(alb, vec3(lum) * vec3(1.0, 1.05, 0.9), 0.3 * uLmNight) * mix(1.0, 0.7, uLmNight);
vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
// Both faces keep the outward normal of the cluster.
vec3 n0 = gl_FrontFacing ? lmN0 : -lmN0;
vec3 rt = normalize(cross(up, n0) + 1e-4);
normal = normalize(n0 + rt * tl.x + up * tl.y * 0.7);
lmOcc = 0.65 + 0.35 * n1;
lmAO = lmOcc;
grLeafK = vLmInfo.y;
totalEmissiveRadiance = alb * vec3(1.0, 0.72, 0.45) * vLmInfo.y * 0.05 * uLmNight * uLmGlow;
#ifdef SR_LIT
srPuddleMask = 0.0;
#endif
`,
  // The same night holdback as the other surfaces. These cards take no baked occlusion, so it is fixed.
  lit: /* glsl */`
float keep = mix(1.0, 0.3 + 0.2 * grLeafK, uLmNight);
reflectedLight.directDiffuse *= keep;
reflectedLight.directSpecular *= keep * 0.4;
reflectedLight.indirectDiffuse *= mix(1.0, 0.6, uLmNight);
reflectedLight.indirectSpecular *= 0.35;
`,
});

interface O { scan?: ScanId; r?: number; m?: number; mode?: number; cell?: [number, number]; c2?: number; a?: number; b?: number; inside?: number; trans?: number; fb?: number; wear?: number; str?: number; scale?: number; masonry?: boolean; bake?: BakeSurface | false }
function g(color: number, o: O = {}): Surface {
  const spec: SurfaceSpec = {
    color, color2: o.c2, roughness: o.r ?? 0.75, metalness: o.m ?? 0, cell: o.cell ?? [1, 1], variation: o.masonry ? 0 : 0.12, grime: 0, seed: 3, uber,
    scan: o.scan, scanStrength: o.str, scanScale: o.scale, wet: o.inside ? 0 : 1,
    bake: o.inside ? { ao: 0.4, light: 0.6, ...(o.bake || {}) } : o.bake ?? {}, scanMacro: o.inside ? 0.3 : o.masonry ? 0.5 : undefined,
    params: [o.mode ?? 0, o.inside ?? 0, o.a ?? 0, o.b ?? 0, o.trans ?? 0, o.fb ?? (o.inside ? 0 : 0.08), o.wear ?? 0, o.masonry ? 1 : 0],
  };
  return surface(spec);
}
const lamp = (color: number, glow: number, i: number, day = 0) => surface({ color, roughness: 0.3, variation: 0, uber, glow: { mode: 'emit', color: glow, intensity: i, day }, bake: { density: 0, opacity: 0, emit: { color: 0, intensity: 0 }, light: 0 } });
const thin: BakeSurface = { density: 0.4 };

// The hotel body's palette and scan strengths.
const BASE = 0xb0aa9f, STONE = 0xb8b2a8, TRIM = 0xc0bab0, FABRIC = 0xc6c3bc;
const plaster: O = { scan: 'shanghai-plaster', r: 0.8, str: 0.95, masonry: true, bake: { density: 1.4 } };
export const NEAR = {
  rustic: g(BASE, { ...plaster, mode: 12, a: 1, wear: 1 }),
  // Same stone for modelled courses.
  course: g(BASE, { ...plaster, mode: 12, wear: 1 }),
  stone: g(STONE, { ...plaster, wear: 0.8 }),
  trim: g(TRIM, { scan: 'cast-stone', r: 0.74, wear: 0.5, str: 0.75, masonry: true }),
  shade: g(0x8a8379, { scan: 'cast-stone', r: 0.85, str: 0.6 }),
  // Terrace paving: warm sandstone flags with darker granite bands.
  pave: g(0xa07e66, { scan: 'granite', mode: 2, cell: [0.9, 0.6], a: 0.008, b: 0.3, r: 0.8, str: 1.4 }),
  paveGrey: g(0x8e8a84, { scan: 'granite', mode: 2, cell: [0.8, 0.8], a: 0.008, b: 0.18, r: 0.8, str: 1.4 }),
  band: g(0x6e6258, { scan: 'granite', mode: 2, cell: [0.6, 0.3], a: 0.006, b: 0.12, r: 0.68, str: 1 }),
  kerb: g(0xa39d93, { scan: 'cast-stone', r: 0.75, wear: 1, str: 0.7 }),
  deck: g(0xb2a898, { scan: 'granite', mode: 2, cell: [0.6, 0.6], a: 0.006, b: 0.12, r: 0.7 }),
  boards: g(0x85705c, { scan: 'timber', mode: 7, a: 0.14, r: 0.7 }),
  wood: g(0x7a5638, { scan: 'timber', r: 0.6, bake: thin }),
  soil: g(0x4a3a2c, { scan: 'concrete', r: 0.95, str: 1.5, bake: { density: 0.5 } }),
  leaf: g(0x3a4c28, { mode: 8, r: 0.8, fb: 0.04, bake: { opacity: 0.6, density: 0.5, light: 0.5, nightSky: 0.6 } }),
  vine: surface({ color: 0x56702c, color2: 0x9a3050, roughness: 0.75, variation: 0, uber: leaves, params: [0.0], bake: { opacity: 0.5, density: 0.05, light: 0 } }),
  bloom: surface({ color: 0x56702c, color2: 0x9a3050, roughness: 0.75, variation: 0, uber: leaves, params: [0.35], bake: { opacity: 0.5, density: 0.05, light: 0 } }),
  membrane: g(FABRIC, { scan: 'fabric', mode: 3, a: 1.5, r: 0.65, trans: 0.026, str: 0.6, fb: 0, bake: { opacity: 0.85, light: 0.4 } }),
  canvas: g(0xcfc8b8, { scan: 'fabric', r: 0.85, trans: 0.04, str: 0.7, fb: 0, bake: { opacity: 0.8 } }),
  cushion: g(0xcfc6b4, { scan: 'fabric', r: 0.9, bake: thin }),
  linen: g(0xdedcd6, { scan: 'fabric', r: 0.9, str: 0.6, bake: thin }),
  drape: g(0xd8d2c6, { scan: 'fabric', r: 0.9, str: 0.6, trans: 0.02, fb: 0, bake: { opacity: 0.5, light: 0.6, density: 0.4 } }),
  white: g(0xd4d1c8, { scan: 'metal-painted', r: 0.5, str: 0.6, wear: 0.4, bake: { density: 0.4, light: 0.7 } }),
  wicker: g(0x6b5440, { mode: 2, cell: [0.04, 0.04], a: 0.006, b: 0.3, r: 0.8, bake: thin }),
  paint: g(0xd6d2c8, { scan: 'render', r: 0.6, str: 0.5 }),
  iron: g(0x26282a, { scan: 'metal-painted', r: 0.45, m: 0.5, bake: thin }),
  steel: g(0x9a9c9c, { scan: 'metal-brushed', mode: 16, a: 0.25, r: 0.42, m: 0.8, bake: thin }),
  brass: g(0xb08a4a, { mode: 16, a: 0.25, r: 0.38, m: 1, bake: thin }),
  urn: g(0x2e4670, { mode: 15, r: 0.28 }),
  pot: g(0xcfc8b8, { scan: 'render', r: 0.6 }),
  planter: g(0xd8d4ca, { scan: 'render', r: 0.7, str: 0.6, wear: 0.3, fb: 0.3, bake: { light: 1.6 } }),
  clay: g(0x9a6a4c, { scan: 'render', r: 0.8, str: 0.8, wear: 0.4, bake: thin }),
  lattice: g(0xd6d2c8, { mode: 4, a: 0.3, b: 1, c2: 0x4a4a40, bake: { opacity: 0.5 } }),
  railGlass: g(0x7d8a8c, { r: 0.12, m: 0.6, bake: { opacity: 0.2, density: 0.3 } }),
  railWhite: g(0xd4d1c8, { mode: 11, a: 0.27, b: 0.72, c2: 0x4a4a40, bake: { opacity: 0.6 } }),
  pool: g(0x2f6fb8, { mode: 5, a: 0.5, r: 0.08, fb: 0, bake: { light: 0.2 } }),
  poolTile: g(0x3a6fb0, { mode: 2, cell: [0.1, 0.1], a: 0.004, b: 0.4, r: 0.35 }),
  glassFar: g(0x2e2e2c, { mode: 6, cell: [1.3, 1.95], c2: 0xd6d2c8, a: 1.3, fb: 0, bake: { light: 0.3, density: 0.4 } }),
  glass: surface({ color: 0x4a4840, roughness: 0.04, metalness: 1, opacity: 0.28, variation: 0 }),
  canopyGlass: surface({ color: 0x9fb2b4, roughness: 0.15, metalness: 0.5, opacity: 0.35, variation: 0 }),
  roofFar: g(0x9aa3a4, { r: 0.3, m: 0.4 }),
  bulb: lamp(0xd8d2c4, 0xffd6a8, 2.6),
  lantern: lamp(0xcfc6b4, 0xffc890, 2.0),
  bulbIn: lamp(0x8a847a, 0xffd2a0, 5.0, 0.2),
  bulbWarm: lamp(0x8a847a, 0xffb060, 5.0, 0.2),
  // Restaurant interior.
  inFloor: g(0xa89a84, { scan: 'granite', mode: 14, c2: 0x8c7c68, r: 0.38, str: 0.5, inside: 1.0 }),
  inWall: g(0xa89c8a, { scan: 'render', r: 0.8, inside: 0.9, str: 0.5 }),
  inCeil: g(0xb8ae9c, { mode: 13, c2: 0x6a4428, r: 0.8, inside: 1.0 }),
  inBeam: g(0x3a261a, { scan: 'timber', r: 0.55, inside: 1.0 }),
  inColumn: g(0x8a4424, { scan: 'timber', mode: 16, a: 0.15, r: 0.5, inside: 1.1 }),
  inWood: g(0x5e3c26, { scan: 'timber', r: 0.55, inside: 1.1, bake: thin }),
  inTable: g(0x9a6a40, { scan: 'timber', mode: 16, a: 0.15, r: 0.5, inside: 1.1, bake: thin }),
  inChina: g(0xd8d4cc, { r: 0.4, inside: 1.0, bake: thin }),
  inSeat: g(0xa0603a, { mode: 16, a: 0.15, r: 0.55, inside: 1.2, bake: thin }),
  inSeat2: g(0x8a8274, { r: 0.85, inside: 1.1, bake: thin }),
  inStone: g(0xc4bcae, { scan: 'granite', r: 0.4, str: 0.5, inside: 1.0 }),
  inArt: g(0x7a6a58, { mode: 10, r: 0.8, inside: 1.1 }),
  inBrass: g(0xb08a4a, { mode: 16, a: 0.2, r: 0.38, m: 0.7, inside: 1.2, bake: thin }),
  inFood: g(0xd0ccc4, { mode: 9, r: 0.5, inside: 1.2, bake: thin }),
};
export type Mats = typeof NEAR;

const far = (color: number, i = 0.08, o: SurfaceSpec = {}) => S({ color, roughness: 0.8, glow: { mode: 'flood', color: 0xffc890, intensity: i, base: 1e5, reach: 10 }, ...o });
const fStone = far(STONE), fPave = far(0xa09080), fWhite = far(0xd0ccc2, 0.15), fFab = far(FABRIC, 0.07), fDark = far(0x55524c);
const fWater = S({ color: 0x2f64a0, pattern: 'water', glow: { mode: 'emit', color: 0x4090e0, intensity: 0.25 } });
const FAR: Mats = {
  ...Object.fromEntries(Object.keys(NEAR).map((k) => [k, fStone])) as Mats,
  pave: fPave, paveGrey: fPave, band: fPave, deck: fPave, wood: fDark, wicker: fDark, soil: M.hedge, leaf: M.hedge, vine: M.hedge, bloom: M.hedge, railWhite: fWhite,
  membrane: fFab, canvas: fFab, cushion: fFab, linen: fWhite, planter: fWhite, clay: fDark, white: fWhite, paint: fWhite, iron: fDark, steel: fDark, lattice: fWhite, railGlass: far(0x7d8a8c), boards: far(0x85705c),
  pool: fWater, poolTile: fWater, glass: fDark, canopyGlass: fWhite, roofFar: far(0x8e989a), bulb: M.bulb, lantern: M.bulb, bulbIn: M.bulb, bulbWarm: M.bulb,
  glassFar: S({ color: 0x2e2e2c, color2: 0xd6d2c8, pattern: 'curtain', cell: [1.2, 1.6], fill: [0.8, 0.85], glow: { mode: 'emit', color: 0xffc890, intensity: 0.55 } }),
};
export const mats = (lod: Lod): Mats => (lod === 2 ? FAR : NEAR);
