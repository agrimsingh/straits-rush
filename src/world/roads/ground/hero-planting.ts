import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import { footwayAt } from '../kit/footway';
import { fullertonX, fullertonZ } from '../kit/fullerton';
import { hash } from '../kit/geom';
import { occupied } from '../kit/occupied';
import type { Garden } from './beds';
import { backEdge } from './hero-plan';

type V3 = [number, number, number];

/** A hand-placed tree. `pit` marks one standing in paving. */
export interface Tree { x: number; y: number; z: number; species: string; h: number; crown: number; pit: boolean }

/** Row of slender trees on the forecourt and the one beside the bus shelter: [x, z]. */
const FORECOURT: [number, number][] = [[15, -258.5], [19.5, -268.5], [23.5, -276.5], [1.5, -270], [38.6, -301.2]];
/** Lamps, picket beds and benches of the showcase props on the forecourt: [x, z, radius]. */
const PROPS: [number, number, number][] = [
  [23.3, -256.1, 0.4], [27.9, -267.1, 0.4], [31.7, -276, 0.4], [24, -281, 0.4], [12, -281, 0.4], [0, -282, 0.4], [22, -272, 0.4],
  [21.9, -263.1, 1.6], [26.3, -273.6, 1.6], [10.5, -258, 1.6], [7, -265.5, 1.6], [17.6, -264.5, 1.6], [6, -281.5, 1.6], [18, -281.5, 1.6],
  [6, -278.8, 0.9], [18, -278.8, 0.9], [38.5, -293.6, 2.2], [35.6, -287, 2.2], [33.8, -283.6, 0.8], [16, -252, 2.5],
];
/** Ground whose city trees give way to the slender row. */
export const TREE_CLEARING: [number, number][] = [[-8, -292], [30, -300], [40, -308], [47, -302], [28, -252], [20, -244], [8, -250], [-8, -259]];

const F = (u: number, v: number): [number, number] => [fullertonX(u, v), fullertonZ(u, v)];
const claimed = (clear: Clearance, x: number, y: number, z: number, r: number) =>
  !clear.empty && (clear.blocked('props', x, z, r, y, y + 3) || clear.blocked('edges', x, z, r, y, y + 1) || clear.blocked('cut', x, z, r));

/** First grass run of `kind` across the corridor at `u`, between v0 and v1: [from, to, y]. */
function strip(city: City, u: number, v0: number, v1: number, kind: string): V3 | null {
  let a = NaN, b = NaN, y = 0;
  for (let v = v0; v < v1; v += 0.2) {
    const f = footwayAt(city, ...F(u, v));
    if (f?.kind === kind && f.surface === 'grass') { if (Number.isNaN(a)) a = v; b = v; y = f.y; } else if (!Number.isNaN(a)) break;
  }
  return Number.isNaN(a) ? null : [a, b, y];
}

export function treesOf(city: City, clear: Clearance, groundY: (x: number, z: number) => number): Tree[] {
  const out: Tree[] = [];
  const ok = (x: number, y: number, z: number, r: number) => !occupied(city, x, z, r) && !city.buildingAt(x, z) && !claimed(clear, x, y, z, r);
  for (const [x0, z0] of FORECOURT) {
    for (const [dx, dz] of [[0, 0], [-1, 0], [0, 1], [0, -1], [-1, 1.2], [-1, -1.2], [0.8, -1.5]]) {
      const x = x0 + dx, z = z0 + dz, f = footwayAt(city, x, z), y = Math.max(f?.y ?? -Infinity, groundY(x, z));
      if (f?.kind === 'road' || !ok(x, y, z, 1.2) || PROPS.some(([a, b, r]) => Math.hypot(a - x, b - z) < r + 1.6)) continue;
      out.push({ x, y, z, species: 'young-street-tree', h: 10.5, crown: 5.5, pit: true });
      break;
    }
  }
  /** Tree in the median near station u0, clear of the railing. */
  const median = (u0: number, h: number, crown: number) => {
    for (const du of [0, 2, -2, 4, -4, 6]) {
      const u = u0 + du, s = strip(city, u, -4, 9, 'median');
      if (!s || s[1] - s[0] < 1.6) continue;
      for (const k of [0.68, 0.55, 0.4, 0.3]) {
        const [x, z] = F(u, s[0] + (s[1] - s[0]) * k);
        if (ok(x, s[2], z, 0.3)) { out.push({ x, y: s[2], z, species: 'mahogany', h, crown, pit: false }); return; }
      }
    }
  };
  // slimmer tree on the median south of the crossover
  median(134, 13, 7.5);
  // mature canopy toward Collyer Quay, on the median and along the west footway
  median(34, 18, 14);
  median(20, 17, 13);
  const E = backEdge(city, -1);
  for (const z0 of [-206, -194, -182, -170]) {
    search: for (const dz of [0, 2, -2, 4]) {
      const e = E.find((q) => q.z === z0 + dz);
      if (!e) continue;
      for (const d of [1.4, 2.2, 3]) {
        const x = e.x - d, y = groundY(x, e.z);
        if (footwayAt(city, x, e.z) || !ok(x, y, e.z, 0.8) || city.buildingAt(x - 1.5, e.z)) continue;
        out.push({ x, y, z: e.z, species: 'mahogany', h: 19, crown: 15, pit: false });
        break search;
      }
    }
  }
  return out;
}

