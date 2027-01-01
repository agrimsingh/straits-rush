import type { Exclusion } from '../../../core/masks';
import type { TrackRuntime } from '../../../sim/trackTypes';
import { bbox, Grid, inRing, ringDist } from '../kit/geom';
import { COVER_INSET, routeSections } from './derive';
import { ROW, type RaceRibbon } from './spec';

/** Mask target for an opaque surface another team lays over the race route. */
export const COVER_TARGET = 'cover';
/** The pressed area stops this far inside the mask, so the seam stays under the new surface. */
const INSET = COVER_INSET;
const STEP = 0.25, REACH = 40;

export const isCoverMask = (m: Pick<Exclusion, 'appliesTo' | 'flags'>) => m.appliesTo.includes(COVER_TARGET) || !!m.flags?.includes(COVER_TARGET);

interface Shape { pts: number[]; half: number | null; lo: number; hi: number }

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Ribbons following the race route wherever `masks` cover its centreline. Each cross-section reaches
 * sideways as far as the masks do, and its height is the route's own surface.
 */
export function maskedRibbons(rt: TrackRuntime, masks: readonly Exclusion[]): RaceRibbon[] {
  if (!masks.length) return [];
  const grid = new Grid<Shape>(32);
  for (const m of masks) {
    const src = m.corridor?.path ?? m.ring;
    if (src.length < (m.corridor ? 2 : 3)) continue;
    const pts = src.flatMap((p) => [p[0], p[1]]), half = m.corridor ? m.corridor.halfWidth : null, b = bbox(pts), h = half ?? 0;
    grid.insert({ minX: b.minX - h, maxX: b.maxX + h, minZ: b.minZ - h, maxZ: b.maxZ + h }, { pts, half, lo: m.minY ?? -Infinity, hi: m.maxY ?? Infinity });
  }
  const masked = (x: number, y: number, z: number) => grid.cell(x, z).some((q) => y >= q.lo && y <= q.hi && (q.half === null ? inRing(q.pts, x, z) : ringDist(q.pts, x, z, false) <= q.half));

  const out: RaceRibbon[] = [];
  for (const r of routeSections(rt)) {
    const S = r.secs, n = S.length;
    if (n < 2) continue;
    const nseg = r.closed ? n : n - 1, on: boolean[] = [];
    for (let i = 0; i < nseg; i++) {
      const a = S[i], b = S[(i + 1) % n];
      on.push(a.solid && b.solid && masked((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2));
    }
    const row = (rows: number[], i: number, s: number) => {
      const q = S[i % n], lx = -Math.cos(q.h), lz = Math.sin(q.h);
      const at = (d: number) => masked(q.x + lx * d, q.y, q.z + lz * d);
      const ext = (side: number) => {
        let lim = REACH;
        // Keep the inside of tight bends from folding over.
        if (Math.abs(q.curv) > 1e-3 && Math.sign(q.curv) === side) lim = Math.min(lim, Math.max(q.hw, 0.9 / Math.abs(q.curv)));
        let d = 0;
        while (d < lim && at(side * (d + STEP))) d += STEP;
        if (d < lim) for (let k = STEP / 2; k > 0.02; k /= 2) if (at(side * (d + k))) d += k;
        return Math.max(0.05, d - INSET);
      };
      rows.push(r3(q.x), r3(q.y), r3(q.z), Math.round(lx * 1e5) / 1e5, Math.round(lz * 1e5) / 1e5, Math.round(q.slope * 1e5) / 1e5, r3(ext(1)), r3(ext(-1)), r3(q.hw), r3(s));
    };
    if (r.closed && on.every(Boolean)) {
      const rows: number[] = [];
      for (let i = 0; i < n; i++) row(rows, i, S[i].s);
      rows.push(...rows.slice(0, ROW - 1), r3(r.length));
      out.push({ rows, closed: true, cover: true });
      continue;
    }
    const start = r.closed ? on.indexOf(false) : 0;
    for (let k = 0; k < nseg; k++) {
      const i = (start + k) % nseg;
      if (!on[i]) continue;
      let len = 0;
      while (k + len < nseg && on[(i + len) % nseg]) len++;
      const rows: number[] = [];
      for (let j = 0; j <= len; j++) row(rows, i + j, S[(i + j) % n].s + Math.floor((i + j) / n) * r.length);
      out.push({ rows, cover: true });
      k += len - 1;
    }
  }
  return out;
}
