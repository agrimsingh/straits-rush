// The tower's hooded windows: three-light rectangles, octagons and the square stair windows.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroPlaceOpts, HeroSurface, HeroWindow } from '../../api';
import type { Kit, P2 } from './kit';
import { FH, KIND } from './layout';
import type { Field, Kind } from './layout';
import { GLASS, halfHex, M, NIGHT, SPILL } from './look';
import { hash, octagon, out, revealRing } from './parts';
import { B0 } from './plan';
import type { Skin } from './skin';

const RECESS = 0.2;
const G0: HeroWindow = { room: 'hotel', lit: 0, tint: GLASS, reflect: 0.22, depth: 5, mullion: false, grade: { gain: 0.55, chroma: 0.1, steady: 0.4, recess: [0.25, 0.6] } };

/** Three lights split by filtered mullions. */
const G3: HeroWindow = { ...G0, bars: [3, 1], frameColor: '#2a2c2e', grade: { ...G0.grade, bar: 0.09 } };

/** Glass of one window: a stock pane when dark, a drawn room when lit. */
interface Pane { tile?: string; rev: HeroSurface; under: HeroSurface; tag: string }

const roomSurf = (tile: string, glow = 0.5, glowColor: Hex = '#ffc080'): HeroSurface => ({ mat: 'paint', tint: GLASS, sculpt: tile, glow, glowColor, wear: 0 });

/** Sloped metal canopy resting on the head of an opening at `t`, so the whole room stays in view from the road. */
function hood(q: Kit, L: HeroFrame, top: number, lip: number, t: number, under: HeroSurface, proj = 0.4) {
  const hi = t + 0.36, P = (x: number, y: number, d: number) => q.p(L, x, y, d);
  const C = P(lip, t, proj), D = P(-lip, t, proj);
  q.use(M.hood); q.quadT(D, C, P(top, hi, 0), P(-top, hi, 0), out(L, 1, 1));
  for (const e of [-1, 1]) q.polyT([P(e * top, hi, 0), P(e * lip, t, proj), P(e * top, t, 0)], [L.t[0] * e, 0, L.t[1] * e]);
  q.use(under); q.quadT(D, C, P(top, t, -RECESS), P(-top, t, -RECESS), out(L, 0, -1));
}

function glass(q: Kit, L: HeroFrame, p: Pane, s0: number, h0: number, s1: number, h1: number, w: HeroWindow) {
  if (!p.tile) { q.pane(L, s0, h0, s1, h1, -RECESS, w); return; }
  q.use(roomSurf(p.tile)); q.rect(L, s0, h0, s1, h1, -RECESS);
}

function boxWin(q: Kit, L: HeroFrame, kind: Kind, p: Pane) {
  const [w, h, s] = KIND[kind], a = -w / 2, b = w / 2, t = s + h;
  glass(q, L, p, a, s, b, t, kind === 'R' ? G3 : G0);
  q.use(p.rev);
  if (kind === 'S') { q.reveal(L, a, s, b, t, -RECESS, 0); return; }
  q.side(L, a, -RECESS, 0, s, t, 1); q.side(L, b, -RECESS, 0, s, t, -1); q.floor(L, a, -RECESS, b, 0, s);
  hood(q, L, w / 2 + 0.04, w / 2 + 0.04, t, p.under);
}

function octWin(q: Kit, L: HeroFrame, p: Pane) {
  const [w, , s] = KIND.O, r = w / 2;
  glass(q, L, p, -r, s, r, s + w, { ...G0, crop: [0.15, 0.1, 0.85, 0.9] });
  q.use(p.rev); revealRing(q, L, octagon(0, s + r, r), -RECESS, 0);
  hood(q, L, r * 0.5, r * 0.85, s + w - 0.08, p.under, 0.38);
}

/** Corner infill between an octagon and its square cell. */
function infill(sk: Skin, c: number, y: number, d: number) {
  const [w, , s0] = KIND.O, r = w / 2, s = y + s0, O = octagon(c, s + r, r);
  const K: P2[] = [[c + r, s], [c + r, s + w], [c - r, s + w], [c - r, s]];
  K.forEach((k, i) => sk.poly([O[1 + i * 2], k, O[(2 + i * 2) % 8]], d));
}

// Halfway between the amber-gold of the earlier lighting and the cream of the later one.
const OLD: Hex[] = ['#ffa42c', '#ffac32', '#ffb238', '#ffb83e', '#ffbe46', '#ffc24c', '#ffc856', '#ffd066'];
const CUR: Hex[] = ['#ffaa52', '#ffb25c', '#ffba64', '#ffc26c', '#ffc874', '#ffce7e', '#ffd48a'];
const TONES: Hex[] = OLD.map((c, i) => halfHex(c, CUR[Math.round((i / 7) * 6)]));
const spill = (m: HeroSurface, g: number): HeroSurface => ({ ...m, glow: g, glowColor: SPILL, wash: undefined });
const LIT: Omit<Pane, 'tile'>[] = [0.04, 0.07, 0.08].map((g, i) => ({ rev: spill(M.reveal, g), under: spill(M.hoodU, g * 1.1), tag: `${i}` }));
const DARK: Pane = { rev: M.reveal, under: M.hoodU, tag: 'd' }, DARK_END: Pane = { rev: M.revealEnd, under: M.hoodU, tag: 'e' };

