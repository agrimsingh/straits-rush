// Along the lawn the metal balustrade gives way to a low granite-edged bed of strap-leaved planting,
// as on the real promenade. Over the water the balustrade stays. Spectators watch from gaps in the beds.
import * as THREE from 'three';
import type { Ramp } from '../../../../sim/track';
import type { CrowdsService } from '../../../crowds/api';
import { M, Rng, Xf, cross, dot, scaleHex, sub, type G, type V } from '../../../lookdev/stretch/dress/geo';
import { addClearance, plant, trunksNear, type PlantSpec } from '../../../vegetation/core/api';
import type { TracksideCut } from '../../types';
import type { Build } from '../stunts-c/kit';
import type { Look } from './flag';

type Ring = [number, number][];
/** Spans of the main route, per side, where lawn lies level beside the walk, and the gaps in them kept for spectators. */
export const EDGES: { side: number; s0: number; s1: number; gaps: [number, number][] }[] = [
  { side: -1, s0: 3804, s1: 3876, gaps: [[3828, 3840], [3854, 3866]] },
  { side: 1, s0: 3826, s1: 3876, gaps: [[3834, 3850], [3860, 3870]] },
];
const DEPTH = 2.8, WALL = 0.4, STONE = 0x9a968f, UP: V = [0, 1, 0];

function face(g: G, a: V, b: V, c: V, d: V, n: V, ao0 = 1, ao1 = 1, uv?: number[]) {
  if (dot(cross(sub(b, a), sub(d, a)), n) >= 0) g.quadW(a, b, c, d, ao0, ao1, uv);
  else g.quadW(b, a, d, c, ao0, ao1, uv && [uv[2]!, uv[3]!, uv[0]!, uv[1]!, uv[6]!, uv[7]!, uv[4]!, uv[5]!]);
}

