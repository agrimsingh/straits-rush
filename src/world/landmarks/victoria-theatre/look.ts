// One extended kit material for the whole building: coursing, weathering, shaped night light,
// glazing with rooms behind it, clock dials and clay tiles.
import { extendUber, surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { BELFRY, CLOCK_R, CORNICE, DOME, FLOOR, FRONT, ORDER, SHAFT, TH, TZ } from './layout';

export const WARM = 0xffc488, COOL = 0xf4ece0;
const f = (v: number) => v.toFixed(3);

/** Extra shader detail on the high tier. */
export const rich = { value: 0 };

const PARS = /* glsl */`
varying vec3 vVtP;
varying vec3 vVtN;
flat varying vec2 vVtK;
uniform float uVtRich;
const vec3 VT_WARM = vec3(1.0, 0.62, 0.32);
const vec3 VT_PALE = vec3(1.0, 0.8, 0.6);
float vtCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = hi - lo;
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float vtIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
float vtSq(float x) { return x * x; }
float vtCone(float dx, float h, float w, float reach) {
  float up = max(h, 0.0), sp = w * (0.5 + up * 0.14);
  return smoothstep(-0.2, 0.5, h) * exp(-vtSq(dx / sp) * 1.6) * (0.15 + 1.1 * exp(-up / reach));
}
// Shaped floodlight, used without a bake and as fill with one.
vec3 vtFlood(vec3 p, vec3 n, float s) {
  float down = smoothstep(0.2, 0.8, -n.y);
  float frontK = mix(0.45, 1.0, 1.0 - smoothstep(-24.0, -12.0, p.z));
  vec2 t = p.xz - vec2(0.0, ${f(TZ)});
  float L;
  if (p.y > ${f(CORNICE + 0.2)} && max(abs(t.x), abs(t.y)) < ${f(TH + 1.6)}) {
    float a = abs(t.x) > abs(t.y) ? t.y : t.x;
    if (p.y < ${f(SHAFT)}) L = 0.03 + 0.4 * vtCone(abs(a) - 3.0, p.y - ${f(CORNICE + 0.6)}, 1.6, 6.0) + 0.15 * exp(-(${f(SHAFT)} - p.y) / 1.6) + down * 0.3;
    else L = 0.12 + 0.45 * exp(-max(p.y - ${f(SHAFT)}, 0.0) / 2.2) + 0.2 * exp(-abs(p.y - ${f(BELFRY - 1.0)}) / 0.8);
    return VT_WARM * L * (1.0 - 0.8 * smoothstep(0.5, 0.9, n.y));
  }
  float c = (fract(s / 4.4 + 0.5) - 0.5) * 4.4;
  float vary = 0.8 + 0.4 * lmH(vec2(floor(s / 4.4 + 0.5), floor(p.y / 8.0)));
  if (p.y < ${f(FLOOR)}) L = 0.015 + 0.3 * vary * vtCone(c, p.y - 0.2, 0.8, 2.5);
  else if (p.y < ${f(ORDER)}) L = 0.02 + 0.4 * vary * vtCone(c, p.y - ${f(FLOOR)}, 0.9, 4.0) + 0.06 * exp(-(${f(ORDER)} - p.y) / 1.0);
  else if (p.y < ${f(CORNICE)}) L = 0.03 + 0.18 * exp(-(p.y - ${f(ORDER)}) / 1.2);
  else L = 0.02 + 0.2 * exp(-(p.y - ${f(CORNICE)}) / 1.8);
  L += down * 0.12;
  L *= 1.0 - 0.85 * smoothstep(0.5, 0.9, n.y);
  float mid = (1.0 - smoothstep(12.0, 15.0, abs(p.x))) * step(4.5, abs(p.x)) * (1.0 - step(${f(FRONT + 2)}, p.z));
  return mix(VT_WARM, VT_PALE, 0.35 + 0.5 * mid) * L * frontK;
}
`;

// lmU0: kind, light gain, a, b.  lmU1: c, d, e, g.
const CODE = /* glsl */`
int kind = int(lmU0.x + 0.5);
vec3 p = vVtP, n = normalize(vVtN);
vec2 q = vLmUv;
vec2 fw = max(fwidth(q), vec2(1e-4));
float px = max(max(length(dFdx(p)), length(dFdy(p))) * 0.8, 1e-3);
float fyw = fwidth(p.y);
bool wall = abs(n.y) < 0.6;
float s = abs(n.x) > abs(n.z) ? p.z : p.x;
vec3 col = diffuseColor.rgb;
vec3 e = vec3(0.0);
vec2 bump = vec2(0.0);
float cav = 1.0;

if (kind >= 1 && kind <= 6) {
  float big = lmN(vec2(s, p.y) * 0.21 + p.z * 0.1) * 0.6 + lmN(vec2(s, p.y) * 1.1 + 4.0) * 0.4;
  float fine = lmN(vec2(s, p.y) * 7.0 + p.x) - 0.5, nearK = 1.0 - smoothstep(0.02, 0.08, px);
  col *= 0.96 + 0.07 * big + 0.04 * fine * nearK;
  float dirt = 0.0;
  if (wall) {
    // Rain streaks hang below each ledge; splash dirt gathers at the foot.
    float below = p.y < ${f(FLOOR)} ? ${f(FLOOR)} - p.y : p.y < ${f(ORDER)} ? ${f(ORDER)} - p.y : p.y < ${f(SHAFT)} ? ${f(SHAFT)} - p.y : 3.0;
    float streak = smoothstep(0.45, 0.9, lmN(vec2(s * 2.4 + p.x * 0.3 + p.z * 0.2, p.y * 0.22)) * 0.7 + mix(0.5, lmN(vec2(s * 11.0, p.y * 0.8)), nearK) * 0.3);
    dirt = streak * (0.25 + 0.75 * exp(-max(below, 0.0) / 2.5)) * 0.5 + (1.0 - smoothstep(0.0, 1.4, p.y)) * (0.35 + 0.3 * big);
    col = mix(col, col * vec3(0.66, 0.63, 0.58), clamp(dirt, 0.0, 0.8));
  } else if (n.y > 0.6) col *= 0.9 + 0.08 * big;
  else col *= 0.92;
  roughnessFactor = clamp(roughnessFactor + (big - 0.5) * 0.2 + dirt * 0.15 + fine * 0.1, 0.4, 1.0);
  if (uVtRich > 0.5 && nearK > 0.0) {
    vec2 g = vec2(s, p.y) * 45.0;
    bump += (vec2(lmN(g), lmN(g + 9.0)) - 0.5) * 0.08 * nearK;
    roughnessFactor = clamp(roughnessFactor + (lmN(g * 0.3) - 0.5) * 0.15 * nearK, 0.4, 1.0);
  }
  if (kind == 2 && wall) { // channelled rustication
    float per = lmU0.z, cy = p.y / per;
    float j = vtCov(cy, -0.07, 0.07, max(fyw, px) / per);
    float aa = 1.0 - smoothstep(0.08, 0.25, px / per);
    float fy = fract(cy), dy = fy < 0.5 ? fy : fy - 1.0;
    col *= (1.0 - lmU0.w * j) * mix(1.0, 0.96 + 0.06 * fy, aa);
    cav *= 1.0 - 0.6 * j; lmOcc *= 1.0 - 0.5 * j;
    bump.y += -sign(dy) * (1.0 - smoothstep(0.05, 0.2, abs(dy))) * 0.7 * aa;
  } else if (kind == 3 && wall) { // distant balustrade, v 0..1
    float gap = vtCov(q.x / 0.36, 0.3, 0.72, fw.x / 0.36) * vtIn(q.y, 0.2, 0.8, fw.y);
    col *= 1.0 - 0.5 * gap; cav *= 1.0 - 0.6 * gap;
  } else if (kind == 4) { // louvred shutters
    float sl = vtCov(q.y / 0.09, 0.0, 0.4, fw.y / 0.09);
    float st = vtCov(q.x / 0.6, -0.08, 0.08, fw.x / 0.6);
    col *= 1.0 - 0.3 * sl * (1.0 - st); cav *= 1.0 - 0.4 * sl;
    bump.y += (fract(q.y / 0.09) - 0.5) * (1.0 - smoothstep(0.02, 0.06, px));
  } else if (kind == 5 && wall) { // dentils and modillions at distance
    float d = vtCov(s / lmU0.z, 0.0, 0.5, px / lmU0.z);
    col *= 1.0 - 0.3 * d; cav *= 1.0 - 0.5 * d;
  } else if (kind == 6) { // coffered soffit
    vec2 c = q / 2.2;
    float g = max(vtCov(c.x, 0.12, 0.88, fw.x / 2.2) * vtCov(c.y, 0.12, 0.88, fw.y / 2.2), 0.0);
    col *= 1.0 - 0.15 * g; cav *= 1.0 - 0.25 * g;
  }
  e = 0.6 * vtFlood(p, n, s) * col * cav;
} else if (kind == 7) { // even wash
  e = VT_WARM * col;
} else if (kind == 8 || kind == 9) { // window (8) or tall foyer glazing (9)
  float pk = floor(vVtK.x + 0.5), id = floor(vVtK.y + 0.5);
  vec2 size = max(vec2(mod(pk, 512.0), floor(pk / 512.0)) * 0.05, vec2(0.2));
  vec2 cnt = max(floor(size / lmU0.zw + 0.5), vec2(1.0));
  vec3 V = normalize(vViewPosition);
  vec3 wn = lmWorldN, wt = normalize(vec3(wn.z, 0.0, -wn.x) + 1e-5);
  vec3 tg = mat3(viewMatrix) * wt, bt = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
  vec3 rv = vec3(dot(-V, tg), dot(-V, bt), max(dot(V, lmN0), 0.25));
  float r1 = lmH(vec2(id, 1.7)), r2 = lmH(vec2(id, 5.3)), r3 = lmH(vec2(id, 9.1));
  vec2 pc = q / size * cnt, pw = fw / size * cnt, bw = min(vec2(lmU1.y) / size * cnt, vec2(0.2));
  float bars = max(vtCov(pc.x, -bw.x, bw.x, pw.x), vtCov(pc.y, -bw.y, bw.y, pw.y));
  float fr = lmU1.y * 2.0;
  bars = max(bars, 1.0 - vtIn(q.x, fr, size.x - fr, px) * vtIn(q.y, fr, size.y - fr, px));
  if (kind == 8) bars = max(bars, vtIn(q.y, size.y * 0.74 - 0.06, size.y * 0.74 + 0.06, px));
  float glass = 1.0 - bars;
  vec3 rs = kind == 9 ? vec3(size.x + 2.0, size.y + 0.6, 9.0) : vec3(max(size.x + 1.6, 3.2), max(size.y + 1.0, 3.4), 5.0);
  vec3 ro = vec3(clamp((q - size * 0.5) / rs.xy + vec2(0.5, kind == 9 ? 0.5 : 0.55), 0.01, 0.99), 0.0);
  vec3 rd = vec3(rv.xy, rv.z) / rs;
  vec3 tw = max((step(0.0, rd) - ro) / (rd + 1e-4), 0.0);
  float tt = min(tw.x, min(tw.y, tw.z));
  vec3 hp = ro + rd * tt;
  float room;
  if (tw.y <= tt) room = rd.y > 0.0 ? 1.1 : 0.35;
  else if (tw.z <= tt) room = 0.5 + 0.9 * exp(-dot(hp.xy - vec2(0.3 + 0.4 * r3, 0.55), hp.xy - vec2(0.3 + 0.4 * r3, 0.55)) * 7.0);
  else room = 0.5 + 0.4 * hp.y - 0.2 * hp.z;
  if (kind == 9) {
    // Mezzanine slab and a field of pendant lamps.
    float slab = vtIn(hp.y, 0.46, 0.52, 0.01) * step(0.25, hp.z);
    room = mix(room, 0.9, slab);
    vec2 lp = (q + rv.xy / rv.z * 2.5) / vec2(1.3, 1.5);
    vec2 lc = floor(lp), lf = fract(lp) - 0.5 - (vec2(lmH(lc), lmH(lc + 3.0)) - 0.5) * 0.5;
    float lamp = (1.0 - smoothstep(0.05, 0.12 + px * 0.5, length(lf * vec2(1.3, 1.0)))) * step(0.45, lmH(lc + 7.0));
    room = room * 0.3 + lamp * 6.0 * (1.0 - smoothstep(0.2, 0.6, px));
  }
  room = mix(0.8, room, 0.4 + 0.6 * (1.0 - smoothstep(0.4, 1.2, px)));
  float level = max(step(r1, lmU1.x) * (0.35 + 0.8 * r2), lmU1.z);
  float head = 1.0 - 0.4 * smoothstep(size.y - 0.5, size.y, q.y);
  vec3 frameC = lmSecond;
  col = mix(frameC, vLmColor.rgb * (0.6 + 0.5 * min(room, 1.5)), glass) * head;
  float fres = pow(1.0 - clamp(dot(lmN0, V), 0.0, 1.0), 3.0);
  float metal = (lmU1.w + 0.3 * fres) * glass, rough = mix(0.55, 0.06 + 0.05 * lmH(floor(pc) + id), glass);
  // Faint invented sky gradient, dropped where local probes supply the real one.
  float cover = 0.0;
#if defined(SR_BAKE_API) && defined(SR_LIT)
  cover = srProbeCover(vLmWorld);
#endif
  col += vec3(0.05, 0.065, 0.08) * glass * (1.0 - cover) * (0.4 + 0.6 * q.y / size.y);
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metal *= 0.35; rough = max(rough, 0.3);
#endif
  metalnessFactor = clamp(metal, 0.0, 1.0); roughnessFactor = rough;
  lmGlass = glass;
  vec3 lc3 = mix(vec3(1.0, 0.48, 0.18), vec3(1.0, 0.62, 0.32), r3);
  totalEmissiveRadiance = (lc3 * level * lmU0.y * room * glass + frameC * VT_WARM * 0.04 * bars) * uLmNight * uLmGlow;
  lmOcc = 0.85;
} else if (kind == 10) { // clock dial, uv centred in metres
  vec2 c = q / ${f(CLOCK_R)};
  float r = length(c), a = atan(c.x, c.y) / 6.28318, w = px / ${f(CLOCK_R)};
  // Dark chapter ring with pale Roman numerals.
  float k = vtIn(r, 0.56, 2.0, w);
  k -= 0.85 * vtIn(r, 0.86, 0.93, w) * vtCov(a * 60.0, 0.25, 0.75, w * 11.0);
  float num = vtCov(a * 12.0 + 0.5, 0.25, 0.75, w * 2.6);
  float strokes = mix(0.65, vtCov(a * 72.0 + 0.2, 0.0, 0.65, w * 15.0), 1.0 - smoothstep(0.02, 0.06, w));
  k -= vtIn(r, 0.62, 0.82, w) * num * strokes;
  k = max(k, vtIn(r, 0.5, 0.53, w));
  // leading in the centre
  float lead = max(vtCov(a * 6.0, -0.02, 0.02, w * 3.0), vtIn(r, 0.24, 0.27, w)) * step(r, 0.5);
  k = max(k, lead * 0.8);
  for (int i = 0; i < 2; i++) {
    float an = i == 0 ? -1.05 : 1.05, len = i == 0 ? 0.42 : 0.56;
    vec2 d = vec2(sin(an), cos(an));
    float al = dot(c, d), ac = abs(dot(c, vec2(d.y, -d.x)));
    float hw = 0.03 + 0.025 * exp(-vtSq((al - len * 0.7) / 0.1));
    k = max(k, vtIn(ac, -1.0, hw, w) * vtIn(al, -0.12, len, w));
  }
  k = max(k, vtIn(r, -1.0, 0.08, w));
  k = clamp(k, 0.0, 1.0);
  col = mix(vLmColor.rgb, vec3(0.015), k);
  roughnessFactor = 0.35;
  totalEmissiveRadiance = vec3(1.0, 0.72, 0.4) * lmU0.y * (1.0 - k) * (0.8 + 0.3 * (1.0 - r)) * uLmNight * uLmGlow;
} else if (kind == 11) { // clay tiles
  vec2 wq = vec2(s, p.y * 2.0);
  float patchy = lmN(wq * vec2(0.25, 0.4)) * 0.6 + lmN(wq * 1.3) * 0.4;
  col *= mix(vec3(0.84, 0.82, 0.84), vec3(1.1, 1.05, 1.0), smoothstep(0.25, 0.75, patchy));
  col *= 1.0 - 0.15 * smoothstep(0.6, 0.95, lmN(vec2(wq.x * 1.2, wq.y * 0.15)));
  float course = vtCov(p.y / 0.16, 0.0, 0.3, px / 0.16);
  col *= 1.0 - 0.18 * course;
  roughnessFactor = clamp(0.68 + 0.25 * patchy, 0.0, 1.0);
} else if (kind == 12) { // verdigris copper
  float st = lmN(vec2(q.x * 3.0, q.y * 0.6));
  col *= 0.9 + 0.16 * st;
  col = mix(col, col * vec3(0.85, 0.95, 0.92), smoothstep(0.5, 0.9, lmN(vec2(q.x * 6.0, q.y * 0.4))));
  roughnessFactor = 0.5 + 0.25 * st;
  col *= 1.0 - 0.12 * vtCov(q.y / 0.7, 0.0, 0.06, fw.y / 0.7);
  e = VT_PALE * col * exp(-max(p.y - lmU0.z, 0.0) / 2.5);
} else if (kind == 13) { // wrought-iron gate, uv in metres
  float v = vtCov(q.x / 0.16, 0.0, 0.28, fw.x / 0.16);
  float h = vtCov(q.y / 1.1, 0.0, 0.07, fw.y / 1.1);
  float d = vtCov((q.x + q.y) / 0.5, 0.0, 0.08, fw.x / 0.4) * vtCov(q.y / 1.1, 0.1, 0.5, fw.y);
  float iron = max(max(v, h), d);
  col = mix(vec3(0.05, 0.05, 0.05), vLmColor.rgb, iron);
  e = VT_WARM * (col * iron * 0.1 + 0.05 * (1.0 - iron) * (0.4 + 0.6 * smoothstep(0.0, 4.0, p.y)));
} else if (kind == 14) { // rooflight
  float bar = max(vtCov(q.x / 1.4, -0.05, 0.05, fw.x / 1.4), vtCov(q.y / 2.0, -0.03, 0.03, fw.y / 2.0));
  col = mix(col, lmSecond, bar);
  roughnessFactor = mix(roughnessFactor, 0.5, bar); metalnessFactor *= 1.0 - bar;
  totalEmissiveRadiance = VT_WARM * lmU0.y * (1.0 - bar) * uLmNight * uLmGlow;
}
diffuseColor.rgb = col;
normal = normalize(normal + lmTg * bump.x + (mat3(viewMatrix) * vec3(0.0, 1.0, 0.0)) * bump.y);
lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
totalEmissiveRadiance += e * lmU0.y * vLmInfo.y * uLmNight * uLmGlow;
`;

const look = extendUber({
  id: 'victoria-look', pars: PARS, code: CODE, vertexStatic: true,
  vertexPars: 'varying vec3 vVtP; varying vec3 vVtN; flat varying vec2 vVtK;',
  vertex: 'vVtP = transformed; vVtN = normal; vVtK = lmInfo.yz;', uniforms: { uVtRich: rich },
});

const mk = (params: number[], s: SurfaceSpec, keep = 0.15): Surface =>
  surface({ variation: 0.08, grime: 0.04, roughness: 0.8, ...s, params, uber: look, bake: s.bake === false ? false : { keep, ...s.bake } });

const WHITE = 0xd8d7d2, GREY = 0x8b8c8b, BASE = 0x969694;
const render = { scan: 'render' as const, scanStrength: 0.8, scanMacro: 0.4 };
const stone = { scan: 'cast-stone' as const, scanStrength: 0.6, scanMacro: 0.4 };
const glass = (kind: number, gain: number, cw: number, ch: number, share: number, bar: number, floor: number, refl: number, color: number, frame: number) =>
  mk([kind, gain, cw, ch, share, bar, floor, refl], { color, color2: frame, wet: 0, variation: 0, bake: { light: 0.1, density: 0.4 } }, 1);

export const S = {
  white: mk([1, 1], { color: WHITE, ...stone }),
  whiteFar: mk([1, 1], { color: 0xc4c3be, ...stone }),
  grey: mk([1, 0.9], { color: GREY, ...render }),
  base: mk([2, 1, 0.42, 0.38], { color: BASE, ...render }),
  baseTrim: mk([1, 1], { color: BASE, ...stone }),
  plinth: mk([1, 0.8], { color: 0x8a8a88, ...stone }),
  shaft: mk([2, 1, 0.45, 0.32], { color: WHITE, ...render }),
  inner: mk([1, 1], { color: 0xcbc8c1, wet: 0, ...render }),
  soffit: mk([6, 1.2], { color: 0xcfcbc3, wet: 0 }),
  railFar: mk([3, 1], { color: WHITE }),
  baluster: mk([1, 0.6], { color: WHITE, bake: { opacity: 0.5 } }),
  small: mk([1, 0.6], { color: WHITE, bake: { opacity: 0.6 } }),
  smallBase: mk([1, 0.6], { color: BASE, bake: { opacity: 0.6 } }),
  shutter: mk([4, 1], { color: 0xcfcfca, roughness: 0.6 }),
  dentil: mk([5, 1, 0.5], { color: WHITE }),
  recess: mk([7, 0.35], { color: 0x3a3836, roughness: 0.9, bake: { density: 0.5 } }),
  lobby: mk([7, 0.35], { color: 0xb8ad9c, wet: 0, indoor: 0.6, ambient: 0xffe2c0, ambientIntensity: 0.5 }, 0.6),
  lobbyFloor: mk([7, 0.2], { color: 0x8f877c, wet: 0, roughness: 0.4, scan: 'paving', indoor: 0.6, ambient: 0xffe2c0, ambientIntensity: 0.5 }, 0.6),
  win: glass(8, 0.4, 0.36, 0.42, 0.3, 0.025, 0, 0.3, 0x4a5054, 0xcfcfc9),
  winLit: glass(8, 0.4, 0.36, 0.42, 1, 0.025, 0.7, 0.3, 0x4a5054, 0xcfcfc9),
  foyer: glass(9, 0.3, 1.8, 3.2, 1, 0.04, 0.8, 0.55, 0x46525a, 0x2c3034),
  door: glass(9, 0.3, 1.2, 2.6, 1, 0.04, 0.9, 0.4, 0x3a4044, 0x2c3034),
  clock: mk([10, 0.6], { color: 0xb4b8bc, bake: { light: 0, density: 0.3 } }, 1),
  roof: mk([11, 0], { color: 0xa5644a, roughness: 0.75, scan: 'clay-tile', bake: { density: 0.5 } }),
  ridge: mk([11, 0], { color: 0x9a5e47, roughness: 0.75 }),
  copper: mk([12, 0.15, DOME], { color: 0xa6c2ba, roughness: 0.6, metalness: 0.1 }, 0.6),
  gate: mk([13, 1], { color: 0x8c8e90, roughness: 0.5, bake: { light: 0.2 } }, 0.8),
  skylight: mk([14, 0.1], { color: 0x5d7478, color2: 0x9aa0a2, roughness: 0.15, metalness: 0.5, bake: { light: 0, density: 0.4 } }, 1),
  deck: mk([0, 0], { color: 0x8d8b86, roughness: 0.9, scan: 'membrane', bake: { density: 0.4 } }),
  pave: mk([0, 0], { color: 0x9c9890, roughness: 0.75, scan: 'paving', bake: { density: 0.6 } }),
  paveDark: mk([0, 0], { color: 0x6f6c68, roughness: 0.75, scan: 'granite' }),
  metal: mk([0, 0], { color: 0x34373a, roughness: 0.5, metalness: 0.4 }),
  steel: mk([0, 0], { color: 0x9da1a3, roughness: 0.45, metalness: 0.4 }),
  plant: mk([0, 0], { color: 0x9a9c9c, roughness: 0.6, scan: 'metal-painted' }),
  lamp: mk([0, 0], { color: 0xcfc4ae, roughness: 0.3, glow: { mode: 'emit', color: 0xffc27a, intensity: 2.2 }, bake: { light: 0, opacity: 0, emit: { color: 0, intensity: 0 } } }, 1),
  soil: mk([0, 0], { color: 0x4a3d31, roughness: 1, scan: 'concrete' }),
};
export const THIN = [S.baluster, S.small, S.smallBase, S.lamp, S.metal, S.steel, S.ridge];
export const LIT = [S.white, S.whiteFar, S.grey, S.base, S.baseTrim, S.plinth, S.shaft, S.inner, S.soffit, S.railFar, S.shutter, S.dentil, S.recess, S.lobby, S.lobbyFloor, S.copper, S.gate];
