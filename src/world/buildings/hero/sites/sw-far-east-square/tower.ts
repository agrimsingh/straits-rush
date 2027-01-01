// The Clan Hotel: a slender bronze glass tower with a copper strip on its east face.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroWindow } from '../../api';
import type { Kit } from './kit';
import { BRONZE, BRONZE2, COPPER, GAIN, lamp, M, paint } from './look';
import { across, beam, clip, column, flat, glaze, mapped, patch, post, shrub, soffit, sub } from './parts';
import type { Patch } from './parts';
import { roomLevel } from './night';
import { photo, sheetOn, tiled } from './skin';
import { C0, C1, CS, F, FH, fr, K0, K1, SOF, T0, T1, TB, TD, TOP, TT, V0, V1, VD, VS, west } from './plan';

const BAY = 1.247;
const S = fr(T0, TD, T1, TD), E = fr(T1, TD, T1, TB), N = fr(T1, TB, T0, TB), Wf = fr(T0, TB, T0, TD);

/** Glazing of one face: body and spandrel tint, reflectance and grade. */
interface Skin { a: Hex; b: Hex; refl: number; gain: number; chroma: number }
const COPPERG: Skin = { a: BRONZE, b: BRONZE2, refl: 0.78, gain: 0.7, chroma: 0.4 };
const DARKG: Skin = { a: '#4a4650', b: '#46424a', refl: 0.8, gain: 0.6, chroma: 0.2 };
const GOLDG: Skin = { a: '#a08060', b: '#987a5c', refl: 0.9, gain: 1.05, chroma: 0.45 };
const skinOf = (sd: number) => (sd === 2 ? DARKG : sd === 5 ? GOLDG : COPPERG);

const far = (sd: number): HeroWindow => { const G = skinOf(sd); return { room: 'hotel', tint: G.a, lit: 0, litShare: 0, kelvin: 3000, seed: sd, reflect: G.refl, cell: [BAY * 2, FH], bars: [2, 1], frameColor: '#3c3230', grade: { gain: G.gain, chroma: G.chroma, steady: 0.2, bar: 0.07 } }; };
const floorOf = (h: number) => Math.round((h - SOF) / FH);
/** Floors in one repeat of the upper sheets, and the first floor they cover. */
const REP = 12, UP0 = 9;

/** The sheet over floor f of face sd, and the grid row that sheet shows there. */
function sheetAt(sd: number, f: number): [string, number, number] {
  const wrap = (x: number, n: number) => ((x % n) + n) % n;
  if (sd === 2 || sd === 5) return [sd === 2 ? 'hotD' : 'hotG', sd, wrap(f, REP)];
  if (f < 5) return sd === 1 ? ['hotS', 1, f] : ['hotW', 4, f];
  if (f < UP0) return ['hotM', 1, f];
  return sd === 1 ? ['hotU', 1, UP0 + wrap(f - UP0, REP)] : ['hotN', 3, UP0 + wrap(f - UP0, REP)];
}

/** LOD2: the lit rooms of the sheets, laid over dark glazing. */
function farSkin(k: Kit, p: Patch, s0: number, s1: number, h0: number, h1: number, sd: number) {
  clip(k, p, s0, h0, s1, h1, far(sd));
  const rows = Math.max(1, Math.round((h1 - h0) / FH)), fh = (h1 - h0) / rows, G = skinOf(sd);
  for (let r = 0; r < rows; r++) {
    const y = h0 + r * fh, f = floorOf(y), [, face, row] = sheetAt(sd, f);
    const stag = sd === 2 || (f < 5 && sd !== 5), n = Math.max(1, Math.round((s1 - s0) / (stag ? 2.5 : 3.5))), w = (s1 - s0) / n;
    for (let g = 0; g < n; g++) {
      const on = roomLevel(row, g, face); if (!on) continue;
      const c = s0 + g * w + w * 0.3;
      clip(k, p, c, y + fh * 0.36, c + w * 0.4, y + fh * 0.8, { room: 'hotel', tint: G.a, lit: on, kelvin: 3000, seed: sd * 3000 + f * 30 + g, depth: 5, reflect: G.refl, mullion: false }, 0.3);
    }
  }
}

