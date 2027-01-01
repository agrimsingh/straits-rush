// The Tanjong Pagar Road wing: cross pylon, sawtooth window bands, the curved corner and the finned roof screen.
import { frameOn, LOCAL } from '../../api';
import type { Vec2 } from '../../../core/types';
import type { Hole, Kit } from './kit';
import { M, paint, plaster, sunk, tex, vary, weathered } from './look';
import { ac, Path, skin, sweep, xz } from './parts';
import { REGIONS } from './regions';
import { arcC, BAND0, BAND1, E, floorAt, fw, HALL, HTOP, KC, LEDGE, LW, PYLON, S, SCREEN, SLAB0, SOFFIT, TOP, W, WING } from './plan';

const NC = 17, BH = 2.35, BD = 0.7, WP = 1.5;
const PIER = plaster('#dcc0ae', { wear: 0.12, rough: 0.9, bounce: 0.4 });
const WALL = tex({ atlas: { scan: 0.15, normal: 0.6 }, weather: 0.08 });
const BAR = paint('#d8d4cc', { rough: 0.45, wear: 0.08, detail: 0.2, bounce: 0.4 });
export const westPath = (n: number) => new Path([W(PYLON), ...arcC(n), S(WING)]);
/** Roof outline of the west wing. */
export const westRing = (n: number): Vec2[] => [...westPath(n).p, HALL[1], HALL[0], E(SLAB0, 5.5), W(PYLON, 11.5)];

function cell(k: Kit, cw: number, v: number) {
  return k.mod(`cell${v}`, (q) => {
    const L = LOCAL, f0 = -0.06, lip = 0.1;
    // Plan of one cell: a short nose, the solid panel running back, the glazed return and the pier in front of the next nose.
    const back: Vec2 = [cw - 0.28, -BD], head: Vec2 = [cw - 0.08, -0.22], nose: Vec2 = [cw, f0];
    const run = (a: Vec2, b: Vec2) => q.quad(q.p(L, a[0], 0, a[1]), q.p(L, b[0], 0, b[1]), q.p(L, b[0], BH, b[1]), q.p(L, a[0], BH, a[1]));
    q.use(tex({ bounce: 0.3 }));
    q.mapped(REGIONS[`cell${v}`], [0, 0, back[0] - lip, BH], () => q.mesh(q.p(L, lip, 0, f0), q.p(L, back[0], 0, -BD), q.p(L, back[0], BH, -BD), q.p(L, lip, BH, f0), 5));
    q.use(PIER); run([0, f0], [lip, f0]); run(head, nose);
    const r = frameOn(back, head), t = 0.035;
    q.pane(r, 0, 0, r.len, BH, 0, { room: 'office', tint: '#55585a', lit: 0, reflect: 0.45, depth: 4, kelvin: 4000, blind: v === 2 ? 0.25 : 0 });
    q.use(BAR);
    for (let i = 1; i < 4; i++) q.box(r, 0, (BH * i) / 4 - 0.035, 0, r.len, (BH * i) / 4 + 0.035, 0.05, 49);
    q.rect(r, 0, 0, t, BH, 0.045); q.rect(r, r.len - t, 0, r.len, BH, 0.045);
  });
}

function small(k: Kit, v: number) {
  return k.mod(`small${v}`, (q) => {
    const L = LOCAL, w = 0.3, h = 1.25, t = 0.09, p = 0.16;
    q.use(M.yellow);
    q.box(L, -w - t, -t, -0.1, w + t, 0, p, 61); q.box(L, -w - t, h, -0.1, w + t, h + t, p, 61);
    q.box(L, -w - t, 0, -0.1, -w, h, p, 13); q.box(L, w, 0, -0.1, w + t, h, p, 13);
    if (v === 0) {
      q.use(M.void); q.rect(L, -w, 0, w, h, 0.04);
      q.use(paint('#b8b4aa', { rough: 0.5 }));
      for (let i = 0; i < 9; i++) { const y = 0.06 + i * 0.135; q.quad(q.p(L, -w, y, 0.1), q.p(L, w, y, 0.1), q.p(L, w, y + 0.1, 0.05), q.p(L, -w, y + 0.1, 0.05)); }
    } else {
      q.pane(L, -w, 0, w, h, 0.04, { room: 'office', tint: '#4a5258', lit: 0, reflect: 0.4, depth: 4, blind: v === 2 ? 0.6 : 0 });
      q.use(M.frame); q.box(L, -w, h * 0.62, 0.04, w, h * 0.62 + 0.06, 0.09, 49); q.box(L, -0.03, 0, 0.04, 0.03, h * 0.62, 0.09, 13);
    }
  });
}

