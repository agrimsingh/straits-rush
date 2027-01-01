// Compact, schema-free binary container for RoadData.
// Geometry and scalars are quantized (1 cm for metre-scale values, 1e-4 below |64|); `layers` is kept
// as verbatim JSON so other layers' payloads round-trip exactly.
import { cumulative } from '../kit/geom';
import type { Heightfield, RoadData } from '../kit/types';

const MAGIC = [0x52, 0x44, 0x4e, 0x31]; // "RDN1"
const T_NULL = 0, T_FALSE = 1, T_TRUE = 2, T_INT = 3, T_NUM = 4, T_STR = 5, T_ARR = 6, T_NUMS = 7, T_OBJ = 8, T_F32 = 9, T_F64 = 10, T_ROWS = 11, T_COL = 12;
const FINE_KEYS = new Set(['heading']);

class Out {
  buf = new Uint8Array(1 << 20);
  n = 0;
  view = new DataView(this.buf.buffer);
  need(k: number) {
    if (this.n + k <= this.buf.length) return;
    const b = new Uint8Array(Math.max(this.buf.length * 2, this.n + k));
    b.set(this.buf.subarray(0, this.n)); this.buf = b; this.view = new DataView(b.buffer);
  }
  u8(v: number) { this.need(1); this.buf[this.n++] = v; }
  uint(v: number) { this.need(9); while (v >= 128) { this.buf[this.n++] = (v % 128) | 128; v = Math.floor(v / 128); } this.buf[this.n++] = v; }
  int(v: number) { v = Math.round(v) || 0; this.uint(v < 0 ? -v * 2 - 1 : v * 2); }
  bytes(b: Uint8Array) { this.need(b.length); this.buf.set(b, this.n); this.n += b.length; }
  f64(v: number) { this.need(8); this.view.setFloat64(this.n, v, true); this.n += 8; }
  done() { return this.buf.subarray(0, this.n); }
}

class In {
  n = 0;
  view: DataView;
  constructor(readonly buf: Uint8Array) { this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); }
  u8() { return this.buf[this.n++]; }
  uint() { let v = 0, m = 1, b; do { b = this.buf[this.n++]; v += (b & 127) * m; m *= 128; } while (b & 128); return v; }
  int() { const v = this.uint(); return v % 2 ? -(v + 1) / 2 : v / 2; }
}

const SCALES = [1, 10, 100, 1000, 10000];

/** Smallest scale that represents v faithfully within tolerance. */
function scaleIndex(v: number, fine: boolean): number {
  const exact = (k: number) => Math.abs(v * SCALES[k] - Math.round(v * SCALES[k])) < 1e-6 * Math.max(1, Math.abs(v) / 100);
  if (exact(0)) return 0;
  if (exact(1)) return 1;
  if (!fine) return 2;
  return exact(2) ? 2 : exact(3) ? 3 : 4;
}

export function isBinaryRoadData(b: ArrayBuffer): boolean {
  if (b.byteLength < 12) return false;
  const u = new Uint8Array(b, 0, 4);
  return MAGIC.every((m, i) => u[i] === m);
}

type Obj = Record<string, unknown>;

