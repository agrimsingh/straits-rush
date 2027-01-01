// Ground and terrace levels: riverside restaurants with furnished interiors, the lobby and the street-side colonnade.
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import type { Vec2 } from '../../../core/types';
import { at, beam, BOX, cylAt, extrude, F, face, flat, hash, ring, side, tq, wallWith } from './kit';
import { GLASS_P, H, ind, M, slab, tile, vary, WALL_FAR } from './look';
import type { C } from './look';
import { B0, BAYS, NW_TOP, NW_V } from './podium';
import { bushMod, dineMod, doors, downlight, lanternMod, menuMod, pendantMod, potMod, railing, screen, tankMod } from './props';

const S = (mat: HeroSurface['mat'], tint: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 0.3, ...o });

interface Shop { fas?: number; name?: string; color?: string; kind: 'dine' | 'lobby' | 'shop' | 'wall'; set?: number; wall?: string; awn?: HeroSurface; open?: boolean; board?: HeroSurface; style?: 'cn' | 'in' | 'bar'; font?: 'sans' | 'serif' | 'condensed'; tanks?: boolean }

const JBOARD: HeroSurface = { mat: 'panel', tint: '#d8d3ca', rough: 0.55, glow: 0.08, glowColor: '#ffd0a0' };

/** Furnished room behind an opening. */
function room(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y: number, top: number, d: number, dp: number, sh: Shop, seed: number) {
  const e = d - dp, w = s1 - s0, mid = (s0 + s1) / 2;
  m.use(sh.kind === 'lobby' ? S('marble', '#b8b0a2', { rough: 0.25 }) : sh.style === 'in' || sh.style === 'bar' ? S('terracotta-floor', '#94705c') : S('tile', '#8a7560', { rough: 0.35 })); flat(m, f, s0, s1, e, d, y);
  m.use(S('plaster', '#d8d0c2')); flat(m, f, s0, s1, e, d, top, true);
  const wallS = sh.style === 'bar' ? S('brick', '#8a6454') : sh.style === 'in' ? S('plaster-rough', sh.wall ?? '#b9a58a') : S('plaster', sh.wall ?? '#b9a58a');
  m.use(wallS); m.rect(f, s0, y, s1, top, e); side(m, f, s0, y, top, e, d, 1); side(m, f, s1, y, top, e, d, -1);
  const warm = sh.kind === 'lobby' ? '#ffe2bc' : sh.style === 'in' ? '#ffb878' : sh.style === 'bar' ? '#ffc890' : '#ffd8a8';
  m.light({ pos: at(f, mid, top - 0.6, d - dp * 0.35), color: warm, intensity: 0.85, range: 9, spill: false });
  m.light({ pos: at(f, mid, top - 0.8, e + 1.8), color: warm, intensity: 0.6, range: 7, spill: false });
  if (sh.kind === 'dine') {
    const wood = ind(sh.style === 'cn' ? { mat: 'timber', tint: '#643a2c' } : M.timberDark);
    // ceiling bulkhead and beams
    m.use(S('plaster', '#cfc6b6'));
    m.box(f, s0, top - 0.35, e, s1, top, e + 0.8, 33); m.box(f, s0, top - 0.35, e, s0 + 0.7, top, d, 40); m.box(f, s1 - 0.7, top - 0.35, e, s1, top, d, 36);
    m.use(wood); for (let dd = d - 2.6; dd > e + 1; dd -= 2.6) m.box(f, s0, top - 0.25, dd - 0.12, s1, top, dd + 0.12, 33);
    for (let dd = d - 1.3; dd > e + 1; dd -= 2.6) for (const s of [s0 + 0.35, s1 - 0.35]) downlight(m, at(f, s, top - 0.35, dd), 0.09);
    // wainscot and side panels
    m.use(sh.style === 'cn' ? wood : S('timber-painted', sh.style === 'in' ? '#6e5440' : '#4c5a54')); m.rect(f, s0, y, s1, y + 1.0, e + 0.02); side(m, f, s0 + 0.02, y, y + 1.0, e, d, 1); side(m, f, s1 - 0.02, y, y + 1.0, e, d, -1);
    for (let dd = d - 1.4, j = 0; dd > e + 3; dd -= 2.2, j++) for (const [s, dir] of [[s0, 1], [s1, -1]] as const) {
      m.use(wood); m.box(f, Math.min(s, s + dir * 0.06), y + 1.4, dd - 0.6, Math.max(s, s + dir * 0.06), y + 2.4, dd + 0.6, dir > 0 ? 8 : 4);
      m.use(S('paint', ['#c8b48a', '#7a8a78', '#b07050', '#d8d0c0'][(j + seed + (dir > 0 ? 1 : 0)) % 4])); side(m, f, s + dir * 0.07, y + 1.48, y + 2.32, dd - 0.52, dd + 0.52, dir);
    }
    if (sh.style === 'cn') {
      // feature wall with a lit roundel and a service counter
      const feat = seed % 3, fc = mid + (feat - 1) * 1.2;
      m.use(wood); for (let s = s0 + 0.3; s < s1 - 0.2; s += 0.4) if (Math.abs(s - fc) > 1.3) m.box(f, s, y + 1.0, e, s + 0.13, top - 0.35, e + 0.1, 1);
      m.use(S('timber-painted', ['#8a6a4c', '#7a4a3a', '#6a5a48'][feat], { glow: 0.12, glowColor: '#ffc070' }));
      if (feat === 2) m.poly(Array.from({ length: 16 }, (_, i) => at(f, fc + Math.cos((i / 16) * 6.283) * 0.8, y + 1.95 + Math.sin((i / 16) * 6.283) * 0.8, e + 0.05)));
      else for (let q = -1; q <= 1; q++) m.rect(f, fc + q * 0.8 - 0.32, y + 1.25, fc + q * 0.8 + 0.32, y + 2.7, e + 0.05);
      m.use(ind(M.timber)); m.box(f, s0 + 0.6, y, e + 1.0, s0 + 3.2, y + 1.05, e + 1.6, 29);
      m.use(wood); m.box(f, s1 - 2.2, y, e, s1 - 0.5, y + 2.2, e + 0.5, 13);
    } else {
      m.use(S('timber-painted', sh.style === 'in' ? '#6e5440' : '#4c5a54')); m.box(f, s0 + 1, y, e + 1.2, s1 - 1, y + 1.05, e + 1.8, 29);
      m.use(S('marble', '#cfc6b8')); m.box(f, s0 + 0.95, y + 1.05, e + 1.15, s1 - 0.95, y + 1.1, e + 1.9, 29);
      m.use(S('plaster', '#d8b080', { glow: 0.3, glowColor: '#ffb868' })); m.rect(f, s0 + 1.2, y + 1.3, s1 - 1.2, y + 2.7, e + 0.03);
      m.use(wood);
      for (let j = 0; j < 3; j++) m.box(f, s0 + 1.2, y + 1.3 + j * 0.45, e, s1 - 1.2, y + 1.34 + j * 0.45, e + 0.3, 17);
      for (let s = s0 + 1.4, i = 0; s < s1 - 1.4; s += 0.24, i++) { m.use(S('paint', ['#3a5a30', '#7a3a20', '#c8a050', '#2a3040'][Math.floor(hash(seed, i) * 4)])); const hh = y + 1.34 + (i % 3) * 0.45; m.rect(f, s, hh, s + 0.13, hh + 0.26 + hash(i, seed) * 0.08, e + 0.2); }
    }
    const set = dineMod(m, sh.set ?? 0, true), pd = sh.style === 'cn' ? lanternMod(m) : pendantMod(m, true);
    const pitch = (sh.set ?? 0) === 0 ? 2.9 : 2.5, n = Math.max(1, Math.floor((w - 0.6) / pitch));
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
      const s = s0 + 0.3 + ((w - 0.6) * (i + 0.5)) / n, dd = d - 1.5 - j * (pitch - 0.1);
      if (dd < e + 2.6 || (sh.tanks && j === 0 && i === n - 1)) continue;
      m.place(set, f, s, y, dd); m.place(pd, f, s, top, dd);
    }
    if (sh.tanks) m.place(tankMod(m), { o: [at(f, s1 - 0.4, 0, d - 1.6)[0], at(f, s1 - 0.4, 0, d - 1.6)[2]], t: f.n, n: [-f.t[0], -f.t[1]], len: 0 }, 0, y, 0);
    m.place(potMod(m, true), f, s0 + 0.5, y, e + 0.6);
  } else if (sh.kind === 'lobby') {
    m.use(S('limestone', '#cdbfa6', { glow: 0.1, glowColor: '#ffd9a8' })); m.box(f, s0 + w * 0.25, y, e, s1 - w * 0.25, top, e + 0.2, 13);
    m.use(ind(M.steel)); for (const s of [s0 + 0.6, s1 - 1.8]) if (w > 9) m.box(f, s, y, e, s + 1.2, y + 2.3, e + 0.05, 1);
    m.use(S('marble', '#d6cfc2')); m.box(f, mid - 1.6, y, e + 2, mid + 1.6, y + 1.1, e + 2.8, 29);
    m.use(S('fabric', '#5b4a3c'));
    for (const s of [s0 + 1.2, s1 - 1.2]) { m.box(f, s - 0.45, y, d - 4.5, s + 0.45, y + 0.45, d - 2.2, 31); m.box(f, s < mid ? s - 0.45 : s + 0.25, y + 0.45, d - 4.5, s < mid ? s - 0.25 : s + 0.45, y + 0.85, d - 2.2, 31); }
    m.use(ind(M.timberDark)); m.box(f, mid - 0.6, y, d - 3.8, mid + 0.6, y + 0.4, d - 2.8, 31);
    for (let i = 0; i < 6; i++) downlight(m, at(f, s0 + (w * ((i % 3) + 0.5)) / 3, top, d - 1.5 - Math.floor(i / 3) * 3), 0.2);
    m.place(potMod(m, true), f, s0 + 0.6, y, d - 0.8); m.place(potMod(m, true), f, s1 - 0.6, y, d - 0.8);
  } else {
    m.use(ind(M.timber));
    for (let j = 0; j < 4; j++) m.box(f, s0 + 0.5, y + 0.5 + j * 0.55, e, s1 - 0.5, y + 0.55 + j * 0.55, e + 0.4, 49);
    for (let s = s0 + 0.7, i = 0; s < s1 - 0.8; s += 0.3, i++) { m.use(S('paint', ['#5a1e24', '#2c4a2c', '#b08a40'][i % 3])); const hh = y + 0.55 + (i % 4) * 0.55; m.box(f, s, hh, e + 0.15, s + 0.15, hh + 0.32, e + 0.25, 1); }
    m.use(ind(M.timberDark)); m.box(f, mid - 1, y, d - 3, mid + 1, y + 0.9, d - 2.2, 31);
    downlight(m, at(f, mid, top, d - 2), 0.3);
  }
}

