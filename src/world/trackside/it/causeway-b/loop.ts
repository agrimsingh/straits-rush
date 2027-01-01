// Where each structure stands on marina-night between Temasek Avenue and the home straight.
import type { Track } from '../../../../sim/track';
import { I, Rng, type Rect, type Xf } from '../../../lookdev/stretch/dress/geo';
import { opening, type Treatment } from '../marinaopen/plan';
import { DEPTH, terrace } from '../marinaopen/terrace';
import type { Look } from '../viaduct-venues/flag';
import { underViaducts } from '../viaduct-venues/low';
import { Line, Yard, cloth, conc } from './kit';
import { faceOf, scaffoldGallery, suiteGallery } from './gallery';
import { deckGallery, footway } from './open';
import { cameraTower, catchFence, marshalPost, stand, walkway, type StandOpts } from './parts';
import { footbridge, portal } from './spans';
import { venue, type VenueOpts } from './venue';

/** `open` clears the stands along the avenue beside the Flyer; `clear` leaves that span empty; `venue` is the earlier layout. */
export const VARIANTS = ['open', 'clear', 'venue', 'scaffold'] as const;
export type Variant = (typeof VARIANTS)[number];
const L_ = 1, R_ = -1;

export interface Ground {
  below(x: number, z: number, y: number): number; free(x: number, z: number): boolean;
  /** Footprint of the rebuilt car park, when the Flyer stretch has built it. */
  park?: { footprint: [number, number][]; minY: number; maxY: number }[];
  /** Trunks of the replanted avenue trees: route metres, side and metres outside the edge. */
  trunks?: { s: number; side: number; e: number }[];
  /** The Flyer stretch's footway: its height and the free metres outside the barrier. */
  verge?: { foot(s: number, side: number): number; free(s: number, side: number): number; post(s: number, side: number): boolean };
  /** How the stands before the avenue give way to what lies behind them. */
  opening?: Treatment | null;
  /** What takes the place of the two grandstands under the viaducts. */
  viaduct?: Look | null;
  /** Whether another layer fences the edge at `s`. */
  fenced?(s: number): boolean;
}

/** One stretch of structures. `host` marks those inside the floodlit Flyer stretch. */
export interface Part { id: string; Y: Yard; host: boolean }

