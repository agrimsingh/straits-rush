// The podium behind the tower: brown granite walls with slot windows, glazed canopies and a planted roof.
import { orient } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';
import type { Hole, Kit } from './kit';
import { M, WARM } from './look';
import { dark, door, glaze, hash, mapped, octagon, out } from './parts';
import { BD, C, COURT, F, fr, on, POD, PODIUM, PORTALS } from './plan';

const BACK = PORTALS[2][1];
export const OUTLINE: Vec2[] = orient([on(F, 0.2, BD + 0.5), ...PODIUM, on(F, BACK, BD + 0.5)]);

/** Sloped glazed canopy on white posts. */
function canopy(k: Kit, f: HeroFrame, s0: number, s1: number, dep = 3.6) {
  const hi = 5.6, lo = 4.7, n = Math.max(1, Math.round((s1 - s0) / (k.near ? 3 : 9))), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w;
    k.use(M.canopy);
    k.quadT(k.p(f, a, lo, dep), k.p(f, b, lo, dep), k.p(f, b, hi, 0), k.p(f, a, hi, 0), out(f, 0.3, 1));
    if (!k.far) k.quadT(k.p(f, a, lo - 0.05, dep), k.p(f, b, lo - 0.05, dep), k.p(f, b, hi - 0.05, 0), k.p(f, a, hi - 0.05, 0), out(f, -0.3, -1));
    if (k.near) { k.use(M.white); k.stick(f, [a, hi - 0.08, 0], [a, lo - 0.08, dep], 0.06, 4); }
  }
  if (k.far) return;
  k.use(M.white); k.box(f, s0, lo - 0.2, dep - 0.08, s1, lo + 0.05, dep + 0.08, 61);
  const m = Math.max(1, Math.round((s1 - s0) / 6));
  for (let i = 0; i <= m; i++) {
    const s = s0 + 0.2 + ((s1 - s0 - 0.4) * i) / m;
    k.use(M.white); k.box(f, s - 0.1, -0.2, dep - 0.3, s + 0.1, lo - 0.1, dep - 0.1, 15);
    if (i < m && i % 2 === 0) k.light(k.p(f, s + 3, lo - 1, dep * 0.6), WARM, 1.1, 10, undefined, undefined, false, i === 2);
  }
}

function coping(k: Kit, f: HeroFrame) {
  k.use(M.band);
  k.box(f, -0.05, POD - 1.1, -0.5, f.len + 0.05, POD + 0.9, k.far ? 0 : 0.12, k.far ? 1 : 51);
}

/** Brown granite wall with a band of slot windows over a glazed ground floor. */
function graniteWall(k: Kit, f: HeroFrame, sd: number, covered: boolean) {
  const L = f.len; coping(k, f);
  if (L < 6) { k.use(M.red); k.rect(f, 0, -1, L, POD - 1.1); return; }
  const n = Math.max(1, Math.round(L / 9)), w = L / n, g0 = 0.4, g1 = 4.4, rec = k.near ? 0.5 : 0;
  const slots: Hole[] = [];
  for (let i = 0; i < n; i++) slots.push([i * w + 1.3, 8.6, (i + 1) * w - 1.3, 9.8]);
  const ground: Hole = [0.8, g0, L - 0.8, g1];
  k.use(M.red);
  if (k.near) k.wall(f, 0, -1, L, POD - 1.1, 0, [...slots, ground]); else k.rect(f, 0, -1, L, POD - 1.1, -0.06);
  slots.forEach(([a, b, c, e], i) => {
    if (k.near) { k.use(M.redE); k.reveal(f, a, b, c, e, -0.4, 0); }
    const lit = hash(sd, i) < 0.4;
    glaze(k, f, a, b, c, e, k.near ? -0.4 : 0, lit ? mapped('office', sd * 10 + i, 0.35, { kelvin: 3200 }) : dark(i), { bay: 1.6, frame: M.frame, cheap: true });
  });
  if (k.near) { k.use(M.redE); k.reveal(f, ...ground, -rec, 0); }
  glaze(k, f, ...ground, -rec, mapped('restaurant', sd, 0.45, { kelvin: 2900 }), { bay: 1.5, rows: [3.3], cheap: !covered });
  if (covered) canopy(k, f, 0.3, L - 0.3);
}

