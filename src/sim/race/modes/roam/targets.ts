// Errand targets and fixed chase profiles derived from reference runs.
import { headingFrom, wrapAngle } from '../../../../core/math';
import { MODES_TUNING } from '../tuning';
import type { ClaimDriver, ObjectiveDef, Spot } from './types';

const R = MODES_TUNING.roam;
type Chase = Extract<ObjectiveDef, { type: 'chase' }>;

export const tierOf = (difficulty = 1) => Math.max(0, Math.min(2, Math.round(difficulty || 1) - 1));

/** Pass limit. It follows the run without drifting when drifts make `par` much quicker. */
export function limitFor(par: number, difficulty = 1, grip = par): number {
  return Math.ceil(Math.max(par, grip) * R.passPar[tierOf(difficulty)] + 1);
}

/** Gold for a timed errand whose clean drifting run takes `par` and whose run without drifts takes `grip`. */
export function goldFor(par: number, difficulty = 1, grip = par): number {
  const t = tierOf(difficulty);
  return Math.ceil(Math.max(par * R.goldPar[t], Math.min(par * R.goldCap[t], grip * R.goldGrip[t])) * 10) / 10;
}

const len = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const round = (v: number, k = 10) => Math.round(v * k) / k;

/** Speed the target has `t` seconds after GO at a point whose planned speed is `v`. */
export const launchCap = (t: number) => R.chaseRoll + R.chaseLaunch * t;

/** Share of the planned speed kept when the chaser is `gap` behind. */
export function easeFor(gap: number, lead?: number): number {
  if (lead === undefined) return gap > R.chaseBand ? 1 - R.chaseEase : 1;
  return gap > lead + R.profileSlack ? 1 - R.profileEase : 1;
}

export interface Burst { left: number; t: number; extra: number }
export const idleBurst = (): Burst => ({ left: 0, t: 0, extra: 0 });
export const bursting = (b: Burst) => b.left > 0.01 && b.t < R.burstMax;
export function startBurst(b: Burst, metres: number) { b.left = metres; b.t = 0; b.extra = 0; }

/** Extra m/s this tick. The total stays under `burstCap` times top speed, or times the local pace on faster stretches. */
export function burstStep(b: Burst, v: number, dt: number, scale = 1, share = 1): number {
  if (!bursting(b)) return 0;
  const local = v / share, top = R.burstCap * (local > 31 * scale ? local : 28 * scale);
  b.extra = Math.max(0, Math.min(top - v, b.extra + R.burstAccel * dt, Math.sqrt(2 * R.burstAccel * b.left) + 2, b.left / dt));
  b.left -= b.extra * dt; b.t += dt;
  return b.extra;
}

/** When a chaser covering `at(t)` metres makes the final catch, or Infinity. */
export function catchTime(o: Chase, at: (t: number) => number, maxT = 100): number {
  const cum = [0];
  for (let i = 1; i < o.path.length; i++) cum.push(cum[i - 1] + len(o.path[i - 1], o.path[i]));
  const L = cum[cum.length - 1], lead = Math.min(o.lead ?? R.chaseLead, L * 0.5), r = o.radius ?? R.chaseRadius, dt = 0.05;
  const need = o.catches ?? 1, burst = o.burst ?? R.burst;
  let s = lead, i = 0, got = 0;
  const b = idleBurst();
  for (let t = dt; t <= maxT; t += dt) {
    const gap = s - at(t - dt);
    if (gap <= r && !bursting(b)) {
      if (++got >= need) return t;
      startBurst(b, burst);
    }
    while (i < cum.length - 2 && cum[i + 1] < s) i++;
    const u = Math.max(0, Math.min(1, (s - cum[i]) / Math.max(1e-6, cum[i + 1] - cum[i])));
    const v = o.profile ? Math.min(o.profile[i] + (o.profile[i + 1] - o.profile[i]) * u, launchCap(t)) : (o.speed ?? 28 * R.chaseSpeed);
    const w = v * easeFor(gap, o.profile ? lead : undefined);
    s += (w + burstStep(b, w, dt, 1, o.share)) * dt;
    if (s >= L) break;
  }
  return Infinity;
}

