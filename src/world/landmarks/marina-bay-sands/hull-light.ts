// Night lighting of the SkyPark on top of the tower lighting in towers-phys.ts. In photographs from across the bay
// the floodlit belly of each span and of the bow ends sharply at the tower ends, the upper flank is a greyer band
// with lengthwise seams, a fine line marks the rim and a string of warm lamps runs along the deck.
// Values are scene-referred radiance in the units of towers-phys.ts.
import { HULL_FIT_HIDE, HULL_FIT_LIT, HULL_FIT_ON, HULL_FIT_PARS, HULL_FIT_VERTEX } from './hull-light-fit';
import { HULL_BAKE_LIT, HULL_BAKE_PARS } from './hullbake';
import { CORES, DECK, HALF, ORIGIN } from './layout';

type C3 = [number, number, number];
interface Look {
  /** Overall strength, light on the belly between towers, light over the towers, fill on the upper flank. */
  gain: number; span: number; crown: number; fill: number;
  /** Strip over each crown, how high the belly light climbs (m), sharpness of the change at tower ends, relief. */
  band: number; reach: number; crisp: number; ribs: number;
  /** Rim line, pavilion and deck lamp gains, and the share of the tower lighting's own hull shading kept. */
  rim: number; deck: number; lamps: number; keep: number;
  /** Colour of the strip, of the belly light, of the flank and of the rim. */
  hot: C3; body: C3; skin: C3; edge: C3;
}

const LOOKS: Record<string, Look> = {
  calm: { gain: 1, span: 0.36, crown: 0.12, fill: 0.13, band: 0.25, reach: 17.5, crisp: 0.8, ribs: 1.3, rim: 1.1, deck: 1.2, lamps: 1.3, keep: 0.3, hot: [0.65, 0.75, 1], body: [0.48, 0.6, 1], skin: [0.72, 0.72, 1], edge: [0.8, 0.85, 1] },
  crisp: { gain: 1, span: 0.5, crown: 0.08, fill: 0.12, band: 0.35, reach: 18, crisp: 0.95, ribs: 1.1, rim: 1.3, deck: 1.4, lamps: 1.5, keep: 0.1, hot: [0.5, 0.68, 1], body: [0.22, 0.45, 1], skin: [0.6, 0.62, 1], edge: [0.75, 0.8, 1] },
};

/** `?hulllight=off` restores the hull lighting of towers-phys.ts alone; `crisp` is the alternate. */
const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
const pick = q?.get('hulllight') ?? 'calm';
export const HULL_LIGHT_ON = pick !== 'off' && q?.get('towersphys') !== 'off';
const L = LOOKS[pick] ?? LOOKS.calm;
export const HULL_LIGHT_LAMPS = HULL_LIGHT_ON ? L.lamps : 0;
export const HULL_LIGHT_CARDS = HULL_LIGHT_ON && HULL_FIT_ON;

const f = (n: number) => n.toFixed(3);
const k = (n: keyof Look) => { const v = L[n]; return typeof v === 'number' ? f(v) : `vec3(${v.map(f).join(', ')})`; };

