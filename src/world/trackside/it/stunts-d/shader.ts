// Surface patterns for built pads, rails and ramps, spliced into the kit's prop shader so they add no program.
// Codes run from 384 to 415, clear of the kit's patterns and of the other layers sharing this program.
// vExt.xy is the size of the face (uv from its corner, or from the centre line on beds and decks),
// vExt.z one value per pattern and vExt.w a seed. vMat.w carries a second value.

import { MORE_AFTER, MORE_BODY, MORE_HEAD } from '../stunts-d2/shader';

const B = 384;
export const D = { steel: B, tread: B + 1, rubber: B + 2, concrete: B + 3, wood: B + 4, paint: B + 5, led: B + 6, bed: B + 7, deck: B + 8, hazard: B + 9, rail: B + 10, sheet: B + 11, board: B + 12 } as const;
export const CUE = { none: 0, boost: 1, ride: 2, glide: 3 } as const;

const HEAD = /* glsl */ `
float sdForm = 1.0, sdSpec = 1.0;
struct SdS { vec3 rel; vec2 n; float r; float ao; };
float sdL(float d, float w, float f) { return clamp((w - abs(d)) / f + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / f); }
float sdIn(float x, float a, float b, float f) { return clamp(min(x - a, b - x) / f + 0.5, 0.0, 1.0); }
float sdE(float x, float p) { return (0.5 - abs(fract(x / p) - 0.5)) * p; }
float sdC(float x, float p) { return (fract(x / p) - 0.5) * p; }
vec3 sdCalm(vec3 c, float k) { return mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), k); }
vec3 sdCue(float c, vec3 plain) { return c < 0.5 ? plain : c < 1.5 ? sdCalm(uBoost, 0.35) : c < 2.5 ? sdCalm(uTrav, 0.35) * 1.3 : sdCalm(uGlide, 0.25); }
`;

const SCAN = /* glsl */ `
SdS sdMk(vec3 a, vec4 d, float k) { SdS o; o.rel = clamp(1.0 + (a / uMean - 1.0) * k, 0.3, 2.2); o.n = d.rg * 2.0 - 1.0; o.r = d.b - 0.5; o.ao = d.a; return o; }
SdS sdP(float l, float t, vec2 m, vec2 dx, vec2 dy, float k) { return sdMk(tsProp(uPropA, m / t, l, dx / t, dy / t).rgb, tsProp(uPropD, m / t, l, dx / t, dy / t), k); }
SdS sdConc(vec2 m, vec2 dx, vec2 dy) { return sdP(0.0, uPropTile.x, m, dx, dy, 1.1); }
SdS sdMetal(vec2 m, vec2 dx, vec2 dy) { return sdP(2.0, uPropTile.z, m, dx, dy, 1.0); }
SdS sdGrit(vec2 m, vec2 dx, vec2 dy) { return sdP(3.0, uPropTile.w * 1.4, m, dx * 1.0, dy, 1.0); }
SdS sdWood(vec2 m, vec2 dx, vec2 dy) { float t = uGroundTile.z; return sdMk(tsGround(uGroundA, m / t, 2.0, dx / t, dy / t).rgb, tsGround(uGroundD, m / t, 2.0, dx / t, dy / t), 1.3); }
`;
const PLAIN = /* glsl */ `
SdS sdNone(vec2 m, vec2 dx, vec2 dy) { vec4 g = textureGrad(uGrain, m / 1.7, dx / 1.7, dy / 1.7); SdS o; o.rel = vec3(0.8 + 0.45 * g.r); o.n = (g.gb - 0.5) * 0.8; o.r = 0.0; o.ao = 1.0; return o; }
#define sdConc sdNone
#define sdMetal sdNone
#define sdGrit sdNone
#define sdWood sdNone
`;
const TYRE = /* glsl */ `float sdTyre(vec2 uv, vec2 dx, vec2 dy) { return pbrDecal(PBRD_TYRE_RUBBER, uv, dx, dy).alpha; }\n`;
const NO_TYRE = /* glsl */ `float sdTyre(vec2 uv, vec2 dx, vec2 dy) { float x = abs(abs(uv.x - 0.5) - 0.36); return (1.0 - smoothstep(0.04, 0.12, x)) * 0.5 * step(0.0, uv.y) * step(uv.y, 1.0) * (0.5 + tsN(uv * vec2(30.0, 3.0))); }\n`;

