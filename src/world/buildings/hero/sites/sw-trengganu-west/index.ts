// Royal at Chinatown, 18–30 Trengganu Street: one conserved three-storey block between Smith and Temple Streets.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import { defineHero, type HeroBuilding, type HeroFrame, type HeroSurface } from '../../api';
import { attic, eaves, elevation, gable, type Bay } from './facade';
import { arcade, banner, beamPipe, blade, canopy, hotelBlade, shop, yumcha, type Shop } from './ground';
import { F, Kit, turn, type Hole } from './kit';
import { ATTIC, board, CEIL, CORNER, DARK, L2, L3, lamp, paint, PAV, PIPE, PLASTER_ROUGH, shade, STEP, TOP, U0, U1, UNIT, V0, V1, WAY, worn } from './look';
import { ac, bin, crates, meter } from './props';
import { roof } from './roof';

const none = { name: '', board: '#808080' as Hex, ink: '#808080' as Hex, sign: 'none' as const };
const GREY: Hex = '#8e9298';
// South to north along Trengganu Street.
const FRONT: Shop[] = [
  { ...none, kind: 'souvenir', seed: 11, awning: GREY },
  { kind: 'antique', name: '中藝', board: '#2a2a2e', ink: '#c4a86c', seed: 12, serif: true, plaque: 1.3 },
  { kind: 'dollar', name: 'DOLLAR & MORE', board: '#8a4a5e', ink: '#ece4e4', seed: 13, condensed: true, awning: '#a8a8a6', reach: 1.0 },
  { ...none, kind: 'gifts', seed: 14, awning: '#a4a4a2', reach: 1.0 },
  { kind: 'antique', name: 'AUSPICE LUXURY', board: '#4a4e6a', ink: '#e2dcd0', seed: 15, serif: true, awning: '#9a9ca0', reach: 1.0 },
  { kind: 'gifts', name: 'WOW', board: '#a88a48', ink: '#eeeae2', seed: 16, awning: '#a8a8a6', reach: 1.0 },
  { kind: 'mart', name: '思家客', sub: 'SCARLETT', board: '#2e4a8a', ink: '#6a90e0', seed: 17, awning: '#b4b2ae', reach: 1.0 },
];
const SMITH_AWNING = { awning: '#a8764e' as Hex, stripe: '#c0a080' as Hex, run: true, band: 0.16 };
const DARK_VALANCE = { vbg: '#3e3432' as Hex, vink: '#c8a0a4' as Hex };
// From the corner westward along Smith Street; the stair and the cosmetics shop share the second bay.
const SMITH: Shop[] = [
  { ...none, ...SMITH_AWNING, kind: 'souvenir', seed: 21, valance: '全美香水与化妆品', vbg: '#b89a48', vink: '#8e3a30' },
  { ...none, ...SMITH_AWNING, ...DARK_VALANCE, kind: 'stair', seed: 22, valance: '(免税店)' },
  { ...none, ...SMITH_AWNING, ...DARK_VALANCE, kind: 'cosmetics', seed: 23, valance: 'BONJOUR COSMETICS' },
  { ...none, kind: 'gifts', seed: 24, awning: '#b08a68', stripe: '#c8b8a4' },
  { kind: 'antique', name: 'CONG YI ANTIQUE HOUSE', board: '#3a2e26', ink: '#c8ac70', seed: 25, serif: true },
];
const TEMPLE_AWNING = { awning: '#4a3638' as Hex, stripe: '#7e6e6a' as Hex, reach: 1.7, band: 0.15 };
// From the corner westward along Temple Street.
const TEMPLE: Shop[] = [
  { ...none, ...TEMPLE_AWNING, kind: 'fruit', seed: 31, from: 1.6 },
  { ...TEMPLE_AWNING, kind: 'dine', name: 'Yum Cha', sub: 'Restaurant', board: '#e2ded8', ink: '#3a3434', seed: 32, sign: 'beam' },
  { kind: 'hotel', name: 'REST CHINATOWN HOTEL', board: '#4a403a', ink: '#c8b080', seed: 33, sign: 'beam', condensed: true },
  { ...none, kind: 'ramp', seed: 34 },
];

