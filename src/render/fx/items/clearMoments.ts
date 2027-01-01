/**
 * Clearer hits and blasts for the medium and low particle path. Each tier adds one readable layer,
 * the item's own debris carries the hit, and vapour stays low, short and inside the real hit radius.
 */
import * as THREE from 'three';
import { clamp, type Vec3 } from '../../../core/math';
import { Shape, type ParticleInit, type ShapeId } from '../lib';
import * as L from './brush';
import type { Brush, C } from './brush';

const TAU = Math.PI * 2;

/** Per-tier tuning: nudge, spin, crash, slam. */
export const TIERS = {
  flash: [1.5, 2.3, 3.4, 4.4],
  flashI: [5, 7, 9, 10],
  flashLife: [0.12, 0.15, 0.2, 0.25],
  rays: [3, 6, 10, 14],
  rayLen: [0.7, 1.2, 2.0, 2.8],
  sparks: [12, 24, 44, 64],
  speed: [7, 10, 14, 17],
  sparkLife: [0.3, 0.4, 0.52, 0.65],
  sparkSize: [0.06, 0.07, 0.085, 0.095],
  reach: [0.6, 0.9, 1.4, 1.8],
  debris: [0, 1, 1.5, 1.9],
  paint: [0, 0, 8, 14],
  dust: [0, 0, 9, 10],
  spill: [2.5, 4, 6.5, 8],
};
/** Longest life of any vapour from a crash. */
export const CRASH_LIFE = 0.48;
/** Longest life of blast mist. */
export const MIST_LIFE = 0.85;
/** Longest life of debris from a hit, and of debris beside the followed kart. */
export const DEBRIS_LIFE = 0.7, NEAR_DEBRIS_LIFE = 0.5;
/** Radius of the slam ring when no blast sets one. */
const SLAM_RADIUS = 4;

const SYRUP = [L.rgb(0.15, 0.6, 0.25), L.rgb(0.85, 0.18, 0.32), L.rgb(0.36, 0.17, 0.06)];
const SYRUP_LIGHT = [L.rgb(0.3, 1, 0.5), L.rgb(1, 0.35, 0.55), L.rgb(0.3, 0.62, 1)];
const GLINTS = [L.ICE, L.ICE, L.STEEL, L.rgb(0.55, 1, 0.68), L.rgb(1, 0.6, 0.7)];
const ICE_DEEP = L.rgb(0.3, 0.62, 1), COLD_MIST = L.rgb(0.72, 0.78, 0.84), ROAD = L.rgb(0.62, 0.59, 0.55);
const HUSK = L.rgb(0.36, 0.36, 0.08), RATTAN_PALE = L.rgb(0.72, 0.52, 0.24), WHITE = L.rgb(1, 0.86, 0.66);
const TOLL_SPARK = L.rgb(1, 0.22, 0.1), TOLL_CORE = L.rgb(1, 0.82, 0.72), ICE_BLUE = L.rgb(0.42, 0.62, 0.82);

/** Settings shared by every clear effect of one world. */
export interface ClearState {
  /** 1 normally, lower under reduced motion. */
  pulse: number;
}
export const clearState = new WeakMap<Brush, ClearState>();
const pulseOf = (b: Brush) => clearState.get(b)?.pulse ?? 1;

// ---------- emission ----------
const KEYS = 'vx vy vz cx cy cz carryDecay frame carryStretch shape lit life age size size1 color color1 intensity intensity1 alpha fadeIn fadeOut drag gravity wind turb floor bounce stretch maxStretch ax ay az nx ny nz rot spin aspect cover core param seed glow glowI push nearFade'.split(' ');
const P = { x: 0, y: 0, z: 0 } as ParticleInit & Record<string, unknown>;
let B: Brush;

/** Start one particle on the brush's floor and carrier. */
function at(b: Brush, s: ShapeId, x: number, y: number, z: number, carry = 0) {
  for (let i = 0; i < KEYS.length; i++) P[KEYS[i]] = undefined;
  B = b;
  P.shape = s; P.x = x; P.y = y; P.z = z; P.vx = P.vy = P.vz = 0; P.wind = 0;
  if (carry) { const v = b.vel; P.cx = v.x * carry; P.cz = v.z * carry; P.carryDecay = 1.2; }
  if (b.floor > -9e4) P.floor = b.floor;
  return P;
}
/** Ride with the kart's live velocity. */
function ride() { if (B.frame >= 0) P.frame = B.frame; else { P.cx = B.vel.x; P.cz = B.vel.z; P.carryDecay = 0; } return P; }
function vel(x: number, y: number, z: number) { P.vx = x; P.vy = y; P.vz = z; return P; }
function look(s0: number, s1: number, life: number, c: C, a = 1) { P.size = s0; P.size1 = s1; P.life = life; P.color = c; P.alpha = a; return P; }
function emit() { if ((P.alpha ?? 1) > 0.004) B.fx.spawn(P); }
function show() { if ((P.alpha ?? 1) > 0.004) B.fx.draw(P); }

/** Count that thins a little less than the brush does, so low quality keeps the shape of each tier. */
function count(b: Brush, n: number, min = 1) {
  if (n <= 0 || b.k <= 0) return 0;
  return Math.max(min, b.fx.count(n * Math.min(1, 0.9 * b.k ** 0.85)));
}

/** Speed that carries a particle `dist` metres in `life` seconds against `drag`. */
const reachSpeed = (dist: number, drag: number, life: number) => (Math.max(0, dist) * drag) / (1 - Math.exp(-drag * life));

/**
 * After dark, solid debris is drawn in the emissive batch at a steady, covered brightness in its own
 * colour, so it stays readable for its whole flight.
 */
function sheen(c: C, k = 1) {
  const n = B.night;
  if (n < 0.05) return;
  const s = P.shape;
  if (n > 0.5 && (s === Shape.Flake || s === Shape.Blade || s === Shape.Paper || s === Shape.Streak)) {
    const m = Math.max(c.r, c.g, c.b, 0.08), i = (1.25 * k * (0.45 + 0.75 * Math.min(0.8, m))) / m;
    P.lit = false; P.intensity = i; P.intensity1 = i * 0.6; P.cover = 2.4; P.core = 0.05;
    return;
  }
  P.glow = c; P.glowI = 1.6 * n * k;
}