/** Returns how to grow the planting and clear the balustrade, which gives back its undo. */
export function promenade(K: Build, r: Ramp, look: Look, crowds?: CrowdsService, cut?: (c: TracksideCut) => () => void): (() => (() => void)[]) | undefined {
  if (look !== 'steps' && look !== 'lawn') return undefined;
  const t = K.t, plants: PlantSpec[] = [], rings: Ring[] = [], cuts: TracksideCut[] = [];
  for (const { side, s0, s1, gaps } of EDGES) {
    const R = new Rng(s0), fw = K.fwd(side);
    /** Point `e` outside the edge, `h` above the walk. */
    const at = (s: number, e: number, h: number) => K.out(s, side, e, h);
    const dir = (s: number, k: number): V => { const a = at(s, 0, 0), b = at(s, 1, 0); return [(b[0] - a[0]) * k, 0, (b[2] - a[2]) * k]; };
    const fwd = (s: number, k: number): V => { const a = at(s, 0, 0), b = at(s + 1, 0, 0); return [(b[0] - a[0]) * k, 0, (b[2] - a[2]) * k]; };
    const ring = (a: number, b: number, e0: number, e1: number): Ring => {
      const o: Ring = [], n = Math.max(1, Math.ceil((b - a) / 10));
      for (let i = 0; i <= n; i++) { const p = at(a + ((b - a) * i) / n, e0, 0); o.push([p[0], p[2]]); }
      for (let i = n; i >= 0; i--) { const p = at(a + ((b - a) * i) / n, e1, 0); o.push([p[0], p[2]]); }
      return o;
    };
    /** A run of granite blocks from e0 to e1. */
    const course = (a0: number, a1: number, e0: number, e1: number, top: number, tone = STONE) => {
      const g = K.g, n = Math.max(1, Math.round((a1 - a0) / 1.5)), w = (a1 - a0) / n;
      for (let i = 0; i < n; i++) {
        const u0 = a0 + i * w, u1 = u0 + w - 0.015;
        g.m(M.concrete, scaleHex(tone, R.r(0.93, 1.05)));
        face(g, at(u0, e0, -0.4), at(u1, e0, -0.4), at(u1, e0, top), at(u0, e0, top), dir(u0, -1), 0.6, 1, [u0, 0.3, u1, 0.3, u1, 1.1, u0, 1.1]);
        face(g, at(u0, e0, top), at(u1, e0, top), at(u1, e1, top), at(u0, e1, top), UP);
        face(g, at(u0, e1, -0.5), at(u1, e1, -0.5), at(u1, e1, top), at(u0, e1, top), dir(u0, 1), 0.6, 1, [u0, 0.3, u1, 0.3, u1, 1.1, u0, 1.1]);
        g.flat(0x2e2d2c, 1); face(g, at(u1 - 0.01, e0 + 0.02, -0.4), at(u1 + 0.025, e0 + 0.02, -0.4), at(u1 + 0.025, e0 + 0.02, top - 0.01), at(u1 - 0.01, e0 + 0.02, top - 0.01), dir(u0, -1));
      }
      g.m(M.concrete, tone);
      for (const [s, k] of [[a0, -1], [a1, 1]] as const) face(g, at(s, e0, -0.5), at(s, e1, -0.5), at(s, e1, top), at(s, e0, top), fwd(s, k), 0.6, 1);
    };
    const bed = (a: number, b: number, h = WALL, tall = 1) => {
      if (b - a < 2) return;
      K.begin((a + b) / 2);
      const lip = 0.28;
      course(a, b, 0, lip, h); course(a, b, DEPTH - lip, DEPTH, h);
      K.g.flat(0x34402a, 1); face(K.g, at(a, lip, h - 0.08), at(b, lip, h - 0.08), at(b, DEPTH - lip, h - 0.08), at(a, DEPTH - lip, h - 0.08), UP);
      K.g.m(M.concrete, STONE);
      for (const [s, k] of [[a, -1], [b, 1]] as const) face(K.g, at(s, lip, -0.5), at(s, DEPTH - lip, -0.5), at(s, DEPTH - lip, h), at(s, lip, h), fwd(s, k), 0.6, 1);
      const step = K.hi ? 0.75 : 1.0;
      for (let j = 0; j < 2; j++) for (let s = a + 0.6 + j * 0.5; s < b - 0.5; s += step) {
        const broad = R.p(j ? 0.6 : 0.35);
        plants.push({ species: broad ? 'broadleaf-cluster' : 'ornamental-grass', position: at(s + R.r(-0.2, 0.2), (j ? 1.9 : 0.95) + R.r(-0.15, 0.15), h - 0.14), height: (broad ? 1.0 : 0.95) * R.r(0.85, 1.2) * (j ? 1.2 : 1) * tall });
      }
      rings.push(ring(a, b, -0.2, DEPTH + 0.3));
    };
    /** Rows of spectators facing the walk, turned a little toward oncoming drivers. */
    const watch = (a: number, b: number, rows: [number, number][]) => {
      const f: Xf = K.side((a + b) / 2, side, 0), h = (b - a) / 2;
      K.rng = new Rng(Math.round(a * 3 + side));
      rows.forEach(([e, y], j) => {
        for (let x = -h + 0.5 + (j % 2) * 0.35; x < h - 0.4; x += R.r(0.62, 0.85)) {
          if (R.p(0.1)) continue;
          const p = f.p(x, 0, -e);
          if (trunksNear(p[0], p[2], 0.5).length) continue;
          K.person(f, x, y, -e - R.r(-0.1, 0.1), R.pick(['cheer', 'cheer', 'clap', 'watch', 'photo', 'cheer']), { yaw: -fw * 0.6 });
        }
      });
      rings.push(ring(a, b, -0.2, rows[rows.length - 1]![0] + 0.6));
    };

    let from = s0;
    for (const [a, b] of gaps) {
      bed(from, a); from = b;
      if (look === 'steps') {
        // Three broad granite steps rising from the walk.
        K.begin((a + b) / 2);
        const rows: [number, number][] = [];
        for (let j = 0; j < 3; j++) { const e = 0.4 + j * 1.0, y = 0.2 + j * 0.4; course(a + 0.3, b - 0.3, e, e + 1.0, y, 0xa6a29a); rows.push([e + 0.5, y]); }
        watch(a + 0.3, b - 0.3, rows);
      } else {
        bed(a, b, 0.22, 0.6);
        const p = at((a + b) / 2, DEPTH + 1, 0), y = K.ground(p[0], p[2]) - p[1];
        watch(a - 4, b + 4, [[DEPTH + 0.5, y], [DEPTH + 1.3, y], [DEPTH + 2.1, y]]);
      }
    }
    bed(from, s1);

    const box = new THREE.Box3();
    for (const s of [s0, s1]) for (const e of [-1, 2]) for (const h of [-1, 2]) box.expandByPoint(new THREE.Vector3(...at(s, e, h)));
    cuts.push({ layers: ['solid', 'detail', 'fence'], box, hit: (x, y, z) => {
      if (y < box.min.y || y > box.max.y) return false;
      const l = t.locateOn(0, x, y, z, r.s), e = l.offset * side - l.halfWidth, h = y - l.y;
      return l.s > s0 && l.s < s1 && e > -0.05 && e < 0.6 && h > 0.1 && h < 1.4;
    } });
  }
  return () => {
    const out: (() => void)[] = [];
    if (cut) for (const c of cuts) out.push(cut(c));
    rings.forEach((ring, i) => {
      const c = addClearance({ polygon: ring, affects: 'understory', clearGrass: false, margin: 0 }); out.push(() => c.remove());
      if (crowds) out.push(crowds.suppress(`waterfront-landing:${i}`, { ring }));
    });
    const grown = plant(plants.filter((p) => !trunksNear(p.position[0], p.position[2], 0.5).length)); out.push(() => grown.remove());
    return out;
  };
}
