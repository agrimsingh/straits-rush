/**
 * Compact index of padded segments on a uniform grid, for "is any segment near this point" queries.
 * Covers the same cells as the road kit's `Grid` of the same size, in a few typed arrays.
 */
export class SegGrid {
  private data: number[] | null = [];
  private seg = new Float64Array(0);
  private start = new Int32Array(1);
  private items = new Int32Array(0);
  private i0 = 0; private j0 = 0; private ni = 0; private nj = 0;
  private pool: Seg[] = [];
  private out: Seg[] = [];
  private last = -1;

  constructor(readonly size: number) {}

  add(ax: number, az: number, bx: number, bz: number, hw: number, road = false) {
    this.data!.push(ax, az, bx, bz, hw, road ? 1 : 0);
  }

  /** Freeze the index. */
  seal() {
    const S = (this.seg = Float64Array.from(this.data!)), s = this.size, n = S.length / 6;
    this.data = null;
    const box = new Int32Array(n * 4);
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (let k = 0; k < n; k++) {
      const o = k * 6, hw = S[o + 4], b = k * 4;
      const a = Math.floor((Math.min(S[o], S[o + 2]) - hw) / s), c = Math.floor((Math.max(S[o], S[o + 2]) + hw) / s);
      const d = Math.floor((Math.min(S[o + 1], S[o + 3]) - hw) / s), e = Math.floor((Math.max(S[o + 1], S[o + 3]) + hw) / s);
      if (!(a <= c && d <= e) || !Number.isFinite(a + c + d + e)) { box[b] = 1; box[b + 1] = 0; continue; }
      box[b] = a; box[b + 1] = c; box[b + 2] = d; box[b + 3] = e;
      if (a < i0) i0 = a; if (c > i1) i1 = c; if (d < j0) j0 = d; if (e > j1) j1 = e;
    }
    if (i0 > i1) return this;
    this.i0 = i0; this.j0 = j0; this.ni = i1 - i0 + 1; this.nj = j1 - j0 + 1;
    const nj = this.nj, start = (this.start = new Int32Array(this.ni * nj + 1));
    for (let k = 0; k < n; k++) for (let i = box[k * 4]; i <= box[k * 4 + 1]; i++) for (let j = box[k * 4 + 2]; j <= box[k * 4 + 3]; j++) start[(i - i0) * nj + j - j0 + 1]++;
    for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
    const fill = start.slice(0, -1), items = (this.items = new Int32Array(start[start.length - 1]));
    for (let k = 0; k < n; k++) for (let i = box[k * 4]; i <= box[k * 4 + 1]; i++) for (let j = box[k * 4 + 2]; j <= box[k * 4 + 3]; j++) items[fill[(i - i0) * nj + j - j0]++] = k * 6;
    return this;
  }

  /** Segments in the cell of (x, z). The list and its entries are reused by the next call. */
  cell(x: number, z: number): readonly Seg[] {
    const i = Math.floor(x / this.size) - this.i0, j = Math.floor(z / this.size) - this.j0;
    if (!(i >= 0 && j >= 0 && i < this.ni && j < this.nj)) return NONE;
    const c = i * this.nj + j;
    if (c === this.last) return this.out;
    this.last = c;
    const S = this.seg, out = this.out, a = this.start[c], n = this.start[c + 1] - a;
    while (this.pool.length < n) this.pool.push({ ax: 0, az: 0, bx: 0, bz: 0, hw: 0, road: false });
    out.length = n;
    for (let q = 0; q < n; q++) {
      const o = this.items[a + q], w = this.pool[q];
      w.ax = S[o]; w.az = S[o + 1]; w.bx = S[o + 2]; w.bz = S[o + 3]; w.hw = S[o + 4]; w.road = S[o + 5] === 1;
      out[q] = w;
    }
    return out;
  }
}
interface Seg { ax: number; az: number; bx: number; bz: number; hw: number; road: boolean }
const NONE: readonly Seg[] = [];
