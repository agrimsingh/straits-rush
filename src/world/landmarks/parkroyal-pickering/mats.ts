// Surfaces. One extended kit material carries the curtain wall, the grooved precast strata, cladding, paving,
// water and interiors; a second (parkroyal-mat-leaves.ts) draws cut-out creeper.
import { extendUber, surface, type BakeSurface, type Lod, type ScanId, type Surface, type SurfaceSpec } from '../_kit/kit';
import { PM_PARS, PM_LIT, PM_POST, TAG } from './parkroyal-mat';
import { PG_LIT, PG_PARS, PG_POST } from './parkroyal-geo-shade';
import { KIND } from './parkroyal-mat-sculpt';
import { DECK, FL, GLAZE, GROUND, L6, ORIGIN, ROT, ROOF } from './plan';

const f = (v: number) => v.toFixed(4);
const C = f(Math.cos(ROT)), S = f(Math.sin(ROT));

const PARS = /* glsl */`
// Box-filtered coverage of [lo, hi] in every unit period.
float prCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  vec2 i = floor(s) * (hi - lo) + min(fract(s), hi - lo);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float prFbm(vec2 p) { return lmN(p) * 0.55 + lmN(p * 2.3 + 7.1) * 0.3 + lmN(p * 5.1 + 3.3) * 0.15; }
vec3 prLocal(vec3 w) {
  vec3 d = w - vec3(${f(ORIGIN[0])}, ${f(ORIGIN[1])}, ${f(ORIGIN[2])});
  return vec3(d.x * ${C} - d.z * ${S}, d.y, d.x * ${S} + d.z * ${C});
}
float prIn = 0.0;
float prGlass = 0.0;
vec3 prRoom = vec3(0.0);
vec3 prTint = vec3(0.0);
`;

// lmU0: x mode, y interior light, z/w mode parameters. lmU1: x weather, y fallback night light, z extra, w extra.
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
float y = vLmWorld.y - ${f(ORIGIN[1])};
vec3 warm = vec3(1.0, 0.74, 0.5);
// Every fitting is warm white. Hold that hue, which compression otherwise smears in dim areas.
lmBakeLight = vec3(1.6, 0.9, 0.42) * dot(lmBakeLight, vec3(0.2126, 0.7152, 0.0722));

