// Plan of the Empress Place Building. Local +x runs south-east toward Cavenagh Bridge, +z toward the river.
import type { Vec2, Vec3 } from '../_kit/meta';

export const FRAME = { origin: [-180, 4, -490] as Vec3, rotationY: -Math.atan2(0.6986, 1) };

/** Storey heights in metres. */
export const Y = {
  foot: -3, plinth: 0.6, sill: 1.15, spring: 3.75, band: 5.75, ledge: 6.6,
  win0: 7.0, win1: 10.2, top0: 11.75, top1: 13.15, cap: 13.95, soffit: 14.95, eave: 15.6, parapet: 16.35,
  up0: 17.3, up1: 19.9, upCap: 20.3, upSoffit: 20.9, upEave: 21.5,
  canopy: 5.6, terrace: 1.05,
};

export interface Rect { x0: number; x1: number; z0: number; z1: number }
export const R = (x0: number, x1: number, z0: number, z1: number): Rect => ({ x0, x1, z0, z1 });
export const ring = (r: Rect, g = 0): Vec2[] => [[r.x0 - g, r.z0 - g], [r.x1 + g, r.z0 - g], [r.x1 + g, r.z1 + g], [r.x0 - g, r.z1 + g]];

export type Side = 'n' | 's' | 'e' | 'w';
export interface Block extends Rect { id: string; top: number; bay: number }

const B = (id: string, x0: number, x1: number, z0: number, z1: number, bay = 4.3, top = Y.eave): Block => ({ id, x0, x1, z0, z1, bay, top });

/** Historic three-storey ranges. They abut and never overlap. */
export const BLOCKS: Block[] = [
  B('west', -66.5, -58.5, -10.5, 1.5, 4),
  B('nw', -58.5, -41.5, -35.5, 13),
  B('spine', -41.5, -20.5, -11.5, 7, 4.2),
  B('arm', -50.5, -41.5, 13, 26.5),
  B('arm2', -41.5, -33.5, 7, 26.5),
  B('central', -20.5, 1, -29, 18),
  B('link', 1, 28, -16.5, 2, 4.5),
  B('se', 28, 45.5, -24, 41.5, 4.4),
  B('east', 45.5, 61.5, -16, 12.5, 4),
  B('porch', 61.5, 69, -11, 7.5, 6),
];
export const block = (id: string) => BLOCKS.find((b) => b.id === id)!;

/** Fourth storey over the river arm, with a flat plant deck. */
export const TOWER = R(-48, -33.5, 1, 26.5);
export const TOWER_HIP = 14.5;
/** Single-storey carriage porches north of the central block. */
export const PORCHES = [R(-20.5, -15, -36, -29), R(-4.5, 1, -36, -29)];
/** 2015 Kwek Hong Png Wing: a metal-clad box over a glazed ground floor. */
export const KWEK = R(-40.3, -22.3, -31, -11.5);
export const KWEK_Y = { under: 6.4, top: 17.6 };
/**
 * 2015 Riverfront Wing after the architect's plan. The glazed line runs from the river arm to the south-east wing.
 * `core` ends the stair core at the west end, `split` divides restaurant and gallery, `c0`/`c1` bound the canopy.
 */
export const WING = { x0: -33.5, x1: 28, front: 30, glass: 26, back: 2, notch: 18, rear: 7, core: -27.5, split: 1, c0: -27.7, c1: 24.6, slab: 0.4 };
/** Splayed entrance portal: outer tips on the canopy line and inner jambs on the glass line. */
export const PORTAL = { o0: 4.6, i0: 8.6, i1: 20.6, o1: 24.6 };
export const PORTAL_CHEEKS: Vec2[][] = [
  [[PORTAL.o0, WING.glass], [PORTAL.i0, WING.glass], [PORTAL.o0, WING.front]],
  [[PORTAL.i1, WING.glass], [PORTAL.o1, WING.glass], [PORTAL.o1, WING.front]],
];
/** Canopy posts, only in front of the restaurant. */
export const POSTS = Array.from({ length: 7 }, (_, i) => WING.core + 0.1 + (i * (PORTAL.o0 - WING.core - 0.1)) / 7);
/** Circular skylights over the gallery. */
export const SKY = { x: 10.3, z: 6.6, dx: 4.2, dz: 4.1, r: 0.85 };
export const SKYLIGHTS: Vec2[] = Array.from({ length: 15 }, (_, i) => [SKY.x + (i % 3) * SKY.dx, SKY.z + Math.floor(i / 3) * SKY.dz]);
/** Timber-decked island in the gallery roof, ringed by glazing. */
export const ISLAND = R(5.4, 23.6, 4.6, WING.glass);
/** Freestanding lettered screen behind the entrance. */
export const SCREEN = { x0: 9.6, x1: 19.6, z: 20.4, h: 2.9 };