/** One ground-floor unit under the terrace slab. d = 0 is the slab edge. */
function unit(c: C, f: HeroFrame, sh: Shop, seed: number, rec = 2.6) {
  const m = c.m, g = c.g, y = g + H.walk, top = g + H.gTop, w = f.len, d = -rec;
  const signY0 = top - 0.1, signY1 = g + H.terr + 0.15;
  const sign = (dd: number) => {
    if (sh.fas !== undefined) { m.use(tile('fascia', {}, 0.6)); tq(m, f, 0.4, signY0, w - 0.4, signY1, dd, 0, (5 - sh.fas) / 6 + 0.004, 1, (6 - sh.fas) / 6 - 0.004); }
    else if (sh.name) m.sign(f, 0.9, signY0 + 0.15, w - 0.9, signY1 - 0.13, dd, { text: sh.name, color: sh.color ?? '#f0e6d0', weight: 700, glow: 0.9, font: sh.font });
  };
  if (c.lod > 0) {
    if (sh.kind === 'wall') { m.use(M.shade); m.rect(f, 0, g - 0.5, w, top, d); }
    else m.pane(f, 0, g - 0.5, w, top, d, { room: sh.kind === 'dine' ? (sh.style === 'cn' ? 'kopitiam' : 'restaurant') : sh.kind === 'lobby' ? 'lobby' : 'shop', lit: 0.355, kelvin: 2900, bars: [Math.round(w / 1.6), 1], frame: [0.08, 0.12], frameColor: '#8f897c' });
    m.use(M.soffit); flat(m, f, 0, w, d, 0, top, true);
    if (sh.name && c.lod === 1) { m.use(sh.board ?? M.signBack); m.rect(f, 0.4, signY0, w - 0.4, signY1, 0.2); sign(sh.fas !== undefined ? 0.22 : 0.24); }
    return;
  }
  m.use(M.paving); flat(m, f, 0, w, d, 0.6, y); m.use(M.granite); m.rect(f, 0, g - 0.6, w, y, 0.6);
  m.use(M.soffit); flat(m, f, 0, w, d, -0.4, top, true);
  const pier = vary(M.wall, 100 + seed);
  m.use(pier); m.box(f, 0, g - 0.5, -1.1, 0.6, top, -0.5, 15);
  m.use(M.granite); m.box(f, -0.03, g - 0.5, -1.13, 0.63, y + 0.4, -0.47, 13);
  m.use(pier); m.box(f, 0, y, d - 0.3, 0.5, top, d, 13);
  const s0 = 0.5, s1 = w;
  if (sh.kind === 'wall') {
    m.use(M.wall2); wallWith(m, f, s0, y, s1, top, d, [[w / 2 - 1, y, w / 2 + 1, y + 2.4]]);
    m.reveal(f, w / 2 - 1, y, w / 2 + 1, y + 2.4, d - 0.2, d);
    m.use(M.louvre); m.rect(f, w / 2 - 1, y, w / 2 + 1, y + 2.4, d - 0.2);
    return;
  }
  room(m, f, s0, s1, y, top, d, 8.5, sh, seed);
  if (sh.open) {
    m.use(M.frame); m.box(f, s0, top - 0.4, d - 0.08, s1, top, d + 0.05, 33);
    screen(m, f, s0, s0 + 1.6, y, top - 0.4, d);
    // stacked folding leaves
    for (let i = 0; i < 4; i++) { const s = s1 - 0.15 - i * 0.1; m.use(M.frame); m.box(f, s - 0.02, y, d - 0.9, s + 0.02, top - 0.4, d - 0.86, 5); m.box(f, s - 0.02, y, d - 0.04, s + 0.02, top - 0.4, d, 5); }
    m.use(M.glass); side(m, f, s1 - 0.45, y, top - 0.4, d - 0.9, d, -1);
  } else {
    const mid = (s0 + s1) / 2;
    doors(m, f, mid, y, d); screen(m, f, s0, mid - 1.05, y, top, d); screen(m, f, mid + 1.05, s1, y, top, d);
    m.use(M.glass); m.rect(f, mid - 1.05, y + 2.64, mid + 1.05, top, d);
  }
  for (let s = 1.8; s < w - 0.8; s += 2.4) downlight(m, at(f, s, top, -1.5));
  m.light({ pos: at(f, w / 2, top - 0.4, -1.2), color: '#ffc890', intensity: 0.8, range: 7, spill: false });
  if (sh.kind === 'dine') {
    const n = Math.floor((w - 1) / 2.7);
    for (let i = 0; i < n; i++) m.place(dineMod(m, 1 + (seed % 2), false), f, 0.8 + ((w - 1) * (i + 0.5)) / n, y, -1.45);
    if (seed % 2 === 0) m.place(menuMod(m), f, 1.0, y, 0.2);
  }
  if (sh.name) {
    m.use(sh.board ?? M.signBack); m.box(f, 0.4, signY0, -0.3, w - 0.4, signY1, 0.2, BOX);
    sign(sh.fas !== undefined ? 0.22 : 0.24);
  }
  if (sh.awn) {
    m.use(sh.awn);
    const a = at(f, 0.5, top - 0.15, 0.1), b = at(f, w - 0.5, top - 0.15, 0.1), cc = at(f, w - 0.5, top - 0.6, 1.6), dd = at(f, 0.5, top - 0.6, 1.6);
    face(m, a, b, cc, dd, [0, 1, 0]); face(m, a, b, cc, dd, [0, -1, 0]);
    m.box(f, 0.5, top - 0.82, 1.58, w - 0.5, top - 0.6, 1.6, 3);
    m.use(M.rail); for (const s of [0.6, w - 0.6]) m.box(f, s - 0.02, top - 0.63, 0.1, s + 0.02, top - 0.59, 1.6, 12 | 32);
  }
}

