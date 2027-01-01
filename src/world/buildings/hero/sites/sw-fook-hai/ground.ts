// Ground storey under the cantilever: raised walkway, the Chan Brothers corner, eateries along Upper Hokien Street and the main entrance.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroMat, HeroRoom, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { inner, lamp, M, paint, S, shopGlass, wood } from './look';
import { ac, across, awning, board, bulb, cctv, DAY, disc, fitting, hash, louvres, pendant, pipe, potted, rail, reseed, shutter, stand, stool, table, umbrella } from './parts';
import type { Fin } from './parts';
import { E, edges, FL, SHOPS, SOF, WALK } from './plan';

const F = edges(SHOPS), W = edges(WALK);
const HEAD = FL + 2.9;
const WARM: Hex = '#ffd2a0', COOL: Hex = '#e6eeff';

/** Glazed shopfront with an interior-mapped room. */
function front(k: Kit, f: HeroFrame, a: number, b: number, room: HeroRoom, seed: number, lit: number, o: { top?: number; frame?: HeroSurface; kelvin?: number; wall?: HeroSurface; door?: number; gain?: number; bare?: boolean } = {}) {
  const top = o.top ?? HEAD, n = Math.max(1, Math.round((b - a) / 1.4)), w = (b - a) / n, g = k.near ? -0.15 : 0;
  const win = shopGlass(room, seed, lit, { kelvin: o.kelvin ?? 3800, grade: { gain: o.gain ?? 0.8, steady: 0.4 } });
  k.use(o.wall ?? M.inner); if (!o.bare) k.rect(f, a, top, b, SOF);
  if (!k.near) { k.pane(f, a, FL, b, top, 0, { ...win, bars: [n, 1] }); return; }
  k.reveal(f, a, FL, b, top, g, 0);
  k.pane(f, a, FL, b, top, g, win);
  k.use(o.frame ?? M.mullL);
  for (let i = 0; i <= n; i++) { const x = Math.min(b - 0.03, Math.max(a + 0.03, a + i * w)); k.box(f, x - 0.03, FL, g, x + 0.03, top, g + 0.07, 13); }
  k.box(f, a, top - 0.07, g, b, top, g + 0.07, 33); k.box(f, a, FL, g, b, FL + 0.08, g + 0.07, 17);
  k.box(f, a, FL + 2.4, g, b, FL + 2.46, g + 0.07, 49);
  const dI = o.door ?? Math.floor(n / 2);
  k.use(M.steel); const x = a + (dI + 1) * w - 0.15; k.box(f, x - 0.015, FL + 0.8, g + 0.07, x + 0.015, FL + 1.6, g + 0.12, 61);
}

/** Dark clerestory glazing over a shopfront. */
function clere(k: Kit, f: HeroFrame, a: number, b: number, h0: number, seed: number, lit = 0) {
  const n = Math.max(1, Math.round((b - a) / 1.5));
  k.pane(f, a, h0, b, SOF, 0.01, { room: 'office', tint: '#2a2e34', lit, kelvin: 4500, seed, reflect: 0.3, bars: [n, 1], frameColor: '#2c2e32', grade: { gain: 0.45, steady: 0.5, bar: 0.06 } });
}

type In = (m: HeroMat, c: Hex, g?: number) => HeroSurface;
interface Room { I: In; fin: Fin; L: HeroFrame; R: HeroFrame; e: number; c: number }

/** Shell of a modelled room behind an opening. */
function room(k: Kit, f: HeroFrame, a: number, b: number, deep: number, ceil: number, glow: Hex, wall: Hex, floor: Hex, lv = 1): Room {
  const I: In = (m, c, g = 0.1) => inner(m, c, +(g * lv).toFixed(3), glow);
  const e = -deep, n = Math.ceil(deep / 2);
  for (let i = 0; i < n; i++) {
    const d1 = (-deep * i) / n, d0 = (-deep * (i + 1)) / n, fall = 1 - (0.6 * i) / n;
    k.use(I('tile', floor, 0.06 * fall)); k.floor(f, a, d0, b, d1, FL);
    k.use(I('plaster', '#c8c4bc', 0.08 * fall)); k.floor(f, a, d0, b, d1, ceil, true);
    k.use(I('plaster', wall, 0.07 * fall)); k.side(f, a, d0, d1, FL, ceil, 1); k.side(f, b, d0, d1, FL, ceil, -1);
  }
  k.use(I('plaster', wall, 0.05)); k.rect(f, a, FL, b, ceil, e);
  const nx = Math.max(1, Math.round((b - a) / 3));
  for (let i = 0; i < nx; i++) for (let d = -1.2; d > e + 0.5; d -= 2.6) {
    const x = a + ((b - a) * (i + 0.5)) / nx;
    k.use({ ...lamp(glow, 1.4), indoor: 1 }); k.floor(f, x - 0.5, d - 0.08, x + 0.5, d + 0.08, ceil - 0.02, true);
    k.light(k.p(f, x, ceil - 0.5, d), glow, 1.1 * lv, 5, [0, -1, 0], 1.3);
  }
  return { I, fin: (m) => ({ ...m, indoor: 1, glow: 0.07 * lv, glowColor: glow, bounce: 0 }), L: across(f, a, e, deep, 1), R: across(f, b, e, deep, -1), e, c: ceil };
}