export function west(k: Kit) {
  const n = [16, 10, 5][k.lod], P = westPath(n), flat = LW - KC.tl - PYLON, f = fw(PYLON, LW - KC.tl);
  const b0 = BAND0 - PYLON, b1 = BAND1 - PYLON, cw = (b1 - b0) / NC;
  const bands: Hole[] = [0, 1, 2].map((i) => [b0, floorAt(i) + 0.15, b1, floorAt(i) + 0.15 + BH]);

  k.use(WALL); k.mapped(REGIONS.west, [0, SOFFIT, P.len, SCREEN], () => k.wall(f, 0, SOFFIT, flat, SCREEN, 0, k.far ? [] : bands, 2));
  bands.forEach((o, i) => {
    const [s0, h0, s1, h1] = o;
    if (k.near) {
      k.use({ ...sunk(M.peachUp, 0.8), bounce: 0.5 }); k.reveal(f, ...o, -BD, 0);
      for (let j = 0; j < NC; j++) k.put(cell(k, cw, (j * 5 + i * 2) % 7 < 4 ? 0 : 1 + ((j + i) % 2)), f, s0 + j * cw, h0, 0, { win: { seed: 100 + i * 20 + j, lit: i === 1 && j === 11 ? 0.3 : 0 } });
      if (i === 2) ac(k, f, s0 + 14.6 * cw, h0, -0.45);
      if (i === 0) ac(k, f, s0 + 5.6 * cw, h0, -0.45);
    } else if (!k.far) {
      k.use(sunk(M.peachUp, 0.8)); k.reveal(f, ...o, -BD, 0);
      for (let j = 0; j < NC; j++) {
        const x = s0 + j * cw, a = x + cw - 0.28, b = x + cw - 0.08;
        k.use(PIER); k.quad(k.p(f, x, h0, -0.06), k.p(f, a, h0, -BD), k.p(f, a, h1, -BD), k.p(f, x, h1, -0.06));
        k.quad(k.p(f, b, h0, -0.22), k.p(f, x + cw, h0, -0.06), k.p(f, x + cw, h1, -0.06), k.p(f, b, h1, -0.22));
        const r = frameOn(xz(f, a, -BD), xz(f, b, -0.22));
        k.pane(r, 0, h0, r.len, h1, 0, { room: 'office', tint: '#55585a', lit: 0, reflect: 0.45, depth: 4, bars: [1, 4], frameColor: '#c8c4bc' });
      }
    } else { k.use({ ...M.peachUp, joints: [cw, 0, 0.25, 0.8] }); k.rect(f, ...o, 0.04); }
    k.use(M.yellow); k.box(f, s0, h0 - 0.28, 0, s1 + 0.4, h0, 0.32, k.near ? 45 : 33);
    if (!k.far) { k.use(weathered(M.yellow, 0.3)); k.floor(f, s0, 0, s1 + 0.4, 0.32, h0); }
  });

  // Curved corner with three rows of small windows.
  const Q = P.cut(flat, P.len);
  k.use(WALL); k.mapped(REGIONS.west, [-flat, SOFFIT, P.len - flat, SCREEN], () => skin(k, Q, SOFFIT, SCREEN));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 12; j++) {
    const t = Q.tan(0.5 + j * WP, 0, 1), h = floorAt(i) + 0.75;
    if (k.near) k.put(small(k, (j * 7 + i * 3) % 5 < 3 ? 0 : 1 + (j % 2)), t, 0.5, h, 0);
    else if (!k.far) { k.use(M.yellow); k.box(t, 0.11, h - 0.1, -0.1, 0.89, h + 1.35, 0.14, 13); k.use(paint('#55575a')); k.rect(t, 0.2, h, 0.8, h + 1.25, 0.16); }
    else if (j % 3 === 0) { const c = Q.chord(0.5 + j * WP - WP / 2, 0.5 + (j + 2.5) * WP, 0.1); k.pane(c, 0, h, c.len, h + 1.25, 0, { room: 'office', lit: 0, cell: [WP, 1.25], litShare: 0, frame: [0.5, 0.05], frameColor: '#d8c8a0' }); }
  }
  // End wall against the hall.
  const e = frameOn(S(WING), HALL[1]);
  k.use(M.cream); k.rect(e, 0, SOFFIT, e.len, SCREEN);

  // Finned roof screen between yellow rails.
  k.use(M.yellow);
  if (k.far) { skin(k, P, SCREEN - 0.1, SCREEN + 0.1, 0.05); skin(k, P, TOP - 0.18, TOP, 0.05); }
  else {
    sweep(k, P, [[-0.05, SCREEN - 0.1], [0.1, SCREEN - 0.08], [0.1, SCREEN + 0.1], [-0.3, SCREEN + 0.1]], false);
    sweep(k, P, [[-0.3, TOP - 0.18], [0.08, TOP - 0.18], [0.08, TOP], [-0.3, TOP]], false);
  }
  // The real fins stand so close that the screen reads as one pale ribbed surface. Filtered joints keep it steady from the junction.
  k.use(plaster('#e6e1d8', { wear: 0.1, rough: 0.85, bounce: 0.25, joints: [0.28, 0, 0.08, 0.7] }));
  skin(k, P, SCREEN, TOP, -0.06);
  if (!k.far) { k.use(M.cream); sweep(k, P, [[-0.28, TOP - 0.18], [-0.28, SCREEN - 0.3]]); }
  k.use(M.cream); k.rect(e, 0, SCREEN, e.len, TOP);
  const R = westRing(n);
  k.use(M.deck); k.cap(R, SCREEN - 0.3);
  k.use(M.cream);
  const tail = new Path([HALL[1], HALL[0], E(SLAB0, 5.5), W(PYLON, 11.5), W(PYLON)]);
  skin(k, tail, 16.5, SCREEN - 0.3);
  const hw = frameOn(HALL[0], HALL[1]); k.rect(hw, 0, SCREEN - 0.3, hw.len, HTOP);

  // Pylon carrying the cross.
  const pf = fw(PYLON - 0.4, PYLON + 0.4), pt = 22.6;
  k.use({ ...M.peachUp, joints: [0, 3.5, 0.02, 0.2] }); k.bevel(pf, 0, SOFFIT, -4.5, 0.8, pt, 0.45, 0.05, 29);
  k.box(pf, 0, SOFFIT, -4.5, 0.8, pt, 0, 2);
  // Close the step between the two roof decks behind the pylon.
  k.use(M.cream); k.side(pf, 0.4, -11.5, -4.5, SCREEN - 0.3, LEDGE + 0.6, 1);
  k.use(vary(M.peachUp, 1.03)); k.box(pf, -0.06, pt - 0.5, -4.5, 0.86, pt, 0.55, 61);
  if (k.near) {
    // Conduit feeding the cross, with its junction box.
    k.use(paint('#cfc4b8', { rough: 0.6, wear: 0.3 })); k.post(pf, -0.04, -2.2, 0.03, LEDGE, pt - 0.5, 5, 0.03, false);
    k.use(M.alu); k.box(pf, -0.14, 20.6, -2.35, 0, 21.0, -2.05, 54);
  }
  k.use(paint('#f0f0ee', { rough: 0.4, glow: 1.1, glowColor: '#f4f6ff' }));
  const cr = frameOn([pf.o[0] + pf.t[0] * 0.4 + pf.n[0] * 1.2, pf.o[1] + pf.t[1] * 0.4 + pf.n[1] * 1.2], [pf.o[0] + pf.t[0] * 0.4 - pf.n[0] * 0.8, pf.o[1] + pf.t[1] * 0.4 - pf.n[1] * 0.8]);
  k.box(cr, 0.9, pt, -0.1, 1.1, pt + 2.6, 0.1, 31);
  k.box(cr, 0.25, pt + 1.7, -0.1, 1.75, pt + 1.9, 0.1, 63);
}
