import { bevelBox, closeOnly, closeSwap } from '../../core/detail';
import { Rng, clamp, hexToRgb, shadeHex } from '../../core/geom';
import type { Scan } from '../../core/scans';
import type { BuildCtx } from '../../core/kit';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameBetween } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Frontage, Hex, Material, Part, Vec2, Vec3 } from '../../core/types';
import type { Probe } from './host';
import type { Look } from './style';
import { tierOf } from './budget';
import { emit } from './style';
import { liveOn, sow } from '../shophouse/interiors';
import type { Species } from '../shophouse/interiors';
import { backdropPane, liveRooms } from './backdrop';
import type { Backdrop } from './backdrop';

export const SIDES = F_FRONT | F_LEFT | F_RIGHT;
export const UNDER = F_FRONT | F_LEFT | F_RIGHT | F_BOTTOM;
export const LEDGE = F_FRONT | F_LEFT | F_RIGHT | F_TOP;

/** Scanned finish that suits a procedural material and tint. */
export function scanFor(mat: Material, col: Hex): Scan | undefined {
  const [r, g, b] = hexToRgb(col), l = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
  switch (mat) {
    case 'metal': return r - b > 28 ? 'bronze' : l < 0.36 ? 'steel-dark' : l > 0.68 ? 'steel-brushed' : 'aluminium';
    case 'granite': return 'granite-polished';
    case 'stone': return l > 0.68 ? 'marble' : 'limestone';
    case 'tile': return 'tile';
    case 'timber': return 'timber';
    case 'fabric': return 'fabric';
    default: return undefined;
  }
}

/** Drawing state for one frontage. */
/** [species, height, crown] of plants kept in pots. */
const POTTED: [Species, number, number][] = [['broadleaf-cluster', 0.8, 0.9], ['golden-cane-palm', 1.4, 0.95], ['heliconia', 1.0, 0.75], ['broadleaf-cluster', 0.75, 0.85], ['ixora', 0.7, 0.7]];

export class Pen {
  g: Sink; r: Rng; p: Part['p'];
  s0: number; s1: number; h0: number; h1: number; w: number; h: number;
  /** door span */ da: number; db: number; dh: number;
  /** plane of the infill */ d: number;
  /** 0 minimal, 1 reduced, 2 full */ q: number;
  /** room for bevels and small fittings */ rich: boolean;
  /** 0 low … 3 ultra */ tier: number;
  /** beside a race route */ route = false;
  seed: number; ao: number;
  /** host geometry around this frontage, when known */ host: Probe | null = null;
  /** host wall colour beside the opening */ wall: Hex;
  /** ground storey top above the floor */ head: number;
  /** triangles kept back for signage */ reserve = 0;
  /** the tenant's room, once laid out */ back: Backdrop | null = null;
  /** depth of the open bay, once built */ bay = 0;
  /** full-height mullions drawn on the glazing line: [s, bottom, top] */ posts: [number, number, number][] = [];
  /** underside of the lowest sign or canopy crossing the opening */ ceil = Infinity;
  /** height of the solid base under the side lights */ kick = 0;
  /** a projecting portal already frames the door */ portal = false;
  /** an awning or canopy covers the front */ covered = false;
  private t0: number; private c0: number;
  /** extra pieces for the close tier, emitted once the front is complete */ private later: (() => void)[] = [];
  constructor(public ctx: BuildCtx, public f: Frontage, public fr: Frame, public part: Part, public L: Look, public budget: number) {
    const o = f.opening, door = f.doors[0];
    this.g = ctx.g; this.r = new Rng(L.tenant.seed ^ 0x3a1); this.p = part.p; this.t0 = ctx.g.triCount; this.c0 = ctx.g.closeTris;
    this.s0 = o.from; this.s1 = o.to; this.h0 = o.sill; this.h1 = o.top; this.w = o.to - o.from; this.h = o.top - o.sill;
    const mid = door ? door.along : (o.from + o.to) / 2, hw = (door?.width ?? 1.8) / 2;
    this.da = clamp(mid - hw, o.from, o.to); this.db = clamp(mid + hw, o.from, o.to); this.dh = clamp(door?.height ?? 2.4, o.sill, o.top);
    // absorb slivers beside and above the door
    if (this.da - this.s0 < 0.3) this.da = this.s0;
    if (this.s1 - this.db < 0.3) this.db = this.s1;
    if (this.h1 - this.dh < 0.2) this.dh = this.h1;
    this.d = -0.18;
    this.q = budget >= 300 ? 2 : budget >= 130 ? 1 : 0;
    this.tier = tierOf(ctx);
    this.rich = this.tier > 1 ? budget >= 600 : budget >= 1100;
    this.seed = f.seed % 251;
    this.ao = f.recess > 0.8 ? 0.82 : 1;
    this.head = ctx.plan.height - (f.floorY - ctx.b.groundY);
    this.wall = part.p.wall;
  }
  /** Whether this front is close enough to the player to deserve modelled relief. */
  get deep() { return this.tier > 0 && this.q > 0 && (this.route || this.tier > 1) && !this.host?.shell && liveRooms(); }
  get used() { return this.flushing ? this.g.closeTris - this.c0 : this.g.triCount - this.t0 - this.furnished; }
  /** triangles spent on a furnished bay, outside the front's own budget */ furnished = 0;
  private flushing = false;
  /** Whether `n` more triangles fit the budget. */
  can(n: number) { return this.used + n + this.reserve <= this.budget; }

