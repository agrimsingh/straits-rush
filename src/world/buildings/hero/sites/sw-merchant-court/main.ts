// Main twelve-storey block with its four corner towers and lower skirt.
import { inset } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { F, Kit, W, edges, ring } from './kit';
import { bandRing, box4, chamfer, faces, lower, plain, tower, upper } from './mass';
import type { Pt } from './mass';
import { AGED, BAND, BRASS, DECK, FRAME, GLASS, LAMP, LOUVRE, PLINTH, POD, RAIL, SOFFIT, TILES, TRIM, VOID, WALL, WARM, arch, band, canopy, crown, eave, fl, ground, hip, lantern, shrubs, skirtRoof, slope, string } from './parts';
import type { BayKind } from './parts';
import { interior } from './rooms';

const TOP = fl(10) + 0.6;
const mir = (p: Pt[]): Pt[] => p.map(([u, v]) => [32 - u, v]);

/** Projecting balcony stack on the river front. */
function stack(k: Kit, p: Pt[]) {
  const E = faces(p), r = ring(p);
  // p: 0 inner-back, 1 inner-front, 2 chamfer start, 3 chamfer end, 4 outer-back
  const spec: [number, number, BayKind][] = [[0, 1, 'deep'], [1, 2, 'deep'], [2, 1, 'win'], [3, 1, 'win']];
  for (const [i, n, kd] of spec) {
    const f = E[i];
    if (i === 0) { plain(k, f, POD, fl(9)); }
    else upper(k, f, 0, 9, { kind: (j, c) => (kd === 'deep' && j === 8 ? 'open' : kd === 'deep' && c === 1 && j >= 3 && j < 7 ? 'door' : kd), n, m: 0.3 });
    plain(k, f, fl(9), fl(9) + 0.5);
  }
  bandRing(k, r);
  // continuous wrap-around balconies: solid parapet under a metal rail
  if (!k.far) for (let j = 3; j < 7; j++) {
    const h = fl(j);
    k.use(TRIM);
    const o = 1.3;
    if (k.near) {
      k.mouldRing(r, [[-0.2, h - 0.4], [o - 0.2, h - 0.4], [o - 0.05, h - 0.28], [o - 0.05, h - 0.14], [o + 0.05, h - 0.1], [o + 0.05, h + 0.08], [o - 0.05, h + 0.1], [o - 0.05, h + 0.68], [o + 0.03, h + 0.7], [o + 0.03, h + 0.8], [o - 0.28, h + 0.8], [o - 0.28, h + 0.1], [-0.2, h + 0.1]]);
      k.use(RAIL); k.mouldRing(r, [[o - 0.1, h + 1.08], [o - 0.1, h + 1.15], [o - 0.17, h + 1.15], [o - 0.17, h + 1.08]]);
      for (const f of edges(inset(r, -(o - 0.13)))) for (let s = 0.3; s < f.len; s += 1.2) k.rect(f, s, h + 0.8, s + 0.05, h + 1.08);
      k.use(LAMP); for (const i of [1, 2, 3]) for (let s = 1.2; s < E[i].len - 0.5; s += 2.4) k.box(E[i], s, h - 0.43, 0.6, s + 0.22, h - 0.4, 0.82, 32);
    } else k.mouldRing(r, [[0, h - 0.35], [o, h - 0.35], [o, h + 0.85], [0, h + 0.85]]);
  }
  const o = eave(k, r, fl(9) + 0.5, 1.2, 1.3);
  const inner = inset(r, 1.8);
  skirtRoof(k, o, inner, fl(9) + 0.78, fl(9) + 1.9, 0.8);
  k.use(DECK); k.cap(inner, fl(9) + 1.9);
}

/** Central pier-and-recess facade. */
function centre(k: Kit, f: HeroFrame, i0: number, n: number, kind: (i: number, j: number) => BayKind, cheap = false) {
  upper(k, f, i0, 10, { n, m: 0, kind, cheap });
  band(k, f, 0, f.len);
  // frieze under the eave
  k.use(WALL); k.box(f, 0, fl(10) - 0.2, -0.3, f.len, TOP, 0.25, k.near ? 45 : 1);
  if (k.near && !cheap) {
    // projecting pier faces
    const w = f.len / n;
    k.use(TRIM);
    for (let j = 0; j <= n; j++) {
      const s = j * w;
      k.bevel(f, s - 0.32, fl(i0), -0.05, s + 0.32, BAND - 0.14, 0.18, 0.06, 13);
      k.bevel(f, s - 0.32, BAND + 1.39, -0.05, s + 0.32, fl(10) - 0.2, 0.18, 0.06, 13);
    }
  }
}

