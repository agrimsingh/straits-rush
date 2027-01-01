// The tower: punched granite windows, a louvred screen around the west corner and a glazed bay high on the northwest end.
import { Rng } from '../../../core/geom';
import { LOCAL } from '../../api';
import type { HeroFrame } from '../../api';
import type { Hole, Kit } from './kit';
import { CROWN, LOUVRED, ROWS, STOREY, T0, TD, TL, TTOP, boxR } from './layout';
import { GREY, LAMPW, face, glaze, glazeLit, litwin, lobby, office, revealLit, teal } from './look';
import type { Mats } from './look';
import { blades, floorPlan, pair } from './parts';
import { NIGHT } from './tune';

const fy = (i: number) => T0 + i * STOREY;
/** The lower floors and the top floors stay busier in the evening. */
const bias = (i: number) => (i < 3 ? 0.15 : i === 5 || i === 8 ? 0.15 : i > 10 ? 0.05 : i === 6 ? -0.08 : 0);

/** Lit windows of the northwest end by storey, as the night photos show them: busy low down, scattered above. */
const END: Record<number, string> = { 1: '110', 2: '011', 3: '000', 4: '110', 5: '000', 6: '011', 7: '000', 8: '100', 9: '000', 10: '110', 11: '000', 12: '001', 13: '000' };
/** Lit groups behind the tower blades by storey. */
const SCREEN: Record<number, Record<number, string>> = {
  12: { 3: '1', 6: '1', 10: '1' },
  21: { 5: '1100', 8: '0011', 11: '0100' },
};
/** Lit groups on the Maxwell Road front by storey; the floors just above the podium canopy carry a few runs. */
const FRONT: Record<number, string> = {
  4: '0110000000000000', 5: '0000111000001100', 6: '1100000000000000', 7: '0000001110000000', 8: '0011000000110000',
  9: '0000000000000110', 10: '0001100000000000', 11: '0000000111100000', 12: '1100000000001000', 13: '0000011000000110',
};

/** Teal glazing behind blades over storeys i0..i1. */
function screen(k: Kit, M: Mats, f: HeroFrame, s0: number, s1: number, i0: number, i1: number, seed: number, e0 = 0, e1 = 0) {
  const w = s1 - s0, bays = Math.max(1, Math.round(w / 2.2)), y0 = fy(i0) + 1.0, d = -0.35;
  if (!k.near) {
    k.use(M.stone).rect(f, s0, fy(i0), s1, y0);
    k.pane(f, s0, y0, s1, fy(i1), 0, teal(seed, 0.6, { cell: [w / 3, STOREY], litShare: NIGHT.share * 0.8, bars: [2, 6], frameColor: '#8e9498', grade: { bar: 0.2, gain: 1 } }));
    return;
  }
  k.use(M.stone).rect(f, s0, fy(i0), s1, y0);
  const g = Math.max(1, Math.round(w / 4.4)), gw = w / g;
  for (let i = i0; i < i1; i++) {
    const a = i === i0 ? y0 : fy(i) + 0.35, on = SCREEN[seed]?.[i] ?? '';
    for (let j = 0; j < g; j++) {
      const lit = on[j] === '1';
      k.use(lit ? glazeLit(NIGHT.end) : glaze(1 + (i / ROWS) * 0.3));
      k.strip1(f, s0 + gw * j, a, s0 + gw * (j + 1), fy(i + 1), d, ((i * 3 + j * 2 + seed) % 12) * 2.15);
    }
    if (i > i0) k.use(M.spandrel).rect(f, s0, fy(i), s1, a, d);
  }
  k.use(M.reveal);
  if (!e0) k.jamb(f, s0, y0, fy(i1), d, 0, 1);
  if (!e1) k.jamb(f, s1, y0, fy(i1), d, 0, -1);
  k.flat(f, s0, s1, d, 0, y0); k.flat(f, s0, s1, d, 0, fy(i1), true);
  blades(k, M, f, s0, s1, y0 + 0.05, fy(i1) - 0.05, Math.round((fy(i1) - y0) / 0.55), d, bays, e0, e1, 0.65, false);
}

