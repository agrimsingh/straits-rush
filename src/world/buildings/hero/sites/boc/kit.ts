// Modelling helpers for the Bank of China site. Heights passed here are metres above ground.
import { Rng, orient, inset } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn, LOCAL, SIDES } from '../../api';
import { sculptMesh } from '../../sculpt/api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroRoom, HeroSurface, HeroWindow } from '../../api';

const O: Vec2 = [-106.6, -311.4];
const L = Math.hypot(30.4, 14.6);
const U: Vec2 = [30.4 / L, -14.6 / L];
const V: Vec2 = [-U[1], U[0]];

/** Site plan to world: u runs ENE along Boat Quay, v runs SSE toward Battery Road. */
export const W = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
export const ring = (pts: [number, number][]): Vec2[] => orient(pts.map(([u, v]) => W(u, v)));
/** Facade frame between two plan points, left to right seen from outside. */
export const F = (u0: number, v0: number, u1: number, v1: number): HeroFrame => frameOn(W(u0, v0), W(u1, v1));
export const shift = (f: HeroFrame, s: number, d = 0, len = f.len - s): HeroFrame => ({ o: [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d], t: f.t, n: f.n, len });
/** The same span seen from behind, at depth d. */
export const flip = (f: HeroFrame, d: number): HeroFrame => { const o = shift(f, f.len, d).o; return { o, t: [-f.t[0], -f.t[1]], n: [-f.n[0], -f.n[1]], len: f.len }; };
export const edges = (r: Vec2[]): HeroFrame[] => r.map((a, i) => frameOn(a, r[(i + 1) % r.length]));

