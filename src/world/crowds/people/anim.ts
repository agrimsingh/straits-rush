/** Maps a CrowdBuffer slot to rows of the baked bone texture. Node-safe. */
import { CLIP, FLAG } from '../shared/contract';
import { AW, SEAT_LEVELS, type AnimBank, type ClipInfo } from './clips';
import { cycleLength, GAITS, VARYING, type GaitName } from './gait';
import type { Look } from './looks';
import { P } from './parts';

export interface Track {
  uid: number; phase: number; travel: number; L: number; side: number; lod: number; seen: number;
  /** Smoothed speed, forward acceleration with its spring rate, smoothed turn rate, and whether a walk is under way. */
  vel: number; acc: number; accV: number; yawRate: number; going: number; clock: number;
  /** Cycles walked, and the offset in rows to this gait's second take (0 = none). */
  strides: number; alt: number;
  /** How far the drawn body trails the heading in a turn. */ lag: number;
}
export const newTrack = (): Track => ({ uid: 0xffffffff, phase: 0, travel: 0, L: 1.3, side: 0, lod: 3, seen: -1, vel: 0, acc: 0, accV: 0, yawRate: 0, going: 0, clock: 0, strides: 0, alt: 0, lag: 0 });

const has = (L: Look, p: number) => (L.mask & (1 << p)) !== 0;
/** A stable per-person number in 0..1, independent of the idle slot. */
const whim = (L: Look, k: number) => { const x = L.phase * k + L.idle * 0.137; return x - Math.floor(x); };
function walkOf(L: Look): GaitName {
  const r = whim(L, 17.31);
  if (L.gait === 2) return r < 0.25 && !L.carry && !has(L, P.pack) && !has(L, P.tote) && !L.calm ? 'stiff2' : 'stiff';
  if (L.outfit === 'child') return 'child';
  if (L.carry) return 'bag';
  if (has(L, P.tote) && r < 0.7) return 'tote';
  if (has(L, P.pack)) return 'pack';
  // Build and frame shift the odds; every group overlaps.
  if (r < (L.girth - 0.3) * 1.1) return 'heavy';
  if (L.calm) return 'walk';
  if (L.outfit === 'kit') return 'walk3';
  const q = whim(L, 5.77) + (L.female ? 0.1 : -0.1);
  return q > 0.75 ? 'walk2' : q < 0.2 ? 'walk3' : L.gait === 1 ? 'walk2' : 'walk';
}
export function gaitFor(clip: number, L: Look, wet = false): GaitName {
  if (wet && clip === CLIP.walk && L.gait !== 2 && !L.calm) return 'hurry';
  if (clip === CLIP.run) return 'run';
  if (clip === CLIP.stairsUp) return 'stairsUp';
  if (clip === CLIP.stairsDown) return 'stairsDown';
  return walkOf(L);
}