  surf(mat: Material, color: Hex, spill = 0, ao = 1, rough?: number) {
    this.g.surf({ mat, color, rough, scan: scanFor(mat, color), ao: ao * this.ao, glow: spill && this.L.spill ? Math.min(0.35, emit(color, spill * 0.5 * this.L.spill)) : 0 });
  }
  /** Queue fixed detail for the close tier. It stays when the frontage opens, so keep it out of the opening. */
  near(fn: () => void) { if (this.ctx.close) this.later.push(fn); }
  /** Queue detail inside the opening for the close tier. It gives way while the frontage is open. */
  nearIn(fn: () => void) { if (this.ctx.close) this.inner.push(fn); }
  private inner: (() => void)[] = [];
  /** Queue structural relief inside the opening that casts its own shadows. */
  nearCast(fn: () => void) { if (this.ctx.close) this.cast.push(fn); }
  private cast: (() => void)[] = [];
  /** Note something crossing the opening, so relief stops below it. */
  under(y: number) { if (y < this.h1) this.ceil = Math.min(this.ceil, y); }
  /** Emit queued close detail within `budget` triangles. */
  flush(budget: number) {
    if (!this.later.length && !this.inner.length && !this.cast.length) return;
    const keep = [this.budget, this.reserve, this.q], rich = this.rich;
    this.flushing = true; this.c0 = this.g.closeTris; this.budget = budget; this.reserve = 0; this.q = 2; this.rich = true;
    // structure first, so it survives a tight budget
    if (this.cast.length) closeOnly(this.ctx, () => { for (const fn of this.cast) if (this.can(12)) fn(); }, { frontage: this.f.id, shadow: 'swap' });
    if (this.inner.length) closeOnly(this.ctx, () => { for (const fn of this.inner) if (this.can(12)) fn(); }, { frontage: this.f.id, shadow: this.cast.length ? 'none' : undefined });
    if (this.later.length) closeOnly(this.ctx, () => { for (const fn of this.later) if (this.can(12)) fn(); });
    this.cast = [];
    this.flushing = false; [this.budget, this.reserve, this.q] = keep; this.rich = rich; this.later = []; this.inner = [];
  }
  /** Fixed piece with a richer stand-in near the camera. */
  swap(base: () => void, rich: () => void) {
    const was = this.rich;
    closeSwap(this.ctx, base, () => { this.rich = true; rich(); });
    this.rich = was;
  }
  rect(a: number, b: number, c: number, d: number, z = this.d) { this.g.rect(this.fr, a, b, c, d, z); }
  box(a: number, b: number, z0: number, c: number, d: number, z1: number, faces = SIDES) {
    if (c - a < 0.005 || d - b < 0.005) return;
    if (this.rich && Math.min(c - a, d - b) > 0.06) bevelBox(this.g, this.fr, a, b, z0, c, d, z1, { bevel: 0.015, faces });
    else this.g.box(this.fr, a, b, z0, c, d, z1, this.q ? faces : F_FRONT);
  }
  at(s: number, h: number, d: number): Vec3 { return at(this.fr, s, h, d); }
  pane(slot: number, a: number, b: number, c: number, d: number, z = this.d, bars = false, k = 0, room?: [number, number, number, number]) {
    if (this.back) backdropPane(this.g, this.fr, this.back, a, b, c, d, z, bars);
    else this.g.pane(this.fr, slot, a, b, c, d, z, { bars, seed: this.seed + k * 37, room });
  }
  infill(role: 'door' | 'glass', fn: () => void) { this.g.beginInfill(this.f.id, role); fn(); this.g.endInfill(); }
  /** Call fn(a, c, side) for each span beside the door. */
  sides(fn: (a: number, c: number, side: number) => void) {
    if (this.da - this.s0 > 0.01) fn(this.s0, this.da, -1);
    if (this.s1 - this.db > 0.01) fn(this.db, this.s1, 1);
  }

