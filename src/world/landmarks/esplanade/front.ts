/** Modelled facades: walls with real openings, reveals, sills, mullions, doors and rooms behind clear glass. */
import { type Bay, dressFront, onPodium } from './esp-geo-podium';
import { EL_TAG } from './esplanade-light';
import { I, X as X0 } from './fit';
import { type P2, type V3, add, at, hash, mix2 } from './layout';
import { Mesh, normals2, off } from './mesh';
import { type Facade, elTagged, facade, masonry, skinSurface } from './skin';

const X = { ...X0, bronze: elTagged(X0.bronze, EL_TAG.frame) };
const UP: V3 = [0, 1, 0], DN: V3 = [0, -1, 0];

/** A polyline wall addressed by distance along it, height and depth behind its face. */
export class Wall {
  readonly L: number;
  private S = [0];
  private N: P2[];
  /** Outward lean in metres per metre above `y0`. */
  lean = 0; leanFrom = 0;
  constructor(readonly pts: P2[], centre: P2, inset = false) {
    this.N = normals2(pts, false, centre).map((n): P2 => (inset ? [-n[0], -n[1]] : n));
    for (let i = 1; i < pts.length; i++) this.S.push(this.S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.L = this.S[this.S.length - 1];
  }
  private seg(s: number) { let i = 0; while (i < this.S.length - 2 && this.S[i + 1] < s) i++; return i; }
  private t(i: number, s: number) { return (s - this.S[i]) / (this.S[i + 1] - this.S[i] || 1); }
  n(s: number): P2 { const i = this.seg(s), q = mix2(this.N[i], this.N[i + 1], Math.min(1, Math.max(0, this.t(i, s)))), l = Math.hypot(q[0], q[1]) || 1; return [q[0] / l, q[1] / l]; }
  p(s: number, d = 0): P2 { const i = this.seg(s); return off(mix2(this.pts[i], this.pts[i + 1], this.t(i, s)), this.n(s), -d); }
  P(s: number, y: number, d = 0): V3 { return at(this.p(s, d - this.lean * (y - this.leanFrom)), y); }
  out(s: number): V3 { const n = this.n(s); return [n[0], 0, n[1]]; }
  dir(s: number): V3 { const i = this.seg(s), a = this.pts[i], b = this.pts[i + 1], l = this.S[i + 1] - this.S[i] || 1; return [(b[0] - a[0]) / l, 0, (b[1] - a[1]) / l]; }
  /** Break points between s0 and s1. */
  cuts(s0: number, s1: number): number[] { return [s0, ...this.S.filter((s) => s > s0 + 0.05 && s < s1 - 0.05), s1]; }
  /** Vertical patch following the curve. */
  face(m: Mesh, s0: number, s1: number, y0: number, y1: number, d = 0, o: { ao0?: number; ao1?: number; g0?: number; g1?: number; u?: (s: number) => number; v?: (y: number) => number; back?: boolean } = {}) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    const c = this.cuts(s0, s1), u = o.u ?? ((s: number) => s), v = o.v ?? ((y: number) => y);
    for (let i = 0; i < c.length - 1; i++) {
      const a = c[i], b = c[i + 1], k = o.back ? -1 : 1, n = this.out((a + b) / 2);
      m.quadUV([this.P(a, y0, d), this.P(b, y0, d), this.P(b, y1, d), this.P(a, y1, d)], [[u(a), v(y0)], [u(b), v(y0)], [u(b), v(y1)], [u(a), v(y1)]], [n[0] * k, 0, n[2] * k], o.ao0, o.ao1 ?? o.ao0, o.g0, o.g1 ?? o.g0);
    }
  }
  /** Horizontal patch between two depths. */
  flat(m: Mesh, s0: number, s1: number, y: number, d0: number, d1: number, up = true, ao0 = 1, ao1 = ao0, g0?: number, g1 = g0) {
    const c = this.cuts(s0, s1);
    for (let i = 0; i < c.length - 1; i++) m.quad(this.P(c[i], y, d0), this.P(c[i + 1], y, d0), this.P(c[i + 1], y, d1), this.P(c[i], y, d1), up ? UP : DN, ao0, ao1, g0, g1);
  }
  /** Side patch across the depth, facing along +s (sg 1) or -s. */
  side(m: Mesh, s: number, y0: number, y1: number, d0: number, d1: number, sg: number, ao0 = 1, ao1 = ao0, g0?: number, g1 = g0) {
    const t = this.dir(s);
    m.quad(this.P(s, y0, d0), this.P(s, y1, d0), this.P(s, y1, d1), this.P(s, y0, d1), [t[0] * sg, 0, t[2] * sg], ao0, ao1, g0, g1);
  }
  /** Solid block against the wall; d0 is its outer face. */
  block(m: Mesh, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, g?: number, ao = 1) {
    this.face(m, s0, s1, y0, y1, d0, { ao0: ao, g0: g });
    this.flat(m, s0, s1, y1, d0, d1, true, ao, ao, g);
    this.flat(m, s0, s1, y0, d0, d1, false, ao * 0.7, ao * 0.7, g);
    this.side(m, s0, y0, y1, d0, d1, -1, ao * 0.9, ao * 0.9, g);
    this.side(m, s1, y0, y1, d0, d1, 1, ao * 0.9, ao * 0.9, g);
  }
  /** Block with chamfered top and bottom edges on its outer face. */
  moulding(m: Mesh, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, c = 0.04) {
    const k = Math.min(c, (y1 - y0) / 3, (d1 - d0) / 2), cuts = this.cuts(s0, s1);
    this.face(m, s0, s1, y0 + k, y1 - k, d0);
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i], b = cuts[i + 1], n = this.out((a + b) / 2);
      m.quad(this.P(a, y1 - k, d0), this.P(b, y1 - k, d0), this.P(b, y1, d0 + k), this.P(a, y1, d0 + k), [n[0], 1, n[2]]);
      m.quad(this.P(a, y0 + k, d0), this.P(b, y0 + k, d0), this.P(b, y0, d0 + k), this.P(a, y0, d0 + k), [n[0], -1, n[2]], 0.85);
    }
    this.flat(m, s0, s1, y1, d0 + k, d1, true);
    this.flat(m, s0, s1, y0, d0 + k, d1, false, 0.7);
    this.side(m, s0, y0, y1, d0 + k * 0.5, d1, -1, 0.9); this.side(m, s1, y0, y1, d0 + k * 0.5, d1, 1, 0.9);
  }
  /** Horizontal bar following the curve. */
  rail(m: Mesh, s0: number, s1: number, y: number, d: number, w: number, dep: number) {
    const c = this.cuts(s0, s1);
    for (let i = 0; i < c.length - 1; i++) m.bar(this.P(c[i], y, d), this.P(c[i + 1], y, d), this.out((c[i] + c[i + 1]) / 2), w, dep);
  }
}

