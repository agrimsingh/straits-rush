// Shared foliage-card helpers: card shapes, opaque leaf area and culling of hidden sprays.
import { cross, dot, madd, norm, type V3 } from '../../../core/build';
import type { AtlasManifest } from '../../../core/model';

/** Opaque leaf area allowed per unit of crown footprint on each LOD. */
export const LEAF_CAP = [6, 4, 3, 3];

export type Shape = 'arch' | 'crease' | 'dome' | 'fold' | 'quad';
export const SHAPE_TRIS: Record<Shape, number> = { arch: 4, crease: 3, dome: 4, fold: 2, quad: 2 };

type Cell = AtlasManifest['cells'][string];
interface CardMod { id: string; cover: number; grid?: number[] }

/** Corner coordinates of a card in cell space. `hug` pulls the end rows toward the widest row. */
function frame(cell: Cell, hug: number) {
  const ol = cell.outline!, L = (a: number) => a + (ol[4][0] - a) * hug, R = (a: number) => a + (ol[1][0] - a) * hug;
  return { t0: ol[0][1], tm: ol[1][1], t1: ol[2][1], l0: L(ol[5][0]), r0: R(ol[0][0]), l1: L(ol[3][0]), r1: R(ol[2][0]), lm: ol[4][0], rm: ol[1][0] };
}

/**
 * Emits one card. `vert(s, t, z, flutter)` adds a vertex at cell coordinates offset `z` metres
 * along the card normal; `tri` joins offsets from the first vertex.
 * arch: bent along its length. crease: three triangles folded along the twig.
 * dome: four triangles around one shared centre. fold: two triangles in different planes. quad: flat.
 */
export function emitCard(cell: Cell, shape: Shape, bend: number, twist: number, vert: (s: number, t: number, z: number, fl: number) => void, tri: (a: number, b: number, c: number) => void) {
  const [W, H] = cell.sizeM, ps = cell.pivot[0], F = frame(cell, shape === 'dome' ? 0.35 : 0.6);
  const quad = (a: number, b: number, c: number, d: number) => { tri(a, b, c); tri(a, c, d); };
  if (shape === 'arch') {
    const z1 = bend * 0.3 * H, z2 = bend * H, tw = twist * W;
    vert(F.l0, F.t0, 0, 0); vert(F.r0, F.t0, 0, 0);
    vert(F.lm, F.tm, z1 - tw * 0.4, 0.5); vert(F.rm, F.tm, z1 + tw * 0.4, 0.5);
    vert(F.l1, F.t1, z2 - tw, 1); vert(F.r1, F.t1, z2 + tw, 1);
    quad(0, 1, 3, 2); quad(2, 3, 5, 4);
  } else if (shape === 'crease') {
    const fold = -0.3 * W;
    vert(F.l0, F.t0, fold, 0); vert(F.r0, F.t0, fold, 0); vert(F.r1, F.t1, fold + bend * H * 0.5, 1); vert(F.l1, F.t1, fold + bend * H * 0.5, 1);
    vert(ps, F.t1, 0.06 * W + bend * H * 0.5, 1);
    tri(0, 1, 4); tri(1, 2, 4); tri(0, 4, 3);
  } else if (shape === 'dome') {
    vert(F.l0, F.t0, 0, 0); vert(F.r0, F.t0, 0, 0); vert(F.r1, F.t1, 0, 1); vert(F.l1, F.t1, 0, 1);
    vert((F.lm + F.rm) / 2, F.tm, 0.18 * W, 0.5);
    tri(0, 1, 4); tri(1, 2, 4); tri(2, 3, 4); tri(3, 0, 4);
  } else if (shape === 'fold') {
    const f = 0.2 * W;
    vert(F.l0, F.t0, f, 0); vert(F.r0, F.t0, -f, 0); vert(F.r1, F.t1, f, 1); vert(F.l1, F.t1, -f, 1);
    quad(0, 1, 2, 3);
  } else {
    vert(F.l0, F.t0, 0, 0); vert(F.r0, F.t0, 0, 0); vert(F.r1, F.t1, 0, 1); vert(F.l1, F.t1, 0, 1);
    quad(0, 1, 2, 3);
  }
}

/** Opaque area in m² of an unscaled card, and the share of its outline that is opaque. */
export function opaque(cell: Cell, m: CardMod, shape: Shape = 'quad') {
  const [W, H] = cell.sizeM, P: number[][] = [];
  let area = 0, solid = 0;
  const G = m.grid ? Math.round(Math.sqrt(m.grid.length)) : 0;
  const at = (s: number, t: number) => (G ? m.grid![Math.min(G - 1, Math.max(0, Math.floor(t * G))) * G + Math.min(G - 1, Math.max(0, Math.floor(s * G)))] : m.cover);
  emitCard(cell, shape, 0, 0, (s, t) => P.push([s, t]), (a, b, c) => {
    const A = P[a], B = P[b], C = P[c], ar = (Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1])) / 2) * W * H;
    const N = 8;
    let sum = 0, n = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) {
      const u = (i + 0.33) / N, v = (j + 0.33) / N;
      sum += at(A[0] + (B[0] - A[0]) * u + (C[0] - A[0]) * v, A[1] + (B[1] - A[1]) * u + (C[1] - A[1]) * v); n++;
    }
    area += ar; solid += (ar * sum) / n;
  });
  return { area: solid, fill: solid / Math.max(1e-6, area) };
}

export const footprint = (crown: number) => Math.PI * (crown / 2) ** 2;

/**
 * Drops the least visible sprays: at least `share` of them, and more until the opaque area
 * fits `cap`. Returns the survivors in their original order.
 */
export function cull<T>(list: T[], seen: (x: T) => number, area: (x: T) => number, share: number, cap: number): T[] {
  const ranked = list.map((x, i) => ({ i, v: seen(x), a: area(x) })).sort((a, b) => a.v - b.v);
  let total = ranked.reduce((s, q) => s + q.a, 0);
  const drop = new Uint8Array(list.length);
  for (let j = 0; j < ranked.length && (j < share * list.length || total > cap); j++) { drop[ranked[j].i] = 1; total -= ranked[j].a; }
  return list.filter((_, i) => !drop[i]);
}

/** Card basis whose normal leans `tilt` radians from vertical toward azimuth `a`, so the card lies nearly level. */
export function level(a: number, tilt: number, heading: number) {
  const Z: V3 = [Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)];
  const Y0: V3 = [Math.cos(heading), 0, Math.sin(heading)], Y = norm(madd(Y0, Z, -dot(Y0, Z)));
  return { X: norm(cross(Y, Z)), Y, Z };
}