// Variant tables are indexed by a slot 0..9. Each table keeps distinctive poses in separate slots so that
// neighbours given different slots look different.
const LOOKS = ['look', 'stand1', 'look2', 'stand3', 'look3', 'stand8', 'stand7', 'stand6', 'look2M', 'look3M'];
const STANDS = ['stand', 'stand1', 'stand2', 'stand3', 'stand7', 'stand8', 'stand4', 'stand5', 'stand6', 'stand9'];
const QUEUES = ['queue', 'stand9', 'queue2', 'wait', 'queue', 'queueM', 'stand9M', 'queue2M', 'phone2', 'queueM'];
// A hawker table: some bent over their bowls, others talking, resting on their elbows or sitting back.
const EATS = ['eat', 'eat2', 'eat4', 'eat5', 'eat3', 'eat6', 'eat7', 'eat8', 'eat4M', 'eat6'];
const DRINKS = ['drink', 'drink2', 'drink3'];
const SITPHONES = ['sitphone', 'sitphone2', 'sitphone3'];
const WORKS = ['work', 'work2', 'work3', 'work', 'work2'];
const WAITS = ['wait', 'stand9', 'phone', 'stand1', 'stand7M', 'waitM', 'stand3', 'stand8', 'stand6M', 'standHip'];
const TALKS = ['talk', 'talk2', 'talk2M', 'talk3', 'talkM', 'talk2', 'talk3M', 'talk2M', 'talk3', 'talkM'];
const PHOTOS = ['photo', 'photo2', 'photo', 'photo3', 'photo2', 'photo', 'photo3', 'photo2', 'photo', 'photo3'];
const SITS = ['sit', 'sit2', 'sit3', 'sitBag', 'sit4', 'sitM', 'sit4M', 'sit3', 'sit2M', 'sitBag'];
const POCKETS: Record<string, string> = { stand2: 'stand3M', stand6: 'stand9M', stand6M: 'stand7' };
/** Poses that read alike from a distance, whichever table they come from. */
const FAMILY: Record<string, number> = { stand: 0, stand1: 1, stand2: 2, stand3: 3, look: 3, calm: 3, stand4: 4, stand5: 5, wait: 5, look2: 5, stand6: 6, stand7: 7, stand8: 8, queue: 8, look3: 9, phone: 10, standStrap: 11, standTote: 11, talk: 12, talk2: 13, talk3: 14,
  stand9: 15, queue2: 4, phone2: 10, standHip: 14, cheer: 17, cheer4: 17, cheer2: 18, cheer3: 19, cheer6: 20, clap: 21, clap2: 21, film: 22, film2: 22, sitCheer: 23, sitCheer2: 24, sitClap: 25, sitFilm: 26, sitLean: 27,
  watch: 28, watch2: 29, watch3: 5, watch4: 4, watch5: 30, watch6: 31, watch7: 3, sitWatch: 28, sitTalk: 29, sitBack: 30, eat: 17, eat3: 17, eat2: 18, eat8: 19, eat4: 20, eat5: 21, eat6: 22, eat7: 23, drink: 24, drink2: 25, drink3: 26, sitphone: 27, sitphone2: 28, sitphone3: 29 };