/** Fade vapour that sits between the camera and the struck kart. */
function open(x: number, z: number, base: Vec3) {
  const cam = B.fx.cam;
  let cx = cam.x - base.x, cz = cam.z - base.z;
  const l = Math.hypot(cx, cz) || 1; cx /= l; cz /= l;
  const dx = x - base.x, dz = z - base.z, along = dx * cx + dz * cz, side = Math.abs(dx * cz - dz * cx);
  if (along < -0.3) return 1;
  return 0.35 + 0.65 * clamp((side - 0.5) / 1.1, 0, 1);
}
/** Fade vapour born close to the lens. */
const lens = (x: number, y: number, z: number) => clamp((Math.hypot(x - B.fx.cam.x, y - B.fx.cam.y, z - B.fx.cam.z) - 2.5) / 4, 0.25, 1);

/**
 * Pull toward the camera, in radii, that lifts the lower edge of a glow clear of the road.
 * Emissive glows have no soft contact with the floor, so a buried edge shows as a straight cut.
 */
function clearRoad(x: number, y: number, z: number, r: number, min: number) {
  const cam = B.fx.cam, h = y - B.floor, sunk = r - h;
  if (B.floor < -9e4 || sunk <= 0) return min;
  const d = Math.hypot(cam.x - x, cam.y - y, cam.z - z), f = sunk / Math.max(0.5, cam.y - B.floor + sunk);
  return Math.max(min, (f * d * 1.1) / r);
}

function flash(b: Brush, c: Vec3, col: C, size: number, i: number, life: number, lock = true, cue = false) {
  const k = pulseOf(b), s = size * (0.7 + 0.3 * b.mag) * (0.75 + 0.25 * k);
  at(b, Shape.Flash, c.x, c.y, c.z);
  if (lock) ride();
  look(s, s * 1.35, life, col);
  P.intensity = i * (0.5 + 0.5 * k) * (1 + 0.2 * b.night); P.cover = cue ? 0.4 : 0.15; P.core = 0.85; P.push = clearRoad(c.x, c.y, c.z, s * 0.5, 0.9); P.floor = undefined;
  if (cue) P.param = 1;
  emit();
}

/** A body of light around the flash core, for the heavier moments. */
function bloom(b: Brush, c: Vec3, col: C, size: number, a: number, life: number, lock = true, sharp = 5, cover = 0.06) {
  // Wider than tall, so less of it reaches the road.
  const asp = 1.3, h = size / 1.15;
  at(b, Shape.Glow, c.x, c.y, c.z);
  if (lock) ride();
  look(h * 0.55, h, life, col, a * pulseOf(b));
  P.intensity = 4 + 0.5 * b.night; P.intensity1 = 1; P.cover = cover; P.core = 0.7; P.param = sharp; P.fadeIn = 0; P.fadeOut = 0.2; P.aspect = asp;
  P.push = clearRoad(c.x, c.y, c.z, h * 0.5, 1); P.floor = undefined;
  emit();
}

function spill(b: Brush, g: Vec3, col: C, r: number, i: number, life: number, lock = false) {
  if (b.floor < -9e4) return;
  at(b, Shape.Glow, g.x, b.floor + 0.07, g.z);
  if (lock) ride();
  look(r * 1.6, r * 2, life, col);
  P.ny = 1; P.push = 0; P.intensity = i * (0.5 + b.night * 1.2) * (0.5 + 0.5 * pulseOf(b)); P.intensity1 = 0.03;
  P.cover = 0; P.core = 0.1; P.param = 3; P.fadeIn = 0;
  emit();
}

/** Flat ring whose bright line sits at radius `r`. */
const ringSize = (r: number, th: number) => (2 * r) / (0.92 - th);
function ring(b: Brush, g: Vec3, r0: number, r1: number, life: number, col: C, a: number, i: number, th = 0.07, lock = false) {
  at(b, Shape.Ring, g.x, b.floor + 0.08, g.z);
  if (lock) ride();
  look(ringSize(r0, th), ringSize(r1, th), life, col, a);
  P.ny = 1; P.push = 0; P.param = th; P.intensity = i; P.intensity1 = i * 0.3; P.cover = 0.35; P.core = 0.5; P.fadeOut = 0.35;
  emit();
}

// ---------- throwing matter off a contact ----------
/** Frame of the current throw. */
const T = { x: 0, y: 0, z: 0, ax: 0, az: -1, spread: 1, lean: 0.35, only: 0, out: 0, lock: false, carry: 0.7 };
const D = { x: 0, y: 0, z: 0 };
/** Fixed size scale for matter beside the followed kart, 0 elsewhere. */
let close = 0;
/** Pieces grow with distance and when fewer are spent. */
const scale = (b: Brush) => close || b.mag * b.bulk;
/** Size boost for debris of the current throw. */
let boost = 1;
/** Metres from the camera where debris starts to fade. */
const fadeAt = () => (close ? 4.2 : 8);

function aim(c: Vec3, away: Vec3 | null, carry: number, lock = false) {
  T.x = c.x; T.y = c.y; T.z = c.z; T.carry = carry; T.lock = lock; T.only = 0; T.out = 0; T.lean = 0.35;
  if (away) { T.ax = away.x; T.az = away.z; T.spread = 1; T.lean = 0.35; }
  else T.spread = 0;
}

/**
 * Direction for one piece. Most pieces fan out past both flanks of the kart and lean along the push,
 * so the hit reads from behind and leaves the body clear.
 */
function fan(b: Brush, lo: number, hi: number) {
  let a: number;
  if (!T.spread) a = b.r(0, TAU);
  else {
    const s = T.only || (b.fx.random() < 0.5 ? 1 : -1);
    const u = b.fx.random();
    // A few pieces carry straight on through the impact.
    const off = !T.only && u < T.lean * 0.6 ? b.r(0, 0.7) : T.only ? b.r(1.1, 1.9) : b.r(0.7, 2.3);
    a = Math.atan2(T.az, T.ax) + s * off;
  }
  const e = b.r(lo, hi), ce = Math.cos(e);
  D.x = Math.cos(a) * ce; D.z = Math.sin(a) * ce; D.y = Math.sin(e);
  // Matter thrown back against the kart's travel loses most of that, so it stays with the hit.
  const v = b.vel, sp = Math.hypot(v.x, v.z);
  if (T.spread && sp > 5) {
    const back = -(D.x * v.x + D.z * v.z) / sp;
    if (back > 0) { const m = T.only ? 1 : 0.6; D.x += (v.x / sp) * back * m; D.z += (v.z / sp) * back * m; }
  }
  return D;
}