function clearFront(k: Kit, f: HeroFrame, a: number, b: number, top: number, n: number, frame: HeroSurface = M.mullL, open = -1, open2 = -1) {
  const w = (b - a) / n;
  k.use(M.glass);
  for (let i = 0; i < n; i++) if (i !== open && i !== open2) k.rect(f, a + i * w, FL, a + (i + 1) * w, top, -0.1);
  k.use(frame);
  for (let i = 0; i <= n; i++) { const x = Math.min(b - 0.03, Math.max(a + 0.03, a + i * w)); k.box(f, x - 0.03, FL, -0.14, x + 0.03, top, -0.06, 15); }
  k.box(f, a, top - 0.06, -0.14, b, top, -0.06, 35); k.box(f, a, FL + 2.4, -0.14, b, FL + 2.45, -0.06, 51);
}

/** Counter with a steel top. */
function counter(k: Kit, f: HeroFrame, a: number, b: number, d: number, body: HeroSurface, top: HeroSurface) {
  k.use(body); k.box(f, a, FL, d - 0.6, b, FL + 0.95, d, 31);
  k.use(top); k.box(f, a - 0.03, FL + 0.95, d - 0.65, b + 0.03, FL + 1.0, d + 0.08, 63);
}

function letters(k: Kit, f: HeroFrame, art: string, c: number, h: number, w: number, ht: number, tint: Hex) {
  if (k.far) return;
  k.use(S('plaster', tint, { sculpt: art, rough: 0.8, bounce: 0.5, fill: 0.03, wear: 0.1 }));
  k.rect(f, c - w / 2, h - ht / 2, c + w / 2, h + ht / 2, 0.015);
}

// ---------- walkway ----------
function walkway(k: Kit) {
  k.use(M.pave);
  if (k.near) {
    // Lay the tiles along each edge.
    W.forEach((f, i) => {
      const g = F[i];
      for (const [a, b, cut] of spans(k, i)) {
        const n = Math.max(1, Math.round((b - a) / 2.4)), d = cut ? -CUT : 0;
        for (let q = 0; q < n; q++) {
          const s0 = a + ((b - a) * q) / n, s1 = a + ((b - a) * (q + 1)) / n;
          k.quad(k.p(f, s0, FL, d), k.p(f, s1, FL, d), k.p(g, (g.len * s1) / f.len, FL, -0.3), k.p(g, (g.len * s0) / f.len, FL, -0.3));
        }
      }
    });
  } else k.cap(WALK, FL);
  W.forEach((f, i) => {
    if (k.far) { k.use(M.plinth); k.rect(f, 0, -0.5, f.len, FL); return; }
    for (const [a, b, cut] of spans(k, i)) {
      if (cut) { steps(k, f, a, b); continue; }
      const nose = i === E.sb && a > 1 ? M.noseB : M.nose;
      k.use(nose); k.rect(f, a, FL - 0.2, b, FL);
      k.use(M.plinth); k.rect(f, a, -0.5, b, FL - 0.2, k.near ? -0.08 : 0);
      if (k.near) { k.use(nose); k.floor(f, a, -0.08, b, 0, FL - 0.2, true); }
    }
  });
}
function spans(k: Kit, i: number): [number, number, boolean][] {
  const fl = k.near ? FLIGHTS.find((q) => q[0] === i) : undefined;
  return fl ? [[0, fl[1], false], [fl[1], fl[2], true], [fl[2], W[i].len, false]] : [[0, W[i].len, false]];
}
/** Flights of steps let into the edge of the walkway: [edge, s0, s1]. */
const FLIGHTS: [number, number, number][] = [[E.uh, 16.6, 20.6], [E.nw, 1.8, W[E.nw].len - 1.8], [E.sb, 10.6, 15.4]];
const TREAD = 0.3, CUT = TREAD * 2;
function steps(k: Kit, f: HeroFrame, a: number, b: number) {
  k.use(M.step);
  k.box(f, a, -0.3, -CUT, b, FL - 0.15, -TREAD, 17); k.box(f, a, -0.3, -TREAD, b, FL - 0.3, 0, 17);
  k.rect(f, a, FL - 0.15, b, FL, -CUT);
  k.side(f, a, -CUT, 0, 0, FL, 1); k.side(f, b, -CUT, 0, 0, FL, -1);
  k.use(paint('#8a8c8e')); for (let i = 0; i < 3; i++) k.floor(f, a, -i * TREAD - 0.06, b, -i * TREAD - 0.02, FL - 0.45 + (i + 1) * 0.15 + 0.005);
}

