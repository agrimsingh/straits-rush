// Surface patterns for stunt structures, spliced into the kit's prop shader so they add no program.
// Codes start at 256, clear of every pattern and emissive mode the kit and its stretches use.
// vExt.xy is the size of the panel a face belongs to (uv runs from its corner), vExt.z the water level
// (or -1000 on land) and vExt.w a seed. vMat.w carries one extra value per pattern.

const B = 256;
export const S = {
  plank: B, tread: B + 1, sheet: B + 2, poly: B + 3, steel: B + 4, mark: B + 5, rubber: B + 6,
  concrete: B + 7, cloth: B + 8, lamp: B + 9, deckWood: B + 10, deckSheet: B + 11, wallWood: B + 12, wallSheet: B + 13,
  hazard: B + 14, banner: B + 15, grate: B + 16, arrows: B + 17,
} as const;

/** Cue codes carried in vMat.w by the deck patterns. */
export const CUE = { none: 0, boost: 1, ride: 2 } as const;

const HEAD = /* glsl */ `
float snForm = 1.0, snSpec = 1.0;
struct SnS { vec3 rel; vec2 n; float r; float ao; };
float snL(float d, float w, float f) { return clamp((w - abs(d)) / f + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / f); }
float snIn(float x, float a, float b, float f) { return clamp(min(x - a, b - x) / f + 0.5, 0.0, 1.0); }
float snE(float x, float p) { return (0.5 - abs(fract(x / p) - 0.5)) * p; }
vec3 snCue(float c, vec3 plain) {
  vec3 k = c < 1.5 ? uBoost : uTrav;
  return c < 0.5 ? plain : mix(k, vec3(dot(k, vec3(0.333)) + 0.15), 0.4);
}
// Stacked chevrons pointing along +y. x runs across from the centre.
float snChev(vec2 p, float w, float pitch, float th, float slope, float f) {
  float ax = abs(p.x), y = p.y + ax * slope;
  float d = (fract(y / pitch) - 0.5) * pitch;
  return snL(d, th * 0.5, f) * clamp((w - ax) / f + 0.5, 0.0, 1.0);
}
`;

