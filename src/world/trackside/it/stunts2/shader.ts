// Materials of the modular stunt structures. Joints, bevels and fixings are modelled, so the shader only
// supplies scanned grain, wear and paint. It is spliced into the kit's prop shader to add no program.
//
// vMat = (rough, metal, code, param). code = BASE + kind + 32 * scheme + 256 when afloat.
// vUvT runs in metres across the whole surface, so paint continues over the joints between modules.
// vExt = (x0, y0, w, h) of the module a face belongs to, or zeros.
// vLit.x is the light the structure's own fittings throw on it after dark.

export const BASE = 1024;
export const K = { ply: 0, hdpe: 1, concrete: 2, stone: 3, metal: 4, clad: 5, rubber: 6, wood: 7, lamp: 8, turf: 9, hazard: 10, arrows: 11, tread: 12, cloth: 13, void: 14, leaf: 15 } as const;
export type Kind = keyof typeof K;

/** Paint laid over a riding surface. Decks read uv as (across, along); walls as (along, up). */
export const PAINT = { none: 0, event: 1, civic: 2, cue: 3, wake: 4, barge: 5, wallEvent: 6, wallCivic: 7 } as const;
export type Paint = keyof typeof PAINT;

export const codeOf = (k: Kind, paint: Paint = 'none', afloat = false) => BASE + K[k] + 32 * PAINT[paint] + (afloat ? 256 : 0);
/** Two sizes in metres, to 0.1 m, in one float. */
export const pack = (a: number, b: number) => Math.round(a * 10) * 2048 + Math.round(b * 10);

const HEAD = /* glsl */ `
float mdForm = 1.0, mdSpec = 1.0;
vec3 mdOwn = vec3(0.0);
struct MdS { vec3 rel; vec2 n; float r; float h; };
float mdL(float d, float w, float f) { return clamp((w - abs(d)) / f + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / f); }
float mdIn(float x, float a, float b, float f) { return clamp(min(x - a, b - x) / f + 0.5, 0.0, 1.0); }
float mdLum(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }
vec3 mdCue() { return mix(uTrav, vec3(dot(uTrav, vec3(0.333)) + 0.12), 0.35); }
// The same cue as faded paint.
vec3 mdFaded() { return mix(vec3(0.5, 0.49, 0.47), uTrav * 0.6, 0.22); }
// Chevrons pointing along +y, one every pitch metres from y = 0.
float mdChev(vec2 p, float w, float pitch, float th, float slope, float n, float f) {
  float ax = abs(p.x), y = p.y + ax * slope;
  float i = clamp(floor(y / pitch + 0.5), 0.0, n - 1.0);
  return mdL(y - i * pitch, th * 0.5, f) * clamp((w - ax) / f + 0.5, 0.0, 1.0);
}
`;