// ---------- Chan Brothers corner ----------
function chan(k: Kit) {
  const sb = F[E.sb], c = F[E.nw], L = sb.len, a = L - 8.6;
  k.pic('chan', sb, a, FL, L, SOF, 0, 0.6, { glowColor: '#f4f6ff', rough: 0.2, bounce: 0.5 });
  if (k.near) {
    k.use(lamp('#c8d4ff', 1.2, '#3a4270')); k.box(sb, a + 0.2, FL + 4.1, 0, L - 0.2, FL + 4.14, 0.04, 33);
    k.light(k.p(sb, (a + L) / 2, FL + 2.5, 1.5), '#b8c8ff', 0.5, 6, [0, -1, 0], 1.3);
  }
  // Entrance on the chamfer.
  const m = c.len / 2;
  k.use(M.navy); k.rect(c, 0, FL, 0.9, SOF); k.rect(c, c.len - 0.9, FL, c.len, SOF);
  front(k, c, 0.9, c.len - 0.9, 'lobby', 11, 0.5, { top: FL + 3.2, frame: M.mull, wall: M.navy, kelvin: 4500 });
  if (!k.far) {
    k.use(paint('#c8c8c4', { bounce: 0.7 })); k.rect(c, m + 0.6, FL + 0.08, c.len - 0.95, FL + 2.4, k.near ? -0.13 : 0.02);
    k.use(M.navy); k.slab(c, disc(m + 1.3, FL + 2.0, 0.5, 24), -0.13, -0.05);
    k.coin('chanr', c, m + 1.3, FL + 2.0, 0.48, -0.04, 0.6);
  }

  // Poster bays along Upper Hokien Street.
  const f = F[E.uh];
  k.use(M.navy); k.rect(f, 0, FL, 1.6, SOF);
  const bays: [number, number][] = [[1.6, 6.4], [7.0, 11.8]];
  bays.forEach(([x0, x1], i) => {
    const g = k.near ? -0.12 : 0.01;
    if (k.near) { k.use(M.inner); k.reveal(f, x0, FL, x1, HEAD, g, 0); }
    for (let q = 0; q < 2; q++) k.pic(`post${i * 2 + q}`, f, x0 + q * 2.4, FL, x0 + (q + 1) * 2.4, HEAD, g, 0.25, { indoor: 0.5, bounce: 0.4 });
    k.pic(i ? 'chanbar' : 'chanbar2', f, x0, HEAD, x1, HEAD + 0.45, 0.02, 0.5);
    clere(k, f, x0, x1, HEAD + 0.45, 20 + i);
    if (i === 0 && k.near) board(k, f, 'screen', x0 + 2.4, FL + 1.8, 1.7, g, 0.5, DAY, M.iron, 0.05);
    if (k.near) { k.use(M.mull); k.box(f, x0 + 2.37, FL, g, x0 + 2.43, HEAD, g + 0.05, 13); }
  });
  k.use(M.inner); k.box(f, 6.4, FL, 0, 7.0, SOF, 0.15, 13); k.box(f, 11.8, FL, 0, 12.3, SOF, 0.15, 13);
  cctv(k, f, 6.7, FL + 3.6, 0.15);
  front(k, f, 12.3, 14.0, 'lobby', 12, 0.4, { frame: M.mull, wall: M.navy, door: 0 });
  if (k.near) k.pic('post3', f, 12.4, FL + 0.3, 13.2, FL + 1.3, -0.14, 0.2, { indoor: 0.5 });
}

// ---------- Upper Hokien Street ----------
/** Tight stack of condensers on a shared steel rack. */
function rack(k: Kit, f: HeroFrame, x: number, y: number, cols: number, rows: number) {
  const w = 0.95, h = 0.7;
  if (k.near) {
    k.use(M.galv);
    for (let c = 0; c <= cols; c++) k.box(f, x + c * w - 0.025, y - 0.1, 0, x + c * w + 0.025, y + rows * h, 0.08, 13);
    k.use(paint('#b9b6ae', { wear: 0.5 })); k.box(f, x, y - 0.22, 0, x + cols * w, y - 0.12, 0.1, 61);
  }
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) ac(k, f, x + (c + 0.5) * w, y + r * h, { fine: r === 0 });
}

