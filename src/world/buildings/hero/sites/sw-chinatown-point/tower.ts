// The office tower: off-white cladding around blue curtain glass, the framed diagonal front and a stepped wing to the southeast.
import { Rng } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { F, Q } from './kit';
import type { Hole, Kit } from './kit';
import * as L from './look';
import { STOREY, TA, TB, TBASE, TC, TD, TE, TFLOORS, TI, TK, TTOP, between, ring } from './plan';

const WHITEC = '#d6d6d2', GLASSC = '#34527a';
const WHITE: HeroSurface = L.pht('stone', WHITEC, { sculpt: { tile: 'stone', scale: 2 }, glow: 0.08, glowColor: '#c8d0dc' });
const WHITE_P: HeroSurface = { mat: 'paint', tint: WHITEC, rough: 0.6, detail: 0.15, glow: 0.08, glowColor: '#c8d0dc', bounce: 0.3 };
const WHITE_IN: HeroSurface = { mat: 'paint', tint: '#b4b2ac', rough: 0.6, detail: 0.1, bounce: 0.35 };
const SPAN: HeroSurface = { mat: 'spandrel', tint: '#3c5474', rough: 0.12, metal: 0.6, detail: 0.05 };
const BASE = 20, CROWN = TBASE + STOREY * TFLOORS;
const fy = (i: number) => TBASE + i * STOREY;

const curtain = (seed: number, lit: number, o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'office-open', tint: GLASSC, lit, kelvin: 4200, depth: 8, seed, reflect: 0.9, grade: { gain: 0.8, chroma: 0.65, steady: 0.8, bar: 0.06 }, ...o });
const small = (seed: number, lit: number): HeroWindow => ({ room: 'office', tint: '#2e3a48', lit, kelvin: 4000, depth: 5, seed, reflect: 0.6 });

/** Curtain glass over whole floors. */
function glass(k: Kit, f: HeroFrame, s0: number, s1: number, i0: number, i1: number, d: number, seed: number) {
  const w = s1 - s0, n = Math.max(1, Math.round(w / 1.5));
  if (!k.near) { k.pane(f, s0, fy(i0), s1, fy(i1), d, curtain(seed, 0.35, { cell: [w / Math.max(1, Math.round(w / 6)), STOREY], litShare: 0.5, bars: [4, 1], frameColor: '#2c4460' })); return; }
  const r = new Rng(seed), g = Math.max(1, Math.round(w / 6));
  for (let i = i0; i < i1; i++) {
    const y = fy(i), on = r.chance(0.7), kv = r.pick([3600, 4000, 4500]);
    k.use(SPAN).rect(f, s0, y, s1, y + 0.5, d);
    for (let j = 0; j < g; j++) k.pane(f, s0 + (w * j) / g, y + 0.5, s0 + (w * (j + 1)) / g, y + STOREY, d, curtain(seed * 50 + i * 3 + j, on && r.chance(0.75) ? r.pick([0.35, 0.45]) : 0, { kelvin: kv, bars: [Math.max(1, Math.round(n / g)), 1], frameColor: '#2c4460' }));
  }
}

/** White wall with punched windows [s, floor, width, height]. */
function punched(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, holes: Hole[], seed: number) {
  if (!k.near) {
    k.use(WHITE_P).rect(f, s0, h0, s1, h1, d);
    if (k.far) return;
    const cols = new Map<number, Hole[]>();
    for (const o of holes) { const key = Math.round(o[0] * 10); cols.set(key, [...(cols.get(key) ?? []), o]); }
    for (const c of cols.values()) {
      const a = Math.min(...c.map((o) => o[1])) - 0.8, b = Math.max(...c.map((o) => o[3])) + 0.8;
      k.pane(f, c[0][0], a, c[0][2], b, d + 0.05, { ...small(seed, 0.3), lit: 0.3, cell: [c[0][2] - c[0][0], STOREY], litShare: 0.45, frame: [0, 0.4], frameColor: WHITEC });
    }
    return;
  }
  k.use(WHITE).wall(f, s0, h0, s1, h1, d, holes);
  const r = new Rng(seed);
  holes.forEach(([a, b, c, e], i) => {
    // seen from below, so the sill needs no face
    k.use(WHITE_IN); k.jamb(f, a, b, e, d - 0.35, d, 1); k.jamb(f, c, b, e, d - 0.35, d, -1); k.flat(f, a, c, d - 0.35, d, e, true);
    k.pane(f, a, b, c, e, d - 0.35, small(seed * 100 + i, r.chance(0.45) ? 0.4 : 0));
  });
}
const column = (x: number, i0: number, i1: number, w = 1.3, h = 2.3): Hole[] => Array.from({ length: i1 - i0 }, (_, i) => [x - w / 2, fy(i0 + i) + 1.0, x + w / 2, fy(i0 + i) + 1.0 + h]);
const slots = (s0: number, s1: number, n: number, y: number, h: number): Hole[] => Array.from({ length: n }, (_, i) => { const x = s0 + ((s1 - s0) * (i + 0.5)) / n; return [x - 0.4, y, x + 0.4, y + h]; });

