import { at, frameOn, type HeroFrame, type HeroSurface } from '../../api';
import { ALL, bays, bevel, CANOPY, CLEAR, DARK, EAST, FRAME, frames, GLASS_TINT, bulb, inner, lamp, leaves, ledge, LOBBY_H, louvres, mix2, P2, RIBBON0, RIBBON1, rngOf, SHAFT0, SHELL, STONE, STONE_D, STONE_L, TOWER, y3, type K } from './kit';
import { cladGrid } from './look';
import { doors, planter, shell, unit } from './rooms';
import { emblem } from './tower';

export const CANOPY_H = 6.6, EAST_H = 14;
const WARM = '#ffd9ad';

/** Coursed granite cladding over a solid stretch of wall. */
export function clad({ m, lod }: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d = 0) {
  if (s1 - s0 < 0.05 || h1 - h0 < 0.05) return;
  if (lod === 2) { m.use(STONE); m.rect(f, s0, h0, s1, h1, d); return; }
  cladGrid(m, f, s0, h0, s1, h1, d, 'wall', 1.5, 1.0, 0);
}

export function base(k: K) {
  const { m, g, lod } = k, F = frames(TOWER), top = g + SHAFT0;
  entrance(k, F[1], 1, 13, true);
  entrance(k, F[4], 4, 8, false);
  // Faces hidden by the podiums: close the stretch above them.
  m.use(STONE);
  for (const i of [0, 5]) m.rect(F[i], 0, g + 10, F[i].len, top);
  for (const i of [2, 3]) {
    clad(k, F[i], 0, F[i].len, g + EAST_H - 0.5, top);
  }
  if (lod === 0) { m.use(STONE_D); m.rect(F[0], 0, g, F[0].len, g + 10); }
  canopy(k);
  east(k);
}

function entrance(k: K, f: HeroFrame, face: number, depth: number, main: boolean) {
  const { m, g, lod } = k, top = g + SHAFT0, fl = g + 0.3, rec = -1.4, B = bays(f, face);
  // The north side opens in two bays under the shaft bays; the south side opens wide under the canopy.
  const head = g + (main ? CANOPY_H : LOBBY_H), r0 = g + RIBBON0 - (main ? 1.2 : 0), r1 = r0 + (RIBBON1 - RIBBON0);
  const s0 = main ? 1.6 : B[0][0], s1 = main ? f.len - 1.6 : B[1][1];
  // Ribbon windows above the openings, then solid granite carrying the emblem.
  const R: [number, number][] = main ? [[s0, s1]] : B;
  const cuts = [0, ...R.flat(), f.len];
  clad(k, f, 0, f.len, head, r0); clad(k, f, 0, f.len, r1, top);
  for (let c = 0; c < cuts.length; c += 2) clad(k, f, cuts[c], cuts[c + 1], r0, r1);
  clad(k, f, 0, s0, g, head); clad(k, f, s1, f.len, g, head);
  const rd = lod === 2 ? 0.1 : -0.2;
  R.forEach(([a, b], i) => {
    if (lod < 2) { m.use(STONE_D); m.reveal(f, a, r0, b, r1, rd, 0); }
    const n = main ? 4 : 2;
    for (let j = 0; j < n; j++) {
      const q = i * n + j;
      m.pane(f, a + ((b - a) * j) / n, r0, a + ((b - a) * (j + 1)) / n, r1, rd, { room: 'meeting', tint: GLASS_TINT, lit: q % 2 ? 0.7 : 0, kelvin: 3500, blind: [0.3, 0.8, 0.8, 0.5][q], seed: 900 + q, reflect: 0.5, photo: 'office' });
    }
    if (lod === 0) {
      const np = Math.round((b - a) / 1.35);
      m.use(FRAME); for (let j = 1; j < np; j++) { const s = a + ((b - a) * j) / np; m.box(f, s - 0.04, r0, rd, s + 0.04, r1, rd + 0.1, SHELL); }
      m.use(STONE_L); ledge(m, f, a, b, r0 - 0.12, r0, rd, 0.08);
    }
  });
  emblem(k, f, main ? 3.4 : f.len - 2.1, g + (main ? 14.3 : 15.0), 5.2);
  if (lod === 0) m.light({ pos: at(f, (s0 + s1) / 2, g + 4.5, 2.5), color: WARM, intensity: 0.5, range: 14, live: main });
  // Pier between the two north openings.
  if (!main) {
    const [p0, p1] = [B[0][1], B[1][0]];
    clad(k, f, p0, p1, g, head, lod === 2 ? 0.2 : 0);
    if (lod < 2) { m.use(STONE_D); m.box(f, p0, g, rec, p1, head, 0, 4 | 8); }
  }
  if (lod > 0) {
    const d = lod === 2 ? 0.1 : rec;
    if (lod === 1) { m.use(STONE_D); m.reveal(f, s0, g, s1, head, d, 0); }
    m.pane(f, s0, g, s1, head, d, { room: 'lobby', lit: 1, kelvin: 3200, depth, seed: main ? 3 : 5, tint: '#a8b0a8', reflect: 0.2, cell: [6, head - g], litShare: 1 });
    return;
  }
  m.use(STONE_D); m.reveal(f, s0, g, s1, head, rec, 0);
  // Steps up to the lobby.
  m.use({ mat: 'granite', tint: '#8d847a' });
  m.box(f, s0, g - 0.3, rec, s1, g + 0.15, 0.8, 1 | 16 | 4 | 8);
  m.box(f, s0, g + 0.15, rec, s1, fl, 0.35, 1 | 16 | 4 | 8);
  lobby(k, f, s0, s1, fl, head, rec, depth, main);
}

