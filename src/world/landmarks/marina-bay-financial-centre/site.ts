// Footprints of the complex in landmark space, to find which stretches of wall are exposed.
import type { Vec2 } from '../_kit/kit';
import { CLUB, CLUB_EAST, CLUB_WEST, F1, F2, F3, FP, PAVILION, POOL, T1, T2, T3, type TowerFrame } from './layout';
import type { Side } from './shape';

interface Mass { ring: Vec2[]; top: number }
const mass = (F: TowerFrame, r: readonly Vec2[], top: number): Mass => ({ ring: F.ring(r), top });
const MASSES: Mass[] = [
  mass(F1, T1.core, 150), mass(F1, T1.annex(0), 130),
  mass(F2, T2.core, 230), mass(F2, T2.upper(0), 200), mass(F2, T2.lower(0), 160),
  mass(F3, T3.wingA(0), 230), mass(F3, T3.wingB(0), 225), mass(F3, T3.infillNE, 213), mass(F3, T3.infillSW, 205),
  mass(F2, CLUB_WEST, 8), mass(F2, CLUB_EAST, 8), mass(FP, POOL.ring, 12), mass(FP, PAVILION.ring, 14),
];
const UPPER = mass(F2, CLUB.ring, 14);

export function inRing(x: number, z: number, r: readonly Vec2[]) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
const blocked = (x: number, z: number, y: number) => MASSES.some((m) => m.top > y && inRing(x, z, m.ring)) || (y > 8 && y < 14 && inRing(x, z, UPPER.ring));

/** Exposed stretches [u0, u1] of a side in frame F at height y. */
export function exposed(F: TowerFrame, d: Side, y: number, min = 3): [number, number][] {
  const n = Math.max(1, Math.ceil(d.len / 1.5)), out: [number, number][] = [];
  let start = -1;
  for (let i = 0; i <= n; i++) {
    let open = false;
    if (i < n) {
      const k = (i + 0.5) / n;
      const p = F.at(d.a[0] + (d.b[0] - d.a[0]) * k + d.n[0] * 1.0, d.a[1] + (d.b[1] - d.a[1]) * k + d.n[1] * 1.0);
      open = !blocked(p[0], p[1], y);
    }
    if (open && start < 0) start = i;
    if (!open && start >= 0) { if (((i - start) / n) * d.len >= min) out.push([(start / n) * d.len, (i / n) * d.len]); start = -1; }
  }
  return out;
}

/** How much of a face the two tracks see: 1 for the north and west faces along skyline-glide and marina-night. */
export function exposure(F: TowerFrame, d: Side) {
  const o = F.at(0, 0), p = F.at(d.n[0], d.n[1]), nx = p[0] - o[0], nz = p[1] - o[1];
  // Tracks approach from the north and run down the west side.
  return Math.max(-nz, -nx * 0.95, (nx - nz) * 0.6, nx * 0.7, nz * 0.45);
}

const inTower = (x: number, z: number) => MASSES.some((m) => m.top > 100 && inRing(x, z, m.ring));
const inPodium = (x: number, z: number) => MASSES.some((m) => m.top < 100 && inRing(x, z, m.ring));
const probe = (F: TowerFrame, d: Side, u: number, o: number) => {
  const k = u / d.len;
  return F.at(d.a[0] + (d.b[0] - d.a[0]) * k + d.n[0] * o, d.a[1] + (d.b[1] - d.a[1]) * k + d.n[1] * o);
};

/** Parts of [u0, u1] that do not back onto another tower volume. */
export function unburied(F: TowerFrame, d: Side, u0: number, u1: number): [number, number][] {
  const n = Math.max(1, Math.ceil((u1 - u0) / 1)), out: [number, number][] = [];
  let start = -1;
  for (let i = 0; i <= n; i++) {
    let keep = false;
    if (i < n) { const p = probe(F, d, u0 + ((i + 0.5) / n) * (u1 - u0), 0.6); keep = !inTower(p[0], p[1]); }
    if (keep && start < 0) start = i;
    if (!keep && start >= 0) { out.push([u0 + (start / n) * (u1 - u0), u0 + (i / n) * (u1 - u0)]); start = -1; }
  }
  return out;
}

/** Depth available behind [u0, u1] inside the towers, up to `max`. */
export function roomDepth(F: TowerFrame, d: Side, u0: number, u1: number, max: number) {
  let best = max;
  for (const k of [0.2, 0.35, 0.5, 0.65, 0.8]) {
    const u = u0 + (u1 - u0) * k;
    for (let o = 1; o <= best + 1; o += 0.5) {
      const p = probe(F, d, u, -o);
      if (!inTower(p[0], p[1]) || inPodium(p[0], p[1])) { best = Math.min(best, o - 1); break; }
    }
  }
  return best;
}
