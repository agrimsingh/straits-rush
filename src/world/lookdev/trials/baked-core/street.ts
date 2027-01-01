// Kerbs, planting, barriers and race dressing laid out from a run description.
import type { CrowdSpot } from '../../../crowds/api';
import { M, Rng, S, Xf, lerp, scaleHex, sub, type G, type V } from '../../stretch/dress/geo';
import { roadLight } from '../../stretch/dress/props';
import type { Layer, Site } from '../../stretch/dress/site';
import { sweep } from '../../stretch/dress/trackside';
import { grow, type BedSpec, type TreeSpec } from './foliage';
import type { Barrier, BarrierStyle, Bay, Bed, Ground, Kerb, Range, Run, Side, Sides, Sign, Spot, Tree, TreeRow, TreeShape, WallRide } from './index';

export interface Ramp { s0: number; s1: number; d: number; hw: number; bl: number; br: number; at(u: number, x: number): number }
export interface Probe {
  free(s: number, side: number): number;
  ground(x: number, z: number, near?: number): number;
  busy(x: number, z: number, r: number): boolean;
  walled(s: number, side: number): boolean;
  kept(s: number, pad?: number): boolean;
  /** Unwrapped s of a world point. */
  along(x: number, z: number): number;
  walls: WallRide[];
  ramps: Ramp[];
}

export const sides = (s: Sides | undefined): Side[] => (s === 1 || s === -1 ? [s] : [1, -1]);
const pick = (r: Rng, v: Range | undefined, d: Range) => { const q = v ?? d; return typeof q === 'number' ? q : r.r(q[0], q[1]); };
const GROUND: Record<Ground, [number, number]> = { soil: [M.soil, 0x4e4032], grass: [M.foliage, 0x55663a], paving: [M.paving, 0x8a8780], concrete: [M.concrete, 0x8a8884] };

export const KERB = 0.16;
const UP: V = [0, 1, 0];
const POSES = ['cheer', 'cheer', 'clap', 'watch', 'photo', 'cheer', 'clap', 'watch'];

export function face(g: G, a: V, b: V, c: V, d: V, toward: V, ao0 = 1, ao1 = 1) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const n = (uy * vz - uz * vy) * toward[0] + (uz * vx - ux * vz) * toward[1] + (ux * vy - uy * vx) * toward[2];
  if (n >= 0) g.quadW(a, b, c, d, ao0, ao1); else g.quadW(b, a, d, c, ao0, ao1);
}

type BayKind = 'board' | 'guide' | 'banner' | 'slats' | 'ribbed' | 'plain';
/** Bays of the riding wall from its entry, with relative widths. The last ones are what the camera sees near its end. */
const WALL_BAYS: [BayKind, number][] = [
  ['guide', 0.9], ['board', 1.5], ['ribbed', 0.8], ['banner', 0.9], ['guide', 0.9], ['slats', 0.9],
  ['board', 1.5], ['plain', 0.9], ['ribbed', 0.8], ['guide', 0.9], ['banner', 0.8], ['board', 1.3], ['guide', 0.8],
];
/** Cladding of the bays: scanned surface and tint. */
const CLADDING: [number, number][] = [
  [M['concrete-board'], 0x85827b], [M['plaster-rough'], 0x9a948a], [M.panel, 0x5d6670], [M.concrete, 0x74726e], [M['timber-painted'], 0x8c8a84],
];
const FOOT = 1.0, BACK = 0.2;

/**
 * The wall ride as a temporary riding wall on steel trestles. Its outermost faces stay on the collision
 * line and the relief is cut back behind it, so nothing stands in a kart's way. A negative surface
 * parameter marks a face for weathering and holds the height of the ledge above it.
 */
