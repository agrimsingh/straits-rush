import { at, frameOn, type HeroFrame, type HeroSurface } from '../../api';
import type { Vec2, Vec3 } from '../../../core/types';
import { add, bar, cross, DARK, dot, frames, inner, lamp, mix, mix2, norm, P2, quadTo, rngOf, SHELL, sub, tri, WEST, y3, type K } from './kit';
import { cladGrid, LOOK, plainStone } from './look';
import { planter, unit, type Unit } from './rooms';

const GF = 5.8, SET = 2.6, ROOF = 21.6, FOOT = 0.5;
const GLOW = '#c4d6ff';
const frit = (tint: string, glow: number, rough = 0.22): HeroSurface => ({ mat: 'spandrel', tint, rough, glow: +(glow * 0.45).toFixed(3), glowColor: GLOW, wear: 0.05 });
const FRIT: HeroSurface[] = [frit('#8d9ba6', 0.09), frit('#84929e', 0.05, 0.16), frit('#98a5af', 0.13, 0.28), frit('#7c8b98', 0.035, 0.12)];
const RIB: HeroSurface = { mat: 'paint', tint: '#e4ebf0', rough: 0.4, detail: 0, wear: 0, glow: 0.03, glowColor: GLOW };
const SLAB: HeroSurface = { mat: 'paint', tint: '#39424c', rough: 0.6, detail: 0, wear: 0 };
const CORE: HeroSurface = { mat: 'spandrel', tint: '#3c4650', glow: 0.05, glowColor: GLOW };
const CLEAR: HeroSurface = { mat: 'glass-clear', tint: '#c8d4dc', photo: 'clear' };
const VEIL: HeroSurface[] = ['veil', 'veil2', 'veil3'].map((photo) => ({ mat: 'glass-clear', tint: '#c8d4dc', photo }));
/** Fritted glass of the folded skin, pale by day and lit from within at night. */
const CRYSTAL: HeroSurface[] = LOOK.crystal.map((tint, i) => ({ mat: 'paint', tint, rough: 0.18 + 0.05 * (i % 3), metal: 0.12, detail: 0, wear: 0, glow: +(LOOK.lantern * (0.7 + 0.15 * ((i * 3) % 5))).toFixed(3), glowColor: GLOW }));

/** One roof facet. */
function facet({ m, lod }: K, a: Vec3, b: Vec3, c: Vec3, out: Vec3, tone: number) {
  if (dot(cross(sub(b, a), sub(c, a)), out) < 0) [b, c] = [c, b];
  const n = norm(cross(sub(b, a), sub(c, a)));
  m.use(FRIT[tone % 4]); m.poly([a, b, c]);
  if (lod === 0) { m.use(RIB); for (const [p, q] of [[a, b], [b, c], [c, a]]) bar(m, p, q, 0.14, 3, n); }
}

/** Node of the skin: share along the frontage from the tower, height above ground, fold depth. */
type Node = [number, number, number];
interface Facet { a: Node; b: Node; c: Node; /** hangs from the upper row */ down: boolean; i: number }

/** Triangulates the strip between a lower and an upper row of nodes. */
function strip(lo: Node[], hi: Node[]): Facet[] {
  const out: Facet[] = [];
  let i = 0, j = 0;
  while (i < lo.length - 1 || j < hi.length - 1) {
    const advLo = j === hi.length - 1 || (i < lo.length - 1 && lo[i + 1][0] < hi[j + 1][0]);
    if (advLo) { out.push({ a: lo[i], b: lo[i + 1], c: hi[j], down: false, i: out.length }); i++; }
    else { out.push({ a: lo[i], b: hi[j + 1], c: hi[j], down: true, i: out.length }); j++; }
  }
  return out;
}

const row = (h: number, us: number[]): Node[] => us.map((u) => [u, h, 0]);

