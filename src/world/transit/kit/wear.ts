/**
 * Per-station floor fields derived from the built geometry and the walking layout: distance to whatever
 * stands on each floor, and foot traffic. No rendering dependencies.
 */
import type { Build } from './build';
import type { MeshArrays, MeshBuf } from './mesh';
import { rampY, type Ramp, type Rect } from '../walk';

/** Metres encoded by a full channel of the distance field. */
export const FIELD_REACH = 2.0;
const MAX_LEVELS = 6;

export interface FloorField {
  /** x0, z0, width, depth in station metres. */
  box: [number, number, number, number];
  levels: number[];
  /** Two bytes per texel for each level: distance to the nearest obstacle / FIELD_REACH, and foot traffic. */
  data: Uint8Array[];
  /** Average albedo of the floors, linear. */
  tint: [number, number, number];
  /** Average albedo of all lit surfaces, linear. */
  albedo: [number, number, number];
}

interface Extra { field: FloorField; attr: Float32Array }
const extras = new WeakMap<MeshArrays, Extra>();
/** Per-vertex (floor y, level index, 1, 0) and the field it refers to. */
export const wearOf = (m: MeshArrays) => extras.get(m);

const lin = (c: number) => Math.pow(c / 255, 2.2);

/** Chamfer distance transform, in metres. */
function distance(occ: Uint8Array, n: number, X: number, Z: number): Float32Array {
  const d = new Float32Array(n * n);
  for (let i = 0; i < d.length; i++) d[i] = occ[i] ? 0 : 1e6;
  const D = Math.hypot(X, Z);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i; let v = d[k];
    if (i > 0) v = Math.min(v, d[k - 1] + X);
    if (j > 0) { v = Math.min(v, d[k - n] + Z); if (i > 0) v = Math.min(v, d[k - n - 1] + D); if (i < n - 1) v = Math.min(v, d[k - n + 1] + D); }
    d[k] = v;
  }
  for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) {
    const k = j * n + i; let v = d[k];
    if (i < n - 1) v = Math.min(v, d[k + 1] + X);
    if (j < n - 1) { v = Math.min(v, d[k + n] + Z); if (i < n - 1) v = Math.min(v, d[k + n + 1] + D); if (i > 0) v = Math.min(v, d[k + n - 1] + D); }
    d[k] = v;
  }
  return d;
}

function blur(a: Float32Array, n: number, rx: number, rz: number) {
  const t = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass++) for (const [src, dst, s, o, r] of [[a, t, 1, n, rx], [t, a, n, 1, rz]] as const) {
    const w = 1 / (2 * r + 1);
    for (let j = 0; j < n; j++) {
      const b = j * o; let acc = 0;
      for (let i = -r; i <= r; i++) acc += src[b + Math.min(n - 1, Math.max(0, i)) * s];
      for (let i = 0; i < n; i++) {
        dst[b + i * s] = acc * w;
        acc += src[b + Math.min(n - 1, i + r + 1) * s] - src[b + Math.max(0, i - r) * s];
      }
    }
  }
}

export class WearMap {
  readonly field: FloorField;
  private constructor(private B: Build, field: FloorField, private n: number, private roofs: Float32Array[]) { this.field = field; }

  /** Share of overhead light that reaches a point past geometry hanging over its floor (escalators, soffits, benches). */
  sky(x: number, y: number, z: number) {
    const L = this.field.levels, b = this.field.box, n = this.n;
    let l = -1;
    for (let k = 0; k < L.length; k++) if (L[k] <= y + 0.2) l = k;
    if (l < 0) return 1;
    const i = Math.floor(((x - b[0]) / b[2]) * n), j = Math.floor(((z - b[1]) / b[3]) * n), R = this.roofs[l], s = Math.max(1, Math.round((0.5 / b[2]) * n));
    let v = 0;
    for (let q = 0; q < 5; q++) {
      const u = i + (q === 1 ? s : q === 2 ? -s : 0), w = j + (q === 3 ? s : q === 4 ? -s : 0);
      if (u < 0 || w < 0 || u >= n || w >= n) { v += 1; continue; }
      const h = R[w * n + u] - y;
      v += h > 0.12 ? 1 - Math.max(0.35, 1 - h / 3) : 1;
    }
    return v / 5;
  }

