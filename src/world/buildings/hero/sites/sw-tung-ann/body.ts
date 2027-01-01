// The upper floors: ribbon windows under projecting concrete bands, and a crown of deep fins with chamfered feet.
import { Rng } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { LOCAL } from '../../api';
import type { HeroFrame } from '../../api';
import { OUTB } from './kit';
import type { Hole, Kit } from './kit';
import * as L from './look';

const { fy, SILL, HEAD, STOREY, C0, TOP, SOF } = L;
const REC = 0.45, HOOD = 0.9;

/** Glazing of one run of bays. Lit runs show a generated office interior set back behind dark glazing bars. */
function glazing(k: Kit, f: HeroFrame, a: number, b: number, y0: number, y1: number, d: number, seed: number, lit: number, r: Rng) {
  const w = b - a, h = y1 - y0;
  if (lit > 0) {
    const strip = r.pick([0, 0, 1, 3, 2]), span = Math.min(1, w / (h * 7.1)), u = r.range(0, 1 - span);
    k.use(L.art('offices', lit, { indoor: 0.3, bounce: 0, glowColor: strip === 3 ? '#e4ecff' : '#ffeedd' })).cell(f, a, y0, b, y1, d, L.officeUV(strip, u, u + span));
  } else k.pane(f, a, y0, b, y1, d, L.office(seed, 0, { blind: r.pick([0, 0, 0, 0, 0.35]), grade: { gain: 0.8, recess: [0.2, 0.8] } }));
}

/** A ribbon window of `n` bays between white posts. */
function ribbon(k: Kit, f: HeroFrame, a: number, b: number, y0: number, y1: number, n: number, seed: number, lit: number, r: Rng, d = 0, group = 3) {
  k.use(L.CONC_IN).reveal(f, a, y0, b, y1, d - REC, d);
  const p = (b - a) / n;
  for (let i = 0; i < n; i += group) {
    const j = Math.min(n, i + group), on = lit > 0 && (n <= group || r.chance(0.75));
    glazing(k, f, a + i * p, a + j * p, y0, y1, d - REC, seed * 20 + i, on ? lit : 0, r);
  }
  for (let i = 0; i < n; i++) {
    const x = a + i * p;
    if (i) k.use(L.MULL).box(f, x - 0.13, y0, d - REC, x + 0.13, y1, d - 0.04, 13);
    k.use(L.FRAME);
    k.box(f, x + p / 2 - 0.03, y0, d - REC, x + p / 2 + 0.03, y1, d - REC + 0.06, 13);
    k.box(f, x, y1 - 0.5, d - REC, x + p, y1 - 0.45, d - REC + 0.05, 49);
  }
}

/** Projecting hood over a ribbon, carried up as the foot of the next spandrel. */
function hood(k: Kit, f: HeroFrame, a: number, b: number, y: number, n: number) {
  k.use(L.SOFFIT).flat(f, a, b, 0, HOOD, y, true);
  k.use(L.CONC).extrude(f, a, b, [[HOOD, y], [HOOD, y + 0.5], [0.3, y + 0.85], [0, y + 0.85]], false);
  k.polyT([[0, y], [HOOD, y], [HOOD, y + 0.5], [0.3, y + 0.85], [0, y + 0.85]].map(([d, h]) => k.p(f, a, h, d)), [-f.t[0], 0, -f.t[1]]);
  k.polyT([[0, y], [HOOD, y], [HOOD, y + 0.5], [0.3, y + 0.85], [0, y + 0.85]].map(([d, h]) => k.p(f, b, h, d)), [f.t[0], 0, f.t[1]]);
  const p = (b - a - 0.6) / n;
  for (let i = 1; i < n; i++) {
    const x = a + 0.3 + i * p;
    k.extrude(f, x - 0.1, x + 0.1, [[0, y - 0.35], [0.45, y], [0, y]]);
  }
}

