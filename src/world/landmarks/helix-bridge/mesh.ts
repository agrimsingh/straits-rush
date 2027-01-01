import type { MeshBuilder, Surf, Vec3 } from '../_kit/kit';

/** Fast tube emitter. UVs: u along the length, v around. */
export class Mesher {
  constructor(readonly b: MeshBuilder) {}

  /** Strip grid. rows[i][j]; the front face follows cross(row dir, col dir). */
  sheet(s: Surf, rows: readonly (readonly Vec3[])[], uv: (i: number, j: number) => readonly [number, number], flip = false, smooth = true) {
    const b = this.b, I = rows.length, J = rows[0].length;
    b.begin(s);
    const nrm = (a: Vec3, c: Vec3, d: Vec3) => {
      const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      const k = flip ? -1 : 1;
      return [k * (uy * vz - uz * vy), k * (uz * vx - ux * vz), k * (ux * vy - uy * vx)];
    };
    const V = (i: number, j: number, n: number[]) => { const p = rows[i][j], t = uv(i, j); return b.vert(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1]); };
    if (smooth) {
      let base = -1;
      for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) {
        const a = rows[Math.max(0, i - 1)][j], c = rows[Math.min(I - 1, i + 1)][j], l = rows[i][Math.max(0, j - 1)], r = rows[i][Math.min(J - 1, j + 1)];
        const m = nrm(a, c, [a[0] + r[0] - l[0], a[1] + r[1] - l[1], a[2] + r[2] - l[2]]);
        const id = V(i, j, m);
        if (base < 0) base = id;
      }
      for (let i = 0; i < I - 1; i++) for (let j = 0; j < J - 1; j++) {
        const a = base + i * J + j;
        this.quad(a, a + J, a + J + 1, a + 1, flip);
      }
    } else {
      for (let i = 0; i < I - 1; i++) for (let j = 0; j < J - 1; j++) {
        const n = nrm(rows[i][j], rows[i + 1][j], rows[i][j + 1]);
        this.quad(V(i, j, n), V(i + 1, j, n), V(i + 1, j + 1, n), V(i, j + 1, n), flip);
      }
    }
  }

  quad(a: number, b: number, c: number, d: number, flip = false) {
    if (flip) { this.b.tri(a, d, c); this.b.tri(a, c, b); } else { this.b.tri(a, b, c); this.b.tri(a, c, d); }
  }

  /** Round tube through pts. `rad` and `u0` may be per point. */
  tube(s: Surf, pts: readonly Vec3[], rad: number | ((i: number) => number), sides: number, u0: number | readonly number[] = 0) {
    const b = this.b, n = pts.length;
    if (n < 2) return;
    b.begin(s);
    let ux = 0, uy = 1, uz = 0, first = -1, len = typeof u0 === 'number' ? u0 : 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i], A = pts[i ? i - 1 : 0], C = pts[i < n - 1 ? i + 1 : n - 1];
      if (typeof u0 !== 'number') len = u0[i];
      else if (i) len += Math.hypot(p[0] - A[0], p[1] - A[1], p[2] - A[2]);
      let tx = C[0] - A[0], ty = C[1] - A[1], tz = C[2] - A[2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      if (i === 0 && Math.abs(ty) > 0.9) { ux = 1; uy = 0; }
      // right = t x up, up = right x t
      let rx = ty * uz - tz * uy, ry = tz * ux - tx * uz, rz = tx * uy - ty * ux;
      const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
      ux = ry * tz - rz * ty; uy = rz * tx - rx * tz; uz = rx * ty - ry * tx;
      const r = typeof rad === 'number' ? rad : rad(i);
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * 6.283185 + 0.4, c = Math.cos(a), q = Math.sin(a);
        const nx = rx * c + ux * q, ny = ry * c + uy * q, nz = rz * c + uz * q;
        const id = b.vert(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz, len, a * r);
        if (first < 0) first = id;
      }
      if (i) {
        const o = first + (i - 1) * sides, m = o + sides;
        for (let k = 0; k < sides; k++) {
          const k2 = (k + 1) % sides;
          // Wound so the front faces look outward with the normals.
          this.quad(o + k, m + k, m + k2, o + k2);
        }
      }
    }
  }

  rod(s: Surf, a: Vec3, c: Vec3, r: number, sides: number) { this.tube(s, [a, c], r, sides); }

  /** Flat disc at `c` facing `n`. */
  disc(s: Surf, c: Vec3, n: Vec3, r: number, sides: number) {
    const b = this.b.begin(s);
    const l = Math.hypot(n[0], n[1], n[2]) || 1, nx = n[0] / l, ny = n[1] / l, nz = n[2] / l;
    let [ux, uy, uz] = Math.abs(ny) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let rx = uy * nz - uz * ny, ry = uz * nx - ux * nz, rz = ux * ny - uy * nx;
    const rl = Math.hypot(rx, ry, rz); rx /= rl; ry /= rl; rz /= rl;
    ux = ny * rz - nz * ry; uy = nz * rx - nx * rz; uz = nx * ry - ny * rx;
    const o = b.vert(c[0], c[1], c[2], nx, ny, nz, 0, 0);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * 6.283185, p = Math.cos(a) * r, q = Math.sin(a) * r;
      b.vert(c[0] + rx * p + ux * q, c[1] + ry * p + uy * q, c[2] + rz * p + uz * q, nx, ny, nz, p, q);
    }
    for (let k = 0; k < sides; k++) b.tri(o, o + 1 + k, o + 1 + ((k + 1) % sides));
  }

  /** Spotlight can from `a` to `c` with a lens at `c`. */
  can(body: Surf, lens: Surf, a: Vec3, c: Vec3, r: number, sides: number) {
    const d: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    this.rod(body, a, c, r, sides);
    this.disc(lens, c, d, r * 0.85, sides);
    this.disc(body, a, [-d[0], -d[1], -d[2]], r, sides);
  }

  /** Octahedral bead. */
  bead(s: Surf, p: Vec3, r: number) {
    const b = this.b.begin(s);
    const D = [[1, 0, 0], [0, 0, -1], [-1, 0, 0], [0, 0, 1], [0, 1, 0], [0, -1, 0]];
    const v = D.map((d) => b.vert(p[0] + d[0] * r, p[1] + d[1] * r, p[2] + d[2] * r, d[0], d[1], d[2], 0, 0));
    for (let k = 0; k < 4; k++) { b.tri(v[k], v[(k + 1) % 4], v[4]); b.tri(v[(k + 1) % 4], v[k], v[5]); }
  }

  /** Flat quad facing roughly along `n`, whatever the winding. */
  face(s: Surf, a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3, uv?: readonly [number, number, number, number]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const k = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    if (k >= 0) this.b.quad(s, a, b, c, d, uv);
    else this.b.quad(s, b, a, d, c, uv && [uv[2], uv[1], uv[0], uv[3]]);
  }
}
