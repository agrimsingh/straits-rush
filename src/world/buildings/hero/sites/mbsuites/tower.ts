import { Rng, hashStr } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { LOCAL, at, frameOn } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { FIT } from './fit';
import { FIN, GLASS, H, LEDGE, M, REFL, beam, coated, face, lounger, railing, rowH, rowY, shrub, side, w, wall, xz } from './kit';
import type { K } from './kit';

const F = H.floor, BAR = '#4a5a66', SLAB = 0.16, RAIL = FIT.rail;
const back = (k: K) => (k.lod === 1 ? -0.2 : 0);
const Y = (k: K, r: number) => k.g + rowY(r);
const isSky = (r: number) => r === H.sky1 || r === H.sky2;
const isSlotRow = (r: number) => isSky(r) || isSky(r - 1);
const g2 = (v: number) => +Math.max(0.1, Math.min(1.95, v)).toFixed(2);

const KELVIN = [3600, 4000, 4200, 4500, 5000];
const INNER: Hex = '#26323a';
/** One room of an apartment. */
export function flat(key: string, row: number, unit: number, reflect = 0.18, gain = 1, tint: Hex = INNER): HeroWindow {
  const fl = new Rng(hashStr(`${key}:${row}`)), r = new Rng(hashStr(`${key}:${row}:${unit}`));
  const busy = fl.chance(0.25), on = r.chance((busy ? 0.5 : 0.2) * gain);
  return { room: r.chance(0.6) ? 'home' : 'hotel', tint, lit: on ? +r.range(0.25, 0.5).toFixed(2) : 0, kelvin: busy ? fl.pick(KELVIN) : r.pick(KELVIN), blind: r.pick([0, 0, 0, 0, 0, 0.2, 0.4]), depth: 5, seed: r.int(1, 99999), reflect, mullion: false };
}
const WALL = FIT.wall;
const WALL_GRADE = { gain: FIT.wallGain, chroma: FIT.wallChroma, steady: FIT.wallSteady };
const skin = (seed: number, tint: Hex = WALL, bars?: [number, number]): HeroWindow => ({
  ...coated(seed, tint === GLASS ? FIT.railTint : tint, REFL),
  grade: tint === GLASS ? { gain: FIT.railMid, chroma: FIT.railChroma } : WALL_GRADE, mullion: false, ...(bars ? { bars, frameColor: BAR } : {}),
});

// ---------- plan, in (s south, e east) from the tower's north-west corner ----------
type SE = [number, number];
const P = (q: SE) => w(q[0], q[1]);
const fr = (p: SE, q: SE) => frameOn(P(p), P(q));

/** Four apartments per floor from south to north, 16, 11.6, 8.2 and 11 m long. GA..GC are their glazing lines. */
const SS = 46, E0 = 0.8, AB = 30, BC = 18.4, CUT = 10.2;
const GA = 20.6, GB = GA - 1.3, GC = GA - 1.7;
/** The fixed south-east chamfer and the notch between it and the south wall. */
const CS = AB + 9.9, CE = GA + 1.8, NE_ = GA - 5.4, E1 = NE_ - 1.6, NOTCH = 2.6;
const R0: SE = [AB + 14.6, NE_], R1: SE = [AB + 15.05, GA - 3.1];
/** Fixed north-east chamfer. */
const N1: SE = [CUT - 8.6, GC], N0: SE = [CUT - 8.2, GC - 2.8];
/** North curtain wall and the west face. */
const NS = -0.8, NW0 = 3.4, NW1 = N0[1] - 0.2, MAS = 1.4, G1 = 37.2, L0 = 11.4, L1 = 30.2;

const DP = FIT.deep;
const CORE_A: SE[] = [[AB + 14.1, NE_], [AB + 14.1, GA - 3.2], [CS, GA - 3.2], [CS, GA - DP], [AB, GA - DP]];
const CORE_B: SE[] = [[AB, GB - DP], [BC, GB - DP]];
const CORE_C: SE[] = [[BC, GC - DP]];
const CORE_D: SE[] = [[N0[0] + 0.6, GC - DP], [N0[0] + 0.6, N0[1]]];
/** Where each penthouse level and the roof stop at the north. */
const STOP = [CUT, CUT + 4.2, CUT + 5.6, CUT + 7.4];
const stopOf = (r: number) => STOP[r - H.low];
const core = (r: number): SE[] => (r >= H.low ? [...CORE_A, ...CORE_B, ...CORE_C, [stopOf(r), GC - DP]] : [...CORE_A, ...CORE_B, ...CORE_C, ...CORE_D]);
/** Deeper garden behind the sky lounge balconies. */
const deep = (): SE[] => [[AB + 13, NE_], [AB + 13, GA - 3.6], [CS, GA - 3.6], [CS, GA - 2.6], [AB, GA - 2.6], [AB, GB - 2.4], [N0[0] + 1.6, GB - 2.4], [N0[0] + 1.6, N0[1]]];

/**
 * The three balcony edges that alternate floor by floor, south to north, as [s, metres east of GA, tone].
 * Measured from the unit plans; the edge runs on unbroken across the party walls.
 * `tone` grades the facet that ends at the point: 0 mirrors the towers opposite, 1 mirrors open sky.
 */
type Fold = [number, number, number];
const MEASURED: Fold[][] = [
  [[AB + 6.4, 2.1, 0.9], [AB, 1.63, 0.05], [AB - 4.2, 1.33, 0.1], [BC, 0.8, 1], [CUT, 0, 0.1], [CUT - 6.0, 0.51, 0.6]],
  [[AB + 7.0, 1.69, 0.1], [AB + 4.44, 2.54, 0.25], [AB, 1.6, 1], [BC + 7.2, 0.88, 0.9], [BC, 1.23, 0.05], [CUT, 0.15, 0.6], [CUT - 6.4, 0.36, 0.1]],
  [[AB + 5.03, 1.57, 1], [AB + 3.05, 2.72, 0.7], [AB, 2.0, 0.05], [BC + 8.4, 1.29, 0.05], [BC, 0.42, 0.7], [CUT + 1.27, 0.82, 0.05], [CUT, 0.62, 1], [CUT - 6.9, -0.1, 0.35]],
];
const mean = (s: number) => 0.2 + ((s - CUT) / (CS - CUT)) * 1.6;
const FOLDS: SE[][] = MEASURED.map((p) => [[CS, CE], ...p.map(([s, d]) => [s, GA + mean(s) + (d - mean(s)) * FIT.fold] as SE)]);
const SKY_EDGE: SE[] = [[CS, CE], [AB + 3, GA + 2.6], [BC + 6, GA + 1.2], [CUT, GA + 0.6], [CUT - 6.2, GA + 0.4]];
/** Penthouse edges, after the duplex plans. */
const UPPER: SE[][] = [
  [[CS, CE], [AB + 4.4, GA + 2.6], [AB, GA + 1.7], [BC + 5, GA + 0.9], [BC, GA + 1.2], [STOP[0], GA + 0.7]],
  [[CS, CE], [AB + 5.5, GA + 1.7], [AB + 3, GA + 2.7], [AB - 5, GA + 1.2], [STOP[1], GA + 1.0]],
  [[CS, CE], [AB + 3.2, GA + 2.6], [AB - 4, GA + 1.3], [BC, GA + 1.3], [STOP[2], GA + 0.9]],
  [[CS, CE + 0.2], [AB + 4, GA + 2.5], [AB - 6, GA + 1.6], [STOP[3], GA + 1.1]],
];

