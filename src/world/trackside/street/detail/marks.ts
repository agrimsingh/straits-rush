// Carries the finer markings of each real street onto the rebuilt lanes: legends, bus stop zones,
// lane-sized yellow boxes, dividers, splits and the arrows the base layout left out.
import { arrowFor, isMerge, isTurn, pocketSide, type Approach, type Mark, type Plan } from '../../../roads/markings/plan';
import type { ArrowKind } from '../../../roads/markings/styles';
import { Ctx } from '../../ctx';
import { clamp } from '../../geo';
import { streetLayout } from '../../../roads/markings/street-layout';
import { ARROW, BUS, MISPLACED_STOPS, STEP, laneShift, type Hit, type Layout, type Row, type Run } from '../layout';
import { clean, naturalWidth } from './atlas';
import { INK, LINE, dOf, type Item } from './items';
import { PLACES, type Place } from './places';

export interface Detail { items: Item[]; keys: string[]; counts: Record<string, number> }

const NONE = -1e5;
const WORDS = new Set(['SLOW', 'AHEAD', 'HUMP', 'X-ING', '60', '50', '40', '70', '80', 'TURN', 'LEFT', 'KEEP', 'CLEAR', 'BUS']);
const arrowCode = (k: string): number => (k in ARROW ? ARROW[k as keyof typeof ARROW] : k === 'slightLeft' ? ARROW.left : k === 'slightRight' ? ARROW.right : 0);
const isArrow = (k: string) => k in ARROW || ['slightLeft', 'slightRight', 'mergeLeft', 'mergeRight', 'uturn'].includes(k);

interface Keep { s0: number; s1: number; d: number; hw: number; rail?: boolean }

/** Stretches of the route that race furniture occupies. */
function keepOut(ctx: Ctx): Keep[] {
  const t = ctx.track, out: Keep[] = [], all = 99;
  for (const r of t.ramps ?? []) if (r.path === 0) out.push({ s0: r.s - r.length - 6, s1: r.s + 6, d: r.offset, hw: r.width / 2 + 1 });
  for (const r of t.pads ?? []) if (r.path === 0) out.push({ s0: r.s - r.length / 2 - 2.5, s1: r.s + r.length / 2 + 2.5, d: r.offset, hw: r.width / 2 + 0.8 });
  for (const r of t.boostStrips ?? []) if (r.path === 0 && !r.full && r.s1 - r.s0 <= 40) out.push({ s0: r.s0 - 2, s1: r.s1 + 2, d: r.offset, hw: r.width / 2 + 0.8 });
  for (const r of t.rails ?? []) if (r.path === 0) out.push({ s0: r.s0 - 3, s1: r.s1 + 3, d: r.offset, hw: 1, rail: true });
  for (const r of t.itemRows ?? []) if (r.path === 0) out.push({ s0: r.s - 5, s1: r.s + 4, d: 0, hw: all });
  for (const r of t.hazards ?? []) if (r.path === 0) out.push({ s0: r.s - r.radius - 3, s1: r.s + r.radius + 3, d: r.offset, hw: r.radius + 1 });
  return out;
}

export function planDetail(ctx: Ctx, l: Layout, plan: Plan): Detail {
  const out: Detail = { items: [], keys: [], counts: {} };
  const keep = keepOut(ctx), places = PLACES.filter((p) => p.track === ctx.track.id);
  for (const p of places) {
    const each = (sp: [number, number] | undefined, f: (w: Row) => void) => { if (sp) for (let i = sp[0]; i <= sp[1]; i++) if (l.rows[i]?.run) f(l.rows[i]!); };
    each(p.through, (w) => { w.open = false; w.paint = [true, true]; w.kerbPaint = true; });
    each(p.bare, (w) => { w.open = true; w.cross = null; w.stop = [NONE, NONE]; w.arrow = [NONE, NONE]; });
    each(p.dashes, (w) => { w.divider = [0, 0]; });
  }
  for (const r of l.runs) r.groups.forEach((G, g) => {
    // Legends and arrows that face the driver confuse the racing line.
    if (G.dir > 0) new Group(ctx, l, plan, r, g, keep, out).fill(places);
  });
  for (const p of places) if (p.dashes) out.items = out.items.filter((it) => !(it.kind === 'line' && it.s1 > p.dashes![0] && it.s0 < p.dashes![1]));
  return out;
}