/** Progress along a reference run sampled every `dt`, stretched past its end. */
export function runner(trace: number[], dt: number, k = 1) {
  const n = trace.length - 1, back = Math.max(0, n - Math.round(8 / dt));
  const tail = Math.max(10, (trace[n] - trace[back]) / Math.max(dt, (n - back) * dt));
  return (t: number) => {
    const x = t / dt, i = Math.floor(x);
    return k * (i < n ? trace[i] + (trace[i + 1] - trace[i]) * (x - i) : trace[n] + (t - n * dt) * tail);
  };
}

/**
 * Fix a target's speed along its path at a share of what the reference run does there, and set the
 * bursts between catches so the reference makes the final catch near the planned time. `fast` and `trace`
 * hold a run's distance every `dt` with and without drifts; the speed follows the one without.
 */
export function planChase(path: Spot[], fast: number[], dt: number, difficulty = 1, trace = fast): { objective: Chase; par: number; gold: number; time: number } {
  const t = tierOf(difficulty), cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + len(path[i - 1], path[i]));
  const L = cum[cum.length - 1], n = trace.length - 1;
  // Local speed over a two-second window, starting once the launch is over.
  const w = Math.round(1 / dt), first = Math.min(n - w, Math.round(4 / dt));
  const local = trace.map((_, i) => { const a = Math.max(0, Math.max(first, Math.min(n - w, i - w))), b = Math.min(n, a + 2 * w); return (trace[b] - trace[a]) / ((b - a) * dt); });
  let j = Math.max(0, first);
  const base = path.map((p, i) => {
    while (j < n && trace[j] < cum[i]) j++;
    let v = local[j];
    if (j >= n && i > 2 && i < path.length - 3) {
      const a = path[i - 3], b = path[i + 3];
      const turn = Math.abs(wrapAngle(headingFrom(b.x - p.x, b.z - p.z) - headingFrom(p.x - a.x, p.z - a.z)));
      v = Math.min(Math.max(v, R.pace * 0.9), Math.max(R.paceMin, R.pace - Math.max(0, turn - 0.4) * 12));
    }
    return v;
  });
  const profile = base.map((v) => round(Math.max(8, v * R.chaseShare[t]), 100));
  const speed = round(profile.reduce((a, b) => a + b, 0) / profile.length);
  const ref = runner(fast, dt), esc = escapeTime(path, profile, R.chaseLeads[t]);
  const want = Math.max(4, Math.min(R.chaseTime[t], esc * 0.45));
  const o: Chase = { type: 'chase', path, speed, lead: R.chaseLeads[t], catches: R.chaseCatches[t], burst: R.burst, share: R.chaseShare[t], profile };
  // Short paths cannot hold every catch.
  while (o.catches! > 1 && catchTime({ ...o, burst: 10 }, ref, want * 1.1) > want) o.catches!--;
  let lo = 10, hi = 60;
  for (let k = 0; k < 14; k++) { o.burst = (lo + hi) / 2; if (catchTime(o, ref, want) < want) lo = o.burst; else hi = o.burst; }
  o.burst = round((lo + hi) / 2);
  const par = round(Math.min(catchTime(o, ref), want * 1.3));
  // Anchor gold on the slower reference run, so an ordinary clean line still earns it.
  const plain = Math.min(catchTime(o, runner(trace, dt, R.chaseGold[t])), par * 1.3);
  const gold = round(Math.max(plain, par * R.chaseGoldMin, Math.min(par * R.chaseGoldMax, catchTime(o, runner(fast, dt, R.chaseGold[t])))));
  const pass = catchTime(o, runner(trace, dt, R.chasePass[t])) + 2;
  const time = Math.ceil(Math.max(par + 4, Math.min(Math.max(esc - 2, par + 4), Math.max(par * 1.5, Math.min(par * 2.8, pass)) + R.chaseExtra[t])));
  return { objective: o, par, gold, time };
}

