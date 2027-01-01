// What stands behind the race kit on each stretch. `promenade` builds civic verges, linkways and stone terraces;
// `fanzone` builds timber decks, market huts and food trucks.
import { M, type Xf } from '../../../lookdev/stretch/dress/geo';
import type { Edge } from './edge';
import * as K from './parts';
import type { Variant } from './plan';

export interface Lay { L: Edge; R: Edge; v: Variant }
export interface Span {
  id: string; s0: number; s1: number;
  /** Metres outside the edge that this stretch may use. */
  reach?: number;
  /** Authored stretch this sits in. */
  host?: 'merchant' | 'meadows';
  /** Albedo scale where the host stretch lights more strongly. */
  tone?: number;
  lay(c: Lay): void;
}
export interface RoutePlan { title: string; streets: string[]; fill: number; sun: number; spans: Span[] }

const CLOTH = [0x7a2a20, 0x2c4a5e, 0x3c5a2c, 0x1d2f5c, 0xa86a22, 0x3a3c40];
export const CANAL: K.Style = { wall: M['concrete-board'], wallHex: 0x8a867e, capHex: 0xa09c92, rail: 0x2c4a3a, post: 0x80868a, roof: 0x8e908e, soffit: 0xc8c8c2, trim: 0xc8cac8, cloth: CLOTH, beds: [1, 4, 3], accents: ['ixora', 'heliconia', 'ti-plant', 'fern-clump'] };
const QUAY: K.Style = { wall: M.brick, wallHex: 0x7e5646, capHex: 0x9a948a, rail: 0x2c3a32, post: 0x5e6662, roof: 0x8a8e90, soffit: 0xc4c4bc, trim: 0xc0c2c0, bay: 11, cloth: CLOTH, beds: [0, 2, 5], accents: ['ixora', 'ti-plant', 'heliconia'] };
const FIELD: K.Style = { wall: M.concrete, wallHex: 0x8a867e, capHex: 0x9a968e, rail: 0x2f5a44, post: 0x6c7274, roof: 0x90928f, soffit: 0xc8c8c2, trim: 0xb4b6b4, bay: 10, cloth: CLOTH, beds: [0, 3, 2], accents: ['heliconia', 'ixora', 'heliconia', 'ti-plant'] };

type Cover = 'none' | 'link' | 'sails' | 'pergola';
interface Fit { e0: number; d: number; runs: [number, number][] }
interface At { take?: boolean; from?: number }
const total = (r: [number, number][]) => r.reduce((m, [u, v]) => m + v - u, 0);

/** Recipes fitted to the room behind the kit on one edge. */
export class Side {
  n: number;
  constructor(readonly E: Edge, readonly st: K.Style, readonly fan: boolean) { this.n = E.side > 0 ? 0 : 3; }

  /**
   * Find a band `want` metres deep (at least `least`) behind the kit. Where a crowd already stands, the band
   * starts behind most of it unless `take` is set. Sets the lift of the edge to the ground there.
   */
  fit(a: number, b: number, want: number, least: number, min: number, o: At = {}, roofed = false): Fit | null {
    const E = this.E, room = E.minRoom(a, b) - 0.2;
    const base = Math.max(E.front(a, b) + 0.1, E.lane.max(E.lane.used, a + 1.2, b - 1.2) + 0.1, o.from ?? 0);
    let e0 = base;
    if (!o.take && E.fans(a, b, e0, 12) > (b - a) * 1.0) e0 = Math.max(e0, Math.min(E.lane.depth(a, b, 0.7), 5));
    for (const d of want > least ? [want, least] : [want]) for (let e = e0; e + d <= room + 0.01 && e < e0 + 5; e += 0.75) {
      let runs = E.runs(a, b, e, e + d, min);
      if (roofed) runs = runs.flatMap(([u, v]) => E.roofs(u, v, e - 0.3, e + d + 0.3, min));
      const got = total(runs);
      if (got < Math.min(b - a, Math.max(min, (b - a) * 0.45))) continue;
      E.lift = E.P.dy((a + b) / 2, E.side, e + d / 2);
      return { e0: e, d, runs };
    }
    if (roofed) return null;
    // Settle for whatever is free at the front.
    const d = Math.min(want, room - e0);
    if (d >= least) {
      const runs = E.runs(a, b, e0, e0 + d, min);
      if (runs.length) { E.lift = E.P.dy((a + b) / 2, E.side, e0 + d / 2); return { e0, d, runs }; }
    }
    return null;
  }