function lobby(k: K, f: HeroFrame, s0: number, s1: number, fl: number, head: number, d: number, depth: number, main: boolean) {
  const { m } = k, r = rngOf(main ? 77 : 78), e = d - depth, c = (s0 + s1) / 2, ceil = main ? fl + 9.5 : head;
  const I = inner;
  const jura = I('limestone', '#a89c88'), black: HeroSurface = { ...I('paint', '#26221f'), rough: 0.6 };
  shell(k, f, s0, s1, fl, ceil, d, depth, black, jura, I('plaster', '#6a625a'));
  // Inner face above the opening.
  if (ceil > head) { m.use(I('plaster', '#9a9084')); m.box(f, s0, head, d, s1, ceil, d + 0.1, 2); }
  // Frameless glass with fins and patch fittings.
  m.use(CLEAR); m.rect(f, s0, fl, s1, head, d);
  const n = Math.round((s1 - s0) / 1.8);
  for (let i = 1; i < n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    m.use({ mat: 'steel-brushed' });
    for (const h of [fl + 0.05, fl + 2.9, head - 0.15]) m.box(f, s - 0.09, h, d - 0.04, s + 0.09, h + 0.1, d + 0.04, 61);
  }
  m.use(DARK); m.box(f, s0, fl + 2.9, d - 0.06, s1, fl + 3.0, d + 0.04, 1 | 16 | 32);
  if (main) {
    doors(m, f, c - 1.4, fl, d); doors(m, f, c + 1.4, fl, d);
    m.use(DARK); m.box(f, c - 2.8, fl + 3.0, d, c + 2.8, fl + 3.15, d + 0.8, 61);
  } else for (const o of [-5.2, 5.2]) {
    doors(m, f, c + o, fl, d);
    m.use(DARK); m.box(f, c + o - 1.4, fl + 3.0, d, c + o + 1.4, fl + 3.15, d + 0.6, 61);
  }
  // Granite columns inside the glass.
  m.use({ ...I('granite', '#3a322c'), rough: 0.5 });
  for (const s of [s0 + 3, s1 - 3]) bevel(m, f, s - 0.6, fl, d - 2.2, s + 0.6, ceil, d - 1.0, 0.12, 0);
  // Bronze reveals between the dark wall panels.
  m.use(I('bronze', '#6a5238'));
  for (let s = s0 + 1.5; s < s1 - 0.5; s += 1.5) m.rect(f, s, fl, s + 0.03, ceil, e + 0.02);
  // Ceiling coves.
  m.use(bulb(WARM, 1.2));
  for (let q = d - 1.5; q > e + 1; q -= 3) m.box(f, s0 + 1, ceil - 0.06, q - 0.08, s1 - 1, ceil, q + 0.08, 1 | 2 | 32);
  // Backlit onyx on the side walls.
  for (const side of [0, 1]) for (let q = e + 1.5; q < d - 4; q += 2.6) {
    const s = side ? s1 - 0.08 : s0;
    for (let j = 0; j < 3; j++) { m.use({ mat: 'marble', tint: '#d8b080', glow: 0.25 + 0.08 * ((j + side) % 2), glowColor: '#ffc070', indoor: 0.8 }); m.box(f, s, fl + 0.6 + j * 1.2, q, s + 0.08, fl + 1.75 + j * 1.2, q + 2.0, 4 | 8 | 1); }
  }
  if (!main) {
    for (const t of [0.3, 0.7]) m.light({ pos: at(f, s0 + (s1 - s0) * t, fl + 4, d - depth / 2), color: WARM, intensity: 0.5, range: 14 });
    m.use({ mat: 'limestone', tint: '#8f8676', glow: 0.08, glowColor: '#ffe2c0', indoor: 0.8 }); m.rect(f, s0 + 1, fl + 0.5, s1 - 1, fl + 4.6, e + 0.05);
    m.use(I('marble', '#e0d8cc')); m.box(f, c - 2, fl, e + 2, c + 2, fl + 1.1, e + 2.8, 31);
    return;
  }
  for (const t of [0.25, 0.75]) for (const q of [0.3, 0.75]) m.light({ pos: at(f, s0 + (s1 - s0) * t, fl + 5.5, d - depth * q), color: WARM, intensity: 0.55, range: 18 });
  // Green wall over the concierge desk.
  const g0 = c - 6, g1 = c + 6;
  m.use(I('foliage', '#2c4e20')); m.rect(f, g0, fl + 1.2, g1, ceil - 0.4, e + 0.1);
  const greens = ['#3a6226', '#4a702c', '#2a4a22', '#58762e'];
  for (let i = 0; i < 70; i++) {
    const s = r.range(g0 + 0.5, g1 - 0.5), h = r.range(fl + 1.8, ceil - 1);
    m.use(I('foliage', greens[Math.floor(s * 0.6 + h * 0.8 + r.next()) % 4]));
    leaves(m, at(f, s, h, e + 0.3), 0.8, r, 14, 0.32, [1, 1, 0.6]);
  }
  m.use(bulb('#fff0d8', 1.3)); m.box(f, g0, ceil - 0.4, e + 0.6, g1, ceil - 0.3, e + 0.8, 1 | 32);
  m.use(I('marble', '#e6dfd2')); bevel(m, f, c - 3.5, fl, e + 2.4, c + 3.5, fl + 1.1, e + 3.3, 0.2, 16);
  m.use(bulb(WARM, 1)); m.rect(f, c - 3.2, fl + 0.05, c + 3.2, fl + 0.12, e + 3.31);
  // Turnstiles toward the lift lobby.
  m.use(I('paint', '#a0a4a6'));
  for (let i = 0; i < 4; i++) m.box(f, s0 + 0.8 + i * 0.9, fl, e + 4, s0 + 1.0 + i * 0.9, fl + 1.0, e + 5.4, 31);
  m.use({ mat: 'limestone', tint: '#bfb4a4', glow: 0.2, glowColor: '#ffe0b8', indoor: 0.8 }); m.rect(f, s0 + 0.6, fl, g0 - 0.6, fl + 3.5, e + 0.05);
  m.use(bulb('#9cc8ff', 0.5, '#6a90c0')); m.box(f, s1 - 3.2, fl + 1.2, d - 4.2, s1 - 0.6, fl + 2.8, d - 4.1, 1 | 4 | 8 | 16);
  // Lounge clusters.
  for (const [s, q] of [[s0 + 5.5, d - 5], [s1 - 6, d - 6.5]]) {
    m.use(I('fabric', '#8a7f70')); m.box(f, s - 2, fl, q - 1.5, s + 2, fl + 0.02, q + 1.5, 16);
    m.use(I('fabric', '#c9bba4'));
    m.box(f, s - 1.3, fl, q - 1.3, s + 1.3, fl + 0.42, q - 0.5, 31); m.box(f, s - 1.3, fl + 0.42, q - 1.3, s + 1.3, fl + 0.85, q - 1.1, 31);
    for (const o of [-1.7, 1.1]) m.box(f, s + o, fl, q - 0.2, s + o + 0.7, fl + 0.7, q + 0.6, 31);
    m.use(I('timber', '#5a3e2a')); m.box(f, s - 0.6, fl + 0.3, q - 0.1, s + 0.6, fl + 0.38, q + 0.6, ALL);
  }
  planter(k, f, s0 + 1, fl, d - 1.2, r, 1.3, true); planter(k, f, s1 - 1, fl, d - 1.2, r, 1.3, true);
}