/** Rows of the north frontage, top to bottom, read from photographs across the river. */
const ROWS: Node[][] = [
  row(ROOF, [0, 0.27, 0.6, 0.86, 1]),
  [[0, 17.4, 0], [0.12, 16.8, 0.2], [0.44, 16.4, 0.4], [0.74, 17.2, 0.3], [1, 17.0, 0]],
  [[0, 13.4, 0], [0.3, 12.4, 0.9], [0.66, 13.8, 0.7], [1, 12.6, 0]],
  [[0, 10.4, 0], [0.22, 10.8, 0.3], [0.5, 10.3, 0.4], [0.78, 10.9, 0.3], [1, 10.6, 0]],
  [[0, 8.8, 0], [0.1, 9.0, 0.2], [0.36, 8.7, 0.3], [0.64, 9.1, 0.3], [0.9, 8.9, 0.2], [1, 9.0, 0]],
  [[0, GF, 0], [0.2, GF, 0], [0.4, GF, 0], [0.7, GF, 0.25], [1, GF, 0]],
  row(FOOT, [0, 0.2, 0.4, 0.56, 0.84, 1]),
];
/** Which facets are clear glass: the zigzag under the roof and a shallower one lower down. */
function isClear(band: number, t: Facet) {
  const mid = (t.a[0] + t.b[0] + t.c[0]) / 3;
  if (band === 0) return mid < 0.9 && (t.down || (mid > 0.2 && mid < 0.8));
  return band === 3 && mid > 0.08 && mid < 0.85 && (t.down || (mid > 0.3 && mid < 0.55));
}

/** Folded skin of fritted glass over a frontage. `portal` is the share range left open at street level. */
function skin(k: K, f: HeroFrame, flip: boolean, portal: [number, number]): Vec3[] {
  const { m, g, lod } = k, L = f.len;
  const P = ([u, h, d]: Node) => at(f, (flip ? 1 - u : u) * L, g + h, d);
  const out: Vec3 = [f.n[0], 0, f.n[1]];
  const top = ROWS[0].map(P), r = rngOf(flip ? 21 : 22), glass = lod < 2;
  for (let band = 0; band < ROWS.length - 1; band++) {
    const low = band === ROWS.length - 1;
    for (const t of strip(ROWS[band + 1], ROWS[band])) {
      const tone = r.int(0, 5), mid = (t.a[0] + t.b[0] + t.c[0]) / 3;
      if (low && mid > portal[0] && mid < portal[1]) continue;
      let a = P(t.a), b = P(t.b), c = P(t.c);
      if (dot(cross(sub(b, a), sub(c, a)), out) < 0) [b, c] = [c, b];
      const n = norm(cross(sub(b, a), sub(c, a))), clear = isClear(band, t);
      if (glass) { m.use(clear ? CLEAR : VEIL[tone % VEIL.length]); m.poly([a, b, c]); }
      else if (!clear) { m.use(CRYSTAL[tone % CRYSTAL.length]); m.poly([a, b, c]); }
      if (lod === 2 && !clear) continue;
      // Pale trims along the folds.
      const o = mix(mix(a, b, 0.5), c, 1 / 3), lift = (p: Vec3) => add(p, n, lod === 2 ? 0.1 : 0.05), w = (clear ? 0.2 : 0.1) * (lod === 2 ? 2 : 1);
      m.use(RIB);
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        const e = norm(sub(q, p)), inn = norm(cross(n, e)), s = Math.min(0.35, w / dot(sub(o, p), inn));
        quadTo(m, lift(p), lift(q), lift(mix(q, o, s)), lift(mix(p, o, s)), n);
      }
    }
  }
  return flip ? top.slice().reverse() : top;
}

/** What shows through the skin: finned glazing behind the clear bands and a pale lit lining behind the frit. */
function hall({ m, g, lod }: K, f: HeroFrame, seed: number, portal: [number, number]) {
  const d = lod === 2 ? -0.15 : -0.5;
  const W = { room: 'lobby' as const, depth: 8, tint: '#a8b4bc', reflect: 0.1 };
  for (const [i, h0, h1] of [[0, 16.2, ROOF], [1, 8.5, 11.1]]) {
    m.pane(f, 0, g + h0, f.len, g + h1, d, { ...W, lit: i ? 0.75 : 0.95, kelvin: i ? 4200 : 4600, seed: 800 + seed * 20 + i, photo: 'fins' });
  }
  const lining = (s0: number, s1: number, h0: number, h1: number, i: number) => {
    if (s1 - s0 < 0.1) return;
    if (lod === 2) { m.use(SLAB); m.rect(f, s0, g + h0, s1, g + h1, d); return; }
    m.pane(f, s0, g + h0, s1, g + h1, d, { ...W, lit: 0.8, kelvin: 4800, blind: 1, seed: 810 + seed * 20 + i, photo: 'lining' });
  };
  lining(0, f.len, 11.1, 16.2, 0); lining(0, f.len, GF, 8.5, 1);
  if (lod < 2) {
    lining(0, portal[0] * f.len, 0, GF, 2); lining(portal[1] * f.len, f.len, 0, GF, 3);
    m.use(SLAB); m.reveal(f, 0, g + GF, f.len, g + ROOF, d, 0);
  }
}

