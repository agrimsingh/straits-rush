import { TILE_SIZE, ringBounds as boundsOf, tileId, type Rect2 as Bounds, type TileId } from "../../core/geo";
import { distanceToBounds, nearestOnLine } from "./geometry";
import type { GlobalLayer, GraphEdge, GraphNode, Restriction, Signal } from "./types";

export interface EdgeHit<E> { edge: E; index: number; x: number; z: number; dist: number; along: number }

/** Road or walking graph. Topology is addressed by integer node and edge indices. */
export class Graph<E extends GraphEdge = GraphEdge, N extends GraphNode = GraphNode> {
  readonly name: string;
  readonly nodes: readonly N[];
  readonly edges: readonly E[];
  /** Other lists on the source layer, e.g. signals and restrictions. */
  readonly extra: GlobalLayer;
  private readonly topo: Int32Array;
  private readonly adjStart: Int32Array;
  private readonly adj: Int32Array;
  private nodeIdx?: Map<string, number>;
  private edgeIdx?: Map<string, number>;
  private cells?: Map<TileId, number[]>;
  private boxes: Bounds[] = [];
  private extent: Bounds = { minX: 0, minZ: 0, maxX: 0, maxZ: 0 };

  constructor(name: string, nodes: N[], edges: E[], topo: Int32Array, extra: GlobalLayer) {
    this.name = name; this.nodes = nodes; this.edges = edges; this.topo = topo; this.extra = extra;
    const start = new Int32Array(nodes.length + 1);
    for (const n of topo) if (n >= 0) start[n + 1]++;
    for (let i = 0; i < nodes.length; i++) start[i + 1] += start[i];
    const fill = start.slice(0, nodes.length), adj = new Int32Array(start[nodes.length]);
    for (let k = 0; k < topo.length; k++) if (topo[k] >= 0) adj[fill[topo[k]]++] = k >> 1;
    this.adjStart = start; this.adj = adj;
  }

  fromIndex(e: number): number { return this.topo[2 * e]; }
  toIndex(e: number): number { return this.topo[2 * e + 1]; }
  /** Indices of all edges touching node n, whatever their direction. */
  edgesAt(n: number): Int32Array { return this.adj.subarray(this.adjStart[n], this.adjStart[n + 1]); }
  /** Whether edge e may be travelled leaving node n. */
  canLeave(e: number, n: number): boolean {
    return this.fromIndex(e) === n || (this.toIndex(e) === n && this.edges[e].oneway !== 1 && this.edges[e].oneway !== true);
  }

  nodeIndex(id: string): number { return (this.nodeIdx ??= new Map(this.nodes.map((n, i) => [n.id, i]))).get(id) ?? -1; }
  edgeIndex(id: string): number { return (this.edgeIdx ??= new Map(this.edges.map((e, i) => [e.id, i]))).get(id) ?? -1; }
  node(id: string): N | undefined { return this.nodes[this.nodeIndex(id)]; }
  edge(id: string): E | undefined { return this.edges[this.edgeIndex(id)]; }

  get signals(): Signal[] { return (this.extra.signals as Signal[] | undefined) ?? []; }
  get restrictions(): Restriction[] { return (this.extra.restrictions as Restriction[] | undefined) ?? []; }

  /** Nearest edge within maxDist. */
  nearestEdge(x: number, z: number, maxDist = 200, filter?: (e: E) => boolean): EdgeHit<E> | null {
    const cells = this.cells ?? this.buildCells();
    const seen = new Set<number>();
    let best: EdgeHit<E> | null = null, lim = maxDist;
    const visit = (i: number) => {
      if (seen.has(i)) return;
      seen.add(i);
      const e = this.edges[i];
      if (distanceToBounds(this.boxes[i], x, z) > lim || (filter && !filter(e))) return;
      const h = nearestOnLine(e.points, x, z);
      if (h.dist <= lim) { lim = h.dist; best = { edge: e, index: i, ...h }; }
    };
    const E = this.extent, f = (v: number) => Math.floor(v / TILE_SIZE);
    const tx0 = f(Math.max(x - maxDist, E.minX)), tx1 = f(Math.min(x + maxDist, E.maxX));
    const tz0 = f(Math.max(z - maxDist, E.minZ)), tz1 = f(Math.min(z + maxDist, E.maxZ));
    for (let tx = tx0; tx <= tx1; tx++)
      for (let tz = tz0; tz <= tz1; tz++) for (const i of cells.get(tileId(tx, tz)) ?? []) visit(i);
    return best;
  }

  private buildCells(): Map<TileId, number[]> {
    const cells = new Map<TileId, number[]>();
    const E = (this.extent = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity });
    this.boxes = this.edges.map((e, i) => {
      const b = boundsOf(e.points);
      E.minX = Math.min(E.minX, b.minX); E.minZ = Math.min(E.minZ, b.minZ); E.maxX = Math.max(E.maxX, b.maxX); E.maxZ = Math.max(E.maxZ, b.maxZ);
      for (let tx = Math.floor(b.minX / TILE_SIZE); tx <= Math.floor(b.maxX / TILE_SIZE); tx++)
        for (let tz = Math.floor(b.minZ / TILE_SIZE); tz <= Math.floor(b.maxZ / TILE_SIZE); tz++) {
          const k = tileId(tx, tz), c = cells.get(k);
          if (c) c.push(i); else cells.set(k, [i]);
        }
      return b;
    });
    return (this.cells = cells);
  }
}
