// South-west front: flush blue curtain wall split by a recessed slot that flares into the triangular veil,
// whose lowest floors fold outward over the entrance.
import { Rng, lerp } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { at } from '../../api';
import type { HeroSurface, HeroWindow } from '../../api';
import { DOWN, F0, FH, GLASS, LEDGE, M, NF, REFL, ROOF, SW as f, UP, VEIL, VEIL_REFL, along, bar, cells, coated, face, fl, hedge, lit, openSeed, out, pane4, room, strut, tree, xz } from './kit';
import type { K } from './kit';

export const NB = 24, B = f.len / NB;
export const C0 = 11 * B, C1 = 14 * B;
const APEX = 15, FOLD = 4, REC = -0.8;
const L0 = 1.6 * B, R0 = 23.0 * B;

type Edge = (h: number) => number;
/** Left and right edges of the veil at height h above ground. */
export const xl: Edge = (h) => (h >= fl(APEX) ? C0 : lerp(L0, C0, (h - F0) / (APEX * FH)));
export const xr: Edge = (h) => (h >= fl(APEX) ? C1 : lerp(R0, C1, (h - F0) / (APEX * FH)));

const SP = 1.3;
const SPAN: HeroWindow = { ...coated(11, '#425e74', REFL - 0.1), photo: 'spandrel' };
const FARBAR = '#2c3640', PALEBAR = '#e4e8ec';
const LED: HeroSurface = { mat: 'emissive', tint: '#aeb3b8', glow: 0.4, glowColor: '#e8f0fa' };
const LED_FACE: HeroSurface = { ...M.trim, glow: 0.16, glowColor: '#e8f0fa' };
const WASH: HeroSurface = { ...M.trim, glow: 0.1, glowColor: '#e2ecf4' };

const P = (k: K, s: number, h: number, d = 0) => at(f, s, k.g + h, d);
const flat = (d: number) => () => d;

/** The part of rectangle [a, b] x [h0, h1] between two raking edges, mapped into one level room. */
function clipped(k: K, a: number, b: number, h0: number, h1: number, lo: Edge, hi: Edge, depth: (y: number) => number, w: HeroWindow, upright = false) {
  const cl = (v: number) => Math.min(b, Math.max(a, v));
  let s0 = cl(lo(h0)), s1 = cl(hi(h0)), s2 = cl(hi(h1)), s3 = cl(lo(h1));
  if (s1 - s0 < 0.02 && s2 - s3 < 0.02) return;
  if (s1 - s0 < 0.01) { if (s0 > a) s0 = s1 - 0.01; else s1 = s0 + 0.01; }
  if (s2 - s3 < 0.01) { if (s3 > a) s3 = s2 - 0.01; else s2 = s3 + 0.01; }
  const g = k.g;
  const R: [number, number, number, number] = [a, g + h0, b, g + h1];
  pane4(k.m, f, [[s0, g + h0], [s1, g + h0], [s2, g + h1], [s3, g + h1]], R, (y) => depth(y - g), w, upright);
}

/** The floors over the canopy run lit across the whole front, as photographed. */
function lowLit(i: number, key: number, w: HeroWindow): HeroWindow {
  if (i < FOLD || i > FOLD + 4) return w;
  const r = new Rng(i * 97 + Math.floor(key / 6) * 13);
  const top = i > FOLD + 2;
  return { ...w, lit: r.chance(top ? 0.4 : 0.1) ? 0.15 : r.pick(top ? [0.45, 0.55] : [0.65, 0.75, 0.8]), kelvin: 6400, seed: openSeed(i * 5 + key) };
}

const never: Edge = () => -1, always: Edge = () => 99;
const wingEdges = (side: number): [Edge, Edge] => (side ? [xr, always] : [never, xl]);

function wings(k: K) {
  for (const side of [0, 1]) {
    const [lo, hi] = wingEdges(side);
    if (k.lod === 2) {
      for (const [a, b] of [[0, 8], [8, APEX], [APEX, 27], [27, NF]]) clipped(k, side ? 12 * B : 0, side ? f.len : 12 * B, fl(a), fl(b), lo, hi, flat(0), cells(a, b - a, 30 + a + side, B * 3, { bars: [1, 2], frameColor: FARBAR, photo: 'wing' }));
      continue;
    }
    const grp = k.lod ? 6 : 3;
    for (let i = 0; i < NF; i++) for (let j = 0; j < NB; j += grp) {
      const h0 = fl(i), h1 = fl(i + 1), a = j * B, b = a + grp * B, y0 = k.lod ? h0 : h0 + SP;
      if (!k.lod) clipped(k, a, b, h0, y0, lo, hi, flat(0), SPAN);
      const w = lowLit(i, j, { ...room(i, j / 3, GLASS, REFL), photo: 'wing', bars: [1, 2], frameColor: FARBAR });
      clipped(k, a, b, y0, h1, lo, hi, flat(0), w);
    }
  }
}

