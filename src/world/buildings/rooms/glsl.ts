// Shader side of pinned rooms. Spliced into the shared building shader.
import { scanCode } from '../core/scans';
import { ROOMS, TRADES } from './catalog';
import type { RoomId } from './catalog';
import { BAY_TAG, daylightOf, FIT_SCANS, FIT_TAG, GRADED_TAG, LIT_PROFILES, ROOM_LEVEL, roomReach } from './pin';
import { LAYER_SLOTS, TONES } from './tones';

const f = (v: number) => v.toFixed(3);
const N = ROOMS.length;
const layer = (id: RoomId) => ROOMS.findIndex((r) => r.id === id);
const table = ROOMS.map((r) => `vec4(${f(r.width / r.height)}, ${f(r.depth / r.height)}, ${f(r.warm)}, ${f(r.id.startsWith('dark-') ? 0.8 : ROOM_LEVEL[r.id] ?? 1)})`).join(',');

/** Rooms close enough in finish to continue one another across a wide front. Others continue themselves. */
const KIN: Partial<Record<RoomId, RoomId>> = { 'lobby-gates': 'lobby-concierge', 'lobby-concierge': 'lobby-gates' };
const kin = ROOMS.map((r, i) => (KIN[r.id] ? layer(KIN[r.id]!) : i)).join(',');
const BOARDS = /cafe|trattoria|diner|sushi|korean|bar$|pub|lounge|boutique|fashion|tailor|bookshop|home|homeware|craft|studio|noodle/;
const lay = ROOMS.map((r) => { const t = TONES[r.id]; return `vec4(${f(t[1])}, ${f(t[2])}, ${f(t[3])}, ${BOARDS.test(r.id) ? '1.0' : '0.0'})`; }).join(',');
const daylit = ROOMS.map((r) => `vec3(${[...daylightOf(r.id), Math.min(99, roomReach(r.id))].map(f).join(', ')})`).join(',');
const skies = ROOMS.map((r) => `ivec3(${TONES[r.id].slice(4).join(',')})`).join(',');
const MASKS = N + Math.ceil(LAYER_SLOTS / 6), SIDES = MASKS + Math.ceil(LAYER_SLOTS / 6), SKIES = SIDES + Math.ceil(LAYER_SLOTS / 4);

/** Pools that unpinned shop and food glazing draws from. */
const pool = (keys: string[]) => [...new Set(keys.flatMap((k) => TRADES[k]))].map(layer);
const SHOPS = pool(['retail', 'clothes', 'convenience', 'pharmacy', 'electronics', 'optician', 'jewelry', 'salon', 'florist', 'bank']);
const FOOD = pool(['restaurant', 'cafe', 'kopitiam', 'bakery', 'bar', 'fast-food', 'drinks']);

/** Grading of pinned rooms, fitted to the interiors in street photographs. */
export const ROOM_GRADE = {
  day: 0.02, night: 0.34,
  /** contrast exponent by day and by night, saturation by night, roll-off of highlights, lift of highlights */
  contrastDay: 1.3, contrast: 1.18, satNight: 1.1, shoulder: 0.4, glow: 0.9,
  warmNight: 0.5,
  /** level of modelled fittings and of the lining of modelled bays against the room behind them */
  fit: 4.0, lining: 1.35,
  /** daytime lift of rooms that trade with their lights on, and the strength of amber glow in warm lobbies */
  litDay: 6.5, amber: 1.0,
  sat: 1.05, warmDay: 0.0, closedDay: 0.6, closedNight: 0.2, spread: 0.15,
};
const G = Object.fromEntries(Object.entries(ROOM_GRADE).map(([k, v]) => [k, v.toFixed(4)])) as Record<keyof typeof ROOM_GRADE, string>;

/**
 * Exposure of rooms graded for one building. `day` stays at the level their own scales were fitted to;
 * `night` follows the refitted level of the library.
 */
const GRADED = { day: '0.0110', night: G.night };

/**
 * Exposure of the furnished bays a kit models in front of a pinned room. `scale` brings their vertex colour to room colour;
 * `day` and `night` are absolute and `lift` scales their share of the daytime lift. `backDay` and `back` set the level of the room behind them against an ordinary pinned room.
 */
export const BAY_GRADE = { scale: 3.2, day: 0.02, night: 0.85, backDay: 0.6, back: 1.1, sat: 1.1, roll: 0.9, lift: 1.8 };
const BG = Object.fromEntries(Object.entries(BAY_GRADE).map(([k, v]) => [k, v.toFixed(4)])) as Record<keyof typeof BAY_GRADE, string>;

