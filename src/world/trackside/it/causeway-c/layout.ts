// Where the event compounds stand along marina-night.
import type { Track, WallRide } from '../../../../sim/track';
import { WALL as BAY_WALL, cuesFor, type Cues } from '../../../lookdev/mm/bay-wall/flag';
import { glazedWall as bayWall, type Bodies, type Body } from '../../../lookdev/mm/bay-wall/wall';
import type { Geo } from '../../geo';
import { beside, ledgeEdge, onlookers, terrace } from '../causewayfix/edges';
import { bareWall, fate, opened, type Fix } from '../causewayfix/plan';
import { WALL, type Build } from '../fullerton-wall/flag';
import { glazedWall } from '../fullerton-wall/wall';
import { runs } from '../marinaopen/plan';
import { COOL, M, S, WARM, Xf, Yard, add, board, cell, clamp, cloth, face, floor, mix, norm, paint, rail, scaleHex, sheet, steel, sub, worklight, type Rect, type V } from './pen';
import { cabin, clutter, cone, crowdBarrier, feather, flightCase, marshalPost, stall, teamTent, timingTower, transporter, tyres } from './props';
import { FLYER, FLYER_HIGH, MERLION, MUSEUM, SANDS, SANDS_LOW, ceiling, type Eye, type Mark } from './sight';
import { festoon, kiosk, pitRow, suite } from './units';
import { wornWall, type WallLine } from './wall';
import { bleacher, bowl, clubhouse, mast, run, undercroft } from './works';

export type Variant = 'terrace' | 'garage' | 'club' | 'paddock' | 'gallery' | 'lounge';
export const VARIANTS: Variant[] = ['gallery', 'lounge', 'club', 'paddock', 'terrace', 'garage'];
export interface Group { id: string; Y: Yard; s0: number; s1: number; /** Ground the group stands on, as rings in x/z with a height. */ clear?: { ring: [number, number][]; y: number; tight?: boolean }[]; /** A kit stand this group replaces. */ replaces?: number; /** Its standing spectators keep their exact places. */ exact?: boolean; /** Clear panes drawn with the kit's glass. */ panes?: Geo; /** Wall bodies drawn apart from the rest. */ bodies?: Bodies }
export interface Ground {
  /** False inside buildings. */
  free(x: number, z: number): boolean;
  /** Ground or water level. */
  below(x: number, z: number): number;
  /** Distance outside the barrier that existing spectators occupy. */
  taken?(s0: number, s1: number, side: number, near?: boolean): number;
  /** False where another structure, a crowd or a carriageway occupies the point. */
  open?(x: number, y: number, z: number, r: number): boolean;
  /** Height of the walkable surface near y. */
  level?(x: number, z: number, y: number): number;
}
const OPEN: Ground = { free: () => true, below: () => 1 };

class Edge {
  /** Ignore banking. */
  level = false;
  /** Height of the road edge over its centre. */
  bank(s: number, side: number) { const q = this.t.sampleAt(0, s); return q.left.y * q.halfWidth * side; }
  private c = new Map<number, { p: V; l: V; hw: number }>();
  constructor(readonly t: Track) {}
  private at(i: number) {
    let c = this.c.get(i);
    if (!c) { const a = this.t.pointAt(0, i, 0), b = this.t.pointAt(0, i, 1); c = { p: [a.x, a.y, a.z], l: this.level ? norm([b.x - a.x, 0, b.z - a.z]) : [b.x - a.x, b.y - a.y, b.z - a.z], hw: this.t.sampleAt(0, i).halfWidth }; this.c.set(i, c); }
    return c;
  }
  hw(s: number) { return this.at(Math.round(s)).hw; }
  p(s: number, d: number, h = 0): V {
    const i = Math.floor(s), f = s - i, a = this.at(i), b = this.at(i + 1);
    return [mix(a.p[0], b.p[0], f) + mix(a.l[0], b.l[0], f) * d, mix(a.p[1], b.p[1], f) + mix(a.l[1], b.l[1], f) * d + h, mix(a.p[2], b.p[2], f) + mix(a.l[2], b.l[2], f) * d];
  }
  out(s: number, side: number, e: number, h = 0) { return this.p(s, side * (this.hw(s) + e), h); }
  dir(s: number, side: number): V { const l = this.at(Math.round(s)).l; return norm([l[0] * side, 0, l[2] * side]); }
  /** Frame beside the road facing it. */
  facing(s: number, side: number, e: number, h = 0): Xf { const d = this.dir(s, side); return Xf.facing(this.out(s, side, e, h), -d[0], -d[2]); }
}

/** Spill from a floodlight row 10 m over one edge of the route. */
function spill(E: Edge, s0: number, s1: number, side: number, k: number) {
  const C: { p: V; l: V; hw: number }[] = [];
  for (let s = s0 - 30; s <= s1 + 30; s += 4) C.push({ p: E.p(s, 0), l: E.dir(s, 1), hw: E.hw(s) });
  const memo = new Map<number, number>();
  return (p: V, n: V) => {
    const key = (Math.floor(p[0] / 3) + 2000) * 4096 + Math.floor(p[2] / 3) + 2000;
    let i = memo.get(key);
    if (i === undefined) { let best = 1e12; i = 0; for (let j = 0; j < C.length; j++) { const c = C[j]!, d = (c.p[0] - p[0]) ** 2 + (c.p[2] - p[2]) ** 2; if (d < best) { best = d; i = j; } } memo.set(key, i); }
    const c = C[i]!, d = (p[0] - c.p[0]) * c.l[0] + (p[2] - c.p[2]) * c.l[2], h = p[1] - c.p[1];
    const td = side * (c.hw - 2) - d, th = 10 - h, tl = Math.hypot(td, th) || 1, nd = n[0] * c.l[0] + n[2] * c.l[2];
    const lam = Math.max(0, (nd * td + n[1] * th) / tl), beyond = Math.max(0, Math.abs(d) - c.hw);
    const fall = (1 / (1 + (beyond / 12) ** 2)) * (h > 11 ? clamp(1 - (h - 11) / 8, 0.3) : 1);
    return k * (0.1 + (0.35 + 1.1 * lam) * fall);
  };
}

/** A compound deck: local x along the road, -z away from it. `turn` yaws things toward oncoming drivers. */
interface Plot { Y: Yard; f: Xf; w: number; d: number; turn: number; k: number; put(x: number, z: number, yaw: number, fn: () => void): void }

/** Frame of a deck, swung `swing` radians toward oncoming drivers about its downstream front corner. */
function deckFrame(E: Edge, s: number, side: number, e: number, w: number, lift: number, swing: number): Xf {
  const f = E.facing(s, side, e, lift);
  if (!swing) return f;
  const turn = side > 0 ? -1 : 1, c = (-turn * w) / 2;
  return f.at(c, 0, 0, turn * swing).at(-c, 0, 0);
}

