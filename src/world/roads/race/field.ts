import { Grid, rectsOverlap } from '../kit/geom';
import type { MeshData } from '../kit/mesh';
import type { Flat2, Rect } from '../kit/types';
import { R_LEFT, R_LX, R_LZ, R_RIGHT, R_SLOPE, R_X, R_Y, R_Z, ROW, type RaceRibbon } from './spec';

/** Plan quad between two rows. Corners run left-near, right-near, right-far, left-far. */
export interface Cell {
  id: number;
  ribbon: number;
  i: number;
  /** x, y, z per corner */
  c: Float64Array;
  /** inward half-planes nx, nz, offset */
  e: Float64Array;
  b: Rect;
  y0: number; y1: number;
  /** bit k set when edge k is on the outline of its ribbon */
  rim: number;
}

export interface Band {
  below: number; above: number;
  /** Keep what lies inside, pressed this far below the surface, instead of removing it. */
  sink?: number;
  /** Rewrite the surface code of pressed vertices. */
  code?: (c: number) => number;
}

const corner = (r: number[], o: number, d: number, out: Float64Array, k: number) => {
  out[k * 3] = r[o + R_X] + r[o + R_LX] * d; out[k * 3 + 1] = r[o + R_Y] + r[o + R_SLOPE] * d; out[k * 3 + 2] = r[o + R_Z] + r[o + R_LZ] * d;
};

function bary(c: Float64Array, i: number, j: number, k: number, x: number, z: number): number | null {
  const ax = c[i * 3], az = c[i * 3 + 2], bx = c[j * 3] - ax, bz = c[j * 3 + 2] - az, cx = c[k * 3] - ax, cz = c[k * 3 + 2] - az;
  const det = bx * cz - cx * bz;
  if (Math.abs(det) < 1e-9) return null;
  const u = ((x - ax) * cz - cx * (z - az)) / det, v = (bx * (z - az) - (x - ax) * bz) / det;
  return u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6 ? null : c[i * 3 + 1] * (1 - u - v) + c[j * 3 + 1] * u + c[k * 3 + 1] * v;
}

/** Height of a cell's top at (x, z), extrapolated from its first triangle when outside. */
function planeY(c: Float64Array, x: number, z: number) {
  const h = bary(c, 0, 1, 2, x, z) ?? bary(c, 0, 2, 3, x, z);
  if (h !== null) return h;
  const ax = c[0], az = c[2], bx = c[3] - ax, bz = c[5] - az, cx = c[6] - ax, cz = c[8] - az, det = bx * cz - cx * bz;
  if (Math.abs(det) < 1e-6) return c[1];
  const u = ((x - ax) * cz - cx * (z - az)) / det, v = (bx * (z - az) - (x - ax) * bz) / det;
  return c[1] + (c[4] - c[1]) * u + (c[7] - c[1]) * v;
}

const inside = (q: Cell, x: number, z: number, tol = 0) => {
  for (let k = 0; k < 12; k += 3) if (q.e[k] * x + q.e[k + 1] * z + q.e[k + 2] < -tol) return false;
  return true;
};

/** Fragment vertex: x, y, z and barycentric weights of the source triangle's second and third corners. */
type Frag = number[];
const FS = 5, ES = 6;

function split(f: Frag, nx: number, nz: number, off: number, inn: Frag, out: Frag) {
  const n = f.length;
  for (let i = 0; i < n; i += FS) {
    const j = (i + FS) % n, di = nx * f[i] + nz * f[i + 2] + off, dj = nx * f[j] + nz * f[j + 2] + off;
    const dst = di >= 0 ? inn : out;
    for (let k = 0; k < FS; k++) dst.push(f[i + k]);
    if ((di >= 0) !== (dj >= 0)) {
      const t = di / (di - dj);
      for (let k = 0; k < FS; k++) { const v = f[i + k] + (f[j + k] - f[i + k]) * t; inn.push(v); out.push(v); }
    }
  }
}

function area2(f: Frag) {
  let a = 0;
  for (let i = 0, n = f.length; i < n; i += FS) { const j = (i + FS) % n; a += f[i] * f[j + 2] - f[j] * f[i + 2]; }
  return Math.abs(a) / 2;
}