type Terr = 'solid' | 'pair' | 'bay' | 'glass' | 'clerestory';
/** Terrace level between the ground floor and the first band. */
function terrace(c: C, f: HeroFrame, seed: number, rec: number, kind: Terr) {
  const m = c.m, g = c.g, y = g + H.terr, top = g + slab(0) + B0, w = f.len, lo = g + H.gTop, wall = vary(M.wall, 200 + seed);
  m.use(vary(M.band, 300 + seed));
  if (c.lod === 0) extrude(m, f, 0, w, [[-0.45, lo], [-0.2, lo + 0.08], [-0.05, lo + 0.25], [0, lo + 0.45], [0, y]]);
  else m.rect(f, 0, lo, w, y, 0);
  if (c.lod < 2) { m.use(M.deck); flat(m, f, 0, w, -rec, 0, y); m.use(M.soffit); flat(m, f, 0, w, -rec - 0.5, -0.6, top - 0.01, true); }
  const win: HeroWindow = { room: 'restaurant', lit: hash(seed, 4) < 0.65 ? 0.35 : 0.1, kelvin: 2900, reflect: 0.3, tint: GLASS_P, grade: { gain: 0.7, steady: 0.5, bar: 0.1 } };
  const dark: HeroWindow = { room: 'office', lit: hash(seed, 5) < 0.4 ? 0.35 : 0, kelvin: 3200, reflect: 0.4, tint: GLASS_P, grade: { gain: 0.85, steady: 0.6, bar: 0.1 } };
  const r = c.lod === 0 ? 0.4 : 0;
  const holes = (hs: number[][], wn: HeroWindow) => {
    m.use(wall);
    if (c.lod === 2) {
      // one pane carries the openings of the far model
      const a = hs[0][0], b = hs[hs.length - 1][2], lo2 = Math.min(...hs.map((h) => h[1])), hi2 = Math.max(...hs.map((h) => h[3]));
      if (kind === 'glass') { m.pane(f, 0, y, w, top, -rec, { ...wn, bars: [Math.max(1, Math.round((b - a) / 1.3)), 1], frame: [0.16, 0.06], frameColor: WALL_FAR }); return; }
      m.rect(f, 0, y, w, top, -rec);
      m.pane(f, a, lo2, b, hi2, -rec + 0.05, { ...wn, cell: [(b - a) / hs.length, hi2 - lo2], litShare: 0.5, frame: [0.2, 0.1], frameColor: WALL_FAR });
      return;
    }
    wallWith(m, f, 0, y, w, top, -rec, hs);
    for (const h of hs) {
      if (r) { m.use(wall); m.reveal(f, h[0], h[1], h[2], h[3], -rec - r, -rec); if (h[1] > y + 0.5) { m.use(M.sill); m.box(f, h[0] - 0.08, h[1] - 0.1, -rec, h[2] + 0.08, h[1], -rec + 0.1, 61); } }
      const n = Math.max(1, Math.round((h[2] - h[0]) / 1.3));
      m.pane(f, h[0], h[1], h[2], h[3], -rec - r, { ...wn, bars: [n, 1], frameColor: '#3a3633' });
    }
  };
  switch (kind) {
    case 'solid': m.use(c.lod < 2 ? M.render : wall); m.rect(f, 0, y, w, top, -rec); break;
    case 'pair': holes([[w * 0.4, y + 1.1, w * 0.4 + 1.2, y + 2.2], [w * 0.4 + 1.5, y + 1.1, w * 0.4 + 2.7, y + 2.2]], dark); break;
    case 'clerestory': holes([[1.2, y + 2.3, w * 0.55, y + 2.9], [w * 0.68, y, w * 0.68 + 1.3, y + 2.3]], dark); break;
    case 'bay': {
      const a = w * 0.22, b = w * 0.78, p = -rec + 0.9;
      m.use(wall); wallWith(m, f, 0, y, w, top, -rec, [[a, y, b, top]]);
      const q: HeroFrame = { ...f, o: [f.o[0] + f.n[0] * p, f.o[1] + f.n[1] * p] };
      const ym = r ? top - 0.9 : top;
      m.pane(q, a, y, b, ym, 0, { ...dark, lit: 0.35, bars: r ? undefined : [4, 1], frameColor: '#3a3633' });
      for (const [s, dir] of [[a, -1], [b, 1]] as const) {
        const [d0, d1] = dir > 0 ? [p, -rec] : [-rec, p];
        m.window(at(f, s, y, d0), at(f, s, y, d1), at(f, s, ym, d1), at(f, s, ym, d0), { ...dark, lit: 0.35 });
        if (r) { m.use(M.frame); m.poly(dir > 0 ? [at(f, s, ym, p), at(f, s, ym, -rec), at(f, s, top, -rec)] : [at(f, s, ym, -rec), at(f, s, ym, p), at(f, s, top, -rec)]); }
      }
      if (r) {
        m.window(at(f, a, ym, p), at(f, b, ym, p), at(f, b, top, -rec), at(f, a, top, -rec), { ...dark, lit: 0.35, crop: [0, 0.6, 1, 1] });
        m.use(M.frame);
        for (let i = 0; i <= 4; i++) { const s = a + ((b - a) * i) / 4; m.box(f, s - 0.04, y, p, s + 0.04, ym, p + 0.07, 13); m.quad(at(f, s - 0.04, ym, p + 0.04), at(f, s + 0.04, ym, p + 0.04), at(f, s + 0.04, top, -rec + 0.04), at(f, s - 0.04, top, -rec + 0.04)); }
        m.box(f, a, ym - 0.05, p, b, ym + 0.05, p + 0.08, 1 | 32);
      }
      break;
    }
    case 'glass':
      holes([[0.8, y, w - 0.6, top - 0.2]], win);
      if (r) { m.use(M.frame); m.box(f, 0.8, y + 2.5, -rec - r, w - 0.6, y + 2.58, -rec - r + 0.07, 1); if (w > 6) m.place(dineMod(m, 1, false), f, w * 0.5, y, -1.3); }
      break;
    default: { const never: never = kind; throw new Error(never); }
  }
  if (c.lod === 0) railing(m, f, 0, w, y, -0.1, 1.05, 0.45);
  else if (c.lod === 1) { m.use(M.rail); m.rect(f, 0, y + 0.95, w, y + 1.05, -0.1); }
}