export interface FrontSpec extends Facade {
  /** Reveal depth. */
  depth?: number;
  /** Build real rooms of this depth behind clear glass. */
  room?: number;
  /** Bays (by index) that become entrances on the first row. */
  doors?: number[];
  /** Bays left blank. */
  blank?: (i: number, row: number, n: number) => boolean;
  /** Force every bay open. */
  all?: boolean;
  kind?: 'shop' | 'lobby' | 'office';
  /** Height of a single transom as a share of the opening. */
  transom?: number;
  /** Recessed, unglazed dining openings. */
  unglazed?: boolean;
  /** Scales the light inside modelled rooms; below 1 dims them, above 1 gives a brightly lit lobby. */
  shade?: number;
}

interface Opening { W: Wall; s0: number; s1: number; y0: number; y1: number; d: number; L: number; room: number; seed: number; door: boolean; kind: string; floor: number; bare?: boolean; shade?: number }
let openings: Opening[] = [];
export const resetFronts = () => { openings = []; };

/** Wall with openings. LOD0 is modelled; LOD1 and LOD2 draw the same layout flat. */
export function front(m: Mesh, W: Wall, y0: number, y1: number, f: FrontSpec, u0 = 0) {
  const lod = m.lod, [bw, bh] = f.bay, [ow, oh] = f.opening;
  const n = Math.max(1, Math.round(W.L / bw)), k = (n * bw) / W.L, seed = f.seed ?? 3, group = f.group ?? 2;
  const plain = masonry(f.wall, { y: f.y - 0.2, reach: 3.5, every: 8, intensity: (f.wash ?? 0.15) * 0.8, seed });
  const dressed = onPodium(W);
  // The night light of esp-geo-front.ts reads the bay layout from the spare parameters.
  const wall = dressed ? skinSurface({ ...plain.spec, params: [...plain.spec.params!, 0, bw, bh, f.rows] }) : plain;
  const bays: Bay[] = [];
  const jamb = masonry(f.wall, { intensity: 0.5, seed, wear: 0.3 });
  const pane = facade(f, lod === 0 ? 1 : 2);
  const u = (s: number) => u0 + s * k;
  const depth = f.depth ?? 0.4;
  const ao = (y: number) => 0.75 + 0.25 * Math.min(1, Math.max(0, y / 6));
  const solid = (s0: number, s1: number, a: number, b: number, runoff = 0) => {
    if (b - a < 1e-3) return;
    m.use(wall).phase(runoff);
    W.face(m, s0, s1, a, b, 0, { ao0: ao(a), ao1: ao(b), u });
  };
  let yPrev = y0;
  for (let r = 0; r < f.rows; r++) {
    const fl = f.y + r * bh, a = fl + (bh - oh) / 2, b = a + oh;
    const cells = Array.from({ length: n }, (_, i) => {
      const gi = Math.floor((i + Math.round(u0 / bw)) / group);
      const door = r === 0 && !!f.doors?.some((q) => (q < 0 ? n + q : q) === i);
      const open = door || (!f.blank?.(i, r, n) && (f.all || hash(gi, r, seed) < (f.open ?? 1)));
      const lr = hash(gi, r + 17, seed), on = door || hash(gi, r + 31, seed) < (f.lit ?? 0.4);
      const c = ((i + 0.5) * bw) / k, hw = ow / 2 / k;
      return { i, door, open, lr, L: on ? (door ? 1 : (0.45 + 0.75 * hash(gi, r + 5, seed)) * (0.85 + 0.3 * hash(i, r + 8, seed))) : 0, s0: c - hw, s1: c + hw };
    }).filter((c) => c.open);
    // band below this row, weathered under each sill
    let s = 0;
    for (const c of cells) {
      solid(s, c.s0, yPrev, a);
      if (c.door) { solid(c.s0, c.s1, yPrev, Math.max(yPrev, 0.15)); } else solid(c.s0, c.s1, yPrev, a, 0.8);
      s = c.s1;
    }
    solid(s, W.L, yPrev, a);
    s = 0;
    for (const c of cells) {
      solid(s, c.s0, a, b);
      s = c.s1;
      const ya = c.door ? 0.15 : a;
      bays.push({ i: c.i, r, s0: c.s0, s1: c.s1, y0: ya, y1: b, L: c.L, door: c.door });
      const O: Opening = { W, s0: c.s0, s1: c.s1, y0: ya, y1: b, d: depth, L: c.L, room: 0, seed: c.lr + c.i * 0.37, door: c.door, kind: f.kind ?? 'office', floor: fl, bare: f.unglazed, shade: f.shade };
      if (lod > 0) {
        m.use(pane, 0.9, c.L).phase(c.lr);
        W.face(m, c.s0, c.s1, ya, b, 0, { u });
        continue;
      }
      const v = hash(c.i, r + 61, seed);
      const d = c.door ? Math.max(depth, 1.1) : depth * (0.94 + 0.12 * v);
      O.d = d;
      // reveals catch a little of the room's light
      const g = 0.04 + 0.5 * c.L;
      m.use(jamb);
      W.side(m, c.s0, ya, b, 0, d, 1, 0.85, 0.55, 0.03, g);
      W.side(m, c.s1, ya, b, 0, d, -1, 0.85, 0.55, 0.03, g);
      W.flat(m, c.s0, c.s1, b, 0, d, false, 0.7, 0.45, 0.03, g);
      W.flat(m, c.s0, c.s1, ya, 0, d, true, 1, 0.75, 0.03, g);
      const [nx, ny] = f.panes ?? [2, 2];
      m.use(X.bronze, 0.9, 0.1 + 0.5 * c.L);
      const fr = 0.07;
      if (!f.unglazed) W.rail(m, c.s0, c.s1, b - fr / 2, d, fr, 0.08);
      if (!c.door && !f.unglazed) W.rail(m, c.s0, c.s1, ya + fr / 2, d, fr, 0.08);
      for (let i = 0; i <= (f.unglazed ? -1 : nx); i++) {
        const x = c.s0 + fr / 2 + ((c.s1 - c.s0 - fr) * i) / nx;
        if (c.door && i > 0 && i < nx) continue;
        m.bar(W.P(x, ya, d), W.P(x, b, d), W.out(x), fr, 0.08);
      }
      if (c.door) doors(m, W, c.s0, c.s1, ya, b, d, c.L);
      else if (!f.unglazed) for (let j = 1; j < ny; j++) W.rail(m, c.s0, c.s1, ya + (oh * (ny === 2 ? f.transom ?? 0.5 : j / ny)), d, fr, 0.07);
      const room = f.room ?? (c.door ? 4 : 0);
      if (room > 0) {
        O.room = room;
        if (!f.unglazed) { m.use((f.shade ?? 1) < 1 ? X.dimGlass : X.shopGlass); W.face(m, c.s0, c.s1, ya, b, d); }
        buildRoom(m, O, Math.min(1.2, ((bw - ow) / k) * 0.45));
      } else {
        m.use(pane, 0.8, c.L).phase(c.lr);
        W.face(m, c.s0, c.s1, ya, b, d, { u });
      }
      openings.push(O);
    }
    solid(s, W.L, a, b);
    yPrev = b;
  }
  solid(0, W.L, yPrev, y1, 0.3);
  if (dressed && lod === 0) dressFront(m, W, y0, y1, f, bays);
}