/** Footprint of all race ribbons. */
export class RaceField {
  readonly cells: Cell[] = [];
  private grid = new Grid<Cell>(16);

  constructor(readonly ribbons: readonly RaceRibbon[]) {
    ribbons.forEach(({ rows, closed }, ri) => {
      for (let i = 0; (i + 2) * ROW <= rows.length; i++) {
        const a = i * ROW, b = a + ROW, c = new Float64Array(12);
        corner(rows, a, rows[a + R_LEFT], c, 0); corner(rows, a, -rows[a + R_RIGHT], c, 1);
        corner(rows, b, -rows[b + R_RIGHT], c, 2); corner(rows, b, rows[b + R_LEFT], c, 3);
        const mx = (c[0] + c[3] + c[6] + c[9]) / 4, mz = (c[2] + c[5] + c[8] + c[11]) / 4, e = new Float64Array(12);
        for (let k = 0; k < 4; k++) {
          const p = k * 3, q = ((k + 1) % 4) * 3, dx = c[q] - c[p], dz = c[q + 2] - c[p + 2], L = Math.hypot(dx, dz);
          if (L < 1e-6) { e[p + 2] = 1; continue; }
          let nx = -dz / L, nz = dx / L;
          if (nx * (mx - c[p]) + nz * (mz - c[p + 2]) < 0) { nx = -nx; nz = -nz; }
          e[p] = nx; e[p + 1] = nz; e[p + 2] = -(nx * c[p] + nz * c[p + 2]);
        }
        const xs = [c[0], c[3], c[6], c[9]], ys = [c[1], c[4], c[7], c[10]], zs = [c[2], c[5], c[8], c[11]];
        const cell: Cell = { id: this.cells.length, ribbon: ri, i, c, e, b: { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }, y0: Math.min(...ys), y1: Math.max(...ys),
          rim: 0b1010 | (closed ? 0 : (i === 0 ? 1 : 0) | ((i + 3) * ROW > rows.length ? 4 : 0)) };
        this.cells.push(cell);
        this.grid.insert(cell.b, cell);
      }
    });
  }

  touches(r: Rect, pad = 0) { return this.cells.some((q) => rectsOverlap(q.b, r, pad)); }

  outlines(r: Rect, y: number, dy = 2.5): Flat2[] {
    return this.cells.filter((q) => rectsOverlap(q.b, r) && y >= q.y0 - dy && y <= q.y1 + dy).map(({ c }) => [c[0], c[2], c[3], c[5], c[6], c[8], c[9], c[11]]);
  }

  /** Top of the race surface over (x, z) within `dy` of y, ignoring cells of `skip` near its own row. */
  heightAt(x: number, z: number, y: number, dy = 2.5, skip?: (q: Cell) => boolean): number | null {
    let best: number | null = null;
    for (const q of this.grid.cell(x, z)) {
      if (x < q.b.minX || x > q.b.maxX || z < q.b.minZ || z > q.b.maxZ || y < q.y0 - dy || y > q.y1 + dy || skip?.(q) || !inside(q, x, z)) continue;
      const h = planeY(q.c, x, z);
      if (best === null || h > best) best = h;
    }
    return best;
  }