const JUMBO: Shop = { fas: 2, name: 'JUMBO', color: '#d0603a', kind: 'dine', set: 0, wall: '#b8a27e', open: true, board: JBOARD, style: 'cn' };
const SHOPS: Shop[] = [
  { fas: 0, kind: 'lobby', name: 'THE RIVERWALK', color: '#3a3028', board: M.white, font: 'serif' },
  { fas: 1, kind: 'dine', name: 'Riverwalk Tandoor', color: '#e0bc78', set: 2, wall: '#a07658', awn: M.awning3, style: 'in', font: 'serif', board: { mat: 'timber', tint: '#4a2a1c' } },
  { ...JUMBO, tanks: true },
  { ...JUMBO, fas: 3, name: 'the big name in seafood', color: '#2e467e', open: false },
  { ...JUMBO, fas: 4, name: '珍寶海鮮舫', color: '#dca040', board: { mat: 'panel', tint: '#5c5650' } },
  { kind: 'dine', set: 1, wall: '#6f7f78', awn: M.awning, style: 'bar' },
  { fas: 5, kind: 'dine', name: 'HOUSE OF SEAFOOD', color: '#f0d8a0', set: 0, wall: '#86584a', awn: M.awning2, open: true, style: 'cn', font: 'condensed', board: { mat: 'timber-painted', tint: '#2a3a4a', detail: 0.6 } },
];
const TERR: Terr[] = ['pair', 'solid', 'bay', 'clerestory', 'glass', 'glass', 'glass'];