class Group {
  private G;
  private S: (Hit | null)[];
  private taken: { s0: number; s1: number; u0: number; u1: number }[] = [];

  constructor(private ctx: Ctx, private l: Layout, private plan: Plan, private r: Run, private g: number, private keep: Keep[], private out: Detail) {
    this.G = r.groups[g]!; this.S = r.src[g]!;
  }

  private row(s: number): Row { return this.l.rows[clamp(Math.round(s / STEP), this.r.i0, this.r.i1)]!; }
  private each(s0: number, s1: number, f: (w: Row, i: number) => void) {
    for (let i = Math.max(this.r.i0, Math.ceil(s0 / STEP)); i <= Math.min(this.r.i1, Math.floor(s1 / STEP)); i++) f(this.l.rows[i]!, i);
  }
  private count(k: string) { this.out.counts[k] = (this.out.counts[k] ?? 0) + 1; }
  private add(it: Omit<Item, 'run' | 'g'>, what: string) { this.out.items.push({ ...it, run: this.r, g: this.g }); this.count(what); }

  /** Whether the street paints lanes over the whole span. */
  private painted(s0: number, s1: number, solid = 1) {
    if (s0 < this.r.i0 * STEP + 1 || s1 > this.r.i1 * STEP - 1) return false;
    let ok = true;
    this.each(s0 - 0.5, s1 + 0.5, (w, i) => {
      if (w.open || !w.paint[this.g] || w.w < solid || Math.abs(w.stop[this.g]! - i) < 1.5 || (w.cross && Math.abs(w.cross.s - i) < w.cross.half + 1.5)) ok = false;
      if (w.box) {
        const q = this.ctx.sample(this.ctx.paths[0]!, i);
        if (Math.hypot(q.pos.x - w.box.x, q.pos.z - w.box.z) < Math.hypot(w.box.hl, w.box.hw) * 0.8 + 1) ok = false;
      }
    });
    return ok;
  }
  private clear(s0: number, s1: number, u0: number, u1: number, underRails = false) {
    const m = (s0 + s1) / 2, a = dOf(this.l, this.r, this.g, u0, m), b = dOf(this.l, this.r, this.g, u1, m);
    return !this.keep.some((k) => !(underRails && k.rail) && s1 > k.s0 && s0 < k.s1 && Math.min(a, b) < k.d + k.hw && Math.max(a, b) > k.d - k.hw);
  }
  private arrowAt(s0: number, s1: number, lane: number) {
    let hit = false;
    this.each(s0 - 3, s1 + 3, (w) => {
      if (Math.floor(w.arrows[this.g]! / 8 ** lane) % 8 && w.arrow[this.g]! + 3 > s0 && w.arrow[this.g]! - 3 < s1) hit = true;
    });
    return hit;
  }
  private free(s0: number, s1: number, u0: number, u1: number) {
    if (!this.painted(s0, s1) || !this.clear(s0, s1, u0, u1)) return false;
    if (this.taken.some((t) => s1 + 1 > t.s0 && s0 - 1 < t.s1 && u1 > t.u0 && u0 < t.u1)) return false;
    for (let k = Math.floor(u0); k < Math.ceil(u1); k++) if (this.arrowAt(s0 - 1, s1 + 1, k)) return false;
    return true;
  }
  private take(s0: number, s1: number, u0: number, u1: number) { this.taken.push({ s0, s1, u0, u1 }); }
  /** Nearest free spot for a marking of half length h. */
  private seek(s: number, h: number, u0: number, u1: number, reach = 12) {
    for (let o = 0; o <= reach; o += 2) for (const c of o ? [s + o, s - o] : [s]) if (this.free(c - h, c + h, u0, u1)) return c;
    return null;
  }
  private dropArrows(s0: number, s1: number, lanes?: number[]) {
    const seen = new Set<number>();
    this.each(s0 - 6, s1 + 6, (w) => { const a = w.arrow[this.g]!; if (a > s0 - 3 && a < s1 + 3) seen.add(a); });
    for (const a of seen) this.each(a - 7, a + 7, (w) => {
      if (w.arrow[this.g] !== a) return;
      let v = w.arrows[this.g]!;
      for (let k = 0; k < 7; k++) if (!lanes || lanes.includes(k)) v -= (Math.floor(v / 8 ** k) % 8) * 8 ** k;
      w.arrows[this.g] = v; if (!v) w.arrow[this.g] = NONE;
    });
  }