function born(b: Brush, s: ShapeId, r: number) {
  const o = T.out;
  at(b, s, T.x + D.x * o + b.j(r), T.y + b.j(r), T.z + D.z * o + b.j(r), T.carry * b.r(0.95, 1.05));
  if (T.lock) ride();
  return P;
}

function sparks(b: Brush, n: number, speed: number, life: number, size: number, reach: number, c: C, c1: C, cue: boolean, lo = 0.05, hi = 1.0) {
  const night = b.night;
  for (let i = count(b, n, 3); i > 0; i--) {
    fan(b, lo, hi);
    born(b, Shape.Ember, 0.06);
    const heavy = b.fx.random() < 0.18, v = speed * (0.35 + 0.85 * b.fx.random()), sz = size * scale(b) * (heavy ? 1.6 : b.r(0.7, 1.2));
    vel(D.x * v, D.y * v + 1.2, D.z * v);
    look(sz, sz * 0.55, life * b.r(0.55, 1.3), c);
    P.color1 = c1; P.intensity = b.r(6, 11) * (1.2 - 0.2 * night); P.intensity1 = 1.5;
    P.param = cue ? 1 : 0; P.cover = cue ? 0.85 : 0.9; P.core = cue ? 0.6 : 0.8;
    P.gravity = 11; P.drag = 2; P.stretch = b.r(0.04, 0.08); P.maxStretch = reach * b.mag; P.carryStretch = 0.04;
    P.bounce = 0.4; P.carryDecay = T.lock ? 0 : 1;
    emit();
  }
}

/** Instant starburst of streaks in the plane facing the camera: the snap of the impact. */
function rays(b: Brush, c: Vec3, n: number, len: number, size: number, col: C, tail: C, cue: boolean) {
  const cam = b.fx.cam;
  let fx = c.x - cam.x, fz = c.z - cam.z; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
  const m = count(b, n, 3), off = b.r(0, TAU);
  for (let i = 0; i < m; i++) {
    // Uneven, mostly upward and sideways.
    const a = -0.3 + ((i + b.fx.random()) / m) * (Math.PI + 0.6) + (off - 3) * 0.05;
    let u = Math.cos(a); const w = Math.sin(a) * 0.85, d = b.j(0.6);
    if (T.only) { const o = T.only * (-T.az * -fz + T.ax * fx); u = Math.abs(u) * (o >= 0 ? 1 : -1); }
    const life = b.r(0.08, 0.16), v = (len * b.r(0.5, 1.5)) / life;
    at(b, Shape.Ember, c.x - fx * 0.3, c.y, c.z - fz * 0.3); ride();
    vel((-fz * u + fx * d) * v, w * v, (fx * u + fz * d) * v);
    look(size * b.mag * b.r(0.7, 1.2), size * 0.4 * b.mag, life, col);
    P.color1 = tail; P.intensity = 9; P.intensity1 = 2; P.param = cue ? 1 : 0; P.cover = 0.9; P.core = 0.8;
    P.gravity = 0; P.drag = 4; P.stretch = 0.09; P.maxStretch = len * 0.9; P.carryStretch = 0; P.floor = undefined; P.fadeOut = 0.4;
    emit();
  }
}

interface Bit { s: ShapeId; cols: readonly C[]; size: number; grow?: number; speed: number; life: number; lo?: number; hi?: number; up?: number; g?: number; drag?: number; asp?: number; turb?: number; param?: number; bounce?: number; r?: number; sheen?: number; a?: number; fout?: number; cap?: number }
function bits(b: Brush, n: number, o: Bit, k = 1, exact = 0) {
  for (let i = exact || count(b, n, n > 0 ? 2 : 0); i > 0; i--) {
    fan(b, o.lo ?? 0.1, o.hi ?? 1.1);
    born(b, o.s, o.r ?? 0.15);
    const v = o.speed * k * b.r(0.45, 1.15), sz = o.size * (close || (1 + (b.mag - 1) * 0.6) * b.bulk) * boost * b.r(0.7, 1.2), c = b.pick(o.cols);
    vel(D.x * v, D.y * v + (o.up ?? 1.5) * b.r(0.5, 1.3), D.z * v);
    const life = close ? Math.min(NEAR_DEBRIS_LIFE, o.life * b.r(0.65, 0.9)) : Math.min(o.cap ?? DEBRIS_LIFE, o.life * b.r(0.7, 1.2));
    look(sz, sz * (o.grow ?? 0.8), life, c, o.a ?? 1);
    P.gravity = o.g ?? 11; P.drag = o.drag ?? 1.2; P.aspect = o.asp; P.turb = o.turb; P.param = o.param; P.bounce = o.bounce ?? 0.3;
    P.fadeOut = o.fout ?? 0.65; P.carryDecay = T.lock ? 0 : 0.75; P.nearFade = fadeAt();
    sheen(c, o.sheen ?? 1);
    emit();
  }
}

function drops(b: Brush, n: number, c: C, speed: number, size: number, life = 0.5) {
  for (let i = count(b, n, 2); i > 0; i--) {
    fan(b, 0.2, 1.1);
    born(b, Shape.Streak, 0.1);
    const v = speed * b.r(0.5, 1.2), sz = size * b.mag * b.r(0.7, 1.3);
    vel(D.x * v, D.y * v + 1.5, D.z * v);
    look(sz, sz, life * b.r(0.7, 1.2), c, 0.95); P.nearFade = fadeAt();
    P.lit = true; P.gravity = 11; P.drag = 1; P.stretch = 0.04; P.maxStretch = 0.35 * b.mag; P.carryStretch = 0.04; P.fadeIn = 0; P.fadeOut = 0.7; P.bounce = -1;
    sheen(c);
    emit();
  }
}

function glints(b: Brush, n: number, cols: readonly C[], speed: number, size: number, life = 0.45) {
  for (let i = count(b, n, 2); i > 0; i--) {
    fan(b, 0, 1.2);
    born(b, Shape.Glint, 0.25);
    const v = speed * b.r(0.4, 1.2), sz = size * (close || b.mag) * b.r(0.7, 1.3);
    vel(D.x * v, D.y * v + 0.8, D.z * v);
    look(sz, sz * 0.4, life * b.r(0.6, 1.3), b.pick(cols));
    P.intensity = b.r(4, 7); P.gravity = 3; P.drag = 2.5; P.rot = b.j(0.6); P.param = b.r(0.5, 1); P.floor = undefined; P.fadeIn = 0.08; P.cover = 0.3;
    emit();
  }
}