  /** Raised beds with clipped or mixed planting, a railing behind. */
  verge(a: number, b: number, o: At & { depth?: number; kind?: K.BedOpts['kind']; rail?: boolean } = {}) {
    const E = this.E, F = this.fit(a, b, o.depth ?? 2.2, 1.0, 2.5, o);
    if (!F) return o.from ?? 0;
    const top = E.top(a, b), near = F.e0 < 3;
    // Lift the planting clear of the barrier in front.
    const h = near ? Math.min(0.95, Math.max(0.6, top - 0.22 - E.lift)) : 0.6, hh = 0.95;
    const kinds: K.BedOpts['kind'][] = ['hedge', 'mixed', 'bloom', 'mixed'];
    for (const [u0, v0] of F.runs) K.each(u0, v0, 12, (u, v, i, n) => {
      const p = u + (i ? 0.5 : 0), q = v - (i < n - 1 ? 0.5 : 0);
      K.planter(E, p, q, F.e0, F.e0 + F.d, this.st, { h, hedge: hh, kind: o.kind ?? kinds[this.n % 4], v: this.n++, timber: this.fan });
      E.strip(p, q, F.e0, F.e0 + F.d);
      if (o.rail) K.railing(E, p, q, F.e0 + F.d + 0.25, 0, this.st.rail, h + 0.9);
    });
    return F.e0 + F.d;
  }

  /** Stepped terrace for spectators. */
  terrace(a: number, b: number, o: At & { tiers?: number; cover?: Cover; fill?: number; y?: number; hedge?: boolean } = {}) {
    const E = this.E, T = 0.95, c = o.cover ?? 'none', want = (o.tiers ?? 3) * T;
    const behind = !this.fan && E.lane.max(E.lane.used, a + 1.2, b - 1.2) > 0;
    const F = this.fit(a, b, want, T * 1.05, 4, o) ?? this.fit(a, b, 2 * T, T * 1.05, 4, { ...o, take: true });
    if (!F) return this.verge(a, b, o);
    // Behind planting the first step sits higher, so the crowd shows over it.
    const tiers = Math.max(1, Math.round(F.d / T)), y = o.y ?? (behind ? 0.85 : F.e0 < 3 ? 0.5 : 0.7), top = y + (tiers - 1) * 0.45, back = F.e0 + tiers * T;
    let out = back;
    for (const [u, v] of F.runs) {
      const roofs = c === 'none' ? [] : this.bays(E.roofs(u, v, F.e0 - 0.3, back + 0.3, 4.5));
      const hedge = !this.fan && (o.hedge ?? (c !== 'none' && !roofs.length)) && E.minRoom(u, v) > back + 1 && E.runs(u, v, back, back + 0.9, v - u - 1.1).length > 0;
      if (hedge) out = back + 0.9;
      const end = K.terrace(E, u, v, F.e0, tiers, this.st, { timber: this.fan, y, fill: o.fill ?? (this.fan ? 0.7 : 0.85), board: this.n++, tread: T, hedge, screen: !this.fan && c === 'link' && total(roofs) > (v - u) * 0.8 && !this.st.bay });
      for (const [p, q] of roofs) {
        if (c === 'link') K.canopyOver(E, p, q, F.e0, end, top, this.st);
        else if (c === 'sails') K.sails(E, p, q, F.e0 + 0.1, end - 0.1, top - 0.2, 0xc6c2b8, this.n, this.st.cloth[this.n % 6]);
        else if (c === 'pergola') K.pergola(E, p, q, F.e0, end, top, this.st, 2.8);
      }
    }
    return out;
  }

