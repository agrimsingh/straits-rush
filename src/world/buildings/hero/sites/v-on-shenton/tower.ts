// The 237 m residential tower: two slabs of shifting faceted balconies between white zigzag fins.
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import type { Hex, Vec2 } from '../../../core/types';
import { AMBER, BACK, BOT, CHAMFER, CHAMFER_LIT, coat, DECK, dim, FIN, FRONT, glint, hex, HOME_GLASS, K, L0, LEDGE, LEFT, lerp, LOOK, M, NE, NW, RIGHT, rng, SE, shrub, SLAB_TONES, slope, SW, tiled, tone, TOP, xz } from './kit';

const FL = 3.5, REC = 1.5, REFL = 0.5;
export const RV0 = -12, RV1 = 13;
/** [first floor level, floors] */
const B0 = 33, G1 = B0 + 15 * FL, B1 = G1 + 8, G2 = B1 + 9 * FL, B2 = G2 + 8;
const BLOCKS: [number, number][] = [[B0, 15], [B1, 9], [B2, 20]];
const GARDENS: [number, number][] = [[DECK, B0], [G1, B1], [G2, B2]];
const ROOF = B2 + 20 * FL, EDGE = 0.32;

type Kind = 'flat' | 'bal' | 'hex' | 'slot' | 'ledge' | 'cell' | 'strip' | 'gap';
type Col = [Kind, number];

function homeWin(key: string, fl: number, col: number, w: number, deep = false): HeroWindow {
  const cl = rng(`hc${key}-${Math.floor((fl + col) / 2)}-${col}`), r = rng(`h${key}-${fl}-${col}`);
  // warm homes, a few neighbours lit together
  const on = rng(`hl${key}-${fl}-${col >> 1}`).next() < 0.4 ? r.chance(0.75) : r.chance(0.2);
  const kelvin = r.pick([2900, 3000, 3000, 3200, 3200, 3400, 3600]);
  const blind = cl.next() < 0.3 ? cl.pick([0.3, 0.5, 0.7]) : 0;
  return { room: r.chance(0.8) ? 'home' : 'hotel', ...glint(HOME_GLASS, REFL, r), lit: on ? +r.range(0.35, 0.7).toFixed(1) : 0, kelvin, blind: +blind.toFixed(1), seed: r.int(1, 3000), depth: 5,
    bars: [Math.max(1, Math.round(w / 1.5)), 1], frameColor: '#4a5058', grade: deep ? DEEP_GRADE : FLAT_GRADE };
}
const FLAT_GRADE = { gain: LOOK.home, chroma: 0.25, steady: 0.55, bar: 0.06 };
const DEEP_GRADE = { gain: LOOK.home * 0.95, chroma: 0.25, steady: 0.55, bar: 0.06, recess: [0, 1.0] as [number, number] };
const farWin = (seed: number, frame: [number, number] = [0.08, 0.22], frameColor: Hex = '#55585c'): HeroWindow => ({ room: 'home', tint: HOME_GLASS, reflect: REFL, lit: 0.6, kelvin: 3000, blind: 0.35, cell: [4.5, FL], litShare: 0.4, seed, frame, frameColor, bars: [3, 1], grade: { gain: LOOK.home, chroma: 0.2, steady: 0.4, bar: 0.07 } });

/** Balustrades of close vertical slats or horizontal louvres. */
const SLATS = tiled('slats', tone('#a4a8ad', LOOK.tower), { bounce: LOOK.towerLift * 1.3, age: 0, metal: 0 });
const LOUV = tiled('louv', tone('#a8aaad', LOOK.tower), { bounce: LOOK.towerLift * 1.3, age: 0, metal: 0 });
const SLATS_LIT: HeroSurface = { ...SLATS, glow: 0.3, glowColor: '#ffdcb8' }, LOUV_LIT: HeroSurface = { ...LOUV, glow: 0.3, glowColor: '#ffdcb8' };
const RAIL_FAR = coat(tone('#80848a', LOOK.tower), 0.6, 0, { bounce: LOOK.towerLift, glow: 0.08, glowColor: '#ffd6aa' });
const SPANDREL = coat('#3a4048', 0.5, 0.1, { detail: 0.2, wear: 0.05 });
const REVEAL = coat('#5c5f63', 0.6, 0, { detail: 0.3, bounce: LOOK.towerLift * 0.8 });
const RAIL_H = 1.0;

/** Slab and balustrade over a plan running left to right. */
function deck(q: K, P: Vec2[], edge: number, rail: HeroSurface, h = 0) {
  q.use(M.slab).plan(L0, P, h, h + edge, { skip: P.length - 1 });
  q.use(M.under).face(P.map(([s, d]) => q.p(L0, s, h, d)), [0, -1, 0]);
  q.use(M.grey).face(P.map(([s, d]) => q.p(L0, s, h + edge, d)), [0, 1, 0]);
  q.use(rail); let u = 0;
  for (let i = 0; i < P.length - 1; i++) { q.strip(L0, P[i], P[i + 1], h + edge, h + edge + RAIL_H, u); u += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); }
}

