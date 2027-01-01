// LOD1 and LOD2: plain quads that keep silhouette, colour and lighting.
import { field, pane as shopT, wallT } from './art';
import type { HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { bankCrown, bankSigns, bankWins } from './bank';
import { HEAD, LANE_WINS, SILL, SILL0, crown, heritageSigns, laneSkin } from './heritage';
import { F, ROW } from './kit';
import type { Hole, Kit } from './kit';
import { C, G, M } from './look';
import { ARC, B0, B1, BACK, HB, HU, U, WELL, mid } from './plan';
import { WALK, gable } from './props';
import { crown233, crown235, rowSigns, wins233, wins235, xs245 } from './row';

const f = ROW;
const WALLS: HeroSurface[] = [M.w227, M.w229, M.w231, M.w233, M.w235, M.wBank, M.wBank2, M.wBank, M.wBank2, M.w245];
const SHOPS: [HeroRoom, number, number][] = [['cafe', 0.7, 3200], ['cafe', 0.5, 3200], ['lobby', 0.35, 3200], ['shop', 0.8, 4500], ['cafe', 0.6, 4000], ['cafe', 0.6, 2900], ['cafe', 0.6, 2900], ['cafe', 0.6, 2900], ['cafe', 0.6, 2900], ['shop', 0.2, 3200]];
const ROOMS = ['r_bakery', 'r_coffee', 'r_lobby', 'r_cheers', 'r_bar', 'r_fern', 'r_fern', 'r_fern2', 'r_fern', ''];
const win = (seed: number, lit: number, bars: [number, number], col = '#2c2d31'): HeroWindow => ({ room: 'home', lit, kelvin: 3100, blind: 0.3, seed, bars, frame: [0.08, 0.04], frameColor: col, reflect: 0.5 });
const pane = (k: Kit, [p, q, r, t]: Hole, w: HeroWindow) => k.pane(f, p, q, r, t, 0.03, w);

export function far(k: Kit) {
  const l1 = k.lod === 1;
  for (let i = 0; i < 10; i++) {
    const a = U[i], b = U[i + 1], { open, top, eave, ridge, len, rear, tile } = HU[i], [room, lit, kelvin] = SHOPS[i];
    if (l1 && (i < 3 || i === 4 || i === 9)) field(k, f, wallT(`w${i}`, WALLS[i].tint!, i < 5 ? 0.45 : 0.4, i === 4 ? '#e8e0ff' : i < 3 ? '#ffcc90' : '#ffd8b0'), [a, open, b, top], []);
    else if (l1 && i >= 5 && i < 9) { if (i === 5) field(k, f, wallT('wbank', M.wBank.tint!, 0.45, '#ffd09a'), [B0, open, B1, open + 8.2], [], 0, [B0, open, B1, HB.top]); }
    else { k.use(WALLS[i]); k.rect(f, a, open, b, top); }
    k.use(WALLS[i]);
    k.flat(f, a, -ARC, b, 0, open, true);
    if (l1) for (const x of [a, b - 0.35]) k.box(f, x, -0.3, -0.6, x + 0.35, open, -0.02, 15);
    else k.rect(f, a, -0.3, a + 0.5, open);
    k.use(i === 4 ? C('#2c2c32') : WALLS[i]); k.rect(f, a, -0.3, b, open, -ARC);
    if (l1 && ROOMS[i]) shopT(k, f, [a + 0.7, WALK, b - 0.9, 2.7], -ARC + 0.03, ROOMS[i], 0.8);
    else k.pane(f, a + 0.7, WALK, b - 0.9, 2.7, -ARC + 0.03, { room, lit, kelvin, seed: 40 + i, bars: [3, 1], frameColor: '#4a4a48' });
    if (l1) { k.use(i >= 5 && i < 9 ? M.floorGrey : M.walk); k.flat(f, a, -ARC, b, 0, WALK); }
    gable(k, f, a, b, -0.3, -len, eave, ridge, WALLS[i], tile);
    const n = F(a, BACK, a, 0), s = F(b, 0, b, BACK), L = n.len;
    k.use(i === 0 ? M.w227 : M.party);
    k.rect(n, L - len, -0.3, L - ARC, eave); k.rect(n, L - ARC, open, L, eave); k.rect(n, 0, -0.3, L - len, rear);
    k.use(M.party); k.rect(s, ARC, -0.3, len, eave); k.rect(s, 0, open, ARC, eave); k.rect(s, len, -0.3, L, rear);
    const r1 = F(b, -len, a, -len); k.use(M.rear); k.rect(r1, 0, 3.6, r1.len, eave);
    const r2 = F(b, BACK, a, BACK); k.rect(r2, 0, -0.3, r2.len, rear);
    const d2 = i === 0 ? -len : -len - WELL;
    k.rect(f, a, 3.6, b, rear, d2);
    k.use(M.roof); if (i) k.flat(f, a, d2, b, -len, 3.6);
    gable(k, f, a, b, d2, BACK, rear, rear + 1.7, M.rear, tile);
    if (i < 3) {
      k.use(WALLS[i]); k.skyline(f, crown(i), top);
      k.use(M.coping); k.trace(f, crown(i), 0.16, 0, 0.04);
      for (const e of [-1, 1]) pane(k, [mid(i) + e * 1.03 - 0.58, i ? SILL : SILL0, mid(i) + e * 1.03 + 0.58, HEAD], win(2270 + i, i === 2 && e < 0 ? 0.5 : 0, [2, 4]));
    }
  }
  // lane flank
  const n = F(0, BACK, 0, 0), X = (d: number) => n.len - d;
  if (l1) field(k, n, laneSkin(), [X(HU[0].len), 0, n.len, HU[0].ridge], [], 0.015, [X(HU[0].len), 0, X(ARC), HU[0].eave]);
  for (const d of LANE_WINS) k.pane(n, X(d + 1.3), 4.8, X(d), 6.5, 0.03, win(900, 0, [2, 4]));
  k.use(M.w233); k.skyline(f, crown233(), HU[3].top);
  k.use(M.party); k.rect(f, U[3] + 0.4, 8.3, U[4] - 0.4, 8.5, 0.03); k.rect(f, U[4] + 0.4, 7.4, U[5] - 0.4, 7.6, 0.03); k.rect(f, U[9], 7.7, U[10], 7.95, 0.03); k.rect(f, U[9], 11.8, U[10], 12.1, 0.03);
  wins233().forEach((h, j) => pane(k, h, win(2330 + j, 0, [2, 2], '#dad8d1')));
  k.use(M.w235); k.skyline(f, crown235(l1 ? 7 : 4), HU[4].top); k.rect(f, mid(4) - 0.17, HU[4].top + 0.5, mid(4) + 0.17, HU[4].top + 1.7, -0.1);
  for (const [p, q, r, t] of wins235()) { k.use(C('#2e3034')); k.rect(f, p, q, r, t, 0.03); k.use(C('#b4b4ae')); k.rect(f, p + 0.1, q + 0.1, r - 0.1, t - 0.1, 0.05); }
  if (l1) { k.tex(wallT('wbank', M.wBank.tint!, 0.45, '#ffd09a'), [B0, HB.open, B1, HB.open + 8.2]); k.skyline(f, bankCrown(), HB.top); k.map = null; } else { k.use(M.wBank); k.skyline(f, bankCrown(), HB.top); }
  k.use(M.deco); k.trace(f, bankCrown(), 0.14, 0, 0.04); k.rect(f, B0, HB.head + 0.2, B1, HB.head + 0.34, 0.03);
  if (!l1) k.rect(f, B0 + 5.1, 3.85, B1 - 5.1, 4.0, 0.03);
  bankWins().forEach((h, j) => pane(k, h, win(2370 + j, j === 4 || j === 1 ? 0.4 : 0, [j > 3 ? 8 : 2, 6], '#6c7478')));
  for (const x of xs245()) for (const [q, t] of [[4.5, 7.0], [8.3, 10.9]]) { k.use(C(q > 8 ? '#8a4a46' : '#c4c2bc')); k.rect(f, x - 0.55, q, x + 0.55, t, 0.03); }
  if (l1) { heritageSigns(k); rowSigns(k); bankSigns(k); return; }
  k.use(M.char); for (let i = 0; i < 3; i++) k.rect(f, U[i] + 0.4, 3.25, U[i + 1] - 0.4, 4.0, 0.06);
  k.use(M.cheers); k.rect(f, U[3] + 0.35, 4.15, U[4] - 0.35, 5.0, 0.06);
  k.use(G('#26262a', 0.2)); k.rect(f, U[4] + 0.4, 3.5, U[5] - 0.4, 4.25, 0.06);
  k.use(M.gold); k.shape(f, k.oval((B0 + B1) / 2, 9.5, 0.82, 0.82, 8), 0.06);
}