const CH = 3.8;
function towerRoof(k: Kit, u0: number, v0: number, u1: number, v1: number) {
  const r = ring(chamfer(u0, v0, u1, v1, CH));
  const o = eave(k, r, TOP, 1.3, 1.4);
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, c = ring(chamfer(cu - 2.2, cv - 2.2, cu + 2.2, cv + 2.2, 1.3)), y1 = TOP + 3.4;
  skirtRoof(k, o, c, TOP + 0.28, y1, 0);
  k.use(k.near ? LOUVRE : VOID); k.prism(c, y1 - 0.3, y1 + 0.9, false);
  if (k.near) { k.use(TRIM); for (const f of edges(c)) k.box(f, -0.05, y1 - 0.1, -0.1, 0.25, y1 + 0.9, 0.06, 13); }
  const o2 = eave(k, c, y1 + 0.9, 0.6, 0), C = W(cu, cv);
  skirtRoof(k, o2, c.map((q) => [C[0] + (q[0] - C[0]) * 0.05, C[1] + (q[1] - C[1]) * 0.05] as Vec2), y1 + 1.18, y1 + 2.6, 0);
}

export function mainBlock(k: Kit) {
  // ---- river front (NW) ----
  const NW = F(28.6, 1, 3.4, 1);
  centre(k, NW, 0, 6, (i) => (i === 9 ? 'open' : 'loggia'));
  const SW: Pt[] = [[3.4, 3], [3.4, -6.5], [-4.5, -6.5], [-8, -3], [-8, 3]];
  stack(k, SW); stack(k, mir(SW));
  // infill above the stacks
  for (const [a, b] of [[3.4, -4], [36, 28.6]]) { const g = F(a, 1, b, 1); upper(k, g, 8, 10, { n: 1, m: 1.5 }); plain(k, g, fl(10), TOP); }
  // towers: edges 0:-v 1:c 2:+u 3:c 4:+v 5:c 6:-u 7:c
  tower(k, chamfer(-15, -3.5, -2, 9.5, CH), 4, ['win', 'x', 'x', 'x', 'b', 'win', 'win', 'win']);
  tower(k, chamfer(34, -3.5, 47, 9.5, CH), 4, ['win', 'win', 'win', 'win', 'b', 'x', 'x', 'x']);
  towerRoof(k, -15, -3.5, -2, 9.5); towerRoof(k, 34, -3.5, 47, 9.5);
  // tiled pent roof at the foot of the centre facade
  {
    const y = fl(1) + 0.3;
    k.use(TRIM); k.box(NW, 0, y - 0.25, 0, NW.len, y, 1.5, 33);
    slope(k, k.p(NW, 0, y, 1.5), k.p(NW, NW.len, y, 1.5), k.p(NW, NW.len, y + 0.8, -0.8), k.p(NW, 0, y + 0.8, -0.8), 0.6);
  }

  // ---- Merchant Road side (SW) and Tew Chew side (NE) ----
  const side = (i: number, j: number): BayKind => (i >= 8 ? 'open' : j === 1 || j === 2 ? 'deep' : 'loggia');
  centre(k, F(-6.5, 9.5, -6.5, 24), 4, 4, side);
  centre(k, F(38.5, 24, 38.5, 9.5), 4, 4, side);
  // ---- rear (SE) ----
  centre(k, F(0, 30.5, 32, 30.5), 4, 7, (i, j) => (i === 9 ? 'open' : j % 3 === 1 ? 'deep' : 'loggia'), true);
  tower(k, chamfer(-14.5, 24, 0, 36.5, CH), 4, ['win', 'x', 'x', 'x', 'deep', 'win', 'win', 'b']);
  tower(k, chamfer(32, 24, 46.5, 36.5, CH), 4, ['win', 'b', 'win', 'win', 'deep', 'x', 'x', 'x']);
  towerRoof(k, -14.5, 24, 0, 36.5); towerRoof(k, 32, 24, 46.5, 36.5);

  // ---- main roof ----
  hip(k, ring(box4(-6.5, 1, 38.5, 30.5)), TOP, 6.5, 1.6, 1.5, 0);
  // roof sign
  const S = F(28.6, 1, 3.4, 1), sy = TOP + 2.3, sd = -2.2;
  k.use({ mat: 'panel', tint: '#e2dcd3', rough: 0.35, glow: 0.08, glowColor: '#dfe8ff' }); k.box(S, 4.6, sy, sd - 0.3, 20.6, sy + 1.5, sd, k.far ? 1 : 31);
  if (k.near) { k.use(RAIL); for (let s = 5.4; s < 20.5; s += 2.4) k.box(S, s, sy - 1.2, sd - 0.25, s + 0.12, sy, sd - 0.12, 13); }
  k.sign(S, 5.0, sy + 0.2, 20.2, sy + 1.3, sd + 0.05, 'PARADOX SINGAPORE', '#3c3a3c', 1.1, 'sans', 700);

  skirtBlock(k);
  porteCochere(k);

  // floodlighting of the river front
  for (const s of [0, 12.6, 25.2]) k.light(k.p(NW, s, fl(5), 18), WARM, 0.8, 36, [-NW.n[0], 0.1, -NW.n[1]], 1.1);
  for (const g of [F(-6.5, 9.5, -6.5, 24), F(38.5, 24, 38.5, 9.5)]) k.light(k.p(g, 7, fl(5.5), 18), WARM, 0.65, 34, [-g.n[0], 0.1, -g.n[1]], 1.1);
}