/** Which of the three plans a row has. The cycle restarts above each sky garden. */
function variant(r: number) {
  const v = r < H.sky1 ? r - 1 : r < H.sky2 ? r - 21 : r - 41;
  return (((-v) % 3) + 3) % 3;
}

function edge(r: number): SE[] {
  if (r >= H.low) return [R0, R1, ...UPPER[r - H.low]];
  return [R0, R1, ...(isSky(r) ? SKY_EDGE : FOLDS[variant(r)]), N1, N0];
}
/** Drops repeated points and points in the middle of straight runs. */
function tidy(p: SE[], tol = 0.15): SE[] {
  const o: SE[] = [];
  for (const q of p) if (!o.length || Math.hypot(q[0] - o[o.length - 1][0], q[1] - o[o.length - 1][1]) > 0.05) o.push(q);
  return o.filter((q, i) => {
    if (!i || i === o.length - 1) return true;
    const a = o[i - 1], b = o[i + 1];
    return Math.abs((q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0])) > tol;
  });
}
const ring = (front: SE[], c: SE[]): Vec2[] => [...front, ...c.slice().reverse()].map(P);
/** East extent of an edge at station s. */
function eAt(p: SE[], s: number) {
  let e = 0;
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, b] = [p[i], p[i + 1]];
    if (s <= a[0] + 1e-6 && s >= b[0] - 1e-6 && a[0] > b[0]) e = Math.max(e, a[1] + ((b[1] - a[1]) * (a[0] - s)) / (a[0] - b[0]));
  }
  return e;
}
/** The part of a south-to-north polyline between two stations. */
function part(p: SE[], hi: number, lo: number): SE[] {
  const inside = p.filter((q) => q[0] < hi - 0.01 && q[0] > lo + 0.01);
  const end = (s: number): SE => {
    const hit = p.filter((q) => Math.abs(q[0] - s) < 0.01);
    if (hit.length) return s === hi ? hit[hit.length - 1] : hit[0];
    return [s, eAt(p, s)];
  };
  return [...(hi < 90 ? [end(hi)] : []), ...inside, ...(lo > -90 ? [end(lo)] : [])];
}

// ---------- balconies ----------
const soff = (glow = 0, fill = FIT.soffit): HeroSurface => ({ mat: 'panel', tint: FIT.soffTint, wear: 0, rough: 0.8, ao: 1.0, weather: 0.2, detail: 0.2, fill, ...(glow ? { glow, glowColor: FIT.glowTint } : {}) });
const PLAIN = soff(), LIT = [soff(0.015), soff(0.03)], SKY_SOFF = soff(0.06, FIT.soffit * 0.7);
const INSET = new Map<HeroSurface, HeroSurface>([[PLAIN, soff(0, FIT.soffitIn)], [LIT[0], soff(0.015, FIT.soffitIn)], [LIT[1], soff(0.03, FIT.soffitIn)]]);
const FAR: HeroSurface = { mat: 'emissive', tint: '#3a3e42', glow: 0.05, glowColor: '#eceae6' };
const PARTY: HeroSurface = { mat: 'panel', tint: '#c4c4c0', wear: 0, rough: 0.7, fill: 0.5 };
const RETURN: HeroSurface = { mat: 'panel', tint: '#5a6066', wear: 0, rough: 0.7 };
/** Some balconies keep a faint soffit light on. */
function soffitOf(r: number, u: number): HeroSurface {
  if (isSky(r)) return SKY_SOFF;
  const h = hashStr(`s${r}:${u}`) % 100;
  return h < 10 ? LIT[1] : h < 26 ? LIT[0] : PLAIN;
}
const unitAt = (s: number) => (s > AB ? 0 : s > BC ? 1 : s > CUT ? 2 : 3);

/** A 3.2 m run of sliding doors behind a balcony. */
function bay(k: K, h: number, kind: number) {
  return k.m.module(`bay${h.toFixed(1)}${kind}`, (q) => {
    const L = 3.2;
    q.pane(LOCAL, 0, SLAB, L, h, 0, { room: 'home', lit: 0, mullion: false });
    q.use(M.mullion);
    for (let i = 0; i < 2; i++) q.box(LOCAL, (i * L) / 2 - 0.05, SLAB, 0, (i * L) / 2 + 0.05, h, 0.08, FIN);
    q.box(LOCAL, 0, h - 0.2, 0, L, h, 0.1, 33);
    if (h > 4) q.box(LOCAL, 0, 3.1, 0, L, 3.18, 0.08, LEDGE);
    if (kind === 1) {
      q.use({ mat: 'fabric', tint: '#6e6a64' }).box(LOCAL, 0.5, SLAB, 0.3, 2.3, SLAB + 0.42, 1.0, 29);
      q.use(M.dark).box(LOCAL, 2.5, SLAB, 0.4, 3.0, SLAB + 0.4, 0.9, 29);
    } else if (kind === 2) {
      q.use(M.plaster).box(LOCAL, 0.4, SLAB, 0.3, 0.9, SLAB + 0.55, 0.8, 29);
      q.use(M.leaf).box(LOCAL, 0.35, SLAB + 0.55, 0.25, 0.95, SLAB + 1.7, 0.85, 29);
    } else if (kind === 3) {
      q.use(M.graniteDark).box(LOCAL, 0.2, SLAB, 1.8, L - 0.2, SLAB + 0.6, 2.6, 29);
      q.use(M.leaf).box(LOCAL, 0.25, SLAB + 0.6, 1.85, L - 0.25, SLAB + 1.5, 2.55, 29);
    }
  });
}
const partyMod = (k: K, h: number) => k.m.module(`party${h.toFixed(1)}`, (q) => { q.use(PARTY).box(LOCAL, -0.1, SLAB, 0, 0.1, h, 1, 13); });