function canopy({ m, g, lod }: K) {
  const y0 = g + CANOPY_H, y1 = y0 + 1.0, F = frames(CANOPY);
  const fascia: HeroSurface = { ...STONE, rough: 0.3 };
  const wood: HeroSurface = { mat: 'timber', tint: '#a8744c' };
  for (let i = 0; i < 3; i++) {
    const f = F[i]; m.use(fascia);
    if (lod === 0) { ledge(m, f, -0.04, f.len + 0.04, y0, y1, -0.3, 0.04, 0.06, false); m.use(DARK); m.box(f, 0, y0 + 0.12, 0.04, f.len, y0 + 0.16, 0.05, 1); }
    else m.rect(f, 0, y0, f.len, y1);
  }
  m.use(fascia); m.cap(CANOPY, y1);
  if (lod > 0) { m.use(wood); m.cap(CANOPY, y0, true); return; }
  m.use({ mat: 'timber', tint: '#6a4a32' }); m.cap(CANOPY, y0 + 0.16, true);
  // Timber slats running out from the wall, clipped to the trapezoid.
  const [a, b, c, d] = CANOPY, n = 64;
  for (let i = 1; i < n; i++) {
    const t = i / n, p = mix2(a, d, t), q = mix2(b, c, t), f = frameOn(p, q);
    m.use(i % 3 ? wood : { ...wood, tint: '#9c6a46' });
    m.box(f, 0, y0 + 0.06, -0.11, f.len - 0.25, y0 + 0.16, 0.11, 4 | 8 | 32);
  }
  m.use(lamp(WARM, 1.5));
  for (let i = 1; i < 8; i++) for (const v of [0.3, 0.7]) {
    const [x, z] = mix2(mix2(a, d, i / 8), mix2(b, c, i / 8), v);
    m.cap([[x - 0.12, z - 0.12], [x + 0.12, z - 0.12], [x + 0.12, z + 0.12], [x - 0.12, z + 0.12]], y0 + 0.04, true);
  }
  m.light({ pos: y3(mix2(mix2(a, d, 0.5), mix2(b, c, 0.5), 0.6), y0 - 0.5), color: WARM, intensity: 0.6, range: 10 });
}