export const ROOMS_PARS = /* glsl */ `
#ifndef B_FAR
const vec4 B_PIN[${N}] = vec4[${N}](${table});
const int B_KIN[${N}] = int[${N}](${kin});
const vec4 B_LAY[${N}] = vec4[${N}](${lay});
const vec3 B_LIT[${N}] = vec3[${N}](${daylit});
const ivec3 B_SKY[${N}] = ivec3[${N}](${skies});
const int B_PLATES = ${N}, B_MASKS = ${MASKS}, B_SIDES = ${SIDES}, B_SKIES = ${SKIES};
const int B_SHOPS[${SHOPS.length}] = int[${SHOPS.length}](${SHOPS.join(',')});
const int B_FOOD[${FOOD.length}] = int[${FOOD.length}](${FOOD.join(',')});
bool bPinsOn() { return bScanOn.y > 1.5; }
bool bDeepOn() { return bScanOn.y > 2.5; }
const int B_FITSCAN[${FIT_SCANS.length}] = int[${FIT_SCANS.length}](${FIT_SCANS.map(scanCode).join(',')});

#if defined(B_DAY)
float bPinNight() { return 0.0; }
#elif defined(B_NIGHT)
float bPinNight() { return 1.0; }
#else
float bPinNight() { return smoothstep(0.1, 0.5, bEnv.x); }
#endif

// Texel of tile j in the sheets that start at layer first, grid tiles to a sheet. uv runs bottom up.
vec3 bTile(int first, ivec2 grid, int j, vec2 uv, float lod) {
  float n = float(textureSize(bRooms, 0).x);
  vec2 t = floor(n / vec2(grid));
  int per = grid.x * grid.y, k = j % per;
  vec2 o = vec2(float(k % grid.x), float(k / grid.x)) * t;
  vec2 e = min(vec2(1.0) / t * exp2(lod), vec2(0.25));
  uv = clamp(uv, e, 1.0 - e);
  vec2 q = (o + vec2(uv.x, 1.0 - uv.y) * t) / n;
  return textureLod(bRooms, vec3(q.x, 1.0 - q.y, float(first + j / per)), lod).rgb;
}
// Masks share the sRGB array with the colour layers.
vec3 bData(vec3 c) { c = max(c, vec3(0.0)); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
const float B_BAND = 0.7;
vec2 bBand(vec2 iuv) { return vec2(iuv.x, iuv.y / B_BAND); }
// (near furniture, far furniture, both with a margin) at a point of a room's image
vec3 bCover(int slot, vec2 iuv, float lod) {
  if (iuv.y > B_BAND || iuv.y < 0.0) return vec3(0.0);
  return bData(bTile(B_MASKS, ivec2(2, 3), slot, bBand(iuv), lod));
}
float bSky(int k, vec2 uv) {
  if (k < 0) return 0.0;
  vec3 c = bData(bTile(B_SKIES, ivec2(3, 3), k / 3, uv, 0.5));
  int ch = k % 3;
  return ch == 0 ? c.x : ch == 1 ? c.y : c.z;
}

// Daylight windows go dark after dusk, keeping a faint reflection of the room.
vec3 bPinDusk(vec3 c, float sky, float nk) {
  return mix(c, vec3(bLum(c)) * vec3(0.035, 0.04, 0.05) + vec3(0.003), smoothstep(0.15, 0.6, sky) * nk);
}

// A wide front is one box filled by n spans, each cut from the inside of a room. The outer spans keep their side walls.
const float B_INNER = 0.6;
// Image position of the point h (x in spans, y 0..1) at depth z, seen in span i.
// In halls much taller than the room, furnishings keep their size and the wall above them grows.
float bRise = 1.0;
float bRiseY(float y) { float m = y * bRise; return m < 0.6 ? m : 0.6 + (m - 0.6) * 0.4 / (bRise - 0.6); }
vec2 bSpanUv(vec2 h, float z, float i, float n, bool shift) {
  float x = h.x;
  h.y = bRiseY(h.y);
  if (n > 1.0) {
    float l = h.x - i;
    float c = 0.5 + (shift && i > 0.5 && i < n - 1.5 ? (mod(i, 2.0) > 0.5 ? 0.1 : -0.1) : 0.0);
    x = (i < 0.5 && l < 0.5) || (i > n - 1.5 && l > 0.5) ? l : c + (l - 0.5) * B_INNER;
  }
  return 0.5 + (vec2(x, h.y) - 0.5) / (1.0 + bScanOn.z * z);
}
int bSpanL(int L, float i) { return mod(i, 2.0) > 0.5 ? B_KIN[L] : L; }

vec3 bPinTap(int L, vec2 iuv, vec2 gx, vec2 gy, float sharp) {
  vec3 c = textureGrad(bRooms, vec3(iuv, float(L)), gx, gy).rgb;
  // keep magnified rooms crisp
  if (sharp > 0.0) {
    vec3 soft = textureLod(bRooms, vec3(iuv, float(L)), 1.5).rgb;
    c = clamp(c + (c - soft) * 0.45 * sharp, c * 0.7, c * 1.4 + 0.01);
  }
  return c;
}
vec3 bPinNightSky(int L, vec3 c, vec2 iuv, float nk) {
  return nk > 0.0 && bDeepOn() && B_SKY[L].x >= 0 ? bPinDusk(c, bSky(B_SKY[L].x, iuv), nk) : c;
}

// One pre-rendered room behind a W x H opening. Returns linear colour around 1.
// deepK 0..1 separates its furniture and side walls into layers of their own.
vec3 bPinImg(int L, vec2 q, vec2 S, vec3 d, bool flip, float px, float deepK, bool staged) {
  vec4 R = B_PIN[L];
  float tall = min(min(S.y, max(6.5, S.y * 0.6)), max(B_LIT[L].z, S.y * 0.5));
  bRise = S.y / tall;
  // Fit: crop the sides of narrow fronts; fronts well over twice the room's width continue it.
  float want = tall * R.x, n = S.x > want * 2.4 ? max(2.0, floor(S.x / want * 1.15 + 0.5)) : 1.0;
  float cw = S.x / n, k = clamp(cw / want, 0.5, 2.4);
  vec2 crop = n > 1.0 ? vec2(1.0, min(1.0, pow(B_INNER / k, 0.55))) : vec2(min(1.0, pow(k, 0.8)), min(1.0, pow(1.0 / k, 0.55)));
  // behind a modelled bay the room's walls carry on from the bay's
  if (staged && n < 1.5) crop = mix(crop, vec2(1.0), 0.6);
  vec2 u = clamp(q / S, 0.0, 1.0);
  u = vec2(0.5 + (u.x - 0.5) * crop.x, u.y * crop.y);
  if (flip) { u.x = 1.0 - u.x; d.x = -d.x; }

  bool layered = deepK > 0.0 && bDeepOn() && B_LAY[L].x >= 0.0;
  float lk = layered ? deepK : 0.0;
  // Oblique views: cap how far rays travel across the room, so the furnished depth stays in view.
  // Layered rooms hold their shape and keep more of that travel.
  vec2 sl = d.xy / max(d.z, 0.06);
  float ax = abs(sl.x), sg = sl.x < 0.0 ? -1.0 : 1.0;
  float obl = smoothstep(0.5, 3.0, ax);
  vec3 B = vec3(cw / crop.x, S.y / crop.y, 0.0);
  B.z = B.y / bRise * R.y * (0.8 - mix(0.45, 0.35, lk) * obl);
  vec2 tr = sl * B.z / B.xy;
  tr /= 1.0 + mix(vec2(1.8), vec2(1.5, 1.6), lk) * abs(tr);
  float z = staged ? 1.0 : 1.0 - mix(0.35, 0.25, lk) * obl;
  if (n < 1.5) u.x = 0.5 - sg * 0.4 * (1.0 - z) + (u.x - 0.5) * z;
  // box space: x in spans 0..n, y and depth 0..1
  vec2 p = vec2(clamp(u.x, 0.002, 0.998) * n, clamp(u.y, 0.002, 0.998));
  vec2 st = step(0.0, tr);
  vec2 tb = (st * vec2(n, 1.0) - p) / ((st * 2.0 - 1.0) * max(abs(tr), vec2(1e-4)));
  float t = max(min(min(tb.x, tb.y), 1.0), 0.0);
  bool shift = B_KIN[L] == L;

  vec2 h = clamp(p + tr * t, vec2(0.0), vec2(n, 1.0));
  float g = px / B.x * (staged ? 0.7 : 0.75) * z;
  vec2 gx = vec2(g * min(1.0 + ax * 0.6, 3.0), 0.0), gy = vec2(0.0, g);
  float sharp = (1.0 - smoothstep(0.0015, 0.004, g)) * (1.0 - (staged ? 0.7 : 1.0) * obl), nk = bPinNight();
  float i = clamp(floor(h.x), 0.0, n - 1.0);
  int Lh = bSpanL(L, i);
  vec2 iuv = bSpanUv(h, t, i, n, shift);
  vec3 c = bPinTap(Lh, iuv, gx, gy, sharp);
  float lod = clamp(log2(max(g * float(textureSize(bRooms, 0).x) * 0.5, 1.0)), 0.0, 3.0);
  if (layered) {
    int slot = int(B_LAY[Lh].x);
    if (B_LAY[Lh].y > 0.0) {
      float cov = clamp(bCover(slot, iuv, lod).z * 2.5, 0.0, 1.0) * lk;
      if (cov > 0.0) c = mix(c, bTile(B_PLATES, ivec2(2, 3), slot, bBand(iuv), lod), cov);
    }
    c = bPinNightSky(Lh, c, iuv, nk);
    // side walls seen at an angle take their own square-on render
    float sw = tb.x < min(tb.y, 1.0) ? smoothstep(0.25, 0.8, ax) * lk : 0.0;
    // close up the small side-wall renders go soft, so the front view shows through them
    if (staged) sw *= mix(0.45, 0.85, smoothstep(0.0015, 0.006, g));
    if (sw > 0.0) {
      int side = tr.x > 0.0 ? 1 : 0;
      vec2 w = vec2(t, bRiseY(h.y));
      vec3 sc = bTile(B_SIDES, ivec2(2, 4), int(B_LAY[L].x) * 2 + side, w, lod);
      if (nk > 0.0) sc = bPinDusk(sc, bSky(side == 0 ? B_SKY[L].y : B_SKY[L].z, w), nk);
      c = mix(c, sc, sw);
    }
  } else c = bPinNightSky(Lh, c, iuv, nk);
  if (n > 1.0) {
    // a pier of the room's own finish stands at each join between spans
    float j = floor(h.x + 0.5), e = (h.x - j) * cw;
    if (j > 0.5 && j < n - 0.5 && abs(e) < 0.9) {
      // floor and ceiling run through with a soft join; the wall between gets the pier
      float up = smoothstep(0.0, 0.08, min(h.y, 1.0 - h.y));
      if (up < 1.0 && abs(e) < 0.6) {
        float o = h.x < j ? j : j - 1.0;
        c = mix(c, bPinTap(bSpanL(L, o), bSpanUv(h, t, o, n, shift), gx, gy, 0.0), 0.5 * (1.0 - abs(e) / 0.6) * (1.0 - up));
      }
      vec3 tone = textureLod(bRooms, vec3(0.5, 0.62, float(L)), 6.0).rgb;
      float w = max(px, 0.01), pier = (1.0 - smoothstep(0.25 - w, 0.25 + w, abs(e))) * up;
      c *= mix(1.0, mix(0.55, 1.0, smoothstep(0.25, 0.9, abs(e))), up);
      c = mix(c, tone * mix(1.15, 0.7, smoothstep(-0.2, 0.22, e)), pier);
    }
  }
  if (layered) {
    // furniture stands on upright cards at its own depth, far card first
    vec2 gc = vec2(g, 0.0);
    // Count up: a loop counting down here made every pixel of the building shader several times dearer on Metal.
    for (int card = 0; card < 2; card++) {
      int s = 1 - card;
      float ic = clamp(floor(p.x + tr.x * B_LAY[L].y), 0.0, n - 1.0);
      int Lc = bSpanL(L, ic);
      float zc = s == 1 ? B_LAY[Lc].z : B_LAY[Lc].y;
      if (zc <= 0.0 || tb.x < zc) continue;
      vec2 hc = p + tr * zc;
      ic = clamp(floor(hc.x), 0.0, n - 1.0);
      vec2 cuv = bSpanUv(hc, zc, ic, n, shift);
      vec3 m = bCover(int(B_LAY[Lc].x), cuv, lod);
      float a = smoothstep(0.3, 0.7, s == 1 ? m.y : m.x) * lk;
      if (a > 0.0) c = mix(c, bPinTap(Lc, cuv, gc, gc.yx, sharp), a);
    }
  }
  bRise = 1.0;
  c = max(c / 0.3, vec3(0.0));
  c = max(mix(vec3(bLum(c)), c, mix(${G.sat}, ${G.satNight}, nk)), vec3(0.0));
  return c * R.w;
}

// The room's own surfaces carried onto the modelled bay in front of it. face: 3 left wall, 4 right wall, 5 floor, 6 ceiling.
// q runs across the wall or floor and outward from the image in shares of the room's depth.
vec3 bPinLining(int L, int face, vec2 q, vec2 S, bool flip, float px) {
  vec4 R = B_PIN[L];
  float z = 1.0 - abs(1.0 - mod(q.y, 2.0)), g = px / 5.0;
  float lod = clamp(log2(max(g * float(textureSize(bRooms, 0).x) * 0.5, 1.0)), 0.0, 3.0), nk = bPinNight();
  int slot = bDeepOn() ? int(B_LAY[L].x) : -1;
  vec3 c;
  if (face < 5) {
    int side = (face == 4) != flip ? 1 : 0;
    bRise = S.y / min(min(S.y, max(6.5, S.y * 0.6)), max(B_LIT[L].z, S.y * 0.5));
    vec2 w = vec2(z, bRiseY(clamp(q.x, 0.0, 1.0)));
    bRise = 1.0;
    if (slot >= 0) {
      c = bTile(B_SIDES, ivec2(2, 4), slot * 2 + side, w, lod);
      if (nk > 0.0) c = bPinDusk(c, bSky(side == 0 ? B_SKY[L].y : B_SKY[L].z, w), nk);
    } else {
      vec2 iuv = 0.5 + (vec2(float(side), w.y) - 0.5) / (1.0 + bScanOn.z * z);
      c = bPinNightSky(L, textureLod(bRooms, vec3(iuv, float(L)), lod + 1.0).rgb, iuv, nk);
    }
  } else {
    // the tone of the room's floor or ceiling, laid in tiles or boards
    bool fl = face == 5;
    vec2 iuv = vec2(0.5, fl ? 0.07 : 0.93);
    c = 0.5 * (textureLod(bRooms, vec3(iuv - vec2(0.15, 0.0), float(L)), 6.0).rgb + textureLod(bRooms, vec3(iuv + vec2(0.15, 0.0), float(L)), 6.0).rgb);
    vec2 m = vec2(q.x * S.x, q.y * S.y * R.y);
    bool boards = fl && B_LAY[L].w > 0.5;
    vec2 cell = boards ? vec2(0.16, 1.4) : vec2(fl ? 0.6 : 1.2);
    vec2 tq = m / cell; if (boards) tq.y += bH1(floor(tq.x)) * 3.0;
    vec2 id = floor(tq), e = (0.5 - abs(fract(tq) - 0.5)) * cell;
    float res = 1.0 - smoothstep(0.01, 0.05, px);
    float joint = (1.0 - smoothstep(0.004, 0.008 + px, min(e.x, e.y))) * res;
    float grain = bNzLod(m / (boards ? vec2(0.6, 5.0) : vec2(2.5)), 1.0).r - 0.5;
    c *= 1.0 + (fl ? 1.0 : 0.4) * ((bH(id + float(L)) - 0.5) * 0.22 * res + grain * 0.35 - joint * 0.4);
  }
  c = max(c / 0.3, vec3(0.0));
  return max(mix(vec3(bLum(c)), c, mix(${G.sat}, ${G.satNight}, nk)), vec3(0.0)) * R.w;
}

// Gentler than bLightCol: interiors in street photos sit close to neutral.
vec3 bPinLight(float w, float amt) {
  vec3 c = w < 0.5 ? mix(vec3(0.88, 0.98, 1.12), vec3(1.03, 1.0, 0.97), w * 2.0) : mix(vec3(1.03, 1.0, 0.97), vec3(1.27, 0.96, 0.7), w * 2.0 - 1.0);
  return mix(vec3(1.0), c, amt);
}

// Light a trading room keeps on by day. lit = (share of the full lift, share of amber glow).
// Applied to output light, so rooms and the fittings in front of them lift alike.
vec3 bPinLit(vec3 c, vec2 lit, float k) {
  k *= 1.0 - bPinNight();
  if (k <= 0.0) return c;
  vec3 o = c * (1.0 + ${G.litDay} * lit.x * k);
  // amber glow recolours the light and keeps a little of the surfaces' own hue
  vec3 amber = mix(o, vec3(bLum(o)), 0.9) * vec3(2.1, 0.86, 0.14);
  return mix(o, amber, clamp(lit.y * ${G.amber} * k, 0.0, 1.0));
}
vec2 bLitProfile(int i) { return ${'i == 1 ? vec2(' + LIT_PROFILES[1].map(f).join(', ') + ') : i == 2 ? vec2(' + LIT_PROFILES[2].map(f).join(', ') + ') : i == 3 ? vec2(' + LIT_PROFILES[3].map(f).join(', ') + ') : vec2(0.0)'}; }

// Response shared by rooms and the fittings modelled in front of them.
vec3 bPinOut(vec3 c, float nk, float gain, float on, float emitK, vec2 lit) {
  // at night contrast opens up and highlights may clip, as in photographs
  // lit rooms keep gentler contrast by day, so furniture stays readable
  c = pow(max(c, vec3(1e-4)), vec3(mix(mix(${G.contrastDay}, 1.05, min(lit.x, 1.0) * on), ${G.contrast}, nk)));
  float pe = mix(${G.day}, ${G.night}, nk) * bEnv.z * clamp(0.7 + 0.4 * emitK, 0.8, 1.3);
#ifndef SR_LIT
  pe *= 0.7;
#endif
  pe *= mix(mix(${G.closedDay}, ${G.closedNight}, nk), mix(gain, 0.4 + 0.6 * gain, nk), on);
  vec3 e = bPinLit(c * pe, lit, on);
  return e / (1.0 + mix(mix(1.5, 0.9, min(lit.x, 1.0) * on), ${G.shoulder}, nk) * max(e.r, max(e.g, e.b)));
}

// Goods and boards drawn on modelled interiors. x in metres, y = 2 * row + 0..1 up the row.
vec3 bBayGoods(int bm, vec3 bc, vec2 uv, vec2 pax) {
  float row = floor((uv.y + 0.5) * 0.5), y = clamp(uv.y - row * 2.0, 0.0, 1.0);
  if (bm == 43) {
    // eyewear on a backlit wall: pairs of rims on thin shelves
    vec2 cell = vec2(0.2, 1.0);
    float x = uv.x / cell.x, id = floor(x), h = bH(vec2(id, row + 2.0)), res = bRes(pax.x / 0.07);
    vec2 q = vec2((fract(x) - 0.5) * 0.2, (y - 0.45) * 0.2);
    vec2 l = vec2(abs(q.x) - 0.036, q.y);
    float r = length(l * vec2(1.0, 1.25));
    float rim = smoothstep(0.034, 0.029, r) * (1.0 - smoothstep(0.021, 0.016, r));
    rim = max(rim, step(abs(q.x), 0.012) * step(abs(q.y - 0.008), 0.006));
    vec3 tint = h < 0.45 ? vec3(0.03) : h < 0.7 ? vec3(0.3, 0.14, 0.05) : h < 0.85 ? bc * 0.6 : vec3(0.5, 0.4, 0.2);
    vec3 back = vec3(0.95, 0.97, 1.0) * bLum(bc) * 1.6 * (0.8 + 0.3 * y);
    vec3 o = mix(back, h > 0.6 ? tint * 0.5 : mix(back, tint, 0.15), step(r, 0.02));
    o = mix(o, tint, rim);
    o = mix(o, vec3(bLum(bc)) * 0.7, step(y, 0.08));
    return mix(back * 0.72, o, res);
  }
  if (bm == 44) {
    // trays of small pieces seen from above: x and the row run across the tray
    float x = uv.x / 0.36, id = floor(x), fx = fract(x), h = bH(vec2(id, row + 5.0)), res = bRes(pax.x / 0.08);
    vec3 steel = vec3(bLum(bc)) * 1.5 + 0.08;
    vec3 food = h < 0.4 ? bc : h < 0.65 ? bc * vec3(1.25, 1.5, 1.1) : h < 0.85 ? bc * 0.65 : mix(bc, vec3(bLum(bc)) * vec3(1.6, 1.2, 0.6), 0.7);
    vec2 n = h < 0.4 ? vec2(4.0, 3.0) : h < 0.65 ? vec2(6.0, 4.0) : h < 0.85 ? vec2(9.0, 2.0) : vec2(5.0, 4.0);
    vec2 t = vec2((fx - 0.08) / 0.84, (y - 0.12) / 0.76) * n, c = fract(t) - 0.5;
    float j = bH(floor(t) + id * 7.0);
    float d = h < 0.4 || (h >= 0.65 && h < 0.85) ? max(abs(c.x), abs(c.y)) : length(c);
    float piece = 1.0 - smoothstep(0.36, 0.46, d);
    vec3 o = mix(steel * 0.6, food * (0.75 + 0.5 * j) * (1.15 - d), piece);
    o = mix(steel, o, step(0.08, fx) * step(fx, 0.92) * step(0.12, y) * step(y, 0.88));
    return mix(mix(steel, bc, 0.6), o, res);
  }
  if (bm == 45) {
    // framed print: mount, sky, hills and a sun, one picture every 0.8 m
    float x = uv.x / 0.8, id = floor(x + 0.001), h = bH(vec2(id, row + 1.0));
    vec2 q = vec2(fract(x), y), e = min(q, 1.0 - q);
    vec3 mount = vec3(bLum(bc)) * 1.5 + 0.05;
    vec3 sky = mix(mount, bc, 0.35 + 0.4 * q.y);
    float h1 = 0.42 + 0.12 * sin(q.x * 7.0 + h * 20.0) + 0.05 * sin(q.x * 19.0 + h * 9.0), h2 = 0.28 + 0.08 * sin(q.x * 5.0 + h * 40.0);
    vec3 o = mix(sky, vec3(1.6, 1.3, 0.9) * bLum(bc), 1.0 - smoothstep(0.07, 0.08, length((q - vec2(0.3 + 0.4 * h, 0.68)) * vec2(1.1, 1.0))));
    o = mix(o, bc * 0.8, step(q.y, h1));
    o = mix(o, mix(bc, bc.gbr, 0.3) * 0.45, step(q.y, h2));
    o = mix(mount, o, step(0.12, min(e.x, e.y)));
    return mix(mix(mount, bc, 0.5), o, bRes(pax.x / 0.2));
  }
  if (bm == 46) {
    // menu board: a heading over small pictured dishes and lines of prices
    float res = bRes(pax.x / 0.06);
    vec2 t = vec2(uv.x / 0.3, y / 0.4), c = fract(t);
    float h = bH(floor(t) + row * 3.0);
    vec3 paper = vec3(bLum(bc)) * 1.7 + 0.1;
    float dish = length((c - vec2(0.3, 0.5)) * vec2(1.0, 0.9));
    vec3 o = mix(paper, paper * 1.15, step(dish, 0.24));
    o = mix(o, mix(vec3(0.5, 0.22, 0.06), vec3(0.35, 0.3, 0.08), h) * (bLum(bc) * 2.0 + 0.3), step(dish, 0.17));
    float ln = step(0.6, c.x) * step(c.x, 0.92 - 0.1 * h) * step(0.3, c.y) * step(c.y, 0.7) * step(fract(c.y * 7.0), 0.45);
    o = mix(o, paper * 0.25, ln);
    o = mix(o, bc, step(0.8, y));
    return mix(mix(paper, bc, 0.3), o, res);
  }
  // gift boxes and tins banded in gold
  float x = uv.x / 0.14, id = floor(x), fx = fract(x), h = bH(vec2(floor(id / 3.0), row + 4.0)), res = bRes(pax.x / 0.14);
  vec3 gold = vec3(1.0, 0.68, 0.25) * (bLum(bc) * 2.2 + 0.12);
  vec3 body = h < 0.55 ? bc : h < 0.8 ? gold * 0.8 : vec3(bLum(bc)) * 2.0 + 0.1;
  float top = 0.7 + 0.25 * h;
  float inside = step(abs(fx - 0.5), 0.44) * step(y, top);
  vec3 it = body * (0.8 + 0.3 * y / top) * (h > 0.55 && h < 0.8 ? 1.2 - abs(fx - 0.4) * 1.2 : 1.0);
  it = mix(it, h < 0.55 ? gold : bc, step(abs(y / top - 0.55), 0.1));
  return mix(bc * 0.9, mix(bc * 0.25, it, inside), res);
}

// Layer for unpinned ground-floor glazing, or -1 to keep the set's own choice.
int bAutoPin(int s, float id) {
  if (!bPinsOn()) return -1;
  if (s == 3 && bDeepOn()) return ${layer('lobby-gates')} + min(int(id * 4.0), 3);
  if (s == 4) return B_SHOPS[min(int(id * ${SHOPS.length}.0), ${SHOPS.length - 1})];
  if (s == 5 || s == 6 || s == 11) return B_FOOD[min(int(id * ${FOOD.length}.0), ${FOOD.length - 1})];
  return -1;
}
#endif
`;

