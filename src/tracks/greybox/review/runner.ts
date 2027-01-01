import type { Pose, Replay } from '../../../sim/kart';
import type { GreyboxTrack } from '../layout/types';
import { Course } from './course';
import { rehearse, type Observation, type Plan } from './rehearse';
import { SCENARIOS, type Scenario } from './scenarios';

/** Identifies the start a scenario chose, so another build can reuse it. */
export interface ReviewPin {
  where: string;
  /** Index of the chosen candidate. */
  variant: number;
  start: { x: number; y: number; z: number };
  duration: number;
  /** Clip time of the still, reused so A/B stills line up. */
  stillAt?: number;
}

/**
 * exact: same candidate, same spot. nearby: another passing candidate at that place.
 * held: nothing there passed and `strict` kept it anyway. fallback: searched elsewhere.
 */
export type PinStatus = 'exact' | 'nearby' | 'held' | 'fallback';

export interface ReviewResult {
  id: string;
  about: string;
  where: string;
  ok: boolean;
  duration: number;
  /** Seconds into the clip for the representative still. */
  stillAt: number;
  checks: { name: string; at: number | null }[];
  distance: number;
  offroadTime: number;
  events: Observation['events'];
  pin?: ReviewPin;
  pinStatus?: PinStatus;
}

export interface Prepared {
  scenario: Scenario;
  replay: Replay;
  duration: number;
  where: string;
  tried: number;
  expected: ReviewResult;
  pin: ReviewPin;
  pinStatus?: PinStatus;
}

export const scenarioIds = () => SCENARIOS.map((s) => s.id);

export function evaluate(sc: Scenario, where: string, duration: number, o: Observation): ReviewResult {
  const checks = sc.checks.map((c) => ({ name: c.name, at: c.find(o) }));
  const anchor = checks[sc.still[0]]?.at;
  return {
    id: sc.id,
    about: sc.about,
    where,
    ok: checks.every((c) => c.at !== null),
    duration,
    stillAt: Math.min(duration - 0.1, Math.max(0, anchor == null ? duration / 2 : anchor + sc.still[1])),
    checks,
    distance: +o.distance.toFixed(1),
    offroadTime: +o.offroadTime.toFixed(2),
    events: o.events.filter((e) => e.type !== 'surface' && e.source !== 'coin'),
  };
}

const MAX_TRIES = 300;
const NEAR = 60; // metres within which a start counts as the same spot
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Try candidate placements offline and keep the first that meets every check.
 * With a pin, prefer the same candidate and then others at the same place.
 */
export function prepare(id: string, track: GreyboxTrack, pin?: ReviewPin | null, strict = false): Prepared {
  const scenario = SCENARIOS.find((s) => s.id === id);
  if (!scenario) throw new Error(`Unknown review scenario "${id}". Known: ${scenarioIds().join(', ')}`);
  const sc = scenario;
  const course = new Course(track);

  function attempt(plan: Plan, variant: number, status?: PinStatus): { p: Prepared; cost: number } {
    const keep = !!pin && status !== 'fallback';
    if (keep && pin.duration >= 2 && pin.duration <= 30) plan = { ...plan, duration: pin.duration };
    const { replay, obs } = rehearse(id, course, plan);
    const expected = evaluate(sc, plan.where, plan.duration, obs);
    const miss = expected.checks.filter((c) => c.at === null).length;
    // Leave the payoff some room before the clip ends.
    const late = expected.checks.some((c) => c.at !== null && c.at > plan.duration - 0.8) ? 0.5 : 0;
    const extra = (sc.prefer ?? []).filter((c) => c.find(obs) === null).length * 0.1;
    const q: Pose = replay.spawns[0];
    const out: ReviewPin = { where: plan.where, variant, start: { x: +q.x.toFixed(2), y: +q.y.toFixed(2), z: +q.z.toFixed(2) }, duration: plan.duration, stillAt: expected.stillAt };
    if (keep && pin.stillAt !== undefined) expected.stillAt = out.stillAt = Math.min(plan.duration - 0.1, pin.stillAt);
    expected.pin = out;
    if (status) expected.pinStatus = status;
    return { p: { scenario: sc, replay, duration: plan.duration, where: plan.where, tried: 0, expected, pin: out, pinStatus: status }, cost: miss + late + extra };
  }

  function search(pick: ((v: number) => PinStatus | null) | null, fallback?: PinStatus): Prepared | null {
    let best: Prepared | null = null;
    let bestCost = Infinity;
    let v = 0, tried = 0;
    for (const plan of sc.plans(course)) {
      const i = v++;
      if (i >= MAX_TRIES) break;
      const status = pick ? pick(i) : fallback;
      if (status === null) continue;
      tried++;
      const r = attempt(plan, i, status);
      if (r.cost < bestCost) {
        bestCost = r.cost;
        best = r.p;
        if (bestCost === 0) break;
      }
    }
    return best && { ...best, tried };
  }

  if (pin && pin.start && Number.isFinite(pin.start.x)) {
    const all: { v: number; d: number; same: boolean }[] = [];
    for (const plan of sc.plans(course)) {
      if (all.length >= MAX_TRIES) break;
      const d = dist(plan.karts[0].pose, pin.start);
      all.push({ v: all.length, d, same: plan.where === pin.where });
    }
    const exact = all[pin.variant] && all[pin.variant].same && all[pin.variant].d < 2 ? all[pin.variant] : all.find((a) => a.same && a.d < 1);
    let held: Prepared | null = null;
    if (exact) {
      held = search((v) => (v === exact.v ? 'exact' : null));
      if (held?.expected.ok) return held;
    }
    const near = new Set(all.filter((a) => a !== exact && (a.same || a.d < NEAR)).map((a) => a.v));
    const other = near.size ? search((v) => (near.has(v) ? 'nearby' : null)) : null;
    if (other?.expected.ok) return other;
    held ??= other;
    if (held && strict) {
      held.pinStatus = held.expected.pinStatus = 'held';
      return held;
    }
  }
  const found = search(null, pin ? 'fallback' : undefined);
  if (!found) throw new Error(`No place on this track fits review scenario "${id}"`);
  return found;
}
