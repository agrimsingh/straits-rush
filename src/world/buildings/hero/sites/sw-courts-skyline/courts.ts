// State Courts Towers, 1 Havelock Square (Serie + Multiply with CPG, 2019).
// s runs north-east along the south-east face of the Office Tower; d points south-east.
import type { Hex } from '../../../core/types';
import { defineHero } from '../../api';
import type { HeroFrame, HeroWindow } from '../../api';
import type { PhotoGlaze, PhotoGlazeStyle } from '../../photoglaze-api';
import { ART, BOX, FIN, Kit, LEDGE, S, hash, plan, q2 } from './kit';
import { COURTS as R } from './regions';
import { TUNE } from './tune';

const G = plan([-1058.7, -305.6], [-1001.5, -374]);
const L = G.F.len, D = 13, TOP = 178;
const F0 = 10, FH = 4.5, NF = 34, ROOF = F0 + NF * FH; // 163
const PLANT = [11, 12];

const sky: PhotoGlazeStyle = { env: R.env, envRange: [-20, 70], envMix: 0.6, envGain: TUNE.envGain, probe: 0.5, probeGain: 1.3 };
const office: PhotoGlazeStyle = {
  ...sky, interior: R.office, interiorSize: [44, 3.6], interiorDepth: 1.4, roomMix: 0.2,
  f0: TUNE.f0, hue: 0.55, pane: 1.6, warp: 0.005, vary: 0.12, see: 0.25, glow: TUNE.glow, scatter: 0.12,
  mullion: 0.04, mullionColor: [0.2, 0.23, 0.26], blind: [0.4, 0.43, 0.46],
};
const GLAZE: PhotoGlaze = {
  weather: 0.3,
  styles: {
    office,
    spandrel: { ...sky, f0: [TUNE.f0[0] * 0.7, TUNE.f0[1] * 0.7, TUNE.f0[2] * 0.7], hue: 0.55, pane: 1.6, warp: 0.003, vary: 0.06, see: 0.1, mullion: 0.04, mullionColor: [0.2, 0.23, 0.26] },
    hall: { ...sky, envMix: 0.4, interior: R.hall, interiorSize: [40, 6], interiorDepth: 2, roomMix: 0.2, f0: [0.1, 0.13, 0.15], hue: 0.4, pane: 1.8, warp: 0.004, vary: 0.1, see: 0.5, glow: TUNE.glow * 0.9, mullion: 0.05, mullionColor: [0.12, 0.13, 0.14] },
    bridge: { ...office, f0: [0.16, 0.24, 0.28], pane: 2.2, see: 0.4, scatter: 0, glow: TUNE.glow * 1.3, mullion: 0.08, mullionColor: [0.3, 0.32, 0.34] },
  },
};

const WHITE: Hex = '#d4d6d4';
const NIGHT: Hex = '#e4e8ee';
const M = {
  grid: S('paint', WHITE, { rough: 0.55, detail: 0.3, glow: TUNE.frameGlow, glowColor: NIGHT }),
  gridSide: S('paint', '#cfd1cf', { rough: 0.6, detail: 0.3, glow: TUNE.frameGlow * 0.8, glowColor: NIGHT }),
  white: S('concrete', '#d8d8d3', { rough: 0.7, detail: 0.5, glow: TUNE.frameGlow, glowColor: NIGHT }),
  soffit: S('paint', '#c8c6c0', { rough: 0.8, glow: 0.06, glowColor: '#f4e8da' }),
  deck: S('concrete', '#a8a69f', { rough: 0.85 }),
  grey: ART({ rough: 0.6, glow: TUNE.frameGlow * 0.8, glowColor: NIGHT }),
  greyFlat: S('panel', '#7c848c', { rough: 0.6 }),
  terra: ART({ rough: 0.8, glow: 0.06, glowColor: '#f6e6d6' }),
  terraSide: S('paint', '#b8684f', { rough: 0.8, glow: 0.05, glowColor: '#f6e6d6' }),
  louvre: S('louvre', '#5c636a', { rough: 0.6 }),
  dark: S('paint', '#3c4046', { rough: 0.8 }),
  core: S('concrete', '#b4b6b4', { rough: 0.7, detail: 0.5 }),
  roof: S('roof', '#8c8c88', { rough: 0.9, wear: 0.4 }),
  leaf: S('foliage', '#4a6634', { scale: 0.5 }),
  rail: S('aluminium', '#9aa4a8', { rough: 0.4, metal: 0.3 }),
  steel: S('aluminium', '#8e969c', { rough: 0.45, metal: 0.3 }),
};