class Site {
  constructor(readonly Y: Yard, readonly G: Ground) {}
  /** Frame `e` metres outside the road edge, seated on the ground. */
  at(s: number, side: number, e: number, turn = 0, lift = 0): Xf {
    const f = this.Y.L.face(s, side, e, 0), c = f.p(0, 0, -2);
    const y = Math.max(f.o[1] - 0.6, Math.min(f.o[1] + 0.6, this.G.below(c[0], c[2], f.o[1]))) + lift;
    return f.at(0, y - f.o[1], 0, Line.up(side) * turn);
  }
  ok(f: Xf, w: number, d: number) {
    for (const x of [-w / 2, 0, w / 2]) for (const z of [0, -d]) { const p = f.p(x, 0, z); if (!this.G.free(p[0], p[2])) return false; }
    return true;
  }
  /** Own wall and catch fence where the circuit has none. */
  guard(f: Xf, w: number, brand: string, s: number) {
    if (this.G.fenced?.(s)) return;
    const { Y } = this, g = Y.g, h = w / 2; g.f = f;
    conc(g, 0x8d8b85).bx(-h, -0.3, 1.0, h, 1.0, 1.5, 8, 0.7);
    const n = Math.max(1, Math.round(w / 4)), bw = w / n;
    for (let i = 0; i < n; i++) cloth(g, Y.img(brand), -h + i * bw + 0.05, 0.08, -h + (i + 1) * bw - 0.05, 0.94, 1.515, { em: 0.08, sag: 0 });
    catchFence(Y, f, -h, h, 1.25, 1.0, 2.2);
  }
  stand(s: number, side: number, e: number, o: Omit<StandOpts, 'side'> & { turn?: number; guard?: boolean }) {
    const f = this.at(s, side, e, o.turn ?? 0), D = o.rows * 0.85 + (o.roof && o.roof !== 'none' ? 3.4 : 1.4), u = Line.up(side);
    if (!this.ok(f, o.w, D)) return;
    stand(this.Y, f, { fill: 0.7, ...o, side });
    const st = o.stair === false ? 0.5 : o.y0 * 1.4 + 0.5;
    this.Y.plot(f, -o.w / 2 - (u < 0 ? st : 0.5), o.w / 2 + (u > 0 ? st : 0.5), -D, 1.5);
    if (o.guard) this.guard(f, o.w + 1, o.brand ?? 'b0', s);
  }
  /** Low open seating between the trunks of the avenue trees, under their crowns. False when there are no such trees. */
  between(s0: number, s1: number, side: number, e: number, brands: string[], o: Partial<StandOpts> = {}) {
    const rows = o.rows ?? 4, D = rows * 0.85 + 0.5;
    const at = (this.G.trunks ?? []).filter((q) => q.side === side && q.e < e + D + 0.8 && q.s > s0 - 20 && q.s < s1 + 20).map((q) => q.s).sort((a, b) => a - b);
    if (!at.length) return false;
    const cuts = [s0 - 1.6, ...at.filter((s) => s > s0 - 1.6 && s < s1 + 1.6), s1 + 1.6];
    for (let i = 0, n = 0; i < cuts.length - 1; i++) {
      const w = cuts[i + 1] - cuts[i] - 3.2;
      if (w < 6) continue;
      const f = this.at((cuts[i] + cuts[i + 1]) / 2, side, e);
      if (!this.ok(f, w, D)) continue;
      stand(this.Y, f, { fill: 0.75, rows, y0: 1.2, roof: 'none', masts: false, stair: false, brand: brands[n++ % brands.length], ...o, w, side });
      this.Y.plot(f, -w / 2 - 0.3, w / 2 + 0.3, -D - 0.4, 1.2, true);
    }
    return true;
  }
  /** Loose groups of standing spectators on the footway. */
  fill(s0: number, s1: number, side: number, busy: number) {
    const V = this.G.verge;
    if (V) footway(this.Y, s0, s1, side, busy, (s) => V.foot(s, side), (s) => V.free(s, side) > 4.5 && !V.post(s, side));
  }
  venue(s: number, side: number, e: number, o: Omit<VenueOpts, 'side'> & { turn?: number; guard?: boolean }) {
    const f = this.at(s, side, e, o.turn ?? 0), D = (o.rows ?? 5) * 0.85 + (o.tier === false ? 1.4 : 5);
    if (!this.ok(f, o.w, D)) return;
    venue(this.Y, f, { fill: 0.7, ...o, side });
    this.Y.plot(f, -o.w / 2 - 0.5, o.w / 2 + 0.5, -D, 1.5);
    if (o.guard) this.guard(f, o.w + 1, o.brand ?? 'b0', s);
  }
  /** A venue that may give way to a low open terrace, or to nothing. */
  front(s: number, side: number, e: number, o: Omit<VenueOpts, 'side'>) {
    const how = opening(this.G.opening, s, side);
    if (how === 'keep') return this.venue(s, side, e, o);
    if (how === 'drop') return;
    const f = this.at(s, side, e);
    if (!this.ok(f, o.w, DEPTH)) return;
    terrace(this.Y, f, o.w, side, o.brand ?? 'b0');
    this.Y.plot(f, -o.w / 2 - 0.5, o.w / 2 + 0.5, -DEPTH - 0.5, 1.5, true);
  }
  walk(s: number, side: number, e: number, w: number, H: number, brand: string, o: { turn?: number; guard?: boolean; roof?: boolean; stair?: boolean } = {}) {
    const f = this.at(s, side, e, o.turn ?? 0), u = Line.up(side);
    if (!this.ok(f, w, 3)) return;
    walkway(this.Y, f, w, H, side, brand, { crew: true, roof: o.roof, stair: o.stair });
    this.Y.plot(f, -w / 2 - (u < 0 ? 3.5 : 0.5), w / 2 + (u > 0 ? 3.5 : 0.5), -3.2, 1.5);
    if (o.guard) this.guard(f, w + 1, brand, s);
  }
  tower(s: number, side: number, e: number, H: number, brand: string) {
    if (opening(this.G.opening, s, side) !== 'keep') return;
    const f = this.at(s, side, e, 0.3);
    if (!this.ok(f, 3, 2)) return;
    cameraTower(this.Y, f, H, side, brand);
    this.Y.plot(f, -2.5, 2.5, -2.5, 2.5);
  }
  post(s: number, side: number, e: number, plate: string, y0 = 2.2) {
    const f = this.at(s, side, e, 0.35), u = Line.up(side), st = 2.2 + y0 * 1.3;
    if (!this.ok(f, 3, 1.5)) return;
    marshalPost(this.Y, f, side, plate, y0);
    this.Y.plot(f, u > 0 ? -st : -2.8, u > 0 ? 2.8 : st, -1.8, 2);
  }
  /** Viewing gallery on the car park face, between `from` and `to` metres from its upstream end. */
  gallery(sc: boolean, from: number, to: number, brands: string[]) {
    const F = this.face();
    if (F) (sc ? scaffoldGallery : suiteGallery)(this.Y, F, from, to, brands);
  }
  /** Spectators inside the car park's own decks. */
  decks(busy: (along: number) => number) {
    const F = this.face();
    if (F) deckGallery(this.Y, F, busy);
  }
  private face() { const L = this.Y.L; return this.G.park && faceOf(this.G.park, L.p(4110, 0), L.p(4040, 0)); }
  portal(s: number, H: number, brand: string, e = 2.6, tier = true) {
    const f = this.Y.L.across(s), x = this.Y.L.hw(s) + e;
    portal(this.Y, f, x, x, H, brand, { tier });
    for (const k of [-1, 1]) this.Y.plot(f.at(k * x, 0, 0), -1.2, 1.2, -1.2, 1.2);
  }
  bridge(s: number, H: number, brand: string, e = 3.0) {
    const f = this.Y.L.across(s), x = this.Y.L.hw(s) + e;
    footbridge(this.Y, f, x, x, H, brand);
    for (const k of [-1, 1]) this.Y.plot(f.at(k * (x + 1.8), 0, 0), -2.4, 2.4, -2, 2);
  }
}

