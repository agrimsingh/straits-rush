// Choosing capsules along the revolution and pacing the ride. Pure; motion itself comes from the landmark's wheel.
import { CAPSULE_COUNT, CAPSULE_R, HUB_Y, PERIOD_S, wheelAngle } from '../../../landmarks/singapore-flyer/wheel';

const TAU = Math.PI * 2;
const wrap = (v: number) => ((v % 1) + 1) % 1;

export interface Stop {
  id: string;
  /** Fraction of a revolution past the boarding point. */
  at: number;
  /** Completes "Skip ahead to …". */
  to: string;
  name: string;
  view: string;
  /** Suggested view direction in cabin space. */
  look: number;
  /** Where to stand on arrival, cabin x and z. */
  stand: [number, number];
}

/** Where a ride begins and ends. */
export const DECK: Stop = { id: 'deck', at: 0, to: 'the boarding deck', name: 'Boarding deck', view: 'One turn around the wheel', look: 0.7, stand: [2.5, 0] };

export const STOPS: readonly Stop[] = [
  { id: 'liftoff', at: 0.1, to: 'lift-off', name: 'Lift-off', view: 'Leaving the terminal behind', look: 0.6, stand: [2.6, 0] },
  { id: 'rising', at: 0.24, to: 'the climb', name: 'Rising', view: 'Climbing over Kallang Basin', look: 0.6, stand: [2.6, 0] },
  { id: 'upper', at: 0.37, to: 'the upper climb', name: 'Upper climb', view: 'The National Stadium and the east coast', look: 0.9, stand: [2.6, 0] },
  { id: 'top', at: 0.5, to: 'the top', name: 'Top of the wheel', view: 'The whole of Marina Bay', look: 2.0, stand: [2.6, 0] },
  { id: 'crest', at: 0.62, to: 'the crest', name: 'Over the crest', view: 'The skyline opens up', look: 2.4, stand: [2.2, 0] },
  { id: 'descending', at: 0.73, to: 'the descent', name: 'Descending', view: 'Marina Bay Sands and the skyline', look: 2.95, stand: [0.3, 0] },
  { id: 'approach', at: 0.87, to: 'the final approach', name: 'Final approach', view: 'Coming home to the terminal', look: 2.8, stand: [0.3, 0] },
];

export const stopById = (id: string | null | undefined) => (id === DECK.id ? DECK : STOPS.find((s) => s.id === id));

/** Progress of capsule i through the ride, 0 at the bottom. */
export const progressOf = (i: number, t: number) => wrap(wheelAngle(t) / TAU + i / CAPSULE_COUNT);

/** Height of the cabin's crown above the ground at the wheel, 165 m at the top. */
export const heightOf = (progress: number) => HUB_Y - CAPSULE_R * Math.cos(progress * TAU) + 2;

/** Capsule nearest to `progress` at time t, never `avoid`. */
export function capsuleAt(progress: number, t: number, avoid = -1): number {
  const k = Math.round((progress - wheelAngle(t) / TAU) * CAPSULE_COUNT);
  const i = ((k % CAPSULE_COUNT) + CAPSULE_COUNT) % CAPSULE_COUNT;
  return i === avoid ? (i + 1) % CAPSULE_COUNT : i;
}

/** Shortest signed distance from a to b around the wheel, in revolutions. */
export const ahead = (a: number, b: number) => wrap(b - a + 0.5) - 0.5;

/** The next stop far enough ahead to be worth a skip. */
export function nextStop(progress: number): Stop {
  let best = STOPS[0], bd = Infinity;
  for (const s of STOPS) {
    const d = wrap(s.at - progress);
    if (d > 0.05 && d < bd) { bd = d; best = s; }
  }
  return best;
}

export function prevStop(progress: number): Stop {
  let best = STOPS[0], bd = Infinity;
  for (const s of STOPS) {
    const d = wrap(progress - s.at);
    if (d > 0.06 && d < bd) { bd = d; best = s; }
  }
  return best;
}

