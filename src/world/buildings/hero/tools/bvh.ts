// Small bounding volume hierarchy for offline light baking.

export class Bvh {
  private tri: Float32Array; // 9 floats: a, e1, e2
  private box: Float32Array; // 6 per node
  private link: Int32Array;  // 2 per node: [first, count] leaf or [right, -left] inner (count<0)
  private stack = new Int32Array(128);
  readonly count: number;
  /** true when the last closest hit was a back face */
  back = false;

  constructor(src: ArrayLike<number>) {
    const n = (this.count = Math.floor(src.length / 9));
    const cen = new Float32Array(n * 3), order = new Uint32Array(n);
    for (let i = 0; i < n; i++) { order[i] = i; for (let k = 0; k < 3; k++) cen[i * 3 + k] = (src[i * 9 + k] + src[i * 9 + 3 + k] + src[i * 9 + 6 + k]) / 3; }
    const cap = Math.max(1, n * 2);
    this.box = new Float32Array(cap * 6); this.link = new Int32Array(cap * 2);
    let nodes = 1;
    const todo: [number, number, number][] = [[0, 0, n]];
    while (todo.length) {
      const [nd, a, b] = todo.pop()!;
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], clo = [Infinity, Infinity, Infinity], chi = [-Infinity, -Infinity, -Infinity];
      for (let i = a; i < b; i++) {
        const t = order[i];
        for (let k = 0; k < 3; k++) {
          for (let v = 0; v < 3; v++) { const p = src[t * 9 + v * 3 + k]; if (p < lo[k]) lo[k] = p; if (p > hi[k]) hi[k] = p; }
          const c = cen[t * 3 + k]; if (c < clo[k]) clo[k] = c; if (c > chi[k]) chi[k] = c;
        }
      }
      this.box.set(lo, nd * 6); this.box.set(hi, nd * 6 + 3);
      const ext = [chi[0] - clo[0], chi[1] - clo[1], chi[2] - clo[2]], ax = ext[0] > ext[1] ? (ext[0] > ext[2] ? 0 : 2) : ext[1] > ext[2] ? 1 : 2;
      if (b - a <= 4 || ext[ax] < 1e-5) { this.link[nd * 2] = a; this.link[nd * 2 + 1] = b - a; continue; }
      const mid = (clo[ax] + chi[ax]) / 2; let i = a, j = b - 1;
      while (i <= j) { if (cen[order[i] * 3 + ax] < mid) i++; else { const q = order[i]; order[i] = order[j]; order[j] = q; j--; } }
      if (i === a || i === b) i = (a + b) >> 1;
      const l = nodes++, r = nodes++;
      this.link[nd * 2] = l; this.link[nd * 2 + 1] = -r;
      todo.push([l, a, i], [r, i, b]);
    }
    this.tri = new Float32Array(n * 9);
    for (let i = 0; i < n; i++) {
      const s = order[i] * 9, d = i * 9;
      for (let k = 0; k < 3; k++) { this.tri[d + k] = src[s + k]; this.tri[d + 3 + k] = src[s + 3 + k] - src[s + k]; this.tri[d + 6 + k] = src[s + 6 + k] - src[s + k]; }
    }
  }

  /** Distance to the first hit, or maxT. With `any`, returns on the first hit found. */
  cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, any = false): number {
    if (!this.count) return maxT;
    const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12);
    const B = this.box, L = this.link, T = this.tri, S = this.stack;
    let sp = 0, best = maxT; S[sp++] = 0;
    while (sp) {
      const nd = S[--sp], o = nd * 6;
      let t1 = (B[o] - ox) * ix, t2 = (B[o + 3] - ox) * ix, tn = t1 < t2 ? t1 : t2, tf = t1 < t2 ? t2 : t1;
      t1 = (B[o + 1] - oy) * iy; t2 = (B[o + 4] - oy) * iy;
      if (t1 > t2) { const q = t1; t1 = t2; t2 = q; } if (t1 > tn) tn = t1; if (t2 < tf) tf = t2;
      t1 = (B[o + 2] - oz) * iz; t2 = (B[o + 5] - oz) * iz;
      if (t1 > t2) { const q = t1; t1 = t2; t2 = q; } if (t1 > tn) tn = t1; if (t2 < tf) tf = t2;
      if (tf < tn || tf < 0 || tn > best) continue;
      const c = L[nd * 2 + 1], f = L[nd * 2];
      if (c < 0) { S[sp++] = f; S[sp++] = -c; continue; }
      for (let i = f; i < f + c; i++) {
        const q = i * 9, e1x = T[q + 3], e1y = T[q + 4], e1z = T[q + 5], e2x = T[q + 6], e2y = T[q + 7], e2z = T[q + 8];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-10 && det < 1e-10) continue;
        const inv = 1 / det, sx = ox - T[q], sy = oy - T[q + 1], sz = oz - T[q + 2];
        const u = (sx * px + sy * py + sz * pz) * inv; if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (t > 1e-4 && t < best) { best = t; this.back = det < 0; if (any) return t; }
      }
    }
    return best;
  }
}
