// UIC Building: the 123 m office tower wrapped in a honeycomb of projecting glazed hexagons.
import type { HeroFrame, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { clipRing } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import type { Comb, CombGrid } from './kit';
import { area2, BACK, BOT, clipRect, clipSeg, coat, comb, DECK, F, family, FIN, FRONT, glint, GREYS, hex, LAMPS, K, L0, LEDGE, LEFT, lerp, LOOK, M, NE, NW, OFFICE_GLASS, RIBS, RIGHT, rng, SE, shrub, slope, SW, tone, TOP, xz } from './kit';

/** `OCH` is the chamfer at both north-east corners; below the glazing that end steps back by `KINK`. */
export const OU0 = 9, OU1 = 81.5, OV0 = -14.5, OV1 = 14.8, OCH = 5, KINK = 4, OLOW = OU1 - KINK;
const SKY1 = 31.5, GLASS0 = 37, GLASS1 = 109, TOPH = 123, TOPL = 119, K0 = 30, K1 = 38;
const FLOOR = 4.0, A = 3.0, B = FLOOR / 2, CP = 1.5, PX = 4 * A - 2 * CP, BASE = GLASS0 + B;
const tw = (c: Hex) => tone(c, LOOK.tower);
const REFL = 0.55, RIB = LOOK.ribW, MULL = '#2e3844';
const GRADE = { gain: LOOK.office, chroma: 0.4, steady: 0.6, bar: 0.06 };
/** The south-west end faces the homes across a narrow gap and reads darker. */
const gainOf = (side: number) => (side === 3 ? LOOK.officeEnd : LOOK.office);
const grades = (g: number) => ({ flat: { ...GRADE, gain: g }, low: { gain: g * 0.9, chroma: 0.4, steady: 0.6, bar: 0.06 }, up: { gain: g * 1.35, chroma: 0.4, steady: 0.6, bar: 0.06 } });
const GRADES = [grades(LOOK.office), grades(LOOK.officeEnd)];
const gradeOf = (side: number) => GRADES[side === 3 ? 1 : 0];
const crownAt = (u: number) => lerp(TOPL, TOPH, (u - OU0) / (OU1 - OCH - OU0));
const FRIT_FAR = coat('#46505c', 0.45, 0.05, { bounce: 0.2 });
const FLANK = coat(tw('#c4c8cc'), 0.55, 0.03, { wear: 0.08, detail: 0.2, bounce: LOOK.towerLift, glow: 0.02, glowColor: '#e8e2da' });
const FLANK_LOW = coat(tw('#a8adb3'), 0.6, 0.03, { wear: 0.08, detail: 0.2, bounce: LOOK.towerLift * 1.5 });
const SHELF = coat(tw('#d4d6d8'), 0.55, 0.02, { wear: 0.06, detail: 0.2, bounce: LOOK.towerLift * 1.2 });
/** Solid pale facets closing the lower corners of the dense bays. */
const FACET = coat(tw('#cfd2d6'), 0.55, 0.02, { wear: 0.06, detail: 0.2, bounce: LOOK.towerLift * 1.3 });
/** Solid facets and rib flanks of the interlocking honeycomb. */
const CHEEK = coat('#9c9c9c', 0.55, 0.03, { wear: 0.06, detail: 0.2, bounce: 0.6 });
const CHEEK_END = coat('#8c9299', 0.55, 0.03, { wear: 0.06, detail: 0.2, bounce: 0.7 });
const RIB_NW = coat('#9a9b9d', 0.55, 0.02, { wear: 0.06, detail: 0.2, bounce: 0.6, glow: 0.03, glowColor: '#e8e2da' });
const RIB_SIDE = coat('#5a6068', 0.6, 0.03, { wear: 0.06, detail: 0.2, bounce: 0.6 });
const CROWN = family(coat('#a39d96', 0.6, 0.05, { wear: 0.15, detail: 0.5 }), 0.05, 4);
const BAND = 1.4;
/** The office frame glows faintly warm at night. */
const FRAME_LIT: HeroSurface = { ...M.white, glow: 0.08, glowColor: '#f4e2cc' };
const CROWN_SCREEN: HeroSurface = { mat: 'spandrel', tint: '#6a7682', rough: 0.2, metal: 0.3, mirror: 0.5, detail: 0.2, wear: 0.05 };

/** One stack of bays: centre, half width, point depth and the height offset of its rows. */
interface Stack { s: number; a: number; c: number; off: number }
/** `stacks` lists [relative pitch, share of the pitch the bay fills, row offset in metres]. */
interface Grid { stacks: [number, number, number][]; deep: number; c: number; skip?: (i: number, fl: number) => boolean; /** share of bays with solid lower corners */ solid?: number;
  /** Interlocking honeycomb over the glazing: flat edge length at t along the face, and the share of solid facets. */
  comb?: { flat: (t: number) => number; solid: (t: number) => number; at?: number; sunlit?: boolean } }
interface Cell { i: number; s: number; h: number; a: number; c: number }

function stacks(g: Grid, s0: number, s1: number): Stack[] {
  const tot = g.stacks.reduce((t, q) => t + q[0], 0); let s = s0;
  return g.stacks.map(([w, fill, off]) => {
    const p = ((s1 - s0) * w) / tot, a = +((p * fill) / 2).toFixed(2), o = { s: s + p / 2, a, c: Math.min(g.c, a * 0.55), off };
    s += p; return o;
  });
}
function stackCells(S: Stack[], h0: number, h1: number): Cell[][] {
  return S.map((q, i) => {
    const out: Cell[] = [];
    for (let fl = Math.floor((h0 - GLASS0) / FLOOR) - 1, h = 0; ; fl++) {
      h = GLASS0 + fl * FLOOR + q.off;
      if (h - B > h1) break;
      if (h + B > h0) out.push({ i, s: q.s, h, a: q.a, c: q.c });
    }
    return out;
  });
}
const outline = (q: Cell, inset = 0) => hex(q.s, q.h, q.a - inset, B - inset * 0.85, q.c - inset * 0.25);
/** Bars joining the tips of neighbouring bays and running out to the frame. */
function links(C: Cell[][], s0: number, s1: number): [Vec2, Vec2][] {
  const out: [Vec2, Vec2][] = [];
  C.forEach((col, i) => col.forEach((q) => {
    const n = C[i + 1], p: Vec2 = [q.s + q.a, q.h];
    if (!i) out.push([[s0, q.h], [q.s - q.a, q.h]]);
    if (!n) { out.push([p, [s1, q.h]]); return; }
    const t = n.reduce<Cell | undefined>((b, c) => (!b || Math.abs(c.h - q.h) < Math.abs(b.h - q.h) ? c : b), undefined);
    if (!t) return;
    const dh = Math.abs(t.h - q.h);
    if (q.a + t.a > t.s - q.s - 0.05) return;
    out.push([p, dh <= 1.2 ? [t.s - t.a, t.h] : [t.s - t.a + (t.c * Math.min(dh, B)) / B, q.h]]);
  }));
  return out;
}
const plain = (row: number) => (row & 1) === 0;

interface Tenant { on: number; k: number; lvl: number; room: HeroRoom; blind: number }
function tenant(fl: number): Tenant {
  const r = rng('office' + fl), x = r.next();
  return { on: x < 0.5 ? r.range(0.75, 0.95) : x < 0.88 ? r.range(0.4, 0.55) : 0.15, k: r.pick([4000, 4500, 3800, 3600, 4800, 3500, 4200]), lvl: r.range(0.6, 0.85), room: r.pick<HeroRoom>(['office-open', 'office-open', 'office', 'meeting']), blind: r.range(0.02, 0.12) };
}
function officeWin(side: number, fl: number, col: number, w: number, bay = false): HeroWindow {
  const t = tenant(fl), cl = rng(`oc${side}-${fl}-${Math.floor((col + fl * 2) / 5)}`), r = rng(`ow${side}-${fl}-${col}-${bay}`);
  const on = cl.next() < t.on && r.chance(0.95);
  const blind = cl.next() < t.blind ? 0.5 : 0;
  return { room: t.room, ...glint(OFFICE_GLASS, REFL, r), lit: on ? +(t.lvl * r.range(0.65, 1.1)).toFixed(1) : 0, kelvin: t.k + r.pick([-300, 0, 0, 300]), blind: +blind.toFixed(1), seed: r.int(1, 3000) * 3 + (bay ? 1 : 0), depth: 7,
    bars: [Math.max(1, Math.round(w / 1.5)), 1], frame: bay ? undefined : [0, 0.08], frameColor: MULL, grade: gradeOf(side).flat };
}
/** The first panes of a bay form the lower lite; the rest form the taller upper lite. */
const bayWin = (w: HeroWindow, side: number, lo: number) => (_: HeroWindow, i: number): Partial<HeroWindow> => {
  const bars: [number, number] | undefined = i === 0 || i === lo ? w.bars : undefined, G = gradeOf(side);
  return i < lo ? { ...w, bars, reflect: 0.65, tint: '#36505a' as Hex, blind: 0, grade: G.low }
    : { ...w, bars, reflect: 0.6, tint: '#344c58' as Hex, seed: w.seed! + 1, lit: +(w.lit * 0.85).toFixed(2), grade: G.up };
};
/** Height of the fold below the middle of a bay. */
const FOLD = -0.4;

/** Projecting bay folded below its mid line: both lites rake back to the wall inside a deep white hexagonal rim. */
function bayModule(k: K, a: number, c: number, deep: number, solid: boolean) {
  return k.mod(`obay${a}-${c}-${deep}-${solid}`, (q) => {
    const H = hex(0, 0, a, B, c), x = a - c, e = 0.03, up = deep * 0.2, lo = deep * 0.4;
    const w: HeroWindow = { room: 'office-open', lit: 0, seed: 1 };
    const D = (h: number) => (h > FOLD ? (-up * (h - FOLD)) / (B - FOLD) : (-lo * (FOLD - h)) / (B + FOLD)), P = (s: number, h: number, o = 0) => q.p(L0, s, h, D(h) + o);
    const xf = a - (c * -FOLD) / B;
    q.m.window(P(-x, -B), P(x, -B), P(x, FOLD), P(-x, FOLD), w);
    if (solid) {
      q.use(FACET).face([P(-x, -B), P(-x, FOLD), P(-xf, FOLD)], [0, 0, 1]).face([P(x, -B), P(xf, FOLD), P(x, FOLD)], [0, 0, 1]);
      q.face([P(-xf, FOLD), P(-x, FOLD), P(-x, 0), P(-a, 0)], [0, 0, 1]).face([P(x, FOLD), P(xf, FOLD), P(a, 0), P(x, 0)], [0, 0, 1]);
    } else {
      q.m.window(P(-xf, FOLD - e), P(-x, -B), P(-x, FOLD), P(-xf, FOLD), w);
      q.m.window(P(x, -B), P(xf, FOLD - e), P(xf, FOLD), P(x, FOLD), w);
    }
    q.m.window(P(-x, FOLD), P(x, FOLD), P(x, B), P(-x, B), w);
    // the upper corners are split at the tips
    const f0 = solid ? 0 : FOLD, x0 = solid ? a : xf;
    q.m.window(P(-x0, f0), P(-x, f0), P(-x, B), solid ? P(-a + e, e) : P(-a, 0), w);
    q.m.window(P(x, f0), P(x0, f0), solid ? P(a - e, e) : P(a, 0), P(x, B), w);
    for (let i = 0; i < 6; i++) {
      const A0 = H[i], A1 = H[(i + 1) % 6];
      q.use(i >= 2 && i <= 4 ? FLANK : FLANK_LOW).face([q.p(L0, A0[0], A0[1], -deep), q.p(L0, A1[0], A1[1], -deep), P(A1[0], A1[1]), P(A0[0], A0[1])], [(A0[0] + A1[0]) / 2, (A0[1] + A1[1]) / 2, 0]);
    }
    q.use(M.rib);
    for (let i = 0; i < 6; i++) {
      const A0 = H[i], A1 = H[(i + 1) % 6], wd = i === 0 ? RIB * 0.8 : i === 1 || i === 5 ? RIB * 0.95 : RIB * 1.15;
      const dx = A1[0] - A0[0], dy = A1[1] - A0[1], l = Math.hypot(dx, dy), nx = (-dy / l) * wd / 2, ny = (dx / l) * wd / 2;
      const ex = (dx / l) * wd * 0.3, ey = (dy / l) * wd * 0.3;
      const R = (p: Vec2, sg: number, t: number) => P(p[0] + nx * sg + ex * t, p[1] + ny * sg + ey * t, 0.08);
      q.face([R(A0, -1, -1), R(A1, -1, 1), R(A1, 1, 1), R(A0, 1, -1)], [0, 0, 1]);
    }
  });
}

/** Centres of the honeycomb covering a rectangle. */
function* cells(s0: number, s1: number, h0: number, h1: number, o: number, a = A, px = PX) {
  for (let row = Math.floor((h0 - BASE) / B) - 1; BASE + row * B - B < h1; row++) {
    const off = o + (row & 1 ? px / 2 : 0);
    for (let col = Math.floor((s0 - off) / px) - 1; off + col * px - a < s1; col++) yield { row, col, s: off + col * px, h: BASE + row * B };
  }
}
/** The three edges each cell owns in a shared honeycomb. */
const own = (T: Vec2[]): [Vec2, Vec2][] => [[T[0], T[1]], [T[1], T[2]], [T[5], T[0]]];

/** Flat linked-hexagon pattern over a rectangle. */
function chain(k: K, f: HeroFrame, C: Cell[][], s0: number, h0: number, s1: number, h1: number, d: number, w = 0.2, o: { open?: boolean; cut?: (p: Vec2) => boolean; surf?: HeroSurface } = {}) {
  if (k.lod === 2) return;
  const segs: [Vec2, Vec2][] = [];
  for (const col of C) for (const q of col) { const T = outline(q); for (let i = 0; i < 6; i++) if (!(i === 3 && col.some((t) => Math.abs(t.h - q.h - FLOOR) < 0.01 && t.h + B <= h1 + 2))) segs.push([T[i], T[(i + 1) % 6]]); }
  segs.push(...links(C, s0, s1));
  k.use(o.surf ?? M.rib);
  for (const [a, b] of segs) {
    const g = clipSeg(a, b, s0, h0, s1, h1); if (!g || (o.cut && !(o.cut(g[0]) && o.cut(g[1])))) continue;
    if (k.lod) k.strut(f, g[0], g[1], w * 1.3, d, d, false, !!o.open);
    else k.strut(f, g[0], g[1], w, d - 0.12, d, true, !!o.open, w * 0.3);
  }
}

function facade(k: K, f: HeroFrame, side: number, g: Grid, S: Stack[], s0: number, s1: number) {
  const { deep } = g, C = stackCells(S, GLASS0, GLASS1).map((col) => col.filter((q) => q.h < GLASS1));
  const far: HeroWindow = { room: 'office-open', tint: OFFICE_GLASS, reflect: REFL, lit: 0.7, kelvin: 4200, blind: 0.08, cell: [7, FLOOR], litShare: 0.55, seed: 40 + side, bars: [4, 1], frame: [0, 0.08], frameColor: MULL, grade: { ...GRADE, gain: gainOf(side) } };
  if (k.lod === 2) { k.pane(f, 0, GLASS0, f.len, GLASS1, 0, { ...far, frame: [0.05, 0.14], frameColor: '#6e7882' }); return; }
  if (g.comb) { combFacade(k, f, side, g, s0, s1, far); return; }
  const whole = (q: Cell) => q.h - B >= GLASS0 - 0.01 && q.h + B <= GLASS1 + 0.01 && !g.skip?.(q.i, Math.floor((q.h - GLASS0) / FLOOR));
  if (k.lod === 1) {
    k.pane(f, 0, GLASS0, f.len, GLASS1, -0.2, far);
    k.use(FRIT_FAR);
    for (const col of C) for (const q of col) if (whole(q)) k.poly(f, [[q.s - q.a, q.h], [q.s + q.a, q.h], [q.s + q.a - q.c, q.h + B], [q.s - q.a + q.c, q.h + B]], -0.12);
    chain(k, f, C, s0, GLASS0, s1, GLASS1, -0.05, RIB * 0.85);
    return;
  }
  // continuous curtain wall on the floor grid
  const n = Math.max(1, Math.round(f.len / 4.5)), cw = f.len / n, floors = Math.round((GLASS1 - GLASS0) / FLOOR);
  for (let i = 0; i < floors; i++) for (let j = 0; j < n; j++) k.pane(f, j * cw, GLASS0 + i * FLOOR, (j + 1) * cw, GLASS0 + (i + 1) * FLOOR, -deep, officeWin(side, i, j, cw));
  const r = rng('ribs' + side);
  for (const col of C) for (const q of col) {
    const tone = r.pick(RIBS);
    if (whole(q)) {
      const fl = Math.floor((q.h - GLASS0 - 0.5) / FLOOR);
      const solid = r.chance(g.solid ?? 0);
      k.place(bayModule(k, q.a, q.c, deep, solid), f, q.s, q.h, 0, { win: bayWin(officeWin(side, fl, Math.floor(q.s / cw), 2 * (q.a - q.c), true), side, solid ? 1 : 3), surf: (s) => (s === M.rib ? tone : undefined) });
      continue;
    }
    const T = outline(q); k.use(tone);
    for (let i = 0; i < 6; i++) { const sg = clipSeg(T[i], T[(i + 1) % 6], s0, GLASS0, s1, GLASS1); if (sg) k.strut(f, sg[0], sg[1], RIB, -deep, -deep + 0.1, true, false, 0.05); }
  }
  // light shelves linking the tips
  k.use(SHELF);
  for (const [a, b] of links(C, s0, s1)) if (Math.min(a[1], b[1]) > GLASS0 + 0.2 && Math.max(a[1], b[1]) < GLASS1 - 0.2) k.strut(f, a, b, RIB * 1.05, -deep, -deep * 0.4, true, false, 0.1);
}

const combOf = (g: Grid, s0: number, s1: number): CombGrid => {
  const t = (s: number) => Math.min(1, Math.max(0, (s - s0) / (s1 - s0))), o = g.comb!;
  return comb(s0 + (o.at ?? 0) - o.flat(0) - g.c, s1 + 12, GLASS0 + B, B, g.c, (s) => o.flat(t(s)), 1);
};
/** The honeycomb's shared edges, each once. */
function* combEdges(C: Comb[]): Generator<[Vec2, Vec2, number]> {
  for (const q of C) {
    const T = q.T;
    yield [T[0], T[1], 0]; yield [T[1], T[2], 1]; yield [T[5], T[0], 5];
  }
}
function combFlat(k: K, f: HeroFrame, G: CombGrid, s0: number, h0: number, s1: number, h1: number, d: number, w: number, surf: HeroSurface = M.rib) {
  if (k.lod === 2) return;
  k.use(surf);
  for (const [a, b] of combEdges(G.cells(h0 - B, h1 + B))) {
    const g = clipSeg(a, b, s0, h0, s1, h1); if (g) k.strut(f, g[0], g[1], w, d - 0.1, d, !k.lod, false, w * 0.25);
  }
}
/** Interlocking honeycomb of shared white ribs over dark glazing. Solid pale facets close the lower corners of some cells. */
function combFacade(k: K, f: HeroFrame, side: number, g: Grid, s0: number, s1: number, far: HeroWindow) {
  const o = g.comb!, G = combOf(g, s0, s1), C = G.cells(GLASS0, GLASS1), deep = g.deep, r = rng('comb' + side);
  const rib = o.sunlit ? RIB_NW : M.rib, cheek = o.sunlit ? CHEEK : CHEEK_END, w = o.sunlit ? RIB * 0.85 : RIB * 1.1;
  const t = (s: number) => Math.min(1, Math.max(0, (s - s0) / (s1 - s0)));
  const inside = (q: Comb) => q.T[5][0] >= s0 - 0.01 && q.T[2][0] <= s1 + 0.01 && q.h - B >= GLASS0 - 0.01 && q.h + B <= GLASS1 + 0.01;
  // facets gather in one stack of each pair, in runs of a few cells
  const solid = (q: Comb) => q.par === 1 && rng(`facet${side}-${q.i}-${Math.floor(q.row / 6)}`).next() < o.solid(t(q.s));
  if (k.lod === 1) {
    k.pane(f, 0, GLASS0, f.len, GLASS1, -0.2, far);
    for (const q of C) {
      if (!inside(q)) continue;
      const T = q.T;
      if (solid(q)) k.use(cheek).poly(f, [T[0], T[1], T[2], T[5]], -0.12);
      else k.use(FRIT_FAR).poly(f, [T[5], T[2], T[3], T[4]], -0.12);
    }
    combFlat(k, f, G, s0, GLASS0, s1, GLASS1, -0.05, w * 1.15, rib);
    return;
  }
  const n = Math.max(1, Math.round(f.len / 4.5)), cw = f.len / n, floors = Math.round((GLASS1 - GLASS0) / FLOOR), gr = gradeOf(side);
  for (let i = 0; i < floors; i++) for (let j = 0; j < n; j++) k.pane(f, j * cw, GLASS0 + i * FLOOR, (j + 1) * cw, GLASS0 + (i + 1) * FLOOR, -deep, { ...officeWin(side, i, j, cw), grade: o.sunlit ? { ...gr.low, chroma: 0.2 } : gr.low, reflect: 0.35, tint: (o.sunlit ? '#323e4c' : '#2a3c56') as Hex });
  for (const q of C) {
    const T = q.T, l = T[0][0], rr = T[1][0], h = q.h;
    if (solid(q)) {
      // the lower half folds out as one pale facet
      const P = clipRect([T[0], T[1], T[2], T[5]], s0, GLASS0, s1, GLASS1);
      if (P.length) k.use(cheek).skin(f, P.map(([s, y]) => [s, y, -deep + 0.04 + ((y - (h - B)) / B) * deep * 0.6] as Vec3));
    }
    if (inside(q)) {
      // the upper lite rakes back from the mid line and catches more sky
      const fl = Math.floor((h - GLASS0) / FLOOR), win = { ...officeWin(side, fl, Math.floor(q.s / cw), rr - l, true), grade: o.sunlit ? { ...gr.up, chroma: 0.2 } : gr.up, reflect: 0.45, tint: (o.sunlit ? '#3e4a58' : '#364c68') as Hex };
      const P = (s: number, y: number) => k.p(f, s, y, -deep + 0.04 + (1 - (y - h) / B) * deep * 0.6);
      k.m.window(P(l, h), P(rr, h), P(rr, h + B), P(l, h + B), win);
      k.m.window(P(l - g.c + 0.03, h), P(l, h), P(l, h + B), P(l - g.c, h + 0.03), { ...win, bars: undefined });
      k.m.window(P(rr, h), P(rr + g.c - 0.03, h), P(rr + g.c, h + 0.03), P(rr, h + B), { ...win, bars: undefined });
    }
  }
  for (const [a, b, i] of combEdges(G.cells(GLASS0 - B, GLASS1 + B))) {
    const sg = clipSeg(a, b, s0, GLASS0, s1, GLASS1); if (!sg) continue;
    const [p, q] = sg, wd = i ? w : w * 1.1, dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
    const nx = (-dy / l) * wd / 2, ny = (dx / l) * wd / 2, ex = (dx / l) * wd * 0.3, ey = (dy / l) * wd * 0.3;
    const R = (v: Vec2, sg2: number, e: number, d: number) => k.p(f, v[0] + nx * sg2 + ex * e, v[1] + ny * sg2 + ey * e, d);
    k.use(o.sunlit ? rib : r.pick(RIBS)).face([R(p, -1, -1, 0), R(q, -1, 1, 0), R(q, 1, 1, 0), R(p, 1, -1, 0)], [f.n[0], 0, f.n[1]]);
    k.use(RIB_SIDE);
    for (const s2 of o.sunlit ? [] : [-1, 1]) k.face([R(p, s2, -1, -deep), R(q, s2, 1, -deep), R(q, s2, 1, 0), R(p, s2, -1, 0)], [f.t[0] * nx * s2, ny * s2, f.t[1] * nx * s2]);
  }
}

interface LatticeOpts { w?: number; d0?: number; d1?: number; origin?: number; base?: number; open?: boolean; fill?: boolean; scale?: number; a?: number; c?: number;
  /** Depth of folded, projecting cells; `foldAt` limits them along the face. */
  fold?: number; foldAt?: (s: number) => boolean; tone?: HeroSurface[]; rib?: HeroSurface;
  /** Shading of a folded cell's flanks: [lower, upper]. */ flank?: [HeroSurface, HeroSurface]; /** Right-hand limit of the ribs at a height. */ limit?: (h: number) => number }
/** Honeycomb ribs over a rectangle, shared with the podium. */
export function lattice(k: K, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, o: LatticeOpts = {}) {
  const sc = o.scale ?? 1, a = (o.a ?? A) * sc, b = B * sc, c = (o.c ?? CP) * sc, px = 4 * a - 2 * c, org = o.origin ?? (s0 + s1) / 2, base = o.base ?? BASE;
  const rib = o.rib ?? M.rib, w = o.w ?? 0.18, d1 = o.d1 ?? 0.15, d0 = o.d0 ?? 0, tones = o.tone ?? GREYS;
  if (k.lod === 2) return;
  for (let row = Math.floor((h0 - base) / b) - 1; base + row * b - b < h1; row++) {
    const off = org + (row & 1 ? px / 2 : 0);
    for (let col = Math.floor((s0 - off) / px) - 1; off + col * px - a < s1; col++) {
      const s = off + col * px, h = base + row * b, T = hex(s, h, a, b, c);
      const folded = !!o.fold && plain(row) && (!o.foldAt || o.foldAt(s));
      if (folded && s - a >= s0 - 0.01 && s + a <= s1 + 0.01 && h - b >= h0 - 0.01 && h + b <= h1 + 0.01) {
        // faceted cell: a raised face with raked flanks
        const r = rng(`fold${Math.round(org)}-${row}-${col}`), q = o.flank ? 1.25 : 1, I = hex(s, h - 0.3 * sc * q, a - 0.3 * sc * q, b - 0.45 * sc * q, c - 0.1 * sc * q), top = d0 + o.fold!;
        k.use(r.pick(tones)).poly(f, I, top);
        for (let i = 0; i < 6; i++) {
          const j = (i + 1) % 6, ms = (T[i][0] + T[j][0]) / 2 - s, mh = (T[i][1] + T[j][1]) / 2 - h;
          k.use(o.flank ? o.flank[mh > 0.1 ? 1 : 0] : tones[(((i + row) % tones.length) + tones.length) % tones.length]).face([k.p(f, T[i][0], T[i][1], d0), k.p(f, T[j][0], T[j][1], d0), k.p(f, I[j][0], I[j][1], top), k.p(f, I[i][0], I[i][1], top)], [f.t[0] * ms + f.n[0] * 2, mh, f.t[1] * ms + f.n[1] * 2]);
        }
        k.use(rib);
        // white ribs trace the upper edges; the lower flanks stay grey
        for (let i = 1; i < 6; i++) k.strut(f, I[i], I[(i + 1) % 6], w * (k.lod ? 1.4 : 1), top, top + 0.05, !k.lod, false, w * 0.3);
        continue;
      }
      if (o.fill && !k.lod) {
        const p = clipRect(T, s0, h0, s1, h1), r = rng(`fill${Math.round(org)}-${row}-${col}-${Math.round(f.o[0])}`);
        if (p.length && area2(p) > 0.2) k.use(r.pick(tones)).ext(f, p, -0.1, plain(row) ? 0.06 : 0, true);
      }
      k.use(rib);
      for (const [p, q] of own(T)) {
        const g = clipSeg(p, q, s0, h0, o.limit ? Math.min(s1, o.limit(Math.min(p[1], q[1]))) : s1, h1); if (!g) continue;
        if (k.lod) k.strut(f, g[0], g[1], w * 1.5, d1, d1, false, !!o.open);
        else if (o.open) k.strut(f, g[0], g[1], w, d0, d1, true, true, w * 0.3);
        else k.round(f, g[0], g[1], w, d0, d1, w * 0.3);
      }
    }
  }
}

/** Crown screen: the bay pattern carries on as open hexagons in solid cladding, cut to the sloping top. */
function crown(k: K, f: HeroFrame, S: Stack[], s0: number, s1: number, t0: number, t1: number, side: number) {
  const L = f.len, m = (t1 - t0) / L, nl = Math.hypot(m, 1), top = Math.max(t0, t1);
  if (k.lod === 2) { k.use(M.grey).poly(f, [[0, GLASS1], [L, GLASS1], [L, t1 - 3], [0, t0 - 3]], -0.3); return; }
  const cut = (p: Vec2[]) => { const q = clipRect(p, 0.3, GLASS1, L - 0.3, top); return q.length ? clipRing(q, 0, t0 - 0.4, m / nl, -1 / nl) : q; };
  const C = stackCells(S, GLASS1, top).map((col, i) => col.filter((q) => q.h >= GLASS1).map((q) => {
    const room = Math.min(i ? (q.s - S[i - 1].s) / 2 : q.s - 0.3, i < S.length - 1 ? (S[i + 1].s - q.s) / 2 : L - 0.3 - q.s) - 0.1;
    return q.a > room ? { ...q, a: room, c: Math.min(q.c, room * 0.6) } : q;
  }));
  const r = rng('crown' + side);
  // The cladding is laid in horizontal strips between the openings of each stack.
  S.forEach((q, i) => {
    const x0 = i ? (S[i - 1].s + q.s) / 2 : 0.3, x1 = i < S.length - 1 ? (S[i + 1].s + q.s) / 2 : L - 0.3;
    const fill = (p: Vec2[]) => { const c = cut(p); if (c.length >= 3 && area2(c) > 0.05) k.use(r.pick(CROWN)).poly(f, c, -0.25); };
    let y = GLASS1;
    for (const c of C[i]) {
      if (c.h - B > y + 0.01) fill([[x0, y], [x1, y], [x1, c.h - B], [x0, c.h - B]]);
      const T = outline(c);
      fill([[x0, c.h - B], T[0], T[5], [x0, c.h]]); fill([[x0, c.h], T[5], T[4], [x0, c.h + B]]);
      fill([T[1], [x1, c.h - B], [x1, c.h], T[2]]); fill([T[2], [x1, c.h], [x1, c.h + B], T[3]]);
      y = c.h + B;
      // louvred plant screen behind each opening
      const o = cut(T);
      if (o.length >= 3) k.use(k.lod ? M.greyDark : i >= S.length - 2 && side === 0 && c.h > GLASS1 + FLOOR ? M.louvreDark : CROWN_SCREEN).poly(f, o, -0.7);
      if (!k.lod && o.length === 6 && area2(o) > area2(T) - 0.05) k.use(M.greyDark).rim(f, T, -0.7, -0.25, true);
    }
    if (y < top) fill([[x0, y], [x1, y], [x1, top], [x0, top]]);
  });
  chain(k, f, C, s0, GLASS1, s1, top, -0.15, 0.22, { cut: ([s, h]) => h < t0 + m * s - 0.5 });
}

interface FaceOpts { g: Grid; t0: number; t1: number; r0: number; r1: number; lit?: 'left' | 'right';
  /** Ranges along the face at deck level that are open or clad; neither on the raked end. */ open?: [number, number]; clad?: [number, number] }
function face(k: K, f: HeroFrame, side: number, o: FaceOpts) {
  const L = f.len, { g, t0, t1, r0, r1 } = o, inset = 0.6 + BAND + 0.3;
  const s0 = o.lit === 'left' ? inset : 0.6, s1 = o.lit === 'right' ? L - inset : L - 0.6, S = stacks(g, s0, s1);
  facade(k, f, side, g, S, s0, s1);
  // solid band over the sky deck, carrying the same pattern
  const b0 = o.lit === 'right' ? KINK / 2 : 0, b1 = o.lit === 'left' ? L - KINK / 2 : L;
  k.use(CROWN[0]).rect(f, b0, o.open ? SKY1 : K1 - 1, b1, GLASS0, -0.1);
  if (o.open && g.comb) combFlat(k, f, combOf(g, s0, s1), Math.max(s0, b0 + 0.3), SKY1, Math.min(s1, b1 - 0.3), GLASS0, 0.0, 0.22);
  else if (o.open) chain(k, f, stackCells(S, SKY1, GLASS0), Math.max(s0, b0 + 0.3), SKY1, Math.min(s1, b1 - 0.3), GLASS0, 0.02, 0.2);
  if (k.lod < 2) k.use(M.white).bev(f, 0, GLASS0 - 0.12, -g.deep, L, GLASS0 + 0.12, 0.12, LEDGE);
  if (o.clad) {
    const [a, b] = o.clad;
    k.use(M.grey).rect(f, a, DECK, b, SKY1, -0.1);
    lattice(k, f, a, DECK, b, SKY1, { scale: 0.7, a: 2.9, c: 1.3, origin: L / 2, fill: true, fold: 0.3, w: 0.14, rib: RIB_NW });
  }
  if (o.open) {
    const [o0, o1] = o.open;
    if (k.lod < 2) {
      k.use(M.white).bev(f, o0, SKY1 - 0.3, -0.8, o1, SKY1 + 0.2, 0.15, LEDGE);
      // two rows of open hexagons with a horizontal member between them
      const hh = (SKY1 - DECK) / 4, mid = DECK + 2 * hh, n = Math.max(1, Math.round((o1 - o0) / 8)), p = (o1 - o0) / n, a = p * 0.36, c = 1.3;
      const seg = (u: Vec2, v: Vec2) => { const g2 = clipSeg(u, v, o0, DECK, o1, SKY1); if (g2) k.strut(f, g2[0], g2[1], k.lod ? 0.35 : 0.22, -0.5, k.lod ? -0.5 : 0.05, !k.lod, true, k.lod ? 0 : 0.08); };
      k.use(M.white);
      for (let i = 0; i < n; i++) for (const h of [mid - hh, mid + hh]) {
        const s = o0 + (i + 0.5) * p, T = hex(s, h, a, hh, c);
        for (let j = 0; j < 6; j++) if (j !== 3 && j !== 0) seg(T[j], T[(j + 1) % 6]);
        seg([i ? s - p + a : o0, h], [s - a, h]);
        if (i === n - 1) seg([s + a, h], [o1, h]);
      }
      k.box(f, o0, mid - 0.18, -0.6, o1, mid + 0.18, 0.1, LEDGE | BACK);
      for (let i = 1; i < n; i += 2) { const s = o0 + i * p; k.bev(f, s - 0.45, DECK, -3.2, s + 0.45, SKY1, -2.3, FIN | BACK, 0.08); }
    } else k.pane(f, o0, DECK, o1, SKY1, -0.5, { room: 'lobby', tint: '#3a4048', lit: 0.6, kelvin: 3200, reflect: 0.3, cell: [7, 7.5], litShare: 0.7, frame: [0.2, 0.1], frameColor: '#8a8a88' });
    if (!k.lod) {
      k.use(M.rail).rect(f, o0, DECK, o1, DECK + 1.2, -0.7);
      k.use(M.steel).box(f, o0, DECK + 1.2, -0.75, o1, DECK + 1.27, -0.65, LEDGE);
      const r = rng('sky' + side); for (let s = o0 + 6; s < o1 - 4; s += r.range(9, 18)) shrub(k, xz(f, s, -1.6), DECK, r.range(0.7, 1.05));
    }
  }
  crown(k, f, S, s0, s1, t0, t1, side);
  // white frame with rounded shoulders
  const seg = k.lod ? 3 : 8;
  const path = slope(0.3, L - 0.3, DECK, t0 - 0.3, t1 - 0.3, r0, r1, seg);
  // beside a chamfer the frame stops at the kink
  if (o.lit === 'left' || !o.open) path[path.length - 1] = [L - 0.3, K1];
  if (o.lit === 'right' || !o.open) path[0] = [0.3, K1];
  k.use(FRAME_LIT).ribbon(f, path, k.lod === 2 ? 1.1 : 0.6, -1.0, 0.25, k.lod < 2, k.lod === 0, 0.08);
  if (o.lit) {
    // a louvred band climbs the south-west edge and runs along the top; it glows warm white at night
    const bw = BAND, c = 0.6 + bw / 2, p = slope(c, L - c, DECK, t0 - c, t1 - c, Math.max(0.5, r0 - c + 0.3), Math.max(0.5, r1 - c + 0.3), seg);
    const run = o.lit === 'left' ? p.slice(0, -1) : p.slice(1);
    k.use(k.lod ? M.chamferLitFar : M.chamferLit).ribbon(f, run, bw, -0.9, 0.2, k.lod < 2);
    if (k.lod < 2) {
      const i = 0.6 + bw + 0.15, q = slope(i, L - i, DECK, t0 - i, t1 - i, Math.max(0.4, r0 - i + 0.3), Math.max(0.4, r1 - i + 0.3), seg);
      k.use(M.white).ribbon(f, o.lit === 'left' ? q.slice(0, -1) : q.slice(1), 0.3, -0.9, 0.28, !k.lod);
    }
  }
  if (k.lod < 2) k.use(CROWN[0]).box(f, 0.5, GLASS1 - 0.1, -0.8, L - 0.5, GLASS1 + 0.1, -0.2, FRONT | TOP);
}

/** Continuous louvred chamfer that kinks inward below the glazing and runs on down the podium. */
function chamfer(k: K, v: number, sg: number) {
  const P = (du: number, h: number, end: number): Vec3 => end ? k.w(OU1 + du, h, v - sg * OCH) : k.w(OU1 - OCH + du, h, v);
  const n = F(OU1 - OCH, v, OU1, v - sg * OCH).n, hint: Vec3 = sg > 0 ? [n[0], 0, n[1]] : [-n[0], 0, -n[1]];
  const st: [number, number][] = k.lod === 2 ? [[-KINK, 5.6], [-KINK, K0], [0, K1], [0, TOPH]]
    : [[-KINK, 5.6], ...Array.from({ length: 7 }, (_, i): [number, number] => { const t = i / 6; return [-KINK * (1 - t * t * (3 - 2 * t)), lerp(K0, K1, t)]; }), [0, TOPH]];
  for (let i = 0; i < st.length - 1; i++) {
    const [a, ha] = st[i], [b, hb] = st[i + 1];
    k.use(k.lod ? M.chamferFar : M.chamfer).face([P(a, ha, 0), P(a, ha, 1), P(b, hb, 1), P(b, hb, 0)], hint);
    if (k.lod < 2) for (const e of [0, 1]) k.use(M.white).bar(P(a, ha, e), P(b, hb, e), 0.45);
  }
  if (!k.lod) { k.use(M.greyDark); for (let h = GLASS0 + 2; h < GLASS1; h += FLOOR * 2) k.bar(P(0, h, 0), P(0, h, 1), 0.1, 3); }
}

// South-east: bays widen toward the north-east and their rows drift in a slow wave.
const SE_G: Grid = { deep: 0.6, c: 1.3, stacks: [[0.8, 0.8, 0], [0.82, 0.8, 0.5], [0.88, 0.8, 1.2], [0.96, 0.78, 1.8], [1.04, 0.78, 1.8], [1.12, 0.76, 1.1], [1.2, 0.76, 0.4], [1.24, 0.76, 0]] };
// North-west: a dense honeycomb in front of the core between sparser transition zones.
const core = (t: number) => Math.min(1, Math.max(0, 1 - Math.abs(t - 0.55) * 2.4));
const NW_G: Grid = { deep: 0.3, c: 1.3, comb: { flat: (t) => lerp(4.4, 2.8, core(t)), solid: (t) => LOOK.facet * (0.4 + core(t)), sunlit: true }, stacks: [[1.25, 0.7, 0], [1.2, 0.75, 2], [1.05, 0.9, 0], [0.9, 1.12, 2], [0.9, 1.12, 0], [0.9, 1.12, 2], [0.9, 1.12, 0], [0.9, 1.12, 2], [1.05, 0.9, 0], [1.2, 0.75, 2]] };
const NE_G: Grid = { deep: 0.7, c: 1.2, stacks: [[1, 0.85, 0], [1, 0.85, 2], [1, 0.85, 0]], skip: (i, fl) => fl > 14 || (fl + i) % 5 === 4 };
// South-west: an even honeycomb with a whole cell beside the north-west corner.
const SW_G: Grid = { deep: 0.4, c: 1.3, comb: { flat: () => 2.6, solid: (t) => (t > 0.25 ? LOOK.facet * 0.6 : 0), at: 0.6 }, stacks: [[1, 1.1, 2], [1, 1.1, 0], [1, 1.1, 2], [1, 1.1, 0]] };

export function office(k: K) {
  const se = SE(OU0, OU1 - OCH, OV1), ne = NE(OU1, OV0 + OCH, OV1 - OCH), nw = NW(OU0, OU1 - OCH, OV0), sw = SW(OU0, OV0, OV1);
  face(k, se, 0, { g: SE_G, t0: TOPL, t1: TOPH, r0: 4, r1: 1.5, lit: 'left', open: [0.4, se.len - KINK] });
  face(k, nw, 2, { g: NW_G, t0: TOPH, t1: TOPL, r0: 1.5, r1: 4, lit: 'right', open: [24, nw.len - 0.4], clad: [KINK, 24] });
  face(k, ne, 1, { g: NE_G, t0: TOPH, t1: TOPH, r0: 1.5, r1: 1.5 });
  face(k, sw, 3, { g: SW_G, t0: TOPL, t1: TOPL, r0: 4, r1: 4, open: [0.4, sw.len - 0.4] });
  chamfer(k, OV1, 1); chamfer(k, OV0, -1);

  // raked honeycomb underside at the north-east end, over a clad base
  const base = NE(OLOW, OV0 + OCH, OV1 - OCH), L = base.len, END_G = { a: 2.8, c: 1.4, px: 8.4 };
  k.use(M.greyDark).rect(base, 0, DECK, L, K0, 0);
  lattice(k, base, 0, DECK, L, K0, { a: END_G.a, c: END_G.c, w: 0.18, d1: 0.2 });
  const R = (s: number, t: number) => k.p(base, s, lerp(K0, K1, t), KINK * t);
  const hint: Vec3 = [base.n[0], -0.75, base.n[1]];
  k.use(M.greyDark).face([R(0, 0), R(L, 0), R(L, 1), R(0, 1)], hint);
  if (k.lod < 2) {
    k.use(M.rib);
    const len = Math.hypot(KINK, K1 - K0);
    for (const c of cells(0, L, GLASS0, GLASS0 + len, L / 2, END_G.a, END_G.px)) for (const [p, q] of own(hex(c.s, c.h, END_G.a, B, END_G.c))) {
      const sg = clipSeg(p, q, 0, GLASS0, L, GLASS0 + len); if (!sg) continue;
      const [A0, A1] = sg.map(([s, h]) => k.p(base, s, lerp(K0, K1, (h - GLASS0) / len) - 0.05, KINK * ((h - GLASS0) / len) + 0.06));
      k.bar(A0, A1, 0.2, 3);
    }
  }
  // fill the wedges between the band and the kinked chamfers
  for (const [v, sg] of [[OV1, 1], [OV0, -1]] as const) {
    const fr = sg > 0 ? SE(OU0, OU1, v) : NW(OU0, OU1, v), x = (u: number) => (sg > 0 ? u - OU0 : OU1 - u);
    k.use(M.grey).poly(fr, [[x(OLOW - OCH), K0], [x(OU1 - OCH), K1], [x(OLOW - OCH), K1]], -0.12);
  }

  const core: Vec2[] = [[OU0 + 1.3, OV0 + 1.3], [OU1 - OCH, OV0 + 1.3], [OU1 - 1.3, OV0 + OCH], [OU1 - 1.3, OV1 - OCH], [OU1 - OCH, OV1 - 1.3], [OU0 + 1.3, OV1 - 1.3]];
  k.use(M.roof).cap(core, GLASS1);
  k.use(M.soffit).flat(OU0 + 0.5, OV0 + 0.5, OLOW - OCH, OV1 - 0.5, SKY1, true);
  // corner infill where two frames meet
  if (k.lod < 2) for (const v of [OV0, OV1]) k.use(M.chamferFar).block(OU0 + 0.1, v === OV0 ? v + 0.1 : v - 1.3, OU0 + 1.3, v === OV0 ? v + 1.3 : v - 0.1, SKY1, GLASS1, FIN | BACK);
  // sky-deck core, set toward Shenton Way to leave room for the lap pool
  const cu0 = OU0 + 10, cu1 = 62, cv0 = OV0 + 6, cv1 = 4;
  [SE(cu0, cu1, cv1), NW(cu0, cu1, cv0), NE(cu1, cv0, cv1), SW(cu0, cv0, cv1)].forEach((f, i) => {
    if (k.lod === 2) return;
    if (i === 1) k.pane(f, 0, DECK, f.len, SKY1, 0, { room: 'lobby', tint: '#3a4248', lit: 0.5, kelvin: 3400, reflect: 0.35, cell: [6, 7.5], litShare: 0.7, seed: 70 + i, bars: [4, 1], frameColor: '#3a3c40' });
    else {
      k.use(M.greyDark).rect(f, 0, DECK, f.len, SKY1, 0);
      k.pane(f, 1, DECK, f.len - 1, DECK + 4, 0.05, { room: 'lobby', tint: '#3a4248', lit: 0.6, kelvin: 3200, reflect: 0.35, cell: [6, 4], litShare: 0.8, seed: 70 + i, bars: [4, 1], frameColor: '#3a3c40' });
      if (!k.lod) { k.use(M.dark); for (let s = 1; s < f.len - 1; s += 2.4) k.box(f, s, DECK + 4.5, 0, s + 1.2, SKY1 - 1 - ((Math.round(s) % 3) * 1.5), 0.12, FIN | TOP | BOT); }
    }
  });
  if (!k.lod) {
    for (let u = OU0 + 10; u < 60; u += 16) for (const v of [OV0 + 3, 9]) k.light(k.w(u, SKY1 - 2, v), '#ffd6a8', 1.1, 14, { spill: false });
    const r = rng('decklamps'); for (let u = OU0 + 4; u < 60; u += 5) for (const v of [OV0 + 3, 9]) k.use(r.pick(LAMPS)).flat(u, v, u + 2.5, v + 0.2, SKY1 - 0.05, true);
  }
  // roof plant inside the crown
  if (k.lod < 2) {
    k.use(M.louvre).block(OU0 + 14, -6, OU1 - 16, 6, GLASS1, GLASS1 + 3, FIN | BACK);
    k.use(M.roof).flat(OU0 + 14, -6, OU1 - 16, 6, GLASS1 + 3);
    for (let i = 0; i < 5; i++) {
      const u = OU0 + 24 + i * 6;
      k.use(M.plant).block(u, -3, u + 4, 3, GLASS1 + 3, GLASS1 + 4.8);
      if (!k.lod) k.use(M.dark).cyl(xz(SE(u + 2, u + 3, 0), 0), 1.4, GLASS1 + 4.8, GLASS1 + 5.3, 12);
    }
    if (!k.lod) {
      k.use(M.alu).block(OU0 + 16, 4, OU1 - 18, 5, GLASS1 + 3, GLASS1 + 3.7);
      k.use(M.plant).block(OU0 + 5, 4, OU0 + 11, 8, GLASS1, GLASS1 + 2.4).block(OU1 - 14, -8, OU1 - 7, -4, GLASS1, GLASS1 + 1.8);
    }
    k.use(M.frame);
    for (let u = OU0 + 8; u < OU1 - 6; u += 8) {
      const t = crownAt(u);
      k.block(u, OV0 + 0.8, u + 0.3, OV1 - 0.8, t - 1.4, t - 1.0, LEFT | RIGHT | TOP | BOT);
      if (!k.lod) { k.bar(k.w(u, GLASS1, OV0 + 6), k.w(u, t - 1.2, OV0 + 1), 0.25); k.bar(k.w(u, GLASS1, OV1 - 6), k.w(u, t - 1.2, OV1 - 1), 0.25); }
    }
    k.bar(k.w(OU0 + 1, crownAt(OU0) - 1.2, 0), k.w(OU1 - 1, TOPH - 1.2, 0), 0.35);
  }
  for (const [u, v] of [[OU0 + 4, OV0], [OU1 - OCH, OV0], [OU0 + 4, OV1]]) k.use(M.red).block(u - 0.25, v - 0.25, u + 0.25, v + 0.25, crownAt(u), crownAt(u) + 0.5, 31);
}
