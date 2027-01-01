// Remodelled end walls of the hotel towers: two precast legs split by a glazed slot, the transfer truss at
// level 23 and the atrium glazing below it.
import { surface, type MeshBuilder, type Surface, type SurfaceSpec } from '../_kit/kit';
import { BASE_H, LINK_BASE, SOUTH } from './forecourt';
import { dot, east, north, range } from './geo';
import { HALF, LINKS, P, TOP, section, type P3, type Tower } from './layout';
import { uber } from './shader';
import { SIDE_KIND, SP } from './sidegeo-look';

type V2 = [number, number];
/** One corner: position, uv, across value, extra value, occlusion. */
interface Vt { p: P3; t: V2; a: number; z: number; o: number }

const NONE = { color: 0, intensity: 0 };
const stone: SurfaceSpec = { color: 0xd8d5ce, roughness: 0.6, metalness: 0.02, scan: 'cast-stone', scanStrength: 0.3, scanMacro: 0.3 };
const SPEC: Record<number, SurfaceSpec> = {
  [SP.panel]: stone,
  [SP.trim]: { ...stone, color: 0xdcdbd6 },
  [SP.ret]: { ...stone, color: 0xd2d0ca },
  [SP.reveal]: { ...stone, color: 0xc8c6c2, roughness: 0.7 },
  [SP.slot]: { color: 0x34404a, color2: 0x4a5056, roughness: 0.1, metalness: 0.6 },
  [SP.atrium]: { color: 0x4a5a64, color2: 0x7a7e80, roughness: 0.08, metalness: 0.65 },
  [SP.grand]: { color: 0x55646a, color2: 0x8a8e90, roughness: 0.08, metalness: 0.65 },
  [SP.rib]: { color: 0x5a6066, roughness: 0.4, metalness: 0.5 },
  [SP.truss]: { color: 0x8e9298, roughness: 0.45, metalness: 0.35 },
  [SP.gap]: { color: 0x24272c, roughness: 0.8 },
  [SP.lattice]: { color: 0xe0e0dc, roughness: 0.45, metalness: 0.1 },
  [SP.soffit]: { color: 0xe4e2dc, roughness: 0.6 },
  [SP.fascia]: { color: 0xb8b8b4, roughness: 0.5, metalness: 0.2 },
};

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const UP: P3 = [0, 1, 0], DOWN: P3 = [0, -1, 0];

