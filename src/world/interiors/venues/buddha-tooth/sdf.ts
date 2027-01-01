/** Signed-distance sculpting and surface-nets meshing for the altar figures. Pure TypeScript. */
export type F = (x: number, y: number, z: number) => number;
export type P3 = [number, number, number];

export const len = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ss = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export function smin(a: number, b: number, k: number) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
export function smax(a: number, b: number, k: number) { return -smin(-a, -b, k); }

/** Ellipsoid distance (approximate). */
export function ell(x: number, y: number, z: number, a: number, b: number, c: number) {
  const u = x / a, v = y / b, w = z / c, k0 = Math.sqrt(u * u + v * v + w * w);
  if (k0 < 1e-6) return -Math.min(a, b, c);
  const k1 = Math.sqrt((u / a) ** 2 + (v / b) ** 2 + (w / c) ** 2);
  return (k0 * (k0 - 1)) / k1;
}
export function rbox(x: number, y: number, z: number, a: number, b: number, c: number, r: number) {
  const qx = Math.abs(x) - a + r, qy = Math.abs(y) - b + r, qz = Math.abs(z) - c + r;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
}
/** Tapered capsule. */
export function cone(x: number, y: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, ra: number, rb: number) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, px = x - ax, py = y - ay, pz = z - az;
  let t = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return len(px - dx * t, py - dy * t, pz - dz * t) - (ra + (rb - ra) * t);
}

/** Catmull-Rom resample of rows of numbers. */
export function spline(p: number[][], n: number): number[][] {
  const out: number[][] = [], m = p.length - 1;
  for (let i = 0; i <= n; i++) {
    const f = (i / n) * m, k = Math.min(m - 1, Math.floor(f)), t = f - k;
    const a = p[Math.max(0, k - 1)], b = p[k], c = p[k + 1], d = p[Math.min(m, k + 2)];
    out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
  }
  return out;
}

/** Tube through points [x,y,z,r]. */
export function tube(pts: number[][], n = pts.length * 3): F {
  const s = spline(pts, n), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const q of s) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], q[i] - q[3]); hi[i] = Math.max(hi[i], q[i] + q[3]); }
  const A = Float64Array.from(s.flat());
  return (x, y, z) => {
    const ox = Math.max(lo[0] - x, x - hi[0], 0), oy = Math.max(lo[1] - y, y - hi[1], 0), oz = Math.max(lo[2] - z, z - hi[2], 0);
    const o = len(ox, oy, oz);
    if (o > 0.15) return o + 0.05;
    let d = 1e9;
    for (let i = 0; i < A.length - 4; i += 4) { const e = cone(x, y, z, A[i], A[i + 1], A[i + 2], A[i + 4], A[i + 5], A[i + 6], A[i + 3], A[i + 7]); if (e < d) d = e; }
    return d;
  };
}

/** Vertical loft through rows [y, rx, rz, cz, cx?] with smooth interpolation. */
export function stackF(rows: number[][], sq = 2): F {
  const R = rows.map((r) => [r[0], r[1], r[2], r[3] ?? 0, r[4] ?? 0]);
  const y0 = R[0][0], y1 = R[R.length - 1][0], N = 256, T = new Float64Array((N + 1) * 4);
  const S = spline(R, N);
  // resample by y
  let k = 0;
  for (let i = 0; i <= N; i++) {
    const y = y0 + ((y1 - y0) * i) / N;
    while (k < N - 1 && S[k + 1][0] < y) k++;
    const t = clamp((y - S[k][0]) / Math.max(1e-9, S[k + 1][0] - S[k][0]));
    for (let j = 0; j < 4; j++) T[i * 4 + j] = mix(S[k][j + 1], S[k + 1][j + 1], t);
  }
  return (x, y, z) => {
    const f = clamp((y - y0) / (y1 - y0)) * N, i = Math.min(N - 1, f | 0), t = f - i, o = i * 4;
    const a = T[o] + (T[o + 4] - T[o]) * t, b = T[o + 1] + (T[o + 5] - T[o + 1]) * t;
    const u = (x - (T[o + 3] + (T[o + 7] - T[o + 3]) * t)) / a, v = (z - (T[o + 2] + (T[o + 6] - T[o + 2]) * t)) / b;
    let d: number;
    if (sq === 2) { const k0 = Math.sqrt(u * u + v * v); d = k0 < 1e-5 ? -Math.min(a, b) : (k0 * (k0 - 1)) / Math.sqrt((u / a) ** 2 + (v / b) ** 2); }
    else d = (Math.pow(Math.pow(Math.abs(u), sq) + Math.pow(Math.abs(v), sq), 1 / sq) - 1) * Math.min(a, b);
    const e = Math.max(y0 - y, y - y1);
    return e > 0 && d > 0 ? Math.hypot(d, e) : Math.max(d, e);
  };
}

/** Skip `f` outside a bounding sphere. */
export const bound = (c: P3, r: number, f: F): F => (x, y, z) => { const d = len(x - c[0], y - c[1], z - c[2]) - r; return d > 0.2 ? d : f(x, y, z); };