/** The eight-unit stack of the real tower: [share of the bay the balcony fills, side it leans to, louvred]. */
const STACK: [number, number, number][] = [[0.98, 0, 0], [0.8, 1, 1], [0.95, 0, 0], [0.84, -1, 1], [0.98, 0, 0], [0.82, 1, 0], [0.94, 0, 1], [0.8, -1, 1]];
const unit = (i: number, ph: number) => STACK[(i + ph * 3) % 8];
function extent(w: number, i: number, ph: number): [number, number] {
  const [fill, lean] = unit(i, ph), room = w - 0.6, bw = Math.max(Math.min(room, 2.6), room * fill), free = room - bw;
  const a = 0.3 + free / 2 + lean * free * 0.4; return [a, a + bw];
}

/** One storey of a balcony stack: glazing behind a faceted slab and a slatted balustrade. */
function balcony(k: K, w: number, i: number, ph: number, proj: number) {
  const t = (i + ph * 3) % 8;
  return k.mod(`bal${w.toFixed(2)}-${t}-${proj}`, (q) => {
    q.pane(L0, 0, 0.3, w, FL, -REC, { room: 'home', lit: 0 });
    q.use(SPANDREL).rect(L0, 0, 0, w, 0.3, -REC);
    q.use(M.slab).rect(L0, 0, 0, w, 0.25, -REC + 0.05);
    const [a, b] = extent(w, i, ph), c = Math.min(1.3, (b - a) * 0.24), d1 = -REC + proj;
    deck(q, [[a, -REC], [a + c, d1], [b - c, d1], [b, -REC]], EDGE, unit(i, ph)[2] ? LOUV : SLATS);
  });
}

const THINGS: Hex[] = ['#6f675c', '#8a8478', '#5d6466', '#7a6a5a', '#a39d90'];
/** Residents' belongings on a balcony: chairs and a table, potted plants, or a lounger. */
function belongings(k: K, v: number) {
  return k.mod('thing' + v, (q) => {
    const fab: HeroSurface = { mat: 'fabric', tint: THINGS[v] }, wood: HeroSurface = { mat: 'timber', tint: '#6e5c4a', rough: 0.7 }, pot = coat(v & 1 ? '#55524e' : '#8c7f70', 0.7, 0);
    const plant = (x: number, z: number, s: number) => {
      q.use(pot).box(L0, x - 0.2, 0, z - 0.2, x + 0.2, 0.45, z + 0.2, FIN | TOP);
      q.use({ mat: 'foliage', tint: '#4a5c3a', ao: 1.4 }).loft([[-0.15, -0.15], [0.15, -0.15], [0.15, 0.15], [-0.15, 0.15]].map(([a, b]) => [x + a, 0.45, z + b]), [[-0.35, -0.3], [0.3, -0.35], [0.35, 0.3], [-0.3, 0.35]].map(([a, b]) => [x + a * s, 0.45 + 0.6 * s, z + b * s]));
      q.face([[x - 0.35 * s, 0.45 + 0.6 * s, z - 0.3 * s], [x + 0.3 * s, 0.45 + 0.6 * s, z - 0.35 * s], [x + 0.35 * s, 0.45 + 0.6 * s, z + 0.3 * s], [x - 0.3 * s, 0.45 + 0.6 * s, z + 0.35 * s]], [0, 1, 0]);
    };
    if (v < 2) {
      q.use(wood).box(L0, -0.3, 0.6, -0.3, 0.3, 0.66, 0.3, FIN | TOP).box(L0, -0.05, 0, -0.05, 0.05, 0.6, 0.05, FIN);
      q.use(fab); for (const x of [-0.75, 0.75]) q.box(L0, x - 0.25, 0.1, -0.25, x + 0.25, 0.42, 0.25, FIN | TOP).box(L0, x + Math.sign(x) * 0.22 - 0.05, 0.42, -0.25, x + Math.sign(x) * 0.22 + 0.05, 0.8, 0.25, FIN | TOP);
      if (v) plant(1.5, -0.2, 1);
    } else if (v < 4) { plant(-0.6, 0, 1.2); plant(0.3, 0.1, 0.8); if (v === 3) plant(1.0, -0.1, 1); }
    else { q.use(fab).box(L0, -0.9, 0.1, -0.35, 0.9, 0.42, 0.35, FIN | TOP).box(L0, -0.9, 0.42, -0.35, 0.9, 0.75, -0.2, FIN | TOP); plant(1.4, 0, 0.9); }
  });
}
const vary = (i: number, lit: boolean) => (s: HeroSurface): Partial<HeroSurface> | void => {
  if (s === M.slab) return SLAB_TONES[i];
  if (lit && s === SLATS) return SLATS_LIT;
  if (lit && s === LOUV) return LOUV_LIT;
};

/** One storey of flat glazing over a pale floor band. */
function flatBay(k: K, w: number, band = 0.4) {
  return k.mod(`flat${w.toFixed(2)}-${band}`, (q) => {
    q.pane(L0, 0, band, w, FL, -0.5, { room: 'home', lit: 0 });
    q.use(M.white).box(L0, 0, 0, -0.5, w, band, -0.38, LEDGE);
    q.use(SPANDREL).rect(L0, 0, FL - 0.45, w, FL, -0.48);
  });
}