/** Shared by the facade shader and the photographic deck skin. */
export const HULL_LIGHT_PARS = !HULL_LIGHT_ON ? '' : /* glsl */`
const float HL_GAIN = ${k('gain')}, HL_SPAN = ${k('span')}, HL_CROWN = ${k('crown')}, HL_FILL = ${k('fill')};
const float HL_BAND = ${k('band')}, HL_REACH = ${k('reach')}, HL_CRISP = ${k('crisp')}, HL_RIBS = ${k('ribs')};
const float HL_RIM = ${k('rim')}, HL_DECK = ${k('deck')}, HL_LAMPS = ${k('lamps')}, HL_KEEP = ${k('keep')};
const vec3 HL_HOT = ${k('hot')}, HL_BODY = ${k('body')}, HL_EDGE = ${k('edge')}, HL_SKIN = ${k('skin')};
const vec3 HL_WARM = vec3(1.0, 0.52, 0.2), HL_CREAM = vec3(1.0, 0.74, 0.46);
float hlBell(float x) { return exp(-x * x); }
float hlL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 hlLamp(vec3 c, float v) { return c * (v / hlL(c)); }
// Box-filtered coverage of [c - h, c + h] in each cell.
float hlCov(float x, float c, float h, float w) {
  w = max(w, 1e-3);
  vec2 s = vec2(x - c + h) + vec2(-0.5, 0.5) * w;
  vec2 i = floor(s) * 2.0 * h + min(fract(s), 2.0 * h);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float hlBox(float x, float a, float b, float w) { w = max(w, 1e-3); return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0); }
// (along the arc, outward across it, height) in landmark metres.
vec3 hlArc(vec3 p) {
  vec2 q = p.xz - vec2(369.7, -288.9);
  return vec3((0.729548 - atan(q.y, q.x)) * 538.0, length(q) - 538.0, p.y - ${f(ORIGIN[1])});
}
// Normal in the same frame.
vec3 hlN(vec3 p, vec3 n) { vec2 o = normalize(p.xz - vec2(369.7, -288.9)); return vec3(dot(n.xz, vec2(o.y, -o.x)), dot(n.xz, o), n.y); }
vec3 hlShow(vec3 c) { return mix(c, hlLamp(max(uLmShow.rgb, 0.02), hlL(c)), uLmShow.a); }

// Glazed pavilion: warm rooms under bright ceilings, split by mullions. x along the wall, y above the deck.
vec3 hlCafe(float x, float y, float px) {
  float g = x / 6.0, id = floor(g), r = lmH(vec2(id, 5.0));
  float lvl = 0.45 + 0.9 * r;
  float ceil = 0.5 + 1.0 * smoothstep(0.6, 3.4, y);
  float spots = mix(0.6 + 1.1 * hlBell((fract(x / 2.0) - 0.5) * 4.0) * exp(-max(3.5 - y, 0.0) / 1.6), 0.9, smoothstep(0.5, 1.5, px));
  float people = 1.0 - 0.6 * (1.0 - smoothstep(1.0, 1.5, y)) * step(0.55, lmN(vec2(x * 1.3, 4.0)));
  float frame = hlCov(g, 0.5, 0.45, px / 6.0) * (1.0 - 0.7 * hlCov(x / 2.0, 0.0, 0.05, px / 2.0));
  float v = 0.6 * lvl * ceil * spots * people * frame * hlBox(y, 0.5, 3.7, px) * HL_DECK;
  return hlLamp(mix(HL_WARM, HL_CREAM, smoothstep(0.3, 1.2, v)), v + 0.008);
}

// Cladding on the deck: lift cores stay dim with a low wash, pavilion eaves catch warm light from below.
vec3 hlDeckClad(vec3 A, vec3 N, float px) {
  float y = A.z - ${f(DECK)};
  float core = min(abs(A.x - ${f(CORES[0].s)}), abs(A.x - ${f(CORES[1].s)}));
  if (core < 11.5 && A.y < -4.0) {
    float x = abs(N.x) > 0.7 ? A.y : A.x;
    float sc = 0.5 + 0.8 * hlBell((fract(x / 5.0) - 0.5) * 3.0);
    float joints = 1.0 - 0.3 * max(hlCov(x / 2.5, 0.0, 0.02, px / 2.5), hlCov(y / 1.6, 0.0, 0.03, px / 1.6));
    float side = 0.6 + 0.5 * clamp(0.5 - N.y * 0.5 - N.x * 0.3, 0.0, 1.0);
    float v = (0.05 + 0.1 * exp(-max(y - 3.6, 0.0) / 3.0) * sc) * joints * side;
    return hlShow(hlLamp(HL_SKIN, v + 0.06 * hlBox(y, 9.6, 10.2, px))) + hlLamp(HL_WARM, 0.12 * (1.0 - smoothstep(3.6, 4.2, y)) * HL_DECK);
  }
  return hlLamp(HL_WARM, (0.1 + 0.12 * step(N.z, -0.5)) * HL_DECK);
}

// One deck lamp: q runs -1..1 across its diamond.
vec3 hlBulb(vec2 q) {
  return hlLamp(max(vLmColor.rgb, 0.02), vLmColor.a * (2.0 - 1.0 * (abs(q.x) + abs(q.y))) * HL_LAMPS);
}
`;

/**
 * Deck lamps (hull-light-lamps.ts) ride in the existing materials. Each is a collapsed diamond that opens toward
 * the camera after dusk, marked by lmInfo.z = -100. lmUv = corner, lmInfo.y = radius in metres.
 */