function sideDoor(k: Kit, f: HeroFrame) {
  k.use(M.inner); k.rect(f, 14, FL, 17.4, SOF); k.rect(f, 20.6, FL, 22.6, SOF); k.rect(f, 17.4, FL + 2.8, 20.6, FL + 3.0);
  clere(k, f, 17.4, 20.6, FL + 3.0, 29);
  louvres(k, f, 14.3, FL + 1.95, 16.6, FL + 2.25, 0, true);
  rack(k, f, 15.3, FL + 2.5, 2, 2);
  ac(k, f, 14.7, FL + 2.5, { fine: true });
  rack(k, f, 18.3, FL + 3.02, 2, 2);
  rack(k, f, 20.65, FL + 2.98, 2, 2);
  pipe(k, f, 17.3, FL, FL + 2.2, paint('#8a7a6a', { wear: 0.6 }), 0.08, 0.04);
  if (k.near) {
    k.use(paint('#c8a020', { wear: 0.5 })); k.soft(f, 16.3, FL, 0.1, 16.8, FL + 1.1, 0.5, 0.03, 29);
    k.use(M.steel); for (let i = 0; i < 4; i++) k.box(f, 21.1, FL + 2.5 - i * 0.25, 0, 21.25, FL + 2.65 - i * 0.25, 0.03, 61);
    k.use(M.mullL); k.box(f, 17.3, FL + 2.8, 0, 20.7, FL + 2.9, 0.12, 61);
    k.use(paint('#b8b6b0')); k.box(f, 14, FL, 0, 17.4, FL + 0.12, 0.02, 17); k.box(f, 20.6, FL, 0, 22.6, FL + 0.12, 0.02, 17);
  }
  if (!k.near) { k.pane(f, 17.4, FL, 20.6, FL + 2.8, 0, shopGlass('lobby', 30, 0.4)); return; }
  // Passage into the shopping arcade.
  const r = room(k, f, 17.4, 20.6, 10, FL + 2.8, COOL, '#c8c6c0', '#a8a6a0', 0.9);
  clearFront(k, f, 17.4, 20.6, FL + 2.8, 4, M.mullL, 1, 2);
  ([[r.L, 1.5], [r.L, 5.2], [r.R, 2.2], [r.R, 6.2]] as [HeroFrame, number][]).forEach(([g, s], i) => {
    k.pane(g, s, FL, s + 2.8, FL + 2.3, 0.02, shopGlass('shop', 31 + i * 7, 0.5, { reflect: 0.05, kelvin: 3500 + i * 400 }));
    k.use(r.I('paint', '#3c3c40')); k.box(g, s, FL + 2.3, 0, s + 2.8, FL + 2.74, 0.08, 60);
    k.pic(`arc${i}`, g, s, FL + 2.3, s + 2.8, FL + 2.74, 0.08, 0.35, { indoor: 1 });
  });
  k.pane(f, 17.6, FL, 20.4, FL + 2.6, r.e + 0.02, shopGlass('lobby', 33, 0.5, { reflect: 0 }));
  counter(k, f, 17.5, 18.3, -3.2, r.I('paint', '#6a6c70'), r.I('paint', '#b0b0ac'));
  k.use(r.I('paint', '#a8443a', 0.1)); k.box(f, 17.6, FL + 1.0, -3.6, 18.1, FL + 1.4, -3.3, 31);
  k.use(r.I('paint', '#c8a040', 0.1)); k.box(f, 19.9, FL, -5.5, 20.5, FL + 1.2, -4.8, 31);
}