/** Pair of glazed doors with a transom light and pull handles. */
function doors(m: Mesh, W: Wall, s0: number, s1: number, y0: number, y1: number, d: number, L: number) {
  const c = (s0 + s1) / 2, hw = Math.min(1.1, (s1 - s0) / 2 - 0.1), top = Math.min(y1 - 0.1, y0 + 2.6);
  m.use(X.bronze, 0.9, 0.5 * L);
  W.rail(m, s0, s1, top, d, 0.12, 0.1);
  for (const x of [c - hw, c, c + hw]) m.bar(W.P(x, y0, d), W.P(x, top, d), W.out(x), 0.12, 0.1);
  W.rail(m, c - hw, c + hw, y0 + 0.1, d, 0.2, 0.1);
  m.use(X.steel, 1, 0.6 * L);
  for (const x of [c - 0.2, c + 0.2]) m.beam(W.P(x, y0 + 0.8, d - 0.16), W.P(x, y0 + 1.6, d - 0.16), 0.04);
  // downlight in the soffit of the recess and a threshold
  m.use(X.lens, 1, 0.8);
  W.flat(m, c - 0.5, c + 0.5, y1 - 0.02, d * 0.4, d * 0.4 + 0.2, false);
  m.use(X.kerb, 0.9, 0.4);
  W.block(m, s0 - 0.2, s1 + 0.2, -0.5, y0, -0.6, 0);
}