  // ---- primitives
  private cell(key: string) { let i = this.out.keys.indexOf(key); if (i < 0) i = this.out.keys.push(key) - 1; return i; }
  private glyph(key: string, s: number, u: number, width: number, len: number, ink: number, what: string) {
    const lw = this.row(s).laneW, hu = Math.min(width, lw - 0.9) / 2 / lw;
    this.add({ kind: 'glyph', s0: s - len / 2, s1: s + len / 2, u0: u - hu, u1: u + hu, ink, p: this.cell(key) }, what);
  }
  private legend(text: string, s: number, lane: number, ink: number, reach = 12, u = lane + 0.5) {
    const lines = text.split('|').map(clean).filter(Boolean);
    if (!lines.length || lane < 0 || lane >= this.G.n) return false;
    const len = lines.length > 1 ? 4.6 : 2.8, c = this.seek(s, len / 2, lane + 0.1, lane + 0.9, reach);
    if (c === null) return false;
    this.take(c - len / 2, c + len / 2, lane, lane + 1);
    this.glyph(lines.join('|'), c, u, Math.max(...lines.map(naturalWidth), 1.6), len, ink, 'legends');
    return true;
  }
  /** A row of arrows in the street's own style. */
  private arrows(s: number, kinds: string[], reach = 10, force = false) {
    const n = this.G.n, bus = !!this.row(s).bus[this.g], codes = Array.from({ length: n }, (_, k) => (k === 0 && bus ? 0 : arrowCode(kinds[k] ?? '')));
    const odd = kinds.some((k, i) => i < n && isArrow(k) && !arrowCode(k));
    if (!codes.some(Boolean) && !odd) return false;
    const pi = this.ctx.paths[0]!;
    const fits = (c: number) => {
      if (!this.painted(c - 3.5, c + 3.5) || Math.abs(this.ctx.sample(pi, c).curvature) > (force ? 0.036 : 0.02)) return false;
      let busy = false;
      if (!force) this.each(c - 6, c + 6, (w) => { if (Math.abs(w.arrow[this.g]! - c) < 11) busy = true; });
      return !busy && !this.taken.some((t) => c + 4 > t.s0 && c - 4 < t.s1 && t.u1 > (bus ? 1 : 0));
    };
    let c: number | null = null;
    for (let o = 0; o <= reach && c === null; o += 2) for (const x of o ? [s + o, s - o] : [s]) if (c === null && fits(x)) c = x;
    if (c === null) return false;
    if (force) this.dropArrows(c - 8, c + 8);
    let packed = 0;
    codes.forEach((v, k) => { if (v && k < 7 && this.clear(c! - 3, c! + 3, k + 0.2, k + 0.8)) packed += v * 8 ** k; });
    kinds.forEach((k, i) => {
      if (i < n && isArrow(k) && !arrowCode(k) && !(i === 0 && bus) && this.clear(c! - 3, c! + 3, i + 0.2, i + 0.8)) {
        this.glyph('@' + k, c!, i + 0.5, 1.8, 6, INK.white, 'symbols'); this.take(c! - 3, c! + 3, i, i + 1);
      }
    });
    if (!packed) return odd;
    const at = c;
    this.each(at - 6.5, at + 6.5, (w, i) => {
      const o = w.arrow[this.g]!;
      if (o === NONE || Math.abs(i - at) < Math.abs(i - o)) { w.arrow[this.g] = at; w.arrows[this.g] = packed; }
    });
    this.count('arrowRows');
    return true;
  }
  private box(s0: number, s1: number, l0: number, l1: number) {
    const len = clamp(s1 - s0, 8, 26), u0 = l0 + 0.12, u1 = l1 - 0.12;
    // A surveyed box outranks the arrows beneath it.
    if (this.painted(s0, s1) && this.clear(s0, s1, u0, u1)) this.dropArrows(s0, s1, Array.from({ length: l1 - l0 }, (_, k) => l0 + k));
    const c = this.seek((s0 + s1) / 2, len / 2, u0, u1, 6);
    if (c === null) return false;
    this.take(c - len / 2, c + len / 2, l0, l1);
    this.add({ kind: 'box', s0: c - len / 2, s1: c + len / 2, u0, u1, ink: INK.yellow, w: l1 - l0 > 1 ? 0.18 : 0.13, clear: true }, 'boxes');
    return true;
  }
  private bay(s: number, len: number, text: string, taxi = false) {
    if (this.G.drop || (taxi && (this.G.bus || this.G.n < 2))) return false;
    // Leave the launch off the grid uncluttered.
    if (Math.abs(this.ctx.delta(this.ctx.paths[0]!, this.ctx.track.startS, s)) < 60) return false;
    const c = this.seek(s, len / 2, 0, 1, 8);
    if (c === null) return false;
    const lw = this.row(c).laneW, u0 = 0.7 / lw, u1 = taxi ? u0 + 2.2 / lw : 1 - 0.55 / lw;
    this.take(c - len / 2, c + len / 2, 0, 1);
    if (taxi) {
      this.add({ kind: 'line', s0: c - len / 2, s1: c + len / 2, u0: u1, u1, ink: INK.yellow, p: LINE.dashed, w: 0.08 }, 'bays');
      for (const e of [c - len / 2, c + len / 2]) this.add({ kind: 'across', s0: e, s1: e, u0, u1, ink: INK.yellow, w: 0.1 }, 'bays');
    } else this.add({ kind: 'outline', s0: c - len / 2, s1: c + len / 2, u0, u1, ink: INK.yellow, w: 0.1 }, 'bays');
    this.glyph(text, c, (u0 + u1) / 2, (u1 - u0) * lw - 0.4, 3, INK.yellow, 'legends');
    return true;
  }
  /** Longest usable pieces of a span along one boundary. */
  private pieces(s0: number, s1: number, u: number, min = 8, solid = 1) {
    const res: [number, number][] = [];
    let a: number | null = null;
    for (let s = Math.ceil(Math.max(s0, this.r.i0)); s <= Math.min(s1, this.r.i1) + 1; s++) {
      const ok = s <= Math.min(s1, this.r.i1) && this.painted(s, s, solid) && this.clear(s, s + 1, u - 0.1, u + 0.1) && !this.out.items.some((it) => it.run === this.r && it.g === this.g && it.clear && s > it.s0 - 2 && s < it.s1 + 2 && u > it.u0 - 0.5 && u < it.u1 + 0.5);
      if (ok && a === null) a = s;
      if (!ok && a !== null) { if (s - 1 - a >= min) res.push([a, s - 1]); a = null; }
    }
    return res;
  }
  private divider(s0: number, s1: number, k: number, pattern: number) {
    if (k < 0) k += this.G.n;
    if (k < 1 || k >= this.G.n || (k === 1 && this.row(s0).bus[this.g])) return;
    for (const [a, b] of this.pieces(s0, s1, k)) this.add({ kind: 'line', s0: a, s1: b, u0: k, u1: k, ink: INK.white, p: pattern, w: pattern === LINE.double ? 0.06 : 0.08, clear: true }, 'dividers');
  }
  private split(s0: number, s1: number, k: number, width: number) {
    if (k < 0) k += this.G.n;
    if (k < 1 || k >= this.G.n || (k === 1 && this.row(s0).bus[this.g])) return;
    const p = this.pieces(s0, s1, k, 14, 0.4).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
    if (!p) return;
    this.take(p[0], p[1], k - 0.2, k + 0.2);
    this.add({ kind: 'gore', s0: p[0], s1: p[1], u0: k, u1: k, ink: INK.white, w: width > 1.5 ? 0.5 : 0.1, p: width, clear: true }, 'splits');
  }
  private stopLine(s: number) {
    if (s < this.r.i0 + 2 || s > this.r.i1 - 2 || !this.clear(s - 1, s + 1, 0, this.G.n, true)) return false;
    let near = false;
    this.each(s - 18, s + 18, (w) => { if (Math.abs(w.stop[this.g]! - s) < 15) near = true; });
    if (near) return false;
    this.each(s - 3.5, s + 3.5, (w) => { w.stop[this.g] = s; });
    this.each(s + 0.5, s + 8, (w) => { w.paint[this.g] = false; });
    this.count('stopLines');
    return true;
  }