  /** Glazing split for door and full opening, all looking into one room. */
  glazing(slot: number, o: { kick?: number; kickMat?: Material; kickCol?: Hex; bars?: boolean; z?: number } = {}) {
    const z = o.z ?? this.d, kick = o.kick ? this.h0 + o.kick : this.h0;
    // each tenant's room has its own proportions
    const v = ((this.f.seed >>> 5) % 5) / 4, room: [number, number, number, number] | undefined = this.s1 - this.s0 < 29 ? [this.s0 - v * 0.8, this.h0, this.s1 + v * 0.3, this.h1 + v * 0.6] : undefined;
    const st = this.g.save();
    this.infill('door', () => this.pane(slot, this.da, this.h0, this.db, this.dh, z, false, 0, room));
    this.infill('glass', () => {
      this.sides((a, c, i) => this.pane(slot, a, this.back?.back ? this.h0 : kick, c, this.h1, z, o.bars && !room, room ? 0 : 2 + i, room));
      if (this.dh < this.h1 - 0.01) this.pane(slot, this.da, this.dh, this.db, this.h1, z, false, room ? 0 : 5, room);
      if (o.kick) { this.surf(o.kickMat ?? this.L.frameMat, o.kickCol ?? this.L.frame); this.sides((a, c) => this.rect(a, this.h0, c, kick, z)); }
    });
    this.g.restore(st);
  }

  /** A frame perpendicular to the wall at `s`, starting at depth d0 and running outward by len. side 1 faces +s. */
  cross(s: number, d0: number, len: number, side: 1 | -1): Frame {
    const a = this.at(s, 0, d0), b = this.at(s, 0, d0 + len), A: Vec2 = [a[0], a[2]], B: Vec2 = [b[0], b[2]];
    return side > 0 ? frameBetween(B, A, this.fr.y) : frameBetween(A, B, this.fr.y);
  }

  /** Quad with an explicit shading normal and per-corner shade, optionally its own colour. */
  skin(q: Vec3[], n: Vec3, shade: number[] = [1, 1, 1, 1], col?: Hex[]) {
    const g = this.g, l = Math.hypot(n[0], n[1], n[2]);
    let i0 = 0;
    for (let i = 0; i < 4; i++) {
      if (col) g.color(col[i]);
      const p = q[i], v = g.vtx(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, p[0] * this.fr.tx + p[2] * this.fr.tz, p[1] + p[0] * this.fr.nx + p[2] * this.fr.nz, shade[i]);
      if (!i) i0 = v;
    }
    g.tri(i0, i0 + 1, i0 + 2); g.tri(i0, i0 + 2, i0 + 3);
  }