/** esplanade-light reads the ceiling height, the part and kind of a room and a seed from the phase. */
function roomTag(O: Opening) {
  const kind = O.door ? 3 : O.kind === 'shop' ? 2 : O.kind === 'lobby' ? 1 : 0, seed = 0.1 + 0.8 * hash(O.seed * 31, 77);
  return (part: number) => (Math.round((O.y1 + 0.3) * 10) * 5 + part) * 4 + kind + seed;
}

function buildRoom(m: Mesh, O: Opening, ext: number) {
  const { W, s0, s1, y0, y1, d, room } = O, L = (O.L > 0 ? 0.6 + 1.3 * O.L : 0.08) * (O.shade ?? 1);
  const a = s0 - ext, b = s1 + ext, fl = O.door ? y0 : Math.min(y0, Math.max(O.floor, y0 - 0.9)), ce = y1 + 0.3, e = d + room;
  const r = hash(O.seed * 91, 3);
  const tag = roomTag(O);
  m.tag = tag(0);
  const tone = 0.85 + 0.25 * hash(O.seed * 17, 9);
  const dim = Math.min(1, O.shade ?? 1);
  m.use(I.floor, 1, 1, tone); W.flat(m, a, b, fl, d, e, true, dim, 0.45 * dim, L, L * 0.6);
  const bright = (O.shade ?? 1) > 1;
  m.use(bright ? I.foyerCeil : I.ceiling); W.flat(m, a, b, ce, d, e, false, dim, 0.8 * dim, L, L);
  const back = bright ? I.foyerWall : O.kind === 'shop' ? (r < 0.6 ? I.shelf : I.timber) : O.kind === 'lobby' ? (r < 0.6 ? I.timber : I.plaster) : r < 0.3 ? I.cool : I.plaster;
  m.use(back, 0.9, L, tone); W.face(m, a, b, fl, ce, e, { ao0: 0.6 * dim, ao1: dim, v: (y) => 4.599 - (ce - y) });
  m.tag = tag(1);
  m.use(bright ? I.foyerWall : I.plaster, 1, 1, tone);
  W.side(m, a, fl, ce, d, e, 1, dim, 0.5 * dim, L * 0.8, L * 0.5); W.side(m, b, fl, ce, d, e, -1, dim, 0.5 * dim, L * 0.8, L * 0.5);
  // returns behind the piers
  m.tag = tag(0);
  m.use(I.dark, 1, L);
  W.face(m, a, s0, fl, ce, d, { back: true }); W.face(m, s1, b, fl, ce, d, { back: true });
  W.face(m, s0, s1, fl, y0, d, { back: true }); W.face(m, s0, s1, y1, ce, d, { back: true });
  const w = s1 - s0, c = (s0 + s1) / 2 + (O.door ? 0 : (hash(O.seed * 7, 1) - 0.3) * w * 0.2);
  m.tag = tag(2);
  if (O.door) {
    m.use(I.wood, 1, L); W.block(m, c - 1.2, c + 1.2, fl, fl + 1.05, e - 1.3, e - 0.6);
    m.use(I.poster, 1, L); W.face(m, c - 1, c + 1, fl + 1.6, fl + 2.6, e - 0.03);
  } else if (O.kind === 'shop') {
    const at_ = d + room * (0.3 + 0.25 * hash(O.seed * 5, 2));
    m.use(r < 0.5 ? I.wood : I.slab, 1, L); W.moulding(m, c - w * 0.25, c + w * 0.15, fl, fl + 0.8 + 0.3 * r, at_, at_ + 0.8, 0.03);
    m.use(I.fabric2, 1, L); W.block(m, c - w * 0.15, c - w * 0.02, fl + 0.8 + 0.3 * r, fl + 1.1 + 0.4 * r, at_ + 0.2, at_ + 0.5);
    m.use(I.shelf, 1, L); W.block(m, a, a + 0.45, fl, fl + 2.2, d + 0.8, e - 0.2);
  } else {
    const at_ = d + room * (0.35 + 0.2 * hash(O.seed * 5, 2));
    m.use(r < 0.5 ? I.fabric : I.fabric2, 1, L);
    W.moulding(m, c - w * 0.3, c + w * 0.1, fl, fl + 0.45, at_, at_ + 0.8, 0.06); W.moulding(m, c - w * 0.3, c + w * 0.1, fl + 0.45, fl + 0.85, at_ + 0.6, at_ + 0.8, 0.05);
    m.use(I.wood, 1, L); W.block(m, b - 1.4, b - 0.1, fl, fl + 1.8, e - 0.5, e);
    // doorway and a hanging panel break up the back wall
    m.use(I.dark, 1, L); W.face(m, a + 0.4, a + 1.6, fl, fl + 2.4, e - 0.03);
    m.use(r < 0.4 ? I.timber : I.poster, 1, L * 0.8, 0.5 + 0.5 * r); W.face(m, c - 0.6, c + 0.8, fl + 1.2, fl + 2.6, e - 0.03);
  }
  if (!O.door && !O.bare && hash(O.seed * 3, 6) < 0.3) {
    // roller blind left part-way down
    m.tag = tag(3);
    m.use(I.slab, 0.9, L * 0.7, 0.9); W.face(m, s0, s1, y1 - (y1 - y0) * (0.15 + 0.3 * r), y1, d + 0.12);
  }
  // ceiling bulkhead just inside the glass
  m.tag = tag(4);
  m.use(I.slab, 0.8, L * 0.6); W.block(m, a, b, ce - 0.45, ce, d + 0.6, d + 1.0);
  m.tag = 0;
}

