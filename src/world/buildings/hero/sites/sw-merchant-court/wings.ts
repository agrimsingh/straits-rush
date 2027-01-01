// Low wings and turrets around the courtyard.
import type { Vec2 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { Kit, W, ring, shift } from './kit';
import type { Hole } from './kit';
import { faces, lower, plain, turret, upper } from './mass';
import type { Pt } from './mass';
import { AGED, BRASS, BRICK, BRICK_C, FRAME, GLASS, LAMP, POD, SOFFIT, TILES, TRIM, VOID, WALL, WARM, arch, baseWall, canopy, cells, fl, ground, hedge, hip, lantern, parapet, plinth, shrubs, stepHoles, stepWindow, string } from './parts';
import type { BayKind } from './parts';
import { interior } from './rooms';

/** Rectangle from a to b along its outer edge, `wd` deep inward. */
function slab(a: Pt, b: Pt, wd: number): Pt[] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nu = ((b[1] - a[1]) / l) * wd, nv = (-(b[0] - a[0]) / l) * wd;
  return [a, b, [b[0] + nu, b[1] + nv], [a[0] + nu, a[1] + nv]];
}
const ang = (a: Pt, b: Pt) => { const A = W(...a), B = W(...b); return Math.atan2(B[1] - A[1], B[0] - A[0]); };

function shell(k: Kit, p: Pt[], rise = 3.6) {
  const E = faces(p), r = ring(p);
  for (const i of [1, 3]) { plain(k, E[i], -0.6, POD, 0, AGED); upper(k, E[i], 0, 4, { n: 3, m: 0.2, kind: 'win', cheap: true }); }
  for (const f of E) plain(k, f, fl(4), fl(4) + 0.5);
  hip(k, r, fl(4) + 0.5, rise, 1.4, 1.4, 1.0);
  return E;
}
function ledge(k: Kit, f: HeroFrame, h = POD, s = 1.2) {
  if (k.far) return;
  k.use(TRIM); k.mould(f, 0, f.len, string(h, s));
  if (k.near) { k.box(f, 0, h, -0.3, f.len, h + 0.5, 0.12, 19); k.box(f, 0, h + 0.5, -0.35, f.len, h + 0.62, 0.18, 51); }
}
const court = (i: number): BayKind => (i === 0 ? 'low' : 'balc');

/** Guest floors over the exposed span [a, b] of a wing face. */
function span(k: Kit, f: HeroFrame, a: number, b: number, n: number) {
  upper(k, f, 0, 4, { n, m: 0.3, s0: a, s1: b, kind: court });
  k.use(WALL); k.rect(f, 0, POD, a, fl(4)); k.rect(f, b, POD, f.len, fl(4));
}

/** Recessed doorway with a lit lobby behind. */
function doorway(k: Kit, f: HeroFrame, s0: number, s1: number, h1: number, seed: number, name: string) {
  if (!k.near) { k.pane(f, s0, 0.1, s1, h1, 0.06, { ...ground('lobby', seed, 0.65), bars: [3, 2], frameColor: '#3d4a4a' }); return; }
  k.use(SOFFIT); k.reveal(f, s0, 0.1, s1, h1, -1.6, 0);
  k.use(GLASS); k.rect(f, s0, 0.1, s1, h1, -1.6);
  k.use(FRAME);
  const n = Math.max(2, Math.round((s1 - s0) / 1.1));
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.box(f, s - 0.05, 0.1, -1.6, s + 0.05, h1, -1.5, 13); }
  k.box(f, s0, 2.5, -1.6, s1, 2.62, -1.5, 49);
  const c = (s0 + s1) / 2;
  k.use(BRASS); for (const o of [-0.2, 0.2]) k.box(f, c + o - 0.03, 0.9, -1.6, c + o + 0.03, 1.8, -1.42, 13);
  k.use({ mat: 'granite-polished', tint: '#9c9082', rough: 0.22 }); k.box(f, s0 - 0.3, -0.3, -0.1, s1 + 0.3, 0.1, 0.5, 29);
  // moulded surround
  k.use(TRIM);
  for (const [x0, x1] of [[s0 - 0.3, s0], [s1, s1 + 0.3]]) k.bevel(f, x0, 0.1, 0, x1, h1, 0.1, 0.04, 13);
  k.box(f, s0 - 0.3, h1, 0, s1 + 0.3, h1 + 0.2, 0.1, 45);
  k.use(LAMP); k.box(f, c - 0.3, h1 - 0.04, -1, c + 0.3, h1, -0.6, 32);
  interior(k, f, s0 - 0.5, s1 + 0.5, 0.1, h1 + 0.6, -1.6, 5, 'lobby', seed, 0.9);
  k.use(FRAME); k.rect(f, s0, 2.62, s1, h1, -1.45);
  k.sign(f, s0 + 0.6, 2.85, s1 - 0.6, 3.17, -1.42, name, '#e8d6b0', 0.7, 'serif', 600);
}