interface Room { tile: string; glow: number; color: Hex; v: number }

/** Mean light of each family of tiles, so that both sets of interiors can carry the same level. */
const MEAN: Record<string, number> = { orm: 0.433, odm: 0.28, oba: 0.573, ostair: 0.419, rm: 0.413, dm: 0.353, ba: 0.468, bd: 0.4, stair: 0.566, stair2: 0.545, sq: 0.423 };

/** Light of one window, shared by every tier. Each window draws its interior from one set or the other. */
function light(kind: Kind, v: number, fl: number, i: number, sd: number, c: number): Room | null {
  const r = hash(fl, i, sd), g = hash(i, fl, sd + 7), old = hash(fl, i, sd + 13) < 0.5;
  if (!v) return kind === 'R' && g < 0.08 ? { tile: `gl${Math.floor(g * 50)}`, glow: 0.52, color: '#ffdcb0', v } : null;
  const t = (v - 1) / 8, l = NIGHT.room * (0.2 + 0.92 * t ** 1.3), n = (p: string, k: number, o = 0) => `${p}${o + Math.floor(g * k)}`;
  const R = (tile: string, fam: string, e0: number, e1: number, color: Hex): Room => ({ tile, glow: +((0.5 * (e0 + e1)) / MEAN[fam]).toFixed(2), color, v });
  if (kind === 'S') {
    const e0 = 0.85 * (0.6 + 0.6 * t) * MEAN.ostair, e1 = NIGHT.room * (c > 54 ? (0.95 + 0.05 * (v - 8)) * MEAN.stair : (0.72 + 0.08 * (v - 6)) * MEAN.stair2);
    const color = c < 54 ? halfHex('#ffd070', '#ffe0b4') : halfHex('#ffc050', '#ffd088');
    return old ? R(`ostair${fl % 2}`, 'ostair', e0, e1, color) : c > 54 ? R(`stair${fl % 2}`, 'stair', e0, e1, color) : R(`stair${2 + (fl % 2)}`, 'stair2', e0, e1, color);
  }
  const color = TONES[Math.min(7, Math.floor((v - 1) * 0.35 + r * 5.2))];
  if (kind === 'R') {
    const e0 = 0.85 * (v < 3 ? (0.7 + 0.2 * v) * MEAN.odm : (0.15 + 1.5 * t ** 1.7) * MEAN.orm), e1 = v < 4 ? l * 1.4 * MEAN.dm : l * MEAN.rm;
    if (old) return v < 3 ? R(n('orm', 3, 8), 'odm', e0, e1, color) : R(n('orm', 8), 'orm', e0, e1, color);
    return v < 4 ? R(n('dm', 6), 'dm', e0, e1, color) : R(n('rm', 16), 'rm', e0, e1, color);
  }
  const e0 = 0.85 * (0.2 + 1.2 * t ** 1.6) * MEAN.oba;
  if (kind === 'Q') return old ? R(n('oba', 4), 'oba', e0, l * MEAN.sq, color) : R(n('sq', 3), 'sq', e0, l * MEAN.sq, color);
  const e1 = v < 5 ? l * 1.25 * MEAN.bd : l * 1.05 * MEAN.ba;
  if (old) return R(n('oba', 4), 'oba', e0, e1, color);
  return v < 5 ? R(n('ba', 2, 6), 'bd', e0, e1, color) : R(n('ba', 6), 'ba', e0, e1, color);
}

function room(L: Room | null, fl: number, i: number, sd: number, end: boolean): { p: Pane; o?: HeroPlaceOpts } {
  const dark = end ? DARK_END : DARK;
  if (!L) {
    const r = hash(fl, i, sd), g = hash(i, fl, sd + 7);
    const blind = g > 0.86 ? 0.9 : g > 0.58 ? 0.3 : 0;
    return { p: dark, o: { win: { lit: 0, seed: 1 + Math.floor(r * 12), blind, reflect: 0.18 + Math.round(r * 3) / 24 } } };
  }
  const glow = +(L.glow * NIGHT.glow).toFixed(3), { tile, color } = L;
  return { p: { ...(L.v ? LIT[L.v < 5 ? 0 : L.v < 7 ? 1 : 2] : dark), tile }, o: { surf: (s) => (s.sculpt === tile ? { glow, glowColor: color } : undefined) } };
}

