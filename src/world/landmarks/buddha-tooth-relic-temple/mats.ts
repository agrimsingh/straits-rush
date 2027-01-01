// One extended kit material for the whole temple. Each surface picks a pattern through its `shift` slot
// and a light gain through its glow slot; per-vertex `glow` carries the baked night light and `phase` extra data.
import { extendUber, surface, type BakeSurface, type ScanId, type Surface, type SurfaceSpec } from '../_kit/kit';

export const TILE = 0.34; // barrel tile pitch
export const SLAT = 0.115; // window slat pitch

const PARS = /* glsl */`
float btBox(vec2 p, vec2 lo, vec2 hi, vec2 w) {
  vec2 a = clamp((p - lo) / w + 0.5, 0.0, 1.0) * clamp((hi - p) / w + 0.5, 0.0, 1.0);
  return a.x * a.y;
}
// Stripe train: 1 for the fraction \`duty\` centred in each period.
float btStripe(float x, float duty, float w) {
  float avg = duty;
  float s = lmBand(fract(x), 0.5, duty * 0.5, w);
  return mix(s, avg, smoothstep(0.3, 0.8, w));
}
const vec3 BT_RED = vec3(0.20, 0.036, 0.036);
const vec3 BT_CREAM = vec3(0.62, 0.59, 0.52);
const vec3 BT_GREEN = vec3(0.05, 0.13, 0.10);
const vec3 BT_AMBER = vec3(1.0, 0.6, 0.23);
const vec3 BT_LACQUER = vec3(1.0, 0.8, 0.26);
// Warm light on red lacquer reads red-orange in photographs; keep most of the hue.
vec3 btLit(vec3 c) { return mix(c, vec3(dot(c, vec3(0.4, 0.45, 0.15))), 0.2) + vec3(0.008, 0.006, 0.001); }
// Uplight over an opening: up 0 at the sill, 1 at the head; cx 0 mid-bay, 1 at the jamb.
// Faces the route sees carry a stronger wash that climbs over the lower half and dies before the head.
float btWash(float up, float cx, float hot) {
  float old = exp(-up * 3.0) * max(1.2 - 1.2 * cx * cx, 0.0) + 0.02;
  float rise = exp(-up * 2.00) * (1.0 - smoothstep(0.45, 0.9, up));
  float across = 1.0 - 0.7 * smoothstep(0.3, 1.05, cx);
  return mix(old, rise * across * 1.15 + 0.01, hot);
}
vec3 btWashCol(vec3 c, float hot, float k) {
  vec3 old = (btLit(c) + vec3(0.06, 0.04, 0.012)) * BT_AMBER * 2.4;
  vec3 lit = (mix(btLit(c), vec3(dot(c, vec3(0.3, 0.6, 0.1))), 0.3 * step(c.r, c.g)) + vec3(0.12, 0.08, 0.016)) * BT_AMBER * k;
  return mix(old, lit, hot);
}
// Distance below the nearest ledge that sheds rain (slab tops and sills), in metres above the street.
float btBelowLedge(float y) {
  float d = 9.0;
  d = min(d, y < 6.6 ? 6.6 - y : 9.0);
  if (y >= 6.6) d = y < 7.25 ? 7.25 - y : y < 8.7 ? 8.7 - y : y < 11.1 ? 11.1 - y : y < 12.1 ? 12.1 - y : y < 14.45 ? 14.45 - y : y < 19.3 ? 19.3 - y : y < 20.3 ? 20.3 - y : y < 22.65 ? 22.65 - y : 9.0;
  return d;
}
// Sparse vertical run-off streaks, 0..1.
float btStreak(float u, float d, float len) {
  float a = lmN(vec2(u * 7.0, 1.3)), b = lmN(vec2(u * 1.3, 7.1));
  float reach = len * (0.35 + 0.9 * b) * (0.5 + a);
  return smoothstep(0.45, 0.85, a) * smoothstep(0.3, 0.7, b) * (1.0 - smoothstep(0.0, reach, d));
}
// Light is authored at the preview's exposure; the game lifts exposure several times over after dark.
float btExpo() {
#ifdef SR_LIT
  return srBound ? min(1.0, 1.3 / max(srExposure, 1.0)) : 1.0;
#else
  return 1.0;
#endif
}
`;

