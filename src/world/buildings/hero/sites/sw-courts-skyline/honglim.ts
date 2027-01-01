// Hong Lim Complex, blocks 532 and 533 Upper Cross Street (HDB, 1978): two slab blocks over a shared podium.
// s runs east along the south face of each block; d points south.
import type { Hex, Vec2 } from '../../../core/types';
import { defineHero } from '../../api';
import type { HeroFrame, HeroWindow } from '../../api';
import type { PhotoGlaze, PhotoGlazeStyle } from '../../photoglaze-api';
import { ART, FIN, Kit, LEDGE, S, hash, plan, q2 } from './kit';
import { HL as R } from './regions';
import { TUNE } from './tune';

const PODIUM = 16, F0 = 19, FH = 2.7, NF = 15, ROOF = F0 + NF * FH, PAR = 1.1, CROWN = 3;

const corr: PhotoGlazeStyle = {
  interior: R.corrlit, interiorSize: [30, 1.5], interiorDepth: 0.3, roomMix: 0,
  f0: [0.01, 0.01, 0.01], hue: 0, pane: 3.6, warp: 0, see: 0.3, glow: TUNE.corrGlow, probe: 0, envMix: 1, env: R.corrlit, envGain: 0.15,
};
const home: PhotoGlazeStyle = {
  interior: R.home, interiorSize: [36, 1.5], interiorDepth: 0.4, roomMix: 0.15,
  f0: [0.04, 0.045, 0.05], hue: 0.3, probe: 0, env: R.home, envMix: 1, envGain: 0.4, pane: 1.6, warp: 0.002, vary: 0.1, see: 0.4, glow: TUNE.homeGlow,
  mullion: 0.02, mullionColor: [0.2, 0.2, 0.2], blind: [0.36, 0.35, 0.33],
};
const GLAZE: PhotoGlaze = { weather: 0.2, styles: { corr, home } };

const NIGHT: Hex = '#e2e6ec', COOL: Hex = '#dce6f6';
const fg = TUNE.wallGlow;
const M = {
  art: ART({ rough: 0.85, glow: fg, glowColor: NIGHT }),
  crown: ART({ rough: 0.85 }),
  white: S('plaster', '#dad8d0', { rough: 0.85, glow: fg, glowColor: NIGHT }),
  cream: S('plaster', '#d6d0c2', { rough: 0.85, glow: fg, glowColor: NIGHT }),
  olive: S('plaster', '#b2b09c', { rough: 0.85, glow: fg, glowColor: NIGHT }),
  red: S('plaster', '#9a5c4e', { rough: 0.85 }),
  soffit: S('plaster', '#c8c8c4', { rough: 0.9, glow: fg, glowColor: NIGHT }),
  soffitLit: S('plaster', '#cfd2d4', { rough: 0.9, glow: TUNE.corrGlow * 0.1, glowColor: COOL }),
  revealLit: S('plaster', '#b8bab8', { rough: 0.9, glow: TUNE.corrGlow * 0.07, glowColor: COOL }),
  lamp: S('emissive', '#e8eeff', { glow: 0.8, glowColor: COOL }),
  roof: S('roof', '#8a8a86', { rough: 0.9, wear: 0.4 }),
  ac: S('paint', '#c4c4be', { rough: 0.6 }),
  tank: S('concrete', '#b8b6ae', { rough: 0.9 }),
};

type Bay = 'c' | 'w' | 'o'; // lit corridor, flat windows, unlit balcony
interface Block { a: Vec2; b: Vec2; D: number; piers: number[]; runs: string[]; seed: number }
const BLOCKS: Block[] = [
  { a: [-808.3, -140.3], b: [-763, -112.5], D: 11, piers: [13.2, 40.5], runs: ['wcc', 'ccwwcc', 'ccw'], seed: 1 },
  { a: [-881.4, -184.1], b: [-825.3, -150.2], D: 13.4, piers: [13.8, 51.5], runs: ['wwcc', 'ccowwwwocc', 'ccww'], seed: 2 },
];
const PW = 3.6;
const TEMPS = [4500, 5000, 5600, 6000, 4200, 6200];

