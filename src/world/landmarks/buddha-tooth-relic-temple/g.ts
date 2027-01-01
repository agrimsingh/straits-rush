// Low-level emitter over MeshBuilder with its own yaw-only frame and per-vertex shading state.
import type { DetailTier, Lod, MeshBuilder, Surface, Vec2, Vec3 } from '../_kit/kit';

export type P = readonly [number, number, number];
export type Fn = (x: number, y: number, z: number) => number;
/** A night fixture recorded while building, in landmark coordinates. */
export interface Fixture { kind: 'up' | 'eave' | 'down' | 'walk'; p: Vec3; t: Vec3; q?: Vec3; k: number }

export class G {
  readonly lod: Lod;
  /** frame: origin and the world direction of local +X */
  ox = 0; oy = 0; oz = 0; c = 1; s = 0;
  ao = 1; li = 0.3; ph = 0; tint = 1;
  aoF: Fn | null = null; liF: Fn | null = null;
  fx: Fixture[] | null = null;
  twins: Map<Surface, Surface> | null = null;
  /** Swap a small isolated member to its unbaked twin, so it costs no lightmap space. */
  pick(s: Surface, w: number, l: number) { return this.twins && (Math.min(w, l) < 0.35 || w * l < 0.6) ? this.twins.get(s) ?? s : s; }
  private cur?: Surface;
  private stack: number[][] = [];
  private seed = 1;