  // ---- sources
  fill(places: Place[]) {
    const segs = this.segments();
    for (const p of places) this.prepare(p);
    for (const sg of segs) this.areas(sg);
    for (const p of places) this.place(p);
    for (const sg of segs) this.symbols(sg);
  }

  private segments() {
    const segs: { h: Hit; k: number; a: number; b: number }[] = [];
    this.S.forEach((h, k) => {
      if (!h) return;
      const last = segs[segs.length - 1];
      if (last && last.h.e.id === h.e.id && k - last.b < 12) last.b = k; else segs.push({ h, k, a: k, b: k });
    });
    // Flicker between neighbouring edges would place everything twice.
    const seen = new Set<number>();
    return segs.filter((q) => q.b - q.a >= 8).filter((q) => !seen.has(q.h.e.id) && !!seen.add(q.h.e.id));
  }
  private toRoute(sg: { h: Hit; k: number }, es: number) { return (this.r.i0 + sg.k) * STEP + (es - sg.h.s) * (sg.h.k > 0 ? 1 : -1); }
  private span(sg: { h: Hit; k: number }, a: number, b: number): [number, number] { const x = this.toRoute(sg, a), y = this.toRoute(sg, b); return x < y ? [x, y] : [y, x]; }
  /** Fitted lane for a real one. Extra real lanes fold into the outermost fitted lanes. */
  private shift = 0;
  private lane(a: Approach, i: number) {
    const real = a.lanes.length - this.G.drop, j = i - this.G.drop;
    if (j >= 0 && real < this.G.n) return j + this.shift;
    if (j < 0) return -1;
    if (real <= this.G.n) return j;
    return j < this.G.n / 2 ? j : Math.max(Math.floor(this.G.n / 2), j - (real - this.G.n));
  }