/** Glass of balustrade facet `i` of row `r`. Each facet holds one even tone, as the real coated glass does. */
function toneOf(r: number, i: number) {
  if (i === 0) return 0.8;
  if (i === 1) return FIT.cham + [0, -0.08, 0.08][variant(r)];
  if (r >= H.low || isSky(r)) return (i + r) % 2 ? 0.9 : 0.2;
  const t = MEASURED[variant(r)][i - 2];
  // Higher up, more of the glass mirrors open sky.
  const lift = Math.min(1, Math.max(0, (r - 24) / 20)) * 0.35;
  return t ? t[2] + (1 - t[2]) * lift : 0.4;
}
/** LOD2 has no grading, so its facets carry the tone in tint and reflectance. */
const FAR_RAIL: HeroWindow[] = [
  coated(11, '#1a2c3c', 0.3), coated(12, '#2c5674', 0.6), coated(13, '#6a98bc', 0.95),
];
function railGlass(r: number, i: number, n: number): HeroWindow {
  const t = toneOf(r, i), gain = i === 0 ? FIT.ret : FIT.railLo + (FIT.railHi - FIT.railLo) * t;
  const refl = i === 0 ? REFL : FIT.loRefl + (0.95 - FIT.loRefl) * t;
  return { ...coated(r * 13 + i, FIT.railTint, +refl.toFixed(2)), grade: { gain: g2(gain), chroma: FIT.railChroma, steady: FIT.railSteady, bar: 0.04 }, mullion: false, bars: [n, 1], frameColor: '#56687a' };
}

function innerWin(r: number, u: number, i: number): HeroWindow {
  const wn = flat('b', r, u * 4 + i, FIT.inner, 1, '#2c3c4a'), q = new Rng(hashStr(`c${r}:${u}:${i}`));
  return { ...wn, blind: q.chance(FIT.blinds) ? q.pick([0.4, 0.7, 1]) : 0, see: FIT.see, grade: { gain: FIT.innerGain, chroma: 0.2 } };
}

/** Ceiling under the slab above, paler along its outer edge and falling gently toward the glazing. */
function ceiling(m: HeroMesh, front: SE[], c: SE[], y: number, s: HeroSurface) {
  const inner = INSET.get(s);
  if (!inner) { m.use(s).cap(ring(front, c), y, true); return; }
  const mid: SE[] = front.map(([a, e]) => {
    if (a > CS + 0.1) return [a - 0.7, Math.max(NE_ + 0.2, e - 1.0)];
    if (a < N0[0] + 0.8) return [a + 0.5, Math.max(N0[1] + 0.2, e - 1.0)];
    return [a, Math.max(eAt(c, a) + 0.3, e - 1.8)];
  });
  const A = front.map(P), B = mid.map(P), y1 = y - FIT.drop;
  m.use(s);
  for (let i = 0; i + 1 < A.length; i++) face(m, [[A[i][0], y, A[i][1]], [A[i + 1][0], y, A[i + 1][1]], [B[i + 1][0], y1, B[i + 1][1]], [B[i][0], y1, B[i][1]]], [0, -1, 0]);
  m.use(inner).cap(ring(mid, c), y1, true);
}

function balcony(k: K, r: number) {
  const m = k.m, y = Y(k, r), h = rowH(r), up = r >= H.low, am = isSky(r), o = back(k);
  const full = edge(r), front = tidy(full, k.lod === 2 ? 1.2 : 0.15), c = am ? deep() : core(r), rail = am ? 1.1 : RAIL;
  const win = (u: number, i: number): HeroWindow => am
    ? { room: 'lobby', tint: INNER, lit: (i + r) % 5 ? 0.45 : 0.2, kelvin: 4000, depth: 6, seed: 700 + r * 10 + (i % 5), reflect: 0.2 }
    : innerWin(r, u, i);
  const nf = tidy(edge(r + 1), k.lod === 2 ? 1.2 : 0.15);

  if (k.lod === 2) {
    // Folded balustrade in front of one recessed band of glazing per block.
    for (let i = 0; i + 1 < front.length; i++) {
      const f = fr(front[i], front[i + 1]), t = toneOf(r, full.indexOf(front[i + 1]) - 1);
      m.pane(f, 0, y, f.len, y + rail, 0, FAR_RAIL[t < 0.3 ? 0 : t < 0.7 ? 1 : 2]);
    }
    const g: SE[] = [[AB + 14.1, NE_], [CS, GA - 0.4], up ? [stopOf(r), GC + 0.2] : [N0[0] + 0.6, GC + 0.2], ...(up ? [] : [[N0[0] + 0.6, N0[1]]] as SE[])];
    for (let i = 0; i + 1 < g.length; i++) {
      const f = fr(g[i], g[i + 1]);
      m.pane(f, 0, y + rail - 0.3, f.len, y + h, 0, { ...win(i, 0), reflect: 0.5, cell: [5, h], litShare: 0.3, lit: 0.4 });
    }
    if (soffitOf(r, 1) !== PLAIN) { const f = fr(g[1], g[2]); m.use(FAR).rect(f, 0, y + h - 0.4, f.len * 0.4, y + h - 0.1, 0.08); }
    const nu = r + 1 >= H.low, end = nu ? nf[nf.length - 1] : nf[nf.length - 3];
    m.use(PLAIN).cap(([[AB + 14.1, NE_], R1, [CS, CE], end, ...(nu ? [[end[0], GC]] : [N1, g[3]])] as SE[]).map(P), y + h, true);
    return;
  }

  // Glazing line.
  for (let i = 0; i + 1 < c.length; i++) {
    const f = fr(c[i], c[i + 1]), u = unitAt((c[i][0] + c[i + 1][0]) / 2);
    if (f.len < 1.7) { m.use(RETURN).rect(f, 0, y + SLAB, f.len, y + h, 0); continue; }
    if (k.lod) {
      const n = Math.max(1, Math.round(f.len / 8)), bw = f.len / n;
      for (let j = 0; j < n; j++) m.pane(f, j * bw, y + SLAB, (j + 1) * bw, y + h, 0, { ...win(u, j), bars: [Math.max(1, Math.round(bw / 1.6)), 1], frameColor: BAR });
      continue;
    }
    const n = Math.max(1, Math.round(f.len / 3.2)), bw = f.len / n;
    for (let j = 0; j < n; j++) {
      const hh = hashStr(`f${r}:${i}:${j}`) % 10;
      m.place(bay(k, h, am ? (f.len > 6 && hh < 5 ? 3 : 0) : hh < 1 ? 1 : hh < 2 ? 2 : 0), f, j * bw, y, 0, { scale: [bw / 3.2, 1, 1], win: win(u, (j + i) >> 1) });
    }
  }

  if (!k.lod || r === 0 || up || isSky(r - 1)) m.use(M.slab).cap(ring(front, c), y + SLAB);
  if (isSky(r - 1)) m.use(M.slab).cap(ring(core(r), deep()), y + SLAB);
  // Ceiling of this row, split per apartment so each can be lit on its own.
  const nc = am || isSky(r + 1) ? deep() : c;
  if (r === H.low - 1) m.use(PLAIN).cap(ring(nf, core(r + 1)), y + h, true);
  else if (am || isSky(r + 1)) m.use(soffitOf(r, 0)).cap(ring(nf, nc), y + h, true);
  else if (k.lod) ceiling(m, nf, nc, y + h, soffitOf(r, 0));
  else {
    const cuts = up ? [99, AB, -99] : [99, AB, BC, CUT, -99];
    for (let u = 0; u + 1 < cuts.length; u++) ceiling(m, part(nf, cuts[u], cuts[u + 1]), part(nc, cuts[u], cuts[u + 1]), y + h, soffitOf(r, u));
  }

  // White party walls between apartments, stopping short of the balustrade.
  if (!am) for (const [s, e] of up ? [[AB, GB - DP]] : [[AB, GB - DP], [BC, GC - DP], [CUT, GC - DP]]) {
    const len = Math.min(eAt(front, s), eAt(nf, s)) - e - FIT.party;
    if (len < 0.3) continue;
    if (!k.lod) m.place(partyMod(k, h), fr([s, e], [s - 1, e]), 0, y, 0, { scale: [1, 1, len] });
    else m.use(PARTY).box(fr([s, e], [s - 1, e]), -0.12, y + rail - 0.2, 0, 0.12, y + h, len, 13);
  }

  for (let i = 0; i + 1 < full.length; i++) {
    const f = fr(full[i], full[i + 1]), n = Math.max(1, Math.round(f.len / 1.7));
    m.pane(f, 0, y, f.len, y + rail, o, railGlass(r, i, n));
    if (!k.lod) m.use(M.slabEdge).box(f, 0, y + rail, -0.06, f.len, y + rail + 0.05, 0.01, 17);
  }
}

