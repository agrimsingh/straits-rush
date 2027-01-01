// Night light of the hotel towers and SkyPark hull, computed from placed fittings, lit rooms and
// physically based materials. Radiance stays scene-referred and goes straight to the game's tone curve.
import * as THREE from 'three';
import { rng } from '../_kit/kit';
import { HALF, ORIGIN, section, TOP, TOWERS } from './layout';
import { hullBakeUniforms } from './hullbake';
import { WQ_PARS, WQ_BODY } from './win-rooms2';

type C3 = [number, number, number];
interface Look {
  /** Overall exposure of this lighting. */ gain: number;
  /** Share of rooms lit and their radiance. */ dens: number; room: number;
  /** Lamp colour at the warm and neutral ends. */ warm: C3; cool: C3;
  /** Floodlight colour on walls and hull, and the colour of the strips under the hull. */ flood: C3; hullC: C3; strip: C3;
  wall: number; hull: number; stripK: number;
  /** Sky and city reflection, atrium glow, bounce from the ground. */ env: number; atrium: number; bounce: number;
  /** Share of metal in the cladding, contrast of the panel relief, strength of the beams. */ metal: number; relief: number; beam: number;
  /** Light in the crown floors and its colour. */ crown: number; crownC: C3;
  /** How strongly occupancy gathers toward the upper floors. */ rise: number;
  /** Long-throw fill on the walls. */ fill: number;
  /** Share of lit rooms that fill a whole bay, and how far lit rooms gather into runs and stacks. */ pair: number; group: number;
  /** Extra radiance of rooms seen from afar, and the faint grid on unlit glass. */ far: number; grid: number;
  /** Light in the block of rooms above the lift spine, and in the spine. */ block: number; spine: number;
  /** How cool and dim the upper atrium turns. */ atrCool: number;
  seed: number;
}

const BASE: Look = {
  gain: 1, dens: 0.33, room: 0.66, warm: [1, 0.52, 0.2], cool: [1, 0.72, 0.44],
  flood: [0.4, 0.48, 1], hullC: [0.4, 0.48, 1], strip: [0.55, 0.68, 1],
  wall: 1, hull: 1, stripK: 1, env: 1, atrium: 1.15, bounce: 1, metal: 0.1, relief: 1, beam: 1,
  crown: 0.9, crownC: [1, 0.7, 0.42], rise: 1, fill: 1,
  pair: 0.45, group: 1, far: 1.45, grid: 1.2, block: 0.8, spine: 0.9, atrCool: 0.25, seed: 7,
};
const pack = (l: Look | null) => {
  const o = l ?? BASE;
  return [
    [l ? 1 : 0, o.gain, o.dens, o.room],
    [...o.warm, o.wall], [...o.cool, o.hull], [...o.flood, o.stripK], [...o.hullC, o.env], [...o.strip, o.atrium],
    [o.bounce, o.metal, o.relief, o.beam], [...o.crownC, o.crown], [o.rise, o.fill, o.far, o.grid],
    [o.spine, o.atrCool, 0, 0],
  ];
};

// ---------- occupancy ----------
// One texel per half bay and storey, 22 x 58 for each of six faces (0..2 west, 3..5 east).
// r = radiance / 2, g = lamp colour, b = seed, a = shape of the opening.
const CW = 22, CH = 58, TW = CW * 6, TH = 64;
const HALFROOM = 0, WIDE_L = 1, WIDE_R = 2, GALLERY = 3;
/** Dark core on the west face, in half bays from the south end. */
const CORE: [number, number][] = [[10, 14], [10, 16], [10, 16]];
/** Lit block of rooms over the lift spine on towers 1 and 2: [first cell, end cell, first floor, end floor]. */
const BLOCK: ([number, number, number, number] | null)[] = [[11, 15, 40, 54], [11, 15, 40, 54], null];

