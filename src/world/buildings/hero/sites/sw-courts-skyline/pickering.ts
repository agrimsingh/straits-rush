// One Upper Pickering, 1 Upper Pickering Street (WOHA, 2013): a notched glass box on columns over lobed terraces of precast strata.
import { orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { defineHero, frameOn } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import type { PhotoGlaze, PhotoGlazeStyle } from '../../photoglaze-api';
import { ART, BOX, FIN, Kit, LEDGE, S, q2 } from './kit';
import { A, B, BALC, BAND, BEDS, COLS, DECKW, FH, FL, G0, GLZ, GY, IN, L, LOB0, LOB1, LOBD, N, NF, PLAN, T, TH, TIERS, W, Y0, Y1, hash, lobe, on, path, tierY } from './pickering-layout';
import type { Station } from './pickering-layout';
import { PICK as R } from './regions';
import { TUNE } from './tune';

const F = frameOn(A, B);
const fr = (s0: number, d0: number, s1: number, d1: number) => frameOn(on(s0, d0), on(s1, d1));
const TOWER: Vec2[] = orient(PLAN.map(([s, d]) => on(s, d)));
const WARM: Hex = '#ffdcb4', NIGHT: Hex = '#e0e6ee';

const sky: PhotoGlazeStyle = { env: R.env, envRange: [-20, 70], envMix: 0.7, envGain: TUNE.envGain, probe: 0.25, probeGain: 1.2 };
const g0 = TUNE.pickF0;
const sc = (k: number): Vec3 => [g0[0] * k, g0[1] * k, g0[2] * k];
const mull = { mullion: 0.025, mullionColor: [0.07, 0.08, 0.1] as Vec3 };
const office: PhotoGlazeStyle = {
  ...sky, ...mull, interior: R.office, interiorSize: [90, 2.6], interiorDepth: 0.3, roomMix: 0.1,
  f0: g0, hue: 0.45, pane: 1.5, warp: 0.004, vary: 0.2, see: 0.5, glow: TUNE.glow * 0.8, scatter: 0.2, blind: [0.2, 0.23, 0.27],
};
const GLAZE: PhotoGlaze = {
  weather: 0.25,
  styles: {
    office,
    // fritted and silvered panes scattered through the curtain wall
    frit: { ...office, f0: sc(0.9), see: 0.45, blind: [0.17, 0.2, 0.24] },
    silver: { ...office, f0: sc(1.25), hue: 0.4, see: 0.4 },
    notch: { ...office, f0: sc(0.6), see: 0.45 },
    spandrel: { ...sky, ...mull, f0: sc(0.95), hue: 0.45, pane: 1.5, warp: 0.003, vary: 0.15, see: 0.3 },
    spandrel2: { ...sky, ...mull, f0: sc(1.1), hue: 0.4, pane: 1.5, warp: 0.003, vary: 0.2, see: 0.2 },
    clear: { ...sky, envMix: 0.5, f0: [0.08, 0.1, 0.11], opacity: 0.18, pane: 1.8, warp: 0.004, vary: 0.1, nightOpacity: 0.6 },
    rail: { ...sky, envMix: 0.5, f0: [0.1, 0.13, 0.14], opacity: 0.25, pane: 1.5, warp: 0.003 },
  },
};

const M = {
  strata: ART({ rough: 0.85, glow: 0.03, glowColor: WARM }),
  deck: ART({ rough: 0.8, glow: 0.5, glowColor: WARM, indoor: 0.15 }),
  leafArt: ART({ rough: 0.9, mat: 'foliage' }),
  lobby: ART({ rough: 0.7, glow: 0.35, glowColor: '#fff4e8', indoor: 0.6 }),
  col: S('concrete', '#b8b2aa', { rough: 0.8, glow: 0.03, glowColor: WARM }),
  soffit: S('concrete', '#b0aaa2', { rough: 0.85, glow: 0.04, glowColor: WARM }),
  canopy: S('concrete', '#bcb8b0', { rough: 0.8, glow: 0.22, glowColor: '#ffd2a0' }),
  dark: S('concrete', '#4a4642', { rough: 0.85 }),
  leaf: S('foliage', '#46673a', { scale: 0.6 }),
  pave: S('paving', '#848482', { rough: 0.8 }),
  wall: S('limestone', '#8e8478', { rough: 0.6, indoor: 0.3, glow: 0.06, glowColor: WARM }),
  floor: S('granite-polished', '#7a7268', { rough: 0.35, indoor: 0.25, glow: 0.05, glowColor: WARM }),
  ceil: S('paint', '#6e6458', { rough: 0.7, indoor: 0.3, glow: 0.06, glowColor: WARM }),
  stone: S('granite', '#4c4a48', { rough: 0.5 }),
  core: S('concrete', '#8a847c', { rough: 0.8, glow: 0.06, glowColor: WARM }),
  kerb: S('concrete', '#a09890', { rough: 0.8 }),
  frame: S('paint', '#2a2826', { metal: 0.3, rough: 0.45, detail: 0 }),
  clear: { mat: 'glass-clear', tint: '#4a5256', rough: 0.08, photo: 'clear' } as HeroSurface,
  rail: { mat: 'glass-clear', tint: '#5a6a70', rough: 0.08, photo: 'rail' } as HeroSurface,
  lamp: S('emissive', '#f0e4d0', { glow: 1.4, glowColor: WARM, indoor: 1 }),
  cheq: ART({ rough: 0.45, metal: 0.05, glow: TUNE.frameGlow, glowColor: NIGHT }),
  cheqFlat: S('panel', '#b8bdc0', { rough: 0.4, glow: TUNE.frameGlow, glowColor: NIGHT }),
  mull: S('aluminium', '#6a7480', { metal: 0.2, rough: 0.45 }),
  slab: S('concrete', '#b8b4ac', { rough: 0.8, glow: 0.04, glowColor: WARM }),
  roof: S('roof', '#84827c', { rough: 0.9, wear: 0.4 }),
};

// ---------- podium
const dir = (q: Station, up = 0): Vec3 => { const x = T[0] * q.ns + N[0] * q.nd, z = T[1] * q.ns + N[1] * q.nd, l = Math.hypot(x, up, z); return [x / l, up / l, z / l]; };
const pt = (k: Kit, q: Station, o: number, h: number): Vec3 => k.p(F, q.s + q.ns * o, h, q.d + q.nd * o);

function normals(st: Station[], o: number[]): Vec3[] {
  const n = st.length - 1, P = (i: number) => { const j = ((i % n) + n) % n, q = st[j]; return on(q.s + q.ns * o[j], q.d + q.nd * o[j]); };
  return st.map((_, i) => { const a = P(i - 1), b = P(i + 1), x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [-z / l, 0, x / l]; });
}

/** Wall along the path, cut into runs that each show the atlas region once. */
function wall(k: Kit, r: string, tw: number, st: Station[], o: number[], h0: number, h1: number, v0 = 0, v1 = 1, shift = 0) {
  const n = normals(st, o);
  let i = 0;
  while (i < st.length - 1) {
    const u0 = (((st[i].u + shift) / tw) % 1 + 1) % 1;
    let j = i + 1;
    while (j < st.length - 1 && u0 + (st[j + 1].u - st[i].u) / tw <= 1) j++;
    const lo: Vec3[] = [], hi: Vec3[] = [], nn: Vec3[] = [], ul: Vec2[] = [], uh: Vec2[] = [];
    const span = (st[j].u - st[i].u) / tw, s0 = Math.max(0, Math.min(u0, 1 - span));
    for (let q = i; q <= j; q++) {
      const u = Math.min(1, s0 + (st[q].u - st[i].u) / tw);
      lo.push(pt(k, st[q], o[q], h0)); hi.push(pt(k, st[q], o[q], h1)); nn.push(n[q]); ul.push(k.uv(r, u, v0)); uh.push(k.uv(r, u, v1));
    }
    k.strip(lo, hi, nn, nn, ul, uh);
    i = j;
  }
}
function ledge(k: Kit, st: Station[], o0: number[], o1: number[], h: number, down: boolean) {
  const n = st.map((): Vec3 => [0, down ? -1 : 1, 0]);
  k.strip(st.map((q, i) => pt(k, q, o0[i], h)), st.map((q, i) => pt(k, q, o1[i], h)), n, n, st.map((q, i) => [q.u, o0[i]]), st.map((q, i) => [q.u, o1[i]]));
}
const ring = (st: Station[], o: number[]): Vec2[] => st.slice(0, -1).map((q, i) => on(q.s + q.ns * o[i], q.d + q.nd * o[i]));

function terraces(k: Kit) {
  const st = path(k.near ? 0.9 : k.far ? 7 : 2.6), back = st.map(() => IN - DECKW), SW = 19;
  for (let t = 0; t < TIERS; t++) {
    const y = tierY(t), top = y + BAND, mid = y + 1.35, last = t === TIERS - 1;
    const o1 = st.map((q) => lobe(q.u, t, 1)), o0 = st.map((q, i) => Math.min(o1[i] - 0.15, lobe(q.u, t, 0)));
    const flip = t % 2 ? 0.5 : 0;
    k.use(M.strata);
    if (k.near) {
      const course = (o: number[], a: number, b: number, v: number) => {
        let prev: number[] | null = null;
        for (let c = 0; c < 2; c++) {
          const oo = o.map((q) => q + ((c + t) % 2) * 0.1), h0 = a + ((b - a) * c) / 2, h1 = a + ((b - a) * (c + 1)) / 2;
          if (prev) ledge(k, st, prev.map((q, i) => Math.min(q, oo[i])), prev.map((q, i) => Math.max(q, oo[i])), h0, (c + t) % 2 > (c - 1 + t) % 2);
          wall(k, 'strata', SW, st, oo, h0, h1, v + c * 0.25, v + (c + 1) * 0.25, t * 5.3);
          prev = oo;
        }
      };
      course(o0, y, mid, flip); course(o1, mid, top, 0.5 - flip);
      k.use(M.soffit); ledge(k, st, o0, o1, mid, true);
    } else wall(k, 'strata', SW, st, o1, y, top, 0, 1, t * 5.3);
    k.use(M.soffit);
    if (t === 0) k.cap(ring(st, k.near ? o0 : o1), y, true); else ledge(k, st, back, k.near ? o0 : o1, y, true);
    k.use(M.leaf);
    if (last) k.cap(ring(st, o1), top); else ledge(k, st, o1, back, top, false);
    if (!k.far) {
      const a = o1.map((v) => v + 0.12), b = o1.map((v) => v - 0.6), c = o1.map((v) => v - 1.8);
      const n0 = st.map((q) => dir(q, 0.6)), n1 = st.map((): Vec3 => [0, 1, 0]);
      // textured foliage in short runs
      k.use(M.leafArt);
      for (let i = 0; i < st.length - 1;) {
        let j = i + 1;
        while (j < st.length - 1 && st[j + 1].u - st[i].u < 5) j++;
        const ix: number[] = []; for (let q = i; q <= j; q++) ix.push(q);
        const U = (q: number, v: number) => k.uv('leaf', Math.min(1, (st[q].u - st[i].u) / 5), v);
        const bump = (q: number) => 0.45 + 0.35 * hash(q % (st.length - 1), t);
        k.strip(ix.map((q) => pt(k, st[q], a[q], top - 0.15)), ix.map((q) => pt(k, st[q], b[q], top + bump(q))), ix.map((q) => n0[q]), ix.map((q) => n1[q]), ix.map((q) => U(q, 0)), ix.map((q) => U(q, 0.5)));
        k.strip(ix.map((q) => pt(k, st[q], b[q], top + bump(q))), ix.map((q) => pt(k, st[q], c[q], top)), ix.map((q) => n1[q]), ix.map((q) => n1[q]), ix.map((q) => U(q, 0.5)), ix.map((q) => U(q, 1)));
        i = j;
      }
    }
    if (!last) {
      k.use(M.deck); wall(k, 'deck', 40, st, back, top, y + TH, 0, 1, t * 7.3);
      if (k.near) {
        k.use(M.dark);
        for (const [s, d] of COLS) if (d > -3) k.box(F, s - 0.3, y + TH - 0.45, -DECKW, s + 0.3, y + TH, d, 44);
      }
    }
  }
}

function glazing(k: Kit, f: HeroFrame, s0: number, s1: number, h1: number, d: number) {
  k.use(M.clear); k.rect(f, s0, FL, s1, h1, d);
  const n = Math.round((s1 - s0) / 1.8);
  k.use(M.frame);
  for (let i = 0; i <= n; i++) { const x = s0 + ((s1 - s0) * i) / n; k.box(f, x - 0.05, FL, d - 0.05, x + 0.05, h1, d + 0.1, FIN); }
  for (const [a, b] of [[FL, FL + 0.12], [3.1, 3.22], [h1 - 0.12, h1]]) k.box(f, s0, a, d - 0.05, s1, b, d + 0.1, LEDGE);
}

function lobby(k: Kit) {
  const h1 = G0 - 0.3;
  k.use(M.dark); k.box(F, LOB0, h1, LOBD, LOB1 + 0.15, G0 + 0.5, GLZ + 0.15, 45);
  if (!k.near) {
    const w: HeroWindow = { room: 'lobby', tint: '#3a3c3c', lit: 0.7, kelvin: 3400, depth: 7, cell: [6, h1], litShare: 1, bars: [3, 1], frameColor: '#2a2826' };
    k.pane(F, LOB0, FL, LOB1, h1, GLZ, w); k.pane(fr(LOB1, GLZ, LOB1, LOBD), 0, FL, GLZ - LOBD, h1, 0, w);
    k.use(M.stone); k.side(F, LOB0, LOBD, GLZ, FL, h1, -1);
    return;
  }
  k.use(M.floor); k.floor(F, LOB0, LOBD, LOB1, GLZ, FL + 0.02);
  k.use(M.ceil); k.floor(F, LOB0, LOBD, LOB1, GLZ, h1 - 0.02, true);
  k.use(M.wall); k.side(F, LOB0, LOBD, GLZ, FL, h1, 1);
  k.use(M.stone); k.side(F, LOB0 - 0.3, LOBD, GLZ + 0.15, FL, G0 + 0.5, -1); k.rect(F, LOB0 - 0.3, FL, LOB0, G0 + 0.5, GLZ + 0.15);
  const n = 3, w = (LOB1 - LOB0) / n;
  k.use(M.lobby);
  for (let i = 0; i < n; i++) k.art('lobby', F, LOB0 + i * w, FL, LOB0 + (i + 1) * w, h1, LOBD + 0.05, i % 2 ? 1 : 0, 0, i % 2 ? 0 : 1, 1);
  for (let i = 1; i < n; i++) {
    const x = LOB0 + i * w;
    k.use(M.wall); k.box(F, x - 0.5, FL, LOBD, x + 0.5, h1, LOBD + 0.8, FIN); k.box(F, x - 0.4, FL, GLZ - 4, x + 0.4, h1, GLZ - 3.2, 15);
  }
  k.use(M.lamp);
  for (let x = LOB0 + 1.2; x < LOB1 - 0.5; x += 2.2) for (const d of [GLZ - 1.5, GLZ - 4, GLZ - 6.3]) k.floor(F, x - 0.12, d - 0.12, x + 0.12, d + 0.12, h1 - 0.05, true);
  for (let i = 0; i < n; i++) k.light(F, LOB0 + (i + 0.5) * w, 4, GLZ - 3.5, WARM, 1, 9);
  glazing(k, F, LOB0, LOB1, h1, GLZ);
  glazing(k, fr(LOB1, GLZ, LOB1, LOBD), 0, GLZ - LOBD, h1, 0);
  const c = 23.2;
  k.use(M.frame);
  for (const o of [-1.6, 0, 1.6]) k.box(F, c + o - 0.08, FL, GLZ, c + o + 0.08, 3.1, GLZ + 0.16, FIN);
}

function ground(k: Kit) {
  k.use(M.pave); k.floor(F, 0.3, -W + 0.5, L + 0.2, 0.3, FL);
  k.use(M.kerb); k.box(F, 0.3, -0.5, -W + 0.5, L + 0.2, FL, 0.3, 15);
  k.use(M.stone); k.box(F, LOB0 - 0.3, FL, -W + 5, LOB1, G0 + 0.5, LOBD, 15);
  lobby(k);
  k.use(M.col);
  for (const [s, d] of COLS) k.cyl(F, s, d, 0.6, FL, tierY(TIERS - 1) + 0.2, k.near ? 16 : 6);
  if (k.near) {
    k.use(M.lamp);
    for (let s = 4; s < L - 2; s += 3.6) k.floor(F, s - 0.15, -3.9, s + 0.15, -3.6, G0 - 0.03, true);
    for (let s = 6; s < L; s += 10) k.light(F, s, 4.5, -3.5, WARM, 0.8, 9);
    for (const [s0, d0, s1, d1] of BEDS) {
      k.use(M.kerb); k.box(F, s0, FL, d0, s1, FL + 0.3, d1, 15);
      k.use(M.leaf); k.floor(F, s0, d0, s1, d1, FL + 0.3);
    }
  }
}

// ---------- tower
const SP = 1.5;
const glass = (seed: number, lit: number, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room: 'office-open', tint: '#4c6074', lit, kelvin: 4400 + (seed % 4) * 400, depth: 8, seed, reflect: 0.85, photo: 'office', ...o });
const SPAND: HeroWindow = { room: 'dark', tint: '#46566a', lit: 0, reflect: 0.8, depth: 0.5, photo: 'spandrel' };