  static *make(B: Build, n: number): Generator<void, WearMap | null> {
    const flats = B.walk.flats.filter((q) => (q.r[2] - q.r[0]) * (q.r[3] - q.r[1]) > 1);
    if (!flats.length) return null;
    // Group flats into levels, keeping the largest.
    const area = new Map<number, number>();
    for (const q of flats) { const y = Math.round(q.y * 10) / 10; area.set(y, (area.get(y) ?? 0) + (q.r[2] - q.r[0]) * (q.r[3] - q.r[1])); }
    const levels: number[] = [];
    for (const [y, a] of [...area].sort((p, q) => q[1] - p[1])) if (a > 20 && levels.length < MAX_LEVELS && levels.every((l) => Math.abs(l - y) > 1.5)) levels.push(y);
    if (!levels.length) return null;
    levels.sort((a, b) => a - b);
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const q of flats) { x0 = Math.min(x0, q.r[0]); z0 = Math.min(z0, q.r[1]); x1 = Math.max(x1, q.r[2]); z1 = Math.max(z1, q.r[3]); }
    // Stretch the grid over the footprint, limiting anisotropy.
    let sx = x1 - x0 + 4, sz = z1 - z0 + 4; const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    sx = Math.max(sx, sz / 3); sz = Math.max(sz, sx / 3);
    x0 = cx - sx / 2; z0 = cz - sz / 2;
    const px = sx / n, pz = sz / n, pm = Math.min(px, pz);
    const I = (x: number) => Math.floor((x - x0) / px), J = (z: number) => Math.floor((z - z0) / pz);
    const levelAt = (y: number, tol: number) => levels.findIndex((l) => Math.abs(l - y) < tol);
    const occ = levels.map(() => new Uint8Array(n * n)), tr = levels.map(() => new Float32Array(n * n));
    const each = (r: Rect, fn: (k: number, x: number, z: number) => void) => {
      for (let j = Math.max(0, J(r[1])); j <= Math.min(n - 1, J(r[3])); j++) for (let i = Math.max(0, I(r[0])); i <= Math.min(n - 1, I(r[2])); i++) fn(j * n + i, x0 + (i + 0.5) * px, z0 + (j + 0.5) * pz);
    };

