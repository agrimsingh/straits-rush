// Office wings and Soho block: blue curtain wall with staggered pale fins and a screened crown.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { art, panels, shaded, skin, win } from './glaze';
import { edges, F, Kit, ring, shift, T1 } from './kit';
import { GLASS, M, S, SOHO_GLASS, Y } from './look';
import { LOUVRES } from './measured';
import { O1, O2, SOHO, SOHO_STAIR } from './plan';

const BAY = 1.5;
interface Stack { h0: number; fh: number; n: number; crown: number; tint: Hex; fins: number; share: number; seed: number; room: 'office' | 'office-open' | 'home'; louvres?: number; style?: string; bar?: Hex; spandrel?: number; finW?: number }

const bays = (L: number) => Math.max(1, Math.round(L / BAY));
const FIN = win('fin', { room: 'plant', tint: '#d8e0e8', lit: 0.15, kelvin: 6500, depth: 0.5, seed: 900 });

/** Slim pale fin. In shade its face is drawn as bright glazing, which holds its tone by day and stays quiet at night. */
function fin(k: Kit, f: HeroFrame, s: number, h: number, len: number, w = 0.09) {
  if (shaded(f)) {
    k.pane(f, s - w, h, s + w, h + len, k.near ? 0.3 : 0.15, FIN);
    if (k.near) { k.use(M.fin); k.box(f, s - w, h, 0.03, s + w, h + len, 0.3, 44); }
    return;
  }
  k.use(M.finSun);
  if (k.near) k.box(f, s - w, h, 0.03, s + w, h + len, 0.3, 45);
  else k.rect(f, s - w * 1.3, h, s + w * 1.3, h + len, 0.15);
}

/** Louvred panel over one bay of the vision glass. */
function louvre(k: Kit, f: HeroFrame, x0: number, x1: number, h: number, fh: number, dark: boolean) {
  const y0 = h + fh * 0.24 + 0.05, y1 = h + fh - 0.08;
  k.use(art(dark ? 'louvreD' : 'louvre', shaded(f) ? { glow: 0.004, glowColor: '#c8d4e8' } : {}));
  if (k.near) k.box(f, x0 + 0.06, y0, 0, x1 - 0.06, y1, 0.08, 45);
  else k.rect(f, x0 + 0.06, y0, x1 - 0.06, y1, 0.06);
}

/** One straight curtain-wall face. Glazing is laid in blocks of storeys; the spandrel tone comes from the interior strip. */
function curtain(k: Kit, f: HeroFrame, st: Stack, face: number, from = 0) {
  const L = f.len, top = st.h0 + st.fh * st.n, h0 = st.h0 + from * st.fh;
  const nb = bays(L), bw = L / nb, home = st.room === 'home';
  const style = st.style ?? (home ? 'soho' : shaded(f) ? 'tower' : 'sun');
  const g = Math.max(1, Math.round(nb / 4));
  const base: HeroWindow = win(style, {
    room: st.room, tint: st.tint, lit: 0.65, kelvin: home ? 3600 : 4800, cell: [L / g, st.fh], litShare: st.share,
    ...(st.spandrel ? { frame: [0, st.spandrel] as [number, number], frameColor: st.bar ?? '#8a9aaa' } : {}),
    ...(!home && (style === 'sun' || style === 'pale') ? { bars: [Math.max(1, Math.round(nb / g / 2)), 1] as [number, number], frameColor: style === 'pale' ? '#5a6a7c' : '#34465e' } : {}),
    seed: face + st.seed,
  });
  if (k.far) { k.pane(f, 0, h0, L, top, 0, base); return; }
  const r = new Rng(st.seed * 131 + face * 7), step = k.near ? 2 : 5;
  for (let i = from; i < st.n; i += step) {
    const j = Math.min(st.n, i + step);
    k.pane(f, 0, st.h0 + i * st.fh, L, st.h0 + j * st.fh, 0, {
      ...base, kelvin: home ? 3600 : r.pick([4000, 4800, 5600]),
      litShare: Math.round(st.share * r.pick([0.6, 1, 1.4]) * 100) / 100, seed: face * 31 + i + st.seed,
    });
  }
  if (st.louvres && nb >= 6) {
    // stacks of louvred panels on the lower floors
    const q = new Rng(st.seed + face * 31);
    for (let j = 1; j < nb - 1; j++) if (q.chance(st.louvres)) {
      const i0 = from + q.int(0, 4), n = q.int(1, 3), wide = q.chance(0.3) ? 2 : 1, dark = q.chance(0.4);
      for (let i = i0; i < i0 + n; i++) for (let c = 0; c < wide && j + c < nb - 1; c++) louvre(k, f, (j + c) * bw, (j + c + 1) * bw, st.h0 + i * st.fh, st.fh, dark);
      j += wide;
    }
  }
  if (st.fins > 0 && nb >= 6) {
    for (let i = from; i + 1 < st.n; i += 2) {
      const off = ((i / 2) % 2) * Math.floor(st.fins / 2);
      for (let j = (home ? 1 : 2) + off; j < nb - 1; j += st.fins) fin(k, f, j * bw, st.h0 + i * st.fh + 0.5, st.fh * 1.55, st.finW);
    }
  }
}