const GREEN: [number, number] = [0x2c5590, 0x3d7a55];

export function layout(t: Track, rects: Record<string, Rect>, hi: boolean, v: Variant, G: Ground): Part[] {
  const L = new Line(t), sc = v === 'scaffold', out: Part[] = [];
  const part = (id: string, s0: number, s1: number, host: boolean) => { const Y = new Yard(L, rects, hi, s0, s1, -1); out.push({ id, Y, host }); return new Site(Y, G); };

  // Temasek Avenue: the right-hander onto Raffles Boulevard.
  const A = part('temasek', 3700, 3935, false);
  A.Y.gain = 4.2;
  A.tower(3730, L_, 8, 7, 'b0');
  if (sc) {
    A.stand(3752, L_, 5.5, { w: 22, rows: 8, y0: 1.8, roof: 'truss', brand: 'b1', fascia: 'b0' });
    A.stand(3780, L_, 5.5, { w: 26, rows: 9, y0: 2.0, roof: 'none', brand: 'b6', fascia: 'b5', seats: GREEN });
    A.stand(3806, L_, 5.5, { w: 26, rows: 8, y0: 2.0, roof: 'truss', brand: 'b0', fascia: 'b1' });
    A.walk(3912, L_, 5, 24, 3.6, 'b2', { guard: true });
  } else {
    A.front(3752, L_, 5.5, { w: 22, brand: 'b1', fascia: 'b0' });
    // Single storey in front of the hotel and the towers behind it.
    A.front(3780, L_, 5.5, { w: 26, rows: 4, tier: false, brand: 'b6', fascia: 'b1' });
    A.front(3806, L_, 5.5, { w: 26, brand: 'b0', fascia: 'b1' });
    A.venue(3912, L_, 5, { w: 24, rows: 6, tier: false, brand: 'b2', fascia: 'b0', guard: true });
  }
  A.post(3762, R_, 7, 'p1');

  // Republic Turn and the run past the Flyer.
  const B = part('flyer', 3955, 4360, true);
  // The tree-lined avenue from s 4000 to s 4260. When it is opened, its earlier structures are
  // drawn aside on the same random sequence, so those outside it keep their exact places.
  const S = v === 'open' || v === 'clear' ? new Site(new Yard(L, rects, hi, 3955, 4360, -1), G) : B;
  S.Y.rng = B.Y.rng;
  B.tower(3968, L_, 8, 7, 'b6');
  if (sc) {
    B.stand(3988, L_, 5.6, { w: 24, rows: 8, y0: 1.6, roof: 'truss', brand: 'b0', fascia: 'b1' });
    B.stand(4010, L_, 5.6, { w: 26, rows: 9, y0: 1.6, roof: 'truss', brand: 'b5', fascia: 'b1', stair: false });
    B.stand(4032, L_, 5.6, { w: 24, rows: 6, y0: 1.4, roof: 'none', masts: false, brand: 'b0', fascia: 'b1', stair: false });
  } else {
    B.venue(3988, L_, 5.6, { w: 24, brand: 'b0', fascia: 'b1' });
    S.venue(4010, L_, 5.6, { w: 26, brand: 'b5', fascia: 'b1' });
    S.venue(4032, L_, 5.6, { w: 22, rows: 4, y0: 1.2, tier: false, brand: 'b0', fascia: 'b1' });
  }
  // Low open seating under the wheel on the left; the tall gallery stands against the car park.
  if (!S.between(4060, 4128, L_, 5.2, ['b6', 'b2', 'b0'], { seats: sc ? GREEN : undefined })) {
    S.stand(4084, L_, 5.2, { w: 24, rows: 4, y0: 1.2, roof: 'none', masts: false, brand: 'b6' });
    S.stand(4116, L_, 5.2, { w: 22, rows: 4, y0: 1.2, roof: 'none', masts: false, brand: 'b2', seats: sc ? GREEN : undefined });
  }
  S.gallery(sc, 18, 104, ['b1', 'b0']);

  // The last bend and the run under the flyover.

  // Kept low where Marina Bay Sands stands behind.
  if (!S.between(4178, 4206, L_, 5.6, ['b1', 'b0'], { rows: 5, y0: 1.3 })) S.stand(4192, L_, 6, { w: 24, rows: 6, y0: 1.4, roof: 'none', masts: false, brand: 'b1', fascia: 'b0' });
  if (sc) {
    B.stand(4214, L_, 6, { w: 22, rows: 8, y0: 1.6, roof: 'truss', brand: 'b0', fascia: 'b5', stair: false });
    B.bridge(4240, 6.8, 'g0', 4.6);
    B.walk(4286, L_, 5.4, 30, 3.6, 'b1');
    B.stand(4284, R_, 6, { w: 24, rows: 7, y0: 1.4, roof: 'none', brand: 'b6', fascia: 'b0', seats: GREEN });
  } else {
    S.venue(4216, L_, 6, { w: 20, rows: 4, y0: 1.1, tier: false, brand: 'b0', fascia: 'b1' });
    S.portal(4240, 7.4, 'g1', 4.8);
    const U = G.viaduct ? S : B;
    U.venue(4286, L_, 5.6, { w: 30, brand: 'b1', fascia: 'b0' });
    U.venue(4284, R_, 6, { w: 24, rows: 6, tier: false, brand: 'b6', fascia: 'b0' });
  }
  S.post(4254, R_, 6.8, 'p2');
  S.tower(4256, L_, 8, 6.5, 'b5');

  if (v === 'open') {
    B.Y.rng = new Rng(4050);
    // Spectators use the car park's own decks. The crowd thins toward the far end, where the decks stand clear of trees.
    B.decks((d) => (d < 75 ? 1.4 : d < 95 ? 0.8 : d < 105 ? 0.4 : 0));
    // Nothing is raised along the avenue, so its trees, the terminal and the viaduct stay in view.
    B.fill(4002, 4152, L_, 0.8); B.fill(4174, 4262, L_, 1.1);
    B.fill(4040, 4148, R_, 1); B.fill(4174, 4262, R_, 1);
    if (G.viaduct) underViaducts(B.Y, G, G.viaduct);
  }
  for (const p of out) p.Y.g.f = I;
  return out;
}
