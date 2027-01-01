import { MeshBuilder, type MeshData } from '../kit/mesh';
import { FIN, type FinishName } from './kit-finish';

// Geometry helpers for the detailed kit. Winding is derived from the normals, so callers only give outward normals.

type V3 = number[];
const sub = (a: V3, b: V3) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const madd = (a: V3, b: V3, k: number) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** Builder that records edge wear and height in uv. */
export class Kit extends MeshBuilder {
  wear = 0;
  /** ground height under the geometry being built */
  ground = 0;
  /** Distant level: no bevels, fewer sides, and parts under a few centimetres are left out. */
  constructor(readonly coarse = false, readonly lean = false) { super(); }
  override v(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    return super.v(x, y, z, nx, ny, nz, this.wear, y - this.ground);
  }
  fin(f: FinishName, col: number, wear = 0, glow = 0) { this.use(FIN[f], col, 1, glow); this.wear = wear; return this; }
  /** Quad through four points with per-corner normals. */
  q(p: V3[], n: V3[]) {
    const g = cross(sub(p[2], p[0]), sub(p[3], p[1]));
    if (dot(g, g) < 1e-16) return;
    const i = this.v(p[0][0], p[0][1], p[0][2], n[0][0], n[0][1], n[0][2]);
    for (let k = 1; k < 4; k++) this.v(p[k][0], p[k][1], p[k][2], n[k][0], n[k][1], n[k][2]);
    const avg = [0, 1, 2].map((k) => n[0][k] + n[1][k] + n[2][k] + n[3][k]);
    if (dot(g, avg) >= 0) { this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3); } else { this.tri(i, i + 2, i + 1); this.tri(i, i + 3, i + 2); }
  }
  /** Flat triangle facing `n`. */
  spike(p: V3[], n: V3) {
    const i = this.v(p[0][0], p[0][1], p[0][2], n[0], n[1], n[2]);
    for (let k = 1; k < 3; k++) this.v(p[k][0], p[k][1], p[k][2], n[0], n[1], n[2]);
    if (dot(cross(sub(p[1], p[0]), sub(p[2], p[0])), n) >= 0) this.tri(i, i + 1, i + 2); else this.tri(i, i + 2, i + 1);
  }
  /** Flat quad facing `n`. */
  face(p: V3[], n: V3) { this.q(p, [n, n, n, n]); }

  /**
   * Box with rounded edges, centred at c with half extents h, in an optional frame [X, Y, Z].
   * `skip` drops hidden faces by axis index and sign, e.g. '-y'.
   */
  rbox(c: V3, h: V3, r = 0.01, axes: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], skip = '-y') {
    r = Math.min(r, h[0] * 0.9, h[1] * 0.9, h[2] * 0.9);
    if (this.coarse) {
      if (Math.max(h[0], h[1], h[2]) < (this.lean ? 0.12 : 0.07)) return;
      r = 0;
    }
    const inner = h.map((v) => v - r), wear = this.wear;
    const W = (l: V3) => [0, 1, 2].map((k) => c[k] + axes[0][k] * l[0] + axes[1][k] * l[1] + axes[2][k] * l[2]);
    const N = (l: V3) => [0, 1, 2].map((k) => axes[0][k] * l[0] + axes[1][k] * l[1] + axes[2][k] * l[2]);
    const hidden = (a: number, s: number) => skip.includes((s < 0 ? '-' : '+') + 'xyz'[a]);
    const P = (l: V3, n: V3) => W(madd(l, n, r));
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3, d = (a + 2) % 3;
      for (const s of [-1, 1]) {
        if (hidden(a, s)) continue;
        const n = [0, 0, 0]; n[a] = s;
        this.face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const l = [0, 0, 0]; l[a] = s * inner[a]; l[b] = i * inner[b]; l[d] = j * inner[d]; return P(l, n); }), N(n));
      }
      if (this.coarse) continue;
      // edges running along d
      this.wear = Math.max(wear, 0.75);
      for (const s of [-1, 1]) for (const t of [-1, 1]) {
        if (hidden(a, s) || hidden(b, t)) continue;
        const n0 = [0, 0, 0], n1 = [0, 0, 0]; n0[a] = s; n1[b] = t;
        const l0 = [0, 0, 0]; l0[a] = s * inner[a]; l0[b] = t * inner[b]; l0[d] = -inner[d];
        const l1 = l0.slice(); l1[d] = inner[d];
        const m0 = N(n0), m1 = N(n1);
        this.q([P(l0, n0), P(l1, n0), P(l1, n1), P(l0, n1)], [m0, m0, m1, m1]);
      }
      this.wear = wear;
    }
    if (this.coarse) return;
    this.wear = Math.max(wear, 0.75);
    for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) {
      if (hidden(0, i) || hidden(1, j) || hidden(2, k)) continue;
      const l = [i * inner[0], j * inner[1], k * inner[2]], ns = [[i, 0, 0], [0, j, 0], [0, 0, k], [0, 0, k]];
      this.q(ns.map((n) => P(l, n)), ns.map(N));
    }
    this.wear = wear;
  }
  /** Rounded box standing on y. */
  block(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.01, skip = '-y') { this.rbox([x, y + h / 2, z], [w / 2, h / 2, d / 2], r, undefined, skip); }
  /** Rounded bar between two points. */
  beam(a: V3, b: V3, w: number, t: number, r = 0.006, up: V3 = [0, 1, 0], skip = '') {
    const X = unit(sub(b, a)), Z = unit(cross(X, Math.abs(dot(X, up)) > 0.95 ? [1, 0, 0] : up)), Y = cross(Z, X);
    this.rbox(madd(a, sub(b, a), 0.5), [Math.hypot(...sub(b, a)) / 2, t / 2, w / 2], r, [X, Y, Z], skip);
  }

  /** Lathe about an axis through o. Profile runs outward-bottom to top as [r, t]; sharp corners split normals. */
  spin(o: V3, prof: number[][], seg = 16, axis: V3 = [0, 1, 0], a0 = 0, a1 = Math.PI * 2, crease = 0.6) {
    if (this.coarse) {
      const R = Math.max(...prof.map((q) => q[0]));
      if (R < 0.035 || (a1 - a0 < 1 && prof.length === 2)) return;
      seg = seg === 4 && a0 ? 4 : Math.max(2, Math.round(seg * (this.lean ? 0.36 : R < 0.12 ? 0.4 : 0.5)));
      // drop steps too small to see from 30 m
      const o = [prof[0]];
      for (let i = 1; i < prof.length; i++) {
        const l = o[o.length - 1], q = prof[i];
        if (i === prof.length - 1 || Math.hypot(q[0] - l[0], q[1] - l[1]) > (this.lean ? 0.07 : 0.035)) o.push(q);
      }
      prof = o;
    }
    const A = unit(axis), U = unit(cross(A, Math.abs(A[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), W = cross(A, U);
    const sn: number[][] = [];
    for (let i = 0; i + 1 < prof.length; i++) {
      const dr = prof[i + 1][0] - prof[i][0], dt = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dt) || 1;
      sn.push([dt / l, -dr / l]);
    }
    const blend = (i: number, j: number) => {
      const p = sn[i], q = sn[j];
      if (!q || p[0] * q[0] + p[1] * q[1] < crease) return p;
      const x = p[0] + q[0], y = p[1] + q[1], l = Math.hypot(x, y) || 1; return [x / l, y / l];
    };
    for (let i = 0; i < sn.length; i++) {
      const base = this.vertexCount, n0 = blend(i, i - 1), n1 = blend(i, i + 1);
      for (let k = 0; k <= seg; k++) {
        const t = a0 + ((a1 - a0) * k) / seg, R = madd(U.map((v) => v * Math.cos(t)), W, Math.sin(t));
        for (const [pr, n] of [[prof[i], n0], [prof[i + 1], n1]]) {
          const p = madd(madd(o, R, pr[0]), A, pr[1]), m = madd(R.map((v) => v * n[0]), A, n[1]);
          this.v(p[0], p[1], p[2], m[0], m[1], m[2]);
        }
        // W = A x U, so increasing angle runs counter-clockwise seen from +A
        if (k < seg) { const q = base + k * 2; this.tri(q, q + 2, q + 3); this.tri(q, q + 3, q + 1); }
      }
    }
  }
  /** Smooth housing along Z through sections [z, half width, bottom, top], closed at both ends. */
  loft(sec: number[][], seg = 10) {
    if (this.coarse) seg = 4;
    const ring = (s: number[], k: number) => {
      const a = (k / seg) * Math.PI * 2 + Math.PI / seg, c = Math.cos(a), u = Math.sin(a);
      // squarer than an ellipse, with a flat underside
      const ex = Math.sign(c) * Math.abs(c) ** 0.6, ey = Math.sign(u) * Math.abs(u) ** (u < 0 ? 0.4 : 0.8);
      return { p: [ex * s[1], (s[2] + s[3]) / 2 + (ey * (s[3] - s[2])) / 2, s[0]], n: unit([c * 0.8, u, 0]) };
    };
    const dir = Math.sign(sec[sec.length - 1][0] - sec[0][0]);
    for (let i = 0; i + 1 < sec.length; i++) for (let k = 0; k < seg; k++) {
      const r = [ring(sec[i], k), ring(sec[i], k + 1), ring(sec[i + 1], k + 1), ring(sec[i + 1], k)];
      this.q(r.map((v) => v.p), r.map((v) => v.n));
    }
    for (const [s, d] of [[sec[0], -dir], [sec[sec.length - 1], dir]] as [number[], number][]) {
      const c = [0, (s[2] + s[3]) / 2, s[0]];
      for (let k = 0; k < seg; k++) this.spike([c, ring(s, k).p, ring(s, k + 1).p], [0, 0, d]);
    }
  }
  turn(x: number, z: number, prof: number[][], seg = 16) { this.spin([x, 0, z], prof, seg); }
  rod(a: V3, b: V3, r: number, seg = 8, cap = false, r1 = r) {
    if (!this.coarse) this.tube(a, b, r, r1, seg, cap);
    else if (r >= (this.lean ? 0.022 : 0.013)) this.tube(a, b, r, r1, 3, false);
  }

  /** Smooth tube along any polyline. */
  hose(pts: V3[], r0: number, r1 = r0, seg = 8) {
    if (this.coarse) {
      if (r0 < (this.lean ? 0.022 : 0.013)) return;
      seg = r0 < 0.05 || this.lean ? 3 : 5;
      if (pts.length > 6) pts = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
    }
    const n = pts.length - 1, base = this.vertexCount, w = seg + 1;
    let U: V3 | null = null;
    for (let i = 0; i <= n; i++) {
      const D = unit(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]));
      U = U ? unit(madd(U, D, -dot(U, D))) : unit(cross(D, Math.abs(D[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const W = cross(D, U), r = r0 + ((r1 - r0) * i) / n;
      for (let k = 0; k <= seg; k++) {
        const t = (k / seg) * Math.PI * 2, m = madd(U.map((v) => v * Math.cos(t)), W, Math.sin(t)), p = madd(pts[i], m, r);
        this.v(p[0], p[1], p[2], m[0], m[1], m[2]);
        if (i < n && k < seg) { const q = base + i * w + k; this.tri(q, q + 1, q + w + 1); this.tri(q, q + w + 1, q + w); }
      }
    }
  }
  /** Closed ring in the plane of U and W. */
  ring(c: V3, R: number, r: number, U: V3 = [1, 0, 0], W: V3 = [0, 1, 0], n = 16, seg = 5) {
    const pts: V3[] = [];
    for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2; pts.push(madd(madd(c, U, Math.cos(t) * R), W, Math.sin(t) * R)); }
    this.hose(pts, r, r, seg);
  }
}

export function cubic(a: V3, b: V3, c: V3, d: V3, n: number) {
  const o: V3[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push([0, 1, 2].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k])); }
  return o;
}