  /** Quad in frame coordinates: corners [s, h, d], counter-clockwise from the front. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, ao?: [number, number, number, number]) {
    this.g.quad(this.at(a[0], a[1], a[2]), this.at(b[0], b[1], b[2]), this.at(c[0], c[1], c[2]), this.at(d[0], d[1], d[2]), ao);
  }
  /** Upright member swept along a [s, d] profile, ordered left to right across its face. */
  sweepUp(prof: number[], b: number, t: number) {
    for (let i = 0; i + 3 < prof.length; i += 2) {
      const s0 = prof[i], z0 = prof[i + 1], s1 = prof[i + 2], z1 = prof[i + 3], k0 = z0 < z1 ? 0.72 : 1, k1 = z1 < z0 ? 0.72 : 1;
      this.quad([s0, b, z0], [s1, b, z1], [s1, t, z1], [s0, t, z0], [k0 * 0.85, k1 * 0.85, k1, k0]);
    }
  }
  /** Level member swept along a [h, d] profile, ordered bottom to top across its face. */
  sweepAcross(prof: number[], a: number, c: number) {
    for (let i = 0; i + 3 < prof.length; i += 2) {
      const h0 = prof[i], z0 = prof[i + 1], h1 = prof[i + 2], z1 = prof[i + 3], k0 = z0 < z1 ? 0.65 : 0.95, k1 = z1 < z0 ? 0.75 : 1;
      this.quad([a, h0, z0], [c, h0, z0], [c, h1, z1], [a, h1, z1], [k0, k0, k1, k1]);
    }
  }
  /** Mullion at s with a bevelled section. */
  post(s: number, b: number, t: number, w = 0.06, depth = 0.07, z = this.d) {
    const e = w / 2, f = z + depth;
    if (z === this.d && t - b > 1.2 && !this.flushing) this.posts.push([s, b, t]);
    if (!this.q) this.rect(s - e, b, s + e, t, z + 0.02);
    else if (this.rich && w >= 0.08) bevelBox(this.g, this.fr, s - e, b, z - 0.04, s + e, t, f, { bevel: Math.min(0.025, w * 0.25), faces: SIDES });
    else if (this.q > 1) this.sweepUp([s - e, z - 0.03, s - e * 0.6, f, s + e * 0.6, f, s + e, z - 0.03], b, t);
    else this.sweepUp([s - e, z, s, f, s + e, z], b, t);
  }
  rail(a: number, c: number, h: number, w = 0.06, depth = 0.07, z = this.d) {
    const e = w / 2, f = z + depth;
    if (c - a < 0.01) return;
    if (!this.q) this.rect(a, h - e, c, h + e, z + 0.025);
    else if (this.q > 1) this.sweepAcross([h - e, z - 0.03, h - e * 0.6, f, h + e * 0.6, f, h + e, z - 0.03], a, c);
    else this.sweepAcross([h - e, z, h, f, h + e, z], a, c);
  }
  /** Raised panel with chamfered edges on plane z. */
  panel(a: number, b: number, c: number, t: number, z: number, dep = 0.03, k = 0.04) {
    if (c - a < k * 2.5 || t - b < k * 2.5) return;
    const f = z + dep;
    if (!this.rich) { this.rect(a + k, b + k, c - k, t - k, f); return; }
    // a chamfer all round, without straight sides
    this.rect(a + k, b + k, c - k, t - k, f);
    this.quad([a, b, z], [c, b, z], [c - k, b + k, f], [a + k, b + k, f], [0.6, 0.6, 0.9, 0.9]);
    this.quad([c, b, z], [c, t, z], [c - k, t - k, f], [c - k, b + k, f], [0.7, 0.7, 1, 1]);
    this.quad([c, t, z], [a, t, z], [a + k, t - k, f], [c - k, t - k, f], [0.8, 0.8, 1, 1]);
    this.quad([a, t, z], [a, b, z], [a + k, b + k, f], [a + k, t - k, f], [0.7, 0.7, 1, 1]);
  }
  /** Cluster of arching leaves rooted at (s, h, z). */
  leaves(s: number, h: number, z: number, r: number, hgt: number, n: number, col: Hex, glow = 0) {
    const g = this.g, R = new Rng(this.seed * 31 + Math.round(s * 10)), f = this.fr;
    if (liveRooms() && liveOn(g)) {
      // real vegetation in place of modelled leaves
      const [sp, H, C] = POTTED[(this.L.tenant.seed + (r > 0.5 ? 1 : 0)) % POTTED.length], k = clamp(r / 0.4, 0.8, 1.5);
      sow(g, this.at(s, h - 0.04, z), sp, H * k, C * Math.min(k, 1.3));
      return;
    }
    for (let i = 0; i < n; i++) {
      if (i % 4 === 0) g.surf({ mat: 'foliage', color: shadeHex(col, 0.85 + (i % 3) * 0.15), ao: this.ao, glow });
      const an = i * 2.4 + R.next(), cs = Math.cos(an), sn = Math.sin(an), up = (i % 3) / 2, t = 0.55 + up * 0.5 + R.range(-0.1, 0.1), out = r * (1.1 - up * 0.5) * R.range(0.8, 1.1), w = r * 0.36;
      const nx = f.tx * cs + f.nx * sn, nz = f.tz * cs + f.nz * sn;
      const P = (o: number, y: number, k: number) => { const q = this.at(s + cs * o - sn * k, h + y, z + sn * o + cs * k); return g.vtx(q[0], q[1], q[2], nx * 0.6, 0.8, nz * 0.6, o, y, 0.6 + 0.4 * Math.min(1, y / hgt)); };
      const A = P(0, 0, 0), B = P(out * 0.55, hgt * t * 0.9, w), C = P(out, hgt * t * (0.85 + up * 0.2), 0), D = P(out * 0.55, hgt * t * 0.9, -w);
      g.tri(A, B, C); g.tri(A, C, D); g.tri(A, C, B); g.tri(A, D, C);
    }
  }
  /** Evenly spaced mullions over [a, c]. */
  bays(a: number, c: number, step: number, b: number, t: number, w = 0.06, max = 8) {
    const n = clamp(Math.round((c - a) / step), 1, max);
    for (let i = 1; i < n; i++) this.post(a + ((c - a) * i) / n, b, t, w);
  }
}