const LIB = /* glsl */ `
// Chequer plate lozenges.
float sdTread(vec2 uv, out vec2 f) {
  vec2 c = uv / 0.07, ci = floor(c); f = fract(c) - 0.5;
  float sg = mod(ci.x + ci.y, 2.0) * 2.0 - 1.0;
  vec2 r = vec2(f.x + sg * f.y, f.y - sg * f.x) * 0.7071;
  return 1.0 - smoothstep(0.7, 1.1, length(r / vec2(0.45, 0.14)));
}
// Boards along x. Returns the gap coverage.
float sdBoards(vec2 m, vec2 dx, vec2 dy, float bw, float seed, inout vec3 alb, inout vec2 bmp, inout float ao) {
  float fy = abs(dx.y) + abs(dy.y) + 1e-4, fx = abs(dx.x) + abs(dy.x) + 1e-4;
  float row = floor(m.y / bw), cy = m.y / bw - row, rh = tsH2(vec2(row, seed + 3.0));
  float bl = 2.6 + 1.8 * rh, al = m.x / bl + rh * 7.0, seg = floor(al), cx = al - seg;
  float bh = tsH2(vec2(seg, row + seed * 3.0)), b2 = fract(bh * 17.31);
  float k = 1.0 - smoothstep(bw * 0.3, bw * 1.0, fy);
  SdS s = sdWood(m + vec2(bh * 5.0, b2 * 3.0), dx, dy);
  float lum = dot(alb, vec3(0.333));
  vec3 tone = mix(alb, vec3(lum) * vec3(1.04, 1.0, 0.95), 0.15 + 0.35 * b2) * (0.8 + 0.38 * bh);
  alb = mix(alb, tone, k) * mix(vec3(dot(s.rel, vec3(0.333))), s.rel, 0.6);
  float e = min(cy, 1.0 - cy) * bw, ex = min(cx, 1.0 - cx) * bl;
  float gap = mix(0.1, max(sdL(e, 0.008, fy), sdL(ex, 0.006, fx)), k);
  float bev = (1.0 - smoothstep(0.0, 0.03, e)) * k;
  bmp = s.n * 1.1 + vec2(0.0, (cy < 0.5 ? -1.0 : 1.0) * bev * 0.8);
  alb *= 1.0 - 0.7 * gap; ao *= 1.0 - 0.55 * gap;
  float close = 1.0 - smoothstep(0.006, 0.02, fy);
  if (close > 0.0) {
    float l = length(vec2(sdC(m.x, 0.6), (abs(cy - 0.5) - 0.27) * bw));
    alb *= 1.0 - 0.6 * (1.0 - smoothstep(0.007, 0.012, l)) * close;
  }
  return gap;
}
`;