/** Stations of the east grass verge toward Collyer Quay: [u, from, to, y]. */
function vergeStations(city: City) {
  return city.memo('ground.collyerVerge', () => {
    const out: number[][] = [];
    for (let u = 12; u < 84; u += 0.5) {
      const s = strip(city, u, 14, 30, 'verge');
      if (s && s[1] - s[0] >= 0.8) out.push([u, s[0], s[1], s[2]]);
    }
    return out;
  });
}

/** Dense layered planting filling the grass verge on the east side toward Collyer Quay. */
export function plantVerge(g: Garden, city: City, clear: Clearance, owns: (x: number, z: number) => boolean) {
  let run: V3[] = [], last = -1;
  const flush = () => {
    if (run.length >= 5) {
      const pts = run.filter((_, i) => i % 4 === 0 || i === run.length - 1);
      // travelling north, the road lies to the left
      const len = (run.length - 1) * 0.5;
      g.lines.push({ species: 'bed-layered', points: pts, opts: { seed: 11, spacing: len / Math.max(1, Math.round(len / 4.4)) } });
      g.clearances.push({ corridor: pts.map((p) => [p[0], p[2]]), halfWidth: 1.4, affects: 'understory' });
    }
    run = [];
  };
  vergeStations(city).forEach(([u, a, b, y], k) => {
    const w = b - a, [x, z] = F(u, a + w * 0.55);
    if (u - last > 0.6) flush();
    last = u;
    if (!owns(x, z) || claimed(clear, x, y, z, 0.3)) { flush(); return; }
    const at = (du: number, f: number): V3 => { const [px, pz] = F(u + du, a + w * f); return [px, y, pz]; };
    if (w >= 1.4 && !occupied(city, x, z, 0.15)) run.push([x, y, z]); else flush();
    // ground cover closes the strip behind the kerb
    if (k % 2 === 0) g.plants.push({ species: 'groundcover', position: at(0, 0.45 / w), height: 0.3 });
    if (w >= 1.4 && k % 2 === 1) {
      const p = at(0.2, 0.85);
      if (!occupied(city, p[0], p[2], 0.3)) g.plants.push({ species: ['ixora', 'broadleaf-cluster', 'hibiscus'][Math.floor(k / 8) % 3], position: p, height: 0.85 + 0.25 * hash(k, 9) });
    }
    if (w < 1.4 && k % 2) g.plants.push({ species: 'ixora', position: [x, y, z], height: 0.7 });
  });
  flush();
}

/** Outline of the east verge that `plantVerge` fills, as a flat ring. */
export function vergeRing(city: City): number[] {
  const A: number[] = [], B: number[] = [];
  vergeStations(city).forEach(([u, a, b], i) => { if (i % 4 === 0) { A.push(...F(u, a)); B.unshift(...F(u, b)); } });
  return [...A, ...B];
}