/** Curtain wall in photographic sheets: staggered panes below the knee, regular rooms above, dark and gold strips on the east. */
function skin(k: Kit, p: Patch, s0: number, s1: number, h0: number, h1: number, sd: number, rich: boolean) {
  if (s1 - s0 < 0.05 || h1 - h0 < 0.05) return;
  if (k.far) { farSkin(k, p, s0, s1, h0, h1, sd); return; }
  const G = skinOf(sd), L = s1 - s0;
  if (sd === 2 || sd === 5) {
    k.m.use(photo(sheetAt(sd, 0)[0], G.a, GAIN.hotel));
    const o = sd === 2 ? 0 : TD - K0, span = sd === 2 ? TD - K1 : E.len - (TD - K0);
    tiled(k, p, s0, h0, s1, h1, o, SOF - REP * FH, 7.8 / span);
    return;
  }
  if (h1 <= TOP + 0.01) {
    const south = sd === 1, W = south ? 21.2 : 22.4;
    k.m.use(photo(sheetAt(sd, 0)[0], G.a, GAIN.hotel));
    sheetOn(k, p, s0, h0, s1, h1, (s, h) => [(s - (south ? s0 : 0)) / (south ? L : W), (h - SOF) / (TOP - SOF)]);
    if (!k.near || !rich) return;
    const nb = Math.max(2, Math.round(W / 1.25)), bw = L / nb;
    k.use(M.mullH);
    for (let i = 2; i < nb; i += 2) post(k, p, s0 + i * bw, h0, h1, 0.05, 0.06);
    for (let r = 1; r < 5; r++) { const y = SOF + r * FH; beam(k, p, Math.max(s0, p.l(y)), y, Math.min(s1, p.r(y)), y, 0.08, 0.08); }
    return;
  }
  const full = sd === 4 ? Wf.len : S.len, n = Math.max(1, Math.round(full / 3.5)), ks = (n / 6) * 21.2 / full, gain = GAIN.hotel * (rich ? 1 : 0.85);
  const mid = TOP + (UP0 - 5) * FH;
  if (h0 < mid - 0.01) {
    k.m.use(photo('hotM', G.a, gain));
    sheetOn(k, p, s0, h0, s1, Math.min(h1, mid), (s, h) => [(s * ks) / 21.2, (h - TOP) / (mid - TOP)]);
  }
  if (h1 > mid + 0.01) {
    k.m.use(photo(sheetAt(sd, UP0)[0], G.a, gain));
    tiled(k, p, s0, Math.max(h0, mid), s1, h1, 0, mid, ks);
  }
  if (!k.near || !rich || h0 > TOP + 1) return;
  const top = Math.min(h1, h0 + FH * 6), rw = full / n;
  k.use(M.mullH);
  for (let i = 1; i < n; i++) post(k, p, i * rw, h0, top, 0.08, 0.12);
  for (let r = 0; r <= 6; r++) { const y = h0 + r * FH; if (y <= top + 0.01) beam(k, p, s0, y, s1, y, 0.08, 0.08); }
}
const wall = (k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, sd: number, rich = true) => skin(k, patch(f, s0, s1), s0, s1, h0, h1, sd, rich);

/** Glazed back of a void, with floor lines. */
function inner(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, sd: number, lit = 0.3) {
  for (let y = h0, i = 0; y < h1 - 0.1; y += FH, i++)
    glaze(k, f, s0, y, s1, Math.min(h1, y + FH), d, mapped('lobby', sd + i, lit, { tint: '#4a3e3a', kelvin: 3000, reflect: 0.5, grade: { gain: 0.6, steady: 0.3, recess: [0, 0.6] } }), { bay: BAY, rows: [y + 0.9], frame: M.mullH, per: 2, vary: 0.6 });
}
function rail(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d = -0.15) {
  if (k.far) return;
  k.use(M.clear); k.rect(f, s0, h, s1, h + 1.1, d);
  k.use(M.steel); k.box(f, s0, h + 1.1, d - 0.03, s1, h + 1.15, d + 0.03, 63);
}
function bed(k: Kit, s0: number, d0: number, s1: number, d1: number, h: number) {
  if (k.far) return;
  k.use(M.cortenE); k.box(F, s0, h, d0, s1, h + 0.6, d1, 31);
  if (!k.near) return;
  const along = s1 - s0 > d1 - d0, L = along ? s1 - s0 : d1 - d0;
  for (let t = 0.7, i = 0; t < L - 0.5; t += 1.3, i++) {
    const s = along ? s0 + t : (s0 + s1) / 2, d = along ? (d0 + d1) / 2 : d0 + t;
    k.inst(`shrub${i % 3}`, F, s, h + 0.6, d, (q, L2) => shrub(q, L2, 0, 0, 0, 0.75, 0.9 + (i % 3) * 0.2, i % 3));
  }
}