const WW = 2.9, WH = 2.1, REC = 0.5, SILL = 0.95;
/** One recessed window: three lights, a high transom, a sun blade and a projecting sill. Centred on s = 0. */
function win(k: Kit, M: Mats) {
  const a = -WW / 2, b = WW / 2;
  k.use(M.reveal).reveal(LOCAL, a, 0, b, WH, -REC, 0);
  k.pane(LOCAL, a, 0, b, WH, -REC, office(1, 0, { bars: [3, 1] }));
  k.use(M.frame).box(LOCAL, a, 1.55, -REC, b, 1.63, -REC + 0.08, 33);
  // sun hood over each window and a projecting sill
  k.use(M.blade).box(LOCAL, a, WH - 0.1, -REC, b, WH, 0.2, 33);
  k.use(M.trim).box(LOCAL, a - 0.1, -0.16, 0, b + 0.1, 0, 0.16, 17);
}

/** The same window switched on: photographed office light spilling onto the reveals. */
function winLit(k: Kit, M: Mats, v: number, warm: boolean) {
  const a = -WW / 2, b = WW / 2;
  const rec = 0.3;
  k.use(revealLit()).reveal(LOCAL, a, 0, b, WH, -rec, 0);
  k.use(litwin(v % 2 ? 0.85 : 1, warm)).strip1(LOCAL, a, 0, b, WH, -rec, v * WW);
  k.use(M.blade).box(LOCAL, a, WH - 0.08, -rec, b, WH, 0.15, 33);
  k.use(M.trim).box(LOCAL, a - 0.1, -0.16, 0, b + 0.1, 0, 0.16, 17);
}

/** Granite wall with a grid of windows. */
function grid(k: Kit, M: Mats, f: HeroFrame, s0: number, s1: number, cols: number, i0: number, i1: number, seed: number) {
  const pitch = (s1 - s0) / cols;
  if (!k.near) {
    k.pane(f, s0, fy(i0), s1, fy(i1), 0, office(seed, 1.0, { cell: [pitch, STOREY], litShare: NIGHT.share, frame: [1 - WW / pitch, 1 - WH / STOREY], frameColor: GREY, grade: { gain: 1 } }));
    return;
  }
  const holes: Hole[] = [];
  for (let i = i0; i < i1; i++) {
    const plan = floorPlan(seed * 100 + i, cols, bias(i));
    if (seed === 11) plan.forEach((o, c) => { o.lit = END[i]?.[c] === '1' ? +(NIGHT.win * NIGHT.end * (c === 1 ? 1 : 0.9)).toFixed(2) : 0; o.kelvin = i < 3 ? 4400 : 5200; o.blind = 0; o.room = 'office-open'; });
    if (seed === 22 && FRONT[i]) plan.forEach((o, c) => { o.lit = FRONT[i][c] === '1' ? NIGHT.win : 0; o.kelvin = i % 3 ? 5200 : 4800; o.blind *= 0.5; });
    for (let c = 0; c < cols; c++) {
      const x = s0 + (c + 0.5) * pitch, y = fy(i) + SILL, o = plan[c];
      holes.push([x - WW / 2, y, x + WW / 2, y + WH]);
      if (o.lit > 0.2) { const v = (c + i) % 4, warm = o.kelvin < 5000; k.inst(`winlit${v}${warm ? 'w' : ''}`, f, x, y, 0, (q) => winLit(q, M, v, warm)); }
      else k.inst('win', f, x, y, 0, (q) => win(q, M), { win: { seed: o.seed * 3 + (c % 3), lit: o.lit, kelvin: o.kelvin, blind: o.blind, room: o.room } });
    }
  }
  k.use(M.tower).wall(f, s0, fy(i0), s1, fy(i1), 0, holes);
}