export type Hole = [number, number, number, number]; // s0 h0 s1 h1
export const OUT = SIDES.outer, OUTB = SIDES.outer | SIDES.bottom, ALL = SIDES.all;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng;
  constructor(c: HeroCtx) { this.m = c.m; this.lod = c.lod; this.g = c.b[0]?.groundY ?? 4; this.rng = new Rng(1954); }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface) { this.m.use(s); return this; }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = OUT) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  reveal(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) { this.m.reveal(f, s0, this.g + h0, s1, this.g + h1, d0, d1); }
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3) { this.m.quad(a, b, c, d); }
  /** Face carrying one baked relief tile. */
  tile(f: HeroFrame, s: HeroSurface, s0: number, h0: number, s1: number, h1: number, d = 0) { this.m.use(s); this.rect(f, s0, h0, s1, h1, d); }
  tquad(s: HeroSurface, a: Vec3, b: Vec3, c: Vec3, d: Vec3) { this.m.use(s); this.m.quad(a, b, c, d); }
  /** Blender-modelled piece, shared between placements. */
  piece(name: string, surf: HeroSurface, f: HeroFrame, s: number, h: number, d = 0, scale: number | Vec3 = 1, mirror = false) {
    const mod = this.m.module(`${name}${mirror ? '~' : ''}${JSON.stringify(surf)}`, (q) => sculptMesh(q, `${name}.mesh`, surf, { f: LOCAL, mirror }));
    this.m.place(mod, f, s, this.g + h, d, { scale: typeof scale === 'number' ? [scale, scale, scale] : scale });
  }
  /** Smooth-shaded grid over a facade frame; `at` returns [s, h, d, ns, nh, nd]. */
  skin(f: HeroFrame, nu: number, nv: number, fn: (i: number, j: number) => number[]) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const [s, h, d, x, y, z] = fn(i, j);
      pos.push(this.p(f, s, h, d)); nn.push(nrm([f.t[0] * x + f.n[0] * z, y, f.t[1] * x + f.n[1] * z])); uv.push([s + d, h]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + nu + 1, g = crs(sub(pos[a + 1], pos[a]), sub(pos[b], pos[a]));
      if (g[0] * nn[a][0] + g[1] * nn[a][1] + g[2] * nn[a][2] >= 0) idx.push(a, a + 1, b + 1, a, b + 1, b); else idx.push(a, b + 1, a + 1, a, b, b + 1);
    }
    this.m.raw(pos, nn, uv, idx);
  }
  /** Box with every exposed front edge rounded. */
  soft(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, b = 0.05, sides: number = OUT) {
    if (!this.near) { this.box(f, s0, h0, d0, s1, h1, d1, sides); return; }
    b = Math.min(b, (s1 - s0) / 3, (h1 - h0) / 3, (d1 - d0) / 1.5);
    const L = sides & 4 ? b : 0, R = sides & 8 ? b : 0, U = sides & 16 ? b : 0, D = sides & 32 ? b : 0;
    if (L + R + U + D === 0) { this.box(f, s0, h0, d0, s1, h1, d1, sides); return; }
    this.rect(f, s0 + L, h0 + D, s1 - R, h1 - U, d1);
    this.box(f, s0, h0, d0, s1, h1, d1 - b, sides & ~1);
    const edge = (x: number, y: number, e: number) => {
      if (!e) return;
      const cs = x < 0 ? s0 + b : s1 - b, ch = y < 0 ? h0 + b : h1 - b;
      this.skin(f, 1, 2, (i, j) => {
        const a = (j / 2) * Math.PI / 2, o = Math.cos(a), q = Math.sin(a);
        // corners are mitred by running each end out along the diagonal
        const ext = b * o;
        const s = x ? cs + x * ext : i ? s1 - R + (R ? ext : 0) : s0 + L - (L ? ext : 0);
        const h = y ? ch + y * ext : i ? h1 - U + (U ? ext : 0) : h0 + D - (D ? ext : 0);
        return [s, h, d1 - b + q * b, x * o, y * o, q];
      });
    };
    edge(-1, 0, L); edge(1, 0, R); edge(0, 1, U); edge(0, -1, D);
  }
  /** Quad facing `toward`. */
  quadT(a: Vec3, b: Vec3, c: Vec3, d: Vec3, toward: Vec3) {
    const n = crs(sub(b, a), sub(d, a));
    if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0) this.m.quad(b, a, d, c); else this.m.quad(a, b, c, d);
  }
  polyT(pts: Vec3[], toward: Vec3) {
    let n: Vec3 = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])]; }
    this.m.poly(n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0 ? pts.slice().reverse() : pts);
  }
  /** Convex polygon in the facade plane. */
  shape(f: HeroFrame, pts: [number, number][], d: number) { this.polyT(pts.map(([s, h]) => this.p(f, s, h, d)), [f.n[0], 0, f.n[1]]); }
  /** Extruded convex facade-plane polygon. */
  slab(f: HeroFrame, pts: [number, number][], d0: number, d1: number) {
    this.shape(f, pts, d1);
    if (this.far) return;
    let cs = 0, ch = 0; for (const q of pts) { cs += q[0] / pts.length; ch += q[1] / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ms = (a[0] + b[0]) / 2 - cs, mh = (a[1] + b[1]) / 2 - ch;
      this.quadT(this.p(f, a[0], a[1], d0), this.p(f, b[0], b[1], d0), this.p(f, b[0], b[1], d1), this.p(f, a[0], a[1], d1), [f.t[0] * ms, mh, f.t[1] * ms]);
    }
  }
  /** Straight bar in the facade plane. */
  bar(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, w: number, d0: number, d1: number) {
    if (Math.abs(s0 - s1) < 1e-4) { this.box(f, s0 - w / 2, Math.min(h0, h1), d0, s0 + w / 2, Math.max(h0, h1), d1, 13); return; }
    if (Math.abs(h0 - h1) < 1e-4) { this.box(f, Math.min(s0, s1), h0 - w / 2, d0, Math.max(s0, s1), h0 + w / 2, d1, 49); return; }
    const l = Math.hypot(s1 - s0, h1 - h0), ns = (-(h1 - h0) / l) * w / 2, nh = ((s1 - s0) / l) * w / 2;
    const q: [number, number][] = [[s0 - ns, h0 - nh], [s1 - ns, h1 - nh], [s1 + ns, h1 + nh], [s0 + ns, h0 + nh]];
    this.quad(this.p(f, ...q[0], d1), this.p(f, ...q[1], d1), this.p(f, ...q[2], d1), this.p(f, ...q[3], d1));
    if (d1 - d0 > 1e-3 && this.near) {
      const t: Vec3 = [f.t[0] * ns, nh, f.t[1] * ns];
      this.quadT(this.p(f, ...q[0], d0), this.p(f, ...q[1], d0), this.p(f, ...q[1], d1), this.p(f, ...q[0], d1), [-t[0], -t[1], -t[2]]);
      this.quadT(this.p(f, ...q[3], d0), this.p(f, ...q[2], d0), this.p(f, ...q[2], d1), this.p(f, ...q[3], d1), t);
    }
  }
  /** Box with chamfered vertical front edges. */
  bevel(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, b = 0.08, sides: number = OUT) {
    if (!this.near || d1 - d0 < b * 1.5) { this.box(f, s0, h0, d0, s1, h1, d1, sides); return; }
    this.box(f, s0, h0, d0, s1, h1, d1 - b, 12);
    this.rect(f, s0 + b, h0, s1 - b, h1, d1);
    this.quad(this.p(f, s0, h0, d1 - b), this.p(f, s0 + b, h0, d1), this.p(f, s0 + b, h1, d1), this.p(f, s0, h1, d1 - b));
    this.quad(this.p(f, s1 - b, h0, d1), this.p(f, s1, h0, d1 - b), this.p(f, s1, h1, d1 - b), this.p(f, s1 - b, h1, d1));
    const r = (h: number) => [this.p(f, s0, h, d0), this.p(f, s1, h, d0), this.p(f, s1, h, d1 - b), this.p(f, s1 - b, h, d1), this.p(f, s0 + b, h, d1), this.p(f, s0, h, d1 - b)];
    if (sides & 16) this.polyT(r(h1), [0, 1, 0]);
    if (sides & 32) this.polyT(r(h0), [0, -1, 0]);
  }
  /** Swept moulding along a frame. Profile is [d, h] from bottom to top. Ends extend by `e`. */
  mould(f: HeroFrame, s0: number, s1: number, prof: [number, number][], e0 = 0, e1 = 0) {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [da, ha] = prof[i], [db, hb] = prof[i + 1];
      if (Math.abs(da - db) + Math.abs(ha - hb) < 1e-4) continue;
      this.quad(this.p(f, s0 - e0 * da, ha, da), this.p(f, s1 + e1 * da, ha, da), this.p(f, s1 + e1 * db, hb, db), this.p(f, s0 - e0 * db, hb, db));
    }
    if (this.near) for (const [s, e, k] of [[s0, e0, -1], [s1, e1, 1]] as const) {
      if (e !== 0) continue;
      for (let i = 0; i + 1 < prof.length; i++) {
        const [da, ha] = prof[i], [db, hb] = prof[i + 1], back = Math.min(0, prof[0][0], prof[prof.length - 1][0]);
        if (Math.abs(hb - ha) < 1e-4) continue;
        this.quadT(this.p(f, s, ha, back), this.p(f, s, ha, da), this.p(f, s, hb, db), this.p(f, s, hb, back), [f.t[0] * k, 0, f.t[1] * k]);
      }
    }
  }
  /** Moulding around a whole ring with mitred corners. */
  mouldRing(r: Vec2[], prof: [number, number][]) {
    const rings = prof.map(([d]) => (d === 0 ? r : inset(r, -d)));
    for (let i = 0; i + 1 < prof.length; i++) for (let k = 0; k < r.length; k++) {
      const j = (k + 1) % r.length, A = rings[i], B = rings[i + 1], ya = this.g + prof[i][1], yb = this.g + prof[i + 1][1];
      this.quad([A[k][0], ya, A[k][1]], [A[j][0], ya, A[j][1]], [B[j][0], yb, B[j][1]], [B[k][0], yb, B[k][1]]);
    }
  }
  /** Wall with rectangular openings left empty. */
  wall(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, holes: Hole[] = [], cuts: number[] = []) {
    // Splitting where a moulding covers the wall keeps buried vertices out of the visible span's baked light.
    const ys0 = this.near ? [h0, ...cuts.filter((y) => y > h0 + 0.01 && y < h1 - 0.01), h1] : [];
    if (ys0.length > 2) { for (let i = 0; i + 1 < ys0.length; i++) this.wall(f, s0, ys0[i], s1, ys0[i + 1], d, holes); return; }
    const hs = holes.filter((o) => o[2] > s0 && o[0] < s1 && o[3] > h0 && o[1] < h1);
    if (!hs.length) { this.rect(f, s0, h0, s1, h1, d); return; }
    const ys = [...new Set([h0, h1, ...hs.flatMap((o) => [o[1], o[3]])].filter((y) => y >= h0 && y <= h1).map((y) => +y.toFixed(4)))].sort((a, b) => a - b);
    let open: { a: number; b: number; y: number }[] = [];
    for (let i = 0; i + 1 < ys.length; i++) {
      const mid = (ys[i] + ys[i + 1]) / 2, cut = hs.filter((o) => o[1] < mid && o[3] > mid).sort((a, b) => a[0] - b[0]);
      const spans: [number, number][] = []; let x = s0;
      for (const o of cut) { if (o[0] > x + 1e-3) spans.push([x, o[0]]); x = Math.max(x, o[2]); }
      if (s1 > x + 1e-3) spans.push([x, s1]);
      const next: typeof open = [];
      for (const [a, b] of spans) {
        const j = open.findIndex((q) => Math.abs(q.a - a) < 1e-3 && Math.abs(q.b - b) < 1e-3);
        if (j >= 0) next.push(open.splice(j, 1)[0]); else next.push({ a, b, y: ys[i] });
      }
      for (const q of open) this.rect(f, q.a, q.y, q.b, ys[i], d);
      open = next;
    }
    for (const q of open) this.rect(f, q.a, q.y, q.b, h1, d);
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w); }
  cap(r: Vec2[], h: number, down = false, holes: Vec2[][] = []) { this.m.cap(r, this.g + h, down, holes); }
  prism(r: Vec2[], h0: number, h1: number, top = true, bottom = false) { this.m.prism(r, this.g + h0, this.g + h1, top, bottom); }
  /** Plan-aligned box. */
  block(u0: number, v0: number, u1: number, v1: number, h0: number, h1: number, top = true) { this.prism(ring([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]), h0, h1, top); }
  cyl(x: number, z: number, r: number, h0: number, h1: number, seg = 12, r1 = r, top = true) { this.m.cyl(x, z, r, this.g + h0, this.g + h1, seg, r1, top); }
  /** Lathe from [r, h] pairs. */
  lathe(x: number, z: number, prof: [number, number][], seg = 12) {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [ra, ha] = prof[i], [rb, hb] = prof[i + 1];
      if (hb - ha > 1e-4) this.cyl(x, z, Math.max(ra, 0.002), ha, hb, seg, rb, i + 2 === prof.length);
      else if (rb > ra) this.m.cap(Array.from({ length: seg }, (_, k) => [x + Math.cos((k / seg) * 6.2832) * rb, z + Math.sin((k / seg) * 6.2832) * rb] as Vec2), this.g + ha, true);
      else if (ra > rb) this.m.cap(Array.from({ length: seg }, (_, k) => [x + Math.cos((k / seg) * 6.2832) * ra, z + Math.sin((k / seg) * 6.2832) * ra] as Vec2), this.g + ha);
    }
  }
  /** Smooth ellipsoid, optionally lumpy. */
  blob(c: Vec3, rx: number, ry: number, rz: number, seg = 8, lump = 0, rot = 0) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], rows = Math.max(3, seg >> 1), cs = Math.cos(rot), sn = Math.sin(rot);
    const jit = Array.from({ length: (rows + 1) * seg }, () => 1 + (this.rng.next() - 0.5) * lump);
    for (let i = 0; i <= rows; i++) for (let k = 0; k <= seg; k++) {
      const th = (i / rows) * Math.PI, ph = (k / seg) * Math.PI * 2, j = i === 0 || i === rows ? 1 : jit[i * seg + (k % seg)];
      const x = Math.sin(th) * Math.cos(ph), y = -Math.cos(th), z = -Math.sin(th) * Math.sin(ph);
      const ex = x * rx * j, ez = z * rz * j, n = nrm([x / rx, y / ry, z / rz]);
      pos.push([c[0] + ex * cs - ez * sn, c[1] + y * ry * j, c[2] + ex * sn + ez * cs]); nn.push([n[0] * cs - n[2] * sn, n[1], n[0] * sn + n[2] * cs]); uv.push([(k / seg) * 6.28 * rx, (i / rows) * 3.14 * ry]);
    }
    for (let i = 0; i < rows; i++) for (let k = 0; k < seg; k++) { const a = i * (seg + 1) + k, b = a + seg + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
    this.m.raw(pos, nn, uv, idx);
  }
  /** Loose leaves scattered over an ellipsoid. */
  leaves(c: Vec3, rx: number, ry: number, rz: number, n: number, size: number) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], r = this.rng;
    for (let i = 0; i < n; i++) {
      const y = r.range(-0.85, 1), a = r.next() * 6.2832, q = Math.sqrt(1 - y * y), dep = r.range(0.8, 1.05);
      const o: Vec3 = [Math.cos(a) * q, y, Math.sin(a) * q];
      const m: Vec3 = [c[0] + o[0] * rx * dep, c[1] + o[1] * ry * dep, c[2] + o[2] * rz * dep];
      const t = nrm([o[0] + r.range(-1, 1), o[1] + r.range(-1, 1), o[2] + r.range(-1, 1)]), w = nrm(crs(o, t));
      const L = size * r.range(0.7, 1.3), Wd = L * 0.5, nrml = nrm([o[0], o[1] + 0.3, o[2]]), b = pos.length, u0 = r.next() * 3, v0 = r.next() * 3;
      for (const [s, e] of [[-1, 0], [0, -1], [1, 0], [0, 1]]) {
        pos.push([m[0] + t[0] * s * L + w[0] * e * Wd, m[1] + t[1] * s * L + w[1] * e * Wd, m[2] + t[2] * s * L + w[2] * e * Wd]); nn.push(nrml); uv.push([u0 + s * L, v0 + e * Wd]);
      }
      const g = crs(sub(pos[b + 1], pos[b]), sub(pos[b + 3], pos[b]));
      if (g[0] * o[0] + g[1] * o[1] + g[2] * o[2] > 0) idx.push(b, b + 1, b + 2, b, b + 2, b + 3); else idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    this.m.raw(pos, nn, uv, idx);
  }
  /** Round rod between two points. */
  rod(a: Vec3, b: Vec3, r: number, seg = 6) {
    const t = nrm(sub(b, a)), u = nrm(crs(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = crs(t, u);
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], len = Math.hypot(...sub(b, a));
    for (let k = 0; k <= seg; k++) {
      const an = (k / seg) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), n: Vec3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      pos.push([a[0] + n[0] * r, a[1] + n[1] * r, a[2] + n[2] * r], [b[0] + n[0] * r, b[1] + n[1] * r, b[2] + n[2] * r]); nn.push(n, n); uv.push([an * r, 0], [an * r, len]);
      if (k < seg) { const i = k * 2; idx.push(i, i + 2, i + 3, i, i + 3, i + 1); }
    }
    this.m.raw(pos, nn, uv, idx);
  }
  sign(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, text: string, color: Hex, glow = 0.15, font: 'sans' | 'serif' | 'condensed' = 'sans', weight = 700) {
    this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, { text, color, glow, font, weight });
  }
  light(pos: Vec3, color: Hex, intensity: number, range: number, dir?: Vec3, cone?: number, live = false, spill = true) {
    if (this.far) return;
    this.m.light({ pos, color, intensity, range, ...(dir ? { dir: nrm(dir), cone } : {}), ...(live && this.near ? { live } : {}), ...(spill ? {} : { spill }) });
  }
}