/** Temporary deck on steel piles, its front edge `e` outside the barrier and `lift` above the road. */
function plot(Y: Yard, E: Edge, G: Ground, s: number, side: number, e: number, w: number, d: number, lift: number, k: number, swing = 0): Plot | null {
  const f = deckFrame(E, s, side, e, w, lift, swing);
  for (const x of [-w / 2, 0, w / 2]) for (const z of [0, -d]) { const p = f.p(x, 0, z); if (!G.free(p[0], p[2])) return null; }
  const g = Y.g; g.f = f;
  if (Y.finish) Y.reserve(-w / 2 - 0.8, -d - 0.8, w / 2 + 0.8, 0.8);
  const c = f.p(0, 0, -d / 2), drop = Math.max(0.3, c[1] - G.below(c[0], c[2]) + 1);
  // On the left of the road local +x runs with traffic, so turning toward drivers is a negative yaw.
  const turn = side > 0 ? -1 : 1;
  if (Y.finish) {
    const under = Math.max(0.3, c[1] - (G.level ? G.level(c[0], c[2], c[1]) : G.below(c[0], c[2])));
    g.m(S.asphalt, 0x5c5c5e); floor(g, -w / 2, -d, w / 2, 0, 0, 3);
    g.m(S.hazard, 0xb89a40).top(-w / 2, -0.25, w / 2, 0, 0.01);
    const deep = Math.max(under, lift) + 0.4;
    if (deep > 1.2) {
      const show = Math.min(deep, 8);
      undercroft(Y, -w / 2, w / 2, show, 0, k);
      // The upstream end faces oncoming drivers.
      g.in(f.at((turn * w) / 2, 0, -d / 2, (turn * Math.PI) / 2), () => undercroft(Y, -d / 2, d / 2, show, 0, k, false));
      g.in(f.at((-turn * w) / 2, 0, -d / 2, (-turn * Math.PI) / 2), () => { paint(g, 0x4c5056).bx(-d / 2, -0.35, -0.3, d / 2, -0.01, 0, 4 | 32); });
      steel(g, 0x6a6e72);
      const n = Math.max(1, Math.round(w / 6));
      for (let i = 0; i <= n; i++) for (const z of [-1.5, -d + 0.5]) g.bx(mix(-w / 2 + 0.5, w / 2 - 0.5, i / n) - 0.15, -deep - 1, z - 0.15, mix(-w / 2 + 0.5, w / 2 - 0.5, i / n) + 0.15, -0.3, z + 0.15, 12);
      g.flat(0x2a2c30).under(-w / 2, -d, w / 2, 0, -0.3);
      g.back(-w / 2, -show, w / 2, -0.3, -d + 0.5);
    } else {
      paint(g, 0x4a4e54).bx(-w / 2, -deep - 0.6, -d, w / 2, -0.01, 0, 4 | 16, 0.6);
      run(g, 'skirt', 3, -w / 2, w / 2, -deep - 0.6, -0.01, 0.01, 4, 0, 0xb0b0b0);
    }
    steel(g, 0xa0a4a8);
    rail(g, [-w / 2, 0, -d], [w / 2, 0, -d], 1.05, 3); rail(g, [-w / 2, 0, 0], [-w / 2, 0, -d], 1.05, 3); rail(g, [w / 2, 0, 0], [w / 2, 0, -d], 1.05, 3);
    return { Y, f, w, d, turn, k, put(x, z, yaw, fn) { g.in(f.at(x, 0, z, yaw), fn); g.f = f; } };
  }
  g.m(S.asphalt, 0x5c5c5e); floor(g, -w / 2, -d, w / 2, 0, 0, 2.5);
  // Edge beam and fascia.
  paint(g, 0x4a4e54).bx(-w / 2, -0.7, -d, w / 2, -0.01, 0, 4, 0.6);
  g.m(S.hazard, 0xb89a40).top(-w / 2, -0.25, w / 2, 0, 0.01);
  if (drop > 1.5) {
    steel(g, 0x6a6e72);
    const n = Math.max(1, Math.round(w / 8));
    for (let i = 0; i <= n; i++) {
      const x = mix(-w / 2 + 1, w / 2 - 1, i / n);
      for (const z of [-1, -d + 1]) g.cyl(x, -drop, z, 0.3, drop - 0.7, 8, 0.3, false);
      g.rod([x, -0.8, -1], [x, -Math.min(drop, 6), -d + 1], 0.1, 4);
    }
  }
  steel(g, 0xa0a4a8);
  rail(g, [-w / 2, 0, -d], [w / 2, 0, -d]); rail(g, [-w / 2, 0, 0], [-w / 2, 0, -d]); rail(g, [w / 2, 0, 0], [w / 2, 0, -d]);
  if (lift > 0.8) {
    // Printed skirt hiding the space under a raised deck.
    const sk = Math.min(lift, 1.6), n = Math.max(1, Math.round(w / (sk * 4)));
    for (let i = 0; i < n; i++) { g.img(cell('board', k), 0.15, S.atlas, 0xb0b0b0); sheet(g, mix(-w / 2, w / 2, i / n) + 0.05, -sk - 0.1, mix(-w / 2, w / 2, (i + 1) / n) - 0.05, -0.1, 0.03, 2, 0.7, 1); }
    cloth(g, 0x24272c).bx(-w / 2, -lift - 0.6, -d, w / 2, -0.7, 0, 12, 0.6); g.panel(-w / 2, -0.7, w / 2, -0.1, 0.015);
  }
  return { Y, f, w, d, turn, k, put(x, z, yaw, fn) { g.in(f.at(x, 0, z, yaw), fn); g.f = f; } };
}

// ------------------------------------------------------------ compound recipes

type Recipe = { h: number; d: number; build(P: Plot): void };

function crowd(P: Plot, n: number, z0 = -1, z1 = -3) {
  const R = P.Y.rng;
  for (let i = 0; i < n; i++) P.Y.person(R.r(-P.w / 2 + 1, P.w / 2 - 1), 0, R.r(z1, z0), R.pick(['cheer', 'watch', 'clap', 'photo', 'cheer']), R.r(-0.5, 0.5), 'spectator');
}

/** Transporter with its side awning open toward the road. */
const hauler: Recipe = { h: 4.2, d: 8, build(P) {
  const { Y, d, k, turn } = P, z = -d + 1.6;
  P.put(0, z, 0, () => transporter(Y, k, true));
  P.put(-1.5, z + 3.0, 0, () => { clutter(Y, -1, 0, k, 1.6); Y.person(1.2, 0, 0.6, 'work', 2.6); Y.person(-0.2, 0, 1.4, 'talk', -0.5); });
  P.put(5.5, -1.2, turn * 0.3, () => { for (let i = 0; i < 3; i++) tyres(Y, i * 0.75, 0, 5 - i, [0xb83a2a, 0xc8a030, 0xd0d0cc][i]); });
  P.put(-6.5, -1.0, turn * 0.4, () => { flightCase(Y, 0, 0, 0, 1.3, 1.0, 0.8, k); flightCase(Y, 0, 1.1, 0, 1.0, 0.7, 0.7, k + 1, 0.2); });
  Y.lamp(P.f.p(0, 6, 2), 30, 14);
} };

