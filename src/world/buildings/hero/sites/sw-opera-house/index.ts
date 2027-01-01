// Former Lai Chun Yuen opera house (1887), 25 Trengganu Street, now Aura Opera House Chinatown, with 17 Trengganu Street.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import { defineHero, type HeroBuilding, type HeroFrame, type HeroSurface } from '../../api';
import { front } from './facade';
import { arcade, blade, canopy, shop, type Shop } from './ground';
import { F, Kit, type Hole } from './kit';
import { CEIL, CORRUGATED, CREAM_HEX, DARK, EAVE, L2, L3, lamp, paint, PIPE, PLASTER_ROUGH, roofAt, surf, TOP, TRIM, WAY, worn } from './look';
import { gableV, roof } from './roof';

const LU = 31.46, LV = 46.33, NU = 12.95, NV = 28.8, N17 = 38.2;

const FRUIT: Shop = { kind: 'fruit', name: 'ICHIBAN FRUITS', board: '#b09a50', ink: '#3a2a18', seed: 11, depth: 4.75 };
const SMITH: Shop[] = [
  FRUIT,
  { kind: 'lobby', name: '梨春園', sub: 'AURA OPERA HOUSE CHINATOWN', board: '#1e1a18', ink: '#d8b468', seed: 12, depth: 9, serif: true },
  { kind: 'snacks', name: '花生大王', sub: 'KING OF PEANUT', board: '#3e5044', ink: '#e6d8b8', seed: 13, depth: 7, serif: true },
  { kind: 'mart', name: '7-ELEVEN', board: '#e2e2de', ink: '#1f4a34', seed: 14, depth: 8 },
  { kind: 'cafe', name: 'CAFÉ MONOCHROME', board: '#e4e4e0', ink: '#1c1c1c', seed: 15, depth: 8 },
];
// Listed from the corner northward.
const TRENG: Shop[] = [
  { ...FRUIT, seed: 21 },
  { kind: 'gifts', name: 'ORCHID CHOPSTICKS', board: '#2e3e4c', ink: '#e6dcc8', seed: 22, depth: 7, serif: true },
  { kind: 'tailor', name: 'RAFFLES CREATION TAILOR', board: '#5c3430', ink: '#e8dcc4', seed: 23, depth: 7, awning: '#5c5854' },
  { kind: 'souvenir', name: 'LONG YAN TAN', board: '#8a3c34', ink: '#eadcc4', seed: 24, depth: 6, awning: '#6e6c68' },
];
const TEMPLE: Shop[] = [
  { kind: 'tcm', name: '国医堂', sub: 'G&G TCM', board: '#d8dee4', ink: '#3a5a84', seed: 31, depth: 7, serif: true },
  { kind: 'spa', name: 'LUXURY LIFESTYLE SPA', board: '#4a3c32', ink: '#e6d4bc', seed: 32, depth: 7, serif: true },
  { kind: 'entry', name: 'AURA OPERA HOUSE', board: '#dedcd6', ink: '#2a2a2a', seed: 33, depth: 6, serif: true },
];

function row(k: Kit, f: HeroFrame, shops: Shop[], rev = false, first: Parameters<typeof shop>[5] = {}) {
  const gw = f.len / shops.length;
  shops.forEach((u, i) => {
    const j = rev ? shops.length - 1 - i : i;
    shop(k, f, j * gw, (j + 1) * gw, u, i === 0 ? first : {});
  });
}