/** Stack of hexagonal cells on the south-west end, in storeys. */
const HEXES = [1, 1, 2, 1, 1, 2, 1, 1, 1, 2];
/** Width of the pale margin beside the hexagonal cells. */
const MARGIN = 1.9;
/** Hexagonal cell of one or two storeys, set in a solid pale margin. */
function hexBay(k: K, w: number, n: number) {
  return k.mod(`hex${w.toFixed(2)}-${n}`, (q) => {
    const H = n * FL, m = H / 2, c = n > 1 ? 1.2 : 0.6, x0 = MARGIN, x1 = w - 0.12, e = 0.16;
    for (let i = 0; i < n; i++) q.pane(L0, x0 - 0.1, i * FL, w, (i + 1) * FL, -0.5, { room: 'home', lit: 0 });
    if (n > 1) q.use(SPANDREL).rect(L0, x0, FL - 0.3, x1, FL + 0.3, -0.48);
    const T = hex((x0 + x1) / 2, m, (x1 - x0) / 2, m - e, c);
    q.use(M.white).rect(L0, 0, 0, w, e, -0.36).rect(L0, 0, H - e, w, H, -0.36);
    q.poly(L0, [[0, e], T[0], T[5], [0, m]], -0.36).poly(L0, [[0, m], T[5], T[4], [0, H - e]], -0.36);
    q.poly(L0, [T[1], [w, e], [w, m], T[2]], -0.36).poly(L0, [T[2], [w, m], [w, H - e], T[3]], -0.36);
    q.rim(L0, T, -0.5, -0.36, true);
  });
}
/** Narrow gap beside the hexagonal cells, crossed by a short bar every floor. */
function gapBay(k: K, w: number) {
  return k.mod(`gap${w.toFixed(2)}`, (q) => {
    q.pane(L0, 0, 0, w, FL, -0.6, { room: 'home', lit: 0 });
    q.use(SPANDREL).rect(L0, 0, 0, w, 0.7, -0.58);
    q.use(M.white).box(L0, 0, FL / 2 - 0.1, -0.6, w * 0.75, FL / 2 + 0.1, -0.45, LEDGE);
  });
}
/** Taller cell closing the top of a block: a deep terrace under a heavy slab. */
function duplex(k: K, w: number) {
  return k.mod(`dup${w.toFixed(2)}`, (q) => {
    q.pane(L0, 0, 0.4, w, FL, -REC, { room: 'home', lit: 0 }); q.pane(L0, 0, FL, w, 2 * FL, -REC, { room: 'home', lit: 0 });
    q.use(SPANDREL).rect(L0, 0, 0, w, 0.4, -REC).rect(L0, 0, FL - 0.2, w, FL + 0.2, -REC + 0.03);
    const P: Vec2[] = [[0.4, -REC], [1.3, 0.4], [w - 1.3, 0.4], [w - 0.4, -REC]];
    deck(q, P, 0.5, LOUV);
    q.use(M.slab).plan(L0, P, 2 * FL - 0.5, 2 * FL, { skip: 3 });
    q.use(M.under).face(P.map(([s, d]) => q.p(L0, s, 2 * FL - 0.5, d)), [0, -1, 0]);
    // kinked haunches where the fins meet the slabs
    q.use(M.white);
    for (const [s, g] of [[0.3, 1], [w - 0.3, -1]]) {
      q.ribbon(L0, [[s + g * 1.3, 0.4], [s + g * 0.2, 2.2], [s + g * 0.2, 2 * FL - 2.1], [s + g * 1.2, 2 * FL - 0.4]], [0.4, 0.7, 0.5, 0.4], -0.6, 0.25, true);
    }
  });
}
/** Narrow balcony projecting from flat glazing beside a zigzag fin. */
function ledge(k: K, w: number, i: number) {
  const t = i % 4;
  return k.mod(`ledge${w.toFixed(2)}-${t}`, (q) => {
    q.pane(L0, 0, 0, w, FL, -0.5, { room: 'home', lit: 0 });
    const inset = [0.25, 0.7, 0.35, 0.6][t], a = inset, b = w - inset, c = 0.5;
    deck(q, [[a, -0.5], [a + c, 0.7], [b - c, 0.7], [b, -0.5]], 0.36, t & 1 ? LOUV : SLATS);
  });
}
/** Flat glazing banded every two floors. */
function cellBay(k: K, w: number) {
  return k.mod(`cell${w.toFixed(2)}`, (q) => {
    q.pane(L0, 0, 0.4, w, FL, -0.5, { room: 'home', lit: 0 }); q.pane(L0, 0, FL, w, 2 * FL, -0.5, { room: 'home', lit: 0 });
    q.use(M.white).box(L0, 0, 0, -0.5, w, 0.45, -0.3, LEDGE);
    q.use(SPANDREL).rect(L0, 0, FL - 0.35, w, FL + 0.35, -0.46);
  });
}
const VENT_LIT = tiled('vent', '#5a5c60', { glow: 1.8, glowColor: AMBER, age: 0, metal: 0, bounce: 0.2 });
const VENT_LIT_FAR = coat('#5a5c60', 0.6, 0.1, { glow: 1.8, glowColor: AMBER });

function layout(cols: Col[], len: number): { kind: Kind; s0: number; w: number }[] {
  const tot = cols.reduce((s, c) => s + c[1], 0); let s = 0;
  return cols.map(([kind, w]) => { const o = { kind, s0: s, w: (w / tot) * len }; s += o.w; return o; });
}

