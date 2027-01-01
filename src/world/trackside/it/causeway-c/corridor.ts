// Event structures fitted into the narrow corridors of Fullerton Road and Bayfront Avenue.
import type { Track } from '../../../../sim/track';
import { fate, opened, type Fix } from '../causewayfix/plan';
import { runs } from '../marinaopen/plan';
import { Xf, Yard, clamp, mix, norm, type V } from './pen';
import { FLYER, ceiling, type Eye, type Mark } from './sight';
import { RISE, TREAD, banners, deck, grand, hut, lounge, loungeHeight, stand, standDepth, standHeight, type Strip } from './stands';

export type Style = 'gallery' | 'lounge';

/** What the surroundings say about a point beside the road. */
export interface Surround {
  /** True where a building, landmark or street furniture occupies the column between y0 and y1. */
  solid(x: number, z: number, y0: number, y1: number): boolean;
  /** Ground or water level near y. */
  level(x: number, z: number, y: number): number;
}
export interface Zone { ring: [number, number][]; minY: number; maxY: number; /** Trees just outside stay. */ tight?: boolean }
export interface Corridor { id: string; Y: Yard; s0: number; s1: number; zones: Zone[]; placed: string[] }

const OPEN: Surround = { solid: () => false, level: (_x, _z, y) => y };

class Line {
  private c = new Map<number, number[]>();
  constructor(readonly t: Track) {}
  private at(i: number) {
    let c = this.c.get(i);
    if (!c) {
      const a = this.t.pointAt(0, i, 0), b = this.t.pointAt(0, i, 1), l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      c = [a.x, a.y, a.z, (b.x - a.x) / l, (b.z - a.z) / l, this.t.sampleAt(0, i).halfWidth]; this.c.set(i, c);
    }
    return c;
  }
  v(s: number, k: number) { const i = Math.floor(s), f = s - i; return mix(this.at(i)[k]!, this.at(i + 1)[k]!, f); }
  p(s: number, d: number, h = 0): V { return [this.v(s, 0) + this.v(s, 3) * d, this.v(s, 1) + h, this.v(s, 2) + this.v(s, 4) * d]; }
  out(s: number, side: number, e: number, h = 0) { return this.p(s, side * (this.v(s, 5) + e), h); }
}

/** Spill from floodlights over the road. */
function spill(E: Line, s0: number, s1: number, side: number, k: number) {
  const C: number[][] = [];
  for (let s = s0 - 30; s <= s1 + 30; s += 5) C.push([E.v(s, 0), E.v(s, 1), E.v(s, 2), E.v(s, 3), E.v(s, 4), E.v(s, 5)]);
  const memo = new Map<number, number[]>();
  return (p: V, n: V) => {
    const key = (Math.floor(p[0] / 4) + 2000) * 4096 + Math.floor(p[2] / 4) + 2000;
    let c = memo.get(key);
    if (!c) { let best = 1e12; c = C[0]!; for (const q of C) { const d = (q[0]! - p[0]) ** 2 + (q[2]! - p[2]) ** 2; if (d < best) { best = d; c = q; } } memo.set(key, c); }
    const d = (p[0] - c[0]!) * c[3]! + (p[2] - c[2]!) * c[4]!, h = p[1] - c[1]!, hw = c[5]!;
    // Light comes off the road from both sides' worth of floods, weighted to the truss side.
    const td = side * (hw - 3) * 0.6 - d, th = 10 - h, tl = Math.hypot(td, th) || 1, nd = n[0] * c[3]! + n[2] * c[4]!;
    const lam = Math.max(0, (nd * td + n[1] * th) / tl), beyond = Math.max(0, Math.abs(d) - hw);
    return k * (0.14 + (0.4 + 1.1 * lam) / (1 + (beyond / 13) ** 2));
  };
}

type Kind = 'stand' | 'roofed' | 'grand' | 'lounge' | 'tower' | 'bar' | 'deck' | 'shade' | 'flags' | 'low';
/** [s0, s1, side, metres outside the edge, deepest allowed, lift, tallest allowed, kind in gallery, kind in lounge] */
type Site = [number, number, number, number, number, number, number, Kind, Kind];
/** A marshal hut: [s, side, metres outside the edge, height of its floor]. */
type Prop = [s: number, side: number, e: number, h: number];
interface Span { id: string; s0: number; s1: number; truss: number; marks: Mark[]; sites: Site[]; props: Prop[] }

