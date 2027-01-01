// Boundary along Cecil Street, added to cecil-bake's pack so it shares that layer's material and draw calls.
import type { Track } from '../../../../sim/track';
import type { CrowdSpot } from '../../../crowds/api';
import type { Trackside } from '../../../trackside/types';
import { CUTS, GROUND_END, S0 } from '../cecil-bake/layout';
import type { Frame, Model, Pack, Placement } from '../cecil-bake/pack';
import { Mats, type Mesh } from '../cecil-fit/mesh';
import { guarded, type Variant } from './plan';
import { LOOKS, MARK, railing, type Part, type V } from './railing';
import { watchers } from './watchers';

const UNIT = 6, OUT = 0.15, FOOT = 0.25;
/** Where cecil-fit's verge along the park shortcut starts, and the station on Cecil Street it joins. */
const CUT0 = 112, JOIN = 1630;
/** Where the hedged entry to the bend into Cecil Street begins. */
const ENTRY = 1486;

/** Whether the planted verges of Maxwell Road leave the entry to the first corner open. */
export const openEntry = (q: URLSearchParams) => q.get('photo') !== '0' && !['0', 'seat'].includes(q.get('it.duskverges') ?? '');

export interface CecilHost {
  t: Track; ts: Trackside; pack: Pack;
  placed: (Placement & { s: number })[];
  spots: CrowdSpot[];
  /** True when cecil-fit replaced the fence along the park shortcut. */
  cut: boolean;
  /** True when the planted verges of Maxwell Road leave the entry to the first corner open. */
  entry: boolean;
  edge(s: number, side: number, out?: Frame): Frame;
}

function draw(m: Mesh, L: number, look: Variant, end: boolean) {
  const pts: V[] = [[0, 0, OUT], [L, 0, OUT]];
  const tone: Record<Part, number> = { rail: 1.2, post: 1.05, bar: 1.05, mark: 1 };
  railing({
    quad(part, p, n, ao) {
      m.use(part === 'mark' ? 'efmark' : 'efrail', tone[part]).lit(part === 'mark' ? 0.25 : look === 'bars' ? 0.12 : 0.06);
      const i = m.vert(p[0], n[0], undefined, ao);
      m.vert(p[1], n[1], undefined, ao); m.vert(p[2], n[2], undefined, 1); m.vert(p[3], n[3], undefined, 1);
      m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3);
    },
  }, pts, look, { foot: FOOT, road: [0, 0, -1], span: 2, far: m.far, end });
}

/** Copy of a cover model whose leaves keep behind the railing and below its top rail near the front. */
function trimmed(src: Model, pack: Pack): Model {
  const pos = src.pos.slice();
  for (let i = 0; i < src.mat.length; i++) {
    if (pack.mats[src.mat[i]!]!.kind !== 8) continue;
    const y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!, k = Math.min(1, Math.max(0, 1 - (z - 0.3) / 1.2));
    pos[i * 3 + 2] = z < 1.2 ? 0.3 + (Math.max(z, -0.3) + 0.3) * 0.6 : z;
    if (y > 0.3) pos[i * 3 + 1] = 0.3 + (y - 0.3) * (1 - 0.35 * k);
  }
  return { ...src, pos };
}

/** Frame on the left edge of a path. */
function leftEdge(t: Track, path: number, s: number, lift: number, o: Frame): Frame {
  const f = t.frameAt(path, s), d = f.L;
  o.x = f.x + f.fz * d; o.z = f.z - f.fx * d; o.ax = f.fx; o.az = f.fz; o.ox = f.fz; o.oz = -f.fx;
  o.y = t.pointAt(path, s, d).y + lift;
  return o;
}

/** Lays the boundary and returns its length in metres. */
export function cecilEdges(H: CecilHost, look: Variant): number {
  const mats = new Mats(H.pack);
  mats.def('efrail', 'painted-metal', look === 'bars' ? 0x3a5c48 : LOOKS[look].hex, 0.45, 0.1, 1);
  mats.def('efmark', 'paint', MARK, 0.4, 0, 0);
  mats.put('efrail', (m) => draw(m, UNIT, look, false), UNIT);
  mats.put('efend', (m) => draw(m, UNIT, look, true), UNIT);
  let metres = 0;
  const lay = (a: number, b: number, s: (u: number) => number, frame: (u: number, out: Frame) => Frame) => {
    const n = Math.max(1, Math.round((b - a) / UNIT)), L = (b - a) / n, tmp = H.edge(S0, 1);
    for (let i = 0; i < n; i++) {
      const u = a + i * L;
      H.placed.push({ model: i === n - 1 ? 'efend' : 'efrail', s: s(u), frame: frame(u, H.edge(S0, 1)), bend: (k) => frame(u + k, tmp), sx: L / UNIT, u0: u });
    }
    metres += b - a;
  };

  const fans = watchers(H.t, H.ts, S0, GROUND_END, H.spots);
  const cp = H.t.data.paths.findIndex((p) => p.id === 'park-cut');
  const cut = H.cut && cp > 0;
  const runs: [number, number, number][] = [];
  for (const [a, b, side] of CUTS) {
    const from = cut && side > 0 && a > 1600 ? JOIN : a;
    for (const [s0, s1] of guarded(from, b, side, H.t.data.corners ?? [], fans)) runs.push([s0, s1, side]);
  }
  for (const p of H.placed) {
    if (!p.bend || !(p.model.startsWith('cf-') || /^(cfcut|(mound|mid|narrow)-)/.test(p.model))) continue;
    const f = p.frame, side = f.ax * f.oz - f.az * f.ox < 0 ? 1 : -1;
    if (!runs.some(([a, b, sd]) => sd === side && p.s > a - 5 && p.s < b)) continue;
    const name = 'ef-' + p.model;
    for (const x of ['', '_far']) { const m = H.pack.models.get(p.model + x); if (m && !H.pack.models.has(name + x)) H.pack.models.set(name + x, trimmed(m, H.pack)); }
    p.model = name;
  }
  for (const [s0, s1, side] of runs) {
    // Carry the line back along the inside of the bend into Cecil Street.
    const from = H.entry && side > 0 && s0 === S0 ? ENTRY : s0;
    lay(from, s1, (u) => u, (u, o) => {
      // cecil-bake's edge table starts 10 m before S0.
      const f = u < S0 - 10 ? leftEdge(H.t, 0, u, 0, o) : H.edge(u, side, o);
      // The kerb before s 1500 stands a little higher.
      if (from < s0) f.y += 0.1 * Math.min(1, Math.max(0, (S0 - u) / 2));
      return f;
    });
  }
  if (cut) {
    // The inside of the bend where the shortcut rejoins.
    const end = H.t.data.paths[cp]!.length - 0.01;
    lay(CUT0, end + (JOIN - 1621), () => 1610, (u, o) => {
      if (u > end) return H.edge(Math.min(JOIN + 2, 1621 + (u - end)), 1, o);
      return leftEdge(H.t, cp, u, 0, o);
    });
  }
  return Math.round(metres);
}