const CODE = /* glsl */`
{
  int kind = int(t5.x + 0.5);
  float gain = t5.y;
  vec2 uv = vLmUv;
  vec2 px = max(vec2(length(vec2(dFdx(uv.x), dFdy(uv.x))), length(vec2(dFdx(uv.y), dFdy(uv.y)))), vec2(1e-4));
  float expo = btExpo();
  float night = uLmNight * uLmGlow * expo * 0.9;
  float light = vLmInfo.y * gain;
  float ph = vLmInfo.z;
  vec3 col = diffuseColor.rgb;
  vec3 base = vLmColor.rgb;
  float rough = roughnessFactor, metal = metalnessFactor;
  vec2 bump = vec2(0.0);
  float occ = 1.0;
  vec3 emit = vec3(0.0);
  bool paint = false;
  float day = t5.w;
  float under = 0.5, soK = 1.0;
  float hy = vLmWorld.y - 4.0;
  // Openings and bays on the faces the route sees are shifted along u to mark their stronger light.
  float hot = 0.0;
  if ((kind == 5 || kind == 6 || kind == 7 || kind == 19) && uv.x > 75.0) { hot = 1.0; uv.x -= 100.0; }

  if (kind == 0) {
    // painted timber and plaster. lmU0: x = 1 lacquer, 2 plaster; y = underside darkening.
    float st = lmN(vec2(uv.x * 2.2, uv.y * 0.25) + 3.0);
    col *= 1.0 - t4.z * smoothstep(0.5, 0.95, st);
    // splash dirt where walls meet the street
    col *= mix(0.8, 1.0, smoothstep(0.2, 1.4, hy + 0.5 * st));
    vec2 wp = vec2(vLmWorld.x + vLmWorld.z, hy);
    if (lmU0.x > 0.5 && lmU0.x < 1.5) {
      // lacquer: uneven sheen, sun-faded patches and rubbed edges
      float sheen = lmN(wp * vec2(1.7, 0.9)) * 0.6 + lmN(wp * vec2(9.0, 3.0) + 5.0) * 0.4;
      rough += (sheen - 0.5) * 0.34;
      float fade = smoothstep(0.55, 0.9, lmN(wp * 0.45 + 11.0));
      col = mix(col, col * vec3(0.92, 1.25, 1.2), fade * 0.6);
      // chamfers carry uvs that start at zero; wear gathers on those narrow faces
      float edge = 1.0 - smoothstep(0.0, 0.035, min(abs(uv.x), abs(uv.y)));
      float rub = edge * smoothstep(0.4, 0.8, lmN(wp * 6.0)) * (1.0 - smoothstep(0.02, 0.08, px.x));
      col = mix(col, col * 1.5 + vec3(0.02, 0.012, 0.008), rub * 0.7);
      rough += rub * 0.2;
      // dust settles on upward faces
      col = mix(col, vec3(0.16, 0.12, 0.1), 0.18 * smoothstep(0.6, 0.95, lmWorldN.y));
#if LM_TIER >= 2
      float grain = lmN(vec2(wp.x * 40.0, wp.y * 2.5));
      float near = 1.0 - smoothstep(0.01, 0.04, px.x);
      col *= 1.0 + (grain - 0.5) * 0.16 * near;
      bump.x = (grain - 0.5) * 0.12 * near;
      rough += (grain - 0.5) * 0.12 * near;
#endif
#if LM_TIER >= 3
      // hand-height scuffing and fine crazing
      float hand = (1.0 - smoothstep(0.0, 0.35, abs(hy - 1.4))) * smoothstep(0.5, 0.8, lmN(wp * 14.0));
      col *= 1.0 + 0.25 * hand; rough -= 0.15 * hand;
      float craze = smoothstep(0.47, 0.5, abs(lmN(wp * 22.0) - 0.5) + 0.44) * near;
      col *= 1.0 - 0.12 * craze;
#endif
    } else if (lmU0.x > 1.5) {
      // plaster: run-off under ledges and a soft grime line
      float wallK = 1.0 - smoothstep(0.4, 0.7, abs(lmWorldN.y));
      float d = btBelowLedge(hy);
      float sk = btStreak(wp.x, d, lmU0.z) * wallK;
      float lip = (1.0 - smoothstep(0.0, 0.25, d)) * wallK * 0.08;
      col *= (1.0 - 0.22 * sk - lip) * vec3(1.0, 1.0 - 0.03 * sk, 1.0 - 0.08 * sk);
      rough += 0.08 * sk - 0.06 * (lmN(wp * 0.8) - 0.5);
#if LM_TIER >= 2
      float fine = btStreak(wp.x * 2.7 + 3.0, d, lmU0.z * 1.3) * wallK;
      col *= 1.0 - 0.12 * fine;
      col *= 0.96 + 0.08 * lmN(wp * 12.0) ;
#endif
    }
    if (lmU0.y > 0.0) {
      // bracket joinery: undersides fall into shade
      float dn = smoothstep(0.2, 0.8, -lmWorldN.y);
      col *= 1.0 - lmU0.y * dn;
      occ *= 1.0 - 0.3 * dn;
      under = 0.7;
    }
    paint = true;
  } else if (kind == 1) {
    // barrel tiles
    vec2 g = uv / vec2(${TILE}, 0.36);
    vec2 w = px / vec2(${TILE}, 0.36);
    float aa = 1.0 - smoothstep(0.18, 0.6, w.x);
    float aaV = 1.0 - smoothstep(0.2, 0.7, w.y);
    float c = fract(g.x) - 0.5;
    float id = floor(g.x);
    float barrel = 1.0 - smoothstep(0.2, 0.2 + w.x + 0.03, abs(c));
    float nx = clamp(c / 0.21, -1.0, 1.0);
    float pan = (abs(c) - 0.2) / 0.3;
    float course = fract(g.y * (barrel > 0.5 ? 1.0 : 1.6));
    float r = lmH(vec2(id, floor(g.y)) + 1.7);
    float lane = lmH(vec2(id, 9.1));
    float near = mix(mix(0.5, 0.78, pan) * (0.8 + 0.35 * course), 1.25 - 0.35 * nx * nx, barrel);
    near *= (0.9 + 0.2 * r) * mix(1.0, 0.75 + 0.3 * course, aaV * 0.6);
    float k = mix(0.86, near, aa);
    // broad, irregular weathering in world space so neighbouring faces do not repeat
    vec2 wq = vLmWorld.xz;
    vec2 warp = vec2(lmN(wq * 0.11), lmN(wq * 0.11 + 7.0)) * 4.0;
    float weather = lmN((wq + warp) * 0.16) * 0.55 + lmN((wq - warp) * 0.43 + 3.0) * 0.3 + lmN(vec2(uv.x * 1.3, uv.y * 0.3)) * 0.15;
    float run = smoothstep(0.55, 0.85, lmN(vec2(uv.x * 0.7 + wq.x * 0.05, uv.y * 0.18 + wq.y * 0.05)));
    col = base * k * (0.74 + 0.5 * weather) * mix(1.0, 0.88 + 0.24 * lane, aa) * (1.0 - 0.14 * run);
    col *= mix(vec3(1.0), vec3(0.95, 1.02, 0.94), smoothstep(0.55, 0.8, 1.0 - weather) * 0.8);
    bump.x = mix(-sign(c) * 0.35 * (1.0 - pan), nx * 0.95, barrel) * aa;
    bump.y = (course - 0.5) * 0.25 * aaV;
    rough = mix(0.68, mix(0.82, 0.58, barrel) + 0.15 * (r - 0.5), aa) + (weather - 0.5) * 0.2;
#if LM_TIER >= 2
    // overlap shadow at each course and grit in the pans
    float lap = (1.0 - smoothstep(0.0, 0.12, course)) * aaV;
    col *= 1.0 - 0.25 * lap;
    bump.y += lap * 0.4;
    col *= 0.94 + 0.12 * lmN(uv * 18.0) ;
#endif
    occ = mix(0.92, mix(0.72, 1.0, barrel), aa);
    paint = true;
  } else if (kind == 2) {
    // eave soffit: red rafters over ochre boards, v = metres inward from the lip
    float x = uv.x / ${TILE};
    float raf = btStripe(x, 0.36, px.x / ${TILE});
    float edge = abs(fract(x) - 0.5);
    vec3 board = t2.rgb * (0.85 + 0.3 * lmN(uv * vec2(1.0, 3.0)));
    float sh = smoothstep(0.18, 0.34, edge);
    col = mix(board * mix(0.5, 0.85, sh), base, raf);
    bump.x = -(fract(x) - 0.5) * 2.0 * raf * (1.0 - smoothstep(0.1, 0.4, px.x / ${TILE}));
    rough = 0.7;
    // the outer eave falls dark
    light *= 0.25 + 0.75 * smoothstep(0.3, 2.0, uv.y);
    soK = 0.45 + 0.55 * smoothstep(0.2, 1.8, uv.y);
    paint = true;
  } else if (kind == 3) {
    // row of gilt tile ends; v 0..1 over 0.26 m
    float x = uv.x / ${TILE};
    vec2 q = vec2((fract(x) - 0.5) * ${TILE}, (uv.y - 0.55) * 0.26);
    float d = length(q);
    float aa = 1.0 - smoothstep(0.04, 0.14, px.x);
    float disc = 1.0 - smoothstep(0.075, 0.075 + px.x + 0.01, d);
    float ring = disc * smoothstep(0.045, 0.06, d);
    vec3 grey = t2.rgb;
    float drip = smoothstep(0.1, 0.3, uv.y + 0.3 * (1.0 - abs(fract(x + 0.5) - 0.5) * 2.0));
    vec3 under = mix(BT_RED * 0.6, grey * 0.8, drip);
    vec3 c = mix(under, base * (0.7 + 0.4 * (1.0 - smoothstep(0.0, 0.1, d))), disc);
    c = mix(c, grey * 0.9, ring * 0.7);
    col = mix(mix(grey * 0.65, base, 0.22), c, aa);
    rough = 0.65;
    paint = true;
  } else if (kind == 15) {
    // backing behind modelled tile ends and rafter tails
    col = base * (0.8 + 0.3 * lmN(uv * 3.0));
    rough = 0.7;
    paint = true;
  } else if (kind == 4) {
    // rafter ends with pale painted tips; v 0..1
    float x = uv.x / ${TILE};
    vec2 q = vec2(fract(x) - 0.5, uv.y - 0.45);
    float aa = 1.0 - smoothstep(0.04, 0.14, px.x);
    float tip = btBox(q, vec2(-0.12, -0.2), vec2(0.12, 0.2), vec2(px.x / ${TILE}, px.y));
    col = mix(mix(base * 0.55, t2.rgb, 0.1), mix(base * 0.5, t2.rgb, tip), aa);
    rough = 0.65;
    paint = true;
  } else if (kind == 5 || kind == 6) {
    // vertical-slat window (5) or lattice door (6). uv in metres from the centre;
    // ph packs half width and half height in 5 cm steps plus a seed.
    float code = floor(ph + 0.5);
    vec2 hs = vec2(mod(code, 128.0), mod(floor(code / 128.0), 128.0)) * 0.05;
    float seed = floor(code / 16384.0);
    float r = lmH(vec2(seed, 3.3)), r2 = lmH(vec2(seed, 8.1));
    vec2 e = hs - abs(uv);
    float ed = min(e.x, e.y);
    float fr = 1.0 - smoothstep(0.13, 0.13 + px.x + 0.005, ed);
    float litK = step(0.88, r2) * (0.3 + 0.5 * r);
    vec3 gapC; float bar; vec3 barC;
    if (kind == 5) {
      float n = max(6.0, floor(hs.x * 2.0 / ${SLAT} + 0.5));
      float x = (uv.x / (hs.x * 2.0) + 0.5) * n;
      float w = px.x / (hs.x * 2.0) * n;
      bar = btStripe(x, 0.56, w);
      float aa = 1.0 - smoothstep(0.25, 0.8, w);
      bump.x = (fract(x) - 0.5) * 2.2 * bar * aa;
      barC = base * (0.85 + 0.3 * r);
      // some windows show blinds behind the slats, some an open dark sash
      float blind = step(0.55, lmH(vec2(seed, 1.9)));
      float open = step(0.8, lmH(vec2(seed, 5.5))) * btBox(uv, vec2(0.0, -hs.y), vec2(hs.x, -hs.y * 0.15), px);
      gapC = mix(vec3(0.02, 0.028, 0.026), vec3(0.3, 0.31, 0.3) * (1.0 - 0.75 * uLmNight), blind);
      gapC = mix(gapC, vec3(0.015), open);
      barC = mix(barC, vec3(0.26, 0.28, 0.27), blind * 0.3 * (1.0 - uLmNight));
      barC = mix(barC, barC * 0.6, open);
      // transom rail a little below the middle
      float rail = 1.0 - smoothstep(0.04, 0.04 + px.y + 0.005, abs(uv.y + hs.y * 0.15));
      bar = max(bar, rail);
      barC *= 1.0 - 0.3 * rail;
      litK *= 0.4;
    } else {
      vec2 g = uv / 0.16;
      vec2 w = px / 0.16;
      vec2 f = abs(fract(g) - 0.5);
      float lat = max(smoothstep(0.3, 0.36, f.x), smoothstep(0.3, 0.36, f.y));
      lat = mix(lat, 0.55, smoothstep(0.3, 0.8, w.x));
      float stile = max(1.0 - step(0.07, abs(uv.x)), 1.0 - step(0.06, abs(uv.y + hs.y * 0.25)));
      float low = step(uv.y, -hs.y * 0.3);
      bar = max(max(lat, stile), low);
      barC = base * mix(1.0, 0.85, low * step(0.12, mod(abs(uv.x), max(hs.x, 0.2))));
      gapC = vec3(0.03, 0.03, 0.028);
    }
    float m = max(bar, fr);
    col = mix(gapC, mix(barC, base, fr), m);
    occ = 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.4, hs.y - uv.y));
    rough = 0.62 + 0.15 * (r - 0.5);
    emit = BT_AMBER * 1.1 * vec3(1.0, 1.3, 1.3) * (1.0 - m) * litK * 0.3;
    // uplight from the sill, strongest mid-bay
    float up = clamp((uv.y + hs.y) / (2.0 * hs.y), 0.0, 1.0);
    float cx = abs(uv.x) / max(hs.x, 0.1);
    float wash = btWash(up, cx, hot);
    emit += btWashCol(col, hot, kind == 5 ? 6.80 : 3.60) * light * wash;
  } else if (kind == 7) {
    // whole bay drawn in the shader. u = bay index, v = 0..1 over the wall height.
    // ph: kind of infill (0 slat, 1 door, 2 plain, 3 ground) + 10 * seed
    float inf = mod(floor(ph + 0.5), 10.0);
    float seed = floor(ph / 10.0);
    float bi = floor(uv.x);
    vec2 f = vec2(fract(uv.x), uv.y);
    vec2 w = px * 1.2;
    float r = lmH(vec2(bi, seed));
    float aa = 1.0 - smoothstep(0.25, 0.7, px.x);
    float colm = btStripe(uv.x + 0.5, 0.16, w.x);
    float top = smoothstep(0.84 - w.y, 0.84 + w.y, f.y);
    vec3 c;
    float win = 0.0, red = colm;
    if (inf > 2.5 && inf < 3.5) {
      win = btBox(f, vec2(0.14, 0.06), vec2(0.86, 0.82), w);
      float post = btStripe(f.x * 3.0 + 0.5, 0.1, w.x * 3.0);
      vec3 inner = r < 0.7 ? vec3(0.05, 0.04, 0.035) : BT_RED * 0.8;
      c = mix(mix(BT_CREAM * 0.7, inner, win), BT_RED, max(max(red, top), max(post * win, 1.0 - smoothstep(0.05, 0.08, f.y))));
      emit = BT_AMBER * vec3(1.0, 1.3, 1.4) * win * (1.0 - post) * step(0.7, r) * 0.1 * (0.5 + f.y);
    } else if (inf > 3.5) {
      // solid red panelling
      float pan = btBox(vec2(fract(f.x * 2.0), f.y), vec2(0.12, 0.12), vec2(0.88, 0.8), w);
      c = BT_RED * mix(1.0, 0.78, pan);
    } else {
      float head = btStripe((f.y - 0.72) / 4.0 + 0.5, 0.012, w.y / 4.0);
      float sill = (1.0 - smoothstep(0.16, 0.16 + w.y, f.y)) * smoothstep(0.11, 0.11 + w.y, f.y);
      float post = (1.0 - smoothstep(0.025, 0.025 + w.x, abs(f.x - 0.5))) * step(0.72, f.y);
      red = max(max(red, head), max(max(sill, post), top));
      if (inf < 0.5) win = btBox(f, vec2(0.2, 0.2), vec2(0.8, 0.7), w);
      else if (inf < 1.5) win = btBox(f, vec2(0.2, 0.02), vec2(0.8, 0.7), w);
      float jamb = btBox(f, vec2(0.16, 0.15), vec2(0.84, 0.72), w) * (1.0 - step(1.5, inf));
      red = max(red, jamb);
      vec3 wc = inf < 0.5 ? mix(BT_GREEN, vec3(0.14, 0.15, 0.14), step(0.6, r) * 0.3) * (0.8 + 0.4 * btStripe(f.x * 20.0, 0.55, w.x * 20.0)) : BT_RED * mix(0.45, 0.9, btStripe(f.y * 16.0, 0.4, w.y * 16.0));
      c = mix(mix(BT_CREAM, BT_RED, red), wc, win);
      // railing hint
      float rail = (1.0 - smoothstep(0.22, 0.22 + w.y, f.y)) * btStripe(f.y * 12.0, 0.4, w.y * 12.0);
      c = mix(c, BT_RED, rail * 0.8);
      c = mix(vec3(0.27, 0.19, 0.17) * (inf > 1.5 ? 1.3 : 1.0), c, aa);
      emit = vec3(1.0, 0.6, 0.25) * win * step(0.9, lmH(vec2(bi + 4.0, seed))) * 0.15;
    }
    col = c * mix(1.0, 0.75, smoothstep(0.6, 1.0, f.y));
    occ = mix(0.95, 0.6, smoothstep(0.55, 1.0, f.y));
    rough = 0.7;
    float wash = (exp(-f.y * 3.6) * 1.4 + 0.03) * max(1.2 - 4.0 * (f.x - 0.5) * (f.x - 0.5), 0.0) + 0.3 * smoothstep(0.8, 1.0, f.y) * colm;
    vec3 farL = (btLit(col) + 0.01) * BT_AMBER * light * wash * mix(1.0, 0.8, win);
    if (hot > 0.5) {
      float cx = abs(f.x - 0.5) * 2.0;
      if (inf > 2.5) {
        // ground storey under the canopy downlights
        float dn = 0.2 + 0.8 * smoothstep(0.2, 0.85, f.y) * (1.0 - 0.7 * cx * cx);
        farL = (btLit(col) + 0.01) * BT_LACQUER * light * dn * 0.8;
      } else {
        float pool = (exp(-f.y * 2.8) * 1.7 + 0.02) * max(1.2 - 1.1 * cx * cx, 0.0) + 0.5 * smoothstep(0.8, 1.0, f.y) * colm;
        vec3 wallL = (btLit(col) + 0.01) * BT_AMBER * pool;
        vec3 winL = btWashCol(col, 1.0, inf < 0.5 ? 6.80 : 3.60) * btWash(clamp((f.y - 0.2) / 0.5, 0.0, 1.0), cx / 0.6, 1.0) * 1.2;
        farL = mix(wallL, winL, win) * light * 1.50;
      }
    }
    emit += farL;
  } else if (kind == 8) {
    // slatted railing seen from afar is geometry; this is the railing band for mid distance. u bays*4, v 0..1
    float posts = btStripe(uv.x + 0.5, 0.12, px.x);
    float sl = btStripe(uv.y * 6.0, 0.45, px.y * 6.0) * step(uv.y, 0.66);
    float fret = btStripe(uv.x * 5.0, 0.25, px.x * 5.0) * step(0.68, uv.y);
    float top = max(max(step(0.88, uv.y), step(abs(uv.y - 0.68), 0.04)), fret);
    float m = clamp(max(max(posts, sl), top), 0.0, 1.0);
    col = mix(t2.rgb, base, m);
    rough = 0.6;
    paint = true;
  } else if (kind == 9) {
    // glazed opening with an interior-mapped room behind. uv in metres from bottom centre.
    // lmU0: x = 1 when mullions are modelled, y = room depth, z = share of lit rooms, w = curtain share.
    float code = floor(ph + 0.5);
    vec2 hs = vec2(mod(code, 256.0), mod(floor(code / 256.0), 256.0)) * 0.05;
    float seed = floor(code / 65536.0);
    vec2 f = vec2(uv.x / hs.x, uv.y / hs.y);
    float n = max(2.0, floor(hs.x * 2.0 / 1.1 + 0.5));
    float mul = max(btStripe((f.x * 0.5 + 0.5) * n + 0.5, 0.07, px.x / (2.0 * hs.x) * n), 1.0 - smoothstep(0.03, 0.05, abs(f.y - 0.78)));
    float fr = max(1.0 - step(f.y, 0.05), 1.0 - step(0.06, (1.0 - abs(f.x)) * hs.x));
    float m = clamp(max(mul, fr), 0.0, 1.0) * (1.0 - lmU0.x);
    vec3 V = normalize(vViewPosition);
    vec3 rd = vec3(dot(-V, lmTg), dot(-V, lmBt), max(dot(V, lmN0), 0.08));
    vec3 ro = vec3(uv, 0.0);
    vec3 lo = vec3(-hs.x - 0.4, -0.3, 0.0), hi = vec3(hs.x + 0.4, hs.y + 0.6, lmU0.y);
    vec3 inv = 1.0 / (rd + vec3(1e-4));
    vec3 tt = max((lo - ro) * inv, (hi - ro) * inv);
    tt.z = hi.z * inv.z;
    float t = min(min(tt.x, tt.y), tt.z);
    vec3 h = ro + rd * t;
    float r = lmH(vec2(seed, 2.0));
    vec3 room;
    if (t == tt.y) room = rd.y > 0.0 ? vec3(0.9, 0.75, 0.55) * (0.6 + 1.6 * btBox(fract(h.xz / 1.6), vec2(0.4), vec2(0.6), vec2(0.08))) : vec3(0.35, 0.22, 0.14);
    else {
      float along = t == tt.x ? h.z : h.x;
      room = mix(vec3(0.4, 0.14, 0.1), vec3(0.55, 0.47, 0.38), step(0.9, h.y) * step(h.y, hs.y - 0.2));
      room *= 0.7 + 0.3 * btStripe(along / 1.4, 0.8, 0.05);
      // timber shelving along the back wall
      float shelf = btBox(vec2(fract(along / 3.0 + r), h.y), vec2(0.2, 0.9), vec2(0.7, 2.1), vec2(0.03));
      room = mix(room, vec3(0.3, 0.18, 0.12) * (0.6 + 0.8 * btStripe(h.y / 0.4, 0.6, 0.05)), shelf * 0.8);
    }
    room *= mix(1.0, 0.55, t / (lmU0.y + 2.0));
    // sheer curtains; lmU1.x marks the tea hall, whose sheers are drawn aside after dusk
    float cur = step(1.0 - lmU0.w, lmH(vec2(seed, 6.0))) * smoothstep(0.1, 0.5, abs(f.x) + 0.6 * lmH(vec2(seed, 7.0)));
    float fold = 0.85 + 0.15 * sin(uv.x * 30.0);
    vec3 dayRoom = mix(room, vec3(0.6, 0.56, 0.5) * fold, cur * 0.8);
    float drawn = smoothstep(0.55, 0.8, abs(f.x) + 0.25 * lmH(vec2(seed, 7.0)));
    // Shallow tea room: a lit back wall with timber shelving, hanging lamps and tables, shifted a little with the view.
    vec2 tp = uv + rd.xy / rd.z * 0.8;
    float cell = floor(tp.x / 1.5 + r), cxr = fract(tp.x / 1.5 + r) - 0.5;
    vec3 teaRoom = vec3(0.5, 0.36, 0.24) * (0.45 + 0.75 * exp(-6.0 * cxr * cxr) * smoothstep(0.2, 0.8, f.y));
    teaRoom *= 1.0 - 0.6 * smoothstep(0.42, 0.46, abs(cxr));
    float cab = btBox(vec2(cxr, tp.y), vec2(-0.3, 0.5), vec2(0.3, 1.7), vec2(0.03, 0.04)) * step(0.4, lmH(vec2(cell, seed)));
    teaRoom = mix(teaRoom, vec3(0.2, 0.1, 0.06) * (0.6 + 0.9 * btStripe(tp.y / 0.4, 0.7, 0.1)), cab * 0.85);
    float lampD = length(vec2(cxr * 1.5, tp.y - hs.y * 0.72));
    teaRoom += vec3(1.2, 0.9, 0.55) * (1.0 - smoothstep(0.1, 0.16, lampD));
    float table = btBox(vec2(fract(uv.x / 1.3 + r), uv.y), vec2(0.15, 0.0), vec2(0.8, 0.8), px);
    teaRoom = mix(teaRoom, vec3(0.12, 0.06, 0.04), table * 0.85);
    teaRoom = mix(teaRoom, vec3(0.4, 0.3, 0.2) * fold, drawn * 0.75);
    vec3 inner = dayRoom * vec3(1.0, 0.84, 0.68);
    col = mix(vec3(0.04, 0.045, 0.045), base, m);
    float dust = (1.0 - smoothstep(0.0, 0.7, uv.y)) * 0.15 + 0.06 * lmN(uv * 1.5 + seed);
    rough = mix(0.08 + dust, 0.6, m);
    metal = mix(0.4, 0.0, m);
    // keep the dusk sky from washing out the tea room
    float dusk = lmU1.x * smoothstep(0.0, 0.5, uLmNight);
    metal *= 1.0 - dusk; rough = mix(rough, 0.4, dusk * (1.0 - m));
    lmGlass = 1.0 - m;
    float on = mix(0.12, 1.0, step(1.0 - lmU0.z, r));
    emit = mix(inner * 0.36, teaRoom * vec3(1.0, 0.7, 0.42) * 0.32, lmU1.x) * (1.0 - m) * on;
    totalEmissiveRadiance += inner * (1.0 - m) * (0.5 + 0.5 * on) * day * (1.0 - uLmNight) * (1.0 - dusk);
    emit += base * BT_AMBER * m * light;
  } else if (kind == 10) {
    // louvred vent
    float sl = btStripe(uv.y / 0.09, 0.55, px.y / 0.09);
    col = base * mix(0.45, 1.1, sl);
    bump.y = (fract(uv.y / 0.09) - 0.5) * (1.0 - smoothstep(0.02, 0.06, px.y));
    rough = 0.6;
    paint = true;
  } else if (kind == 11) {
    emit = t2.rgb * light;
    totalEmissiveRadiance += t2.rgb * light * day * (1.0 - uLmNight);
  } else if (kind == 12) {
    // coffered ceiling
    vec2 g = uv / 0.9;
    vec2 f = abs(fract(g) - 0.5);
    float beam = smoothstep(0.36, 0.4, max(f.x, f.y));
    float med = 1.0 - smoothstep(0.12, 0.16, length(f));
    col = mix(mix(t2.rgb, vec3(0.6, 0.4, 0.1), med), base, beam);
    emit = col * vec3(1.0, 0.75, 0.5) * light;
    totalEmissiveRadiance += col * vec3(1.0, 0.75, 0.5) * light * day * (1.0 - uLmNight);
    rough = 0.6;
  } else if (kind == 14) {
    // solid timber panel with recessed fields. uv in metres from bottom centre, ph as for kind 9.
    float code = floor(ph + 0.5);
    vec2 hs = vec2(mod(code, 256.0), mod(floor(code / 256.0), 256.0)) * 0.05;
    vec2 q = vec2(abs(uv.x), uv.y);
    vec2 a = vec2(0.14, 0.25), b = vec2(hs.x - 0.14, hs.y * 0.38), c2 = vec2(0.14, hs.y * 0.46), d2 = vec2(hs.x - 0.14, hs.y - 0.18);
    float field = max(btBox(q, a, b, px), btBox(q, c2, d2, px));
    float rim = max(btBox(q, a - 0.03, b + 0.03, px), btBox(q, c2 - 0.03, d2 + 0.03, px)) - field;
    float seam = 1.0 - smoothstep(0.008, 0.012 + px.x, q.x);
    col *= (1.0 - 0.18 * field) * (1.0 - 0.35 * rim) * (1.0 - 0.6 * seam);
    col *= mix(0.78, 1.0, smoothstep(0.0, 0.6, uv.y));
    rough += (lmN(uv * 2.0 + vLmWorld.xz) - 0.5) * 0.3 + 0.1 * field;
    bump = vec2(sign(uv.x), 0.5) * rim * 0.5;
    occ = 1.0 - 0.3 * rim;
    paint = true;
    // canopy downlight over the middle of the panel; the stiles keep their edges
    float dn = uv.y / max(hs.y, 0.1), cx = q.x / max(hs.x, 0.1);
    float pool = smoothstep(0.1, 0.9, dn) * max(1.0 - 1.1 * cx * cx, 0.0);
    emit += btLit(col) * BT_AMBER * light * pool * 0.90;
  } else if (kind == 16) {
    // wall of small gilt figures in red niches, as in the Hundred Dragons Hall
    vec2 g = uv / vec2(0.3, 0.4);
    vec2 f = fract(g) - 0.5;
    float aa = 1.0 - smoothstep(0.25, 0.7, px.x / 0.3);
    float niche = btBox(f, vec2(-0.4, -0.42), vec2(0.4, 0.42), px / vec2(0.3, 0.4));
    float body = 1.0 - smoothstep(0.9, 1.1, length((f - vec2(0.0, -0.15)) / vec2(0.24, 0.2)));
    float hd = 1.0 - smoothstep(0.8, 1.1, length((f - vec2(0.0, 0.12)) / vec2(0.11, 0.1)));
    float halo = 1.0 - smoothstep(0.9, 1.05, length((f - vec2(0.0, 0.0)) / vec2(0.3, 0.36)));
    vec3 c = mix(base, vec3(0.06, 0.02, 0.015), niche);
    c = mix(c, vec3(0.05, 0.09, 0.16), halo * niche);
    c = mix(c, t2.rgb * (0.8 + 0.4 * lmH(floor(g))), max(body, hd));
    col = mix(mix(base, t2.rgb, 0.3), c, aa);
    emit = col * vec3(1.0, 0.78, 0.55) * light;
    totalEmissiveRadiance += col * vec3(1.0, 0.78, 0.55) * light * day * (1.0 - uLmNight);
    rough = 0.55;
  } else if (kind == 17) {
    // notice board: uv 0..1, ph picks the layout
    float v = floor(ph + 0.5);
    vec3 c = vec3(0.62, 0.61, 0.58);
    vec3 hd = v < 0.5 ? vec3(0.04, 0.12, 0.35) : v < 1.5 ? vec3(0.35, 0.05, 0.04) : vec3(0.08, 0.2, 0.12);
    c = mix(c, hd, step(0.8, uv.y));
    float lines = btStripe(uv.y * 16.0, 0.35, px.y * 16.0) * btBox(uv, vec2(0.1, 0.12), vec2(0.55 + 0.35 * lmH(vec2(floor(uv.y * 16.0), v)), 0.74), px);
    col = mix(c, vec3(0.08), lines * 0.7);
    rough = 0.5;
    paint = true;
  } else if (kind == 19) {
    // modelled slats and their backing. uv spans the window (-1..1, 0..1); lmU0.x darkens blinds after dusk.
    col *= 1.0 - lmU0.x * uLmNight;
    // lmU0.y: share of the blind's reflectance the uplight keeps on the route faces
    vec3 litC = col * mix(1.0, lmU0.y, hot * step(0.01, lmU0.y));
    emit = btWashCol(litC, hot, 6.80) * light * btWash(uv.y, abs(uv.x), hot);
  } else if (kind == 18) {
    // carved gilt frame: scrolling relief
    vec2 q = uv * 9.0;
    float s = sin(q.x + 1.5 * sin(q.y * 0.8)) * sin(q.y * 1.3 + sin(q.x));
    float aa = 1.0 - smoothstep(0.02, 0.08, px.x);
    col = base * mix(0.8, 0.55 + 0.6 * smoothstep(-0.5, 0.8, s), aa);
    bump = vec2(cos(q.x), cos(q.y)) * 0.5 * aa;
    paint = true;
  } else {
    paint = true; // keep the kit pattern
    bump = vec2(0.0);
  }
  if (paint) {
    // Uplight catches undersides; upward faces of joinery stay in shade.
    float face = t8.z > 0.0 ? 1.0 : 1.0 - under * smoothstep(0.3, 0.9, lmWorldN.y) * step(0.5, gain);
    vec3 tintL = (kind == 0 && lmU0.x > 0.5 && lmU0.x < 1.5) || kind == 2 ? BT_LACQUER : BT_AMBER;
    emit += btLit(col) * tintL * light * face * mix(vec3(1.0), vec3(1.0, 1.45, 1.9), t8.x);
  }
  #ifdef LM_SCAN_RENDER
  if (lmBakeOn > 0.0 && kind != 9 && kind != 12 && lmS1.x > 0.0) {
    // Steer the baked light so red lacquer takes the same warm response as the joinery.
    lmBakeLight *= clamp(btLit(col) / max(col, vec3(0.004)), vec3(0.6), vec3(2.0, 2.2, 1.3));
  }
  lmBakeLight *= expo * soK;
  #endif
  diffuseColor.rgb = col;
  roughnessFactor = clamp(rough, 0.04, 1.0);
  #if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metal = min(metal, 0.35);
  #endif
  metalnessFactor = metal;
  if (kind != 13) normal = normalize(lmN0 + lmTg * bump.x + lmBt * bump.y);
  totalEmissiveRadiance += emit * night;
  lmOcc *= occ;
  lmAO = clamp(lmAO * occ, 0.0, 1.0);
  #ifdef SR_LIT
  srSkyVis = vLmColor.a;
  srLocalIrradiance *= mix(1.0, expo, uLmNight);
  #endif
}
`;