const BODY = /* glsl */ `
  int id = int(code) - ${B}; emode = 0; pid = 2;
  vec2 dx = dFdx(uv), dy = dFdy(uv), fa = abs(dx) + abs(dy) + 1e-4;
  float fp = sqrt(length(dx) * length(dy)) + 1e-4;
  vec2 sz = vExt.xy; float ex = vExt.z, seed = vExt.w, par = vMat.w;
  // Seeds past 1000 carry the floodlight a structure has of its own.
  float own = floor(seed / 1000.0) * 0.05; seed -= floor(seed / 1000.0) * 1000.0;
  bool panelled = sz.x > 0.01;
  vec2 pe = panelled ? min(uv, sz - uv) : vec2(9.0);
  float edge = min(pe.x, pe.y);
  float close = 1.0 - smoothstep(0.008, 0.03, fp), mid = 1.0 - smoothstep(0.03, 0.1, fp);
  vec3 nV = normalize(vNormal), nW = (vec4(nV, 0.0) * viewMatrix).xyz;
  float up = nW.y, side = 1.0 - smoothstep(0.5, 0.8, abs(up));
  vec2 wq = uv + seed * 7.31;
  vec4 M1 = textureGrad(uMacro, wq / 11.0, dx / 11.0, dy / 11.0);
  vec4 M2 = textureGrad(uMacro, wq / 2.7 + 0.31, dx / 2.7, dy / 2.7);
  float form = 1.0, fill = 0.8;
#ifdef TS_LOCAL
  const float calm = 1.0;
#else
  const float calm = 0.6;
#endif

  if (id == 0) {
    // Galvanised or painted steel. par adds chipping.
    SdS s = sdMetal(wq, dx, dy);
    float g = dot(s.rel, vec3(0.333));
    alb *= mix(1.0, g, 0.7) * (0.88 + 0.24 * M1.r);
    float chip = smoothstep(0.72, 0.95, M2.a * 0.8 + (g - 1.0) + grain * 0.6 + (1.0 - smoothstep(0.0, 0.06, edge)) * 0.25) * (0.35 + par);
    alb = mix(alb, met > 0.3 ? alb * vec3(0.62, 0.55, 0.5) : vec3(0.16, 0.155, 0.15), clamp(chip, 0.0, 0.7) * mid);
    alb = mix(alb, alb * vec3(0.72, 0.64, 0.56), smoothstep(0.6, 0.9, M2.g) * side * 0.5);
    rgh = clamp(rgh + s.r * 0.6 + (M2.a - 0.5) * 0.2, 0.3, 1.0); bmp = s.n * 0.6; ao *= mix(1.0, s.ao, 0.6);
  } else if (id == 1) {
    // Chequer plate, polished on the lozenges.
    SdS s = sdMetal(wq, dx, dy);
    vec2 f; float lz = sdTread(uv, f), k = 1.0 - smoothstep(0.008, 0.025, fp);
    alb *= mix(1.0, dot(s.rel, vec3(0.333)), 0.6) * (0.85 + 0.3 * M1.r) * mix(1.0, 0.78 + 0.55 * lz, k);
    alb = mix(alb, vec3(0.03), smoothstep(0.62, 0.9, M2.a) * 0.35);
    bmp = f * lz * 1.8 * k + s.n * 0.3;
    rgh = clamp(rgh + (M1.a - 0.5) * 0.2 - lz * 0.12 * k, 0.35, 0.9); sdSpec = 0.7;
  } else if (id == 2) {
    // Moulded rubber. par 1: grip studs, 2: ribs across x.
    SdS s = sdGrit(wq, dx, dy);
    alb = alb * mix(vec3(1.0), s.rel, 0.8) * (0.85 + 0.3 * M1.r) + vec3(0.012, 0.011, 0.01) * M2.a;
    bmp = s.n * 0.7; rgh = clamp(rgh, 0.7, 1.0);
    if (par > 1.5) {
      float c = sdC(uv.x, 0.09), rib = sdL(c, 0.018, fa.x), k = 1.0 - smoothstep(0.02, 0.06, fa.x);
      alb *= mix(0.92, 1.0 - 0.4 * rib, k); bmp.x += sign(c) * rib * 0.9 * k; ao *= 1.0 - 0.3 * rib * k;
    } else if (par > 0.5) {
      vec2 c = fract(uv / 0.1) - 0.5; float k = 1.0 - smoothstep(0.015, 0.04, fp);
      float st = 1.0 - smoothstep(0.2, 0.32, length(c));
      alb *= mix(1.0, 0.85 + 0.4 * st, k); bmp += c * st * 2.2 * k;
    }
    sdSpec = 0.6;
  } else if (id == 3) {
    // Precast concrete; par is the unit length, uv.y the height.
    float ul = par > 0.1 ? par : 3.0, uh = tsH2(vec2(floor(uv.x / ul), seed + 1.0));
    SdS s = sdConc(uv + uh * 7.0, dx, dy);
    float g = dot(s.rel, vec3(0.333)) - 1.0;
    alb *= s.rel * (0.86 + 0.26 * uh) * (0.9 + 0.2 * M1.r);
    float j = sdL(sdE(uv.x, ul), 0.012, fa.x);
    alb *= 1.0 - 0.65 * j; ao *= (1.0 - 0.5 * j) * s.ao;
    float smear = dist < 70.0 ? tsScuff(uv, 5.0, 0.22, 0.2, 0.05, 0.5, seed + 3.0) * side : 0.0;
    alb = mix(alb, vec3(0.035), smear * 0.6);
    alb *= mix(vec3(0.75, 0.72, 0.68), vec3(1.0), mix(1.0, smoothstep(0.0, 0.15 + 0.1 * M1.a + g * 0.1, uv.y), side));
    fill = 1.1;
    rgh = clamp(rgh + s.r * 0.5, 0.6, 1.0); bmp = s.n * 1.2;
  } else if (id == 4) {
    // Timber along x. par is the board width, 0 for one solid member.
    if (par < 0.01) { SdS s = sdWood(wq, dx, dy); alb *= mix(vec3(dot(s.rel, vec3(0.333))), s.rel, 0.6) * (0.85 + 0.3 * M1.r); bmp = s.n; }
    else sdBoards(uv, dx, dy, par, seed, alb, bmp, ao);
    alb *= mix(vec3(1.0), vec3(0.74, 0.76, 0.82), uNight); rgh = max(rgh, 0.65);
  } else if (id == 5) {
    // Worn marking paint. par is a low glow.
    float wear = smoothstep(0.62, 0.9, M2.a * 0.8 + M1.r * 0.3 + grain * 0.6) * 0.6;
    alb *= (1.0 + grain * 0.35) * (0.9 + 0.2 * M1.r);
    alb = mix(alb, vec3(0.06), wear * 0.6);
    retro = 0.3 * (1.0 - wear);
    em = vColor.rgb * par * mix(0.35, 1.0, uNight) * (1.0 - wear * 0.7); sdLit = step(0.01, par);
    rgh = max(rgh, 0.55);
  } else if (id == 6) {
    // Diffused light bar. uv = (along in metres, across -1..1). ex is its place in the chase, par its strength.
    float a = abs(uv.y), core = 1.0 - smoothstep(0.1, 1.0, a);
    float seg = sdL(sdE(uv.x, 0.5), 0.015, fa.x);
    float dots = mix(1.0, 0.7 + 0.45 * (1.0 - smoothstep(0.01, 0.03, abs(sdC(uv.x, 0.08)))), close);
    float run = ex < -0.5 ? 1.0 : 0.8 + 0.35 * sq(0.5 + 0.5 * sin(ex * 0.9 - uTime * 7.0));
    vec3 c = sdCalm(vColor.rgb, mix(0.2, 0.35, uNight));
    float dirt = 1.0 - 0.25 * smoothstep(0.55, 0.9, M2.a);
    alb = c * 0.4 * (0.8 + 0.3 * core) * (1.0 - seg * 0.8); rgh = 0.5; sdSpec = 0.4;
    em = mix(c, vec3(1.0), 0.08 * core) * par * run * dots * dirt * (0.75 + 0.4 * core) * (1.0 - seg * 0.85) * mix(1.0, 0.85, uNight) * calm;
    sdLit = 1.0;
    form = 0.0;
  } else if (id == 7) {
    // Bed of a pad. uv = (across from the centre, along), sz = (half width, length). ex: 0 steel plates, 1 moulded rubber.
    float hw = sz.x, L = sz.y;
    vec2 e2 = vec2(hw - abs(uv.x), min(uv.y, L - uv.y));
    float e = min(e2.x, e2.y), gap;
    if (ex < 0.5) {
      vec2 n = max(vec2(1.0), floor(vec2(hw * 2.0, L) / vec2(1.2, 1.6) + 0.5)), cs = vec2(hw * 2.0, L) / n;
      vec2 q = (uv + vec2(hw, 0.0)) / cs, ci = floor(q), f = q - ci, d2 = min(f, 1.0 - f) * cs;
      float ph = tsH2(ci + seed);
      SdS s = sdMetal(uv + ph * 5.0, dx, dy);
      vec2 tf; float lz = sdTread(uv + ph, tf), k = 1.0 - smoothstep(0.008, 0.025, fp);
      alb *= mix(1.0, dot(s.rel, vec3(0.333)), 0.8) * (0.85 + 0.3 * ph) * mix(1.0, 0.8 + 0.5 * lz, k);
      gap = max(sdL(d2.x, 0.008, fa.x), sdL(d2.y, 0.008, fa.y));
      float bl = length(d2 - 0.07), bolt = (1.0 - smoothstep(0.014, 0.022, bl)) * close;
      alb = mix(alb, vec3(0.3), bolt);
      bmp = tf * lz * 1.5 * k + s.n * 0.6 + (1.0 - smoothstep(vec2(0.0), vec2(0.03), d2)) * sign(f - 0.5) * 0.7 * mid;
      rgh = clamp(0.62 + s.r * 0.5 + (ph - 0.5) * 0.1, 0.4, 0.95); met = 0.25;
    } else {
      vec2 n = max(vec2(1.0), floor(vec2(hw * 2.0, L) / vec2(1.0, 1.0) + 0.5)), cs = vec2(hw * 2.0, L) / n;
      vec2 q = (uv + vec2(hw, 0.0)) / cs, ci = floor(q), f = q - ci, d2 = min(f, 1.0 - f) * cs;
      float ph = tsH2(ci + seed);
      SdS s = sdGrit(uv + ph * 5.0, dx, dy);
      vec2 c = fract(uv / 0.12) - 0.5; float k = 1.0 - smoothstep(0.015, 0.045, fp), st = 1.0 - smoothstep(0.22, 0.34, length(c));
      alb *= mix(vec3(1.0), s.rel, 0.8) * (0.85 + 0.3 * ph) * mix(1.0, 0.85 + 0.45 * st, k);
      gap = max(sdL(d2.x, 0.01, fa.x), sdL(d2.y, 0.01, fa.y));
      bmp = c * st * 2.0 * k + s.n * 0.6 + (1.0 - smoothstep(vec2(0.0), vec2(0.04), d2)) * sign(f - 0.5) * 0.8 * mid;
      rgh = 0.85; met = 0.0;
    }
    alb *= (1.0 - 0.75 * gap) * (0.88 + 0.24 * M1.r); ao *= (1.0 - 0.5 * gap) * mix(0.6, 1.0, smoothstep(0.0, 0.18, e));
    vec2 tsz = vec2(1.9, 8.0);
    float ty = sdTyre(vec2((uv.x + (fract(seed * 3.1) - 0.5) * 0.8) / tsz.x + 0.5, uv.y / tsz.y + 0.05), dx / tsz, dy / tsz);
    alb = mix(alb, vec3(0.02), ty * 0.6); rgh -= ty * 0.12;
    // A little spill from the light bars.
    em = sdCue(par, uBoost) * 0.012 * calm; sdLit = 1.0;
    sdSpec = 0.45; form = 0.5;
  } else if (id == 8) {
    // Ramp deck. uv = (across from the centre, along), sz = (half width, length), ex = cue, par: 0 composite panels, 1 timber.
    float hw = sz.x, L = sz.y, x = uv.x, y = uv.y, ax = abs(x);
    float lanes = max(1.0, floor(hw * 2.0 / 6.0 + 0.5)), lw = hw * 2.0 / lanes;
    float li = clamp(floor((x + hw) / lw), 0.0, lanes - 1.0), lx = x + hw - (li + 0.5) * lw;
    float gap, tone; vec3 base = alb;
    if (par > 0.5) {
      vec2 b2 = vec2(0.0);
      gap = sdBoards(uv.yx, dx.yx, dy.yx, 0.24, seed, alb, b2, ao); bmp = b2.yx;
      alb *= mix(vec3(1.0), vec3(0.8, 0.82, 0.88), uNight);
      tone = clamp(dot(alb, vec3(0.333)) / max(dot(base, vec3(0.333)), 1e-3), 0.4, 1.5);
      rgh = 0.8;
    } else {
      float n = max(1.0, floor(lw / 1.6 + 0.5)), sw = lw / n, rows = max(2.0, floor(L / 2.2 + 0.5)), pl = L / rows;
      vec2 cs = vec2(sw, pl), q = vec2((x + hw) / sw, y / pl), ci = floor(q), f = q - ci, d2 = min(f, 1.0 - f) * cs;
      float ph = tsH2(ci + seed * 5.0);
      SdS s = sdGrit(uv + ph * 9.0, dx, dy);
      float g = dot(s.rel, vec3(0.333));
      alb *= mix(1.0, g, 0.8) * (0.78 + 0.42 * ph);
      tone = (0.9 + 0.2 * ph) * mix(1.0, g, 0.6);
      gap = max(sdL(d2.x, 0.02, fa.x), sdL(d2.y, 0.02, fa.y));
      alb *= (1.0 - 0.75 * gap) * mix(0.82, 1.0, smoothstep(0.0, 0.1, min(d2.x, d2.y))); ao *= 1.0 - 0.5 * gap;
      bmp = s.n * 0.8 + (1.0 - smoothstep(vec2(0.0), vec2(0.035), d2)) * sign(f - 0.5) * 0.8 * mid + (vec2(ph, fract(ph * 7.0)) - 0.5) * 0.06;
      float bl = length(vec2(d2.x - 0.08, sdC(y, 0.55))), bolt = (1.0 - smoothstep(0.015, 0.024, bl)) * close;
      alb = mix(alb, vec3(0.3), bolt);
      float rf = sdC(y, 0.25), rib = sdL(rf, 0.018, fa.y) * step(0.18, min(d2.x, d2.y)) * step(0.4 * L, y);
      alb *= 1.0 - 0.22 * rib; bmp.y += rib * sign(rf) * 0.7;
      rgh = 0.82;
    }
    alb *= 0.9 + 0.2 * M1.r;
    float lh = tsH2(vec2(li, seed + 9.0));
    vec2 tsz = vec2(1.9, 8.0);
    float ty = sdTyre(vec2((lx + (lh - 0.5) * 0.8) / tsz.x + 0.5, y / tsz.y + 0.02), dx / tsz, dy / tsz);
    float wearN = smoothstep(0.6, 0.95, M2.a * 0.7 + M1.r * 0.4 + grain * 0.4) * 0.7;
    vec3 cue = sdCue(ex, par > 0.5 ? vec3(0.6, 0.58, 0.52) : vec3(0.55, 0.36, 0.07));
    if (par > 0.5) {
      // Stained running lanes carry the markings.
      float field = sdIn(abs(lx), -1.0, lw * 0.5 - 0.9, fa.x) * sdIn(y, 0.7, L - 1.1, fa.y);
      alb = mix(alb, vec3(0.05, 0.042, 0.036) * tone * 1.3, field * 0.75);
    }
    float cw = min(min(lw * 0.34, 2.0), L * 0.22), th = min(0.7, L * 0.085), rise = cw * 0.6, span = max(L - 2.6 - rise - th, 0.0);
    float cnt = max(1.0, min(3.0, floor(span / (th * 3.0)) + 1.0)), pitch = cnt > 1.0 ? span / (cnt - 1.0) : 99.0;
    float cy0 = y - 1.0 - rise - th * 0.5 + abs(lx) * 0.6, ci0 = clamp(floor(cy0 / pitch + 0.5), 0.0, cnt - 1.0);
    float chev = sdL(cy0 - ci0 * pitch, th * 0.5, fa.y + fa.x * 0.5) * clamp((cw - abs(lx)) / fa.x + 0.5, 0.0, 1.0);
    float lines = sdL(hw - 0.8 - ax, 0.1, fa.x);
    float lip = sdIn(y, L - 0.8, L - 0.25, fa.y);
    float paint = max(chev, lines) * (1.0 - gap * 0.8) * (1.0 - 0.25 * wearN) * (1.0 - 0.25 * ty);
    vec3 pc = cue * mix(1.0, tone, 0.6) * 0.8;
    alb = mix(alb, pc, paint * 0.95);
    vec3 lc = ex > 0.5 ? pc : vec3(0.7, 0.4, 0.04) * mix(1.0, tone, 0.5);
    alb = mix(alb, mix(vec3(0.03), lc, step(0.5, fract((x + y) / 0.9))), lip * (1.0 - gap * 0.8) * 0.95);
    em = cue * max(chev, lip * 0.5) * step(0.5, ex) * mix(0.12, ex > 2.5 ? 0.16 : 0.3, uNight) * (1.0 - gap); sdLit = step(0.5, ex) * chev;
    retro = max(paint, lip) * 0.35;
    alb = mix(alb, vec3(0.025), ty * mix(0.6, 0.3, paint));
    sdSpec = 0.35; bmp *= 0.7; form = 0.5;
  } else if (id == 9) {
    // Diagonal hazard stripes; par is the pitch.
    float p = par > 0.05 ? par : 0.6;
    float s = mix(sdL(sdC(uv.x + uv.y, p), p * 0.25, fp * 1.4), 0.5, smoothstep(p * 0.3, p, fp));
    alb = mix(vec3(0.025), alb, s) * (0.85 + 0.25 * M1.r) * (1.0 + grain * 0.3);
    alb = mix(alb, vec3(0.08), smoothstep(0.65, 0.9, M2.a) * 0.45);
    retro = 0.25 * s; rgh = max(rgh, 0.6);
  } else if (id == 10) {
    // Ground steel. uv = (along, around 0..1 with 0.5 on top). ex is the coupling pitch.
    float top = 1.0 - abs(uv.y - 0.5) * 2.0;
    float brush = tsN(vec2(uv.x * 0.7, uv.y * 60.0)), sc = tsN(vec2(uv.x * 3.0 + seed, uv.y * 25.0));
    float pol = smoothstep(0.55, 0.9, top + (sc - 0.5) * 0.3);
    alb *= (0.85 + 0.25 * brush) * (0.9 + 0.2 * M1.r) * mix(0.8, 1.25, pol);
    float cp = ex > 0.1 ? ex : 6.0, j = sdL(sdE(uv.x, cp), 0.01, fa.x);
    alb *= 1.0 - 0.7 * j;
    alb = mix(alb, vec3(0.05), smoothstep(0.7, 0.95, sc) * pol * 0.35);
    rgh = mix(rgh, rgh * 0.7, pol) + (brush - 0.5) * 0.1;
    sheen = 0.05 * pol;
  } else if (id == 11) {
    // Composite or plywood sheet with anti-slip grit. par > 0.5 adds wood figure.
    SdS s; if (par > 0.5) s = sdWood(wq, dx, dy); else s = sdGrit(wq, dx, dy);
    alb *= mix(vec3(1.0), s.rel, 0.7) * (0.9 + 0.2 * M1.r);
    bmp = s.n * 0.6; rgh = clamp(rgh + s.r * 0.4, 0.65, 1.0); sdSpec = 0.5;
    alb *= mix(0.78, 1.0, smoothstep(0.0, 0.08 + 0.1 * M2.a, edge));
  ${MORE_BODY}} else {
    // Chevron board, arrows along +u. par is the glow.
    float p = max(sz.y, 0.3) * 0.8, ay = abs(uv.y - sz.y * 0.5);
    float a = sdL(sdC(uv.x + ay * 0.8, p), p * 0.2, fp) * clamp((sz.y * 0.4 - ay) / fp + 0.5, 0.0, 1.0);
    a = max(a, 1.0 - smoothstep(0.025, 0.035 + fp, edge));
    alb = mix(vec3(0.025), alb, a) * (0.9 + 0.15 * M1.r);
    retro = 0.5 * a; em = sdCalm(vColor.rgb, 0.3) * a * par * mix(0.3, 1.0, uNight) * calm; sdLit = 1.0;
  }
  if (panelled && (id < 3 || id == 11)) {
    float j = 1.0 - smoothstep(0.0, 0.015 + fp, edge);
    ao *= 1.0 - 0.45 * j; alb *= 1.0 - 0.3 * j;
  }
#ifndef TS_LOCAL
  // Pale surfaces stay below the lit road at night.
  if (id != 6 && id != 12 && own <= 0.0) alb *= 1.0 - (id == 3 || id == 10 ? 0.1 : 0.3) * uNight;
#endif
  float rim = smoothstep(0.0, 0.8, abs(dot(nV, normalize(vViewPosition))));
  sdForm = mix(1.0, mix(0.55, 1.08, smoothstep(-0.8, 0.7, up)) * mix(0.82, 1.0, rim), form) * mix(1.0, ao, 0.4);
  if (own > 0.0 && id != 6 && id != 16 && id != 19) em += alb * vec3(1.0, 0.95, 0.88) * own * uNight * mix(0.5, 1.0, ao) * (0.7 + 0.3 * smoothstep(-1.0, 0.5, up));
  sdFill = fill;
#ifdef SR_LIT
  srPuddleMask = 0.0;
#endif
`;