const veilBars = (rows = 1): Partial<HeroWindow> => ({ photo: 'veil', bars: [1, rows], frameColor: PALEBAR });

/** Recessed glazing inside the slot and triangle. Each storey leans out a little at its foot, giving the serrated profile. */
function veil(k: K) {
  const m = k.m, d = k.lod === 2 ? -0.4 : REC, saw = k.lod ? 0 : 0.22;
  if (k.lod === 2) {
    for (const [a, b] of [[FOLD, APEX], [APEX, NF]]) clipped(k, 2 * B, 23 * B, fl(a), fl(b), xl, xr, flat(d), cells(a, b - a, 70 + a, B * 3, { tint: VEIL, reflect: VEIL_REFL, frame: [0, 0.1], frameColor: '#a9adb1', photo: 'veil' }));
    return;
  }
  for (let i = FOLD; i < NF; i++) {
    const h0 = fl(i), h1 = fl(i + 1), o = i < APEX ? saw : 0, dep = (h: number) => d + o * (1 - (h - h0) / FH);
    // Four-bay rooms keep the open-plan interiors at their true scale.
    for (let j = i < APEX ? 3 : 11; j < 23; j += 4) {
      const n = i < APEX ? 4 : 3;
      let w = lowLit(i, 42 + j, { ...room(i, 60 + j / 4, VEIL, VEIL_REFL), ...(i < APEX ? veilBars() : { photo: 'spine' }) });
      // Unlit storeys of the veil still carry the wash under their transom.
      if (w.lit < 0.3) w = { ...w, lit: 0.45, kelvin: 6200, photo: 'veilDark' };
      clipped(k, j * B, (j + n) * B, h0, h1, xl, xr, dep, w, true);
    }
    // Bright transom at every slab, its underside lit at night.
    const a = xl(h0), b = xr(h0);
    m.use(LED_FACE).box(f, a, k.g + h0 - (i < APEX ? 0.16 : 0.25), d, b, k.g + h0 + (i < APEX ? 0.16 : 0.25), d + o + 0.3, k.lod ? 1 : 17);
    m.use(LED).box(f, a, k.g + h0 - 0.16, d, b, k.g + h0, d + o + 0.3, 32);
    if (i < APEX) m.rect(f, a, k.g + h0 - 0.28, b, k.g + h0 - 0.16, d + o + 0.25);
  }
}

const LEG: HeroSurface = { mat: 'paint', tint: '#8d9298', rough: 0.45, metal: 0.3, wear: 0.2, detail: 0 };

/** Raking trims that frame the veil and run down to the forecourt as free-standing legs. */
function trims(k: K) {
  const m = k.m, g = k.g, d = k.lod === 2 ? -0.4 : REC;
  const foot = (e: Edge, h: number): Vec2 => [e(h), g + h];
  const legs: [Vec2, Vec2][] = [
    [foot(xl, F0), foot(xl, fl(APEX))], [foot(xl, fl(APEX)), foot(xl, ROOF)],
    [foot(xr, F0), foot(xr, fl(APEX))], [foot(xr, fl(APEX)), foot(xr, ROOF)],
  ];
  legs.forEach(([a, b], i) => {
    m.use(M.aluDark);
    face(m, [at(f, a[0], a[1], d - 0.3), at(f, b[0], b[1], d - 0.3), at(f, b[0], b[1], 0.05), at(f, a[0], a[1], 0.05)], along(f, i < 2 ? 1 : -1));
    m.use(k.lod ? WASH : M.trim);
    strut(m, f, a, b, k.lod === 2 ? 0.7 : 0.45, -0.05, 0.3);
  });
  for (const e of [xl, xr]) {
    m.use(LEG);
    bar(m, P(k, e(-0.3), -0.3, -0.5), P(k, e(F0 + 0.5), F0 + 0.5, -0.5), along(f), 0.6, 1.3, false, k.lod ? 0 : 0.06);
  }
}

