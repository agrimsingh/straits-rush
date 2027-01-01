// Speed classes and racer/kart stat combinations. All numbers live in tuning.classes.
import { defaultClassMods, defaultStats, type ClassMods, type KartState, type KartStats } from './types';
import { setClass } from './kart';
import { tuning as liveTuning, type Tuning } from './tuning';

export const SPEED_CLASSES = ['relaxed', 'casual', 'standard', 'expert'] as const;
export type SpeedClassId = (typeof SPEED_CLASSES)[number];

export function isSpeedClass(id: unknown): id is SpeedClassId {
  return (SPEED_CLASSES as readonly unknown[]).includes(id);
}

export interface SpeedClassSpec {
  id: SpeedClassId;
  speedScale: number;
  /** Unboosted top speed of a mid-stat kart with no coins, m/s. */
  topSpeed: number;
  mods: ClassMods;
}

/** Current settings of a speed class. The kart core normalises ramp jumps for speedScale and gravityScale. */
export function classSpec(id: SpeedClassId, t: Tuning = liveTuning): SpeedClassSpec {
  if (!t.classes.enabled) return { id, speedScale: 1, topSpeed: t.speed.topSpeed, mods: defaultClassMods() };
  const c = t.classes.speed[id];
  return {
    id,
    speedScale: c.speed,
    topSpeed: t.speed.topSpeed * c.speed,
    mods: { boostGain: c.boostGain, launchScale: c.launchScale, yawScale: c.yawScale, driftMinFrac: c.driftMinFrac,
      gravityScale: c.gravityScale, chargeScale: c.chargeScale, launchEase: c.launchEase },
  };
}

/** Put a kart in a speed class. Call again after live-tuning edits to pick them up. */
export function applyClass(kart: KartState, id: SpeedClassId, t: Tuning = liveTuning): void {
  const c = classSpec(id, t);
  setClass(kart, c.speedScale, c.mods);
}

// ---------------------------------------------------------------- stats

export type WeightClass = 'light' | 'medium' | 'heavy';
export const STAT_KEYS = ['speed', 'acceleration', 'weight', 'handling', 'driftCharge'] as const;
export type StatKey = (typeof STAT_KEYS)[number];
/** Racers: 1..10 points, budget 28 in total. Karts: modifiers in -2..2 summing to 0. */
export type StatPoints = Record<StatKey, number>;
/** Order of the arrays in tuning.classes: [speed, acceleration, weight, handling, driftCharge]. */
type Row = number[];

export interface StatProfile {
  id: string;
  weight: WeightClass;
  /** Points for a racer, modifiers for a kart. */
  stats: StatPoints;
}

const pts = (r: ArrayLike<number>): StatPoints => ({ speed: r[0], acceleration: r[1], weight: r[2], handling: r[3], driftCharge: r[4] });
const clampN = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Weight class implied by racer weight points. */
export const weightClassOf = (weightPoints: number): WeightClass => (weightPoints <= 3 ? 'light' : weightPoints >= 8 ? 'heavy' : 'medium');

const extraRacers = new Map<string, StatProfile>();
const extraKarts = new Map<string, StatProfile>();

function lookup<T>(o: T, id: string): Row | undefined {
  const m = o as Record<string, Row>;
  return Object.prototype.hasOwnProperty.call(m, id) ? m[id] : undefined;
}

/** Generic profiles any id can be assigned to. */
export function racerArchetype(weight: WeightClass, t: Tuning = liveTuning): StatPoints {
  return pts(t.classes.archetypes.racer[weight]);
}
export function kartArchetype(weight: WeightClass, t: Tuning = liveTuning): StatPoints {
  return pts(t.classes.archetypes.kart[weight]);
}

type Assignment = WeightClass | Partial<StatPoints> | { weight: WeightClass; stats: Partial<StatPoints> };

export function racerProfile(id: string, t: Tuning = liveTuning): StatProfile | undefined {
  const e = extraRacers.get(id);
  if (e) return { ...e, stats: { ...e.stats } };
  const r = lookup(t.classes.racers, id);
  return r && { id, weight: weightClassOf(r[2]), stats: pts(r) };
}
export function kartProfile(id: string, t: Tuning = liveTuning): StatProfile | undefined {
  const e = extraKarts.get(id);
  if (e) return { ...e, stats: { ...e.stats } };
  const r = lookup(t.classes.karts, id);
  return r && { id, weight: r[2] < 0 ? 'light' : r[2] > 0 ? 'heavy' : 'medium', stats: pts(r) };
}
export const racerIds = (t: Tuning = liveTuning): string[] => [...new Set([...Object.keys(t.classes.racers), ...extraRacers.keys()])];
export const kartIds = (t: Tuning = liveTuning): string[] => [...new Set([...Object.keys(t.classes.karts), ...extraKarts.keys()])];