/** Emits quads with per-corner shading. */
class Pen {
  private cur: Vt = { p: [0, 0, 0], t: [0, 0], a: 0, z: 0, o: 1 };
  constructor(readonly b: MeshBuilder) {}
  run(fn: () => void) {
    this.b.shade({ ao: () => this.cur.o, glow: () => this.cur.a, phase: () => this.cur.z, tint: 1 }, fn);
  }
  private v(c: Vt, n: P3) { this.cur = c; return this.b.vert(c.p[0], c.p[1], c.p[2], n[0], n[1], n[2], c.t[0], c.t[1]); }
  quad(s: Surface, A: Vt, B: Vt, C: Vt, D: Vt, facing: P3) {
    let n = cross(sub(C.p, A.p), sub(D.p, B.p));
    if (dot(n, n) < 1e-12) return;
    n = norm(n);
    const flip = dot(n, facing) < 0;
    if (flip) n = [-n[0], -n[1], -n[2]];
    this.b.begin(s);
    const i = [A, B, C, D].map((c) => this.v(c, n));
    if (flip) { this.b.tri(i[0], i[2], i[1]); this.b.tri(i[0], i[3], i[2]); } else { this.b.tri(i[0], i[1], i[2]); this.b.tri(i[0], i[2], i[3]); }
  }
  /** Grid of corners [row][col], flat shaded per cell or smooth along the rows. */
  grid(s: Surface, rows: Vt[][], facing: P3, sm = true) {
    const nr = rows.length, nc = rows[0].length;
    if (nr < 2) return;
    if (!sm) { for (let j = 0; j < nr - 1; j++) for (let i = 0; i < nc - 1; i++) this.quad(s, rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i], facing); return; }
    const N: P3[][] = rows.map((r, j) => r.map((_, i) => norm(cross(sub(r[Math.min(nc - 1, i + 1)].p, r[Math.max(0, i - 1)].p), sub(rows[Math.min(nr - 1, j + 1)][i].p, rows[Math.max(0, j - 1)][i].p)))));
    let agree = 0;
    for (const r of N) for (const n of r) agree += dot(n, facing);
    const sg = agree < 0 ? -1 : 1;
    this.b.begin(s);
    const ids = rows.map((r, j) => r.map((c, i) => { const n = N[j][i]; return this.v(c, [n[0] * sg, n[1] * sg, n[2] * sg]); }));
    for (let j = 0; j < nr - 1; j++) for (let i = 0; i < nc - 1; i++) {
      const A = ids[j][i], B = ids[j][i + 1], C = ids[j + 1][i + 1], D = ids[j + 1][i];
      if (sg > 0) { this.b.tri(A, B, C); this.b.tri(A, C, D); } else { this.b.tri(A, C, B); this.b.tri(A, D, C); }
    }
  }
  /** Box member from p to q. `out` orients the section; w across, h along `out`. */
  bar(s: Surface, p: P3, q: P3, w: number, h: number, out: P3, o: { a?: number; z?: number; o?: number; back?: boolean; caps?: boolean } = {}) {
    const ax = sub(q, p), len = Math.hypot(...ax);
    if (len < 1e-3) return;
    const d = norm(ax), u = norm(cross(d, out)), v = norm(cross(u, d));
    const c = (e: P3, i: number, j: number) => add(add(e, u, (i * w) / 2), v, (j * h) / 2);
    const V = (e: P3, x: number, y: number): Vt => ({ p: e, t: [x, y], a: o.a ?? 0.5, z: o.z ?? 0, o: o.o ?? 1 });
    const side = (i0: number, j0: number, i1: number, j1: number, f: P3, wd: number) =>
      this.quad(s, V(c(p, i0, j0), 0, p[1]), V(c(p, i1, j1), wd, p[1]), V(c(q, i1, j1), wd, q[1] + (Math.abs(d[1]) < 0.5 ? 0.01 : 0)), V(c(q, i0, j0), 0, q[1]), f);
    const sg = dot(v, out) < 0 ? -1 : 1;
    side(-1, sg, 1, sg, out, w);
    if (o.back) side(-1, -sg, 1, -sg, [-out[0], -out[1], -out[2]], w);
    side(1, -1, 1, 1, u, h);
    side(-1, -1, -1, 1, [-u[0], -u[1], -u[2]], h);
    if (o.caps) this.quad(s, V(c(q, -1, -1), 0, 0), V(c(q, 1, -1), w, 0), V(c(q, 1, 1), w, h), V(c(q, -1, 1), 0, h), d);
  }
}


/** South front of tower 1: recess of the glazing behind the legs, underside of its canopy and how far that projects. */
const GRAND_REC = 1.4, CANOPY_Y = 57.5, CANOPY_OUT = 4;
/** Width of the ladder frames along the west and east legs. */
const FRAME_W = [1.8, 2.4];

/**
 * Metres taken off the inner edge of the west and east legs of the south front. In photographs the atrium
 * fills over half the width of the front and the legs slim down below the canopy.
 */
function widen(y: number, foot: boolean): V2 {
  const k = (1 - smooth(CANOPY_Y - 8, CANOPY_Y + 30, y)) * (foot ? smooth(8.6, 9.4, y) : 1);
  const low = Math.min(1, Math.max(0, (CANOPY_Y - y) / 45));
  return [mix(3.4, 4.6, low) * k, mix(3.6, 4.8, low) * k];
}