/** Office crown: gridded glazing over the plant floor, flush with the curtain wall. */
function glassCrown(k: Kit, f: HeroFrame, st: Stack, lit: boolean, face: number) {
  const L = f.len, h0 = st.h0 + st.fh * st.n, h1 = st.crown, nb = bays(L);
  k.pane(f, 0, h0, L, h1, 0, win('crown', {
    room: 'plant', tint: st.tint, depth: 0.5, lit: lit ? 0.3 : 0, kelvin: 7000, cell: [L, h1 - h0], litShare: lit ? 1 : 0,
    seed: 700 + face,
  }));
  if (k.far) return;
  k.use(M.crownEdge); k.box(f, -0.05, h1 - 0.25, -0.45, L + 0.05, h1, 0.08, k.near ? 63 : 17);
  k.use(M.grey[1]); k.box(f, 0, h0, -0.45, L, h1 - 0.25, -0.3, 2);
  if (lit && k.near) {
    // cool wash behind the crown glazing, seen only at night
    k.use(M.blueLamp); for (let j = 2; j < nb; j += 4) k.rect(f, (j * L) / nb - 0.08, h0 + 0.8, (j * L) / nb + 0.08, h1 - 0.4, 0.06);
  }
}

/** Translucent screened crown above the top floor. */
function crown(k: Kit, f: HeroFrame, st: Stack, lit: boolean, face: number) {
  const L = f.len, h0 = st.h0 + st.fh * st.n, h1 = st.crown, nb = bays(L), bw = L / nb;
  k.use(skin(shaded(f), lit ? { glow: 0.03, glowColor: '#98a8e0' } : {}));
  panels(k, f, 0, h0, L, h1, k.near ? -0.15 : 0, 'crownS', nb, 1, face * 3);
  if (!k.near) return;
  k.use(M.crownFin);
  for (let j = 0; j <= nb; j++) k.box(f, j * bw - 0.06, h0, -0.15, j * bw + 0.06, h1, 0.08, 13);
  k.use(M.crownFin);
  k.box(f, 0, h0, -0.15, L, h0 + 0.18, 0.08, 49);
  k.box(f, -0.05, h1 - 0.25, -0.45, L + 0.05, h1, 0.1, 63);
  k.use(M.grey[1]); k.box(f, 0, h0, -0.45, L, h1 - 0.25, -0.3, 2);
  if (lit) {
    k.use(M.blueLamp);
    for (let j = 1; j < nb; j += 4) k.box(f, j * bw + 0.09, h0 + 0.3, -0.14, j * bw + 0.25, h1 - 0.5, 0.0, 13);
  }
}

function plant(k: Kit, f: HeroFrame, s: number, h: number, d: number, w: number, dep: number, ht = 2.4) {
  if (k.far) return;
  k.use(M.louvre); k.box(f, s, h, d - dep, s + w, h + ht, d, 15);
  k.use(M.plant); k.box(f, s - 0.1, h + ht, d - dep - 0.1, s + w + 0.1, h + ht + 0.2, d + 0.1, 29);
  if (!k.near) return;
  k.use(M.dark);
  for (let x = s + 1.4; x < s + w - 1; x += 2.6) { const p = k.p(f, x, 0, d - dep / 2); k.cyl(p[0], p[2], Math.min(1, dep / 2 - 0.3), h + ht + 0.2, h + ht + 0.6, 6); }
}