const LIB = /* glsl */ `
MdS mdTap(int id, vec2 m, vec2 dx, vec2 dy, float k) {
  vec4 t0 = PBR_T[id * 4], t2 = PBR_T[id * 4 + 2];
  float l = mod(t0.w, 64.0), sc = PBR_T[id * 4 + 1].w, on = pbrState.x;
  vec2 q = m * sc, gx = dx * sc, gy = dy * sc;
  MdS o;
  o.rel = mix(vec3(1.0), clamp(1.0 + (textureGrad(pbrAlbedo, vec3(q, l), gx, gy).rgb * t0.rgb - 1.0) * k, 0.3, 2.2), on);
  vec4 d = textureGrad(pbrData, vec3(q, l), gx, gy);
  o.n = (d.xy * 2.0 - 1.0) * on; o.r = (d.z - t2.y) * on; o.h = mix(0.5, d.w, on);
  return o;
}
#define MD_PLY PBR_TIMBER_GRAIN
#define MD_WOOD PBR_TIMBER
#define MD_GRIT PBR_ASPHALT_RACE
#define MD_CONC PBR_CONCRETE_FLOOR
#define MD_CONC2 PBR_CONCRETE_BARRIER
#define MD_STONE PBR_GRANITE_GRAIN
#define MD_CAST PBR_CAST_STONE
#define MD_METAL PBR_PAINTED_METAL
#define MD_CLOTH PBR_FABRIC
#define MD_TURF PBR_GRASS
#define MD_WORN PBR_ASPHALT_WORN
float mdTyre(vec2 uv, vec2 dx, vec2 dy) { return pbrDecal(PBRD_TYRE_RUBBER, uv, dx, dy).alpha; }
float mdStain(int k, vec2 uv, vec2 dx, vec2 dy) { return pbrDecal(k == 0 ? PBRD_CRACK : k == 1 ? PBRD_OIL : PBRD_SCUFF, uv, dx, dy).alpha; }
`;
const NOLIB = /* glsl */ `
MdS mdTap(int id, vec2 m, vec2 dx, vec2 dy, float k) {
  vec4 g = textureGrad(uGrain, m / 1.7, dx / 1.7, dy / 1.7);
  MdS o; o.rel = vec3(1.0 + (g.r - 0.47) * 0.5 * k); o.n = (g.gb - 0.5) * 0.6; o.r = 0.0; o.h = g.a; return o;
}
#define MD_PLY 0
#define MD_WOOD 0
#define MD_GRIT 0
#define MD_CONC 0
#define MD_CONC2 0
#define MD_STONE 0
#define MD_CAST 0
#define MD_METAL 0
#define MD_CLOTH 0
#define MD_TURF 0
#define MD_WORN 0
float mdStain(int k, vec2 uv, vec2 dx, vec2 dy) { return 0.0; }
float mdTyre(vec2 uv, vec2 dx, vec2 dy) { float x = abs(abs(uv.x - 0.5) - 0.36); return (1.0 - smoothstep(0.04, 0.1, x)) * 0.5 * step(0.0, uv.y) * step(uv.y, 1.0); }
`;