const pits = (roofed: boolean): Recipe => ({ h: roofed ? 7.1 : 7.2, d: 8.5, build(P) {
  if (P.Y.finish) P.put(-P.turn * 0.6, -2, 0, () => pitRow(P.Y, P.w - 2.4, 6, P.k, roofed, P.turn));
  else P.put(0, -2, 0, () => pitRow(P.Y, P.w - 1, 6, P.k, roofed));
} });
const stand = (rows: number): Recipe => ({ h: 1.3 + rows * 0.42 + 1.6, d: rows * 0.85 + 1.6, build(P) { P.put(0, -0.6, 0, () => bleacher(P.Y, P.w - 1, rows, P.k)); } });
/** Raked seating in front of a raised hospitality floor. */
const grand: Recipe = { h: 9.6, d: 12, build(P) {
  P.put(0, -0.6, 0, () => bleacher(P.Y, P.w - 1, 4, P.k));
  P.put(0, -6.2, 0, () => clubhouse(P.Y, P.w - 1.5, 5.5, P.k, 4.6));
} };
const club = (floors: number): Recipe => ({ h: 1.2 + floors * 3.3 + 1.4, d: 8.5, build(P) { P.put(0, -2, 0, () => clubhouse(P.Y, P.w - 1.5, 6, P.k, 1.2, floors)); } });
/** Stalls between banner masts. */
const market: Recipe = { h: 6, d: 8, build(P) {
  const { Y, w, d, k, turn } = P, n = Math.max(1, Math.floor((w - 3) / 6));
  for (let i = 0; i < n; i++) P.put(mix(-w / 2 + 1.5, w / 2 - 1.5, (i + 0.5) / n), -d + 4.2, turn * 0.35, () => kiosk(Y, k + i));
  mast(Y, -w / 2 + 0.6, -1, k, turn * 0.9); mast(Y, w / 2 - 1.4, -1, k + 1, turn * 0.9);
  crowd(P, Math.round(w / 4), -0.6, -1.6);
  festoon(Y, [-w / 2 + 0.6, 3.6, -1], [w / 2 - 1.4, 3.6, -1], 0.6);
} };
const suites = (floors: number): Recipe => ({ h: floors * 3.1 + 1, d: 8.5, build(P) {
  P.put(0, -2.2, 0, () => suite(P.Y, P.w - 2, 6, P.k, floors));
  crowd(P, Math.round(P.w / 4), -0.6, -1.4);
} });

const TONES = [0xcfcfcb, 0xb8a888, 0x9aa4ae, 0xc8c0b0, 0xa89a90];
const tents: Recipe = { h: 5.6, d: 9, build(P) {
  const { Y, w, d, k, turn } = P, n = Math.max(1, Math.floor(w / 6.4));
  for (let i = 0; i < n; i++) P.put(mix(-w / 2, w / 2, (i + 0.5) / n), -d + 3.2 + (i % 2) * 0.6, turn * 0.3, () => stall(Y, k + i, 5, { peak: 5.0, tone: TONES[(k + i) % 5], glow: 0.3 }));
  crowdBarrier(Y, -w / 2 + 0.5, w / 2 - 0.5, -0.3);
  crowd(P, Math.round(w / 3), -0.8, -1.5);
} };
const teamTents: Recipe = { h: 5.8, d: 9, build(P) {
  const { Y, w, d, k, turn } = P, n = Math.max(1, Math.floor(w / 6.6));
  for (let i = 0; i < n; i++) P.put(mix(-w / 2, w / 2, (i + 0.5) / n), -d + 3.3, turn * 0.3, () => teamTent(Y, k + i, 5.4, { peak: 5.3, tone: TONES[(k + i) % 5] }));
  P.put(-w / 2 + 2.5, -1.0, turn * 0.3, () => clutter(Y, 0, 0, k, 1.4));
  P.put(w / 2 - 2, -1.0, 0, () => { tyres(Y, 0, 0, 5, 0xd0d0cc); tyres(Y, -0.75, 0.1, 4, 0xb83a2a); cone(Y, -1.6, 0.4); });
} };
const kiosks: Recipe = { h: 4.0, d: 8, build(P) {
  const { Y, w, d, k, turn } = P, n = Math.max(1, Math.floor(w / 6));
  for (let i = 0; i < n; i++) P.put(mix(-w / 2, w / 2, (i + 0.5) / n), -d + 4.4, turn * 0.35, () => kiosk(Y, k + i));
  crowd(P, Math.round(w / 4), -0.6, -1.4);
  const g = Y.g; steel(g, 0x3a3d42);
  for (const x of [-w / 2 + 0.3, 0, w / 2 - 0.3]) g.rod([x, 0, -0.3], [x, 3.8, -0.3], 0.05, 4);
  festoon(Y, [-w / 2 + 0.3, 3.7, -0.3], [0, 3.7, -0.3]); festoon(Y, [0, 3.7, -0.3], [w / 2 - 0.3, 3.7, -0.3]);
  festoon(Y, [-w / 2 + 0.3, 3.7, -0.3], [0, 3.2, -3.5], 0.3); festoon(Y, [w / 2 - 0.3, 3.7, -0.3], [0, 3.2, -3.5], 0.3);
} };
const post: Recipe = { h: 5.6, d: 7, build(P) {
  P.put(-0.6, -3, P.turn * 0.3, () => marshalPost(P.Y, P.k, 1.6));
  P.put(0, -P.d + 1.0, 0, () => clutter(P.Y, 0, 0, P.k, 1.5));
} };
const tower: Recipe = { h: 10.5, d: 5, build(P) { P.put(0, -2.5, P.turn * 0.8, () => timingTower(P.Y, 9.4, P.k)); } };

/** A low open terrace where a taller compound would hide the view. */
function lower(Y: Yard, E: Edge, G: Ground, s: number, side: number, w: number, e: number, k: number, lift = 0.5) {
  const c = E.out(s, side, e + 1.6), drop = clamp(c[1] - (G.level ? G.level(c[0], c[2], c[1]) : G.below(c[0], c[2])), -0.5, 9);
  if (!G.free(c[0], c[2])) return false;
  terrace(Y, beside((q, sd, o, h) => E.out(q, sd, o, h), s, side, w, e, drop), s - w / 2, s + w / 2, side, k, lift);
  return true;
}

/** Place the first recipe that fits under the sightline ceiling, lowering its deck if needed. */
function fitter(Y: Yard, E: Edge, G: Ground, eyes: Eye[], marks: Mark[], minLift: number, swing = 0, fix: Fix | null = null) {
  return (s: number, side: number, w: number, lift: number, k: number, e: number, ...list: Recipe[]) => {
    const f0 = fate(fix, s, side);
    if (f0 === 'drop') return false;
    if (f0 === 'lower') return lower(Y, E, G, s, side, w + 2, e, k);
    for (const r of list) {
      const sw = w > 13 ? swing : 0, f = deckFrame(E, s, side, e, w, 0, sw);
      let top = Infinity;
      for (let i = 0; i <= 4; i++) for (const z of [0, -r.d / 2, -r.d]) { const p = f.p(mix(-w / 2, w / 2, i / 4), 0, z); top = Math.min(top, ceiling(eyes, marks, p[0], p[2]) - f.o[1]); }
      const y = Math.min(lift, top - r.h);
      if (y < minLift) continue;
      const P = plot(Y, E, G, s, side, e, w, r.d, y, k, sw);
      if (P) { r.build(P); Y.lamp(P.f.p(0, r.h + 1, 4), 30, 16); return true; }
    }
    return false;
  };
}
function eyesAlong(E: Edge, s0: number, s1: number, step = 10): Eye[] {
  const out: Eye[] = [];
  for (let s = s0; s <= s1; s += step) { const p = E.p(s, 0, 2.6), q = E.p(s + 10, 0, 2.6); out.push({ p, f: norm([q[0] - p[0], 0, q[2] - p[2]]) }); }
  return out;
}