  /** Break long roofs into bays with open gaps between. */
  bays(runs: [number, number][]): [number, number][] {
    const L = this.fan ? 0 : this.st.bay ?? 0;
    if (!L) return runs;
    return runs.flatMap(([u, v]): [number, number][] => {
      if (v - u <= L + 3) return [[u, v]];
      const n = Math.max(1, Math.round((v - u + 5) / (L + 5)));
      if (n === 1) { const m = (u + v) / 2; return [[m - L / 2, m + L / 2]]; }
      const len = (v - u - (n - 1) * 5) / n;
      return Array.from({ length: n }, (_, i) => [u + i * (len + 5), u + i * (len + 5) + len] as [number, number]);
    });
  }

  /** Covered linkway with spectators along its front. */
  link(a: number, b: number, o: At & { w?: number; y?: number; under?: boolean } = {}) {
    const E = this.E, behind = !this.fan && E.lane.max(E.lane.used, a + 1.2, b - 1.2) > 0;
    const F = this.fit(a, b, (o.w ?? 3.2) + 0.4, 2.7, 6, o, !o.under);
    if (!F) return this.terrace(a, b, { ...o, cover: 'link' });
    const y = o.y ?? (behind ? 0.75 : 0.45);
    for (const [u, v] of this.bays(F.runs)) K.linkway(E, u, v, F.e0 + 0.3, F.d - 0.4, y, this.st, { fill: this.fan ? 0.6 : 0.85, rail: true, guard: behind, H: behind ? 2.9 : 3.1 });
    return F.e0 + F.d;
  }

  /** Frame for a free-standing piece centred in a band, turned toward approaching drivers. */
  spot(s: number, e: number, y: number, turn = 0.25): Xf { return this.E.frame(s, e, y, false).at(0, 0, 0, this.E.back * turn); }

  /** Market stalls on a raised deck. */
  market(a: number, b: number, o: At & { tents?: boolean; y?: number } = {}) {
    const E = this.E;
    let tents = !!o.tents, F = this.fit(a, b, tents ? 5.2 : 4.4, tents ? 5.2 : 4.4, 4.4, o);
    if (!F && tents) { tents = false; F = this.fit(a, b, 4.4, 4.4, 4.4, o); }
    if (!F) return this.terrace(a, b, { ...o, cover: this.fan ? 'sails' : 'link' });
    const d = F.d, e0 = F.e0, y = o.y ?? (e0 < 3 ? 0.55 : 0.8), pitch = tents ? 4.3 : 4.5;
    for (const [u, v] of F.runs) {
      K.deck(E, u, v, e0, e0 + d, y, this.fan ? 0x7a6450 : 0x8e8a82, this.fan ? M.timber : M.paving);
      E.strip(u, v, e0, e0 + d);
      K.each(u, v, pitch, (p, q) => {
        const s = (p + q) / 2;
        if (tents) K.stall(E.o, this.spot(s, e0 + 3.2, y, 0.3), this.n++, this.st);
        else K.hut(E.o, this.spot(s, e0 + 2.85, y, 0.25), this.n++, this.st);
      });
      K.crowd(E, u, v, e0 + 0.4, y, 1, 0.4, 1);
      if (this.fan && v - u > 8) {
        const g = E.o.pen(); g.metal(0x808488, 0.5);
        for (const s of [u + 0.2, v - 0.2]) g.tubeW([E.at(s, e0 + 0.2, y), E.at(s, e0 + 0.2, y + 4.6)], 0.05, 6);
        K.bunting(E.o, E.at(u + 0.2, e0 + 0.2, y + 4.5), E.at(v - 0.2, e0 + 0.2, y + 4.5), this.st, 0.6);
      }
    }
    return e0 + d;
  }

