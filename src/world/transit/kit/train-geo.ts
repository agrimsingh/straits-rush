/** Geometry helpers for rolling stock. Every face takes the direction it should face and orients itself. */
import { MeshBuf, type MeshArrays, type Surf, type V3 } from './mesh';
import type { UV } from './atlas';

export type V2 = [number, number];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
export const shade = (c: number, k: number) => (Math.min(255, Math.round(((c >> 16) & 255) * k)) << 16) | (Math.min(255, Math.round(((c >> 8) & 255) * k)) << 8) | Math.min(255, Math.round((c & 255) * k));

const planar = (p: V3, n: V3, swap = false): V2 => {
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
  const uv: V2 = ay >= ax && ay >= az ? [p[0], p[2]] : ax > az ? [p[2], p[1]] : [p[0], p[1]];
  return swap ? [uv[1], uv[0]] : uv;
};

/** Mesh buffer with an exterior flag per vertex (kept in the light alpha until lighting is baked). */
export class Geo extends MeshBuf {
  /** 0 interior, 2 exterior. */
  zone = 0;
  /** Rotate planar UVs by 90 degrees (slat direction). */
  swapUv = false;
  override vert(f: Surf, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number) {
    const i = super.vert(f, x, y, z, nx, ny, nz, u, v);
    this.light.data[i * 4 + 3] = this.zone;
    return i;
  }
  ext(fn: () => void) { const z = this.zone; this.zone = 2; fn(); this.zone = z; }