const L = 1, R = -1;
/** The upper half of the Flyer, whose foot already hides behind the avenue's own structures. */
const WHEEL: Mark = { x: FLYER.x, z: FLYER.z, r: 75, y0: 70, y1: 165 };
const SPANS: Span[] = [
  { id: 'fullerton', s0: 1030, s1: 1330, truss: L, marks: [],
    sites: [
      [1038, 1062, L, 4.0, 9, 1.4, 9, 'stand', 'lounge'],
      [1064, 1100, L, 3.6, 5, 1.4, 8, 'stand', 'shade'],
      [1140, 1192, L, 3.4, 3, 1.2, 7, 'flags', 'flags'],
      [1204, 1240, L, 4.6, 13, 1.5, 11, 'grand', 'tower'],
      // Kept low in front of the hotel at the end of the road.
      [1246, 1268, R, 5.2, 10, 1.8, 9, 'stand', 'roofed'],
      [1270, 1290, R, 5.2, 7, 1.4, 5, 'stand', 'stand'],
      [1296, 1326, R, 5.4, 8, 1.2, 5.5, 'stand', 'deck'],
    ],
    props: [[1243, L, 7, 2.2]] },
  { id: 'skydeck', s0: 2520, s1: 2790, truss: L, marks: [],
    sites: [
      [2524, 2558, R, 5, 13, 1.6, 11, 'grand', 'tower'],
      // Behind the planted verge, the shelter and the hoarding that line the raised deck.
      [2600, 2640, L, 9.6, 12, 1.8, 12, 'grand', 'tower'],
      [2646, 2678, L, 4, 12, 1.4, 11, 'grand', 'grand'],
      [2700, 2732, L, 4.2, 10, 1.4, 10, 'stand', 'lounge'],
      [2736, 2762, L, 4.2, 8, 1.4, 9, 'stand', 'grand'],
      [2748, 2778, R, 4.6, 9, 1.4, 9, 'stand', 'bar'],
    ],
    props: [] },
  { id: 'canyon', s0: 2790, s1: 3270, truss: L, marks: [WHEEL],
    sites: [
      [2840, 2870, R, 4.4, 6, 1.6, 8, 'stand', 'shade'],
      [2872, 2896, R, 4.6, 8, 1.6, 9, 'stand', 'lounge'],
      // Low, so the Flyer stays in view over it.
      [2934, 2970, L, 4.2, 7, 1.0, 4.2, 'deck', 'deck'],
      [3014, 3056, L, 4.4, 9, 1.6, 9, 'stand', 'lounge'],
      [3100, 3146, R, 4.6, 8, 1.6, 8, 'stand', 'lounge'],
      [3150, 3182, R, 4.6, 7, 1.4, 6.5, 'stand', 'shade'],
      [3190, 3226, R, 4.5, 7, 1.2, 5.5, 'stand', 'deck'],
      [3230, 3266, R, 4.5, 7, 1.0, 5, 'stand', 'deck'],
    ],
    props: [[3062, L, 4.4, 2.2]] },
];

function eyes(E: Line, s0: number, s1: number): Eye[] {
  const out: Eye[] = [];
  for (let s = s0; s <= s1; s += 15) { const p = E.p(s, 0, 2.6), q = E.p(s + 10, 0, 2.6); out.push({ p, f: norm([q[0] - p[0], 0, q[2] - p[2]]) }); }
  return out;
}

/** A strip whose u runs in metres along its front edge. */
function strip(E: Line, S: Surround, s0: number, s1: number, side: number, e: number): Strip & { s(u: number): number } {
  const n = Math.max(2, Math.ceil((s1 - s0) / 2)), acc = [0];
  let prev = E.out(s0, side, e);
  for (let i = 1; i <= n; i++) { const q = E.out(mix(s0, s1, i / n), side, e); acc.push(acc[i - 1]! + Math.hypot(q[0] - prev[0], q[2] - prev[2])); prev = q; }
  const len = acc[n]!;
  const s = (u: number) => {
    if (u <= 0) return s0 + u; if (u >= len) return s1 + (u - len);
    let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (acc[m]! <= u) lo = m; else hi = m; }
    return mix(s0, s1, (lo + (u - acc[lo]!) / (acc[hi]! - acc[lo]! || 1)) / n);
  };
  const at = (u: number, d: number, h: number) => E.out(s(u), side, e + d, h);
  const memo = new Map<number, number>();
  const foot = (u: number, d: number) => {
    const k = Math.round(u / 3) * 64 + Math.round(d / 2);
    let f = memo.get(k);
    if (f === undefined) { const p = at(u, d, 0); f = clamp(S.level(p[0], p[2], p[1]) - p[1], -9, 1); memo.set(k, f); }
    return f;
  };
  return { L: len, at, foot, dir: side > 0 ? 1 : -1, s };
}