export function encodeRoadData(data: RoadData): Uint8Array {
  const o = new Out();
  const strs = new Map<string, number>();
  const shapes = new Map<string, number>();
  const delta = new Map<string, number>();
  const str = (s: string) => { let i = strs.get(s); if (i === undefined) strs.set(s, (i = strs.size)); o.uint(i); };
  const shape = (keys: string[]) => { const k = keys.join('\u0001'); let i = shapes.get(k); if (i === undefined) shapes.set(k, (i = shapes.size)); o.uint(i); };
  const keysOf = (v: Obj) => Object.keys(v).filter((k) => v[k] !== undefined);

  const num = (v: number, key: string) => {
    if (!Number.isFinite(v) || Math.abs(v) > 1e11) { o.u8(T_F64); o.f64(v); return; }
    // Coordinates of records are delta coded against the previous value of the same key.
    if (key === 'x' || key === 'z') { o.u8(T_COL); const q = Math.round(v * 100); o.int(q - (delta.get(key) ?? 0)); delta.set(key, q); return; }
    const k = scaleIndex(v, FINE_KEYS.has(key) || Math.abs(v) < 10);
    if (k === 0) { o.u8(T_INT); o.int(v); } else { o.u8(T_NUM); o.u8(k); o.int(v * SCALES[k]); }
  };

  const nums = (a: ArrayLike<number>, key: string, tag: number) => {
    const stride = key === 'pts' || key === 'terrain3' ? 3 : key === 'ring' || key === 'holes' || key === 'pts2' || key === 'shore' ? 2 : 1;
    const geom = stride > 1 || key === 'heights';
    let k = 0;
    for (let i = 0; i < a.length; i++) {
      const v = a[i];
      if (!Number.isFinite(v) || Math.abs(v) > 1e11) { o.u8(T_ARR); o.uint(a.length); for (let j = 0; j < a.length; j++) num(a[j], ''); return; }
      if (k < 4) k = Math.max(k, geom ? (Math.abs(v - Math.round(v)) > 1e-6 ? 2 : 0) : scaleIndex(v, Math.abs(v) < 10));
    }
    const sc = SCALES[k];
    o.u8(tag); o.uint(a.length); o.u8(k * 4 + stride);
    const prev = [0, 0, 0];
    for (let i = 0; i < a.length; i++) { const c = i % stride, q = Math.round(a[i] * sc); o.int(q - prev[c]); prev[c] = q; }
  };

  const val = (v: unknown, key: string, owner?: Obj): void => {
    if (v === null || v === undefined) { o.u8(T_NULL); return; }
    switch (typeof v) {
      case 'boolean': o.u8(v ? T_TRUE : T_FALSE); return;
      case 'number': num(v, key); return;
      case 'string': o.u8(T_STR); str(v); return;
    }
    if (v instanceof Float32Array) { nums(v, key, T_F32); return; }
    if (Array.isArray(v) || ArrayBuffer.isView(v)) {
      const a = v as unknown[];
      if (a.length && a.every((x) => typeof x === 'number')) {
        let k = key;
        if (key === 'pts' && owner && ('water' in owner || 'geo' in owner && !('edges' in owner) && !('length' in owner) && !('owner' in owner) && 'kind' in owner)) k = 'pts2';
        nums(a as number[], k, T_NUMS); return;
      }
      if (a.length > 1 && a.every((x) => x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x))) {
        // Rows of records: value tags in a stream the same as T_ARR, but with shared shape lists deduplicated.
        o.u8(T_ROWS); o.uint(a.length);
        for (const r of a) obj(r as Obj);
        return;
      }
      o.u8(T_ARR); o.uint(a.length);
      for (const x of a) val(x, key, owner);
      return;
    }
    o.u8(T_OBJ); obj(v as Obj);
  };
  const obj = (v: Obj) => { const ks = keysOf(v); shape(ks); for (const k of ks) val(v[k], k, v); };

  const { layers, edges, terrain, ...rest } = data;
  o.f64(terrain.x0); o.f64(terrain.z0); o.f64(terrain.step); encodeGrid(o, terrain);
  val({ ...rest, edges: edges.map(({ cum: _c, ...e }) => e) }, '');
  const enc = new TextEncoder();
  const head = enc.encode(JSON.stringify({ strs: [...strs.keys()], shapes: [...shapes.keys()].map((s) => (s ? s.split('\u0001') : [])) }));
  const lay = enc.encode(JSON.stringify(layers ?? {}));
  const body = o.done();
  const all = new Uint8Array(16 + head.length + lay.length + body.length);
  all.set(MAGIC);
  const dv = new DataView(all.buffer);
  dv.setUint32(4, head.length, true); dv.setUint32(8, lay.length, true); dv.setUint32(12, body.length, true);
  all.set(head, 16); all.set(lay, 16 + head.length); all.set(body, 16 + head.length + lay.length);
  return all;
}

