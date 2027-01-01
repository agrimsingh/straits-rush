// Decoder for the binary container written by tools/geo/geopipe/bake.
import { unreachable } from "./assert";
import { Graph } from "./graph";
import { PointColumns, type Column } from "./points";
import { Raster } from "./raster";
import type { Feature, FeatureRef, GlobalLayer, GraphEdge, GraphNode, Props, Vec2 } from "./types";

export const FORMAT_VERSION = 1;
const LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

type DType = "u8" | "i8" | "u16" | "i16" | "u32" | "i32" | "f32" | "f64";
type ArrRef = [DType, number, number];
type Typed = Uint8Array | Int8Array | Uint16Array | Int16Array | Uint32Array | Int32Array | Float32Array | Float64Array;


// ---- pack

export interface Pack { chunkCount: number; chunk(i: number): Promise<Chunk> }

async function gunzip(bytes: Uint8Array, size: number): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("gzip"));
  const reader = stream.getReader();
  const out = new Uint8Array(size);
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out.set(value, at);
    at += value.length;
  }
  if (at !== size) throw new Error("geo data: truncated chunk");
  return out;
}

export function openPack(buffer: ArrayBuffer): Pack {
  const dv = new DataView(buffer);
  if (buffer.byteLength < 16 || dv.getUint32(0, false) !== 0x53524742) throw new Error("geo data: not a pack file");
  const version = dv.getUint16(4, true);
  if (version !== FORMAT_VERSION) throw new Error(`geo data: pack version ${version}, expected ${FORMAT_VERSION}`);
  const chunkCount = dv.getUint32(8, true);
  return {
    chunkCount,
    async chunk(i) {
      if (i < 0 || i >= chunkCount) throw new Error(`geo data: no chunk ${i}`);
      const e = 16 + i * 16;
      const off = dv.getUint32(e, true), len = dv.getUint32(e + 4, true), raw = dv.getUint32(e + 8, true);
      const codec = dv.getUint8(e + 12) as 0 | 1;
      const bytes = new Uint8Array(buffer, off, len);
      switch (codec) {
        case 0: return new Chunk(bytes.slice());
        case 1: return new Chunk(await gunzip(bytes, raw));
        default: return unreachable(codec, "codec");
      }
    },
  };
}

// ---- chunk

interface GeomEnc { form: ArrRef; rings: ArrRef; len: ArrRef; xy: ArrRef; triLen?: ArrRef; tri?: ArrRef }
type TableCol =
  | [string, "c", unknown]
  | [string, "r", unknown[]]
  | [string, "d", unknown[], ArrRef, number?]
  | [string, "n", ArrRef, number]
  | [string, "e", string, (string | null)[]]
  | [string, "o", ArrRef, TableEnc];
interface TableEnc { n: number; cols: TableCol[] }
interface SetEnc { kind: "features"; geom: GeomEnc; table: TableEnc; kids?: Record<string, { count: ArrRef; set: SetEnc }> }
type PointCol =
  | [string, "b", ArrRef]
  | [string, "n", ArrRef, number, number, 0 | 1]
  | [string, "f", ArrRef]
  | [string, "d", (string | null)[], ArrRef]
  | [string, "s", (string | null)[]]
  | [string, "j", unknown[]];
interface PointsEnc { kind: "points"; n: number; xy: ArrRef; cols: PointCol[] }
interface RasterEnc { kind: "raster"; x0: number; z0: number; step: number; cols: number; rows: number; unit: number; base: number; pred?: 1; cells?: 1; bias?: number; nodata?: number; a: ArrRef }
interface GroupEnc { kind: "group"; sets: Record<string, SetEnc>; values?: Props; rasters?: Record<string, RasterEnc> }
interface GraphEnc { kind: "graph"; sets: Record<string, SetEnc>; values?: Props; nodes: SetEnc; edges: SetEnc; topo: ArrRef }
export type BodyEnc = SetEnc | PointsEnc | RasterEnc | GroupEnc | GraphEnc;

export interface TileHeader { id: string; layers: Record<string, BodyEnc>; refs?: [string, string, string][]; edges?: Record<string, ArrRef> }

export type Body =
  | { kind: "features"; features: Feature[] }
  | { kind: "points"; points: PointColumns }
  | { kind: "raster"; raster: Raster }
  | { kind: "group"; layer: GlobalLayer }
  | { kind: "graph"; graph: Graph };

