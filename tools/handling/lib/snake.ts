// Scripted zigzag drifting for the exploit check on straights.
import { createBot } from '../../../src/sim/kart/bot';
import { applyClass, classSpec, type SpeedClassId } from '../../../src/sim/kart/classes';
import type { Tuning } from '../../../src/sim/kart/tuning';
import { SIM_DT } from '../../../src/sim/kart/types';
import { GAS, Rig, type Driver, type Input } from './rig';
import { straightRoad } from './road';

export interface SnakePattern {
  /** Drift tier to release at. */
  tier: number;
  /** Stick into the drift. */
  bias: number;
  /** Seconds of counter-steer at the start of each drift, so the arc straddles the road. */
  lead: number;
  /** Seconds of grip steering between drifts. */
  rest: number;
}

export const SNAKE_PATTERNS: SnakePattern[] = [1, 2, 3].flatMap((tier) =>
  [-1, 0, 0.7, 1].flatMap((bias) => (bias > 0 && tier === 1 ? [0, 0.8] : bias > 0 ? [0.5] : [0]).flatMap((lead) =>
    [0, 0.3].map((rest) => ({ tier, bias, lead, rest })))));

/** Alternates left and right drifts, leaning back toward the middle of the road. */
export function snaker(p: SnakePattern): Driver {
  let dir = 1;
  let hopping = false;
  let t = p.rest;
  const press = (): Input => ({ throttle: 1, drift: true, steer: dir * 0.6 });
  return (r) => {
    const k = r.k;
    t += SIM_DT;
    if (hopping && k.driftDir) hopping = false;
    if (hopping && t < 1) return press();
    hopping = false;
    if (k.driftDir) {
      if (k.driftLevel < p.tier && k.heading * dir < 1.3) return { throttle: 1, drift: true, steer: dir * (k.driftTime < p.lead ? -1 : p.bias) };
      dir = -dir;
      t = 0;
      return GAS;
    }
    if (k.prevDrift || t < p.rest) {
      const goal = Math.max(-0.4, Math.min(0.4, k.pos.x * 0.02)) - dir * 0.3;
      return { throttle: 1, steer: Math.max(-1, Math.min(1, (goal - k.heading) * 4)) };
    }
    hopping = true;
    t = 0;
    return press();
  };
}

export interface SnakeResult {
  pattern: SnakePattern;
  /** Progress down the road relative to plain top speed. */
  gain: number;
  boosts: number;
  /** Lateral extent of the path. */
  width: number;
}

/** `halfWidth` > 0 walls the road in on both sides. */
export function snakeRun(tuning: Tuning, pattern: SnakePattern, id: SpeedClassId = 'standard', halfWidth = 0, seconds = 20): SnakeResult {
  const v = classSpec(id, tuning).topSpeed;
  const r = new Rig(halfWidth ? straightRoad(halfWidth, 'wall') : undefined, { tuning, speed: v, spawns: [{ x: 0, y: 0, z: 0, heading: -0.25 }] });
  applyClass(r.k, id, tuning);
  let lo = 0, hi = 0;
  r.onStep = (q) => {
    lo = Math.min(lo, q.k.pos.x);
    hi = Math.max(hi, q.k.pos.x);
  };
  r.run(seconds, snaker(pattern));
  return { pattern, gain: -r.k.pos.z / (v * r.time) - 1, boosts: r.all('boostStart').length, width: hi - lo };
}

export function bestSnake(tuning: Tuning, id: SpeedClassId = 'standard', halfWidth = 0): SnakeResult {
  return SNAKE_PATTERNS.map((p) => snakeRun(tuning, p, id, halfWidth)).reduce((a, b) => (b.gain > a.gain ? b : a));
}

/** Hops the test bot attempts on a walled straight, starting askew. */
export function botHopsOnStraight(tuning: Tuning, id: SpeedClassId, lane: number): number {
  const w = straightRoad(10, 'wall');
  const r = new Rig(w, { tuning, speed: classSpec(id, tuning).topSpeed, spawns: [{ x: 3, y: 0, z: 0, heading: 0.15 }] });
  applyClass(r.k, id, tuning);
  const bot = createBot({ lane });
  return r.run(8, (q) => bot.drive(q.k, w)).all('hop').length;
}