  /** Food truck or kiosk with parasol tables beside it. */
  cafe(a: number, b: number, o: At & { truck?: boolean } = {}) {
    const E = this.E, F = this.fit(a, b, 5.6, 4.6, 8, o);
    if (!F) return this.terrace(a, b, { ...o, cover: this.fan ? 'sails' : 'pergola' });
    const d = F.d, y = 0.3;
    for (const [u, v] of F.runs) {
      K.deck(E, u, v, F.e0, F.e0 + d, y, 0x7a6450, M.timber);
      E.strip(u, v, F.e0, F.e0 + d);
      const f = this.spot(u + 4.2, F.e0 + d - 1.5, y, 0.15);
      if (o.truck ?? this.fan) K.truck(E.o, f, this.n++, this.st); else K.kiosk(E.o, f, this.n++, this.st);
      for (let s = u + 10; s < v - 1.5; s += 3.6) K.parasol(E.o, this.spot(s, F.e0 + Math.min(d - 1.6, 2.4 + (this.n % 2) * 1.4), y, 0), this.n++ % 2 ? 0xc0b8a4 : 0x6a7a5a);
      K.crowd(E, u, v, F.e0 + 0.45, y, 1, 0.5);
    }
    return F.e0 + d;
  }

  /** Two-level hospitality units. */
  gallery(a: number, b: number, o: At = {}) {
    const E = this.E, F = this.fit(a, b, 4.4, 4.4, 9, o);
    if (!F) return this.terrace(a, b, { ...o, cover: 'sails' });
    for (const [u, v] of F.runs) K.each(u, v, 10, (p, q) => {
      K.gallery(E, this.spot((p + q) / 2 - 0.5, F.e0 + 2.6, 0.1, 0.06), this.n++, this.st, 0.9);
      E.strip(p, q, F.e0 + 0.8, F.e0 + 4.4);
    });
    return F.e0 + 4.4;
  }

  /** A pocket of street furniture between beds. */
  pocket(a: number, b: number, o: At = {}) {
    const E = this.E, F = this.fit(a, b, 1.8, 1.8, 4, o);
    if (!F) return 0;
    const [u, v] = F.runs[0]!, s = (u + v) / 2;
    K.deck(E, u, v, F.e0, F.e0 + 1.8, 0.15);
    E.strip(u, v, F.e0, F.e0 + 1.8);
    if (this.n % 2 && v - u >= 4.5) K.bikes(E.o, this.spot(s, F.e0 + 0.9, 0.15, 0), this.n++);
    else K.furniture(E, s - 0.4, F.e0 + 0.9, 0.15, this.n++);
    return F.e0 + 1.8;
  }

  /** The main feature of a stretch: a linkway on the promenade, stalls in the fan zone. */
  feature(a: number, b: number, o: At & { tents?: boolean } = {}) {
    return this.fan ? this.market(a, b, o) : this.link(a, b, o);
  }
  /** A covered stand in either treatment. */
  stand(a: number, b: number, o: At & { tiers?: number; y?: number } = {}) {
    return this.terrace(a, b, { ...(this.st.bay && !this.fan ? { tiers: 3, y: 0.7 } : {}), ...o, cover: this.fan ? 'sails' : 'link' });
  }
  /** A gathering: covered terrace on the promenade, a two-level gallery in the fan zone. */
  gather(a: number, b: number, o: At & { tiers?: number } = {}) {
    return this.fan ? this.gallery(a, b, o) : this.terrace(a, b, { ...o, cover: 'link' });
  }
  rest(a: number, b: number, o: At = {}) {
    return this.fan ? this.cafe(a, b, o) : this.terrace(a, b, { ...o, cover: 'pergola' });
  }
  /** Low planting in front, then a feature behind it. */
  layered(a: number, b: number, back: 'feature' | 'gather' | 'rest' | 'terrace' | 'stand', o: At & { depth?: number; kind?: K.BedOpts['kind'] } = {}) {
    const e = this.verge(a, b, { depth: o.depth ?? 1.8, kind: o.kind, take: o.take, from: o.from });
    return this[back](a + 0.5, b - 0.5, { from: e ? e + 0.5 : o.from, take: o.take });
  }