/** Potted plant: a tapered pot under a fan of leaves. */
export function potPlant(m: Mesh, c: V3, h: number, L: number) {
  const top = add(c, UP, h * 0.3);
  m.use(I.dark, 1, L); m.column(c, top, h * 0.14, h * 0.19, 8, 1, () => 0.9, () => L);
  m.use(I.leaf, 1, L);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + c[0], r = h * (0.18 + 0.2 * hash(i, c[2])), y = h * (0.3 + 0.45 * hash(i, c[0]));
    const d: V3 = [Math.cos(a), 0, Math.sin(a)], s: V3 = [-d[2] * h * 0.07, 0, d[0] * h * 0.07];
    const mid = add(add(top, d, r * 0.6), UP, y * 0.7), tip = add(add(top, d, r), UP, y);
    m.quad(top, add(mid, s), tip, add(mid, s, -1), UP, 0.6, 1); m.quad(top, add(mid, s), tip, add(mid, s, -1), DN, 0.6, 0.8);
  }
}

/** Litter bin standing at `c`. */
export function bin(m: Mesh, c: V3) {
  m.use(X.bin, 1, 0.3); m.column(c, add(c, UP, 0.85), 0.28, 0.3, 10, 1, (t) => 0.6 + 0.4 * t, () => 0.3);
  m.use(X.steel, 1, 0.3); m.beam(add(c, UP, 0.85), add(c, UP, 0.97), 0.56, 0.56, { sides: 10, cap: true, taper: 0.8 });
}