// ---------- night lighting ----------
const KELVINS = [2700, 3000, 3500, 4000, 4000, 4500, 5000, 5500];
export interface Zone { seed: number; share: number; tint: Hex; reflect: number; rooms: HeroRoom[]; grade?: HeroWindow['grade']; blinds?: number; vary?: number }
const hash = (a: number, b: number, c: number) => new Rng((Math.imul(a + 11, 73856093) ^ Math.imul(b + 7, 19349663) ^ Math.imul(c + 3, 83492791)) >>> 0);

/** One room's glazing. Tenants occupy runs of floors; lit rooms cluster within a floor. */
export function room(z: Zone, floor: number, col: number): HeroWindow {
  const t = hash(z.seed, Math.floor(floor / 3), 0), kelvin = t.pick(KELVINS), kind = t.pick(z.rooms), busy = t.chance(0.45);
  const fl = hash(z.seed, floor, 1), on = fl.chance(busy ? Math.min(0.9, z.share * 3.2) : z.share * 0.6);
  const cl = hash(z.seed, floor, 2 + Math.floor(col / 3)), r = hash(z.seed, floor, 100 + col);
  const lit = on && cl.chance(0.6) && r.chance(0.85) ? +r.range(0.35, 1).toFixed(2) : r.chance(0.012) ? 0.3 : 0;
  const blind = r.chance(z.blinds ?? 0.45) ? +r.range(0.35, 0.9).toFixed(2) : 0;
  const odd = z.vary && r.chance(z.vary) ? r.pick([0.7, 1.35, 1.6]) : 1;
  return { room: kind, tint: z.tint, lit, kelvin: r.chance(0.15) ? r.pick(KELVINS) : kelvin, blind, seed: r.int(1, 99999), reflect: odd === 1 ? z.reflect : Math.min(1, z.reflect * odd), ...(z.grade ? { grade: odd === 1 ? z.grade : { ...z.grade, gain: (z.grade.gain ?? 1) * odd } } : {}) };
}
export function farRoom(z: Zone, cw: number, ch: number, seed: number, frame: [number, number] = [0.2, 0.3], bars: [number, number] = [1, 1]): HeroWindow {
  return { room: z.rooms[0], tint: z.tint, lit: 0.7, kelvin: 4200, blind: 0.3, seed, reflect: z.reflect, cell: [cw, ch], litShare: z.share, frame, frameColor: '#ecece8', bars, ...(z.grade ? { grade: z.grade } : {}) };
}