// ---------- curtain walls ----------
/** Recessed openings in the south wall: [row, first column, columns]. */
const SLOTS: [number, number, number][] = [
  [H.low, 2, 8], [53, 8, 1], [49, 8, 1], [43, 7, 1], [35, 6, 1], [12, 6, 1],
  ...[H.sky1, H.sky1 + 1, H.sky2, H.sky2 + 1].flatMap((r) => [[r, 6, 3], [r, 0, 1]] as [number, number, number][]),
];
const slotAt = (r: number, c: number) => SLOTS.find(([sr, c0, n]) => sr === r && c >= c0 && c < c0 + n);
const REVEAL: HeroSurface = { mat: 'panel', tint: '#a4a8aa', wear: 0.05, rough: 0.6 };
/** Spandrel band and the two equal lights above it. */
const BAND = 0.45;
const grid = (seed: number, cols: number, rows: number, gain = 1): HeroWindow => ({
  ...coated(seed, WALL, REFL), grade: { ...WALL_GRADE, gain: g2(FIT.wallGain * gain), bar: FIT.barW }, mullion: false, bars: [cols, rows], frameColor: FIT.bar,
});

/** One storey of flush curtain wall: a narrow spandrel and two rows of lights. */
function curtain(k: K, f: HeroFrame, s0: number, s1: number, y: number, h: number, cols: number, seed: number) {
  const m = k.m;
  if (k.lod) { m.pane(f, s0, y, s1, y + h, back(k), grid(seed, cols, 2)); return; }
  m.pane(f, s0, y, s1, y + BAND, 0, grid(seed * 7 + 3, cols, 1, FIT.band));
  m.pane(f, s0, y + BAND, s1, y + h, 0, grid(seed * 7, cols, h > 4 ? 3 : 2));
}

function opening(k: K, f: HeroFrame, s0: number, s1: number, y: number, h: number, r: number, seed: number, d = -1.3, cols = 1) {
  const m = k.m, tall = h > 4, h0 = y + (tall ? 1.2 : BAND), h1 = tall ? h0 + 2.2 : y + BAND + (h - BAND) / 2;
  const wn: HeroWindow = { ...flat('o', r, seed, 0.25, 1.5), lit: hashStr(`o${r}${seed}`) % 2 ? 0 : 0.4, blind: 0 };
  if (k.lod === 2) { m.pane(f, s0, h0, s1, h1, 0.1, wn); return; }
  const o = back(k);
  m.pane(f, s0, y, s1, h0, o, grid(seed, cols, 1, FIT.band)); m.pane(f, s0, h1, s1, y + h, o, grid(seed + 1, cols, 1));
  m.use(REVEAL).reveal(f, s0, h0, s1, h1, d, o);
  m.pane(f, s0, h0, s1, h1, d, wn);
}

/** Runs of storeys without openings, drawn as one sheet at LOD1. */
function sheet(k: K, f: HeroFrame, r0: number, r1: number, cols: number, seed: number) {
  for (let r = r0; r < r1; r += 6) {
    const e = Math.min(r1, r + 6);
    k.m.pane(f, 0, Y(k, r), f.len, Y(k, e), back(k), grid(seed + r, cols, (e - r) * 2));
  }
}

function south(k: K) {
  const m = k.m, f = fr([SS, E0], [SS, E1]), N = 12, cw = f.len / N, yb = Y(k, 0), yt = Y(k, H.rows);
  if (k.lod === 2) {
    m.pane(f, 0, yb, f.len, Y(k, H.low), 0, skin(1, WALL, [N, H.low * 2]));
    m.pane(f, 0, Y(k, H.low), f.len, yt, 0, skin(11, WALL, [N, 8]));
  }
  let run = 0;
  const flush = (r: number) => { if (k.lod === 1 && r > run) sheet(k, f, run, r, N, 100); run = r + 1; };
  for (let r = 0; r < H.rows; r++) {
    const y = Y(k, r), h = rowH(r), any = SLOTS.some((q) => q[0] === r);
    if (k.lod === 1) { if (!any && r < H.low) continue; flush(r); }
    for (let c = 0; c < N;) {
      const sl = slotAt(r, c);
      let e = c + 1;
      if (sl) { e = sl[1] + sl[2]; opening(k, f, c * cw, e * cw, y, h, r, r * 20 + c, -1.3, e - c); }
      else {
        while (e < N && !slotAt(r, e)) e++;
        if (k.lod < 2) curtain(k, f, c * cw, e * cw, y, h, e - c, r * 20 + c);
      }
      c = e;
    }
  }

  // Dark recessed notch between the wall and the balconies, crossed by a pale slab edge at every floor.
  const nf = fr([SS, E1], [SS, NE_]), d = -NOTCH;
  const a = fr([SS, E1], [SS + d, E1]), b = fr([SS + d, NE_], [R0[0], NE_]);
  m.use({ mat: 'panel', tint: '#262c32', rough: 0.7 }).rect(b, 0, yb, b.len, yt, 0);
  if (k.lod === 2) { m.use(M.shadow).rect(nf, 0, yb, nf.len, yt, -0.3); return; }
  m.pane(a, 0, yb, a.len, yt, 0, { ...grid(3000, 2, H.rows * 2, 0.6), reflect: 0.5 });
  for (let r = 0; r < H.rows; r++) {
    const y = Y(k, r), h = rowH(r);
    m.pane(nf, 0, y, nf.len, y + h, d, flat('n', r, 0, 0.2, 1));
    m.use(M.slabEdge).box(nf, 0, y, d, nf.len, y + 0.3, d + 0.9, k.lod ? 1 : LEDGE);
  }
}