function lower(k: Kit) {
  // South and north faces, cut by the leaning west side.
  skin(k, { f: S, l: (h) => west(h) - T0, r: flat(S.len), d: flat(0) }, 0, S.len, SOF, TOP, 1, true);
  const north: Patch = { f: N, l: flat(0), r: (h) => T1 - west(h), d: flat(0) };
  skin(k, north, 0, N.len, SOF, V0, 3, false); skin(k, north, T1 - VS, N.len, V0, TOP, 3, false);
  const lean: Patch = { f: Wf, l: flat(0), r: flat(Wf.len), d: (h) => T0 - west(h) };
  skin(k, lean, 0, Wf.len, SOF, TOP, 4, true);
  wall(k, E, 0, TD - K1, SOF, TOP, 2);
  wall(k, E, TD - K0, E.len - VD, -0.5, TOP, 5); wall(k, E, E.len - VD, E.len, -0.5, V0, 5);
}

function shaft(k: Kit) {
  const cs = CS - T0, ka = TD - K1, kb = TD - K0;
  // South.
  wall(k, S, 0, S.len, TOP, C0, 1); wall(k, S, 0, cs, C0, C1, 1); wall(k, S, 0, S.len, C1, TT, 1);
  // East.
  wall(k, E, 0, ka, TOP, C0, 2); wall(k, E, 0, ka, C1, TT, 2);
  wall(k, E, kb, E.len - VD, TOP, V1, 5); wall(k, E, kb, E.len, V1, TT, 5);
  // North and west.
  wall(k, N, T1 - VS, N.len, TOP, V1, 3, false); wall(k, N, 0, N.len, V1, TT, 3, false);
  wall(k, Wf, 0, Wf.len, TOP, TT, 4, false);
  strip(k, ka, kb);
}

function strip(k: Kit, a: number, b: number) {
  const rec = k.far ? 0 : 0.35, g = 0.3;
  if (k.far) { k.use({ ...M.copper, sculpt: undefined, glow: 0.05, glowColor: '#ffe8d8' }); k.rect(E, a + g, -0.5, b - g, TT, -rec); }
  else { k.m.use(photo('cop', COPPER, GAIN.copper, { wash: [k.g + 12, 40] })); tiled(k, patch(E, a + g, b - g, -rec), a + g, -0.5, b - g, TT, a + g, -0.5); }
  if (k.far) { k.rect(E, a, -0.5, b, TT, 0); return; }
  k.use(M.copperE); k.side(E, a + g, -rec - 0.3, -rec, -0.5, TT, -1); k.side(E, b - g, -rec - 0.3, -rec, -0.5, TT, 1);
  k.use({ ...M.copperE, ao: 0.6 }); k.rect(E, a, -0.5, a + g, TT, -rec - 0.3); k.rect(E, b - g, -0.5, b, TT, -rec - 0.3);
  k.side(E, a, -rec - 0.3, 0, -0.5, TT, 1); k.side(E, b, -rec - 0.3, 0, -0.5, TT, -1);
}

function voids(k: Kit) {
  // Terrace over the podium on the north side.
  const d = TB + VD, L = T1 - VS;
  inner(k, N, 0, L, V0, V1, -VD, 40);
  inner(k, across(N, L, -VD, VD, -1), 0, VD, V0, V1, 0, 45, 0.2);
  soffit(k, F, VS, TB, T1, d, V1, true);
  k.use(M.timberD); k.floor(F, VS, TB, T1, d, V0);
  rail(k, N, 0, L, V0); rail(k, E, E.len - VD, E.len, V0);
  for (const s of [VS + 4, VS + 12]) column(k, F, s, TB + 1.8, 0.5, V0, V1, M.colH);
  bed(k, VS + 0.6, TB + 0.4, T1 - 0.6, TB + 1.1, V0);
  // Crown opening at the south-east corner.
  const cs = CS - T0, ka = TD - K1;
  inner(k, S, cs, S.len, C0, C1, -ka, 50, 0.35);
  inner(k, across(S, cs, -ka, ka, 1), 0, ka, C0, C1, 0, 55, 0.2);
  soffit(k, F, CS, K1, T1, TD, C1, true);
  // Close the gap behind the recessed copper strip.
  k.use(M.copperE); k.box(F, T1 - 0.8, C0, K1 - 0.2, T1, C1, K1 + 0.05, 1 | 8);
  k.use(M.timberD); k.floor(F, CS, K1, T1, TD, C0);
  rail(k, S, cs, S.len, C0); rail(k, E, 0, ka, C0);
  k.use(M.copperE); k.box(F, T1 - 0.9, C0, TD - 0.9, T1, C1, TD, 15);
  bed(k, CS + 0.5, TD - 1.3, T1 - 1.3, TD - 0.5, C0);
}

