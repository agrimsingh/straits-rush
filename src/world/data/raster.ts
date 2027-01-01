/** Regular sample grid. Sample (col, row) sits at (x0 + col*step, z0 + row*step). */
export class Raster {
  readonly x0: number; readonly z0: number; readonly step: number;
  readonly cols: number; readonly rows: number; readonly data: Float32Array;
  constructor(x0: number, z0: number, step: number, cols: number, rows: number, data: Float32Array) {
    this.x0 = x0; this.z0 = z0; this.step = step; this.cols = cols; this.rows = rows; this.data = data;
  }

  /** Copy of the samples inside a rectangle aligned to the grid. */
  crop(minX: number, minZ: number, size: number): Raster {
    const i0 = Math.round((minX - this.x0) / this.step), j0 = Math.round((minZ - this.z0) / this.step), n = Math.round(size / this.step) + 1;
    const out = new Float32Array(n * n);
    for (let j = 0; j < n; j++) { const k = (j0 + j) * this.cols + i0; out.set(this.data.subarray(k, k + n), j * n); }
    return new Raster(minX, minZ, this.step, n, n, out);
  }

  at(col: number, row: number): number { return this.data[row * this.cols + col]; }

  /** Value of the nearest sample, without blending. */
  nearest(x: number, z: number): number {
    const i = Math.min(Math.max(Math.round((x - this.x0) / this.step), 0), this.cols - 1);
    const j = Math.min(Math.max(Math.round((z - this.z0) / this.step), 0), this.rows - 1);
    return this.data[j * this.cols + i];
  }

  /** Bilinear sample, clamped to the grid. */
  sample(x: number, z: number): number {
    const fx = Math.min(Math.max((x - this.x0) / this.step, 0), this.cols - 1);
    const fz = Math.min(Math.max((z - this.z0) / this.step, 0), this.rows - 1);
    const i = Math.min(Math.floor(fx), this.cols - 2), j = Math.min(Math.floor(fz), this.rows - 2);
    const dj = this.cols, u = fx - i, v = fz - j, k = j * this.cols + i, d = this.data;
    const top = d[k] + (d[k + 1] - d[k]) * u, bot = d[k + dj] + (d[k + dj + 1] - d[k + dj]) * u;
    return top + (bot - top) * v;
  }
}