export function decodeBinaryRoadData(bytes: ArrayBuffer): RoadData {
  const dv = new DataView(bytes), dec = new TextDecoder();
  const hl = dv.getUint32(4, true), ll = dv.getUint32(8, true), bl = dv.getUint32(12, true);
  const { strs, shapes } = JSON.parse(dec.decode(new Uint8Array(bytes, 16, hl))) as { strs: string[]; shapes: string[][] };
  const layers = JSON.parse(dec.decode(new Uint8Array(bytes, 16 + hl, ll)));
  const r = new In(new Uint8Array(bytes, 16 + hl + ll, bl));
  const f64 = () => { const v = r.view.getFloat64(r.n, true); r.n += 8; return v; };
  const gx = f64(), gz = f64(), gs = f64();
  const grid = decodeGrid(r);
  const delta: Record<string, number> = { x: 0, z: 0 };
  const obj = () => {
    const v: Obj = {};
    for (const k of shapes[r.uint()]) v[k] = val(k);
    return v;
  };
  const val = (key: string): unknown => {
    const t = r.u8();
    switch (t) {
      case T_NULL: return null;
      case T_FALSE: return false;
      case T_TRUE: return true;
      case T_INT: return r.int();
      case T_NUM: { const s = SCALES[r.u8()]; return r.int() / s; }
      case T_COL: { delta[key] += r.int(); return delta[key] / 100; }
      case T_STR: return strs[r.uint()];
      case T_F64: { const v = r.view.getFloat64(r.n, true); r.n += 8; return v; }
      case T_ARR: { const n = r.uint(), a = new Array(n); for (let i = 0; i < n; i++) a[i] = val(key); return a; }
      case T_ROWS: { const n = r.uint(), a = new Array(n); for (let i = 0; i < n; i++) a[i] = obj(); return a; }
      case T_OBJ: return obj();
      case T_NUMS: case T_F32: {
        const n = r.uint(), m = r.u8(), sc = SCALES[m >> 2], stride = m & 3;
        const a = t === T_F32 ? new Float32Array(n) : new Array<number>(n);
        const prev = [0, 0, 0];
        for (let i = 0; i < n; i++) { const c = i % stride; prev[c] += r.int(); a[i] = prev[c] / sc; }
        return a;
      }
      default: throw new Error('corrupt road data');
    }
  };
  const d = val('') as RoadData & { layers: Record<string, unknown> };
  d.layers = layers;
  d.terrain = { x0: gx, z0: gz, step: gs, nx: grid.nx, nz: grid.nz, heights: grid.out };
  for (const e of d.edges) {
    e.cum = cumulative(e.pts);
    e.length = e.cum[e.cum.length - 1];
  }
  return d;
}

const predict = (q: Int32Array, i: number, nx: number) => {
  const c = i % nx;
  if (i < nx) return c ? q[i - 1] : 0;
  return c ? q[i - 1] + q[i - nx] - q[i - nx - 1] : q[i - nx];
};

/** Lossless float32 grid: plane-predicted residuals, on a 1/64 or 1 cm lattice when that is exact, else raw bits. */
function encodeGrid(o: Out, t: Heightfield) {
  const f = Float32Array.from(t.heights as ArrayLike<number>), bits = new Int32Array(f.buffer);
  let scale = 0;
  for (const k of [1, 4, 16, 64, 100, 256, 1024, 4096]) if (f.every((v) => Math.abs(v) < 1e5 && Math.fround(Math.round(v * k) / k) === v)) { scale = k; break; }
  const q = scale ? Int32Array.from(f, (v) => Math.round(v * scale)) : bits;
  o.uint(t.nx); o.uint(t.nz); o.uint(scale);
  for (let i = 0; i < q.length; i++) o.int((q[i] - predict(q, i, t.nx)) | 0);
}
function decodeGrid(r: In) {
  const nx = r.uint(), nz = r.uint(), scale = r.uint();
  const out = new Float32Array(nx * nz), q = scale ? new Int32Array(nx * nz) : new Int32Array(out.buffer);
  for (let i = 0; i < q.length; i++) q[i] = (predict(q, i, nx) + r.int()) | 0;
  if (scale) for (let i = 0; i < q.length; i++) out[i] = q[i] / scale;
  return { nx, nz, out };
}

async function pipe(bytes: Uint8Array | ArrayBuffer, t: CompressionStream | DecompressionStream): Promise<ArrayBuffer> {
  const src = new Response(bytes as BodyInit).body!;
  return new Response(src.pipeThrough(t as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer();
}
export const isGzip = (b: ArrayBuffer) => b.byteLength > 2 && new Uint8Array(b, 0, 2)[0] === 0x1f && new Uint8Array(b, 0, 2)[1] === 0x8b;
export const gunzip = (b: ArrayBuffer) => pipe(b, new DecompressionStream('gzip'));
export const gzip = async (b: Uint8Array) => new Uint8Array(await pipe(b, new CompressionStream('gzip')));