function ikura(k: Kit, f: HeroFrame) {
  const a = 22.6, b = 29.6, top = FL + 2.75, black = paint('#2a2a30', { bounce: 0.5 });
  k.use(black); k.rect(f, a, top, 29.0, SOF);
  k.use(M.inner); k.rect(f, 29.0, top, b, SOF);
  board(k, f, 'ikura', 25.8, FL + 3.6, 4.8, 0, 0.6);
  ac(k, f, 29.3, FL + 3.3);
  awning(k, f, a + 0.2, b - 0.4, top, FL + 2.3, 2.1, '#34363e', { val: 0.24 });
  if (!k.near) { k.pane(f, a, FL, b, top, 0, shopGlass('restaurant', 40, 0.5, { kelvin: 3000 })); return; }
  k.use(M.mullL); k.box(f, a + 0.2, FL + 2.33, 2.1, b - 0.4, FL + 2.37, 2.13, 49);
  const r = room(k, f, a, b, 5, top, '#ffc890', '#8a6a4c', '#5a4c40');
  clearFront(k, f, a, b, top, 5, M.iron, 2);
  const tim = r.I('timber', '#a07a52'), dark = r.I('timber', '#4a3628'), seat = r.I('fabric', '#5a3a30');
  k.pic('sake', f, a + 0.3, FL + 1.0, b - 1.7, FL + 2.55, r.e + 0.03, 0.22, { indoor: 1, glowColor: '#ffc890' });
  counter(k, f, a + 0.6, b - 1.6, r.e + 1.6, dark, tim);
  k.use(M.glass); k.box(f, a + 0.8, FL + 1.0, r.e + 1.2, b - 1.8, FL + 1.3, r.e + 1.55, 31);
  k.use(r.I('paint', '#d8d0c0', 0.25)); k.box(f, a + 0.8, FL + 1.0, r.e + 1.2, b - 1.8, FL + 1.05, r.e + 1.55, 31);
  for (let x = a + 1.0, i = 0; x < b - 2.2; x += 0.4, i++) { k.use(r.I('paint', (['#c86a40', '#a83a34', '#d8c8a0'] as Hex[])[i % 3], 0.2)); k.box(f, x, FL + 1.05, r.e + 1.3, x + 0.28, FL + 1.1, r.e + 1.45, 31); }
  k.pic('noren', f, b - 1.5, FL + 1.6, b - 0.1, FL + 2.1, r.e + 0.05, 0.2, { indoor: 1, glowColor: WARM });
  k.use(r.I('paint', '#1e1a18')); k.rect(f, b - 1.5, FL, b - 0.1, FL + 2.1, r.e + 0.02);
  for (let x = a + 1.2; x < b - 1.8; x += 1.0) stool(k, f, x, r.e + 2.0, FL, seat, dark);
  for (let x = a + 1.0; x < b - 1.5; x += 1.6) pendant(k, f, x, r.e + 1.4, top, 0.5, '#ffb870', 0.15, r.I('paint', '#2a2622'));
  for (const s of [1.2, 2.4]) k.fit('jmenu', r.L, s, FL + 1.6, 1.0, 0.03, 0.2, { indoor: 1, glowColor: WARM });
  k.fit('jmenu', r.R, 3.6, FL + 1.6, 1.0, 0.03, 0.2, { indoor: 1, glowColor: WARM });
  // Timber wainscot.
  k.use(dark); k.box(r.L, 0, FL, 0, 5, FL + 0.9, 0.04, 17); k.box(r.R, 0, FL, 0, 5, FL + 0.9, 0.04, 17);
  table(k, f, a + 1.2, -1.4, FL, tim, seat, dark, { fin: r.fin, seed: 3, set: true, kind: 'slat' });
  table(k, f, b - 1.3, -1.5, FL, tim, seat, dark, { fin: r.fin, seed: 4, kind: 'slat', set: true });
  pendant(k, f, a + 1.2, -1.4, top, 0.45, '#ffb870', 0.16, r.I('paint', '#c8a070'));
  pendant(k, f, b - 1.3, -1.5, top, 0.45, '#ffb870', 0.16, r.I('paint', '#c8a070'));
  // Folding timber tables outside.
  const out = wood('#b08a5c');
  for (const [i, x] of [23.7, 25.5, 28.4].entries()) { k.contact(f, x, 1.6, FL, 0.9, 0.6); table(k, f, x, 1.6, FL, out, out, out, { seed: 10 + i, kind: 'slat', set: i === 1 }); }
  stand(k, f, 27.0, 0.5, FL, -0.5, 'jmenu', 1.2);
}

function clinic(k: Kit, f: HeroFrame) {
  const a = 29.6, b = 35.6;
  k.use(M.cream); k.rect(f, a, FL + 2.5, b, FL + 3.5);
  clere(k, f, a, b, FL + 3.5, 50, 0.15);
  board(k, f, 'clinic', 32.6, FL + 3.0, 3.0, 0, 0.6);
  ac(k, f, 35.95, FL + 2.9); ac(k, f, 35.95, FL + 3.65);
  if (!k.near) { k.pane(f, a, FL, b, FL + 2.5, 0, shopGlass('shop', 51, 0.25, { kelvin: 5000 })); return; }
  for (const x of [31.8, 32.6, 33.4]) { k.use(M.iron); k.box(f, x - 0.03, FL + 3.42, 0, x + 0.03, FL + 3.47, 0.3, 61); }
  const r = room(k, f, a, b, 4.5, FL + 2.5, '#f4f4ec', '#c4c8bc', '#a8a498', 0.8);
  clearFront(k, f, a, b, FL + 2.5, 4);
  k.pic('herbs', f, a + 1.8, FL + 0.5, b - 0.4, FL + 2.3, r.e + 0.03, 0.18, { indoor: 1, glowColor: '#fff0dc' });
  counter(k, f, a + 2.0, b - 0.6, r.e + 1.8, r.I('timber', '#7a5a40'), r.I('marble', '#cfcac0'));
  k.use(r.I('paint', '#2a2a2c')); k.box(f, a + 3.0, FL + 1.0, r.e + 1.4, a + 3.5, FL + 1.35, r.e + 1.45, 31);
  k.use(r.I('paint', '#3a3a3a')); k.rect(f, a + 0.4, FL, a + 1.4, FL + 2.1, r.e + 0.02);
  for (let i = 0; i < 3; i++) { k.use(r.I('fabric', '#4a6a5a')); k.box(r.L, 1.2 + i * 0.6, FL + 0.4, 0.05, 1.7 + i * 0.6, FL + 0.48, 0.5, 31); k.box(r.L, 1.2 + i * 0.6, FL + 0.48, 0.05, 1.7 + i * 0.6, FL + 0.9, 0.12, 31); }
  k.use(r.I('paint', '#555555')); k.box(r.L, 1.3, FL, 0.25, 2.8, FL + 0.4, 0.3, 13);
  k.fit('notice', r.R, 2.5, FL + 1.5, 1.0, 0.03, 0.15, { indoor: 1 });
  // Frosted notices on the glass.
  k.fit('notice', f, a + 0.75, FL + 1.4, 1.1, -0.09, 0.12, { indoor: 0.4 });
  for (let i = 0; i < 5; i++) { k.use(paint((['#c8d8c0', '#d8c8b0', '#c0ccd8', '#d8d0c0', '#d0d8c8'] as Hex[])[i], { bounce: 0.6 })); k.rect(f, a + 3.15 + i * 0.55, FL + 1.0, a + 3.6 + i * 0.55, FL + 1.5 + (i % 2) * 0.1, -0.09); }
  for (const x of [30.4, 31.6, 34.6]) potted(k, f, x, FL, 2.3, 0.9, { pot: '#6a3a2c', tall: 1.1 });
}