// ------------------------------------------------------------ causeway

const BACK = 4.8;

/** Small event kit on the outer edge of the left footway, kept below the sightlines. */
function footwayKit(Y: Yard, E: Edge, v: Variant) {
  const g = Y.g;
  for (const [s, k] of [[1390, 0], [1414, 1], [1428, 3], [1454, 4], [1488, 2]] as const) {
    g.f = E.facing(s, 1, 4.6, 0.2);
    if (Y.finish) Y.reserve(-3.5, -2.7, 3.5, 0.8);
    g.m(S.planks, 0x6e6458).bx(-3, -0.3, -2.2, 3, 0, 0.3, 0);
    steel(g, 0x7a7e82); for (const x of [-2.8, 2.8]) g.rod([x, -0.3, -2], [x, -2.5, 0.4], 0.06, 4);
    rail(g, [-3, 0, -2.2], [3, 0, -2.2], 1.0, 3);
    if (v === 'garage' || k % 2) { for (let i = 0; i < 4; i++) tyres(Y, -2.4 + i * 0.75, -0.6, 4 + (i % 2), [0xb83a2a, 0xc8a030, 0xd0d0cc][i % 3]); flightCase(Y, 1.6, 0, -1, 1.4, 1.0, 0.8, k, -0.4); Y.person(0.6, 0, -1.4, 'work', -0.5); }
    else { for (let i = 0; i < 4; i++) Y.person(-2.2 + i * 1.4, 0, -0.4 - (i % 2) * 0.6, ['cheer', 'photo', 'clap', 'watch'][i]!, -0.3, 'spectator'); festoon(Y, [-3, 2.6, -2.1], [3, 2.6, -2.1], 0.4); steel(g, 0x3a3d42); for (const x of [-3, 3]) g.rod([x, 0, -2.1], [x, 2.7, -2.1], 0.04, 4); }
    Y.lamp(g.f.p(0, 4, 2), 14, 9);
  }
}

function yard(seed: number, hi: boolean, v: Variant) {
  const Y = new Yard(seed, hi);
  Y.finish = v === 'club' ? 'worn' : v === 'paddock' ? 'steel' : null;
  return Y;
}

function causeway(E: Edge, G: Ground, v: Variant, hi: boolean, fix: Fix | null): Group {
  const Y = yard(1420, hi, v), L = 1, R = -1;
  Y.ambient = spill(E, 1300, 1620, 1, 2.6);
  const eyes = eyesAlong(E, 1290, 1560);
  const at = fitter(Y, E, G, eyes, [FLYER, MUSEUM, SANDS], 0, 0.12, fix);
  footwayKit(Y, E, v);
  if (fix) { onlookers(Y, (q, sd, o, h) => E.out(q, sd, o, h)); ledgeEdge(Y, E.t, (x, z) => G.below(x, z)); }
  // Distance outside the right edge that clears the sky ledge.
  const edge = (s: number) => (s < 1450 ? BACK : s < 1490 ? 4 : s < 1510 ? 5.5 : s < 1525 ? 8 : 11.5);
  // The left looks onto the Flyer and the museum, so the compounds stand on the right.
  if (v !== 'garage') {
    at(1340, R, 20, 1.2, 0, BACK, suites(2), suites(1));
    at(1362, R, 18, 1.2, 1, BACK, tents, kiosks);
    at(1383, R, 18, 2.0, 3, BACK, pits(true), kiosks);
    at(1432, R, 20, 1.2, 2, BACK, tents, kiosks);
    at(1454, R, 20, 1.2, 4, BACK, suites(2), suites(1));
    at(1476, R, 20, 1.0, 5, edge(1476), pits(true), kiosks);
    at(1498, R, 18, 1.0, 3, edge(1498), tents, kiosks);
    at(1520, R, 18, 0.8, 0, edge(1520), suites(2), kiosks);
    at(1406, R, 26, 3.0, 1, 13, pits(true), tents);
    at(1572, L, 20, 0.6, 1, 6, tents, kiosks);
    at(1594, L, 6, 0.4, 0, 8, tower);
  } else {
    at(1340, R, 20, 1.2, 0, BACK, pits(true), hauler);
    at(1362, R, 18, 1.2, 2, BACK, hauler);
    at(1383, R, 18, 2.0, 5, BACK, pits(true), hauler);
    at(1432, R, 18, 1.2, 1, BACK, hauler);
    at(1454, R, 20, 1.2, 3, BACK, pits(true), hauler);
    at(1476, R, 18, 1.0, 4, edge(1476), teamTents, hauler);
    at(1498, R, 20, 1.0, 0, edge(1498), pits(false), hauler);
    at(1572, L, 20, 0.6, 5, 6, teamTents, hauler);
    at(1594, L, 6, 0.4, 1, 8, tower);
    at(1520, R, 18, 0.8, 2, edge(1520), pits(true), hauler);
    at(1406, R, 26, 3.0, 4, 13, suites(2), tents);
  }
  return { id: 'causeway', Y, s0: 1320, s1: 1610, exact: !!fix };
}

// ------------------------------------------------------------ wall rides

/** Printed panel on a wall line, readable from the road whichever side it stands. */
function print(g: Yard['g'], at: (u: number, v: number) => V, u0: number, u1: number, v0: number, v1: number, N: V, r: Rect, flip: boolean, em: number, tone = 0xb8b8b8) {
  g.img(r, em, S.atlas, tone);
  const [a, b] = flip ? [r[2], r[0]] : [r[0], r[2]], n = 3;
  for (let i = 0; i < n; i++) {
    const p = mix(u0, u1, i / n), q = mix(u0, u1, (i + 1) / n), s = mix(a, b, i / n), t = mix(a, b, (i + 1) / n);
    face(g, at(p, v0), at(q, v0), at(q, v1), at(p, v1), N, 1, 1, [s, r[1], t, r[1], t, r[3], s, r[3]]);
  }
}

