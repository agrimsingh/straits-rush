/** The terraces of the Event Plaza. Node-safe. */
import type { City } from '../../../world/crowds/sim/city';
import { inRing } from '../../../world/crowds/sim/geom';
import type { LandmarkDeck } from '../../../world/crowds/sim/sources';
import { ORIGIN as MBS, TERR, terrSpan } from '../../../world/landmarks/marina-bay-sands/podium-plan';
import { PLAZA } from '../../../world/landmarks/marina-bay-sands/site';
import { headingOf } from '../promenade/cast';

/** One terrace of a stepped plaza. `front` is its lower edge, `back` its upper edge. */
export interface Terrace {
  k: number; y: number; front: [number, number][]; back: [number, number][]; len: number; at: number[]; deck: LandmarkDeck;
  /** The drawn arc the coarse deck outline follows: centre, radius, and the angle at station 0 and at the end. */
  arc?: { cx: number; cz: number; r: number; a0: number; a1: number };
}

/** Whether (x, z) lies on one of the stair aisles cut across the terraces. */
export function inAisle(T: Terrace, x: number, z: number, pad = 0.4) {
  if (!T.arc) return false;
  const dx = x - T.arc.cx, dz = z - T.arc.cz, r = Math.hypot(dx, dz), a = Math.atan2(dz, dx) - TERR.a;
  return [-0.5, 0, 0.5].some((s) => Math.abs(a - s * terrSpan(3)) * r < 1.2 + pad);
}

/** Whether (x, z) is open deck in front of or beside the terraces, with a view of the bay past them. */
export function besideTerraces(x: number, z: number) {
  const lx = x - MBS[0], lz = z - MBS[2];
  if (!inRing(lx, lz, PLAZA)) return false;
  const dx = lx - TERR.c[0], dz = lz - TERR.c[1], r = Math.hypot(dx, dz), a = Math.abs(Math.atan2(dz, dx) - TERR.a);
  if (r < TERR.r0 - 0.8) return true;
  // Clear of the side walls, and never behind the back wall.
  const k = Math.min(TERR.n - 1, Math.max(0, Math.floor((r - TERR.r0) / TERR.dr)));
  return (a - terrSpan(k)) * r > 1.2;
}

export function terracesOf(city: City): Terrace[] {
  const out: Terrace[] = [];
  for (const d of city.src.decks) {
    if (!d.step || d.landmark !== 'marina-bay-sands') continue;
    const h = d.ring.length / 2, front = d.ring.slice(0, h).map((p) => [p[0], p[1]] as [number, number]), back = d.ring.slice(h).reverse().map((p) => [p[0], p[1]] as [number, number]);
    const at = [0];
    for (let i = 1; i < h; i++) at.push(at[i - 1]! + Math.hypot(front[i]![0] - front[i - 1]![0], front[i]![1] - front[i - 1]![1]));
    const T: Terrace = { k: d.step.k, y: d.y(d.step.line[0]![0], d.step.line[0]![1]), front, back, len: at[h - 1]!, at, deck: d };
    const cx = MBS[0] + TERR.c[0], cz = MBS[2] + TERR.c[1], r = TERR.r0 + T.k * TERR.dr, f0 = front[0]!, f1 = front[h - 1]!;
    if (Math.abs(Math.hypot(f0[0] - cx, f0[1] - cz) - r) < 0.5) T.arc = { cx, cz, r, a0: Math.atan2(f0[1] - cz, f0[0] - cx), a1: Math.atan2(f1[1] - cz, f1[0] - cx) };
    out.push(T);
  }
  return out.sort((a, b) => a.k - b.k);
}

/** A point `s` along a terrace and `depth` metres in from its lower edge, with the heading downhill. */
export function onTerrace(T: Terrace, s: number, depth: number) {
  if (T.arc) {
    const A = T.arc, a = A.a0 + (A.a1 - A.a0) * Math.max(0, Math.min(1, s / T.len)), c = Math.cos(a), n = Math.sin(a);
    return { x: A.cx + c * (A.r + depth), z: A.cz + n * (A.r + depth), yaw: headingOf(-c, -n), w: TERR.dr };
  }
  let i = 0;
  while (i < T.at.length - 2 && T.at[i + 1]! < s) i++;
  const u = Math.max(0, Math.min(1, (s - T.at[i]!) / (T.at[i + 1]! - T.at[i]! || 1)));
  const lerp = (L: [number, number][], c: 0 | 1) => L[i]![c] + (L[i + 1]![c] - L[i]![c]) * u;
  const fx = lerp(T.front, 0), fz = lerp(T.front, 1), bx = lerp(T.back, 0) - fx, bz = lerp(T.back, 1) - fz, w = Math.hypot(bx, bz) || 1;
  return { x: fx + (bx / w) * depth, z: fz + (bz / w) * depth, yaw: headingOf(-bx, -bz), w };
}

export const terraceAt = (L: Terrace[], x: number, z: number) => L.find((T) => x >= T.deck.box.minX && x <= T.deck.box.maxX && z >= T.deck.box.minZ && z <= T.deck.box.maxZ && inRing(x, z, T.deck.ring));

/** Station along a terrace and depth in from its lower edge. */
export function terraceStation(T: Terrace, x: number, z: number) {
  let best = Infinity, s = 0, depth = 0;
  for (let i = 0; i + 1 < T.front.length; i++) {
    const a = T.front[i]!, b = T.front[i + 1]!, l = T.at[i + 1]! - T.at[i]! || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l;
    const t = Math.max(0, Math.min(l, (x - a[0]) * tx + (z - a[1]) * tz)), dx = x - a[0] - tx * t, dz = z - a[1] - tz * t, d = Math.hypot(dx, dz);
    if (d < best) { best = d; s = T.at[i]! + t; depth = d; }
  }
  return { s, depth };
}