/** Layout of one end of a tower. */
function endOf(t: Tower, side: number, foot: boolean) {
  const grand = t.id === 1 && side < 0;
  const linkH = grand || (t.id === 3 && side > 0) ? 0 : side > 0 ? LINKS[t.id - 1][0] : LINKS[t.id - 2][1];
  // Height from which the legs may close in on the original gap.
  const y0 = linkH ? linkH - 4 : 4, y1 = linkH ? linkH + 14 : 30;
  const gapAt = (y: number) => {
    const c = section(t, y), g = c[2] - c[1];
    if (grand) return mix(g, Math.max(g, 1.9), smooth(100, 130, y));
    const min = 1.8;
    return mix(g, min + Math.max(0, g - min) * 0.8, smooth(y0, y1, y));
  };
  const sec = (y: number) => {
    const c = section(t, y), g = c[2] - c[1], d = g - gapAt(y);
    const [w, e] = grand ? widen(y, foot) : [0, 0];
    return [c[0], c[1] + d * 0.4 - w, c[2] - d * 0.6 + e, c[3]];
  };
  const sW = t.s + side * HALF, sE = sW + t.shift;
  return { grand, linkH, sec, sW, sE };
}

export function buildSideGeo(b: MeshBuilder, t: Tower) {
  const pen = new Pen(b);
  pen.run(() => { for (const side of [-1, 1]) buildEnd(pen, t, side); });
}