function occupancy(l: Look, d: Uint8Array) {
  d.fill(0);
  const r = rng(20261230 + l.seed * 977);
  const ri = (n: number) => Math.floor(r() * n);
  const towerK = [1.1, 0.95, 0.95, 1.0, 1.1, 0.9];
  for (let f = 0; f < 6; f++) {
    const east = f >= 3, t = f % 3;
    const val = new Float32Array(CW * CH), temp = new Float32Array(CW * CH), seed = new Float32Array(CW * CH), shape = new Uint8Array(CW * CH);
    const blk = east ? null : BLOCK[t];
    const free = (x: number, y: number) => {
      if (x < 0 || x >= CW || y < 3 || y > 56) return false;
      if (east) return y !== 25 && y !== 26;
      if (y >= 54) return false;
      if (blk && y >= blk[2] && y < blk[3] && x >= blk[0] && x < blk[1]) return false;
      if (x >= CORE[t][0] && x < CORE[t][1]) return false;
      return !(y === 25 && ((x >= 2 && x < 7) || (x >= 16 && x < 20)));
    };
    const put = (x: number, y: number, v: number, k: number, s: number, sh: number) => { const i = y * CW + x; val[i] = v; temp[i] = k; seed[i] = s; shape[i] = sh; };
    const level = () => (r() < 0.18 ? 0.25 + 0.25 * r() : 0.7 + 0.75 * r());
    let lit = 0;
    // Light one bay on one floor.
    const room = (b: number, y: number, v: number, k: number, wide: boolean, side: number) => {
      const x = b * 2;
      if (!free(x, y) || !free(x + 1, y) || val[y * CW + x] || val[y * CW + x + 1]) return;
      const s = r();
      if (wide) { put(x, y, v, k, s, WIDE_L); put(x + 1, y, v, k, s, WIDE_R); lit += 2; }
      else { put(x + side, y, v, k, s, HALFROOM); lit += 1; }
    };
    let open = 0;
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) if (free(x, y)) open++;
    const want = open * l.dens * towerK[f];
    // Each floor has its own appetite, so some floors fill up and others stay dark.
    const appetite = Array.from({ length: CH }, (_, y) => {
      const up = 1 + l.rise * (y / 56 - 0.5) * 0.5 + (y < 20 ? 0.8 : 0);
      return up * (0.4 + 1.3 * r() ** (1 + l.group));
    });
    const total = appetite.reduce((a, b) => a + b, 0);
    const floorPick = () => { let q = r() * total; for (let y = 0; y < CH; y++) { q -= appetite[y]; if (q <= 0) return y; } return 30; };
    const bays = Array.from({ length: 11 }, () => 0.4 + 1.2 * r());
    const bayTotal = bays.reduce((a, b) => a + b, 0);
    const bayPick = () => { let q = r() * bayTotal; for (let b = 0; b < 11; b++) { q -= bays[b]; if (q <= 0) return b; } return 5; };
    for (let n = 0; n < 6000 && lit < want; n++) {
      const b = bayPick(), y = floorPick(), k = r() * 0.9, v = level(), wide = r() < l.pair, side = ri(2);
      const kind = r();
      const jit = () => v * (0.8 + 0.4 * r());
      if (kind < (east ? 0.6 : 0.32) * Math.min(1.3, l.group)) {
        // A run along one floor.
        const len = 2 + ri(east ? 4 : 2);
        for (let i = 0; i < len; i++) if (r() < 0.9) room(b + i, y, jit(), k, wide || r() < 0.3, side);
      } else if (kind < (east ? 0.75 : 0.68) * Math.min(1.2, l.group)) {
        // A stack up one bay.
        const len = 2 + ri(y < 20 ? 2 : 3);
        for (let i = 0; i < len; i++) if (r() < 0.92) room(b, y + i, jit(), k, wide, side);
      } else if (kind < 0.8) {
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) if (r() < 0.8) room(b + j, y + i, jit(), k, wide, side);
      } else room(b, y, v, k, wide, side);
    }
    if (!east) {
      if (blk) for (let y = blk[2]; y < blk[3]; y++) {
        const v = (0.75 + 0.4 * r()) * l.block;
        for (let x = blk[0]; x < blk[1]; x++) put(x, y, v * (x === blk[0] ? 0.75 : 1) * (0.9 + 0.2 * r()), 0.35 + 0.2 * r(), r(), GALLERY);
      }
      // Wide suites on the top floors.
      for (let y = 54; y <= 56; y++) {
        const share = y === 54 ? 0.3 : 0.7;
        for (let b = 0; b < 11; b++) {
          if (r() > share) continue;
          const v = (0.7 + 0.6 * r()) * l.crown, s = r();
          put(b * 2, y, v, 1, s, WIDE_L); put(b * 2 + 1, y, v, 1, s, WIDE_R);
        }
      }
    }
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      const i = y * CW + x, o = (y * TW + f * CW + x) * 4;
      d[o] = Math.round(255 * Math.min(1, val[i] / 2));
      d[o + 1] = Math.round(255 * temp[i]);
      d[o + 2] = Math.round(255 * (val[i] ? seed[i] : r()));
      d[o + 3] = shape[i] * 80;
    }
  }
}

/** `?towersphys=off` restores the earlier lighting in captures. */
const off = typeof location !== 'undefined' && new URLSearchParams(location.search).get('towersphys') === 'off';
const u = pack(off ? null : BASE).map((v) => new THREE.Vector4(v[0], v[1], v[2], v[3]));
const cells = new Uint8Array(TW * TH * 4);
occupancy(BASE, cells);
const rooms = new THREE.DataTexture(cells, TW, TH, THREE.RGBAFormat, THREE.UnsignedByteType);
rooms.magFilter = rooms.minFilter = THREE.NearestFilter;
rooms.generateMipmaps = false;
rooms.needsUpdate = true;
export const tpUniforms = { uTp: { value: u }, uTpRooms: { value: rooms }, ...hullBakeUniforms };

const f = (n: number) => n.toFixed(3);
const v3 = (c: readonly number[]) => `vec3(${c.map(f).join(', ')})`;
const v4 = (c: readonly number[]) => `vec4(${c.map(f).join(', ')})`;
const YS = [0, 20, 40, 60, 80, 100, 130, 172];
const SEC = TOWERS.flatMap((t) => YS.map((y) => v4(section(t, y))));