/** The ridden wall as a temporary event structure: panelled bays between steel stanchions. */
function rideWall(Y: Yard, E: Edge, w: WallRide, v: Variant, how: Build | null = null, draw?: (W: WallLine) => void): Geo | undefined {
  const g = Y.g, R = Y.rng, H = w.height, L = w.s1 - w.s0, pts = w.points.map((q): V => [q.x, q.y, q.z]), m = pts.length - 1;
  g.f = new Xf();
  const base = (u: number): V => { const q = clamp(u / L) * m, i = Math.min(m - 1, Math.floor(q)), a = pts[i]!, b = pts[i + 1]!, f = q - i; return [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f)]; };
  const out = (u: number) => E.dir(w.s0 + u, w.side);
  const at = (u: number, o: number, h: number): V => { const b = base(u), d = out(u); return [b[0] + d[0] * o, b[1] + h, b[2] + d[2] * o]; };
  const inward = (u: number): V => { const o = out(u); return [-o[0], 0, -o[2]]; };
  const fwd = norm(sub(base(L), base(0))), back: V = [-fwd[0], 0, -fwd[2]];
  const flip = w.side < 0;
  const band = (u0: number, u1: number, prof: [number, number][], ao: number[] = [], step = 3) => {
    const n = Math.max(1, Math.ceil((u1 - u0) / step - 0.01));
    for (let k = 0; k + 1 < prof.length; k++) {
      const [o0, h0] = prof[k]!, [o1, h1] = prof[k + 1]!, l = Math.hypot(o1 - o0, h1 - h0) || 1, no = -(h1 - h0) / l, nh = (o1 - o0) / l;
      for (let i = 0; i < n; i++) { const a = mix(u0, u1, i / n), b = mix(u0, u1, (i + 1) / n), o = out(a); face(g, at(a, o0, h0), at(b, o0, h0), at(b, o1, h1), at(a, o1, h1), [o[0] * no, nh, o[2] * no], ao[k] ?? 1, ao[k + 1] ?? 1, [a, h0 + o0, b, h0 + o0, b, h1 + o1, a, h1 + o1]); }
    }
  };
  const on = (o: number) => (u: number, h: number) => at(u, o, h);
  if (draw) { draw({ L, H, flip, fwd, back, at, out, band }); return; }
  if (how) return glazedWall(Y, { L, H, flip, fwd, back, at, out, band });
  if (Y.finish) { wornWall(Y, { L, H, flip, fwd, back, at, out, band }); return; }
  const n = Math.round(L / 6.2), bw = L / n, lo = 1.1, hi = H - 0.8;
  // Coved concrete foot in 3 m units.
  for (let i = 0; i < n * 2; i++) {
    const a = (i * bw) / 2;
    g.m(M.concrete, scaleHex(0xa8a6a0, R.r(0.9, 1.05)));
    band(a + 0.02, a + bw / 2 - 0.02, [[-0.2, -0.6], [-0.2, 0.25], [-0.1, 0.45], [-0.04, 0.8], [0.0, lo], [0.4, lo]], [0.5, 0.65, 0.8, 0.95, 1, 0.8]);
  }
  g.flat(0x2a2b2e, 0.9); band(0, L, [[0.42, -0.6], [0.42, H]], [], 8);
  const dark = v === 'garage';
  for (let i = 0; i < n; i++) {
    const a = i * bw, b = a + bw, c = a + bw / 2, N = inward(c), F = on(0.3);
    // Stanchion with flanges.
    paint(g, dark ? 0x3c4046 : 0x8e9296, 0.45);
    band(a, a + 0.45, [[-0.08, lo], [-0.08, hi]], [0.8, 1]);
    for (const [u, D] of [[a, back], [a + 0.45, fwd]] as const) face(g, at(u, -0.08, lo), at(u, 0.42, lo), at(u, 0.42, hi), at(u, -0.08, hi), D, 0.6, 0.8);
    const u0 = a + 0.45, u1 = b;
    // Rails between courses.
    paint(g, dark ? 0x50555c : 0x8a8c8e, 0.5); for (const y of [lo + 1.25, hi - 1.1]) band(u0, u1, [[0.3, y], [0.18, y], [0.18, y + 0.14], [0.3, y + 0.14]], [0.5, 0.9, 1, 1], 7);
    // Panel courses.
    const rows = 4, rh = (hi - lo) / rows;
    for (let r = 0; r < rows; r++) {
      const y0 = lo + r * rh + 0.02, y1 = y0 + rh - 0.04;
      if (dark) g.m(M.panel, scaleHex(0x8a8e94, R.r(0.9, 1.08))); else g.m(M['concrete-board'], scaleHex(0xa9a7a1, R.r(0.86, 1.06)));
      for (let q = 0; q < 3; q++) { const p = mix(u0, u1, q / 3), s = mix(u0, u1, (q + 1) / 3); face(g, F(p, y0), F(s, y0), F(s, y1), F(p, y1), N, r === 0 ? 0.7 : 0.95, r === rows - 1 ? 0.8 : 1, [p, y0, s, y0, s, y1, p, y1]); }
    }
    // Rubber marks low on the face.
    g.flat(dark ? 0x6a6e74 : 0x8a8884, 0.9);
    for (let q = 0; q < 3; q++) { const x = R.r(u0 + 0.2, u1 - 2.4), y = R.r(lo + 0.15, lo + 1.0), l = R.r(1.2, 2.2); face(g, at(x, 0.29, y), at(x + l, 0.29, y + 0.1), at(x + l, 0.29, y + 0.16), at(x + 0.3, 0.29, y + 0.14), N); }
    // Grime streaks under the coping and scuffed patches.
    const tone = dark ? 0x8a8e94 : 0xa9a7a1;
    for (let q = 0; q < 7; q++) {
      const x = R.r(u0 + 0.1, u1 - 0.5), sw = R.r(0.08, 0.4), l = R.r(0.5, 1.6);
      g.m(M.concrete, scaleHex(tone, R.r(0.72, 0.86)));
      face(g, at(x + sw * 0.3, 0.295, hi - l), at(x + sw * 0.6, 0.295, hi - l), at(x + sw, 0.295, hi), at(x, 0.295, hi), N);
    }
    g.m(M.concrete, scaleHex(tone, 0.7)); band(u0, u1, [[0.294, lo], [0.294, lo + R.r(0.15, 0.35)]], [0.6, 0.8], 7);
    // One framed board per bay: chevrons alternate with sponsors.
    const y0 = lo + 1.8, y1 = y0 + 1.5, p0 = u0 + 0.35, p1 = u1 - 0.35, chev = i % 2 === 0;
    g.flat(0x1e2024, 0.6);
    band(p0 - 0.06, p1 + 0.06, [[0.3, y0 - 0.08], [0.16, y0 - 0.08], [0.16, y1 + 0.08], [0.3, y1 + 0.08]], [], 7);
    for (const [u, D] of [[p0 - 0.06, back], [p1 + 0.06, fwd]] as const) face(g, at(u, 0.16, y0 - 0.08), at(u, 0.3, y0 - 0.08), at(u, 0.3, y1 + 0.08), at(u, 0.16, y1 + 0.08), D);
    if (chev) { const r = cell('chev', dark ? 1 : 0); print(g, on(0.15), p0, p1, y0, y1, N, r, false, 0.45); }
    else print(g, on(0.15), p0, p1, y0, y1, N, cell('board', (i >> 1) + (dark ? 0 : 2)), flip, 0.25);
    // Washer under the coping.
    g.flat(0x2c2f33); band(c - 0.7, c + 0.7, [[-0.3, hi - 0.14], [-0.3, hi], [0.3, hi]], [], 2);
    g.glow(COOL, 4); band(c - 0.6, c + 0.6, [[0.1, hi - 0.15], [-0.25, hi - 0.15]], [], 2);
    Y.lamp(at(c, -1.8, hi - 0.5), 22, 9);
  }
  // Coping girder carrying a guide light.
  paint(g, dark ? 0x34383e : 0x7c8086, 0.45);
  band(0, L, [[0.42, hi], [-0.15, hi], [-0.15, H + 0.15], [1.0, H + 0.15], [1.0, -0.6]], [0.6, 0.8, 1, 1, 0.6], 4);
  for (let u = 1; u < L - 2; u += 3.1) { g.glow(0x9a86e0, 1.6); band(u, u + 1.4, [[-0.16, hi + 0.4], [-0.16, hi + 0.52]], [], 2); }
  paint(g, 0x4a4e54, 0.5);
  for (const [u, D] of [[0, back], [L, fwd]] as const) face(g, at(u, -0.15, -0.6), at(u, 1.0, -0.6), at(u, 1.0, H + 0.15), at(u, -0.15, H + 0.15), D, 0.6, 1);
  g.glow(0x9a86e0, 2); for (let y = 1; y < H - 0.5; y += 1.2) { const s = (o: number, h: number) => add(at(0, o, h), back, 0.02); face(g, s(0.25, y), s(0.6, y), s(0.6, y + 0.8), s(0.25, y + 0.8), back); }
}