/** Stack of ribbon rows from row i0 to i1 between s0 and s1. */
function stack(k: Kit, f: HeroFrame, s0: number, s1: number, n: number, i0: number, i1: number, seed: number, litRows: number[], hoods = true, drop = 0) {
  const a = s0 + 0.6, b = s1 - 0.6, r = new Rng(seed), st = STOREY + drop / (i1 - i0), fy = (i: number) => L.fy(i1) - (i1 - i) * st, SILL = st - (STOREY - L.SILL) - drop * 0.12, HEAD = st - (STOREY - L.HEAD);
  if (!k.near) {
    k.use(L.CONC).rect(f, s0, fy(i0), a, fy(i1)); k.rect(f, b, fy(i0), s1, fy(i1));
    k.pane(f, a, fy(i0), b, fy(i1), 0, L.office(seed, 0.5, { cell: [(b - a) / Math.max(1, Math.round(n / 3)), st], litShare: 0.25, frame: [0.08, 0.5], frameColor: L.WHITE }));
    return;
  }
  k.use(L.CONC).rect(f, s0, fy(i0), a, fy(i1)); k.rect(f, b, fy(i0), s1, fy(i1));
  for (let i = i0; i < i1; i++) {
    const y = fy(i), lit = litRows.includes(i) ? r.pick([0.9, 1.1, 1.3]) : 0;
    k.use(L.CONC).rect(f, a, y, b, y + SILL);
    k.use(L.CONC).rect(f, a, y + HEAD, b, y + st);
    ribbon(k, f, a, b, y + SILL, y + HEAD, n, seed * 20 + i, lit, r);
    if (hoods && i < i1 - 1 && i < L.ROWS - 1) hood(k, f, a - 0.3, b + 0.3, y + HEAD, n);
  }
}

/** Deep concrete fin with a chamfered foot. */
function fin(k: Kit, f: HeroFrame, x: number, w: number, y0: number, y1: number, o: number) {
  const prof: [number, number][] = [[0, y0], [o, y0 + 1.3], [o, y1], [0, y1]];
  k.use(L.CONC).extrude(f, x - w / 2, x + w / 2, prof);
}

/** Finned crown over `groups` groups of `per` bays. */
function crown(k: Kit, f: HeroFrame, s0: number, s1: number, groups: number, per: number, seed: number) {
  const o = 1.4, top = TOP - 0.3, gap = 0.3, r = new Rng(seed);
  const gw = (s1 - s0 - gap * (groups - 1)) / groups, p = gw / per;
  if (!k.near) {
    k.pane(f, s0, C0, s1, TOP, 0, L.office(seed, 0.5, { cell: [p, (TOP - C0) / 4], litShare: 0.2, frame: [0.3, 0.35], frameColor: L.WHITE }));
    if (!k.far) for (let i = 0; i <= groups * per; i++) { const x = s0 + (i * (s1 - s0)) / (groups * per); k.use(L.CONC).box(f, x - 0.25, C0 + 0.6, 0, x + 0.25, top, o, 45); }
    return;
  }
  for (let g = 0; g < groups; g++) {
    const a = s0 + g * (gw + gap), b = a + gw;
    if (g) { k.use(L.DARK).rect(f, a - gap, C0, a, TOP); }
    let y = C0;
    L.CROWN.forEach(([y0, y1], i) => {
      k.use(L.CONC).rect(f, a, y, b, y0); y = y1;
      const lit = (g + i + seed) % 4 === 1;
      for (let j = 0; j < per; j++) {
        const u = a + j * p + 0.25, v = a + (j + 1) * p - 0.25;
        k.use(L.CONC).rect(f, a + j * p, y0, u, y1); k.rect(f, v, y0, a + (j + 1) * p, y1);
        k.use(L.CONC_IN).reveal(f, u, y0, v, y1, -0.3, 0);
        const on = lit && j !== (g + i) % per;
        k.pane(f, u, y0, v, y1, -0.3, L.office(seed * 100 + g * 30 + i * 10 + (j >> 1), on ? 0.6 : 0, { blind: r.pick([0, 0, 0.4]), grade: { recess: [0.4, 1.2] } }));
        k.use(L.FRAME);
        k.box(f, (u + v) / 2 - 0.04, y0, -0.3, (u + v) / 2 + 0.04, y1, -0.22, 13);
        for (let t = y0 + 1.5; t < y1 - 0.3; t += 1.5) k.box(f, u, t - 0.04, -0.3, v, t + 0.04, -0.23, 49);
      }
    });
    k.use(L.CONC).rect(f, a, y, b, TOP);
    for (let j = 0; j <= per; j++) {
      const end = j === 0 || j === per, w = end ? 0.55 : 0.42, x = Math.min(b - w / 2, Math.max(a + w / 2, a + j * p));
      fin(k, f, x, w, C0 + 0.1, top - 0.7, o);
    }
    k.use(L.CONC).box(f, a, top - 0.7, 0, b, top, o, OUTB);
  }
}

