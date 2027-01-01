// LOD1 and LOD2: plain quads that keep silhouette, colour and lighting.
import type { HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { canopy, endWall } from './common';
import { F, ROW, W as plan, shift } from './kit';
import type { Kit } from './kit';
import { C, M, WALLS } from './look';
import { ARC, BACK, HU, REC265, U, WELL, WINS, crown257, crown259, crown261, mid } from './plan';
import { WALK, awning, gable } from './props';
import { signs } from './signs';
import { BAY, bay265, wash261 } from './south';

const f = ROW;
const SHOPS: [HeroRoom, number, number][] = [['shop', 0.4, 3000], ['lobby', 0.3, 4000], ['shop', 0.6, 4000], ['dark', 0, 3000], ['shop', 0.3, 4000], ['shop', 0.5, 3200], ['cafe', 0.7, 2900], ['cafe', 0.6, 3500], ['lobby', 0.6, 3000], ['lobby', 0.3, 4000]];
/** Closed shutters show as flat colour; glazed windows as panes. */
const FILL: (HeroSurface | string)[] = [C('#4c6c98'), C('#5878a4'), '#4a3c38', '#4a3c38', M.red255, M.s257, '#d8d0c0', '#c8c8c4', M.dark263, '#8a4a46'];
const win = (seed: number, lit: number, col: string): HeroWindow => ({ room: 'home', lit, kelvin: 3100, blind: 0.3, seed, bars: [2, 4], frame: [0.08, 0.04], frameColor: col, reflect: 0.5 });

export function far(k: Kit) {
  const l1 = k.lod === 1;
  for (let i = 0; i < 10; i++) {
    const a = U[i], b = U[i + 1], { open, top, eave, ridge, len, rear, tile } = HU[i], [room, lit, kelvin] = SHOPS[i], Wl = WALLS[i];
    const g = i === 9 ? shift(f, 0, REC265) : f, flat = ridge === eave, side = flat || i === 7 ? Wl : M.party, sh = flat ? top : eave;
    k.use(i === 7 && l1 ? wash261(k, Wl) : Wl); k.rect(g, a, open, b, top); k.use(Wl);
    k.flat(f, a, -ARC, b, 0, open, true);
    if (i === 9) for (const x of [a, b - 0.6]) k.box(f, x, open, REC265, x + 0.6, top, 0, 29);
    k.use(i === 2 || i === 3 ? M.granite : i === 4 ? M.maroon : Wl);
    if (l1) for (const x of [a, b - 0.4]) k.box(f, x, -0.3, -0.6, x + 0.4, open, 0, 15); else k.rect(f, a, -0.3, a + 0.5, open);
    k.use(Wl); k.rect(f, a, -0.3, b, open, -ARC);
    k.pane(f, a + 0.7, WALK, b - 0.8, 2.7, -ARC + 0.03, { room, lit, kelvin, seed: 40 + i, bars: [3, 1], frameColor: '#4a4a48' });
    if (l1) { k.use(M.walk); k.flat(f, a, -ARC, b, 0, WALK); }
    if (flat) { k.use(M.roof); k.flat(f, a, -len, b, -0.3, eave); } else gable(k, f, a, b, -0.3, -len, eave, ridge, M.party, tile);
    const n = i === 0 ? endWall(0) : F(a, BACK, a, 0), s = i === 9 ? endWall(1) : F(b, 0, b, BACK), L = n.len;
    k.use(side);
    k.rect(n, L - len, -0.3, L - ARC, sh); k.rect(n, L - ARC, open, L, sh); k.rect(n, 0, -0.3, L - len, rear);
    k.rect(s, ARC, -0.3, len, sh); k.rect(s, 0, open, ARC, sh); k.rect(s, len, -0.3, L, rear);
    const r1 = F(b, -len, a, -len); k.use(M.rear); k.rect(r1, 0, 3.6, r1.len, sh);
    const r2 = F(b, BACK, a, BACK); k.rect(r2, 0, -0.3, r2.len, rear);
    const d2 = -len - WELL;
    k.rect(f, a, 3.6, b, rear, d2);
    k.use(M.roof); k.flat(f, a, d2, b, -len, 3.6);
    gable(k, f, a, b, d2, BACK, rear, rear + 1.7, M.rear, tile);
    WINS[i].forEach(([p, q, r, t], j) => {
      const fill = FILL[i];
      if (typeof fill === 'string') k.pane(g, p, q, r, t, 0.03, win(2470 + i * 20 + j, j === 1 && i % 3 === 0 ? 0.35 : 0, fill));
      else { k.use(fill); k.rect(g, p, q, r, t, 0.03); if (i === 8 && l1) { k.use(M.white); k.rect(g, p + 0.15, q + 0.15, r - 0.15, t - 0.7, 0.05); } }
    });
    if (i < 2) { k.use(M.t249); k.rect(f, a, 7.6, b, 8.05, 0.05); k.rect(f, a, 11.6, b, 12.05, 0.05); k.use(M.flute); k.rect(f, mid(i) - 0.12, 4.9, mid(i) + 0.12, 7.0, 0.05); }
    if (i === 2 || i === 3) {
      k.use(M.olive); k.rect(f, a, open, a + 0.4, top, 0.06); k.rect(f, b - 0.4, open, b, top, 0.06); k.rect(f, a, top - 0.5, b, top, 0.06);
      for (let j = 0; j < WINS[i].length; j += 3) k.rect(f, a, WINS[i][j][1] - 0.16, b, WINS[i][j][1], 0.05);
      awning(k, f, a + 0.45, b - 0.45, open, 0.9, 0.5, M.greenFab, 0.2, -0.35);
    }
  }
  k.use(M.w257); k.skyline(f, crown257(l1 ? 6 : 3), HU[5].top);
  k.use(M.w259); k.skyline(f, crown259(), HU[6].top);
  k.use(M.w261); k.skyline(f, crown261(), HU[7].top);
  canopy(k, U[5] + 0.3, U[6] - 0.3, 7.95); canopy(k, U[7] + 0.2, U[8] - 0.2, 8.1);
  awning(k, f, U[5] + 0.5, U[6] - 0.5, 3.65, 0.85, 0.95, C('#2c2c30'), 0.36, -0.35, false, undefined, l1 ? ['kjgawn', 'kjgval', 0.18] : undefined);
  awning(k, f, U[6] + 0.4, U[7] - 0.4, 3.4, 0.8, 0.95, C('#7a726c'), 0.28, -0.3, false, undefined, l1 ? ['oozeawn', 'oozeval', 0.05] : undefined);
  k.use(M.w265); k.prism(bay265(l1 ? 8 : 4).map(([s, d]) => plan(s, d)), BAY[0], BAY[1], true, true);
  k.use(M.void); for (const e of [-1.25, 0, 1.25]) k.rect(f, mid(9) + e - 0.3, 9.7, mid(9) + e + 0.3, 11.7, e ? 0.15 : 0.35);
  k.use(M.w253); k.rect(f, U[3], 17.1, U[4], 17.25, 0); k.rect(f, U[3] + 1, 18, U[4] - 1, 19.6, -3.5);
  if (l1) { signs(k); return; }
  k.use(C('#34343a')); k.rect(f, U[0] + 0.3, 3.5, U[1] - 0.35, 4.5, 0.08);
  k.use(M.plaque); k.rect(f, mid(2) - 0.6, 4.0, mid(2) + 0.6, 5.2, 0.08); k.rect(f, mid(3) - 0.6, 4.3, mid(3) + 0.6, 5.5, 0.08);
  k.use(C('#a08a80')); k.rect(f, U[4] + 0.2, 3.75, U[5] - 0.2, 5.2, 0.08);
}