if (gm == 1) {
  // Curtain wall. uv.x runs along the facade in metres, uv.y is height. Rooms are 4.29 m wide.
  const float RW = 4.29, FH = ${f(FL)};
  vec2 g = vec2(uv.x / RW, (uv.y - ${f(L6)}) / FH);
  vec2 gw = fw / vec2(RW, FH);
  vec2 id = floor(g), q = fract(g);
  float seed = vLmInfo.z;
  float r1 = lmH(id + seed * 7.0), r2 = lmH(id + 13.7 + seed), r3 = lmH(id + 3.1 + seed * 3.0);
  float aa = 1.0 - smoothstep(0.08, 0.35, gw.y);
  // Irregular mullion rhythm, fixed per column of rooms.
  float colr = lmH(vec2(id.x, seed + 1.0));
  float mx = q.x * RW, mw = 0.035;
  float m1 = 0.7 + 0.5 * colr, m2 = m1 + 0.6 + 0.5 * fract(colr * 7.0), m3 = 2.5 + 0.6 * fract(colr * 13.0), m4 = m3 + 0.6;
  float mull = prCov(g.x, -mw / RW, mw / RW, gw.x);
  mull = max(mull, prCov(g.x, (m1 - mw) / RW, (m1 + mw) / RW, gw.x));
  mull = max(mull, prCov(g.x, (m2 - mw) / RW, (m2 + mw) / RW, gw.x));
  mull = max(mull, prCov(g.x, (m3 - mw) / RW, (m3 + mw) / RW, gw.x));
  mull = max(mull, prCov(g.x, (m4 - mw) / RW, (m4 + mw) / RW, gw.x));
  float pane = step(m1, mx) + step(m2, mx) + step(m3, mx) + step(m4, mx);
  float pr = lmH(vec2(id.x * 5.0 + pane, id.y) + seed);
  float pr2 = lmH(vec2(id.x * 5.0 + pane, id.y) + 9.3);
  // Spandrel at each slab and a transom.
  float sp = 0.16;
  float span = prCov(g.y, 0.0, sp, gw.y);
  float tran = max(prCov(g.y, sp - 0.008, sp + 0.008, gw.y), max(prCov(g.y, -0.008, 0.008, gw.y), prCov(g.y, 0.86, 0.87, gw.y)));
  float crown = step(${f(ROOF)}, uv.y);
  float opaque = span;
  float frame = max(mull, tran);

  vec3 V = -normalize(vViewPosition);
  float ndv = max(-dot(V, lmN0), 0.12);
  vec2 par = vec2(dot(V, lmTg), dot(V, lmBt)) / ndv;
  // Room box behind the glass.
  vec3 o = vec3(mx, (q.y - sp) * FH, 0.0);
  vec3 rd = vec3(par * ndv, ndv);
  vec3 box = vec3(RW, FH * (1.0 - sp) - 0.25, 5.5);
  vec3 tt = (step(0.0, rd) * box - o) / (rd + 1e-4 * (1.0 - abs(sign(rd))));
  float t = max(min(min(tt.x, tt.y), tt.z), 0.0);
  vec3 h = o + rd * t;
  float ceilK = t == tt.y && rd.y > 0.0 ? 1.0 : 0.0, flrK = t == tt.y && rd.y <= 0.0 ? 1.0 : 0.0;
  float sideK = t == tt.x ? 1.0 : 0.0;
  vec3 roomC = mix(vec3(0.6, 0.55, 0.48), vec3(0.78, 0.76, 0.72), ceilK);
  roomC = mix(roomC, vec3(0.42, 0.32, 0.22), flrK);
  float shade = mix(0.75, 1.0, ceilK) * mix(1.0, 0.55, flrK) * mix(1.0, 0.85, sideK);
  // Headboard and a lamp on the side wall.
  float bed = sideK * step(h.y, 1.0) * step(1.6, h.z) * step(h.z, 3.6);
  roomC *= 1.0 - 0.4 * bed;
  vec2 lp = vec2(h.z - 4.0, h.y - 1.3);
  float lampK = sideK * exp(-dot(lp, lp) * 1.2);
  float cove = exp(-max(box.y - h.y, 0.0) * 1.4) * (1.0 - flrK);
  float depthK = exp(-h.z * 0.35);
#if LM_TIER >= 2
  // Furniture silhouettes partway into the room.
  float tf = 2.2 / ndv;
  vec3 hf = o + rd * tf;
  float furn = step(tf, t) * step(hf.y, 0.55 + 0.35 * step(0.5, r3)) * step(abs(hf.x - (1.2 + 2.0 * r2)), 0.9);
  roomC = mix(roomC, vec3(0.3, 0.26, 0.22), furn);
  shade *= 1.0 - 0.5 * furn;
  float desk = sideK * step(abs(h.z - 1.0), 0.5) * step(abs(h.y - 0.75), 0.04);
  shade *= 1.0 - 0.6 * desk;
#endif
  // Sheers and blackout curtains just behind the glass.
  float fold = 0.85 + 0.15 * sin(mx * 28.0) * aa;
  float open = 0.15 + 0.85 * r2;
  float side = abs(q.x - 0.5) * 2.0;
  float edgeS = r2 > 0.5 ? q.x : 1.0 - q.x;
  // Roller blinds drawn to different heights in each pane.
  float blind = step(0.45, r3) * step(1.0 - (0.25 + 0.75 * fract(pr * 3.7 + r2)), q.y);
  float sheer = max(blind, step(0.3, r3) * step(r3, 0.45) * smoothstep(open - 0.03, open + 0.03, edgeS));
  float black = step(r3, 0.12) * smoothstep(open * 0.6, open * 0.6 + 0.04, side);
  sheer = max(sheer, black);
  vec3 sheerC = mix(vec3(0.6, 0.62, 0.62), vec3(0.4, 0.4, 0.4), black) * mix(fold, 1.0, blind);

  float lit = step(r1, lmU0.z * uLmOccupancy * (0.5 + lmH(vec2(id.y, seed)))) * (1.0 - crown);
  vec3 lc = mix(vec3(1.0, 0.52, 0.24), vec3(1.0, 0.68, 0.42), fract(r1 * 31.0)) * (0.3 + 0.8 * fract(r2 * 17.0));
  vec3 roomL = roomC * shade * (0.18 + 0.9 * cove + 1.8 * lampK) * (1.0 - 0.4 * depthK);
  vec3 inside = mix(roomL, sheerC * (0.4 - 0.3 * black) * (0.6 + 0.6 * q.y), sheer);
  float glassK = (1.0 - frame) * (1.0 - span) * (1.0 - crown);
  vec3 near = inside * lc * lit;
  vec3 farL = warm * lmU0.z * 0.22 * (1.0 - crown);
  emit += mix(farL, near, aa) * glassK * lmU0.w * uLmNight * uLmGlow * lmExposure(0.5, 4.0);

  // Daylight: coated low-e glass. Interiors show through mostly head-on.
  vec3 dayIn = mix(roomC * shade * (0.25 + 0.75 * depthK), sheerC, sheer);
  vec3 tint = vLmColor.rgb * (0.93 + 0.14 * pr * aa) * (0.92 + 0.16 * r1 * aa);
  float fres = pow(1.0 - ndv, 3.0);
  float coat = clamp(0.8 + 0.17 * fres + (pr2 - 0.5) * 0.08, 0.0, 0.97);
  vec3 glassC = mix(tint * 0.55 + dayIn * 0.15, tint, coat);
  glassC = mix(tint * 0.95, glassC, aa);
  vec3 spanC = mix(t2.rgb, tint, 0.65) * (0.95 + 0.1 * pr);
  vec3 frameC = vec3(0.07, 0.075, 0.08);
  glassC = mix(glassC, tint * 1.3, crown);
  alb = mix(mix(glassC, spanC, opaque), frameC, frame);
  float dust = lmN(vec2(uv.x * 3.0, uv.y * 0.4)) * 0.6 + lmN(uv * 1.3) * 0.4;
  float gr = 0.06 + 0.05 * pr2 + 0.05 * smoothstep(0.55, 0.9, dust) + 0.04 * (1.0 - smoothstep(sp, sp + 0.12, q.y));
  roughnessFactor = mix(mix(gr, 0.16 + 0.08 * pr, opaque), 0.45, frame);
  metalnessFactor = mix(mix(coat, 0.75, opaque), 0.3, frame);
  // Each pane sits at a slightly different angle and bows a little.
  bump = ((vec2(pr, pr2) - 0.5) * 0.022 + (q - 0.5) * 0.012) * aa * (1.0 - frame);
  bump += (vec2(lmN(uv * 0.06), lmN(uv * 0.09 + 4.0)) - 0.5) * 0.012;
  lmScanMask = 0.0;
  prGlass = 1.0 - frame;
  prRoom = dayIn * vec3(0.85, 0.95, 1.0) * glassK * aa * (1.0 - 0.7 * fres) * 0.06;
  prTint = mix(mix(tint, spanC * 0.85, span), tint * 1.5, crown) * (1.0 - frame) * (1.0 - 0.6 * step(19.0, seed));
  occ = 1.0 - 0.15 * frame;
} else if (gm == 2) {
  // Grooved precast strata: fine horizontal ribs, precast joints, irrigation streaks under the lip.
  float pitch = lmU0.z;
  float c = uv.y / pitch;
  float rib = prCov(c, 0.0, 0.25, fw.y / pitch);
  float aa = 1.0 - smoothstep(0.2, 0.7, fw.y / pitch);
  float fy = fract(c);
  alb *= 1.0 - 0.35 * rib;
  occ *= 1.0 - 0.3 * rib;
  bump.y = (fy < 0.3 ? (fy < 0.15 ? -0.7 : 0.7) : 0.0) * aa;
  float c2 = uv.y / (pitch * 3.0);
  float groove = prCov(c2, 0.0, 0.22, fw.y / (pitch * 3.0));
  alb *= 1.0 - 0.18 * groove;
  occ *= 1.0 - 0.2 * groove;
  float jx = uv.x / 3.2 + lmH(vec2(floor(uv.y / 0.9), 2.0));
  float joint = prCov(jx, -0.004, 0.004, fw.x / 3.2);
  alb *= (1.0 - 0.4 * joint) * (0.95 + 0.1 * lmH(vec2(floor(jx), floor(uv.y / 0.9))));
  roughnessFactor = clamp(roughnessFactor + 0.1 * rib, 0.05, 1.0);
} else if (gm == 3 || gm == 4) {
  // 3: vertical cladding panels in mixed greys. 4: paving slabs.
  vec2 cs = t1.xy;
  float cy = uv.y / cs.y, row = floor(cy), fy = fract(cy);
  float cx = uv.x / cs.x + (gm == 4 ? lmH(vec2(row, 3.0)) : 0.5 * mod(row, 2.0));
  vec2 id = vec2(floor(cx), row), q = vec2(fract(cx), fy);
  float r = lmH(id + 11.0), r2 = lmH(id + 5.0);
  float aa = 1.0 - smoothstep(0.15, 0.7, px / min(cs.x, cs.y));
  float jw = lmU0.z;
  float joint = max(prCov(cy, -jw / cs.y, jw / cs.y, fw.y / cs.y), prCov(cx, -jw / cs.x, jw / cs.x, fw.x / cs.x));
  float tone = gm == 3 ? floor(r * 4.0) / 3.0 : r;
  alb *= 1.0 + (tone - 0.5) * lmU0.w * mix(0.3, 1.0, aa);
  alb *= mix(vec3(1.0), vec3(1.03, 1.0, 0.96), r2 * aa);
  alb *= 1.0 - joint * 0.45;
  occ *= 1.0 - joint * 0.5;
  roughnessFactor = clamp(roughnessFactor + (r2 - 0.5) * 0.18 * aa, 0.05, 1.0);
  vec2 e = (q - step(0.5, q)) * cs;
  vec2 bev = (1.0 - smoothstep(vec2(0.0), vec2(0.02 + px), abs(e))) * aa;
  bump = -sign(e) * bev * 0.4 + (vec2(r, r2) - 0.5) * 0.03 * aa;
  if (gm == 4) {
    // Wear along walking lines.
    float wear = smoothstep(0.45, 0.8, lmN(uv * vec2(0.08, 0.5)));
    alb *= 1.0 + 0.06 * wear;
    roughnessFactor -= 0.12 * wear;
  }
} else if (gm == 5) {
  // Pool and pond water.
  vec3 V = normalize(vViewPosition);
  vec2 par = vec2(dot(-V, lmTg), dot(-V, lmBt)) / max(dot(V, lmN0), 0.3);
  vec2 rip = vec2(lmN(uv * 1.3 + uLmTime * 0.4), lmN(uv * 2.1 - uLmTime * 0.5)) - 0.5;
  vec2 fl = uv + par * 0.8 + rip * 0.12;
  float tile = max(prCov(fl.x / 0.3, 0.0, 0.08, fw.x * 3.3), prCov(fl.y / 0.3, 0.0, 0.08, fw.y * 3.3));
  float caus = pow(1.0 - abs(lmN(fl * 1.6 + rip + uLmTime * 0.3) * 2.0 - 1.0), 6.0);
  alb = vLmColor.rgb * (1.0 - 0.15 * tile) * (0.9 + 0.3 * caus);
  float pools = 0.4 + 0.8 * pow(0.5 + 0.5 * cos(uv.x * 1.1), 4.0);
  emit = vec3(0.35, 0.7, 0.8) * (0.4 + 0.4 * caus) * pools * lmU0.z * uLmNight * uLmGlow;
  bump = rip * 0.1;
  lmScanMask = 0.0;
} else if (gm == 6) {
  // Distant or upper glazing of the podium: a lit room in parallax.
  vec2 c = uv / t1.xy, w = fw / t1.xy;
  float bars = max(prCov(c.x, -0.025, 0.025, w.x), prCov(c.y, -0.015, 0.015, w.y));
  vec3 V = -normalize(vViewPosition);
  float ndv = max(-dot(V, lmN0), 0.3);
  vec2 par = vec2(dot(V, lmTg), dot(V, lmBt)) / ndv;
  vec2 q = uv + par * 3.5;
  float hgt = fract((q.y - vLmInfo.z) / lmU0.w);
  float pools = 0.3 + 1.0 * pow(0.5 + 0.5 * cos(q.x * 1.4), 3.0);
  float furn = mix(0.5, 1.0, smoothstep(0.15, 0.25, hgt + 0.08 * lmN(q * 2.0)));
  float room = (0.3 + 0.9 * hgt) * pools * furn * (0.6 + 0.8 * prFbm(q * vec2(0.5, 1.0)));
  alb = mix(vLmColor.rgb * (0.6 + 0.6 * room), t2.rgb, bars);
  roughnessFactor = mix(0.08 + 0.06 * lmN(uv * 0.8), 0.5, bars);
  metalnessFactor = 0.45 * (1.0 - bars);
  emit = warm * room * lmU0.z * vLmInfo.y * (1.0 - bars) * max(uLmNight, 0.12) * uLmGlow;
  lmScanMask = 0.0;
  prGlass = 1.0 - bars;
} else if (gm == 7) {
  // Boards and timber slats.
  vec2 b = lmU0.w > 0.5 ? uv.yx : uv;
  vec2 bw = lmU0.w > 0.5 ? fw.yx : fw;
  float c = b.y / lmU0.z, row = floor(c);
  float u2 = b.x / 2.6 + lmH(vec2(row, 1.0));
  float j = max(prCov(c, -0.05, 0.05, bw.y / lmU0.z), prCov(u2, -0.003, 0.003, bw.x / 2.6));
  alb *= (0.86 + 0.28 * lmH(vec2(floor(u2), row))) * (1.0 - 0.5 * j);
  occ *= 1.0 - 0.4 * j;
} else if (gm == 8) {
  // Planted bed and green wall backing.
  float k = 1.0 - smoothstep(0.05, 0.3, px);
  float n = mix(0.5, prFbm(uv * 6.0), k), m = lmN(uv * 0.9);
  alb = vLmColor.rgb * (0.6 + 0.8 * n) * mix(vec3(0.9, 1.0, 0.95), vec3(1.12, 1.08, 0.85), m);
  occ = 0.65 + 0.4 * n;
  bump = (vec2(n, lmN(uv * 9.0)) - 0.5) * 1.2 * k;
} else if (gm == 9) {
  // Louvres and vents.
  float c = uv.y / lmU0.z;
  float sl = prCov(c, 0.0, 0.55, fw.y / lmU0.z);
  float aa = 1.0 - smoothstep(0.2, 0.7, fw.y / lmU0.z);
  alb = mix(t2.rgb, alb, sl);
  occ = mix(0.45, 1.0, sl);
  bump.y = (fract(c) - 0.3) * 0.8 * aa * sl;
} else if (gm == 10) {
  // Cast column: faint formwork rings.
  float c = uv.y / 3.0;
  float ring = prCov(c, -0.004, 0.004, fw.y / 3.0);
  alb *= (1.0 - 0.18 * ring) * (0.97 + 0.06 * lmH(vec2(floor(c), 4.0)));
} else if (gm == 11) {
  // Falling water over grey stone.
  float st = lmN(vec2(uv.x * 9.0, uv.y * 0.8 + uLmTime * 2.5)) * 0.6 + lmN(vec2(uv.x * 23.0, uv.y * 2.0 + uLmTime * 4.0)) * 0.4;
  float foam = smoothstep(0.45, 0.85, st);
  float vein = lmN(vec2(uv.x * 3.0, uv.y * 0.25));
  alb = mix(vLmColor.rgb * (0.7 + 0.5 * vein), vec3(0.5, 0.52, 0.54), foam * 0.4);
  roughnessFactor = 0.2 + 0.3 * foam;
  bump = vec2(st - 0.5, lmN(uv * 6.0 + uLmTime) - 0.5) * 0.5;
  emit = vec3(0.9, 0.85, 0.75) * foam * lmU0.z * exp(-max(y - vLmInfo.z, 0.0) / 4.0) * uLmNight * uLmGlow;
  lmScanMask = 0.0;
} else if (gm == 12) {
  // Photovoltaic modules.
  vec2 c = uv / vec2(1.0, 1.7), w = fw / vec2(1.0, 1.7);
  float fr = max(prCov(c.x, -0.02, 0.02, w.x), prCov(c.y, -0.012, 0.012, w.y));
  float cell = max(prCov(uv.x * 6.0, -0.03, 0.03, fw.x * 6.0), prCov(uv.y * 6.0, -0.03, 0.03, fw.y * 6.0));
  alb = mix(alb * (0.9 + 0.2 * lmH(floor(c))) + cell * 0.05, vec3(0.4), fr);
  roughnessFactor = mix(0.22 + 0.1 * lmN(uv * 0.5), 0.4, fr);
} else if (gm == 14) {
  // Soffit panels: faint joints.
  vec2 c = uv / vec2(2.4, 1.2), w = fw / vec2(2.4, 1.2);
  float j = max(prCov(c.x, -0.004, 0.004, w.x), prCov(c.y, -0.008, 0.008, w.y));
  alb *= (1.0 - 0.15 * j) * (0.97 + 0.06 * lmH(floor(c)));
} else if (gm == 13) {
  // Distant balustrade and screens: vertical bars over shadow.
  float c = uv.x / lmU0.z;
  float bars = prCov(c, 0.0, lmU0.w, fw.x / lmU0.z);
  alb = mix(t2.rgb, alb, bars);
  occ = mix(0.5, 1.0, bars);
  emit += t2.rgb * warm * lmU1.z * (1.0 - bars) * (0.4 + 0.8 * lmN(vec2(uv.x * 0.3, uv.y))) * uLmNight * uLmGlow;
}