function ridingWall(site: Site, s0: number, s1: number, real: number, side: number) {
  // Drawn for a 7 m wall and scaled to others.
  const h = 7, k = real / h, R = site.route, r = new Rng(77), top = h - 0.32;
  const Q = (s: number, y: number, o = 0) => R.out(s, side, o, y * k);
  const count = Math.max(2, Math.round((s1 - s0) / 5)), bays = Array.from({ length: count }, (_, i) => WALL_BAYS[i % WALL_BAYS.length]!);
  const total = bays.reduce((t, b) => t + b[1], 0), DN: V = [0, -1, 0];
  let a = s0, boards = 0, flags = 0;
  bays.forEach(([kind, share], i) => {
    const L = ((s1 - s0) * share) / total, b = a + L, m = a + L / 2;
    site.at(a); const g = site.g('facade');
    const inward = sub(Q(m, 0, -1), Q(m, 0)), fwd = sub(Q(b, 0), Q(a, 0)), back: V = [-fwd[0], 0, -fwd[2]];
    const flat = (u0: number, u1: number, y0: number, y1: number, o: number, ao0 = 1, ao1 = 1) => face(g, Q(u0, y0, o), Q(u1, y0, o), Q(u1, y1, o), Q(u0, y1, o), inward, ao0, ao1);
    const worn = (ledge: number) => { g.par = -(1 + ledge * k); return g; };
    /** A block whose front lies `o` behind the riding line. */
    const block = (u0: number, u1: number, y0: number, y1: number, o: number, d = BACK, ao = 1) => {
      flat(u0, u1, y0, y1, o, ao * 0.85, ao);
      const par = g.par; g.par = 0;
      face(g, Q(u0, y0, o), Q(u0, y0, d), Q(u0, y1, d), Q(u0, y1, o), back, 0.55, 0.65);
      face(g, Q(u1, y0, o), Q(u1, y0, d), Q(u1, y1, d), Q(u1, y1, o), fwd, 0.55, 0.65);
      face(g, Q(u0, y1, o), Q(u1, y1, o), Q(u1, y1, d), Q(u0, y1, d), UP, 1, 0.8);
      face(g, Q(u0, y0, o), Q(u1, y0, o), Q(u1, y0, d), Q(u0, y0, d), DN, 0.4, 0.3);
      g.par = par;
    };
    const [mat, tint] = CLADDING[(i * 2) % CLADDING.length]!;
    const clad = (u0: number, u1: number, y0: number, y1: number, o: number, ledge = y1, surf = mat, col = tint) => {
      g.m(surf, scaleHex(col, r.r(0.88, 1.08))); worn(ledge); block(u0 + 0.025, u1 - 0.025, y0 + 0.02, y1 - 0.02, o);
    };
    const steel = (col = 0x3a3e42) => g.m(M['steel-dark'], col);
    /** A printed face in a raised steel frame, standing off the cladding at `from`. */
    const framed = (u0: number, u1: number, y0: number, y1: number, group: string, k: number, from: number, w = 0.09) => {
      steel(0x2e3236);
      block(u0 - w, u1 + w, y0 - w, y0, 0, from); block(u0 - w, u1 + w, y1, y1 + w, 0, from);
      block(u0 - w, u0, y0, y1, 0, from); block(u1, u1 + w, y0, y1, 0, from);
      g.img(site.img(group, k), 0.1, S.atlas, 0xc8c8c8); worn(y1); flat(u0, u1, y0, y1, 0.04, 0.9, 0.95);
    };
    const u0 = a + 0.2, u1 = b - 0.2, o = 0.13;

    // Plinth, backing and the steel posts between bays.
    g.m(M.concrete, scaleHex(0x6c6a65, r.r(0.9, 1.05))); worn(FOOT); block(a + 0.01, b - 0.01, -0.1, FOOT, 0, BACK, 0.9);
    g.flat(0x242424, 0.9); flat(a, b, FOOT, top, BACK, 0.6, 0.6);
    steel(0x565b60); worn(top); block(a, u0, FOOT, top, 0.01); block(u1, b, FOOT, top, 0.01);

    if (kind === 'board') {
      const y0 = r.r(2.2, 2.7), y1 = y0 + 2.5;
      clad(u0, m, FOOT, y0 - 0.2, o, y0); clad(m, u1, FOOT, y0 - 0.2, o - 0.03, y0);
      clad(u0, u1, y0 - 0.2, top, o + 0.01);
      framed(u0 + 0.4, u1 - 0.4, y0, y1, 'hoard', boards++, o);
    } else if (kind === 'guide') {
      clad(u0, u1, FOOT, 2.4, 0.08, 2.4, M['concrete-board'], 0x85827b); clad(u0, u1, 4.4, top, 0.1, top, M['concrete-board'], 0x85827b);
      framed(u0 + 0.2, u1 - 0.2, 2.55, 4.25, side < 0 ? 'guide' : 'guide-l', 0, 0.12, 0.07);
    } else if (kind === 'banner') {
      clad(u0, u1, FOOT, 3.8, o); clad(u0, u1, 3.8, top, o - 0.04);
      const w = Math.min(0.72, (u1 - u0) / 4 - 0.25);
      for (const k of [1, -1]) framed(m + k * (w + 0.25) - w, m + k * (w + 0.25) + w, 1.8, 6.1, 'flag', flags++, o);
    } else if (kind === 'slats') {
      clad(u0, u1, FOOT, 4.3, 0.07, 4.3, M['plaster-rough'], 0x9a948a);
      for (let y = 4.4; y < top - 0.25; y += 0.38) { g.m(M.timber, scaleHex(0x8a6c50, r.r(0.85, 1.08))); worn(top); block(u0 + 0.03, u1 - 0.03, y, y + 0.3, 0.05); }
    } else if (kind === 'ribbed') {
      g.m(M.corrugated, 0x66707a); worn(top); flat(u0, u1, FOOT, top, 0.16, 0.8, 0.95);
      const n = Math.round((u1 - u0) / (site.hi ? 0.6 : 0.9)), p = (u1 - u0) / n;
      for (let k = 0; k < n; k++) { const c = u0 + (k + 0.5) * p; g.m(M.paint, scaleHex(0x7a828a, r.r(0.92, 1.05))); worn(top); block(c - 0.1, c + 0.1, FOOT, top, 0.03, 0.16); }
      steel(); block(u0, u1, 3.6, 3.75, 0.01, 0.16);
    } else {
      const cut = u0 + (u1 - u0) * r.r(0.38, 0.6), y = r.r(3.0, 4.0);
      clad(u0, cut, FOOT, y, 0.03, y, M.concrete, 0x8a867e); clad(cut, u1, FOOT, y + 0.9, 0.14, y + 0.9, M['concrete-board'], 0x76746f);
      clad(u0, cut, y, top, 0.13, top, M['concrete-board'], 0x807d77); clad(cut, u1, y + 0.9, top, 0.02, top, M.panel, 0x7c4a40);
    }
    // Coping and the back of the wall.
    steel(0x4a4e52);
    sweep(site, g, a, b, side, [[0, top * k], [0, real + 0.1], [0.6, real + 0.1], [0.6, -0.2]], 3.1);
    face(g, Q(a, top, 0), Q(b, top, 0), Q(b, top, BACK), Q(a, top, BACK), DN, 0.5, 0.4);
    g.glow(0xc8b8f0, 1.5); flat(a, b, h - 0.2, h - 0.12, -0.01);
    g.metal(0x6c7074, 0.5);
    g.barW(Q(a, h - 0.5, 0.6), Q(a, 0, 3.6), 0.14); g.barW(Q(a, 0.3, 0.6), Q(a, 0.3, 3.6), 0.14); g.barW(Q(a, 3, 0.6), Q(a, 3, 2.2), 0.1);
    g.m(M.concrete, 0x8a8884).barW(Q(a - 0.6, 0.4, 3.6), Q(a + 0.6, 0.4, 3.6), 0.8);
    a = b;
  });
  for (const [s, k] of [[s0, 1], [s1, -1]] as const) {
    site.at(s); const g = site.g('facade'), d = sub(Q(s - k, 0), Q(s, 0));
    g.m(S.hazard, 0xc8a020); face(g, Q(s, -0.1, 0), Q(s, -0.1, 0.6), Q(s, h + 0.1, 0.6), Q(s, h + 0.1, 0), d);
  }
}