function acUnit(k: Kit) {
  k.use(L.paint('#c8c8c2')).box(LOCAL, -0.45, 0, 0.08, 0.45, 0.68, 0.42, 62);
  k.use(L.art('ac', 0, { tint: '#b0b0aa' })).rect(LOCAL, -0.45, 0, 0.45, 0.68, 0.42);
  k.use(L.FRAME).box(LOCAL, -0.35, -0.05, 0, 0.35, 0, 0.4, 33);
}
const acs = (k: Kit, f: HeroFrame, xs: number[], y: number, d = 0, s = 1) => { if (k.near) for (const x of xs) k.inst('ac', f, x, y, d, acUnit, { scale: [s, s, s] }); };

function cecil(k: Kit, f: HeroFrame) {
  const A = 14.6, B = 17.8, E = L.LEN_C;
  k.use(L.CONC).rect(f, 0, SOF, E, L.B0);
  stack(k, f, 0, A, 6, 0, L.ROWS, 3, [0, 3, 5]);
  crown(k, f, 0.5, A - 0.2, 2, 3, 5);
  k.use(L.CONC).rect(f, 0, C0, 0.5, TOP); k.rect(f, A - 0.2, C0, A, TOP);
  // recessed slot of small windows
  const rows = L.ROWS + 4, st = (TOP - 1.2 - L.B0) / 4, sy = (i: number) => (i < L.ROWS ? fy(i) : C0 + (i - L.ROWS) * st);
  const d = -0.7;
  if (k.near) {
    const holes: Hole[] = [];
    for (let i = 0; i < rows; i++) {
      const y = sy(i) + 1.2, h: Hole = [A + 0.5, y, B - 0.5, y + 1.5]; holes.push(h);
      k.use(L.CONC_IN).reveal(f, ...h, d - 0.25, d);
      k.pane(f, ...h, d - 0.25, L.office(700 + i, i % 4 === 1 ? 0.35 : 0, { bars: [3, 2], frameColor: '#4a4644' }));
    }
    k.use(L.CONC_IN).wall(f, A, L.B0, B, TOP, d, holes);
    k.jamb(f, A, L.B0, TOP, d, 0, 1); k.jamb(f, B, L.B0, TOP, d, 0, -1);
    k.flat(f, A, B, d, 0, L.B0);
  } else k.pane(f, A, L.B0, B, TOP, 0, L.office(7, 0.3, { cell: [B - A, STOREY], litShare: 0.2, frame: [0.3, 0.55], frameColor: L.WHITE }));
  // short bay at the corner, running the full height
  stack(k, f, B, E, 1, 0, L.ROWS, 4, [0, 2], false);
  if (k.near) {
    const r = new Rng(44);
    for (let i = 0; i < L.ROWS; i++) hood(k, f, B + 0.3, E - 0.3, fy(i) + HEAD, 1);
    for (let i = 0; i < 4; i++) {
      const y = C0 + i * st;
      k.use(L.CONC).rect(f, B, y, B + 0.6, y + st); k.rect(f, E - 0.6, y, E, y + st); k.rect(f, B + 0.6, y + 3.1, E - 0.6, y + st);
      k.use(L.CONC).rect(f, B + 0.6, y, E - 0.6, y + 1.5);
      ribbon(k, f, B + 0.6, E - 0.6, y + 1.5, y + 3.1, 1, 900 + i, i === 1 ? 1.0 : 0, r);
      if (i < 3) hood(k, f, B + 0.3, E - 0.3, y + 3.1, 1);
    }
    k.use(L.CONC).rect(f, B, C0 + 4 * st, E, TOP);
  } else k.pane(f, B, C0, E, TOP, 0, L.office(8, 0.4, { cell: [E - B, st], litShare: 0.25, frame: [0.25, 0.5], frameColor: L.WHITE }));
  acs(k, f, [1.2, 9.6, 10.9, 12.2], L.B0 + 0.68, 0, 1.05);
  acs(k, f, [19.6, 20.9], L.B0 + 0.68, 0, 1.05);
  acs(k, f, [15.4, 16.6], L.B0 + 0.1, d, 0.75);
  acs(k, f, [19.8, 20.8], L.B0 + 0.08, 0, 0.7);
  if (k.near) { k.use(L.MULL).box(f, 9, L.B0 + 1.1, 0, 13.6, L.B0 + 1.2, 0.08, 49); }
}