  private prepare(p: Place) {
    const set = (sp: [number, number] | undefined, add: number) => sp && this.each(sp[0], sp[1], (w) => { const b = w.bus[this.g]! || this.G.bus; if (b) w.bus[this.g] = (b % 2 ? BUS.full : BUS.part) + add; });
    set(p.solid, 0); set(p.broken, 2);
    if (p.kerb) this.each(p.kerb[0], p.kerb[1], (w) => { for (const k of [0, 1]) { const v = p.kerb![2 + k]!; if (v >= 0 && !w.open) w.edge[k] = v; } });
    if (p.stop !== undefined && p.stop > this.r.i0 && p.stop < this.r.i1) {
      this.each(p.stop - 8, p.stop, (w) => { if (!w.open) w.paint[this.g] = true; });
      const x = this.row(p.stop + 4).cross ?? this.row(p.stop).cross ?? { s: p.stop + 5, half: 2, zebra: false };
      if (x.s - x.half < p.stop + 3) x.s = p.stop + 3 + x.half;
      if (this.stopLine(p.stop)) this.each(x.s - x.half - 3, x.s + x.half + 3, (w) => { w.cross ??= x; });
    }
    if (p.box && p.box[0] > this.r.i0 && p.box[1] < this.r.i1) { this.dropArrows(p.box[0], p.box[1], [p.box[2]]); this.box(p.box[0], p.box[1], p.box[2], p.box[2] + 1); }
    if (p.bars && this.painted(p.bars[0], p.bars[1]) && this.clear(p.bars[0], p.bars[1], 0.2, this.G.n - 0.2)) {
      this.dropArrows(p.bars[0], p.bars[1]);
      this.take(p.bars[0], p.bars[1], 0, this.G.n);
      this.add({ kind: 'bars', s0: p.bars[0], s1: p.bars[1], u0: 0.25, u1: this.G.n - 0.25, ink: INK.yellow, p: 1.6, clear: true }, 'bars');
    }
    if (p.bay && this.row(p.bay[0]).bus[this.g]) this.bay((p.bay[0] + p.bay[1]) / 2, p.bay[1] - p.bay[0], 'BUS');
  }
  private place(p: Place) {
    const inside = (s: number) => s > this.r.i0 * STEP && s < this.r.i1 * STEP;
    for (const [s, kinds] of p.rows ?? []) {
      if (!inside(s)) continue;
      if (kinds.some(isArrow)) this.arrows(s, kinds.map((k) => (isArrow(k) ? k : '')), 10, true);
      kinds.forEach((k, i) => { if (k && !isArrow(k)) { if (i >= this.G.n) return; this.dropArrows(s, s, [i]); this.legend(k, s, i, k === 'BUS' && this.row(s).bus[this.g] ? INK.yellow : INK.white, 10); } });
    }
    if (p.junction && p.junction[0] > this.r.i0 && p.junction[0] < this.r.i1) {
      const [s0, s1, l0, l1] = p.junction, s = (s0 + s1) / 2, hi = Math.min(l1, this.G.n), lw = this.row(s).laneW;
      const q = this.ctx.frameAt(this.ctx.paths[0]!, s), c = Ctx.pt(q, dOf(this.l, this.r, this.g, (l0 + hi) / 2, s));
      const box = { x: c[0], z: c[2], fx: -Math.sin(q.heading), fz: -Math.cos(q.heading), hl: (s1 - s0) / 2, hw: ((hi - l0) * lw) / 2 - 0.4, cross: true };
      this.dropArrows(s0, s1);
      this.take(s0, s1, l0, hi);
      for (let i = s0 - 5; i <= s1 + 5; i++) if (this.l.rows[i]?.run) this.l.rows[i]!.box = box;
      this.count('boxes');
    }
    if (p.split && inside(p.split[0])) { this.dropArrows(p.split[0] + 14, p.split[1]); this.split(...p.split); }
    for (const [a, b, k, dbl] of p.dividers ?? []) if (b > this.r.i0 && a < this.r.i1) this.divider(a, b, k, dbl ? LINE.double : LINE.solid);
  }