const SCAN_LIB = /* glsl */ `
// One plain tap per map: callers offset each board or panel themselves.
SnS snTap(int id, vec2 m, vec2 dx, vec2 dy, float k) {
  vec4 t0 = PBR_T[id * 4], t2 = PBR_T[id * 4 + 2];
  float l = mod(t0.w, 64.0), sc = PBR_T[id * 4 + 1].w, on = pbrState.x;
  vec2 q = m * sc, gx = dx * sc, gy = dy * sc;
  SnS o;
  o.rel = mix(vec3(1.0), clamp(1.0 + (textureGrad(pbrAlbedo, vec3(q, l), gx, gy).rgb * t0.rgb - 1.0) * k, 0.25, 2.4), on);
  vec4 d = textureGrad(pbrData, vec3(q, l), gx, gy);
  o.n = (d.xy * 2.0 - 1.0) * on; o.r = (d.z - t2.y) * on; o.ao = mix(1.0, clamp(1.0 - t2.w * max(t2.z - d.w, 0.0), 0.2, 1.0), on);
  return o;
}
SnS snWood(vec2 m, vec2 dx, vec2 dy) { SnS o = snTap(PBR_TIMBER, m, dx, dy, 1.5); o.rel = mix(vec3(dot(o.rel, vec3(0.333))), o.rel, 0.6); return o; }
SnS snGrain(vec2 m, vec2 dx, vec2 dy) { SnS o = snTap(PBR_TIMBER_GRAIN, m.yx, dx.yx, dy.yx, 1.6); o.n = o.n.yx; o.rel = mix(vec3(dot(o.rel, vec3(0.333))), o.rel, 0.5); return o; }
SnS snGrit(vec2 m, vec2 dx, vec2 dy) { return snTap(PBR_ASPHALT_CITY, m, dx, dy, 1.0); }
SnS snConc(vec2 m, vec2 dx, vec2 dy) { return snTap(PBR_CONCRETE_BARRIER, m, dx, dy, 1.2); }
SnS snMetal(vec2 m, vec2 dx, vec2 dy) { return snTap(PBR_PAINTED_METAL, m, dx, dy, 1.2); }
SnS snCloth(vec2 m, vec2 dx, vec2 dy) { return snTap(PBR_FABRIC, m, dx, dy, 1.0); }
float snTyre(vec2 uv, vec2 dx, vec2 dy) { return pbrDecal(PBRD_TYRE_RUBBER, uv, dx, dy).alpha; }
`;
const SCAN_KIT = /* glsl */ `
SnS snKit(vec3 a, vec4 d) { SnS o; o.rel = clamp(1.0 + (a / uMean - 1.0) * 1.2, 0.25, 2.4); o.n = d.rg * 2.0 - 1.0; o.r = 0.0; o.ao = d.a; return o; }
SnS snG(float l, float t, vec2 m, vec2 dx, vec2 dy) { return snKit(tsGround(uGroundA, m / t, l, dx / t, dy / t).rgb, tsGround(uGroundD, m / t, l, dx / t, dy / t)); }
SnS snP(float l, float t, vec2 m, vec2 dx, vec2 dy) { return snKit(tsProp(uPropA, m / t, l, dx / t, dy / t).rgb, tsProp(uPropD, m / t, l, dx / t, dy / t)); }
SnS snWood(vec2 m, vec2 dx, vec2 dy) { return snG(2.0, uGroundTile.z, m, dx, dy); }
SnS snGrain(vec2 m, vec2 dx, vec2 dy) { return snG(2.0, uGroundTile.z, m, dx, dy); }
SnS snGrit(vec2 m, vec2 dx, vec2 dy) { return snP(3.0, uPropTile.w, m, dx, dy); }
SnS snConc(vec2 m, vec2 dx, vec2 dy) { return snP(0.0, uPropTile.x, m, dx, dy); }
SnS snMetal(vec2 m, vec2 dx, vec2 dy) { return snP(2.0, uPropTile.z, m, dx, dy); }
SnS snCloth(vec2 m, vec2 dx, vec2 dy) { return snP(3.0, uPropTile.w, m, dx, dy); }
`;
const SCAN_NONE = /* glsl */ `
SnS snNone(vec2 m, vec2 dx, vec2 dy) { vec4 g = textureGrad(uGrain, m / 1.7, dx / 1.7, dy / 1.7); SnS o; o.rel = vec3(0.8 + 0.45 * g.r); o.n = (g.gb - 0.5) * 0.8; o.r = 0.0; o.ao = 1.0; return o; }
#define snWood snNone
#define snGrain snNone
#define snGrit snNone
#define snConc snNone
#define snMetal snNone
#define snCloth snNone
`;
const NO_DECAL = /* glsl */ `
float snTyre(vec2 uv, vec2 dx, vec2 dy) { float x = abs(abs(uv.x - 0.5) - 0.36); return (1.0 - smoothstep(0.04, 0.1, x)) * 0.5 * step(0.0, uv.y) * step(uv.y, 1.0); }
`;

const BOARDS = /* glsl */ `
// Sawn boards running along x. Returns the coverage of the gaps between them.
float snBoards(vec2 m, vec2 dx, vec2 dy, float bw, float seed, inout vec3 alb, inout float rgh, inout vec2 bmp, inout float ao) {
  float fy = abs(dx.y) + abs(dy.y) + 1e-4, fx = abs(dx.x) + abs(dy.x) + 1e-4;
  float row = floor(m.y / bw), cy = m.y / bw - row;
  float rh = tsH2(vec2(row, seed + 3.0));
  float bl = 3.2 + 2.0 * rh, along = m.x / bl + rh * 7.0, seg = floor(along), cx = along - seg;
  float bh = tsH2(vec2(seg, row + seed * 3.0)), bh2 = fract(bh * 17.31);
  float k = 1.0 - smoothstep(bw * 0.25, bw * 0.9, fy);
  // One scanned board per sawn board.
  vec2 q = vec2(m.x + bh * 5.0, (floor(bh2 * 11.0) + 0.12 + cy * 0.76) * (1.6 / 12.0));
  vec2 sc2 = vec2(1.0, 0.1 / bw);
  SnS s = snWood(q, dx * sc2, dy * sc2);
  float lum = dot(alb, vec3(0.333));
  vec3 tone = mix(alb, vec3(lum) * vec3(1.05, 1.0, 0.94), 0.1 + 0.4 * bh2 * bh2);
  tone *= (0.82 + 0.34 * bh) * mix(vec3(1.06, 0.98, 0.92), vec3(0.97, 1.0, 1.04), bh2);
  alb = mix(alb * 0.98, tone, k) * s.rel;
  float e = min(cy, 1.0 - cy) * bw, ex = min(cx, 1.0 - cx) * bl;
  float gap = mix(0.1, max(snL(e, 0.008, fy), snL(ex, 0.006, fx)), k);
  float bev = (1.0 - smoothstep(0.0, 0.03, e)) * k;
  bmp = s.n * 1.3 + vec2(0.0, (cy < 0.5 ? -1.0 : 1.0) * bev * 0.9 + (bh2 - 0.5) * 0.12 * k);
  alb *= (1.0 - 0.7 * gap) * (1.0 - 0.12 * bev);
  ao *= (1.0 - 0.6 * gap) * mix(1.0, s.ao, 0.5);
  float close = 1.0 - smoothstep(0.006, 0.02, fy);
  if (close > 0.0) {
    // Screw pairs over each bearer.
    float l = length(vec2((fract(m.x / 0.6) - 0.5) * 0.6, (abs(cy - 0.5) - 0.27) * bw));
    alb *= 1.0 - (0.65 * (1.0 - smoothstep(0.007, 0.012, l)) + 0.2 * (1.0 - smoothstep(0.01, 0.03, l))) * close;
  }
  rgh = clamp(rgh + s.r * 0.5 + (bh - 0.5) * 0.1, 0.6, 1.0);
  return gap;
}
`;