export const HULL_LIGHT_VERTEX = !HULL_LIGHT_ON ? {} : {
  vertexStatic: true,
  vertex: /* glsl */`${HULL_FIT_ON ? HULL_FIT_VERTEX + ' else ' : HULL_FIT_HIDE + ' else '}
if (lmInfo.z < -99.0) {
  vec3 c = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vec3 toEye = cameraPosition - c;
  float d = max(length(toEye), 1.0);
  toEye /= d;
  float facing = smoothstep(-0.6, 0.0, dot(normalize(mat3(modelMatrix) * normal), toEye));
  float k = smoothstep(0.4, 0.9, uLmNight) * smoothstep(120.0, 260.0, d) * (1.0 - smoothstep(2400.0, 3000.0, d)) * facing;
  float r = max(lmInfo.y, d * 2.0 / projectionMatrix[1][1] * 0.0019) * k;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 w = c + toEye * min(1.0 + d * 0.004, d * 0.2) * step(0.01, k) + (right * lmUv.x * 1.3 + up * lmUv.y) * r;
  transformed = (inverse(modelMatrix) * vec4(w, 1.0)).xyz;
}`,
};

/** Extra for the facade shader; needs TP_ALL and HULL_LIGHT_PARS. */
export const HULL_LIGHT_TOWER_PARS = !HULL_LIGHT_ON ? '' : /* glsl */`${HULL_BAKE_PARS}${HULL_FIT_ON ? HULL_FIT_PARS : ''}bool hlOwns(int kind, float sub, float h) {
  return vLmInfo.z < -99.0 || kind == 3 || (kind == 22 && h > 188.0) || (kind == 21 && sub > 0.5 && h > 190.0);
}

vec3 hlHull(vec3 A, vec3 N, vec2 uv, vec2 w, vec4 t0, vec4 t1, vec3 wn) {
  bool skin = uv.x < 390.0 && A.x < 340.5;
  // Metres from the keel toward the rim, 0..25.
  float around = skin ? abs(uv.y - 25.0) : clamp(25.0 - (${f(DECK - 0.2)} - A.z) * 1.6, 8.0, 25.0);
  w = skin ? clamp(w, 0.02, 8.0) : vec2(max(min(w.x, w.y), 0.05));
  vec3 base = tpShade(3, uv, t0, t1, wn) * TP_GAIN;
  int ti = tpTower(A.x);
  float t = A.x - tpPick(TP_TS, ti) - (A.y > 0.0 ? tpPick(TP_SH, ti) : 0.0);
  float out_ = abs(t) - ${f(HALF - 2)};
  float gap = max(out_, 0.0);
  bool bow = ti == 2 && t > 0.0;
  float soft = mix(14.0, 1.0, HL_CRISP) + w.x;
  float open = smoothstep(-soft, soft, out_);

  // Fine lozenge panels on the belly, lengthwise strakes on the flank.
  vec2 g = vec2(A.x / 3.2, around / 1.8);
  vec2 dg = vec2(g.x + g.y, g.x - g.y);
  float pw = max(w.x / 3.2, w.y / 1.8) * 1.2, pres = 1.0 - smoothstep(0.3, 1.0, pw);
  float loz = (lmH(floor(dg) * 1.7 + 3.0) - 0.5) * 0.3 - 0.4 * max(hlCov(dg.x, 0.0, 0.04, pw), hlCov(dg.y, 0.0, 0.04, pw)) + 0.06;
  float sp = 2.6, sx = around / sp, sw = w.y / sp;
  float sres = 1.0 - smoothstep(0.4, 1.0, sw);
  float strake = (fract(sx) - 0.5) * -0.3 + (lmH(vec2(floor(sx), floor(A.x / 14.0 + floor(sx) * 0.37))) - 0.5) * 0.14 - 0.4 * hlCov(sx, 0.0, 0.06, sw) + 0.05;
  float climb = 1.0 - smoothstep(HL_REACH - 5.0, HL_REACH + 2.0 + w.y, around);
  float relief = 1.0 + mix(strake * sres, loz * pres, climb * open) * HL_RIBS;
  relief *= 0.95 + 0.1 * lmN(vec2(A.x / 12.0, around / 5.0));

  float along = bow ? 0.75 + 0.4 * exp(-gap / 35.0) : 0.85 + 0.3 * exp(-gap / 12.0);
  float face = 0.75 + 0.35 * clamp(-N.z, 0.0, 1.0);
  float belly = mix(HL_CROWN, HL_SPAN * along, open) * climb * face;
  // Grazing light from the fittings over each crown.
  float strip = hlBox(abs(t), -1.0, ${f(HALF - 4)}, 1.5 + w.x) * smoothstep(8.0, 11.0, around) * exp(-max(around - 12.5, 0.0) / 2.5);
  float fill = HL_FILL * (0.75 + 0.4 * clamp(0.4 - N.z, 0.0, 1.0));
  float reveal = mix(0.5, 1.0, smoothstep(0.3, 1.8, 25.0 - around));
  vec3 c = (hlLamp(HL_BODY, belly) + hlLamp(HL_HOT, HL_BAND * strip) + hlLamp(HL_SKIN, fill)) * relief * reveal * HL_GAIN;
  return hlShow(mix(c, base, HL_KEEP));
}

vec3 hlShade(int kind, vec4 t0, vec4 t1, vec3 wn) {
  vec2 uv = vLmUv;
  if (vLmInfo.z < -99.0) return hlBulb(uv);
  vec3 A = hlArc(vLmWorld), N = hlN(vLmWorld, wn);
  float px = max(min(tpFw.x, tpFw.y), 0.02);
  if (kind == 3) return hlHull(A, N, uv, tpFw, t0, t1, wn);
  if (kind == 21) return hlCafe(uv.x + A.x * 0.37, A.z - ${f(DECK)}, px);
  if (A.z < ${f(DECK + 0.7)}) {
    if (uv.y < 1.0 && abs(N.z) < 0.5 && (abs(A.y) > 15.0 || A.x > 300.0 || A.x < 8.0)) {
      // Crisp line along the rim.
      float v = clamp((uv.y - 0.1) / 0.8, 0.0, 1.0);
      return hlShow(hlLamp(HL_EDGE, 0.3 * (0.5 + 0.5 * smoothstep(0.1, 0.7, v)) * HL_RIM));
    }
    return hlLamp(HL_WARM, 0.05);
  }
  return hlDeckClad(A, N, px);
}
`;