/** Zigzag fin through `n` floors: it kinks at every floor and opens into a diamond every four. */
function fin(k: K, f: HeroFrame, s: number, h0: number, n: number, ph: number) {
  const pts: Vec2[] = [], ws: number[] = [];
  for (let i = 0; i <= n; i++) {
    const j = (i + ph) % 4;
    pts.push([s + (j & 1 ? 0.4 : -0.4), h0 + i * FL]); ws.push(j === 1 ? 1.1 : j === 3 ? 0.6 : 0.32);
  }
  if (k.lod === 1) { k.use(M.white).ribbon(f, pts.filter((_, i) => i % 2 === 0 || i === n).map(([x, y], i) => [x + (i & 1 ? 0.8 : 0), y] as Vec2), 0.75, -0.2, -0.2, false); return; }
  const d0 = k.grade ? -0.5 : -0.7;
  k.use(M.whiteLit).ribbon(f, pts, ws, d0, k.grade ? 0.05 : 0.2, true);
  k.use(REVEAL).box(f, s - 0.15, h0, -REC, s + 0.15, h0 + n * FL, d0 + 0.05, LEFT | RIGHT);
}
/** Sawtooth edge between a balcony stack and flat glazing; `g` points toward the glazing. */
function teeth(k: K, f: HeroFrame, s: number, h0: number, n: number, g: number) {
  const pts: Vec2[] = [];
  for (let i = 0; i <= n; i++) pts.push([s + (i & 1 ? g * 0.45 : -g * 0.2), h0 + i * FL]);
  if (k.lod === 1) { k.use(M.white).rect(f, s - 0.3, h0, s + 0.3, h0 + n * FL, -0.2); return; }
  k.use(M.white);
  k.ribbon(f, pts, pts.map((_, i) => (i & 1 ? 0.7 : 0.32)), k.grade ? -0.4 : -0.6, 0.05, true);
}

function block(k: K, f: HeroFrame, cols: Col[], h0: number, n: number, key: string, seed: number) {
  const h1 = h0 + n * FL, L = layout(cols, f.len);
  if (k.lod === 2) { k.pane(f, 0, h0, f.len, h1, -0.4, farWin(seed, [0.08, 0.3], '#7a7d82')); return; }
  const g0 = Math.round((h0 - 33) / FL);
  L.forEach((c, ci) => {
    const s1 = c.s0 + c.w, ph = (ci + seed) % 4;
    const top = c.kind === 'bal' ? n - 2 : n;
    if (c.kind === 'slot') {
      // ventilation slot beside the core, lit amber at night
      if (k.lod) { k.use(VENT_LIT_FAR).rect(f, c.s0, h0, s1, h1, -0.8); return; }
      k.use(VENT_LIT).rect(f, c.s0, h0, s1, h1, -1.0);
      k.use(REVEAL).reveal(f, c.s0, h0, s1, h1, -1.0, -0.4);
      return;
    }
    if (k.lod === 1) {
      if (c.kind === 'bal') {
        k.pane(f, c.s0, h0, s1, h1, -0.6, farWin(seed * 10 + ci, [0.04, 0.1]));
        for (let i = 0; i < top; i++) {
          const [a, b] = extent(c.w, i, ph), y = h0 + i * FL;
          k.use(M.slab).rect(f, c.s0 + a, y, c.s0 + b, y + EDGE, -0.3);
          k.use(RAIL_FAR).rect(f, c.s0 + a, y + EDGE, c.s0 + b, y + EDGE + RAIL_H, -0.32);
        }
        k.use(M.slab).rect(f, c.s0 + 0.6, h0 + top * FL, s1 - 0.6, h0 + top * FL + 0.6, -0.3);
        return;
      }
      k.pane(f, c.s0, h0, s1, h1, -0.6, farWin(seed * 10 + ci, [0.02, 0.14], M.white.tint));
      if (c.kind === 'hex') {
        k.use(M.white).rect(f, c.s0, h0, c.s0 + MARGIN, h1, -0.4);
        for (let i = 0, j = 0; i < n; j++) {
          const st = Math.min(n - i, HEXES[(j + (h0 > 90 ? 3 : 0)) % HEXES.length]), y = h0 + i * FL, H = st * FL, c2 = st > 1 ? 1.2 : 0.6, x0 = c.s0 + MARGIN, x1 = s1 - 0.12;
          k.rect(f, x0, y - 0.16, s1, y + 0.16, -0.4);
          k.poly(f, [[x0, y], [x0 + c2, y], [x0, y + H / 2]], -0.4).poly(f, [[x0, y + H / 2], [x0 + c2, y + H], [x0, y + H]], -0.4);
          k.poly(f, [[x1 - c2, y], [s1, y], [x1, y + H / 2]], -0.4).poly(f, [[x1, y + H / 2], [s1, y + H], [x1 - c2, y + H]], -0.4);
          i += st;
        }
      }
      if (c.kind === 'ledge') for (let i = 0; i < n; i++) k.use(RAIL_FAR).rect(f, c.s0 + 0.4, h0 + i * FL, s1 - 0.4, h0 + i * FL + 1.3, -0.3);
      return;
    }
    if (c.kind === 'ledge' || c.kind === 'strip' || c.kind === 'gap' || c.kind === 'flat') {
      for (let i = 0; i < n; i++) {
        const m = c.kind === 'ledge' ? ledge(k, c.w, i + ph) : c.kind === 'gap' ? gapBay(k, c.w) : flatBay(k, c.w);
        k.place(m, f, c.s0, h0 + i * FL, 0, { win: homeWin(key, g0 + i, ci, c.w) });
      }
      return;
    }
    if (c.kind === 'hex' || c.kind === 'cell') {
      for (let i = 0, j = 0; i < n; j++) {
        const st = Math.min(n - i, c.kind === 'hex' ? HEXES[(j + (h0 > 90 ? 3 : 0)) % HEXES.length] : 2), at0 = i;
        const m = c.kind === 'hex' ? hexBay(k, c.w, st) : st > 1 ? cellBay(k, c.w) : flatBay(k, c.w);
        k.place(m, f, c.s0, h0 + i * FL, 0, { win: (_, w) => homeWin(key, g0 + at0 + w, ci, c.w) });
        i += st;
      }
      return;
    }
    k.place(duplex(k, c.w), f, c.s0, h0 + top * FL, 0, { win: homeWin(key, g0 + top, ci, c.w, true) });
    for (let i = 0; i < top; i++) {
      const proj = key.endsWith('nw') ? 1.6 : c.w > 7 ? 1.9 : 1.7, m = balcony(k, c.w, i, ph, proj);
      const r = rng(`v${key}-${g0 + i}-${ci}`), a = r.int(0, 4), win = homeWin(key, g0 + i, ci, c.w, true);
      k.place(m, f, c.s0, h0 + i * FL, 0, { win, surf: vary(a, win.lit > 0) });
      if (r.chance(h0 < 40 ? 0.3 : 0.06)) {
        const [x0, x1] = extent(c.w, i, ph), v = x1 - x0 > 6 ? r.int(0, 4) : r.pick([0, 2]);
        k.place(belongings(k, v), f, c.s0 + (x0 + x1) / 2, h0 + i * FL + EDGE, -REC + 0.7);
      }
    }
    k.use(REVEAL).reveal(f, c.s0, h0, s1, h1, -REC, -0.45);
  });
  const open = (t: Kind) => t === 'flat' || t === 'strip' || t === 'gap' || t === 'slot';
  for (let i = 1; i < L.length; i++) {
    const A = L[i - 1].kind, B = L[i].kind, s = L[i].s0;
    if (A === 'bal' && open(B)) teeth(k, f, s, h0, n, 1);
    else if (B === 'bal' && open(A)) teeth(k, f, s, h0, n, -1);
    else if (A === 'bal' || B === 'bal' || B === 'ledge' || (A === 'cell' && B === 'cell') || A === 'slot' || B === 'slot') fin(k, f, s, h0, n, (i + seed) % 4);
  }
}

