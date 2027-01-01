import { bbox, Grid, type Frame } from '../kit/geom';
import type { Flat2, Poly, Rect, RoadEdge, RoadNode } from '../kit/types';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Loosely typed geo record; the v1 schema is additive and partly unknown at build time. */
export type G = any;
export type P2 = [number, number];

export const flat = (p: P2[] | undefined): Flat2 => (p ?? []).flat();
export const poly = (g: G): Poly => ({ ring: flat(g.footprint), holes: (g.holes ?? []).map(flat) });
export const r2 = (v: number) => Math.round(v * 100) / 100 + 0;
export const r4 = (v: number) => Math.round(v * 1e4) / 1e4 + 0;
export const grow = (r: Rect, d: number): Rect => ({ minX: r.minX - d, minZ: r.minZ - d, maxX: r.maxX + d, maxZ: r.maxZ + d });
export const at = (x: number, z: number, d = 0): Rect => ({ minX: x - d, minZ: z - d, maxX: x + d, maxZ: z + d });
export const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };

/** Side information the baker carries per edge. */
export interface EdgeInfo {
  g: G;
  chain: { g: G; dir: 1 | -1 }[];
  /** raw turn strings per direction */
  turnsF: string | null;
  turnsB: string | null;
  bridgeName: string | null;
  structureName: string | null;
  inner: number; // junction or -1
  mode: 'ground' | 'up' | 'down';
  marks: G[];
  /** base profile from geo road heights: per point of e, or null */
  base: boolean;
  geoKind: string | null;
  estimated: boolean;
}

export interface Net {
  nodes: RoadNode[];
  edges: RoadEdge[];
  info: EdgeInfo[];
}

/** Segment index over edges under construction. */
export class SegIndex {
  private grid = new Grid<{ e: RoadEdge; k: number }>(32);
  private stamp = new Map<number, number>();
  private gen = 0;
  constructor(edges: RoadEdge[]) {
    for (const e of edges) for (let k = 0; k < e.cum.length - 1; k++) this.grid.insert(bbox(e.pts.slice(k * 3, k * 3 + 6), 3), { e, k });
  }
  near(x: number, z: number, maxD: number, filter?: (e: RoadEdge) => boolean): Hit[] {
    const best = new Map<number, Hit>();
    for (const { e, k } of this.grid.query(at(x, z, maxD))) {
      if (filter && !filter(e)) continue;
      const p = e.pts, i = k * 3, ax = p[i], az = p[i + 2], ex = p[i + 3] - ax, ez = p[i + 5] - az;
      const l2 = ex * ex + ez * ez;
      if (l2 < 1e-8) continue;
      let t = ((x - ax) * ex + (z - az) * ez) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + ex * t, qz = az + ez * t, d = Math.hypot(x - qx, z - qz);
      if (d > maxD) continue;
      const prev = best.get(e.id);
      if (prev && prev.dist <= d) continue;
      const l = Math.sqrt(l2);
      best.set(e.id, { e, k, s: e.cum[k] + t * l, dist: d, lat: ((x - ax) * ez - (z - az) * ex) / l, x: qx, z: qz, y: p[i + 1] + (p[i + 4] - p[i + 1]) * t, dx: ex / l, dz: ez / l, t });
    }
    return [...best.values()].sort((a, b) => a.dist - b.dist);
  }
  /** Edges intersecting the neighbourhood of e. */
  around(e: RoadEdge, pad: number) {
    this.gen++;
    const out: { e: RoadEdge; k: number }[] = [];
    for (const c of this.grid.query(grow(bbox(e.pts, 3), pad))) {
      const key = c.e.id * 4096 + c.k;
      if (this.stamp.get(key) !== this.gen) { this.stamp.set(key, this.gen); out.push(c); }
    }
    return out;
  }
  segsNear(minX: number, minZ: number, maxX: number, maxZ: number) { return this.grid.query({ minX, minZ, maxX, maxZ }); }
}
export interface Hit extends Frame { e: RoadEdge; k: number; dist: number; lat: number; t: number }

/** Segment intersection parameter on A, or -1. */
export function intersect(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): [number, number] | null {
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((cx - ax) * sz - (cz - az) * sx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}

/** Simple union-find. */
export class DSU {
  p: Int32Array;
  constructor(n: number) { this.p = Int32Array.from({ length: n }, (_, i) => i); }
  find(i: number): number { while (this.p[i] !== i) { this.p[i] = this.p[this.p[i]]; i = this.p[i]; } return i; }
  union(a: number, b: number) { this.p[this.find(a)] = this.find(b); }
}
export const smoothstep01 = (t: number) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