  triF(a: number, b: number, c: number) {
    const P = this.pos.data, N = this.nrm.data;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-14) return;
    const d = nx * (N[a * 3] + N[b * 3] + N[c * 3]) + ny * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + nz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (d < 0) this.tri(a, c, b); else this.tri(a, b, c);
  }

  /** Flat quad facing `dir`. With `uv`, a is bottom-left, b bottom-right, c top-right. */
  q(f: Surf, a: V3, b: V3, c: V3, d: V3, dir: V3, o: { uv?: UV; tess?: number; ns?: V3[] } = {}) {
    let n = norm(add(cross(sub(b, a), sub(d, a)), cross(sub(d, c), sub(b, c))));
    if (Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]) < 0.5) return;
    if (dot(n, dir) < 0) n = [-n[0], -n[1], -n[2]];
    const tess = o.uv ? 0 : o.tess ?? 0;
    const lu = Math.hypot(...sub(b, a)), lv = Math.hypot(...sub(d, a));
    const nu = tess ? Math.max(1, Math.ceil(lu / tess)) : 1, nv = tess ? Math.max(1, Math.ceil(lv / tess)) : 1;
    const base = this.count;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv, p = mix3(mix3(a, b, s), mix3(d, c, s), t);
      const m = o.ns ? norm(mix3(mix3(o.ns[0], o.ns[1], s), mix3(o.ns[3], o.ns[2], s), t)) : n;
      const uv: V2 = o.uv ? [lerp(o.uv[0], o.uv[2], s), lerp(o.uv[1], o.uv[3], t)] : planar(p, n, this.swapUv);
      this.vert(f, p[0], p[1], p[2], m[0], m[1], m[2], uv[0], uv[1]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = base + j * (nu + 1) + i;
      this.triF(k, k + 1, k + nu + 2); this.triF(k, k + nu + 2, k + nu + 1);
    }
  }
  /** Axis-aligned rectangles. */
  rx(f: Surf, x: number, y0: number, y1: number, z0: number, z1: number, dir: number, tess = 0) { this.q(f, [x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], [dir, 0, 0], { tess }); }
  ry(f: Surf, y: number, x0: number, x1: number, z0: number, z1: number, dir: number, tess = 0) { this.q(f, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, dir, 0], { tess }); }
  rz(f: Surf, z: number, x0: number, x1: number, y0: number, y1: number, dir: number, tess = 0) { this.q(f, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, dir], { tess }); }

  /** Horizontal grid on explicit coordinates with optional per-vertex AO. */
  skin(f: Surf, xs: number[], zs: number[], y: number, dir: number, ao?: (x: number, z: number) => number) {
    const base = this.count, w = xs.length;
    for (const z of zs) for (const x of xs) this.vert(ao ? { ...f, ao: ao(x, z) } : f, x, y, z, 0, dir, 0, x, z);
    for (let j = 1; j < zs.length; j++) for (let i = 1; i < w; i++) {
      const k = base + j * w + i; this.triF(k - w - 1, k - w, k); this.triF(k - w - 1, k, k - 1);
    }
  }

  /** Smooth parametric surface facing `dir` (vector or function of position). */
  patch(f: Surf, nu: number, nv: number, fn: (u: number, v: number) => V3, dir: V3 | ((p: V3) => V3), o: { nfn?: (u: number, v: number) => V3; scale?: V2; uv?: UV } = {}) {
    const g: V3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) g.push(fn(i / nu, j / nv));
    const at = (i: number, j: number) => g[Math.max(0, Math.min(nv, j)) * (nu + 1) + Math.max(0, Math.min(nu, i))];
    const base = this.count;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = at(i, j), u = i / nu, v = j / nv;
      let n: V3;
      if (o.nfn) n = o.nfn(u, v);
      else {
        n = cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1)));
        const hint = typeof dir === 'function' ? dir(p) : dir;
        n = Math.hypot(...n) < 1e-12 ? hint : norm(n);
        if (dot(n, hint) < 0) n = [-n[0], -n[1], -n[2]];
      }
      const uv: V2 = o.uv ? [lerp(o.uv[0], o.uv[2], u), lerp(o.uv[1], o.uv[3], v)] : o.scale ? [u * o.scale[0], v * o.scale[1]] : planar(p, n, this.swapUv);
      this.vert(f, p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1]);
      if (i && j) { const k = base + j * (nu + 1) + i, s = nu + 1; this.triF(k - s - 1, k - s, k); this.triF(k - s - 1, k, k - 1); }
    }
  }

  /**
   * Sweep a 2D profile (x, y) along z. `side` +1 faces the right of the walking direction, -1 the left.
   * Corners sharper than ~45 degrees stay hard unless `soft`.
   */
  sweep(f: Surf, prof: V2[], zs: number[] | V2, side: number, o: { closed?: boolean; soft?: number; ao?: (i: number, z: number) => number; caps?: boolean; capF?: Surf } = {}) {
    const Z = zs.length === 2 && this.tess > 0 ? range(zs[0], zs[1], Math.max(1, Math.ceil(Math.abs(zs[1] - zs[0]) / this.tess))) : zs;
    const pts = o.closed ? [...prof, prof[0]] : prof, n = pts.length - 1, thr = o.soft ?? 0.7;
    const N: V2[] = [];
    for (let i = 0; i < n; i++) {
      const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = (Math.hypot(dx, dy) || 1) * side;
      N.push([dy / l, -dx / l]);
    }
    const sm = (i: number, j: number): V2 => {
      if (o.closed) j = (j + n) % n;
      if (j < 0 || j >= n) return N[i];
      const a = N[i], b = N[j];
      if (a[0] * b[0] + a[1] * b[1] < thr) return a;
      const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l];
    };
    let acc = 0, prev = -1;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1], na = sm(i, i - 1), nb = sm(i, i + 1);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const shared = i > 0 && N[i][0] * N[i - 1][0] + N[i][1] * N[i - 1][1] >= thr;
      const row = (p: V2, m: V2, k: number, u: number) => {
        const base = this.count;
        for (const z of Z) this.vert(o.ao ? { ...f, ao: o.ao(k % prof.length, z) } : f, p[0], p[1], z, m[0], m[1], 0, this.swapUv ? z : u, this.swapUv ? u : z);
        return base;
      };
      const r0 = shared ? prev : row(a, na, i, acc);
      acc += l; prev = row(b, nb, i + 1, acc);
      for (let j = 1; j < Z.length; j++) { this.triF(r0 + j - 1, r0 + j, prev + j); this.triF(r0 + j - 1, prev + j, prev + j - 1); }
    }
    if (o.caps) {
      const lo = Math.min(Z[0], Z[Z.length - 1]), hi = Math.max(Z[0], Z[Z.length - 1]);
      this.poly(o.capF ?? f, prof, (x, y) => [x, y, lo], [0, 0, -1]);
      this.poly(o.capF ?? f, prof, (x, y) => [x, y, hi], [0, 0, 1]);
    }
  }
  /** Solid prism of a polygon (x, y) between z0 and z1. */
  solid(f: Surf, poly: V2[], z0: number, z1: number, o: { soft?: number; capF?: Surf } = {}) {
    this.sweep(f, poly, [z0, z1], area(poly) > 0 ? 1 : -1, { closed: true, caps: true, ...o });
  }

  /** Triangulated planar polygon. */
  poly(f: Surf, pts: V2[], map: (a: number, b: number) => V3, dir: V3) {
    const n = norm(dir), base = this.count;
    for (const [a, b] of pts) { const p = map(a, b); this.vert(f, p[0], p[1], p[2], n[0], n[1], n[2], a, b); }
    for (const [a, b, c] of earcut(pts)) this.triF(base + a, base + b, base + c);
  }

  /** Strip joining two matching loops. */
  band(f: Surf, A: V3[], B: V3[], dir: (p: V3) => V3, closed = true, hard = false) {
    const n = A.length;
    const c = closed ? n : n - 1;
    if (hard) { for (let i = 0; i < c; i++) { const j = (i + 1) % n; this.q(f, A[i], A[j], B[j], B[i], dir(mix3(A[i], B[j], 0.5))); } return; }
    // smooth along the loop unless it turns sharply (rectangles with rounded corners)
    this.patch(f, c, 1, (u, v) => (v ? B : A)[Math.round(u * c) % n], dir, { scale: [n * 0.2, 0.1] });
  }

  /**
   * Rectangle [x0,x1]x[y0,y1] in local 2D with a rounded-rectangle hole. Returns the hole outline.
   * The four strips around the hole's bounding box are plain quads; corner pockets are fanned.
   */
  framed(f: Surf, o: [number, number, number, number], h: [number, number, number, number], r: number, seg: number, map: (a: number, b: number) => V3, dir: V3, tess = 0, top = r): V2[] {
    const Q = (a: number, b: number, c: number, d: number) => { if (c - a > 1e-5 && d - b > 1e-5) this.q(f, map(a, b), map(c, b), map(c, d), map(a, d), dir, { tess }); };
    Q(o[0], o[1], o[2], h[1]); Q(o[0], h[3], o[2], o[3]); Q(o[0], h[1], h[0], h[3]); Q(h[2], h[1], o[2], h[3]);
    const loop = rrect(h[0], h[1], h[2], h[3], r, seg, top);
    const K: V2[] = [[h[2], h[1]], [h[2], h[3]], [h[0], h[3]], [h[0], h[1]]];
    const n = norm(dir);
    for (let k = 0; k < 4; k++) {
      const v = (p: V2) => { const w = map(p[0], p[1]); return this.vert(f, w[0], w[1], w[2], n[0], n[1], n[2], p[0], p[1]); };
      const c = v(K[k]), ids = loop.slice(k * (seg + 1), (k + 1) * (seg + 1)).map(v);
      for (let i = 0; i < seg; i++) this.triF(c, ids[i], ids[i + 1]);
    }
    return loop;
  }

  /** Box with chamfered edges; chamfer normals are softened so edges catch light. */
  bbox(f: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0.01, skip = '') {
    if (x0 > x1) [x0, x1] = [x1, x0]; if (y0 > y1) [y0, y1] = [y1, y0]; if (z0 > z1) [z0, z1] = [z1, z0];
    r = Math.min(r, (x1 - x0) / 2.2, (y1 - y0) / 2.2, (z1 - z0) / 2.2);
    if (r < 0.002) { this.box(f, x0, y0, z0, x1, y1, z1, skip); return; }
    const lo = [x0, y0, z0], hi = [x1, y1, z1], names = 'xyz';
    // eight corner triples: corner index c (bits x,y,z), and inset variants per axis
    const id: number[] = [];
    for (let c = 0; c < 8; c++) for (let ax = 0; ax < 3; ax++) {
      const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1];
      const p = [0, 1, 2].map((k) => { const e = s[k] > 0 ? hi[k] : lo[k]; return k === ax ? e : e - (skip.includes(s[k] > 0 ? names[k].toUpperCase() : names[k]) ? 0 : s[k] * r); });
      const n = [0, 0, 0]; n[ax] = s[ax];
      id.push(this.vert(f, p[0], p[1], p[2], n[0], n[1], n[2], p[0] + p[2], p[1] + p[2] * 0.01));
    }
    const V = (c: number, ax: number) => id[c * 3 + ax];
    const off = (ax: number, pos: boolean) => skip.includes(pos ? names[ax].toUpperCase() : names[ax]);
    for (let ax = 0; ax < 3; ax++) {
      const bit = 1 << ax, b1 = 1 << ((ax + 1) % 3), b2 = 1 << ((ax + 2) % 3);
      for (const side of [0, bit]) {
        if (off(ax, !!side)) continue;
        this.triF(V(side, ax), V(side | b1, ax), V(side | b1 | b2, ax)); this.triF(V(side, ax), V(side | b1 | b2, ax), V(side | b2, ax));
        // edges along the remaining axis pairs
        const o2 = (ax + 1) % 3;
        for (const s2 of [0, b1]) {
          if (off(o2, !!s2)) continue;
          const c0 = side | s2, c1 = c0 | b2;
          this.triF(V(c0, ax), V(c0, o2), V(c1, o2)); this.triF(V(c0, ax), V(c1, o2), V(c1, ax));
        }
      }
    }
    for (let c = 0; c < 8; c++) this.triF(V(c, 0), V(c, 1), V(c, 2));
  }

  /** Tube through a polyline with rounded bends. */
  rod(f: Surf, pts: V3[], r: number, bend = 0.06, seg = 8, steps = 3) { this.pipe(f, fillet(pts, bend, steps), r, seg); }

  /** Disc facing along n. */
  dot(f: Surf, c: V3, n: V3, r: number, seg = 10, aspect = 1) {
    const N = norm(n), t = norm(cross(Math.abs(N[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], N)), b = cross(N, t);
    const c0 = this.vert(f, c[0], c[1], c[2], N[0], N[1], N[2], 0, 0);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, p = add(add(c, t, Math.cos(a) * r * aspect), b, Math.sin(a) * r);
      this.vert(f, p[0], p[1], p[2], N[0], N[1], N[2], Math.cos(a) * r, Math.sin(a) * r);
    }
    for (let i = 0; i < seg; i++) this.triF(c0, c0 + 1 + i, c0 + 1 + ((i + 1) % seg));
  }

  /** Copy a template, optionally mirrored in x. */
  place(src: MeshArrays, x: number, y: number, z: number, sx = 1, sz = 1) {
    const base = this.count, i0 = this.idx.n;
    this.copy(src, x, y, z);
    const n = src.pos.length / 3, P = this.pos.data, N = this.nrm.data;
    for (let i = 0; i < n; i++) {
      const o = (base + i) * 3;
      P[o] = x + src.pos[i * 3] * sx; P[o + 2] = z + src.pos[i * 3 + 2] * sz; N[o] *= sx; N[o + 2] *= sz;
      this.light.data[(base + i) * 4 + 3] = this.zone;
      this.col.data[(base + i) * 4 + 3] = Math.round(src.col[i * 4 + 3] * this.ao);
    }
    if (sx * sz < 0) { const I = this.idx.data; for (let i = i0; i < this.idx.n; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } }
  }

  /** Scale the colour and shift the roughness of vertices added since `from`. */
  vary(from: number, gain: number, rough = 0, warm = 0) {
    const C = this.col.data, S = this.surf.data, b8 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
    for (let i = from * 4; i < this.col.n; i += 4) {
      C[i] = b8(C[i] * (gain + warm)); C[i + 1] = b8(C[i + 1] * gain); C[i + 2] = b8(C[i + 2] * (gain - warm)); S[i + 1] = b8(S[i + 1] + rough * 255);
    }
  }

  /** Hang a template below (x, y, z), turned by `yaw` and swung by `swing` about the x axis. */
  hang(src: MeshArrays, x: number, y: number, z: number, yaw: number, swing: number, sway = 0) {
    const base = this.count;
    this.place(src, 0, 0, 0);
    const P = this.pos.data, N = this.nrm.data, cy = Math.cos(yaw), sy = Math.sin(yaw), cs = Math.cos(swing), ss = Math.sin(swing), cw = Math.cos(sway), sw = Math.sin(sway);
    const rot = (A: Float32Array, o: number, t: V3) => {
      let a = A[o] * cy + A[o + 2] * sy, b = A[o + 1], c = -A[o] * sy + A[o + 2] * cy;
      [b, c] = [b * cs - c * ss, b * ss + c * cs];
      [a, b] = [a * cw - b * sw, a * sw + b * cw];
      A[o] = a + t[0]; A[o + 1] = b + t[1]; A[o + 2] = c + t[2];
    };
    for (let i = base; i < this.count; i++) { rot(P, i * 3, [x, y, z]); rot(N, i * 3, [0, 0, 0]); }
  }

  /**
   * Grid over explicit coordinates in a plane, with smooth shading. `map` places (a, b) in space;
   * `nfn` may bend the normal.
   */
  lattice(f: Surf, as: number[], bs: number[], map: (a: number, b: number) => V3, n: V3, nfn?: (a: number, b: number) => V3) {
    const base = this.count, w = as.length;
    for (const b of bs) for (const a of as) { const p = map(a, b), m = nfn ? nfn(a, b) : n; this.vert(f, p[0], p[1], p[2], m[0], m[1], m[2], a, b); }
    for (let j = 1; j < bs.length; j++) for (let i = 1; i < w; i++) { const k = base + j * w + i; this.triF(k - w - 1, k - w, k); this.triF(k - w - 1, k, k - 1); }
  }

  /**
   * Moulded pad standing `d` proud of a plane: rounded outline with a rolled edge.
   * `c` is the centre on the plane, `R` and `U` span it, `n` points out.
   */
  pad(f: Surf, c: V3, R: V3, U: V3, n: V3, w: number, h: number, d: number, r: number, seg = 2) {
    const e = Math.min(d * 0.6, w * 0.2, h * 0.2), o = rrect(-w / 2, -h / 2, w / 2, h / 2, r, seg);
    const i = rrect(-w / 2 + e, -h / 2 + e, w / 2 - e, h / 2 - e, Math.max(0.004, r - e), seg);
    const at = ([a, b]: V2, k: number) => add(add(add(c, R, a), U, b), n, k);
    const base = this.count, N = o.length;
    for (let j = 0; j < N; j++) {
      const q = Math.floor(j / (seg + 1)), a = -Math.PI / 2 + (q + (j % (seg + 1)) / seg) * Math.PI / 2;
      const side = add(add([0, 0, 0], R, Math.cos(a)), U, Math.sin(a));
      const p0 = at(o[j], 0), p1 = at(o[j], d - e), p2 = at(i[j], d), m1 = norm(add(side, n, 0.5)), m2 = norm(add(n, side, 0.35));
      this.vert({ ...f, ao: (f.ao ?? 1) * 0.7 }, ...p0, ...side, o[j][0], o[j][1]);
      this.vert(f, ...p1, ...m1, o[j][0], o[j][1]);
      this.vert(f, ...p2, ...m2, i[j][0], i[j][1]);
    }
    const mid = this.vert(f, ...add(c, n, d), ...n, 0, 0);
    for (let j = 0; j < N; j++) {
      const A = base + j * 3, B = base + ((j + 1) % N) * 3;
      for (let k = 0; k < 2; k++) { this.triF(A + k, B + k, B + k + 1); this.triF(A + k, B + k + 1, A + k + 1); }
      this.triF(A + 2, B + 2, mid);
    }
  }
}