/** Seconds until the target reaches the end of its path undisturbed. */
function escapeTime(path: Spot[], profile: number[], lead: number): number {
  let left = lead, t = 0;
  for (let i = 1; i < path.length; i++) { const d = len(path[i - 1], path[i]); left -= d; if (left < 0) t += Math.min(d, -left) / profile[i]; }
  return t;
}

export const pathLength = (p: Spot[]) => { let L = 0; for (let i = 1; i < p.length; i++) L += len(p[i - 1], p[i]); return L; };

/** Seconds the rider needs from its lead to the end of the path. */
export function rideTime(L: number, lead: number, v: number): number {
  let s = lead, t = 0;
  while (s < L && t < 200) { t += 0.1; s += Math.min(v, launchCap(t)) * 0.1; }
  return t;
}

/** A shadow errand along `path`, where a clean run averages `pace` m/s. */
export function planShadow(path: Spot[], pace: number, difficulty = 1) {
  const t = tierOf(difficulty), L = pathLength(path), hold = R.shadowHold[t], lead = 35;
  const speed = round(Math.max(10, Math.min(24, pace * R.shadowShare[t])));
  // Close the gap, hold, then cover what is left.
  const closed = Math.max(1.5, (lead - R.shadowRadius) / Math.max(4, pace - speed) + 1.5);
  const done = closed + hold, at = Math.min(L, lead + speed * (done - 0.7));
  const par = round(done + Math.max(0, L - at - R.goalRadius) / pace + 0.8);
  const esc = rideTime(L, lead, speed);
  return {
    objective: { type: 'shadow', path, hold, speed, lead, radius: R.shadowRadius } as Extract<ObjectiveDef, { type: 'shadow' }>,
    par, gold: round(Math.min(par * R.shadowGold[t], esc - 1)), time: Math.ceil(Math.max(par + 4, Math.min(esc + 1, par * R.shadowPass))),
  };
}

/** Waypoints of one leg of a claim rival, ends included. */
export function claimLeg(d: ClaimDriver, zones: Spot[], from: number, to: number): Spot[] {
  return [from < 0 ? d.from : zones[from], ...(d.legs?.[`${from < 0 ? 's' : from}>${to}`] ?? []), zones[to]];
}

/** Estimated seconds for a player taking the nearest free zone each time. */
export function claimEstimate(start: Spot, zones: Spot[], hold: number, count: number, dist: (a: number, b: number) => number = (a, b) => len(a < 0 ? start : zones[a], zones[b]), skip: Set<number> = new Set()): number {
  const left = new Set(zones.map((_, i) => i).filter((i) => !skip.has(i)));
  let at = -1, t = R.launch;
  for (let k = 0; k < count && left.size; k++) {
    let best = -1;
    for (const i of left) if (best < 0 || dist(at, i) < dist(at, best)) best = i;
    t += Math.max(0, dist(at, best) - (zones[best].radius ?? R.claimRadius)) / R.claimPace + hold + R.claimStop;
    left.delete(best); at = best;
  }
  return t;
}

/** A claim errand with a driving rival. `dist` gives driving metres between zones (-1 is the start). */
export function planClaim(start: Spot, zones: Spot[], driver: Omit<ClaimDriver, 'speed' | 'hold'>, difficulty = 1, dist?: (a: number, b: number) => number, need = R.claimNeed) {
  const t = tierOf(difficulty), count = Math.min(zones.length, need), hold = R.claimHold;
  const d: ClaimDriver = { ...driver, speed: R.claimRival[t], hold: R.claimRivalHold[t] };
  // Allow for losing the zone nearest the rival.
  let near = 0;
  zones.forEach((z, i) => { if (len(z, d.from) < len(zones[near], d.from)) near = i; });
  const par = round(claimEstimate(start, zones, hold, count, dist, zones.length > count ? new Set([near]) : undefined));
  return {
    objective: { type: 'claim', zones, hold, count, driver: d } as Extract<ObjectiveDef, { type: 'claim' }>,
    par, gold: round(par * R.claimGold[t]), time: Math.ceil(Math.min(75, Math.max(30, par * R.claimPass))),
  };
}