const TP_PARS = /* glsl */`
uniform vec4 uTp[10];
uniform sampler2D uTpRooms;
#define TP_GAIN uTp[0].y
#define TP_ROOM uTp[0].w
#define TP_WARM uTp[1].rgb
#define TP_WALL uTp[1].w
#define TP_COOL uTp[2].rgb
#define TP_HULL uTp[2].w
#define TP_FLOOD uTp[3].rgb
#define TP_STRIPK uTp[3].w
#define TP_HULLC uTp[4].rgb
#define TP_ENV uTp[4].w
#define TP_STRIP uTp[5].rgb
#define TP_ATR uTp[5].w
#define TP_BOUNCE uTp[6].x
#define TP_METAL uTp[6].y
#define TP_RELIEF uTp[6].z
#define TP_BEAM uTp[6].w
#define TP_CROWNC uTp[7].rgb
#define TP_CROWN uTp[7].w
#define TP_FILL uTp[8].y
#define TP_FAR uTp[8].z
#define TP_GRID uTp[8].w
#define TP_SPINE uTp[9].x
#define TP_ATRCOOL uTp[9].y

const vec3 TP_TS = ${v3(TOWERS.map((t) => t.s))};
const vec3 TP_SH = ${v3(TOWERS.map((t) => t.shift))};
const float TP_BAY = 61.0 / 11.0;
const float TP_YS[8] = float[8](${YS.map(f).join(', ')});
const vec4 TP_SEC[24] = vec4[24](${SEC.join(', ')});
vec4 tpU = vec4(0.0);
vec2 tpFw = vec2(0.01);

float tpLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 tpN1(vec3 c) { return c / tpLum(c); }
vec4 tpSec(int t, float y) {
  y = clamp(y, 0.0, ${f(TOP)});
  int i = y < 100.0 ? int(y / 20.0) : (y < 130.0 ? 5 : 6);
  return mix(TP_SEC[t * 8 + i], TP_SEC[t * 8 + i + 1], (y - TP_YS[i]) / (TP_YS[i + 1] - TP_YS[i]));
}
int tpTower(float s) { return s < 94.4 ? 0 : (s < 199.0 ? 1 : 2); }
float tpPick(vec3 v, int i) { return i == 0 ? v.x : (i == 1 ? v.y : v.z); }
// Overlap of a footprint of width w around x with [a, b].
float tpBox(float x, float a, float b, float w) { return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0); }

// ---------- materials ----------
struct TpM { vec3 alb; float rough; float metal; };
vec3 tpF(vec3 f0, float c) { float k = 1.0 - clamp(c, 0.0, 1.0), k2 = k * k; return f0 + (1.0 - f0) * k2 * k2 * k; }
// Outgoing radiance for irradiance E arriving along L (E already includes the cosine term).
vec3 tpBrdf(TpM m, vec3 N, vec3 V, vec3 L, vec3 E) {
  float nl = dot(N, L);
  if (nl <= 0.0) return vec3(0.0);
  vec3 H = normalize(L + V);
  float a = max(m.rough * m.rough, 0.02), a2 = a * a;
  float nh = max(dot(N, H), 0.0), nv = max(dot(N, V), 0.05);
  float q = nh * nh * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159 * q * q);
  float k = a * 0.5;
  float vis = 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  vec3 F = tpF(mix(vec3(0.04), m.alb, m.metal), dot(V, H));
  return E * nl * (m.alb * (1.0 - m.metal) * (1.0 - F) + min(D * vis * 3.14159, 3.0) * F);
}
// An asymmetric wall washer at S aimed along A: its optic throws more flux toward the far end of the throw.
vec3 tpWash(TpM m, vec3 P, vec3 N, vec3 V, vec3 S, vec3 A, float cone, float I, vec3 C, float reach) {
  vec3 L = S - P; float d = length(L); L /= d;
  float c = dot(-L, A);
  float beam = smoothstep(cone, mix(cone, 1.0, 0.6), c);
  float x = d / reach;
  return tpBrdf(m, N, V, L, C * (I * beam / (0.6 + x * x * 0.7)));
}

// ---------- surroundings ----------
// Night sky and city seen along world direction R from height h. blur 0..1.
vec3 tpEnv(vec3 R, float h, float blur) {
  float az = atan(R.z, R.x);
  // The business district stands to the west and south-west.
  float cbd = smoothstep(0.2, 0.9, -R.x * 0.9 + R.z * 0.4);
  float e = R.y;
  float w = 0.02 + blur * 0.5;
  vec3 sky = mix(vec3(0.030, 0.030, 0.040), vec3(0.008, 0.011, 0.020), smoothstep(0.0, 0.6, e));
  float col = floor(az * 40.0);
  float top = (0.04 + 0.22 * lmH(vec2(col, 3.0))) * cbd - h * 0.0012;
  float bld = (1.0 - smoothstep(top - w, top + w, e)) * step(0.25, lmH(vec2(col, 7.0))) * cbd;
  vec2 cell = floor(vec2(az * 160.0, e * 160.0));
  float win = step(0.72, lmH(cell)) * (0.4 + lmH(cell + 5.0));
  win = mix(win, 0.25, smoothstep(0.05, 0.4, blur));
  bld = mix(bld, cbd * (1.0 - smoothstep(-0.1, 0.2, e)) * 0.6, smoothstep(0.1, 0.5, blur));
  vec3 city = vec3(1.0, 0.78, 0.55) * win * 0.10 * bld;
  vec3 glow = vec3(1.0, 0.7, 0.45) * 0.012 * exp(-abs(e) * 8.0) * (0.5 + cbd);
  vec3 ground = vec3(0.006, 0.006, 0.008) + vec3(1.0, 0.7, 0.4) * 0.02 * mix(step(0.9, lmH(floor(vec2(az * 90.0, e * 60.0)))), 0.1, smoothstep(0.05, 0.4, blur));
  return (mix(ground, sky + city, smoothstep(-0.05 - w, 0.0 + w, e)) + glow) * TP_ENV;
}
// Irradiance from the sky above and from the lit ground and podium below.
vec3 tpAmb(vec3 N, float h, float west) {
  vec3 sky = vec3(0.55, 0.62, 1.0) * 0.022 * (0.55 + 0.45 * N.y);
  float down = 0.5 - 0.5 * N.y;
  vec3 gnd = vec3(1.0, 0.68, 0.4) * (0.5 * exp(-h / 18.0) + 0.05 * exp(-h / 90.0)) * (0.25 + down) * (0.6 + 0.6 * west) * TP_BOUNCE;
  return sky * TP_ENV + gnd;
}
vec3 tpIbl(TpM m, vec3 N, vec3 V, vec3 E, float h, float ao) {
  float nv = max(dot(N, V), 0.0);
  vec3 f0 = mix(vec3(0.04), m.alb, m.metal);
  vec3 F = f0 + (max(vec3(1.0 - m.rough), f0) - f0) * pow(1.0 - nv, 5.0);
  return (m.alb * (1.0 - m.metal) * E + tpEnv(reflect(-V, N), h, m.rough) * F * 2.0) * ao;
}

// ---------- rooms ----------
vec4 tpCell(int face, vec2 c) {
  if (c.x < 0.0 || c.x > 21.0 || c.y < 0.0 || c.y > 57.0) return vec4(0.0);
  return texelFetch(uTpRooms, ivec2(face * 22 + int(c.x), int(c.y)), 0);
}
bool tpCore(int t, float bx, float y) { return bx > 5.0 && bx < (t == 0 ? 7.0 : 8.0) && y < 162.0; }
vec3 tpLamp(float k) { return tpN1(mix(TP_WARM, TP_COOL, smoothstep(0.0, 0.9, k))); }
vec3 tpCellL(vec4 q) {
  if (q.r <= 0.0) return vec3(0.0);
  return (q.g > 0.95 ? tpN1(TP_CROWNC) : tpLamp(q.g)) * (q.r * 2.0 * TP_ROOM);
}
// Mean radiance leaving one cell's glazing. face 0..2 west, 3..5 east.
vec3 tpRoomL(int face, vec2 c) { return tpCellL(tpCell(face, c)); }
// Lamp light seen through the room: amber in the shade, near white at the fittings.
vec3 tpGlow(vec3 L, float k) {
  vec3 c = L * k;
  float l = tpLum(c);
  c = mix(c * vec3(1.08, 0.96, 0.8), c, smoothstep(0.05, 0.5, l));
  return mix(c, vec3(l) * vec3(1.1, 1.0, 0.82), 0.3 * smoothstep(0.8, 2.5, l));
}
// Light inside one room relative to its mean. o in 0..1 over the opening, r = ray (right, up, in).
float tpInterior(vec2 o, vec3 r, vec2 size, float seed, float px) {
  float s1 = fract(seed * 7.31), s2 = fract(seed * 13.7), s3 = fract(seed * 29.3), s4 = fract(seed * 51.1);
  float l;
  if (phOn() > 0.0) {
    float id = floor(fract(seed * 17.31) * 32.0);
    vec2 p = phBox(o, phEase(r), vec3(size, 2.4), 0.7);
    float span = size.x > 4.0 ? 0.8 : 0.55;
    p.x = 0.2 + (0.8 - span) * s1 + p.x * span;
    if (s2 > 0.5) p.x = 1.0 - p.x;
    l = tpLum(phRoom(id, p, vec2(px / size.x * span, 0.0), vec2(0.0, px / size.y))) / 0.45;
    // Photographs are flat; restore the range between lamp and shade.
    l = pow(max(l, 0.0), 1.35) * 1.05;
  } else {
    l = 0.6 + 0.8 * o.y;
  }
  // Cove light along the ceiling.
  l += 0.5 * smoothstep(0.72, 0.95, o.y) * step(0.3, s4);
  // Drapes drawn from either side, or a sheer across the whole opening.
  float w = max(px / size.x, 0.02);
  float a = s3 < 0.55 ? 0.06 + 0.3 * s1 * s1 : -0.1, b = s4 < 0.55 ? 0.06 + 0.3 * s2 * s2 : -0.1;
  float open = tpBox(o.x, a, 1.0 - b, w);
  float drape = 0.3 + 0.08 * sin(o.x * size.x * 14.0) * (1.0 - smoothstep(0.05, 0.2, px));
  l = mix(drape, l, open);
  if (s4 > 0.85) l = mix(l, 0.8 + 0.4 * o.y, 0.7);
  else if (s1 > 0.82) l = mix(l, 0.35, tpBox(o.y, 0.6, 1.2, max(px / size.y, 0.03)));
  return l;
}
// Filtered radiance of the glazing at g (in cells), footprint w (cells). op = opening of a half-bay room.
vec3 tpGlazing(int face, vec2 g, vec2 w, vec4 op, vec3 r, float px, float detail) {
  w = clamp(w, vec2(0.01), vec2(1.0));
  vec2 base = floor(g - 0.5);
  vec3 acc = vec3(0.0);
  vec2 cs = vec2(TP_BAY * 0.5, 3.0);
  for (int i = 0; i < 4; i++) {
    vec2 c = base + vec2(float(i & 1), float(i >> 1));
    vec4 q = tpCell(face, c);
    if (q.r <= 0.0) continue;
    vec2 o = g - c;
    int sh = int(q.a * 3.1875 + 0.5);
    vec4 e = op;
    if (sh == 1) e.z = 1.0; else if (sh == 2) e.x = 0.0; else if (sh == 3) e = vec4(0.04, 0.24, 0.96, 0.82);
    float cov = tpBox(o.x, e.x, e.z, w.x) * tpBox(o.y, e.y, e.w, w.y);
    if (cov <= 0.0) continue;
    vec2 size = (e.zw - e.xy) * cs;
    vec2 p = clamp((o - e.xy) / (e.zw - e.xy), 0.0, 1.0);
    if (sh == 1 || sh == 2) {
      float x0 = op.x, wd = 1.0 + op.z - op.x;
      p.x = clamp((o.x + (sh == 2 ? 1.0 : 0.0) - x0) / wd, 0.0, 1.0);
      size.x = wd * cs.x;
    }
    // From afar a room still reads brighter under its ceiling.
    float k = mix(1.0, 0.7 + 0.6 * p.y, 1.0 - smoothstep(0.3, 0.8, w.y));
    if (sh == 3) k = mix(k, (0.55 + 0.9 * p.y) * (0.75 + 0.5 * lmH(vec2(floor(o.x * 3.0) + c.x * 3.0, c.y))), detail);
    else if (detail > 0.0) k = mix(k, tpInterior(p, r, size, q.b, px), detail);
    acc += tpGlow(tpCellL(q), k) * cov;
  }
  return acc;
}
// Irradiance thrown out of the rooms near g onto a surface dist metres in front of the glass.
vec3 tpSpill(int face, vec2 g, float dist) {
  return wqSpill(face, g) * (3.0 / (dist * dist + 2.5));
}

// ---------- end walls ----------
// Local frame: x across the slab from its outer edge, y up, z out of the wall.
vec3 tpWallLight(TpM m, vec3 P, vec3 N, vec3 V, float wid, float k) {
  float v1 = lmH(vec2(wid, 3.1)), v2 = lmH(vec2(wid, 8.7));
  vec3 C = tpN1(TP_FLOOD) * TP_WALL * k * (0.92 + 0.16 * v1) * mix(1.0, 1.6, smoothstep(250.0, 600.0, distance(vLmWorld, cameraPosition)));
  vec3 acc = vec3(0.0);
  // Long-throw floods on the ground well out from the wall, aimed to cover its whole height.
  float I = 0.3 * TP_FILL;
  acc += tpWash(m, P, N, V, vec3(-6.0 + 4.0 * v1, 4.0, 70.0), normalize(vec3(0.08, 1.0, -0.55)), 0.2, I * 0.55, C, 220.0);
  acc += tpWash(m, P, N, V, vec3(18.0, 4.0, 70.0), normalize(vec3(-0.08, 1.0, -0.55)), 0.2, I * 0.35, C, 220.0);
  // Washers at the foot.
  float B = 0.2 * TP_BEAM;
  acc += tpWash(m, P, N, V, vec3(3.0 + 2.0 * v2, 2.0, 8.0), normalize(vec3(0.02, 1.0, -0.15)), 0.9, B * 1.2, C, 60.0);
  // A row of washers along the hull edge throws light back down the wall.
  vec3 Q = vec3(clamp(P.x, 0.0, 15.0), 182.0, 30.0);
  vec3 L = Q - P; float d = length(L); L /= d;
  acc += tpBrdf(m, N, V, L, C * (B * 0.7 / (0.8 + d * d / 6000.0)));
  return acc;
}

// ---------- hull ----------
// Arc frame: (s, y, d).
vec3 tpHullLight(TpM m, vec3 P, vec3 N, vec3 V) {
  vec3 C = tpN1(TP_HULLC) * TP_HULL;
  vec3 S = tpN1(TP_STRIP) * TP_STRIPK;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float ts = tpPick(TP_TS, i), sh = tpPick(TP_SH, i);
    float ds = P.x - ts;
    if (abs(ds) > 110.0) continue;
    vec4 top = TP_SEC[i * 8 + 7];
    // Linear fittings along both long edges of the crown, throwing up and outward.
    for (int j = 0; j < 2; j++) {
      float sg = j == 0 ? -1.0 : 1.0;
      float cs = ts + (j == 0 ? 0.0 : sh);
      vec3 Q = vec3(clamp(P.x, cs - 27.0, cs + 27.0), 174.0, (j == 0 ? top.x : top.w) - sg * 1.5);
      vec3 L = Q - P; float d2 = dot(L, L); L *= inversesqrt(d2);
      acc += tpBrdf(m, N, V, L, S * (9.0 / (d2 + 50.0)));
    }
    // Floods at each end of the crown aimed out along the keel.
    float sg = ds < 0.0 ? -1.0 : 1.0;
    if (abs(ds) > 14.0) {
      bool tip = i == 2 && sg > 0.0;
      vec3 Q = vec3(ts + sg * 22.0, 160.0, 0.0);
      vec3 A = normalize(vec3(sg, 0.4, 0.0));
      acc += tpWash(m, P, N, V, Q, A, -0.6, 0.2 * TP_BEAM, C, tip ? 90.0 : 70.0);
    }
  }
  return acc;
}
`;