const RATTAN: Bit = { s: Shape.Blade, cols: [L.RATTAN, RATTAN_PALE, L.TANGERINE], size: 0.46, asp: 0.24, speed: 8.5, life: 0.58, drag: 2.2, g: 11 };
const FIBRE: Bit = { s: Shape.Clippings, cols: [RATTAN_PALE, L.RATTAN], size: 0.7, grow: 1.4, speed: 6, life: 0.45, drag: 2.5, g: 6 };
const SAIL: Bit = { s: Shape.Flake, cols: [L.PINK, L.PINK, L.rgb(0.75, 0.3, 0.45), L.CHARCOAL], size: 0.38, asp: 0.6, speed: 8.5, life: 0.58, drag: 2.8, g: 8, turb: 3, bounce: 0 };
const SPAR: Bit = { s: Shape.Blade, cols: [RATTAN_PALE, L.CHARCOAL], size: 0.45, asp: 0.14, speed: 7.5, life: 0.55, drag: 1.4 };
const RIND: Bit = { s: Shape.Flake, cols: [HUSK, L.HUSK, L.rgb(0.45, 0.42, 0.12)], size: 0.3, asp: 0.75, speed: 7, life: 0.55, sheen: 1.3, lo: 0.3, hi: 1.2, up: 2.5, bounce: 0.25 };
const PULP: Bit = { s: Shape.Flake, cols: [L.FLESH, L.rgb(0.85, 0.7, 0.25)], size: 0.23, asp: 0.7, speed: 6.5, life: 0.52, lo: 0.3, hi: 1.2, up: 2.5, bounce: 0.1 };
const CRUMB: Bit = { s: Shape.Clods, cols: [HUSK, L.FLESH], size: 0.65, grow: 1.4, speed: 6, life: 0.45, up: 2 };
const SHARD: Bit = { s: Shape.Flake, cols: [L.FROST, ICE_BLUE, ...SYRUP], size: 0.16, asp: 0.6, speed: 5, life: 0.55, up: 2, sheen: 1.3 };
const GRAIN: Bit = { s: Shape.Droplets, cols: [L.FROST], size: 0.55, grow: 1.5, speed: 4, life: 0.4, drag: 2.5, g: 5, fout: 0.4 };
const SLIP: Bit = { s: Shape.Paper, cols: [L.PAPER], size: 0.24, asp: 0.5, param: 1, speed: 8, life: 0.75, cap: 0.9, drag: 3, g: 8, turb: 4, up: 1.5, fout: 0.6, bounce: 0, sheen: 0.6 };
const ROPE: Bit = { s: Shape.Blade, cols: [L.COBALT, L.rgb(0.2, 0.3, 0.75)], size: 0.22, asp: 0.2, speed: 4.5, life: 0.55 };
const BULBS = [L.BULB, L.GOLD, L.CREAM];
const paintCols: C[] = [L.GRIT, L.GRIT, L.CHARCOAL];
const PAINT: Bit = { s: Shape.Flake, cols: paintCols, size: 0.12, speed: 8, life: 0.55, up: 2, bounce: 0.4 };

function matter(b: Brush, item: string | null, k: number, push: number, paint?: C) {
  switch (item) {
    case 'takraw_ball': bits(b, 15 * k, RATTAN, push); bits(b, 6 * k, FIBRE, push); return;
    case 'homing_kite': bits(b, 14 * k, SAIL, push); bits(b, 6 * k, SPAR, push); return;
    case 'durian_trap':
      bits(b, 11 * k, RIND, push); bits(b, 11 * k, PULP, push); bits(b, 4 * k, CRUMB, push);
      drops(b, 10 * k, L.FLESH, 7 * push, 0.08);
      return;
    case 'ice_kacang': bits(b, 14 * k, SHARD, push); bits(b, 5 * k, GRAIN, push); glints(b, 12 * k, GLINTS, 5 * push, 0.5); return;
    case 'sky_toll': bits(b, 14 * k, SLIP, push); return;
    case 'tow_line': bits(b, 8 * k, ROPE, push); drops(b, 18 * k, L.WATER, 4.5 * push, 0.05); return;
    case 'showtime': glints(b, 14 * k, BULBS, 5 * push, 0.45); return;
    default:
      paintCols[0] = paint ?? L.GRIT;
      bits(b, 10 * k, PAINT, push);
  }
}

/** An item breaking apart away from a hit. */
export function shatter(b: Brush, item: string | null, p: Vec3, k = 1, carry = 0.6) {
  aim(p, null, carry);
  matter(b, item, k, 0.9);
}

// ---------- hits ----------
export interface HitOpts {
  item: string | null;
  /** The followed kart. */
  near: boolean;
  /** Share of the generic layers, lower when a blast already covers the moment. */
  share?: number;
  /** False when a blast draws the wide ring itself. */
  ring?: boolean;
  /** True when a Sky Toll strike draws the receipts. */
  blast?: boolean;
  /** Throw to one side only (+1 or -1 across the push). */
  only?: number;
  /** Share of the debris when one hit is split in two. */
  part?: number;
  /** The weaker flank of a hit split in two. */
  minor?: boolean;
}

const mid = new THREE.Vector3();