/** Taller second-storey windows over pale spandrels. */
function gallery(k: Kit, M: Mats, f: HeroFrame, s0: number, s1: number, cols: number, seed: number) {
  const pitch = (s1 - s0) / cols, w = pitch - 0.9, a = fy(0) + 0.3, b = fy(1) - 0.35;
  if (!k.near) { k.pane(f, s0, fy(0), s1, fy(1), 0, office(seed, 0.8, { cell: [pitch, STOREY], litShare: 0.9, frame: [0.9 / pitch, 0.25], frameColor: GREY, grade: { gain: 1 } })); return; }
  const holes: Hole[] = [];
  for (let c = 0; c < cols; c++) {
    const x = s0 + (c + 0.5) * pitch;
    holes.push([x - w / 2, a, x + w / 2, b]);
    k.use(M.reveal).reveal(f, x - w / 2, a, x + w / 2, b, -0.35, 0);
    k.use(M.trim).rect(f, x - w / 2, a, x + w / 2, a + 0.7, -0.35);
    k.pane(f, x - w / 2, a + 0.7, x + w / 2, b, -0.35, office(seed, 0.9 * NIGHT.end, { room: 'office-open', kelvin: 4600, bars: [2, 1], depth: 8 }));
  }
  k.use(M.stone).wall(f, s0, fy(0), s1, fy(1), 0, holes);
}

/** Open ground storey: piers in front of recessed glazing. */
function arcade(k: Kit, M: Mats, f: HeroFrame, s0: number, s1: number, n: number, seed: number, floor: number) {
  const pitch = (s1 - s0) / n, head = T0 - 0.8, back = -2.8, pw = 1.2;
  if (!k.near) { k.pane(f, s0, -1, s1, T0, 0, lobby(seed, 0.6, { cell: [pitch, T0 + 1], litShare: 0.9, frame: [0.25, 0.2], frameColor: GREY })); return; }
  k.use(M.stone).rect(f, s0, head, s1, T0);
  k.use(M.ceil).flat(f, s0, s1, back, 0, head, true);
  k.use(M.pave).flat(f, s0, s1, back, 0.6, floor);
  k.use(M.pierIn).rect(f, s0, -1, s1, floor, 0.6);
  const r = new Rng(seed);
  for (let i = 0; i <= n; i++) {
    const a = Math.min(s1 - pw, Math.max(s0, s0 + i * pitch - pw / 2));
    k.use(M.pier).rect(f, a, -1, a + pw, head); k.use(M.pierIn).box(f, a, -1, back, a + pw, head, 0, 12);
    if (i === n) break;
    const x0 = a + pw, x1 = i === n - 1 ? s1 - pw : s0 + (i + 1) * pitch - pw / 2, c = (x0 + x1) / 2;
    k.pane(f, x0, floor, x1, head, back, lobby(seed * 10 + (i >> 1), r.range(0.7, 0.85) * NIGHT.end, { bars: [2, 1], kelvin: 3400 }));
    pair(k, f, c, -1.4, head);
    k.light(k.p(f, c, head - 0.5, -1.3), LAMPW, 0.8, 7);
  }
}

function northwest(k: Kit, M: Mats, f: HeroFrame) {
  const W = f.len, g0 = 0.8, g1 = 13.4, l0 = 17.8;
  arcade(k, M, f, 0, W, 5, 3, 1.05);
  gallery(k, M, f, g0, g1, 3, 10);
  grid(k, M, f, g0, g1, 3, 1, ROWS, 11);
  k.use(M.tower).rect(f, 0, T0, g0, TTOP); k.rect(f, g0, fy(ROWS), W, TTOP);
  k.rect(f, g1, T0, l0, fy(ROWS));
  screen(k, M, f, l0, W, 0, ROWS, 12, 0, 0.3);
  // projecting glazed bay rising above the parapet
  const b0 = 13.8, b1 = 17.3, i0 = 9, i1 = ROWS + 1.5, out = 1.3;
  for (let i = i0; i < i1; i++) {
    const y0 = fy(i), y1 = fy(Math.min(i + 1, i1));
    const w = teal(90 + i, [0.1, 0.1, 0.35, 0.1, 0.1, 0.3, 0.1][i - i0], { bars: [2, 1], kelvin: 4800, tint: '#4a86a8' });
    k.pane(f, b0, y0, b1, y1, out, w);
    if (k.far) continue;
    const sw = { ...w, bars: [1, 1] as [number, number] };
    k.win(k.p(f, b0, y0, -2), k.p(f, b0, y0, out), k.p(f, b0, y1, out), k.p(f, b0, y1, -2), sw);
    k.win(k.p(f, b1, y0, out), k.p(f, b1, y0, -2), k.p(f, b1, y1, -2), k.p(f, b1, y1, out), sw);
    k.use(M.frame).box(f, b0 - 0.06, y0 - 0.15, 0, b1 + 0.06, y0 + 0.15, out + 0.06, 61);
  }
  k.use(M.trim).box(f, b0 - 0.1, fy(i1) - 0.1, -2, b1 + 0.1, fy(i1) + 0.4, out + 0.1);
  k.use(M.stone2).box(f, b0, TTOP, -2.2, b1, fy(i1), -2, 2);
}

