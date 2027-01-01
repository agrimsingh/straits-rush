// Shared shading for Guoco Tower: one opaque program and one clear-glass program.
import * as THREE from 'three';
import { extendUber } from '../_kit/kit';
import { FIT_PARS, fitUniforms } from './guoco-fit';
import { GL_CURTAIN, GL_LIT, GL_OPAQUE, GL_PARS, GL_SKIP } from './guoco-light';
import { MOSAIC, ORIGIN, PODIUM, ROT } from './plan';

const f = (v: number) => v.toFixed(4);
const C = f(Math.cos(ROT)), S = f(Math.sin(ROT));

export const ROLE = { plain: 0, curtain: 1, room: 2, graze: 3, mosaic: 4, bar: 5, lamp: 6, crown: 7 } as const;

const COMMON = /* glsl */`
vec3 gQ(vec3 w) {
  vec2 d = w.xz - vec2(${f(ORIGIN[0])}, ${f(ORIGIN[2])});
  return vec3(d.x * ${C} - d.y * ${S}, w.y - ${f(ORIGIN[1])}, d.x * ${S} + d.y * ${C});
}
vec3 gN(vec3 n) { return vec3(n.x * ${C} - n.z * ${S}, n.y, n.x * ${S} + n.z * ${C}); }
// Coverage of the periodic interval [lo, hi) under a box filter of width w.
float gCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = hi - lo;
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float gIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
// Authored light held steady against the game's exposure.
float gK() {
#ifdef SR_LIT
  return srBound ? 1.2 / max(srExposure, 0.4) : 1.0;
#else
  return 0.8;
#endif
}
float gProbe(vec3 w) {
#if defined(SR_BAKE_API) && defined(SR_LIT)
  return srProbeCover(w);
#else
  return 0.0;
#endif
}
`;