function buildEnd(pen: Pen, t: Tower, side: number) {
  const b = pen.b, lod = b.lod;
  const E = endOf(t, side, lod < 2);
  const out = north(t.s, side), back = north(t.s, -side), E3 = east(t.s), W3 = east(t.s, -1);
  // The south front's brace sits just over its canopy.
  const TRUSS0 = E.grand ? 61.5 : 66, TRUSS1 = E.grand ? 70.5 : 75;
  const built = lod === 0 ? 1 : lod === 1 ? 0.5 : 0;
  const topOf = (leg: number) => (leg === 0 ? TOP + 2.4 : TOP + 0.6);
  const mats = new Map<number, Surface>();
  const mat = (part: number, leg: number) => {
    const key = part * 2 + leg;
    let m = mats.get(key);
    if (!m) {
      m = surface({
        ...SPEC[part], pattern: 'plain', shift: SIDE_KIND, uber, bake: { density: 0, emit: NONE },
        params: [part, (t.id - 1) * 4 + (side > 0 ? 2 : 0) + leg, side, leg ? -1 : 1, TRUSS0, TRUSS1, built, topOf(leg)],
      });
      mats.set(key, m);
    }
    return m;
  };
  let ys = lod === 0 ? [-3, ...range(0, 168, 28), TOP] : lod === 1 ? [-3, 8, 16, 24, 32, 40, 48, 56, 64, 72, 82, 94, 108, 124, 145, TOP] : [-3, 15, 30, 48, 66, 90, 125, TOP];
  // The step where the legs widen again behind the porte-cochère.
  if (E.grand && lod < 2) ys = [...ys, 8.6, 9.4].sort((a, b) => a - b);
  const cache = new Map<number, number[]>();
  const sec = (y: number) => { let c = cache.get(y); if (!c) { c = E.sec(y); cache.set(y, c); } return c; };

  for (const leg of [0, 1]) {
    const s = leg ? E.sE : E.sW;
    const io = leg ? 3 : 0, ii = leg ? 2 : 1, sg = leg ? -1 : 1;
    const inward = leg ? W3 : E3, outward = leg ? E3 : W3;
    const top = topOf(leg);
    const width = (y: number) => { const c = sec(y); return Math.abs(c[ii] - c[io]); };
    const at = (x: number, y: number, o = 0): P3 => P(s + side * o, sec(y)[io] + sg * x, y);
    // uv.x runs 0..15 across the slab from its outer edge.
    const V = (x: number, y: number, o = 0, occ = 1): Vt => ({ p: at(x, y, o), t: [(x / width(y)) * 15, y], a: x / width(y), z: 0, o: occ * mix(0.85, 1, smooth(0, 12, y)) });
    const panel = mat(SP.panel, leg), trim = mat(SP.trim, leg), ret = mat(SP.ret, leg);
    const rows = [...ys, top];

    if (lod === 0) {
      // Flat precast slab with crisp chamfered arrises.
      const ch = 0.35;
      pen.grid(panel, rows.map((y) => [V(ch, y), V(width(y) / 2, y), V(width(y) - ch, y)]), out);
      pen.grid(trim, rows.map((y) => [V(0, y, -ch), V(ch, y)]), out);
      pen.grid(trim, rows.map((y) => [V(width(y) - ch, y), V(width(y), y, -ch)]), out);
      pen.grid(trim, rows.map((y) => [V(0, y, -ch), V(0, y, -ch - 0.6)]), outward);
    } else {
      pen.grid(panel, rows.map((y) => [V(0, y), V(width(y), y)]), out);
    }

    // Coping along the head of the leg.
    if (lod < 2) {
      const w = width(top), cp = 0.25, y0 = top - 0.7, y1 = top + 0.05;
      pen.quad(trim, V(0, y0, cp), V(w, y0, cp), V(w, y1, cp), V(0, y1, cp), out);
      pen.quad(trim, V(0, y0, -0.4, 0.7), V(w, y0, -0.4, 0.7), V(w, y0, cp), V(0, y0, cp), DOWN);
    }
    // Close the raised head of the leg on its sides and back.
    {
      const w = width(TOP), dep = 2.4;
      const R = (x: number, y: number, o: number): Vt => ({ p: at(x, y, o), t: [-o, y], a: x / w, z: 0, o: 0.9 });
      pen.quad(ret, R(0, TOP, 0), R(0, TOP, -dep), R(0, top, -dep), R(0, top, 0), outward);
      pen.quad(ret, R(w, TOP, 0), R(w, TOP, -dep), R(w, top, -dep), R(w, top, 0), inward);
      pen.quad(ret, R(0, top, 0), R(w, top, 0), R(w, top, -dep), R(0, top, -dep), UP);
      if (lod < 2) pen.quad(ret, R(0, TOP, -dep), R(w, TOP, -dep), R(w, top, -dep), R(0, top, -dep), back);
    }

    // Return of the cladding onto the west face.
    if (lod < 2 && !leg) {
      const len = 1.0, rr = [BASE_H, ...ys.filter((y) => y > BASE_H + 2)];
      const R = (o: number, y: number): Vt => ({ p: at(-0.15, y, -o), t: [o, y], a: 0, z: 0, o: 1 });
      pen.grid(ret, rr.map((y) => [R(0.3, y), R(len, y)]), outward);
      if (lod === 0) pen.grid(ret, rr.map((y) => [R(len, y), { ...R(len, y), p: at(0.05, y, -len), t: [len + 0.2, y], o: 0.7 }]), back);
    }

    // The cladding wraps round the outer corner of the east leg and covers the ends of the balcony slabs.
    if (leg && lod < 2) {
      const len = lod ? 1.6 : 2.4, rr = [...ys, top];
      const R = (o: number, y: number, occ = 1): Vt => ({ p: at(-0.08, y, -o), t: [o, y], a: 0, z: 0, o: occ });
      pen.grid(ret, rr.map((y) => [R(lod ? 0 : 0.3, y), R(len, y, 0.9)]), outward);
      if (lod === 0) pen.grid(ret, rr.map((y) => [R(len, y, 0.8), { ...R(len, y, 0.7), p: at(2.3, y, -len), t: [len + 2.3, y] }]), back);
    }
  }

  // ---------- the split ----------
  const rec = E.grand ? 1.2 : 1.4;
  const recAt = (y: number) => (E.grand && y < CANOPY_Y + 1 ? GRAND_REC : rec);
  /** Point on the glazing plane: k 0 west .. 1 east, o metres in front of the glass. */
  const G = (k: number, y: number, o = 0, r = recAt(y)): P3 => {
    const c = sec(y);
    return P(mix(E.sW, E.sE, k) - side * (r - o), mix(c[1], c[2], k), y);
  };
  const gapW = (y: number) => { const c = sec(y); return c[2] - c[1]; };
  const base = E.grand ? (lod < 2 ? SOUTH.h : -3) : lod < 2 && E.linkH ? LINK_BASE - 1 : -3;
  const span = (a: number, c: number) => [a, ...ys.filter((y) => y > a + 0.5 && y < c - 0.5), c];
  const glass = (part: number, a: number, c: number, o = 0, r?: number) => {
    // On the south atrium uv.x is the absolute offset east, so mullions stay plumb.
    const GV = (k: number, y: number): Vt => ({ p: G(k ? 1.01 : -0.01, y, o, r), t: [part === SP.grand ? sec(y)[k ? 2 : 1] : k * gapW(y), y], a: k, z: gapW(y), o: 1 });
    pen.grid(mat(part, 0), span(a, c).map((y) => [GV(0, y), GV(1, y)]), out);
  };
  if (E.grand) { glass(SP.grand, base, CANOPY_Y + 0.5, 0, GRAND_REC); glass(SP.slot, CANOPY_Y + 0.5, TRUSS0, 0, rec); } else glass(SP.atrium, base, TRUSS0);
  glass(SP.gap, TRUSS0, TRUSS1, lod < 2 ? -0.8 : 0);
  glass(SP.slot, TRUSS1, TOP);

  // Reveals.
  for (const leg of [0, 1]) {
    const s = leg ? E.sE : E.sW, ii = leg ? 2 : 1, f = leg ? W3 : E3;
    const R = (k: number, y: number, d: number): Vt => ({ p: P(s - side * (k * d), sec(y)[ii], y), t: [k * d, y], a: k, z: 0, o: mix(1, 0.75, k) });
    const run = (a: number, c: number, d: number) => pen.grid(mat(SP.reveal, leg), span(a, c).map((y) => [R(0, y, d), R(1, y, d)]), f);
    const bayD = rec + (lod < 2 ? 1 : 0.2);
    if (E.grand) { run(lod < 2 ? SOUTH.h - 0.5 : -3, CANOPY_Y + 0.5, GRAND_REC + 0.2); run(CANOPY_Y + 0.5, TRUSS0, rec + 0.2); } else run(-3, TRUSS0, rec + 0.2);
    run(TRUSS0, TRUSS1, bayD);
    run(TRUSS1, TOP, rec + 0.2);
  }
  // Soffit and sill of the truss bay.
  if (lod < 2) {
    const gp = mat(SP.gap, 0);
    const S = (k: number, y: number, o: number): Vt => ({ p: G(k, y, o), t: [k * 4, y + o * 0.1], a: k, z: gapW(y), o: 0.6 });
    pen.quad(gp, S(0, TRUSS0, 0), S(1, TRUSS0, 0), S(1, TRUSS0, -0.8), S(0, TRUSS0, -0.8), UP);
    pen.quad(gp, S(0, TRUSS1, 0), S(1, TRUSS1, 0), S(1, TRUSS1, -0.8), S(0, TRUSS1, -0.8), DOWN);
  }

  if (E.grand) grandFront(pen, t, E, (k, y, o = 0) => G(k, y, o, GRAND_REC), gapW, mat, out);
  if (lod === 2) return;

  // Transfer truss: two chords and one heavy diagonal.
  const truss = mat(SP.truss, 0);
  const tw = E.grand ? 1.9 : Math.min(1.7, Math.max(1.0, gapW(TRUSS0) * 0.22));
  const T = (k: number, y: number) => G(k, y, 0.1);
  pen.bar(truss, T(-0.05, TRUSS0 + tw / 2), T(1.05, TRUSS0 + tw / 2), tw, 1.2, out);
  pen.bar(truss, T(-0.05, TRUSS1 - tw / 2), T(1.05, TRUSS1 - tw / 2), tw, 1.2, out);
  pen.bar(truss, T(0.04, TRUSS0 + tw * 0.8), T(0.96, TRUSS1 - tw * 0.8), tw * 1.25, 1.0, out);

  // Transom ribs at every storey of the slot and the atrium.
  if (lod === 0) {
    const rib = mat(SP.rib, 0), rd = 0.3;
    for (let y = Math.ceil((TRUSS1 + 1) / 3) * 3; y < TOP - 1; y += 3) pen.bar(rib, G(0, y, rd / 2), G(1, y, rd / 2), 0.3, rd, out, { o: 0.9 });
    if (!E.grand) {
      const a0 = Math.max(base, E.linkH ? E.linkH - 3 : 3);
      for (let y = Math.ceil(a0 / 3) * 3; y < TRUSS0 - 1; y += 3) pen.bar(rib, G(0, y, rd / 2), G(1, y, rd / 2), 0.3, rd, out);
    }
  }
}

