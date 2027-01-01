// The skyway balustrade and the shore grind rail.
import { mul, type V } from './mesh';
import { MAT } from './shading';
import { walled, type Site } from './site';

/**
 * Yellow-orange steel posts that curve in to the handrail, strung with cables. A warm strip hidden in
 * the kick plate washes the deck, and a fine white line runs under the deck edge.
 */
export function balustrade(S: Site, p: number) {
  const path = S.t.data.paths[p], PAINT = 0xe09a22, RAIL = 0xe8b02a, TOP = 1.15, KICK = 0.2, step = S.rich ? 1.0 : 1.8;
  const cables = S.level === 0 ? [0.5, 0.82] : [0.42, 0.6, 0.78, 0.96];
  // Posts stand out from the deck edge and bend inward near the top.
  const lean = (h: number) => 0.32 - 0.22 * Math.max(0, (h - 0.7) / (TOP - 0.7)) ** 1.5;
  for (const sg of [-1, 1]) {
    const runs: [number, number][] = [];
    let a = -1;
    for (let s = 0; s <= path.length + 1; s += 1) {
      const q = S.t.sampleAt(p, Math.min(s, path.length)), on = s < path.length && q.style === 'canopyramp' && walled(q, sg);
      if (on && a < 0) a = s;
      if (!on && a >= 0) { if (s - 1 - a > 2) runs.push([a, s - 1]); a = -1; }
    }
    for (const [s0, s1] of runs) {
      const n = Math.max(1, Math.round((s1 - s0) / step)), sAt = (i: number) => s0 + ((s1 - s0) * i) / n;
      const at = (i: number, h: number, o = lean(h)) => S.beside(p, sAt(i), sg, o, h);
      const per = Math.round(24 / step);
      for (let i0 = 0; i0 < n; i0 += per) {
        const i1 = Math.min(n, i0 + per), g = S.g(at(i0, 0)), idx: number[] = [];
        for (let i = i0; i <= i1; i += 2) idx.push(i);
        if (idx[idx.length - 1] !== i1) idx.push(i1);
        const st = idx.map((i) => ({ o: at(i, 0, 0), out: mul(S.left(p, sAt(i)), sg), v: sAt(i) }));
        g.use(MAT.metal, RAIL, 0.1, 0.5).tube(idx.map((i) => at(i, TOP)), 0.05, S.rich ? 8 : 5);
        // Kick plate with a lip that shades the strip.
        g.use(MAT.metal, PAINT, 0.1, 0.5).sweep(st, [[0.0, -0.25], [0.0, 0.08], [0.03, 0.08], [0.03, KICK - 0.03], [-0.03, KICK - 0.03], [-0.03, KICK], [0.36, KICK], [0.36, -0.25]]);
        g.use(MAT.glow, 0xffb060, 4, 0.5).sweep(st, [[0.02, 0.09], [0.02, KICK - 0.04]]);
        // A fine line on the lip keeps the edge in view from the chase camera.
        g.use(MAT.glow, 0xffb060, 1.6, 0.5).sweep(st, [[-0.035, KICK - 0.03], [-0.035, KICK + 0.005], [0.03, KICK + 0.005]]);
        g.use(MAT.glow, 0xe8eeff, 3, 0.5).sweep(st, [[0.37, -0.22], [0.37, -0.26], [0.3, -0.26]]);
        g.use(MAT.metal, 0x9a9a98, 0.5, 0.5);
        for (const h of cables) g.tube(idx.map((i) => at(i, h)), 0.012, 3);
        if (S.rich) {
          g.use(MAT.wire, 0x8a8a88, 0, 0.5);
          for (let k = 0; k < idx.length - 1; k++) {
            const A = at(idx[k], KICK, 0.34), B = at(idx[k + 1], KICK, 0.34), C = at(idx[k + 1], 0.7, 0.34), D = at(idx[k], 0.7, 0.34);
            g.quad(A, B, C, D); g.quad(B, A, D, C);
          }
        }
        g.use(MAT.metal, PAINT, 0.1, 0.5);
        const bev = g.bevel; g.bevel = false;
        for (let i = i0; i < i1 || (i === n); i++) {
          const f = S.fwd(p, sAt(i));
          g.beam(at(i, KICK - 0.02), at(i, 0.72), 0.05, 0.12, f);
          g.beam(at(i, 0.7), at(i, TOP - 0.02), 0.05, 0.12, f);
        }
        g.bevel = bev;
      }
      // The strip washes the deck and leaves the posts and handrail dim.
      for (let s = s0 + 3; s < s1; s += 6) S.lamp(S.beside(p, s, sg, -0.1, 0.9), S.beside(p, s, sg, -2.2), 0xffc890, 0.9, 9, Math.round((s - s0) / 6) % 6 === 2 && sg > 0, 0.1);
    }
  }
}

/** The shore grind rail is brushed steel; a slim, calm line of light along its top keeps it findable. */
export function shoreRail(S: Site) {
  const rail = S.t.data.rails.find((r) => r.name === 'shore-rail');
  if (!rail) return;
  const pts = rail.points.map((q): V => [q.x, q.y + 0.05, q.z]), g = S.g(pts[0]);
  g.use(MAT.signal, 0xc8c4d8, 1.1, 0.5).tube(pts, 0.03, 4);
}