${PM_POST}
${PG_POST}
// Weathering: streaks under ledges (vLmInfo.z = ledge height), dirt at the foot, slow tonal drift.
if (lmU1.x > 0.0) {
  float wth = lmU1.x;
  float macro = prFbm(uv * vec2(0.09, 0.13) + 2.0), mid = prFbm(uv * vec2(0.7, 0.6) + 7.0);
  alb *= 1.0 + ((macro - 0.5) * 0.2 + (mid - 0.5) * 0.1) * wth;
  roughnessFactor = clamp(roughnessFactor + (mid - 0.5) * 0.22 * wth, 0.05, 1.0);
  if (wall > 0.0) {
    float near = 1.0 - smoothstep(0.04, 0.16, px);
    float streak = smoothstep(0.45, 0.9, lmN(vec2(uv.x * 2.2, y * 0.16)) * 0.65 + mix(0.5, lmN(vec2(uv.x * 8.0, y * 0.5)), near) * 0.35);
    float drip = vLmInfo.z > 0.0 ? exp(-max(vLmInfo.z - y, 0.0) / 1.6) : 0.0;
    float footY = y > ${f(DECK - 0.1)} && y < ${f(DECK + 6)} ? y - ${f(DECK)} : y;
    float foot = exp(-max(footY, 0.0) / 0.6) * 0.6;
    float dirt = clamp((streak * (0.1 + 0.55 * drip) + foot) * wth * (0.6 + 0.8 * mid), 0.0, 0.6);
    alb = mix(alb, alb * vec3(0.68, 0.66, 0.6), dirt * wall);
    roughnessFactor = clamp(roughnessFactor + 0.1 * dirt, 0.05, 1.0);
#if LM_TIER >= 2
    float fine = 1.0 - smoothstep(0.004, 0.018, px);
    float pit = smoothstep(0.8, 0.92, lmN(uv * 55.0)) * fine;
    alb *= 1.0 - 0.2 * pit;
    bump += (vec2(lmN(uv * 30.0), lmN(uv * 30.0 + 4.1)) - 0.5) * 0.25 * fine;
    float run = smoothstep(0.6, 0.95, lmN(vec2(uv.x * 22.0, y * 0.7)));
    alb *= 1.0 - 0.1 * run * drip * wall * near;
#endif
  }
}