/** Exposed stair with diagonal bracing in the slot between the wings. */
function stair(k: Kit, f: HeroFrame, h0: number, fh: number, n: number, recess = 2.2) {
  const L = f.len, top = h0 + fh * n;
  if (k.far) { k.use(S('concrete', '#8d8f90', { glow: 0.08, glowColor: '#ffd9a8' })); k.rect(f, 0, h0, L, top); return; }
  k.use(S('concrete', '#8a8c8c', { glow: 0.05, glowColor: '#ffd9a8', wear: 0.35 })); k.rect(f, 0, h0, L, top, -recess);
  k.box(f, -0.2, h0, -recess, 0, top, 0, 8); k.box(f, L, h0, -recess, L + 0.2, top, 0, 4);
  for (let i = 0; i < n; i++) {
    const h = h0 + i * fh;
    k.use(M.crownBack); k.box(f, 0, h, -recess, L, h + 0.4, 0, 49);
    k.use(M.alu);
    const flip = i % 2 === 0;
    k.bar(f, flip ? 0.2 : L - 0.2, h + 0.35, flip ? L - 0.2 : 0.2, h + fh, 0.3, -0.4, -0.15);
    if (k.near) {
      k.box(f, 0, h + 1.3, -0.2, L, h + 1.42, -0.12, 49);
      if (i % 3 === 1) { k.use({ mat: 'emissive', tint: '#b8b4ac', glow: 0.4, glowColor: '#ffd09a' }); k.box(f, L * 0.3, h + fh - 0.1, -1.2, L * 0.7, h + fh, -1.0, 33); }
    }
  }
  k.use(M.alu); for (const x of [0, L - 0.3]) k.box(f, x, h0, -0.4, x + 0.3, top, 0, 13);
}

/** Soho stair: open landings behind a pale frame. `lit` adds bounced daylight for the side that stands in shade. */
function landings(k: Kit, f: HeroFrame, st: Stack, lit = false) {
  const L = f.len, top = st.h0 + st.fh * st.n, rec = lit ? 0.8 : 1.8;
  const fill = (s: HeroSurface, tint: Hex): HeroSurface => (lit ? art('white', { glow: 0.02, glowColor: '#ffe0b8', tint }) : s);
  const white = fill(M.white2, '#e4eaee');
  if (k.far) { k.use(S('concrete', '#a0a19e', { glow: 0.08, glowColor: '#ffd9a8' })); k.rect(f, 0, st.h0, L, st.crown); return; }
  k.use(fill(S('concrete', '#d0d4d6', { glow: 0.025, glowColor: '#ffd9a8', wear: 0.3, ao: 1.8 }), '#b4c2c6')); k.rect(f, 0, st.h0, L, top, -rec);
  k.box(f, -0.2, st.h0, -rec, 0, top, 0, 8); k.box(f, L, st.h0, -rec, L + 0.2, top, 0, 4);
  for (let i = 0; i < st.n; i++) {
    const h = st.h0 + i * st.fh;
    k.use(white); k.box(f, 0, h, -rec, L, h + (lit ? 0.3 : 0.45), 0, 49);
    k.use(fill(M.alu, '#c4ced2')); k.box(f, 0.3, h + 1.3, -0.25, L - 0.3, h + 1.45, -0.1, k.near ? 49 : 1); k.box(f, 0.3, h + 0.9, -0.22, L - 0.3, h + 1.0, -0.12, 1);
    if (k.near) for (let x = 1.5; x < L - 1; x += 1.5) k.rect(f, x, h + 0.45, x + 0.12, h + 1.3, -0.15);
    k.use(lit ? fill(M.white2, '#c8d2d6') : white); k.box(f, 0.4, h + 0.3, -0.3, L - 0.4, h + 0.9, -0.2, 17);
    if (k.near && !lit) {
      k.use(M.plant); for (let x = 1; x < L - 1.5; x += 1.4) k.box(f, x, h + 0.9, -rec, x + 1, h + 1.7, -rec + 0.5, 13);
    }
  }
  const pw = lit ? 0.3 : 0.4;
  k.use(fill({ ...M.white, ao: 1.6 }, '#f4f8fa')); for (const x of [0, L - pw]) k.box(f, x, st.h0, -0.4, x + pw, st.crown, 0.05, 13);
  k.box(f, 0, top, -rec, L, top + 0.5, 0, 49);
  k.use(M.crownBack); k.rect(f, 0, top + 0.5, L, st.crown, -0.1);
}