/** Positions of the vertical members across a face, tightening toward both ends. */
function bays(len: number, half: number[]): number[] {
  const w = [...half, ...half.slice().reverse()], k = len / w.reduce((a, b) => a + b, 0), out = [0];
  for (const v of w) out.push(out[out.length - 1] + v * k);
  return out;
}
const FRONT = bays(L, [1.2, 1.2, 1.3, 1.4, 1.5, 1.7, 1.9, 2.1, 2.4, 2.7, 3.0, 3.3, 3.5, 3.7, 3.8, 3.9, 3.9]);
const END = bays(D, [1.1, 1.3, 1.8, 2.3]);
/** Heights of the horizontal members, measured down from the roof. */
const ROWS = (() => {
  const gaps = [12, 9, 6.8, 4.8, 3.5, 3.5, 2.6, 2.4, 2.4, 2.6, 3.5, 3.5, 2.6, 2.4, 2.4, 2.6, 4.8, 4.8, 7, 7, 4.8, 3.6, 3.6, 2.4, 2.5, 2.5, 2.4, 3.6, 3.6, 5, 4.8, 5, 4.8, 7, 6, 4.5, 4.5];
  const out = [TOP - 0.3]; let h = TOP - 0.3;
  for (const g of gaps) { h -= g; if (h > F0) out.push(h); }
  return out;
})();

const TEMPS = [4600, 5000, 5400, 5800, 6000];
/** Occupancy of one group on a floor: tenants take runs of a floor, and a fair share of floors stay lit. */
function lit(face: number, i: number, q: number) {
  const fl = hash(face, Math.floor(i / 2), 3) * 0.6 + hash(face, i, 4) * 0.4;
  const run = hash(face, i, 10 + Math.floor((q + (i % 2)) / 2));
  const v = fl * 0.55 + run * 0.45;
  return v < TUNE.share ? q2(0.6 + 0.3 * hash(face, i, q + 50)) : 0;
}
const glass = (face: number, i: number, q: number, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'office-open', tint: '#5a7890', reflect: 0.75, depth: 6, photo: 'office', lit: lit(face, i, q),
  kelvin: TEMPS[Math.floor(hash(face, Math.floor(i / 3), 7) * TEMPS.length)], seed: face * 2000 + i * 20 + q, ...o,
});
const SPAND: HeroWindow = { room: 'dark', tint: '#4e6478', lit: 0, reflect: 0.7, depth: 0.5, photo: 'spandrel' };

/** Glazed floors between s0 and s1. */
function floors(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, face: number, grp = 9) {
  const n = Math.max(1, Math.round((s1 - s0) / grp)), w = (s1 - s0) / n;
  if (k.far) {
    k.pane(f, s0, F0, s1, ROOF, d, { room: 'office-open', tint: '#5a7890', reflect: 0.75, lit: 0.7, litShare: TUNE.share, kelvin: 5000, cell: [6, FH], seed: face });
    return;
  }
  for (let i = 0; i < NF; i++) {
    const y = F0 + i * FH;
    if (PLANT.includes(i)) { k.use(M.louvre); k.rect(f, s0, y, s1, y + FH, d); continue; }
    const sp = k.near ? 0.9 : 0;
    if (sp) k.pane(f, s0, y, s1, y + sp, d, { ...SPAND, seed: 9000 + i });
    for (let q = 0; q < n; q++) k.pane(f, s0 + q * w, y + sp, s0 + (q + 1) * w, y + FH, d, glass(face, i, q, k.near ? {} : { frame: [0, 0.18], frameColor: '#4a5a6a' }));
  }
}