/** Plainer granite wall on the garden side. */
function gardenWall(k: Kit, f: HeroFrame, sd: number) {
  const L = f.len; coping(k, f);
  if (L < 10) { k.use(M.red); k.rect(f, 0, -1, L, POD - 1.1); return; }
  const n = Math.round(L / 10), w = L / n, holes: Hole[] = [];
  for (let i = 0; i < n; i++) holes.push([i * w + 1.5, 0.6, (i + 1) * w - 1.5, 4.6], [i * w + 2, 8.4, (i + 1) * w - 2, 9.6]);
  k.use(M.red);
  if (k.near) k.wall(f, 0, -1, L, POD - 1.1, 0, holes); else k.rect(f, 0, -1, L, POD - 1.1, -0.06);
  holes.forEach((h, i) => {
    if (k.near) { k.use(M.redE); k.reveal(f, ...h, -0.4, 0); }
    glaze(k, f, ...h, k.near ? -0.4 : 0, i % 2 ? dark(i) : mapped('lobby', sd + i, 0.4), { bay: 1.8, cheap: true });
  });
}

/** Glazed link pavilion on Raffles Boulevard, framed in a white steel grid. */
function pavilion(k: Kit, f: HeroFrame, sd: number, main: boolean) {
  const L = f.len, pier = 2.2;
  coping(k, f);
  k.use(M.block); k.rect(f, 0, -1, pier, POD - 1.1); k.rect(f, L - pier, -1, L, POD - 1.1);
  if (main && k.near) {
    // Octagonal opening in the end pier.
    const O = octagon(1.1, 3.2, 0.6); k.use(M.void); k.shape(f, O, 0.03);
  }
  const a = pier, b = L - pier, rec = k.near ? 1.2 : 0;
  if (rec) { k.use(M.blockE); k.reveal(f, a, -0.5, b, POD - 1.1, -rec, 0); }
  glaze(k, f, a, 0.1, b, 5.2, -rec, mapped('lobby', sd, 0.6, { kelvin: 3200 }), { bay: 1.8, rows: [3.2] });
  k.use(M.band); k.rect(f, a, 5.2, b, 6.4, -rec); k.rect(f, a, -1, b, 0.1, -rec);
  glaze(k, f, a, 6.4, b, POD - 1.1, -rec, mapped('restaurant', sd + 1, 0.5), { bay: 1.8, rows: [9.2] });
  if (main) door(k, f, L / 2, 0.1, -rec, M.steel, 3.2, 3);
  if (k.far) return;
  // Free-standing grid in front of the upper glazing, rising above the roof.
  const n = Math.max(2, Math.round((b - a) / 3.6)), w = (b - a) / n;
  k.use(M.white);
  for (let i = 0; i <= n; i++) k.box(f, a + i * w - 0.14, 5.6, 0.2, a + i * w + 0.14, POD + 3.2, 0.48, k.near ? 15 : 3);
  for (const h of [5.6, 9.2, POD - 0.6, POD + 3]) k.box(f, a - 0.14, h, 0.22, b + 0.14, h + 0.28, 0.46, k.near ? 63 : 3);
  if (main) {
    canopy(k, f, a, b, 4);
    k.light(k.p(f, L / 2, 3.5, 3), WARM, 1.6, 14, undefined, undefined, true);
  }
}

function walls(k: Kit) {
  for (let i = 0; i < PODIUM.length - 1; i++) {
    const f = frameOn(PODIUM[i + 1], PODIUM[i]);
    if (i >= 7 && i <= 10) { k.use(M.redE); k.rect(f, 0, -1, f.len, POD); continue; }
    if (i < 7) gardenWall(k, f, 10 + i);
    else if (i === 14) pavilion(k, f, 40, true);
    else if (i === 13 || i === 15) pavilion(k, f, 42 + i, false);
    else graniteWall(k, f, 60 + i, i >= 18);
  }
  // East side, returning to the tower.
  graniteWall(k, frameOn(on(F, BACK, BD), PODIUM[PODIUM.length - 1]), 95, true);
  k.use(M.redE); k.side(F, 0, BD, BD + 2, -1, POD, -1);
  // Sunken court.
  const court = orient(COURT, true);
  court.forEach((p, i) => {
    const f = frameOn(p, court[(i + 1) % 3]);
    coping(k, f);
    k.use(M.block); k.rect(f, 0, -1, f.len, POD - 1.1);
    if (!k.far) glaze(k, f, 4, 0.5, f.len - 4, 5, 0.05, mapped('lobby', 80 + i, 0.5), { cheap: true });
  });
  k.use(M.paveF); k.cap(COURT, 0.05);
}