const UNITS: Unit[] = [
  { room: 'restaurant', kelvin: 2800, glow: '#ffc48a', wall: '#b89c7c', floor: '#7d6a58', depth: 8 },
  { room: 'cafe', kelvin: 3200, glow: '#ffd6a4', wall: '#c8bba6', floor: '#9a8c7c', depth: 8 },
  { room: 'shop', kelvin: 4000, glow: '#ffe8cc', wall: '#d0ccc4', floor: '#b0aaa0', depth: 8 },
  { room: 'restaurant', kelvin: 2700, glow: '#ffbd80', wall: '#8f6f58', floor: '#6a5848', depth: 8 },
  { room: 'lobby', kelvin: 3800, glow: '#ffe4c4', wall: '#c4c8c8', floor: '#a8a8a4', depth: 8 },
];

export function podium(k: K) {
  const { m, g, lod } = k, F = frames(WEST), [, , C, D] = WEST;
  const S = F[0], N = F[3], W = F[4], Ch = F[5];
  const ceil = g + GF;

  // Through-block link from Battery Road to Boat Quay.
  const ls0 = 24, ls1 = 30.5, ln0 = 7, ln1 = 13.5;

  // The river frontage comes down to the street around one portal; Battery Road keeps its open shopfronts.
  const southTop = skin(k, S, true, [0, 1]);
  const northTop = skin(k, N, false, [0.2, 0.4]);
  hall(k, S, 1, [0, 1]);
  hall(k, N, 2, [0.2, 0.4]);
  {
    const out: Vec3 = [Ch.n[0], 0, Ch.n[1]];
    const a = at(Ch, 0, ceil + 0.1, 0), b = at(Ch, Ch.len, ceil + 0.1, 0), c = at(Ch, Ch.len, g + ROOF, 0), d = at(Ch, 0, g + ROOF, 0), o = at(Ch, Ch.len * 0.45, g + 12.5, 1.0);
    [a, b, c, d].forEach((p, i, q) => { m.use(CRYSTAL[(i * 2) % CRYSTAL.length]); tri(m, p, q[(i + 1) % 4], o, out); });
  }
  roofSkin(k, southTop, northTop.slice().reverse());
  // Close the gap between the skin and the tower chamfer.
  m.use(FRIT[1]);
  quadTo(m, at(F[1], 0, ceil, 0), at(F[1], F[1].len, ceil, 0), at(F[1], F[1].len, g + ROOF, 0), at(F[1], 0, g + ROOF, 0), [-F[1].n[0], 0, -F[1].n[1]]);

  // Core behind the skin.
  const core: Vec2[] = [P2(S, 2, -1.8), P2(S, S.len - 3.5, -1.8), C, D, P2(N, 2, -1.8), P2(N, N.len - 1, -1.8), P2(W, 2, -2.2), P2(W, W.len - 2, -2.2)];
  m.use(CORE); m.prism(core, ceil, g + ROOF - 0.1, true);
  westWall(k, W);

  // Soffit over the recessed ground floor.
  m.use({ mat: 'aluminium', tint: '#6d6a66', glow: 0.12, glowColor: '#ffd7a8' }); m.cap(WEST, ceil, true);
  for (const f of [S, Ch]) { m.use(RIB); m.box(f, 0, ceil - 0.3, -0.5, f.len, ceil + 0.1, 0.2, 1 | 16 | 32); }
  // Reveals of the portal and a plinth under the skin.
  const q0 = 0.2 * N.len, q1 = 0.4 * N.len;
  m.use(CRYSTAL[1]); m.box(N, q0, ceil - 0.3, lod === 2 ? -0.2 : -SET, q1, ceil, 0.1, 1 | 32);
  if (lod < 2) { m.box(N, q0 - 0.3, g, -SET, q0, ceil, 0, 8); m.box(N, q1, g, -SET, q1 + 0.3, ceil, 0, 4); }
  m.use(SLAB); m.box(N, 0, g - 0.3, -0.4, q0, g + FOOT, 0.05, 1 | 16); m.box(N, q1, g - 0.3, -0.4, N.len, g + FOOT, 0.05, 1 | 16);

  const d = lod === 2 ? 0.1 : -SET, fl = lod === 2 ? g : g + 0.45;
  const wd = lod === 2 ? 0.1 : -1.5, w0 = 13, w1 = 33;
  const runs: [HeroFrame, number, number, number[], number, number, number][] = [
    [S, 5, ls0, [4, 0], d, fl, 8],
  ];
  let seed = 100;
  for (const [f, a, b, list, q, y, depth] of runs) {
    const w = (b - a) / list.length;
    list.forEach((u, i) => {
      const s0 = a + i * w, s1 = s0 + w;
      unit(k, f, s0 + 0.3, s1 - 0.3, y, ceil, q, { ...UNITS[u], depth }, seed++);
      if (lod < 2) { m.use(DARK); for (const s of [s0, s1]) m.box(f, s - 0.3, g, q - 0.3, s + 0.3, ceil, q + 0.1, SHELL); }
    });
  }
  const solid: HeroSurface = plainStone(0, 0.8);
  m.use(solid);
  if (lod === 2) {
    for (const f of [S, W, Ch]) m.rect(f, 0, g, f.len, ceil);
    for (const [f, a, b] of [[S, ls0, ls1], [N, q0, q1]] as [HeroFrame, number, number][]) m.pane(f, a, g, b, ceil, 0.1, { room: 'lobby', lit: 0.8, kelvin: 3500, depth: 10, seed: 7, reflect: 0.1 });
    return;
  }
  const wall = (p: Vec2, q: Vec2) => { const f = frameOn(p, q); m.rect(f, 0, g, f.len, ceil); };
  const pS0 = P2(S, ls0, -SET), pS1 = P2(S, ls1, -SET), pN0 = P2(N, ln1, -SET), pN1 = P2(N, ln0, -SET);
  wall(pS1, C);
  wall(P2(F[2], 6, 0), pN1);
  wall(pN0, P2(N, 28, -SET));
  shopfront(k, frameOn(P2(N, 28, -SET), P2(W, w0, wd)), ceil, 3);
  shopfront(k, frameOn(P2(W, w1, wd), P2(S, 5, -SET)), ceil, 0);
  // Service plinth on Bonham Street.
  cladGrid(m, W, w0, g, w1, ceil, wd, 'wall', 1.5, 1.0, 0, 0.85);
  m.use(DARK); for (const s of [w0 + 4, w1 - 6]) m.rect(W, s, g, s + 2.2, g + 2.6, wd + 0.04);
  m.use({ mat: 'paving', tint: '#8f8a82' });
  m.cap(WEST, g + 0.04);
  link(k, pS0, pS1, pN1, pN0, ceil);

  for (const [f, a, b] of [[S, 3, ls0]] as [HeroFrame, number, number][]) {
    m.use({ mat: 'paving', tint: '#8f8a82' });
    m.box(f, a, g - 0.3, -SET, b, fl, -0.9, 1 | 4 | 8 | 16);
    if (lod > 0) continue;
    for (let i = 1; i < 3; i++) m.box(f, a, g - 0.3, -0.9, b, fl - i * 0.15, -0.9 + i * 0.4, 1 | 4 | 8 | 16);
    const r = rngOf(Math.round(f.len));
    for (let s = a + 2; s < b - 1; s += 7.5) {
      m.use({ mat: 'steel-brushed', tint: '#b9bcbe' }); const [x, z] = P2(f, s, -0.3); m.cyl(x, z, 0.26, g, ceil, 14, 0.26, false);
      m.use(DARK); m.cyl(x, z, 0.34, g, g + 0.25, 14); m.cyl(x, z, 0.3, ceil - 0.3, ceil, 14, 0.5, false);
      planter(k, f, s + 1.5, fl, -1.5, r, 0.9);
    }
    m.use(lamp('#ffd7a8', 1.2));
    for (let s = 2; s < f.len - 4; s += 4) m.box(f, s, ceil - 0.05, -1.5, s + 2.5, ceil, -1.4, 1 | 32);
  }
}

