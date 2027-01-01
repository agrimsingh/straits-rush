// The Marina Meadows stretch is dressed by its lookdev owner. New dressing stays out of it and the earlier dressing there is kept.
import type { Track } from '../../sim/track';

export const OWNED = { s0: 970, s1: 1310, reach: 60 };

export const ownedS = (s: number) => s >= OWNED.s0 && s <= OWNED.s1;

/** Whether a circle of radius r touches the owned stretch: 60 m either side of the centreline, with flat ends. */
export function ownedGround(t: Track) {
  const p = t.data.paths[0], step = Math.max(1, Math.round(4 / p.spacing));
  const line = p.samples.filter((m, i) => ownedS(m.s) && i % step === 0);
  const a = t.sampleAt(0, OWNED.s0), b = t.sampleAt(0, OWNED.s1);
  const along = (m: typeof a, x: number, z: number) => (x - m.pos.x) * m.tangent.x + (z - m.pos.z) * m.tangent.z;
  const xs = line.map((m) => m.pos.x), zs = line.map((m) => m.pos.z);
  const box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return (x: number, z: number, r = 0) => {
    const R = OWNED.reach + r;
    if (x < box[0] - R || x > box[1] + R || z < box[2] - R || z > box[3] + R) return false;
    let best = Infinity, at = 0;
    for (const m of line) { const e = Math.hypot(m.pos.x - x, m.pos.z - z); if (e < best) { best = e; at = m.s; } }
    if (best > R) return false;
    if (at < OWNED.s0 + 8 && along(a, x, z) < -r) return false;
    if (at > OWNED.s1 - 8 && along(b, x, z) > r) return false;
    return true;
  };
}