function curtain(k: Kit, f: HeroFrame, i: number, j0 = 0, j1 = NF) {
  const len = f.len, inner = i >= 1 && i <= 3;
  if (k.far) {
    k.pane(f, 0, Y0 + j0 * FH, len, Y0 + j1 * FH, 0, { room: 'office-open', tint: '#4c6074', lit: 0.7, litShare: TUNE.share, kelvin: 4800, reflect: 0.85, cell: [6, FH], frame: [0, 0.38], frameColor: '#4a5868', seed: i + 1 });
    return;
  }
  const n = Math.max(1, Math.round(len / 1.5)), w = len / n, big = k.near ? 3 : 4;
  for (let j = j0; j < j1; j++) {
    const y = Y0 + j * FH, fl = hash(j, 11);
    for (let b = 0, c = 0; b < n; c++) {
      const m = Math.min(n - b, 1 + Math.floor(hash(c, j, i + 20) * big)), s0 = b * w, s1 = (b + m) * w;
      const v = fl * 0.5 + hash(Math.floor(b / 4), j, i) * 0.5, t = hash(c, j, i + 40);
      const lit = v < TUNE.share ? q2(0.5 + 0.35 * hash(j, c, i + 3)) : 0;
      const o: Partial<HeroWindow> = inner ? { photo: 'notch' } : t < 0.1 ? { photo: 'frit', blind: 1 } : t < 0.25 ? { photo: 'frit', blind: 0.5 } : t < 0.5 ? { photo: 'silver' } : {};
      k.pane(f, s0, y + SP, s1, y + FH, 0, glass(i * 600 + j * 40 + c, lit, o));
      b += m;
    }
    for (let b = 0, c = 0; b < n; c++) {
      const m = Math.min(n - b, 2 + Math.floor(hash(c, j, i + 60) * 5));
      k.pane(f, b * w, y, (b + m) * w, y + SP, 0, { ...SPAND, photo: !inner && hash(c, j, i + 80) < 0.25 ? 'spandrel2' : 'spandrel', seed: 500 + j });
      b += m;
    }
  }
  if (k.near) {
    k.use(M.mull);
    for (let j = j0; j <= j1; j++) { const y = Math.min(Y1 - 0.05, Math.max(Y0 + 0.05, Y0 + j * FH)); k.box(f, 0, y - 0.04, 0, len, y + 0.04, 0.06, LEDGE); }
  }
}