function assign(id: string, a: Assignment, alias: (id: string) => StatProfile | undefined, arch: (w: WeightClass) => StatPoints): StatProfile {
  if (typeof a === 'string') {
    if (a === 'light' || a === 'medium' || a === 'heavy') return { id, weight: a, stats: arch(a) };
    const p = alias(a);
    if (!p) throw new Error(`Unknown stat profile: ${a}`);
    return { ...p, id };
  }
  if ('stats' in a && typeof a.weight === 'string') return { id, weight: a.weight, stats: { ...arch(a.weight), ...a.stats } };
  const flat = a as Partial<StatPoints>;
  const stats = { ...arch('medium'), ...flat };
  return { id, weight: weightClassOf(stats.weight), stats };
}

/**
 * Map any racer id onto a weight-class archetype, an existing profile id, explicit points,
 * or points filled in from an archetype. Also overrides built-in ids.
 */
export function assignRacer(id: string, a: Assignment | (string & {})): StatProfile {
  const p = assign(id, a as Assignment, (x) => racerProfile(x), (w) => racerArchetype(w));
  extraRacers.set(id, p);
  return p;
}
/** Same as assignRacer, for kart modifiers. */
export function assignKart(id: string, a: Assignment | (string & {})): StatProfile {
  const p = assign(id, a as Assignment, (x) => kartProfile(x), (w) => kartArchetype(w));
  if (typeof a === 'object' && !('stats' in a)) p.weight = p.stats.weight < 0 ? 'light' : p.stats.weight > 0 ? 'heavy' : 'medium';
  if (typeof a === 'object') {
    const m = liveTuning.classes.stats.kartModMax;
    for (const k of STAT_KEYS) p.stats[k] = clampN(p.stats[k], -m, m);
  }
  extraKarts.set(id, p);
  return p;
}
export function clearAssignments(): void {
  extraRacers.clear();
  extraKarts.clear();
}

/** Combined 1..10 points. Unknown ids count as neutral. */
export function combinedPoints(racerId: string, kartId: string, t: Tuning = liveTuning): StatPoints {
  const c = t.classes.stats;
  const r = racerProfile(racerId, t)?.stats;
  const mid = (c.min + c.max) / 2;
  const k = kartProfile(kartId, t)?.stats;
  const out = {} as StatPoints;
  for (const key of STAT_KEYS) out[key] = clampN((r ? r[key] : mid) + (k ? k[key] : 0), c.min, c.max);
  return out;
}

/**
 * Convert combined points to sim multipliers, linearly over the 1..10 scale with its midpoint at
 * baseline. Mass is relative to the midpoint of `massKg`; charge is a rate (1 / charge time).
 */
export function statsFromPoints(p: StatPoints, t: Tuning = liveTuning): KartStats {
  if (!t.classes.enabled) return defaultStats();
  const c = t.classes.stats;
  const map = (k: StatKey, [lo, hi]: number[]) => lo + (hi - lo) * clampN((p[k] - c.min) / (c.max - c.min), 0, 1);
  return {
    topSpeed: map('speed', c.speedScale),
    accel: map('acceleration', c.accelScale),
    handling: map('handling', c.handlingScale),
    mass: map('weight', c.massKg) / ((c.massKg[0] + c.massKg[1]) / 2),
    traction: 1,
    charge: 1 / map('driftCharge', c.chargeTimeScale),
    boostDuration: map('driftCharge', c.boostDurationScale),
  };
}

export function statsFor(racerId: string, kartId: string, t: Tuning = liveTuning): KartStats {
  return statsFromPoints(combinedPoints(racerId, kartId, t), t);
}

/** 0..1 fill of each UI stat bar across the 1..10 scale. */
export function statBars(racerId: string, kartId: string, t: Tuning = liveTuning): StatPoints {
  const c = t.classes.stats;
  const p = combinedPoints(racerId, kartId, t);
  const out = {} as StatPoints;
  for (const key of STAT_KEYS) out[key] = (p[key] - c.min) / (c.max - c.min);
  return out;
}

/** Apply a combo to an existing kart. */
export function applyStats(kart: KartState, racerId: string, kartId: string, t: Tuning = liveTuning): void {
  kart.stats = statsFor(racerId, kartId, t);
}