/** Faceted roof spanning from the south edge to the north edge, both ordered west to east. */
function roofSkin(k: K, south: Vec3[], north: Vec3[]) {
  const { m, g } = k, r = rngOf(14), [, , C, D, , Fc] = WEST, n = south.length - 1, rows = 5;
  const G: Vec3[][] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, row: Vec3[] = [];
    const west = j === 0 ? Fc : mix2(Fc, [north[0][0], north[0][2]], t), east = mix2(C, D, t);
    for (let i = 0; i <= n; i++) {
      if (j === 0) { row.push(south[i]); continue; }
      if (j === rows) { row.push(north[i]); continue; }
      const p = mix2(west, east, i / n), edge = i === 0 || i === n;
      const h = south[i][1] * (1 - t) + north[i][1] * t;
      row.push(y3(p, i === 0 ? g + ROOF : edge ? h : h + ((i + j) % 2 ? r.range(1.2, 2.4) : r.range(0, 0.5))));
    }
    G.push(row);
  }
  const up: Vec3 = [0, 1, 0];
  m.use(FRIT[1]); tri(m, south[0], y3(Fc, g + ROOF), G[1][0], up);
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const a = G[j][i], b = G[j][i + 1], c = G[j + 1][i + 1], d = G[j + 1][i];
    if ((i + j) % 2) { facet(k, a, b, c, up, r.int(0, 3)); facet(k, a, c, d, up, r.int(0, 3)); } else { facet(k, a, b, d, up, r.int(0, 3)); facet(k, b, c, d, up, r.int(0, 3)); }
  }
  // Skirt down to the core along the tower.
  m.use(FRIT[1]);
  for (let j = 0; j < rows; j++) { const a = G[j][n], b = G[j + 1][n]; quadTo(m, [a[0], g + 17, a[2]], [b[0], g + 17, b[2]], b, a, [1, 0, 0]); }
}