function north(k: K) {
  const m = k.m, f = fr([NS, NW1], [NS, NW0]), N = 10, yb = Y(k, 0), yt = Y(k, H.low);
  if (k.lod === 2) m.pane(f, 0, yb, f.len, yt, 0, skin(2, WALL, [N, H.low]));
  else if (k.lod) sheet(k, f, 0, H.low, N, 2000);
  else for (let r = 0; r < H.low; r++) curtain(k, f, 0, f.len, Y(k, r), F, N, 2000 + r);
  // Vertical seam and the return toward the balconies.
  m.use(M.aluDark).box(f, f.len * 0.7 - 0.2, yb, -0.3, f.len * 0.7 + 0.2, yt, 0.12, FIN);
  const g = fr(N0, [NS, NW1]);
  if (k.lod === 2) m.pane(g, 0, yb, g.len, yt, 0, skin(3, WALL, [2, H.low]));
  else if (k.lod) sheet(k, g, 0, H.low, 2, 2100);
  else for (let r = 0; r < H.low; r++) curtain(k, g, 0, g.len, Y(k, r), F, 2, 2100 + r);
}

// ---------- west face ----------
const glowOf = (g: number) => (g ? { glow: g, glowColor: FIT.glowTint } : {});
const STONE: HeroSurface = { mat: 'panel', tint: '#a49c94', wear: 0.08, rough: 0.75, detail: 0.3, sculpt: 'stone', ...glowOf(FIT.stoneGlow) };
const STONE2: HeroSurface = { ...STONE, tint: '#9e968e' };
const GRILLE: HeroSurface = { mat: 'panel', tint: FIT.ledge, wear: 0.05, rough: 0.6, metal: 0.1, detail: 0.4, ...glowOf(FIT.ledgeGlow) };
const GRILLE2: HeroSurface = { mat: 'panel', tint: '#6c7076', wear: 0.05, rough: 0.6, metal: 0.1, ...glowOf(FIT.ledgeGlow * 0.5) };
const UNDER: HeroSurface = { mat: 'panel', tint: '#4c4e52', rough: 0.8, fill: 0.05, ...glowOf(FIT.underGlow) };
const CAP: HeroSurface = { mat: 'panel', tint: '#b3b8bc', wear: 0.05, ...glowOf(FIT.ledgeGlow * 1.3) };
/** How far the ledges run on over the stone at each end, and the depth of the recess behind them. */
const LAP = 2.4, REC = FIT.rec, LH = FIT.lh;

/** Front of a service ledge: deep at the north end, one gentle diagonal jog back to a shallower south end. */
function ledgePts(v: number): Vec2[] {
  const L = L1 - L0, j = L * [0.3, 0.36, 0.33][v], run = 3.0, out = FIT.out, inn = FIT.out - 0.9 * FIT.jog;
  return [[-LAP, out], [j, out], [j + run, inn], [L + LAP, inn]];
}

const COND: HeroSurface = { mat: 'panel', tint: '#a8aaaa', rough: 0.6, fill: 0.2, ...glowOf(FIT.ledgeGlow * 0.6) };
function ledgeBody(q: HeroMesh, v: number, fine: boolean, f: HeroFrame = LOCAL, s0 = 0, y = 0) {
  const L = L1 - L0, pts = ledgePts(v), X = (p: Vec2[]): Vec2[] => p.map(([s, d]) => xz(f, s0 + s, d));
  const loop = X([[-LAP, 0], ...pts, [L + LAP, 0]]);
  const floor = [...loop, ...X([[L, 0], [L, REC], [0, REC], [0, 0]])];
  if (fine) q.use(M.slab).cap(floor, y + 0.3);
  q.use(UNDER).cap(floor, y, true);
  wall(q.use(GRILLE2), loop, y, y + 0.3); wall(q.use(GRILLE), loop, y + 0.3, y + LH - 0.14);
  wall(q.use(CAP), loop, y + LH - 0.14, y + LH + 0.04);
  // Condensers in the recess behind the shallower run.
  const c0 = s0 + pts[1][0] + 1.2;
  q.use(COND);
  for (const s of [c0, c0 + 1.6]) q.box(f, s, y + 1.0, REC, s + 1.2, y + LH + 0.55, REC + 0.6, fine ? 29 : 1);
  if (fine) {
    wall(q.use(GRILLE2), X(pts), y + 0.3, y + LH, -1);
    q.use(M.mullion);
    for (let s = 1.6; s < L; s += 1.6) q.rect(f, s0 + s - 0.04, y + 1.4, s0 + s + 0.04, y + F, REC + 0.05);
  }
}

/** One room behind the west ledges. Neighbours share a lamp more often than not, and each burns at its own level. */
function room(key: string, r: number, i: number, gain: number, reflect: number, tint: Hex): HeroWindow {
  const q = new Rng(hashStr(`${key}${r}:${i}`)), pair = new Rng(hashStr(`${key}${r}p${i >> 1}`)), fl = new Rng(hashStr(`${key}${r}`));
  const share = FIT.ledgeLit * fl.range(0.7, 1.3), on = (q.chance(0.5) ? pair : q).chance(share);
  return { room: q.chance(0.6) ? 'home' : 'hotel', tint, lit: on ? +(FIT.ledgeGain * gain * q.range(0.6, 1.15)).toFixed(2) : 0, kelvin: fl.pick(KELVIN), blind: q.pick([0, 0, 0, 0.3]), depth: 4, seed: q.int(1, 99999), reflect, mullion: false };
}

/** Small openings in the south-west glass return: [row, column]. */
const WEST_SLOTS: [number, number][] = [[56, 1], [54, 3], [54, 6], [51, 6], [48, 2], [48, 4], [48, 6], [46, 4], [31, 3], [27, 5], [15, 4]];