function clad(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number) {
  if (k.far) { k.use(M.greyFlat); k.rect(f, s0, h0, s1, h1, d); return; }
  k.use(M.grey); k.tile('grey', f, s0, h0, s1, h1, d, 9, 18, s0);
}

/** The pale exoskeleton standing off the facade. */
function grid(k: Kit, f: HeroFrame, B: number[], dep: number, cheap = false) {
  const t = k.near ? 0.4 : k.far ? 0.9 : 0.5, len = f.len;
  k.use(M.grid);
  B.forEach((s, i) => {
    if (k.far && i % 2 && i !== B.length - 1) return;
    const a = Math.max(0, s - t / 2), b = Math.min(len, s + t / 2);
    if (k.far || cheap) k.rect(f, a, F0, b, TOP, 0);
    else k.box(f, a, F0, -dep, b, TOP, 0, FIN);
  });
  ROWS.forEach((h, i) => {
    if (k.far && i % 2) return;
    if (k.far || cheap) k.rect(f, 0, h - t / 2, len, h + t / 2, 0.03);
    else k.box(f, 0, h - t * 0.45, -dep, len, h + t * 0.45, -0.04, LEDGE);
  });
}

function officeTower(k: Kit) {
  const [fr, ne, bk, sw] = G.faces(0, -D, L, 0);
  const dep = k.far ? 0.3 : 0.9, d = -dep;
  const g0 = FRONT[9], g1 = FRONT[FRONT.length - 10];
  // south-east face toward the route
  floors(k, fr, g0, g1, d, 1, k.near ? 7 : 11);
  clad(k, fr, 0.3, g0, F0, ROOF, d); clad(k, fr, g1, L - 0.3, F0, ROOF, d);
  // a glazed slot in each clad end
  for (const [a, b, q] of [[FRONT[5], FRONT[6], 0], [FRONT[FRONT.length - 7], FRONT[FRONT.length - 6], 1]]) {
    if (k.far) continue;
    for (let i = 0; i < NF; i++) if (!PLANT.includes(i)) k.pane(fr, a, F0 + i * FH + 0.6, b, F0 + (i + 1) * FH, d + 0.05, glass(5 + q, i, 0, { lit: q === 0 ? (hash(i, 77) < 0.45 ? 0.6 : 0) : lit(6, i, 0) }));
  }
  k.use(M.louvre); k.rect(fr, g0, ROOF, g1, TOP - 0.5, d);
  clad(k, fr, 0.3, g0, ROOF, TOP - 0.5, d); clad(k, fr, g1, L - 0.3, ROOF, TOP - 0.5, d);
  grid(k, fr, FRONT, dep);

  // short ends: mostly clad, one glazed slot
  [ne, sw].forEach((f, j) => {
    const a = END[5], b = END[6];
    clad(k, f, 0, a, F0, TOP - 0.5, d); clad(k, f, b, f.len, F0, TOP - 0.5, d);
    floors(k, f, a, b, d, 2 + j);
    k.use(M.louvre); k.rect(f, a, ROOF, b, TOP - 0.5, d);
    grid(k, f, END, dep);
  });
  // face toward the gap
  if (k.far) floors(k, bk, 0, L, d, 4);
  else k.pane(bk, 0, F0, L, ROOF, d, { room: 'office-open', tint: '#5a7890', reflect: 0.7, photo: 'office', lit: 0.7, litShare: TUNE.share, kelvin: 5000, cell: [8, FH], seed: 4, frame: [0.1, 0.2], frameColor: WHITE });
  k.use(M.louvre); k.rect(bk, 0, ROOF, L, TOP - 0.5, d);

  // base and roof
  for (const f of [fr, ne, bk, sw]) { k.use(M.greyFlat); k.rect(f, 0, -1, f.len, F0, d); }
  k.use(M.roof); k.cap(G.ring(0.5, -D + 0.5, L - 0.5, -0.5), TOP - 1.5);
  k.use(M.grid);
  for (const f of [fr, ne, bk, sw]) k.box(f, 0, TOP - 0.6, -dep - 0.3, f.len, TOP, 0, k.far ? 17 : 51);
  // close the corners behind the grid
  k.use(M.greyFlat);
  if (!k.far) for (const [s, q] of [[dep, -dep], [L - dep, -dep], [dep, -D + dep], [L - dep, -D + dep]]) k.box(G.F, s - 0.2, F0, q - 0.2, s + 0.2, TOP - 1, q + 0.2, 15);
}

