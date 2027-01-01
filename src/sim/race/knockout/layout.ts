// Where the gates of a one-track knockout go and how many racers each lets through.
import type { Course } from '../course';
import T from './tuning.json';

export interface KnockoutGate {
  index: number;
  /** Race distance. */
  dist: number;
  /** Main-route progress. */
  s: number;
  /** Racers let through. */
  seats: number;
  pos: { x: number; y: number; z: number };
  heading: number;
  halfWidth: number;
}

export interface KnockoutLayout { laps: number; gates: KnockoutGate[]; total: number; legSeconds: number }

/** Survivors at each of `n` gates for a field of `size`. */
export function cutsFor(size: number, n = T.cuts.length): number[] {
  const floor = Math.min(T.minFinalists, Math.max(1, size - 1));
  const last = Math.max(floor, Math.round(size * T.cuts[T.cuts.length - 1]));
  const out: number[] = [];
  let prev = size;
  for (let i = 1; i <= n; i++) {
    const want = n === T.cuts.length ? Math.round(size * T.cuts[i - 1]) : Math.round(size - ((size - last) * i) / n);
    const cut = Math.max(Math.min(floor, prev), Math.min(prev - 1, want));
    if (cut >= prev) break;
    out.push((prev = cut));
  }
  return out;
}

const wrap = (c: Course, d: number) => (c.closed ? (((c.startP + d) % c.length) + c.length) % c.length : c.startP + d);

/** Lower is better: plain road, clear of branches, jumps and pickups. */
function cost(c: Course, p: number): number {
  let v = 0;
  for (let d = -T.gateClear; d <= T.gateClear; d += 5) {
    const q = c.sampleAt(0, c.closed ? (p + d + c.length) % c.length : p + d);
    if (q.mode !== 'road' && q.mode !== 'water') v += 10;
    v += Math.abs(q.curvature) * 20;
  }
  for (const r of c.routes) if (r.index && c.delta(r.p0, p) > -T.gateClear && c.delta(p, r.p1) > -T.gateClear) v += 100;
  for (const f of c.features) if (!f.route && f.kind !== 'boostPad' && c.delta(f.s0, p) > -10 && c.delta(p, f.s1) > -10) v += 10;
  for (const k of c.pickups) if (Math.abs(c.delta(k.p, p)) < 15) { v += 15; break; }
  return v;
}

function place(c: Course, d: number, reach: number): number {
  let best = d, bc = Infinity;
  for (let o = 0; o <= reach; o += 6) for (const sg of o ? [1, -1] : [1]) {
    const x = d + o * sg, v = cost(c, wrap(c, x)) + (o / reach) * 4;
    if (v < bc) { bc = v; best = x; }
  }
  return best;
}

/** `speed` is the class top speed. `laps` forces a lap count. */
export function layoutFor(c: Course, speed: number, size: number, laps?: number, legs?: number): KnockoutLayout {
  const v = speed * T.pace, lapT = c.lapLength / v;
  let n = Math.min(cutsFor(size).length, legs ? Math.max(1, legs - 1) : Infinity);
  let L: number;
  if (c.closed) {
    if (laps) L = Math.max(1, Math.round(laps));
    else {
      const want = ((n + 1) * T.legSeconds) / lapT;
      // Prefer a whole number of gates per lap, or one gate per lap.
      const aligned = [n + 1, (n + 1) / 2, (n + 1) * 2].filter((k) => Number.isInteger(k) && Math.abs(k - want) / want <= T.lapSnap).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
      L = Math.max(1, Math.min(T.maxLaps, aligned ?? Math.round(want)));
    }
  } else {
    L = 1;
    if (!legs) n = Math.max(Math.min(n, 1), Math.min(n, Math.floor(lapT / T.minLegSeconds) - 1));
  }
  const cuts = cutsFor(size, n), total = c.lapLength * L, leg = total / (cuts.length + 1);
  n = cuts.length;
  const gates = cuts.map((seats, index): KnockoutGate => {
    const d0 = leg * (index + 1), onLine = c.closed && Math.abs(d0 / c.lapLength - Math.round(d0 / c.lapLength)) < 1e-6;
    const dist = onLine ? d0 : place(c, d0, leg * T.gateSearch), s = wrap(c, dist), q = c.poseAt(0, s);
    return { index, dist, s, seats, pos: { x: q.x, y: q.y, z: q.z }, heading: q.heading, halfWidth: c.sampleAt(0, s).halfWidth };
  });
  return { laps: L, gates, total, legSeconds: leg / v };
}
