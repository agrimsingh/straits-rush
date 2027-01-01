/** Growable vertex buffers for the transit uber material. No rendering dependencies. */

export const P = {
  flat: 0, terrazzo: 1, granite: 2, ceiling: 3, panel: 4, brushed: 5, concrete: 6, tile: 7, slats: 8, tread: 9,
  vinyl: 10, tactile: 11, louvre: 12, striped: 13, cladding: 14, paver: 15,
  sign: 16, glow: 17, stripe: 18, foliage: 19, rings: 20, glassDark: 21, metalCeil: 22, stone: 23, mirror: 24, leaf: 25,
} as const;

export interface Surf { c: number; p?: number; r?: number; m?: number; e?: number; ao?: number; seed?: number }
export type V3 = [number, number, number];

const lin = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });

class Buf<T extends Float32Array | Uint8Array | Uint32Array> {
  data: T; n = 0;
  constructor(private make: (n: number) => T, cap = 1 << 14) { this.data = make(cap); }
  room(k: number) {
    if (this.n + k <= this.data.length) return;
    const d = this.make(Math.max(this.data.length * 2, this.n + k)); (d as Float32Array).set(this.data as Float32Array); this.data = d;
  }
  out() { return this.data.slice(0, this.n) as T; }
}

export interface MeshArrays {
  pos: Float32Array; nrm: Float32Array; uv: Float32Array; col: Uint8Array; surf: Uint8Array; light: Uint8Array; idx: Uint32Array;
}
/** Irradiance is stored as v/255 * LIGHT_MAX. */
export const LIGHT_MAX = 6;

export class MeshBuf {
  pos = new Buf((n) => new Float32Array(n)); nrm = new Buf((n) => new Float32Array(n)); uv = new Buf((n) => new Float32Array(n));
  col = new Buf((n) => new Uint8Array(n)); surf = new Buf((n) => new Uint8Array(n)); light = new Buf((n) => new Uint8Array(n));
  idx = new Buf((n) => new Uint32Array(n));
  // transform: rotation about y then translate (stack of rigid 2.5D frames)
  private tx = 0; private ty = 0; private tz = 0; private c = 1; private s = 0; private rot = 0;
  private stack: number[][] = [];
  /** Max edge for tessellated faces (0 = none). */
  tess = 0;
  ao = 1;
  get count() { return this.pos.n / 3; }

  push(x: number, y: number, z: number, rot = 0) {
    this.stack.push([this.tx, this.ty, this.tz, this.rot]);
    const wx = this.tx + x * this.c + z * this.s, wz = this.tz - x * this.s + z * this.c;
    this.tx = wx; this.ty += y; this.tz = wz; this.rot += rot; this.c = Math.cos(this.rot); this.s = Math.sin(this.rot);
    return this;
  }
  pop() { [this.tx, this.ty, this.tz, this.rot] = this.stack.pop()!; this.c = Math.cos(this.rot); this.s = Math.sin(this.rot); return this; }
  at(x: number, y: number, z: number, rot: number, fn: () => void) { this.push(x, y, z, rot); fn(); this.pop(); }
  toRoot(x: number, y: number, z: number): V3 { return [this.tx + x * this.c + z * this.s, this.ty + y, this.tz - x * this.s + z * this.c]; }

  vert(f: Surf, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number) {
    const i = this.pos.n / 3;
    for (const b of bufs(this)) b.room(4);
    const c = this.c, s = this.s;
    let d = this.pos.data, n = this.pos.n; d[n] = this.tx + x * c + z * s; d[n + 1] = this.ty + y; d[n + 2] = this.tz - x * s + z * c; this.pos.n += 3;
    d = this.nrm.data; d[n] = nx * c + nz * s; d[n + 1] = ny; d[n + 2] = -nx * s + nz * c; this.nrm.n += 3;
    d = this.uv.data; n = this.uv.n; d[n] = u; d[n + 1] = v; this.uv.n += 2;
    n = this.col.n;
    const k = this.col.data; k[n] = (f.c >> 16) & 255; k[n + 1] = (f.c >> 8) & 255; k[n + 2] = f.c & 255; k[n + 3] = Math.round(255 * Math.min(1, (f.ao ?? 1) * this.ao));
    const q = this.surf.data; q[n] = f.p ?? 0; q[n + 1] = Math.round((f.r ?? 0.5) * 255); q[n + 2] = Math.round((f.m ?? 0) * 255); q[n + 3] = Math.round(Math.min(1, (f.e ?? 0) / 8) * 255);
    this.col.n += 4; this.surf.n += 4; this.light.n += 4;
    return i;
  }
  tri(a: number, b: number, c: number) { this.idx.room(3); const d = this.idx.data, n = this.idx.n; d[n] = a; d[n + 1] = b; d[n + 2] = c; this.idx.n += 3; }