/** Replaces the shading of a pane that carries a pin. Runs inside the pane branch of FRAG_MAIN. */
export const ROOMS_PANE = /* glsl */ `
#ifndef B_FAR
  int pinC = int(pow(max(vBTint.g, 0.0), 1.0 / 2.2) * 255.0 + 0.5);
  if (pinC > 0 && pinC <= ${N} && bPinsOn()) {
    int pf = int(pow(max(vBTint.b, 0.0), 1.0 / 2.2) * 255.0 + 0.5);
    bool pOpen = (pf & 2) != 0;
    int pg = (pf >> 2) & 7, pwc = (pf >> 5) & 7;
    float pGain = 0.5 + float(max(pg, 1) - 1) / 6.0;
    float pOn = pg == 0 ? 0.0 : lit;
    float nk = smoothstep(0.1, 0.5, night);
#ifdef B_HIGH
    float deepK = cheap ? 0.0 : 1.0 - smoothstep(70.0, 100.0, dist);
#else
    float deepK = cheap ? 0.0 : 1.0 - smoothstep(40.0, 60.0, dist);
#endif
    int face = int(vBKind.w + 0.5);
    // a kit's own furnished bay stands in front of this pane
    bool pBay = tag == ${BAY_TAG};
    vec3 pc;
    if (face > 2) pc = bPinLining(pinC - 1, face, face < 5 ? uv.yx : uv, S2, (pf & 1) != 0, max(dist * 0.0015, 1e-3)) * vBTint.a * ${G.lining};
    else pc = bPinImg(pinC - 1, p, S2, normalize(rd), (pf & 1) != 0, max(min(pax.x, pax.y) * S2.x, 1e-3), deepK, face == 2 || pBay);
    if (face > 1) pOpen = true;
    if (pBay) pc *= mix(${BG.backDay}, ${BG.back}, nk);
    if (face < 2 && !pBay && f8.w > 0.0 && bH1(ps + 3.1) < f8.w) pc = mix(pc, vec3(0.9, 0.85, 0.78), 0.85 * step(min(uv.x, 1.0 - uv.x), 0.12 + 0.3 * bH1(ps + 8.0)));
    float pwarm = pwc > 0 ? float(pwc - 1) / 6.0 : clamp(mix(B_PIN[pinC - 1].z, f7.w, 0.3) + (bH1(ps + 1.0) - 0.55) * 0.5, 0.0, 1.0);
    vec3 pl = bPinLight(pwarm, mix(${G.warmDay}, ${G.warmNight}, nk) * mix(0.3, 1.0, pOn));
    // fittings stand out from the room around them
    pc *= 1.0 + mix(0.6 * smoothstep(2.0, 3.0, bLum(pc)), ${G.glow} * smoothstep(1.3, 2.6, bLum(pc)), nk) * pOn;
    pc *= mix(vec3(1.0, 1.0, 1.06), vec3(1.0, 0.99, 1.1), nk);
    float facing = smoothstep(0.05, 0.6, rd.z);
    // shade under the lintel and at the jambs
    float occ = face > 2 ? 1.0 : face == 2 || pBay ? mix(0.75, 1.0, smoothstep(0.0, 0.5, min(min(p.x, S2.x - p.x), min(p.y, S2.y - p.y)))) : mix(0.7, 1.0, smoothstep(0.0, 0.25, 1.0 - uv.y)) * mix(0.8, 1.0, smoothstep(0.0, 0.4, min(p.x, S2.x - p.x)));
    float vary = 1.0 + nk * ${G.spread} * (bH1(ps + 5.7) * 2.0 - 1.0);
    if (tag == ${GRADED_TAG}) {
      vec3 gt = f6.rgb / max(max(f6.r, max(f6.g, f6.b)), 0.01);
      // after dusk the tint eases off and keeps its brightness, so warm lobbies stay warm without turning orange
      vec3 gn = pow(gt, vec3(0.6));
      gt = mix(gt, gn * bLum(gt) / bLum(gn), nk);
      vec3 gc = pow(max(mix(pc, vec3(bLum(pc)), mix(0.6, 0.45, nk)), vec3(1e-4)), vec3(mix(1.0, ${G.contrast}, nk)));
      gc *= gt * mix(${GRADED.day} * f10.w, ${GRADED.night} * f10.x, nk) * bEnv.z * pGain * occ;
      // roll off on luminance so the tint holds in the highlights
      bo.emit = gc / (1.0 + 0.8 * bLum(gc));
    } else bo.emit = bPinOut(pc * pl * occ * vary * (pOpen ? vec3(1.0) : mix(trans, vec3(1.0), 0.6) * mix(0.75, 1.0, facing)), nk, pGain, pOn, f10.x, B_LIT[pinC - 1].xy);
    bo.alb = min(pc, vec3(1.5)) * 0.006 * (1.0 - nk);
    bo.rough = 0.4; bo.ao = 0.6; bo.sun = 0.0;
    bo.f0 = pOpen ? vec3(0.0) : clamp(mix(vec3(1.0), hue, 0.5) * clamp(f9.y, 0.04, 0.12), 0.02, 0.3);
    bo.f0w = pOpen || pBay ? 0.0 : 1.0; bo.gDeep = 0.6; bo.street = pOpen || pBay ? 0.0 : nearK * 0.35;
    if (face == 1) {
      vec2 sp = f1.zw * vec2(max(1.0, floor(S2.x / 1.8)), 1.0);
      vec2 dd = abs(fract(p / S2 * sp + 0.5) - 0.5) * S2 / sp;
      float bar = max(bLine(dd.x, 0.03 * f9.x, pw2 * 0.6), bLine(dd.y, 0.03 * f9.x, pw2 * 0.6));
      bo.alb = mix(bo.alb, f4.rgb, bar); bo.emit *= 1.0 - bar; bo.f0w *= 1.0 - bar; bo.sun = bar; bo.ao = mix(0.6, 0.9, bar);
    }
  } else {
#else
  {
#endif
`;