/** Dictionary entries are shared on disk; each record gets its own copy. */
function clone(v: unknown): unknown {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(clone);
  const o: Props = {};
  for (const k in v) o[k] = clone((v as Props)[k]);
  return o;
}
const utf8 = new TextDecoder();

export class Chunk {
  readonly header: { o: [number, number]; q: number } & Partial<TileHeader> & { layer?: string; body?: BodyEnc };
  private readonly buf: ArrayBuffer;
  private readonly start: number;

  constructor(bytes: Uint8Array) {
    if (!LITTLE_ENDIAN) throw new Error("geo data: big-endian hosts are unsupported");
    this.buf = bytes.buffer as ArrayBuffer;
    const n = new DataView(this.buf, bytes.byteOffset, 4).getUint32(0, true);
    this.header = JSON.parse(utf8.decode(bytes.subarray(4, 4 + n)));
    this.start = bytes.byteOffset + Math.ceil((4 + n) / 8) * 8;
  }

  arr([t, off, n]: ArrRef): Typed {
    const o = this.start + off, b = this.buf;
    switch (t) {
      case "u8": return new Uint8Array(b, o, n);
      case "i8": return new Int8Array(b, o, n);
      case "u16": return new Uint16Array(b, o, n);
      case "i16": return new Int16Array(b, o, n);
      case "u32": return new Uint32Array(b, o, n);
      case "i32": return new Int32Array(b, o, n);
      case "f32": return new Float32Array(b, o, n);
      case "f64": return new Float64Array(b, o, n);
      default: return unreachable(t, "dtype");
    }
  }

  private coords(ref: ArrRef): Float64Array {
    const d = this.arr(ref), { o, q } = this.header;
    const out = new Float64Array(d.length);
    let x = o[0], z = o[1];
    for (let i = 0; i < d.length; i += 2) {
      x += d[i]; z += d[i + 1];
      out[i] = x / q; out[i + 1] = z / q;
    }
    return out;
  }

  private table({ n, cols }: SetEnc["table"]): Props[] {
    const recs: Props[] = new Array(n);
    for (let i = 0; i < n; i++) recs[i] = {};
    for (const col of cols) {
      const k = col[0];
      switch (col[1]) {
        case "c": for (let i = 0; i < n; i++) recs[i][k] = clone(col[2]); break;
        case "r": { const v = col[2]; for (let i = 0; i < n; i++) recs[i][k] = v[i]; break; }
        case "d": {
          const vals = col[2], idx = this.arr(col[3]), miss = col[4] ?? -1;
          for (let i = 0; i < n; i++) if (idx[i] !== miss) recs[i][k] = clone(vals[idx[i]]);
          break;
        }
        case "n": { const v = this.arr(col[2]), div = col[3]; for (let i = 0; i < n; i++) recs[i][k] = v[i] / div; break; }
        case "e": { const of = col[2], v = col[3]; for (let i = 0; i < n; i++) recs[i][k] = v[i] ?? recs[i][of]; break; }
        case "o": {
          const on = this.arr(col[2]), sub = this.table(col[3]);
          for (let i = 0, j = 0; i < n; i++) recs[i][k] = on[i] ? sub[j++] : null;
          break;
        }
        default: return unreachable(col, "column");
      }
    }
    return recs;
  }