function west(k: K) {
  const m = k.m, o = back(k), yb = Y(k, 0), yl = Y(k, H.low), yt = Y(k, H.rows);
  const f = fr([0, MAS], [SS, MAS]);
  const M0 = 3.4, M1 = 35.2, SLOT = 2.4;

  // Glass returns at both ends.
  const ng = fr([NS, NW0], [M0, NW0]), sg = fr([G1, E0], [SS, E0]), SW = 8, sw = sg.len / SW;
  if (k.lod === 2) { m.pane(ng, 0, yb, ng.len, yl, 0, skin(4, WALL, [4, H.low])); m.pane(sg, 0, yb, sg.len, yt, 0, skin(5, WALL, [SW, H.rows * 2])); }
  else if (k.lod) sheet(k, ng, 0, H.low, 4, 4000);
  else for (let r = 0; r < H.low; r++) curtain(k, ng, 0, ng.len, Y(k, r), F, 4, 4000 + r);
  let run = 0;
  for (let r = 0; r < H.rows; r++) {
    const y = Y(k, r), h = rowH(r), cols = WEST_SLOTS.filter((q) => q[0] === r).map((q) => q[1]);
    if (k.lod === 1) { if (!cols.length && !isSlotRow(r) && r < H.low) continue; if (r > run) sheet(k, sg, run, r, SW, 5000); run = r + 1; }
    if (isSlotRow(r)) { opening(k, sg, 0, sg.len, y, h, r, 5000 + r, -1.3, SW); continue; }
    let c = 0;
    for (const sc of [...cols, SW]) {
      if (sc > c && k.lod < 2) curtain(k, sg, c * sw, sc * sw, y, h, sc - c, 5000 + r * 10 + c);
      if (sc < SW) opening(k, sg, sc * sw, (sc + 1) * sw, y, h, r, 6000 + r * 10 + sc);
      c = sc + 1;
    }
  }
  // Deep dark slot between the masonry and the south glass.
  m.use({ mat: 'panel', tint: '#34383e', rough: 0.6 });
  m.rect(f, M1, yb, G1, yt, -SLOT);
  side(m, w(G1, MAS + SLOT), w(G1, E0), yb, yt);
  side(m, w(M1, MAS), w(M1, MAS + SLOT), yb, yt);
  m.use(STONE); side(m, w(M0, NW0), w(M0, MAS), yb, yt);

  // Masonry frame.
  const pier = (s0: number, s1: number, r0: number, r1: number) => {
    if (k.lod) { m.use(STONE).rect(f, s0, Y(k, r0), s1, Y(k, r1), o); return; }
    for (let r = r0; r < r1; r++) m.use(hashStr(`m${s0}${r}`) % 3 ? STONE : STONE2).rect(f, s0, Y(k, r), s1, Y(k, r + 1), 0);
  };
  pier(M0, L0, 0, H.low); pier(L1, M1, 0, H.low);
  // Bay windows in the north pier, mostly hidden behind One Raffles Quay.
  if (k.lod < 2) for (let r = 0; r < H.low; r++) {
    const y = Y(k, r), s0 = 4.2, s1 = 7.4;
    m.use(STONE2).box(f, s0, y + 0.2, o, s1, y + 1.1, 0.6, k.lod ? 1 : 61);
    m.box(f, s0, y + 2.7, o, s1, y + F + 0.2, 0.6, k.lod ? 1 : 45);
    for (let i = 0; i < 2; i++) m.pane(f, s0 + 0.1 + i * 1.5, y + 1.1, s0 + 1.6 + i * 1.5, y + 2.7, 0.55, { ...room('bw', r, i, 0.8, 0.4, '#3d6078'), frame: [0.1, 0], frameColor: BAR });
    if (!k.lod) { m.use(M.aluDark).box(f, s0, y + 1.0, 0, s1, y + 2.8, 0.55, 12); }
  }

  // Stack of ledges.
  const NL = 8, lw = (L1 - L0) / NL;
  if (k.lod === 2) {
    m.pane(f, L0, yb, L1, yl, 0.05, { room: 'home', tint: INNER, lit: 0.5, litShare: 0.35, kelvin: 3800, reflect: 0.3, cell: [4.5, F], seed: 9 });
    m.use({ mat: 'panel', tint: FIT.ledge, rough: 0.6, ...glowOf(FIT.ledgeGlow) });
    for (let r = 0; r < H.low; r++) {
      const y = Y(k, r);
      wall(m, ledgePts(variant(r)).map(([s, d]) => xz(f, L0 + s, d)), y, y + LH);
    }
  } else {
    m.use(STONE2).reveal(f, L0, yb, L1, yl, REC, o);
    for (let r = 0; r < H.low; r++) {
      const y = Y(k, r), v = variant(r);
      const h0 = k.lod ? LH - 0.5 : 0.3;
      for (let i = 0; i < NL; i++) m.pane(f, L0 + i * lw, y + h0, L0 + (i + 1) * lw, y + F, REC, { ...room('l', r, i, 1, 0.2, '#1e262c'), crop: [0, +(h0 / F).toFixed(2), 1, 1], frame: [0.14, 0], frameColor: '#2a2e32' });
      if (k.lod) ledgeBody(m, v, false, f, L0, y);
      else m.place(m.module(`ledge${v}`, (q) => ledgeBody(q, v, true)), f, L0, y, 0);
    }
  }

  // Upper levels: a tall and a short opening either side of a two-row glazed bay, over one shorter ledge.
  const u0 = M0, B0 = 14.2, B1 = 26.6, top = yt - yl;
  const holes: [number, number, number, number, number][] = [];
  for (const s of [9.6, 29.4]) holes.push([s, s + 2.2, yl + 3.6, yl + 5.0, 0], [s, s + 2.2, yl + 7.6, yl + 11.0, 0]);
  holes.push([B0, B1, yl + 3.4, yl + top - 1.6, 1]);
  if (k.lod === 2) {
    m.use(STONE).rect(f, u0, yl, M1, yt, 0);
    for (const [a, b, h0, h1, g] of holes) m.pane(f, a, h0, b, h1, 0.1, { ...flat('u', 61, a * 10 + h0, 0.4, 2), ...(g ? { bars: [13, 4] as [number, number], frameColor: '#b8bcc0' as Hex, lit: 0.3 } : {}) });
  } else {
    const cols: [number, number][] = [[u0, 9.6], [9.6, 11.8], [11.8, B0], [B0, B1], [B1, 29.4], [29.4, 31.6], [31.6, M1]];
    for (const [s0, s1] of cols) {
      let y = yl;
      for (const [a, b, h0, h1, g] of holes.filter((q) => q[0] === s0)) {
        m.use(STONE).rect(f, s0, y, s1, h0, o);
        m.use(STONE2).reveal(f, a, h0, b, h1, -0.8, o);
        if (g) {
          const mid = (h0 + h1) / 2;
          for (const [p, q, i] of [[h0, mid - 0.5, 0], [mid + 0.5, h1, 1]]) m.pane(f, a, p, b, q, -0.8, { ...flat('u', 60, i, 0.5, 1, '#4a6274'), lit: 0.3, bars: [13, 2], frameColor: '#aeb4ba', grade: { gain: 1, bar: 0.12 } });
          m.use(STONE2).box(f, a, mid - 0.5, -0.8, b, mid + 0.5, -0.3, 49);
        } else m.pane(f, a, h0, b, h1, -0.8, flat('u', 61, a * 10 + h0, 0.3, 2));
        y = h1;
      }
      m.use(STONE).rect(f, s0, y, s1, yt, o);
    }
  }
  // Shorter top ledge under the bay.
  m.use(GRILLE).box(f, B0 - 0.6, yl + 1.2, o, B1 + 0.6, yl + 2.9, 1.5, 61);
}