/** Lays out one run. Every s in `run` is already unwrapped. */
export class Street {
  trees: TreeSpec[] = []; beds: BedSpec[] = []; fans: CrowdSpot[] = [];
  readonly bays: Bay[]; readonly kerbs: Kerb[];
  private r: Rng; private pr: Rng; private seed: number;
  constructor(readonly site: Site, readonly P: Probe, readonly run: Run) {
    site.seed(run.seed ?? Math.round(run.s0));
    this.r = site.rng; this.pr = new Rng((run.seed ?? 0) + 507); this.seed = 1 + (run.seed ?? 0) * 1000;
    this.bays = run.crowds?.bays ?? []; this.kerbs = run.kerbs ?? [];
  }
  pen(s: number, layer: Layer, f?: Xf) { this.site.at(s); const g = this.site.g(layer); if (f) g.f = f; return g; }
  inBay(s: number, side: number, pad = 0) { return this.bays.some((b) => b.side === side && s > b.s0 - pad && s < b.s1 + pad); }
  onWall(s: number, side: number, pad = 0) { return this.P.walls.some((w) => w.side === side && s > w.s0 - pad && s < w.s1 + pad); }
  open(s: number, side: number, force = false) { return !this.P.kept(s) && (force || (this.P.walled(s, side) && !this.onWall(s, side))); }
  inward(s: number, side: number): V { const R = this.site.route, a = R.out(s, side, 0), b = R.out(s, side, -1); return [b[0] - a[0], 0, b[2] - a[2]]; }
  /** Height of the raised verge at a spot. */
  lift(s: number, side: number, e = 1) {
    for (const k of this.kerbs) if (s >= k.s0 && s <= k.s1 && sides(k.side).includes(side as Side) && e >= (k.offset ?? 0) && e <= (k.offset ?? 0) + (k.depth ?? 5)) return (k.height ?? KERB) - 0.02;
    return 0;
  }
  private seat(s: number, side: number, e: number) { const f = this.site.route.face(s, side, e); f.o[1] = Math.max(this.P.ground(f.o[0], f.o[2], f.o[1]), f.o[1] + this.lift(s, side, e)); return f; }