/** Glass field set into a white surround. */
function inset(k: Kit, f: HeroFrame, s0: number, s1: number, i0: number, i1: number, seed: number) {
  const d = k.near ? -0.5 : 0.05;
  glass(k, f, s0, s1, i0, i1, d, seed);
  if (k.near) k.use(WHITE_IN).reveal(f, s0, fy(i0), s1, fy(i1), d, 0);
}

/** Side face: a glass field beside a white strip with one column of windows. */
function sideFace(k: Kit, f: HeroFrame, stripRight: boolean, seed: number) {
  const W = f.len, st = 6, g0 = stripRight ? 1.5 : st, g1 = stripRight ? W - st : W - 1.5, x = stripRight ? W - st / 2 : st / 2;
  const holes = column(x, 0, TFLOORS);
  if (k.near) {
    punched(k, f, 0, g0, BASE, TTOP, 0, stripRight ? [] : holes, seed);
    punched(k, f, g1, W, BASE, TTOP, 0, stripRight ? holes : [], seed);
    k.use(WHITE).rect(f, g0, BASE, g1, fy(0)); k.rect(f, g0, CROWN, g1, TTOP);
  } else punched(k, f, 0, W, BASE, TTOP, 0, holes, seed);
  inset(k, f, g0, g1, 0, TFLOORS, seed);
}

/** Glass field whose edge steps with height. `right` anchors the glass to the right-hand side; widths are shares of the face. */
function stepFace(k: Kit, f: HeroFrame, right: boolean, widths: [number, number, number][], seed: number, strip = 0) {
  const W = f.len, m = 1.2;
  const span = (w: number): [number, number] => (right ? [W - m - w * W, W - m] : [m, m + w * W]);
  const col = (i0: number, i1: number) => (strip ? column(right ? strip : W - strip, i0, i1) : []);
  if (!k.near) punched(k, f, 0, W, BASE, TTOP, 0, col(0, TFLOORS), seed);
  else {
    k.use(WHITE).rect(f, 0, BASE, W, fy(0)); k.rect(f, 0, CROWN, W, TTOP);
    if (right) k.rect(f, W - m, fy(0), W, CROWN); else k.rect(f, 0, fy(0), m, CROWN);
  }
  for (const [i0, i1, w] of widths) {
    const [g0, g1] = span(w);
    if (k.near) punched(k, f, right ? 0 : g1, right ? g0 : W, fy(i0), fy(i1), 0, col(i0, i1), seed + i0);
    inset(k, f, g0, g1, i0, i1, seed + i0);
  }
}

/** White face with columns of windows and tall slots. */
function whiteFace(k: Kit, f: HeroFrame, top: number, seed: number, cols = 2) {
  const W = f.len, n = Math.round((top - 6 - TBASE) / STOREY), holes: Hole[] = [];
  const mid = Math.floor(n * 0.55);
  for (let c = 0; c < cols; c++) { const x = W / 2 + (c - (cols - 1) / 2) * 4.5; holes.push(...column(x, 0, mid, 1.1, 2.0), ...column(x, mid + 2, n, 1.1, 2.0)); }
  const m = Math.max(2, Math.floor(W / 2.6));
  holes.push(...slots(1, W - 1, m, fy(mid) + 1.2, 5.4), ...slots(1, W - 1, m, top - 5.2, 3.8));
  punched(k, f, 0, W, BASE, top, 0, holes, seed);
}