const corrWin = (seed: number, lit: number): HeroWindow => ({ room: 'home', tint: '#6a6c6c', reflect: 0, depth: 2, photo: 'corr', lit, kelvin: 6500, seed });
const homeWin = (seed: number, lit: number, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'home', tint: '#4a5258', reflect: 0.3, depth: 4, photo: 'home', lit, kelvin: TEMPS[Math.floor(hash(seed, 3) * TEMPS.length)], seed,
  blind: hash(seed, 8) < 0.25 ? q2(0.15 + 0.2 * hash(seed, 9)) : 0, ...o,
});
const homeLit = (a: number, b: number, c: number) => (hash(a, b, c) < TUNE.homeShare ? q2(0.5 + 0.5 * hash(c, a, b)) : 0);

function parapet(k: Kit, f: HeroFrame, s0: number, s1: number, y: number, d: number, r: string, dep: number) {
  if (k.far) { k.use(r === 'par3' ? M.red : M.olive); k.rect(f, s0, y, s1, y + PAR, d); return; }
  k.use(M.art); k.art(r, f, s0, y, s1, y + PAR, d);
  if (k.near && dep > 0) { k.use(M.white); k.floor(f, s0, d - dep, s1, d, y + PAR); }
}

/** One vertical run of bays on the south face. Neighbouring corridor bays share one open gallery. */
function run(k: Kit, f: HeroFrame, s0: number, s1: number, bays: string, id: number) {
  const n = bays.length, w = (s1 - s0) / n;
  for (let b = 0; b < n;) {
    const t = bays[b] as Bay;
    let c = b + 1;
    if (t === 'c') while (c < n && bays[c] === 'c') c++;
    const a = s0 + b * w, e = s0 + c * w, key = id * 20 + b, span = e - a;
    b = c;
    const dep = t === 'c' ? 1.3 : t === 'o' ? 1.0 : 0.12;
    if (k.far) {
      if (t === 'c') k.pane(f, a, F0, e, ROOF, -0.2, { room: 'home', tint: '#6a6c6c', reflect: 0.1, lit: 1, litShare: 1, kelvin: 6500, cell: [w, FH], frame: [0.05, 0.4], frameColor: '#b8b4a4', seed: key });
      else k.pane(f, a, F0, e, ROOF, -0.1, { room: 'home', tint: '#4a5258', reflect: 0.3, lit: 0.8, litShare: TUNE.homeShare, kelvin: 5000, cell: [w, FH], frame: [0.15, 0.42], frameColor: '#b8b4a4', seed: key });
      continue;
    }
    k.use(M.white);
    k.side(f, a, -dep, 0, F0, ROOF, 1); k.side(f, e, -dep, 0, F0, ROOF, -1);
    if (t === 'c') {
      for (let i = 0; i < NF; i++) {
        const y = F0 + i * FH, seed = key * 100 + i;
        k.use(M.art);
        for (let x = a; x < e - 0.1; x += w) k.art(hash(seed, x) < 0.5 ? 'par0' : 'par1', f, x, y, x + w, y + PAR, 0);
        k.pane(f, a, y + PAR, e, y + FH, -dep, corrWin(seed, q2(0.85 + 0.15 * hash(seed, 2))));
        k.use(M.soffitLit); k.floor(f, a, -dep, e, 0, y + FH - 0.01, true);
        k.use(M.revealLit); k.side(f, a + 0.03, -dep, -0.3, y + PAR, y + FH, 1); k.side(f, e - 0.03, -dep, -0.3, y + PAR, y + FH, -1);
        if (k.near) { k.use(M.white); k.floor(f, a, -0.2, e, 0, y + PAR); }
        {
          k.use(M.lamp);
          for (let x = a; x < e - 0.1; x += w) k.rect(f, x + w * 0.3, y + FH - 0.3, x + w * 0.7, y + FH - 0.12, -0.5);
        }
      }
      continue;
    }
    if (!k.near) {
      const win: HeroWindow = t === 'o' ? { ...corrWin(key, 0.6), cell: [w, FH], litShare: 0.4, kelvin: 5200, frame: [0, 0.4], frameColor: '#b8b4a4' }
        : { ...homeWin(key, 0.85, { blind: 0.15 }), cell: [w, FH], litShare: TUNE.homeShare, frame: [0.1, 0.42], frameColor: '#c8c6bc' };
      k.pane(f, a, F0, e, ROOF, -dep, win);
      k.use(M.art);
      for (let i = 0; i < NF; i++) { const y = F0 + i * FH; k.art(hash(key, i) < 0.5 ? 'par0' : 'par1', f, a, y, e, y + PAR, 0); }
      continue;
    }
    for (let i = 0; i < NF; i++) {
      const y = F0 + i * FH, seed = key * 100 + i, l = homeLit(key, i, 7);
      parapet(k, f, a, e, y, 0, hash(seed, 1) < 0.5 ? 'par0' : 'par1', t === 'o' ? dep : 0);
      if (t === 'o') {
        k.pane(f, a, y + PAR, e, y + FH, -dep, { ...corrWin(seed, l * 0.7), kelvin: 5200 });
        k.use(l ? M.soffitLit : M.soffit); k.floor(f, a, -dep, e, 0, y + FH - 0.01, true);
        continue;
      }
      k.pane(f, a, y, e, y + FH, -dep, homeWin(seed, l, { frame: [0.1, 0.42], frameColor: '#c8c6bc' }));
      if (hash(seed, 5) < 0.08) {
        const x = a + 0.5 + (span - 1.8) * hash(seed, 6);
        k.use(M.art); k.art('ac', f, x, y + 0.35, x + 0.8, y + 0.95, 0.25);
        k.use(M.ac); k.box(f, x, y + 0.35, 0, x + 0.8, y + 0.95, 0.25, 60);
      }
    }
  }
  // slim white piers between bays
  if (!k.far) {
    k.use(M.white);
    for (let b = 1; b < n; b++) {
      if (bays[b] === 'c' && bays[b - 1] === 'c') continue;
      k.rect(f, s0 + b * w - 0.15, F0, s0 + b * w + 0.15, ROOF, 0.06);
    }
  }
}