/** Four-storey skirt around the towers. */
function skirtBlock(k: Kit) {
  const top = fl(4);
  let lift = 0;
  const blk = (p: Pt[], kinds: (BayKind | 'x' | 'b')[], lows: (number | 'x')[], cheap = false, inside: number[] = [], green: number[] = []) => {
    const E = faces(p);
    E.forEach((f, i) => {
      const kd = kinds[i];
      if (kd === 'b') plain(k, f, POD, top, 0, AGED);
      else if (kd !== 'x') upper(k, f, 0, 4, { kind: kd, m: f.len < 6 ? 0.15 : 0.8, cheap, pitch: 4.6 });
      const l = lows[i];
      if (l !== 'x') lower(k, f, { n: l, inside: inside.includes(i) ? 'lounge' : undefined, room: 'restaurant', hedge: green.includes(i), lamps: inside.includes(i), surf: l === 0 || cheap ? AGED : undefined });
    });
    lift += 0.03; crown(k, ring(p), top, 0.7, false); k.use(DECK); k.cap(ring(p), top + lift);
    k.use(TRIM); if (!k.far) k.mouldRing(ring(p), [[0, POD - 1.3], ...string(POD + 0.1, 1.3)]);
  };
  // west tower skirt
  blk(chamfer(-15.5, -11, 4.5, 10, 3.2), ['win', 'win', 'win', 'x', 'b', 'win', 'deep', 'win'], [2, 1, 1, 'x', 'x', 1, 2, 1], false, [6], [0, 1, 2, 6, 7]);
  blk(chamfer(27.5, -11, 47.5, 10, 3.2), ['win', 'win', 'deep', 'win', 'b', 'x', 'win', 'win'], [2, 1, 'x', 'x', 'x', 'x', 1, 1], false, [], [0, 6, 7]);
  // rear skirts
  blk(chamfer(-15.6, 22, 2.4, 42.5, 3.2), ['win', 'x', 'x', 'deep', 'deep', 'win', 'win', 'win'], ['x', 'x', 'x', 0, 2, 0, 2, 'x'], false, [6]);
  // plain service block at the south corner
  blk(box4(-17, 39.4, -11, 44.2), ['b', 'b', 'b', 'b'], [0, 0, 0, 0]);
  blk(chamfer(30.5, 22, 47.6, 42.8, 3.2), ['win', 'win', 'win', 'win', 'deep', 'deep', 'x', 'x'], ['x', 'x', 'x', 1, 2, 0, 'x', 'x'], true);
  lower(k, F(47.6, 39.6, 47.6, 28), { n: 1, room: 'restaurant' });

  // SW infill between skirts
  const A = F(-12.8, 10, -12.8, 22);
  lower(k, A, { n: 2, w: 4.4, inside: 'lounge', hedge: true, lamps: true });
  k.spill(k.p(A, 6, 3.4, 2.5), WARM, 1.3, 14);
  k.use(TRIM); k.mould(A, 0, 12, string(POD + 0.1, 1.3));
  k.use(TILES); k.cap(ring(box4(-12.8, 6, -6, 26)), POD - 0.05);
  const B = F(-9.5, 10, -9.5, 22);
  upper(k, B, 0, 4, { n: 3, m: 0, kind: (i, j) => (j === 1 ? 'deep' : 'balc') });
  k.use(TRIM); k.mould(B, 0, 12, string(top, 1)); k.use(DECK); k.cap(ring(box4(-9.5, 6, -6, 26)), top - 0.05);
  // NE infill
  const C = F(41.5, 22, 41.5, 10);
  upper(k, C, 0, 4, { n: 3, m: 0, kind: (i, j) => (j === 1 ? 'deep' : 'balc') });
  k.use(TRIM); k.mould(C, 0, 12, string(top, 1)); k.use(DECK); k.cap(ring(box4(38, 6, 41.5, 26)), top - 0.05);
  // rear infill
  const D = F(2.4, 33, 30.5, 33);
  upper(k, D, 0, 4, { n: 6, m: 0.5, kind: 'loggia', cheap: true });
  k.use(TRIM); k.mould(D, 0, D.len, string(top, 1)); k.use(DECK); k.cap(ring(box4(0, 30, 33, 33)), top - 0.05);
  const E = F(2.4, 39.5, 30.5, 39.5);
  lower(k, E, { n: 4, lit: 0.22, surf: AGED }); k.use(DECK); k.cap(ring(box4(2, 32, 31, 39.5)), POD);
  if (!k.far) { k.use(TRIM); k.mould(E, 0, E.len, string(POD + 0.1, 1)); }

  // river-front podium
  const P = F(27.5, -4, 4.5, -4);
  lower(k, P, { n: 4, w: 4.2, inside: 'cafe', depth: 7, hedge: true, lamps: true });
  if (k.near) shrubs(k, P, 1, P.len - 1, POD + 0.3, -0.6);
  k.use(TRIM); if (!k.far) k.mould(P, 0, P.len, string(POD + 0.1, 1.3));
  k.use(TILES); k.cap(ring(box4(1, -4, 31, 1.5)), POD - 0.05);
  // side entrance canopy on the south corner
  const G = F(-15.6, 26, -15.6, 38.5);
  canopy(k, G, 0, 12.5, 6.7, 3.6, 1.1);
  k.spill(k.p(G, 6, 5.5, 4.5), WARM, 1.4, 15);
}