// Captured while the surface inputs are in scope.
export const TP_CODE = /* glsl */`
  tpU = lmU0; tpFw = fw;
`;

const TP_BODY = /* glsl */`
vec3 tpShade(int kind, vec2 uv, vec4 t0, vec4 t1, vec3 Nw) {
  vec3 Pl = vLmWorld - ${v3(ORIGIN)};
  float h = max(Pl.y, 0.0);
  vec2 q = Pl.xz - vec2(-330.3, -208.9);
  vec2 ea = normalize(q), no = vec2(ea.y, -ea.x);
  vec3 P = vec3((0.729548 - atan(q.y, q.x)) * 538.0, Pl.y, length(q) - 538.0);
  vec3 Vw = normalize(cameraPosition - vLmWorld);
  vec3 N = vec3(dot(Nw.xz, no), Nw.y, dot(Nw.xz, ea));
  vec3 V = vec3(dot(Vw.xz, no), Vw.y, dot(Vw.xz, ea));
  int t = tpTower(P.x);
  float ts = tpPick(TP_TS, t), sh = tpPick(TP_SH, t);
  float west = clamp(0.5 - 0.5 * N.z, 0.0, 1.0);
  vec3 E = tpAmb(Nw, h, west);
  // The hull overhead hides the sky from the upper floors.
  float under = 1.0 - 0.5 * smoothstep(150.0, 176.0, h);
  float px = max(tpFw.x, tpFw.y);
  float nv = max(dot(N, V), 0.0);
  vec3 out_ = vec3(0.0);

  if (kind <= 2) {
    int tw = int(floor(uv.x / 183.0 + 0.2));
    float x = uv.x - float(tw) * 183.0;
    vec2 cs = vec2(TP_BAY * 0.5, 3.0), g = vec2(x, uv.y) / cs, w = tpFw / cs, id = floor(g);
    int face = kind == 0 ? tw : tw + 3;
    vec3 r = vec3(-V.x, -V.y, max(abs(V.z), 0.1));
    float detail = 1.0 - smoothstep(0.12, 0.4, max(w.x, w.y));
    float pr = lmH(id + float(face) * 17.0);
    // Each pane sits a little off true.
    vec3 Ng = normalize(Nw + vec3(no.x, 0.0, no.y) * (pr - 0.5) * 0.03 * detail + vec3(0.0, (fract(pr * 7.0) - 0.5) * 0.03 * detail, 0.0));
    float F = 0.08 + 0.92 * pow(1.0 - nv, 5.0);
    vec3 refl = tpEnv(reflect(-Vw, Ng), h, 0.04) * F * 2.0;
    float T = 1.0 - 0.6 * F;
    vec2 m = vec2(x, uv.y);
    if (kind == 0) {
      TpM fr = TpM(vec3(0.10, 0.11, 0.12), 0.4, 0.6);
      return wqShadeWest(face, m, tpFw, r, h, refl, tpIbl(fr, Nw, Vw, E, h, under) * 0.7, T, under, F);
    }
    float built = kind == 1 ? 1.0 : tpU.x;
    vec3 dk;
    vec3 L = wqEast(face, m, tpFw, r, kind == 1 ? 2.0 : 1.3 * built, dk);
    float obl = abs(r.x) / r.z + abs(r.y) / r.z * 0.5;
    L *= 1.0 + (kind == 1 ? 0.8 : 0.5) * smoothstep(0.6, 3.0, obl) * built;
    out_ = refl * 0.5 + vec3(0.004, 0.004, 0.005) * TP_ENV + dk + L * T;
    if (built < 0.5) {
      float solid = max(mbCov(g.y, 0.0, 0.13, w.y), mbCov((x / TP_BAY + 1.0) * 0.5, 0.0, 0.025, w.x / 4.0));
      TpM cm = TpM(vec3(0.4, 0.39, 0.37), 0.7, 0.0);
      out_ = mix(out_, tpIbl(cm, Nw, Vw, E * (1.0 + WQ_TUNE.y), h, under) + cm.alb * (tpSpill(face, g, 2.0) * (0.15 + 0.3 * WQ_STREET.z) + vec3(0.08) * WQ_TUNE.y + WQ_STREET.y * (vec3(0.05, 0.052, 0.06) + wqUp(m.x, h) * 0.1)), solid);
    }
    return out_;
  }

  if (kind == 26) {
    // Glass fin: passes and scatters light from the rooms on either side.
    float line = floor((P.x - ts + ${f(HALF)}) / TP_BAY + 0.5) * 2.0;
    float Ff = 0.08 + 0.92 * pow(1.0 - nv, 5.0);
    return wqFin(t, line, uv, V, h, max(tpFw.y, 0.01), tpEnv(reflect(-Vw, Nw), h, 0.1) * Ff * 2.0);
  }

  if (kind == 4) {
    float wid = floor((uv.x + 10.0) / 100.0), wx = uv.x - wid * 100.0;
    bool eastLeg = mod(wid, 2.0) > 0.5;
    bool ret = wx > 40.0;
    float a = ret ? 0.0 : clamp(wx, 0.0, 15.0);
    if (eastLeg && !ret) a = 15.0 - a;
    float y = uv.y;
    // Precast panels, one storey high and the width of the slab, with fine horizontal joints.
    vec2 cs = vec2(7.5, 3.0), g = vec2(ret ? wx : a, y) / cs, w = tpFw / cs, id = floor(g);
    float res = 1.0 - smoothstep(0.15, 0.6, w.y);
    float r1 = lmH(vec2(id.y, wid * 13.0)), r2 = lmH(id + wid * 7.0 + 3.3);
    float seam = max(mbCov(g.x, 0.0, 0.003, w.x) * 0.4, mbCov(g.y, 0.0, 0.012, w.y));
    float macro = lmN(vec2(a * 0.2 + wid * 9.0, y * 0.03));
    float grain = phOn() > 0.0 ? clamp(tpLum(phWall(vec2(a / 15.0, phMir(y / 30.0)), vec2(tpFw.x / 15.0, 0.0), vec2(0.0, tpFw.y / 30.0))) / 0.51, 0.7, 1.3) : 1.0;
    TpM m = TpM(vec3(0.62, 0.62, 0.63) * (1.0 + (r1 - 0.5) * 0.04 * res * TP_RELIEF) * (0.96 + 0.08 * macro) * mix(1.0, grain, 0.25 * TP_RELIEF) * (1.0 - 0.3 * seam),
      0.6, TP_METAL);
    if (ret) {
      bool inner = eastLeg ? N.z < 0.0 : N.z > 0.0;
      float depth = (wx - 50.0) * (inner ? 2.0 : 1.0);
      if (inner) {
        // Returns into the atrium slot: shaded, with spill from the atrium below.
        vec3 atr = tpLamp(0.4) * (0.5 * exp(-max(h - 12.0, 0.0) / 20.0)) * TP_ATR;
        vec3 fl = tpN1(TP_FLOOD) * TP_WALL * 0.2 * exp(-depth / 1.5);
        return m.alb * (E * 0.4 + atr * 0.5 + fl) * (0.8 - 0.3 * clamp(depth / 2.2, 0.0, 1.0));
      }
      vec3 Pw = vec3(-depth, y, 0.0);
      return tpWallLight(m, Pw, vec3(0.0, 0.0, 1.0), vec3(0.0, 0.3, 0.95), wid, 0.8) + tpIbl(m, Nw, Vw, E, h, under);
    }
    // Local frame on the wall.
    float sx = eastLeg ? -1.0 : 1.0;
    vec3 Vl = vec3(V.z * sx, V.y, abs(V.x));
    vec2 tilt = (vec2(r1, r2) - 0.5) * 0.02 * res * TP_RELIEF;
    // Chamfered lower lip of each panel catches light from below.
    float lip = mbCov(g.y, 0.05, 0.03, w.y);
    tilt.y -= lip * 0.12 * TP_RELIEF;
    // Slight rounding toward the arrises.
    float edge = min(a, 15.0 - a);
    tilt.x += (a < 7.5 ? -1.0 : 1.0) * 0.5 * (1.0 - smoothstep(0.0, 0.5 + tpFw.x, edge));
    vec3 Nl = normalize(vec3(tilt, 1.0));
    vec3 Pw = vec3(a, y, 0.0);
    vec3 L = tpWallLight(m, Pw, Nl, Vl, wid, 1.0);
    // Shadowed by the neighbouring leg and the link roofs low down.
    float ao = mix(0.7, 1.0, smoothstep(0.0, 25.0, y)) * (1.0 - 0.15 * smoothstep(8.0, 15.0, a));
    vec3 Nb = normalize(Nw + vec3(ea.x, 0.0, ea.y) * tilt.x * sx + vec3(0.0, tilt.y, 0.0));
    vec3 atr = tpLamp(0.4) * 0.12 * exp(-(15.0 - a) / 2.5) * exp(-max(h - 10.0, 0.0) / 20.0) * TP_ATR;
    return L * (1.0 - 0.25 * seam * TP_RELIEF) * ao + tpIbl(m, Nb, Vw, E, h, ao * under) + m.alb * atr;
  }

  if (kind == 3) {
    // Aluminium hull in fine lozenge panels, with a few joints running lengthwise.
    vec2 cs = vec2(3.2, 1.8), g = uv / cs;
    vec2 dg = vec2(g.x + g.y, g.x - g.y);
    float w = max(tpFw.x / cs.x, tpFw.y / cs.y) * 1.3;
    vec2 id = floor(dg);
    float res = 1.0 - smoothstep(0.25, 0.9, w);
    float r1 = lmH(id * 1.7 + 3.0), r2 = lmH(id + 4.0);
    float seam = max(mbCov(dg.x, 0.0, 0.04, w), mbCov(dg.y, 0.0, 0.04, w));
    float lng = uv.y / 8.33, lw = tpFw.y / 8.33;
    float joint = mbCov(lng, 0.0, 0.015, lw);
    float macro = lmN(uv * vec2(0.05, 0.12));
    TpM m = TpM(vec3(0.6, 0.6, 0.62) * (1.0 + (r1 - 0.5) * 0.25 * res * TP_RELIEF) * (0.95 + 0.1 * macro), 0.5, min(TP_METAL + 0.1, 1.0));
    vec3 T = normalize(cross(N, vec3(1.0, 0.0, 0.0)) + 1e-4);
    vec3 Nb = normalize(N + vec3((r1 - 0.5) * 0.15 * res * TP_RELIEF, 0.0, 0.0) + T * ((r2 - 0.5) * 0.15 * res * TP_RELIEF));
    float gap = max(abs(P.x - ts) - 28.0, 0.0);
    // Occlusion where the crown closes in under the keel.
    float ao = mix(0.8, 1.0, smoothstep(0.0, 10.0, gap));
    vec3 L = tpHullLight(m, P, Nb, V);
    // Broad wash over the open spans, falling off toward the rim.
    float around = abs(clamp(uv.y / 50.0, 0.0, 1.0) * 2.0 - 1.0);
    vec3 up = tpN1(TP_HULLC) * TP_HULL * 0.3 * TP_FILL * mix(0.75, 1.25, smoothstep(0.0, 12.0, gap)) * mix(1.15, 0.6, smoothstep(0.5, 1.0, around));
    L += tpBrdf(m, Nb, V, normalize(vec3(0.1, -0.8, -0.7)), up) + tpBrdf(m, Nb, V, normalize(vec3(-0.1, -0.8, 0.7)), up * 0.8);
    vec3 Nbw = vec3(no.x * Nb.x + ea.x * Nb.z, Nb.y, no.y * Nb.x + ea.y * Nb.z);
    float cut = (1.0 - 0.45 * seam * TP_RELIEF) * (1.0 - 0.35 * joint);
    return (L + tpIbl(m, Nbw, Vw, E, h, 1.0)) * ao * cut;
  }

  if (kind == 20 || (kind == 21 && t1.y < 4.0)) {
    // Atrium glazing between the legs and in the link halls.
    bool inner = kind == 21 && abs(N.x) <= 0.6;
    bool slot = abs(N.x) > 0.6;
    bool south = slot && t == 0 && P.x < ts && h < 60.0;
    vec3 r = slot ? vec3(-V.z, -V.y, max(abs(V.x), 0.15)) : vec3(-V.x, -V.y, max(abs(V.z), 0.15));
    vec3 e = phEase(r);
    float u0 = slot ? P.z : P.x;
    vec2 m2 = vec2(u0, h) + e.xy * (inner ? 1.0 : 6.0);
    float w = max(px, 0.03);
    float l;
    if (phOn() > 0.0) {
      vec2 sz = vec2(36.0, 48.0);
      l = tpLum(phAtr(vec2(phMir(m2.x / sz.x), phMir(m2.y / sz.y)), vec2(w / sz.x, 0.0), vec2(0.0, w / sz.y))) / 0.44;
      l = pow(max(l, 0.0), 1.7) * 1.05;
    } else l = 0.5 + mbCov(m2.y / 3.0, 0.55, 0.3, w / 3.0);
    // Each gallery is washed from its own row of downlights, and whole stretches differ.
    float st = m2.y / 3.0;
    float cove = mix(0.7 + 0.6 * smoothstep(0.2, 0.9, fract(st)), 1.0, smoothstep(0.3, 1.0, w / 3.0));
    float zone = 0.75 + 0.5 * lmN(vec2(m2.x / 20.0 + float(t) * 7.0, m2.y / 14.0));
    float dots = mbCov(m2.x / 2.75, 0.5, 0.08, w / 2.75) * mbCov(st, 0.8, 0.06, w / 3.0);
    l = l * cove * zone + dots * 0.8;
    float lobby = exp(-max(h - 10.0, 0.0) / 30.0);
    vec3 lamp = tpN1(vec3(1.0, 0.55, 0.22));
    vec3 coolL = tpN1(mix(TP_FLOOD, vec3(1.0, 0.9, 0.8), 0.5));
    float cool = TP_ATRCOOL * smoothstep(15.0, 50.0, h);
    float k;
    if (kind == 21) {
      // The slot above the atrium: a dark gap with a few small lights.
      vec2 cell = vec2(floor(m2.x / 3.0), floor(st));
      float on = step(0.72, lmH(cell + float(t) * 11.0));
      k = 0.05 + on * 0.9 * mbCov(m2.x / 3.0, 0.5, 0.3, w / 3.0);
      cool = 0.0;
    } else if (south) {
      k = 0.5 + 0.4 * lobby;
      cool *= 0.4;
    } else if (slot) {
      k = (0.3 + 0.6 * lobby) * (1.0 - 0.6 * smoothstep(35.0, 60.0, h));
      cool = min(1.0, cool * 1.5);
    } else {
      k = 0.3 + 0.4 * lobby;
    }
    // Columns standing inside the glass.
    if (kind == 20) {
      vec2 c2 = vec2(u0, h) + e.xy * 2.0;
      l *= 1.0 - 0.6 * mbCov(c2.x / 11.0, 0.5, 0.05, w / 11.0);
    }
    float frame = max(mbCov(uv.x / 2.75, 0.0, 0.025, tpFw.x / 2.75), mbCov(uv.y / 3.0, 0.0, 0.03, tpFw.y / 3.0));
    float F = 0.06 + 0.94 * pow(1.0 - nv, 5.0);
    vec3 c = mix(tpGlow(lamp * k, l), coolL * k * l * 0.6, cool) * TP_ATR;
    return c * (1.0 - 0.85 * frame) * (1.0 - 0.6 * F) + tpEnv(reflect(-Vw, Nw), h, 0.1) * F * 1.5 + vec3(0.003, 0.0035, 0.005);
  }

  if (kind == 21) {
    // Recessed crown storey: a continuous fitting under the hull over a dark recess.
    float yy = (h - ${f(TOP)}) / 4.0;
    float w = max(tpFw.y / 4.0, 0.02);
    bool lng = abs(N.z) > 0.5;
    float strip = tpBox(yy, 0.6, 0.95, w);
    float along = lng ? P.x : P.z;
    vec3 S = tpN1(TP_STRIP) * TP_STRIPK;
    float panes = mbCov(along / 1.8, 0.5, 0.45, max(tpFw.x, 0.05) / 1.8);
    float ends = lng ? 1.0 - smoothstep(24.0, 28.0, abs(P.x - ts)) : 0.3;
    return S * (strip * 0.9 + 0.12 * panes * yy * yy) * ends;
  }

  // Concrete and metal of the balconies, fins, props and rim.
  vec3 alb = vLmColor.rgb;
  TpM m = TpM(alb, max(t0.x, 0.3), t0.y);
  if (kind == 23 && h > 57.5 && h < 60.6 && P.x < 13.0) {
    // Canopy over the south entrance: soffit lit from the lobby, fascia under the wall wash.
    vec3 warmL = tpN1(vec3(1.0, 0.72, 0.48)) * TP_ATR;
    if (N.y < -0.5) return alb * warmL * (0.55 + 0.5 * mbCov(P.z / 4.0, 0.5, 0.3, max(px, 0.05) / 4.0));
    return alb * (tpN1(mix(TP_FLOOD, vec3(1.0, 0.85, 0.7), 0.5)) * 0.3 * TP_WALL + warmL * 0.12 * (1.0 - smoothstep(58.0, 60.0, h)));
  }
  if (h > 173.0) {
    if (h > 188.0) {
      // Fascia along the deck edge.
      m.alb *= 0.8; m.metal = 0.3; m.rough = 0.4;
      float gap = max(abs(P.x - ts) - 28.0, 0.0);
      vec3 L = tpN1(TP_HULLC) * TP_HULL * (0.2 + 0.1 * exp(-gap / 25.0));
      return m.alb * (L + E) * (1.0 - 0.5 * mbCov(P.x / 3.0, 0.0, 0.02, max(tpFw.x, 0.05) / 3.0));
    }
    // Props and the service core in the gap under the hull.
    bool core = t1.x < 2.5;
    vec3 L = tpHullLight(m, P, N, V);
    return L * (core ? 0.25 : 1.3) + m.alb * (E * 0.5 + tpN1(TP_STRIP) * TP_STRIPK * (core ? 0.02 : 0.2));
  }
  if ((kind == 22 && t0.y > 0.35) || (kind == 23 && P.z < 0.0)) {
    // Fin edges and transoms on the west face.
    TpM fm = TpM(vec3(0.25, 0.27, 0.3), 0.35, 0.8);
    vec2 g = vec2((P.x - ts + ${f(HALF)}) / (TP_BAY * 0.5), h / 3.0);
    return tpIbl(fm, Nw, Vw, E, h, under) * 0.8 + fm.alb * tpSpill(t, g, 0.6) * 0.05 + wqEdge(t, g, h, N);
  }
  if (kind == 22 && t0.y > 0.25) return alb * (E + tpLamp(0.4) * 0.08 * TP_ATR);
  // Balcony slabs and party walls.
  vec4 sc = tpSec(t, h);
  float depth = clamp(sc.w - P.z, 0.0, 2.2);
  vec2 g = vec2((P.x - ts - sh + ${f(HALF)}) / (TP_BAY * 0.5), h / 3.0);
  float grain = 0.9 + 0.2 * lmN(vec2(P.x * 0.8, h * 0.8 + P.z));
  m.alb = alb * grain; m.rough = 0.75; m.metal = 0.0;
  vec3 sp;
  if (N.y < -0.5) {
    // Soffit lit from the room below.
    sp = tpSpill(t + 3, g - vec2(0.0, 0.4), 1.2) * (0.25 + 0.5 * depth / 2.0);
  } else if (N.y > 0.5) {
    sp = tpSpill(t + 3, g + vec2(0.0, 0.4), 1.2) * (0.2 + 0.4 * depth / 2.0);
  } else if (abs(N.x) > 0.5) {
    sp = tpSpill(t + 3, g + vec2(sign(N.x) * 0.6, 0.0), 1.5) * (0.15 + 0.45 * depth / 2.0);
  } else {
    sp = tpSpill(t + 3, g, 2.0) * 0.05;
  }
  float ao = mix(1.0, 0.5, depth / 2.2) * under;
  // City light on the slab edges keeps the balcony grid readable between lit rooms.
  sp += wqBalcony(t, g, h, N, depth);
  return tpIbl(m, Nw, Vw, E * 1.6, h, ao) + m.alb * sp;
}
`;