  /** Fill a run with an alternating rhythm. */
  rhythm(a: number, b: number, len = 18) {
    K.each(a, b, len, (u, v, i) => {
      const p = u + 0.5, q = v - 0.5;
      switch ((i + (this.E.side > 0 ? 0 : 2)) % 5) {
        case 0: this.layered(p, q, 'feature'); break;
        case 1: this.stand(p, q); break;
        case 2: this.layered(p, q, 'rest'); break;
        case 3: this.verge(p, q - 6, { rail: true, depth: 2.6 }); this.pocket(q - 5.5, q); break;
        default: this.gather(p, q);
      }
    });
  }
}

const sides = (c: Lay, st: K.Style) => [new Side(c.L, st, c.v === 'fanzone'), new Side(c.R, st, c.v === 'fanzone')] as const;
const T = { take: true };

// ------------------------------------------------------------------ river-run

/** South Canal Road from the start line round the first bend. */
function canal(c: Lay) {
  const [L, R] = sides(c, CANAL), F = c.v === 'fanzone';
  // Left: behind the start crowd, then the open verge under the yellow flame trees.
  L.stand(12, 26); L.feature(27, 40);
  L.terrace(52, 66, { tiers: 3, cover: F ? 'sails' : 'link' });
  if (F) {
    L.verge(69, 80, { depth: 1.8, kind: 'mixed' }); L.terrace(80, 88, { tiers: 2 });
    L.market(70, 100, { from: 6.2, tents: true }); L.stand(101, 113);
    L.verge(114, 124, { depth: 2, ...T });
    L.verge(160, 181, { depth: 1.6, kind: 'hedge' });
    R.terrace(12, 24, { tiers: 2 });
    R.verge(70, 82, { depth: 1.8, kind: 'hedge' });
    R.terrace(96, 105, { tiers: 2, ...T });
    R.market(110, 120, { ...T, tents: true });
    R.layered(125, 147, 'feature', { depth: 1.8, ...T });
    R.stand(150, 170);
    R.verge(170, 181, T);
    return;
  }
  L.verge(69, 100, { depth: 2.4, kind: 'mixed', rail: true });
  L.link(70, 100, { from: 6.2, under: true });
  L.terrace(101, 113, { tiers: 3, cover: 'link' });
  L.verge(114, 124, { depth: 1.6, kind: 'mixed', ...T }); L.terrace(115, 123, { from: 3.2, tiers: 2, ...T });
  L.verge(160, 181, { depth: 1.6, kind: 'hedge' });

  // Right: a narrow strip before the shophouses, then the closed junction.
  R.terrace(12, 24, { tiers: 2 });
  R.stand(28, 50, { tiers: 3 });
  R.terrace(51, 59, { tiers: 2 });
  R.verge(68, 83, { depth: 1.8, kind: 'hedge', ...T });
  R.terrace(84, 92, { tiers: 2, ...T });
  R.terrace(96, 106, { tiers: 3, ...T });
  R.layered(110, 121, 'stand', { ...T, depth: 1.6, kind: 'bloom' });
  // Under the angsana trees: planted beds and open terraces, with one roof in the gap between them.
  R.verge(125, 139, { depth: 1.8, kind: 'mixed', rail: true, ...T }); R.terrace(126, 139, { from: 3.6, tiers: 3, ...T });
  R.layered(140.5, 148.5, 'stand', { depth: 1.6, kind: 'hedge', ...T });
  R.verge(149, 170, { depth: 1.8, kind: 'bloom', ...T }); R.terrace(154, 163, { from: 3.4, tiers: 3, hedge: true, ...T });
  R.layered(170.5, 181, 'terrace', { depth: 1.6, kind: 'mixed', ...T });
}