/** Ridge profile for cloth folds: broad crests, narrow creases. */
export const fold = (t: number) => { const s = Math.abs(Math.sin(t * Math.PI)); return Math.pow(s, 0.6); };

export interface Mesh { pos: Float32Array; nor: Float32Array; idx: Uint32Array }

/** Narrow-band surface nets. Yields between slabs. */
export function* meshSdf(f: F, lo: P3, hi: P3, h: number, clip = true): Generator<void, Mesh> {
  const B = 4;
  const nx = Math.ceil((hi[0] - lo[0]) / h / B) * B + 1, ny = Math.ceil((hi[1] - lo[1]) / h / B) * B + 1, nz = Math.ceil((hi[2] - lo[2]) / h / B) * B + 1;
  const sxy = nx * ny, N = sxy * nz;
  const D = new Float32Array(N).fill(NaN);
  const at = (i: number, j: number, k: number) => {
    const q = i + j * nx + k * sxy; let d = D[q];
    if (d !== d) {
      d = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
      if (clip && (i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1)) d = Math.max(d, h * 0.5);
      D[q] = d;
    }
    return d;
  };
  const vid = new Int32Array(N).fill(-1);
  const P: number[] = [], I: number[] = [];
  const reach = h * B * 1.5;
  const c = new Float64Array(8);
  const off = [0, 1, nx, nx + 1, sxy, sxy + 1, sxy + nx, sxy + nx + 1];
  const E = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
  const active: number[] = [];
  for (let K = 0; K < nz - 1; K += B) {
    for (let J = 0; J < ny - 1; J += B) { if ((J / B) % 6 === 5) yield; for (let I0 = 0; I0 < nx - 1; I0 += B) {
      const m = f(lo[0] + (I0 + 2) * h, lo[1] + (J + 2) * h, lo[2] + (K + 2) * h);
      if (Math.abs(m) > reach) continue;
      active.push(I0, J, K);
      for (let k = K; k < K + B; k++) for (let j = J; j < J + B; j++) for (let i = I0; i < I0 + B; i++) {
        let mask = 0;
        for (let q = 0; q < 8; q++) { c[q] = at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2)); if (c[q] < 0) mask |= 1 << q; }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, n = 0;
        for (let e = 0; e < 24; e += 2) {
          const a = E[e], b = E[e + 1];
          if ((c[a] < 0) === (c[b] < 0)) continue;
          const t = c[a] / (c[a] - c[b]);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++;
        }
        vid[i + j * nx + k * sxy] = P.length / 3;
        P.push(lo[0] + (i + sx / n) * h, lo[1] + (j + sy / n) * h, lo[2] + (k + sz / n) * h);
      }
    } }
    yield;
  }
  const quad = (a: number, b: number, cc: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || cc < 0 || d < 0) return;
    if (flip) I.push(a, cc, b, a, d, cc); else I.push(a, b, cc, a, cc, d);
  };
  for (let q = 0; q < active.length; q += 3) {
    const I0 = active[q], J = active[q + 1], K = active[q + 2];
    if (q % 900 === 897) yield;
    for (let k = K; k < K + B; k++) for (let j = J; j < J + B; j++) for (let i = I0; i < I0 + B; i++) {
      const o = i + j * nx + k * sxy, v = vid[o];
      if (v < 0) continue;
      const s = D[o] < 0;
      if (j > 0 && k > 0 && s !== D[o + off[1]] < 0) quad(v, vid[o - nx], vid[o - nx - sxy], vid[o - sxy], !s);
      if (i > 0 && k > 0 && s !== D[o + nx] < 0) quad(v, vid[o - sxy], vid[o - sxy - 1], vid[o - 1], !s);
      if (i > 0 && j > 0 && s !== D[o + sxy] < 0) quad(v, vid[o - 1], vid[o - 1 - nx], vid[o - nx], !s);
    }
  }
  const pos = Float32Array.from(P), nor = new Float32Array(P.length), e = h * 0.5;
  for (let i = 0; i < pos.length; i += 3) {
    let x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c2 = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
    let gx = a - b - c2 + d, gy = -a - b + c2 + d, gz = -a + b - c2 + d; let l = len(gx, gy, gz); if (!(l > 1e-12)) { gx = gz = 0; gy = l = 1; }
    gx /= l; gy /= l; gz /= l;
    const m = clamp((a + b + c2 + d) * 0.25, -h * 0.5, h * 0.5);
    x -= gx * m; y -= gy * m; z -= gz * m;
    pos[i] = x; pos[i + 1] = y; pos[i + 2] = z; nor[i] = gx; nor[i + 1] = gy; nor[i + 2] = gz;
    if (i % 1500 === 1497) yield;
  }
  return { pos, nor, idx: Uint32Array.from(I) };
}

export function run<T>(g: Generator<void, T>): T { for (;;) { const r = g.next(); if (r.done) return r.value; } }