/** Arched drop-off on Tew Chew Street. */
function porteCochere(k: Kit) {
  const u0 = 47.7, u1 = 55, v0 = 1.5, v1 = 28, H = 8.0;
  const f = F(u1, v1, u1, v0), L = f.len;
  // back wall with lobby glazing; bays line up with the arches
  const b = F(u0, v1, u0, v0), bw = L / 3;
  const holes: [number, number, number, number][] = [0, 1, 2].map((i) => [i * bw + 1.2, 0.15, (i + 1) * bw - 1.2, i === 1 ? 3.6 : 6.4]);
  k.use(WALL);
  if (k.near) {
    k.wall(b, 0, -0.6, L, H, 0, holes);
    for (const h of holes) {
      k.use(SOFFIT); k.reveal(b, ...h, -0.6, 0); k.use(GLASS); k.rect(b, ...h, -0.6); k.use(FRAME);
      const n = 4;
      for (let i = 0; i <= n; i++) { const s = h[0] + ((h[2] - h[0]) * i) / n; k.box(b, s - 0.06, h[1], -0.6, s + 0.06, h[3], -0.48, 13); }
      for (let y = 2.8; y < h[3]; y += 1.8) k.box(b, h[0], y, -0.6, h[2], y + 0.12, -0.48, 49);
      k.use(BRASS);
      const c = (h[0] + h[2]) / 2;
      for (const o of [-0.15, 0.15]) k.box(b, c + o - 0.03, 0.9, -0.6, c + o + 0.03, 1.9, -0.42, 13);
    }
    k.use({ mat: 'granite-polished', tint: '#3b3430', rough: 0.12 }); k.box(b, bw + 0.9, 4.1, 0, 2 * bw - 0.9, 5.3, 0.08, 61);
    k.sign(b, bw + 1.6, 4.35, 2 * bw - 1.6, 5.05, 0.12, 'PARADOX', '#e8d6b0', 0.8, 'serif', 600);
    interior(k, b, 0.6, L - 0.6, 0.15, 7, -0.6, 9, 'lobby', 77, 1.0);
  } else { k.rect(b, 0, -0.6, L, H); k.pane(b, 1, 0.15, L - 1, 6.4, 0.06, { ...ground('lobby', 9), bars: [12, 3], frameColor: '#3d4a4a' }); }
  k.use(DECK); k.cap(ring(box4(38, v0, u0, v1)), H - 0.2);
  // arcade
  const pw = 1.2, spring = 5.5, rise = 1.2;
  const arcade = (g: HeroFrame, n: number, first: number, last: number) => {
    const w = g.len / n, at = (i: number) => Math.min(g.len - pw / 2, Math.max(pw / 2, i * w));
    for (let i = first; i <= last; i++) {
      const s = at(i);
      k.use(WALL); k.box(g, s - pw / 2, 1.1, -pw, s + pw / 2, spring, 0, 15);
      if (k.far) { k.use(PLINTH); k.box(g, s - pw / 2, -0.5, -pw, s + pw / 2, 1.1, 0, 13); continue; }
      k.use(PLINTH); k.box(g, s - pw / 2 - 0.08, -0.5, -pw - 0.08, s + pw / 2 + 0.08, 1.1, 0.08, 31);
      if (k.near) {
        k.use(TRIM); k.box(g, s - pw / 2 - 0.1, spring - 0.3, -pw - 0.1, s + pw / 2 + 0.1, spring, 0.1, 47);
        k.box(g, s - 0.12, 1.1, 0, s + 0.12, spring - 0.3, 0.06, 13);
      }
    }
    k.use(WALL);
    for (let i = 0; i < n; i++) arch(k, g, at(i) + pw / 2, at(i + 1) - pw / 2, spring, rise, H, -pw, 0, k.near ? 10 : 3, true);
    for (let i = 0; i <= n; i++) {
      const s = at(i);
      if (!k.near) { k.box(g, s - pw / 2, spring, -pw, s + pw / 2, H, 0, 3); continue; }
      // split like the arch strips so the baked shading matches
      for (let q = 0; q < 2; q++) { const x0 = s - pw / 2 + (q * pw) / 2, x1 = x0 + pw / 2; k.quad(k.p(g, x0, spring, 0), k.p(g, x1, spring, 0), k.p(g, x1, H, 0), k.p(g, x0, H, 0)); k.quad(k.p(g, x1, spring, -pw), k.p(g, x0, spring, -pw), k.p(g, x0, H, -pw), k.p(g, x1, H, -pw)); }
    }
  };
  arcade(f, 3, 0, 3); arcade(F(u1, v0, u0, v0), 1, 1, 1); arcade(F(u0, v1, u1, v1), 1, 0, 0);
  const R = ring(box4(u0, v0, u1, v1));
  k.use(SOFFIT); k.cap(R, H, true);
  k.use({ mat: 'paving', tint: '#8d857a', wear: 0.4 }); k.cap(R, 0.08);
  if (k.near) {
    k.use(TRIM); for (let i = 1; i < 3; i++) k.box(f, i * bw - 0.4, H - 0.6, u0 - u1, i * bw + 0.4, H, -pw, 44);
    k.use({ mat: 'granite-polished', tint: '#a89c8c', rough: 0.22 }); k.box(f, 0, 0, u0 - u1, L, 0.15, u0 - u1 + 1.6, 17);
    k.use(LAMP); for (let i = 0; i < 3; i++) for (const d of [-3, -5]) k.box(f, (i + 0.5) * bw - 0.3, H - 0.05, d, (i + 0.5) * bw + 0.3, H, d + 0.6, 32);
  }
  k.light(k.p(f, L / 2, H - 1.5, -3.5), WARM, 1.1, 18, undefined, undefined, true);
  for (const i of [1, 2]) lantern(k, f, i * bw, 3.6);
  k.spill(k.p(f, L / 2, 4, 3), WARM, 1.5, 16);

  hip(k, R, H, 2.4, 0.8, 1.0, 0.8);
  // flags
  if (k.near) for (const i of [1, 2]) {
    const s = (i * L) / 4;
    k.use(RAIL); k.rod(k.p(f, s, 4.4, 0), k.p(f, s, 5.8, 2.0), 0.04, 4);
    const fl2: HeroFrame = { o: [f.o[0] + f.t[0] * s, f.o[1] + f.t[1] * s], t: f.n, n: [-f.n[1], f.n[0]], len: 2 };
    const bk: HeroFrame = { o: fl2.o, t: [-f.n[0], -f.n[1]], n: [f.n[1], -f.n[0]], len: 2 };
    for (const [y0, y1, c] of [[4.7, 5.1, '#f2f2f2'], [5.1, 5.5, i === 2 ? '#f2f2f2' : '#b8363a']] as const) {
      k.use({ mat: 'fabric', tint: c }); k.rect(fl2, 0.9, y0, 2.0, y1, 0.01); k.rect(bk, -2.0, y0, -0.9, y1, 0.01);
    }
  }
}