    const roofs = levels.map(() => new Float32Array(n * n).fill(-1e9));
    // Obstacles: upright faces crossing the band just above each floor.
    const tint = [0, 0, 0], all = [0, 0, 0]; let tw = 0, aw = 0;
    const LUT = Array.from({ length: 256 }, (_, i) => lin(i));
    const mark = (buf: MeshBuf) => {
      const P = buf.pos.data, N = buf.nrm.data, X = buf.idx.data, C = buf.col.data, S = buf.surf.data;
      for (let t = 0; t < buf.idx.n; t += 3) {
        const a = X[t] * 3, b = X[t + 1] * 3, c = X[t + 2] * 3, ny = N[a + 1];
        const ya = P[a + 1], yb = P[b + 1], yc = P[c + 1];
        {
          const o = X[t] * 4;
          if (S[o] !== 16 && S[o] !== 17 && S[o + 3] < 10) {
            const ux = P[b] - P[a], uy = yb - ya, uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = yc - ya, vz = P[c + 2] - P[a + 2];
            const w = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
            all[0] += LUT[C[o]] * w; all[1] += LUT[C[o + 1]] * w; all[2] += LUT[C[o + 2]] * w; aw += w;
          }
        }
        if (ny > 0.9) {
          if (levelAt(ya, 0.1) >= 0) {
            const w = Math.abs((P[b] - P[a]) * (P[c + 2] - P[a + 2]) - (P[c] - P[a]) * (P[b + 2] - P[a + 2]));
            const o = X[t] * 4; tint[0] += lin(C[o]) * w; tint[1] += lin(C[o + 1]) * w; tint[2] += lin(C[o + 2]) * w; tw += w;
          }
          continue;
        }
        if (ny < -0.5) {
          // Lowest downward face over each floor.
          for (let l = 0; l < levels.length; l++) {
            const y = levels[l];
            if (ya < y + 0.25 || ya > y + 2.7) continue;
            const ax = P[a], az = P[a + 2], bx = P[b] - ax, bz = P[b + 2] - az, qx = P[c] - ax, qz = P[c + 2] - az, det = bx * qz - bz * qx;
            if (Math.abs(det) < 1e-5) continue;
            const R = roofs[l];
            const i0 = Math.max(0, I(Math.min(ax, P[b], P[c]))), i1 = Math.min(n - 1, I(Math.max(ax, P[b], P[c])));
            const j0 = Math.max(0, J(Math.min(az, P[b + 2], P[c + 2]))), j1 = Math.min(n - 1, J(Math.max(az, P[b + 2], P[c + 2])));
            for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
              const ex = x0 + (i + 0.5) * px - ax, ez = z0 + (j + 0.5) * pz - az, u = (ex * qz - ez * qx) / det, v = (bx * ez - bz * ex) / det;
              if (u < 0 || v < 0 || u + v > 1) continue;
              const h = ya + (yb - ya) * u + (yc - ya) * v, k = j * n + i;
              if (R[k] < -1e8 || h < R[k]) R[k] = h;
            }
          }
          continue;
        }
        if (Math.abs(ny) > 0.5) continue;
        const lo = Math.min(ya, yb, yc), hi = Math.max(ya, yb, yc);
        for (let l = 0; l < levels.length; l++) {
          const y = levels[l];
          if (lo > y + 0.45 || hi < y + 0.08) continue;
          // Footprint of the triangle: its longest horizontal edge.
          let p = a, q = b, best = -1;
          for (let e = 0; e < 3; e++) {
            const u = e === 0 ? a : e === 1 ? b : c, v = e === 0 ? b : e === 1 ? c : a, d = Math.hypot(P[u] - P[v], P[u + 2] - P[v + 2]);
            if (d > best) { best = d; p = u; q = v; }
          }
          const steps = Math.ceil(best / (pm * 0.5)) + 1, o = occ[l];
          for (let s = 0; s <= steps; s++) {
            const f = s / steps, i = I(P[p] + (P[q] - P[p]) * f), j = J(P[p + 2] + (P[q + 2] - P[p + 2]) * f);
            if (i >= 0 && j >= 0 && i < n && j < n) o[j * n + i] = 1;
          }
        }
      }
    };
    for (const c of B.chunks.values()) { mark(c.o); yield; }

    // Foot traffic.
    const splat = (x: number, y: number, z: number, r: number, w: number) => {
      const l = levelAt(y, 0.8); if (l < 0) return;
      each([x - r, z - r, x + r, z + r], (k, u, v) => { const d = Math.hypot(u - x, v - z) / r; if (d < 1) tr[l][k] = Math.max(tr[l][k], w * (1 - d * d)); });
    };
    const line = (a: number[], b: number[], r: number, w: number) => {
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]), s = Math.max(1, Math.ceil(len / (r * 0.5)));
      for (let i = 0; i <= s; i++) { const f = i / s; splat(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, r, w); }
    };
    for (const g of B.groups) {
      for (const p of g.paths) if (!p.kind || p.kind === 'walk') for (let i = 0; i + 1 < p.pts.length; i++) line(p.pts[i], p.pts[i + 1], Math.max(1.1, p.width * 0.9), 0.85);
      for (const s of g.spots) splat(s.p[0], s.p[1], s.p[2], 1.0, 0.5);
    }
    for (const g of B.gates) {
      const [dx, dz] = g.axis === 'z' ? [3.5, 0] : [0, 3.5];
      line([g.x - dx, g.y, g.z - dz], [g.x + dx, g.y, g.z + dz], 0.9, 1);
    }
    for (const F of B.faces) for (const z of F.doors) line([F.psdX - F.side * 0.3, F.y, z], [F.psdX - F.side * 3, F.y, z], 1.0, 0.9);
    for (const m of B.walk.ramps) {
      const dir = Math.sign(m.p1 - m.p0) || 1, mid = m.axis === 'x' ? (m.r[1] + m.r[3]) / 2 : (m.r[0] + m.r[2]) / 2, w = (m.axis === 'x' ? m.r[3] - m.r[1] : m.r[2] - m.r[0]) / 2;
      const at = (p: number, y: number) => (m.axis === 'x' ? [p, y, mid] : [mid, y, p]);
      line(at(m.p0 - dir * (m.flat + 3), m.y0), at(m.p0, m.y0), Math.max(1, w), 1);
      line(at(m.p1, m.y1), at(m.p1 + dir * (m.flat + 3), m.y1), Math.max(1, w), 1);
    }
    yield;

    const data: Uint8Array[] = [];
    for (let l = 0; l < levels.length; l++) {
      const d = distance(occ[l], n, px, pz);
      blur(tr[l], n, Math.max(1, Math.round(0.4 / px)), Math.max(1, Math.round(0.4 / pz)));
      const out = new Uint8Array(n * n * 2);
      for (let k = 0; k < d.length; k++) {
        const m = d[k];
        out[k * 2] = Math.min(255, (m / FIELD_REACH) * 255);
        out[k * 2 + 1] = Math.min(255, tr[l][k] * Math.min(1, m / 0.6) * 255);
      }
      data.push(out); yield;
    }
    const avg: [number, number, number] = tw ? [tint[0] / tw, tint[1] / tw, tint[2] / tw] : [0.4, 0.4, 0.4];
    return new WearMap(B, { box: [x0, z0, sx, sz], levels, data, tint: avg, albedo: aw ? [all[0] / aw, all[1] / aw, all[2] / aw] : [0.4, 0.4, 0.4] }, n, roofs);
  }

  /** Records the floor beneath every vertex. */
  *attach(m: MeshArrays): Generator<void> {
    const n = m.pos.length / 3, attr = new Float32Array(n * 4), L = this.field.levels;
    for (let i = 0; i < n; i++) {
      if (i && i % 20000 === 0) yield;
      const nx = m.nrm[i * 3], nz = m.nrm[i * 3 + 2], y = m.pos[i * 3 + 1], x = m.pos[i * 3], z = m.pos[i * 3 + 2];
      let fy = this.below(x + nx * 0.3, y, z + nz * 0.3);
      if (fy === -Infinity) fy = this.below(x + nx, y, z + nz);
      if (fy === -Infinity || y - fy > 12) continue;
      let l = -1;
      for (let k = 0; k < L.length; k++) if (Math.abs(L[k] - fy) < 0.6) l = k;
      attr[i * 4] = fy; attr[i * 4 + 1] = l; attr[i * 4 + 2] = 1;
    }
    extras.set(m, { field: this.field, attr });
  }

  private grid?: Map<number, { r: Rect; y: number; holes?: Rect[]; ramp?: Ramp }[]>;
  private below(x: number, y: number, z: number) {
    if (!this.grid) {
      const g = (this.grid = new Map());
      const add = (r: Rect, e: number, v: { r: Rect; y: number; holes?: Rect[]; ramp?: Ramp }) => {
        for (let i = Math.floor((r[0] - e) / 6); i <= Math.floor((r[2] + e) / 6); i++) for (let j = Math.floor((r[1] - e) / 6); j <= Math.floor((r[3] + e) / 6); j++) {
          const k = i * 4096 + j; let l = g.get(k); if (!l) g.set(k, (l = [])); l.push(v);
        }
      };
      for (const q of this.B.walk.flats) add(q.r, 0, q);
      for (const q of this.B.walk.ramps) add(q.r, 0.5, { r: [q.r[0] - 0.5, q.r[1] - 0.5, q.r[2] + 0.5, q.r[3] + 0.5], y: 0, ramp: q });
    }
    let best = -Infinity;
    const list = this.grid.get(Math.floor(x / 6) * 4096 + Math.floor(z / 6));
    if (list) for (const q of list) {
      const r = q.r;
      if (x < r[0] || x > r[2] || z < r[1] || z > r[3]) continue;
      const h = q.ramp ? rampY(q.ramp, x, z) : q.y;
      if (h > y + 0.15 || h <= best) continue;
      if (q.holes?.some((o) => x > o[0] && x < o[2] && z > o[1] && z < o[3])) continue;
      best = h;
    }
    return best;
  }
}
