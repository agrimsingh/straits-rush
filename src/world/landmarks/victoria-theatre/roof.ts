// Terracotta roofs, the glazed atrium and rooftop plant.
import type { Surface, Vec2, Vec3 } from '../_kit/kit';
import { APEX, LINK, LINK_BACK } from './body';
import { face, type B } from './geom';
import { BACK, CORNICE, FRONT, HALL_BACK, HALL_X, HALL_Z, OUTER, PAV_Z, PORTICO_W, PORTICO_X, PORTICO_Z, REAR, REAR_HALL, REAR_THEATRE, RIDGE, THEATRE_X } from './layout';
import { S } from './look';

const deck = (b: B, x0: number, z0: number, x1: number, z1: number, y: number) => face(b, S.deck, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, 1, 0]);

/** Gabled roof over a rectangle. `alongZ` puts the ridge parallel to z; `hip` shortens each end. */
function gable(b: B, x0: number, z0: number, x1: number, z1: number, y: number, top: number, alongZ: boolean, hip: [number, number] = [0, 0], end: Surface = S.white) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hw = (alongZ ? x1 - x0 : z1 - z0) / 2, hl = (alongZ ? z1 - z0 : x1 - x0) / 2;
  const P = (a: number, h: number, l: number): Vec3 => (alongZ ? [cx + a, h, cz + l] : [cx + l, h, cz + a]);
  const N = (a: number, l: number): Vec3 => (alongZ ? [a, 1, l] : [l, 1, a]);
  const r0 = P(0, top, -hl + hip[0]), r1 = P(0, top, hl - hip[1]);
  for (const k of [-1, 1]) face(b, S.roof, [P(k * hw, y, -hl), P(k * hw, y, hl), r1, r0], N(k, 0), (p) => [alongZ ? p[2] : p[0], (p[1] - y) * 2.2]);
  face(b, hip[0] ? S.roof : end, [P(-hw, y, -hl), P(hw, y, -hl), r0], N(0, -1));
  face(b, hip[1] ? S.roof : end, [P(-hw, y, hl), P(hw, y, hl), r1], N(0, 1));
  if (b.lod < 2) {
    b.beam(S.ridge, r0, r1, 0.3, 0.22);
    if (b.near) for (const k of [-1, 1]) {
      if (hip[0]) b.beam(S.ridge, P(k * hw, y, -hl), r0, 0.25, 0.18);
      if (hip[1]) b.beam(S.ridge, P(k * hw, y, hl), r1, 0.25, 0.18);
    }
  }
}

/** Raised white gable wall across a ridge. */
function gableWall(b: B, cx: number, z: number, hw: number, y: number, top: number) {
  for (const d of [-0.25, 0.25]) face(b, S.white, [[cx - hw, y, z + d], [cx + hw, y, z + d], [cx, top, z + d]], [0, 0, d]);
  for (const k of [-1, 1]) face(b, S.white, [[cx + k * hw, y, z - 0.25], [cx, top, z - 0.25], [cx, top, z + 0.25], [cx + k * hw, y, z + 0.25]], [k, 1, 0]);
}