/** Condensers turned to face Temple Street on a frame at the end of the lane. */
function laneStack(k: Kit, f: HeroFrame) {
  for (const [y, n] of [[L2 + 0.5, 4], [L3 + 0.6, 3]]) {
    for (let j = 0; j < n; j++) {
      const x = 1.6 + j * 0.75;
      ac(k, turn(f, x, 1.15, -90), 0, y, j % 2 ? '#bcbab4' : '#c8c6c0');
      k.use(DARK); k.box(f, x - 0.5, y - 0.08, 0, x - 0.44, y - 0.02, 1.2, 62);
      k.beam(k.p(f, x - 0.47, y - 0.8, 0), k.p(f, x - 0.47, y - 0.06, 1.0), 0.05);
    }
    k.use(DARK); k.box(f, 1.0, y - 0.08, 1.14, 1.6 + (n - 1) * 0.75, y - 0.02, 1.2, 63);
  }
}

/** Service wall on the back lane; s=0 is the Temple Street end. */
function lane(k: Kit, f: HeroFrame) {
  const r = new Rng(77);
  const grey: HeroSurface = { mat: 'louvre', tint: '#8e908e', metal: 0.2, scale: 1.2, wear: 0.45, rough: 0.65 };
  if (!k.near) { k.use(PLASTER_ROUGH); k.rect(f, 0, -0.5, f.len, TOP + 0.2); return; }
  for (let i = 0; i < 7; i++) {
    const x = i * UNIT, holes: Hole[] = [[x + 2.2, 0.1, x + 4.8, 2.9]];
    if (i === 0) holes.push([0, -0.5, WAY, CEIL]);
    const wall = { ...PLASTER_ROUGH, tint: shade(PLASTER_ROUGH.tint!, r.pick([0.97, 1, 1.02])), wear: r.pick([0.45, 0.55, 0.7]) };
    k.use(wall); k.wall(f, x, -0.5, x + UNIT, TOP + 0.2, 0, holes);
    k.reveal(f, x + 2.2, 0.1, x + 4.8, 2.9, -0.15, 0);
    k.use({ ...grey, tint: r.pick<Hex>(['#8e908e', '#868886', '#969894']) }); k.rect(f, x + 2.2, 0.1, x + 4.8, 2.9, -0.15);
    k.use(paint('#848684')); k.box(f, x + 3.45, 0.1, -0.15, x + 3.55, 2.9, -0.1, 13); k.box(f, x + 2.2, 1.4, -0.15, x + 4.8, 1.5, -0.1, 49);
    const tone = () => r.pick<Hex>(['#c8c6c0', '#bcbab4', '#d0cec6']);
    // Condensers stacked on a steel frame.
    if (i > 0) {
    const cols = 3, rows = 2, y0 = i % 2 ? L3 + 0.4 : L2 + 0.6, x0 = x + 0.7;
    for (let row = 0; row < rows; row++) for (let j = 0; j < cols; j++) ac(k, f, x0 + j * 1.15, y0 + row * 1.0, tone());
    k.use(DARK);
    for (let j = 0; j <= cols; j++) k.box(f, x0 - 0.15 + j * 1.15, y0 - 0.2, 0.48, x0 - 0.1 + j * 1.15, y0 + rows, 0.53, 15);
    for (let row = 0; row <= rows; row++) k.box(f, x0 - 0.15, y0 - 0.1 + row, 0.48, x0 - 0.1 + cols * 1.15, y0 - 0.05 + row, 0.53, 51);
    } else laneStack(k, f);
    k.use(PIPE); k.post(f, x + 6.0, 0.1, 0.06, 0, TOP, 8, 0.06, false);
    k.use(paint('#b4b2ac')); k.rod(k.p(f, x, 3.6, 0.05), k.p(f, x + UNIT, 3.6, 0.05), 0.025, 4); k.rod(k.p(f, x, 3.7, 0.05), k.p(f, x + UNIT, 3.7, 0.05), 0.02, 4);
    if (i % 3 === 2) meter(k, f, x + 0.8, 1.1, 0.8, 0.9);
    if (i % 3 === 1) { k.use({ ...grey, tint: '#5a5c5c' }); k.box(f, x + 0.8, 2.4, 0, x + 1.6, 3.0, 0.08, 61); }
    if (i % 2 === 0) { k.use(lamp('#ffe0b8', 0.6)); k.box(f, x + 3.4, 3.2, 0, x + 3.6, 3.32, 0.15, 61); k.light(k.p(f, x + 3.5, 3.0, 0.8), '#ffe0b8', 0.4, 6); }
  }
  k.use(worn(PLASTER_ROUGH, 0.6));
  k.box(f, 0, L2 - 0.1, 0, f.len, L2 + 0.08, 0.08, 49); k.box(f, 0, L3 - 0.1, 0, f.len, L3 + 0.08, 0.08, 49);
  for (const s of [5.1, 23.7, 24.5]) bin(k, f, s, 0, 0.3);
  crates(k, f, 8.2, 0, 0.2, 3, r); crates(k, f, 33.0, 0, 0.2, 2, r);
}