// Folded lower screen: four storeys leaning further out toward the foot, the lowest bays folding inward.
const FD = [4.6, 3.0, 1.7, 0.6, REC + 0.3];
const INSET = [3.0, 1.7, 0.8, 0.25, 0];
export const FOLD_OUT = FD[0], FOLD_L = 4.5 * B, FOLD_R = 20.5 * B, FOLD_C = 12.5 * B;
const lerpF = (v: number[], h: number) => { const t = Math.min(FOLD - 1e-6, Math.max(0, (h - F0) / FH)), i = Math.floor(t); return lerp(v[i], v[i + 1], t - i); };
const fd = (h: number) => lerpF(FD, h);
const foldL: Edge = (h) => FOLD_L + lerpF(INSET, h) * B * 0.4, foldR: Edge = (h) => FOLD_R - lerpF(INSET, h) * B;
/** Depth of the lobby glazing behind the front. */
export const LD = -3.0;
const FOLDBAR: HeroSurface = { mat: 'paint', tint: '#b4b8bc', rough: 0.5, detail: 0, glow: 0.2, glowColor: '#e6eef6', photo: 'fine' };
const FOLDWASH: HeroSurface = { ...M.trim, glow: 0.18, glowColor: '#e6eef6' };
const CANOPY: HeroSurface = { mat: 'steel-brushed', tint: '#b9bdc0', rough: 0.32, metal: 0.75, wear: 0.1, detail: 0.5, glow: 0.05, glowColor: '#e2eaf2' };
const RIB: HeroSurface = { ...CANOPY, tint: '#c4c8ca', metal: 0.5, rough: 0.4 };
const SKY: HeroSurface = { mat: 'panel', tint: '#d4d6c4', rough: 0.4, glow: 0.3, glowColor: '#f2eedc', indoor: 0.6 };
const GLOW = [0.8, 0.6, 0.45];

function fold(k: K) {
  const m = k.m;
  const Q = (i: number, s: number, o = 0): Vec3 => P(k, s, fl(i), FD[i] + o);
  for (let i = 0; i < FOLD; i++) {
    const h0 = fl(i), h1 = fl(i + 1), a0 = foldL(h0), b0 = foldR(h0), a1 = foldL(h1), b1 = foldR(h1);
    if (i === FOLD - 1) {
      for (let j = 0; j < 16; j += 4) clipped(k, FOLD_L + j * B, FOLD_L + (j + 4) * B, h0, h1, foldL, foldR, fd, { room: 'office-open', tint: VEIL, lit: j === 4 ? 0.2 : 0.4, kelvin: 5000, reflect: VEIL_REFL, depth: 5, seed: openSeed(j), ...veilBars() }, true);
    } else {
      // Floodlit screen: reflective glass over a soft gradient from the fittings at the foot of each storey.
      const w: HeroWindow = { room: 'office', tint: '#5a6870', lit: GLOW[i], kelvin: 6500, reflect: 0.8, seed: 400 + i, photo: 'flood' };
      clipped(k, FOLD_L, FOLD_R, h0, h1, foldL, foldR, fd, w);
    }
    if (!k.lod) for (let j = 1; j < 16; j++) {
      const s = FOLD_L + j * B;
      if (s < a1 + 0.3 || s > b1 - 0.3) continue;
      // Stop where the raking edge crosses.
      let hb = h0;
      while (hb < h1 && (s < foldL(hb) || s > foldR(hb))) hb += 0.15;
      m.use(FOLDBAR); bar(m, P(k, s, hb, fd(hb) + 0.06), Q(i + 1, s, 0.06), along(f), 0.1, 0.16);
    }
    if (k.lod < 2) {
      m.use(FOLDWASH);
      bar(m, Q(i, a0, -0.1), Q(i + 1, a1, -0.1), along(f), 0.4, 0.7, false, k.lod ? 0 : 0.06);
      bar(m, Q(i, b0, -0.1), Q(i + 1, b1, -0.1), along(f), 0.4, 0.7, false, k.lod ? 0 : 0.06);
      bar(m, Q(i, a0, 0.08), Q(i, b0, 0.08), UP, 0.3, 0.5, false, k.lod ? 0 : 0.06);
    }
    // Inner face of the folded screen, seen from the side.
    face(m.use(M.aluGrey), [Q(i, a0, -0.25), Q(i, b0, -0.25), Q(i + 1, b1, -0.25), Q(i + 1, a1, -0.25)], out(f, -1));
  }
  if (k.lod < 2) { m.use(FOLDWASH); bar(m, Q(FOLD, FOLD_L, 0.08), Q(FOLD, FOLD_R, 0.08), UP, 0.3, 0.5); }

  // Canopy: a deep metal fascia under the screen, then a coffered skylit soffit rising back to the glazing.
  const a = foldL(F0), b = foldR(F0), hf = F0 - 1.8, df = FD[0] - 0.5, hb = F0 - 0.1, db = LD;
  const S = (s: number, t: number, dy = 0) => P(k, s, lerp(hf + 0.6, hb, t) + dy, lerp(df + 0.4, db, t));
  m.use(CANOPY).quad(P(k, a, hf, df), P(k, b, hf, df), P(k, b, F0, FD[0]), P(k, a, F0, FD[0]));
  face(m, [P(k, a, hf, df), P(k, b, hf, df), S(b, 0), S(a, 0)], DOWN);
  face(m.use(k.lod ? CANOPY : SKY), [S(a, 0), S(b, 0), S(b, 1), S(a, 1)], DOWN);
  m.use(CANOPY);
  for (const [s, o] of [[a, -1], [b, 1]]) {
    const c = [P(k, s, F0, FD[0]), P(k, s, hf, df), P(k, s, hb - 0.6, db), P(k, s, F0 + 0.3, db)];
    face(m, c, along(f, o)); face(m, c, along(f, -o));
    if (!k.lod) bar(m, P(k, s - o * 0.4, hf + 0.3, df + 0.3), P(k, s - o * 0.4, hb - 0.35, db), along(f), 0.8, 0.7);
  }
  if (!k.lod) {
    m.use(RIB);
    for (let j = 1; j < 12; j++) { const s = lerp(a, b, j / 12); bar(m, S(s, 0, -0.3), S(s, 1, -0.3), along(f), 0.28, 0.65, false, 0.04); }
    for (const t of [0.03, 0.27, 0.51, 0.75, 0.97]) bar(m, S(a, t, -0.3), S(b, t, -0.3), UP, t < 0.1 || t > 0.9 ? 0.8 : 0.65, 0.3, false, 0.04);
  }
  // Two raking struts carry the canopy back through the glazing.
  for (const o of [-8.6, 7.8]) {
    const s = FOLD_C + o;
    m.use(CANOPY);
    bar(m, P(k, s, hf, df + 0.6), P(k, s - o * 0.1, 6.0, LD), along(f), 0.65, 0.9, true, k.lod ? 0 : 0.08);
  }
  recess(k);
}

