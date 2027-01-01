// Extra geometry for the high and ultra tiers.
import type { MeshBuilder } from '../_kit/kit';
import { band, cube, panel, ribbon } from './geo';
import { strataOf, type Mats } from './mats';
import { ROOMS, TABLES } from './podium';
import { CORR, COURTS, FL, GROUND, LIP, LOW_COLS, LZ1, REAR_SLOTS, SITE, SOFFIT, STRATA, TERRACES, TOP, WINGS, floorY, inCourt, sOfX, shift, slice, stratumEdge } from './plan';
import { CUT_X } from './parkroyal-mat-plan';
import { FINS, ROOM_W, terraceEdge, wingFaces } from './tower';

/** Raised mullions on the room lines of one facade. */
function mullions(d: MeshBuilder, M: Mats, w: ReturnType<typeof wingFaces>[number], per: number, y0: number, y1: number) {
  const dx = w.c[0] - w.a[0], dz = w.c[1] - w.a[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
  for (let i = 0; i < w.rooms; i++) for (const f of per === 1 ? [0] : [0.3, 0.7]) {
    if (per === 1 && i === 0) continue;
    const s = ((i + f) / w.rooms) * len, x = w.a[0] + ux * s, z = w.a[1] + uz * s;
    const hw = 0.04, o = 0.09;
    const ax = x - ux * hw, az = z - uz * hw, cx = x + ux * hw, cz = z + uz * hw, ox = w.n[0] * o, oz = w.n[1] * o;
    for (let y = y0; y < y1 - 0.1; y += FL * 4) {
      const yt = Math.min(y1, y + FL * 4);
      panel(d, M.mullion, [ax + ox, az + oz], [cx + ox, cz + oz], y, yt, w.n);
      panel(d, M.mullion, [ax, az], [ax + ox, az + oz], y, yt, [-ux, -uz]);
      panel(d, M.mullion, [cx, cz], [cx + ox, cz + oz], y, yt, [ux, uz]);
    }
  }
}

export function highDetail(d: MeshBuilder, M: Mats) {
  const st = strataOf(M);
  // Modelled mullions and transoms on every wing.
  WINGS.forEach((_, i) => wingFaces(i).forEach((w) => {
    if (w.clad) return;
    mullions(d, M, w, 1, SOFFIT, TOP);
    for (let k = 0; k <= 12; k++) {
      const y = floorY(k) + 0.24 * FL, o = 0.06;
      const a: [number, number] = [w.a[0] + w.n[0] * o, w.a[1] + w.n[1] * o], c: [number, number] = [w.c[0] + w.n[0] * o, w.c[1] + w.n[1] * o];
      panel(d, M.mullion, a, c, y - 0.04, y + 0.04, w.n);
    }
  }));
  for (const t of TERRACES) {
    const e = terraceEdge(t, 0.9);
    // Collar where the soffit meets the lip.
    const q = shift(e, 0.08, (p) => inCourt(t, p));
    band(d, st[2], q, t.y + LIP - 0.2, t.y + LIP);
    ribbon(d, st[2], q, t.y + LIP, e, t.y + LIP);
  }
  for (const s of STRATA) if (s.planted) {
    const e = slice(stratumEdge(s, 1.1), 0, sOfX(CUT_X));
    // Projecting drip course.
    const q = shift(e, 0.1);
    band(d, st[s.tone], q, s.y1 - 0.25, s.y1);
    ribbon(d, st[s.tone], q, s.y1, e, s.y1);
    ribbon(d, M.soffitDark, q, s.y1 - 0.25, e, s.y1 - 0.25, false);
  }
  // Uplight housings at the column feet.
  for (const [x, z] of LOW_COLS) cube(d, M.metal, x - 0.12, 0.05, z - 1.1, x + 0.12, 0.22, z - 0.85);
  // Guard rails in the rear car park slots.
  for (const [x0, x1, y0] of REAR_SLOTS) if (x1 - x0 > 2) {
    cube(d, M.steel, x0, y0 + 0.8, SITE.z1 - 0.4, x1, y0 + 0.86, SITE.z1 - 0.34, 'xX');
    for (let x = x0 + 1.2; x < x1 - 0.5; x += 1.2) cube(d, M.steel, x - 0.03, y0, SITE.z1 - 0.4, x + 0.03, y0 + 0.8, SITE.z1 - 0.34, 'yY');
  }
  // Handrails and door frames in the corridors.
  for (const [x0, x1] of COURTS) for (let k = 0; k < 11; k++) {
    const y = floorY(k);
    if (k % 4) cube(d, M.steel, x0, y + 1.2, LZ1 - 0.55, x1, y + 1.25, LZ1 - 0.5, 'xX');
    for (let x = x0 + 2.2; x < x1 - 1; x += ROOM_W) cube(d, M.metal, x - 0.65, y + 2.4, LZ1 - CORR, x + 0.65, y + 2.5, LZ1 - CORR + 0.1, 'z');
  }
}

export function ultraDetail(d: MeshBuilder, M: Mats) {
  // Mullions on the faces seen from the track.
  for (const w of [wingFaces(2)[3], wingFaces(2)[2], wingFaces(1)[3]]) mullions(d, M, w, 2, SOFFIT, TOP);
  // Table settings and lamps in the restaurant.
  for (const [x, z] of TABLES) {
    d.cylinder(M.bulbIn, x, 0.88, z, 0.06, 0.15, 6);
    for (const k of [-0.35, 0.35]) d.cylinder(M.inStone, x + k, 0.88, z, 0.13, 0.02, 8);
  }
  // Potted plants along the glazing.
  const z0 = GROUND.z0;
  for (const [a, c] of ROOMS) for (let x = a + 11; x < c - 2; x += 13.5) {
    d.cylinder(M.inStone, x, 0.1, z0 + 0.8, 0.35, 0.6, 10);
    d.ellipsoid(M.inGreen, [x, 1.2, z0 + 0.8], [0.5, 0.6, 0.5], 8, 6);
  }
  // Transom rails tying the fin screens of the link facades.
  for (const [x0] of COURTS) for (const [f0, f1] of FINS) for (let k = 0; k < 11; k++) cube(d, M.fin, x0 + f0, floorY(k) + 0.9, 1.75, x0 + f1, floorY(k) + 0.96, 1.85, '');
}