/** Bonham Street side: solid granite over a colonnade of tall piers and deep glazed recesses. */
function westWall({ m, g, lod }: K, f: HeroFrame) {
  const y0 = g + GF, y1 = g + ROOF, head = g + 13, n = 9, w = f.len / n, pier = 2.0;
  cladGrid(m, f, 0, head, f.len, y1, 0, 'wall', 1.5, 1.25, 0, 0.8);
  if (lod === 2) {
    m.use(plainStone(0, 0.85)); m.rect(f, 0, y0, f.len, head);
    for (let i = 0; i < n; i++) m.pane(f, i * w + pier / 2, y0, (i + 1) * w - pier / 2, head, 0.1, { room: 'office-open', tint: '#5c6c70', lit: i % 4 === 1 ? 0.5 : 0, kelvin: 3500, seed: 500 + i, reflect: 0.4, photo: 'podium' });
    return;
  }
  // Cornice and a shadow line over the colonnade.
  m.use(plainStone(0, 0.95)); m.box(f, 0, y1 - 0.5, 0, f.len, y1 + 0.1, 0.3, 1 | 16 | 32);
  m.box(f, 0, head, 0, f.len, head + 0.6, 0.25, 1 | 16 | 32);
  const d = -1.6;
  for (let i = 0; i < n; i++) {
    const a = i * w + pier / 2, b = (i + 1) * w - pier / 2;
    cladGrid(m, f, i * w, y0, a, head, 0, 'pier', 1.5, 1.9, 0, 0.9); cladGrid(m, f, b, y0, (i + 1) * w, head, 0, 'pier', 1.5, 1.9, 0, 0.9);
    m.use(plainStone(0, 0.45, { ao: 0.5 })); m.reveal(f, a, y0, b, head, d, 0);
    m.pane(f, a, y0, b, head, d, { room: 'office-open', tint: '#5c6c70', lit: i % 4 === 1 ? 0.5 : 0, kelvin: 3500, seed: 500 + i, reflect: 0.4, photo: 'podium' });
  }
}