const BODY = /* glsl */ `
  int id = int(code) - ${B}; emode = 0;
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  vec2 fa = abs(dx) + abs(dy) + 1e-4;
  float fp = sqrt(length(dx) * length(dy)) + 1e-4;
  vec2 sz = vExt.xy; float seed = vExt.w, par = vMat.w;
  bool panelled = sz.x > 0.01;
  vec2 pe = panelled ? min(uv, sz - uv) : vec2(9.0);
  float edge = min(pe.x, pe.y);
  float close = 1.0 - smoothstep(0.01, 0.04, fp), mid1 = 1.0 - smoothstep(0.03, 0.12, fp);
  vec3 nV = normalize(vNormal), nW = (vec4(nV, 0.0) * viewMatrix).xyz;
  float up = nW.y, side = 1.0 - smoothstep(0.5, 0.8, abs(up));
  vec2 wq = uv + seed * 7.31;
  vec4 M1 = textureGrad(uMacro, wq / 11.0, dx / 11.0, dy / 11.0);
  vec4 M2 = textureGrad(uMacro, wq / 2.7 + 0.31, dx / 2.7, dy / 2.7);
  float hW = vW.y - vExt.z;
  bool afloat = vExt.z > -500.0;
  float wet = afloat ? 1.0 - smoothstep(0.05, 0.4 + 0.3 * M1.r, hW + (M2.a - 0.5) * 0.2) : 0.0;
  float form = 1.0;
  fillK = 0.8;

  if (id == 0) {
    // Boards, or one solid member when par is set.
    if (par > 0.5) {
      SnS s = snGrain(wq, dx, dy);
      alb *= s.rel * (0.85 + 0.3 * M1.r); bmp = s.n; rgh = clamp(rgh + s.r, 0.4, 1.0);
    } else snBoards(uv, dx, dy, 0.16, seed, alb, rgh, bmp, ao);
    alb *= 0.9 + 0.2 * M1.a;
  } else if (id == 1) {
    // Chequer plate.
    SnS s = snMetal(wq, dx, dy);
    vec2 c = uv / 0.06, ci = floor(c), f = fract(c) - 0.5;
    float sg = mod(ci.x + ci.y, 2.0) * 2.0 - 1.0;
    vec2 r = vec2(f.x + sg * f.y, f.y - sg * f.x) * 0.7071;
    float lz = 1.0 - smoothstep(0.7, 1.1, length(r / vec2(0.45, 0.13)));
    float k = 1.0 - smoothstep(0.006, 0.02, fp);
    alb *= mix(1.0, dot(s.rel, vec3(0.333)), 0.5) * (0.9 + 0.2 * M1.r) * mix(1.0, 0.85 + 0.4 * lz, k);
    bmp = f * lz * 1.6 * k;
    rgh = clamp(rgh + (M1.a - 0.5) * 0.2 - lz * 0.1 * k, 0.35, 0.9);
  } else if (id == 2) {
    // Composite sheet with anti-slip grit.
    SnS s = snGrit(wq, dx, dy);
    alb *= mix(vec3(1.0), s.rel, 0.7) * (0.92 + 0.16 * M1.r);
    bmp = s.n * 0.6; rgh = clamp(rgh + s.r, 0.7, 1.0); snSpec = 0.5;
    alb *= mix(0.8, 1.0, smoothstep(0.0, 0.1 + 0.1 * M2.a, edge));
  } else if (id == 3) {
    // Rotomoulded polyethylene.
    float lum = dot(alb, vec3(0.333));
    alb = mix(alb, vec3(lum) * 1.08, 0.15 * M1.r) * (0.92 + 0.16 * M2.a) * (1.0 + grain * 0.12 * close);
    float rub = smoothstep(0.6, 0.85, textureGrad(uMacro, vec2(wq.y / 3.0, wq.x / 6.0), dx.yx / 4.0, dy.yx / 4.0).g) * side;
    alb *= 1.0 - 0.25 * rub;
    rgh = clamp(rgh + (M1.r - 0.5) * 0.25, 0.3, 1.0);
    if (par > 0.5) {
      // Grip studs on float tops.
      vec2 c = fract(uv / 0.1) - 0.5; float k = close * (1.0 - side);
      float dim = 1.0 - smoothstep(0.18, 0.3, length(c));
      alb *= 1.0 - 0.2 * dim * k; bmp = c * dim * 2.0 * k;
    }
  } else if (id == 4) {
    // Structural steel.
    SnS s = snMetal(wq, dx, dy);
    alb *= mix(1.0, dot(s.rel, vec3(0.333)), 0.6) * (0.9 + 0.2 * M1.r);
    alb = mix(alb, alb * vec3(0.7, 0.6, 0.52), smoothstep(0.62, 0.9, M2.g) * side * 0.5);
    float chip = (1.0 - smoothstep(0.0, 0.02 + 0.05 * M2.a, edge)) * step(0.55, M2.r) * close;
    alb = mix(alb, vec3(0.2, 0.19, 0.18), chip * 0.5);
    rgh = clamp(rgh + s.r + (M2.a - 0.5) * 0.2, 0.3, 1.0); bmp = s.n * 0.5;
  } else if (id == 5) {
    // Marking paint.
    float wear = smoothstep(0.6, 0.85, M2.a + grain * 0.5) * 0.45;
    alb *= (1.0 + grain * 0.3) * (1.0 - wear * 0.5);
    retro = 0.35;
    em = vColor.rgb * par * mix(0.25, 1.0, uNight) * (1.0 - wear * 0.6);
  } else if (id == 6) {
    SnS s = snGrit(wq * 1.3, dx * 1.3, dy * 1.3);
    alb *= s.rel * (0.85 + 0.3 * M1.r); bmp = s.n;
  } else if (id == 7) {
    // Precast concrete; par is the unit length.
    float ul = par > 0.1 ? par : 3.0, uh = tsH2(vec2(floor(uv.x / ul), seed + 1.0));
    SnS s = snConc(uv + uh * 7.0, dx, dy);
    alb *= s.rel * (0.88 + 0.22 * uh) * (0.9 + 0.2 * M1.r);
    float j = snL(snE(uv.x, ul), 0.012, fa.x);
    alb *= 1.0 - 0.7 * j; ao *= (1.0 - 0.5 * j) * s.ao;
    alb *= 1.0 - 0.22 * smoothstep(0.55, 0.9, textureGrad(uMacro, vec2(wq.x / 5.0, wq.y / 8.0), dx / 6.0, dy / 6.0).g) * side;
    alb *= mix(vec3(0.7, 0.67, 0.62), vec3(1.0), smoothstep(0.0, 0.5 + 0.4 * M1.a, uv.y));
    rgh = clamp(rgh + s.r, 0.6, 1.0); bmp = s.n * 1.2;
  } else if (id == 8) {
    SnS s = snCloth(wq, dx, dy);
    alb *= s.rel * (0.9 + 0.2 * M1.r); bmp = s.n; rgh = 0.9;
    form = 0.4;
  } else if (id == 9) {
    // Lamps and light strips: dim by day, full after dark.
    vec3 c = vColor.rgb;
    alb = c * 0.45; rgh = 0.3;
    em = c * par * mix(0.3, 1.0, uNight);
    form = 0.0;
  } else if (id == 10 || id == 11) {
    // Riding deck. uv = (across from the centre, along), sz = (half width, length).
    float hw = sz.x, L = sz.y, x = uv.x, y = uv.y, ax = abs(x);
    float lanes = max(1.0, floor(hw * 2.0 / 4.6 + 0.5)), lw = hw * 2.0 / lanes;
    float li = clamp(floor((x + hw) / lw), 0.0, lanes - 1.0), lx = x + hw - (li + 0.5) * lw;
    float gap = 0.0, tone = 1.0;
    vec3 base = alb;
    if (id == 10) {
      // Boards laid along the direction of travel.
      vec2 b2 = vec2(0.0);
      gap = snBoards(uv.yx, dx.yx, dy.yx, 0.2, seed, alb, rgh, b2, ao);
      bmp = b2.yx;
      tone = clamp(dot(alb, vec3(0.333)) / max(dot(base, vec3(0.333)), 1e-3), 0.3, 1.6);
    } else {
      // Long composite strips with staggered cross joints.
      float n = max(2.0, floor(hw * 2.0 / 1.25 + 0.5)), sw = hw * 2.0 / n;
      float ci = floor((x + hw) / sw), ch = tsH2(vec2(ci, seed));
      float pl = 2.4, py = y / pl + ch, ri = floor(py);
      vec2 cell = vec2((x + hw) / sw - ci, py - ri), cs = vec2(sw, pl);
      float ph = tsH2(vec2(ci, ri + seed * 5.0));
      SnS s = snGrit(uv + ph * 9.0, dx, dy);
      alb *= mix(vec3(1.0), s.rel, 0.8) * (0.86 + 0.26 * ph);
      tone = (0.9 + 0.2 * ph) * mix(1.0, dot(s.rel, vec3(0.333)), 0.6);
      vec2 e2 = min(cell, 1.0 - cell) * cs;
      gap = max(snL(e2.x, 0.01, fa.x), snL(e2.y, 0.01, fa.y));
      alb *= (1.0 - 0.75 * gap) * mix(0.85, 1.0, smoothstep(0.0, 0.08, min(e2.x, e2.y)));
      ao *= 1.0 - 0.5 * gap;
      vec2 bv = (1.0 - smoothstep(vec2(0.0), vec2(0.03), e2)) * sign(cell - 0.5) * mid1;
      bmp = s.n * 0.9 + bv * 0.8 + (vec2(ph, fract(ph * 7.0)) - 0.5) * 0.05;
      rgh = clamp(rgh + s.r + (ph - 0.5) * 0.1, 0.45, 1.0);
      float bl = length(vec2(e2.x - 0.07, (fract(y / 0.6) - 0.5) * 0.6)), bolt = (1.0 - smoothstep(0.014, 0.022, bl)) * close;
      alb = mix(alb * (1.0 - 0.3 * (1.0 - smoothstep(0.02, 0.05, bl)) * close), vec3(0.32), bolt);
      // Grip ribs across the upper deck.
      float rf = fract(y / 0.3) - 0.5;
      float rib = snL(rf * 0.3, 0.02, fa.y) * step(0.15, e2.x) * step(0.45 * L, y);
      alb *= 1.0 - 0.25 * rib; bmp.y += rib * sign(rf) * 0.8;
    }
    alb *= 0.9 + 0.2 * M1.r;
    float lh = tsH2(vec2(li, seed + 9.0));
    vec2 tsz = vec2(1.9, 8.0);
    float ty = snTyre(vec2((lx + (lh - 0.5) * 0.8) / tsz.x + 0.5, y / tsz.y + 0.02), dx / tsz, dy / tsz);
    float wearN = smoothstep(0.6, 0.95, M2.a * 0.7 + M1.r * 0.4 + grain * 0.4) * 0.7;
    // Paint: chevrons in each lane, lane lines and a lip band.
    vec3 cue = snCue(par, vec3(0.62, 0.61, 0.56));
    if (id == 10) {
      // Stained running lanes carry the markings.
      float field = snIn(abs(lx), -1.0, lw * 0.5 - 0.75, fa.x) * snIn(y, 0.6, L - 1.0, fa.y);
      alb = mix(alb, vec3(0.06, 0.045, 0.035) * tone * 1.4, field * 0.7);
    }
    // A negative par asks for three modest chevrons on a darker running lane.
    bool modest = par < -0.5;
    if (modest) {
      float field = snIn(abs(lx), -1.0, lw * 0.5 - 0.7, fa.x) * snIn(y, 0.5, L - 0.95, fa.y);
      alb = mix(alb, vec3(0.07, 0.085, 0.105) * tone, field * 0.85);
    }
    float cw = modest ? min(lw * 0.22, 1.05) : min(min(lw * 0.32, 1.5), L * 0.17), th = modest ? 0.42 : min(0.7, L * 0.09), rise = cw * 0.8, span = max(L - (modest ? 3.0 : 2.2) - rise - th, 0.0);
    float cnt = modest ? 3.0 : max(1.0, floor(span / (th * 2.6)) + 1.0), pitch = cnt > 1.0 ? span / (cnt - 1.0) : 99.0;
    float cy0 = y - (modest ? 1.2 : 0.8) - rise - th * 0.5 + abs(lx) * 0.8, ci0 = clamp(floor(cy0 / pitch + 0.5), 0.0, cnt - 1.0);
    float chev = snL(cy0 - ci0 * pitch, th * 0.5, fa.y + fa.x * 0.5) * clamp((cw - abs(lx)) / fa.x + 0.5, 0.0, 1.0);
    float lines = snL(hw - 0.6 - ax, 0.11, fa.x) * step(par, 0.5) * (modest ? 0.0 : 1.0);
    if (lanes > 1.0) lines = max(lines, snL(lw * 0.5 - abs(lx), 0.1, fa.x) * step(ax, hw - 1.0) * step(0.4, fract(y / 1.6)));
    float lip = snIn(y, L - 0.75, L - 0.2, fa.y);
    float paint = max(chev, lines) * (1.0 - gap * 0.8) * (1.0 - 0.35 * wearN) * (1.0 - 0.5 * ty);
    vec3 pc = cue * mix(1.0, tone, 0.6) * (par > 0.5 ? 0.75 : 1.0);
    alb = mix(alb, pc, paint * 0.95);
    vec3 lc = par > 0.5 ? pc : (modest ? vec3(0.5, 0.31, 0.06) : vec3(0.75, 0.42, 0.04)) * mix(1.0, tone, 0.5);
    float hz = id == 10 ? 1.0 : step(0.5, fract((x + y) / 0.8));
    alb = mix(alb, mix(vec3(0.03), lc, hz), lip * (1.0 - gap * 0.8) * 0.95);
    em = cue * max(chev, lip) * step(0.5, par) * mix(0.1, 0.3, uNight) * (1.0 - gap);
    retro = max(paint, lip) * 0.4;
    rgh = mix(rgh, 0.6, paint) - ty * 0.15;
    alb = mix(alb, vec3(0.025), ty * 0.7);
    if (afloat) { float damp = max(wet * 0.7, (1.0 - smoothstep(0.5, 3.0 + 2.0 * M1.r, y + (M2.g - 0.5) * 1.5)) * 0.6); alb *= 1.0 - 0.35 * damp; wet = 0.0; }
    rgh = max(rgh, 0.8); snSpec = 0.35; bmp *= 0.6;
    form = 0.5;
  } else if (id == 12 || id == 13) {
    // Riding wall. uv = (along, up), sz = (length, height).
    float L = sz.x, H = sz.y, x = uv.x, y = uv.y, gap = 0.0, tone = 1.0;
    vec3 base = alb, cue = snCue(2.0, vec3(1.0));
    float cy = H * 0.56;
    if (id == 12) {
      gap = snBoards(uv, dx, dy, 0.15, seed, alb, rgh, bmp, ao);
      tone = clamp(dot(alb, vec3(0.333)) / max(dot(base, vec3(0.333)), 1e-3), 0.3, 1.6);
      // Velodrome lines over a blue apron.
      vec3 blue = vec3(0.05, 0.16, 0.36) * mix(1.0, tone, 0.6) * (1.0 - gap * 0.7);
      alb = mix(alb, blue, max(snIn(y, -1.0, 1.5, fa.y), snL(y - (H - 1.1), 0.1, fa.y)));
      alb = mix(alb, vec3(0.03), snL(y - 1.9, 0.05, fa.y));
      alb = mix(alb, vec3(0.5, 0.05, 0.03) * tone, snL(y - 2.5, 0.07, fa.y));
    } else {
      // Moulded panels in a dark field with a pale riding band.
      vec2 cs = vec2(2.4, 1.2), c = uv / cs, ci = floor(c), f = c - ci;
      float ph = tsH2(ci + seed);
      SnS s = snConc(uv + ph * 5.0, dx, dy);
      alb = mix(alb, vec3(0.6, 0.6, 0.58), snIn(y, cy - 1.5, cy + 1.5, fa.y)) * mix(vec3(1.0), s.rel, 0.7) * (0.9 + 0.18 * ph);
      tone = (0.92 + 0.14 * ph) * mix(1.0, dot(s.rel, vec3(0.333)), 0.5);
      vec2 e2 = min(f, 1.0 - f) * cs;
      gap = max(snL(e2.x, 0.015, fa.x), snL(e2.y, 0.015, fa.y));
      alb *= 1.0 - 0.75 * gap; ao *= 1.0 - 0.5 * gap;
      bmp = s.n * 0.7 + (1.0 - smoothstep(vec2(0.0), vec2(0.05), e2)) * sign(f - 0.5) * 0.8 * mid1 + (vec2(ph, fract(ph * 7.0)) - 0.5) * 0.06;
      rgh = clamp(rgh + s.r * 0.5, 0.4, 1.0);
      alb = mix(alb, cue * 0.6 * tone, snL(abs(y - cy) - 1.62, 0.1, fa.y));
    }
    // One long chevron per 4.8 m bay, drawn out along the wall so it reads at a grazing angle.
    float fc = fa.x + fa.y * 1.2, ca = abs(y - cy), cd = (fract(x / 4.8) - 0.5) * 4.8 - 0.7 + ca * 1.2;
    float keep = snIn(x, 1.5, L - 1.5, fa.x);
    float outer = snL(cd, 0.8, fc) * clamp((1.2 - ca) / fa.y + 0.5, 0.0, 1.0) * keep, inner = snL(cd, 0.55, fc) * clamp((1.05 - ca) / fa.y + 0.5, 0.0, 1.0) * keep;
    float wearN = smoothstep(0.6, 0.9, M2.a * 0.7 + M1.r * 0.4 + grain * 0.4);
    vec2 tsz = vec2(3.0, 10.0);
    float ty = snTyre(vec2((y - cy + 0.6) / tsz.x + 0.5, fract(x / tsz.y)), dx.yx / tsz, dy.yx / tsz);
    float cov = (1.0 - gap * 0.8) * (1.0 - 0.3 * wearN);
    alb = mix(alb, vec3(0.03) * (1.0 + tone * 0.3), outer * cov * 0.9);
    alb = mix(alb, cue * 0.8 * mix(1.0, tone, 0.5), inner * cov);
    em = cue * inner * cov * mix(0.1, 0.35, uNight);
    retro = inner * 0.4;
    alb = mix(alb, vec3(0.03), ty * 0.6);
    float streak = smoothstep(0.55, 0.9, textureGrad(uMacro, vec2(x / 7.0, y / 14.0), dx / 9.0, dy / 9.0).g) * smoothstep(H * 0.4, H, y);
    alb *= (1.0 - 0.2 * streak) * (0.9 + 0.2 * M1.r) * mix(0.75, 1.0, smoothstep(0.0, 1.2, y + M1.a * 0.4));
    ao *= mix(1.0, 0.6, smoothstep(H - 1.4, H - 0.4, y));
    form = 0.5;
  } else if (id == 14) {
    // Diagonal hazard stripes; par is the pitch.
    float p = par > 0.05 ? par : 0.6;
    float s = mix(snL((fract((uv.x + uv.y) / p) - 0.5) * p, p * 0.25, fp * 1.4), 0.5, smoothstep(p * 0.3, p, fp));
    alb = mix(vec3(0.025), alb, s) * (0.85 + 0.25 * M1.r) * (1.0 + grain * 0.3);
    alb = mix(alb, vec3(0.08), smoothstep(0.65, 0.9, M2.a) * 0.4);
    retro = 0.25 * s;
  } else if (id == 15) {
    // Printed event banner stretched in a frame. par picks the layout.
    SnS s = snCloth(wq, dx, dy);
    vec2 bs = max(sz, vec2(0.01)), t = uv / bs;
    float lay = mod(floor(par + 0.5), 3.0), w = 0.0, d = 0.0;
    if (lay < 0.5) {
      w = snL((fract((uv.x + uv.y * 0.6) / 1.6) - 0.5) * 1.6, 0.22, fp) * step(t.y, 0.75);
      d = snIn(t.y, 0.75, 1.1, fa.y / bs.y);
    } else if (lay < 1.5) {
      float p = bs.y * 0.9;
      w = snChev(vec2(uv.y - bs.y * 0.5, uv.x), bs.y * 0.32, p, p * 0.4, 0.8, fp);
      d = max(snIn(t.y, -0.1, 0.1, fa.y / bs.y), snIn(t.y, 0.9, 1.1, fa.y / bs.y));
    } else {
      float q = bs.y / 4.0; vec2 c = floor(uv / q);
      float chk = mix(mod(c.x + c.y, 2.0), 0.5, smoothstep(0.3, 1.0, fp / q)), zone = step(t.x, 0.3);
      w = chk * zone; d = (1.0 - chk) * zone + (1.0 - zone) * snL(t.y - 0.5, 0.12, fa.y / bs.y);
    }
    alb = mix(mix(alb, vec3(0.03, 0.035, 0.045), d), vec3(0.62, 0.61, 0.58), w) * mix(vec3(1.0), s.rel, 0.6) * (0.9 + 0.15 * M1.r);
    alb *= mix(0.7, 1.0, smoothstep(0.03, 0.06, edge));
    vec2 ey = vec2((fract(uv.x / 0.5) - 0.5) * 0.5, pe.y - 0.035);
    alb = mix(alb, vec3(0.4), (1.0 - smoothstep(0.01, 0.016, length(ey))) * close);
    float cr = sin(uv.x * 5.0 + uv.y * 3.0 + M1.r * 6.0) * (1.0 - smoothstep(0.0, 0.6, edge));
    bmp = s.n * 0.5 + vec2(cr, cr * 0.5) * 0.25;
    rgh = 0.85; form = 0.6; snSpec = 0.5;
  } else if (id == 16) {
    // Open steel grating.
    vec2 c = vec2(0.05, 0.12), f = abs(fract(uv / c) - 0.5) * c;
    float k = 1.0 - smoothstep(0.01, 0.04, fp);
    float bar = max(snL(c.x * 0.5 - f.x, 0.008, fa.x), snL(c.y * 0.5 - f.y, 0.008, fa.y));
    alb *= mix(0.55, 0.15 + 1.1 * bar, k) * (0.85 + 0.3 * M1.r);
    ao *= mix(0.8, 0.4 + 0.6 * bar, k);
  } else {
    // Chevron board with arrows along +u.
    float p = max(sz.y, 0.3) * 0.8;
    float a = max(snChev(vec2(uv.y - sz.y * 0.5, uv.x), sz.y * 0.4, p, p * 0.42, 0.8, fp), 1.0 - smoothstep(0.03, 0.04 + fp, edge));
    alb = mix(vec3(0.025), alb, a) * (0.9 + 0.15 * M1.r);
    retro = 0.5 * a; em = vColor.rgb * a * par * uNight;
  }
  if (panelled && (id == 1 || id == 2 || id == 4)) {
    float j = 1.0 - smoothstep(0.0, 0.02 + fp, edge);
    ao *= 1.0 - 0.5 * j; alb *= 1.0 - 0.3 * j;
    vec2 bq = pe.x < pe.y ? vec2(pe.x, (fract(uv.y / 0.6) - 0.5) * 0.6 + 0.07) : vec2((fract(uv.x / 0.6) - 0.5) * 0.6 + 0.07, pe.y);
    float l = length(bq - 0.07), bolt = (1.0 - smoothstep(0.014, 0.022, l)) * close;
    alb = mix(alb * (1.0 - 0.3 * (1.0 - smoothstep(0.02, 0.045, l)) * close), vec3(0.3), bolt);
  }
  if (afloat && id != 5 && (id < 9 || id > 11)) {
    float weed = 1.0 - smoothstep(0.0, 0.14, hW + (M2.a - 0.5) * 0.12);
    alb = mix(alb, alb * 0.6, wet);
    alb = mix(alb, vec3(0.04, 0.05, 0.028), weed * 0.7);
    rgh = mix(rgh, 0.45, wet);
  }
  // Timber settles toward the cooler, dimmer tones of dusk.
  if (id == 0 || id == 10 || id == 12) alb *= mix(vec3(1.0), vec3(0.72, 0.74, 0.8), uNight);
  // Form from the normal, so members keep their roundness in flat light.
  float rim = smoothstep(0.0, 0.8, abs(dot(nV, normalize(vViewPosition))));
  snForm = mix(1.0, mix(0.55, 1.08, smoothstep(-0.8, 0.7, up)) * mix(0.8, 1.0, rim), form) * mix(1.0, ao, 0.35);
#ifdef SR_LIT
  srPuddleMask = 0.0;
#endif
`;

