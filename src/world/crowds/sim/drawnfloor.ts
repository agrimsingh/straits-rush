/** Drawn floors and walls around the places spectators stand, sampled from scene triangles on demand. */

const B = 4, SUB = 0.5, W = B / SUB;
const key = (i: number, j: number) => (i + 8192) * 16384 + (j + 8192);

interface Bin { tris: number[]; ref: number; floor?: Float32Array; wall?: Uint8Array }

/**
 * Triangles are bucketed only inside the bins asked for, then rasterised per bin the first time
 * somebody looks there.
 */
export class DrawnFloor {
  private bins = new Map<number, Bin>();
  private box = [Infinity, Infinity, -Infinity, -Infinity];
  tris = 0;
  /** Ask for geometry within `r` of (x, z), around height `y`. */
  want(x: number, y: number, z: number, r: number) {
    for (let i = Math.floor((x - r) / B); i <= Math.floor((x + r) / B); i++) for (let j = Math.floor((z - r) / B); j <= Math.floor((z + r) / B); j++) {
      const k = key(i, j);
      if (!this.bins.has(k)) this.bins.set(k, { tris: [], ref: y });
    }
    const b = this.box; b[0] = Math.min(b[0], x - r - B); b[1] = Math.min(b[1], z - r - B); b[2] = Math.max(b[2], x + r + B); b[3] = Math.max(b[3], z + r + B);
  }
  get bounds() { return this.box; }
  get empty() { return !this.bins.size; }