const PARS = COMMON + /* glsl */`
float gGlass = 0.0;
float gFake = 0.0;
float gFloor = 0.0;
float gOcc = 1.0;
float gDim = 0.0;
// Offices: most floors are lit across long runs, with a few dark floors and gaps. Homes: scattered windows.
float gProb(float lit, float row, float seed, float homes) {
  float k = lmH(vec2(row * 1.37, 3.1 + seed));
  float zone = lmH(vec2(floor(row / 5.0) * 1.91, 7.3 + seed));
  float office = lit * (k < 0.2 ? 0.15 : 0.9 + 0.4 * k) * (0.85 + 0.3 * zone);
  return mix(min(office, 0.97), lit * (0.6 + 0.8 * k), homes);
}
// Ray-traced room. p in 0..1 inside the box, d in box units per metre. Returns radiance relative to 1.
vec3 gRoom(vec3 p, vec3 rd, vec3 size, float seed, float homes, float px) {
  vec3 d = rd / size;
  vec3 ds = d + (1.0 - step(vec3(1e-5), abs(d))) * 1e-4;
  vec3 tw = max((step(0.0, ds) - p) / ds, 0.0);
  float t = min(tw.x, min(tw.y, tw.z));
  vec3 h = (p + d * t) * size;
  float r = lmH(vec2(seed * 91.0, 4.2));
  vec3 wall = mix(vec3(0.8, 0.8, 0.79), mix(vec3(0.85, 0.68, 0.5), vec3(0.62, 0.64, 0.6), r), homes);
  vec3 c;
  float e = max(px, 0.02);
  if (tw.y <= tw.x && tw.y <= tw.z) {
    if (d.y > 0.0) {
      if (homes > 0.5) {
        vec2 g = h.xz - vec2(size.x * (0.35 + 0.3 * r), size.z * 0.5);
        c = wall * (0.25 + 1.1 * exp(-dot(g, g) * 0.35));
        vec2 s = (fract(h.xz / 1.6) - 0.5) * 1.6;
        c += vec3(4.0) * (1.0 - smoothstep(0.06, 0.12 + e, length(s))) * step(0.5, r);
      } else {
        vec2 per = vec2(2.4, 3.0);
        vec2 g = (fract(h.xz / per) - 0.5) * per;
        float panel = gIn(g.x, -0.6, 0.6, e) * gIn(g.y, -0.15, 0.15, e);
        c = wall * (0.62 + 0.3 * exp(-dot(g, g) * 1.2)) + vec3(2.6) * panel;
      }
    } else c = mix(vec3(0.22, 0.22, 0.23), vec3(0.42, 0.3, 0.2), homes) * (0.7 + 0.4 * lmN(h.xz * 1.3));
  } else if (tw.z <= tw.x) {
    float wash = 0.22 + 0.75 * pow(0.5 + 0.5 * cos(h.x * 2.1 + r * 6.0), 3.0) * smoothstep(0.0, size.y, h.y);
    c = wall * mix(0.55 + 0.5 * wash, wash, homes) * (0.7 + 0.4 * h.y / size.y);
    float door = gIn(h.x, size.x * 0.6, size.x * 0.6 + 1.1, e) * step(h.y, 2.3) * step(0.4, r);
    c *= 1.0 - 0.7 * door;
    c *= mix(0.45, 1.0, max(smoothstep(0.8, 0.9, h.y), step(h.x, size.x * 0.3)));
  } else c = wall * (mix(0.45, 0.2, homes) + 0.4 * h.y / size.y) * (0.7 + 0.5 * pow(0.5 + 0.5 * cos(h.z * 2.0), 3.0));
  c *= 1.0 - mix(0.25, 0.45, homes) * clamp(h.z / size.z, 0.0, 1.0);
  // furniture on a nearer plane
#if LM_TIER >= 2
  int layers = 2;
#else
  int layers = 1;
#endif
  for (int i = 1; i >= 0; i--) {
    if (i >= layers) continue;
    float dep = i == 0 ? size.z * 0.3 : size.z * 0.62, tt = dep / rd.z;
    if (tt < t) {
      vec2 m = (p + d * tt).xy * size.xy;
      float cell = floor(m.x / 1.8 + seed * 7.0 + float(i) * 3.0);
      float k = lmH(vec2(cell, seed * 13.0));
      float top = k > 0.85 ? 1.7 : 0.75 + 0.45 * k;
      float fx = fract(m.x / 1.8 + seed * 7.0 + float(i) * 3.0);
      float mask = (1.0 - smoothstep(top - e, top + e, m.y)) * gIn(fx, 0.08, 0.9, e / 1.8);
      c = mix(c, wall * (0.1 + 0.18 * k) * (0.6 + 0.6 * m.y / top), mask);
#if LM_TIER >= 2
      if (homes < 0.5 && k < 0.6) c += vec3(0.5, 0.65, 0.9) * 0.6 * gIn(fx, 0.35, 0.65, e / 1.8) * gIn(m.y, top, top + 0.32, e);
      if (homes > 0.5 && k > 0.6 && k < 0.75) {
        // floor lamp
        vec2 lp = vec2((fx - 0.5) * 1.8, m.y - top - 0.5);
        c += vec3(1.0, 0.75, 0.45) * (1.6 * gIn(lp.x, -0.2, 0.2, e) * gIn(lp.y, -0.15, 0.15, e) + 0.5 * exp(-dot(lp, lp) * 2.5));
      }
#endif
    }
  }
#if LM_TIER >= 3
  // columns and partitions standing in the room
  float colT = size.z * 0.48 / rd.z;
  if (colT < t) {
    vec2 m = (p + d * colT).xy * size.xy;
    float cx = (fract(m.x / 8.4 + seed) - 0.5) * 8.4;
    float post = homes < 0.5 ? gIn(cx, -0.4, 0.4, e) : gIn(cx, 1.0, 3.0, e) * step(0.5, r);
    c = mix(c, wall * (0.25 + 0.35 * m.y / size.y), post);
  }
#endif
  return c;
}
` + GL_PARS + FIT_PARS;