  build() {
    for (const k of this.kerbs) for (const side of sides(k.side)) this.kerb(k, side);
    for (const b of this.run.beds ?? []) this.bed(b);
    for (const row of this.run.rows ?? []) for (const side of sides(row.side)) this.row(row, side);
    for (const t of this.run.trees ?? []) this.tree(t);
    const D = this.run.dressing ?? {};
    for (const b of this.bays) this.bay(b);
    for (const b of D.barriers ?? []) for (const side of sides(b.side)) this.barrier(b, side);
    for (const q of D.rumble ?? []) for (let s = q.s0, i = 0; s < q.s1; s += 1.5, i++) {
      if (this.P.kept(s)) continue;
      const g = this.pen(s, 'barrier');
      g.m(M.paint, scaleHex(i % 2 ? 0xc8c8c4 : 0xa82c28, this.r.r(0.9, 1.03)), 0, 0.75);
      sweep(this.site, g, s, s + 1.5, q.side, [[-1.0, 0.035], [-0.45, 0.08], [0, 0.12]], 1.5);
    }
    for (const q of D.signs ?? []) this.sign(q);
    this.bays.forEach((b, i) => { this.flag({ s: b.s0 + 0.2, side: b.side, i }); if (b.s1 - b.s0 > 13) this.flag({ s: b.s1 - 0.2, side: b.side, i: i + 1 }); });
    (D.flags ?? []).forEach((q, i) => this.flag({ i, ...q }));
    for (const q of D.lamps ?? []) if (!this.P.kept(q.s)) roadLight(this.site, this.pen(q.s, 'barrier', this.seat(q.s, q.side, q.offset ?? 1.0)), 8.5);
    if (D.wallRides !== false) this.rides();
    return this;
  }