const famCache = new Map<string, number>();
export function familyOf(name: string) { let f = famCache.get(name); if (f === undefined) { f = FAMILY[name.endsWith('M') ? name.slice(0, -1) : name] ?? -1; famCache.set(name, f); } return f; }
const bagged = (i: number) => (i % 2 ? 'standBag2' : 'standBag');
const hasPockets = (L: Look) => L.skirtLen === 0 && L.gait !== 2 && L.outfit !== 'child';
/** Clips whose variant may change while the person keeps standing. */
export const SHIFTS = (clip: number, L: Look) => !L.fan && !L.calm && !L.carry && (clip === CLIP.stand || clip === CLIP.look || clip === CLIP.wait || clip === CLIP.watch);
/** Clips spread over variants, where neighbours should differ. */
export const VARIED = new Uint8Array(64);
for (const c of [CLIP.stand, CLIP.look, CLIP.wait, CLIP.talk, CLIP.photo, CLIP.selfie, CLIP.sit, CLIP.queue, CLIP.cheer, CLIP.clap, CLIP.watch, CLIP.sitCheer, CLIP.eat, CLIP.drink, CLIP.sitphone, CLIP.work, CLIP.phone, CLIP.hold]) VARIED[c] = 1;
// Spectator variants. Most of a real stand watches calmly even when karts pass, so only some fans answer a
// call to cheer. Each fan's temperament is fixed per person, which keeps the shares steady however slots fall.
const CHEER = ['cheer2', 'cheer', 'cheer3', 'cheer6', 'cheer4', 'cheer2M', 'cheer', 'cheer3M', 'cheer4', 'cheer6'];
const CLAP = ['clap', 'clap2', 'cheer3', 'clap2', 'clap', 'clap2', 'clap', 'cheer2M', 'clap2', 'clap'];
const WATCH = ['watch', 'watch2', 'watch4', 'watch5', 'watch6', 'watch7', 'watch3', 'watch2M', 'stand6', 'watchM'];
const SIT_FAN = ['sitWatch', 'sitLean', 'sit', 'sitTalk', 'sitBack', 'sit3', 'sitM', 'sit2', 'sitLeanM', 'sitTalkM'];
const SIT_CHEER = ['sitCheer', 'sitCheer2', 'sitCheer', 'sitCheer2M', 'sitCheer2'];
/** 0..1, lowest for the keenest fans. */
function mood(L: Look) {
  let h = Math.imul(Math.floor(L.phase * 16777216) ^ (L.idle * 40503), 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13;
  return (h >>> 0) / 4294967296 - (L.outfit === 'child' ? 0.08 : 0);
}
function standingFan(L: Look, i: number, keen: string[]) {
  const m = mood(L);
  return m < 0.18 ? keen[i]! : m < 0.28 ? (i % 2 ? 'clap2' : 'clap') : m < 0.42 ? (i % 3 === 2 ? 'film2' : 'film') : WATCH[i]!;
}
function seatedFan(L: Look, i: number, keen: boolean) {
  const m = mood(L);
  if (keen && m < 0.16) return SIT_CHEER[i % 5]!;
  if (keen && m < 0.26) return 'sitClap';
  return m >= 0.26 && m < 0.38 ? 'sitFilm' : SIT_FAN[i]!;
}
export function clipFor(bank: AnimBank, name: string, clip: number, L: Look, side: number, flags: number, slot = L.idle, wet = false): ClipInfo {
  let k = name;
  if (wet && !L.carry && !L.calm && (clip === CLIP.stand || clip === CLIP.look || clip === CLIP.wait || clip === CLIP.queue || clip === CLIP.talk || clip === CLIP.watch)) return bank.clips.hunch!;
  const busy = (flags & FLAG.umbrella) !== 0;
  const i = slot, mir = i >= 5;
  if (clip === CLIP.stand && L.fan && !busy && !L.carry) k = WATCH[i]!;
  else if (clip === CLIP.stand) {
    if (L.calm) k = i % 2 ? 'calm' : 'stand1';
    else if (!busy && !L.carry) {
      k = STANDS[i]!;
      if (L.outfit === 'child' && (k === 'stand3' || k === 'stand4' || k === 'stand5' || k === 'stand8' || k === 'stand1')) k = 'standKid';
      if (L.gait === 2 && k === 'stand7') k = 'stand4';
      if (mir && i < 9 && bank.clips[k + 'M']) k += 'M';
      if (L.mask & (1 << P.pack) && i % 3 === 0) k = 'standStrap';
      if (L.mask & (1 << P.tote) && i % 3 === 1) k = 'standTote';
    } else k = L.carry ? bagged(i) : 'stand9';
  } else if (clip === CLIP.queue) k = L.carry ? bagged(i) : busy || L.calm ? (mir ? 'queueM' : 'queue') : QUEUES[i]!;
  else if (clip === CLIP.wait) k = L.carry ? bagged(i) : L.calm || busy ? 'stand9' : WAITS[i]!;
  else if (clip === CLIP.phone) k = i % 2 || L.carry ? 'phone2' : 'phone';
  else if (clip === CLIP.eat) k = EATS[i % 10]!;
  else if (clip === CLIP.drink) k = DRINKS[i % 3]!;
  else if (clip === CLIP.sitphone) k = L.fan ? 'sitphone' : SITPHONES[(i + 2) % 3]!;
  else if (clip === CLIP.work) k = L.fan ? 'work4' : WORKS[i % 5]!;
  else if (clip === CLIP.hold) k = i % 3 === 1 && !L.carry ? 'hold2' : 'hold';
  else if (clip === CLIP.talk) k = TALKS[i]!;
  else if (clip === CLIP.sit) k = L.fan ? seatedFan(L, i, false) : L.calm ? (mir ? 'sitM' : 'sit') : SITS[i]!;
  else if (clip === CLIP.cheer) k = !L.fan ? 'cheer' : busy || L.carry ? (mood(L) < 0.3 ? 'clap2' : 'stand9') : standingFan(L, i, CHEER);
  else if (clip === CLIP.clap && L.fan && !busy && !L.carry) k = standingFan(L, i, CLAP);
  else if (clip === CLIP.watch) k = busy || L.carry ? 'stand9' : L.fan ? WATCH[i]! : LOOKS[i]!;
  else if (clip === CLIP.sitCheer) k = seatedFan(L, i, true);
  else if (clip === CLIP.sidestep) k = side > 0 ? 'sidestepR' : 'sidestep';
  else if (clip === CLIP.look) k = busy || L.carry || L.calm ? 'stand9' : L.fan ? WATCH[(i + 3) % 10]! : LOOKS[i]!;
  else if (clip === CLIP.photo) k = L.carry ? 'photo2' : L.fan ? (i % 3 === 2 ? 'film2' : 'film') : PHOTOS[i]!;
  else if (clip === CLIP.selfie && mir) k = 'selfie2';
  if (k === 'sitBag' && (!bank.lapBags || L.outfit === 'child' || has(L, P.pack))) k = mir ? 'sitM' : 'sit4';
  if (!hasPockets(L)) k = POCKETS[k] ?? k;
  if (L.calm && (bank.clips[k]?.prop ?? 0) !== 0) k = bank.clips[k]!.seat ? 'sit' : 'calm';
  return bank.clips[k] ?? bank.clips.stand!;
}

/**
 * Each walker's own stride. Looks shorten the stride of older adults and of long skirts by a tenth or more;
 * most of that is given back so their cadence stays ordinary, and everyone keeps a few percent of their own.
 */
function strideOf(L: Look) {
  const s = L.gait === 2 ? L.stride / 0.9 : L.stride;
  const c = s < 0.93 ? 0.975 + (s - 0.93) * 0.3 : 1.01 + (s - 0.995) * 0.55;
  return c * (0.97 + 0.06 * whim(L, 15.68));
}

/**
 * Advance gait phase by distance travelled so the stance foot stays fixed in the world.
 * `stopping` marks the fade out of a walk.
 */
export function advanceGait(tr: Track, travel: number, speed: number, kind: GaitName, L: Look, dt: number, fresh: boolean, stopping = false) {
  const d = travel - tr.travel, g = GAITS[kind], walking = kind !== 'run' && kind !== 'stairsUp' && kind !== 'stairsDown';
  let target = cycleLength(kind, speed, L.scale, walking ? strideOf(L) : L.stride);
  // Shorter steps through a sharp turn keep each planted foot within reach.
  if (walking && !fresh) target *= 1 - 0.3 * Math.min(1, Math.max(0, (Math.abs(tr.yawRate) - 0.8) / 1.4));
  // Stride length wanders by a couple of percent over several cycles.
  if (Math.abs(d) < 3) tr.strides += d / Math.max(0.3, tr.L);
  const wander = Math.sin(tr.strides * 1.3 + L.phase * 20) * 0.6 + Math.sin(tr.strides * 0.47 + L.phase * 9) * 0.4;
  target = Math.min(g.maxL * L.scale, Math.max(g.minL * L.scale, target * (1 + 0.025 * wander)));
  tr.alt = VARYING[kind] ? g.levels * 19 : 0;
  if (fresh || Math.abs(d) > 3 || dt > 1 || gaitMismatch(kind, tr.L, L.scale)) {
    tr.L = target;
    tr.phase = travel / target + L.phase;
  } else if (!tr.going && !stopping && walking && d >= 0) {
    // Set off from mid stance with a short first step: one foot under the body, the other just lifting.
    tr.L = Math.max(g.minL * L.scale, Math.min(target, 0.75 * L.scale));
    tr.phase = g.mid + 0.02 + (L.idle & 1 ? 0.5 : 0) + d / tr.L;
  } else if (stopping && walking && tr.going) {
    // Close the step early in the fade, gathering both feet under the body near where the standing pose has them.
    const h = Math.max(dt, 0), into = (tr.phase + 0.95 - g.mid) % 0.5, left = into < 0.01 ? 0 : 0.5 - into;
    tr.L = Math.max(g.minL * L.scale, tr.L - h * 5 * L.scale);
    tr.phase += Math.max(d / tr.L, Math.min(left, h * 2));
  } else {
    // While slowing hold some stride so the last step doesn't churn.
    if (speed < 0.5 && walking) target = Math.max(target, Math.min(tr.L, 0.8 * L.scale * L.stride));
    const maxStep = (target > tr.L ? 0.9 : Math.abs(tr.yawRate) > 1 ? 1.4 : 0.7) * Math.max(dt, 0);
    tr.L += Math.max(-maxStep, Math.min(maxStep, (target - tr.L) * Math.min(1, dt * 4)));
    tr.phase += d / tr.L;
  }
  if (!stopping) tr.going = 1;
  tr.phase -= Math.floor(tr.phase);
  tr.travel = travel;
}
/**
 * Body response to speeding up, slowing and turning. `acc` follows forward acceleration through a lightly
 * well damped spring, so a stop settles without rocking.
 */
export function advanceBody(tr: Track, speed: number, turn: number, dt: number, fresh: boolean) {
  if (fresh || dt > 0.25) { tr.lag = 0; tr.vel = speed; tr.acc = tr.accV = 0; tr.yawRate = turn; return; }
  if (dt <= 0) return;
  const prev = tr.vel;
  tr.vel += (speed - tr.vel) * Math.min(1, dt * 5);
  const a = Math.max(-4, Math.min(4, (tr.vel - prev) / dt));
  const n = dt > 0.04 ? 4 : 1, h = dt / n;
  for (let i = 0; i < n; i++) { tr.accV += ((a - tr.acc) * 50 - tr.accV * 13) * h; tr.acc += tr.accV * h; }
  tr.yawRate += (turn - tr.yawRate) * Math.min(1, dt * 6);
  // The body holds back as a turn begins and catches up over the next few steps.
  tr.lag = Math.max(-0.3, Math.min(0.3, (tr.lag + ((turn - tr.yawRate) * 0.6 + turn * 0.3) * dt) * Math.exp(-dt * 4)));
}

function gaitMismatch(kind: GaitName, L: number, s: number) { const g = GAITS[kind], l = L / s; return l < g.minL - 1e-3 || l > g.maxL + 1e-3; }

/** Writes the atlas coordinate (frame, first row + level, rows per bone). */
export function gaitRows(bank: AnimBank, kind: GaitName, phase: number, Lm: number, o: Float32Array, i: number) {
  const g = GAITS[kind];
  const x = Math.min(g.levels - 1, Math.max(0, ((Lm - g.minL) / (g.maxL - g.minL)) * (g.levels - 1)));
  o[i] = phase * g.frames; o[i + 1] = bank.gaits[kind] + x; o[i + 2] = g.levels;
}
/** `seatM` is seat height in model units. Returns the residual vertical offset. */
export function clipRows(c: ClipInfo, time: number, L: Look, seatM: number, o: Float32Array, i: number) {
  if (c.once) o[i] = Math.min(1, Math.max(0, time / c.dur)) * (c.frames - 1);
  else {
    // A slow wander in playback rate keeps repeats off a fixed beat.
    const x = time * L.tempo, w = x * 0.23 + L.phase * 40;
    let u = (x + 0.5 * Math.sin(w) + 0.2 * Math.sin(w * 2.71 + 1)) / c.dur + L.phase * 7.13; u -= Math.floor(u); o[i] = u * c.frames;
  }
  let lv = 0, res = 0;
  if (c.seat) {
    const a = SEAT_LEVELS[0]!, b = SEAT_LEVELS[SEAT_LEVELS.length - 1]!, h = Math.min(b, Math.max(a, seatM));
    lv = ((h - a) / (b - a)) * (c.levels - 1); res = Math.max(-0.1, Math.min(0.2, seatM - h));
  }
  o[i + 1] = c.start + lv; o[i + 2] = c.levels;
  return res;
}

/** CPU mirror of the shader's bilinear fetch. */
export function sampleBone(bank: AnimBank, s: ArrayLike<number>, bone: number, arr: Float32Array = bank.trans) {
  const f = s[0]!, y = s[1]! + bone * s[2]!;
  const f0 = Math.floor(f), y0 = Math.floor(y), tf = f - f0, ty = y - y0;
  const out = [0, 0, 0, 0];
  for (let a = 0; a < 4; a++) {
    const g = (xx: number, yy: number) => arr[(Math.min(bank.rows - 1, yy) * AW + xx) * 4 + a]!;
    const A = g(f0, y0) * (1 - tf) + g(f0 + 1, y0) * tf, Bv = g(f0, y0 + 1) * (1 - tf) + g(f0 + 1, y0 + 1) * tf;
    out[a] = A * (1 - ty) + Bv * ty;
  }
  return out;
}

const hash1 = (x: number) => { const h = Math.sin(x * 127.1 + 2599.5) * 43758.5453; return h - Math.floor(h); };
/** Head yaw of a walker's glances: in most spells of a few seconds one brief look aside, eased in and out. */
function glanceAt(clock: number, seed: number) {
  const spell = 4 + 3 * hash1(seed * 91), x = clock / spell + hash1(seed * 57 + 3), i = Math.floor(x);
  const r = hash1(i + seed * 1000), q = hash1(i * 1.7 + seed * 500 + 11);
  if (r > 0.75) return 0;
  const len = 1.6 + 0.8 * q, t = (x - i) * spell - (spell - len) * (r / 0.75);
  if (t <= 0 || t >= len) return 0;
  const e = Math.min(1, t / 0.5, (len - t) / 0.6);
  return (q < 0.5 ? -1 : 1) * (0.25 + 0.2 * hash1(i + seed * 300 + 7)) * e * e * (3 - 2 * e);
}

/**
 * Applies the body response to a near figure's instance record (16 look yaw, 17 side lean, 19 forward lean):
 * the trunk leans into a start, eases back on a stop, and the head leads into turns.
 */
export function applyBody(tr: Track, A: Float32Array, a: number, speed: number, turn: number, look: number, moving: boolean, mv: number, dt: number, fresh: boolean, seed: number) {
  if (!moving && mv <= 0) tr.going = 0;
  advanceBody(tr, speed, turn, dt, fresh);
  const r = tr.yawRate;
  const free = 1 / (1 + 6 * Math.abs(look));
  const lead = Math.max(-0.6, Math.min(0.6, (r + (turn - r) * 0.3) * 0.4 * free + tr.lag));
  // Walkers glance aside now and then, each on their own rhythm.
  tr.clock += Math.min(dt, 0.25);
  const glance = glanceAt(tr.clock, seed) * mv * free;
  // Each walker's own carriage: a little more or less forward lean and a slight lean to one side.
  const own = (k: number) => ((seed * k) % 1) * 2 - 1;
  A[a + 16] = Math.max(-1.3, Math.min(1.3, A[a + 16]! + lead + glance));
  const n = tr.strides, w1 = Math.sin(n * 1.7 + seed * 31) * 0.6 + Math.sin(n * 0.71 + seed * 13) * 0.4;
  A[a + 17] = Math.max(-0.06, Math.min(0.06, r * (0.006 + speed * 0.02))) * Math.max(mv, 0.3) + (0.004 * w1 + 0.008 * own(3.17)) * mv;
  // Older walkers in the city carry themselves fairly upright, so only part of a strong stoop shows.
  if (A[a + 19]! > 0.03) A[a + 19] = 0.03 + (A[a + 19]! - 0.03) * 0.4;
  // Carriage loosens and gathers again over several strides.
  const ease = Math.sin(n * 0.9 + seed * 7) * 0.65 + Math.sin(n * 2.3 + seed * 23) * 0.35;
  A[a + 19] += (0.016 * ease + 0.012 + 0.025 * own(5.93)) * mv;
  if (moving && tr.alt && A[a + 11]! >= 1) {
    // Each walker has an own mix of the two takes and drifts slowly around it; fade out before a stop.
    const v = Math.max(0, Math.min(1, 0.5 + 0.45 * own(7.31) + 0.22 * (Math.sin(n * 1.3 + seed * 17) * 0.65 + Math.sin(n * 0.77 + seed * 5) * 0.35)));
    const w = Math.min(0.95, v * Math.max(0, Math.min(1, (speed - 0.6) / 0.5)));
    if (w > 0.01) { A[a + 12] = A[a + 8]!; A[a + 13] = A[a + 9]! + tr.alt; A[a + 14] = A[a + 10]!; A[a + 11] = 1 - w; }
  }
  A[a + 19] += Math.max(-0.04, Math.min(0.07, tr.acc * 0.03));
}