const CODE = /* glsl */`
int role = int(lmU0.x + 0.5);
vec3 q = gQ(vLmWorld), n = gN(lmWorldN);
vec2 uv = vLmUv;
vec2 fw = max(abs(lmDu1) + abs(lmDu2), vec2(1e-4));
float px = max(fw.x, fw.y);
float K = gK();
float night = uLmNight * uLmGlow * K;
vec3 V = normalize(vViewPosition);
float ndv = clamp(dot(lmN0, V), 0.0, 1.0);
vec3 upV = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
vec3 tgV = normalize(cross(upV, lmN0) + 1e-5);
vec3 rd = vec3(dot(-V, tgV), dot(-V, upV), max(ndv, 0.12));
float along = uv.x;

if (role == 1) {
  // Curtain wall. lmCell = pane, t1.zw = glazed share, t2 = frame colour and reflectance.
  // lmU0.y panes per room, lmU0.z homes, lmU0.w room depth. lmU1 = blinds, mullions per pane, transom height, day share.
  vec2 g = uv / lmCell, w = fw / lmCell;
  vec2 id = floor(g), fr = fract(g);
  vec2 lo = 0.5 - t1.zw * 0.5;
  float aa = 1.0 - smoothstep(0.3, 0.9, max(w.x, w.y));
  float cov = gCov(g.x, lo.x, 1.0 - lo.x, w.x) * gCov(g.y, lo.y, 1.0 - lo.y, w.y);
  if (lmU1.y > 0.5) { float k = lmU1.y + 1.0, hw = 0.03 / lmCell.x * k; cov *= 1.0 - gCov(g.x * k, -hw, hw, w.x * k); }
  if (lmU1.z > 0.0) { float hw = 0.035 / lmCell.y; cov *= 1.0 - gCov(g.y, lmU1.z - hw, lmU1.z + hw, w.y); }
  float side = floor(atan(n.z, n.x) * 0.64 + 0.5) * 17.0;
  float per = max(lmU0.y, 1.0), homes = lmU0.z;
  float shiftR = floor(lmH(vec2(id.y, side + lmSeed)) * per);
  float gx = (g.x + shiftR) / per;
  vec2 rid = vec2(floor(gx), id.y) + vec2(side, lmSeed * 3.0);
  float r1 = lmH(id + side + lmSeed), r2 = lmH(rid + 3.3), r3 = lmH(rid + 8.1), r4 = lmH(rid + 15.7);
  vec3 size = vec3(lmCell.x * per, lmCell.y, lmU0.w);
  float roomAA = 1.0 - smoothstep(0.35, 1.0, max(w.y, w.x / per));
  vec3 room = vec3(mix(0.55, 0.42, homes));
  if (aa > 0.0) room = mix(room, gRoom(vec3(fract(gx), fr.y, 0.0), rd, size, r3, homes, px), aa);
  // blinds and sheers
  float drop = step(1.0 - lmU1.x, r4) * step(0.001, lmU1.x) * (0.25 + 0.6 * fract(r4 * 7.0));
  float blind = mix(lmU1.x * 0.4, gCov(g.y, 1.0 - lo.y - drop * t1.w, 1.0 - lo.y, w.y) * step(0.01, drop), aa);
  if (homes > 0.5) {
    float sheer = step(1.0 - lmU1.x, r4) * (1.0 - gIn(fract(gx), 0.15 + 0.3 * r3, 0.85 - 0.2 * r2, 0.02));
    blind = mix(lmU1.x * 0.4, sheer * (0.8 + 0.2 * sin(uv.x * 30.0) * aa), aa);
  }
  vec3 glassC = vLmColor.rgb * (1.0 + (r1 - 0.5) * 0.12 * aa);
  vec3 pane = glassC * (0.82 + 0.4 * clamp(room.g, 0.0, 1.2));
  pane = mix(pane, vec3(0.36, 0.35, 0.33), blind * 0.45);
  vec3 frame = t2.rgb * (0.94 + 0.12 * lmMacro);
  // shade cast by the slab edge or shade above each pane
  float under = (1.0 - lo.y - fr.y) * lmCell.y;
  float occ = mix(0.86, mix(0.5, 1.0, smoothstep(0.0, 0.9 + px, under)), aa);
  gOcc = mix(1.0, occ, cov);
  gDim = cov;
  float gk = cov;
  float coat = clamp(t2.w * 0.85 + 0.3 * pow(1.0 - ndv, 3.0), 0.0, 1.0);
  float rough = mix(t0.x, 0.05 + 0.035 * r1 * aa + blind * 0.12, gk);
  float metal = mix(0.45, coat * (1.0 - blind * 0.55), gk);
  vec2 bump = (vec2(r1, lmH(id + 7.7)) - 0.5) * 0.016 * aa + (fr - 0.5) * 0.012 * aa;
  bump += (vec2(lmN(uv * 0.04), lmN(uv * 0.06 + 5.0)) - 0.5) * 0.012;
#if LM_TIER >= 2
  {
    // roller-wave distortion of tempered glass and faint cleaning marks
    bump.y += sin(uv.y * 9.0 + r1 * 6.0) * 0.0025 * (1.0 - smoothstep(0.05, 0.2, px));
    rough += gk * 0.05 * smoothstep(0.55, 0.9, lmN(vec2(uv.x * 3.0, uv.y * 0.7))) * aa;
    // per-pane blind heights and a darker gasket line inside each frame
    float inset = min(min(fr.x - lo.x, 1.0 - lo.x - fr.x) * lmCell.x, min(fr.y - lo.y, 1.0 - lo.y - fr.y) * lmCell.y);
    pane *= mix(1.0, mix(0.6, 1.0, smoothstep(0.0, 0.06 + px, inset)), aa);
  }
#endif
#if LM_TIER >= 3
  {
    // dust gathered along the lower edge of each pane and faint rain runs
    float low = 1.0 - smoothstep(0.0, 0.35, (fr.y - lo.y) * lmCell.y);
    float runs = smoothstep(0.6, 0.95, lmN(vec2(uv.x * 9.0, uv.y * 0.8 + r1 * 20.0)));
    rough += gk * aa * (0.08 * low + 0.04 * runs);
    pane += gk * aa * low * 0.02;
  }
#endif
  bump *= gk;
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metal *= 0.35; rough = max(rough, 0.3);
#endif
  diffuseColor.rgb = mix(frame, pane, gk);
  roughnessFactor = clamp(rough, 0.04, 1.0);
  metalnessFactor = clamp(metal, 0.0, 1.0);
  normal = normalize(lmN0 + lmTg * bump.x + lmBt * bump.y);
  lmScanMask = (1.0 - gk) * 0.6;
  gGlass = gk * (1.0 - blind * 0.5);
  gFake = 1.0 - gProbe(vLmWorld);
#ifdef SR_LIT
  srPorosity = 0.0;
#endif
  float lit = clamp(t4.x * uLmOccupancy, 0.0, 1.0);
  float gate = max(uLmNight, lmU1.w) * uLmGlow * K * vLmInfo.y;
  vec3 em = vec3(0.0);
  if (gate > 0.001 && lit > 0.0 && ${GL_SKIP}) {
    bool always = lit > 0.99;
    float on = always ? 1.0 : step(r2, gProb(lit, id.y, lmSeed + side, homes));
    float vary = mix(0.55 + 0.75 * lmH(rid + 27.0), 0.5 + 0.8 * lmH(rid + 27.0), homes);
    vec3 lc = mix(t3.rgb, t6.rgb, smoothstep(0.3, 1.0, lmH(rid + 21.0))) * (always ? 0.8 + 0.3 * r3 : vary);
    // structural columns break long office runs
    float colm = homes < 0.5 && !always ? gCov(g.x / 6.0, 0.0, 0.1, w.x / 6.0) : 0.0;
    // office light gathers in the upper part of each floor, above desks and spandrels
    float prof = 1.0;
    if (homes < 0.5) {
      float paneK = 0.55 + 0.7 * lmH(vec2(floor(g.x / 2.0), id.y) + side + 4.0);
      prof = (0.25 + 1.15 * gCov(g.y, 0.36, 0.9, w.y)) * mix(0.9, paneK, aa);
    }
    vec3 nearE = lc * on * prof * mix(room * 1.5, vec3(mix(0.6, 0.35, homes)), blind) * (1.0 - 0.85 * colm);
    vec3 farE = vec3(0.0);
    if (roomAA < 1.0) {
      vec2 fs = vec2(per, 1.0) * exp2(max(ceil(log2(max(vec2(w.x / per * 1.5, w.y * 2.2), vec2(1e-3)))), 0.0));
      vec2 fg = g / fs - 0.5, fid = floor(fg), ffr = smoothstep(0.25, 0.75, fract(fg));
      for (int k = 0; k < 4; k++) {
        vec2 o = vec2(float(k & 1), float(k >> 1));
        vec2 wg = mix(1.0 - ffr, ffr, o), c = (fid + o) * fs;
        float onF = always ? 1.0 : step(lmH(c + side + lmSeed + 3.3), gProb(lit, c.y, lmSeed + side, homes));
        farE += wg.x * wg.y * onF * mix(t3.rgb, t6.rgb, lmH(c + side + 9.0)) * mix(0.45 + 0.55 * lmH(c + 27.0), 0.4 + 0.5 * lmH(c + 27.0), homes);
      }
    }
    em = mix(farE, nearE, roomAA) * gk * gate;
  }
${GL_CURTAIN}  totalEmissiveRadiance = em;
} else if (role == 4) {
  // Distant podium mosaic: a strict white grid with one or two bars in each cell.
  vec2 cs = vec2(${f(MOSAIC.bay)}, ${f(MOSAIC.storey / MOSAIC.rows)});
  vec2 g = vec2(uv.x, uv.y - ${f(MOSAIC.y0)}) / cs, w = fw / cs;
  vec2 id = floor(g), fr = fract(g);
  float r = lmH(id + 3.0), r2 = lmH(id + 9.0);
  float aa = 1.0 - smoothstep(0.3, 0.9, w.y);
  float grid = max(gCov(g.x, -0.04, 0.04, w.x), gCov(g.y, -0.06, 0.06, w.y));
  float b0 = r < 0.5 ? 0.08 : 0.6;
  float bar = gIn(fr.y, b0, b0 + 0.32, w.y);
  if (r2 > 0.55) bar = max(bar, gIn(fr.y, 0.92 - b0 - 0.2, 0.92 - b0, w.y));
  bar = mix(0.4, bar, aa);
  float solid = max(grid, bar);
  vec3 tone = mix(vLmColor.rgb * 0.8, vLmColor.rgb * mix(0.95, 0.6, step(0.6, r2)), aa);
  diffuseColor.rgb = mix(mix(vec3(0.03, 0.036, 0.042), tone, bar), vLmColor.rgb, grid);
  roughnessFactor = mix(0.1, 0.5, solid);
  metalnessFactor = mix(0.5, 0.15, solid);
  lmScanMask = solid;
  gOcc = mix(mix(0.55, 1.0, smoothstep(0.0, 0.3, 1.0 - fr.y)), 1.0, max(grid, 1.0 - aa));
  gDim = 1.0 - solid;
  float on = step(1.0 - t4.x, lmH(id + 17.0));
  vec3 lc = mix(t3.rgb, t6.rgb, step(0.8, lmH(id + 23.0)));
  totalEmissiveRadiance = mix(t3.rgb * t4.x * 0.4, lc * on * bar, aa) * night;
} else if (role == 5) {
  // Backlit mosaic bar. vLmInfo.z picks the second colour; vLmInfo.y scales it.
  totalEmissiveRadiance = mix(t3.rgb, t6.rgb, step(0.5, vLmInfo.z)) * (n.y < -0.5 ? 1.3 : 1.0) * vLmInfo.y * night;
  lmScanMask = 0.5;
} else if (role == 7) {
  // Crown bay washed in white light from its foot. uv.x runs 0..1 across the bay, uv.y in metres above the foot.
  float across = 1.0 - abs(uv.x * 2.0 - 1.0);
  float lines = gCov(uv.y / 1.8, 0.0, 0.12, fw.y / 1.8);
  float wash = (0.55 + 0.45 * smoothstep(0.0, 0.5, across)) * (0.75 + 0.6 * exp(-uv.y / 6.0)) * (1.0 - 0.45 * lines);
  diffuseColor.rgb *= 1.0 - 0.3 * lines;
  totalEmissiveRadiance = t3.rgb * wash * night * vLmInfo.y;
  lmScanMask = 0.4;
} else if (role == 6) {
  // Lamp lens. lmU0.y = share by day.
  totalEmissiveRadiance = t3.rgb * max(uLmNight, lmU0.y) * uLmGlow * K * vLmInfo.y;
  lmScanMask = 0.0;
} else {
  // Weathering on opaque surfaces. lmU0.y = amount.
  float wk = lmU0.y;
  vec3 col = diffuseColor.rgb;
  if (wk > 0.0) {
    float streak = lmN(vec2(along * 1.7, q.y * 0.18)) * lmN(vec2(along * 0.35 + 4.0, q.y * 0.05));
    float st = smoothstep(0.22, 0.6, streak) * lmVert;
    col *= 1.0 - 0.18 * wk * st;
    col *= mix(1.0, mix(0.78, 1.0, smoothstep(0.0, 0.8, q.y)), wk * lmVert);
    float wear = lmN(uv * vec2(0.6, 0.9) + 11.0);
    roughnessFactor = clamp(roughnessFactor + (wear - 0.5) * 0.22 * wk + st * 0.08 * wk, 0.05, 1.0);
    if (lmU0.z > 0.0) {
      // cladding cassettes: each sheet differs slightly in tone and sheen
      vec2 cg = uv / lmU0.zw, cw = fw / lmU0.zw, cid = floor(cg);
      float ca = 1.0 - smoothstep(0.15, 0.6, max(cw.x, cw.y));
      float h1 = lmH(cid + lmSeed), h2 = lmH(cid + 5.1 + lmSeed);
      float seam = max(gCov(cg.x, -0.012 / lmU0.z, 0.012 / lmU0.z, cw.x), gCov(cg.y, -0.012 / lmU0.w, 0.012 / lmU0.w, cw.y));
      col *= (1.0 + (h1 - 0.5) * 0.2 * ca) * (1.0 - 0.55 * seam);
      col *= mix(vec3(1.0), vec3(1.06, 0.98, 0.93), h2 * ca);
      roughnessFactor = clamp(roughnessFactor + (h2 - 0.5) * 0.2 * ca, 0.05, 1.0);
      normal = normalize(normal + (lmTg * (h1 - 0.5) + lmBt * (h2 - 0.5)) * 0.05 * ca);
    }
#if LM_TIER >= 2
    {
      float fine = lmN(vec2(along * 7.0, q.y * 0.6)) * (1.0 - smoothstep(0.03, 0.12, px));
      col *= 1.0 - 0.06 * wk * smoothstep(0.6, 0.95, fine) * lmVert;
      // scuffs and polished tracks on paving
      if (n.y > 0.8) roughnessFactor = clamp(roughnessFactor - 0.12 * smoothstep(0.5, 0.8, lmN(q.xz * vec2(0.25, 0.8))), 0.08, 1.0);
    }
#endif
#if LM_TIER >= 3
    {
      // splash-back grime at the foot of walls and hairline staining
      float near = 1.0 - smoothstep(0.02, 0.08, px);
      float splash = (1.0 - smoothstep(0.1, 0.5 + 0.3 * lmN(vec2(along * 2.3, 1.0)), q.y)) * lmVert;
      col *= 1.0 - 0.15 * wk * splash * (0.5 + 0.5 * lmN(uv * 12.0));
      roughnessFactor = clamp(roughnessFactor + (lmN(uv * 6.0) - 0.5) * 0.1 * wk * near, 0.05, 1.0);
    }
#endif
  }
  diffuseColor.rgb = col;
  if (role == 2) {
    // Interior. lmU0.z = level, lmU0.w = storey height, lmU1.x = floor, lmU1.y = fitting pitch.
    // vLmInfo.y = depth falloff of daylight, vLmInfo.z = per-room level.
    float H = lmU0.w, lvl = mod(max(q.y - lmU1.x, 0.0), H), pitch = lmU1.y;
    vec2 c = (fract(q.xz / pitch) - 0.5) * pitch;
    float k;
    if (n.y < -0.5) k = 0.3 + 1.2 * exp(-dot(c, c) * 2.0 / (pitch * 0.6));
    else if (n.y > 0.5) k = 0.45 + 0.8 * exp(-dot(c, c) / (pitch * 0.9));
    else {
      float sc = (fract(along / pitch) - 0.5) * pitch, dn = H - lvl;
      k = 0.3 + 1.3 * exp(-sc * sc / (0.1 + dn * dn * 0.45)) * exp(-dn / (H * 0.7));
    }
    if (lmU1.z > 0.0 && abs(n.y) < 0.5) {
      // coved light washing down from the head of a stone block and up from its foot
      float top = lmU1.z;
      k = 0.38 + 3.0 * exp(-max(top - q.y, 0.0) / 3.0) * step(q.y, top + 0.05) + 1.0 * exp(-max(q.y - 0.5, 0.0) / 0.9);
    }
    if (lmU1.w > 0.0) k = mix(k, 0.55, lmU1.w);
    // soft directional fill keeps furniture readable
    k *= 0.75 + 0.25 * n.y + 0.2 * dot(n, normalize(vec3(0.6, 0.0, 0.8)));
    k *= lmU0.z * (vLmInfo.z > 0.0 ? vLmInfo.z : 1.0);
    vec3 warm = t3.rgb;
    vec3 dayL = vec3(0.9, 0.95, 1.0) * 0.4 * vLmInfo.y + warm * k * 0.45;
    vec3 nightL = warm * k * 1.25;
    if (n.y > 0.8 && roughnessFactor < 0.4) gFloor = 1.0 - roughnessFactor * 2.0;
    vec3 irr = mix(dayL, nightL, uLmNight) * K;
#ifdef SR_LIT
    srIndoorMix = 1.0; srWetMask = 0.0;
    srLocalIrradiance = irr;
    totalEmissiveRadiance = vec3(0.0);
#else
    totalEmissiveRadiance = col * irr * 0.3;
    diffuseColor.rgb = col * 0.2;
#endif
  } else if (role == 3) {
    // Grazing light from a row of fittings. lmU0.z = fitting height, lmU0.w = reach (negative shines down), lmU1.x = pitch.
    // lmU1.z repeats the fittings every so many metres; lmU1.w lights undersides.
    float reach = lmU0.w;
    float h = (q.y - lmU0.z) * sign(reach);
    if (lmU1.z > 0.0 && h >= 0.0) h = mod(h, lmU1.z);
    float R = abs(reach);
    float sc = (fract(along / lmU1.x) - 0.5) * lmU1.x;
    float spread = 0.15 + max(h, 0.0) * 0.35;
    float lobe = exp(-sc * sc / (spread * spread));
    lobe = mix(min(1.0, spread * 1.7 / lmU1.x), lobe, 1.0 - smoothstep(lmU1.x * 0.2, lmU1.x * 0.8, px));
    float face = max(lmVert, lmU1.w * step(n.y, -0.5));
    float fall = step(-0.2, h) * exp(-max(h, 0.0) / R) * face;
    // the cheek turned toward the fitting takes more light than the far one
    float cheek = 0.8 + 0.35 * dot(n.xz, vec2(0.6, 0.8));
    totalEmissiveRadiance = t3.rgb * col * cheek * (lobe * fall + lmU1.y * fall) * night * vLmInfo.y;
  } else if (lmU1.z > 0.0) {
    // Fixture light carried per vertex, used where no bake applies.
    totalEmissiveRadiance = t3.rgb * col * vLmInfo.y * night;
  } else totalEmissiveRadiance *= K;
}
${GL_OPAQUE}`;

