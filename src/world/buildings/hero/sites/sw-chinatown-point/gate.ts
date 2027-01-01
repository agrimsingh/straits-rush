// The main entrance at the west corner: a pleated fan canopy between a billboard wing and a dark slatted wing.
import type { Vec3 } from '../../../core/types';
import type { HeroSurface } from '../../api';
import { picture } from './facade';
import { room, shop, walk } from './ground';
import { F, Q } from './kit';
import type { Kit } from './kit';
import * as L from './look';
import { GATE as f, LOW, SOF } from './plan';

const RIB: HeroSurface = { mat: 'bronze', tint: '#9a8466', rough: 0.45, metal: 0.3, bounce: 0.7, glow: 0.06, glowColor: L.GOLD };
const LEAF_A: HeroSurface = { mat: 'paint', tint: '#d6d2c8', rough: 0.5, metal: 0.1, detail: 0.1, bounce: 1.0, fill: 0.3, glow: 0.04, glowColor: '#ffe8cc' };
const LEAF_B: HeroSurface = { mat: 'paint', tint: '#b8b4aa', rough: 0.5, metal: 0.1, detail: 0.1, bounce: 1.0, fill: 0.3, glow: 0.02, glowColor: '#ffe8cc' };

function fan(k: Kit, c: number) {
  const hub = -7.5, R = 17, h = 19.5, sweep = 2.5, n = k.near ? 16 : 8;
  const pt = (i: number, t: number, dy = 0): Vec3 => {
    const a = -sweep / 2 + (sweep * i) / n, lift = 4.2 * t * (1 - 0.5 * Math.abs((2 * i) / n - 1));
    return k.p(f, c + Math.sin(a) * R * t * 1.1, h + lift + dy, hub + Math.cos(a) * R * t * 0.85);
  };
  const ts = k.near ? [0.12, 0.55, 1] : [0.12, 1];
  for (let i = 0; i < n; i++) for (let j = 0; j + 1 < ts.length; j++) {
    const t0 = ts[j], t1 = ts[j + 1], m = i + 0.5;
    for (const [e, surf] of [[i, LEAF_A], [i + 1, LEAF_B]] as const) {
      const q: [Vec3, Vec3, Vec3, Vec3] = [pt(e, t0), pt(e, t1), pt(m, t1, -0.7 * t1), pt(m, t0, -0.7 * t0)];
      k.use(surf); k.quadT(...q, [0, 1, 0]); k.quadT(...q, [0, -1, 0]);
    }
  }
  if (k.far) return;
  k.use(RIB);
  const seg = k.near ? 5 : 3;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j + 1 < ts.length; j++) k.rod(pt(i, ts[j], -0.15), pt(i, ts[j + 1], -0.15), 0.14, seg);
    if (k.near) k.rod(pt(i, 0.1, -2.4), pt(i, 0.7, -0.2), 0.09, 4);
    if (i < n) { k.rod(pt(i, 1), pt(i + 1, 1), 0.2, seg); if (k.near) k.rod(pt(i, 0.55, -0.5), pt(i + 1, 0.55, -0.5), 0.1, 4); }
  }
  const q = k.p(f, c, 0, hub + 1.2);
  k.cyl(q[0], q[2], 0.7, h - 3, h + 0.3, 10, 2.2);
  // lettering along the rim
  const words: [string, number, number, `#${string}`][] = [['ChinaTown', 0.25, 0.5, '#e0b060'], ['Point', 0.5, 0.625, '#c83a34'], ['唐城坊', 0.625, 0.75, '#c83a34']];
  for (const [t, a, b, col] of words) {
    const A = pt(a * n, 1), B = pt(b * n, 1), g = F([A[0], A[2]], [B[0], B[2]]), y = (A[1] + B[1]) / 2 - k.g + 0.3;
    k.sign(g, 0, y, g.len, y + 2.4, 0.4, t, col, 1.0);
  }
}

export function gate(k: Kit) {
  const W = f.len, c = W / 2, l1 = c - 1.8, r0 = c + 1.8, top = LOW - 1.5, fold = -7, y0 = SOF + 2.2;
  // the two wings fold back toward the hub
  const left = F(Q(f, 0, 0), Q(f, l1, fold)), right = F(Q(f, r0, fold), Q(f, W, 0));
  for (const [g, rm, seed] of [[left, 'restaurant', 91], [right, 'cafe', 92]] as const) {
    walk(k, g, 0, g.len, -2.5);
    shop(k, g, 0, g.len, rm, seed, -2.5);
    k.use(L.BAND).box(g, -0.3, SOF, -2.7, g.len + 0.3, y0, 0.5, 61);
    k.use(L.TRIM).box(g, -0.3, y0 - 0.2, 0.5, g.len + 0.3, y0, 0.6, 49);
  }
  walk(k, f, l1 - 1, r0 + 1, fold - 1);
  k.use(L.PAVE).cap([Q(f, 0, 0.3), Q(f, W, 0.3), Q(f, r0 + 1, fold - 1), Q(f, l1 - 1, fold - 1)], 0.1);
  if (k.near) room(k, f, l1, r0, fold - 1, 10, 'lobby', 93); else shop(k, f, l1, r0, 'lobby', 93, fold - 1);
  k.use(L.BAND).box(f, l1 - 0.5, SOF, fold - 1.5, r0 + 0.5, y0, fold + 0.6, 61);
  // left wing carries the billboard
  k.use(L.BEAM).box(left, 0, y0, -3, left.len, top, 0, 29);
  picture(k, left, 'board2', '#d8d0c8', 1.6, y0 + 1.0, left.len - 1.0, top - 1.0, 0.45, 0.15);
  // glazed slot at the hub
  k.pane(f, l1, y0, r0, top + 2, fold - 0.5, L.glass(94, 0.5, { room: 'lobby', bars: [2, 5], frameColor: '#33353a' }));
  k.use(L.BEAM).rect(f, l1 - 6, top - 1, r0 + 6, LOW, fold - 3.2);
  // right wing: dark slats around a screen
  k.use(k.far ? L.DARK : { mat: 'paint', tint: '#3a3a3c', sculpt: 'slats', bounce: 0.3 }).box(right, 0, y0, -3, right.len, top, 0, 29);
  if (k.near) { k.use(L.paint('#444446', { metal: 0.3 })); for (let x = 0.4; x < right.len - 0.3; x += 0.9) k.box(right, x - 0.06, y0, 0, x + 0.06, top, 0.2, 13); }
  picture(k, right, 'screen', '#7a6a90', 2.5, y0 + 3.5, right.len - 3, y0 + 10, 0.6, 0.5);
  fan(k, c);
}
