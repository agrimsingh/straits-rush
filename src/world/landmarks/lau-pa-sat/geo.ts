// Lean geometry writer over MeshBuilder. Everything is emitted double-sided, so winding is free;
// the normal only needs to agree with the winding, which these helpers guarantee.
import type { MeshBuilder, Surface, Vec2 } from '../_kit/kit';
import type { UV } from './atlas';

export type P3 = readonly [number, number, number];

export class Geo {
  ao = 1; light = 1; par = 0;
  /** Multiplier on albedo for the pieces that follow; `set` leaves it alone. */
  tint = 1;
  /** Optional multiplier on light from landmark-local position. */
  field: ((x: number, y: number, z: number) => number) | null = null;
  private ox = 0; private oy = 0; private oz = 0; private c = 1; private s = 0;
  private stack: number[][] = [];
  private cur: Surface | null = null;
  constructor(readonly b: MeshBuilder) {}
  /** Must wrap all emission. */
  run(fn: () => void) {
    this.b.shade({ tint: () => this.tint, ao: () => this.ao, glow: (x, y, z) => (this.field ? this.light * this.field(x, y, z) : this.light), phase: () => this.par }, fn);
  }
  get lod() { return this.b.lod; }
  set(light = 1, ao = 1, par = 0) { this.light = light; this.ao = ao; this.par = par; return this; }

  /** Push a child frame at (x, y, z) rotated by rot (same sense as three.js rotation.y). */
  push(x: number, y: number, z: number, rot = 0) {
    this.stack.push([this.ox, this.oy, this.oz, this.c, this.s]);
    const wx = this.ox + x * this.c + z * this.s, wz = this.oz - x * this.s + z * this.c;
    const c = Math.cos(rot), s = Math.sin(rot), c0 = this.c, s0 = this.s;
    this.ox = wx; this.oz = wz; this.oy += y;
    this.c = c0 * c - s0 * s; this.s = s0 * c + c0 * s;
    return this;
  }
  pop() { [this.ox, this.oy, this.oz, this.c, this.s] = this.stack.pop()!; return this; }
  at(x: number, z: number, rot: number, fn: () => void, y = 0) { this.push(x, y, z, rot); fn(); this.pop(); }
  wy(y: number) { return this.oy + y; }
  wx(x: number, z: number) { return this.ox + x * this.c + z * this.s; }
  wz(x: number, z: number) { return this.oz - x * this.s + z * this.c; }

