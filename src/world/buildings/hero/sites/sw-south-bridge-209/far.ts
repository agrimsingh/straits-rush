// LOD1 and LOD2: plain quads that keep silhouette, colour and lighting.
import { pane } from './art';
import type { HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { beatSigns, beatWall } from './beat';
import { cornerSigns } from './corner';
import { F, ROW, ring } from './kit';
import type { Kit } from './kit';
import { C, G, M } from './look';
import { ARC, B0, B1, BACK, BW, C0, C1, CH, H209, HB, HU, U } from './plan';
import { WALK, gable } from './props';
import { rowSigns, unitWall } from './row';

const shop = (room: HeroRoom, lit: number, kelvin: number, seed: number, cw: number): HeroWindow => ({ room, lit, kelvin, seed, cell: [cw, 3], litShare: lit ? 1 : 0, bars: [3, 1], frame: [0.15, 0.1], frameColor: '#cfcac0' });

/** Block with an open arcade at the front. */
function block(k: Kit, a: number, b: number, open: number, eave: number, wall: HeroSurface, len: number, win: HeroWindow, inset: number, skin: () => void, shops: string[]) {
  const f = ROW, l1 = k.lod === 1;
  if (l1) skin();
  k.use(wall);
  if (!l1) k.rect(f, a, open, b, eave, -inset);
  const n = F(a, -len, a, 0), s = F(b, 0, b, -len), r = F(b, -len, a, -len);
  k.rect(n, 0, -0.3, len - ARC, eave); k.rect(n, len - ARC, open, len, eave);
  k.rect(s, ARC, -0.3, len, eave); k.rect(s, 0, open, ARC, eave);
  k.rect(r, 0, -0.3, r.len, eave);
  k.flat(f, a, -ARC, b, -inset, open, true);
  if (l1) {
    const w = (b - a) / shops.length;
    shops.forEach((t, i) => { k.use(wall); k.wall(f, a + i * w, 0, a + (i + 1) * w, open, -ARC, [[a + i * w + 0.5, WALK, a + (i + 1) * w - 0.5, 2.8]]); pane(k, f, [a + i * w + 0.5, WALK, a + (i + 1) * w - 0.5, 2.8], -ARC, t, 0.7); });
  } else k.pane(f, a, 0, b, open, -ARC, win);
  if (k.lod === 1) { k.use(M.walk); k.flat(f, a, -ARC, b, 0, WALK); }
}

export function far(k: Kit) {
  const l1 = k.lod === 1, I = 0, f = ROW;
  // 209
  const A = 2.0, { open, f2, f3, eave, top } = H209;
  const faces = [F(C0, BACK, C0, -CH), F(C0, -CH, C0 + CH, 0), F(C0 + CH, 0, C1, 0)];
  faces.forEach((q, i) => {
    const g = q, n = i === 0 ? 5 : 1, w = g.len / n;
    k.use(M.g209); k.rect(g, 0, open, g.len, f2 + 0.6);
    k.use(M.w209); k.rect(g, 0, f2 + 0.6, g.len, top);
    if (l1) for (let j = 0; j < n; j++) for (const y of [f2, f3]) {
      const c = (j + 0.5) * w;
      k.use(C('#b4b2ac')); k.rect(g, c - 0.6, y + 0.75, c + 0.6, y + 2.45, 0.03);
      k.use(j === 3 && i === 0 && y === f2 ? G('#8a6a48', 0.3, { glowColor: '#ffb870' }) : C('#3a3d3c')); k.shape(g, k.oval(c, y + 2.45, 0.6, 0.55, 6, 0, Math.PI), 0.03);
      if (w > 4.2) { k.use(C('#b4b2ac')); for (const e of [-1, 1]) k.rect(g, c + e * 1.42 - 0.4, y + 0.75, c + e * 1.42 + 0.4, y + 2.25, 0.03); }
      k.use(M.g209); k.rect(g, c - w / 2 + 0.3, y + 0.12, c + w / 2 - 0.3, y + 0.55, 0.03);
    }
    if (l1) { k.use(M.t209); for (let j = 0; j <= n; j++) k.box(q, Math.max(0, j * w - 0.3), -0.3, -0.6, Math.min(q.len, j * w + 0.3), open, -0.05, 15); }
  });
  const outline: [number, number][] = [[C0, BACK], [C0, -CH], [C0 + CH, 0], [C1, 0], [C1, BACK]];
  k.use(M.soffit); k.cap(ring(outline), open, true);
  k.use(M.roof); k.cap(ring(outline), top - 0.6);
  const sf = F(C0 + A, -A, C1, -A), sl = F(C0 + A, BACK, C0 + A, -A);
  k.pane(sf, 0, 0, sf.len, open, 0, shop('shop', 0.7, 3200, 11, sf.len));
  k.pane(sl, 0, 0, sl.len, open, 0, { ...shop('shop', 0.6, 3200, 12, sl.len / 5), frame: [0.4, 0.2] });
  k.use(M.party); const pt = F(C1, 0, C1, BACK); k.rect(pt, ARC, -0.3, pt.len, top); k.rect(pt, 0, open, ARC, top);
  const rr = F(C1, BACK, C0, BACK); k.rect(rr, 0, -0.3, rr.len, top);
  gable(k, ROW, C0 + 0.5, C1 - 0.1, -3, -15, eave - 0.2, eave + 1.3, M.party, '#8c5442');
  if (l1) { k.use(M.walkGrey); k.cap(ring([[C0, BACK], [C0, -CH], [C0 + CH, 0], [C1, 0], [C1, -A], [C0 + A, -A], [C0 + A, BACK]]), WALK); }

  // 211-217
  block(k, B0, B1, HB.open, HB.top, M.wBeat, -BACK, shop('restaurant', 0.9, 2900, 21, BW), I, () => beatWall(k), ['r_mutton', 'r_hotpot', 'r_noodle', 'r_noodle']);
  k.use(M.roof); k.flat(ROW, B0, BACK, B1, -I, HB.top - 1);
  for (let i = 0; i < 2; i++) {
    const a = B0 + i * 2 * BW + 0.2, b = a + 2 * BW - 0.4;
    gable(k, ROW, a, b, -1.2, -12, HB.top - 1, HB.top + 0.9, M.party, i ? '#965640' : '#8c5442');
    gable(k, ROW, a, b, -16, BACK + 0.4, HB.top - 1, HB.top + 0.4, M.party, '#7e5446');
  }
  k.use(M.maroon);
  for (const x of [B0 + 0.25, B0 + 2 * BW, B1 - 0.25]) k.box(ROW, x - 0.25, -0.3, -0.6, x + 0.25, HB.top + 0.2, 0.05 - I, 29);
  k.rect(f, B0 + 3 * BW - 0.3, HB.open, B0 + 3 * BW + 0.3, 8.4, 0.05);
  if (l1) for (const i of [1, 3]) k.box(ROW, B0 + i * BW - 0.3, -0.3, -1.3, B0 + i * BW + 0.3, HB.open, -0.05, 15);
  for (let i = 0; i < 4; i++) for (const e of [-1, 1]) {
    const c = B0 + (i + 0.5) * BW + e;
    k.pane(f, c - 0.65, 6.15, c + 0.65, 7.8, 0.03, { room: 'home', lit: i === 2 && e > 0 ? 0.45 : 0, kelvin: 3500, blind: 0.5, seed: 300 + i, bars: [2, 4], frame: [0.15, 0.06], frameColor: i >= 2 ? '#7a3a36' : '#8d8a80', reflect: 0.5 });
  }
  k.use(M.maroonT); k.rect(f, B0, 6.1, B0 + 2 * BW, 6.25, 0.04); k.rect(f, B0, HB.top - 0.1, B1, HB.top + 0.06, 0.04);

  // 219-225
  const walls = [M.w219, M.w221, M.w223, M.w225], tints = ['#9a5a40', '#8c5442', '#965640', '#a06048'];
  const eaves = [HU[0].top + 0.25, HU[1].top + 0.15, HU[2].top - 1.5, HU[3].top - 1.6], rises = [2.35, 2.15, 1.8, 2.4], lens = [11, 12, 11, 15];
  for (let i = 0; i < 4; i++) {
    const a = U[i], b = U[i + 1], c = (a + b) / 2, L = lens[i];
    block(k, a, b, HU[i].open, eaves[i], walls[i], L, shop('shop', [0.8, 0.5, 0.4, 0.5][i], [4000, 3200, 5000, 3800][i], 30 + i, b - a), I, () => unitWall(k, i, walls[i]), [['r_frames', 'r_jade', 'r_optic', 'r_crystal'][i]]);
    k.use(walls[i]); if (l1 ? eaves[i] > HU[i].top : HU[i].top > eaves[i]) k.rect(f, a, Math.min(eaves[i], HU[i].top), b, Math.max(eaves[i], HU[i].top));
    gable(k, ROW, a, b, -0.4, -L, eaves[i], eaves[i] + rises[i], walls[i], tints[i]);
    const rt = i === 3 ? 3.9 : 6.6;
    k.use(M.rear); k.box(ROW, a, -0.3, BACK, b, rt, -L - (i === 3 ? 0 : 3.5), 31);
    if (i === 3) k.box(ROW, a + 0.2, rt, -22, b - 1.6, 6.8, -L, 31);
    if (i < 3) { k.use(M.roof); k.flat(ROW, a, -L - 3.5, b, -L, 3.6); gable(k, ROW, a, b, -L - 3.6, BACK, rt, rt + 1.8, walls[i], tints[i]); }
    k.use(C('#b0aea8'));
    if (i === 0) for (const e of [-1, 1]) { k.use(C('#b0aea8')); k.rect(f, c + e - 0.6, 4.5, c + e + 0.6, 6.15, 0.03); k.use(C('#3f6e62')); k.shape(f, k.oval(c + e, 6.15, 0.62, 0.6, 6, 0, Math.PI), 0.03); }
    if (i === 1) for (const e of [-1, 1]) k.pane(f, c + e - 0.6, 4.45, c + e + 0.6, 6.35, 0.03, { room: 'home', lit: e > 0 ? 0.3 : 0, kelvin: 3000, seed: 221, frame: [0.5, 0], frameColor: '#dcdad3' });
    if (i === 2 && l1) pane(k, f, [c - 1.45, 5.5, c + 1.45, 6.9], 0.03, 'stained', 0.4, '#ffe8d0');
    else if (i === 2) ['#b05a6a', '#5a8a64', '#c89a50', '#4a6a98'].forEach((col, j) => { k.use(G(col, 0.25)); k.rect(f, c - 1.45 + j * 0.725, 5.5, c - 0.725 + j * 0.725, 6.9, 0.03); });
    if (i === 3) { for (const e of [-1.3, 0, 1.3]) k.rect(f, c + e - 0.48, 5.25, c + e + 0.48, 6.95, 0.03); k.use(M.brown); k.rect(f, c - 0.5, HU[3].top - 0.9, c + 0.5, HU[3].top - 0.2, 0.03); }
    if (l1) { k.use(walls[i]); for (const x of [a, b - 0.3]) k.box(ROW, x, -0.3, -0.45, x + 0.3, HU[i].open, -0.05, 15); }
  }
  if (l1) { cornerSigns(k); beatSigns(k); rowSigns(k);   } else {
    k.use(M.orange); k.rect(f, B0 + 0.3, HB.open, B0 + 2 * BW - 0.3, 4.62, 0.06);
    k.use(G('#e8e2d2', 0.9)); k.rect(f, U[0], 3.3, U[1], 4.25, 0.06);
    k.use(G('#2a6448', 0.5)); k.rect(f, U[1] + 0.2, 3.3, U[2] - 0.2, 4.2, 0.06);
    k.use(M.purple); k.rect(f, U[3] + 0.3, 3.65, U[4] - 0.3, 4.75, 0.06);
  }
}