/** Riverfront plaza, level with the wing floor, ending on a diagonal edge. */
export const EDGE = { x0: -33.5, z0: 30.3, k: 0.3, x1: 45.5 };
export const edgeZ = (x: number) => EDGE.z0 + (x - EDGE.x0) * EDGE.k;
const EL = Math.hypot(1, EDGE.k);
/** Unit vectors along the edge (east) and outward toward the river. */
export const EDGE_D: Vec2 = [1 / EL, EDGE.k / EL], EDGE_N: Vec2 = [-EDGE.k / EL, 1 / EL];
/** Point s metres along the edge from its west end and o metres outward. */
export const onEdge = (s: number, o = 0): Vec2 => [EDGE.x0 + EDGE_D[0] * s + EDGE_N[0] * o, EDGE.z0 + EDGE_D[1] * s + EDGE_N[1] * o];
export const EDGE_L = (EDGE.x1 - EDGE.x0) * EL;
/** Broad flight cut into the edge in front of the entrance, in edge coordinates. */
export const STEPS = { s: (15 - EDGE.x0) * EL, top: 6.5, foot: 9.5, n: 7, tread: 0.42 };
export const STEP_RUN = STEPS.n * STEPS.tread;
export const STEP_CUT: Vec2[] = [onEdge(STEPS.s - STEPS.foot), onEdge(STEPS.s - STEPS.top, -STEP_RUN), onEdge(STEPS.s + STEPS.top, -STEP_RUN), onEdge(STEPS.s + STEPS.foot)];
export const PLAZA: Vec2[] = [[EDGE.x0, WING.glass], [28, WING.glass], [28, 41.5], [EDGE.x1, 41.5], onEdge(EDGE_L), ...[...STEP_CUT].reverse(), onEdge(0)];
/** Ramp down from the west end of the plaza, along the river arm. */
export const RAMP = R(-46, -33.5, 26.5, 28.5);
/** Planted stairs and switchback ramp at the south-east corner. */
export const GARDEN = R(45.5, 69, 41.5, 54.3);
export const LANTERN = R(-12.75, -6.75, -9, -3);

export interface Face {
  b: Block; side: Side; i: number;
  /** Left end seen from outside, direction along, outward normal. */
  o: Vec2; d: Vec2; n: Vec2; rot: number; L: number;
  /** Convex (true) or re-entrant corner at each end. */
  out0: boolean; out1: boolean;
  bays: number; pitch: number;
  /** 0 hidden, 1 ordinary, 2 seen from the track or an entrance. */
  rank: 0 | 1 | 2;
}

export const at = (f: Face, s: number, y: number, o = 0): Vec3 => [f.o[0] + f.d[0] * s + f.n[0] * o, y, f.o[1] + f.d[1] * s + f.n[1] * o];
export const dirOf = (f: Face, s: number, y: number, o: number): Vec3 => [f.d[0] * s + f.n[0] * o, y, f.d[1] * s + f.n[1] * o];