/** Projecting glass boxes near the crown. */
function glassBox(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, out: number, sd: number) {
  const t = 0.5;
  k.use(paint('#b8a898', { rough: 0.5, metal: 0.2 }));
  k.box(f, s0, h0, 0, s1, h0 + t, out, 61); k.box(f, s0, h1 - t, 0, s1, h1, out, 61);
  k.box(f, s0, h0 + t, 0, s0 + t, h1 - t, out, 13); k.box(f, s1 - t, h0 + t, 0, s1, h1 - t, out, 13);
  glaze(k, sub(f, s0 + t, s1 - t, out - 0.3), 0, h0 + t, s1 - s0 - 2 * t, h1 - t, 0, mapped('lobby', sd, 0.4, { tint: '#3a4a56', kelvin: 3200, reflect: 0.6, grade: { gain: 1.1, steady: 0.4 } }), { bay: 1.6, per: 3, cheap: true });
}

function extras(k: Kit) {
  glassBox(k, N, 3, 17, TT - 2.6 * FH, TT - 1.2 * FH, 2.4, 61);
  glassBox(k, Wf, 6, 20, C0 + 1, C1 - 0.5, 2.2, 62);
  // Roof.
  k.use(M.deckH); k.floor(F, T0, TB, T1, TD, TT - (k.far ? 0 : 1.5));
  if (!k.far) {
    k.use(M.copperE);
    for (const g of [S, E, N, Wf]) { k.box(g, 0, TT - 1.5, -0.3, g.len, TT, 0, 18); }
    k.use(M.plant); k.box(F, 83, TT - 1.5, -20, 93, TT - 0.2, -10, 31);
  }
  // Lit edges up the south-west corner, either side of the copper strip and around the crown opening.
  k.use(lamp('#f4f0ff', 1.6, '#4a3c36'));
  const ew = k.far ? 0.5 : 0.22, eo = k.far ? 0.4 : k.near ? 0.08 : 0.2, cs = CS - T0;
  k.box(F, T0 - eo, TOP, TD - ew, T0 + ew, TT, TD + eo, 13 | 2);
  k.rect(S, cs, C1 - ew, S.len, C1, eo); k.rect(S, cs - ew, C0, cs, C1, eo);
  for (const x of [TD - K1, TD - K0]) k.rect(E, x - ew / 2, TOP, x + ew / 2, TT, eo);
}

function logo(k: Kit) {
  const c = (TD - K1) / 2, y = TOP - 4.6;
  if (k.far) { k.use(M.letters); k.rect(E, c - 1.2, y + 0.9, c + 1.6, y + 3, 0.4); return; }
  k.use(M.letters);
  k.slab(E, [[c - 0.6, y + 3.0], [c + 0.25, y + 3.0], [c + 2.3, y + 0.9], [c + 1.4, y + 0.9]], 0.08, 0.35);
  k.slab(E, [[c - 0.35, y + 2.15], [c + 0.1, y + 1.7], [c - 0.9, y + 0.9], [c - 1.8, y + 0.9]], 0.08, 0.35);
  if (k.near) k.letters('clan', E, c + 0.2, y, 0.08, 0.15, M.letters, 0.8);
  else k.sign(E, c - 2.6, y - 0.4, c + 3, y + 0.4, 0.1, 'THE CLAN', '#e0dcd6', 1);
}

export function tower(k: Kit) { lower(k); shaft(k); voids(k); extras(k); logo(k); }