  features(s: SetEnc): Feature[] {
    const recs = this.table(s.table), g = s.geom;
    const form = this.arr(g.form), nr = this.arr(g.rings), len = this.arr(g.len), xy = this.coords(g.xy);
    const tl = g.triLen ? this.arr(g.triLen) : null;
    const tri = g.tri ? Uint32Array.from(this.arr(g.tri)) : new Uint32Array(0);
    let ri = 0, vi = 0, ti = 0;
    const path = (): Vec2[] => {
      const n = len[ri++], p: Vec2[] = new Array(n);
      for (let j = 0; j < n; j++, vi += 2) p[j] = [xy[vi], xy[vi + 1]];
      return p;
    };
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i], f = form[i] as 0 | 1 | 2 | 3, nt = tl ? tl[i] : 0;
      switch (f) {
        case 0: r.form = "none"; break;
        case 1: r.form = "point"; r.x = xy[vi]; r.z = xy[vi + 1]; ri++; vi += 2; break;
        case 2: r.form = "line"; r.points = path(); break;
        case 3: {
          r.form = "area"; r.footprint = path();
          const holes: Vec2[][] = [];
          for (let j = 1; j < nr[i]; j++) holes.push(path());
          r.holes = holes; r.triangles = tri.subarray(ti, ti + nt);
          break;
        }
        default: return unreachable(f, "form");
      }
      ti += nt;
    }
    for (const [k, kid] of Object.entries(s.kids ?? {})) {
      const kids = this.features(kid.set), count = this.arr(kid.count);
      for (let i = 0, at = 0; i < recs.length; at += count[i++]) if (count[i]) recs[i][k] = kids.slice(at, at + count[i]);
    }
    return recs as unknown as Feature[];
  }

  private column(c: PointCol): Column {
    switch (c[1]) {
      case "b": return { type: "bool", data: Uint8Array.from(this.arr(c[2])) };
      case "n": {
        const [, , ref, div, lo, nul] = c, q = this.arr(ref), data = new Float64Array(q.length);
        for (let i = 0; i < q.length; i++) data[i] = nul && q[i] === 0 ? NaN : (q[i] - nul + lo) / div;
        return { type: "number", data };
      }
      case "f": return { type: "number", data: Float64Array.from(this.arr(c[2])) };
      case "d": return { type: "dict", index: Uint32Array.from(this.arr(c[3])), values: c[2] };
      case "s": return { type: "string", data: c[2] };
      case "j": return { type: "json", data: c[2] };
      default: return unreachable(c, "point column");
    }
  }

  private raster(b: RasterEnc): Raster {
    const a = this.arr(b.a), data = new Float32Array(a.length);
    if (b.cells) {
      const bias = b.bias ?? 0, nd = b.nodata ?? -1;
      for (let i = 0; i < a.length; i++) data[i] = a[i] === nd ? NaN : a[i] * b.unit + bias;
      return new Raster(b.x0, b.z0, b.step, b.cols, b.rows, data);
    } else if (b.pred) {
      const q = new Int32Array(a.length), C = b.cols;
      let acc = 0;
      for (let r = 0, i = 0; r < b.rows; r++) {
        acc = 0;
        for (let c = 0; c < C; c++, i++) {
          acc += a[i];
          q[i] = r ? q[i - C] + acc : acc;
          data[i] = (q[i] + b.base) / 100;
        }
      }
    } else if (b.unit === 0) data.set(a);
    else for (let j = 0, i = 0; j < b.rows; j++) {
      let acc = b.base;
      for (let k = 0; k < b.cols; k++, i++) data[i] = (acc += a[i]) * b.unit;
    }
    return new Raster(b.x0, b.z0, b.step, b.cols, b.rows, data);
  }

  private group(b: GroupEnc | GraphEnc): GlobalLayer {
    const out: GlobalLayer = { ...b.values };
    for (const [k, s] of Object.entries(b.sets)) out[k] = this.features(s);
    if ("rasters" in b) for (const [k, r] of Object.entries(b.rasters ?? {})) out[k] = this.raster(r);
    return out;
  }

  body(b: BodyEnc): Body {
    switch (b.kind) {
      case "features": return { kind: "features", features: this.features(b) };
      case "points": {
        const xy = this.coords(b.xy), x = new Float64Array(b.n), z = new Float64Array(b.n);
        for (let i = 0; i < b.n; i++) { x[i] = xy[2 * i]; z[i] = xy[2 * i + 1]; }
        const cols = new Map<string, Column>();
        for (const c of b.cols) cols.set(c[0], this.column(c));
        return { kind: "points", points: new PointColumns(x, z, cols) };
      }
      case "raster": return { kind: "raster", raster: this.raster(b) };
      case "group": return { kind: "group", layer: this.group(b) };
      case "graph": return {
        kind: "graph",
        graph: new Graph(this.header.layer ?? "", this.features(b.nodes) as GraphNode[], this.features(b.edges) as GraphEdge[],
          Int32Array.from(this.arr(b.topo)), this.group(b)),
      };
      default: return unreachable(b, "body kind");
    }
  }

  refs(): FeatureRef[] {
    return (this.header.refs ?? []).map(([layer, id, tile]) => ({ layer, id, tile }));
  }

  edgeIndex(): Record<string, Uint32Array> {
    const out: Record<string, Uint32Array> = {};
    for (const [g, ref] of Object.entries(this.header.edges ?? {})) out[g] = Uint32Array.from(this.arr(ref));
    return out;
  }
}