// ---- Court Tower
const C0 = -12.5, C1 = 80.7, CB = -58.2, CF = -29;
const TRAYS = (() => {
  const hs = [12.5, 9.5, 18.5, 16, 9, 17, 18.5, 16.5, 8.5, 18, 14, 10], out: [number, number][] = [];
  let h = TOP;
  for (const v of hs) { out.push([h - v, h]); h -= v; }
  return out;
})();
const CBASE = TRAYS[TRAYS.length - 1][0];

function cols(len: number, n: number): number[] {
  // members crowd toward the corners
  const w: number[] = [];
  for (let i = 0; i < n; i++) { const e = Math.min(i, n - 1 - i); w.push(e === 0 ? 0.45 : e === 1 ? 0.6 : e === 2 ? 0.8 : 1 + 0.25 * Math.sin((i / n) * Math.PI)); }
  const k = len / w.reduce((a, b) => a + b, 0), out = [0];
  for (const v of w) out.push(out[out.length - 1] + v * k);
  return out;
}

function courtFace(k: Kit, f: HeroFrame, n: number, face: number, boxes: number, rec: number) {
  const len = f.len, B = cols(len, n), cw = k.far ? 1.2 : 0.75, r = k.far ? -1 : -rec;
  // back wall of glazing
  TRAYS.forEach(([h0, h1], t) => {
    const H = h1 - h0, garden = H < 10.5, top = t === 0;
    const bh = garden ? H * 0.55 : top ? H * 0.68 : H * 0.84;
    const seg = (len - 2) / boxes;
    for (let b = 0; b < boxes; b++) {
      const a = 1 + b * seg, gap = boxes > 1 ? (b === boxes - 1 ? 0 : 3.5 + 2 * hash(face, t, b)) : 0;
      const inset = boxes > 1 ? 1.2 + 1.5 * hash(t, b, face) : 0;
      let s0 = a + (b === 0 ? inset : 0), s1 = a + seg - gap - (b === boxes - 1 ? inset : 0);
      if (boxes === 1 && !k.far) { if (face === 2) s1 = len - rec + 2.6; else s0 = rec - 2.6; }
      const dd = r + (k.far ? 0.4 : boxes > 1 ? 2.6 + hash(b, t, 3) * 1.2 : rec - 1.8);
      if (garden && boxes > 1 && hash(face, t, b) < 0.5) continue;
      const y0 = h0 + 0.8;
      if (k.far) { k.use(M.terraSide); k.rect(f, s0, y0, s1, y0 + bh, dd); continue; }
      k.use(M.terra); k.tile(hash(face, t, b + 9) < 0.5 ? 'terra0' : 'terra1', f, s0, y0, s1, y0 + bh, dd, 10, 15, b * 3 + t);
      k.use(M.terraSide); k.box(f, s0, y0, r, s1, y0 + bh, dd, 28);
    }
    const on = hash(face, t, 21) < TUNE.share + 0.25;
    const w: HeroWindow = { room: 'office-open', tint: '#4a5a64', reflect: 0.5, depth: 8, lit: on ? 0.8 : 0.25, kelvin: 4000, seed: 300 + face * 50 + t, ...(k.far ? {} : { photo: 'hall' }) };
    if (k.far) k.pane(f, 0, h0, len, h1, r, w);
    else {
      const rows = Math.max(1, Math.round(H / 6));
      for (let i = 0; i < rows; i++) k.pane(f, 0.5, h0 + (i * H) / rows, len - 0.5, h0 + ((i + 1) * H) / rows, r, { ...w, seed: w.seed! * 10 + i, lit: on ? (hash(t, i, face) < 0.8 ? 0.8 : 0.3) : 0.2 });
    }
    // tray slab with its doubled edge beam
    k.use(M.white);
    if (k.far) k.rect(f, 0, h0 - 0.2, len, h0 + 1.6, 0.05);
    else {
      k.box(f, 0, h0 - 0.3, r, len, h0 + 0.8, -0.1, LEDGE);
      k.box(f, 0, h0 + 1.5, -0.7, len, h0 + 1.85, -0.1, LEDGE);
      k.use(M.soffit); k.floor(f, 0, r, len, -0.9, h1 - 0.35, true);
      if (k.near) {
        k.use(M.rail); k.box(f, 0.5, h0 + 2.0, -1.2, len - 0.5, h0 + 2.08, -1.1, 17);
        k.use(M.leaf);
        for (let s = 3; s < len - 2; s += garden ? 3.2 : 5.5) if (hash(face, t, s) < 0.75) k.shrub(f, s, h0 + 0.8, -1.4, 0.5 + hash(s, t, 2) * 0.3, 1.5 + hash(t, s) * 1.2, 5);
      } else { k.use(M.leaf); k.box(f, 2, h0 + 0.8, -1.7, len - 2, h0 + 2.1, -1.2, 17); }
    }
  });
  k.use(M.white);
  B.forEach((s, i) => {
    const a = Math.max(0, s - cw / 2), b = Math.min(len, s + cw / 2);
    if (k.far) { if (i % 2 === 0 || i === B.length - 1) k.rect(f, a, CBASE, b, TOP, 0); }
    else k.box(f, a, CBASE, -0.8, b, TOP, 0, FIN);
  });
  k.box(f, 0, TOP - 1.2, -1.2, len, TOP, 0, k.far ? 1 : BOX);
}