/** Recessed colonnade on the street sides. */
function colonnade(c: C, f: HeroFrame, shops: Record<number, Shop>, seed: number, rec = 2.4) {
  const m = c.m, g = c.g, top = g + 4.2, n = Math.max(1, Math.round(f.len / 9)), bw = f.len / n;
  if (c.lod === 2) { m.use(M.carpark); m.rect(f, 0, g - 0.5, f.len, g + 4.6, -1); return; }
  m.use(M.soffit); flat(m, f, 0, f.len, -rec, 0, top, true);
  if (!c.lod) { m.use(M.paving); flat(m, f, 0, f.len, -rec, 0.3, g + H.walk); m.use(M.granite); m.rect(f, 0, g - 0.6, f.len, g + H.walk, 0.3); }
  m.use(M.wall); side(m, f, 0, g - 0.5, top, -rec, 0, 1); side(m, f, f.len, g - 0.5, top, -rec, 0, -1);
  for (let i = 0; i < n; i++) {
    const s = i * bw, sh = shops[i];
    m.use(M.wall);
    if (c.lod) m.box(f, s + 0.1, g, -1.0, s + 0.9, top, -0.2, 1 | 8); else cylAt(m, f, s + 0.5, -0.6, 0.45, g, top, 8, 0.45, false);
    if (sh && c.lod === 0) {
      room(m, f, s + 1, s + bw - 0.6, g + H.walk, g + 3.4, -rec, 6, sh, seed + i);
      m.use(M.wall); m.rect(f, s, g + 3.4, s + bw, top, -rec); m.rect(f, s, g, s + 1, g + 3.4, -rec); m.rect(f, s + bw - 0.6, g, s + bw, g + 3.4, -rec);
      const mid = s + bw / 2; doors(m, f, mid, g + H.walk, -rec); screen(m, f, s + 1, mid - 1.05, g + H.walk, g + 3.4, -rec); screen(m, f, mid + 1.05, s + bw - 0.6, g + H.walk, g + 3.4, -rec);
      m.use(M.glass); m.rect(f, mid - 1.05, g + H.walk + 2.64, mid + 1.05, g + 3.4, -rec);
      if (sh.name) m.sign(f, s + 1.2, g + 3.55, s + bw - 0.8, g + 4.05, -rec + 0.05, { text: sh.name, color: sh.color ?? '#3a3430', font: 'serif', glow: 0.5 });
      m.light({ pos: at(f, mid, top - 0.4, -1.2), color: '#ffd6a0', intensity: 0.8, range: 7, spill: false });
    } else if (sh) m.pane(f, s, g, s + bw, top, -rec, { room: sh.kind === 'lobby' ? 'lobby' : 'shop', lit: 0.5, kelvin: 3000, bars: [5, 1] });
    else if (i % 3 === 1) m.pane(f, s, g, s + bw, top, -rec, { room: i % 2 ? 'kopitiam' : 'lobby', lit: 0.3, kelvin: 3200, reflect: 0.4, frame: [0.15, 0.2], frameColor: '#a8a294' });
    else { m.use(vary(M.foot, seed + i)); m.rect(f, s, g, s + bw, top, -rec); if (!c.lod) { m.use(M.louvre); m.rect(f, s + 2, g + 1.2, s + bw - 2, g + 3.2, -rec + 0.03); } }
    if (!c.lod) downlight(m, at(f, s + bw / 2, top, -1.3), 0.15, M.lampSoft);
  }
}