function streetSign(k: Kit, f: HeroFrame, s: number, text: string) {
  k.use(DARK); k.box(f, s, L2 - 0.62, 0, s + 1.3, L2 - 0.34, 0.03, 61);
  k.use(board('#e4e2dc')); k.rect(f, s + 0.02, L2 - 0.6, s + 1.28, L2 - 0.36, 0.035);
  k.sign(f, s + 0.08, L2 - 0.56, s + 1.22, L2 - 0.4, 0.045, text, '#222222', 0.1);
}

function build(k: Kit) {
  const front = F(U1, V0, U1, V1), temple = F(U1, V1, U0, V1), back = F(U0, V1, U0, V0), smith = F(U0, V0, U1, V0);
  const len = smith.len, fb = (len - CORNER) / 3, W1 = 2.4, W2 = 5.7, BAY = len - CORNER, SPLIT = BAY - 2.1;

  const fbays: Bay[] = Array.from({ length: 7 }, (_, i) => (i === 0 || i === 6 ? { s0: i * UNIT, s1: (i + 1) * UNIT, n: 3, top: ATTIC, flank: true } : { s0: i * UNIT, s1: (i + 1) * UNIT, n: 3, arch: true }));
  elevation(k, { f: front, bays: fbays, seed: 1, wrap0: true, wrap1: true, open: 0.2 });
  const sbays: Bay[] = [...Array.from({ length: 3 }, (_, i) => ({ s0: i * fb, s1: (i + 1) * fb, n: 2, low: [[0, 0], [0, 0], [2, 2]][i] })), { s0: BAY, s1: len, n: 2, at: [len - W2, len - W1], up: [len - PAV, len], low: [2, 2] }];
  elevation(k, { f: smith, bays: sbays, seed: 2, wrap1: true, open: 0.25, side: true });
  const tbays: Bay[] = [{ s0: 0, s1: CORNER, n: 2, at: [W1, W2], up: [0, PAV], low: [0, 2] }, ...Array.from({ length: 3 }, (_, i) => ({ s0: CORNER + i * fb, s1: CORNER + (i + 1) * fb, n: 2, low: [[0, 2], [2, 0], [2, 0]][i] }))];
  elevation(k, { f: temple, bays: tbays, seed: 3, wrap0: true, open: 0.2, lit: 0.4, side: true });
  attic(k, front, 0, UNIT); attic(k, front, 6 * UNIT, 7 * UNIT);
  gable(k, smith, len - PAV, len); gable(k, temple, 0, PAV);
  eaves(k, front, UNIT, 6 * UNIT); eaves(k, smith, -0.75, len - PAV); eaves(k, temple, PAV, len + 0.75); eaves(k, back, 0, back.len);

  // Ground floor.
  arcade(k, front, [1, 2, 3, 4, 5, 6].map((i) => i * UNIT), { corner1: true, seed: 1 });
  arcade(k, smith, sbays.slice(1).map((b) => b.s0), { corner1: true, seed: 2 });
  arcade(k, temple, tbays.slice(1).map((b) => b.s0), { corner0: true, seed: 3 });
  FRONT.forEach((u, i) => shop(k, front, i * UNIT, (i + 1) * UNIT, u, i === 0 ? { left: WAY, openLeft: 4.4, depth: 6.5 } : i === 6 ? { right: WAY } : {}));
  const spans = [[BAY, len], [SPLIT, BAY], [2 * fb, SPLIT], [fb, 2 * fb], [0, fb]];
  SMITH.forEach((u, i) => shop(k, smith, spans[i][0], spans[i][1], u, i === 0 ? { right: WAY, join: true } : {}));
  TEMPLE.forEach((u, i) => { const b = tbays[i]; shop(k, temple, b.s0, b.s1, u, i === 0 ? { left: WAY, depth: 4.5 } : { depth: 5 }); });
  canopy(k, front, 0.1, UNIT, 0.5, '#4c4e52', 0.2); canopy(k, front, UNIT, front.len - 0.1, 1.1, '#4c4e52', 0.2);
  canopy(k, smith, 2 * fb, len, 0.5, '#6a5044', 0.2);
  beamPipe(k, temple, 3.2, CORNER);
  // Close the walkway end at the Smith Street corner of the back lane; the Temple Street end stays open.
  k.use(worn(PLASTER_ROUGH, 0.7));
  k.side(smith, 0.02, STEP, CEIL, -WAY, 0, 1);
  if (!k.near) k.side(temple, len - 0.02, STEP, CEIL, -WAY, 0, -1);

  lane(k, back);
  roof(k);

  yumcha(k, smith, BAY - 0.25, L3 - 1.9);
  yumcha(k, front, front.len - 0.4, L2 - 0.2, true);
  yumcha(k, temple, tbays[3].s0 + 0.2, L2 + 0.4, true);
  hotelBlade(k, smith, fb, L2 + 1.0);
  if (!k.far) { banner(k, temple, W2 + 0.3); banner(k, temple, (tbays[2].s0 + tbays[2].s1) / 2 - 1.175 + 0.3); }
  if (k.near) {
    streetSign(k, front, 0.8, 'TRENGGANU ST'); streetSign(k, smith, len - 2.1, 'SMITH ST');
    blade(k, back, 2.0, 2.9, 3.8, 0.8, '#e4e2dc', '#2e2a28', 'Yum Cha', { d0: 0.2, sub: 'Level 2' });

    k.light(k.p(front, 3, 3.0, 1.0), '#ffe2c4', 0.8, 10, { live: true });
    k.light(k.p(smith, len - 12, 3.0, 1.0), '#ffe6d0', 0.8, 10, { live: true });
    k.light(k.p(front, 15.5, 3.0, 1.2), '#ffdcb8', 0.8, 10, { live: true });
    const spill: [HeroFrame, number, Hex][] = [[smith, 3, '#ffead6'], [front, 27.9, '#fff0e0'], [front, 40.3, '#f0f0f4'], [temple, 5, '#ffead6'], [temple, 15, '#ffead6'], [back, 15.9, '#ffe6cc']];
    for (const [f, s, c] of spill) k.light(k.p(f, s, 3.0, 1.2), c, 0.9, 9, { spill: true });
  }
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-trengganu-west',
  replaces: ['w172768783', 'w172769648', 'w172768911', 'w172768999', 'w172769053', 'w172769108', 'w172769166'],
  build(c) { build(new Kit(c.m, c.lod, c.b[0]?.groundY ?? 4)); },
})];