/** North face: continuous bands, the top three in red. */
function north(k: Kit, f: HeroFrame, id: number) {
  const len = f.len;
  const win = (seed: number, o: Partial<HeroWindow> = {}): HeroWindow => ({ ...homeWin(seed, 0.85, { blind: 0.2 }), cell: [3.4, FH], litShare: TUNE.homeShare, frame: [0.1, 0.46], frameColor: '#c4c0ae', ...o });
  if (k.far) {
    k.pane(f, 0, F0, len, ROOF - 3 * FH, 0, { room: 'home', tint: '#4a5258', lit: 0.8, litShare: TUNE.homeShare, kelvin: 5000, cell: [3.4, FH], frame: [0.1, 0.46], frameColor: '#b4b0a0', seed: id });
    k.pane(f, 0, ROOF - 3 * FH, len, ROOF, 0, { room: 'home', tint: '#4a5258', lit: 0.8, litShare: TUNE.homeShare, kelvin: 5000, cell: [3.4, FH], frame: [0.1, 0.46], frameColor: '#a85a48', seed: id + 1 });
    return;
  }
  const dep = k.near ? 0.9 : 0.4;
  k.pane(f, 0, F0, len, ROOF, -dep, win(id));
  const n = Math.round(len / 3.4), w = len / n;
  for (let i = 0; i < NF; i++) {
    const y = F0 + i * FH, r = i >= NF - 3 ? 'par3' : i % 2 ? 'par0' : 'par1';
    if (k.near) {
      for (let b = 0; b < n; b++) { k.use(M.art); k.art(r, f, b * w, y, (b + 1) * w, y + PAR, 0); }
      k.use(M.soffit); k.floor(f, 0, -dep, len, 0, y + FH, true);
    } else { k.use(i >= NF - 3 ? M.red : M.olive); k.rect(f, 0, y, len, y + PAR, 0); }
  }
  k.use(M.white); k.side(f, 0, -dep, 0, F0, ROOF, 1); k.side(f, len, -dep, 0, F0, ROOF, -1);
}