const APRON = tiled('apron', tone('#b4b4b2', LOOK.tower), { bounce: LOOK.towerLift * 1.5, age: 0.1, metal: 0 });
/** Open sky garden under a raked louvred apron, crossed by the fins. */
function garden(k: K, f: HeroFrame, cols: Col[], h0: number, h1: number, seed: number, ground: boolean) {
  const L = layout(cols, f.len), lo = ground ? h0 : h0 + 1.6, hi = h1 - (ground ? 1.6 : 1.8);
  if (k.lod === 2) { k.pane(f, 0, h0, f.len, h1, -1.5, { room: 'lobby', tint: '#30353a', lit: 0.6, kelvin: 3000, reflect: 0.3, cell: [6, h1 - h0], litShare: 0.7, frame: [0.15, 0.3], frameColor: '#a8a59f', seed }); return; }
  if (k.lod) k.use(M.band).box(f, 0, hi, -REC - 0.2, f.len, h1, -0.1, LEDGE);
  else {
    k.use(APRON).uvq([k.p(f, 0, hi, -1.1), k.p(f, f.len, hi, -1.1), k.p(f, f.len, h1 - 0.3, -0.3), k.p(f, 0, h1 - 0.3, -0.3)], [[0, 0], [f.len, 0], [f.len, 1], [0, 1]]);
    k.use(M.white).box(f, 0, h1 - 0.35, -0.6, f.len, h1, -0.2, LEDGE).box(f, 0, hi - 0.15, -1.4, f.len, hi + 0.1, -1.0, LEDGE);
    k.use(M.under).box(f, 0, hi, -REC - 0.2, f.len, hi, -1.1, BOT);
  }
  if (!ground) k.use(M.band).bev(f, 0, h0, -REC - 0.2, f.len, lo, -0.1, LEDGE, 0.08);
  if (!k.lod) {
    k.use(M.rail).rect(f, 0.4, lo, f.len - 0.4, lo + 1.15, -0.6);
    k.use(M.alu).box(f, 0.4, lo + 1.15, -0.65, f.len - 0.4, lo + 1.22, -0.55, LEDGE);
    const r = rng('g' + seed + h0);
    for (let s = 2; s < f.len - 1.5; s += r.range(7, 12)) shrub(k, xz(f, s, -1.6), ground ? lo : h0 + 0.3, r.range(0.7, 1.1));
  }
  k.use(M.whiteLit);
  for (let i = 1; i < L.length; i++) {
    const s = L[i].s0, m = (lo + hi) / 2, sg = i & 1 ? 1 : -1;
    k.ribbon(f, [[s, h0], [s + sg * 0.9, lo + 1.2], [s + sg * 0.9, m + 0.8], [s, hi + 0.6], [s, h1]], [0.4, 0.9, 0.45, 0.7, 0.4], -1.2, 0.2, !k.lod, !k.lod, ground ? 0.06 : 0);
  }
}