/** Wing with a brick arcade over a lower ground storey (Read Crescent and Tew Chew Street). */
function arcadeWing(k: Kit, p: Pt[], n: number, mode: 'read' | 'tew', a: number, b: number) {
  const E = shell(k, p), f = E[0], L = f.len, G = 5.6;
  span(k, f, a, b, n);
  upper(k, E[2], 0, 4, { n, m: 3, kind: court, cheap: true });
  lower(k, E[2], { n: 3, inside: 'cafe', depth: 5, hedge: true }); ledge(k, E[2]);
  ledge(k, f, POD, 0.8); ledge(k, f, G + 0.1, 0.8);
  if (k.near) for (let i = 1; i < 4; i++) for (let j = i % 2; j < n; j += 2) {
    const w0 = (b - a - 0.6) / n, s = a + 0.3 + j * w0;
    shrubs(k, f, s + 0.8, s + w0 - 0.8, fl(i) + 1.15, 0.35);
  }
  // arcade
  const w = (b - a) / n, a0 = G + 0.3, spring = G + 2.3, rise = 0.75, top = POD - 0.6;
  k.use(BRICK); k.rect(f, 0, G, a, POD); k.rect(f, b, G, L, POD);
  if (k.near) {
    k.rect(f, a, G, b, a0); k.rect(f, a, top, b, POD);
    for (let i = 0; i < n; i++) {
      const s = a + i * w, x0 = s + 0.7, x1 = s + w - 0.7;
      k.use(BRICK); k.rect(f, s, a0, x0, top); k.rect(f, x1, a0, s + w, top);
      k.box(f, x0 - 0.1, a0, -1.2, x0, spring, 0, 8); k.box(f, x1, a0, -1.2, x1 + 0.1, spring, 0, 4);
      const Y = arch(k, f, x0, x1, spring, rise, top, -1.2, 0, 8, false, true);
      k.use(TRIM);
      // pale archivolt
      for (let q = 0; q < 8; q++) { const u0 = x0 + ((x1 - x0) * q) / 8, u1 = x0 + ((x1 - x0) * (q + 1)) / 8; k.bar(f, u0, Y(u0) + 0.08, u1, Y(u1) + 0.08, 0.16, 0, 0.06); }
      k.box(f, x0, a0 - 0.1, -1.2, x1, a0 + 0.45, 0.05, 3);
      k.use(TILES); k.box(f, x0, a0, -1.2, x1, a0 + 0.45, 0.05, 16);
      k.pane(f, x0, a0, x1, top, -1.2, ground('meeting', 40 + i, i % 2 ? 0.5 : 0.25, 3000));
      k.use(FRAME); for (const t of [0.33, 0.66]) { const x = x0 + (x1 - x0) * t; k.box(f, x - 0.04, a0, -1.2, x + 0.04, top, -1.12, 13); }
      k.box(f, x0, spring, -1.2, x1, spring + 0.08, -1.12, 49);
    }
  } else k.pane(f, a, G, b, POD, 0, cells(w, POD - G, [0.4, 0.3], 5, BRICK_C, 0.5));
  // ground storey
  const holes: Hole[] = [];
  const door = mode === 'read' ? [b - 8.5, b - 3.5] : [(a + b) / 2 - 2.5, (a + b) / 2 + 2.5];
  const kept: number[] = [];
  for (let i = 0; i < n; i++) {
    const c = a + (i + 0.5) * w;
    if (c > door[0] - 2.4 && c < door[1] + 2.4) continue;
    kept.push(c);
    holes.push(...stepHoles(c, 2.0, 1.2, 4.3));
    stepWindow(k, f, c, 2.0, 1.2, 4.3, ground('restaurant', 60 + i, 0.45, 2800));
  }
  holes.push([door[0], 0.1, door[1], 3.4]);
  const read = mode === 'read';
  doorway(k, f, door[0], door[1], 3.4, read ? 21 : 22, read ? 'PARADOX SINGAPORE' : 'Ellenborough Market Café');
  canopy(k, f, door[0] - 1.4, door[1] + 1.4, 3.65, read ? 2.6 : 2.0, 0.8);
  const dc = (door[0] + door[1]) / 2;
  // lanterns midway between the doorway and its nearest windows, and between the windows
  const before = kept.filter((c) => c < dc), after = kept.filter((c) => c > dc);
  lantern(k, f, before.length ? Math.max(door[0] - 2, (before[before.length - 1] + 1 + door[0]) / 2) : door[0] - 1.9, 2.9);
  lantern(k, f, after.length ? Math.min(door[1] + 2, (after[0] - 1 + door[1]) / 2) : door[1] + 1.9, 2.9);
  if (read) for (let i = 1; i < before.length; i++) lantern(k, f, (before[i - 1] + before[i]) / 2, 3.2);
  if (read) {
    k.light(k.p(f, dc, 3.4, 1.4), WARM, 1.0, 12, undefined, undefined, true);
    k.spill(k.p(f, a + 1.5 * w, 3.4, 2.5), WARM, 1.3, 14);
  } else k.spill(k.p(f, dc, 3.2, 3.2), WARM, 1.5, 15);
  if (k.near) baseWall(k, f, 0, L, G, holes); else { k.use(WALL); k.rect(f, 0, -0.6, L, G); }
  if (k.near) { plinth(k, f, 0, door[0]); plinth(k, f, door[1], L); }
  hedge(k, f, a, door[0] - 2.2); hedge(k, f, door[1] + 2.2, b);
  return E;
}