// ---------- roofs and crown ----------
const RED: HeroSurface = { mat: 'emissive', tint: '#a02020', glow: 0.6, glowColor: '#ff2a1a' };
function beacon(k: K, p: Vec2, y: number) {
  const s = [0.15, 0.25, 0.45][k.lod], f = frameOn([p[0] - s, p[1]], [p[0] + s, p[1]]);
  k.m.use(RED).box(f, 0, y, -s, 2 * s, y + 2 * s, s, 31);
}
const DECKING: HeroSurface = { mat: 'timber', tint: '#8d8178' };
const rect = (s0: number, e0: number, s1: number, e1: number): Vec2[] => [w(s0, e0), w(s1, e0), w(s1, e1), w(s0, e1)];

type Hole = [number, number, number, number];
/** Glass screen around the plant, with the steel frame that carries it showing through and a few openings. */
function screen(k: K, f: HeroFrame, y0: number, y1: number, cols: number, seed: number, gain = 1, holes: Hole[] = []) {
  const m = k.m, o = back(k), rows = Math.max(1, Math.round((y1 - y0) / 1.6)), rh = (y1 - y0) / rows;
  m.use(M.alu).box(f, 0, y1 - 0.15, -0.3, f.len, y1, 0.03, k.lod ? 17 : 63);
  const pane = (s0: number, h0: number, s1: number, h1: number, i: number) => {
    if (s1 - s0 < 0.05 || h1 - h0 < 0.05) return;
    const c = Math.max(1, Math.round(((s1 - s0) / f.len) * cols)), n = Math.max(1, Math.round((h1 - h0) / rh));
    m.pane(f, s0, h0, s1, h1, o, { ...grid(seed * 100 + i, c, n, gain), frameColor: '#7d97ac' });
  };
  if (k.lod === 2) {
    pane(0, y0, f.len, y1, 0);
    m.use(M.aluGrey).box(f, 0, y0, -0.3, f.len, y1, 0, 2);
    m.use(M.shadow); for (const [a, b, c, d] of holes) m.rect(f, a, c, b, d, 0.1);
    return;
  }
  // Split around the openings, column by column.
  const xs = [...new Set([0, f.len, ...holes.flatMap((q) => [q[0], q[1]])])].sort((a, b) => a - b);
  let i = 0;
  for (let j = 0; j + 1 < xs.length; j++) {
    const a = xs[j], b = xs[j + 1]; let y = y0;
    for (const [, , c, d] of holes.filter((q) => q[0] <= a && q[1] >= b).sort((p, q) => p[2] - q[2])) {
      pane(a, y, b, c, i++);
      m.use(M.aluDark).reveal(f, a, c, b, d, -1, o);
      m.use(M.shadow).rect(f, a, c, b, d, -1);
      y = d;
    }
    pane(a, y, b, y1, i++);
  }
  m.window(at(f, f.len, y0, -0.3), at(f, 0, y0, -0.3), at(f, 0, y1, -0.3), at(f, f.len, y1, -0.3), grid(seed + 7, cols, rows, 0.8));
  m.use(M.alu).box(f, 0, y0, -0.3, f.len, y1, 0, 12);
  // The frame behind the glass reads through it as a paler grid.
  m.use({ mat: 'panel', tint: '#6f8aa2', wear: 0, rough: 0.5, fill: 0.3 });
  for (let s = 3.3; s < f.len - 0.5; s += 3.3) m.rect(f, s - 0.1, y0, s + 0.1, y1, o + 0.03);
  for (let y = y0 + 3.2; y < y1 - 0.5; y += 3.2) m.rect(f, 0, y - 0.1, f.len, y + 0.1, o + 0.03);
  if (k.lod) return;
  m.use(M.alu);
  for (let s = 0.3; s < f.len; s += 3.3) {
    m.box(f, s - 0.1, y0, -0.6, s + 0.1, y1 - 0.2, -0.3, 14);
    beam(m, at(f, s, y0, -3), at(f, s, y1 - 1, -0.5), 0.14);
  }
}