// Stand-in for the bake until it has loaded.
emit += alb * warm * lmU1.y * vLmInfo.y * (1.0 - lmBakeOn) * uLmNight * uLmGlow;

if (lmU0.y > 0.0) {
  // Lobby and restaurant: daylight from the glazing and pools under pendants every 4.5 m.
  prIn = 1.0;
  vec3 p = prLocal(vLmWorld);
  vec2 cellq = vec2(mod(p.x + 2.25, 4.5) - 2.25, mod(p.z - ${f(GROUND.z0)}, 3.8) - 1.9);
  float d2 = dot(cellq, cellq);
  float pool = exp(-d2 / 2.2) * (0.6 + 0.4 * exp(-abs(p.y - 2.0) / 2.5)) + 0.5 * exp(-d2 / 0.8) * smoothstep(2.5, 5.0, p.y);
  float depth = exp(-max(min(p.z - ${f(GROUND.z0)}, p.x - ${f(GLAZE.x0)}), 0.0) / 3.0);
  vec3 amber = vec3(1.0, 0.66, 0.38);
  vec3 day = vec3(0.92, 0.95, 1.0) * (0.06 + 0.3 * depth) + amber * (0.08 + pool * 0.5);
  vec3 night = amber * (0.03 + pool * mix(0.8, 0.55, lmBakeOn));
  vec3 irr = mix(day, night, uLmNight) * lmU0.y;
#ifdef SR_LIT
  srIndoorMix = 1.0; srWetMask = 0.0;
#ifdef SR_BAKE_API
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

const LIT = /* glsl */`
// Street light arrives without shadows. Shade it with the baked occlusion so the building's own fittings lead.
float occN = mix(1.0, lmBakeSky * lmBakeSky, lmBakeOn);
float keep = prIn > 0.5 ? 0.15 : mix(0.5, 0.8, smoothstep(0.3, 0.8, lmWorldN.y)) * occN;
keep = mix(1.0, keep, uLmNight);
reflectedLight.directDiffuse *= keep;
reflectedLight.directSpecular *= keep;
if (lmU0.x > 0.5 && lmU0.x < 1.5) {
  // Coated glass scatters little; after sunset it mirrors a deep blue sky.
  float dusk = smoothstep(0.0, 0.3, uLmNight);
  vec3 dk = mix(vec3(0.7), vec3(0.3, 0.45, 0.6), dusk);
  reflectedLight.directDiffuse *= dk;
  reflectedLight.indirectDiffuse *= dk;
  reflectedLight.directSpecular *= mix(vec3(1.0), vec3(0.3, 0.4, 0.5), dusk);
  reflectedLight.indirectSpecular *= mix(vec3(1.0), vec3(0.45, 0.65, 0.75), dusk);
}
if (prGlass > 0.0) {
  // Rooms seen through the coating by day. Where local probes carry the reflection the stand-in is eased off.
  reflectedLight.indirectDiffuse += prRoom * (1.0 - smoothstep(0.0, 0.35, uLmNight)) * mix(1.0, 0.6, lmProbe) * 1.6 * lmDisplay() * mix(0.5, 1.0, lmBakeSky);
  // Without local probes the coating only mirrors a flat environment: add drifting cloud and a broken skyline.
  float fake = (1.0 - lmProbe) * (1.0 - smoothstep(0.92, 1.0, uLmNight));
  if (fake > 0.01) {
    vec3 rw = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
    vec2 cp = (vLmWorld.xz + rw.xz * (900.0 - vLmWorld.y) / max(rw.y, 0.12)) / 320.0;
    float cl = smoothstep(0.35, 0.8, lmN(cp) * 0.65 + lmN(cp * 2.7 + 5.0) * 0.35);
    // Neighbouring towers on a shell around the site, so each wing mirrors a different part of the city.
    vec2 o = prLocal(vLmWorld).xz;
    vec3 rl = prLocal(vLmWorld + rw) - prLocal(vLmWorld);
    vec2 dh = normalize(rl.xz + 1e-4);
    float bq = dot(o, dh), tq = -bq + sqrt(max(bq * bq - dot(o, o) + 220.0 * 220.0, 0.0));
    vec2 hp = o + dh * tq;
    float hy = vLmWorld.y + rw.y / max(length(rw.xz), 0.05) * tq;
    float az = (atan(hp.y, hp.x) / 6.2832 + 0.5) * 36.0, blk = floor(az);
    float top = 40.0 + 150.0 * lmH(vec2(blk, 3.0));
    float hit = step(0.35, lmH(vec2(blk, 11.0))) * step(fract(az), 0.75) * (1.0 - smoothstep(top - 2.0, top + 2.0, hy));
    float open = smoothstep(-0.08, 0.04, rw.y) * (1.0 - hit);
    float dusk = smoothstep(0.0, 0.3, uLmNight);
    vec3 sky = mix(mix(vec3(0.72, 0.84, 0.92), vec3(0.95, 0.97, 1.0), cl) * (0.65 + 0.45 * cl), vec3(0.3, 0.62, 0.78) * 0.95, dusk);
    vec3 city = mix(vec3(0.3, 0.34, 0.36) * (0.6 + 0.8 * lmH(vec2(blk, 8.0))), vec3(0.16, 0.32, 0.4) * 0.95, dusk);
    reflectedLight.indirectSpecular += prTint * mix(city, sky, open) * 0.3 * fake * lmDisplay() * mix(1.0, lmBakeSky, 0.6);
  }
}
`;
const uber = extendUber({ id: 'parkroyal-pickering', pars: PARS + PM_PARS + PG_PARS, code: CODE, lit: LIT + PM_LIT + PG_LIT });

interface O { scan?: ScanId; r?: number; m?: number; mode?: number; cell?: [number, number]; c2?: number; a?: number; b?: number; inside?: number; fb?: number; wear?: number; x?: number; tag?: number; str?: number; scale?: number; bake?: BakeSurface | false }
function g(color: number, o: O = {}): Surface {
  const spec: SurfaceSpec = {
    color, color2: o.c2, roughness: o.r ?? 0.82, metalness: o.m ?? 0, cell: o.cell ?? [1, 1], variation: 0.08, grime: 0, seed: 5, uber,
    scan: o.scan, scanStrength: o.str, scanMacro: 0.6, scanScale: o.scale, wet: o.inside ? 0 : 1,
    bake: o.inside ? { ao: 0.4, light: 0.6, density: 0.6, ...(o.bake || {}) } : o.bake ?? {},
    params: [o.mode ?? 0, o.inside ?? 0, o.a ?? 0, o.b ?? 0, o.wear ?? 0, o.fb ?? (o.inside ? 0 : 0.06), o.x ?? 0, o.tag ?? 0],
  };
  return surface(spec);
}
const lamp = (color: number, glow: number, i: number, day = 0) => surface({ color, roughness: 0.4, variation: 0, uber, glow: { mode: 'emit', color: glow, intensity: i, day }, bake: { density: 0, opacity: 0, emit: { color: 0, intensity: 0 }, light: 0 } });
const none: BakeSurface = { inherit: true };
const thin: BakeSurface = { density: 0.4 };

const GLASS = 0x54686c;
const strata = (c: number) => g(c, { tag: TAG.strata, scan: 'concrete', mode: 2, a: 0.15, r: 0.85, wear: 0.8, str: 0.6, fb: 0.1 });
const sculpt = (k: number, fb: number, density: number) => surface({ color: 0xffffff, roughness: 0.85, variation: 0, grime: 0, seed: 5, uber, scan: k === KIND.slot || k === KIND.glaze ? undefined : 'concrete', scanStrength: 0.5, scanMacro: 0.4, bake: { density, ao: 0.5 }, params: [0, 0, 0, 0, 0, fb, k, TAG.sculpt] });
const cage = (c: number) => g(c, { scan: 'metal-painted', r: 0.5, m: 0.2, str: 0.5, fb: 0.3, bake: { inherit: true, opacity: 0.3 } });

export const NEAR = {
  glass: g(GLASS, { tag: TAG.glass, mode: 1, c2: 0x56605f, a: 0.26, b: 0.5, fb: 0, bake: { density: 0.25, light: 0.3 } }),
  // Five tones of precast concrete.
  s0: strata(0xb6b4b1), s1: strata(0xa09e9d), s2: strata(0x8a8887), s3: strata(0x626060), s4: strata(0x4a4949),
  scDrum: sculpt(KIND.drum, 0.1, 0.8),
  scTier: sculpt(KIND.tier, 0.1, 0.8),
  scCore: sculpt(KIND.core, 0.1, 0.6),
  scSlot: sculpt(KIND.slot, 0, 0.3),
  scSoffit: sculpt(KIND.soffit, 0.3, 0.6),
  scGlaze: sculpt(KIND.glaze, 0, 0.3),
  scTop: sculpt(KIND.top, 0.1, 0.4),
  soffit: g(0xb4b4b2, { tag: TAG.soffit, scan: 'render', mode: 14, r: 0.85, wear: 0.3, str: 0.35, fb: 0.3, bake: { density: 0.8, ao: 0.7 } }),
  soffitDark: g(0x807f7d, { tag: TAG.under, scan: 'render', r: 0.85, wear: 0.5, str: 0.6, fb: 0.2, bake: { density: 0.6 } }),
  column: g(0xe2e0dc, { tag: TAG.column, scan: 'concrete', mode: 10, r: 0.75, wear: 0.6, str: 0.5, fb: 0.12 }),
  concrete: g(0x9c9a96, { tag: TAG.plain, scan: 'concrete', r: 0.85, wear: 0.9, str: 0.9 }),
  clad: g(0x8e9296, { scan: 'cast-stone', mode: 3, cell: [0.9, 1.8], a: 0.008, b: 0.42, r: 0.7, wear: 0.8, str: 0.6, bake: { density: 0.8 } }),
  core: g(0xc6bba6, { tag: TAG.core, scan: 'cast-stone', mode: 3, cell: [0.9, 2.4], a: 0.008, b: 0.4, r: 0.7, wear: 0.6, str: 0.6, fb: 0.25 }),
  pave: g(0x8d8a85, { tag: TAG.plain, scan: 'granite', mode: 4, cell: [1.2, 0.6], a: 0.006, b: 0.35, r: 0.72, str: 1.1, bake: { density: 0.6 } }),
  drive: g(0x6e6c69, { scan: 'granite', mode: 4, cell: [0.6, 0.3], a: 0.006, b: 0.25, r: 0.8, str: 1.1, bake: { density: 0.5 } }),
  deck: g(0x7d6c5c, { scan: 'timber', mode: 7, a: 0.14, r: 0.75, bake: { density: 0.5 } }),
  bed: g(0x3b4a2a, { tag: TAG.bed, mode: 8, r: 0.9, fb: 0.05, bake: { density: 0.3, light: 0.6, nightSky: 0.7 } }),
  greenwall: g(0x3a4d2a, { tag: TAG.bed, mode: 8, r: 0.85, fb: 0.08, bake: { density: 0.3, light: 0.6, nightSky: 0.7 } }),
  roof: g(0x77756f, { scan: 'membrane', r: 0.9, wear: 0.6, bake: { density: 0.2 } }),
  pv: g(0x2a3140, { mode: 12, r: 0.25, m: 0.3, fb: 0, bake: { density: 0 } }),
  louvre: g(0x5a5b5d, { mode: 9, a: 0.12, c2: 0x1e1f20, r: 0.6, m: 0.3, bake: thin }),
  louvreDark: g(0x3c3d3f, { mode: 9, a: 0.1, c2: 0x18181a, r: 0.6, m: 0.3, bake: thin }),
  shutter: g(0xb4b4b0, { mode: 9, a: 0.1, c2: 0x8a8a88, r: 0.6, m: 0.2, bake: thin }),
  fin: g(0x6c7276, { r: 0.55, m: 0.4, fb: 0, bake: { inherit: true, opacity: 0.3, light: 0.4 } }),
  finFar: g(0x8a8e90, { mode: 13, a: 0.42, b: 0.4, c2: 0x3e4446, x: 0.3, fb: 0, bake: { density: 0 } }),
  dark: g(0x2a2a2a, { r: 0.9, fb: 0, bake: { density: 0.3 } }),
  garage: g(0x3a3a38, { mode: 6, cell: [6, 3], c2: 0x3a3a38, a: 0.5, b: 3.5, fb: 0, bake: { density: 0.3, light: 0.3 } }),
  metal: g(0x3a3c3e, { scan: 'metal-painted', r: 0.5, m: 0.4, bake: none }),
  steel: g(0x9a9c9c, { scan: 'metal-brushed', r: 0.38, m: 0.8, bake: none }),
  mullion: g(0x4a4f54, { r: 0.5, m: 0.4, fb: 0, bake: { density: 0, opacity: 0 } }),
  door: g(0x5c5e5e, { scan: 'metal-painted', r: 0.55, m: 0.2, wear: 0.6, bake: thin }),
  red: g(0x8a3a30, { r: 0.55, fb: 0.2, bake: none }),
  timber: g(0x8a6a4c, { scan: 'timber', mode: 7, a: 0.12, b: 1, r: 0.7, wear: 0.4, bake: thin }),
  white: g(0xc8c5bd, { tag: TAG.white, scan: 'render', r: 0.8, wear: 0.6, str: 0.5, bake: thin }),
  pool: g(0x3f7f8c, { mode: 5, a: 0.35, r: 0.08, fb: 0, bake: { light: 0.1, density: 0.2 } }),
  pond: g(0x26302f, { mode: 5, a: 0.08, r: 0.06, fb: 0, bake: { light: 0.1, density: 0.2 } }),
  falls: g(0x8a8e92, { mode: 11, a: 0.25, fb: 0, bake: { density: 0.2, light: 0.3 } }),
  glassFar: g(0x4c5458, { tag: TAG.eastGlass, mode: 6, cell: [1.8, 2.7], c2: 0x2e3032, a: 0.3, b: 5.4, fb: 0, bake: { light: 0.2, density: 0.3 } }),
  corridor: g(0x9c968c, { mode: 13, a: 0.5, b: 0.35, c2: 0x4a4640, x: 1.2, fb: 0.1, bake: thin }),
  clear: surface({ color: 0x6e7c80, roughness: 0.07, metalness: 0.7, opacity: 0.22, variation: 0 }),
  rail: surface({ color: 0x8a9a9c, roughness: 0.1, metalness: 0.6, opacity: 0.18, variation: 0 }),
  c0: cage(0xb04a52), c1: cage(0x4f8088), c2: cage(0xa88a62), c3: cage(0xa8924e),
  bulb: lamp(0xd0cabc, 0xffc890, 1.8),
  bulbIn: lamp(0xd0cabc, 0xffc080, 2.6, 0.6),
  cushion: g(0xc9c0ae, { scan: 'fabric', r: 0.9, bake: none }),
  inFloor: g(0x6e5240, { scan: 'timber', mode: 7, a: 0.16, r: 0.4, inside: 1 }),
  inWall: g(0xa88a68, { scan: 'timber', mode: 7, a: 0.15, b: 1, r: 0.6, inside: 1 }),
  inGreen: g(0x3e5a2c, { mode: 8, r: 0.85, inside: 1.3 }),
  inCeil: g(0xb8a888, { r: 0.9, inside: 0.9 }),
  inWood: g(0x6a4a34, { r: 0.55, inside: 1.1, bake: none }),
  inSeat: g(0x8a7a62, { r: 0.9, inside: 1.2, bake: none }),
  inSeat2: g(0x5e6a4a, { r: 0.9, inside: 1.2, bake: none }),
  inStone: g(0xb5ada0, { r: 0.5, inside: 1, bake: none }),
};
export type Mats = typeof NEAR;
export const strataOf = (m: Mats) => [m.s0, m.s1, m.s2, m.s3, m.s4];
export const cagesOf = (m: Mats) => [m.c0, m.c1, m.c2, m.c3];

const far = (color: number, i = 0.08, o: SurfaceSpec = {}) => surface({ color, roughness: 0.85, glow: { mode: 'flood', color: 0xffc890, intensity: i, base: 1e5, reach: 10 }, ...o });
const fGrey = far(0x7a726a), fLeaf = far(0x4a5c30, 0.05), fDark = far(0x4a4846);
const FAR: Mats = {
  ...(Object.fromEntries(Object.keys(NEAR).map((k) => [k, fGrey])) as Mats),
  glass: surface({ color: 0x76848a, color2: 0x5e656a, pattern: 'curtain', coated: true, cell: [1.43, FL], fill: [0.9, 0.78], panes: 3, reflect: 0.7, glow: { mode: 'windows', lit: 0.28, color: 0xffc080, color2: 0xffdcb0, intensity: 0.6 } }),
  soffit: far(0x948c82, 0.5), scSoffit: far(0x948c82, 0.5), scSlot: fDark, scGlaze: fDark, bed: fLeaf, greenwall: fLeaf, s3: fDark, s4: fDark, dark: fDark,
  pool: surface({ color: 0x3f7f8c, pattern: 'water' }),
  glassFar: surface({ color: 0x3a3e40, color2: 0x2e3032, pattern: 'curtain', cell: [1.5, 3.1], glow: { mode: 'emit', color: 0xffb870, intensity: 0.5 } }),
};
export const mats = (lod: Lod): Mats => (lod === 2 ? FAR : NEAR);