const BODY = /* glsl */ `
  float c0 = code - ${BASE}.0;
  bool afloat = c0 > 255.5; if (afloat) c0 -= 256.0;
  int scheme = int(c0 / 32.0), kind = int(c0 - float(scheme) * 32.0);
  emode = 0; pid = 10;
  vec2 dx = dFdx(uv), dy = dFdy(uv), fa = abs(dx) + abs(dy) + 1e-4;
  float fp = sqrt(length(dx) * length(dy)) + 1e-4;
  float close = 1.0 - smoothstep(0.008, 0.03, fp), mid = 1.0 - smoothstep(0.03, 0.12, fp);
  vec2 sz = vExt.zw, lc = uv - vExt.xy;
  bool mod1 = sz.x > 0.01;
  vec2 pe = mod1 ? max(min(lc, sz - lc), 0.0) : vec2(9.0);
  float edge = min(pe.x, pe.y);
  float seed = mod1 ? tsH2(floor(vExt.xy * 7.0 + 0.5) + 3.7) : 0.5, seed2 = fract(seed * 13.71);
  vec2 q = uv + vec2(seed, seed2) * 11.0;
  vec3 nV = normalize(vNormal), nW = (vec4(nV, 0.0) * viewMatrix).xyz;
  float side = 1.0 - smoothstep(0.5, 0.8, abs(nW.y));
  vec4 M1 = textureGrad(uMacro, uv / 9.0 + 0.17, dx / 9.0, dy / 9.0);
  vec4 M2 = textureGrad(uMacro, q / 2.3 + 0.41, dx / 2.3, dy / 2.3);
  float par = scheme > 0 ? 0.0 : vMat.w;
  float form = 1.0, tone = 1.0, gap = 0.0;
  vec3 base = alb;
  // Distance to the nearest fixing along the module's rim.
  vec2 rim = pe.x < pe.y ? vec2(pe.x, (fract(lc.y / 0.4) - 0.5) * 0.4) : vec2(pe.y, (fract(lc.x / 0.4) - 0.5) * 0.4);

  if (kind == 0) {
    // Plywood sheet screwed down round its rim. par 1 is a dark film-faced sheet.
    vec2 gs = vec2(0.7, 1.3);
    MdS w = mdTap(MD_PLY, q.yx * gs, dx.yx * gs, dy.yx * gs, 1.8);
    MdS s = mdTap(MD_GRIT, q * 1.4, dx * 1.4, dy * 1.4, 1.0);
    float g = mdLum(s.rel), v = mdLum(w.rel), coat = step(0.5, par);
    float sheet = 0.86 + 0.26 * seed;
    tone = mix(v, g, mix(0.25, 0.7, coat)) * sheet * (0.9 + 0.2 * M1.r);
    vec3 hue = mix(vec3(1.05, 0.99, 0.93), vec3(0.95, 1.0, 1.06), seed2);
    alb = mix(alb, vec3(mdLum(alb)), 0.25 * seed2 * seed2) * mix(hue, vec3(1.0), coat) * tone;
    bmp = w.n.yx * 0.9 + s.n * 0.4 + (vec2(seed, seed2) - 0.5) * 0.06;
    rgh = clamp(rgh + w.r * 0.5, 0.65, 1.0); mdSpec = 0.4;
    float l = length(rim - vec2(0.07, 0.0)), sc = (1.0 - smoothstep(0.01, 0.016, l)) * close;
    alb *= 1.0 - (0.6 * sc + 0.25 * (1.0 - smoothstep(0.014, 0.035, l))) * close;
    alb *= mix(0.8, 1.0, smoothstep(0.0, 0.05 + 0.1 * M2.a, edge));
    float bare = (1.0 - smoothstep(0.0, 0.015 + 0.05 * M2.a * seed2, edge)) * step(0.45, M2.r + seed * 0.3) * coat;
    alb = mix(alb, vec3(0.3, 0.21, 0.13) * v, bare * 0.6);
    gap = 1.0 - smoothstep(0.0, 0.014 + fp, edge);
  } else if (kind == 1) {
    // Moulded polyethylene.
    float lum = mdLum(alb);
    MdS s = mdTap(MD_METAL, q, dx, dy, 1.2);
    tone = mix(1.0, mdLum(s.rel), 0.5) * (0.9 + 0.16 * seed) * (0.88 + 0.22 * M1.r) * (1.0 + grain * 0.12 * close);
    alb = mix(alb, vec3(lum), 0.15 * M1.a) * tone;
    bmp = s.n * 0.4;
    alb *= mix(0.8, 1.0, smoothstep(0.0, 0.08 + 0.15 * M2.a, edge));
    float rub = smoothstep(0.58, 0.9, M2.g) * 0.25;
    alb *= 1.0 - rub;
    rgh = clamp(rgh + (M2.a - 0.5) * 0.25, 0.35, 1.0);
    if (par > 0.5) {
      vec2 c = fract(uv / 0.08) - 0.5; float k = close * (1.0 - side), dim = 1.0 - smoothstep(0.15, 0.3, length(c));
      alb *= 1.0 - 0.18 * dim * k; bmp = c * dim * 2.0 * k;
    } else if (scheme > 0) {
      // Moulded grip ribs.
      float r = (fract(uv.y / 0.3) - 0.5) * 0.3, rib = mdL(r, 0.02, fa.y) * step(0.12, edge);
      alb *= 1.0 - 0.16 * rib; bmp.y += rib * sign(r) * 0.7;
    }
    mdSpec = 0.55;
    gap = 1.0 - smoothstep(0.0, 0.015 + fp, edge);
  } else if (kind == 2) {
    // Cast concrete slab with a broom finish.
    MdS s = mdTap(side > 0.5 ? MD_CONC2 : MD_CONC, q, dx, dy, 1.4);
    tone = mdLum(s.rel) * (0.86 + 0.24 * seed) * (0.88 + 0.24 * M1.r);
    alb *= mix(vec3(mdLum(s.rel)), s.rel, 0.5) * (0.86 + 0.24 * seed) * (0.88 + 0.24 * M1.r);
    if (mod1 && seed2 > 0.45) {
      vec2 dz = vec2(2.2, 2.6), du = (lc - sz * vec2(0.3 + 0.4 * seed, 0.5)) / dz + 0.5;
      alb *= 1.0 - 0.45 * mdStain(seed > 0.5 ? 0 : 1, du, dx / dz, dy / dz);
    }
    bmp = s.n * 1.1; rgh = clamp(rgh + s.r, 0.7, 1.0); mdSpec = 0.5;
    float broom = (textureGrad(uGrain, vec2(q.x / 6.0, q.y / 0.35), dx / vec2(6.0, 0.35), dy / vec2(6.0, 0.35)).r - 0.47) * (1.0 - side) * mid;
    alb *= 1.0 + broom * 0.5; bmp.y += broom * 0.8;
    alb *= mix(0.74, 1.0, smoothstep(0.0, 0.06 + 0.16 * M2.a, edge));
    if (side > 0.5) alb *= 1.0 - 0.2 * smoothstep(0.55, 0.9, textureGrad(uMacro, vec2(q.x / 4.0, q.y / 9.0), dx / 5.0, dy / 5.0).g);
    gap = 1.0 - smoothstep(0.0, 0.015 + fp, edge);
  } else if (kind == 3) {
    // Dressed stone.
    MdS s = mdTap(MD_STONE, q, dx, dy, 1.5);
    MdS c = mdTap(MD_CAST, q * 0.7, dx * 0.7, dy * 0.7, 1.2);
    tone = mdLum(s.rel) * mdLum(c.rel) * (0.82 + 0.34 * seed);
    alb *= tone * mix(vec3(1.04, 1.0, 0.95), vec3(0.96, 1.0, 1.04), seed2);
    bmp = s.n + c.n * 0.8; rgh = clamp(rgh + c.r, 0.55, 1.0); mdSpec = 0.6;
    gap = 1.0 - smoothstep(0.0, 0.01 + fp, edge);
  } else if (kind == 4) {
    MdS s = mdTap(MD_METAL, q, dx, dy, 1.2);
    tone = mix(1.0, mdLum(s.rel), 0.6) * (0.92 + 0.16 * M1.r);
    alb *= tone; rgh = clamp(rgh + s.r + (M2.a - 0.5) * 0.2, 0.3, 1.0); bmp = s.n * 0.5;
    alb = mix(alb, alb * vec3(0.75, 0.62, 0.5), smoothstep(0.7, 0.95, M2.g) * side * 0.4);
  } else if (kind == 5) {
    // Printed vinyl stretched over a frame. par picks the graphic.
    MdS s = mdTap(MD_CLOTH, q, dx, dy, 0.8);
    vec2 t = lc / max(sz, vec2(0.01));
    float lay = mod(floor(par + 0.5), 4.0), w = 0.0, d = 0.0, H = max(sz.y, 0.2);
    if (lay < 0.5) {
      // Swept bands.
      float b = (lc.x * 0.6 + lc.y) / (H * 1.6);
      w = mdL((fract(b) - 0.5) * H * 1.6, H * 0.16, fp); d = mdL((fract(b + 0.2) - 0.5) * H * 1.6, H * 0.05, fp);
    } else if (lay < 1.5) {
      float p = H * 0.8; w = mdL((fract((lc.x + abs(lc.y - H * 0.5) * 0.8) / p) - 0.5) * p, p * 0.18, fp) * mdIn(t.y, 0.18, 0.82, fa.y / H);
    } else if (lay < 2.5) {
      // Dark skirt under a pair of pinstripes.
      d = mdIn(t.y, -1.0, 0.4, fa.y / H); w = max(mdL(t.y - 0.5, 0.035, fa.y / H), mdL(t.y - 0.62, 0.015, fa.y / H)) * 0.8;
    } else {
      float c = H / 5.0; vec2 g = floor(lc / c);
      w = mix(mod(g.x + g.y, 2.0), 0.5, smoothstep(0.3, 1.0, fp / c)) * step(t.x, 0.25);
      d = step(0.25, t.x) * mdIn(t.y, 0.42, 0.58, fa.y / H);
    }
    tone = mix(1.0, mdLum(s.rel), 0.5) * (0.92 + 0.14 * M1.r);
    alb = mix(mix(alb, alb * 0.25 + 0.01, d), vec3(0.55, 0.54, 0.51), w) * tone;
    alb *= mix(0.82, 1.0, smoothstep(0.02, 0.05, edge));
    float cr = sin(lc.x * 6.0 + lc.y * 4.0 + M1.r * 6.0) * (1.0 - smoothstep(0.0, 0.5, edge));
    bmp = s.n * 0.4 + vec2(cr, cr * 0.5) * 0.2;
    float l = length(rim - vec2(0.035, 0.0)); alb = mix(alb, vec3(0.35), (1.0 - smoothstep(0.008, 0.013, l)) * close);
    rgh = 0.8; form = 0.6; mdSpec = 0.5;
  } else if (kind == 6) {
    MdS s = mdTap(MD_GRIT, q * 1.5, dx * 1.5, dy * 1.5, 1.0);
    tone = mdLum(s.rel) * (0.85 + 0.3 * M1.r); alb *= tone; bmp = s.n; mdSpec = 0.5;
  } else if (kind == 7) {
    // One sawn board per module, or boards laid along u inside a wider module. par 1 turns the boards to run along v.
    bool turn = par > 0.5 || (scheme > 0 && scheme <= 5);
    vec2 wu = turn ? uv.yx : uv, wdx = turn ? dx.yx : dx, wdy = turn ? dy.yx : dy, wf = turn ? fa.yx : fa;
    bool one = mod1 && !turn && sz.y < 0.4;
    float bw = one ? sz.y : 0.16, row = one ? 0.0 : floor(wu.y / bw), cy = one ? clamp(lc.y / sz.y, 0.0, 1.0) : fract(wu.y / bw);
    float rh = tsH2(vec2(row, seed * 31.0 + 2.0)), bl = 2.6 + 1.6 * rh, al = wu.x / bl + rh * 7.0;
    float bh = one ? seed : tsH2(vec2(floor(al), row + 5.0)), bh2 = fract(bh * 17.31);
    float k = one ? 1.0 : 1.0 - smoothstep(bw * 0.25, bw * 0.9, wf.y);
    vec2 sc2 = vec2(1.0, 0.1 / max(bw, 0.05));
    MdS s = mdTap(MD_WOOD, vec2(wu.x + bh * 5.0, (floor(bh2 * 11.0) + 0.12 + cy * 0.76) * (1.6 / 12.0)), wdx * sc2, wdy * sc2, 1.5);
    vec3 rel = mix(vec3(mdLum(s.rel)), s.rel, 0.5);
    float bt = mix(1.0, 0.82 + 0.34 * bh, k) * (0.92 + 0.16 * M1.r);
    tone = mdLum(rel) * bt;
    alb = mix(alb, vec3(mdLum(alb)) * vec3(1.05, 1.0, 0.95), 0.35 * bh2 * bh2 * k) * rel * bt;
    float e = min(cy, 1.0 - cy) * bw, bev = (1.0 - smoothstep(0.0, 0.03, e)) * k;
    vec2 bn = s.n * 1.2 + vec2(0.0, (cy < 0.5 ? -1.0 : 1.0) * bev * 0.8);
    bmp = turn ? bn.yx : bn; rgh = clamp(rgh + s.r * 0.5, 0.6, 1.0); mdSpec = 0.5;
    gap = one ? 1.0 - smoothstep(0.0, 0.008 + fp, edge) : max(mix(0.1, max(mdL(e, 0.008, wf.y), mdL((0.5 - abs(fract(al) - 0.5)) * bl, 0.006, wf.x)), k), 1.0 - smoothstep(0.0, 0.012 + fp, edge));
  } else if (kind == 8) {
    alb = base * 0.5; rgh = 0.3; form = 0.0;
    em = base * par * mix(0.25, 1.0, uNight);
  } else if (kind == 9) {
    MdS s = mdTap(MD_TURF, q, dx, dy, 1.3);
    alb *= s.rel * (0.8 + 0.4 * M1.r); bmp = s.n * 1.5; rgh = 0.95; mdSpec = 0.3;
    float bare = 1.0 - smoothstep(0.02, 0.1 + 0.15 * M2.a, edge);
    alb = mix(alb, vec3(0.09, 0.06, 0.04) * mdLum(s.rel), bare * 0.8);
  } else if (kind == 10) {
    float p = par > 0.05 ? par : 0.6;
    float s = mix(mdL((fract((uv.x + uv.y) / p) - 0.5) * p, p * 0.25, fp * 1.4), 0.5, smoothstep(p * 0.3, p, fp));
    alb = mix(vec3(0.025), alb, s) * (0.85 + 0.25 * M1.r) * (1.0 + grain * 0.3);
    alb = mix(alb, vec3(0.08), smoothstep(0.65, 0.9, M2.a) * 0.4);
    retro = 0.25 * s; mdSpec = 0.5;
  } else if (kind == 11) {
    // Chevron board, arrows along +u.
    float H = max(sz.y, 0.3), p = H * 1.1;
    float a = max(mdL((fract((lc.x + abs(lc.y - H * 0.5) * 0.8) / p) - 0.5) * p, p * 0.15, fp) * mdIn(lc.y, H * 0.12, H * 0.88, fa.y), 1.0 - smoothstep(0.02, 0.03 + fp, edge));
    alb = mix(vec3(0.025), alb, a) * (0.9 + 0.15 * M1.r);
    retro = 0.5 * a; em = base * a * par * uNight; mdSpec = 0.5;
  } else if (kind == 12) {
    // Chequer plate.
    MdS s = mdTap(MD_METAL, q, dx, dy, 1.2);
    vec2 c = uv / 0.07, ci = floor(c), f = fract(c) - 0.5;
    float sg = mod(ci.x + ci.y, 2.0) * 2.0 - 1.0;
    vec2 r = vec2(f.x + sg * f.y, f.y - sg * f.x) * 0.7071;
    float lz = (1.0 - smoothstep(0.7, 1.1, length(r / vec2(0.45, 0.14)))) * close;
    MdS w = mdTap(MD_WORN, q * 0.8, dx * 0.8, dy * 0.8, 1.2);
    tone = mix(1.0, mdLum(s.rel), 0.7) * mix(1.0, mdLum(w.rel), 0.6) * (0.86 + 0.26 * seed) * (0.88 + 0.24 * M1.r);
    alb *= tone * (1.0 + 0.3 * lz); bmp = f * lz * 1.5 + s.n * 0.5;
    rgh = clamp(rgh + (M1.a - 0.5) * 0.2, 0.5, 1.0); mdSpec = 0.6;
    gap = 1.0 - smoothstep(0.0, 0.012 + fp, edge);
  } else if (kind == 13) {
    MdS s = mdTap(MD_CLOTH, q, dx, dy, 1.0);
    alb *= s.rel * (0.9 + 0.2 * M1.r); bmp = s.n; rgh = 0.9; form = 0.4; mdSpec = 0.4;
  } else if (kind == 14) {
    alb = base; rgh = 1.0; ao *= 0.4; mdSpec = 0.2; form = 0.5;
  } else {
    // Leaves: uv.y runs from root to tip.
    alb *= (0.55 + 0.6 * clamp(uv.y, 0.0, 1.0)) * (0.85 + 0.3 * M2.a);
    alb *= 1.0 - 0.15 * (1.0 - smoothstep(0.0, 0.15, abs(uv.x)));
    rgh = 0.7; form = 0.3; mdSpec = 0.4;
  }
  alb *= 1.0 - 0.45 * gap; ao *= 1.0 - 0.4 * gap;
  tone = clamp(tone, 0.5, 1.5);

  if (scheme > 0) {
    float A = floor(vMat.w / 2048.0), B = (vMat.w - A * 2048.0) * 0.1; A *= 0.1;
    float wear = smoothstep(0.55, 0.95, M2.a * 0.7 + M1.r * 0.4 + grain * 0.5);
    float cov = (1.0 - gap) * (1.0 - 0.35 * wear);
    if (scheme <= 5) {
      float hw = A, L = B, x = uv.x, y = uv.y, ax = abs(x);
      float lanes = max(1.0, floor(hw * 2.0 / (scheme >= 4 ? 8.5 : 4.8) + 0.5)), lw = hw * 2.0 / lanes;
      float li = clamp(floor((x + hw) / lw), 0.0, lanes - 1.0), lx = x + hw - (li + 0.5) * lw;
      float lh = tsH2(vec2(li, hw));
      vec2 tsz = vec2(1.9, 8.0);
      float ty = mdTyre(vec2((lx + (lh - 0.5) * 0.7) / tsz.x + 0.5, y / tsz.y + 0.03), dx / tsz, dy / tsz);
      if (scheme >= 4) ty = max(ty, 0.8 * mdTyre(vec2((lx - 2.6 + lh * 0.5) / tsz.x + 0.5, y / tsz.y + 0.1), dx / tsz, dy / tsz));
      float cw = min(min(lw * 0.3, scheme >= 4 ? 1.8 : 1.4), L * (scheme >= 4 ? 0.22 : 0.17)), th = min(0.6, L * 0.08), sl = scheme >= 4 ? 0.6 : 0.75, rise = cw * sl;
      float span = max(L - 2.4 - rise - th, 0.0), n = clamp(floor(span / (th * 2.6)) + 1.0, 1.0, 3.0), pitch = n > 1.0 ? span / (n - 1.0) : 99.0;
      vec2 cp = vec2(lx, y - 0.9 - rise - th * 0.5);
      float fc = fa.y + fa.x * 0.5;
      float chev = mdChev(cp, cw, pitch, th, sl, n, fc);
      float lines = mdL(hw - 0.6 - ax, 0.09, fa.x);
      float lip = mdIn(y, L - 0.7, L - 0.25, fa.y);
      vec3 pc = vec3(0.56, 0.55, 0.51), lc2 = vec3(0.62, 0.38, 0.05);
      float paint = max(chev, lines), glowK = 0.0, lipS = 1.0, tyreK = 0.55;
      float field = mdIn(abs(lx), -1.0, cw + 0.45, fa.x) * mdIn(y, 0.6, L - 1.0, fa.y) * (1.0 - gap);
      if (scheme == 1) {
        // Plywood deck with a stained running lane per row of chevrons.
        alb = mix(alb, vec3(0.06, 0.048, 0.04) * tone * 1.2, field * 0.78);
        pc *= mix(1.0, 0.72, uNight); lc2 *= mix(1.0, 0.8, uNight);
      } else if (scheme == 2) {
        // Precast deck with a dark resin riding strip.
        MdS r = mdTap(MD_WORN, uv, dx, dy, 1.2);
        float strip = mdIn(abs(lx), -1.0, cw + 0.5, fa.x) * mdIn(y, -1.0, L + 1.0, fa.y) * (1.0 - gap);
        alb = mix(alb, vec3(0.06, 0.06, 0.064) * mdLum(r.rel) * (0.9 + 0.2 * seed) * (0.9 + 0.2 * M1.r), strip * 0.88);
        bmp = mix(bmp, r.n, strip);
        pc = vec3(0.6, 0.58, 0.52); lc2 = vec3(0.66, 0.42, 0.07); paint = chev;
        lip = mdIn(y, L - 0.6, L - 0.3, fa.y);
      } else if (scheme == 3) {
        alb = mix(alb, alb * 0.45, field * 0.8);
        pc = mdFaded(); lc2 = pc * 0.8; glowK = 0.5; paint = chev;
      } else if (scheme == 4) {
        // Wake kicker: weathered pale mouldings with dark blue markings.
        pc = vec3(0.03, 0.07, 0.18); lc2 = vec3(0.4, 0.25, 0.04); paint = chev; tyreK = 0.6;
        alb *= mix(0.72, 1.0, smoothstep(cw * 0.3, cw + 1.2, abs(lx) + (M1.r - 0.5) * 1.5));
        alb = mix(alb, vec3(0.025, 0.055, 0.14) * tone, mdL(lw * 0.5 - abs(lx) - 0.5, 0.1, fa.x) * cov * 0.9);
      } else {
        // Timber barge deck with stained lanes.
        alb = mix(alb, vec3(0.06, 0.05, 0.045) * tone * 1.2, field * 0.75);
        pc = vec3(0.6, 0.56, 0.48); lc2 = vec3(0.62, 0.4, 0.07); paint = max(chev, lines);
      }
      paint *= cov * (1.0 - 0.5 * ty);
      vec3 ink = pc * mix(1.0, tone, 0.6);
      alb = mix(alb, ink, paint * 0.95);
      alb = mix(alb, mix(vec3(0.03), lc2 * mix(1.0, tone, 0.5), lipS), lip * cov * 0.95);
      em += pc * max(chev, lip) * glowK * mix(0.1, 0.3, uNight);
      retro = max(paint, lip) * (scheme == 4 ? 0.0 : scheme == 1 ? mix(0.3, 0.15, uNight) : 0.3);
      alb = mix(alb, vec3(0.03), ty * tyreK);
      rgh = max(mix(rgh, 0.65, paint), 0.8); mdSpec = min(mdSpec, 0.35); bmp *= 0.6;
      form = 0.5;
      if (afloat) alb *= 1.0 - 0.3 * (1.0 - smoothstep(0.3, 2.2 + 1.5 * M1.r, y + (M2.g - 0.5)));
    } else {
      // Coved foot of a riding wall. A = length, B = height.
      float H = B, x = uv.x, y = uv.y;
      vec3 cue = scheme == 6 ? mdFaded() : mdCue();
      vec2 tsz = vec2(2.4, 9.0);
      float ty = mdTyre(vec2((y - H * 0.5) / tsz.x + 0.5, fract(x / tsz.y + 0.3)), dx.yx / tsz, dy.yx / tsz);
      float line = mdL(y - (H - 0.2), scheme == 6 ? 0.035 : 0.05, fa.y) * cov;
      if (scheme == 6) {
        alb = mix(alb, vec3(0.07, 0.1, 0.16) * mix(1.0, tone, 0.6), mdIn(y, -1.0, H * 0.3, fa.y) * cov * 0.8);
        alb = mix(alb, vec3(0.03), mdL(y - H * 0.45, 0.04, fa.y) * cov);
      } else {
        alb = mix(alb, vec3(0.08, 0.08, 0.09) * tone, mdIn(y, H * 0.3, H * 0.75, fa.y) * 0.7 * (1.0 - gap));
      }
      alb = mix(alb, cue * 0.5 * mix(1.0, tone, 0.5), line);
      em += cue * line * mix(scheme == 6 ? 0.0 : 0.06, 0.3, uNight);
      alb = mix(alb, vec3(0.03), ty * 0.6);
      alb *= mix(0.7, 1.0, smoothstep(0.0, 0.6 + M1.a * 0.4, y));
      form = 0.5;
    }
  }
  if (afloat && scheme == 0 && kind != 8 && kind != 11) {
    float hW = vW.y - MD_WATER;
    float wet = 1.0 - smoothstep(0.05, 0.35 + 0.25 * M1.r, hW + (M2.a - 0.5) * 0.15);
    float weed = 1.0 - smoothstep(0.0, 0.12, hW + (M2.a - 0.5) * 0.1);
    alb = mix(alb, alb * vec3(0.62, 0.58, 0.5), wet * 0.8);
    alb = mix(alb, vec3(0.05, 0.055, 0.03), weed * 0.7);
    rgh = mix(rgh, 0.5, wet);
  }
  // Surfaces settle toward the dimmer tones of dusk.
  if (kind != 8) alb *= mix(vec3(1.0), vec3(0.76, 0.78, 0.83), uNight);
  float rimK = smoothstep(0.0, 0.8, abs(dot(nV, normalize(vViewPosition))));
  mdForm = mix(1.0, mix(0.6, 1.06, smoothstep(-0.8, 0.7, nW.y)) * mix(0.82, 1.0, rimK), form) * mix(1.0, ao, 0.4);
  // Light from the structure's own fittings, shaped a little by the relief.
  mdOwn = alb * MD_TINT * vLit.x * uNight * ao * (1.0 + clamp(bmp.y + bmp.x * 0.5, -0.6, 0.6) * 0.5) * (1.0 - 0.6 * met);
  fillK = 0.0;
#ifdef SR_LIT
  srPuddleMask = 0.0;
#endif
`;