/** Pedestrian link with shopfronts and a faceted ceiling. */
function link(k: K, a: Vec2, b: Vec2, c: Vec2, d: Vec2, ceil: number) {
  const { m, g, lod } = k, r = rngOf(16), h = ceil - 0.6;
  // Walls face into the corridor.
  const sides = [frameOn(a, d), frameOn(c, b)];
  for (const f of sides) {
    const n = 5, w = f.len / n;
    m.use(inner('limestone', '#bdb3a4')); m.rect(f, 0, h - 1.2, f.len, ceil);
    for (let i = 0; i < n; i++) {
      const u = UNITS[(i + (f === sides[0] ? 0 : 2)) % 4], q = lod ? 0 : -0.25;
      m.pane(f, i * w + 0.4, g + 0.05, (i + 1) * w - 0.4, h - 1.2, q, { room: u.room, lit: 0.85, kelvin: u.kelvin, depth: 5, seed: 700 + i + Math.round(f.o[0]), tint: '#a0a8a6', reflect: 0.15 });
      m.use(inner('limestone', '#bdb3a4')); m.box(f, i * w - 0.4, g, q, i * w + 0.4, h - 1.2, 0.05, SHELL);
      if (lod === 0) {
        m.use(DARK); for (let s = i * w + 2; s < (i + 1) * w - 1; s += 1.8) m.box(f, s - 0.04, g, q, s + 0.04, h - 1.2, q + 0.08, SHELL);
        m.use(lamp('#ffdcb0', 1)); m.box(f, i * w, h - 1.25, 0, (i + 1) * w, h - 1.15, 0.15, 1 | 32);
      }
    }
  }
  const steps = lod ? 6 : 14;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps, t1 = (i + 1) / steps, L0 = y3(mix2(a, d, t0), h), R0 = y3(mix2(b, c, t0), h), L1 = y3(mix2(a, d, t1), h), R1 = y3(mix2(b, c, t1), h);
    const o = add(mix(L0, R1, 0.5), [0, -0.5, 0]);
    const shade = ['#d8dde0', '#b9c4ca', '#9fb0ba', '#c9d0d2'];
    for (const [p, q] of [[L0, R0], [R0, R1], [R1, L1], [L1, L0]]) { m.use({ mat: 'paint', tint: r.pick(shade), glow: 0.3, glowColor: '#ffe6c8' }); tri(m, p, q, o, [0, -1, 0]); }
    if (lod === 0 && i % 4 === 1) m.light({ pos: add(o, [0, -1, 0]), color: '#ffe0bc', intensity: 0.8, range: 10 });
  }
  m.use(DARK);
  for (const [p, q] of [[a, b], [c, d]]) { const f = frameOn(p, q); m.box(f, 0, h - 0.2, -0.2, f.len, ceil, 0.2, 1 | 2 | 32); }
}

/** Glazed return at the corners of the ground floor. */
function shopfront({ m, g, lod }: K, f: HeroFrame, ceil: number, seed: number) {
  const n = Math.max(1, Math.round(f.len / 5)), w = f.len / n, d = lod ? 0 : -0.2, h0 = g + 0.45, h1 = ceil - 0.5;
  m.use(plainStone(0, 0.8));
  if (lod) m.rect(f, 0, g, f.len, ceil, -0.05); else { m.rect(f, 0, g, f.len, h0); m.rect(f, 0, h1, f.len, ceil); }
  for (let i = 0; i < n; i++) {
    const u = UNITS[(seed + i) % 4], a = i * w + 0.3, b = (i + 1) * w - 0.3;
    m.pane(f, a, h0, b, h1, d, { room: u.room, lit: 0.85, kelvin: u.kelvin, depth: 6, seed: 300 + seed * 10 + i, tint: '#a0a8a6', reflect: 0.15 });
    if (lod) continue;
    m.use(DARK); m.reveal(f, a, h0, b, h1, d, 0);
    m.rect(f, i * w, h0, a, h1); m.rect(f, b, h0, (i + 1) * w, h1);
    for (let s = a + 1.5; s < b - 0.7; s += 1.5) m.box(f, s - 0.04, h0, d, s + 0.04, h1, d + 0.1, SHELL);
    m.box(f, a, h0 + 2.9, d, b, h0 + 2.98, d + 0.1, 1 | 16 | 32);
  }
}