const uber = extendUber({ id: 'buddha-tooth-temple-3', pars: PARS, code: CODE });

/** Twins for thin pieces: they occlude but take no lightmap space. */
export const twins = new Map<Surface, Surface>();
/** gain scales the authored night light; pale pulls the amber tint toward warm white. */
function mat(kind: number, spec: SurfaceSpec, gain = 1, pale = 0, day = 0): Surface {
  const full: SurfaceSpec = { pattern: 'plain', variation: 0.12, grime: 0.05, roughness: 0.6, realism: 0, ...spec, shift: kind,
    glow: { mode: 'flood', intensity: 0, base: gain, reach: 10, floor: pale, day }, uber };
  const s = surface(full);
  if (spec.bake && kind !== 9 && spec.bake.density !== 0) twins.set(s, surface({ ...full, bake: { ...spec.bake, density: 0 } }));
  return s;
}
const thin = (scan: ScanId, scanStrength: number, opacity = 1) => ({ scan, scanStrength, bake: { density: 0, opacity } });
const sc = (scan: ScanId, scanStrength: number, bake: BakeSurface = {}) => ({ scan, scanStrength, bake: { keep: 0.12, ...bake } });
const RED = 0x7c2c2c, DARK = 0x5c2022;
const lac = (under = 0) => [1, under, 0, 0];
const plaster = (len: number) => [2, 0, len, 0];