/** Downward fixture just outside an entrance; reaches the street through the shared bake. */
function spill(m: HeroMesh, f: HeroFrame, s: number, y: number, d: number, color: string, live = false) {
  m.light({ pos: at(f, s, y, d), color, intensity: 1.3, range: 11, dir: [f.n[0] * 0.5, -0.87, f.n[1] * 0.5], cone: 1.2, live: live || undefined });
}

/** North-west end: a raised, glazed ground floor reached by a recessed stair. */
function nwEntrance(c: C, f: HeroFrame) {
  const m = c.m, g = c.g, top = g + NW_TOP, y = g + 1.5, w = f.len, rec = -1.6;
  const a = 0.6, b = 11.8, s0 = 12.6, s1 = 16.4, deep = -4.2;
  const win: HeroWindow = { room: 'lobby', lit: 0.45, kelvin: 3100, reflect: 0.25, bars: [6, 1], frameColor: '#3a3633' };
  // car-park opening under the plinth
  const holes = [[a, y, b, top], [s0, g - 0.5, s1, top], [17.8, g - 0.5, w - 0.8, g + 2.3]];
  m.use(M.foot); m.rect(f, 0, g - 0.5, s0, y);
  m.use(M.wall); m.rect(f, 0, y, a, top); m.rect(f, b, y, s0, top); wallWith(m, f, s1, g - 0.5, w, top, 0, [holes[2]]);
  m.use(M.carpark); m.rect(f, 17.8, g - 0.5, w - 0.8, g + 2.3, c.lod === 2 ? 0 : -2.5);
  if (c.lod < 2) m.reveal(f, 17.8, g - 0.5, w - 0.8, g + 2.3, -2.5, 0);
  if (c.lod === 2) { m.pane(f, a, y, b, top, 0, win); m.pane(f, s0, g - 0.5, s1, top, 0, { ...win, bars: [2, 1], frame: [0.1, 0.3], frameColor: '#8a857c' }); return; }
  m.use(M.wall); m.reveal(f, a, y, b, top, rec, 0); m.reveal(f, s0, g - 0.5, s1, top, deep, 0);
  m.use(M.granite); flat(m, f, a, b, rec, 0, y + 0.01);
  if (c.lod === 1) {
    m.pane(f, a, y, b, top, rec, win); m.pane(f, s0, y, s1, top, deep, { ...win, bars: [2, 1] });
    m.use(M.granite); m.quad(at(f, s0, g, 0), at(f, s1, g, 0), at(f, s1, y, deep + 1), at(f, s0, y, deep + 1)); flat(m, f, s0, s1, deep, deep + 1, y);
    return;
  }
  room(m, f, a, b, y, top, rec, 7, { kind: 'lobby', wall: '#c4b8a4' }, 40);
  screen(m, f, a, b, y, top, rec, 1.6, 2.9);
  railing(m, f, a, b, y, -0.15, 1.0, 0.25);
  // stair
  const n = 10, run = (-deep - 1.2) / n;
  m.use(M.granite);
  for (let i = 0; i < n; i++) m.box(f, s0, g - 0.5, deep, s1, g + ((i + 1) * 1.5) / n, -i * run, 17);
  m.use(M.steel);
  for (const s of [s0 + 0.1, (s0 + s1) / 2, s1 - 0.1]) { beam(m, at(f, s, g + 1.0, 0), at(f, s, y + 0.95, deep + 1.2), 0.05); for (const t of [0.05, 0.5, 0.95]) m.box(f, s - 0.02, g + 1.5 * t, (deep + 1.2) * t - 0.02, s + 0.02, g + 1.0 + 1.45 * t, (deep + 1.2) * t + 0.02, 9); }
  room(m, f, s0, s1, y, top, deep, 6.5, { kind: 'lobby' }, 41);
  const mid = (s0 + s1) / 2;
  doors(m, f, mid, y, deep); screen(m, f, s0, mid - 1.05, y, top, deep); screen(m, f, mid + 1.05, s1, y, top, deep);
  m.use(M.glass); m.rect(f, mid - 1.05, y + 2.64, mid + 1.05, top, deep);
  downlight(m, at(f, mid, top, -1.5), 0.2);
  spill(m, f, mid, g + 3.6, 0.6, '#ffd6a0');
}

