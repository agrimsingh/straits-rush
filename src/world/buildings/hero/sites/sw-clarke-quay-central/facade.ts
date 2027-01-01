// Podium cladding styles.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import type { HeroFrame, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { panels, shaded, skin, win } from './glaze';
import { coarse, F, Kit } from './kit';
import { M, MALL_GLASS, S, Y } from './look';
import type { Style } from './plan';

const BAY = 1.8;
export const frames = (pts: Vec2[]): HeroFrame[] => pts.slice(0, -1).map((a, i) => F(a, pts[i + 1]));

// Distant stand-ins.
const FAR_FRIT: Hex = '#a8b4b4', FAR_GLASS: Hex = '#7e9096';
const farWin = (fh: number, frame: number, color: Hex, share = 0.4, tint = FAR_GLASS): HeroWindow => win('mall', { room: 'shop', tint, reflect: 0.5, lit: 0.4, kelvin: 3800, cell: [7.2, fh], litShare: share, frame: [0.04, frame], frameColor: color, bars: [4, 1], seed: 11 });

/** Mullions over the cladding. These faces stand well back from the route, so flat strips carry them. */
function grid(k: Kit, f: HeroFrame, h0: number, h1: number, nb: number, rows: number[], surf: HeroSurface = M.podFrame, d = 0.04, every = 1) {
  if (!k.near) return;
  k.use(surf);
  for (let j = 0; j <= nb; j += every) { const s = (j * f.len) / nb; k.rect(f, s - 0.05, h0, s + 0.05, h1, d + 0.03); }
  for (const h of rows) k.rect(f, 0, h - 0.05, f.len, h + 0.05, d + 0.035);
}

/** A strip of glazing showing photographed tenant fronts. */
function glazing(k: Kit, f: HeroFrame, h0: number, h1: number, nb: number, r: Rng, o: Partial<HeroWindow> = {}, d = 0, up = 1) {
  const L = f.len, g = Math.max(1, Math.round(nb / 4));
  const room: HeroRoom = r.pick(['shop', 'shop', 'cafe', 'restaurant'] as HeroRoom[]);
  k.pane(f, 0, h0, L, h1, d, win(r.chance(0.5) ? 'mallB' : 'mall', {
    room, tint: MALL_GLASS, reflect: 0.6, lit: r.pick([0.6, 0.7, 0.8]), kelvin: r.pick([3800, 4200, 4800]), depth: 7,
    cell: [L / g, h1 - h0], litShare: 0.85, bars: [Math.max(1, Math.round(nb / g)), up], frameColor: '#6e787c', seed: r.int(1, 9999), ...o,
  }));
}

function accent(k: Kit, f: HeroFrame, s: number, bw: number, h0: number, h1: number, r: Rng, d = 0) {
  const w = Math.min(bw - 0.3, r.range(0.35, 0.55)), x = s + (r.chance(0.5) ? 0.08 : bw - w - 0.08);
  k.use(r.pick(M.accent)); k.box(f, x, h0 + 0.04, d, x + w, h1 - 0.04, d + 0.05, 13);
}

/** Opaque cladding band from the atlas. */
function band(k: Kit, f: HeroFrame, h0: number, h1: number, nb: number, r: Rng, region: string, d = 0, nr = 1) {
  k.use(skin(shaded(f)));
  panels(k, f, 0, h0, f.len, h1, d, region, nb, nr, r.int(0, 15));
}
const pale = (h: number) => (h > 1.5 ? 'tall' : 'frit');
const dark = (h: number) => (h > 1.3 ? 'darkT' : 'dark');

