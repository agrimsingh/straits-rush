// Tarmac trackside carries on past the end of a cleared stretch, over city carriageways that do not follow it.
import type * as THREE from 'three';
import { trackOf } from '../../../sim/track/adapter';
import type { TrackRuntime } from '../../../sim/trackTypes';
import type { City } from '../kit/city';
import type { RoadEdge } from '../kit/types';
import { COVER_INSET, Paint, routeSections, type PaintSource } from './derive';
import { RaceField } from './field';
import type { RaceRibbon } from './spec';

/** How far past a cleared stretch the city is still cleared on the main route and on a branch. */
const REACH = 60, MOUTH = 40;
/** Metres of margin around a crossing, and the longest gap between crossings that is closed. */
const PAD = 8, GAP = 30;
/** Below this cosine of the angle between route and carriageway, the two cross. */
const ACROSS = 0.8;

type Sec = ReturnType<typeof routeSections>[number]['secs'][number];
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const usable = (e: RoadEdge) => e.grade !== 'tunnel';

/**
 * Cover ribbons for trackside tarmac that continues from a cleared stretch over a city carriageway:
 * branch mouths, which city asphalt can bury, and main-route tarmac that leaves the streets across one,
 * where city paint runs askew over the racing line.
 * Tarmac that follows its carriageway keeps the lane paint, as trackside intends.
 */
export function spillRibbons(rt: TrackRuntime, kit: (PaintSource & { group?: THREE.Object3D }) | undefined | null, cover: readonly RaceRibbon[], city: City | undefined): RaceRibbon[] {
  if (!cover.length || !city || !kit?.layers || !kit.group?.userData.street || !trackOf(rt)) return [];
  const cleared = new RaceField(cover);
  let tarmac: Paint | null = null;
  const out: RaceRibbon[] = [];
  for (const r of routeSections(rt)) {
    const S = r.secs, n = S.length, nseg = r.closed ? n : n - 1;
    if (n < 2) continue;
    const lift = 0.03 - (r.branch ? 0.008 : 0), reach = r.branch ? MOUTH : REACH;
    const seg = (i: number) => (r.closed ? (i + nseg) % nseg : i);
    const mid = (i: number) => {
      const a = S[i], b = S[(i + 1) % n];
      return { a, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, s: (a.s + (i + 1 < n ? b.s : r.length)) / 2, len: Math.hypot(b.x - a.x, b.z - a.z) };
    };
    const done = Array.from({ length: nseg }, (_, i) => { const m = mid(i); return cleared.heightAt(m.x, m.z, m.y, 1) !== null; });
    const at = (q: Sec, x: number, y: number, z: number, s: number, d: number) =>
      (tarmac ??= new Paint(kit, 'road')).hit(x - Math.cos(q.h) * d, y + q.slope * d + lift, z + Math.sin(q.h) * d, { s, d, tol: 2 });
    const laid = (i: number) => {
      const m = mid(i);
      if (!(m.a.road || (r.branch && m.a.deck)) || !S[(i + 1) % n].solid || Math.abs(m.y - city.ground(m.x, m.z)) > 1.5) return false;
      return [0, 0.6, -0.6].some((f) => at(m.a, m.x, m.y, m.z, m.s, f * m.a.hw)?.tarmac);
    };
    /** How the carriageways under a segment meet the route. */
    const meets = (i: number): 'along' | 'across' | 'none' => {
      const m = mid(i), fx = -Math.sin(m.a.h), fz = -Math.cos(m.a.h);
      let across = false;
      for (const h of city.nearEdges(m.x, m.z, m.a.hw + 12, usable)) {
        if (Math.abs(h.y - m.y) > 1.5) continue;
        const half = h.edge.width / 2;
        if (r.branch) { if (h.dist < half + m.a.hw * 0.7) return 'across'; continue; }
        if (h.edge.kind === 'service') continue;
        const f = city.at(h.edge.id, h.s), k = Math.abs(f.dx * fx + f.dz * fz);
        if (k < ACROSS) { if (h.dist < half + m.a.hw) across = true; }
        else if (h.dist < half) return 'along';
      }
      return across ? 'across' : 'none';
    };

    const on: boolean[] = new Array(nseg).fill(false);
    // A sliver of tarmac between two cleared stretches goes with them.
    for (let i = 0; i + 1 < nseg; i++) if (done[i] && !done[i + 1] && done[i + 2] && laid(i + 1)) done[i + 1] = on[i + 1] = true;
    for (let i = 0; i < nseg; i++) for (const dir of [1, -1]) {
      const j0 = seg(i + dir);
      if (!done[i] || j0 < 0 || j0 >= nseg || done[j0]) continue;
      const run: { j: number; d: number; how: ReturnType<typeof meets> }[] = [];
      let d = 0;
      for (let k = 1; k < nseg && d < reach; k++) {
        const j = seg(i + dir * k);
        if (j < 0 || j >= nseg || done[j] || !laid(j)) break;
        run.push({ j, d, how: meets(j) });
        d += mid(j).len;
      }
      const hits = run.filter((q) => q.how === 'across').map((q) => q.d);
      if (!hits.length) continue;
      // On the main route, only where the tarmac leaves the street network across a carriageway.
      if (!r.branch && (hits[0] > GAP || run.some((q) => q.how === 'along' && q.d > hits[0]))) continue;
      for (const q of run) {
        const prev = Math.max(0, ...hits.filter((h) => h <= q.d)), next = Math.min(Infinity, ...hits.filter((h) => h >= q.d));
        if (q.d - prev <= PAD || next - prev <= GAP || (r.branch && next < Infinity)) on[q.j] = true;
      }
    }

    const row = (rows: number[], i: number, s: number) => {
      const q = S[i % n], lx = -Math.cos(q.h), lz = Math.sin(q.h);
      let y = q.y + lift;
      for (const f of [-0.9, -0.45, 0, 0.45, 0.9]) { const h = at(q, q.x, q.y, q.z, q.s, f * q.hw); if (h) y = Math.min(y, h.y - q.slope * f * q.hw); }
      const ext = (side: number, sh: number) => (sh > 0.3 && !at(q, q.x, q.y, q.z, q.s, side * (q.hw + sh - 0.2)) ? q.hw : q.hw + sh) - COVER_INSET;
      rows.push(r3(q.x), r3(y), r3(q.z), Math.round(lx * 1e5) / 1e5, Math.round(lz * 1e5) / 1e5, Math.round(q.slope * 1e5) / 1e5, r3(ext(1, q.shL)), r3(ext(-1, q.shR)), r3(q.hw), r3(s));
    };
    const start = r.closed ? Math.max(0, on.indexOf(false)) : 0;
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