export function wings(k: Kit) {
  // ---- Merchant Road wing ----
  {
    const E = shell(k, slab([-11.2, -40], [-11.2, -8], 12.4));
    span(k, E[0], 3.2, 28.6, 6);
    upper(k, E[2], 0, 4, { n: 6, m: 3.4, kind: court, cheap: true });
    lower(k, shift(E[0], 4, 0, 25), { n: 4, w: 4.6, inside: 'lounge', depth: 5.5, hedge: true, lamps: true });
    k.spill(k.p(E[0], 16.5, 3.4, 2.5), WARM, 1.3, 14);
    k.use(WALL); k.rect(E[0], 0, -0.6, 4, POD); k.rect(E[0], 29, -0.6, 32, POD);
    lower(k, E[2], { n: 4, w: 4.4, room: 'restaurant', surf: AGED });
    ledge(k, E[0]); ledge(k, E[2]);
  }
  // ---- Read Crescent wing ----
  arcadeWing(k, slab([18.3, -67.6], [-8.8, -45.3], 13.4), 6, 'read', 2.6, 30.4);
  // ---- Tew Chew wing ----
  {
    const E = arcadeWing(k, slab([60.3, -12], [60.3, -44], 13.8), 6, 'tew', 1.5, 29.5);
    if (k.near) k.sign(E[2], 9, 7.45, 23, 8.35, 0.08, 'ELLENBOROUGH MARKET CAFÉ', '#4a3a2c', 0.8, 'serif', 600);
  }
  // ---- link wing with the car park ----
  {
    const E = shell(k, slab([48.5, 0.5], [60.5, -14.5], 11), 3.2), f = E[0];
    upper(k, f, 0, 4, { n: 4, m: 1.0, kind: (i) => (i === 0 ? 'brick' : 'win') });
    const bw = (f.len - 2) / 4;
    if (!k.far) for (let i = 1; i < 4; i++) for (const j of [0, 2]) parapet(k, f, 1 + j * bw + 0.5, 1 + (j + 2) * bw - 0.5, fl(i), 0, 0.7, !k.near);
    const holes: Hole[] = [];
    [f.len * 0.3, f.len * 0.68].forEach((c, i) => {
      holes.push([c - 3.2, 0, c + 3.2, 3.0], ...stepHoles(c, 6.4, 3.4, 6.9));
      stepWindow(k, f, c, 6.4, 3.4, 6.9, ground('lobby', 80 + i, 0.4, 3200));
      if (k.near) {
        k.use(SOFFIT); k.reveal(f, c - 3.2, 0, c + 3.2, 3.0, -5, 0); k.use(VOID); k.rect(f, c - 3.2, 0, c + 3.2, 3.0, -5);
        k.use({ mat: 'panel', tint: '#e4e4e0', rough: 0.35 }); k.box(f, c - 2, 2.3, -0.3, c + 2, 2.9, -0.2, 61);
        k.sign(f, c - 1.8, 2.4, c + 1.8, 2.8, -0.15, i === 0 ? 'CAR PARK' : 'EXIT ONLY', '#222222', 0.55);
        k.use(LAMP); k.box(f, c - 1, 2.95, -3, c + 1, 3, -2.7, 32);
      } else { k.use(VOID); k.rect(f, c - 3.2, 0, c + 3.2, 3.0, 0.06); }
    });
    if (k.near) baseWall(k, f, 0, f.len, POD, holes); else { k.use(WALL); k.rect(f, 0, -0.6, f.len, POD); }
    upper(k, E[2], 0, 4, { n: 4, m: 0.6, kind: 'win', cheap: true });
    lower(k, E[2], { n: 2, surf: AGED });
    // close the corner between this wing and the drop-off
    k.use(AGED); k.block(44, -6, 48.6, 1.5, -0.6, 8.2);
    ledge(k, f); ledge(k, E[2]);
  }
  // ---- turrets ----
  const toward = (c: Pt, t: Pt[]) => (n: Vec2) => t.some((q) => { const a = ang(c, q); return n[0] * Math.cos(a) + n[1] * Math.sin(a) > 0.9; });
  const T1: Pt = [-5, -41.5], T2: Pt = [23.2, -63.2], T3: Pt = [58.5, -47.2];
  turret(k, W(...T1), 5.6, ang(T1, [-20, -41.5]), toward(T1, [[-5, -20], [8, -52]]), 'cafe');
  // the race passes close to this turret, so its planting stays tight to the wall
  turret(k, W(...T2), 5.6, ang(T2, [23.2, -80]), toward(T2, [[10, -52]]), 'cafe', 6.0, 0.35);
  turret(k, W(...T3), 5.6, ang(T3, [58.5, -70]), toward(T3, [[53, -30]]), 'cafe');
  // floodlights on the turrets
  for (const [c, t] of [[T1, [-20, -45]], [T2, [25, -80]], [T3, [55, -65]]] as [Pt, Pt][]) {
    const a = ang(c, t), C = W(...c);
    k.light([C[0] + Math.cos(a) * 16, k.g + 12, C[1] + Math.sin(a) * 16], WARM, 0.6, 28, [-Math.cos(a), 0.2, -Math.sin(a)], 1.0);
  }
  const C = W(16, -6.5); k.light([C[0], k.g + 5, C[1]], WARM, 0.8, 14, undefined, undefined, true);
}
