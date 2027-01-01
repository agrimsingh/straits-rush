import { hash } from '../kit/geom';
import type { MeshBuilder } from '../kit/mesh';
import { SURFACE_ID, type SurfaceName } from '../kit/surfaces';
import { ST, type Ring } from './clip';
import { F_DRIVE, F_FLAT, F_FRONT, F_ISLAND, F_PATH, F_SOFT, F_TRENCH, type Piece } from './pieces';
import { M, MATS } from './verge';

/** Surfaces appended by the materials work; absent ones fall back. */
export const optional = (name: string, fallback: SurfaceName | null = null): number => {
  const ids = SURFACE_ID as Record<string, number | undefined>;
  return ids[name] ?? (fallback ? SURFACE_ID[fallback] : -1);
};
export const SID = MATS.map((m) => SURFACE_ID[m]);
export const STRIPED = optional('kerbStriped');

/** Smooth value noise in [0, 1]. */
export function noise(x: number, z: number, seed = 0): number {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const H = (p: number, q: number) => hash(Math.imul(p, 73856093) ^ Math.imul(q, 19349663), seed);
  return (H(i, j) * (1 - a) + H(i + 1, j) * a) * (1 - b) + (H(i, j + 1) * (1 - a) + H(i + 1, j + 1) * a) * b;
}

const NRM = [0, 1, 0];

export class Emitter {
  private shared: number[][] = Array.from({ length: 1024 }, () => []);
  private used: number[] = [];
  private grp = -1;
  private mat = -1;
  constructor(readonly m: MeshBuilder, readonly detail: boolean) {}

  shade(p: Piece, r: Ring, i: number) {
    const m = this.m, x = r[i], z = r[i + 1], out = r[i + 6];
    const n1 = noise(x / 23, z / 23, 1), n2 = this.detail ? noise(x / 7, z / 7, 2) : 0.5;
    let t = 0.9 + 0.16 * n1 + 0.08 * (n2 - 0.5), warm = 0, ao = 1;
    if (p.road) {
      if (p.mat === M.asphalt || p.mat === M.asphaltWorn) {
        // only slow variation: pieces of different sizes would otherwise show their shared edges
        t = 0.97 + 0.08 * noise(x / 70, z / 70, 1);
        warm = (noise(x / 90, z / 90, 3) - 0.5) * 0.03;
      }
      if (p.f & F_DRIVE) t *= 0.85;
    } else if (p.f & F_SOFT) {
      if (p.mat === M.grass) {
        // watered turf: even and green, countering the dry patches of the shared lawn
        t = 0.95 + 0.12 * n1 + 0.06 * (n2 - 0.5);
        warm = -0.05 + (noise(x / 11, z / 11, 4) - 0.5) * 0.1;
      } else {
        t = 0.82 + 0.3 * n1 + 0.16 * (n2 - 0.5);
        warm = (noise(x / 11, z / 11, 4) - 0.45) * 0.22;
      }
      if (out < 0.05) ao = 0.86;
    } else if (p.f & F_TRENCH) {
      t = 0.3; ao = 0.35;
    } else {
      warm = 0.02;
      if (out < 0.05 && !(p.f & (F_PATH | F_ISLAND | F_FLAT))) ao = 0.9;
    }
    // tactile paving dulls underfoot
    if (p.mat === M.tactile) { m.r = t * 0.9; m.g = t * 0.95; m.b = t * 1.8; m.ao = ao; return; }
    if (p.f & F_FRONT && out > 3) ao *= 0.97;
    m.r = t * (1 + warm); m.g = t; m.b = t * (1 - warm); m.ao = ao;
  }

  /** Emit a convex ring facing up. ys overrides heights. */
  ring(p: Piece, r: Ring, ys: number[] | null, mat = p.mat) {
    const m = this.m, n = r.length / ST;
    let nx = 0, ny = 0, nz = 0;
    const Y = (k: number) => (ys ? ys[k] : r[k * ST + 2]);
    for (let k = 0; k < n; k++) {
      const a = k * ST, b = ((k + 1) % n) * ST, ya = Y(k), yb = Y((k + 1) % n);
      nx += (ya - yb) * (r[a + 1] + r[b + 1]); ny += (r[a + 1] - r[b + 1]) * (r[a] + r[b]); nz += (r[a] - r[b]) * (ya + yb);
    }
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-6) return;
    nx /= l; ny /= l; nz /= l;
    const N = p.road ? this.slope : null, shared = p.road && (mat === M.asphalt || mat === M.asphaltWorn);
    if (p.road && ny > 0.9995) { nx = 0; ny = 1; nz = 0; }
    if (p.grp !== this.grp || mat !== this.mat) { for (const k of this.used) this.shared[k].length = 0; this.used.length = 0; this.grp = p.grp; this.mat = mat; }
    m.sid = SID[mat];
    const ids = this.ids; ids.length = n;
    for (let k = 0; k < n; k++) {
      const i = k * ST, x = r[i], z = r[i + 1], y = Y(k);
      const key = ((Math.round(x * 64) * 31) ^ Math.round(z * 64)) & 1023, q = this.shared[key];
      let found = -1;
      for (let j = 0; j < q.length; j += 4) if (Math.abs(q[j] - x) < 1e-4 && Math.abs(q[j + 1] - z) < 1e-4 && Math.abs(q[j + 2] - y) < 1e-4) { found = q[j + 3]; break; }
      if (found >= 0) { ids[k] = found; continue; }
      this.shade(p, r, i);
      // one frame for all asphalt, roughly along the Marina Bay grid, keeps wear continuous across pieces
      const u = shared ? x * 0.8 - z * 0.6 : r[i + 3], v = shared ? x * 0.6 + z * 0.8 : r[i + 4];
      if (N) { N(x, z, y, NRM); ids[k] = m.v(x, y, z, NRM[0], NRM[1], NRM[2], u, v); }
      else ids[k] = m.v(x, y, z, nx, ny, nz, u, v);
      if (!q.length) this.used.push(key);
      q.push(x, z, y, ids[k]);
    }
    for (let k = 1; k + 1 < n; k++) m.tri(ids[0], ids[k + 1], ids[k]);
  }
  private ids: number[] = [];
  /** Shared normal field for carriageways, so adjacent pieces shade alike. */
  slope: ((x: number, z: number, y: number, o: number[]) => void) | null = null;

  /** when set, quad() swaps u and v */
  swap = false;

  /** Quad facing along the given normal. Points as [x, y, z]. */
  quad(a: number[], b: number[], c: number[], d: number[], nx: number, ny: number, nz: number, u0: number, u1: number, v0: number, v1: number, ao0 = 1, ao1 = 1) {
    const m = this.m;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const s = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz;
    m.ao = ao0;
    const w = this.swap;
    const i = m.v(a[0], a[1], a[2], nx, ny, nz, w ? v0 : u0, w ? u0 : v0);
    m.v(b[0], b[1], b[2], nx, ny, nz, w ? v0 : u1, w ? u1 : v0);
    m.ao = ao1;
    m.v(c[0], c[1], c[2], nx, ny, nz, w ? v1 : u1, w ? u1 : v1);
    m.v(d[0], d[1], d[2], nx, ny, nz, w ? v1 : u0, w ? u0 : v1);
    if (s >= 0) { m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3); } else { m.tri(i, i + 2, i + 1); m.tri(i, i + 3, i + 2); }
  }
}