export function area(p: V2[]) { let a = 0; for (let i = 0; i < p.length; i++) { const A = p[i], B = p[(i + 1) % p.length]; a += A[0] * B[1] - B[0] * A[1]; } return a / 2; }

/** Round the interior corners of a polyline. */
export function fillet(pts: V3[], r: number, steps = 3): V3[] {
  if (r <= 0 || pts.length < 3) return pts;
  const out: V3[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = sub(pts[i - 1], pts[i]), b = sub(pts[i + 1], pts[i]);
    const la = Math.hypot(...a), lb = Math.hypot(...b), k = Math.min(r, la * 0.45, lb * 0.45);
    const A = add(pts[i], a, k / la), B = add(pts[i], b, k / lb);
    for (let s = 0; s <= steps; s++) { const t = s / steps; out.push(mix3(mix3(A, pts[i], t), mix3(pts[i], B, t), t)); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Rounded rectangle outline, CCW. */
export function rrect(x0: number, y0: number, x1: number, y1: number, r: number, seg = 3, top = r): V2[] {
  const C = [[x1 - r, y0 + r, -Math.PI / 2, r], [x1 - top, y1 - top, 0, top], [x0 + r, y1 - r, Math.PI / 2, r], [x0 + r, y0 + r, Math.PI, r]];
  const out: V2[] = [];
  for (const [cx, cy, a0, r] of C) for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * Math.PI / 2; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}

/** Textured rectangle centred at c; `right` runs along the viewer's right. */
export function decal(g: Geo, f: Surf, c: V3, right: V3, up: V3, w: number, h: number, n: V3, uv?: UV) {
  const p = (a: number, b: number) => add(add(c, right, (a * w) / 2), up, (b * h) / 2);
  g.q(f, p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), n, { uv });
}

function earcut(pts: V2[]): [number, number, number][] {
  const idx = pts.map((_, i) => i); if (area(pts) < 0) idx.reverse();
  const out: [number, number, number][] = [];
  const cr = (a: V2, b: V2, c: V2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (idx.length > 3 && guard++ < 2000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length], A = pts[ia], B = pts[ib], C = pts[ic];
      if (cr(A, B, C) <= 1e-10) continue;
      if (idx.some((k) => k !== ia && k !== ib && k !== ic && cr(A, B, pts[k]) >= 0 && cr(B, C, pts[k]) >= 0 && cr(C, A, pts[k]) >= 0)) continue;
      out.push([ia, ib, ic]); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  for (let i = 1; i + 1 < idx.length; i++) out.push([idx[0], idx[i], idx[i + 1]]);
  return out;
}