/** Low granite wing in the wedge beside the Bank of China. */
function east(k: K) {
  const { m, g, lod } = k, F = frames(EAST), top = g + EAST_H;
  m.use('roof'); m.cap(EAST, top - (lod < 2 ? 0.8 : 0));
  for (const i of [0, 1]) {
    const f = F[i];
    if (i === 1) clad(k, f, 0, f.len, g, top); else { m.use(STONE_D); m.rect(f, 0, g, f.len, top); }
    if (lod < 2) { m.use(STONE_D); m.box(f, 0, top - 0.8, -0.4, f.len, top, 0, 2 | 16); }
  }
  const f = F[4], s0 = 1.5, s1 = 13, head = g + 5, d = lod === 2 ? 0.1 : -1.5;
  clad(k, f, 0, f.len, head, top); clad(k, f, 0, s0, g, head); clad(k, f, s1, f.len, g, head);
  if (lod < 2) { m.use(STONE_D); m.reveal(f, s0, g, s1, head, d, 0); m.box(f, 0, top - 0.8, -0.4, f.len, top, 0, 2 | 16); }
  unit(k, f, s0, s1, g + 0.05, head, d, { room: 'cafe', kelvin: 3000, glow: '#ffcf98', wall: '#b8a48a', floor: '#8a7a68', depth: 7 }, 41);
  const w0 = g + RIBBON0 - 1.2, w1 = g + RIBBON1 - 1.2;
  m.pane(f, s0, w0, 17, w1, 0.06, { room: 'office', tint: GLASS_TINT, lit: 0.6, kelvin: 4000, seed: 42, reflect: 0.5, cell: [3.9, 2.1], litShare: 0.4 });
  if (lod === 0) {
    m.use(STONE_L); ledge(m, f, s0 - 0.2, 17.2, w0 - 0.2, w0, 0, 0.3); ledge(m, f, s0 - 0.2, 17.2, w1, w1 + 0.2, 0, 0.3);
    m.use(FRAME); for (let s = s0; s <= 17.01; s += 1.55) m.box(f, s - 0.05, w0, 0, s + 0.05, w1, 0.18, SHELL);
    // Planted roof terrace.
    const r = rngOf(43);
    m.use({ mat: 'concrete', tint: '#6f6a64' }); m.box(f, 2, top - 0.8, -4, 16, top - 0.2, -2, 31);
    for (let s = 3; s < 16; s += 1.6) { m.use({ mat: 'foliage', tint: r.pick(['#3f6a2a', '#4d7a30']) }); leaves(m, at(f, s, top + 0.2, -3), 0.9, r, 18, 0.35); }
    m.use({ mat: 'aluminium', tint: '#8e9294' }); m.box(f, 3, top - 0.8, -16, 7, top + 0.8, -12, 31);
    m.use(DARK); const [x, z] = P2(f, 5, -14); m.cyl(x, z, 1.3, top + 0.8, top + 1.3, 12);
    // Service louvres on the blank stretch.
    m.use({ mat: 'concrete', tint: '#1c1b1a' }); m.rect(f, 15, g + 1, 20, g + 4, 0.03);
    m.use({ mat: 'louvre', tint: '#4a443e' }); louvres(m, f, 15, g + 1, 20, g + 4, 0.2, 0.2, 0.16);
    m.use(STONE_L); ledge(m, f, 0, f.len, top - 0.4, top, -0.4, 0.15, 0.05);
  }
}