// Without local probes, the lower sky reflected in the glass is broken by an invented skyline.
const LIT = /* glsl */`
{
  // Deeper shade in recesses: authored occlusion and tight baked corners also hold back bounced and direct light.
  float occ = gOcc * mix(1.0, vLmColor.a, 0.75);
  float tight = mix(1.0, smoothstep(0.1, 0.75, lmBakeSky) * 0.6 + 0.4, lmBakeOn);
  reflectedLight.indirectDiffuse *= occ * tight;
  reflectedLight.indirectSpecular *= occ * tight;
  reflectedLight.directDiffuse *= mix(1.0, occ * tight, 0.5);
  // unlit glazing stays dark after dusk
  float dim = 1.0 - 0.55 * gDim * uLmNight;
  reflectedLight.indirectSpecular *= dim;
  reflectedLight.indirectDiffuse *= dim;
${GL_LIT}}
if (gGlass > 0.0 && gFake > 0.0) {
  vec3 R = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
  float az = atan(R.z, R.x) * 7.0 + 3.0;
  float cell = floor(az), fx = fract(az);
  float r = lmH(vec2(cell, 2.0)), r2 = lmH(vec2(cell, 5.0));
  float hgt = r2 < 0.3 ? -0.05 : 0.03 + 0.3 * r * r;
  float el = R.y - (vLmWorld.y - 60.0) * 0.0012;
  float body = (1.0 - smoothstep(hgt - 0.006, hgt + 0.006, el)) * gIn(fx, 0.08 + 0.2 * r2, 0.95, 0.02);
  float ground = 1.0 - smoothstep(-0.06, -0.02, el);
  // two faces per block and faint floor lines
  float face = mix(0.42, 0.68, step(0.45 + 0.2 * r, fx)) * (0.85 + 0.3 * r2);
  face *= 0.92 + 0.08 * sin(el * 420.0);
  float k = gGlass * gFake;
  reflectedLight.indirectSpecular *= mix(1.0, mix(face, 0.5, ground), k * max(body, ground));
#if LM_TIER >= 2
  // a nearer, darker row and a few lit windows at night
  float az2 = az * 0.6 + 11.0, c2 = floor(az2), f2 = fract(az2);
  float h2 = 0.05 + 0.35 * lmH(vec2(c2, 8.0));
  float near2 = (1.0 - smoothstep(h2 - 0.004, h2 + 0.004, el)) * gIn(f2, 0.3, 0.7, 0.01) * step(0.55, lmH(vec2(c2, 3.0)));
  reflectedLight.indirectSpecular *= mix(1.0, 0.35, k * near2);
  vec2 wid = floor(vec2(az * 8.0, el * 70.0));
  totalEmissiveRadiance += vec3(1.0, 0.8, 0.55) * 0.05 * gK() * uLmNight * k * body * step(0.8, lmH(wid));
#endif
}
if (gFloor > 0.0) {
  // reflections of the ceiling fittings in polished floors
  vec3 R = gN(inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix));
  vec3 q = gQ(vLmWorld);
  float H = lmU0.w, pitch = lmU1.y;
  float up = H - mod(max(q.y - lmU1.x, 0.0), H);
  vec2 hit = q.xz + R.xz / max(R.y, 0.05) * up;
  vec2 c = (fract(hit / pitch) - 0.5) * pitch;
  float spot = exp(-dot(c, c) / (0.08 + 0.02 * up));
  float fres = 0.1 + 0.9 * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);
  vec3 sheen = vec3(spot);
  if (lmU1.z > 0.0) {
    // long soft reflections of the coved stone blocks
    vec3 lq = q;
    float wallX = ${f(PODIUM.x1 - 11)};
    float tw = (wallX - lq.x) / min(R.x, -0.02);
    vec3 hp = lq + R * tw;
    float blk = gIn(fract((hp.z + 18.0) / 10.0), 0.2, 0.8, 0.12) * (1.0 - smoothstep(lmU1.z - 1.0, lmU1.z + 1.0, hp.y)) * step(R.x, 0.0);
    float edge = exp(-abs(hp.y - lmU1.z) / 1.2) * gIn(fract((hp.z + 18.0) / 10.0), 0.15, 0.85, 0.15);
    sheen = sheen * 0.3 + vec3(0.45 * blk + 1.4 * edge * step(R.x, 0.0));
    fres = 0.3 + 0.7 * fres;
    reflectedLight.indirectSpecular *= 0.35;
  }
  reflectedLight.indirectSpecular += t3.rgb * sheen * fres * gFloor * lmU0.z * gK() * mix(0.6, 1.6, uLmNight);
}
`;