function corridor(E: Line, S: Surround, sp: Span, v: Style, hi: boolean, fix: Fix | null): Corridor {
  const Y = new Yard(sp.s0, hi); Y.finish = 'worn'; Y.density = v === 'gallery' ? 0.4 : 0.7;
  Y.ambient = spill(E, sp.s0, sp.s1, sp.truss, 2.6);
  const zones: Zone[] = [], placed: string[] = [], eye = sp.marks.length ? eyes(E, 3060, sp.s1) : [];
  const blocked = (s: number, side: number, e: number) => { const p = E.out(s, side, e); return S.solid(p[0], p[2], p[1] + 0.5, p[1] + 7); };
  /** Free depth behind e at s. */
  const room = (s: number, side: number, e: number, max: number) => { for (let d = 0; d <= max; d += 1) if (blocked(s, side, e + d)) return d - 0.5; return max; };
  const roof = (s: number, side: number, e: number) => { if (!eye.length || s < 3140) return Infinity; const p = E.out(s, side, e); return ceiling(eye, sp.marks, p[0], p[2]) - p[1]; };
  const zone = (s0: number, s1: number, side: number, e0: number, e1: number) => {
    for (let a = s0; a < s1 - 0.5; a += 12) {
      const b = Math.min(s1, a + 12), ring = [E.out(a, side, e0), E.out(b, side, e0), E.out(b, side, e1), E.out(a, side, e1)].map((p): [number, number] => [p[0], p[2]]);
      const y = E.v(a, 1); zones.push({ ring, minY: y - 8, maxY: y + 12 });
    }
  };

  const fit = (a0: number, a1: number, side: number, e: number, max: number, lift0: number, cap: number, kind0: Kind, k: number, tight = false) => {
    let kind = kind0;
    // Longest run with enough room.
    let best: [number, number] = [0, 0], start = -1;
    const free: number[] = [];
    for (let s = a0; s <= a1 + 2; s += 2) {
      const r = s <= a1 ? room(s, side, e, max) : 0; free.push(r);
      if (r >= 2.4) { if (start < 0) start = s; }
      else if (start >= 0) { if (s - 2 - start > best[1] - best[0]) best = [start, s - 2]; start = -1; }
    }
    const [a, b] = best;
    if (b - a < (tight ? 6 : 8)) return;
    let D = max, top = cap;
    for (let s = a; s <= b; s += 2) { D = Math.min(D, free[Math.round((s - a0) / 2)]!); if ((s - a) % 8 === 0) top = Math.min(top, roof(s, side, e + 2)); }
    // On the inside of a bend the back rows would bunch up, so keep the strip shallow there.
    const span = (s: number, d: number) => { const p = E.out(s, side, e + d), q = E.out(s + 4, side, e + d); return Math.hypot(q[0] - p[0], q[2] - p[2]); };
    for (let s = a; s <= b - 4; s += 4) { const f = span(s, 0), k10 = 1 - span(s, 10) / (f || 1); if (k10 > 0.05) D = Math.min(D, Math.max(3.5, 4.5 / k10)); }
    let lift = lift0;
    const first = Y.seating.length;
    const mark = () => { for (let i = first; i < Y.seating.length; i++) Object.assign(Y.seating[i]!, { s0: a, s1: b, side }); };
    const st = strip(E, S, a, b, side, e);
    let used = D;
    const rowsIn = (d: number) => Math.floor((d - 0.9) / TREAD);
    if (kind === 'grand') {
      const rows = Math.min(6, rowsIn(D - 4.6));
      if (rows >= 3 && top >= loungeHeight(lift + (rows - 1) * RISE + 1.3) - 1.2) {
        used = Math.min(D, standDepth(rows) + 5.3); grand(Y, st, rows, used, lift, k); mark();
        zone(a - 0.5, b + 0.5, side, e - 0.3, e + used + 0.8); placed.push(`grand@${a}-${b}${side > 0 ? 'L' : 'R'}/${used.toFixed(1)}`); return;
      }
      kind = v === 'gallery' ? 'stand' : 'lounge';
    }
    if (kind === 'tower' && top < loungeHeight(lift + 0.6, 2) - 0.5) kind = 'lounge';
    if ((kind === 'lounge' || kind === 'bar' || kind === 'tower') && (D < 3.8 || top < loungeHeight(0.8) - 0.5)) kind = D >= standDepth(3) ? 'stand' : 'shade';
    if ((kind === 'stand' || kind === 'roofed') && D < standDepth(3)) kind = v === 'gallery' ? 'deck' : 'shade';
    if (kind === 'stand' || kind === 'roofed') {
      let rows = clamp(rowsIn(D), 3, 11), covered = kind === 'roofed' && top > standHeight(rows, lift, true);
      while (rows > 3 && standHeight(rows, lift) > top) rows--;
      if (standHeight(rows, lift) > top) lift = Math.max(0.5, top - standHeight(rows, 0));
      covered &&= rows >= 4;
      stand(Y, st, { rows, lift, k, roof: covered, flags: !covered && top > standHeight(rows, lift) + 3 }); used = standDepth(rows);
    } else if (kind === 'lounge' || kind === 'bar' || kind === 'tower') {
      const fl = kind === 'tower' ? 2 : 1;
      used = Math.min(D, 5.5); lounge(Y, st, { d: used, lift: Math.max(0.8, Math.min(lift + 0.8, top - loungeHeight(0, fl))), k, open: kind === 'bar', floors: fl });
    } else if (kind === 'low') {
      used = Math.min(D, 3.2);
      deck(Y, st, { d: used, lift: tight ? lift0 : 0.5, k, seated: true, open: true });
    } else {
      used = Math.min(D, 3.8);
      if (kind === 'shade' && top < lift + 3.0) kind = 'deck';
      if (top < lift + 1.6) lift = Math.max(0.5, top - 1.6);
      deck(Y, st, { d: used, lift: kind === 'shade' ? lift + 0.4 : lift, k, roof: kind === 'shade', seated: v === 'gallery' });
    }
    mark();
    if (tight) { const z = zones.length; zone(a, b, side, e - 0.3, e + used + 0.2); for (const q of zones.slice(z)) q.tight = true; }
    else zone(a - 1, b + 1, side, e - 0.6, e + used + 0.8);
    placed.push(`${kind}@${a}-${b}${side > 0 ? 'L' : 'R'}/${used.toFixed(1)}`);
  };

  sp.sites.forEach(([a0, a1, side, e, max, lift, cap, ka, kb], i) => {
    const f = fate(fix, (a0 + a1) / 2, side);
    if (f === 'drop') return;
    const kind: Kind = f === 'lower' ? 'low' : v === 'gallery' ? ka : kb, k = (i + Math.round(sp.s0 / 10)) % 6;
    if (kind === 'flags') {
      let a = a0; while (a < a1 && blocked(a, side, e + 0.8)) a += 2;
      let b = a; while (b < a1 && !blocked(b + 2, side, e + 0.8)) b += 2;
      if (b - a < 10) return;
      banners(Y, strip(E, S, a, b, side, e), k); placed.push(`flags@${a}`); return;
    }
    if (opened(fix, (a0 + a1) / 2, side)) { const r = runs(a0, a1, side); for (const [a, b] of r.at) fit(a, b, side, e, max, r.lift, cap, kind, k, true); return; }
    // Where the room changes along the site, build it in two halves.
    let lo = max, hiD = 0;
    for (let s = a0; s <= a1; s += 4) { const r = room(s, side, e, max); lo = Math.min(lo, r); hiD = Math.max(hiD, r); }
    if (a1 - a0 >= 26 && hiD - lo > 3) { const m = (a0 + a1) / 2; fit(a0, Math.floor(m - 1), side, e, max, lift, cap, kind, k); fit(Math.ceil(m + 1), a1, side, e, max, lift, cap, kind, k); }
    else fit(a0, a1, side, e, max, lift, cap, kind, k);
  });

  sp.props.forEach(([s0, side, e0, h], i) => {
    const r = 1.8;
    for (const ds of [0, 3, -3, 6, -6]) {
      const s = s0 + ds, e = e0 + r;
      if (room(s - r, side, e0, 2 * r) < 2 * r - 0.6 || room(s + r, side, e0, 2 * r) < 2 * r - 0.6) continue;
      if (roof(s, side, e) < h + 2) continue;
      const p = E.out(s, side, e), c = E.p(s - 25, 0);
      const drop = clamp(p[1] - S.level(p[0], p[2], p[1]), 0, 8);
      Y.g.f = Xf.facing(p, c[0] - p[0], c[2] - p[2]);
      hut(Y, h, (i + s0) % 6, drop);
      Y.g.f = new Xf();
      zone(s - r, s + r, side, e0, e0 + 2 * r);
      placed.push(`hut@${s}`);
      return;
    }
  });
  return { id: sp.id, Y, s0: sp.s0, s1: sp.s1, zones, placed };
}

export function corridors(t: Track, v: Style, hi: boolean, S: Surround = OPEN, fix: Fix | null = null): Corridor[] {
  const E = new Line(t);
  return SPANS.map((sp) => corridor(E, S, sp, v, hi, fix)).filter((c) => c.Y.g.b.n > 0);
}