const SIDES: Record<Side, (r: Rect) => [Vec2, Vec2, Vec2, number, number]> = {
  s: (r) => [[r.x0, r.z1], [1, 0], [0, 1], 0, r.x1 - r.x0],
  e: (r) => [[r.x1, r.z1], [0, -1], [1, 0], Math.PI / 2, r.z1 - r.z0],
  n: (r) => [[r.x1, r.z0], [-1, 0], [0, -1], Math.PI, r.x1 - r.x0],
  w: (r) => [[r.x0, r.z0], [0, 1], [-1, 0], -Math.PI / 2, r.z1 - r.z0],
};
const inside = (rs: readonly Rect[], x: number, z: number) => rs.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);

/** Exposed wall runs of a set of abutting rectangles. */
export function facesOf(rs: Block[], rank: (f: Face) => 0 | 1 | 2 = () => 1): Face[] {
  const out: Face[] = [];
  for (const b of rs) for (const side of ['s', 'e', 'n', 'w'] as Side[]) {
    const [o, d, n, rot, L] = SIDES[side](b);
    const P = (s: number, k: number): Vec2 => [o[0] + d[0] * s + n[0] * k, o[1] + d[1] * s + n[1] * k];
    const cuts = new Set([0, L]);
    for (const r of rs) for (const c of ring(r)) {
      const s = (c[0] - o[0]) * d[0] + (c[1] - o[1]) * d[1];
      if (s > 0.01 && s < L - 0.01) cuts.add(Math.round(s * 100) / 100);
    }
    const cs = [...cuts].sort((a, c) => a - c);
    const runs: [number, number][] = [];
    for (let i = 0; i + 1 < cs.length; i++) {
      if (inside(rs, ...P((cs[i] + cs[i + 1]) / 2, 0.05))) continue;
      const last = runs[runs.length - 1];
      if (last && last[1] === cs[i]) last[1] = cs[i + 1]; else runs.push([cs[i], cs[i + 1]]);
    }
    for (const [s0, s1] of runs) {
      const len = s1 - s0, bays = Math.max(1, Math.round(len / b.bay));
      const f: Face = {
        b, side, i: out.length, o: P(s0, 0), d, n, rot, L: len, bays, pitch: len / bays, rank: 1,
        out0: !inside(rs, ...P(s0 - 0.05, -0.05)), out1: !inside(rs, ...P(s1 + 0.05, -0.05)),
      };
      f.rank = rank(f);
      out.push(f);
    }
  }
  return out;
}

/** Merge collinear runs split only by the seam between two blocks. */
function merge(fs: Face[]): Face[] {
  const list = [...fs];
  for (let i = 0; i < list.length; i++) for (let j = 0; j < list.length; j++) {
    const a = list[i], c = list[j];
    if (i === j || a.side !== c.side || a.out1 || c.out0) continue;
    const e = at(a, a.L, 0);
    if (Math.hypot(e[0] - c.o[0], e[2] - c.o[1]) > 0.01) continue;
    const L = a.L + c.L, bays = Math.max(1, Math.round(L / a.b.bay));
    list[i] = { ...a, L, bays, pitch: L / bays, out1: c.out1 };
    list.splice(j, 1); i = -1; break;
  }
  return list.map((f, i) => ({ ...f, i }));
}

const rankOf = (f: Face): 0 | 1 | 2 => {
  const [x, , z] = at(f, f.L / 2, 0, 1);
  if (inside([KWEK], x, z) || (f.side === 'n' && f.b.id === 'spine')) return 0;
  if (f.side === 's' || f.side === 'w' || (f.side === 'e' && z > 2 && x < 3) || f.b.id === 'porch' || (f.b.id === 'se' && f.side === 'e' && z > 12)) return 2;
  return 1;
};
export const FACES = merge(facesOf(BLOCKS, rankOf)).map((f) => {
  const n = f.b.id === 'se' && f.side === 's' ? 3 : f.b.id === 'west' && f.side !== 'w' ? 1 : f.b.id === 'central' && f.side === 'n' ? 5 : f.bays;
  return { ...f, bays: n, pitch: f.L / n };
});
export const TOWER_FACES = facesOf([{ ...TOWER, id: 'tower', top: Y.upEave, bay: 4.6 }], (f) => (f.side === 'n' ? 1 : 2));
export const face = (id: string, side: Side) => FACES.find((f) => f.b.id === id && f.side === side)!;

export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