  private kerb(k: Kerb, side: Side) {
    const R = this.site.route, P = this.P, r = this.r, o = k.offset ?? 0, H = k.height ?? KERB, style = k.style ?? 'bw';
    const verge = k.verge ?? 3.4, deep = Math.max(verge, k.depth ?? 5);
    const depth = (s: number) => Math.max(0.6, Math.min(deep, P.free(s, side) - o + 0.3));
    const ok = (s: number) => this.open(s, side, k.force);
    if (style !== 'none') for (let s = k.s0, i = 0; s < k.s1 - 0.01; s += 1, i++) {
      const b = Math.min(k.s1, s + 1);
      if (!ok((s + b) / 2)) continue;
      const g = this.pen(s, 'barrier');
      if (style === 'bw') g.m(M.paint, scaleHex(i % 2 ? 0xb8b6ae : 0x2e2e30, r.r(0.88, 1.03)), 0, 0.7);
      else g.m(style === 'granite' ? M.granite : M.concrete, scaleHex(style === 'granite' ? 0x8c8a86 : 0x9a978f, r.r(0.92, 1.04)));
      sweep(this.site, g, s, b, side, [[o, -0.15], [o, H - 0.03], [o + 0.03, H], [o + 0.22, H]], 1, [0.55, 0.95, 1, 1]);
    }
    for (let s = k.s0; s < k.s1 - 0.01; s += 2) {
      const b = Math.min(k.s1, s + 2), m = (s + b) / 2;
      if (!ok(m)) continue;
      const g = this.pen(s, 'ground'), at = (q: number, e: number, h = H - 0.01) => R.out(q, side, o + e, h);
      const da = depth(s), db = depth(b), va = Math.min(verge, da), vb = Math.min(verge, db);
      g.m(...GROUND[this.inBay(m, side) ? 'paving' : k.ground ?? 'soil']);
      face(g, at(s, 0.2), at(b, 0.2), at(b, vb), at(s, va), UP, 0.8, 0.8);
      g.m(...GROUND[k.back ?? 'grass']);
      if (da > va + 0.05) face(g, at(s, va), at(b, vb), at(b, db, -0.02), at(s, da, -0.02), UP);
      const n = this.inward(s, side);
      face(g, at(s, da, -0.4), at(b, db, -0.4), at(b, db, -0.02), at(s, da, -0.02), [-n[0], 0, -n[2]]);
    }
  }

  bed(b: Bed) {
    const R = this.site.route, P = this.P;
    const add = (inner: V[], outer: V[], at: number) => {
      // Long beds are split so each piece takes its own level of detail.
      const n = Math.min(inner.length, outer.length);
      for (let i = 0; i < n - 1; i += 20) {
        const j = Math.min(n, n - i < 26 ? n : i + 21);
        this.beds.push({ kind: b.kind ?? 'hedge', height: b.height ?? 0.9, inner: inner.slice(i, j), outer: outer.slice(i, j), at: at + (i ? P.along(inner[i]![0], inner[i]![2]) - at : 0), density: b.density ?? 1, tint: b.tint, spacing: b.spacing });
        if (j === n) break;
      }
    };
    if (b.inner && b.outer) { if (b.inner.length > 1) add(b.inner, b.outer, b.s0 ?? P.along(b.inner[0]![0], b.inner[0]![2])); return; }
    const a = b.s0 ?? this.run.s0, z = b.s1 ?? this.run.s1, o = b.offset ?? 0.3;
    for (const side of sides(b.side)) {
      let run: number[] = [];
      const flush = () => {
        if (run.length > 2) {
          let w = b.depth ?? 2.2;
          if (b.spare !== undefined) w = Math.max(0.8, Math.min(w, Math.min(...run.map((s) => P.free(s, side))) - o - b.spare));
          const edge = (e: number) => run.map((s) => {
            const p = R.out(s, side, e, this.lift(s, side, o + 0.1) - 0.01);
            if (o > 3) p[1] = Math.max(p[1] - 1.5, Math.min(p[1] + 1.5, P.ground(p[0], p[2], p[1]) + this.lift(s, side, o + 0.1)));
            return p;
          });
          add(edge(o), edge(o + w), run[0]!);
        }
        run = [];
      };
      const ok = (s: number) => {
        if (!this.open(s, side, b.force) || this.inBay(s, side)) return false;
        if (b.force) return true;
        if (P.free(s, side) < o + 1) return false;
        if (o > 3) { const p = R.out(s, side, o + 0.5); return !P.busy(p[0], p[2], 0.5); }
        return true;
      };
      for (let s = a; s <= z + 0.01; s += 2) { if (ok(s) && ok(Math.min(z, s + 1))) run.push(s); else flush(); }
      flush();
    }
  }