/** Short description of this part of the revolution. */
export function phaseOf(progress: number): string {
  const p = wrap(progress);
  if (p < 0.02 || p > 0.98) return 'Boarding deck';
  if (p < 0.17) return 'Lift-off';
  if (p < 0.31) return 'Rising';
  if (p < 0.44) return 'Upper climb';
  if (p < 0.56) return 'Top of the wheel';
  if (p < 0.68) return 'Over the crest';
  if (p < 0.8) return 'Descending';
  return 'Final approach';
}

/** Seconds for one turn at the default pace. */
export const RIDE_S = 180;
export const FAST = PERIOD_S / RIDE_S;
/** Seconds the cabin waits at the deck before setting off and after arriving. */
export const DEPART_S = 1.5, DWELL_S = 15;
/** Share of a revolution spent gathering speed and slowing down. */
const RAMP = 0.02;

/**
 * The clock the wheel follows during a ride. At the default pace it runs ahead of the world clock,
 * eases in and out near the deck and waits there. At real pace it advances one for one.
 */
export class RideClock {
  /** Seconds added to the world clock. */
  offset = 0;
  /** Current multiple of the real pace. */
  rate = 1;
  fast = true;
  /** Seconds left waiting at the deck. */
  wait = 0;
  /** Whether the wait follows a completed turn. */
  arrived = false;

  time(now: number) { return now + this.offset; }
  reset() { this.offset = 0; this.rate = 1; this.wait = 0; this.arrived = false; }

  /** Shift the clock so capsule i stands exactly at `progress`. */
  align(i: number, progress: number, now: number) {
    this.offset += ahead(progressOf(i, this.time(now)), progress) * PERIOD_S;
  }

  /** Settle in at `progress`, as after boarding or a skip. */
  begin(progress: number) {
    this.arrived = false; this.wait = 0;
    if (!this.fast) { this.rate = 1; return; }
    if (Math.abs(ahead(0, progress)) < 0.005) { this.wait = DEPART_S; this.rate = 0; } else this.rate = cruise(progress);
  }

  /** Advance by dt seconds. Returns true on the frame a turn completes. */
  step(dt: number, progress: number): boolean {
    if (dt <= 0) return false;
    if (!this.fast) { this.rate = 1; this.wait = 0; this.arrived = false; return false; }
    if (this.wait > 0) {
      this.wait = Math.max(0, this.wait - dt); this.rate = 0; this.offset -= dt;
      if (this.wait === 0) this.arrived = false;
      return false;
    }
    let p = wrap(progress);
    const lim = FAST * 0.5 * dt;
    if (p > 1 - 1e-7) p = 0;
    this.rate += Math.max(-lim, Math.min(lim, cruise(p) - this.rate));
    const adv = this.rate * dt, left = (1 - p) * PERIOD_S;
    if (p > 0.5 && adv >= left) {
      this.offset += left - dt; this.rate = 0; this.wait = DWELL_S; this.arrived = true;
      return true;
    }
    this.offset += adv - dt;
    return false;
  }

  /** Seconds until the cabin is back at the deck. */
  left(progress: number) {
    if (this.arrived) return 0;
    const p = wrap(progress), rest = (p > 1 - 1e-7 ? 1 : 1 - p) * PERIOD_S;
    return this.fast ? this.wait + rest / FAST + 1.5 : rest;
  }
}

function cruise(progress: number) {
  const p = wrap(progress), k = Math.min(1, Math.min(p, 1 - p) / RAMP);
  return FAST * (0.35 + 0.65 * k * k * (3 - 2 * k));
}

/** "12 min" or "1:45". */
export function timeLeft(s: number, fast: boolean) {
  if (!fast) return `${Math.max(1, Math.ceil(s / 60))} min`;
  const n = Math.max(0, Math.ceil(s));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}