/** The diagonal front with its stemmed white frame and the Perennial name. */
function frontFace(k: Kit, f: HeroFrame) {
  const W = f.len, c = W / 2, m = 3.5, top = TFLOORS - 1, split = 9;
  if (k.near) {
    k.use(WHITE).wall(f, 0, BASE, W, TTOP, 0, [[m, fy(0), W - m, fy(top)]]);
  } else k.use(WHITE_P).rect(f, 0, BASE, W, TTOP);
  inset(k, f, m, W - m, 0, top, 5);
  if (k.far) { k.use(WHITE_P).rect(f, c - 2, fy(0), c + 2, fy(split), 0.2); k.rect(f, c - 5.5, fy(split), c + 5.5, fy(top), 0.2); return; }
  const d = k.near ? 0.1 : 0.15, back = k.near ? -0.5 : 0.05;
  const bar = (s0: number, s1: number, i0: number, i1: number, seed: number) => {
    const holes = column((s0 + s1) / 2, i0, i1, 0.8, 1.8);
    if (k.near) { punched(k, f, s0, s1, fy(i0), fy(i1), d, holes, seed); k.use(WHITE_IN).box(f, s0, fy(i0), back, s1, fy(i1), d, 60); }
    else k.use(WHITE_P).rect(f, s0, fy(i0), s1, fy(i1), d);
  };
  bar(c - 2.6, c - 0.6, 0, split, 61); bar(c + 0.6, c + 2.6, 0, split, 62);
  bar(c - 5.8, c - 3.8, split, top, 63); bar(c + 3.8, c + 5.8, split, top, 64);
  k.use(WHITE_P).box(f, c - 5.8, fy(split) - 1.6, back, c + 5.8, fy(split) + 0.6, d + 0.02, 61);
  // dark slot over the inner light
  k.use(L.DARK).rect(f, c - 3.8, fy(top) - 1.6, c + 3.8, fy(top), d);
  k.sign(f, c - 11, fy(top) + 2.5, c + 11, fy(top) + 7.5, 0.15, 'PERENNIAL', '#4a4a4c', 0.5, 'serif');
}

/** Chamfered shoulders on the crown of the front. */
function shoulders(k: Kit, f: HeroFrame) {
  if (!k.near) return;
  const W = f.len;
  k.use(WHITE_P);
  k.slab(f, [[3.5, fy(TFLOORS - 1)], [3.5, fy(TFLOORS - 2)], [6.5, fy(TFLOORS - 1)]], -0.5, 0.02);
  k.slab(f, [[W - 3.5, fy(TFLOORS - 1)], [W - 3.5, fy(TFLOORS - 2)], [W - 6.5, fy(TFLOORS - 1)]], -0.5, 0.02);
}

export function tower(k: Kit) {
  const front = between(TA, TB);
  frontFace(k, front); shoulders(k, front);
  sideFace(k, between(TB, TC), false, 11);
  sideFace(k, between(TC, TD), true, 12);
  stepFace(k, between(TD, TE), true, [[0, 10, 0.85], [10, 14, 0.7], [14, TFLOORS, 0.55]], 20);
  stepFace(k, between(TK, TI), false, [[0, 9, 0.56], [9, 14, 0.62], [14, TFLOORS, 0.68]], 40, 3.2);
  whiteFace(k, between(TE, TK), TTOP, 13, 2);
  // plain white flank facing New Bridge Road, with a shallow panel down its middle
  const flank = between(TI, TA), f0 = flank.len * 0.4, f1 = flank.len * 0.8;
  if (k.near) {
    k.use(WHITE).wall(flank, 0, BASE, flank.len, TTOP, 0, [[f0, fy(0), f1, CROWN]]);
    k.use(WHITE_IN).reveal(flank, f0, fy(0), f1, CROWN, -0.3, 0);
    k.use({ ...WHITE, tint: '#c8c8c4' }).rect(flank, f0, fy(0), f1, CROWN, -0.3);
  } else k.use(WHITE_P).rect(flank, 0, BASE, flank.len, TTOP);
  k.use(L.ROOF).cap(ring([TA, TB, TC, TD, TE, TK, TI]), TTOP);
  // plant on the roof
  const mid = F(Q(front, 8, -8), Q(front, 30, -8));
  if (!k.far) k.use(L.PLANT).box(mid, 0, TTOP, -8, mid.len, TTOP + 3, 0, 31);
  // stepped wing off the rear diagonal, on the mapped outline
  const rear = between(TE, TK), a = 0, b = rear.len;
  const wing = (len: number, top: number, seed: number, from = 0) => {
    const q: Vec2[] = [Q(rear, a, from), Q(rear, a, len), Q(rear, b, len), Q(rear, b, from)];
    whiteFace(k, F(q[0], q[1]), top, seed, 1); whiteFace(k, F(q[1], q[2]), top, seed + 1, 2); whiteFace(k, F(q[2], q[3]), top, seed + 2, from ? 1 : 2);
    k.use(L.ROOF).cap(q, top);
  };
  wing(9, fy(16) + 6, 80);
  wing(13, fy(10) + 6, 85, 9);
}