/** lv 0 nudge, 1 spin, 2 crash, 3 slam. `away` is the unit push from the source through the victim. */
export function hit(b: Brush, lv: number, c: Vec3, base: Vec3, away: Vec3, tint: C, paint: C, o: HitOpts) {
  const share = o.share ?? 1, part = o.part ?? 1, soft = o.near ? 0.6 : 1, cold = o.item === 'ice_kacang';
  const cue = lv === 0 || cold || o.item === 'sky_toll';
  const col = lv === 0 || cold ? tint : o.item === 'sky_toll' ? TOLL_SPARK : L.HOT;
  const tail = cold ? ICE_DEEP : o.item === 'sky_toll' ? L.CRIMSON : lv === 0 ? tint : L.EMBER;
  // A spin on low quality gets a little more, so it is not lost at speed.
  const lift = lv === 1 && !o.near && !cold && b.fx.density < 0.5 ? 1 : 0;
  // Blasts carry their own light, so hits inside them keep theirs brief.
  const brief = cold || o.blast ? 0.5 : 1, weak = o.minor ? 0.5 : 1;
  flash(b, c, col, TIERS.flash[lv] * soft * (0.6 + 0.4 * share) * (1 + 0.25 * lift) * weak * (brief < 1 ? 0.75 : 1), TIERS.flashI[lv], TIERS.flashLife[lv] * brief * (1 + 0.3 * lift), true, cue);
  if (!o.near && lv > 0 && brief === 1) bloom(b, c, col, TIERS.flash[lv] * 0.9 * (0.6 + 0.4 * share) * (1 + 0.2 * lift), 0.5 + lv * 0.15 + 0.15 * lift, TIERS.flashLife[lv] * (1.2 + 0.3 * lift));
  aim(c, away, 0.85, true);
  T.only = o.only ?? 0;
  if (!o.minor) rays(b, c, TIERS.rays[lv] * share * (o.near ? 0.6 : 1) * (1 + 0.6 * lift), TIERS.rayLen[lv] * (o.near ? 0.45 : 1) * (1 + 0.25 * lift), TIERS.sparkSize[lv] * (o.near ? 0.8 : 1.3) * (1 + 0.25 * lift), col, tail, cue);
  const grounded = base.y - b.floor < 2.5;
  if (grounded && !o.minor) spill(b, c, col, TIERS.spill[lv] * 0.5 * soft, (0.6 + lv * 0.3) * soft, 0.16 + lv * 0.07, true);
  close = o.near ? 0.8 : 0;
  sparks(b, TIERS.sparks[lv] * share * (o.near ? 0.75 : 1) * (1 + 0.6 * lift) * weak, TIERS.speed[lv] * (o.near ? 0.8 : 1), TIERS.sparkLife[lv] * (1 + 0.15 * lift), TIERS.sparkSize[lv] * (o.near ? 0.75 : 1) * (1 + 0.25 * lift), TIERS.reach[lv] * soft, col, tail, cue);
  close = 0;
  if (lv === 0) return;

  // A wider halo in the item's colour grows with the tier.
  if (share / part > 0.65 && !o.near) {
    const s = TIERS.flash[lv] * 0.9 * soft, y = Math.max(c.y, b.floor + 0.9);
    at(b, Shape.Glow, c.x, y, c.z); ride();
    look(s * 0.6, s, 0.12 + lv * 0.04, tint, (0.4 + lv * 0.12) * pulseOf(b));
    P.intensity = 4; P.intensity1 = 1; P.cover = 0; P.core = 0.4; P.param = 6; P.fadeIn = 0; P.aspect = 1.4;
    P.push = clearRoad(c.x, y, c.z, s * 0.5, 0.6); P.floor = undefined;
    emit();
  }

  // Debris beside the followed kart rides with it and leaves sideways, so it neither lags over the body nor nears the lens.
  aim(c, away, 0.97, o.near);
  T.only = o.only ?? 0; T.out = o.near ? 0.5 : 0.45; T.lean = 0.15;
  if (!o.near) { T.x += (base.x - c.x) * 0.5; T.z += (base.z - c.z) * 0.5; T.y += 0.1; }
  close = o.near ? 0.85 : 0; boost = 1 + 0.3 * lift;
  if (o.item !== 'sky_toll' || !o.blast) matter(b, o.item, TIERS.debris[lv] * (o.near ? 0.6 : 1) * part * (1 + 0.6 * lift), (0.85 + lv * 0.2) * (o.near ? 0.85 : 1), paint);
  if (lv >= 2) { paintCols[0] = paint; bits(b, TIERS.paint[lv] * share, PAINT, 0.7 + lv * 0.15); }
  close = 0; boost = 1;
  if (lv === 1) return;

  if (!o.blast) b.light(c, col, 6 + lv * 3, 0.2 + lv * 0.03, 7);

  if (!grounded) return;

  // One short burst of dust thrown out to both sides, gone within half a second.
  const n = count(b, TIERS.dust[lv] * share, 2), a0 = Math.atan2(away.z, away.x);
  for (let i = 0; i < n; i++) {
    const s = o.only || (i % 2 ? 1 : -1), a = a0 + s * b.r(0.5, 2.3), dx = Math.cos(a), dz = Math.sin(a);
    const r = b.r(0.6, 1.0), x = base.x + dx * r, z = base.z + dz * r, y = Math.max(b.floor, base.y - 0.5) + b.r(0.35, 0.7);
    const v = b.r(5, 9) * (lv === 3 ? 1.3 : 1), grow = b.r(1.3, 1.8) * (lv === 3 ? 1.2 : 1);
    at(b, Shape.Billow, x, y, z); ride();
    vel(dx * v, b.r(0.3, 1.4), dz * v);
    look(0.6, grow, b.r(0.38, CRASH_LIFE), ROAD, (0.75 + 0.3 * b.night) * (o.near ? 0.7 : 1) * open(x + dx * 0.6, z + dz * 0.6, base) * b.thin(x, y, z, grow) * lens(x, y, z));
    P.drag = 6; P.gravity = 0; P.aspect = 1.6; P.rot = b.j(0.3); P.spin = 0; P.param = 0.8; P.core = 1; P.fadeIn = 0.03; P.fadeOut = 0.35;
    P.floor = b.floor - 0.3; P.glow = col; P.glowI = 0.12 + 0.25 * b.night;
    emit();
  }
  if (lv < 3) return;

  mid.set(base.x, b.floor, base.z);
  if (o.ring !== false) slamRing(b, mid, SLAM_RADIUS, L.HOT, soft, true);
}