function mccallum(k: Kit, f: HeroFrame) {
  const E = L.LEN_M - L.CHAMF;
  // second storey: low windows in three groups, the last carrying the yellow sign
  const y0 = SOF + 1.2, y1 = y0 + 1.4, r = new Rng(12), drop = 1.8;
  if (k.near) {
    const gs: [number, number][] = [[1, 8.4], [9.2, 16.6], [17.4, 24.8]];
    k.use(L.CONC).wall(f, 0, SOF, E, fy(1) - drop, 0, gs.map(([a, b]) => [a, y0, b, y1] as Hole));
    gs.forEach(([a, b], i) => {
      k.use(L.CONC_IN).reveal(f, a, y0, b, y1, -0.2, 0);
      if (i === 2) k.use(L.art('signs', 0.45, { bounce: 0, glowColor: '#ffe080' })).cell(f, a, y0, b, y1, -0.2, L.SIGN.yellow);
      else { glazing(k, f, a, b, y0, y1, -0.2, 60 + i, i ? 1.0 : 0.6, r); k.use(L.FRAME); for (let j = 1; j < 5; j++) k.box(f, a + j * 1.48 - 0.04, y0, -0.2, a + j * 1.48 + 0.04, y1, -0.14, 13); }
    });
  } else k.use(L.CONC).rect(f, 0, SOF, E, fy(1) - drop);
  stack(k, f, 0, E, 9, 1, L.ROWS, 6, [1, 4], true, drop);
  crown(k, f, 0.8, E - 0.4, 3, 3, 8);
  k.use(L.CONC).rect(f, 0, C0, 0.8, TOP); k.rect(f, E - 0.4, C0, E, TOP);
}

/** Chamfered corner and the side facing the lane. */
function side(k: Kit, c: HeroFrame, f: HeroFrame) {
  for (const g of [c, f]) {
    k.use(L.CONC).rect(g, 0, -1, g.len, L.B0);
    const n = Math.max(1, Math.round((g.len - 1.2) / 2.6));
    if (k.near) {
      const r = new Rng(Math.round(g.len * 10)), holes: Hole[] = [];
      for (let i = 0; i < 11; i++) {
        const y = fy(i) + SILL, h: Hole = [0.8, y, g.len - 0.8, y + 1.6]; holes.push(h);
        k.use(L.CONC_IN).reveal(g, ...h, -0.25, 0);
        k.pane(g, ...h, -0.25, L.office(800 + i, r.chance(0.2) ? 0.4 : 0, { bars: [n, 1], frameColor: L.WHITE, grade: { bar: 0.25 } }));
      }
      k.use(L.CONC).wall(g, 0, L.B0, g.len, TOP, 0, holes);
    } else k.pane(g, 0, L.B0, g.len, TOP, 0, L.office(9, 0.4, { cell: [g.len / Math.max(1, n / 3), STOREY], litShare: 0.2, frame: [0.2, 0.5], frameColor: L.WHITE }));
  }
}

export function body(k: Kit) {
  const { LEN_M: M, LEN_C: C, CHAMF: H } = L;
  const ring: Vec2[] = [L.P(0, 0), L.P(M - H, 0), L.P(M, -H), L.P(M, -C), L.P(0, -C)];
  mccallum(k, L.face(0, 0, M - H, 0));
  cecil(k, L.face(0, -C, 0, 0));
  side(k, L.face(M - H, 0, M, -H), L.face(M, -H, M, -C));
  k.use(L.CONC).rect(L.face(M, -C, 0, -C), 0, -1, M, TOP);
  k.use(L.ROOF).cap(ring, TOP);
  k.use(L.CONC_IN).prism(L.boxR(6, -18, 16, -9), TOP, TOP + 3.2);
}