/** Extra trim and furnishing on every modelled opening, for high (1) and ultra (2). */
export function frontDetail(m: Mesh, level: number) {
  for (const O of openings) {
    const { W, s0, s1, y0, y1, d } = O, L = O.room ? (O.L > 0 ? 0.6 + 1.3 * O.L : 0.08) : Math.max(0.06, O.L), w = s1 - s0, c = (s0 + s1) / 2, r = hash(O.seed * 53, level);
    m.tag = O.room ? roomTag(O)(2) : 0;
    if (level === 1) {
      if (!O.door && !O.bare) {
        // glazing beads inside the frame
        m.use(X.bronze, 0.8, 0.4 * O.L);
        W.rail(m, s0, s1, y0 + 0.1, d, 0.05, 0.04); W.rail(m, s0, s1, y1 - 0.1, d, 0.05, 0.04);
        for (const x of [s0 + 0.1, s1 - 0.1]) m.bar(W.P(x, y0, d), W.P(x, y1, d), W.out(x), 0.05, 0.04);
      }
      if (O.room) {
        const fl = O.door ? y0 : Math.min(y0, Math.max(O.floor, y0 - 0.9)), e = d + O.room;
        m.use(I.wood, 1, L); W.block(m, c + w * 0.15, c + w * 0.4, fl, fl + 0.75, d + 1.0, d + 1.7);
        if (r < 0.6) potPlant(m, W.P(s0 + 0.4, fl, d + 0.7), 1.6, L);
        if (O.kind === 'shop') { m.use(I.poster, 1, L, 0.6 + 0.5 * r); W.face(m, s0 + 0.6, s0 + 1.6, fl + 1.3, fl + 2.5, e - 0.04); }
        if (O.L > 0) { m.use(I.lens, 1, 0.7 * L); W.block(m, c - 0.6, c + 0.6, y1 - 0.5, y1 - 0.42, d + O.room * 0.5, d + O.room * 0.5 + 0.15); }
      } else if (r < 0.5) {
        // half-drawn blind in front of the pane
        m.use(I.slab, 0.8, L * 0.6);
        W.face(m, s0 + 0.05, s1 - 0.05, y1 - (y1 - y0) * (0.2 + r), y1, d - 0.01);
      }
    } else if (O.room) {
      const fl = O.door ? y0 : Math.min(y0, Math.max(O.floor, y0 - 0.9)), e = d + O.room;
      // goods on the shelves and ceiling baffles
      for (let i = 0; i < (O.kind === 'shop' ? 10 : 0); i++) {
        const x = s0 + (w * (i % 5)) / 5 + 0.1, y = fl + 0.9 + Math.floor(i / 5) * 0.6;
        m.use([I.fabric, I.fabric2, I.slab, I.wood][(i + Math.floor(r * 4)) % 4], 1, L);
        W.block(m, x, x + w / 5 - 0.25, y, y + 0.25 + 0.2 * hash(i, r * 10), e - 0.3, e);
      }
      m.use(I.wood, 1, L);
      for (let x = s0 + 0.3; x < s1; x += 0.6) W.block(m, x, x + 0.06, y1, y1 + 0.3, d + 0.3, e - 0.3);
    } else if (!O.door) {
      // flashing along the foot of the reveal
      m.use(X.bronze, 0.8, 0.2 * O.L);
      W.flat(m, s0, s1, y0 + 0.015, 0.02, d);
      W.rail(m, s0, s1, y0 + 0.03, 0.06, 0.05, 0.05);
    }
  }
  m.tag = 0;
}