/** Eu Tong Sen Street into Merchant Road. */
function merchant(c: Lay) {
  const [L, R] = sides(c, QUAY), F = c.v === 'fanzone';
  if (F) {
    L.verge(694, 740, { depth: 1.4, kind: 'hedge', ...T });
    L.terrace(756, 766, { tiers: 2 });
    L.feature(766, 786, { from: 4.2 }); L.terrace(790, 802, { tiers: 2, from: 3.5 });
    R.terrace(659, 669, { ...T, tiers: 3, fill: 0.85 });
    R.market(674, 690, { from: 6.4, y: 1.0, tents: true, ...T }); R.terrace(690, 705, { ...T, tiers: 3 });
    R.layered(705, 731, 'feature', { depth: 1.6, ...T });
    R.stand(736, 750, { from: 3 });
    R.layered(766, 788, 'feature', { depth: 1.8, from: 2.6 });
    R.gather(793, 812, { from: 3 });
    return;
  }
  // Left: the forecourt stays open; low beds before the mall.
  L.verge(694, 712, { depth: 1.4, kind: 'hedge', ...T }); L.terrace(712.5, 721, { tiers: 2, ...T }); L.verge(722, 741, { depth: 1.6, kind: 'bloom', ...T });
  L.terrace(756, 765, { tiers: 3 });
  L.layered(766, 786, 'terrace', { from: 4.2, depth: 1.6, kind: 'bloom', ...T });
  L.layered(790, 806, 'terrace', { from: 3.5, depth: 1.6, kind: 'hedge', ...T });
  L.layered(824, 842, 'terrace', { from: 3, depth: 1.6, kind: 'bloom', ...T });

  // Right: across the closed junction, kept low before the mall and clear of the corner boards.
  R.terrace(660, 668, { ...T, tiers: 3, fill: 0.85 });
  R.verge(669, 676, { from: 3.4, depth: 2.2, kind: 'bloom', rail: true, ...T });
  R.terrace(676.5, 690, { from: 6.4, tiers: 4, y: 1.2, fill: 0.95, ...T });
  R.layered(690, 704, 'stand', { ...T, depth: 1.4, kind: 'bloom' });
  // Open terraces under the rain trees and the leaning angsana.
  R.verge(705, 718, { depth: 1.6, kind: 'hedge', ...T }); R.terrace(705.5, 717.5, { from: 3.1, tiers: 4, y: 1.0, ...T });
  R.layered(719, 731, 'stand', { depth: 1.6, kind: 'bloom', ...T });
  R.verge(733, 751, { depth: 1.8, kind: 'hedge', rail: true, ...T }); R.terrace(734, 748, { from: 3.6, tiers: 3, ...T });
  R.layered(766, 787, 'stand', { depth: 1.8, from: 2.6, kind: 'bloom', ...T });
  R.layered(793, 812, 'stand', { depth: 1.8, kind: 'bloom', ...T });
  R.layered(813, 828, 'terrace', { depth: 1.8, kind: 'mixed', ...T });
  R.layered(829, 844, 'stand', { depth: 1.8, kind: 'bloom', ...T });
}

// ------------------------------------------------------------------ skyline-glide