/** Riverside and street podium: fritted band, vision glass, dark spandrel. `end` is the west return, mostly fritted. */
function banded(k: Kit, f: HeroFrame, h0: number, n: number, r: Rng, river: boolean, end = false) {
  const L = f.len, nb = Math.max(1, Math.round(L / BAY)), bw = L / nb, fh = Y.floor, top = h0 + n * fh, gd = end ? M.podFrameDark : M.podFrame;
  if (k.far) {
    if (end) { band(k, f, h0, top, nb, r, 'endf', 0, n * 2); return; }
    k.pane(f, 0, h0, L, top, 0, farWin(fh, 0.4, FAR_FRIT)); return;
  }
  const fr = (h: number) => (end ? 'endf' : pale(h));
  const relief = k.near && river, out = relief ? 0.1 : 0;
  for (let i = 0; i < n; i++) {
    const h = h0 + i * fh, last = river && i === n - 1;
    const a = h + (river ? 1.0 : 1.2), b = last ? a + 1.5 : h + fh - (river ? 0.8 : 1.0);
    band(k, f, h, a, nb, r, fr(a - h), out);
    if (last) {
      // top storey on the river: dark spandrel under a tall fritted band
      band(k, f, a, b, nb, r, 'darkT', out * 0.5);
      band(k, f, b, h + fh, nb, r, fr(h + fh - b), out);
      if (relief) { k.use(M.podFrame); k.box(f, 0, a - 0.05, 0, L, a + 0.05, out + 0.06, 49); k.box(f, 0, b - 0.05, 0, L, b + 0.05, out + 0.06, 49); }
      grid(k, f, h, h + fh, nb, [], gd, out + 0.02);
      continue;
    }
    if (end) band(k, f, a, b, nb, r, 'endf', out * 0.5);
    else glazing(k, f, a, b, nb, r, river ? { photo: i === 1 ? 'mall' : 'mallB' } : {}, relief ? -0.08 : 0);
    band(k, f, b, h + fh, nb, r, dark(h + fh - b), out * 0.5);
    if (relief) {
      // projecting caps give the river front relief at grazing angles
      k.use(M.podFrame); k.box(f, 0, a - 0.06, -0.1, L, a + 0.06, out + 0.1, 49); k.box(f, 0, b - 0.06, -0.1, L, b + 0.06, out + 0.04, 49);
      k.box(f, 0, h + fh - 0.04, 0, L, h + fh + 0.04, out + 0.03, 33);
      grid(k, f, h, a, nb, [], gd, out + 0.02);
      if (!end) {
        grid(k, f, a, b, nb, [], gd, -0.02);
        for (let j = 0; j < nb; j++) if (r.chance(0.09)) accent(k, f, j * bw, bw, a, b, r, -0.08);
      } else grid(k, f, a, h + fh, nb, [], gd, out * 0.5 + 0.02);
    } else if (k.near) grid(k, f, h, h + fh, nb, [a, b], gd, 0.04, 4);
  }
  if (relief) { k.use(M.podFrame); k.box(f, -0.02, h0, -0.1, 0.06, top, out + 0.04, 13); k.box(f, L - 0.06, h0, -0.1, L + 0.02, top, out + 0.04, 13); }
}

/** Mostly opaque fritted glazing with dark frames. */
function fritted(k: Kit, f: HeroFrame, h0: number, n: number, r: Rng) {
  const L = f.len, nb = Math.max(1, Math.round(L / BAY)), top = h0 + n * Y.floor;
  band(k, f, h0, top, nb, r, 'box', 0, n * 2);
  grid(k, f, h0, top, nb, Array.from({ length: n * 2 }, (_, i) => h0 + (i * Y.floor) / 2), M.podFrameDark);
}

/** Tew Chew Street: short frit, thin dark strip, short frit, tall frit; the strip thickens near the top. */
export function lane(k: Kit, f: HeroFrame, h0: number, n: number, r: Rng, fh = Y.floor, ground?: HeroSurface[]) {
  const L = f.len, nb = Math.max(1, Math.round(L / (ground === M.endFrit ? BAY : 1.5))), top = h0 + n * fh, q = fh / 4.4;
  if (ground) { band(k, f, h0, top, nb, r, ground === M.endFrit ? 'endf' : 'lane', 0, n * 2); grid(k, f, h0, top, nb, [h0 + fh / 2], M.podFrameDark); return; }
  if (k.far) { band(k, f, h0, top, nb, r, 'lane', 0, n * 2); return; }
  const rows: number[] = [];
  for (let i = 0; i < n; i++) {
    const h = h0 + i * fh, dk = (h + fh > Y.roof - 5 ? 1.4 : h + fh > Y.roof - 9.5 ? 1.1 : 0.6) * q;
    const cuts = [h, h + 0.8 * q, h + 0.8 * q + dk, h + 1.6 * q + dk, h + fh];
    for (let j = 0; j < 4; j++) { band(k, f, cuts[j], cuts[j + 1], nb, r, j === 1 ? dark(dk) : 'lane'); rows.push(cuts[j + 1]); }
  }
  grid(k, f, h0, top, nb, rows, M.podFrameDark, 0.04, 2);
}