/** Runs after TP_MINE. */
export const HULL_LIGHT_MINE = !HULL_LIGHT_ON ? '' : /* glsl */`
${HULL_FIT_ON ? HULL_FIT_LIT : HULL_BAKE_LIT}  bool hlMine = !hbMine && uTp[0].x > 0.5 && bayOn() > 0.0 && hlOwns(bayKind, bayA.z, vLmWorld.y - ${f(ORIGIN[1])});
  if (hbMine || hlMine) {
    if (hlMine) totalEmissiveRadiance = mix(baySum(), hlShade(bayKind, t0, t1, lmWorldN) / bayExp(), bayOn());
    reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
    reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  } else`;

/** Photographic deck skin: 4 glazing, 5 cladding, 8 timber screen. */
export const HULL_LIGHT_SKIN_PARS = !HULL_LIGHT_ON ? '' : /* glsl */`${HULL_LIGHT_PARS}
vec4 hlSkin = vec4(0.0);
float hlExp() {
#ifdef SR_LIT
  if (srBound) return max(srExposure, 0.5);
#endif
  return 1.8;
}
`;
export const HULL_LIGHT_SKIN_CODE = !HULL_LIGHT_ON ? '' : /* glsl */`
if (vLmInfo.z < -99.0) hlSkin = vec4(hlBulb(uv), min(uLmGlow, 1.0));
else if ((mode == 4 || mode == 5 || mode == 8) && h > -0.5 && h < 10.5) {
  float w = smoothstep(0.3, 0.9, uLmNight) * min(uLmGlow, 1.0);
  if (w > 0.0) {
    vec3 A = hlArc(vLmWorld), M = hlN(vLmWorld, N);
    float px = max(max(length(ax), length(ay)), 0.02);
    float x = abs(M.x) > 0.7 ? A.y + 50.0 : A.x;
    vec3 c;
    if (mode == 4) c = hlCafe(x, h, px) * clamp(0.6 + hlL(emit / max(night, 0.01)) * 2.0, 0.6, 1.4);
    else if (mode == 8) c = hlCafe(x, h, px) * (0.55 + 0.45 * hlCov(x / 0.9, 0.5, 0.3, px / 0.9));
    else c = hlDeckClad(A, M, px) * clamp(hlL(col) * 2.0, 0.7, 1.3);
    hlSkin = vec4(c, w);
  }
}
`;
export const HULL_LIGHT_SKIN_LIT = !HULL_LIGHT_ON ? '' : /* glsl */`
if (hlSkin.w > 0.0) {
  vec3 src = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
  totalEmissiveRadiance = mix(src, hlSkin.rgb / hlExp(), hlSkin.w);
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
}
`;
