// Boundary along Cross Street, drawn into cross-fit's mesh.
import { M, type G } from '../../../lookdev/stretch/dress/geo';
import type { Trackside } from '../../../trackside/types';
import { EDGE } from '../cross-fit/plan';
import type { Fit } from '../cross-fit/site';
import { guarded, type Variant } from './plan';
import { LOOKS, MARK, railing, type Sink, type V } from './railing';
import { watchers } from './watchers';

/** `photo` tells whether cross-photo's lower kerb is laid. */
export function crossEdges(f: Fit, ts: Trackside | undefined, look: Variant, photo: boolean) {
  const t = f.route.t, [a, b] = EDGE, fans = watchers(t, ts, a, b, f.people), hex = LOOKS[look].hex;
  const foot = photo ? 0.2 : 0.36, out = photo ? 0.11 : 0.14;
  for (const side of [1, -1] as const) for (const [s0, s1] of guarded(a, b, side, t.data.corners ?? [], fans)) {
    // Pieces short enough for each to land in the mesh of its stretch.
    const pieces = Math.ceil((s1 - s0) / 60), len = (s1 - s0) / pieces;
    for (let i = 0; i < pieces; i++) {
      const c = s0 + i * len, g = f.pen(c + len / 2), n = Math.ceil(len / 2);
      const pts: V[] = Array.from({ length: n + 1 }, (_, j) => f.edge(c + (len * j) / n, side, out));
      const o = f.edge(c, side, out + 1), road: V = [pts[0]![0] - o[0], 0, pts[0]![2] - o[2]];
      railing(sink(g, hex), pts, look, { foot, road, end: i === pieces - 1 });
    }
    f.tally('railM', Math.round(s1 - s0));
  }
}

function sink(g: G, hex: number): Sink {
  // A little of the street's spill, so the line holds at dusk.
  g.fill = [0.4, 0.38, 0.34];
  let cur = '';
  return {
    quad(part, p, n, ao) {
      if (part !== cur) {
        cur = part;
        if (part === 'mark') g.m(M.paint, MARK, 0, 0.4);
        else g.m(M.paint, hex, 0, 0.45);
      }
      const i = g.vw(p[0], n[0], 0, 0, ao);
      g.vw(p[1], n[1], 0.1, 0, ao); g.vw(p[2], n[2], 0.1, 1); g.vw(p[3], n[3], 0, 1);
      g.quadIdx(i, i + 1, i + 2, i + 3);
    },
  };
}