/** A low gallery on the wall head with crew, a marshal cabin and tyres. */
function gallery(Y: Yard, E: Edge, w: WallRide, v: Variant, bare: boolean, legs: Yard['g'] = Y.g) {
  const g = Y.g, R = Y.rng, L = w.s1 - w.s0, y = w.height + 0.15, mid = (w.s0 + w.s1) / 2, D = 3.4, h = L / 2 - 1;
  const f = E.facing(mid, w.side, 0.2, y); g.f = f;
  const turn = w.side > 0 ? -1 : 1;
  // An open wall carries a slimmer deck of its own when nothing but spectators stands up here.
  const deck = bare ? legs : g; legs.f = f;
  deck.m(S.planks, 0x6e6458).bx(-h, -0.3, -D, h, 0, -0.7, 0);
  floor(deck, -h, -D, h, -0.7, 0.01, 3);
  steel(legs, 0x7a7e82);
  for (let x = -h; x <= h; x += 6) { legs.rod([x, -0.3, -D + 0.2], [x, -y - 1, -D + 0.2], 0.1, 5); legs.rod([x, -4, -0.8], [x, -0.3, -D + 0.2], 0.07, 4); }
  steel(g, 0xa4a8ac); rail(g, [-h, 0, 0], [h, 0, 0], 1.1, 2.5); steel(deck, 0xa4a8ac); rail(deck, [-h, 0, -D], [h, 0, -D], 1.1, 3);
  for (let x = -h + 1; x < h - 1; x += bare ? R.r(0.8, 1.8) : R.r(1.0, 2.6)) {
    if (!bare && (Math.abs(x - turn * -6) < 4 || Math.abs(x - turn * 18) < 4)) continue;
    Y.person(x, 0, -R.r(0.5, 1.4), R.pick(['cheer', 'watch', 'clap', 'photo', 'lean']), R.r(-0.5, 0.5), v === 'garage' && R.p(0.4) ? 'staff' : 'spectator');
  }
  if (bare) { for (let x = -h + 6; x < h; x += 15) Y.lamp(f.p(x, 3.6, -1.5), 14, 10, WARM); return; }
  g.in(f.at(turn * -6, 0, -1.9, turn * 0.25), () => cabin(Y, 4, 2.2, 1, 0xc4c4be, v === 'garage' ? 0xc8602a : 0x2a4a78, 0.15));
  if (v === 'garage') {
    g.in(f.at(turn * 18, 0, -1.8, turn * 0.7), () => { g.flat(0x1e2024).bx(-1.6, 0, -0.2, 1.6, 2.6, 0.2, 8); board(g, cell('board', 1), -1.5, 1.6, 1.5, 2.4, 0.3, 0.3); board(g, cell('board', 3), -1.5, 0.6, 1.5, 1.4, 0.3, 0.3); });
    for (const x of [-28, 8, 28]) { tyres(Y, x, -2.6, 4, 0xc8a030); tyres(Y, x + 0.75, -2.5, 3, 0xb83a2a); }
  } else {
    for (let x = -h + 4; x < h; x += 9) feather(Y, x, -D + 0.3, Math.round(x), turn * 1.1, 4.4);
    g.in(f.at(turn * 18, 0, -1.9, turn * 0.25), () => cabin(Y, 4, 2.2, 2, 0xb8b8b2, 0x8a2c20, 0.15));
  }
  for (let x = -h + 6; x < h; x += 15) { steel(g).rod([x, 0, -D], [x, 4, -D], 0.05, 4); worklight(Y, x, 4, -D + 0.1, 0, 0.5, 0.15); Y.lamp(f.p(x, 3.6, -1.5), 14, 10, v === 'garage' ? COOL : WARM); }
}

function wallGroup(E: Edge, G: Ground, w: WallRide, v: Variant, hi: boolean, fix: Fix | null, how: Build | null = null, glazing: Cues | 'dev' | null = null): Group {
  const Y = yard(Math.round(w.s0), hi, v), opp = -w.side;
  Y.ambient = spill(E, w.s0 - 20, w.s1 + 100, opp, 2.2);
  // The opaque wall is laid out off stage so the compounds opposite keep their random sequence.
  // With an open wall the opaque one is laid out apart, so the walkway, its crowd and the compounds keep their places and light.
  const old = how || glazing ? yard(Math.round(w.s0), hi, v) : Y;
  rideWall(old, E, w, v);
  if (glazing) { Y.rng = old.rng; Y.lamps.push(...old.lamps); old.ambient = Y.ambient; gallery(Y, E, w, v, bareWall(fix, w.id), old.g); }
  else { gallery(old, E, w, v, bareWall(fix, w.id)); Y.rng = old.rng; }
  const panes = how ? rideWall(Y, E, w, v, how) : undefined;
  const at = fitter(Y, E, G, eyesAlong(E, w.s0 - 50, w.s1 + 40), [MERLION], 0, 0, fix);
  // Compounds opposite the wall, behind whoever already stands there.
  const put = (s: number, side: number, len: number, lift: number, k: number, ...list: Recipe[]) => {
    const e = Math.max(5, (G.taken?.(s - len / 2, s + len / 2, side) ?? 0) + 1);
    if (e <= 16) at(s, side, len, lift, k, e, ...list);
  };
  const s0 = w.s0, s1 = w.s1;
  const A: Recipe[] = v !== 'garage' ? [tents, kiosks] : [teamTents, hauler], B: Recipe[] = v !== 'garage' ? [kiosks, tents] : [hauler, kiosks];
  put(s0 + 22, opp, 18, 1.5, 0, ...A);
  put(s0 + 44, opp, 20, 1.5, 2, ...B);
  put(s0 + 66, opp, 18, 1.5, 3, ...A);
  put(s1 + 16, opp, 18, 1.0, 4, ...B);
  put(s1 + 38, opp, 18, 1.0, 1, ...A);
  if (!how) { put(s1 + 16, w.side, 14, 0.6, 0, post); put(s1 + 30, w.side, 6, 0.4, 1, tower); }
  const group: Group = { id: w.id, Y, s0: w.s0 - 10, s1: w.s1 + 60, exact: bareWall(fix, w.id), panes };
  if (glazing) {
    old.lamps = Y.lamps;
    const built = cuesFor(glazing).map((c): [Cues, Body] => {
      const B: Body = { Y: yard(Math.round(w.s0), hi, v) };
      B.Y.ambient = Y.ambient;
      rideWall(B.Y, E, w, v, null, (W) => { B.panes = bayWall(B.Y, W, group.exact, c); });
      return [c, B];
    });
    const [cues, open] = built[0]!;
    group.bodies = { solid: { Y: old }, open, cues, others: built.slice(1) };
  }
  return group;
}