  constructor(readonly b: MeshBuilder) { this.lod = b.lod; }
  run(fn: () => void) {
    this.cur = undefined;
    this.b.shade({ ao: () => this.ao, glow: () => this.li, phase: () => this.ph, tint: () => this.tint }, fn);
  }
  get near() { return this.lod === 0; }
  /** Extra geometry for a higher quality tier, in the current frame and shading. */
  more(tier: DetailTier, fn: (d: G) => void) {
    if (this.lod !== 0 || !this.b.atLeast(tier)) return;
    this.b.detail(tier, (m) => {
      const d = new G(m);
      d.ox = this.ox; d.oy = this.oy; d.oz = this.oz; d.c = this.c; d.s = this.s;
      d.ao = this.ao; d.li = this.li; d.ph = this.ph; d.tint = this.tint; d.aoF = this.aoF; d.liF = this.liF;
      d.run(() => fn(d));
    }, { light: 'none' });
  }
  rand() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  // ---- frames ----
  push(x: number, y: number, z: number, rot = 0) {
    this.stack.push([this.ox, this.oy, this.oz, this.c, this.s]);
    const wx = this.ox + x * this.c + z * this.s, wz = this.oz - x * this.s + z * this.c;
    this.ox = wx; this.oz = wz; this.oy += y;
    if (rot) { const c = Math.cos(rot), s = Math.sin(rot), C = this.c * c - this.s * s; this.s = this.s * c + this.c * s; this.c = C; }
    return this;
  }
  pop() { [this.ox, this.oy, this.oz, this.c, this.s] = this.stack.pop()!; return this; }
  at(x: number, y: number, z: number, rot: number, fn: () => void) { this.push(x, y, z, rot); fn(); this.pop(); }
  /** Frame with origin at a and +x toward b; +z points outward on a CCW ring. */
  along(a: Vec2, b: Vec2, y: number, fn: (len: number) => void) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    this.at(a[0], y, a[1], Math.atan2(-dz, dx), () => fn(Math.hypot(dx, dz)));
  }
  world(x: number, y: number, z: number): Vec3 { return [this.ox + x * this.c + z * this.s, this.oy + y, this.oz - x * this.s + z * this.c]; }

  /** Record a fixture at a point of the current frame, aimed at another. */
  light(kind: Fixture['kind'], k: number, p: P, t: P, q?: P) {
    if (this.fx && k > 0.05) this.fx.push({ kind, k, p: this.world(...p), t: this.world(...t), q: q && this.world(...q) });
  }

  /** Run kit primitives in the current frame. */
  kit(fn: (b: MeshBuilder) => void) {
    const b = this.b;
    b.save().translate(this.ox, this.oy, this.oz).rotateY(Math.atan2(this.s, this.c));
    fn(b); b.restore(); this.cur = undefined;
  }

  // ---- vertices ----
  use(s: Surface) { if (s !== this.cur) { this.b.begin(s); this.cur = s; } return this; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number) {
    const a0 = this.ao, l0 = this.li;
    if (this.aoF) this.ao = a0 * this.aoF(x, y, z);
    if (this.liF) this.li = l0 * this.liF(x, y, z);
    const { c, s } = this;
    const i = this.b.vert(this.ox + x * c + z * s, this.oy + y, this.oz - x * s + z * c, nx * c + nz * s, ny, -nx * s + nz * c, u, w);
    this.ao = a0; this.li = l0;
    return i;
  }
  tri(a: number, b: number, c: number) { this.b.tri(a, b, c); }
  q(a: number, b: number, c: number, d: number) { this.b.tri(a, b, c); this.b.tri(a, c, d); }

  /** Rectangle facing +z. */
  front(s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, uv?: readonly number[]) {
    this.use(s);
    const [u0, v0, u1, v1] = uv ?? [x0, y0, x1, y1];
    this.q(this.v(x0, y0, z, 0, 0, 1, u0, v0), this.v(x1, y0, z, 0, 0, 1, u1, v0), this.v(x1, y1, z, 0, 0, 1, u1, v1), this.v(x0, y1, z, 0, 0, 1, u0, v1));
  }
  back(s: Surface, x0: number, x1: number, y0: number, y1: number, z: number) {
    this.use(s);
    this.q(this.v(x1, y0, z, 0, 0, -1, -x1, y0), this.v(x0, y0, z, 0, 0, -1, -x0, y0), this.v(x0, y1, z, 0, 0, -1, -x0, y1), this.v(x1, y1, z, 0, 0, -1, -x1, y1));
  }
  side(s: Surface, x: number, y0: number, y1: number, z0: number, z1: number, sx: number) {
    this.use(s);
    const a = sx > 0 ? z1 : z0, b = sx > 0 ? z0 : z1;
    this.q(this.v(x, y0, a, sx, 0, 0, a, y0), this.v(x, y0, b, sx, 0, 0, b, y0), this.v(x, y1, b, sx, 0, 0, b, y1), this.v(x, y1, a, sx, 0, 0, a, y1));
  }
  flat(s: Surface, x0: number, x1: number, z0: number, z1: number, y: number, up = true) {
    this.use(s);
    const n = up ? 1 : -1, a = up ? z1 : z0, b = up ? z0 : z1;
    this.q(this.v(x0, y, a, 0, n, 0, x0, a), this.v(x1, y, a, 0, n, 0, x1, a), this.v(x1, y, b, 0, n, 0, x1, b), this.v(x0, y, b, 0, n, 0, x0, b));
  }
  /** Box. Faces omitted by default when flagged: skip letters f k(back) l r t b. */
  box(s: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, skip = '') {
    const d = [x1 - x0, y1 - y0, z1 - z0].sort((a, b) => a - b);
    s = this.pick(s, d[1], d[2]);
    if (!skip.includes('f')) this.front(s, x0, x1, y0, y1, z1);
    if (!skip.includes('k')) this.back(s, x0, x1, y0, y1, z0);
    if (!skip.includes('l')) this.side(s, x0, y0, y1, z0, z1, -1);
    if (!skip.includes('r')) this.side(s, x1, y0, y1, z0, z1, 1);
    if (!skip.includes('t')) this.flat(s, x0, x1, z0, z1, y1, true);
    if (!skip.includes('b')) this.flat(s, x0, x1, z0, z1, y0, false);
  }
  /** Timber member on a wall: front face with chamfered long edges. Runs along its longer side. */
  bar(s: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    s = this.pick(s, x1 - x0, y1 - y0);
    const horiz = x1 - x0 > y1 - y0, c = Math.min(0.025, (horiz ? y1 - y0 : x1 - x0) / 4, (z1 - z0) / 2), zc = z1 - c;
    if (horiz) {
      this.front(s, x0, x1, y0 + c, y1 - c, z1);
      this.quad(s, [x0, y1 - c, z1], [x1, y1 - c, z1], [x1, y1, zc], [x0, y1, zc]);
      this.quad(s, [x0, y0, zc], [x1, y0, zc], [x1, y0 + c, z1], [x0, y0 + c, z1]);
      this.flat(s, x0, x1, z0, zc, y1); this.flat(s, x0, x1, z0, zc, y0, false);
    } else {
      this.front(s, x0 + c, x1 - c, y0, y1, z1);
      this.quad(s, [x1 - c, y0, z1], [x1, y0, zc], [x1, y1, zc], [x1 - c, y1, z1]);
      this.quad(s, [x0, y0, zc], [x0 + c, y0, z1], [x0 + c, y1, z1], [x0, y1, zc]);
      this.side(s, x0, y0, y1, z0, zc, -1); this.side(s, x1, y0, y1, z0, zc, 1);
    }
  }
  /** Cheaper member: front and the two long sides. */
  strip(s: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    s = this.pick(s, x1 - x0, y1 - y0);
    this.box(s, x0, x1, y0, y1, z0, z1, x1 - x0 > y1 - y0 ? 'klr' : 'ktb');
  }
  /** Inward faces of an opening cut into the wall from z0 (back) to z1 (face). */
  reveal(s: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    s = this.pick(s, z1 - z0, 9);
    this.side(s, x0, y0, y1, z0, z1, 1); this.side(s, x1, y0, y1, z0, z1, -1);
    this.flat(s, x0, x1, z0, z1, y1, false); this.flat(s, x0, x1, z0, z1, y0);
  }
  /** Wall rectangle with one rectangular hole. */
  holed(s: Surface, x0: number, x1: number, y0: number, y1: number, a: number, b: number, c: number, d: number, z: number) {
    if (a > x0 + 1e-3) this.front(s, x0, a, y0, y1, z);
    if (b < x1 - 1e-3) this.front(s, b, x1, y0, y1, z);
    if (c > y0 + 1e-3) this.front(s, a, b, y0, c, z);
    if (d < y1 - 1e-3) this.front(s, a, b, d, y1, z);
  }
  /** Box centred on x. */
  cbox(s: Surface, x: number, w: number, y0: number, y1: number, z0: number, z1: number, skip = 'k') {
    this.box(s, x - w / 2, x + w / 2, y0, y1, z0, z1, skip);
  }
  /** Flat quad with arbitrary corners, counter-clockwise from the front. */
  quad(s: Surface, A: P, B: P, C: P, D: P, uv?: readonly number[]) {
    let nx = (C[1] - A[1]) * (D[2] - B[2]) - (C[2] - A[2]) * (D[1] - B[1]);
    let ny = (C[2] - A[2]) * (D[0] - B[0]) - (C[0] - A[0]) * (D[2] - B[2]);
    let nz = (C[0] - A[0]) * (D[1] - B[1]) - (C[1] - A[1]) * (D[0] - B[0]);
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const L = uv ? 0 : Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), H = uv ? 0 : Math.hypot(D[0] - A[0], D[1] - A[1], D[2] - A[2]);
    const [u0, v0, u1, v1] = uv ?? [0, 0, L, H];
    this.use(s);
    this.q(this.v(A[0], A[1], A[2], nx, ny, nz, u0, v0), this.v(B[0], B[1], B[2], nx, ny, nz, u1, v0),
      this.v(C[0], C[1], C[2], nx, ny, nz, u1, v1), this.v(D[0], D[1], D[2], nx, ny, nz, u0, v1));
  }
  /** Double-sided quad. */
  quad2(s: Surface, A: P, B: P, C: P, D: P) { this.quad(s, A, B, C, D); this.quad(s, B, A, D, C); }
  triangle(s: Surface, A: P, B: P, C: P) {
    this.use(s);
    const e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    let nx = e[1] * f[2] - e[2] * f[1], ny = e[2] * f[0] - e[0] * f[2], nz = e[0] * f[1] - e[1] * f[0];
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.tri(this.v(A[0], A[1], A[2], nx, ny, nz, A[0], A[1]), this.v(B[0], B[1], B[2], nx, ny, nz, B[0], B[1]), this.v(C[0], C[1], C[2], nx, ny, nz, C[0], C[1]));
  }
  /** Vertical round shaft; a0..a1 in radians around y, 0 = +z. */
  cyl(s: Surface, x: number, z: number, y0: number, y1: number, r: number, seg = 8, r1 = r, a0 = 0, a1 = Math.PI * 2, rows = 1) {
    s = this.pick(s, r * (a1 - a0), y1 - y0);
    this.use(this.pick(s, r * (a1 - a0), y1 - y0));
    let prev: number[] = [];
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, y = y0 + (y1 - y0) * t, rr = r + (r1 - r) * t, cur: number[] = [];
      for (let i = 0; i <= seg; i++) {
        const a = a0 + ((a1 - a0) * i) / seg, sx = Math.sin(a), cz = Math.cos(a);
        cur.push(this.v(x + sx * rr, y, z + cz * rr, sx, (r - r1) / (y1 - y0), cz, a * r + x, y));
        if (j && i) this.q(prev[i - 1], prev[i], cur[i], cur[i - 1]);
      }
      prev = cur;
    }
  }
  /** Lathe from [r, y] pairs. */
  lathe(s: Surface, x: number, y: number, z: number, prof: readonly (readonly [number, number])[], seg = 8) {
    for (let i = 0; i < prof.length - 1; i++) {
      const [r0, h0] = prof[i], [r1, h1] = prof[i + 1];
      if (Math.abs(h1 - h0) < 1e-4) continue;
      if (h1 > h0) this.cyl(s, x, z, y + h0, y + h1, r0, seg, r1);
      else {
        this.use(this.pick(s, 0, 0));
        let pa = -1, pb = -1;
        for (let k = 0; k <= seg; k++) {
          const a = (k / seg) * Math.PI * 2, sx = Math.sin(a), cz = Math.cos(a), ny = (r1 - r0) / (h0 - h1);
          const A = this.v(x + sx * r0, y + h0, z + cz * r0, -sx, ny, -cz, a, h0), B = this.v(x + sx * r1, y + h1, z + cz * r1, -sx, ny, -cz, a, h1);
          if (k) this.q(pa, A, B, pb);
          pa = A; pb = B;
        }
      }
    }
  }
  blob(s: Surface, x: number, y: number, z: number, rx: number, ry: number, rz: number, nu = 6, nv = 4, lump = 0) {
    s = this.pick(s, rx * 2, ry * 2);
    this.use(s);
    let prev: number[] = [];
    const o = x * 1.3 + z;
    for (let j = 0; j <= nv; j++) {
      const t = (j / nv - 0.5) * Math.PI, cur: number[] = [];
      for (let i = 0; i <= nu; i++) {
        const a = (i / nu) * Math.PI * 2, nx = Math.cos(t) * Math.sin(a), ny = Math.sin(t), nz = Math.cos(t) * Math.cos(a);
        const k = 1 + lump * Math.sin(a * 3 + t * 4 + o);
        cur.push(this.v(x + nx * rx * k, y + ny * ry * k, z + nz * rz * k, nx, ny, nz, a * rx + x, t * ry + z));
        if (j && i) this.q(prev[i - 1], prev[i], cur[i], cur[i - 1]);
      }
      prev = cur;
    }
  }
  /** Smooth closed loft through horizontal elliptical rings [y, rx, rz, cx, cz]. */
  loft(s: Surface, rings: readonly (readonly [number, number, number, number?, number?])[], seg = 12, fold = 0) {
    s = this.pick(s, 0, 0); this.use(s);
    let prev: number[] = [];
    rings.forEach(([y, rx, rz, cx = 0, cz = 0], j) => {
      const a0 = rings[Math.max(0, j - 1)], a1 = rings[Math.min(rings.length - 1, j + 1)];
      const ny = (a0[1] - a1[1]) / Math.max(0.01, a1[0] - a0[0]), cur: number[] = [];
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, sx = Math.sin(a), cz2 = Math.cos(a), k = 1 + fold * Math.sin(a * 7 + y * 5);
        const l = Math.hypot(sx, ny, cz2);
        cur.push(this.v(cx + sx * rx * k, y, cz + cz2 * rz * k, sx / l, ny / l, cz2 / l, a * 0.3, y));
        if (j && i) this.q(prev[i - 1], prev[i], cur[i], cur[i - 1]);
      }
      prev = cur;
    });
  }
  /** Beam of rectangular section along a path, kept upright. */
  beam(s: Surface, pts: readonly P[], w: number, h: number, top = true, bottom = false, cap = false) {
    s = this.pick(s, Math.max(w, h), 9);
    const n = pts.length;
    const L: P[] = [], R: P[] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[2] - a[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const p = pts[i];
      L.push([p[0] + (dz * w) / 2, p[1], p[2] - (dx * w) / 2]); R.push([p[0] - (dz * w) / 2, p[1], p[2] + (dx * w) / 2]);
    }
    const up = (p: P): P => [p[0], p[1] + h, p[2]];
    for (let i = 0; i < n - 1; i++) {
      this.quad(s, R[i], R[i + 1], up(R[i + 1]), up(R[i]));
      this.quad(s, L[i + 1], L[i], up(L[i]), up(L[i + 1]));
      if (top) this.quad(s, up(R[i]), up(R[i + 1]), up(L[i + 1]), up(L[i]));
      if (bottom) this.quad(s, L[i], L[i + 1], R[i + 1], R[i]);
    }
    if (cap) {
      this.quad(s, L[0], R[0], up(R[0]), up(L[0]));
      this.quad(s, R[n - 1], L[n - 1], up(L[n - 1]), up(R[n - 1]));
    }
  }
  /** Extrude a convex 2D outline [x, y] (CCW) between z0 and z1. */
  plate(s: Surface, pts: readonly Vec2[], z0: number, z1: number) {
    s = this.pick(s, 0, 0);
    for (let i = 1; i < pts.length - 1; i++) {
      const A = pts[0], B = pts[i], C = pts[i + 1];
      this.triangle(s, [A[0], A[1], z1], [B[0], B[1], z1], [C[0], C[1], z1]);
      this.triangle(s, [A[0], A[1], z0], [C[0], C[1], z0], [B[0], B[1], z0]);
    }
    for (let i = 0; i < pts.length; i++) {
      const A = pts[i], B = pts[(i + 1) % pts.length];
      this.quad(s, [A[0], A[1], z0], [B[0], B[1], z0], [B[0], B[1], z1], [A[0], A[1], z1]);
    }
  }
}

/** Packed opening sizes for the shader. */
export const packWin = (hw: number, hh: number, seed: number) => Math.min(127, Math.round(hw * 20)) + 128 * Math.min(127, Math.round(hh * 20)) + 16384 * (seed % 500);
export const packDoor = (hw: number, h: number, seed: number) => Math.min(255, Math.round(hw * 20)) + 256 * Math.min(255, Math.round(h * 20)) + 65536 * (seed % 200);