/** Grey panelled wall on the north curve, with a few tall pale slots. */
function clad(k: Kit, f: HeroFrame, h0: number, n: number, r: Rng) {
  const L = f.len, nb = Math.max(1, Math.round(L / 1.5)), top = h0 + n * Y.floor, t = top - 2.2;
  if (k.far) { const mid = (h0 + top) / 2; k.use(S('panel', '#c0c4c6', { rough: 0.5, glow: 0.03, glowColor: '#98a4e0' })); k.rect(f, 0, h0, L, mid); k.use(S('panel', '#c8ccce', { rough: 0.5 })); k.rect(f, 0, mid, L, top); return; }
  band(k, f, t, top, nb, r, 'tall');
  // The blue wash rises from the foot of the wall and fades upward.
  const rows = 6, rh = (t - h0) / rows, off = r.int(0, 7);
  for (let i = 0; i < rows; i++) {
    const lv = Math.round(0.05 * Math.pow(1 - i / 6.5, 1.6) * 1000) / 1000;
    k.use(skin(true, { glow: lv, glowColor: '#98a4e0' }));
    panels(k, f, 0, h0 + i * rh, L, h0 + (i + 1) * rh, 0, 'clad', nb, 1, off + i);
  }
  grid(k, f, h0, top, nb, [t], S('panel', '#a4a9ac', { rough: 0.6, ao: 1.4 }), 0.03, 2);
}

/** Tall glazed bay in a deep white frame. */
function framedBay(k: Kit, f: HeroFrame, h0: number, n: number, r: Rng) {
  const L = f.len, top = h0 + n * Y.floor, nb = Math.max(1, Math.round(L / 1.6));
  if (k.far) { k.pane(f, 0, h0, L, top, 0, farWin(Y.floor * 2, 0.15, '#d6d8d4', 0.8)); return; }
  for (let i = 0; i < n; i += 2) {
    const h = h0 + i * Y.floor;
    glazing(k, f, h + 0.8, h + 2 * Y.floor - 0.8, nb, r, { photo: 'lobby', room: 'lobby', lit: 0.18, litShare: 1, kelvin: 4200, frameColor: '#9aa0a2' }, -0.6, 3);
    k.use(M.white); k.box(f, 0, h, -0.7, L, h + 0.8, 0.3, 49); k.box(f, 0, h + 2 * Y.floor - 0.8, -0.7, L, h + 2 * Y.floor, 0.3, 49);
  }
  k.use(M.white); k.bevel(f, 0, h0, -0.7, 1.1, top, 0.5, 0.1, 61); k.bevel(f, L - 1.1, h0, -0.7, L, top, 0.5, 0.1, 61);
  if (k.near) { k.use(M.columnJoint); for (let y = h0 + 2.2; y < top; y += 2.2) { k.rect(f, 0.1, y, 1.0, y + 0.08, 0.52); k.rect(f, L - 1.0, y, L - 0.1, y + 0.08, 0.52); } }
}

