/** Precomputed view data and cheaper helpers for the r2 renderer's per-frame loop. Node-safe. */

export interface ViewInfo { yaw: number; r: number[]; o: number[]; sh: number[]; h: number; arms: number[][]; hand: number[] }

const TAU = Math.PI * 2;
export function wrap(a: number): number {
  if (a >= -Math.PI && a <= Math.PI) return a;
  a %= TAU;
  return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a;
}

/** A view with the values the loop would otherwise recompute. */
export interface FastView extends ViewInfo {
  /** Yaw in radians and how squarely the body faces the lens. */
  yr: number; side: number;
  /** Raised-arm flags. */
  fl: number;
  /** Ground uv and crop rect in metres. */
  u: number; v: number; x0: number; y0: number; x1: number; y1: number;
}

/** `k` is this view's pixels per metre. */
export function fastView(S: ViewInfo, W: number, H: number, k: number): FastView {
  const yr = (S.yaw * Math.PI) / 180, side = Math.abs(Math.cos(yr));
  const [rx, ry, rw, rh] = S.r as [number, number, number, number], [ox, oy] = S.o as [number, number];
  return { ...S, yr, side, fl: side > 0.4 ? S.arms[0]![2]! + 2 * S.arms[1]![2]! : 0, u: (rx + ox) / W, v: (ry + oy) / H, x0: (2 - ox) / k, y0: (oy - rh + 2) / k, x1: (rw - 2 - ox) / k, y1: (oy - 2) / k };
}

/** Neighbour grid with the same shape as a Map of cells, without allocating per cell. */
export class NeighbourGrid {
  private head = new Int32Array(4096).fill(-1);
  private next = new Int32Array(0);
  private cx = new Int32Array(0);
  private cz = new Int32Array(0);
  constructor(readonly cell = 1.5) {}
  private slot(x: number, z: number) { return (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) & 4095; }
  build(xs: ArrayLike<number>, zs: ArrayLike<number>, n: number) {
    if (this.next.length < n) { this.next = new Int32Array(n * 2); this.cx = new Int32Array(n * 2); this.cz = new Int32Array(n * 2); }
    this.head.fill(-1);
    for (let i = 0; i < n; i++) {
      const x = (this.cx[i] = Math.floor(xs[i]! / this.cell)), z = (this.cz[i] = Math.floor(zs[i]! / this.cell)), s = this.slot(x, z);
      this.next[i] = this.head[s]!; this.head[s] = i;
    }
  }
  private out: number[] = [];
  /** Everyone in the cell holding (x, z). The array is reused by the next call. */
  at(x: number, z: number): number[] {
    const a = Math.floor(x / this.cell), c = Math.floor(z / this.cell), out = this.out;
    out.length = 0;
    for (let j = this.head[this.slot(a, c)]!; j >= 0; j = this.next[j]!) if (this.cx[j] === a && this.cz[j] === c) out.push(j);
    return out;
  }
}

/** Store of instance records that distant figures reuse between refreshes. */
export class RecordCache {
  private data: Float32Array;
  private free: number[] = [];
  private used = 0;
  constructor(readonly stride: number, n = 1024) { this.data = new Float32Array(stride * n); }
  alloc(): number {
    const f = this.free.pop();
    if (f !== undefined) return f;
    const at = this.used++ * this.stride;
    if (at + this.stride > this.data.length) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; }
    return at;
  }
  release(at: number) { if (at >= 0) this.free.push(at); }
  save(at: number, src: Float32Array, from: number) { const d = this.data; for (let k = 0; k < this.stride; k++) d[at + k] = src[from + k]!; }
  load(at: number, dst: Float32Array, to: number) { const d = this.data; for (let k = 0; k < this.stride; k++) dst[to + k] = d[at + k]!; }
}
