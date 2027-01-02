// Reusable and compact storage for geometry that is built a piece at a time.
import { dressingSave } from './stats';

export type Store = Float64Array | Float32Array | Uint32Array | Uint16Array | Uint8Array | Int8Array;
type Ctor<T extends Store> = { new (n: number): T; BYTES_PER_ELEMENT: number };

/** A growable typed list. */
export class List<T extends Store> {
  a: T; n = 0;
  constructor(private C: Ctor<T>, cap = 4096) { this.a = new C(cap); }
  room(k: number): T {
    if (this.n + k > this.a.length) {
      const b = new this.C(Math.max(this.a.length * 2, this.n + k));
      (b as Float32Array).set(this.a.subarray(0, this.n));
      this.a = b;
    }
    return this.a;
  }
  /** The values so far, without copying. */
  view(): T { return this.a.subarray(0, this.n) as T; }
  /** The values so far in an array of their own. */
  take(): T { return this.a.slice(0, this.n) as T; }
  free() { this.a = new this.C(0); this.n = 0; }
}

interface Scratch { a: Float32Array; idx: Uint32Array; n: number; ni: number }

/** Hands out storage for short-lived meshes and takes it back. Only for meshes that write every field. */
export class MeshPool {
  private free: { a: Float32Array; idx: Uint32Array }[] = [];
  private on = false;
  get active() { return this.on; }
  begin() { this.on = dressingSave(); }
  take() { return this.on ? this.free.pop() : undefined; }
  give(m: Scratch) {
    if (!this.on || !m.a.length) return;
    this.free.push({ a: m.a, idx: m.idx });
    m.a = NONE_A; m.idx = NONE_I; m.n = m.ni = 0;
  }
  end() { this.on = false; this.free = []; }
}
const NONE_A = new Float32Array(0), NONE_I = new Uint32Array(0);

/** Free the storage of an array that nothing will read again, without waiting for collection. */
export function discard(a: ArrayBufferView | ArrayBuffer | null | undefined) {
  if (!a) return;
  const b = (ArrayBuffer.isView(a) ? a.buffer : a) as ArrayBuffer & { transfer?: (n: number) => ArrayBuffer };
  if (b.byteLength && typeof b.transfer === 'function') { try { b.transfer(0); } catch { /* left to the collector */ } }
}

const BLOCK = 1 << 15;
const spare: Float32Array[] = [];
let spareTimer: ReturnType<typeof setTimeout> | null = null;

/** Vertex storage in fixed blocks, so growing never copies. Blocks are reused by later builders. */
export class Blocks {
  private list: Float32Array[] = [];
  private per: number;
  constructor(private stride: number) { this.per = Math.floor(BLOCK / stride); }
  /** The block holding vertex `i`; its offset there is `at(i)`. */
  block(i: number): Float32Array {
    const k = (i / this.per) | 0;
    return this.list[k] ?? (this.list[k] = spare.pop() ?? new Float32Array(BLOCK));
  }
  at(i: number) { return (i % this.per) * this.stride; }
  /** Copy `n` vertices out and hand the blocks back. */
  take(n: number): Float32Array {
    const out = new Float32Array(n * this.stride), step = this.per * this.stride;
    for (let k = 0; k * step < out.length; k++) out.set(this.list[k]!.subarray(0, Math.min(step, out.length - k * step)), k * step);
    for (const b of this.list) if (spare.length < 256) spare.push(b); else discard(b);
    this.list = [];
    spareTimer ??= setTimeout(() => { spareTimer = null; for (const b of spare.splice(0)) discard(b); }, 3000);
    return out;
  }
}