const GLASS = /* glsl */`
vec3 V = normalize(vViewPosition);
float ndv = clamp(abs(dot(lmN0, V)), 0.0, 1.0);
float fres = lmU0.x + (1.0 - lmU0.x) * pow(1.0 - ndv, 4.0);
vec2 pane = floor(vLmUv / vec2(1.8, 3.0));
float pr = lmH(pane + 1.7);
normal = normalize(lmN0 + (lmTg * (pr - 0.5) + lmBt * (lmH(pane + 5.3) - 0.5)) * 0.01);
diffuseColor.rgb = vLmColor.rgb;
metalnessFactor = 1.0;
roughnessFactor = 0.05 + 0.03 * pr + 0.05 * lmN(vLmUv * 1.3);
gFres = fres * mix(1.0, 0.6, uLmNight);
gBody = lmU0.y * mix(1.0, 0.55, uLmNight);
gCell = 0.0;
vec2 gw = max(abs(lmDu1) + abs(lmDu2), vec2(1e-3));
if (lmU0.z > 0.0) {
  // photovoltaic glazing: modules of dark cells with clear margins
  vec2 mod2 = vec2(2.5, 1.5), m = fract(vLmUv / mod2) * mod2;
  float inside = gIn(m.x, 0.2, 2.3, gw.x) * gIn(m.y, 0.18, 1.32, gw.y);
  float gap = max(gCov(vLmUv.x / 0.21, 0.0, 0.12, gw.x / 0.21), gCov(vLmUv.y / 0.19, 0.0, 0.12, gw.y / 0.19));
  gCell = inside * (1.0 - gap) * lmU0.z;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.07, 0.12), gCell);
  roughnessFactor = mix(roughnessFactor, 0.18, gCell);
}
#if LM_TIER >= 2
// faint vertical cleaning streaks
float streak = smoothstep(0.5, 1.0, lmN(vec2(vLmUv.x * 6.0, vLmUv.y * 0.5)));
roughnessFactor += 0.03 * streak;
gBody += 0.01 * streak;
#endif
`;
// Reflections keep their strength while the pane stays clear.
const GLASS_LIT = /* glsl */`
vec3 refl = (reflectedLight.indirectSpecular + min(reflectedLight.directSpecular, vec3(6.0))) * gFres * 1.6;
float lum = dot(refl, vec3(0.3, 0.6, 0.1)) / gK();
float a = clamp(max(gBody + gFres * 0.6, lum / (lum + 1.0)), 0.04, 0.9);
reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = refl / a;
totalEmissiveRadiance = vec3(0.0);
if (gCell > 0.0) {
  a = mix(a, 0.92, gCell);
  reflectedLight.indirectSpecular = refl / a;
  reflectedLight.indirectDiffuse = vec3(0.012, 0.016, 0.026) * gCell * gK() * (1.0 - 0.7 * uLmNight);
}
diffuseColor.a = a;
`;

export const skin: THREE.Material = extendUber({ id: 'guoco-skin-2', pars: PARS, code: CODE, lit: LIT, uniforms: fitUniforms });
export const glaze: THREE.Material = extendUber({
  id: 'guoco-glass-2', pass: 'glass', pars: COMMON + 'float gFres = 0.0; float gBody = 0.0; float gCell = 0.0;', code: GLASS, lit: GLASS_LIT,
});