/** Triangular recesses between the fold and the legs: dark glazing below a warmly lit, planted terrace. */
function recess(k: K) {
  const m = k.m, g = k.g, top = fl(FOLD), ter = fl(1);
  const s0 = Math.max(0.2, xl(F0) - 0.6), s1 = Math.min(f.len - 0.2, xr(F0) + 0.6), dd = k.lod === 2 ? -0.6 : LD;
  const dark: HeroWindow = { room: 'office-open', tint: '#34424c', lit: 0.3, kelvin: 4600, reflect: 0.75, depth: 8, seed: openSeed(3), bars: [4, 2], frameColor: '#4a525a', photo: 'wing' };
  for (let j = 0; j < 24; j += 4) {
    const p = Math.max(s0, j * B), q = Math.min(s1, (j + 4) * B);
    clipped(k, p, q, F0, ter, never, always, flat(dd), dark);
  }
  const back = k.lod === 2 ? dd : LD - 3;
  const warm: HeroSurface = k.lod === 2 ? { mat: 'emissive', tint: '#3a3028', glow: 0.09, glowColor: '#ffc890' } : lit('notch', 0.1, '#ffc890');
  for (let s = s0, n = Math.ceil((s1 - s0) / 8), i = 0; i < n; i++, s += (s1 - s0) / n) m.use(warm).rect(f, s, g + ter, s + (s1 - s0) / n, g + top, back);
  if (k.lod === 2) return;
  m.use(M.aluDark);
  for (const [e, o] of [[xl, 1], [xr, -1]] as const) {
    face(m, [P(k, e(F0), F0, LD), P(k, e(ter), ter, LD), P(k, e(ter), ter, REC), P(k, e(F0), F0, REC)], along(f, o));
    const [p, q] = o > 0 ? [REC, back] : [back, REC];
    m.use(warm).quad(P(k, e(ter), ter, p), P(k, e(ter), ter, q), P(k, e(top), top, q), P(k, e(top), top, p));
    m.use(M.aluDark);
  }
  m.use(lit('pools', 0.1, '#ffd8b0'));
  for (let i = 0; i < 5; i++) { const p = lerp(xl(top), xr(top), i / 5), q = lerp(xl(top), xr(top), (i + 1) / 5); m.quad(P(k, p, top, back), P(k, q, top, back), P(k, q, top, REC), P(k, p, top, REC)); }
  m.use(M.deck).box(f, s0, g + ter - 0.1, back, s1, g + ter, LD, 16);
  m.use(M.aluDark).box(f, s0, g + ter - 0.3, LD - 0.2, s1, g + ter + 0.7, LD + 0.1, k.lod ? 1 : LEDGE);
  for (const [p, q] of [[s0, FOLD_L + 3], [FOLD_R - 4, s1]]) {
    hedge(k, f, p, q, g + ter + 0.5, LD - 0.7, 1.1, 1.2, 10);
    if (!k.lod) for (const t of [0.4, 0.75]) { const [x, z] = xz(f, p < FOLD_L ? lerp(p, q, t) : lerp(q, p, t), LD - 1.8); tree(k, x, g + ter, z, 4 + t, true); }
  }
  if (!k.lod) for (const s of [FOLD_L - 1, FOLD_R + 1]) m.light({ pos: P(k, s, ter + 1.5, LD - 1), color: '#ffc890', intensity: 0.8, range: 10, spill: false });
}

export function front(k: K) { wings(k); veil(k); trims(k); fold(k); }