  private areas(sg: { h: Hit; k: number; a: number; b: number }) {
    const { h } = sg, g = h.g, a = h.app, lo = (this.r.i0 + sg.a) * STEP, hi = (this.r.i0 + sg.b) * STEP;
    const own = (s: number, m = 10) => s > lo - m && s < hi + m;

    for (const x of g.xing) if (x.kind === 'signal' && x.vehicleGroup >= 0) {
      const s = this.toRoute(sg, x.at.s) - x.width / 2 - 2;
      if (own(s, 0) && this.row(s + 4).cross) this.stopLine(s);
    }
    for (const q of g.stops) if (q.dir === a.dir && !g.fast && g.rank < 6) {
      const s = this.toRoute(sg, q.s);
      if (own(s, 4)) this.bay(s, 18, 'BUS');
    }
    for (const q of g.taxis) if (q.dir === a.dir) {
      const [s0, s1] = this.span(sg, q.s0, q.s1);
      if (own((s0 + s1) / 2, 4)) this.bay((s0 + s1) / 2, clamp(s1 - s0, 12, 20), 'TAXI', true);
    }
    for (const m of g.humps) {
      const s = this.toRoute(sg, m.s) - m.len / 2;
      if (own(s, 0) && this.free(s - 1, s + 1, 0.2, this.G.n - 0.2)) { this.add({ kind: 'teeth', s0: s - 0.6, s1: s + 0.6, u0: 0.2, u1: this.G.n - 0.2, ink: INK.white }, 'symbols'); this.take(s - 1, s + 1, 0, this.G.n); }
    }
  }