function spa(k: Kit, f: HeroFrame) {
  const a = 36.3, b = 40.6;
  k.use(M.inner); k.rect(f, 35.6, FL, a, SOF);
  front(k, f, a, b, 'cafe', 60, 0.3, { top: FL + 2.6, kelvin: 3000, wall: M.cream, frame: paint('#5a4034'), bare: true });
  k.use(M.cream); k.rect(f, a, FL + 2.6, b, FL + 3.75);
  k.pane(f, a, FL + 3.75, b, SOF, 0, shopGlass('home', 61, 0.3, { kelvin: 3000, bars: [3, 1], frameColor: '#c8c4b8', grade: { gain: 0.9 } }));
  board(k, f, 'spa', 38.45, FL + 3.18, 1.0, 0, 0.6);
  if (k.near) {
    // Timber lattice either side of the sign.
    k.use(wood('#a88458'));
    for (const x0 of [a + 0.3, b - 1.4]) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const x = x0 + i * 0.28, y = FL + 2.8 + j * 0.28;
      k.bar(f, x, y, x + 0.28, y + 0.28, 0.04, 0, 0.04); k.bar(f, x, y + 0.28, x + 0.28, y, 0.04, 0, 0.035);
    }
    awning(k, f, a + 1.2, b - 1.2, FL + 2.65, FL + 2.4, 0.7, '#3e5a6a', { val: 0.15 });
  }
}

/** Open hawker counter under a row of lit menus. */
function stall(k: Kit, f: HeroFrame, a: number, b: number, menu: string, sign: string, col: Hex, seed: number, proj = 1.3) {
  const top = FL + 3.2, c = (a + b) / 2;
  k.use(M.inner); k.wall(f, a, FL, b, SOF, 0, [[a + 0.4, FL, b - 0.4, top]]);
  awning(k, f, a + 0.2, b - 0.2, FL + 3.9, FL + 3.35, proj, col, { val: 0.4, art: sign });
  const x0 = a + 0.4, x1 = b - 0.4;
  if (!k.near) { k.pane(f, x0, FL, x1, top, 0, shopGlass('kopitiam', seed, 0.6, { kelvin: 4000 })); return; }
  const r = room(k, f, x0, x1, 4, top, '#ffe6c8', '#b8b2a6', '#8a867e', 0.85);
  const steel = { ...r.I('steel-brushed', '#b0b2b4', 0.12), rough: 0.4 };
  const n = Math.max(1, Math.round((x1 - x0) / 3.5)), w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) k.pic('shelf', f, x0 + i * w, FL + 0.9, x0 + (i + 1) * w, FL + 2.4, r.e + 0.02, 0.14, { indoor: 1, glowColor: '#ffe6c8' });
  k.use(steel); k.box(f, x0, FL, r.e, x1, FL + 0.9, r.e + 0.6, 17); k.box(f, x0 + 0.5, FL + 2.4, r.e, x1 - 0.5, top, r.e + 0.9, 45);
  counter(k, f, x0, x1 - 1.0, -0.5, r.I('tile', '#c8b8a0', 0.12), steel);
  // Display case and trays.
  k.use(M.glass); k.box(f, x0 + 0.2, FL + 1.0, -1.0, c, FL + 1.5, -0.55, 31);
  for (let x = x0 + 0.3, i = 0; x < c - 0.4; x += 0.45, i++) { k.use(r.I('paint', (['#b8642c', '#c8a040', '#7a8a40', '#8a4a2c'] as Hex[])[i % 4], 0.25)); k.box(f, x, FL + 1.0, -0.95, x + 0.38, FL + 1.1, -0.6, 31); }
  k.use(r.I('paint', '#2a2a2c')); k.box(f, c + 0.5, FL + 1.0, -0.9, c + 0.9, FL + 1.3, -0.7, 31);
  for (let i = 0; i < 3; i++) { k.use(r.I('paint', (['#c84a30', '#d8b040', '#4a7a50'] as Hex[])[i], 0.2)); k.post(f, c + 1.4 + i * 0.3, -0.8, 0.1, FL + 1.0, FL + 1.35, 8); }
  k.use(r.I('paint', '#2a2a2c')); k.box(r.R, 1.0, FL, 0, 1.95, FL + 1.9, 0.6, 28);
  k.pic('fridge', r.R, 1.05, FL + 0.2, 1.9, FL + 1.8, 0.6, 0.5, { indoor: 1 });
  board(k, f, menu, c, FL + 2.65, Math.min(5.6, x1 - x0 - 0.2), -0.35, 0.55, DAY, M.iron, 0.12);
  for (let x = x0 + 0.5; x < x1 - 0.3; x += 0.9) bulb(k, f, x, -0.45, top, 0.95, '#ffd090', true);
  k.light(k.p(f, c, FL + 2.2, 0.6), '#ffe0b8', 0.8, 6, [0, -1, 0], 1.3);
}