/** Gives a modelled fitting its scan. Runs before the plain-surface shading of FRAG_MAIN. */
export const ROOMS_FIT_PRE = /* glsl */ `
#ifndef B_FAR
  bool bFit = tag >= ${FIT_TAG} && tag < ${FIT_TAG + FIT_SCANS.length};
  if (bFit) tag = B_FITSCAN[tag - ${FIT_TAG}];
#endif
`;

/** Shades modelled fittings in front of a pinned room. Runs after the plain-surface shading of FRAG_MAIN. */
export const ROOMS_FIT = /* glsl */ `
#ifndef B_FAR
  if (bFit) {
    int fc = int(vBKind.w + 0.5) - 2, fin = fc & 3, fp = fc >> 5;
    fc &= 31;
    float nk = smoothstep(0.1, 0.5, night), sh = vBTint.a;
    // keep the grain of each finish without letting it shift the measured tone
    vec3 alb = vBTint.rgb * clamp(mix(vec3(1.0), bo.alb / max(vBTint.rgb, vec3(0.01)), 0.8), 0.5, 1.6);
    // light falls from the ceiling; vertex shade carries occlusion and the falloff from the bay's lamps
    float form = bo.n.y > 0.0 ? mix(0.9, 1.15, bo.n.y) : mix(0.9, 0.55, -bo.n.y);
    vec3 c = alb * form * sh * ${G.fit};
    float graze = 1.0 - clamp(dot(bo.n, V), 0.0, 1.0);
    if (fin == 1) c += vec3(0.16) * graze * graze * graze * sh;
    else if (fin == 2) c = c * 0.7 + alb * ${G.fit} * sh * (0.15 + 0.8 * smoothstep(0.2, 0.9, graze) + 0.4 * smoothstep(0.3, 0.8, bo.n.y));
    else if (fin == 3) c = vBTint.rgb * 2.6;
    vec3 pl = bPinLight(float(fc >> 2) / 7.0, mix(${G.warmDay}, ${G.warmNight}, nk));
    bo.emit = bPinOut(c * pl, nk, vBKind.z / 100.0, 1.0, bF(slot, 10).x, bLitProfile(fp));
    bo.alb = alb * 0.02 * (1.0 - nk);
    bo.rough = fin == 0 || fin == 3 ? 0.9 : 0.6; bo.metal = 0.0; bo.sun = 0.0; bo.ao = 0.4;
    wallMask = 0.0; glowMode = 0;
  }
#endif
`;