/** Service wall on the back lane; s=0 is the Smith Street end the race approaches. */
function lane(k: Kit, f: HeroFrame) {
  const r = new Rng(77), doors = [3.4, 9.5, 17, 25, 33, 40];
  const black: HeroSurface = { mat: 'louvre', tint: '#3a3634', metal: 0, scale: 0.8, wear: 0.3 };
  const frame = surf('timber-painted', '#2e2a28', { scale: 3, detail: 0.5, wear: 0.3 });
  const wins: Hole[] = [];
  for (let i = 0; i < 8; i++) for (const y of [L2 + 0.8, L3 + 0.7]) if (i === 0 || r.chance(0.7)) wins.push([3.4 + i * 5.4, y, 5.0 + i * 5.4, y + 2.1]);
  k.use(PLASTER_ROUGH);
  if (!k.near) {
    k.rect(f, 0, -0.5, f.len, L2);
    k.pane(f, 0, L2, f.len, TOP, 0, { room: 'home', lit: 0.4, kelvin: 3000, cell: [5.4, (TOP - L2) / 2], litShare: 0.15, frame: [0.7, 0.52], frameColor: PLASTER_ROUGH.tint, seed: 5 });
    return;
  }
  const holes: Hole[] = [...wins, ...doors.flatMap((s): Hole[] => [[s, 0.3, s + 1.6, 2.9], [s + 2.2, 0.8, s + 2.8, 2.9]])];
  k.use(worn(PLASTER_ROUGH, 0.9)); k.wall(f, 0, -0.5, f.len, 1.4, 0, holes);
  k.use(PLASTER_ROUGH); k.wall(f, 0, 1.4, f.len, TOP + 0.3, 0, holes);
  for (const [a, b, c, d] of holes) k.reveal(f, a, b, c, d, -0.2, 0);
  // Raised concrete kerb with drain grating.
  k.use(surf('concrete', '#8a867e', { wear: 0.8 })); k.box(f, 2.6, -0.5, 0, f.len - WAY, 0.3, 0.7, 29);
  k.use({ mat: 'louvre', tint: '#55585a', wear: 0.5 }); k.flat(f, 2.8, 0.3, f.len - WAY - 0.2, 0.6, 0.31);
  doors.forEach((s, i) => {
    k.use(frame); k.rect(f, s, 0.3, s + 1.6, 2.9, -0.2);
    k.use(black);
    for (const x of [s + 0.1, s + 0.88]) { k.rect(f, x, 0.45, x + 0.62, 1.5, -0.18); k.rect(f, x, 1.65, x + 0.62, 2.75, -0.18); }
    k.rect(f, s + 2.2, 0.8, s + 2.8, 2.9, -0.2);
    k.use(lamp('#ffd8a8', 0.9)); k.box(f, s + 0.7, 3.15, 0, s + 0.9, 3.28, 0.15, 61);
    if (i === 1 || i === 4) {
      k.use(CORRUGATED); k.slope(k.p(f, s - 0.5, 3.35, 1.1), k.p(f, s + 2.1, 3.35, 1.1), k.p(f, s + 2.1, 3.75, 0), k.p(f, s - 0.5, 3.75, 0));
      k.quadT(k.p(f, s - 0.5, 3.33, 1.1), k.p(f, s + 2.1, 3.33, 1.1), k.p(f, s + 2.1, 3.73, 0), k.p(f, s - 0.5, 3.73, 0), [0, -1, 0]);
      k.rect(f, s - 0.5, 3.25, s + 2.1, 3.35, 1.1);
      k.use(DARK); for (const x of [s - 0.4, s + 2]) k.beam(k.p(f, x, 3.0, 0), k.p(f, x, 3.36, 1.0), 0.04);
    }
    if (i % 2 === 0) k.light(k.p(f, s + 0.8, 3.0, 0.8), '#ffd8a8', 0.4, 6);
  });
  wins.forEach(([a, b, c, d], i) => {
    if (i % 3 === 1) k.pane(f, a, b, c, d, -0.2, { room: 'home', lit: r.chance(0.5) ? 0.35 : 0, kelvin: r.pick([2700, 3000, 3800]), blind: r.range(0, 0.7), reflect: 0.3, seed: 300 + i });
    else { k.use(black); k.rect(f, a, b, c, d, -0.2); }
    k.use(frame); k.box(f, (a + c) / 2 - 0.05, b, -0.2, (a + c) / 2 + 0.05, d, -0.15, 13);
    k.use(worn(TRIM, 0.6)); k.box(f, a - 0.08, b - 0.1, 0, c + 0.08, b, 0.1, 61);
    if (i % 3 === 0) for (let j = 0; j < (i === 0 ? 2 : 1); j++) {
      const x = c + 0.5 + j * 1.05;
      k.use(paint('#c4c2bc')); k.box(f, x, b - 0.1, 0.08, x + 0.9, b + 0.55, 0.42, 63);
      k.use(DARK); k.rect(f, x + 0.1, b, x + 0.58, b + 0.45, 0.43);
      for (const o of [0.1, 0.75]) k.box(f, x + o, b - 0.15, 0, x + o + 0.05, b - 0.1, 0.42, 44);
    }
  });
  // Pilaster strips, pipes and conduit.
  k.use(worn(PLASTER_ROUGH, 0.5));
  for (const s of [0, 7.6, 14.6, 22.6, 30.6, 38.6, f.len - 0.5]) k.box(f, s, s ? 0.3 : -0.5, 0, s + 0.5, TOP, 0.12, 13);
  k.box(f, 0, L2 - 0.1, 0, f.len, L2 + 0.12, 0.08, 49); k.box(f, 0, L3 - 0.1, 0, f.len, L3 + 0.1, 0.08, 49);
  k.use(PIPE);
  for (const s of [1.2, 13.8, 22, 30, 38]) k.post(f, s, 0.12, 0.06, 0, TOP, 6, 0.06, false);
  k.box(f, 1.2, 3.95, 0.04, 30, 4.0, 0.1, 33);
  // Meter box and bins along the wall.
  k.use(surf('aluminium', '#8c8e8c', { metal: 0.5, wear: 0.5 })); k.box(f, 1.6, 1.0, 0, 2.3, 2.0, 0.2, 61);
  k.use(DARK); k.rect(f, 1.94, 1.05, 1.96, 1.95, 0.21); k.rect(f, 1.7, 1.75, 1.88, 1.88, 0.21);
  for (const [s, lid] of [[6.6, '#8a3c34'], [20.6, '#3e5a44'], [28.6, '#8a3c34']] as const) {
    k.use(paint('#3e5a44')); k.box(f, s, 0.15, 0.8, s + 1.3, 1.15, 1.7, 15);
    k.use(paint(lid)); k.box(f, s - 0.04, 1.15, 0.76, s + 1.34, 1.25, 1.74, 63);
    k.use(DARK); k.box(f, s + 0.1, 0, 0.9, s + 1.2, 0.15, 1.6, 13);
  }
}