/** Raised rear block where the entrance vault ends. */
function rearBlock(k: Kit) {
  const a = C - 11.5, b = C + 11.5, d0 = -49, d1 = -33, h = 19;
  const faces = [fr(a, d1, b, d1), fr(b, d1, b, d0), fr(b, d0, a, d0), fr(a, d0, a, d1)];
  faces.forEach((f, i) => {
    k.use(M.red); k.rect(f, 0, POD, f.len, h);
    k.use(M.band); k.box(f, 0, h - 0.8, -0.4, f.len, h + 0.6, 0.1, 51);
    if (i && !k.far) glaze(k, f, 2, 15, f.len - 2, 16.4, 0.05, mapped('lobby', 90 + i, 0.4), { cheap: true, frame: M.frame });
  });
  k.use(M.deck); k.floor(F, a, d0, b, d1, h);
  k.use(M.deckL); k.box(F, a + 3, h, d0 + 3, a + 10, h + 1.5, d1 - 4, 31);
}

/** Sunken, planted light well on the roof. */
function well(k: Kit, s0: number, d0: number, s1: number, d1: number) {
  if (k.far) return;
  k.use(M.band);
  for (const [a, b, c, e] of [[s0, d0, s1, d0 + 0.4], [s0, d1 - 0.4, s1, d1], [s0, d0, s0 + 0.4, d1], [s1 - 0.4, d0, s1, d1]]) k.box(F, a, POD, b, c, POD + 1.2, e, 31);
  k.use({ ...M.lawn, glow: 0.25, glowColor: '#ffd8a0' }); k.floor(F, s0, d0, s1, d1, POD + 0.1);
}

function roof(k: Kit) {
  k.use(M.lawn); k.cap(OUTLINE, POD, false, [COURT]);
  if (k.far) return;
  // Service strip along the back of the tower and paved plant yards.
  k.use(M.deck); k.floor(F, 11, BD - 5, BACK, BD, POD + 0.05);
  k.floor(F, 70, -52, 92, -30, POD + 0.05); k.floor(F, 8, -40, 24, -28, POD + 0.05);
  well(k, 26, -36, 38, -27); well(k, 72, -29, 90, -24.5);
  k.use(M.band);
  for (const [s, d] of [[-2, -30], [-14, -24], [-24, -19]]) { k.box(F, s - 2.5, POD, d - 2, s + 2.5, POD + 0.6, d + 2, 15); }
  k.use({ mat: 'paint', tint: '#5a6468', rough: 0.3, glow: 0.15, glowColor: WARM });
  for (const [s, d] of [[-2, -30], [-14, -24], [-24, -19]]) k.floor(F, s - 2.5, d - 2, s + 2.5, d + 2, POD + 0.6);
  if (!k.near) return;
  for (let i = 0; i < 4; i++) {
    const s = 73 + i * 4.6;
    k.use(M.plant); k.box(F, s, POD, -46, s + 3.4, POD + 2.2, -42, 31);
    k.use(M.louvre); k.rect(F, s + 0.3, POD + 0.4, s + 3.1, POD + 1.9, -41.95);
    k.use(M.void); k.post(F, s + 1.7, -44, 1.1, POD + 2.2, POD + 2.3, 12);
  }
  for (let i = 0; i < 5; i++) { k.use(M.steel); k.box(F, 14 + i * 3, POD, BD - 3.5, 15.5 + i * 3, POD + 1.2, BD - 2, 31); }
}

export function podium(k: Kit) { walls(k); rearBlock(k); roof(k); }