/** Projecting blade sign with stacked lettering, readable from along the river. */
function blade(c: C, f: HeroFrame, s: number, text: string, color: string) {
  const m = c.m, y0 = c.g + 3.0, y1 = c.g + 5.4, d0 = 0.5, d1 = 1.5;
  m.use(M.signBack); m.box(f, s - 0.1, y0, d0, s + 0.1, y1, d1, 63);
  if (c.lod === 0) { m.use(M.rail); for (const y of [y0 + 0.8, y0 + 1.2]) m.box(f, s - 0.03, y, -0.1, s + 0.03, y + 0.06, d0, 61); }
  for (const dir of [1, -1]) {
    const x = s + dir * 0.13, [p, q] = dir > 0 ? [d1 - 0.1, d0 + 0.1] : [d0 + 0.1, d1 - 0.1];
    m.signs.push({ text, color, glow: 0.8, weight: 700, vertical: true, quad: [at(f, x, y0 + 0.15, p), at(f, x, y0 + 0.15, q), at(f, x, y1 - 0.15, q), at(f, x, y1 - 0.15, p)] });
  }
}

export function ground(c: C) {
  const m = c.m, g = c.g;
  BAYS.forEach(([u0, u1, v], i) => {
    const f = F(u0, v, u1, v);
    unit(c, f, SHOPS[i], i);
    terrace(c, f, i, 3.0, TERR[i]);
    // close the step to the next bay; this return faces the approach from Coleman Bridge
    const nv = i < BAYS.length - 1 ? BAYS[i + 1][2] : v - 3;
    const r = F(u1, v, u1, nv - 3.2), step = v - nv;
    m.use(vary(M.band, 300 + i)); m.rect(r, 0, g + H.gTop, step, g + H.terr);
    m.use(vary(M.wall, 200 + i)); m.rect(r, 3.0, g + H.terr, r.len, g + slab(0) + B0);
    m.use(M.foot); m.rect(r, 2.6, g - 0.5, r.len, g + H.gTop);
    if (c.lod < 2) m.pane(r, 2.9, g + 0.6, r.len - 0.3, g + 3.0, 0.03, { room: i % 2 ? 'kopitiam' : 'restaurant', lit: 0.4, kelvin: 2900, reflect: 0.25, bars: [2, 1], frameColor: '#3a3633' });
    if (!c.lod) railing(m, r, 0, step, g + H.terr, -0.1);
    if (c.lod < 2 && i === 4) blade(c, f, f.len - 0.2, '珍寶', '#dca040');
  });
  // backing mass so no gaps show through
  m.use(M.shade);
  const inner: Vec2[] = [[9, 8.5], [9, 36], [22, 45], [37, 45], [40, 44], [60, 44], [60, 38], [110, 23], [110, 8.5]];
  m.prism(ring(c.lod === 2 ? inner.filter((_, i) => ![2, 4, 6].includes(i)) : inner), g - 0.5, g + slab(0) + B0, false);

  // Elgin corner
  const e1 = F(17.2, 55.4, 37, 55.4), e2 = F(4.5, 43.0, 17.2, 55.4);
  unit(c, e1, { fas: 0, kind: 'lobby', name: 'THE RIVERWALK', color: '#e0d6c0', font: 'serif' }, 20);
  unit(c, e2, { kind: 'shop', name: "LOLITA'S LASH & BEAUTY", color: '#dcc0c4', wall: '#a89896' }, 21);
  if (c.lod < 2) for (const q of [e1, e2]) { m.use(M.soffit); flat(m, q, 0, q.len, -0.5, 0.4, g + H.gTop + 0.01, true); }
  if (c.lod === 2) for (const q of [e1, e2]) m.pane(q, 0, g + H.gTop, q.len, g + slab(0) + B0, -2.6, { room: 'restaurant', lit: 0.35, kelvin: 2900, reflect: 0.3, tint: GLASS_P, frame: [0.1, 0.2], frameColor: WALL_FAR });
  // glazed return under the corner
  const e3 = F(36.6, 53.0, 39.0, 49.4), e4 = F(35, 52.8, 36.6, 53.0);
  for (const q of [e4, e3]) m.pane(q, 0, g, q.len, g + H.gTop + 0.1, 0, { room: 'lobby', tint: '#3a3632', lit: 0.4, kelvin: 3000, reflect: 0.4, see: 0.5, bars: [Math.max(1, Math.round(q.len / 1.4)), 1], frameColor: '#2e2a28' });
  if (c.lod < 2) { m.use(M.soffit); m.cap(ring([[36, 49], [36, 55.3], [37, 55.5], [39.2, 53.4], [39.6, 49.5]]), g + H.gTop + 0.02, true); }
  m.use(M.wall); if (c.lod < 2) cylAt(m, F(37.4, 53.6, 38.4, 53.6), 0, 0, 0.45, g - 0.5, g + H.gTop + 0.1, c.lod ? 6 : 10, 0.45, false);
  // stone pier with the roundel, turned toward the approach
  if (c.lod < 2) {
    const sp = F(40.2, 57.4, 41.6, 55.7);
    m.use(M.stone); m.box(sp, 0, g - 0.5, -0.8, sp.len, g + 2.6, 0, 30);
    m.use(tile('pier', { tint: '#cdbb9c' }, 0.3)); tq(m, sp, 0, g - 0.5, sp.len, g + 2.6, 0);
    m.use(M.granite); m.box(sp, -0.08, g + 2.6, -0.88, sp.len + 0.08, g + 2.75, 0.08, 63);
  }
  m.use(M.wall); m.prism(ring([[2, 41], [4.6, 43.2], [7, 41]]), g - 0.5, g + slab(0));

  colonnade(c, F(0.2, 5, 0.3, 37.5), { 0: { kind: 'shop', name: 'OLD AND RARE WINES', wall: '#6a4a3a' } }, 30);
  nwEntrance(c, F(122.9, NW_V, 122.9, 5));
  m.use(M.wall); m.rect(F(0.2, 2.5, 0.2, 5), 0, g - 0.5, 2.5, g + 4.2);
  const rf = F(117.9, 0, 2.5, 0);
  m.rect(rf, 0, g + 4.2, rf.len, g + 4.6);
  colonnade(c, rf, { 9: { kind: 'lobby', name: 'THE RIVERWALK RESIDENCES' } }, 50, 2.0);

  if (c.lod === 0) {
    // fixtures outside the arcade that spill onto the promenade
    for (const i of [0, 1, 3, 4, 6]) { const [a, b, vv] = BAYS[i]; spill(m, F(a, vv, b, vv), (b - a) / 2, g + 3.1, 0.8, '#ffc890', i === 1 || i === 4); }
    spill(m, e1, e1.len / 2, g + 3.1, 0.8, '#ffd6a0');
    spill(m, rf, rf.len * (9.5 / 13), g + 3.6, 0.6, '#ffd6a0');
    // planters on the terrace
    for (let i = 0; i < BAYS.length; i += 2) { const [a, b, vv] = BAYS[i]; m.place(bushMod(m, i % 3), F(a, vv, b, vv), 1.5, g + H.terr, -0.8, { scale: [0.8, 0.8, 0.8] }); }
  }
}