function eatery(k: Kit, f: HeroFrame) {
  stall(k, f, 40.6, 47.8, 'menu', 'may', '#26463e', 70);
  k.use(M.inner); k.rect(f, 47.8, FL, f.len, SOF);
  // Glazed return of the eatery on the chamfer.
  const c = F[E.ne];
  front(k, c, 0, c.len, 'kopitiam', 72, 0.5, { top: FL + 3.0, kelvin: 4000, frame: M.mull, door: 0, gain: 0.7 });
  k.fit('stand', c, c.len * 0.3, FL + 1.5, 1.1, k.near ? -0.14 : 0.02, 0.3, DAY);
  const l = F[E.lane];
  stall(k, l, 0, 7, 'menu2', 'rainbow', '#6e2428', 71, 2.2);
  if (!k.near) return;
  const top = paint('#8a9aa0', { rough: 0.5 }), seat = paint('#3a3c40'), leg = M.iron;
  for (const [i, x] of [42.2, 44.5, 46.8].entries()) { k.contact(f, x, 1.7, FL, 0.9, 0.6); table(k, f, x, 1.7, FL, top, seat, leg, { seed: 20 + i, set: i !== 1 }); }
  for (const [i, x] of [2.0, 4.6].entries()) { k.contact(l, x, 1.3, FL, 0.9, 0.6); table(k, l, x, 1.3, FL, top, seat, leg, { seed: 30 + i, set: i === 0 }); }
  umbrella(k, f, 49.0, 1.4, FL, 1.3, '#3a3c40', 0.3);
  stand(k, f, 41.0, 0.6, FL, -0.6, 'stand');
  k.use(paint('#9a9c9c')); k.soft(f, 48.4, FL, 0.1, 48.9, FL + 0.9, 0.55, 0.03, 29);
}

// ---------- South Bridge Road ----------
function southBridge(k: Kit) {
  const f = F[E.sb], L = f.len;
  // From the south corner: shutter, N7 Nails, 20dB, entrance, Hua Yue.
  const gold = (g: HeroFrame, x0: number, x1: number) => {
    k.use(M.cream); k.box(g, x0, FL + 2.4, 0, x1, FL + 3.3, 0.2, 60);
    k.pic('gold', g, x0, FL + 2.4, x1, FL + 3.3, 0.2);
  };
  k.use(M.inner); k.rect(f, 0, FL, 0.5, SOF);
  gold(f, 0, 4.0);
  shutter(k, f, 0.5, FL, 4.0, FL + 2.4, 0);
  clere(k, f, 0.5, 4.0, FL + 3.3, 90);
  front(k, f, 4.0, 6.6, 'shop', 91, 0.4, { top: FL + 2.4, kelvin: 6500 });
  letters(k, f, 'n7', 5.3, FL + 2.7, 2.0, 0.375, '#c8c4bc');
  k.use(M.inner); k.rect(f, 6.6, FL, 7.0, SOF);
  front(k, f, 7.0, 10.8, 'shop', 92, 0.4, { top: FL + 2.4, kelvin: 6500, frame: M.mull });
  board(k, f, 'db', 8.9, FL + 2.95, 3.6, 0, 0.4);
  for (const [x, y] of [[7.5, 3.7], [9.0, 3.62], [10.2, 3.7]]) ac(k, f, x, FL + y);
  entrance(k, f, 10.8, 14.4);
  const e = L - 8.6;
  k.use(M.inner); k.rect(f, 14.4, FL, 15.6, SOF);
  front(k, f, 15.6, e, 'cafe', 93, 0.35, { top: FL + 3.1, kelvin: 3200, frame: M.mull, door: 3, gain: 0.6 });
  letters(k, f, 'entry', 16.0, FL + 3.8, 2.6, 1.3, '#c8c4bc');
  board(k, f, 'huayue', 17.4, FL + 2.6, 3.2, k.near ? -0.12 : 0, 0.5, {}, M.iron, 0.06);
  if (k.near) { k.use(paint('#c8a020', { wear: 0.5 })); k.soft(f, 14.8, FL, 0.1, 15.2, FL + 1.0, 0.45, 0.03, 29); }
  const c = F[E.sw];
  k.use(M.inner); k.rect(c, 0, FL, c.len, SOF);
  gold(c, 0, c.len / 2); gold(c, c.len / 2, c.len);
  clere(k, c, 0.6, c.len - 0.6, FL + 3.3, 94);
  k.use(M.shutter); k.run(c, 1.0, FL, c.len - 1.0, FL + 2.4, 0.02, 2.5);
}