  use(m: Surface) { if (m !== this.cur) { this.b.begin(m); this.cur = m; } }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number) {
    const c = this.c, s = this.s;
    return this.b.vert(this.ox + x * c + z * s, this.oy + y, this.oz - x * s + z * c, nx * c + nz * s, ny, -nx * s + nz * c, u, w);
  }
  tri(a: number, b: number, c: number) { this.b.tri(a, b, c); }
  q(a: number, b: number, c: number, d: number) { this.b.tri(a, b, c); this.b.tri(a, c, d); }

  /** Convex polygon. uvf maps a point to texture coords; default is a planar metric projection. */
  poly(m: Surface, pts: readonly P3[], uvf?: (p: P3) => Vec2) {
    let nx = 0, ny = 0, nz = 0;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]);
    }
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    this.use(m);
    let f = uvf;
    if (!f) {
      if (Math.abs(ny) > 0.97) f = (p) => [p[0], p[2]];
      else { const h = Math.hypot(nx, nz), tx = nz / h, tz = -nx / h, k = 1 / h; f = (p) => [p[0] * tx + p[2] * tz, p[1] * k]; }
    }
    let first = -1, prev = -1;
    for (let i = 0; i < n; i++) {
      const p = pts[i], t = f(p), id = this.v(p[0], p[1], p[2], nx, ny, nz, t[0], t[1]);
      if (i === 0) first = id; else if (i > 1) this.b.tri(first, prev, id);
      prev = id;
    }
  }
  /** Outward-facing polygon: flips so its normal agrees with hint. */
  opoly(m: Surface, pts: readonly P3[], hint: P3, uvf?: (p: P3) => Vec2) {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]);
    }
    this.poly(m, nx * hint[0] + ny * hint[1] + nz * hint[2] < 0 ? pts.slice().reverse() : pts, uvf);
  }
  /** Textured quad: bottom-left, bottom-right, top-right, top-left as seen by the viewer. */
  card(m: Surface, a: P3, b: P3, c: P3, d: P3, r: UV) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.use(m);
    this.q(this.v(a[0], a[1], a[2], nx, ny, nz, r[0], r[1]), this.v(b[0], b[1], b[2], nx, ny, nz, r[2], r[1]),
      this.v(c[0], c[1], c[2], nx, ny, nz, r[2], r[3]), this.v(d[0], d[1], d[2], nx, ny, nz, r[0], r[3]));
  }
  /** Vertical rectangle in the z plane. */
  rectZ(m: Surface, x0: number, x1: number, y0: number, y1: number, z: number, r?: UV) {
    this.card(m, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], r ?? [x0, y0, x1, y1]);
  }
  rectX(m: Surface, z0: number, z1: number, y0: number, y1: number, x: number, r?: UV) {
    this.card(m, [x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], r ?? [-z1, y0, -z0, y1]);
  }
  rectY(m: Surface, x0: number, x1: number, z0: number, z1: number, y: number, r?: UV) {
    this.card(m, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], r ?? [x0, -z1, x1, -z0]);
  }
  /** Box from corners. `skip` lists faces to omit: x X (min/max), y Y, z Z. Default omits the bottom. */
  box(m: Surface, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'y') {
    if (!skip.includes('Z')) this.rectZ(m, x0, x1, y0, y1, z1);
    if (!skip.includes('z')) this.card(m, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [-x1, y0, -x0, y1]);
    if (!skip.includes('X')) this.rectX(m, z0, z1, y0, y1, x1);
    if (!skip.includes('x')) this.rectX(m, z1, z0, y0, y1, x0);
    if (!skip.includes('Y')) this.rectY(m, x0, x1, z0, z1, y1);
    if (!skip.includes('y')) this.card(m, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, z0, x1, z1]);
  }
  /** Centred box standing at y0. */
  blk(m: Surface, x: number, y0: number, z: number, w: number, h: number, d: number, skip = 'y') {
    this.box(m, x - w / 2, y0, z - d / 2, x + w / 2, y0 + h, z + d / 2, skip);
  }
  /** Box whose faces shade as if their edges were rounded, at no extra cost. */
  soft(m: Surface, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'y', k = 0.3) {
    this.use(m);
    const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], h = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
    // [axis, sign, u axis, v axis]
    const F: [number, number, number, number][] = [[0, 1, 1, 2], [0, -1, 2, 1], [1, 1, 2, 0], [1, -1, 0, 2], [2, 1, 0, 1], [2, -1, 1, 0]];
    for (const [ax, sg, ua, va] of F) {
      if (skip.includes((sg > 0 ? 'XYZ' : 'xyz')[ax])) continue;
      const id = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
        const s = [0, 0, 0]; s[ax] = sg; s[ua] = a; s[va] = b;
        const n = [s[0] * k, s[1] * k, s[2] * k]; n[ax] = sg;
        const l = Math.hypot(n[0], n[1], n[2]);
        return this.v(c[0] + s[0] * h[0], c[1] + s[1] * h[1], c[2] + s[2] * h[2], n[0] / l, n[1] / l, n[2] / l, c[ua] + a * h[ua], c[va] + b * h[va]);
      });
      this.q(id[0], id[1], id[2], id[3]);
    }
  }
  /** Centred soft box standing at y0, turned by `rot`. */
  lump(m: Surface, x: number, y0: number, z: number, w: number, h: number, d: number, rot = 0, skip = 'y') {
    this.at(x, z, rot, () => this.soft(m, -w / 2, y0, -d / 2, w / 2, y0 + h, d / 2, skip));
  }
  /** Box with chamfered top and vertical edges. */
  bevel(m: Surface, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, e = 0.03, bottom = false) {
    const ring = (i: number, y: number): P3[] => [[x0 + i, y, z1], [x1 - i, y, z1], [x1, y, z1 - i], [x1, y, z0 + i], [x1 - i, y, z0], [x0 + i, y, z0], [x0, y, z0 + i], [x0, y, z1 - i]];
    const lo = ring(e, y0), hi = ring(e, y1 - e);
    const top: P3[] = [[x0 + e, y1, z1 - e], [x1 - e, y1, z1 - e], [x1 - e, y1, z1 - e], [x1 - e, y1, z0 + e], [x1 - e, y1, z0 + e], [x0 + e, y1, z0 + e], [x0 + e, y1, z0 + e], [x0 + e, y1, z1 - e]];
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8, h: P3 = [(lo[i][0] + lo[j][0]) / 2 - cx, 0, (lo[i][2] + lo[j][2]) / 2 - cz];
      this.opoly(m, [lo[i], lo[j], hi[j], hi[i]], h);
      this.opoly(m, i % 2 ? [hi[i], hi[j], top[i]] : [hi[i], hi[j], top[j], top[i]], [h[0], Math.hypot(h[0], h[2]), h[2]]);
    }
    this.rectY(m, x0 + e, x1 - e, z0 + e, z1 - e, y1);
    if (bottom) this.opoly(m, [lo[0], lo[2], lo[4], lo[6]], [0, -1, 0]);
  }
  /** Curved member with depth in the z plane, centred on z. */
  arc(m: Surface, x: number, y: number, z: number, r0: number, r1: number, t: number, seg: number, ry = 1, from = 0, to = Math.PI * 2) {
    this.use(m);
    const zf = z + t / 2, zb = z - t / 2;
    const strip = (ra: number, za: number, rb: number, zb2: number, mode: number) => {
      let a = -1, b = -1;
      for (let i = 0; i <= seg; i++) {
        const q = from + ((to - from) * i) / seg, c = Math.cos(q), s = Math.sin(q) * ry;
        const n: P3 = mode === 2 ? [0, 0, 1] : mode === -2 ? [0, 0, -1] : [c * mode, Math.sin(q) * mode, 0];
        const A = this.v(x + c * ra, y + s * ra, za, n[0], n[1], n[2], q * r1, 0), B = this.v(x + c * rb, y + s * rb, zb2, n[0], n[1], n[2], q * r1, 0.1);
        if (i) { if (mode === 2 || mode === 1) this.q(a, b, B, A); else this.q(a, A, B, b); }
        a = A; b = B;
      }
    };
    strip(r0, zf, r1, zf, 2); strip(r0, zb, r1, zb, -2); strip(r1, zf, r1, zb, 1); strip(r0, zf, r0, zb, -1);
  }
  /** Cheap cast strip in the z plane along a polyline: one face and one edge. */
  strip(m: Surface, pts: readonly Vec2[], z: number, w: number, t = w) {
    this.use(m);
    const n = pts.length, zf = z + t / 2, zb = z - t / 2;
    let a = -1, b = -1, c = -1, d = -1;
    for (let i = 0; i < n; i++) {
      const p = pts[i], p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(n - 1, i + 1)];
      let tx = p1[0] - p0[0], ty = p1[1] - p0[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      const nx = -ty, ny = tx, h = w / 2;
      const A = this.v(p[0] - nx * h, p[1] - ny * h, zf, 0, 0, 1, i, 0), B = this.v(p[0] + nx * h, p[1] + ny * h, zf, 0, 0, 1, i, 0.1);
      const C = this.v(p[0] - nx * h, p[1] - ny * h, zf, -nx, -ny, 0, i, 0), D = this.v(p[0] - nx * h, p[1] - ny * h, zb, -nx, -ny, 0, i, 0.1);
      if (i) { this.q(a, A, B, b); this.q(c, d, D, C); }
      a = A; b = B; c = C; d = D;
    }
  }
  ring(m: Surface, x: number, y: number, z: number, r: number, w: number, seg = 8, t = w) {
    this.strip(m, Array.from({ length: seg + 1 }, (_, i): Vec2 => [x + Math.cos((i / seg) * 6.2832) * r, y + Math.sin((i / seg) * 6.2832) * r]), z, w, t);
  }
  /** Spiral scroll starting at angle a0 on radius r and winding inward. */
  curl(m: Surface, x: number, y: number, z: number, r: number, w: number, a0 = 0, dir = 1, seg = 8, t = w) {
    this.strip(m, Array.from({ length: seg + 1 }, (_, i): Vec2 => { const q = i / seg, a = a0 + dir * q * 7.5, k = r * (1 - 0.75 * q); return [x + Math.cos(a) * k, y + Math.sin(a) * k]; }), z, w, t);
  }
  /** Three-sided member for fine ironwork. */
  rod(m: Surface, a: P3, b: P3, r: number) { this.tube(m, [a, b], r, 3); }
  /** Box beam between two points. */
  beam(m: Surface, a: P3, b: P3, w: number, h = w, up?: P3) {
    let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
    const L = Math.hypot(tx, ty, tz); if (L < 1e-6) return;
    tx /= L; ty /= L; tz /= L;
    const u = up ?? (Math.abs(ty) > 0.95 ? [1, 0, 0] : [0, 1, 0]);
    let rx = ty * u[2] - tz * u[1], ry = tz * u[0] - tx * u[2], rz = tx * u[1] - ty * u[0];
    const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
    const vx = ry * tz - rz * ty, vy = rz * tx - rx * tz, vz = rx * ty - ry * tx;
    const hw = w / 2, hh = h / 2;
    const cs = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    const ns = [[vx, vy, vz], [-rx, -ry, -rz], [-vx, -vy, -vz], [rx, ry, rz]];
    this.use(m);
    for (let i = 0; i < 4; i++) {
      const [p0, p1] = cs[i], [q0, q1] = cs[(i + 1) % 4], n = ns[i];
      const ax = rx * p0 * hw + vx * p1 * hh, ay = ry * p0 * hw + vy * p1 * hh, az = rz * p0 * hw + vz * p1 * hh;
      const bx = rx * q0 * hw + vx * q1 * hh, by = ry * q0 * hw + vy * q1 * hh, bz = rz * q0 * hw + vz * q1 * hh;
      // normals lean outward at the corners so the arrises read as slightly rounded
      const lean = (p: number, q: number): P3 => [n[0] + 0.28 * (rx * p + vx * q), n[1] + 0.28 * (ry * p + vy * q), n[2] + 0.28 * (rz * p + vz * q)];
      const na = lean(p0, p1), nb = lean(q0, q1);
      this.q(this.v(a[0] + bx, a[1] + by, a[2] + bz, nb[0], nb[1], nb[2], 0, w), this.v(a[0] + ax, a[1] + ay, a[2] + az, na[0], na[1], na[2], 0, 0),
        this.v(b[0] + ax, b[1] + ay, b[2] + az, na[0], na[1], na[2], L, 0), this.v(b[0] + bx, b[1] + by, b[2] + bz, nb[0], nb[1], nb[2], L, w));
    }
  }
  /** Flat bar in the z plane between (x0,y0) and (x1,y1) with width w and depth t. */
  bar(m: Surface, x0: number, y0: number, x1: number, y1: number, z: number, w: number, t = w) {
    this.beam(m, [x0, y0, z], [x1, y1, z], t, w, [-(y1 - y0), x1 - x0, 0]);
  }
  /** Surface of revolution with per-segment normals. */
  lathe(m: Surface, prof: readonly Vec2[], x: number, y: number, z: number, seg = 8, phase = 0) {
    this.use(m);
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, h0] = prof[k], [r1, h1] = prof[k + 1];
      const dr = r1 - r0, dh = h1 - h0, l = Math.hypot(dr, dh) || 1, nr = dh / l, ny = -dr / l;
      let pa = -1, pb = -1;
      for (let i = 0; i <= seg; i++) {
        const a = phase + (i / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a);
        const A = this.v(x + c * r0, y + h0, z + s * r0, c * nr, ny, s * nr, i * 0.3, h0);
        const B = this.v(x + c * r1, y + h1, z + s * r1, c * nr, ny, s * nr, i * 0.3, h1 + l * 0.01 + Math.abs(dr));
        if (i > 0) {
          if (r0 === 0) this.tri(pa, B, pb); else if (r1 === 0) this.tri(pa, A, B); else this.q(pa, A, B, pb);
        }
        pa = A; pb = B;
      }
    }
  }
  /** Round-ish tube along a polyline. */
  tube(m: Surface, path: readonly P3[], r: number | ((t: number) => number), seg = 5) {
    this.use(m);
    const n = path.length;
    let prev: number[] = [];
    let ax = 0.3, ay = 0.9, az = 0.31;
    for (let i = 0; i < n; i++) {
      const p = path[i], a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const L = Math.hypot(tx, ty, tz) || 1; tx /= L; ty /= L; tz /= L;
      let rx = ty * az - tz * ay, ry = tz * ax - tx * az, rz = tx * ay - ty * ax; const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
      ax = ry * tz - rz * ty; ay = rz * tx - rx * tz; az = rx * ty - ry * tx;
      const rad = typeof r === 'number' ? r : r(i / (n - 1));
      const cur: number[] = [];
      for (let k = 0; k < seg; k++) {
        const an = (k / seg) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an);
        const nx = rx * c + ax * s, ny = ry * c + ay * s, nz = rz * c + az * s;
        cur.push(this.v(p[0] + nx * rad, p[1] + ny * rad, p[2] + nz * rad, nx, ny, nz, i, k * 0.2));
      }
      if (i > 0) for (let k = 0; k < seg; k++) this.q(prev[k], cur[k], cur[(k + 1) % seg], prev[(k + 1) % seg]);
      prev = cur;
    }
  }
  /** Disc or half disc in the z plane, mapped from a square UV. */
  disc(m: Surface, x: number, y: number, z: number, r: number, seg: number, map?: UV, from = 0, to = Math.PI * 2) {
    this.use(m);
    const id = (a: number, q: number) => {
      const c = Math.cos(a) * q, s = Math.sin(a) * q;
      const u = map ? map[0] + (c * 0.5 + 0.5) * (map[2] - map[0]) : c * r, w = map ? map[1] + (s * 0.5 + 0.5) * (map[3] - map[1]) : s * r;
      return this.v(x + c * r, y + s * r, z, 0, 0, 1, u, w);
    };
    const o = id(0, 0); let p = id(from, 1);
    for (let i = 1; i <= seg; i++) { const n = id(from + ((to - from) * i) / seg, 1); this.tri(o, p, n); p = n; }
  }
  /** Flat annulus in the z plane. */
  annulus(m: Surface, x: number, y: number, z: number, r0: number, r1: number, seg: number, ry = 1, from = 0, to = Math.PI * 2) {
    this.use(m);
    let a = -1, b = -1;
    for (let i = 0; i <= seg; i++) {
      const t = from + ((to - from) * i) / seg, c = Math.cos(t), s = Math.sin(t) * ry;
      const A = this.v(x + c * r0, y + s * r0, z, 0, 0, 1, t, 0), B = this.v(x + c * r1, y + s * r1, z, 0, 0, 1, t, 0.1);
      if (i) this.q(a, b, B, A);
      a = A; b = B;
    }
  }
  /** Octagonal/regular wall band from apothem a0 at y0 to a1 at y1, n sides, a side centred on +z. */
  band(m: Surface, a0: number, y0: number, a1: number, y1: number, n = 8, x = 0, z = 0) {
    const k = 1 / Math.cos(Math.PI / n), half = Math.tan(Math.PI / n);
    this.use(m);
    const slope = Math.hypot(a1 - a0, y1 - y0) || 1;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2, dx = Math.sin(t), dz = Math.cos(t);
      const nr = (y1 - y0) / slope, ny = (a0 - a1) / slope;
      const e = Math.PI / n, c0 = Math.sin(t - e) * k, s0 = Math.cos(t - e) * k, c1 = Math.sin(t + e) * k, s1 = Math.cos(t + e) * k;
      const V = (cc: number, ss: number, a: number, y: number, sg: number) => this.v(x + cc * a, y, z + ss * a, dx * nr, ny, dz * nr, sg * a * half + i * 3, y - a * (Math.abs(ny) > 0.3 ? Math.sign(a0 - a1) * Math.abs(ny) * 0.6 : 0));
      this.q(V(c0, s0, a0, y0, -1), V(c1, s1, a0, y0, 1), V(c1, s1, a1, y1, 1), V(c0, s0, a1, y1, -1));
    }
  }
  ngon(m: Surface, a: number, y: number, n = 8, x = 0, z = 0) {
    const k = 1 / Math.cos(Math.PI / n);
    this.poly(m, Array.from({ length: n }, (_, i): P3 => { const t = ((i + 0.5) / n) * Math.PI * 2; return [x + Math.sin(t) * a * k, y, z + Math.cos(t) * a * k]; }));
  }
}