/** The hairpin across Marina Meadows. */
function meadows(c: Lay) {
  const [L, R] = sides(c, FIELD), F = c.v === 'fanzone';
  if (!F) return meadow(L, R);
  L.layered(1028, 1050, 'feature', { kind: 'bloom' });
  L.stand(1076, 1094);
  L.verge(1104, 1111, { kind: 'bloom', depth: 1.8, ...T });
  L.verge(1124, 1137, { kind: 'bloom', depth: 1.6, ...T }); L.market(1124, 1137, { ...T, from: 4.8, tents: true }); L.market(1152, 1162, T);
  L.layered(1173, 1188, 'rest', { kind: 'bloom' });
  L.layered(1195, 1222, 'feature', { kind: 'bloom' });
  L.rhythm(1236, 1262, 13); L.layered(1274, 1294, 'terrace', { kind: 'bloom' });

  // Outside: low planting before the station canopy.
  R.verge(1028, 1052, { kind: 'bloom', rail: true, depth: 2.4, ...T });
  R.stand(1054, 1078);
  R.feature(1080, 1104);
  R.terrace(1106, 1118, { tiers: 3 });
  R.verge(1118, 1156, { kind: 'bloom', depth: 1.8, ...T }); R.market(1120, 1134, { ...T, from: 4, tents: true });
  R.layered(1157, 1184, 'rest', { kind: 'bloom', depth: 2 });
  R.rhythm(1238, 1292, 18);
}

/** Flowering beds, railings and raised crowds along the open meadow, with a few short covered stands. */
function meadow(L: Side, R: Side) {
  const B = { kind: 'bloom', depth: 1.8, ...T } as const, S = { kind: 'tiered', depth: 3, rail: true, ...T } as const;
  L.layered(1028, 1048, 'stand', B);
  L.verge(1076, 1092, { ...B, depth: 1.6 }); L.terrace(1077, 1091, { from: 3.2, cover: 'link', ...T });
  L.verge(1104, 1111, B);
  L.verge(1124, 1137, { ...B, depth: 1.6 }); L.terrace(1124.5, 1136.5, { from: 3.5, tiers: 3, y: 0.7, cover: 'link', ...T });
  L.link(1152, 1162, T);
  L.layered(1173, 1188, 'terrace', B);
  L.verge(1195, 1206, S); L.layered(1207, 1222, 'stand', B);
  L.layered(1236, 1248, 'terrace', B); L.layered(1249, 1262, 'stand', B); L.layered(1274, 1294, 'terrace', B);

  // Outside: the field and the station canopy stay in view.
  R.verge(1028, 1052, { ...B, rail: true, depth: 2.4 });
  R.layered(1054, 1066, 'terrace', B);
  R.layered(1067, 1084, 'terrace', B);
  R.layered(1085, 1098, 'stand', B);
  R.verge(1099, 1106, { ...B, rail: true, depth: 2.4 });
  R.terrace(1107, 1118, { tiers: 3 });
  R.verge(1118, 1156, { ...B, depth: 2.2, rail: true }); R.terrace(1119, 1134, { ...T, from: 4.6, tiers: 3, y: 0.8 });
  R.layered(1157, 1172, 'stand', { ...B, depth: 2 }); R.layered(1173, 1184, 'terrace', { ...B, depth: 2 });
  R.layered(1238, 1252, 'terrace', B); R.layered(1253, 1268, 'stand', B); R.verge(1269, 1280, S); R.layered(1281, 1294, 'terrace', B);
}

export const ROUTES: Record<string, RoutePlan> = {
  'river-run': {
    title: 'Bumboat Bend', streets: ['South Canal Rd', 'South Bridge Rd', 'Merchant Rd', 'Chulia St'], fill: 1.05, sun: 0.85,
    spans: [
      { id: 'canal', s0: 10, s1: 182, lay: canal },
      { id: 'merchant', s0: 650, s1: 846, host: 'merchant', reach: 13, tone: 0.75, lay: merchant },
    ],
  },
  'skyline-glide': {
    title: 'Skyline Leap', streets: ['Marina Way', 'Central Blvd', 'Straits View', 'Shenton Way'], fill: 1.0, sun: 0.9,
    spans: [{ id: 'meadows', s0: 1026, s1: 1296, reach: 14, host: 'meadows', lay: meadows }],
  },
};