/** Rounded east nose: two clear storeys under a pierced screen. */
function noseFace(k: Kit, f: HeroFrame, h0: number, r: Rng, idx: number) {
  const L = f.len, nb = Math.max(1, Math.round(L / 1.6)), fh = Y.floor, top = h0 + 4 * fh;
  const w: HeroWindow = win('mall', { room: 'shop', tint: '#b4c8ca', reflect: 0.6, lit: 0.6, kelvin: 3800, depth: 8, seed: 300 + idx, bars: [nb, 1], frameColor: '#7f888c' });
  const screen = S('perforated', '#c4c4c6', { glow: 0.05, glowColor: '#b0a8d8' });
  if (k.far) { k.pane(f, 0, h0, L, h0 + 2.5 * fh, 0, { ...w, frame: [0, 0.25], frameColor: FAR_FRIT, cell: [L, 1.25 * fh], litShare: 1 }); k.use(screen); k.rect(f, 0, h0 + 2.5 * fh, L, top); return; }
  for (const [a, b] of [[0, 1.4], [5.2, 6.4], [10.2, 11.2], [4 * fh - 2.2, 4 * fh]]) { band(k, f, h0 + a, h0 + b, nb, r, pale(b - a)); grid(k, f, h0 + a, h0 + b, nb, [h0 + a, h0 + b]); }
  k.pane(f, 0, h0 + 1.4, L, h0 + 5.2, 0, w);
  // backlit white band above the shop window
  k.use(skin(true, { glow: 0.14, glowColor: '#f4f6ff' })); panels(k, f, 0, h0 + 6.4, L, h0 + 10.2, 0, 'box', nb, 1, idx); grid(k, f, h0 + 6.4, h0 + 10.2, nb, []);
  const a = h0 + 11.2, b = top - 2.2;
  k.use(S('spandrel', '#5a5866', { glow: 0.06, glowColor: '#b0a8d8' })); k.rect(f, 0, a, L, b, -0.5);
  k.use(M.white); k.box(f, 0, a - 0.1, -0.5, L, a, 0.3, 16); k.box(f, 0, b, -0.5, L, b + 0.1, 0.3, 32);
  if (!k.near) { k.use(screen); k.rect(f, 0, a, L, b, 0.2); return; }
  // pierced lattice: a grid of cells, some filled, some split diagonally
  const c = 1.0, nc = Math.max(1, Math.round(L / c)), cw = L / nc, nr = Math.round((b - a) / c), ch = (b - a) / nr;
  k.use(S('panel', '#cfd0d0', { rough: 0.5, glow: 0.03, glowColor: '#b8b0d8' }));
  for (let i = 0; i <= nc; i++) k.box(f, i * cw - 0.08, a, 0.1, i * cw + 0.08, b, 0.3, 13);
  for (let j = 0; j <= nr; j++) k.box(f, 0, a + j * ch - 0.08, 0.1, L, a + j * ch + 0.08, 0.3, 49);
  for (let i = 0; i < nc; i++) for (let j = 0; j < nr; j++) {
    const x = i * cw, y = a + j * ch, q = r.next();
    if (q < 0.2) k.rect(f, x, y, x + cw, y + ch, 0.25);
    else if (q < 0.55) { const P = [k.p(f, x, y, 0.25), k.p(f, x + cw, y, 0.25), k.p(f, x + cw, y + ch, 0.25), k.p(f, x, y + ch, 0.25)], o = r.int(0, 3); k.m.poly([P[o], P[(o + 1) % 4], P[(o + 2) % 4]]); }
  }
}

/** Clear atrium glazing with slab edges. */
function atrium(k: Kit, f: HeroFrame, h0: number, n: number, r: Rng) {
  const L = f.len, nb = Math.max(1, Math.round(L / 2)), fh = Y.floor, top = h0 + n * fh;
  if (k.far) { k.pane(f, 0, h0, L, top, 0, farWin(fh, 0.15, '#c6c8c4', 0.8)); return; }
  for (let i = 0; i < n; i++) {
    const h = h0 + i * fh;
    k.use(M.white); k.box(f, 0, h, -0.2, L, h + 0.6, 0.25, 49);
    glazing(k, f, h + 0.6, h + fh, nb, r, { photo: i % 2 ? 'lobby' : 'mall', room: i % 2 ? 'lobby' : 'shop', lit: 0.7, litShare: 1, kelvin: 3800 }, -0.1, 2);
  }
}

export function facade(k: Kit, style: Style, pts: Vec2[], seed: number, h0 = Y.soffit, n = 4) {
  const r = new Rng(seed);
  frames(k.far ? coarse(pts) : pts).forEach((f, i) => {
    switch (style) {
      case 'band': banded(k, f, h0, n, r, true); break;
      case 'end': banded(k, f, h0, n, r, true, true); break;
      case 'street': banded(k, f, h0, n, r, false); break;
      case 'lane': lane(k, f, h0, n, r); break;
      case 'frit': fritted(k, f, h0, n, r); break;
      case 'clad': clad(k, f, h0, n, r); break;
      case 'bay': if (f.len > 6) framedBay(k, f, h0, n, r); else fritted(k, f, h0, n, r); break;
      case 'nose': noseFace(k, f, h0, r, i); break;
      case 'atrium': case 'court': atrium(k, f, h0, n, r); break;
      case 'plain': k.use(M.grey[1]); k.rect(f, 0, h0, f.len, h0 + n * Y.floor); break;
    }
  });
}

/** Parapet band with coping above a run. */
export function parapet(k: Kit, pts: Vec2[], h0 = Y.roof, h1 = Y.parapet) {
  frames(k.far ? coarse(pts) : pts).forEach((f, i) => {
    const nb = Math.max(1, Math.round(f.len / BAY));
    k.use(skin(shaded(f))); panels(k, f, 0, h0, f.len, h1, 0.1, 'frit', nb, 1, i * 3 + Math.floor(f.len));
    if (k.far) return;
    k.use(M.frit[1]); k.box(f, 0, h0, -0.3, f.len, h1, 0.1, 34);
    k.use(M.alu); k.box(f, -0.05, h1, -0.35, f.len + 0.05, h1 + 0.15, 0.16, k.near ? 63 : 17);
  });
}
