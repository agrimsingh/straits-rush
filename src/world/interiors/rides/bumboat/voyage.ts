/** Motion and stop logic of one ridden boat. Pure. */
import { clamp } from '../../../../core/math';
import { cruiseAt, newPose, RIDE, type BoatPath, type Sight } from './path';

export type VoyageEvent = { type: 'approach' | 'arrive' | 'depart'; call: number } | { type: 'bridge'; name: string } | { type: 'end' };

/** Where a skip would take the boat. */
export type SkipPlan = { kind: 'sight'; sight: Sight } | { kind: 'approach' | 'berth'; call: number };

export const DWELL = { board: 2.0, pass: 5, requested: 9, approach: 150, skipLead: 30, sightGap: 120, bridgeLead: 60 };

/** Speed allowed `rem` metres before a berth: steady braking that tapers into a crawl. */
export const berthSpeed = (rem: number) => (rem <= 3 ? rem * 0.45 + 0.15 : Math.sqrt((1.5) ** 2 + 2 * RIDE.brake * (rem - 3)));
/** The shorter, firmer approach used after a skip. */
const briskSpeed = (rem: number) => (rem <= 2 ? rem * 0.8 + 0.3 : Math.sqrt(1.9 ** 2 + 2 * 1.3 * (rem - 2)));

/** Follows a BoatPath with jerk-limited acceleration, calling at every stop. */
export class Voyage {
  s = 0; v = 0; a = 0;
  readonly pose = newPose();
  phase: 'docked' | 'sailing' | 'ended' = 'docked';
  /** Call occupied while docked, otherwise the one ahead (-1 when none is left on an open path). */
  call = 0;
  /** Metres left to `call`. */
  remaining = 0;
  /** Seconds left at the berth. */
  dwell = 0;
  requested = false;
  /** Counts teleports so cameras and wakes can reset. */
  jumps = 0;
  /** Keeps the boat at its berth. */
  hold = false;
  private announced = false;
  private pace = 1;
  private brisk = false;
  private bridged = -1;

  constructor(readonly path: BoatPath, start: number, public on: (e: VoyageEvent) => void = () => {}) { this.dock(start, DWELL.board); }

  get current() { return this.path.calls[Math.max(0, this.call)]; }

  dock(call: number, dwell: number = DWELL.pass) {
    this.call = call; this.s = this.current.s; this.v = this.a = this.remaining = 0;
    this.phase = 'docked'; this.dwell = dwell; this.requested = false; this.brisk = false;
    this.path.pose(this.s, this.pose);
  }

  private aim(call: number) {
    this.call = call;
    this.remaining = call < 0 ? this.path.length - this.s : this.path.ahead(this.s, this.path.calls[call].s);
    if (call >= 0 && this.path.loop && this.remaining < 1e-6) this.remaining = this.path.length;
    this.phase = 'sailing'; this.announced = false;
  }
  private stopSpeed(rem: number) { return this.brisk ? briskSpeed(rem) : berthSpeed(rem); }
  private ceiling() { return Math.min(this.path.limitAt(this.s), this.stopSpeed(this.remaining)); }

  /** Place the boat under way. */
  place(s: number, v = 0) {
    this.s = this.path.wrap(s); this.a = 0; this.jumps++; this.brisk = false; this.bridged = -1;
    this.aim(this.path.nextCall(this.s, 1));
    this.v = Math.min(v, this.ceiling());
    this.path.pose(this.s, this.pose);
  }

  depart() {
    if (this.phase !== 'docked') return;
    const was = this.call, N = this.path.calls.length;
    this.requested = false;
    this.aim(this.path.loop ? (was + 1) % N : was + 1 < N ? was + 1 : -1);
    this.on({ type: 'depart', call: was });
  }

  toggleRequest() {
    if (this.phase === 'sailing' && this.call >= 0) this.requested = !this.requested;
    return this.requested;
  }

  /** What skipping would do now. A stop request always wins and goes straight to that berth. */
  plan(call?: number): SkipPlan | null {
    const { calls, sights } = this.path, N = calls.length;
    if (call !== undefined) return { kind: 'approach', call };
    if (this.requested && this.call >= 0) return this.phase === 'sailing' ? { kind: 'berth', call: this.call } : null;
    if (this.phase === 'sailing') {
      let best: Sight | null = null, bd = this.remaining;
      for (const g of sights) { const d = this.path.ahead(this.s, g.s); if (d > DWELL.sightGap && d < bd) { bd = d; best = g; } }
      if (best) return { kind: 'sight', sight: best };
      if (this.call >= 0 && this.remaining >= DWELL.skipLead + 50) return { kind: 'approach', call: this.call };
    }
    return { kind: 'approach', call: (Math.max(-1, this.call) + 1) % N };
  }