const SCREEN: HeroSurface = { mat: 'glass-clear', tint: '#3c3e42', screen: 0.6 };
/** Crown members catch a faint cool wash at night. */
const CROWN_LIT: HeroSurface = { ...M.white, glow: 0.08, glowColor: '#dfe6f0' };
/** Open crown under a sloping top: kinked white members carrying louvred screens in the upper bays. */
function crown(k: K, f: HeroFrame, cols: Col[], seed: number, t0: number, t1: number) {
  const L = layout(cols, f.len), T = (s: number) => lerp(t0, t1, s / f.len);
  const band = (a: number, b: number, lo: number, o = 0.5): Vec2[] => [[a, lo], [b, lo], [b, T(b) - o], [a, T(a) - o]];
  if (k.lod === 2) {
    k.use(M.greyDark).poly(f, band(1, f.len - 1, Math.min(t0, t1) - 7), -0.3);
    k.use(M.white); for (let i = 1; i < L.length; i++) k.rect(f, L[i].s0 - 0.5, ROOF, L[i].s0 + 0.5, T(L[i].s0) - 0.5, -0.2);
    return;
  }
  k.use(CROWN_LIT);
  for (let i = 1; i < L.length; i++) {
    const s = L[i].s0, sg = (i + seed) & 1 ? 0.9 : -0.9, t = T(s) - 0.4, H = t - ROOF;
    k.ribbon(f, [[s, ROOF], [s + sg, ROOF + H * 0.2], [s + sg, ROOF + H * 0.45], [s, ROOF + H * 0.65], [s, t]], 0.6, -0.8, 0.15, true, true);
  }
  k.box(f, 0.3, ROOF - 0.2, -REC, f.len - 0.3, ROOF + 0.7, 0.1, LEDGE | BACK);
  L.forEach((c, i) => {
    const a = Math.max(0.6, c.s0), b = Math.min(f.len - 0.6, c.s0 + c.w), v = (i + seed) % 3;
    if (b - a < 1.5) return;
    const H = Math.min(T(a), T(b)) - ROOF, lo = ROOF + H * [0.68, 0.52, 0.75][v];
    // keep the screen inside the rounded shoulders
    const ea = a < 3 ? Math.max(a, 2.2) : a, eb = b > f.len - 3 ? Math.min(b, f.len - 2.2) : b;
    if (eb - ea > 0.5) k.use(SCREEN).ext(f, band(ea, eb, lo), -0.5, -0.4, false, true);
    k.use(CROWN_LIT).box(f, a, lo - 0.25, -0.9, b, lo + 0.25, 0.1, LEDGE | BACK);
    k.use(M.under).box(f, a, lo - 0.6, -3, b, lo - 0.25, -0.6, FRONT | BOT);
    if (v !== 1 && H > 14) k.use(M.slab).box(f, a, ROOF + H * 0.3 - 0.3, -1.4, b, ROOF + H * 0.3 + 0.3, 0.1, LEDGE | BACK);
    if (k.lod) return;
    // bracing behind the open bays
    k.use(M.frame).strut(f, [a, ROOF + 0.7], [b, lo], 0.25, -2.2, -2.0, false, true).strut(f, [b, ROOF + 0.7], [a, lo], 0.25, -2.2, -2.0, false, true);
    k.use(M.greyDark); for (let s = ea + 1.2; s < eb - 0.5; s += 1.2) k.rect(f, s, lo, s + 0.1, T(s) - 0.5, -0.36);
  });
}

type Side = 'se' | 'nw' | 'ne' | 'sw';
/** `top` is the crown height at u0 and at up1. */
interface Slab { id: string; u0: number; u1: number; up1: number; top: [number, number]; faces: Record<Side, Col[]>; upper: Partial<Record<Side, Col[]>>; inner: 'ne' | 'sw' }
const SLABS: Slab[] = [
  { id: 'a', u0: -78.5, u1: -49, up1: -49, top: [221, 225], inner: 'ne',
    faces: {
      se: [['flat', 1.8], ['bal', 7], ['bal', 6], ['slot', 2.2], ['bal', 10.5], ['flat', 2]],
      nw: [['flat', 1.8], ['bal', 10], ['slot', 2.2], ['bal', 7.5], ['bal', 6.5], ['flat', 1.8]],
      sw: [['hex', 7.0], ['gap', 2.2], ['bal', 5.8], ['bal', 6.2], ['strip', 3.8]],
      ne: [['flat', 4], ['bal', 8], ['bal', 8], ['flat', 4]],
    },
    upper: { sw: [['strip', 6.5], ['bal', 7], ['bal', 7], ['strip', 4.5]], nw: [['flat', 1.8], ['bal', 11], ['slot', 2.2], ['bal', 6.5], ['bal', 6.5], ['flat', 1.6]] } },
  { id: 'b', u0: -44.6, u1: -18.3, up1: -15.8, top: [237, 228], inner: 'sw',
    faces: {
      se: [['flat', 1.5], ['bal', 6.5], ['slot', 1.6], ['bal', 5.6], ['bal', 10], ['flat', 2]],
      nw: [['flat', 1.5], ['bal', 9.5], ['bal', 6], ['slot', 2.2], ['bal', 6.5]],
      ne: [['flat', 5], ['ledge', 3.2], ['cell', 4.5], ['ledge', 3.2], ['cell', 7.6], ['cell', 1.5]],
      sw: [['flat', 4], ['bal', 8], ['bal', 8], ['flat', 4]],
    },
    upper: {
      se: [['flat', 1.6], ['bal', 9.5], ['slot', 1.6], ['bal', 5.6], ['bal', 9], ['flat', 2.2]],
      nw: [['flat', 2], ['bal', 10], ['bal', 6], ['bal', 9], ['flat', 1.6]],
      ne: [['flat', 2], ['bal', 6.5], ['bal', 10], ['flat', 6.5]],
    } },
];
const frames = (u0: number, u1: number) => ({ se: SE(u0, u1, RV1), nw: NW(u0, u1, RV0), ne: NE(u1, RV0, RV1), sw: SW(u0, RV0, RV1) });