  /** Remove the parts of a mesh that lie over the race surface within `band`. */
  cut(m: MeshData, band: Band): MeshData {
    const P = m.position, I = m.index, keep: number[] = [];
    const extra: number[] = []; // per new vertex: a, b, c, u, v, y (NaN = unchanged)
    const nv = P.length / 3;
    let changed = false;
    const faces: number[] = []; // per rim face: first of four new vertices, inward normal x, z
    const seen = new Int32Array(this.cells.length).fill(-1);
    const cand: Cell[] = [];
    const G = this.grid.size;
    const press = (q: Cell, f: Frag, a: number, b: number, c: number) => {
      const base = nv + extra.length / ES, n = f.length / FS, low: number[] = [];
      for (let i = 0; i < f.length; i += FS) {
        const y = Math.min(f[i + 1], planeY(q.c, f[i], f[i + 2]) - band.sink!);
        low.push(y); extra.push(a, b, c, f[i + 3], f[i + 4], y);
      }
      for (let i = 1; i + 1 < n; i++) keep.push(base, base + i, base + i + 1);
      // Close the step along the outer edge of the pressed area.
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, I0 = i * FS, J0 = j * FS;
        if (f[I0 + 1] - low[i] < 0.02 && f[J0 + 1] - low[j] < 0.02) continue;
        for (let k = 0; k < 12; k += 3) {
          if (!(q.rim & (1 << (k / 3)))) continue;
          const ex = q.e[k], ez = q.e[k + 1], eo = q.e[k + 2];
          if (Math.abs(ex * f[I0] + ez * f[I0 + 2] + eo) > 1e-3 || Math.abs(ex * f[J0] + ez * f[J0 + 2] + eo) > 1e-3) continue;
          const mx = (f[I0] + f[J0]) / 2 - ex * 0.05, mz = (f[I0 + 2] + f[J0 + 2]) / 2 - ez * 0.05;
          if (this.heightAt(mx, mz, planeY(q.c, mx, mz), 1) !== null) break;
          const w = nv + extra.length / ES;
          extra.push(a, b, c, f[I0 + 3], f[I0 + 4], f[I0 + 1], a, b, c, f[J0 + 3], f[J0 + 4], f[J0 + 1], a, b, c, f[I0 + 3], f[I0 + 4], low[i], a, b, c, f[J0 + 3], f[J0 + 4], low[j]);
          faces.push(w, ex, ez);
          keep.push(w + 2, w + 3, w + 1, w + 2, w + 1, w, w + 2, w + 1, w + 3, w + 2, w, w + 1);
          break;
        }
      }
    };

    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2], A = a * 3, B = b * 3, C = c * 3;
      const x0 = Math.min(P[A], P[B], P[C]), x1 = Math.max(P[A], P[B], P[C]), z0 = Math.min(P[A + 2], P[B + 2], P[C + 2]), z1 = Math.max(P[A + 2], P[B + 2], P[C + 2]);
      const y0 = Math.min(P[A + 1], P[B + 1], P[C + 1]), y1 = Math.max(P[A + 1], P[B + 1], P[C + 1]);
      cand.length = 0;
      for (let gx = Math.floor(x0 / G); gx <= Math.floor(x1 / G); gx++) for (let gz = Math.floor(z0 / G); gz <= Math.floor(z1 / G); gz++) {
        for (const q of this.grid.cell((gx + 0.5) * G, (gz + 0.5) * G)) {
          if (seen[q.id] === t) continue;
          seen[q.id] = t;
          if (q.b.maxX < x0 || q.b.minX > x1 || q.b.maxZ < z0 || q.b.minZ > z1 || y1 < q.y0 - band.below || y0 > q.y1 + band.above) continue;
          cand.push(q);
        }
      }
      if (!cand.length) { keep.push(a, b, c); continue; }

      const ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[C] - P[A], vy = P[C + 1] - P[A + 1], vz = P[C + 2] - P[A + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz);
      const inBand = (q: Cell, x: number, y: number, z: number) => { const d = y - planeY(q.c, x, z); return d >= -band.below && d <= band.above; };

      if (Math.abs(ny) < 0.2 * nl || Math.abs(ny) < 1e-7) {
        // Upright faces cannot be clipped in plan: drop those standing inside.
        const mx = (P[A] + P[B] + P[C]) / 3, my = (y0 + y1) / 2, mz = (P[A + 2] + P[B + 2] + P[C + 2]) / 3;
        const q = cand.find((q) => inside(q, mx, mz) && inBand(q, mx, my, mz));
        if (!q) { keep.push(a, b, c); continue; }
        changed = true;
        if (band.sink !== undefined) {
          const base = nv + extra.length / ES;
          [[A, 0, 0], [B, 1, 0], [C, 0, 1]].forEach(([o, u, v]) => extra.push(a, b, c, u, v, Math.min(P[o + 1], planeY(q.c, P[o], P[o + 2]) - band.sink!)));
          keep.push(base, base + 1, base + 2);
        }
        continue;
      }

      let frags: Frag[] = [[P[A], P[A + 1], P[A + 2], 0, 0, P[B], P[B + 1], P[B + 2], 1, 0, P[C], P[C + 1], P[C + 2], 0, 1]];
      let hit = false;
      for (const q of cand) {
        const next: Frag[] = [];
        for (const f of frags) {
          let sep = false;
          for (let k = 0; k < 12 && !sep; k += 3) {
            sep = true;
            for (let i = 0; i < f.length; i += FS) if (q.e[k] * f[i] + q.e[k + 1] * f[i + 2] + q.e[k + 2] > 1e-5) { sep = false; break; }
          }
          if (sep) { next.push(f); continue; }
          let cur = f;
          const outs: Frag[] = [];
          for (let k = 0; k < 12 && cur.length >= 3 * FS; k += 3) {
            const inn: Frag = [], out: Frag = [];
            split(cur, q.e[k], q.e[k + 1], q.e[k + 2], inn, out);
            if (out.length >= 3 * FS && area2(out) > 1e-6) outs.push(out);
            cur = inn;
          }
          if (cur.length < 3 * FS || area2(cur) < 1e-6) { next.push(f); continue; }
          let mx = 0, my = 0, mz = 0;
          const cnt = cur.length / FS;
          for (let i = 0; i < cur.length; i += FS) { mx += cur[i] / cnt; my += cur[i + 1] / cnt; mz += cur[i + 2] / cnt; }
          let any = inBand(q, mx, my, mz);
          for (let i = 0; i < cur.length && !any; i += FS) any = inBand(q, cur[i], cur[i + 1], cur[i + 2]);
          if (!any) { next.push(f); continue; }
          hit = true;
          next.push(...outs);
          if (band.sink !== undefined) press(q, cur, a, b, c);
        }
        frags = next;
        if (!frags.length) break;
      }
      if (!hit) { keep.push(a, b, c); continue; }
      changed = true;
      for (const f of frags) {
        const base = nv + extra.length / ES;
        for (let i = 0; i < f.length; i += FS) extra.push(a, b, c, f[i + 3], f[i + 4], NaN);
        for (let i = 1; i + 1 < f.length / FS; i++) keep.push(base, base + i, base + i + 1);
      }
    }
    if (!changed) return m;

    const ne = extra.length / ES;
    const grow = (src: Float32Array, n: number, flat = -1) => {
      const o = new Float32Array((nv + ne) * n);
      o.set(src);
      for (let i = 0; i < ne; i++) {
        const e = i * ES, a = extra[e] * n, b = extra[e + 1] * n, c = extra[e + 2] * n, u = extra[e + 3], v = extra[e + 4];
        for (let k = 0; k < n; k++) o[(nv + i) * n + k] = k === flat ? src[a + k] : src[a + k] * (1 - u - v) + src[b + k] * u + src[c + k] * v;
      }
      return o;
    };
    const position = grow(P, 3), surf = grow(m.surf, 2, 0);
    if (band.sink !== undefined) for (let i = 0; i < ne; i++) {
      const y = extra[i * ES + 5];
      if (Number.isNaN(y)) continue;
      position[(nv + i) * 3 + 1] = y;
      if (band.code) surf[(nv + i) * 2] = band.code(surf[(nv + i) * 2]);
    }
    const normal = grow(m.normal, 3), uv = grow(m.uv, 2);
    // Rim faces get their own mapping, or the texture of the surface above would smear down them.
    for (let k = 0; k < faces.length; k += 3) {
      const w = faces[k], nx = faces[k + 1], nz = faces[k + 2];
      for (let v = w; v < w + 4; v++) {
        normal[v * 3] = nx * 0.8; normal[v * 3 + 1] = 0.6; normal[v * 3 + 2] = nz * 0.8;
        uv[v * 2] = position[v * 3 + 2] * nx - position[v * 3] * nz; uv[v * 2 + 1] = position[v * 3 + 1];
      }
    }
    return { position, normal, uv, color: grow(m.color, 4), surf, index: new Uint32Array(keep) };
  }
}