  private plant(t: TreeShape, p: V, s: number, n: V, lean: number, maxR = 99, seed?: number) {
    const r = this.pr, forms = t.form === undefined ? ['street', 'round'] as const : Array.isArray(t.form) ? t.form : [t.form];
    const h = pick(r, t.height, [13, 15.5]), w = Math.min(maxR, pick(r, t.width, [8.6, 10]) / 2), c = Math.min(h * 0.75, pick(r, t.clear, [6.2, 7]));
    this.trees.push(grow(p, h, w, c, r.pick(forms), [n[0] * lean, 0, n[2] * lean], seed ?? this.seed++, s, t.density ?? 1, t.tint));
  }
  private foot(s: number, side: number, e: number) {
    const p = this.site.route.out(s, side, e, this.lift(s, side, e) - 0.03), g = this.P.ground(p[0], p[2], p[1]);
    p[1] = e > 6 && Math.abs(g - p[1]) < 4 ? Math.max(g, this.lift(s, side, e) ? p[1] : g) : Math.max(p[1], g);
    return p;
  }
  tree(t: Tree) {
    const lean = pick(this.pr, t.lean, 2.4);
    if (t.pos) {
      const [x, z] = t.pos.length === 3 ? [t.pos[0], t.pos[2]] : t.pos, s = t.s ?? this.P.along(x, z);
      const y = t.pos.length === 3 ? t.pos[1] : this.P.ground(x, z, this.site.route.p(s, 0)[1]);
      if (this.P.kept(s) || (!t.force && this.P.busy(x, z, 1))) return;
      const c = this.site.route.p(s, 0), l = Math.hypot(c[0] - x, c[2] - z) || 1;
      this.plant(t, [x, y, z], s, [(c[0] - x) / l, 0, (c[2] - z) / l], t.lean === undefined ? 0 : lean, 99, t.seed);
      return;
    }
    const s = t.s ?? this.run.s0, side = t.side ?? 1, p = this.foot(s, side, t.offset ?? 2.4);
    if (this.P.kept(s) || (!t.force && this.P.busy(p[0], p[2], 1.5))) return;
    this.plant(t, p, s, this.inward(s, side), lean, 99, t.seed);
  }
  private row(row: TreeRow, side: Side) {
    const r = this.pr, P = this.P, fit = row.fit !== false, off = row.offset ?? 2.4;
    for (let s = row.s0; s < row.s1; s += Math.max(2, pick(r, row.spacing, [8.5, 10.5]))) {
      if (P.kept(s, 1)) continue;
      const room = P.free(s, side);
      if (!row.force && room < (row.room ?? 3.5)) continue;
      const base = typeof off === 'number' ? off : off[0] + ((off[1] - off[0]) * (s - row.s0)) / Math.max(1, row.s1 - row.s0);
      const bay = this.inBay(s, side, 1), want = bay ? Math.max(base, row.bayOffset ?? 5.2) : base;
      const e = fit && !row.force ? Math.min(room - 1, want) : want;
      if (bay && e < Math.min(4.5, want - 0.7)) continue;
      const p = this.foot(s, side, e);
      if (!row.force && P.busy(p[0], p[2], 1.5)) continue;
      const lean = pick(r, row.lean, 2.4);
      this.plant(row, p, s, this.inward(s, side), bay ? row.bayLean ?? lean + 0.6 : lean, fit && !row.force && room < 14 ? (room - e) * 0.8 + 2 : 99);
    }
  }