function build(k: Kit) {
  const smith = F(0, 0, LU, 0), east = F(LU, 0, LU, LV), temple = F(LU, LV, NU, LV), treng = F(0, NV, 0, 0), n17 = F(0, N17, 0, NV);

  front(k, { f: smith, groups: 5, seed: 1, wrap0: true, end1: true, open: 0.4, lit: 0.3 });
  front(k, { f: treng, groups: 4, seed: 2, wrap1: true, open: 0.45, lit: 0.3 });
  front(k, { f: temple, groups: 3, seed: 3, end0: true, open: 0.4, lit: 0.3 });
  const w17 = surf('plaster-rough', '#ddd8cc', { wear: 0.4, detail: 0.7 });
  front(k, { f: n17, groups: 1, seed: 4, shutter: CREAM_HEX, wall: w17, open: 0.6, lit: 0.7, rooms: ['home'] });

  arcade(k, smith, 5, { corner0: true });
  arcade(k, treng, 4, { corner1: true, through0: true });
  arcade(k, temple, 3);
  arcade(k, n17, 1, { wall: w17, through1: true });
  // The corner shop opens onto both streets.
  row(k, smith, SMITH, false, { left: WAY, openLeft: 7.05 });
  row(k, treng, TRENG, true, { right: WAY, join: true });
  row(k, temple, TEMPLE);
  shop(k, n17, 0, 2.2, { kind: 'entry', name: 'VN1', sub: 'FOOT REFLEXOLOGY', board: '#5a3640', ink: '#e8d4c4', seed: 41, depth: 5 });
  shop(k, n17, 2.2, n17.len, { kind: 'lamps', name: 'ASIAN HOME', board: '#2e4a52', ink: '#e8d8b0', seed: 42, depth: 7, awning: '#5e5c5a' });

  canopy(k, smith, 0, LU, true, false);
  canopy(k, F(0, N17, 0, 0), 0, N17, false, true);
  canopy(k, temple, 0, temple.len);

  if (k.near) {
    // Signs set across the street line, read by drivers coming down Smith Street.
    const g = LU / 5;
    blade(k, smith, g, L2 + 0.5, L2 + 2.9, 0.8, '#1e1a18', '#d8b468', '梨春園', 0.4);
    blade(k, smith, 3 * g, L2 + 0.9, L2 + 1.8, 0.9, '#e2e2de', '#b8583a', '7', 0.4);
    blade(k, smith, 4 * g, L2 + 0.4, L2 + 3.0, 0.6, '#e4e4e0', '#1c1c1c', 'CAFE', 0.4);
    blade(k, smith, 2 * g + 0.6, 2.75, 3.3, 1.1, '#3e5044', '#e6d8b8', '花生大王', -1.9, true);
    blade(k, temple, 3.0, L2 - 0.1, L2 + 2.3, 0.75, '#d4dce6', '#3a5a84', '国医堂', 0.35);
    blade(k, n17, 0.6, L2 + 0.5, L2 + 2.4, 0.7, '#5a3640', '#e8d4c4', 'VN1', 0.35);
    // Live spill along Smith Street.
    k.light(k.p(smith, 3, 3.2, 0.8), '#ffd8a8', 1.0, 10, { live: true });
    k.light(k.p(smith, 15.7, 3.2, 0.8), '#ffcc98', 0.9, 10, { live: true });
    k.light(k.p(smith, 27, 3.2, 0.8), '#ffe4c8', 0.9, 10, { live: true });
    // Strong fixtures outside the other entrances, for the shared bake's street spill.
    const spill: [HeroFrame, number, Hex][] = [[treng, NV - 10.8, '#ffd0a0'], [treng, 3.6, '#ffd8b0'], [n17, 4.5, '#ffc890'], [temple, 3.1, '#ffe0bc'], [temple, 15.4, '#ffc890'], [east, 10.3, '#ffd8a8']];
    for (const [f, s, c] of spill) k.light(k.p(f, s, 3.1, 0.8), c, 1.1, 9, { spill: true });
    // Faint wash on the second storey.
    for (const [f, n] of [[smith, 5], [treng, 4], [temple, 3]] as const) for (let i = 0; i < n; i += 2) k.light(k.p(f, ((i + 0.5) * f.len) / n, L2 + 0.5, 1.3), '#ffd6a8', 0.3, 6.5);
  }

  lane(k, east);
  // Party walls, open where the five-foot way runs through.
  k.use(PLASTER_ROUGH);
  const pw = F(NU, LV, NU, NV), pb = F(NU, NV, 0, NV);
  const under = roofAt(0.4) - 0.05;
  k.rect(pw, 0, -0.5, pw.len, under); k.rect(pb, 0, -0.5, pb.len - WAY, under); k.rect(pb, pb.len - WAY, CEIL, pb.len, under);
  roof(k, LU, LV, NU, NV, EAVE);

  // 17 Trengganu: its own gable roof, run back under the main hip.
  const h0 = roofAt(EAVE), ub = NU + 0.3, um = (ub - EAVE) / 2;
  const top = gableV(k, -EAVE, NV - 9, ub, N17, h0 - 0.03, NV + 0.4 - (um + EAVE));
  k.use(PLASTER_ROUGH);
  k.rect(F(NU, NV, NU, N17), 0, -0.5, N17 - NV, h0 + 0.2);
  const end = F(NU, N17, 0, N17);
  k.rect(end, 0, -0.5, end.len, TOP + 0.2);
  k.shape(end, [[0, TOP + 0.1], [end.len, TOP + 0.1], [NU - um, top]], 0);
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-opera-house',
  replaces: ['w166552679', 'w172768772'],
  build(c) { build(new Kit(c.m, c.lod, c.b[0]?.groundY ?? 4)); },
})];