/** South front of tower 1: ladder frames along both legs and a canopy with a pale soffit. */
function grandFront(pen: Pen, t: Tower, E: ReturnType<typeof endOf>, G: (k: number, y: number, o?: number) => P3, gapW: (y: number) => number,
  mat: (part: number, leg: number) => Surface, out: P3) {
  const lod = pen.b.lod, y0 = SOUTH.h + 0.5, y1 = CANOPY_Y;
  const V = (p: P3, x: number, y: number, z: number, o = 1, a = 0.5): Vt => ({ p, t: [x, y], a, z, o });
  const K = (e: number, m: number, y: number) => { const k = Math.min(0.45, m / gapW(y)); return e ? 1 - k : k; };

  // Canopy over the entrance, its front edge parallel to the glazing.
  {
    const sof = mat(SP.soffit, 0), fas = mat(SP.fascia, 0);
    const c = E.sec(y1), d0 = c[1] - 0.4, d1 = c[2] + 0.4, h = 2.0;
    const Q = (k: number, o: number, y: number) => P(mix(E.sW, E.sE, k) + o, mix(d0, d1, k), y);
    const fr = CANOPY_OUT, bk = -GRAND_REC - 0.3, w = d1 - d0;
    const S = (k: number, o: number) => V(Q(k, o, y1), k * w, fr - o, 0, 1, (fr - o) / (fr - bk));
    pen.quad(sof, S(0, fr), S(1, fr), S(1, bk), S(0, bk), DOWN);
    const F = (k: number, o: number, y: number, x: number) => V(Q(k, o, y), x, y - y1, 0, 1, (y - y1) / h);
    pen.quad(fas, F(0, fr, y1, 0), F(1, fr, y1, w), F(1, fr, y1 + h, w), F(0, fr, y1 + h, 0), out);
    for (const k of [0, 1]) pen.quad(fas, F(k, bk, y1, 0), F(k, fr, y1, 10), F(k, fr, y1 + h, 10), F(k, bk, y1 + h, 0), east(t.s, k ? 1 : -1));
    pen.quad(fas, F(0, fr, y1 + h, 0), F(1, fr, y1 + h, w), F(1, bk, y1 + h, w), F(0, bk, y1 + h, 0), UP);
  }
  if (lod === 2) return;

  const lat = mat(SP.lattice, 0);
  // Ladder frames just outside the glazing: a narrow one on the west, a broader and denser one up the east leg.
  const fo = 0.5, m = lod ? 0.45 : 0.36;
  for (const e of [0, 1]) {
    const fw = FRAME_W[e], n = e ? 22 : 16, seg = e ? 12 : 8;
    const F = (x: number, y: number) => G(K(e, x, y), y, fo);
    for (let i = 0; i < seg; i++) {
      const ya = mix(y0, y1, i / seg), yb = mix(y0, y1, (i + 1) / seg);
      pen.bar(lat, F(0.2, ya), F(0.2, yb), m, 0.6, out);
      pen.bar(lat, F(fw, ya), F(fw, yb), m, 0.6, out);
    }
    for (let i = 0; i < n; i++) {
      const ya = mix(y0, y1, i / n), yb = mix(y0, y1, (i + 1) / n);
      pen.bar(lat, F(0.2, ya), F(fw, ya), m * 0.85, 0.45, out);
      if (lod === 0 && !e) pen.bar(lat, F(0.2, ya), F(fw, yb), 0.18, 0.3, out);
    }
  }
}