/** The one wide ring: a pressure front and a low roll of dust, both ending at radius `r`. */
function slamRing(b: Brush, g: Vec3, r: number, col: C, soft: number, lock: boolean) {
  ring(b, g, 0.8, r, 0.4, col, 0.6 * soft, 3.5 * (0.6 + 0.4 * pulseOf(b)), 0.14, lock);
  at(b, Shape.Ripple, g.x, g.y + 0.1, g.z);
  if (lock) ride();
  look(2, (2 * r) / 0.85, 0.55, L.AIR, 0.55 * soft);
  P.ny = 1; P.push = 0; P.param = 0.16; P.fadeIn = 0; P.fadeOut = 0.3; P.glow = col; P.glowI = 0.2;
  emit();
  const n = count(b, 26, 12), off = b.r(0, TAU);
  for (let i = 0; i < n; i++) {
    const a = off + ((i + b.fx.random() * 0.7) / n) * TAU, dx = Math.cos(a), dz = Math.sin(a);
    const h = b.r(0.9, 1.2), asp = 2.2, half = h * asp * 0.5, life = b.r(0.5, 0.7), r0 = 1.0;
    const v = reachSpeed((r - half * 0.7 - r0) * b.r(0.85, 1), 5, life), x = g.x + dx * r0, z = g.z + dz * r0, y = g.y + 0.35;
    at(b, Shape.Billow, x, y, z);
    if (lock) ride();
    vel(dx * v, 0.3, dz * v);
    look(0.5, h, life, i % 3 ? ROAD : L.AIR, (0.6 + 0.25 * b.night) * soft * b.thin(x + dx, y, z + dz, 1.5) * lens(x, y, z));
    P.drag = 5; P.gravity = 0; P.aspect = asp; P.rot = 0; P.spin = 0; P.param = 1; P.core = 1; P.fadeIn = 0.04; P.fadeOut = 0.35; P.floor = g.y - 0.4;
    P.glow = col; P.glowI = 0.15 + 0.15 * b.night;
    emit();
    // Air racing outward along the road.
    const l3 = b.r(0.2, 0.3), v3 = reachSpeed(r - 0.8, 5, l3);
    at(b, Shape.Streak, g.x + dx * 0.8, g.y + b.r(0.1, 0.5), g.z + dz * 0.8);
    if (lock) ride();
    vel(dx * v3, 0.3, dz * v3); look(0.1 * b.mag, 0.05, l3, i % 2 ? col : WHITE, 0.8 * soft);
    P.intensity = 3; P.cover = 0.5; P.drag = 5; P.stretch = 0.08; P.maxStretch = 1.8; P.carryStretch = 0; P.fadeIn = 0; P.floor = undefined;
    emit();
    if (i % 2) continue;
    const l2 = b.r(0.35, 0.5), v2 = reachSpeed((r - 1.6) * b.r(0.7, 1), 3, l2);
    at(b, Shape.Clods, g.x + dx, g.y + 0.2, g.z + dz);
    if (lock) ride();
    vel(dx * v2, b.r(1.5, 3.5), dz * v2);
    look(0.5 * b.mag, 0.9 * b.mag, l2, L.GRIT);
    P.drag = 3; P.gravity = 10;
    emit();
  }
}

// ---------- blasts ----------
const c3 = new THREE.Vector3();

/** Low mist creeping out from `g` and stopping inside radius `r`. */
function creep(b: Brush, g: Vec3, n: number, r0: number, r: number, h: number, a: number, life: number, col: C, glow: C, gi: number, min = 4) {
  const m = count(b, n, min), off = b.r(0, TAU);
  for (let i = 0; i < m; i++) {
    const ang = off + ((i + b.fx.random() * 0.8) / m) * TAU, dx = Math.cos(ang), dz = Math.sin(ang);
    const hh = h * b.r(0.8, 1.15), asp = 2.8, half = hh * asp * 0.5, l = Math.min(MIST_LIFE, life * b.r(0.75, 1.1));
    const end = (r - half * 0.8) * b.r(0.55, 1), v = reachSpeed(end - r0, 3.5, l), x = g.x + dx * r0, z = g.z + dz * r0, y = g.y + hh * 0.3;
    at(b, Shape.Billow, x, y, z);
    vel(dx * v, 0, dz * v);
    look(hh * 0.5, hh, l, col, a * (1 + 0.4 * b.night) * b.thin(x + dx * 1.5, y, z + dz * 1.5, 2) * lens(x, y, z));
    P.drag = 3.5; P.gravity = 0; P.aspect = asp; P.rot = 0; P.spin = 0; P.param = 0.3; P.core = 0.9; P.fadeIn = 0.08; P.fadeOut = 0.35;
    P.floor = g.y - 0.4; P.glow = glow; P.glowI = gi;
    emit();
  }
}

export function iceLand(b: Brush, g: Vec3) {
  creep(b, g, 6, 0.4, 2.2, 0.4, 0.35, 0.55, COLD_MIST, L.ICE, 0.05 + b.night * 0.08, 3);
  aim(c3.set(g.x, g.y + 0.5, g.z), null, 0);
  bits(b, 8, SHARD, 0.6);
}

