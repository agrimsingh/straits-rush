// Smooth-union SDF skin for the trunk and the base of the main limbs, meshed with surface nets.
import { MeshoptSimplifier } from 'meshoptimizer';
import { anyPerp, cross, dot, len, madd, norm, sub, type V3 } from '../../../core/build';

export interface Capsule { a: V3; b: V3; r0: number; r1: number; group: number; /** Axial distance at `a`, for UVs. */ d0: number }

export function noise3(x: number, y: number, z: number): number {
  // Cheap smooth 3D value field in roughly -1..1.
  return (Math.sin(x * 1.7 + Math.sin(y * 1.3 + z)) + Math.sin(y * 1.9 + Math.sin(z * 1.1 + x * 0.7)) + Math.sin(z * 2.3 + Math.sin(x * 1.5 - y))) / 2.2;
}

const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

export class Field {
  lo: V3; n: [number, number, number]; f: Float32Array;
  constructor(readonly caps: Capsule[], readonly h: number, readonly k: number, readonly disp: (x: number, y: number, z: number) => number, margin = 0.6) {
    const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
    for (const c of caps) for (let i = 0; i < 3; i++) {
      const r = Math.max(c.r0, c.r1) + margin;
      lo[i] = Math.min(lo[i], c.a[i] - r, c.b[i] - r); hi[i] = Math.max(hi[i], c.a[i] + r, c.b[i] + r);
    }
    this.lo = lo;
    this.n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1) as [number, number, number];
    const [nx, ny, nz] = this.n, N = nx * ny * nz;
    this.f = new Float32Array(N).fill(margin);
    const g = new Float32Array(N).fill(margin);
    const groups = [...new Set(caps.map((c) => c.group))];
    for (const gi of groups) {
      g.fill(margin);
      const mine = caps.filter((c) => c.group === gi);
      const G0 = [1e9, 1e9, 1e9], G1 = [-1, -1, -1];
      for (const c of mine) {
        const r = Math.max(c.r0, c.r1) + margin;
        const i0 = [0, 1, 2].map((i) => Math.max(0, Math.floor((Math.min(c.a[i], c.b[i]) - r - lo[i]) / h)));
        const i1 = [0, 1, 2].map((i, q) => Math.min(this.n[q] - 1, Math.ceil((Math.max(c.a[i], c.b[i]) + r - lo[i]) / h)));
        for (let i = 0; i < 3; i++) { G0[i] = Math.min(G0[i], i0[i]); G1[i] = Math.max(G1[i], i1[i]); }
        const ab = sub(c.b, c.a), il = 1 / Math.max(1e-6, dot(ab, ab));
        for (let z = i0[2]; z <= i1[2]; z++) for (let y = i0[1]; y <= i1[1]; y++) for (let x = i0[0]; x <= i1[0]; x++) {
          const px = lo[0] + x * h - c.a[0], py = lo[1] + y * h - c.a[1], pz = lo[2] + z * h - c.a[2];
          const t = Math.min(1, Math.max(0, (px * ab[0] + py * ab[1] + pz * ab[2]) * il));
          const d = Math.hypot(px - ab[0] * t, py - ab[1] * t, pz - ab[2] * t) - (c.r0 + (c.r1 - c.r0) * t);
          const o = x + nx * (y + ny * z);
          if (d < g[o]) g[o] = d;
        }
      }
      for (let z = G0[2]; z <= G1[2]; z++) for (let y = G0[1]; y <= G1[1]; y++) for (let x = G0[0]; x <= G1[0]; x++) {
        const o = x + nx * (y + ny * z);
        if (g[o] < margin) this.f[o] = smin(this.f[o], g[o], k);
      }
    }
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const o = x + nx * (y + ny * z);
      if (Math.abs(this.f[o]) < 0.4) this.f[o] -= disp(lo[0] + x * h, lo[1] + y * h, lo[2] + z * h);
    }
  }

  at(x: number, y: number, z: number): number {
    const [nx, ny, nz] = this.n;
    const fx = (x - this.lo[0]) / this.h, fy = (y - this.lo[1]) / this.h, fz = (z - this.lo[2]) / this.h;
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
    if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) return 0.6;
    const u = fx - i, v = fy - j, w = fz - k, o = i + nx * (j + ny * k), s = nx * ny, F = this.f;
    const l = (a: number, b: number) => a + (b - a) * u;
    const c0 = l(F[o], F[o + 1]) * (1 - v) + l(F[o + nx], F[o + nx + 1]) * v;
    const c1 = l(F[o + s], F[o + s + 1]) * (1 - v) + l(F[o + s + nx], F[o + s + nx + 1]) * v;
    return c0 + (c1 - c0) * w;
  }

  grad(p: V3, e = this.h): V3 {
    return norm([this.at(p[0] + e, p[1], p[2]) - this.at(p[0] - e, p[1], p[2]), this.at(p[0], p[1] + e, p[2]) - this.at(p[0], p[1] - e, p[2]), this.at(p[0], p[1], p[2] + e) - this.at(p[0], p[1], p[2] - e)]);
  }

  /** Ambient occlusion from the distance field. */
  ao(p: V3, n: V3): number {
    let o = 0;
    for (const d of [0.12, 0.25, 0.45]) o += Math.max(0, d - this.at(p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d)) / d;
    return Math.max(0, 1 - o / 2);
  }

  mesh(): { pos: Float32Array; idx: Uint32Array } {
    const [nx, ny, nz] = this.n, F = this.f, st = [1, nx, nx * ny];
    const cell = new Int32Array(F.length).fill(-1), P: number[] = [], I: number[] = [];
    const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const val = new Float32Array(8);
    for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const o = x + nx * (y + ny * z);
      let mask = 0;
      for (let c = 0; c < 8; c++) { val[c] = F[o + C[c][0] + C[c][1] * nx + C[c][2] * st[2]]; if (val[c] < 0) mask |= 1 << c; }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, cnt = 0;
      for (const [a, b] of E) if ((val[a] < 0) !== (val[b] < 0)) {
        const t = val[a] / (val[a] - val[b]);
        sx += C[a][0] + (C[b][0] - C[a][0]) * t; sy += C[a][1] + (C[b][1] - C[a][1]) * t; sz += C[a][2] + (C[b][2] - C[a][2]) * t; cnt++;
      }
      cell[o] = P.length / 3;
      P.push(this.lo[0] + (x + sx / cnt) * this.h, this.lo[1] + (y + sy / cnt) * this.h, this.lo[2] + (z + sz / cnt) * this.h);
      for (let ax = 0; ax < 3; ax++) {
        const other = val[1 << ax];
        if ((val[0] < 0) === (other < 0)) continue;
        const u = st[(ax + 1) % 3], v = st[(ax + 2) % 3];
        const q = [cell[o], cell[o - u], cell[o - u - v], cell[o - v]];
        if (q.some((i) => i < 0)) continue;
        if (val[0] < 0) I.push(q[0], q[1], q[2], q[0], q[2], q[3]); else I.push(q[0], q[2], q[1], q[0], q[3], q[2]);
      }
    }
    return { pos: Float32Array.from(P), idx: Uint32Array.from(I) };
  }

  /** Nearest capsule to a point. */
  nearest(p: V3, group = -1): { c: Capsule; t: number; d: number } {
    let best = this.caps[0], bt = 0, bd = 1e9;
    for (const c of this.caps) {
      if (group >= 0 && c.group !== group) continue;
      const ab = sub(c.b, c.a), ap = sub(p, c.a), t = Math.min(1, Math.max(0, dot(ap, ab) / Math.max(1e-6, dot(ab, ab))));
      const d = len(madd(ap, ab, -t)) - (c.r0 + (c.r1 - c.r0) * t);
      if (d < bd) { bd = d; best = c; bt = t; }
    }
    return { c: best, t: bt, d: bd };
  }
}

export async function ready() { await MeshoptSimplifier.ready; }
export function simplify(pos: Float32Array, idx: Uint32Array, tris: number): Uint32Array {
  return MeshoptSimplifier.simplify(idx, pos, 3, tris * 3, 0.05)[0];
}

/** Stable cylindrical frame per group for bark UVs. */
export function frames(caps: Capsule[]) {
  const out = new Map<number, { axis: V3; n: V3; b: V3; r: number }>();
  for (const c of caps) if (!out.has(c.group)) {
    const mine = caps.filter((q) => q.group === c.group), axis = norm(sub(mine[mine.length - 1].b, c.a));
    const n = anyPerp(axis);
    out.set(c.group, { axis, n, b: cross(axis, n), r: Math.max(...mine.map((q) => q.r0)) });
  }
  return out;
}