function entrance(k: Kit, f: HeroFrame, a: number, b: number) {
  const top = FL + 3.1;
  k.use(M.inner); k.wall(f, a, FL, b, SOF, 0, [[a, FL, b, top]]);
  if (!k.near) { k.pane(f, a, FL, b, top, 0, shopGlass('lobby', 95, 0.5, { kelvin: 6000 })); return; }
  const r = room(k, f, a, b, 8, top, '#dce8ff', '#a8a298', '#8c8880', 0.7);
  clearFront(k, f, a, b, top, 3, M.mull, 1);
  k.pane(f, a + 0.3, FL, b - 0.3, FL + 2.6, r.e + 0.02, shopGlass('lobby', 96, 0.5, { reflect: 0 }));
  counter(k, r.L, 3, 5.5, 0.8, r.I('paint', '#8a2c28'), r.I('marble', '#c8c4bc'));
  k.use(r.I('paint', '#2a2c30')); k.box(r.R, 3, FL + 0.8, 0, 4.6, FL + 2.4, 0.08, 61);
  k.fit('notice', r.R, 3.8, FL + 1.6, 1.3, 0.09, 0.3, { indoor: 1 });
}

// ---------- lane and rear ----------
function back(k: Kit) {
  const l = F[E.lane];
  for (let i = 0; i < 4; i++) {
    const x = 7 + i * 5;
    if (i % 2) { k.use(M.inner); k.rect(l, x, HEAD, x + 5, SOF); shutter(k, l, x, FL, x + 5, HEAD, 0); }
    else front(k, l, x, x + 5, i ? 'kopitiam' : 'shop', 100 + i, i ? 0.4 : 0.2);
    if (i < 2) awning(k, l, x + 0.1, x + 4.9, FL + 3.6, FL + 3.0, 2.4, i ? '#8a3a34' : '#4a3a34', { val: 0.3 });
  }
  k.use(M.inner); k.rect(l, 27, FL, l.len, SOF);
  louvres(k, l, 28, FL + 1.5, 32, FL + 3.5, 0);
  const s = F[E.se]; k.use(M.inner); k.rect(s, 0, FL, s.len, SOF);
  const r = F[E.rear];
  // Car-park mouth and service doors.
  k.use(M.inner); k.wall(r, 0, FL, r.len, SOF, 0, [[8, FL, 16, FL + 3.4]]);
  k.use(M.void); if (k.near) k.reveal(r, 8, FL, 16, FL + 3.4, -4, 0); k.rect(r, 8, FL, 16, FL + 3.4, k.near ? -4 : 0);
  if (k.far) return;
  for (let x = 20; x < r.len - 6; x += 8) { k.use(hash(x) < 0.5 ? M.shutter : M.louvre); k.run(r, x, FL, x + 5, FL + 3, 0.02, 2.5); }
}

export function ground(k: Kit) {
  reseed();
  walkway(k);
  if (k.far) {
    F.forEach((f, i) => k.pane(f, 0, FL, f.len, SOF, 0, shopGlass('shop', 200 + i, 0.5, { cell: [6, SOF - FL], litShare: 0.5, frame: [0.1, 0], frameColor: '#b0aca4' })));
    return;
  }
  chan(k);
  const f = F[E.uh];
  sideDoor(k, f); ikura(k, f); clinic(k, f); spa(k, f); eatery(k, f);
  rail(k, f, 21.5, 49.5, FL, 2.75);
  southBridge(k); back(k);
  for (const i of [E.uh, E.sb, E.nw, E.lane]) {
    const g = F[i], n = Math.max(1, Math.round(g.len / 4.5));
    for (let q = 0; q < n; q++) fitting(k, g, ((q + 0.5) * g.len) / n, 1.4, SOF, q % 2 ? 0 : 0.6);
  }
  // Street spill from the corner, the Japanese restaurant and the eatery.
  k.light(k.p(F[E.nw], 3, FL + 2.6, 2.5), '#c0ccff', 0.8, 12, [0, -1, 0], 1.4, true);
  k.light(k.p(f, 26, FL + 2.0, 2.5), WARM, 0.8, 12, [0, -1, 0], 1.4, true);
  k.light(k.p(f, 45, FL + 2.4, 2.5), '#ffe0b8', 0.9, 12, [0, -1, 0], 1.4, true);
}