export function iceBlast(b: Brush, g: Vec3, inner: number, outer: number) {
  const c = c3.set(g.x, g.y + 0.8, g.z), gi = 0.08 + b.night * 0.3, pulse = pulseOf(b);
  const mine = Math.hypot(g.x - b.hero.x, g.z - b.hero.z) < outer, soft = mine ? 0.7 : 1;
  flash(b, c, L.ICE, 6.5 * soft, 12, 0.12, false);
  bloom(b, c, ICE_DEEP, inner * 1.8 * soft, 0.7, 0.14, false, 6, 0.1);
  spill(b, g, L.ICE, outer, 1.1, 0.3);
  b.light(mid.set(g.x, g.y + 1.5, g.z), L.ICE, 14 * (0.6 + 0.4 * pulse), 0.25, 14);
  // The warning's edge carries on as a front racing out to the outer radius.
  ring(b, g, inner * 0.6, outer, 0.32, L.ICE, 0.8, 3 * (0.6 + 0.4 * pulse), 0.06);

  // Frost over the spin zone, melting back quickly.
  at(b, Shape.Frost, g.x, g.y + 0.05, g.z);
  look(inner * 1.2, inner * 2.4, 1.05, L.FROST, 0.8);
  P.ny = 1; P.push = 0; P.core = 0.9; P.fadeIn = 0.03; P.fadeOut = 0.4; P.glow = L.ICE; P.glowI = gi; P.param = 0.8;
  emit();

  // A quick hollow dome of glittering grains that stalls at the spin radius.
  const n = count(b, 170, 40);
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, h = ((i * 0.618) % 1) * 0.9 + 0.05, ce = Math.sqrt(1 - h * h);
    const dx = Math.cos(a) * ce, dz = Math.sin(a) * ce, life = b.r(0.45, 0.75), v = reachSpeed((inner + 0.4) * b.r(0.9, 1.15), 6, life);
    const x = g.x + dx * 0.4, y = g.y + 0.3 + h * 0.4, z = g.z + dz * 0.4, kind = i % 5;
    if (kind === 0 || kind === 3) {
      const col = kind === 0 ? (i % 2 ? ICE_BLUE : L.FROST) : SYRUP[(i / 5 | 0) % 3], sz = b.r(0.22, 0.36) * b.mag;
      at(b, Shape.Flake, x, y, z); vel(dx * v, h * v, dz * v); look(sz, sz * 0.6, life, col);
      P.fadeOut = 0.6; P.aspect = 0.6; if (b.night > 0.5) sheen(col, 1.3); else { P.glow = kind === 0 ? L.ICE : col; P.glowI = kind ? 0.6 : 0.3; }
    } else if (kind === 1 || kind === 4) {
      at(b, Shape.Ember, x, y, z); vel(dx * v, h * v, dz * v); const sc = kind === 1 ? L.ICE : SYRUP_LIGHT[(i / 5 | 0) % 3];
      look(0.11 * b.mag, 0.05, life * 0.75, sc);
      P.color1 = kind === 1 ? ICE_DEEP : sc; P.intensity = 7; P.param = 1; P.cover = 0.75; P.core = 0.7; P.stretch = 0.06; P.maxStretch = 1.8;
    } else {
      at(b, Shape.Glint, x, y, z); vel(dx * v, h * v, dz * v); look(b.r(0.6, 1.0) * b.mag, 0.25, life, b.pick(GLINTS));
      P.intensity = 7; P.rot = b.j(0.5); P.fadeIn = 0.05; P.cover = 0.45; P.floor = undefined;
    }
    P.drag = 6; P.gravity = 7; P.push = -1;
    emit();
  }
  // Clusters of fine ice on the same shell, and a brief veil that gives the dome its body.
  for (let i = count(b, 22, 8); i > 0; i--) {
    const a = b.r(0, TAU), h = b.r(0.1, 0.9), ce = Math.sqrt(1 - h * h), life = b.r(0.4, 0.6), v = reachSpeed(inner - 1, 6, life);
    const dx = Math.cos(a) * ce, dz = Math.sin(a) * ce;
    at(b, Shape.Droplets, g.x + dx * 0.5, g.y + 0.5, g.z + dz * 0.5); vel(dx * v, h * v, dz * v);
    look(1.0, 2.0, life, i % 3 ? L.FROST : SYRUP[(i / 3) % 2], 0.9);
    P.drag = 6; P.gravity = 6; P.fadeIn = 0; P.fadeOut = 0.45; P.glow = L.ICE; P.glowI = gi * 2; P.push = -1;
    emit();
    if (i % 2) continue;
    const l2 = b.r(0.14, 0.2), v2 = reachSpeed(inner - 1.4, 7, l2);
    at(b, Shape.Haze, g.x + dx * 0.5, g.y + 0.6, g.z + dz * 0.5); vel(dx * v2, h * v2, dz * v2);
    look(1.0, 2.2, l2, COLD_MIST, 0.25 * soft);
    P.drag = 7; P.gravity = 2; P.fadeIn = 0.05; P.fadeOut = 0.3; P.glow = L.ICE; P.glowI = gi * 2; P.push = -1;
    emit();
  }
  // Grains skimming out to the edge of the outer zone.
  const m = count(b, 30, 12);
  for (let i = 0; i < m; i++) {
    const a = ((i + b.fx.random()) / m) * TAU, life = b.r(0.35, 0.5), v = reachSpeed((outer - 0.6) * b.r(0.85, 1), 6, life);
    at(b, Shape.Ember, g.x + Math.cos(a) * 0.5, g.y + b.r(0.1, 0.4), g.z + Math.sin(a) * 0.5);
    vel(Math.cos(a) * v, 0.3, Math.sin(a) * v); look(0.08 * b.mag, 0.04, life, L.ICE, 1);
    P.color1 = ICE_DEEP; P.intensity = 6; P.param = 1; P.cover = 0.7; P.stretch = 0.06; P.maxStretch = 1.8; P.drag = 6; P.gravity = 1; P.push = -1;
    emit();
  }
  // Mist sinks and creeps outward below wheel height: dense in the spin zone, thin beyond it.
  creep(b, g, 20, 0.5, inner, 0.95, 0.75 * soft, 0.8, COLD_MIST, L.ICE, gi, 8);
  creep(b, g, 16, inner * 0.7, outer, 0.75, 0.45 * soft, 0.7, COLD_MIST, L.ICE, gi * 0.7, 6);
  // Shards and syrup.
  aim(c, null, 0);
  bits(b, 22, { ...SHARD, size: 0.3, speed: 8, life: 0.7, cap: 0.85, lo: 0.3, hi: 1.1, drag: 1.8, r: 0.4 });
}