export function tower(k: Kit, M: Mats) {
  const front = face(0, 0, TL, 0), se = face(TL, 0, TL, -TD), rear = face(TL, -TD, 0, -TD), nw = face(0, -TD, 0, 0);
  northwest(k, M, nw);

  // Maxwell Road front
  arcade(k, M, front, 3, 8, 1, 4, 0.7);
  k.use(M.stone).rect(front, 0, -1, 3, T0); k.rect(front, 8, -1, TL, T0);
  k.rect(front, 0, fy(ROWS), TL, TTOP);
  k.rect(front, LOUVRED, T0, LOUVRED + 0.8, fy(ROWS)); k.rect(front, TL - 0.8, T0, TL, fy(ROWS));
  screen(k, M, front, 0, LOUVRED, 0, ROWS - 1, 21, 0.3, 0);
  grid(k, M, front, 0, LOUVRED, 4, ROWS - 1, ROWS, 23);
  grid(k, M, front, LOUVRED + 0.8, TL - 0.8, 16, 0, ROWS, 22);

  // southeast end: three columns and a blank core behind
  k.use(M.stone).rect(se, 0, -1, TD, T0); k.rect(se, 0, fy(ROWS), TD, TTOP); k.rect(se, 0, T0, 0.8, fy(ROWS)); k.rect(se, 13.4, T0, TD, fy(ROWS));
  grid(k, M, se, 0.8, 13.4, 3, 0, ROWS, 31);
  k.use(M.stone2).box(se, 15, -1, 0, TD, CROWN + 1.5, 1.2, 29);

  // rear, hidden by the east wing
  k.use(M.stone).rect(rear, 0, -1, TL, T0); k.rect(rear, 0, fy(ROWS), TL, TTOP);
  k.pane(rear, 0, T0, TL, fy(ROWS), 0, office(32, 0.7, { cell: [TL / 20, STOREY], litShare: NIGHT.share, frame: [0.33, 0.43], frameColor: GREY, grade: { gain: 1 } }));

  k.use(M.roof).cap(boxR(0, -TD, TL, 0), TTOP);
  k.use(M.stone2).prism(boxR(30, -18, 60, -7), TTOP, CROWN + 1);
  if (k.far) return;
  // slatted trellis along the roof edge
  for (const f of [front, nw, se]) {
    k.use(M.blade).box(f, 0, CROWN - 0.35, 0.2, f.len, CROWN, 0.5, 61);
    k.box(f, 0, CROWN - 0.3, -3.2, f.len, CROWN, -2.9, 33);
    if (!k.near) continue;
    for (let s = 1; s < f.len; s += 4.3) k.use(M.frame).box(f, s - 0.1, TTOP, -1.2, s + 0.1, CROWN - 0.3, -1.0, 15);
    k.use(M.bladeU);
    for (let s = 0.4; s < f.len; s += 1.4) k.box(f, s - 0.06, CROWN - 0.3, -3.2, s + 0.06, CROWN - 0.05, 0.3, 36);
  }
}
