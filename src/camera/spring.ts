// Exact (closed-form) smoothing so results do not depend on frame rate.
// `lag` values throughout are the steady-state delay in seconds behind a steadily moving target.

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const finite = (v: number, fallback = 0): number => (Number.isFinite(v) ? v : fallback);
const MIN_LAG = 0.005;

/** Critically damped second-order follower. Never overshoots a still target. */
export class Spring {
  x = 0;
  v = 0;

  set(x: number, v = 0): void {
    this.x = x;
    this.v = v;
  }

  /** Follow a target held constant over the step. */
  step(goal: number, lag: number, dt: number): number {
    return this.track(goal, 0, 0, lag, dt);
  }

  /**
   * Follow a target that moved at `rate` and ended the step at `goal`.
   * `carry` is the share of the target's velocity the spring rides along with:
   * 0 gives the full `rate * lag` delay, 1 gives none.
   */
  track(goal: number, rate: number, carry: number, lag: number, dt: number): number {
    return this.trackWith(goal, rate, rate * carry, lag, dt);
  }

  /** As `track`, with an explicit feed-forward velocity `feed`. */
  trackWith(goal: number, rate: number, feed: number, lag: number, dt: number): number {
    if (dt <= 0) return this.x;
    if (lag <= 0) {
      this.set(goal, rate);
      return goal;
    }
    const w = 2 / Math.max(MIN_LAG, lag);
    const rest = (2 * (feed - rate)) / w;
    const e0 = this.x - (goal - rate * dt) - rest;
    const ev0 = this.v - rate;
    const c = ev0 + w * e0;
    const k = Math.exp(-w * dt);
    this.x = goal + rest + (e0 + c * dt) * k;
    this.v = rate + (ev0 - w * c * dt) * k;
    return this.x;
  }
}

/** First-order follower. */
export function ease(x: number, goal: number, lag: number, dt: number): number {
  if (dt <= 0) return x;
  if (lag <= 0) return goal;
  return goal + (x - goal) * Math.exp(-dt / lag);
}

/** First-order follower for a target ramping from `g0` to `g1` over the step. */
export function easeRamp(x: number, g0: number, g1: number, lag: number, dt: number): number {
  if (dt <= 0) return x;
  if (lag <= 0) return g1;
  const delay = ((g1 - g0) / dt) * lag;
  return g1 - delay + (x - g0 + delay) * Math.exp(-dt / lag);
}

/** Smoothly compress |v| towards `lim` once past `knee` (fraction of lim). */
export function softLimit(v: number, lim: number, knee = 0.6): number {
  if (lim <= 0) return 0;
  const a = Math.abs(v);
  const k = lim * knee;
  if (a <= k) return v;
  const span = lim - k;
  const out = k + span * Math.tanh((a - k) / span);
  return v < 0 ? -out : out;
}

export function smoothstep(a: number, b: number, v: number): number {
  const t = clamp((v - a) / Math.max(1e-6, b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smoothMax(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}
