/** Sampled 3D polylines. Left of travel (dx, dz) is (dz, -dx). */
export interface Path { p: Float64Array; c: Float64Array; n: number; len: number }
export interface Sample { x: number; y: number; z: number; dx: number; dz: number; k: number }
export const sample = (): Sample => ({ x: 0, y: 0, z: 0, dx: 0, dz: -1, k: 0 });

export function makePath(pts: ArrayLike<number>): Path {
  const out: number[] = [], cum: number[] = [];
  for (let i = 0; i + 2 < pts.length; i += 3) {
    const m = out.length;
    if (m) {
      const d = Math.hypot(pts[i] - out[m - 3], pts[i + 2] - out[m - 1]);
      if (d < 0.05) continue;
      cum.push(cum[cum.length - 1] + d);
    } else cum.push(0);
    out.push(pts[i], pts[i + 1], pts[i + 2]);
  }
  if (cum.length === 1) { out.push(out[0], out[1], out[2] - 0.05); cum.push(0.05); }
  return { p: Float64Array.from(out), c: Float64Array.from(cum), n: cum.length, len: cum[cum.length - 1] };
}

export function at(P: Path, s: number, o: Sample): Sample {
  const c = P.c, p = P.p;
  let k = o.k;
  if (k > P.n - 2 || k < 0) k = 0;
  if (c[k] > s || c[k + 1] < s) {
    if (k + 2 < P.n && c[k + 1] < s && c[k + 2] >= s) k++;
    else { let lo = 0, hi = P.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; } k = lo; }
  }
  const l = c[k + 1] - c[k], t = (s - c[k]) / l, i = k * 3;
  const ex = (p[i + 3] - p[i]) / l, ez = (p[i + 5] - p[i + 2]) / l;
  const tc = t < 0 ? 0 : t > 1 ? 1 : t;
  o.x = p[i] + (p[i + 3] - p[i]) * t; o.y = p[i + 1] + (p[i + 4] - p[i + 1]) * tc; o.z = p[i + 2] + (p[i + 5] - p[i + 2]) * t;
  o.dx = ex; o.dz = ez; o.k = k;
  return o;
}

export function reversePath(P: Path): Path {
  const o: number[] = [];
  for (let i = P.n - 1; i >= 0; i--) o.push(P.p[i * 3], P.p[i * 3 + 1], P.p[i * 3 + 2]);
  return makePath(o);
}

/** Sub-path shifted `lat` metres to the left, with mitred corners. */
export function slicePath(P: Path, s0: number, s1: number, lat = 0, maxStep = Infinity): Path {
  const a = at(P, s0, sample()), b = at(P, s1, sample()), q = sample();
  const V: number[] = [a.x, a.y, a.z];
  let last = s0;
  const push = (s: number) => {
    const d = s - last; if (d < 0.3) return;
    const k = Math.max(1, Math.ceil(d / maxStep));
    for (let i = 1; i <= k; i++) { at(P, last + (d * i) / k, q); V.push(q.x, q.y, q.z); }
    last = s;
  };
  for (let i = a.k + 1; i < P.n && P.c[i] < s1 - 0.3; i++) push(P.c[i]);
  const d = s1 - last, k = Math.max(1, Math.ceil(d / maxStep));
  for (let i = 1; i < k; i++) { at(P, last + (d * i) / k, q); V.push(q.x, q.y, q.z); }
  V.push(b.x, b.y, b.z);
  if (!lat) return makePath(V);
  const n = V.length / 3, o: number[] = [];
  for (let i = 0; i < n; i++) {
    let nx = 0, nz = 0, fx = 0, fz = 0;
    if (i > 0) { const x = V[i * 3] - V[i * 3 - 3], z = V[i * 3 + 2] - V[i * 3 - 1], l = Math.hypot(x, z) || 1; fx = x / l; fz = z / l; nx += fx; nz += fz; }
    if (i < n - 1) { const x = V[i * 3 + 3] - V[i * 3], z = V[i * 3 + 5] - V[i * 3 + 2], l = Math.hypot(x, z) || 1; fx = x / l; fz = z / l; nx += fx; nz += fz; }
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const m = lat / Math.max(0.6, nx * fx + nz * fz);
    o.push(V[i * 3] + nz * m, V[i * 3 + 1], V[i * 3 + 2] - nx * m);
  }
  return makePath(o);
}

/** Cubic Bezier between two directed points. */
export function curvePath(a: Sample, b: Sample): Path {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const dot = a.dx * b.dx + a.dz * b.dz, cr = a.dx * b.dz - a.dz * b.dx;
  let h1 = d * 0.36, h2 = h1;
  if (Math.abs(cr) > 0.2) {
    const rx = b.x - a.x, rz = b.z - a.z;
    const t = (rx * b.dz - rz * b.dx) / cr, u = (rx * a.dz - rz * a.dx) / cr;
    if (t > 0 && u > 0 && t < d * 1.5 && u < d * 1.5) { const kk = 0.55 - 0.1 * dot; h1 = Math.max(d * 0.2, t * kk); h2 = Math.max(d * 0.2, u * kk); }
  } else if (dot < 0) { h1 = h2 = Math.max(4, d * 0.9); }
  const n = Math.max(2, Math.min(24, Math.ceil(d / (dot > 0.97 ? 6 : 2))));
  const x1 = a.x + a.dx * h1, z1 = a.z + a.dz * h1, x2 = b.x - b.dx * h2, z2 = b.z - b.dz * h2, o: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t, e = t * t * (3 - 2 * t);
    o.push(w0 * a.x + w1 * x1 + w2 * x2 + w3 * b.x, a.y + (b.y - a.y) * e, w0 * a.z + w1 * z1 + w2 * z2 + w3 * b.z);
  }
  return makePath(o);
}

export interface Proj { s: number; lat: number; d: number; y: number }
export function project(P: Path, x: number, z: number): Proj {
  let best = Infinity, s = 0, lat = 0, y = 0;
  const p = P.p;
  for (let k = 0; k < P.n - 1; k++) {
    const i = k * 3, ax = p[i], az = p[i + 2], ex = p[i + 3] - ax, ez = p[i + 5] - az, l2 = ex * ex + ez * ez;
    let t = ((x - ax) * ex + (z - az) * ez) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = x - ax - ex * t, qz = z - az - ez * t, d = qx * qx + qz * qz;
    if (d < best) { best = d; const l = Math.sqrt(l2); s = P.c[k] + t * l; lat = ((x - ax) * ez - (z - az) * ex) / l; y = p[i + 1] + (p[i + 4] - p[i + 1]) * t; }
  }
  return { s, lat, d: Math.sqrt(best), y };
}

/** Signed turn angle from a to b, positive = left. */
export const turnAngle = (a: Sample, b: Sample) => Math.atan2(a.dz * b.dx - a.dx * b.dz, a.dx * b.dx + a.dz * b.dz);