const FROM = 'vec4 mac2f = vec4(0.5);', TO = 'if (emode > 0) {', LIT = 'vec3 Vv = normalize(vViewPosition);';

export interface Look { water: number; tint: [number, number, number] }
const f = (v: number) => v.toFixed(3);

/** Adds these materials ahead of the kit's patterns. */
export function moduleShader(src: string, look: Look): string {
  const a = src.indexOf(FROM), b = src.indexOf(TO), main = src.search(/void main\s*\(\s*\)/);
  if (a < 0 || b < a || main < 0 || main > a) return src;
  const lib = src.includes('PbrSample pbrSample(') && !src.includes('#define PBR_ONE_SAMPLER');
  const defs = `#define MD_WATER ${f(look.water)}\n#define MD_TINT vec3(${look.tint.map(f).join(', ')})\n`;
  const i = a + FROM.length;
  const out = src.slice(0, main) + HEAD + defs + (lib ? LIB : NOLIB) + src.slice(main, i) + `\nif (code > ${BASE - 0.5}) {${BODY}} else {\n` + src.slice(i, b) + '\n}\n' + src.slice(b);
  return out.replace(LIT, () => `reflectedLight.directDiffuse = reflectedLight.directDiffuse * mdForm + mdOwn * uInv; reflectedLight.indirectDiffuse *= mdForm; reflectedLight.directSpecular *= mdForm * mdSpec; reflectedLight.indirectSpecular *= mdForm * mdSpec;\n  ${LIT}`);
}