// ------------------------------------------------------------ open stretches

/** Centreline samples of every path, to keep compounds off other legs of the lap. */
function clearance(t: Track) {
  const C = 20, grid = new Map<number, [number, number, number][]>(), key = (i: number, j: number) => (i + 512) * 1024 + j + 512;
  t.data.paths.forEach((p, pi) => {
    for (let s = 0; s < p.length; s += 3) {
      const q = t.sampleAt(pi, s), k = key(Math.floor(q.pos.x / C), Math.floor(q.pos.z / C));
      let l = grid.get(k); if (!l) grid.set(k, (l = []));
      l.push([q.pos.x, q.pos.z, q.halfWidth + Math.max(q.shoulderL, q.shoulderR)]);
    }
  });
  return (x: number, z: number, r: number) => {
    const i = Math.floor(x / C), j = Math.floor(z / C);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of grid.get(key(i + a, j + b)) ?? []) if (Math.hypot(q[0] - x, q[1] - z) < q[2] + r) return false;
    return true;
  };
}

type Slot = [s: number, side: number, w: number, e: number, lift: number, kind: number];
/** The dim kit stand outside the carousel gives way to one that follows the bend. */
const BOWL = { s0: 2188, s1: 2290, side: -1, e: 6, at: 2229 };
interface Stretch { bowl?: boolean; id: string; s0: number; s1: number; truss: number; marks: Mark[]; slots: Slot[]; swing: number }

const L_ = 1, R_ = -1;
const STRETCHES: Stretch[] = [
  { id: 'plaza-in', s0: 1995, s1: 2190, truss: 1, swing: 0.15, marks: [SANDS_LOW, FLYER], slots: [
    [2014, L_, 18, 5, 0.8, 0], [2036, L_, 16, 5, 1.0, 2], [2080, L_, 16, 5, 1.2, 6], [2084, R_, 16, 5, 1.0, 1],
    [2104, R_, 16, 5, 1.2, 0], [2126, R_, 16, 5, 1.2, 2], [2146, R_, 16, 5, 1.2, 6], [2164, R_, 14, 4.5, 1.6, 7], [2179, R_, 12, 5, 1.6, 0],
    [2116, L_, 20, 17, 3.0, 0], [2150, L_, 12, 8, 1.0, 3], [2046, R_, 24, 15, 3.0, 0],
  ] },
  { id: 'carousel', bowl: true, s0: 2180, s1: 2345, truss: 1, swing: 0.1, marks: [SANDS_LOW, FLYER], slots: [
    [2314, R_, 18, 5, 1.2, 1], [2334, R_, 16, 5, 1.2, 6],
  ] },
  { id: 'plaza-out', s0: 2350, s1: 2540, truss: 1, swing: 0.15, marks: [SANDS_LOW, FLYER], slots: [
    [2362, L_, 16, 8, 1.2, 0], [2382, L_, 18, 8, 1.2, 6], [2398, L_, 14, 8, 1.2, 2], // The skyline stands behind this side, so keep it low.
    [2432, L_, 16, 8, 0.8, 4], [2448, L_, 16, 8, 0.8, 8], [2462, L_, 14, 8, 0.8, 4], [2494, L_, 16, 8, 0.8, 8], [2512, L_, 14, 8, 0.8, 3],
    [2402, R_, 18, 5, 0.8, 1], [2424, R_, 16, 5, 0.8, 0], [2450, R_, 16, 5, 0.8, 3], [2480, R_, 16, 5, 0.8, 1], [2512, R_, 18, 5, 0.8, 2],
  ] },
  { id: 'bayfront', s0: 3260, s1: 3410, truss: -1, swing: 0.2, marks: [FLYER_HIGH, SANDS_LOW], slots: [
    [3284, R_, 18, 6, 0.3, 4], [3308, R_, 18, 6, 0.3, 5], [3332, R_, 18, 6, 0.3, 4], [3356, R_, 18, 6, 0.3, 5], [3380, R_, 18, 6, 0.3, 4], [3404, R_, 18, 6, 0.3, 5],
  ] },
  { id: 'home', s0: 4395, s1: 4550, truss: 1, swing: 0.2, marks: [FLYER], slots: [
    [4412, R_, 18, 5, 0.4, 1], [4434, R_, 18, 5, 0.4, 0], [4456, R_, 18, 5, 0.4, 1], [4478, R_, 18, 5, 0.4, 0], [4500, R_, 18, 5, 0.4, 2], [4522, R_, 18, 5, 0.4, 1],
  ] },
];

const MIX: Record<'club' | 'paddock', Recipe[][]> = {
  club: [[club(2), club(1), kiosks], [pits(true), kiosks], [stand(8), stand(5)], [market, kiosks], [stand(5), kiosks], [kiosks], [grand, club(2), club(1)], [suites(2), suites(1)], [club(1), kiosks]],
  paddock: [[pits(true), teamTents], [hauler, teamTents], [club(2), teamTents], [teamTents, kiosks], [hauler, kiosks], [suites(1), kiosks], [club(2), pits(true), teamTents], [pits(false), hauler, teamTents], [suites(1), kiosks]],
};