const FROM = 'vec4 mac2f = vec4(0.5);', TO = 'if (emode > 0) {', LIT = 'vec3 Vv = normalize(vViewPosition);';

/** Adds these patterns ahead of the kit's own. */
export function builtShader(src: string): string {
  const a = src.indexOf(FROM), b = src.indexOf(TO), main = src.search(/void main\s*\(\s*\)/);
  if (a < 0 || b < a || main < 0 || main > a) return src;
  const scans = src.includes('vec4 tsProp(') ? SCAN : PLAIN;
  const tyre = src.includes('PbrSample pbrSample(') && !src.includes('#define PBR_ONE_SAMPLER') && src.includes('PBRD_TYRE_RUBBER') ? TYRE : NO_TYRE;
  const i = a + FROM.length;
  const out = src.slice(0, main) + HEAD + MORE_HEAD + 'float sdFill = -1.0;\n' + scans + tyre + LIB + src.slice(main, i) + `\nif (code > ${B - 0.5} && code < ${B + 31.5}) {${BODY}} else {\n` + src.slice(i, b) + '\n}\n' + src.slice(b);
  return out.replace('diffuseColor = vec4(alb, alpha);', 'if (sdFill >= 0.0) fillK = sdFill;\ndiffuseColor = vec4(alb, alpha);')
    .replace(LIT, () => `reflectedLight.directDiffuse *= sdForm; reflectedLight.indirectDiffuse *= sdForm; reflectedLight.directSpecular *= sdForm * sdSpec; reflectedLight.indirectSpecular *= sdForm * sdSpec;\n${MORE_AFTER}  ${LIT}`);
}