function block(k: Kit, B: Block) {
  const G = plan(B.a, B.b), L = G.F.len, D = B.D, F = G.F;
  const [fr, east, bk, west] = G.faces(0, -D, L, 0);
  // plinth inside the podium
  k.use(M.white); k.box(F, 0.3, 11, -D + 0.3, L - 0.3, PODIUM - 0.1, -0.3, 31);

  // open deck over the podium
  const core = 3.2;
  if (k.far) k.pane(fr, 0, PODIUM, L, F0, -0.5, { room: 'home', tint: '#6a6c6c', lit: 0.8, kelvin: 6500, seed: B.seed });
  else {
    k.pane(fr, 0.5, PODIUM, L - 0.5, F0, -core, { ...corrWin(B.seed * 7, 0.8), cell: [4, F0 - PODIUM], litShare: 0.85 });
    k.use(M.soffitLit); k.floor(F, 0, -core, L, 0, F0, true);
    k.use(M.white); k.box(F, 0, PODIUM, -0.4, L, PODIUM + 1.1, 0, k.near ? LEDGE : 1);
    for (let s = 0.4; s < L; s += (L - 0.8) / Math.round(L / 6.5)) k.box(F, s - 0.4, PODIUM, -0.9, s + 0.4, F0, -0.1, k.near ? 15 : FIN);
  }
  k.use(M.white); k.box(F, 0, PODIUM, -D, L, F0, k.far ? -0.5 : -core, 14);

  // south face
  const edges = [0, ...B.piers.flatMap((p) => [p - PW / 2, p + PW / 2]), L];
  B.runs.forEach((r, i) => run(k, fr, edges[i * 2], edges[i * 2 + 1], r, B.seed * 10 + i));
  // lift piers stand proud of the facade and rise past the crown
  for (const p of B.piers) {
    const a = p - PW / 2, e = p + PW / 2, top = ROOF + CROWN + 1.2;
    k.use(M.cream); k.box(F, a, 11, -3, e, top, 1.0, k.far ? 29 : 28);
    if (k.far) continue;
    k.use(M.art); k.tile('pier', fr, a, 11, e, top, 1.0, PW, FH * 4);
  }
  north(k, bk, B.seed * 100);

  // end walls
  for (const f of [east, west]) {
    if (k.far) { k.use(M.white); k.rect(f, 0, F0, f.len, ROOF); continue; }
    k.use(M.art);
    for (let i = 0, j = 0; i < NF; i += 4, j++) {
      const n = Math.min(4, NF - i);
      k.art(j % 2 ? 'end1' : 'end0', f, 0, F0 + i * FH, f.len, F0 + (i + n) * FH, 0, 0, 0, 1, n / 4);
    }
  }
  // crown
  for (const f of [fr, bk]) {
    if (k.far) { k.use(M.red); k.rect(f, 0, ROOF, f.len, ROOF + CROWN, 0.1); continue; }
    k.use(M.crown); k.tile('crown', f, 0, ROOF, f.len, ROOF + CROWN, 0.15, 8);
    k.use(M.red); k.box(f, 0, ROOF, -1, f.len, ROOF + CROWN, 0.15, k.near ? 48 : 16);
  }
  for (const f of [east, west]) {
    if (k.far) { k.use(M.white); k.rect(f, 0, ROOF, f.len, ROOF + CROWN); }
    else { k.use(M.art); k.art('end0', f, 0, ROOF, f.len, ROOF + CROWN, 0, 0, 0, 1, 0.25); }
  }
  k.use(M.roof); k.cap(G.ring(0, -D + 1, L, -1), ROOF + CROWN - 0.8);
  if (!k.far) {
    k.use(M.white); k.box(F, 0, ROOF + CROWN - 0.8, -D, L, ROOF + CROWN, -D + 1, 16);
    k.use(M.tank);
    for (const p of B.piers) k.box(F, p - 2.5, ROOF + 2, -D + 2, p + 2.5, ROOF + CROWN + 2.5, -3, 31);
  }
}

export const HONGLIM_HERO = defineHero({
  id: 'sw-courts-skyline-honglim',
  replaces: ['w326926571', 'w326926572'],
  atlas: { albedo: `${TUNE.data}/honglim.png`, regions: R, fallback: '#c8c4b8', maxSize: 1024 },
  photoGlaze: GLAZE,
  relief: false,
  shadowInset: 1.6,
  build(c) { const k = new Kit(c, R); for (const B of BLOCKS) block(k, B); },
});
