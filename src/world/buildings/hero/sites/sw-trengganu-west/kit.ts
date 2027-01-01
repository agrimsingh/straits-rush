// Modelling helpers for the Royal at Chinatown block. Heights passed here are metres above ground.
import { Rng, orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn, LOCAL, SIDES } from '../../api';
import type { HeroFrame, HeroMesh, HeroModule, HeroPlaceOpts, HeroSign, HeroSurface, HeroWindow } from '../../api';

// Site plan shared with the opera house opposite: u runs east along Smith Street from its corner, v runs along Trengganu Street toward Temple Street.
const O: Vec2 = [-1008.4, 58.2];
const L = Math.hypot(27.6, 15.1);
const U: Vec2 = [27.6 / L, 15.1 / L];
const V: Vec2 = [U[1], -U[0]];

export const W = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
export const ring = (pts: [number, number][]): Vec2[] => orient(pts.map(([u, v]) => W(u, v)));
/** Facade frame between two plan points, left to right seen from outside. */
export const F = (u0: number, v0: number, u1: number, v1: number): HeroFrame => frameOn(W(u0, v0), W(u1, v1));
export const shift = (f: HeroFrame, s: number, d = 0, len = f.len - s): HeroFrame => ({ o: [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d], t: f.t, n: f.n, len });
/** Frame turned by `deg` about (s, d); positive turns the normal toward +s. */
export const turn = (f: HeroFrame, s: number, d: number, deg: number, len = 1): HeroFrame => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), q = Math.sin(a);
  const t: Vec2 = [f.t[0] * c - f.n[0] * q, f.t[1] * c - f.n[1] * q];
  return { o: shift(f, s, d).o, t, n: [-t[1], t[0]], len };
};
export const dir = (f: HeroFrame, s: number, h: number, d: number): Vec3 => [f.t[0] * s + f.n[0] * d, h, f.t[1] * s + f.n[1] * d];
export type Hole = [number, number, number, number]; // s0 h0 s1 h1
export const OUT = SIDES.outer, ALL = SIDES.all;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng;
  /** While set, surfaces are marked as interior. */
  indoor = 0;
  constructor(m: HeroMesh, lod: 0 | 1 | 2, g: number, seed = 1888) { this.m = m; this.lod = lod; this.g = g; this.rng = new Rng(seed); }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface) { this.m.use(this.indoor && s.mat !== 'glass-clear' && s.mat !== 'emissive' ? { ...s, wear: 0, indoor: this.indoor } : s); return this; }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = OUT) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  reveal(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) { this.m.reveal(f, s0, this.g + h0, s1, this.g + h1, d0, d1); }
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3) { this.m.quad(a, b, c, d); }
  /** Quad facing `toward`. */
  quadT(a: Vec3, b: Vec3, c: Vec3, d: Vec3, toward: Vec3) {
    const n = crs(sub(c, a), sub(d, b));
    if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0) this.m.quad(b, a, d, c); else this.m.quad(a, b, c, d);
  }
  polyT(pts: Vec3[], toward: Vec3) {
    let n: Vec3 = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])]; }
    this.m.poly(n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0 ? pts.slice().reverse() : pts);
  }
  /** Upward roof face whose first edge a→b is the eave; d may equal c for a hip end. */
  slope(a: Vec3, b: Vec3, c: Vec3, d: Vec3) {
    const n = crs(sub(b, a), sub(c, a)), [p, q, r, s] = n[1] < 0 ? [b, a, d, c] : [a, b, c, d];
    if (Math.hypot(...sub(r, s)) < 0.01) this.m.poly([p, q, r]); else this.m.quad(p, q, r, s);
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
  /** Arching two-sided leaf from `o` toward angle `a`. */
  frond(o: Vec3, a: number, reach: number, w: number, lift: number, droop: number) {
    const c = Math.cos(a), n = Math.sin(a);
    const P = (t: number, s: number): Vec3 => [o[0] + c * reach * t - n * s, o[1] + lift * t - droop * t * t, o[2] + n * reach * t + c * s];
    const pos = [P(0, 0), P(0.35, -w), P(0.35, w), P(0.7, -w * 0.7), P(0.7, w * 0.7), P(1, 0)];
    const uv: Vec2[] = [[0, 0], [-w, 0.2], [w, 0.2], [-w, 0.4], [w, 0.4], [0, 0.6]];
    const up = nrm([c * 0.5, 1, n * 0.5]), dn = nrm([c * 0.6, -0.3, n * 0.6]);
    const g = crs(sub(pos[1], pos[0]), sub(pos[2], pos[0]));
    const A = [0, 1, 2, 1, 3, 4, 1, 4, 2, 3, 5, 4], B = [0, 2, 1, 1, 4, 3, 1, 2, 4, 3, 4, 5];
    const [F1, F2] = g[1] > 0 ? [A, B] : [B, A];
    this.m.raw([...pos, ...pos], [...pos.map(() => up), ...pos.map(() => dn)], [...uv, ...uv], [...F1, ...F2.map((i) => i + 6)]);
  }
  /** Heap of small rounded pieces. */
  heap(pts: Vec3[], r: number, tall = 0.9, seg = 5) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (const c of pts) {
      const b = pos.length, a0 = this.rng.next() * 1.57, rr = r * this.rng.range(0.88, 1.12);
      const add = (x: number, y: number, z: number) => { pos.push([c[0] + x * rr, c[1] + y * rr * tall, c[2] + z * rr]); nn.push(nrm([x, y + 0.2, z])); uv.push([c[0] + x * rr, c[2] + z * rr + y * rr]); };
      add(0, 1, 0);
      for (const [q, y] of [[0.85, 0.5], [0.95, -0.35]]) for (let k = 0; k < seg; k++) { const t = a0 + (k / seg) * 6.2832; add(Math.cos(t) * q, y, -Math.sin(t) * q); }
      for (let k = 0; k < seg; k++) { const i = b + 1 + k, j = b + 1 + ((k + 1) % seg); idx.push(b, i, j, i, i + seg, j + seg, i, j + seg, j); }
    }
    this.m.raw(pos, nn, uv, idx);
  }
  /** Ledge with chamfered front edges. */
  ledge(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, b = 0.025) {
    if (!this.near) { this.box(f, s0, h0, d0, s1, h1, d1, 61); return; }
    b = Math.min(b, (h1 - h0) / 3, (d1 - d0) / 2);
    this.ext(f, s0, s1, [[d0, h0], [d1 - b, h0], [d1, h0 + b], [d1, h1 - b], [d1 - b, h1], [d0, h1]]);
  }
  /** Sagging cable between two points. */
  cable(a: Vec3, b: Vec3, sag: number, r = 0.012, n = 4) {
    const at = (t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < n; i++) this.rod(at(i / n), at((i + 1) / n), r, 3);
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
  sign(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, text: string, color: Hex, glow = 0.5, font: HeroSign['font'] = 'sans', weight = 700, vertical = false) {
    this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, { text, color, glow, font, weight, ...(vertical ? { vertical } : {}) });
  }
  /** Fixtures stay out of the street spill unless marked live or spill. */
  light(pos: Vec3, color: Hex, intensity: number, range: number, o: { dir?: Vec3; cone?: number; live?: boolean; spill?: boolean } = {}) {
    if (!this.near) return;
    this.m.light({ pos, color, intensity, range, spill: false, ...o, ...(o.dir ? { dir: nrm(o.dir) } : {}) });
  }
  /** Reusable piece authored in LOCAL space. */
  mod(key: string, build: (k: Kit, f: HeroFrame) => void): HeroModule {
    return this.m.module(key, (q) => { const k = new Kit(q, this.lod, 0); k.indoor = this.indoor; build(k, LOCAL); });
  }
  put(mod: HeroModule, f: HeroFrame, s: number, h: number, d = 0, o?: HeroPlaceOpts) { this.m.place(mod, f, s, this.g + h, d, o); }
  /** Square beam between two points. */
  beam(a: Vec3, b: Vec3, w: number, h = w, side?: Vec3) {
    const t = nrm(sub(b, a)), s = nrm(side ?? crs(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), u = nrm(crs(s, t));
    const c = (p: Vec3, i: number, j: number): Vec3 => [p[0] + s[0] * i * w / 2 + u[0] * j * h / 2, p[1] + s[1] * i * w / 2 + u[1] * j * h / 2, p[2] + s[2] * i * w / 2 + u[2] * j * h / 2];
    const K = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [i0, j0] = K[i], [i1, j1] = K[(i + 1) % 4], mi = (i0 + i1) / 2, mj = (j0 + j1) / 2;
      this.quadT(c(a, i0, j0), c(a, i1, j1), c(b, i1, j1), c(b, i0, j0), [s[0] * mi + u[0] * mj, s[1] * mi + u[1] * mj, s[2] * mi + u[2] * mj]);
    }
  }
  /** Extruded profile in the (d, h) plane between s0 and s1. Profile must be convex. */
  ext(f: HeroFrame, s0: number, s1: number, prof: [number, number][], caps = true) {
    let cd = 0, ch = 0; for (const q of prof) { cd += q[0] / prof.length; ch += q[1] / prof.length; }
    for (let i = 0; i < prof.length; i++) {
      const a = prof[i], b = prof[(i + 1) % prof.length];
      this.quadT(this.p(f, s0, a[1], a[0]), this.p(f, s1, a[1], a[0]), this.p(f, s1, b[1], b[0]), this.p(f, s0, b[1], b[0]), dir(f, 0, (a[1] + b[1]) / 2 - ch, (a[0] + b[0]) / 2 - cd));
    }
    if (caps) for (const [s, k] of [[s0, -1], [s1, 1]]) this.polyT(prof.map(([d, h]) => this.p(f, s, h, d)), dir(f, k, 0, 0));
  }
  /** Flat horizontal quad. */
  flat(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    this.quadT(this.p(f, s0, h, d1), this.p(f, s1, h, d1), this.p(f, s1, h, d0), this.p(f, s0, h, d0), [0, down ? -1 : 1, 0]);
  }
  /** Vertical quad across the depth, facing +s (k=1) or -s. */
  side(f: HeroFrame, s: number, h0: number, h1: number, d0: number, d1: number, k: number) {
    this.quadT(this.p(f, s, h0, d0), this.p(f, s, h0, d1), this.p(f, s, h1, d1), this.p(f, s, h1, d0), dir(f, k, 0, 0));
  }
  /** Cylinder at a frame position. */
  post(f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, seg = 8, r1 = r, top = true) { const p = this.p(f, s, 0, d); this.cyl(p[0], p[2], r, h0, h1, seg, r1, top); }
  turnery(f: HeroFrame, s: number, d: number, prof: [number, number][], seg = 8) { const p = this.p(f, s, 0, d); this.lathe(p[0], p[2], prof, seg); }
}