export const M = {
  red: mat(0, { color: RED, roughness: 0.55, grime: 0.06, params: lac(), ...sc('timber', 0.4, { light: 1.3 }) }, 2.2, 0.05),
  redDark: mat(0, { color: DARK, roughness: 0.6, params: lac(), ...sc('timber', 0.4, { light: 1.3 }) }, 2.0, 0.05),
  // fine joinery: many small pieces, so it keeps authored light and only casts occlusion
  trim: mat(0, { color: RED, roughness: 0.55, grime: 0.06, params: lac(), ...thin('timber', 0.4, 0.7) }, 1.3, 0.05),
  rail: mat(0, { color: RED, roughness: 0.58, grime: 0.06, params: lac(), ...thin('timber', 0.4, 0.6) }, 0.7, 0.05),
  bracket: mat(0, { color: RED, roughness: 0.55, grime: 0.05, params: lac(0.35), ...thin('timber', 0.4) }, 1.1, 0.05),
  bracketDark: mat(0, { color: DARK, roughness: 0.6, params: lac(0.35), ...thin('timber', 0.4) }, 1.0, 0.05),
  cream: mat(0, { color: 0xd2ccbf, roughness: 0.85, variation: 0.15, grime: 0.12, params: plaster(0.9), ...sc('render', 0.8, { light: 0.9, nightSky: 0.6 }) }, 0.55, 0.15),
  slab: mat(0, { color: 0xd8d5cd, roughness: 0.82, variation: 0.1, grime: 0.12, params: plaster(0.6), ...sc('render', 0.7, { light: 0.45, nightSky: 0.55 }) }, 0.12, 0.9),
  slabUnder: mat(0, { color: 0xc8c4bb, roughness: 0.85, ...sc('render', 0.7, { light: 0.35, density: 0.6 }) }, 0.15, 0.8),
  tile: mat(1, { color: 0x62666b, ...sc('concrete', 0.5, { keep: 0.5, light: 0.5, density: 0.5 }) }, 1.0, 0.3),
  ridge: mat(0, { color: 0x505358, roughness: 0.65, ...thin('concrete', 0.5) }, 1.0, 0.4),
  ridgeLight: mat(0, { color: 0xa8a8a4, roughness: 0.75, ...thin('cast-stone', 0.6) }, 0.25, 0.6),
  soffit: mat(2, { color: 0x7a2a28, color2: 0x7a4a3a, wet: 0, ...sc('timber', 0.4, { light: 0.85, keep: 0.12 }) }, 1.2, 0.0),
  ends: mat(3, { color: 0x8e7a50, color2: 0x5c6065, bake: { density: 0 } }, 0.8, 0.3),
  tips: mat(4, { color: 0x6a2626, color2: 0x7e6e58, bake: { density: 0 } }, 1.1, 0.1),
  lipBack: mat(15, { color: 0x4a4c50, bake: { density: 0, opacity: 0 } }, 0.5, 0.3),
  tipBack: mat(15, { color: 0x441a1a, bake: { density: 0, opacity: 0 } }, 1.0, 0.05),
  tileEnd: mat(0, { color: 0x85775a, roughness: 0.65, bake: { density: 0, opacity: 0 } }, 0.6, 0.3),
  rafter: mat(0, { color: 0x6c2626, roughness: 0.65, params: lac(), bake: { density: 0, opacity: 0 } }, 0.8, 0.05),
  rafterTip: mat(0, { color: 0x7a6650, roughness: 0.7, bake: { density: 0, opacity: 0 } }, 0.4, 0.2),
  slat: mat(5, { color: 0x3a6a5a, bake: { keep: 0.6, light: 0.6 } }, 0.8, 0.2),
  slatBar: mat(19, { color: 0x3a6a5a, roughness: 0.6, params: [0, 0, 0, 0], bake: { density: 0, opacity: 0.5 } }, 0.8, 0.2),
  slatBack: mat(19, { color: 0x1a201e, roughness: 0.35, params: [0, 0, 0, 0], bake: { keep: 0.6, light: 0.6 } }, 0.7, 0.3),
  blind: mat(19, { color: 0x9a9c98, roughness: 0.9, params: [0.75, 1.7, 0, 0], bake: { keep: 0.6, light: 0.4 } }, 0.7, 0.3),
  door: mat(6, { color: RED, ...sc('timber', 0.3, { keep: 0.3, light: 1.3 }) }, 1.7),
  panel: mat(14, { color: 0x722c2a, roughness: 0.55, ...sc('timber', 0.4, { light: 1.1, keep: 0.5 }) }, 1.7, 0.05),
  bay: mat(7, { color: 0xffffff, bake: { keep: 0.3, light: 1.0 } }, 0.7),
  railFar: mat(8, { color: RED, color2: 0x5a4440, bake: { keep: 0.3, light: 0.9, opacity: 0.5 } }, 0.8, 0.05),
  glassDoor: mat(9, { color: 0x722c2a, params: [0, 4, 0.35, 0.3], bake: { keep: 1, light: 0.5, density: 0.5, emit: { color: 0xffb070, intensity: 0.15 } } }, 1.2, 0, 0.08),
  glazing: mat(9, { color: 0x722c2a, params: [1, 5, 0.35, 0.25], bake: { keep: 1, light: 0.2, density: 0.4, emit: { color: 0xffb070, intensity: 0.15 } } }, 1.2, 0, 0.08),
  // tea hall glazing with pale sheers by day and a dim, warm room at night
  sheer: mat(9, { color: 0x722c2a, params: [1, 5, 0.50, 1, 1], bake: { keep: 1, light: 0.2, density: 0.4, emit: { color: 0xffb070, intensity: 0.15 } } }, 1.2, 0, 0.22),
  notice: mat(17, { color: 0xd0ccc4, bake: { density: 0, opacity: 0 } }, 0.5, 0.8),
  frame: mat(18, { color: 0xb8944c, roughness: 0.45, metalness: 0.45, bake: { density: 0 } }, 0.9, 0.6),
  vent: mat(10, { color: 0xb4b2ac, bake: { keep: 0.2, density: 0.5 } }, 0.4, 0.5),
  gold: mat(0, { color: 0xd0aa5c, roughness: 0.42, metalness: 0.5, ...thin('metal-brushed', 0.4) }, 1.0, 0.7),
  bronze: mat(0, { color: 0x5c4630, roughness: 0.4, metalness: 0.6, ...thin('metal-brushed', 0.5) }, 1.2, 0.4),
  lamp: mat(11, { color: 0xd8cbb0, color2: 0xffc890, bake: { density: 0, opacity: 0 } }, 2.2, 0, 0.1),
  coffer: mat(12, { color: 0x6e2422, color2: 0x2f5a50, bake: { keep: 0.8, density: 0.5 } }, 1.0, 0, 0.4),
  granite: mat(13, { color: 0x8e8b86, roughness: 0.7, variation: 0.2, ...sc('paving', 1, { keep: 0.1, density: 0.7 }) }, 0.5, 0.7),
  stone: mat(0, { color: 0x8d8c88, roughness: 0.75, variation: 0.25, grime: 0.15, ...sc('granite', 1, { density: 0.6 }) }, 0.6, 0.7),
  carved: mat(0, { color: 0x8a8a84, roughness: 0.75, variation: 0.25, grime: 0.15, ...thin('granite', 1) }, 0.6, 0.7),
  stoneDark: mat(13, { color: 0x5e5d5a, pattern: 'stone', cell: [1.2, 0.4], roughness: 0.7, ...sc('granite', 1, { density: 0.6 }) }, 0.5, 0.7),
  deck: mat(13, { color: 0x8a8782, roughness: 0.8, ...sc('membrane', 1, { density: 0.3, light: 0.5 }) }, 0.1, 0.5),
  mortar: mat(0, { color: 0x9c9890, roughness: 0.7, ...sc('concrete', 0.8, { density: 0.4 }) }, 0.2, 0.5),
  soil: mat(0, { color: 0x4a4034, roughness: 1, ...sc('concrete', 1, { density: 0.3 }) }, 0.1, 0.5),
  frameRed: mat(0, { color: 0x7a2a28, roughness: 0.5, params: lac(), ...thin('metal-painted', 0.5) }, 0.7, 0.05),
  metal: mat(0, { color: 0x4a4c4e, roughness: 0.45, metalness: 0.5, ...thin('metal-painted', 0.6) }, 0.8, 0.7),
  plant: mat(0, { color: 0xa8aaa8, roughness: 0.5, metalness: 0.3, ...sc('metal-painted', 0.8, { density: 0.4 }) }, 0.2, 0.7),
  fan: mat(0, { color: 0x2a2c2e, roughness: 0.6, bake: { keep: 0.2, density: 0.3 } }, 0.3),
  plaque: mat(0, { color: 0x1c2a3a, roughness: 0.4, bake: { keep: 0.6 } }, 1.6, 0.5),
  cloth: [0x4c3c8c, 0xd2cec6, 0xc8603a, 0xd0a42a, 0x3e8048].map((c) => mat(0, { color: c, roughness: 0.9, variation: 0.2, ...sc('fabric', 0.8, { keep: 0.4 }) }, 0.4, 0.9)),
  inner: mat(0, { color: 0x6a3428, roughness: 0.5, indoor: 1, ambient: 0xffb070, ambientIntensity: 0.6, bake: false }, 0.8, 0.4),
  innerGold: mat(16, { color: 0x6a2420, color2: 0xb08a48, bake: false }, 0.55, 0, 0.3),
  innerFloor: mat(13, { color: 0x3e4440, pattern: 'tiles', cell: [1, 1], roughness: 0.35, indoor: 1, ambient: 0xffb070, ambientIntensity: 0.6, bake: false }, 0.5, 0.5),
};

export const clear = surface({ color: 0x9fb0b2, roughness: 0.1, metalness: 0.3, opacity: 0.28, variation: 0 });