/** One field of windows on the face of `sk` at depth d, with the wall around them. */
export function field(k: Kit, sk: Skin, F: Field, d: number, rich: boolean, sd: number) {
  const f = sk.f, y0 = B0 + F.f0 * FH, y1 = B0 + F.f1 * FH, end = sk.m === M.endf || sk.m === M.stoneEnd;
  if (!k.near) { distant(k, sk, F, d, rich, sd); return; }
  // Wall: full-height piers between columns and spandrels within each column.
  let x = F.a;
  for (const [kind, c] of F.c) {
    const [w, h, s] = KIND[kind];
    sk.rect(x, y0, c - w / 2, y1, d);
    let y = y0;
    for (let fl = F.f0; fl < F.f1; fl++) {
      const b = B0 + fl * FH + s; sk.rect(c - w / 2, y, c + w / 2, b, d); y = b + h;
      if (kind === 'O') infill(sk, c, B0 + fl * FH, d);
    }
    sk.rect(c - w / 2, y, c + w / 2, y1, d);
    x = c + w / 2;
  }
  sk.rect(x, y0, F.b, y1, d);
  F.c.forEach(([kind, c], i) => {
    for (let fl = F.f0; fl < F.f1; fl++) {
      const v = +F.o[fl - F.f0][i], { p, o } = room(light(kind, v, fl, i, sd, c), fl, i, sd, end);
      k.inst(`${kind}${p.tile ?? ''}${p.tag}`, f, c, B0 + fl * FH, d, (q, L) => {
        if (kind === 'O') octWin(q, L, p); else boxWin(q, L, kind, p);
      }, o);
    }
  });
}

const PANE: HeroSurface = { mat: 'paint', tint: '#2c3032', rough: 0.4, wear: 0, detail: 0 };
const GLOWS: HeroSurface[] = [0.17, 0.31, 0.5, 0.68].map((glow, i): HeroSurface => ({ mat: 'emissive', tint: '#3a3c3c', glow, glowColor: TONES[i * 2 + 1] }));

/**
 * Distant tiers. A baked elevation already holds the dark openings, so only lit rooms are laid over it.
 * Elsewhere flat openings sit over the same lit wall. Faces seldom seen merge and thin them.
 */
function distant(k: Kit, sk: Skin, F: Field, d: number, rich: boolean, sd: number) {
  const f = sk.f;
  sk.rect(F.a, B0 + F.f0 * FH, F.b, B0 + F.f1 * FH, d);
  const mid = k.lod === 1, z = d + (mid ? 0.1 : 0.15), gap = rich ? 0.6 : 3;
  for (let fl = F.f0; fl < F.f1; fl++) {
    const y = B0 + fl * FH, row = F.o[fl - F.f0];
    let run: [number, number, number, number] | null = null, lit: [number, number, number, number, number] | null = null;
    const close = () => { if (run) { k.use(PANE); k.rect(f, run[0], run[1], run[2], run[3], z); run = null; } };
    const done = () => { if (lit) { k.use(GLOWS[lit[4]]); k.rect(f, lit[0], lit[1], lit[2], lit[3], z); lit = null; } };
    F.c.forEach(([kind, c], i) => {
      const v = +row[i], [w, h, s] = KIND[kind];
      if (mid && rich) {
        if (!v) { if (!sk.baked) { k.use(PANE); k.rect(f, c - w / 2, y + s, c + w / 2, y + s + h, z); } return; }
        const L = light(kind, v, fl, i, sd, c)!;
        k.use(roomSurf(L.tile, L.glow, L.color));
        if (kind === 'O') {
          const r = w / 2, O = octagon(c, y + s + r, r);
          k.m.raw(O.map(([a, b]) => k.p(f, a, b, z)), O.map(() => out(f)), O.map(([a, b]): P2 => [(a - c + r) / w, (b - y - s) / w]), [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
        } else k.rect(f, c - w / 2, y + s, c + w / 2, y + s + h, z);
        return;
      }
      const inset = kind === 'O' ? w * 0.07 : 0;
      const a = c - w / 2 + inset, b = c + w / 2 - inset, lo = y + s + inset, hi = y + s + h - (kind === 'S' ? 0 : 0.2);
      if (v) {
        close();
        if (lit && !rich && a - lit[2] < 2.5) lit[2] = b - w * 0.06;
        else { done(); if (mid || rich || fl % 2 === 0) lit = [a + w * 0.04, lo + 0.05, b - w * 0.04, hi - 0.1, Math.min(3, Math.floor(((v - 1) / 8) * 4))]; }
      } else {
        done();
        if (run && a - run[2] < gap) run[2] = b;
        else { close(); if (mid || rich || hash(fl, i, sd) < 0.15) run = [a, lo, b, hi]; }
      }
    });
    close(); done();
  }
}