export function roofs(b: B) {
  const y = CORNICE + 0.2;
  // Decks
  deck(b, HALL_X + 2.4, FRONT, REAR_HALL[1], BACK, CORNICE);
  deck(b, HALL_X, FRONT, HALL_X + 2.4, PAV_Z, CORNICE);
  deck(b, HALL_X, HALL_Z, HALL_X + 2.4, BACK, CORNICE);
  deck(b, REAR_THEATRE[0], FRONT, THEATRE_X, BACK, CORNICE);
  deck(b, REAR_HALL[1], FRONT, REAR_THEATRE[0], -12, CORNICE);
  deck(b, REAR_HALL[1], -12, REAR_THEATRE[0], LINK_BACK, LINK);
  deck(b, REAR_HALL[1], LINK_BACK, -4.4, BACK, LINK);
  deck(b, 4.4, LINK_BACK, REAR_THEATRE[0], BACK, LINK);
  face(b, S.white, [[REAR_HALL[1], LINK, -12], [REAR_THEATRE[0], LINK, -12], [REAR_THEATRE[0], CORNICE, -12], [REAR_HALL[1], CORNICE, -12]], [0, 0, 1]);
  for (const k of [-1, 1]) {
    const c = k * PORTICO_X, hw = PORTICO_W - 0.6;
    deck(b, c - PORTICO_W, PORTICO_Z, c + PORTICO_W, FRONT, CORNICE);
    gable(b, c - hw, PORTICO_Z + 1.1, c + hw, -12, y + 0.2, CORNICE + APEX + 0.5, true);
  }
  deck(b, -OUTER, FRONT, HALL_X, PAV_Z, CORNICE);
  deck(b, -OUTER, HALL_Z, HALL_X, HALL_BACK, CORNICE);
  deck(b, THEATRE_X, FRONT, OUTER, PAV_Z, CORNICE);

  // Main roofs
  gable(b, -27.8, -15, -12.2, 21, y, RIDGE, true);
  gable(b, 11.2, -15, 33.4, 21, y, RIDGE + 0.4, true);
  if (b.lod < 2) {
    for (const z of [-15, 21]) { gableWall(b, -20, z, 8.1, CORNICE, RIDGE + 0.6); gableWall(b, 22.3, z, 11.4, CORNICE, RIDGE + 1.0); }
  }
  // Cross roofs behind the side pediments and rear blocks
  gable(b, -OUTER + 1.3, FRONT + 1, -20, PAV_Z - 1, y + 0.3, CORNICE + 3.6, false);
  gable(b, -OUTER + 1.3, HALL_Z + 1.5, -20, HALL_BACK - 1.5, y + 0.3, CORNICE + 3.6, false);
  gable(b, 22, FRONT + 1.2, OUTER - 1.2, PAV_Z - 1, y, CORNICE + 3.0, false, [0, 3]);
  gable(b, -10.5, FRONT + 1.2, 9.5, -13, y, CORNICE + 2.8, false, [3, 3]);
  for (const [x0, x1] of [REAR_HALL, REAR_THEATRE]) {
    const c = (x0 + x1) / 2;
    deck(b, x0, BACK, x1, REAR, CORNICE);
    gable(b, c - 5.4, 12, c + 5.4, REAR - 1.1, y + 0.2, CORNICE + 4.1, true);
  }
  // Rooflight on the theatre slope
  if (b.lod < 2) {
    const at = (x: number, z: number): Vec3 => [x, y + ((RIDGE + 0.4 - y) * (x - 11.2)) / 11.1 + 0.12, z];
    face(b, S.skylight, [at(15, -4), at(19.5, -4), at(19.5, 12), at(15, 12)], [-1, 1, 0], (p) => [p[2], p[0]]);
  }

  // Atrium
  const ax = 6, z0 = -11, z1 = 19, e = CORNICE - 0.6, t = CORNICE + 1.2;
  b.box(S.white, [-ax, LINK, z0], [ax, e, z1], { top: false });
  const prof: Vec2[] = [[-ax, e], [0, t], [ax, e]];
  for (let i = 0; i < 2; i++) face(b, S.skylight, [[prof[i][0], prof[i][1], z0], [prof[i + 1][0], prof[i + 1][1], z0], [prof[i + 1][0], prof[i + 1][1], z1], [prof[i][0], prof[i][1], z1]], [0, 1, 0], (p) => [p[2], p[0]]);
  for (const z of [z0, z1]) face(b, S.skylight, prof.map(([x, h]): Vec3 => [x, h, z]), [0, 0, z > 0 ? 1 : -1]);
  if (b.near) for (let z = z0; z <= z1; z += 2.8) for (const k of [-1, 1]) b.beam(S.steel, [k * ax, e + 0.08, z], [0, t + 0.08, z], 0.14, 0.16);

  // Plant
  if (b.lod < 2) {
    b.block(S.white, 0, LINK, 21, 6, 3.6, 2.6, { top: S.deck });
    for (const [x, z] of [[-8.6, -6], [-8.6, 2], [-8.6, 10], [8.1, 0], [8.1, 8]]) {
      b.block(S.plant, x, LINK, z, 2.4, 1.8, 4, { bevel: 0.1 });
      if (b.near) for (const o of [-1, 1]) b.cylinder(S.metal, x, LINK + 1.8, z + o, 0.7, 0.15, 10);
    }
    if (b.near) b.box(S.steel, [-9, LINK + 0.3, -10], [-8.2, LINK + 1.0, 16]);
  }
}