function tower(k: Kit) {
  const deck = tierY(TIERS - 1) + BAND;
  // garden floor under the tower
  k.use(M.core); k.box(F, 12.5, deck, -18.6, 31, Y0, -9.4, 15);
  if (!k.far) {
    k.pane(F, 14, deck, 29.5, deck + 4, -9.35, { room: 'lobby', tint: '#3a4044', lit: 0.7, kelvin: 3400, depth: 6, bars: [8, 1], frameColor: '#2a2826' });
    k.pane(fr(31, -9.4, 31, -18.6), 1, deck, 8, deck + 4, 0.05, { room: 'lobby', tint: '#3a4044', lit: 0.7, kelvin: 3400, depth: 6, bars: [4, 1], frameColor: '#2a2826' });
  }
  k.use(M.col);
  const seg = k.near ? 14 : k.far ? 4 : 8;
  for (const s of [4.5, 12, 32, L - 1.6]) for (const d of [-1.8, -W + 1.6]) k.cyl(F, s, d, 0.55, deck, Y0, seg);
  for (const s of [18, 26]) for (const d of [-9, -W + 1.6]) k.cyl(F, s, d, 0.55, deck, Y0, seg);
  for (const s of [4.5, L - 1.6]) for (const d of [-11.5, -21.5]) k.cyl(F, s, d, 0.55, deck, Y0, seg);
  k.use(M.canopy); k.cap(TOWER, Y0, true);
  k.use(M.roof); k.cap(TOWER, Y1 - 0.6);
  if (k.far || !k.near) {
    // coarse planting on the garden deck
    k.use(M.leaf);
    if (!k.far) for (let s = 6; s < L - 2; s += 5) k.shrub(F, s, deck, -3 - hash(s, 1) * 3, 1.6, 3.5, 5);
  }

  PLAN.forEach(([s, d], i) => {
    const [s1, d1] = PLAN[(i + 1) % PLAN.length], f = fr(s, d, s1, d1);
    if (i === 0 || i === 4) {
      // pale chequered cladding on the two street ends
      if (k.far) { k.use(M.cheqFlat); k.rect(f, 0, Y0, f.len, Y1); }
      else {
        k.use(M.cheq);
        for (let j = 0; j < NF; j += 3) k.art((j / 3 + i) % 2 ? 'cheq1' : 'cheq0', f, 0, Y0 + j * FH, f.len, Y0 + (j + 3) * FH);
      }
    } else if (i === 7 && !k.far) {
      // west face: an open sky terrace near the top
      const j = NF - 2, a = 10, b = f.len - 6, y = Y0 + j * FH, dep = 5;
      curtain(k, f, i, 0, j);
      curtain(k, fr(s, d, s1, d + a), 8, j, NF);
      curtain(k, fr(s, d + b, s1, d1), 9, j, NF);
      k.pane(f, a, y + FH, b, Y1, 0, { ...SPAND, seed: 900 });
      k.pane(f, a, y, b, y + FH, -dep, glass(950, 0.8, { cell: [6, FH], litShare: 0.7 }));
      k.use(M.core); k.side(f, a, -dep, 0, y, y + FH, 1); k.side(f, b, -dep, 0, y, y + FH, -1);
      k.use(M.canopy); k.floor(f, a, -dep, b, 0, y + FH, true);
      k.use(M.leaf); k.floor(f, a, -dep, b, 0, y);
      k.use(M.col); for (let x = a + 4; x < b - 1; x += 4.5) k.box(f, x - 0.3, y, -0.8, x + 0.3, y + FH, -0.2, FIN);
    } else curtain(k, f, i);
    if (!k.far) { k.use(M.mull); k.m.rect(fr(s1, d1, s, d), 0, k.g + Y1 - 0.6, f.len, k.g + Y1, 0); }
  });

  // staggered planted balconies in the notch
  for (const [j, s0, s1, reach] of BALC) {
    const y = Y0 + j * FH, d0 = -7.8, d1 = d0 + reach;
    k.use(M.slab); k.box(F, s0, y - 0.9, d0, s1, y + 0.1, d1, k.far ? 33 : BOX);
    if (k.far) continue;
    k.use(M.leaf); k.box(F, s0 + 0.3, y + 0.1, d1 - 1.2, s1 - 0.3, y + (k.near ? 0.6 : 1.4), d1 - 0.1, 29);
    if (k.near) {
      k.use(M.rail); k.rect(F, s0, y + 0.1, s1, y + 1.2, d1);
      k.use(M.mull); k.box(F, s0, y + 1.2, d1 - 0.06, s1, y + 1.26, d1, 17);
    }
  }
}

export const PICKERING_HERO = defineHero({
  id: 'sw-courts-skyline-pickering',
  replaces: ['w393410566'],
  atlas: { albedo: `${TUNE.data}/pickering.png`, regions: R, fallback: '#7e8488', maxSize: 1024 },
  photoGlaze: GLAZE,
  relief: false,
  shadowInset: 0.6,
  collision: (b) => {
    const y = b[0]?.groundY ?? GY;
    return { mode: 'replace', prisms: [{ ring: [on(0, -1), on(L, -1), on(L, -W), on(0, -W)], y0: y - 3, y1: y + Y0 }, { ring: TOWER, y0: y + Y0, y1: y + Y1 }] };
  },
  build(c) { const k = new Kit(c, R); ground(k); terraces(k); tower(k); },
});