/** Level of unpinned rooms inside the existing glazing response. */
export const AUTO = '0.42';
/** Unpinned glazing inside bRoomImg: lobbies open up so that piers, gates and planting read through the glass. */
export const ROOMS_AUTO = /* glsl */ `
  if (autoL >= 0) {
    float ak = bDeepOn() && (s == 3 || px < 0.03) ? 1.0 : 0.0;
    vec3 ac = bPinImg(autoL, vec2(clamp(x, 0.0, W - 0.01), clamp(y, 0.0, H)), vec2(W, H), d, fract(pick * 13.7) > 0.5, px, ak, false);
    if (s == 3) return min(pow(ac, vec3(1.9)) * vec3(0.85, 0.88, 0.92), vec3(1.5));
    return ac * ${AUTO};
  }`;

/**
 * Modelled interiors with light baked per vertex, graded like the pinned room behind them and kept out of the sun.
 * Carried as a light whose last byte lies between 16 and 239: kind = [4, material or pattern, gain * 100, 16 + warmth * 200].
 */
export const ROOMS_BAY = /* glsl */ `
} else if (kind == 4 && vBKind.w > 8.0 && vBKind.w < 248.0) {
  int bm = int(vBKind.y + 0.5), bp = bm >> 6;
  bm &= 63;
  float nk = smoothstep(0.1, 0.5, night);
  vec3 bc = vBTint.rgb;
  float bw = clamp((vBKind.w - 16.0) / 200.0, 0.0, 1.0);
  vec3 bl = bw < 0.5 ? mix(vec3(0.9, 0.98, 1.1), vec3(1.03, 1.0, 0.97), bw * 2.0) : mix(vec3(1.03, 1.0, 0.97), vec3(1.25, 0.96, 0.7), bw * 2.0 - 1.0);
  bl = mix(vec3(1.0), bl, mix(0.5, 0.8, nk));
#ifndef B_FAR
  if (!cheap) {
    if (bm < 32) {
      if (tag != 127) {
        vec3 rel; vec2 bn; float sao, br = 0.8, bme = 0.0;
        if (bSurface(bm, tag, uv, dux, duy, foot, 0.8, rel, bn, br, bme, sao)) bc *= mix(vec3(1.0), rel, 0.8) * (1.0 + bn.y * 0.5);
      }
    } else if (bm == 32 || bm == 33 || bm == 34 || bm == 39 || bm == 42) {
      // a row of goods: x in metres, y = 2 * row + 0..1 up the row
      float pitch = bm == 32 ? 0.15 : bm == 33 ? 0.1 : bm == 34 ? 0.055 : bm == 39 ? 0.09 : 0.16;
      float x = uv.x / pitch, id = floor(x), fx = fract(x), row = floor((uv.y + 0.5) * 0.5), y = clamp(uv.y - row * 2.0, 0.0, 1.0);
      float res = bRes(pax.x / pitch), grp = floor(id / (bm == 34 ? 2.0 : 3.0));
      float h1 = bH(vec2(grp, row * 3.1)), h2 = bH(vec2(id, 7.0 + row));
      float top = bm == 39 ? 1.0 : 0.68 + 0.3 * h1 + 0.06 * h2;
      float hw = bm == 34 ? 0.47 : bm == 33 ? (y < top * 0.62 ? 0.4 : y < top * 0.75 ? mix(0.4, 0.14, (y - top * 0.62) / (top * 0.13)) : 0.14) : bm == 42 ? 0.45 * sqrt(max(1.0 - pow(y / top, 2.0), 0.0)) : 0.43;
      float inside = step(abs(fx - 0.5), hw) * step(y, top);
      vec3 alt = h1 < 0.33 ? bc : h1 < 0.55 ? mix(bc, bc.gbr, 0.6) * 0.9 + 0.03 : h1 < 0.75 ? vec3(bLum(bc)) * vec3(1.5, 1.42, 1.3) : mix(bc, bc.brg, 0.6) * 0.8 + 0.02;
      if (bm == 42) alt = bc * (0.8 + 0.4 * h2);
      float side = 1.0 - abs(fx - 0.42) * (bm == 33 ? 1.6 : 0.7);
      vec3 it = alt * side * (0.75 + 0.35 * y);
      if (bm == 32) it = mix(it, vec3(bLum(bc)) * 1.7 + 0.05, step(0.3, y / top) * step(y / top, 0.55) * step(abs(fx - 0.5), 0.3));
      if (bm == 33) it = mix(it, vec3(0.55, 0.5, 0.4) * side, step(0.2, y / top) * step(y / top, 0.42));
      if (bm == 34) it = mix(it, vec3(0.6, 0.55, 0.45), step(0.7, y / top) * step(y / top, 0.78) * step(0.5, h2));
      vec3 o = mix(bc * 0.25, it, inside);
      if (bm == 39) o = alt * (0.55 + 0.6 * sin(fx * 3.14159)) * (0.8 + 0.3 * y);
      bc = mix(bc * 0.8, o, res);
    } else if (bm >= 43) {
      bc = bBayGoods(bm, bc, uv, pax);
    } else if (bm != 41) {
      float m = 1.0;
      if (bm == 35) { float x = uv.x / 0.12; m = mix(1.08, 0.45, bBar(x, 0.14, bFW(pax.x / 0.12))); }
      else if (bm == 36) { vec2 q = uv / 0.6; m = mix(0.9 + 0.2 * mix(0.5, bH(floor(q)), bRes(pw / 0.6)), 0.62, max(bBar(q.x, 0.015, bFW(pax.x / 0.6)), bBar(q.y, 0.015, bFW(pax.y / 0.6)))); }
      else if (bm == 37) {
        vec2 q = vec2(uv.x / 0.18, uv.y / 1.4); q.y += bH1(floor(q.x) + 3.0) * 3.0;
        m = (0.78 + 0.4 * mix(0.5, bH(floor(q)), bRes(pax.x / 0.18))) * mix(1.0, 0.6, bBar(q.x, 0.04, bFW(pax.x / 0.18)));
        m *= 0.9 + 0.2 * bNz(uv * vec2(2.0, 0.15), dux * vec2(2.0, 0.15), duy * vec2(2.0, 0.15)).g;
      } else if (bm == 38) {
        vec2 q = vec2(uv.x / 0.24, uv.y / 0.085); q.x += 0.5 * mod(floor(q.y), 2.0);
        float j = max(bBar(q.x, 0.025, bFW(pax.x / 0.24)), bBar(q.y, 0.07, bFW(pax.y / 0.085)));
        m = mix(0.75 + 0.5 * mix(0.5, bH(floor(q)), bRes(pax.y / 0.085)), 1.35, j);
      } else if (bm == 40) {
        vec2 q = vec2(uv.x / 0.9, uv.y / 1.2);
        m = (0.92 + 0.16 * mix(0.5, bH(floor(q)), bRes(pw))) * mix(1.0, 0.6, max(bBar(q.x, 0.012, bFW(pax.x / 0.9)), bBar(q.y, 0.01, bFW(pax.y / 1.2))));
      }
      bc *= m;
    }
  }
#endif
  bc = max(mix(vec3(bLum(bc)), bc, ${BG.sat}), vec3(0.0)) * ${BG.scale} * (vBKind.z / 100.0);
  float pe = mix(${BG.day}, ${BG.night}, nk) * bEnv.z;
#ifndef B_FAR
  if (bm != 41) bc = bPinLit(bc, bLitProfile(bp) * vec2(${BG.lift}, 1.0), 1.0);
#endif
#ifndef SR_LIT
  pe *= 0.7;
#endif
  vec3 e = bc * (bm == 41 ? vec3(1.0) : bl * mix(vec3(1.08, 0.98, 0.94), vec3(1.03, 1.0, 0.98), nk)) * pe;
  if (bm == 41) e *= mix(2.2, 1.0, nk);
  bo.emit = e / (1.0 + ${BG.roll} * max(e.r, max(e.g, e.b)));
  bo.alb = min(bc, vec3(1.5)) * 0.006 * (1.0 - nk);
  bo.rough = 0.9; bo.ao = 0.6; bo.sun = 0.0;
  wallMask = -1.0;
`;