  private symbols(sg: { h: Hit; k: number; a: number; b: number }) {
    const { h } = sg, g = h.g, a = h.app, e = g.e, lo = (this.r.i0 + sg.a) * STEP, hi = (this.r.i0 + sg.b) * STEP;
    this.shift = laneShift(this.plan, h, this.G);
    const bus = !!this.row((lo + hi) / 2).bus[this.g];
    const own = (s: number, m = 8) => s > lo - m && s < hi + m;
    const marks = this.plan.marksOn(g).filter((m) => m.dir === a.dir);
    const ah = this.plan.ahead(g, a);
    const stopS = ah ? this.toRoute(sg, a.down) + ah.dist : null;

    // Hatched dividers between lanes.
    const L = streetLayout(this.plan, g);
    for (const z of L.hatches) if (z.kind === 'divider' && z.after > 0 && z.after <= L.lanes) {
      // On a narrower edge the divider stays between the same lanes, whichever side the arrows keep to.
      const k0 = (a.dir === 1 ? z.after : L.lanes - z.after) - this.G.drop;
      const [z0, z1] = this.span(sg, z.s0, z.s1), k = k0 === a.lanes.length - this.G.drop ? k0 : k0 + this.shift;
      if (k >= 1 && k < this.G.n && z1 > lo && z0 < hi) this.split(Math.max(z0, lo), Math.min(z1, hi), k, clamp(z.width, 1.2, 1.8));
    }

    // Surveyed words.
    const said = new Set<Mark>();
    for (const m of marks) {
      if (m.sym || said.has(m)) continue;
      const s = this.toRoute(sg, m.s);
      if (!own(s)) continue;
      if (m.text === '07:30-' || m.text === '23:00') { if (bus) this.legend('07:30-|23:00', s, 0, INK.yellow); continue; }
      if (!WORDS.has(m.text)) continue;
      if (m.text === 'BUS' && bus) { if (!this.near('BUS', s, 30)) this.legend('BUS', s, 0, INK.yellow); continue; }
      const lane = this.lane(a, m.lane);
      if (lane < 0 || (lane === 0 && bus)) continue;
      const next = marks.find((o) => !o.sym && o !== m && o.lane === m.lane && WORDS.has(o.text) && Math.abs(o.s - m.s) < 6 && Math.abs(o.s - m.s) > 1.5);
      if (next) { said.add(next); const far = (next.s - m.s) * a.dir > 0; this.legend(far ? `${next.text}|${m.text}` : `${m.text}|${next.text}`, (s + this.toRoute(sg, next.s)) / 2, lane, INK.white); }
      else this.legend(m.text, s, lane, INK.white);
    }
    // A legend opens each bus lane.
    if (bus && a.bus !== 'none' && !this.plan.busContinues(g, a, false)) {
      const s = Math.max(this.toRoute(sg, a.up) + 10, lo + 8);
      if (own(s) && (stopS === null || stopS - s > 60) && !this.near('BUS', s, 40) && !this.near('07:30-|23:00', s, 40)) this.legend(this.G.bus % 2 ? '07:30-|23:00' : 'BUS', s, 0, INK.yellow, 16);
    }

    // Surveyed arrow rows the base layout dropped, and gaps in the rows it kept.
    const syms = marks.filter((m) => m.sym).sort((p, q) => p.s - q.s);
    for (let i = 0; i < syms.length;) {
      let j = i + 1;
      while (j < syms.length && syms[j]!.s - syms[i]!.s < 6) j++;
      const grp = syms.slice(i, j); i = j;
      const s = this.toRoute(sg, grp[0]!.s);
      if (!own(s, 6)) continue;
      const kinds = new Array<string>(this.G.n).fill('');
      for (const m of grp) { const k = this.lane(a, m.lane); if (k >= 0 && k < this.G.n && !kinds[k]) kinds[k] = m.sym!; }
      let have = NONE;
      this.each(s - 6, s + 6, (w) => { if (Math.abs(w.arrow[this.g]! - s) < 11) have = w.arrow[this.g]!; });
      if (have === NONE) { this.arrows(clamp(s, this.r.i0 + 6, this.r.i1 - 6), kinds); continue; }
      // Complete a partial row from the lanes' mapped turns.
      const lanes = (ah?.app ?? a).lanes.length === a.lanes.length ? (ah?.app ?? a).lanes : a.lanes;
      let v = this.row(have).arrows[this.g]!, grown = false;
      for (let k = 0; k < Math.min(7, this.G.n); k++) {
        if ((k === 0 && bus) || Math.floor(v / 8 ** k) % 8 || !this.clear(have - 3, have + 3, k + 0.2, k + 0.8)) continue;
        if (this.taken.some((t) => have + 3 > t.s0 && have - 3 < t.s1 && k + 0.8 > t.u0 && k + 0.2 < t.u1)) continue;
        const src = lanes[k + this.G.drop - this.shift], code = arrowCode(kinds[k] || (grp.length >= 2 && src ? arrowFor(src.turns) ?? '' : ''));
        if (code) { v += code * 8 ** k; grown = true; }
      }
      if (grown) { this.each(have - 7, have + 7, (w) => { if (w.arrow[this.g] === have) w.arrows[this.g] = v; }); this.count('arrowRowsFilled'); }
    }
    // Approaches whose stop line lies past the end of the stretch.
    if (ah && stopS !== null && ah.app.control === 'signal' && !g.fast && g.rank >= 2 && !MISPLACED_STOPS.has(ah.plan.e.geo[0]!)) {
      const kinds = this.turns(ah.app);
      for (const back of [10, 34]) if (own(stopS - back, 0)) this.arrows(stopS - back, kinds, 4);
    }
    if (ah && stopS !== null && ah.app.control === 'giveway') {
      if (own(stopS, 4) && this.free(stopS - 1, stopS + 1, 0, this.G.n)) this.add({ kind: 'across', s0: stopS, s1: stopS, u0: 0.1, u1: this.G.n - 0.1, ink: INK.white, p: 1, w: 0.1 }, 'stopLines');
      for (let k = 0; k < Math.min(2, this.G.n); k++) {
        const c = own(stopS - 10, 0) ? this.seek(stopS - 10, 2, k + 0.2, k + 0.8, 4) : null;
        if (c !== null) { this.glyph('@giveWay', c, k + 0.5, 1.3, 3.8, INK.white, 'symbols'); this.take(c - 2, c + 2, k, k + 1); }
      }
    }
    for (const x of g.xing) if (x.kind === 'zebra' && !g.fast) {
      const s = this.toRoute(sg, x.at.s) - 30;
      if (own(s, 0) && !this.near('AHEAD', s, 40) && !this.near('AHEAD|X-ING', s, 40)) for (let k = bus ? 1 : 0; k < this.G.n; k++) this.legend('AHEAD|X-ING', s, k, INK.white, 6);
    }

    // Turn pockets open with short dashes; diverging turn lanes part along a continuous line.
    const [e0, e1] = this.span(sg, g.s0, g.s1), s0 = Math.max(e0, lo), s1 = Math.min(e1, hi);
    if (g.fast || a.lanes.length !== this.G.n + this.G.drop) return;
    const pocket = a.dir === 1 ? pocketSide(this.plan.city, this.plan.city.edge(e.id)) : 0;
    const role = (ah?.app.lanes.length === a.lanes.length ? ah.app : a).lanes;
    for (let k = 1; k < this.G.n; k++) {
      const L = role[k - 1 + this.G.drop]!, R = role[k + this.G.drop]!;
      if (L.inferred || R.inferred) continue;
      const kl = arrowFor(L.turns), kr = arrowFor(R.turns);
      if (kl === 'left' && kr === 'right') this.divider(Math.max(s0, (stopS ?? s1) - 50), s1, k, LINE.solid);
      else if ((pocket === -1 && k === this.G.n - 1) || (pocket === 1 && k === 1)) this.divider(s0, Math.min(s1, s0 + 40), k, LINE.short);
      else if (stopS !== null && stopS - s1 < 20 && ((kr === 'right' && kl !== 'right') || (kl === 'left' && kr !== 'left')) && isTurn(kr === 'right' ? kr : kl)) this.divider(Math.max(s0, stopS - 30), s1, k, LINE.short);
    }
    // A fork where the survey records hatching.
    const end = g.ends[a.dir === 1 ? 1 : 0];
    if (end.j && isMerge(end.j) && end.j.arms.length === 3 && own(e1, 6) && this.G.n >= 3 && this.plan.surveyed(end.j.x, end.j.z) && this.plan.hatched(end.j.x, end.j.z, 30)) {
      const outs = end.j.arms.filter((m) => m.edge !== e.id).map((m) => this.plan.city.edge(m.edge));
      const few = Math.min(...outs.map((o) => o.fwd.length));
      if (few >= 1 && few < a.lanes.length) {
        const f = this.plan.city.at(e.id, a.down), o = outs.find((q) => q.fwd.length === few)!, p = this.plan.city.at(o.id, Math.min(o.length, 20));
        const left = (p.x - f.x) * f.dz - (p.z - f.z) * f.dx > 0;
        this.split(e1 - 30, e1, left ? few : this.G.n - few, 1.1);
      }
    }
  }
  private turns(a: Approach) {
    const kinds = new Array<string>(this.G.n).fill('');
    a.lanes.forEach((ln, i) => { const k = this.lane(a, i), sym: ArrowKind | null = arrowFor(ln.turns); if (k >= 0 && k < this.G.n && sym) kinds[k] = sym; });
    return kinds;
  }
  private near(key: string, s: number, r: number) {
    const c = this.out.keys.indexOf(key);
    return c >= 0 && this.out.items.some((it) => it.kind === 'glyph' && it.p === c && Math.abs(it.s0 - s) < r);
  }
}