/** Pale banded lower storeys on the rear wing. */
function skirt(k: Kit, f: HeroFrame, n: number, face: number) {
  const L = f.len, g = Math.max(1, Math.round(bays(L) / 4));
  k.pane(f, 0, Y.roof, L, Y.roof + n * Y.office, 0, win('pale', { tint: '#a8c0d0', lit: 0.5, kelvin: 4500, cell: [L / g, Y.office], litShare: 0.15, bars: [Math.max(1, Math.round(bays(L) / g)), 1], frameColor: '#6c7880', seed: 40 + face }));
}

function roofDeck(k: Kit, r: Vec2[], h: number) { k.use(M.roof); k.cap(r, h); }

export function towers(k: Kit) {
  const off: Stack = { h0: Y.roof, fh: Y.office, n: Y.officeFloors, crown: Y.crown, tint: GLASS, fins: 6, share: 0.45, seed: 3, room: 'office-open' };

  // Office 2: long slab facing the river.
  const { u0, u1, v0, v1, step } = O2;
  const o2: Vec2[] = [[u0, v0], [u0, v1], [u1, v1], [u1, v0]];
  const rO2 = ring(o2);
  edges(rO2).forEach((f, i) => {
    const fins = i === 0 || i === 1 ? 0 : 6;
    const look: Stack = { ...off, ...(i === 0 ? { style: 'sun' } : i === 1 ? { style: 'pale' } : {}) };
    curtain(k, f, { ...look, fins }, i);
    if (i === 3 && !k.far) {
      const nb = bays(f.len), bw = f.len / nb;
      LOUVRES.forEach(([s, i0, n], q) => {
        const j0 = Math.max(0, Math.min(nb - 2, Math.round(s / bw) - 1));
        for (let fl = i0; fl < i0 + n; fl++) for (let c = 0; c < 2; c++) louvre(k, f, (j0 + c) * bw, (j0 + c + 1) * bw, Y.roof + fl * Y.office, Y.office, q % 3 === 0);
      });
    }
    glassCrown(k, f, look, i === 3, i);
  });
  // column of louvres up the west end
  if (!k.far) {
    const wf = F([u0, v0], [u0, v1]), bw = wf.len / bays(wf.len);
    k.use(art('louvreD'));
    for (let i = 0; i < 6; i++) for (const j of [5, 6]) k.box(wf, j * bw, Y.roof + i * Y.office, 0, (j + 1) * bw, Y.roof + (i + 1) * Y.office, 0.08, k.near ? 13 : 1);
  }
  roofDeck(k, rO2, Y.officeTop + 0.2);
  const rf = F([u1, v0], [u0, v0]);
  // darker joint strip where the two halves of the slab meet
  k.use(S('panel', '#2c3848', { rough: 0.5 })); k.box(rf, u1 - step - 0.3, Y.roof, 0, u1 - step, Y.crown - 0.25, 0.06, k.near ? 13 : 1);
  plant(k, rf, 8, Y.officeTop + 0.2, -4, 14, 6, 3);
  plant(k, rf, 28, Y.officeTop + 0.2, -5, 10, 5, 2.6);
  if (!k.far) { k.use(M.concrete); k.box(rf, 4, Y.officeTop, -13, 12, Y.crown + 0.8, -9.5, 31); }

  // Office 1: rear wing.
  const rO1 = ring(O1), e1 = edges(rO1);
  const off1: Stack = { ...off, seed: 8, crown: Y.crown - 1.5, fins: 0 };
  e1.forEach((f, i) => {
    const low = i === 5 || i === 6 || i === 4 || i === 3 ? 4 : 0;
    if (low) skirt(k, f, low, i);
    curtain(k, f, { ...off1, fins: i === 1 ? 9 : 0, louvres: i === 6 || i === 5 ? 0.12 : 0, style: i === 0 ? 'sun' : undefined }, 20 + i, low);
    glassCrown(k, f, off1, false, 20 + i);
  });
  roofDeck(k, rO1, Y.officeTop + 0.2);
  const f1 = F(T1(0, 0), T1(55, 0));
  plant(k, f1, 12, Y.officeTop + 0.2, -5, 16, 7, 3.2);
  if (!k.far) { k.use(M.concrete); k.box(f1, 34, Y.officeTop, -14, 46, Y.crown + 1.5, -5, 31); k.use(M.louvre); k.box(f1, 33.9, Y.officeTop + 1, -13, 46.1, Y.crown, -6, 12); }

  // Stair slot in the gap between the wings, facing the river.
  const gap = F(T1(62, -18), [u1, v0 + 5]);
  stair(k, gap, Y.roof, Y.office, Y.officeFloors, 2.5);
  // Close the wedge behind the stair.
  const wedge = ring([T1(62, -18), [u1, v0 + 5], [u1, v1], [u1 - 8, v1], T1(41, -18)]);
  edges(wedge).slice(1).forEach((f, i) => curtain(k, f, { ...off1, seed: 12, style: 'sun' }, 35 + i));
  roofDeck(k, wedge, Y.officeTop);

  // Soho block.
  const so: Stack = { h0: Y.roof, fh: Y.soho, n: Y.sohoFloors, crown: Y.sohoCrown, tint: SOHO_GLASS, fins: 5, share: 0.45, seed: 21, room: 'home' };
  const es = SOHO.map((a, i) => F(a, SOHO[(i + 1) % SOHO.length]));
  const west: Stack = { ...so, style: 'sohoW', fins: 4, finW: 0.13, spandrel: 0.03, bar: '#8c9cac' };
  es.forEach((f, i) => {
    if (i === SOHO_STAIR) { landings(k, f, so); return; }
    if (i === SOHO_STAIR + 1) {
      // the open stair also shows along the river edge of the stair tower
      landings(k, shift(f, 0, 0, 2.6), so, true);
      const g = shift(f, 2.6);
      curtain(k, g, west, 40 + i);
      crown(k, g, so, false, i);
      return;
    }
    const curved = i >= 9 && i < 18;
    if (curved) {
      // Keep the fin rhythm running across the facets of the curve.
      curtain(k, f, { ...so, fins: 0, style: 'sohoW' }, 40 + i);
      if (!k.far) {
        const nb = bays(f.len), bw = f.len / nb;
        for (let fl = 0; fl + 1 < so.n; fl += 2) fin(k, f, ((fl / 2) % 2 ? Math.min(nb - 1, 3) : 1) * bw, so.h0 + fl * so.fh + 0.4, so.fh * 1.6);
      }
    } else curtain(k, f, i === 18 ? { ...west, fins: 0, style: 'pale' } : { ...so, fins: i === 4 ? 6 : 0 }, 40 + i);
    crown(k, f, so, curved || i === 4, i);
  });
  roofDeck(k, ring(SOHO), Y.sohoTop + 0.2);
  const fs = F(T1(100, 11.6), T1(56, 11.6));
  plant(k, fs, 8, Y.sohoTop + 0.2, -8, 14, 6, 2.4);
  plant(k, fs, 26, Y.sohoTop + 0.2, -10, 8, 5, 2.2);
  if (!k.far) {
    k.use(M.concrete); k.box(fs, 14, Y.sohoTop, -26, 26, Y.sohoTop + 3.4, -18, 31);
    // pale edge piers at both ends of the curve
    k.use(M.white2); k.box(es[9], -0.3, Y.roof, -0.3, 0.5, Y.sohoCrown, 0.4, 29);
  }
}