function stretch(t: Track, G: Ground, v: 'club' | 'paddock', hi: boolean, st: Stretch, off: (x: number, z: number, r: number) => boolean, fix: Fix | null): Group {
  const E = new Edge(t); E.level = true;
  const Y = yard(st.s0, hi, v); Y.density = 0.55;
  Y.ambient = spill(E, st.s0, st.s1, st.truss, 2.6);
  const eyes = eyesAlong(E, st.s0 - 120, st.s1, 15);
  const clear: NonNullable<Group['clear']> = [], used: [number, number, number][] = [];
  if (st.bowl) {
    const n = 10, g = Y.g; Y.density = 0.7;
    for (let i = 0; i < n; i++) {
      const a = mix(BOWL.s0, BOWL.s1, i / n), b = mix(BOWL.s0, BOWL.s1, (i + 1) / n), m = (a + b) / 2;
      const p = E.out(a, BOWL.side, BOWL.e), q = E.out(b, BOWL.side, BOWL.e), w = Math.hypot(q[0] - p[0], q[2] - p[2]);
      g.f = E.facing(m, BOWL.side, BOWL.e, 8.9 + 0.6 - E.p(m, 0)[1]);
      const c = g.f.p(0, 0, -4), drop = Math.max(1, c[1] - (G.level ? G.level(c[0], c[2], c[1]) : G.below(c[0], c[2])) + 0.5);
      // On the right of the road local +x points upstream.
      Y.reserve(-w / 2 - 1, -14, w / 2 + 1, 0.8);
      bowl(Y, w, i, drop, v === 'club', i === 0 ? 1 : i === n - 1 ? -1 : 0);
      clear.push({ y: g.f.o[1], ring: [[-1, 2], [1, 2], [1, -15], [-1, -15]].map(([x, z]): [number, number] => { const r = g.f.p((x! * (w + 4)) / 2, 0, z!); return [r[0], r[2]]; }) });
    }
    Y.density = 0.55;
  }
  st.slots.forEach(([s0, side, w, e0, lift, kind], i) => {
    const k = (i + st.s0) % 6;
    const f0 = fate(fix, s0, side);
    if (f0 === 'drop') return;
    // Stands that `marinaopen` lowers give way only where a compound stood, so the others keep their places.
    if (f0 === 'lower' && !opened(fix, s0, side)) {
      for (const de of [0, 2, 4]) {
        const e = Math.max(e0 + de, (G.taken?.(s0 - w / 2, s0 + w / 2, side, true) ?? 0) + 1);
        const ok = [-0.5, 0, 0.5].every((a) => [0, 3.2].every((d) => { const p = E.out(s0 + a * w, side, e + d); return off(p[0], p[2], 3) && G.free(p[0], p[2]) && (G.open?.(p[0], p[1], p[2], 1) ?? true); }));
        if (!ok) continue;
        lower(Y, E, G, s0, side, w + 2, e, k, 0.45 + Math.max(0, E.bank(s0, side)));
        clear.push({ y: E.out(s0, side, e)[1], ring: [[-1, -1], [1, -1], [1, 4.5], [-1, 4.5]].map(([a, d]): [number, number] => { const p = E.out(s0 + a! * (w / 2 + 2), side, e + d!); return [p[0], p[2]]; }) });
        return;
      }
      return;
    }
    for (const r of MIX[v][kind]!) {
      if (r === hauler && w < 16) continue;
      for (const [ds, de] of [[0, 0], [4, 0], [-4, 0], [0, 3], [8, 2], [-8, 2]] as const) {
        const s = s0 + ds, e = Math.max(e0 + de, e0 > 12 ? 0 : (G.taken?.(s - w / 2, s + w / 2, side, true) ?? 0) + 1);
        if (e > e0 + 8) continue;
        const up = Math.max(0, E.bank(s, side)), f = deckFrame(E, s, side, e, w, lift + up, st.swing);
        let ok = true, top = Infinity;
        for (let a = 0; a <= 4 && ok; a++) for (let b = 0; b <= 2 && ok; b++) {
          const p = f.p(mix(-w / 2, w / 2, a / 4), 0, (-r.d * b) / 2);
          ok = off(p[0], p[2], 3) && G.free(p[0], p[2]) && (G.open?.(p[0], p[1], p[2], 1) ?? true) && !used.some((u) => Math.hypot(u[0] - p[0], u[1] - p[2]) < u[2]);
          if (ok && (a + b) % 2 === 0) top = Math.min(top, ceiling(eyes, st.marks, p[0], p[2]) - (f.o[1] - lift));
        }
        if (!ok) continue;
        const y = Math.min(lift, top - r.h);
        if (y < Math.max(-0.5, lift - 1.5)) continue;
        if (f0 === 'lower') {
          if ([-w / 2, 0, w / 2].some((x) => [0, -r.d].some((z) => { const p = f.p(x, 0, z); return !G.free(p[0], p[2]); }))) continue;
          for (let a = -w / 2 + r.d / 2; a <= w / 2 - r.d / 2 + 0.1; a += r.d / 2) { const p = f.p(a, 0, -r.d / 2); used.push([p[0], p[2], r.d / 2]); }
          // Close behind the barrier and between the trunks, so the tree row stays.
          const near = Math.min(e, Math.max(e0, (G.taken?.(s - w / 2, s + w / 2, side, true) ?? 0) + 1));
          for (const [a, b] of runs(s - w / 2 - 1, s + w / 2 + 1, side).at) {
            if (!lower(Y, E, G, (a + b) / 2, side, b - a, near, k, 0.8 + up)) continue;
            clear.push({ tight: true, y: E.out(s, side, near)[1], ring: [[a, -0.3], [b, -0.3], [b, 3.4], [a, 3.4]].map(([q, d]): [number, number] => { const p = E.out(q!, side, near + d!); return [p[0], p[2]]; }) });
          }
          return;
        }
        const P = plot(Y, E, G, s, side, e, w, r.d, y + up, k, st.swing);
        if (!P) continue;
        r.build(P); Y.lamp(P.f.p(0, r.h + 1, 4), 30, 16);
        for (let a = -w / 2 + r.d / 2; a <= w / 2 - r.d / 2 + 0.1; a += r.d / 2) { const p = P.f.p(a, 0, -r.d / 2); used.push([p[0], p[2], r.d / 2]); }
        clear.push({ y: P.f.o[1], ring: [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]): [number, number] => { const p = P.f.p((a! * (w + 3)) / 2, 0, b! > 0 ? 2 : -r.d - 1.5); return [p[0], p[2]]; }) });
        return;
      }
    }
  });
  return { id: st.id, Y, s0: st.s0, s1: st.s1, clear, replaces: st.bowl ? BOWL.at : undefined };
}

/** The wall ride that `fullerton-wall` rebuilds, in one of its builds. */
export function openWall(t: Track, pick: Variant, hi: boolean, G: Ground, fix: Fix | null, how: Build): Group | null {
  const w = t.data.wallRides.find((q) => q.id === WALL && q.path === 0 && q.points.length > 1);
  return w ? wallGroup(new Edge(t), G, w, pick === 'gallery' || pick === 'lounge' ? 'club' : pick, hi, fix, how) : null;
}

export function layout(t: Track, pick: Variant, hi: boolean, G: Ground = OPEN, fix: Fix | null = null, how: Build | null = null, glazing: Cues | 'dev' | null = null): Group[] {
  const v = pick === 'gallery' || pick === 'lounge' ? 'club' : pick;
  const E = new Edge(t), out = [causeway(E, G, v, hi, fix)];
  for (const w of t.data.wallRides) if (w.path === 0 && w.points.length > 1) out.push(wallGroup(E, G, w, v, hi, fix, w.id === WALL ? how : null, w.id === BAY_WALL ? glazing : null));
  if (v === 'club' || v === 'paddock') {
    const off = clearance(t);
    for (const st of STRETCHES) { const g = stretch(t, G, v, hi, st, off, fix); if (g.Y.g.b.n) out.push(g); }
  }
  return out;
}