  /** `m` is an optional column-major transform. */
  add(pos: ArrayLike<number>, idx: ArrayLike<number> | null, m?: ArrayLike<number>, from = 0, to = Infinity) {
    const n = Math.min(to, idx ? idx.length : pos.length / 3), [X0, Z0, X1, Z1] = this.box, v = new Float64Array(9);
    const A = m ? m[0] : 1, Bq = m ? m[1] : 0, C = m ? m[2] : 0, D = m ? m[4] : 0, E = m ? m[5] : 1, F = m ? m[6] : 0, G = m ? m[8] : 0, H = m ? m[9] : 0, I = m ? m[10] : 1, X = m ? m[12] : 0, Y = m ? m[13] : 0, Z = m ? m[14] : 0;
    for (let t = from; t + 2 < n; t += 3) {
      const a = (idx ? idx[t] : t) * 3, b = (idx ? idx[t + 1] : t + 1) * 3, c = (idx ? idx[t + 2] : t + 2) * 3;
      if (!m) {
        const p = pos[a], q = pos[b], r = pos[c];
        if ((p < X0 && q < X0 && r < X0) || (p > X1 && q > X1 && r > X1)) continue;
        const s = pos[a + 2], w = pos[b + 2], e = pos[c + 2];
        if ((s < Z0 && w < Z0 && e < Z0) || (s > Z1 && w > Z1 && e > Z1)) continue;
      }
      const ax = A * pos[a] + D * pos[a + 1] + G * pos[a + 2] + X, bx = A * pos[b] + D * pos[b + 1] + G * pos[b + 2] + X, cx = A * pos[c] + D * pos[c + 1] + G * pos[c + 2] + X;
      if ((ax < X0 && bx < X0 && cx < X0) || (ax > X1 && bx > X1 && cx > X1)) continue;
      const az = C * pos[a] + F * pos[a + 1] + I * pos[a + 2] + Z, bz = C * pos[b] + F * pos[b + 1] + I * pos[b + 2] + Z, cz = C * pos[c] + F * pos[c + 1] + I * pos[c + 2] + Z;
      if ((az < Z0 && bz < Z0 && cz < Z0) || (az > Z1 && bz > Z1 && cz > Z1)) continue;
      const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
      if (x1 - x0 > 600 || z1 - z0 > 600) continue;
      const i0 = Math.floor(Math.max(x0, X0) / B), i1 = Math.floor(Math.min(x1, X1) / B), j0 = Math.floor(Math.max(z0, Z0) / B), j1 = Math.floor(Math.min(z1, Z1) / B);
      if (i0 === i1 && j0 === j1 && !this.bins.has(key(i0, j0))) continue;
      const ay = Bq * pos[a] + E * pos[a + 1] + H * pos[a + 2] + Y, by = Bq * pos[b] + E * pos[b + 1] + H * pos[b + 2] + Y, cy = Bq * pos[c] + E * pos[c + 1] + H * pos[c + 2] + Y;
      const y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
      v[0] = ax; v[1] = ay; v[2] = az; v[3] = bx; v[4] = by; v[5] = bz; v[6] = cx; v[7] = cy; v[8] = cz;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const bin = this.bins.get(key(i, j));
        if (!bin || y0 > bin.ref + 4 || y1 < bin.ref - 4) continue;
        for (let q = 0; q < 9; q++) bin.tris.push(v[q]);
        this.tris++;
      }
    }
  }

  private fill(b: Bin, bi: number, bj: number) {
    const N = W * W, F = (b.floor = new Float32Array(N).fill(NaN)), wall = (b.wall = new Uint8Array(N));
    const T = b.tris, ox = bi * B, oz = bj * B, ref = b.ref, up: number[] = [], other: number[] = [];
    for (let t = 0; t < T.length; t += 9) {
      const ax = T[t], ay = T[t + 1], az = T[t + 2], ux = T[t + 3] - ax, uy = T[t + 4] - ay, uz = T[t + 5] - az, vx = T[t + 6] - ax, vy = T[t + 7] - ay, vz = T[t + 8] - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      if (l < 1e-6) continue;
      const f = ny / l;
      if (f > 0.8) {
        const det = ux * vz - vx * uz;
        const i0 = Math.max(0, Math.floor((Math.min(0, ux, vx) + ax - ox) / SUB)), i1 = Math.min(W - 1, Math.floor((Math.max(0, ux, vx) + ax - ox) / SUB));
        const j0 = Math.max(0, Math.floor((Math.min(0, uz, vz) + az - oz) / SUB)), j1 = Math.min(W - 1, Math.floor((Math.max(0, uz, vz) + az - oz) / SUB));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const px = ox + (i + 0.5) * SUB - ax, pz = oz + (j + 0.5) * SUB - az, p = (px * vz - vx * pz) / det, q = (ux * pz - px * uz) / det;
          if (p < -0.002 || q < -0.002 || p + q > 1.002) continue;
          const y = ay + uy * p + vy * q, k = j * W + i;
          if (y < ref - 1.5) continue;
          if (y <= ref + 0.6) { if (!(F[k] >= y)) F[k] = y; } else if (y < ref + 2.2) up.push(k, y);
        }
      } else if (f > -0.8) other.push(t);
    }
    for (let q = 0; q < up.length; q += 2) { const k = up[q], g = F[k] === F[k] ? F[k] : ref; if (up[q + 1] - g < 1.8) wall[k] = 1; }
    for (const t of other) {
      const ax = T[t], ay = T[t + 1], az = T[t + 2];
      const L = [Math.hypot(T[t + 3] - ax, T[t + 5] - az), Math.hypot(T[t + 6] - ax, T[t + 8] - az), Math.hypot(T[t + 6] - T[t + 3], T[t + 8] - T[t + 5])];
      const e = L[0] >= L[1] && L[0] >= L[2] ? 0 : L[1] >= L[2] ? 1 : 2, s = t + (e === 2 ? 3 : 0), d = t + (e === 0 ? 3 : 6);
      const lo = Math.min(ay, T[t + 4], T[t + 7]), hi = Math.max(ay, T[t + 4], T[t + 7]);
      if (hi - lo < 0.12) continue;
      const n = Math.min(800, Math.ceil(L[e] / 0.25) + 1);
      for (let q = 0; q <= n; q++) {
        const i = Math.floor((T[s] + ((T[d] - T[s]) * q) / n - ox) / SUB), j = Math.floor((T[s + 2] + ((T[d + 2] - T[s + 2]) * q) / n - oz) / SUB);
        if (i < 0 || j < 0 || i >= W || j >= W) continue;
        const k = j * W + i, g = F[k] === F[k] ? F[k] : ref;
        if (hi > g + 0.35 && lo < g + 1.6) wall[k] = 1;
      }
    }
    b.tris = [];
  }
  private cell(x: number, z: number) {
    const i = Math.floor(x / B), j = Math.floor(z / B), b = this.bins.get(key(i, j));
    if (!b) return null;
    if (!b.floor) this.fill(b, i, j);
    this.k = Math.min(W - 1, Math.floor((z - j * B) / SUB)) * W + Math.min(W - 1, Math.floor((x - i * B) / SUB));
    return b;
  }
  private k = 0;
  /** Drawn floor near height `y`, or `y` when none was found. */
  floor(x: number, y: number, z: number) {
    const b = this.cell(x, z);
    if (!b) return y;
    const f = b.floor![this.k];
    return Math.abs(f - y) < 0.7 ? f : y;
  }
  /** Top of a low ledge or step at sitting height above `y`, or NaN. */
  ledge(x: number, y: number, z: number) {
    const b = this.cell(x, z);
    if (!b || b.wall![this.k]) return NaN;
    const f = b.floor![this.k];
    return f - y > 0.28 && f - y < 0.65 ? f : NaN;
  }
  /** True when drawn geometry fills the space a body needs. */
  blocked(x: number, z: number) {
    for (let q = 0; q < 5; q++) {
      const b = this.cell(x + OFF[q * 2], z + OFF[q * 2 + 1]);
      if (b && b.wall![this.k]) return true;
    }
    return false;
  }
}
const OFF = [0, 0, 0.25, 0, -0.25, 0, 0, 0.25, 0, -0.25];
