// Low ledges at branch junctions that karts are lifted onto, and detection of slots
// between a static hazard and a wall.
import { clamp } from './math';
import { frameX, frameZ, makeFrame, projClamped, type Hit, type Strip } from './surface';
import type * as T from './types';

/** Tallest ledge at a junction that a kart is lifted onto. */
export const LEDGE_MAX = 2;
/** Gaps between a hazard and a wall narrower than this cannot pass a kart (1.8 m wide). */
export const POCKET_MIN = 2;

const F = makeFrame();
const edge = (st: Strip, s: number, sg: number) => sg * (st.lin(st.hw, s) + st.lin(sg > 0 ? st.shL : st.shR, s));
const at = (st: Strip, s: number, d: number): T.Vec3 => { const f = st.frame(s, F); return { x: frameX(f, d), y: f.y + f.g * d, z: frameZ(f, d) }; };

/**
 * Per strip segment, how far below the deck a kart may be and still be carried onto it.
 * Set where two connected surfaces meet with a low step and no wall between, so a kart
 * crossing late climbs the ledge instead of passing under it into the void.
 */
export function findLedges(strips: Strip[], data: T.TrackData, total: number): Float32Array {
  const out = new Float32Array(total);
  const h: Hit = { st: strips[0], i: 0, t: 0, s: 0, d: 0, y: 0, out: 0 };
  const mark = (st: Strip, i: number, reach: number) => {
    for (let q = -2; q <= 2; q++) {
      const j = st.closed ? st.ix(i + q) : clamp(i + q, 0, st.segs - 1);
      if (st.solid[j]) out[st.base + j] = Math.max(out[st.base + j], reach);
    }
  };
  for (const p of data.paths) {
    const b = p.branch;
    if (!b) continue;
    const st = strips[p.index];
    for (const [par, from, dir] of [[b.parent, 0, 1], [b.toParent, st.segs - 1, -1]] as const) {
      if (dir < 0 && b.dropMerge) continue;
      const P = strips[par], S = data.paths[par].samples;
      let pi = P.seg(dir > 0 ? b.splitS : b.mergeS), apart = 0;
      for (let i = from; i >= 0 && i < st.segs && apart * st.sp < 10; i += dir) {
        let best = Infinity, bi = pi;
        for (let q = -12; q <= 12; q++) {
          const j = P.closed ? P.ix(pi + q) : clamp(pi + q, 0, P.segs - 1);
          projClamped(P, j, st.x[i], st.z[i], h);
          if (h.out < best) { best = h.out; bi = j; }
        }
        pi = bi;
        projClamped(P, pi, st.x[i], st.z[i], h);
        const gap = h.out - st.hw[i] - Math.max(st.shL[i], st.shR[i]);
        apart = gap > 1 ? apart + 1 : 0;
        if (gap > 1 || !st.solid[i] || !P.solid[pi]) continue;
        // Height difference where the two surfaces meet.
        const inner = h.d > 0 ? -1 : 1, m = p.samples[i], o = S[pi];
        const e = at(st, i * st.sp, edge(st, i * st.sp, inner));
        projClamped(P, pi, e.x, e.z, h);
        const dy = e.y - h.y;
        if (Math.abs(dy) < 0.25 || Math.abs(dy) > LEDGE_MAX) continue;
        const walled = (inner > 0 ? m.wallL : m.wallR) || (h.d > 0 ? o.wallL : o.wallR);
        if (walled) continue;
        const reach = Math.min(LEDGE_MAX + 0.5, Math.abs(dy) + 0.8);
        if (dy > 0) mark(st, i, reach); else mark(P, pi, reach);
      }
    }
  }
  return out;
}

export interface HazardPocket {
  hazard: T.Hazard;
  side: 1 | -1;
  /** Clear width between the hazard and the wall. */
  gap: number;
}

/** Slots narrower than a kart between static hazards and the wall beside them. */
export function findPockets(strips: Strip[], data: T.TrackData): HazardPocket[] {
  const out: HazardPocket[] = [];
  for (const hz of data.hazards) {
    if (hz.motion) continue;
    const st = strips[hz.path], S = data.paths[hz.path].samples;
    const m = S[st.near(hz.s)];
    if (!m.solid) continue;
    const gapOf = (sg: number) => Math.abs(edge(st, hz.s, sg) - hz.offset) - hz.radius;
    for (const sg of [1, -1] as const) {
      const gap = gapOf(sg);
      if (gap >= POCKET_MIN || gap < -hz.radius || !(sg > 0 ? m.wallL : m.wallR)) continue;
      out.push({ hazard: hz, side: sg, gap: Math.round(gap * 100) / 100 });
    }
  }
  return out;
}