  /** Jump ahead to the next sight or the final approach of a stop. */
  skip(call?: number): SkipPlan | null {
    const p = this.plan(call);
    if (!p) return null;
    if (p.kind === 'sight') {
      const to = this.call;
      this.place(p.sight.s, 6); this.aim(to);
      return p;
    }
    const { calls, loop, length } = this.path, N = calls.length, target = p.call;
    const keep = this.requested && target === this.call;
    const to = calls[target].s;
    const gap = loop ? this.path.ahead(calls[(target - 1 + N) % N].s, to) || length : target === 0 ? to : to - calls[target - 1].s;
    const lead = Math.max(0, Math.min(DWELL.skipLead, gap * 0.5));
    if (p.kind === 'berth' || lead < 8) {
      this.jumps++; this.dock(target, DWELL.requested); this.requested = keep;
      this.on({ type: 'arrive', call: target });
      return p;
    }
    this.requested = keep;
    this.place(to - lead, 0);
    this.aim(target);
    this.brisk = true;
    this.v = Math.min(6.5, this.ceiling());
    return p;
  }

  /** throttle -1 slower .. 1 faster. */
  update(dt: number, throttle = 0) {
    if (dt <= 0 || this.phase === 'ended') return;
    dt = Math.min(dt, 0.1);
    if (this.phase === 'docked') {
      // A boat docked on request waits for its rider to step off.
      if (this.hold || this.requested) return;
      this.dwell -= dt * (throttle > 0.5 ? 4 : 1);
      if (this.dwell <= 0) this.depart();
      return;
    }
    const want = throttle >= 0 ? 1 + (RIDE.boost - 1) * throttle : 1 - (RIDE.slow - 1) * throttle;
    this.pace += clamp(want - this.pace, -dt * 0.7, dt * 0.7);
    const cap = this.ceiling(), target = Math.min(cap, cruiseAt(this.pose.x) * this.pace);
    // Look slightly ahead so braking starts before the cap is crossed.
    const k = this.brisk ? 1.8 : 1;
    const soon = Math.min(this.path.limitAt(this.s + this.v * 0.8), this.stopSpeed(Math.max(0, this.remaining - this.v * (this.brisk ? 0.4 : 0.8))));
    let acc = clamp((target - this.v) * 1.1 * k, -RIDE.brake * 1.2 * k, RIDE.accel * (this.pace > 1.05 ? 1.6 : 1));
    if (soon < this.v && soon < target + 0.05) acc = Math.min(acc, clamp((soon - this.v) * 1.6 * k - (this.v >= cap ? 0.4 : 0), -RIDE.brake * 1.8 * k, 1));
    this.a += clamp(acc - this.a, -dt * 2.2 * k, dt * 0.9);
    this.v = Math.max(0, this.v + this.a * dt);
    const crawl = Math.min(this.brisk ? 0.6 : 0.3, this.stopSpeed(this.remaining));
    if (this.v < crawl && this.a > -0.05) this.v = Math.min(crawl, this.v + dt * 0.4);
    if (this.remaining < 4 && this.v < 0.15) this.v = 0.15;

    const arrived = this.v * dt >= this.remaining || this.remaining < 0.03, step = arrived ? this.remaining : this.v * dt;
    // Announce the next bridge while it is still in view ahead, unless the boat berths before reaching it.
    let bi = -1, bd = Math.min(DWELL.bridgeLead, this.remaining);
    for (let i = 0; i < this.path.crossings.length; i++) { const d = this.path.ahead(this.s, this.path.crossings[i].s); if (d >= 0 && d < bd) { bd = d; bi = i; } }
    if (bi >= 0 && bi !== this.bridged && this.v > 1.5) { this.bridged = bi; this.on({ type: 'bridge', name: this.path.crossings[bi].name }); }
    this.s = this.path.wrap(this.s + step); this.remaining -= step;
    if (arrived) {
      if (this.call < 0) { this.v = this.a = this.remaining = 0; this.phase = 'ended'; this.path.pose(this.s, this.pose); this.on({ type: 'end' }); return; }
      const req = this.requested, c = this.call;
      this.dock(c, req ? DWELL.requested : DWELL.pass);
      this.requested = req;
      this.on({ type: 'arrive', call: c });
      return;
    }
    if (!this.announced && this.call >= 0 && this.remaining < DWELL.approach) {
      this.announced = true;
      this.on({ type: 'approach', call: this.call });
    }
    this.path.pose(this.s, this.pose);
  }
}