/**
 * Bakes fine self-occlusion into vertex alpha by marching short rays through a voxelised copy of the mesh.
 * Only the lowest `top` metres are voxelised; the ground counts as an occluder.
 */
export function bakeAO(g: MeshData, cell = 0.03, reach = 0.45, top = 3.2) {
  const P = g.position, Nn = g.normal, I = g.index;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, y1 = 0;
  for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); y1 = Math.max(y1, P[i + 1]); }
  x0 -= cell; z0 -= cell;
  const nx = Math.ceil((x1 - x0) / cell) + 2, nz = Math.ceil((z1 - z0) / cell) + 2, ny = Math.ceil(Math.min(y1, top) / cell) + 2;
  const vox = new Uint8Array(nx * ny * nz);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    if (Math.min(P[a + 1], P[b + 1], P[c + 1]) > top) continue;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const n = Math.min(200, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) / (cell * 0.6)) || 1);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const s = i / n, r = j / n, y = P[a + 1] + uy * s + vy * r;
      if (y < 0) continue;
      const iy = Math.floor(y / cell); if (iy >= ny) continue;
      vox[(iy * nz + Math.floor((P[a + 2] + uz * s + vz * r - z0) / cell)) * nx + Math.floor((P[a] + ux * s + vx * r - x0) / cell)] = 1;
    }
  }
  const D: number[][] = [];
  for (let i = 0; i < 48; i++) { const y = 1 - (2 * (i + 0.5)) / 48, r = Math.sqrt(1 - y * y), t = i * 2.39996; D.push([Math.cos(t) * r, y, Math.sin(t) * r]); }
  const steps = Math.ceil(reach / cell), memo = new Map<number, number>();
  for (let i = 0; i < P.length / 3; i++) {
    const k = i * 3, px = P[k], py = P[k + 1], pz = P[k + 2], mx = Nn[k], my = Nn[k + 1], mz = Nn[k + 2];
    if (py > top) continue;
    const key = ((Math.round(px / cell) + 512) * 1024 + Math.round(pz / cell) + 512) * 4096 * 64 + (Math.round(py / cell) + 64) * 64 + (Math.round(mx) + 1) * 9 + (Math.round(my) + 1) * 3 + Math.round(mz) + 1;
    let ao = memo.get(key);
    if (ao === undefined) {
      const ox = px + mx * cell * 1.5, oy = Math.max(py + my * cell * 1.5, cell * 0.5), oz = pz + mz * cell * 1.5;
      let sum = 0, tot = 0;
      for (const d of D) {
        const w = d[0] * mx + d[1] * my + d[2] * mz;
        if (w < 0.25) continue;
        tot += w;
        for (let s = 1; s <= steps; s += s > 6 ? 2 : 1) {
          const l = s * cell, y = oy + d[1] * l;
          let hit = y < 0;
          if (!hit) {
            const ix = Math.floor((ox + d[0] * l - x0) / cell), iy = Math.floor(y / cell), iz = Math.floor((oz + d[2] * l - z0) / cell);
            if (ix < 0 || iz < 0 || ix >= nx || iz >= nz || iy >= ny) { if (d[1] < 0 && oy / -d[1] < reach) sum += w * (1 - oy / -d[1] / reach) * 0.8; break; }
            hit = vox[(iy * nz + iz) * nx + ix] === 1;
          }
          if (hit) { sum += w * (1 - (s / steps) * 0.7); break; }
        }
      }
      ao = Math.max(0.25, 1 - (sum / (tot || 1)) * 1.1);
      memo.set(key, ao);
    }
    g.color[i * 4 + 3] *= ao;
  }
  return g;
}

/** Marks the body of a lamp column: a negative glow carries the height of its head to the material. */
export function markColumn(g: MeshData, top: number) {
  for (let i = 0; i < g.surf.length; i += 2) if (g.surf[i + 1] <= 0 && g.surf[i] !== FIN.glow) g.surf[i + 1] = -top;
  return g;
}