const CALM = dim(LOOK.calm);
export function tower(k: K) {
  let seed = 1;
  for (const S of SLABS) {
    const low = frames(S.u0, S.u1), up = frames(S.u0, S.up1);
    for (const side of ['se', 'nw', 'ne', 'sw'] as const) {
      seed++;
      const cols = S.faces[side], ucols = S.upper[side] ?? cols, key = S.id + side, hid = side === S.inner;
      // the Shenton Way faces take the afternoon sun at a slant
      k.grade = side === 'nw' ? CALM : undefined;
      BLOCKS.forEach(([h, n], i) => { if (!(hid && i < 2)) block(k, i < 2 ? low[side] : up[side], i < 2 ? cols : ucols, h, n, key, seed); });
      GARDENS.forEach(([a, b], i) => { if (!(hid && i < 2)) garden(k, i < 2 ? low[side] : up[side], i < 2 ? cols : ucols, a, b, seed, i === 0); });
      const [t0, t1] = side === 'se' ? S.top : side === 'nw' ? [S.top[1], S.top[0]] : side === 'sw' ? [S.top[0], S.top[0]] : [S.top[1], S.top[1]];
      crown(k, up[side], ucols, seed, t0, t1);
      // perimeter frame
      const f = up[side], seg = k.lod ? 3 : 8, base = hid ? GARDENS[2][0] : DECK;
      const grow = (side === 'se' || side === 'nw') ? S.up1 - S.u1 : 0;
      const edge = (o: number): Vec2[] => {
        const p = slope(0.35 + o, f.len - 0.35 - o, grow ? GARDENS[2][0] + 1.5 : base, t0 - 0.35 - o, t1 - 0.35 - o, 5 - o, 5 - o, seg);
        if (!grow) return p;
        const g0 = GARDENS[2][0];
        return side === 'se' ? [...p.slice(0, -1), [f.len - 0.35 - o, g0 + 1.5], [f.len - grow - 0.35 - o, g0 - 1], [f.len - grow - 0.35 - o, base]]
          : [[grow + 0.35 + o, base], [grow + 0.35 + o, g0 - 1], [0.35 + o, g0 + 1.5], ...p.slice(1)];
      };
      k.use(CROWN_LIT).ribbon(f, edge(0), k.lod === 2 ? 1.1 : 0.45, -REC, 0.25, k.lod < 2, !k.lod, 0.08);
    }
    k.grade = undefined;
    // floor plates, cores and corner chamfers
    const core = (u1: number, h0: number, h1: number, i: number) => {
      const a = S.u0 + 5, b = u1 - 5;
      if (k.lod === 2) return;
      [SE(a, b, RV1 - 5), NW(a, b, RV0 + 5), NE(b, RV0 + 5, RV1 - 5), SW(a, RV0 + 5, RV1 - 5)].forEach((f, j) => k.pane(f, 0, h0, f.len, h1, 0, { room: 'lobby', tint: '#3a3f44', lit: 0.8, kelvin: 2700, reflect: 0.35, cell: [5, 4], litShare: 0.8, seed: seed * 7 + i * 4 + j, bars: [3, 1], frameColor: '#33363a' }));
      if (!k.lod) for (const [u, v] of [[S.u0 + 8, RV1 - 3], [u1 - 8, RV1 - 3], [S.u0 + 8, RV0 + 3], [u1 - 8, RV0 + 3]]) k.light(k.w(u, h1 - 3, v), '#ffc890', 1.3, 12, { spill: false });
    };
    GARDENS.forEach(([a, b], i) => {
      const u1 = i < 2 ? S.u1 : S.up1;
      core(u1, a, b, i);
      if (i) k.use(M.paving).flat(S.u0 + 0.3, RV0 + 0.3, u1 - 0.3, RV1 - 0.3, a + 0.3);
      k.use(M.soffit).flat(S.u0 + 0.3, RV0 + 0.3, u1 - 0.3, RV1 - 0.3, b - (i ? 1.8 : 1.6), true);
      if (i === 2 && S.up1 > S.u1) {
        // the upper block cantilevers out over a raking underside
        k.use(k.lod ? M.chamferLitFar : M.chamferLit).face([k.w(S.u1 - 0.2, a - 0.1, RV0 + 0.2), k.w(S.u1 - 0.2, a - 0.1, RV1 - 0.2), k.w(S.up1 - 0.2, a + 1.3, RV1 - 0.2), k.w(S.up1 - 0.2, a + 1.3, RV0 + 0.2)], [0, -1, 0]);
      }
    });
    BLOCKS.forEach(([h, n], i) => {
      const u1 = i < 2 ? S.u1 : S.up1;
      k.use(k.lod === 2 ? M.chamferFar : CHAMFER);
      for (const u of [S.u0, u1 - REC - 0.1]) for (const v of [RV0, RV1 - REC - 0.1]) k.block(u + 0.05, v + 0.05, u + REC + 0.05, v + REC + 0.05, h, h + n * FL, FIN | BACK);
      if (k.lod < 2) k.use(M.dark).block(S.u0 + REC + 0.1, RV0 + REC + 0.1, u1 - REC - 0.1, RV1 - REC - 0.1, h, h + n * FL, FIN | BACK);
    });
    // roof inside the crown
    const T = (u: number) => lerp(S.top[0], S.top[1], (u - S.u0) / (S.up1 - S.u0));
    k.use(M.roof).flat(S.u0 + 0.2, RV0 + 0.2, S.up1 - 0.2, RV1 - 0.2, ROOF);
    k.use(M.louvre).block(S.u0 + 8, -4, S.up1 - 8, 5, ROOF, ROOF + 4.5, FIN | BACK);
    k.use(M.roof).flat(S.u0 + 8, -4, S.up1 - 8, 5, ROOF + 4.5);
    if (k.lod < 2) {
      k.use(M.plant).block(S.u0 + 10, -2, S.u0 + 15, 3, ROOF + 4.5, ROOF + 6.5).block(S.up1 - 13, -2.5, S.up1 - 9.5, 1, ROOF + 4.5, ROOF + 6);
      k.use(M.frame);
      for (let u = S.u0 + 6; u < S.up1 - 4; u += 6) k.block(u, RV0 + 0.8, u + 0.35, RV1 - 0.8, T(u) - 1.2, T(u) - 0.8, LEFT | RIGHT | TOP | BOT);
      for (const v of [-4, 5]) k.bar(k.w(S.u0 + 0.8, T(S.u0) - 1, v), k.w(S.up1 - 0.8, T(S.up1) - 1, v), 0.35);
      if (!k.lod) {
        for (const u of [S.u0 + 8, S.up1 - 8]) for (const v of [-4, 5]) k.block(u - 0.2, v - 0.2, u + 0.2, v + 0.2, ROOF + 4.5, T(u) - 1, FIN | BACK);
        k.use(M.plant).block(S.u0 + 9, 6, S.u0 + 13, 8.5, ROOF, ROOF + 2.2).block(S.up1 - 12, -8, S.up1 - 9, -5.5, ROOF, ROOF + 1.6);
        k.use(M.alu).block(S.u0 + 13, 6.8, S.up1 - 9, 7.6, ROOF + 0.6, ROOF + 1.3, FRONT | BACK | TOP);
        k.light(k.w((S.u0 + S.up1) / 2, ROOF + 7, 0.5), '#ffd8b0', 0.7, 18, { spill: false });
      }
    }
    for (const [u, v] of [[S.u0 + 3.5, RV0], [S.up1 - 3.5, RV1], [S.u0 + 3.5, RV1], [S.up1 - 3.5, RV0]]) k.use(M.red).block(u - 0.2, v - 0.2, u + 0.2, v + 0.2, T(u), T(u) + 0.4, 31);
  }
  // The lit chamfer runs up the split between the slabs to the third sky garden.
  const top = GARDENS[2][0], lit = k.lod ? M.chamferLitFar : M.chamferLit;
  for (const f of [SE(-49, -44.6, RV1 - 0.8), NW(-49, -44.6, RV0 + 0.8)]) {
    if (k.lod === 2) { k.use(M.chamferFar).rect(f, -0.3, DECK, f.len + 0.3, top, -0.1); k.use(lit).rect(f, 1.0, DECK, f.len - 1.0, top, 0); continue; }
    k.use(CHAMFER).rect(f, -0.3, DECK, 0.8, top, 0).rect(f, f.len - 0.8, DECK, f.len + 0.3, top, 0);
    k.use(CHAMFER_LIT).rect(f, 0.8, DECK, f.len - 0.8, top, 0);
  }
  k.use(M.roof).flat(-49, RV0 + 0.8, -44.6, RV1 - 0.8, top);
  // On the Shenton Way side it turns across under the upper block of the taller slab and climbs its outer edge.
  const nw = NW(-44.6, -15.8, RV0), w = k.lod === 2 ? 2.2 : 1.5;
  const path: Vec2[] = [[nw.len + 1.5, top - 0.5], [nw.len - 1.5, top + 2.2], [4.5, top + 2.2], [1.6, top + 5], [1.6, 224]];
  k.use(lit).ribbon(nw, path, w, -0.2, 0.55, k.lod < 2);
  if (k.lod < 2) k.use(M.white).ribbon(nw, [[nw.len, top + 3.1], [4.9, top + 3.1], [2.5, top + 5.4], [2.5, 224]], 0.3, -0.2, 0.6, !k.lod);
  // glazed core bridging the upper split
  const c0 = top + 8, c1 = ROOF - 6;
  for (const f of [SE(-49, -44.6, 6), NW(-49, -44.6, -5)]) k.pane(f, 0, c0, f.len, c1, 0, { room: 'lobby', tint: '#3c444c', lit: 0.35, kelvin: 3000, reflect: 0.45, cell: [4.4, FL], litShare: 0.3, seed: 91, bars: [2, 1], frame: [0.12, 0.25], frameColor: '#c4c6c8' });
  k.use(M.roof).flat(-49, -5, -44.6, 6, c1); k.use(M.under).flat(-49, -5, -44.6, 6, c0, true);
}