export function tollStrike(b: Brush, g: Vec3, top: Vec3, r: number) {
  const c = c3.set(g.x, g.y + 0.9, g.z), mine = Math.hypot(g.x - b.hero.x, g.z - b.hero.z) < 3, soft = mine ? 0.55 : 1, pulse = pulseOf(b);
  const h = Math.max(2, top.y - g.y - 0.8), calm = 0.5 + 0.5 * pulse;
  // A tight white-hot core inside a brief red glow.
  flash(b, c, TOLL_CORE, 4.5 * soft, 16, 0.12, true);
  bloom(b, c, L.CRIMSON, r * 1.5 * soft, 0.7 * soft, 0.12, true, -6, 0.08);
  spill(b, g, L.CRIMSON, r, 1.6 * soft, 0.4, true);
  b.light(mid.set(g.x, g.y + 1.5, g.z), L.CRIMSON, 14 * (0.6 + 0.4 * pulse), 0.3, 12);
  // The strike itself: one sharp bolt from the gantry down to the roof of the kart.
  const drop = Math.max(1, h - (mine ? 2 : 1.1));
  at(b, Shape.Glow, g.x, g.y + h + 0.3, g.z); ride(); look(1.1 * soft, 0.3, 0.14, TOLL_CORE, 1);
  P.ax = 0; P.ay = -drop; P.az = 0; P.intensity = 14 * calm; P.intensity1 = 3; P.cover = 0.5; P.core = 1; P.param = 6; P.fadeIn = 0; P.fadeOut = 0.4; emit();
  at(b, Shape.Glow, g.x, g.y + h + 0.3, g.z); ride(); look(2.6 * soft, 1.2, 0.14, L.CRIMSON, 0.8 * soft * calm);
  P.ax = 0; P.ay = -drop; P.az = 0; P.intensity = 4; P.intensity1 = 1; P.cover = 0.5; P.core = 0.4; P.param = -4; P.fadeIn = 0; P.fadeOut = 0.3; emit();
  if (!mine) for (let i = 0; i < 3; i++) {
    const a = b.r(0, TAU), o = i ? 1.1 : 0;
    at(b, Shape.Arc, g.x + Math.cos(a) * o, g.y + h + 0.3, g.z + Math.sin(a) * o); ride();
    look(i ? 1.3 : 1.8, i ? 1.3 : 1.8, i ? 0.12 : 0.16, i ? TOLL_SPARK : TOLL_CORE, calm);
    P.ax = -Math.cos(a) * o * 0.6; P.ay = -drop; P.az = -Math.sin(a) * o * 0.6; P.intensity = 9; P.param = 0.7; P.cover = 0.6; P.core = 1; emit();
  }
  // Downwash: streaks of air driven down around the kart, clear of its middle.
  for (let i = count(b, 20 * soft, 6); i > 0; i--) {
    const a = b.r(0, TAU), d = b.r(1.1, 2.6), life = b.r(0.14, 0.22), v = (h - 1) / life;
    at(b, Shape.Streak, g.x + Math.cos(a) * d, g.y + h - b.r(0, 1.5), g.z + Math.sin(a) * d); ride();
    vel(Math.cos(a) * 3, -v * b.r(0.7, 1), Math.sin(a) * 3); look(0.16 * b.mag, 0.08, life, i % 3 ? L.CRIMSON : L.STEEL, soft);
    P.intensity = 5; P.cover = 0.7; P.stretch = 0.08; P.maxStretch = 2.5; P.carryStretch = 0; P.fadeIn = 0; P.fadeOut = 0.5; P.floor = undefined;
    emit();
  }
  slamRing(b, g, r, L.CRIMSON, soft, true);
  aim(c, null, 0.85, true);
  sparks(b, 28 * soft, 15, 0.5, 0.08, 1.6, TOLL_SPARK, L.CRIMSON, true, 0, 0.4);
  // Receipts shaken out of the gantry and blown out from the road.
  close = mine ? 0.7 : 0;
  aim(mid.set(top.x, top.y - 0.6, top.z), null, 0.95, mine);
  bits(b, 22 * soft, { ...SLIP, speed: 11, r: 1.6, lo: -0.4, hi: 0.3, up: 0.5 });
  aim(c.setY(g.y + 0.7), null, 0.95, mine); T.out = 1;
  bits(b, 28 * soft, { ...SLIP, speed: 13, lo: 0.1, hi: 0.6 });
  close = 0;
}

// ---------- lingering ----------
/** A few sparks scraped off the road while a crashed kart slides. */
export function scrape(b: Brush, p: Vec3, lv: number) {
  aim(p, null, 0.8);
  sparks(b, lv === 3 ? 6 : 4, 5, 0.28, 0.04, 0.6, L.HOT, L.EMBER, false, 0.1, 0.7);
}

const SHED: Record<string, Bit> = { takraw_ball: RATTAN, homing_kite: SAIL, ice_kacang: SHARD };
/** One loose piece shed by a kart just after the hit. */
export function shed(b: Brush, item: string, p: Vec3) {
  aim(p, null, 0.8);
  const o = item === 'durian_trap' ? (b.fx.random() < 0.5 ? RIND : PULP) : SHED[item];
  boost = 0.75;
  if (o) bits(b, 1, o, 0.5, 1);
  boost = 1;
}

/** Low wisp of cold air at a point on the fuse ring. */
export function wisp(b: Brush, x: number, y: number, z: number, vx: number, vz: number, a: number) {
  at(b, Shape.Billow, x, y + 0.15, z); vel(vx, 0, vz);
  look(0.3, 0.5, 0.7, COLD_MIST, a * b.thin(x, y, z, 1.2) * lens(x, y, z));
  P.drag = 2; P.gravity = 0; P.aspect = 2.8; P.rot = 0; P.spin = 0; P.param = 0.3; P.core = 0.8; P.fadeIn = 0.25; P.fadeOut = 0.4;
  P.floor = y - 0.4; P.glow = L.ICE; P.glowI = 0.04 + b.night * 0.08;
  emit();
}

export function glint(b: Brush, x: number, y: number, z: number, size: number) {
  at(b, Shape.Glint, x, y, z); vel(0, 0.4, 0); look(size, size * 0.3, 0.35, L.ICE);
  P.intensity = 6; P.floor = undefined; P.cover = 0.35; P.rot = b.j(0.5);
  emit();
}

/** Crystals clinging to a caught kart for this frame. */
export function crystal(b: Brush, x: number, y: number, z: number, i: number, a: number, tw: number) {
  at(b, Shape.Flake, x, y + (i % 3) * 0.08, z); look(0.2 * b.mag, 0, 1, L.ICE, a);
  P.lit = false; P.intensity = 1.6; P.cover = 0.6; P.core = 0.5; P.seed = (i * 0.061) % 1; P.rot = i; P.floor = undefined; P.aspect = 0.6;
  show();
  if (tw > 0.2 && i % 2 === 0) {
    at(b, Shape.Glint, x, y + 0.12, z); look(0.55 * b.mag, 0, 1, L.ICE, a * tw);
    P.intensity = 5; P.rot = i; P.floor = undefined; P.push = 0.5; P.cover = 0.3;
    show();
  }
}

/** Boundary on the road for this frame, its line centred on radius `r` and `w` metres thick. */
export function mark(b: Brush, x: number, y: number, z: number, r: number, w: number, col: C, a: number, i: number, n: Vec3) {
  const th = clamp(w / (r + w), 0.02, 0.4);
  at(b, Shape.Ring, x, y + 0.1, z); look(ringSize(r, th), 0, 1, col, a);
  P.param = th;
  P.nx = n.x; P.ny = n.y; P.nz = n.z; P.push = 0; P.intensity = i; P.cover = 0.9 + 1.2 * b.night; P.core = 0.4;
  show();
}