export const TP_ALL = WQ_PARS + TP_PARS + WQ_BODY + TP_BODY;

/** Whether this fragment belongs to the towers or hull. */
export const TP_MINE = /* glsl */`
  bool tpMine = false;
  if (uTp[0].x > 0.5 && bayOn() > 0.0) {
    float th = vLmWorld.y - ${f(ORIGIN[1])};
    int k = bayKind;
    if (k <= 4 || k == 20 || k == 26) tpMine = true;
    else if (k == 21) tpMine = bayA.z < 0.5;
    else if (k == 22) tpMine = (t1.z < 0.01 && th > 2.0 && (t3.b > t3.r || t0.y > 0.25)) || (th > 173.0 && th < 192.5 && t1.x < 3.5 && abs(t1.y - 1.0) < 0.01) || (abs(t1.x - 2.0) < 0.01 && th > 170.0);
    else if (k == 23 && th > 57.5 && th < 60.6 && bayAlong() < 13.0 && bayAlong() > 0.0) tpMine = true;
    else if (k == 23 && th > 10.0 && th < 173.0 && t0.y > 0.35 && tpU.x < 0.5) {
      vec2 q = vLmWorld.xz - vec2(369.7, -288.9);
      float s = (0.729548 - atan(q.y, q.x)) * 538.0, d = length(q) - 538.0;
      int t = tpTower(s);
      tpMine = abs(tpU.y - 0.35) < 0.01 || (abs(s - tpPick(TP_TS, t) - tpPick(TP_SH, t)) < 31.0 && d > tpSec(t, th).w - 2.6);
    }
  }
`;

export const TP_LIT = /* glsl */`
  if (tpMine) {
    vec3 src = baySum();
    vec3 c = tpShade(bayKind, vLmUv, t0, t1, lmWorldN) * TP_GAIN;
    float ex = 1.0 / bayExp();
    totalEmissiveRadiance = mix(src, c * ex, bayOn());
    reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
    reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  }
`;