function courtTower(k: Kit) {
  const [, ne, bk, sw] = G.faces(C0, CB, C1, CF);
  const rec = 6.5;
  courtFace(k, bk, 17, 1, 4, rec);
  courtFace(k, ne, 8, 2, 1, rec);
  courtFace(k, sw, 8, 3, 1, rec);
  // solid blade on the outer corner and the core toward the gap
  k.use(M.white);
  k.box(G.F, C0 + 0.5, -1, CB + 0.5, C1 - 0.5, CBASE, CF - 0.5, 15);
  k.use(M.dark); k.box(G.F, C0 + rec, CBASE, CB + rec, C1 - rec, TOP - 1, CF - 1.6, 15);
  k.use(M.white);
  k.box(G.F, C0, CBASE, CF - 1.6, C1, TOP, CF, 31);
  k.use(M.roof); k.cap(G.ring(C0 + 0.5, CB + 0.5, C1 - 0.5, CF - 1.6), TOP - 1.2);
  // core
  k.use(M.core); k.box(G.F, 1, -1, CF, 69, TOP - 2, -24.2, 29);
  if (!k.far) {
    // link bridges across the gap
    TRAYS.forEach(([h0], t) => {
      for (const s of t % 2 ? [14, 52] : [24, 60]) {
        const y = h0 + 0.5, w = 4.5;
        k.use(M.steel); k.box(G.F, s, y - 0.5, -24.2, s + w, y, -D - 0.5, 60); k.box(G.F, s, y + 3.6, -24.2, s + w, y + 4.1, -D - 0.5, 60);
        const win: HeroWindow = { room: 'office-open', tint: '#5a7484', reflect: 0.6, lit: 1, kelvin: 6000, photo: 'bridge', seed: 700 + t * 3 + s, depth: 4 };
        k.pane(G.fr(s + w, -D - 0.8, s + w, -24.2), 0, y, 10.4, y + 3.6, -0.1, win);
        k.pane(G.fr(s, -24.2, s, -D - 0.8), 0, y, 10.4, y + 3.6, -0.1, win);
      }
    });
  }
}

export const COURTS_HERO = defineHero({
  id: 'sw-courts-skyline',
  replaces: ['w699163978', 'w699163979'],
  atlas: { albedo: `${TUNE.data}/courts.png`, regions: R, fallback: '#a8acb0', maxSize: 1024 },
  photoGlaze: GLAZE,
  relief: false,
  shadowInset: 1.2,
  build(c) { const k = new Kit(c, R); officeTower(k); courtTower(k); },
});
