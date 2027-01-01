// Soft contact shading and grime around kerbs, drains and covers. Drawn as a multiply overlay so it
// darkens whatever lies beneath without a hard edge.
import { hash } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import { Zone, zoneAt, ZONES } from '../materials/zones';
import { ST, type Ring } from './clip';

export const GRIME = 'surface:grime:flat';
/** Shapes understood by the overlay shader. */
export const G_BLOB = 0, G_EDGE = 1, G_RING = 2, G_WALK = 3, G_BRUSH = 4, G_TURF = 5, G_BLOCKS = 8;
/** Paving grids the shared shader lays: [length, width, row offset]. G_BLOCKS + i selects one. */
export const GRIDS = [[0.9, 0.45, 0.5], [0.6, 0.3, 0.5], [0.4, 0.2, 0.5], [0.6, 0.6, 0], [0.4, 0.4, 0], [0.45, 0.3, 0.5]];

type V = number[];

/** Overlay kind matching the paving grid at (x, z), or -1. Orchard's grid differs between shader versions. */
export function blocksAt(x: number, z: number, stone: boolean): number {
  const zone = zoneAt(x, z);
  if (zone === Zone.fullerton || zone === Zone.orchard) return -1;
  const g = stone ? ZONES[zone].slab : ZONES[zone].blocks;
  const i = g ? GRIDS.findIndex((q) => q[0] === g[0] && q[1] === g[1] && q[2] === g[2]) : -1;
  return i < 0 ? -1 : G_BLOCKS + i;
}
const LIFT = 0.01;

export class Grime {
  private m: MeshBuilder;
  constructor(ctx: TileCtx) { this.m = ctx.mesh(GRIME); }

  /** Quad a-b-c-d; u runs a→b, v runs a→d. For G_EDGE the dark side is a-d (u = 0); G_WALK is darkest midway; G_BRUSH streaks along u. */
  quad(kind: number, a: V, b: V, c: V, d: V, k: number, v0 = 0, v1 = 1, warm = 0.5) {
    const m = this.m;
    m.sid = kind; m.glow = hash(Math.round(a[0] * 4), Math.round(a[2] * 4));
    m.r = Math.min(1, k); m.g = warm; m.b = 0; m.ao = 1;
    const P = (p: V, u: number, v: number) => m.v(p[0], p[1] + LIFT, p[2], 0, 1, 0, u, v);
    const i = P(a, 0, v0); P(b, 1, v0); P(c, 1, v1); P(d, 0, v1);
    if ((b[0] - a[0]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[0] - a[0]) > 0) { m.tri(i, i + 2, i + 1); m.tri(i, i + 3, i + 2); }
    else { m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3); }
  }

  /** Overlay over a convex surface ring, carrying the ring's own uv. */
  ring(kind: number, r: Ring, h: number, k: number) {
    const m = this.m, base = m.vertexCount, n = r.length / ST;
    m.sid = kind; m.glow = 0; m.r = k; m.g = 0.5; m.b = 0; m.ao = 1;
    for (let i = 0; i < r.length; i += ST) m.v(r[i], r[i + 2] + h + LIFT, r[i + 1], 0, 1, 0, r[i + 3], r[i + 4]);
    for (let i = 1; i + 1 < n; i++) m.tri(base, base + i + 1, base + i);
  }

  /** Patch in a local frame. */
  patch(kind: number, P: (u: number, o: number, h: number) => V, u0: number, u1: number, o0: number, o1: number, h: number, k: number, warm = 0.5) {
    this.quad(kind, P(u0, o0, h), P(u1, o0, h), P(u1, o1, h), P(u0, o1, h), k, 0, 1, warm);
  }
}
