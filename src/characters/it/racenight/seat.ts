/** Seats a full house on the scattered stands. Node-safe. */
import { fill, hash, noise, rnd, type Caster, type Mix, type Person, type Spot } from '../stands/layout';
import type { Benches, Tier } from './benches';

/** Metres of bench per person, and the share of seats left empty. */
const PITCH = 0.6, GAPS = 0.03;
/** Metres the sitters move toward the track. */
const FWD = 0.08;

const seedOf = (id: string) => { let s = 0; for (const ch of id) s = hash(s + ch.charCodeAt(0)); return s; };

export function spotsOf(t: Tier, seed: number): Spot[] {
  const out: Spot[] = [];
  t.benches.forEach(({ a, b, h, seat }, r) => {
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / PITCH));
    const fx = -Math.sin(h) * FWD, fz = -Math.cos(h) * FWD;
    for (let i = 0; i < n; i++) {
      if (rnd(seed + r * 131 + i, 3) < GAPS) continue;
      const k = (i + 0.5) / n;
      out.push({ x: a[0] + (b[0] - a[0]) * k + fx, y: a[1] + (b[1] - a[1]) * k, z: a[2] + (b[2] - a[2]) * k + fz, h, seat, sit: true });
    }
  });
  return out;
}

function middle(t: Tier): [number, number] {
  let x = 0, z = 0;
  for (const { a, b } of t.benches) { x += (a[0] + b[0]) / 2; z += (a[2] + b[2]) / 2; }
  const n = Math.max(1, t.benches.length);
  return [x / n, z / n];
}

/** Neighbouring blocks of one curved stand, at most `most` to a crowd. */
export function gather(tiers: Tier[], most = 4): Tier[][] {
  const out: Tier[][] = [];
  for (const t of tiers) {
    if (!t.benches.length) continue;
    const g = out[out.length - 1], last = g?.[g.length - 1];
    if (g && last && g.length < most && last.covered === t.covered) {
      const p = middle(last), q = middle(t);
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 18 && Math.abs(last.benches[0]!.a[1] - t.benches[0]!.a[1]) < 0.05) { g.push(t); continue; }
    }
    out.push([t]);
  }
  return out;
}

export interface Seated { id: string; covered: boolean; s: number; people: Person[] }

/**
 * Each straight block is filled on its own, so rows stay whole around a bend. `along` gives the route
 * position beside a point and `eye` the point on the track from which that position is usually seen.
 */
export function seatAll(B: Benches, C: Caster, mix: Mix, along: (x: number, y: number, z: number) => number, eye: (s: number) => [number, number]): Seated[] {
  const seed = seedOf(B.set);
  return gather(B.tiers).map((g, k) => {
    const people: Person[] = [];
    let s = 0;
    g.forEach((t, j) => {
      const [x, z] = middle(t), at = along(x, t.benches[0]!.a[1], z), id = hash(seed + k * 101 + j);
      s += at / g.length;
      for (const p of fill({ seed: id, spots: spotsOf(t, id), covered: t.covered, eye: eye(at) }, C, mix)) {
        // Floodlight falls in broad pools that run on across the joints of a curved stand.
        if (g.length > 1) p.gain *= 0.92 + 0.16 * noise(seed, p.x / 14, p.z / 14);
        people.push(p);
      }
    });
    return { id: `${B.set}:${k}`, covered: g[0]!.covered, s, people };
  });
}