function roofs(k: K) {
  const m = k.m, yl = Y(k, H.low), yt = Y(k, H.rows), top = k.g + H.apex;
  // The glass spine runs nearly the full length of the tower behind the stepped penthouses.
  const C1 = 3.4, CW = 3.6, TE = 8;

  // Lower roof: penthouse pool terrace north of the first penthouse level.
  const low: SE[] = [[CUT, GA + 0.7], [CUT - 6.2, GA + 0.4], N1, N0, [NS, NW1], [NS, NW0], [3.4, NW0], [3.4, TE], [CUT, TE]];
  const lw = low.map(P);
  wall(m.use(M.slabEdge), [...lw, lw[0]], yl, yl + 0.3);
  m.use(DECKING).cap(lw, yl + 0.3);
  const d = yl + 0.3;
  for (let i = 0; i < 3; i++) { const f = fr(low[i], low[i + 1]); m.pane(f, 0, d, f.len, yl + RAIL, back(k), skin(8000 + i, GLASS, [Math.max(1, Math.round(f.len / 1.7)), 1])); }
  if (k.lod < 2) railing(k, lw.slice(3, 6), d, 1.4);
  m.use(M.marble).prism(rect(4.4, E1 + 0.6, 9.4, E1 + 3.4), d, d + 0.12);
  m.use(M.water).cap(rect(4.7, E1 + 0.9, 9.1, E1 + 3.1), d + 0.15);
  const lf = fr([0, E1 + 5.2], [1, E1 + 5.2]);
  for (const s of [4.6, 6, 7.4]) lounger(k, lf, s, d, 0);
  if (!k.lod) for (const [s, e] of [[2.6, E1 + 1], [8.8, E1 + 5]]) { const p = w(s, e); shrub(k, p[0], d, p[1], 0.8); }

  // North end of each penthouse level, and the terrace it leaves on the level below.
  for (let r = H.low; r < H.rows; r++) {
    const y = Y(k, r), h = rowH(r), s = stopOf(r), e = edge(r), end = e[e.length - 1];
    const uf = fr([s, GC], [s, E1]);
    m.pane(uf, 0, y, uf.len, y + h, 0, { ...flat('t', r, 0, 0.5, 1, '#3d6078'), lit: 0.3, cell: [5, h], bars: [4, 1], frameColor: BAR });
    const rf = fr(end, [s, GC]);
    m.pane(rf, 0, y, rf.len, y + RAIL, back(k), skin(8200 + r, GLASS, [2, 1]));
    const nx = stopOf(r + 1);
    if (r < H.rows - 1) {
      const t: SE[] = [[nx, eAt(e, nx)], ...e.filter((q) => q[0] < nx - 0.01), [s, E1], [nx, E1]];
      m.use(DECKING).cap(t.map(P), y + h);
      const g = fr(t[0], end);
      m.pane(g, 0, y + h, g.len, y + h + RAIL, back(k), skin(8300 + r, GLASS, [3, 1]));
      m.pane(rf, 0, y + h, rf.len, y + h + RAIL, back(k), skin(8310 + r, GLASS, [2, 1]));
    }
  }
  // West block of the upper levels.
  const vf = fr([CUT, TE], [3.4, TE]), wf = fr([3.4, TE], [3.4, NW0]);
  for (const [n, f] of [vf, wf].entries()) m.pane(f, 0, yl, f.len, yt, 0, grid(8100 + n, Math.round(f.len / 1.3), 8));

  // Main roof.
  const rf: SE[] = tidy(edge(H.rows));
  const hi: SE[] = [[SS, E0], [SS, E1], [SS - NOTCH, E1], [SS - NOTCH, NE_], ...rf, [STOP[3], E1], [CUT, E1], [CUT, TE], [3.4, TE], [3.4, MAS], [35.2, MAS], [35.2, MAS + 2.4], [G1, MAS + 2.4], [G1, E0]];
  const hw = hi.map(P);
  wall(m.use(M.slabEdge), [...hw, hw[0]], yt, yt + SLAB);
  m.use(M.roof).cap(hw, yt + SLAB);
  const t = yt + SLAB;
  const rr: SE[] = [...rf, [STOP[3], E1]];
  for (let i = 0; i + 1 < rr.length; i++) { const f = fr(rr[i], rr[i + 1]); m.pane(f, 0, t, f.len, yt + RAIL, back(k), skin(8500 + i, GLASS, [Math.max(1, Math.round(f.len / 1.7)), 1])); }
  // Close the spine's east side below the roof where the penthouses step back.
  m.use(M.aluGrey); side(m, w(STOP[3], E1), w(CUT, E1), yl, yt);

  // Crown: the curtain wall carries on as a glass enclosure the length of the tower.
  const ef = fr([SS, E1], [C1, E1]), hy = yt + 1.9;
  const pair = (s: number, y: number): Hole[] => [[s, s + 0.6, y, y + 1.1], [s + 0.9, s + 1.5, y, y + 1.1]];
  screen(k, fr([SS, E0], [SS, E1]), yt, top, 12, 1);
  screen(k, ef, yt, top, 36, 2, 1.5, [[1.2, 11, hy, hy + 1.2], ...pair(19, hy), ...pair(26, hy)]);
  // Exposed length of the spine beside the terraces.
  const xf = fr([STOP[3], E1 + 0.05], [C1, E1 + 0.05]);
  screen(k, xf, yl, yt, Math.round(xf.len / 1.2), 8, 1.3, pair(xf.len - 6, Y(k, H.low + 1) + 1.8));
  screen(k, fr([C1, E1], [C1, CW]), yt, top, 8, 3);
  screen(k, fr([C1, CW], [G1, CW]), yt, top, 28, 4);
  screen(k, fr([G1, CW], [G1, E0]), yt, top, 2, 5);
  screen(k, fr([G1, E0], [SS, E0]), yt, top, 8, 6);
  m.use(M.louvre).prism(rect(20, 6, 36, 11), t, t + 3.4);
  m.use(M.aluGrey).prism(rect(19.8, 5.8, 36.2, 11.2), t + 3.4, t + 3.7, true, true);
  if (k.lod < 2) for (const s of [23, 28, 33]) { const c = w(s, 8.5); m.use(M.dark).cyl(c[0], c[1], 1.2, t + 3.7, t + 4.1, k.lod ? 6 : 12); }
  // Building maintenance jib rising over the middle of the roof.
  const bf = fr([30, 9], [31, 9]);
  m.use(M.aluGrey).box(bf, -1.4, t, -1.4, 1.4, t + 3.6, 1.4, 31);
  m.use(M.alu);
  beam(m, at(bf, 0, t + 3.6, 0), at(bf, 0, top + 0.6, 0), 0.6);
  beam(m, at(bf, -9, top - 0.8, 0), at(bf, 4, top + 2.6, 0), 0.4);
  if (!k.lod) beam(m, at(bf, 0, t + 3.6, 0), at(bf, 2.5, top + 2.2, 0), 0.15);
  beacon(k, w(SS - 0.2, E0 + 0.2), top);
  beacon(k, w(SS - 0.2, E1 - 0.2), top);
  beacon(k, w(C1 + 0.2, E1 - 0.2), top);
}

export const FOOT: Vec2[] = ([[SS, E0], [SS, E1], [R0[0], E1], R0, R1, [CS, CE + 0.4], [AB, GA + 0.6], [CUT - 6.2, GA + 0.6], N1, N0, [NS, NW1], [NS, NW0], [3.4, NW0], [3.4, MAS], [G1, MAS], [G1, E0]] as SE[]).map(P);
/** Glazed storey under the tower, set back from the balconies. */
export const CORE_RING: Vec2[] = ([[SS - 1, E0 + 1], [SS - 1, 14], [43.6, 14], [43.8, 15.7], [43.8, 17.8], [41.2, 17.8], [41.2, 19.0], [38.4, 19.0], [38.4, 20.0], [30, 20.0], [30, 18.4], [19.6, 18.4], [19.6, 18.2], [11.2, 18.2], [11.2, 18.0], [2.6, 18.0], [2.6, 15.4], [NS + 1, 14.4], [NS + 1, NW0 + 1], [4.4, NW0 + 1], [4.4, 3], [G1 + 1, 3]] as SE[]).map(P);

export function tower(k: K) {
  south(k); north(k); west(k);
  for (let r = 0; r < H.rows; r++) balcony(k, r);
  k.m.use(soff(0.01)).cap(FOOT, Y(k, 0), true);
  roofs(k);
}