  /** Quad a-b-c-d counter-clockwise seen from the front. */
  quad(f: Surf, a: V3, b: V3, c: V3, d: V3, uv?: [number, number, number, number], tess = this.tess) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    let vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    let l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) {
      const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      nx = uy * wz - uz * wy; ny = uz * wx - ux * wz; nz = ux * wy - uy * wx; l = Math.hypot(nx, ny, nz);
      if (l < 1e-9) return;
    }
    nx /= l; ny /= l; nz /= l;
    const lu = Math.hypot(ux, uy, uz), lv = Math.hypot(vx, vy, vz);
    let u0 = 0, v0 = 0, u1 = lu, v1 = lv, planar = false;
    if (uv) [u0, v0, u1, v1] = uv; else if (this.stack.length === 0) planar = true;
    const nu = tess && lu > tess ? Math.ceil(lu / tess) : 1, nv = tess && lv > tess ? Math.ceil(lv / tess) : 1;
    const base = this.count;
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    for (let j = 0; j <= nv; j++) {
      const t = j / nv;
      for (let i = 0; i <= nu; i++) {
        const s = i / nu;
        const x = (a[0] + ux * s) * (1 - t) + (d[0] + (c[0] - d[0]) * s) * t;
        const y = (a[1] + uy * s) * (1 - t) + (d[1] + (c[1] - d[1]) * s) * t;
        const z = (a[2] + uz * s) * (1 - t) + (d[2] + (c[2] - d[2]) * s) * t;
        let U = u0 + (u1 - u0) * s, W = v0 + (v1 - v0) * t;
        if (planar) {
          if (ay >= ax && ay >= az) { U = x; W = z; } else if (ax > az) { U = z; W = y; } else { U = x; W = y; }
        }
        this.vert(f, x, y, z, nx, ny, nz, U, W);
      }
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = base + j * (nu + 1) + i;
      this.tri(k, k + 1, k + nu + 2); this.tri(k, k + nu + 2, k + nu + 1);
    }
  }

  /** Axis-aligned box. `skip` letters drop faces: x X y Y z Z (lower = min side). */
  box(f: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = '') {
    if (x0 > x1) [x0, x1] = [x1, x0]; if (y0 > y1) [y0, y1] = [y1, y0]; if (z0 > z1) [z0, z1] = [z1, z0];
    if (!skip.includes('Y')) this.quad(f, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (!skip.includes('y')) this.quad(f, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    if (!skip.includes('Z')) this.quad(f, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    if (!skip.includes('z')) this.quad(f, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    if (!skip.includes('X')) this.quad(f, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    if (!skip.includes('x')) this.quad(f, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  }
  /** Centred box standing on y. */
  cbox(f: Surf, x: number, y: number, z: number, w: number, h: number, d: number, skip = 'y') {
    this.box(f, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, skip);
  }
  /** Horizontal rectangle facing up (or down). */
  floor(f: Surf, x0: number, z0: number, x1: number, z1: number, y: number, down = false) {
    if (down) this.quad(f, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]);
    else this.quad(f, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]);
  }
  /** Upright face from a to b; faces the right of a→b seen from above (i.e. +z when a→b is +x). */
  wall(f: Surf, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, uv?: [number, number, number, number], y0b = y0, y1b = y1) {
    this.quad(f, [ax, y0, az], [bx, y0b, bz], [bx, y1b, bz], [ax, y1, az], uv);
  }
  /** Centred upright panel facing `rot` (0 faces +Z). */
  panel(f: Surf, x: number, y: number, z: number, w: number, h: number, rot: number, uv?: [number, number, number, number]) {
    const cx = Math.cos(rot) * w / 2, cz = -Math.sin(rot) * w / 2, t = uv ? 0 : this.tess;
    this.quad(f, [x - cx, y - h / 2, z - cz], [x + cx, y - h / 2, z + cz], [x + cx, y + h / 2, z + cz], [x - cx, y + h / 2, z - cz], uv, t);
  }

  /** Cylinder between two points. */
  tube(f: Surf, a: V3, b: V3, r: number, seg = 8, caps = false, r2 = r) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz); if (L < 1e-6) return;
    dx /= L; dy /= L; dz /= L;
    let px = -dz, py = 0, pz = dx;
    if (Math.abs(dy) > 0.95) { px = 1; pz = 0; py = -dx / dy; }
    let pl = Math.hypot(px, py, pz); px /= pl; py /= pl; pz /= pl;
    const qx = dy * pz - dz * py, qy = dz * px - dx * pz, qz = dx * py - dy * px;
    const steps = this.tess && L > this.tess * 1.5 ? Math.ceil(L / (this.tess * 1.5)) : 1;
    const base = this.count;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, rr = r + (r2 - r) * t;
      for (let i = 0; i <= seg; i++) {
        const an = (i / seg) * Math.PI * 2, cu = Math.cos(an), su = Math.sin(an);
        const nx = px * cu + qx * su, ny = py * cu + qy * su, nz = pz * cu + qz * su;
        this.vert(f, a[0] + dx * L * t + nx * rr, a[1] + dy * L * t + ny * rr, a[2] + dz * L * t + nz * rr, nx, ny, nz, (i / seg) * r * 6.28, L * t);
      }
    }
    for (let j = 0; j < steps; j++) for (let i = 0; i < seg; i++) {
      const k = base + j * (seg + 1) + i; this.tri(k, k + 1, k + seg + 2); this.tri(k, k + seg + 2, k + seg + 1);
    }
    if (caps) for (const [p, sg, rr] of [[a, -1, r], [b, 1, r2]] as [V3, number, number][]) {
      const c0 = this.vert(f, p[0], p[1], p[2], dx * sg, dy * sg, dz * sg, 0, 0);
      for (let i = 0; i <= seg; i++) {
        const an = (i / seg) * Math.PI * 2, cu = Math.cos(an) * rr, su = Math.sin(an) * rr;
        this.vert(f, p[0] + px * cu + qx * su, p[1] + py * cu + qy * su, p[2] + pz * cu + qz * su, dx * sg, dy * sg, dz * sg, cu, su);
        if (i) sg > 0 ? this.tri(c0, c0 + i, c0 + i + 1) : this.tri(c0, c0 + i + 1, c0 + i);
      }
    }
  }
  cyl(f: Surf, x: number, y0: number, z: number, r: number, h: number, seg = 10, caps = false) { this.tube(f, [x, y0, z], [x, y0 + h, z], r, seg, caps); }

  /** Continuous tube through a polyline. */
  pipe(f: Surf, pts: V3[], r: number, seg = 6) {
    const base = this.count; let px = 0, py = 0, pz = 0, acc = 0;
    for (let j = 0; j < pts.length; j++) {
      const A = pts[Math.max(0, j - 1)], B = pts[Math.min(pts.length - 1, j + 1)], M = pts[j];
      if (j) acc += Math.hypot(M[0] - A[0], M[1] - A[1], M[2] - A[2]);
      let dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      if (!j) { if (Math.abs(dy) < 0.9) { px = -dz; py = 0; pz = dx; } else { px = 1; py = 0; pz = 0; } }
      const dp = px * dx + py * dy + pz * dz; px -= dx * dp; py -= dy * dp; pz -= dz * dp;
      const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
      const qx = dy * pz - dz * py, qy = dz * px - dx * pz, qz = dx * py - dy * px;
      for (let i = 0; i <= seg; i++) {
        const an = (i / seg) * Math.PI * 2, cu = Math.cos(an), su = Math.sin(an);
        const nx = px * cu + qx * su, ny = py * cu + qy * su, nz = pz * cu + qz * su;
        this.vert(f, M[0] + nx * r, M[1] + ny * r, M[2] + nz * r, nx, ny, nz, i / seg * 0.2, acc);
        if (j && i) { const k = base + j * (seg + 1) + i, o = seg + 1; this.tri(k - o - 1, k - o, k); this.tri(k - o - 1, k, k - 1); }
      }
    }
  }

  /** Extrude a 2D profile (in the XY plane, listed so the front faces outward for CCW order) along z0→z1. Smooth unless `flat`. */
  extrude(f: Surf, prof: [number, number][], z0: number, z1: number, o: { flat?: boolean; caps?: boolean; closed?: boolean } = {}) {
    const n = prof.length, m = o.closed ? n : n - 1;
    let acc = 0;
    const steps = this.tess && Math.abs(z1 - z0) > this.tess ? Math.ceil(Math.abs(z1 - z0) / this.tess) : 1;
    for (let i = 0; i < m; i++) {
      const a = prof[i], b = prof[(i + 1) % n];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
      let n0 = [nx, ny], n1 = [nx, ny];
      if (!o.flat) {
        const sm = (p: [number, number] | undefined, q: [number, number]) => {
          if (!p) return [nx, ny];
          const ll = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1e-6, mx = (q[1] - p[1]) / ll, my = -(q[0] - p[0]) / ll;
          if (mx * nx + my * ny < 0.6) return [nx, ny];
          const L2 = Math.hypot(mx + nx, my + ny); return [(mx + nx) / L2, (my + ny) / L2];
        };
        n0 = sm(i > 0 ? prof[i - 1] : o.closed ? prof[n - 1] : undefined, a);
        const c = i + 2 < n ? prof[i + 2] : o.closed ? prof[(i + 2) % n] : undefined;
        if (c) n1 = sm(b, c);
      }
      const base = this.count, flip = z1 < z0;
      for (let j = 0; j <= steps; j++) {
        const z = z0 + ((z1 - z0) * j) / steps;
        this.vert(f, a[0], a[1], z, n0[0], n0[1], 0, acc, z);
        this.vert(f, b[0], b[1], z, n1[0], n1[1], 0, acc + l, z);
        if (j) { const k = base + j * 2; if (flip) { this.tri(k - 2, k - 1, k + 1); this.tri(k - 2, k + 1, k); } else { this.tri(k - 2, k - 1, k + 1); this.tri(k - 2, k + 1, k); } }
      }
      acc += l;
    }
    if (o.caps) {
      let cx = 0, cy = 0; for (const p of prof) { cx += p[0] / n; cy += p[1] / n; }
      const lo = Math.min(z0, z1), hi = Math.max(z0, z1);
      for (const [z, sg] of [[lo, -1], [hi, 1]]) {
        const c0 = this.vert(f, cx, cy, z, 0, 0, sg, cx, cy);
        for (let i = 0; i < n; i++) this.vert(f, prof[i][0], prof[i][1], z, 0, 0, sg, prof[i][0], prof[i][1]);
        for (let i = 0; i < n; i++) { const p = c0 + 1 + i, q = c0 + 1 + ((i + 1) % n); sg > 0 ? this.tri(c0, p, q) : this.tri(c0, q, p); }
      }
    }
  }

  /** Rounded vertical prism outline helper: footprint in xz. */
  prism(f: Surf, pts: [number, number][], y0: number, y1: number, top = true, smooth = false) {
    // ensure CCW for outward normals in (x, -z) sense: walking CCW seen from above
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const P2 = area > 0 ? [...pts].reverse() : pts, n = P2.length;
    let acc = 0;
    const nrm = (i: number) => { const a = P2[(i + n) % n], b = P2[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
    for (let i = 0; i < n; i++) {
      const a = P2[i], b = P2[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const N = nrm(i); let n0 = N, n1 = N;
      if (smooth) {
        const av = (q: number[]) => { if (q[0] * N[0] + q[1] * N[1] < 0.5) return N; const x = q[0] + N[0], z = q[1] + N[1], L = Math.hypot(x, z); return [x / L, z / L]; };
        n0 = av(nrm(i - 1)); n1 = av(nrm(i + 1));
      }
      const k = this.vert(f, a[0], y0, a[1], n0[0], 0, n0[1], acc, y0);
      this.vert(f, b[0], y0, b[1], n1[0], 0, n1[1], acc + l, y0);
      this.vert(f, b[0], y1, b[1], n1[0], 0, n1[1], acc + l, y1);
      this.vert(f, a[0], y1, a[1], n0[0], 0, n0[1], acc, y1);
      this.tri(k, k + 1, k + 2); this.tri(k, k + 2, k + 3); acc += l;
    }
    if (top) {
      let cx = 0, cz = 0; for (const p of P2) { cx += p[0] / n; cz += p[1] / n; }
      const c0 = this.vert(f, cx, y1, cz, 0, 1, 0, cx, cz);
      for (const p of P2) this.vert(f, p[0], y1, p[1], 0, 1, 0, p[0], p[1]);
      for (let i = 0; i < n; i++) this.tri(c0, c0 + 1 + i, c0 + 1 + ((i + 1) % n));
    }
  }

  /** Flat rounded box standing on y. */
  rbox(f: Surf, cx: number, y: number, cz: number, w: number, h: number, d: number, r: number) { this.prism(f, roundRect(cx, cz, w, d, r), y, y + h, true, true); }

  disc(f: Surf, x: number, y: number, z: number, r: number, seg = 10, down = false, r0 = 0) {
    const base = this.count;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      this.vert(f, x + c * r0, y, z + s * r0, 0, down ? -1 : 1, 0, x + c * r0, z + s * r0);
      this.vert(f, x + c * r, y, z + s * r, 0, down ? -1 : 1, 0, x + c * r, z + s * r);
      if (i) { const k = base + i * 2; if (down) { this.tri(k - 2, k - 1, k + 1); this.tri(k - 2, k + 1, k); } else { this.tri(k - 2, k + 1, k - 1); this.tri(k - 2, k, k + 1); } }
    }
  }

  /** Smooth grid surface fn(u,v)->point. Front faces along du × dv. */
  grid(f: Surf, nu: number, nv: number, fn: (u: number, v: number) => V3, scale: [number, number] = [1, 1], flip = false) {
    const g: V3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) g.push(fn(i / nu, j / nv));
    const at = (i: number, j: number) => g[Math.max(0, Math.min(nv, j)) * (nu + 1) + Math.max(0, Math.min(nu, i))];
    const base = this.count;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = at(i - 1, j), b = at(i + 1, j), c = at(i, j - 1), d = at(i, j + 1), p = at(i, j);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = (Math.hypot(nx, ny, nz) || 1) * (flip ? -1 : 1);
      this.vert(f, p[0], p[1], p[2], nx / l, ny / l, nz / l, (i / nu) * scale[0], (j / nv) * scale[1]);
      if (i && j) { const k = base + j * (nu + 1) + i, o = nu + 1; if (flip) { this.tri(k - o - 1, k, k - o); this.tri(k - o - 1, k - 1, k); } else { this.tri(k - o - 1, k - o, k); this.tri(k - o - 1, k, k - 1); } }
    }
  }

  /** Append another buffer's contents translated/rotated (copy), e.g. for repeated props. */
  copy(src: MeshArrays, x: number, y: number, z: number, rot = 0) {
    const c = Math.cos(rot), s = Math.sin(rot), base = this.count, n = src.pos.length / 3;
    this.pos.room(n * 3); this.nrm.room(n * 3); this.uv.room(n * 2); for (const b of [this.col, this.surf, this.light]) b.room(n * 4); this.idx.room(src.idx.length);
    const o = this.pos.n;
    for (let i = 0; i < n * 3; i += 3) {
      const px = src.pos[i], pz = src.pos[i + 2], nx = src.nrm[i], nz = src.nrm[i + 2];
      this.pos.data[o + i] = x + px * c + pz * s; this.pos.data[o + i + 1] = y + src.pos[i + 1]; this.pos.data[o + i + 2] = z - px * s + pz * c;
      this.nrm.data[o + i] = nx * c + nz * s; this.nrm.data[o + i + 1] = src.nrm[i + 1]; this.nrm.data[o + i + 2] = -nx * s + nz * c;
    }
    this.pos.n += n * 3; this.nrm.n += n * 3;
    this.uv.data.set(src.uv, this.uv.n); this.uv.n += n * 2;
    this.col.data.set(src.col, this.col.n); this.col.n += n * 4;
    this.surf.data.set(src.surf, this.surf.n); this.surf.n += n * 4;
    this.light.data.set(src.light, this.light.n); this.light.n += n * 4;
    for (let i = 0; i < src.idx.length; i++) this.idx.data[this.idx.n++] = src.idx[i] + base;
  }

  build(): MeshArrays {
    return { pos: this.pos.out(), nrm: this.nrm.out(), uv: this.uv.out(), col: this.col.out(), surf: this.surf.out(), light: this.light.out(), idx: this.idx.out() };
  }
}
const bufs = (b: MeshBuf) => (b as any)._bufs ?? ((b as any)._bufs = [b.pos, b.nrm, b.uv, b.col, b.surf, b.light]);

export function roundRect(cx: number, cz: number, w: number, d: number, r: number, seg = 3): [number, number][] {
  const out: [number, number][] = [], hw = w / 2 - r, hd = d / 2 - r;
  for (let q = 0; q < 4; q++) {
    const sx = q === 0 || q === 3 ? 1 : -1, sz = q < 2 ? 1 : -1;
    for (let i = 0; i <= seg; i++) { const a = (q + i / seg) * Math.PI / 2; out.push([cx + sx * hw + Math.cos(a) * r, cz + sz * hd + Math.sin(a) * r]); }
  }
  return out;
}
export const srgbToLinear = (c: number): V3 => [lin[(c >> 16) & 255], lin[(c >> 8) & 255], lin[c & 255]];

export function setLight(m: MeshArrays, i: number, r: number, g: number, b: number, indoor: number) {
  const k = 255 / LIGHT_MAX, o = i * 4, L = m.light;
  L[o] = Math.min(255, r * k); L[o + 1] = Math.min(255, g * k); L[o + 2] = Math.min(255, b * k); L[o + 3] = Math.round(indoor * 255);
}