const FROM = 'vec4 mac2f = vec4(0.5);', TO = 'if (emode > 0) {', LIT = 'vec3 Vv = normalize(vViewPosition);';

/** Adds the stunt patterns ahead of the kit's own. */
export function stuntShader(src: string): string {
  const a = src.indexOf(FROM), b = src.indexOf(TO), main = src.search(/void main\s*\(\s*\)/);
  if (a < 0 || b < a || main < 0 || main > a) return src;
  const lib = src.includes('PbrSample pbrSample(') && !src.includes('#define PBR_ONE_SAMPLER');
  const scans = lib ? SCAN_LIB : (src.includes('vec4 tsProp(') ? SCAN_KIT : SCAN_NONE) + NO_DECAL;
  const i = a + FROM.length;
  const out = src.slice(0, main) + HEAD + scans + BOARDS + src.slice(main, i) + `\nif (code > ${B - 0.5}) {${BODY}} else {\n` + src.slice(i, b) + '\n}\n' + src.slice(b);
  return out.replace(LIT, () => `reflectedLight.directDiffuse *= snForm; reflectedLight.indirectDiffuse *= snForm; reflectedLight.directSpecular *= snForm * snSpec; reflectedLight.indirectSpecular *= snForm * snSpec;\n  ${LIT}`);
}