  private span(a: number, b: number, side: number, e: number): [Xf, number] {
    const R = this.site.route, p = R.out(a, side, e), q = R.out(b, side, e), m = lerp(p, q, 0.5), n = this.inward((a + b) / 2, side);
    return [Xf.facing(m, n[0], n[2]), Math.hypot(q[0] - p[0], q[2] - p[2])];
  }
  barrier(B: Barrier, side: Side) {
    const { site, r } = this, a0 = B.s0, b0 = B.s1, style: BarrierStyle = B.style ?? 'fence';
    if (b0 - a0 < 1) return;
    const n = Math.max(1, Math.round((b0 - a0) / (style === 'rail' ? 2.5 : 3))), L = (b0 - a0) / n;
    for (let i = 0; i < n; i++) {
      const a = a0 + i * L, b = a + L;
      if (!this.open(a + L / 2, side, B.force)) continue;
      const g = this.pen(a, 'barrier'), [f, w] = this.span(a, b, side, 0); g.f = f;
      const h = w / 2;
      if (style === 'rail') {
        g.m(M.paint, scaleHex(0xc8a020, r.r(0.9, 1.04)), 0, 0.6);
        for (const x of [-h + 0.04, h - 0.04]) { g.bar([x, 0, -0.2], [x, 1.1, -0.2], 0.05); g.bar([x * 0.8, 0.03, -0.5], [x * 0.8, 0.03, 0.05], 0.05); }
        for (const y of [0.2, 1.1]) g.bar([-h + 0.04, y, -0.2], [h - 0.04, y, -0.2], 0.05);
        for (let x = -h + 0.25; x < h - 0.15; x += site.hi ? 0.16 : 0.3) g.bar([x, 0.2, -0.2], [x, 1.1, -0.2], 0.025);
        continue;
      }
      if (style === 'heavy') {
        g.m(M.paint, scaleHex(Math.floor(i / 2) % 2 ? 0xc4c4c0 : 0x9c302a, r.r(0.92, 1.04)), 0, 0.7);
        sweep(site, g, a + 0.02, b - 0.02, side, [[0, -0.1], [0, 0.25], [0.08, 0.4], [0.12, 0.95], [0.18, 1.0], [0.5, 1.0], [0.56, 0.95], [0.6, -0.1]], 1.6, [0.5, 0.8, 0.9, 1, 1, 1, 0.9, 0.6]);
        if (i % 4 === 1) g.img(site.img('board', (i >> 2) + (side > 0 ? 0 : 2)), 0.1, S.atlas, 0xc8c8c8).panel(-1.1, 0.45, 1.1, 0.93, -0.08);
        continue;
      }
      g.m(M.concrete, scaleHex(0xa8a6a0, r.r(0.92, 1.04)));
      sweep(site, g, a + 0.01, b - 0.01, side, [[0, -0.1], [0, 0.22], [0.1, 0.38], [0.16, 0.9], [0.4, 0.9], [0.46, 0.38], [0.56, 0.22], [0.56, -0.1]], 3.1, [0.5, 0.85, 0.9, 1, 1, 0.9, 0.8, 0.5]);
      if ((i + (side > 0 ? 0 : 1)) % 3 !== 2) {
        g.flat(0x262626).bx(-h + 0.12, 0.36, -0.1, h - 0.12, 0.98, -0.07);
        g.img(site.img('board', Math.floor(a0) + (i >> 1)), 0.1, S.atlas, 0xc8c8c8).panel(-h + 0.14, 0.38, h - 0.14, 0.96, -0.065);
      }
      if (style === 'low') continue;
      g.metal(0x7c8288, 0.55);
      g.rod([h, 0.8, -0.3], [h, 3.0, -0.3], 0.04, 5);
      g.bar([h, 3.0, -0.3], [h, 3.5, 0.1], 0.06);
      for (const [y, z] of [[3.0, -0.3], [3.5, 0.1], [1.1, -0.3]] as const) g.bar([-h, y, z], [h, y, z], 0.03);
      if (site.hi) {
        for (let y = 1.4; y < 3; y += 0.32) g.bar([-h, y, -0.3], [h, y, -0.3], 0.012);
        for (let x = -h + 0.3; x < h - 0.1; x += 0.3) g.bar([x, 1.1, -0.3], [x, 3.0, -0.3], 0.012);
      } else for (let y = 1.6; y < 3; y += 0.5) g.bar([-h, y, -0.3], [h, y, -0.3], 0.015);
    }
  }
  private bay(b: Bay) {
    const r = this.r, miss = 1 - (b.fill ?? 1);
    if (b.barrier !== 'none') this.barrier({ s0: b.s0, s1: b.s1, side: b.side, style: b.barrier ?? 'fence' }, b.side);
    for (let s = b.s0 + 0.6; s < b.s1 - 0.4; s += r.r(0.65, 0.95)) for (let row = 0; row < (b.rows ?? 3); row++) {
      if (this.P.kept(s)) continue;
      const e = 1.3 + row * 0.85 + r.r(-0.1, 0.15);
      if (e > this.P.free(s, b.side) - 0.4 || r.p(miss + 0.12 + row * 0.2)) continue;
      const f = this.seat(s + row * 0.3, b.side, e), p = f.o;
      this.fans.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading((b.side > 0 ? -0.3 : 0.3) + r.r(-0.3, 0.3)), pose: r.pick(POSES) });
    }
  }
  private sign(q: Sign) {
    if (this.P.kept(q.s)) return;
    const R = this.site.route, dist = ['150', '100', '50'].indexOf(q.kind), chev = q.kind.startsWith('chev');
    const group = dist >= 0 ? 'dist' : q.kind, i = dist >= 0 ? dist : q.i ?? 0;
    const w = q.width ?? (chev ? 3.4 : dist >= 0 ? 1.1 : 3), h = q.height ?? (chev ? 0.8 : dist >= 0 ? 0.82 : 0.66), y = q.y ?? (dist >= 0 ? 1.4 : 1.5);
    const p = R.out(q.s, q.side, q.offset ?? 1.1), c = R.p(q.s - (q.back ?? 28), 0), g = this.pen(q.s, 'barrier', Xf.facing(p, c[0] - p[0], c[2] - p[2]));
    g.metal(0x808488, 0.5); for (const x of [-w * 0.35, w * 0.35]) g.rod([x, -0.3, -0.06], [x, y + h, -0.06], 0.045, 6);
    g.flat(0x3a3c3e).bx(-w / 2, y, -0.04, w / 2, y + h, 0);
    g.img(this.site.img(group, i), 0.3, S.atlas, 0xd0d0d0).panel(-w / 2 + 0.03, y + 0.03, w / 2 - 0.03, y + h - 0.03, 0.005);
  }
  private flag(q: Spot) {
    if (this.P.kept(q.s)) return;
    const g = this.pen(q.s, 'barrier', this.seat(q.s, q.side, q.offset ?? 0.9));
    g.metal(0x9aa0a6, 0.5).cyl(0, -0.2, 0, 0.06, 6.2, 8, 0.04);
    g.in(g.f.at(0, 0, 0, Math.PI / 2), () => {
      g.metal(0x9aa0a6, 0.5).rod([0, 5.8, 0], [1.0, 5.8, 0], 0.02, 4); g.rod([0, 3.0, 0], [1.0, 3.0, 0], 0.02, 4);
      g.img(this.site.img('flag', q.i ?? 0), 0.2, S.atlas, 0xc0c0c0).grid(4, 4, (u, v) => [0.1 + u * 0.9, 3.05 + v * 2.7, Math.sin(u * 5 + v * 3) * 0.04]);
      g.grid(4, 4, (u, v) => [1.0 - u * 0.9, 3.05 + v * 2.7, Math.sin((1 - u) * 5 + v * 3) * 0.04 - 0.005]);
    });
  }
  private rides() {
    const { site, P } = this, R = site.route, pen = (s: number, l: Layer) => this.pen(s, l);
    for (const w of P.walls) ridingWall(site, w.s0, w.s1, w.h, w.side);
  for (const m of P.ramps) {
    const g = pen(m.s0, 'facade'), N = 8;
    const xs = [-m.hw - m.br, -m.hw - m.br / 2, -m.hw, 0, m.hw, m.hw + m.bl / 2, m.hw + m.bl];
    const pt = (u: number, x: number, lift = 0.03) => R.p(m.s0 + (m.s1 - m.s0) * u, m.d + x, m.at(u, x) + lift);
    g.m(S.asphalt, 0x5a5a5a);
    for (let i = 0; i < N; i++) for (let j = 0; j < xs.length - 1; j++) if (xs[j + 1]! > xs[j]!) face(g, pt(i / N, xs[j]!), pt(i / N, xs[j + 1]!), pt((i + 1) / N, xs[j + 1]!), pt((i + 1) / N, xs[j]!), UP);
    const fwd = sub(pt(1, 0), pt(0, 0));
    g.m(M.concrete, 0x6a6a68);
    for (let j = 0; j < xs.length - 1; j++) if (xs[j + 1]! > xs[j]!) face(g, R.p(m.s1, m.d + xs[j]!, 0), R.p(m.s1, m.d + xs[j + 1]!, 0), pt(1, xs[j + 1]!), pt(1, xs[j]!), fwd);
    // Painted guide chevrons on the ramp.
    g.m(M.paint, 0xc8c0e0, 0.2);
    for (const u of [0.35, 0.7]) for (const k of [-1, 1]) face(g, pt(u - 0.15, k * 1.4, 0.05), pt(u - 0.05, k * 1.4, 0.05), pt(u + 0.15, 0, 0.05), pt(u + 0.05, 0, 0.05), UP);
  }
  }
}
