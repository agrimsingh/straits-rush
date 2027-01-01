// The City Room canopy, the café pavilion, the faceted pavilions around the court and the dressing of the plaza.
import type { MeshBuilder, Surf, Vec3 } from '../_kit/kit';
import { BOX, cub, D_, E_, F, face, faceTo, hash, hull, LT, member, N_, RT, S_, SIDES, T_, UP, W_, Wall } from './geom';
import { M } from './mats';
import { CAFE, CANOPY as C, COURT, PAV_N, PAV_S, PODIUM as P, RUN_Z, TREES } from './plan';
import { doors, glazing, pendant, shelves, table } from './shops';
import { BED, BEDS, BENCHES, BOLLARDS, PLANTERS, TABLES } from './site';

const lerp3 = (a: Vec3, c: Vec3, t: number): Vec3 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
const GIRDER = C.clear, BEAM = C.clear + 0.9, UNDER = C.top - 0.3;
/** Lines of the two-way beam grid. */
export const BEAMS_X = Array.from({ length: 14 }, (_, i) => C.x0 + 2 + i * 6).filter((x) => x < C.x1);
export const BEAMS_Z = [C.z0 + 3, 38.5, 48, 58, C.z1 - 2.5];

/** Heavy V column: bronze-clad legs widening upward around a dark steel core. */
function tree(b: MeshBuilder, x: number, z: number) {
  const out = z > RUN_Z ? 1 : -1, top = GIRDER + 0.2;
  if (b.lod === 2) {
    for (const s of [-1, 1]) member(b, M.copper, [x, 0, z], [x + s * 5, top, z], 0.5, 0.6, 0.6, 0.8);
    return;
  }
  b.block(M.foot, x, -2, z, 2.2, 3, 2.2, { bevel: 0.1 });
  const foot: Vec3 = [x, 1, z];
  const heads: Vec3[] = [[x - 5, top, z], [x + 5, top, z], [x, BEAM + 0.2, z + 5.5 * out], [x, BEAM + 0.2, z - 3 * out]];
  heads.forEach((h, i) => {
    const k = i < 2 ? 1 : 0.8;
    member(b, M.copper, foot, h, 0.42 * k, 0.5 * k, 0.5 * k, 0.85 * k);
    // exposed steel web along the leg
    member(b, M.joint, lerp3(foot, h, 0.02), h, 0.46 * k, 0.16 * k, 0.54 * k, 0.3 * k);
    if (b.lod === 0) member(b, M.joint, lerp3(foot, h, 0.94), h, 0.56 * k, 0.9 * k, 0.58 * k, 0.95 * k, true);
  });
  member(b, M.joint, [x, 0.9, z], [x, 2.4, z], 0.75, 0.75, 0.6, 0.6, true);
}

export function canopy(b: MeshBuilder) {
  const yG = C.top, near = b.lod === 0;
  cub(b, M.paving, C.x0, 0.08, C.z0 - 1, C.x1, 0.08, C.z1, T_);
  if (b.lod === 2) {
    cub(b, M.pvFar, C.x0, yG, C.z0, C.x1, yG, C.z1, T_ | D_);
    for (const z of [38.5, 58]) cub(b, M.copper, C.x0, GIRDER, z - 0.5, C.x1, UNDER, z + 0.5, N_ | S_ | D_);
    for (let i = 0; i < BEAMS_X.length; i += 2) cub(b, M.copper, BEAMS_X[i] - 0.4, BEAM, C.z0, BEAMS_X[i] + 0.4, UNDER, C.z1, E_ | W_ | D_);
  } else {
    // photovoltaic glazing over most of the roof, clear strips along the edges
    const p0 = C.z0 + 3, p1 = C.z1 - 6;
    cub(b, near ? M.pvGlass : M.pvFar, C.x0, yG, p0, C.x1, yG, p1, near ? T_ : T_ | D_);
    for (const [z0, z1] of [[C.z0, p0], [p1, C.z1]]) cub(b, near ? M.canopyGlass : M.canopyFar, C.x0, yG, z0, C.x1, yG, z1, near ? T_ : T_ | D_);
    if (near) {
      for (let x = C.x0; x <= C.x1 + 0.01; x += 3) cub(b, M.copperRib, x - 0.08, UNDER, C.z0, x + 0.08, yG + 0.05, C.z1, E_ | W_ | D_ | T_);
      for (let z = C.z0; z <= C.z1 + 0.01; z += 1.5) cub(b, M.copperRib, C.x0, yG - 0.15, z - 0.04, C.x1, yG, z + 0.04, N_ | S_ | D_);
    }
    cub(b, M.copper, C.x0, yG - 0.6, C.z1 - 0.2, C.x1, yG + 0.1, C.z1 + 0.1, SIDES | D_ | T_);
    for (const x of [C.x0, C.x1]) cub(b, M.copper, x - 0.15, yG - 0.6, C.z0, x + 0.15, yG + 0.1, C.z1, SIDES | D_ | T_);
    // deep two-way grid
    for (const x of BEAMS_X) {
      cub(b, M.copper, x - 0.35, BEAM, C.z0 - 1, x + 0.35, UNDER, C.z1 + 0.6, E_ | W_ | S_ | T_);
      cub(b, M.joint, x - 0.35, BEAM - 0.12, C.z0 - 1, x + 0.35, BEAM, C.z1 + 0.6, E_ | W_ | S_ | D_);
      if (near) for (let z = C.z0 + 6; z < C.z1 - 3; z += 9.5) cub(b, M.lamp, x - 0.15, BEAM - 0.18, z - 0.4, x + 0.15, BEAM - 0.12, z + 0.4, D_ | SIDES);
    }
    for (const z of BEAMS_Z) {
      const main = z === 38.5 || z === 58, y = main ? GIRDER : BEAM + 0.3, w = main ? 0.5 : 0.3;
      cub(b, M.copper, C.x0 - 0.4, y, z - w, C.x1 + 0.4, UNDER, z + w, SIDES | T_);
      cub(b, M.joint, C.x0 - 0.4, y - 0.12, z - w, C.x1 + 0.4, y, z + w, SIDES | D_);
    }
  }
  for (const [x, z] of TREES) tree(b, x, z);
  if (b.lod < 2) screen(b);
  cafe(b);
  court(b);
  grounds(b);
}

/** Silver louvred screen hung on the eastern half of the park edge. */
function screen(b: MeshBuilder) {
  const z = C.z1 - 3.4, x0 = -16, x1 = C.x1 - 1, y0 = 6.8, y1 = BEAM, near = b.lod === 0;
  const left = (y: number) => x0 + ((y1 - y) / (y1 - y0)) * 8;
  for (let x = x0 + 5; x <= x1 - 1; x += 4) cub(b, M.screen, x - 0.1, Math.max(y0, y1 - ((x - x0) / 8) * (y1 - y0)), z - 0.2, x + 0.1, y1, z + 0.2, SIDES);
  cub(b, M.screen, x1 - 0.2, 0, z - 0.25, x1 + 0.2, y1, z + 0.25, SIDES);
  member(b, M.screen, [x0, y1, z], [x1, y1, z], 0.22, 0.22);
  member(b, M.screen, [left(y0), y0, z], [x1, y0, z], 0.22, 0.22);
  member(b, M.screen, [x0, y1, z], [left(y0), y0, z], 0.22, 0.25);
  const step = near ? 0.5 : 1.5, t = near ? 0.32 : 0.95;
  for (let y = y0 + step; y < y1 - 0.2; y += step) {
    const a = left(y);
    face(b, M.screen, [[a, y, z + 0.18], [x1, y, z + 0.18], [x1, y + t, z - 0.18], [a, y + t, z - 0.18]]);
    face(b, M.screen, [[x1, y, z + 0.18], [a, y, z + 0.18], [a, y + t, z - 0.18], [x1, y + t, z - 0.18]]);
  }
}

/** Glass café pavilion standing inside the City Room. */
function cafe(b: MeshBuilder) {
  const { x0, x1, z0, z1, h } = CAFE, y = 0.15, lod = b.lod;
  cub(b, M.white, x0 - 0.6, h, z0 - 0.6, x1 + 0.6, h + 0.7, z1 + 0.6, SIDES | T_ | D_);
  if (lod > 0) { cub(b, M.lobby, x0, 0, z0, x1, h, z1, SIDES); return; }
  cub(b, M.darkStone, x0 - 0.2, 0, z0 - 0.2, x1 + 0.2, y, z1 + 0.2, SIDES | T_);
  const S = new Wall(b, [x0, z1], [x1, z1]);
  b.shade({ glow: 1, phase: 1.2 }, () => {
    cub(b, M.inFloor, x0, y + 0.01, z0, x1, y + 0.01, z1, T_);
    cub(b, M.inCeil, x0, h - 0.01, z0, x1, h - 0.01, z1, D_);
    // timber core with the counter
    cub(b, M.inWood, x0 + 5, y, z0 + 1.6, x1 - 5, h, z0 + 2.2, SIDES);
    shelves(S, 5.3, S.len - 5.3, -4.3, 7, 1.5, 3);
    cub(b, M.inDark, x0 + 5, y, z0 + 3, x1 - 5, y + 1, z0 + 3.7, SIDES);
    cub(b, M.white, x0 + 4.9, y + 1, z0 + 2.95, x1 - 4.9, y + 1.06, z0 + 3.8, SIDES | T_);
    for (const u of [1.8, S.len - 1.8]) for (const o of [-1.6, -4.6]) { table(S, u, o, y); pendant(S, u, 2.7, o, h); }
  });
  const ring: [number, number][] = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
  ring.forEach((p, i) => {
    const w = new Wall(b, p, ring[(i + 1) % 4]);
    glazing(w, 0, w.len, y, h, 0, 2.1, [3], M.steel);
    if (i === 0) doors(w, w.len / 2, y, 0.02, 2.2, 2.7, M.steel);
  });
}

/** Recessed glazed front of an eatery in a pavilion wall. */
function front(w: Wall, a: number, c: number, top = 3.5, d = 4) {
  const lod = w.b.lod, o = -0.8;
  if (lod === 2) { w.q(M.lobby, a, c, 0, top, 0.05, -1); return; }
  w.b.shade({ ao: w.deep(0, 0.8, 0.5) }, () => w.shell(null, M.rustDark, a, c, 0, top, 0.8, 0, M.rustDark, null));
  w.h(M.pavingDark, a, c, 0.1, o, 0.1);
  if (lod === 1) { w.q(M.lobby, a, c, 0, top, o, -1); return; }
  w.b.shade({ glow: 0.8, phase: 1.15 }, () => {
    w.shell(M.inWood, M.inWall, a, c, 0.1, top, d, o, M.inCeil, M.inFloor);
    w.box(M.inDark, a + 1, c - 1, 0.1, 1.05, o - d + 0.8, o - d + 1.4, F | UP | LT | RT);
    for (let u = a + 1.2; u < c - 0.8; u += 2) pendant(w, u, 2.6, o - 1.6, top);
    for (let u = a + 1.5; u < c - 1.2; u += 3) if (Math.abs(u - (a + c) / 2) > 1.5) table(w, u, o - 1.2);
  });
  glazing(w, a, c, 0.1, top, o, 1.6, [2.8]);
  doors(w, (a + c) / 2, 0.1, o + 0.02, 2, 2.6);
}

type P2 = [number, number];
/** Faceted rust-clad volume. `open` lists glazed spans [x0, x1] on the straight court edge, given first. */
function faceted(b: MeshBuilder, base: P2[], roof: Vec3[], open: P2[], lawn = true) {
  const A = base.map(([x, z]): Vec3 => [x, -2, z]);
  hull(b, (i) => (i % 2 ? M.rustDark : M.redWall), A, roof, [0]);
  // court edge
  const [p, q] = [base[0], base[1]], flip = (q[0] - p[0]) * (base[3][1] - p[1]) > 0;
  const w = flip ? new Wall(b, q, p) : new Wall(b, p, q);
  const [ya, yb] = flip ? [roof[1][1], roof[0][1]] : [roof[0][1], roof[1][1]];
  const yAt = (u: number) => ya + ((yb - ya) * u) / w.len;
  const spans = open.map(([x0, x1]) => [Math.min(w.u(x0), w.u(x1)), Math.max(w.u(x0), w.u(x1))]).sort((m, n) => m[0] - n[0]);
  const piece = (u0: number, u1: number, y0: number) => face(b, M.redWall, [w.p(u0, y0), w.p(u1, y0), w.p(u1, yAt(u1)), w.p(u0, yAt(u0))]);
  let u = 0;
  for (const [a, c] of spans) { piece(u, a, -2); piece(a, c, 3.5); w.q(M.redWall, a, c, -2, 0); front(w, a, c); u = c; }
  piece(u, w.len, -2);
  // folded roof
  const n = roof.length, mid: Vec3 = [roof.reduce((s, r) => s + r[0], 0) / n, roof.reduce((s, r) => s + r[1], 0) / n, roof.reduce((s, r) => s + r[2], 0) / n];
  const inner = roof.map((r) => lerp3(r, mid, 0.16));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faceTo(b, M.rustDark, [roof[i], roof[j], inner[j], inner[i]], [0, 1, 0]);
    faceTo(b, lawn ? M.lawn : M.pavingPale, [inner[i], inner[j], mid], [0, 1, 0]);
    if (b.lod < 2) member(b, M.redWall, [roof[i][0], roof[i][1] + 0.25, roof[i][2]], [roof[j][0], roof[j][1] + 0.25, roof[j][2]], 0.18, 0.3);
  }
  return mid[1];
}

/** Eatery fronts on the court: [x0, x1, sign]. */
export const SOUTH_FRONTS: [number, number, string][] = [[12, 21, 'M&T BISTRO'], [24, 33, "CHEFLAM'S"], [47.5, 55, "L'ARTE"]];
export const NORTH_FRONTS: [number, number, string][] = [[47.5, 55, 'PURA BRASA'], [38.5, 42.5, 'LONGBRIDGE']];

function court(b: MeshBuilder) {
  const K = COURT, N = PAV_N, S = PAV_S, lod = b.lod, near = lod === 0;
  // south pavilion: a long folded wedge
  faceted(b, [[S.x0 + 2, S.z0], [K.stair, S.z0], [S.x1, S.z0 + 3], [S.x1 - 6, S.z1], [S.x0 + 22, S.z1 + 1], [S.x0, S.z1 - 3]],
    [[S.x0 + 4, S.h, S.z0], [K.stair, K.h + 0.6, S.z0], [S.x1 - 2, K.h + 0.4, S.z0 + 3.5], [S.x1 - 10, K.h + 1.4, S.z1 - 3], [S.x0 + 20, S.h + 1, S.z1 - 2.5], [S.x0 + 3, S.h + 0.4, S.z1 - 4.5]],
    SOUTH_FRONTS.map(([a, c]) => [a, c]));
  // north pavilion
  faceted(b, [[N.x0, N.z1], [K.stair, N.z1], [N.x1, N.z1 - 2.5], [N.x1 - 5, N.z0], [N.x0 + 5, N.z0], [N.x0 - 1, N.z0 + 4]],
    [[N.x0 + 1.5, N.h, N.z1], [K.stair, K.h + 0.6, N.z1], [N.x1 - 1.5, K.h + 0.4, N.z1 - 3], [N.x1 - 7, K.h + 1.2, N.z0 + 1.8], [N.x0 + 7, N.h + 0.6, N.z0 + 1.8], [N.x0 + 1.5, N.h + 0.2, N.z0 + 4.5]],
    NORTH_FRONTS.map(([a, c]) => [a, c]));
  // glazed bay on the park side of the south pavilion
  const out = new Wall(b, [S.x0 + 5, S.z1 - 1.2], [S.x0 + 15, S.z1 + 0.6]);
  out.box(M.rustDark, 0, out.len, -2, 4.2, -3, 0, BOX | 32);
  out.q(M.lobby, 1, out.len - 1, 0.2, 3.2, 0.04, -1);
  if (near) for (let u = 1; u <= out.len - 0.99; u += (out.len - 2) / 5) out.box(M.shopFrame, u - 0.06, u + 0.06, 0.2, 3.2, 0, 0.15, F | LT | RT);

  // court floor
  cub(b, M.pavingPale, C.x1, 0.09, K.z0, K.stair, 0.09, K.z1, T_);
  if (lod < 2) for (const z of [K.z0 + 2.5, K.z1 - 2.5]) cub(b, M.pavingDark, C.x1, 0.1, z - 0.5, K.stair, 0.1, z + 0.5, T_);

  // broad stair rising out of the court
  const steps = near ? 24 : lod === 1 ? 8 : 0, run = (K.x1 - 2 - K.stair) / Math.max(steps, 1), rise = K.h / Math.max(steps, 1);
  if (steps) for (let i = 0; i < steps; i++) {
    const x = K.stair + i * run;
    cub(b, i % 2 ? M.pavingPale : M.kerb, x, (i) * rise, K.z0, x + run, (i + 1) * rise, K.z1, W_ | T_);
  } else face(b, M.pavingPale, [[K.stair, 0, K.z0], [K.stair, 0, K.z1], [K.x1 - 2, K.h, K.z1], [K.x1 - 2, K.h, K.z0]]);
  cub(b, M.pavingPale, K.x1 - 2, K.h, K.z0 - 3, K.x1 + 1, K.h, K.z1 + 3, T_);
  cub(b, M.redWall, K.x1 - 2, -2, K.z0 - 3, K.x1 + 1, K.h, K.z1 + 3, SIDES);
  for (const [z0, z1] of [[K.z0 - 0.6, K.z0], [K.z1, K.z1 + 0.6]]) {
    faceTo(b, M.redWall, [[K.stair, -2, z1], [K.x1 - 2, -2, z1], [K.x1 - 2, K.h + 1, z1], [K.stair, 1, z1]], [0, 0, 1]);
    faceTo(b, M.redWall, [[K.stair, -2, z0], [K.x1 - 2, -2, z0], [K.x1 - 2, K.h + 1, z0], [K.stair, 1, z0]], [0, 0, -1]);
    faceTo(b, M.rustDark, [[K.stair, 1, z0], [K.stair, 1, z1], [K.x1 - 2, K.h + 1, z1], [K.x1 - 2, K.h + 1, z0]], [0, 1, 0]);
  }
  // footbridge between the roofs
  const bx0 = K.bridge - 1.6, bx1 = K.bridge + 1.6, by = K.h + 0.9;
  cub(b, M.pavingPale, bx0, by - 0.5, K.z0 - 0.5, bx1, by, K.z1 + 0.5, T_);
  cub(b, M.rustDark, bx0, by - 0.5, K.z0 - 0.5, bx1, by, K.z1 + 0.5, E_ | W_ | D_);
  if (lod === 2) return;
  for (const x of [bx0 + 0.05, bx1 - 0.05]) {
    cub(b, near ? M.railClear : M.rail, x, by, K.z0, x, by + 1.1, K.z1, E_ | W_);
    cub(b, M.steel, x - 0.04, by + 1.1, K.z0, x + 0.04, by + 1.16, K.z1, E_ | W_ | T_ | D_);
    if (near) for (let z = K.z0 + 0.5; z < K.z1; z += 1.7) cub(b, M.steel, x - 0.03, by, z - 0.03, x + 0.03, by + 1.1, z + 0.03, SIDES);
  }
  const zm = (K.z0 + K.z1) / 2;
  member(b, M.steel, [K.stair, 1, zm], [K.x1 - 2, K.h + 1, zm], 0.04, 0.04);
  if (near) {
    for (let i = 0; i <= 4; i++) { const t = i / 4, x = K.stair + t * (K.x1 - 2 - K.stair); cub(b, M.steel, x - 0.03, t * K.h, zm - 0.03, x + 0.03, t * K.h + 1, zm + 0.03, SIDES); }
    for (let z = K.z0 + 1.5; z < K.z1; z += 3) cub(b, M.lamp, K.bridge - 0.2, by - 0.53, z - 0.2, K.bridge + 0.2, by - 0.5, z + 0.2, D_);
    for (let i = 3; i < steps; i += 5) for (const z of [K.z0 + 0.02, K.z1 - 0.02]) cub(b, M.lampDim, K.stair + i * run, i * rise + 0.4, z, K.stair + i * run + 0.3, i * rise + 0.5, z, N_ | S_);
  }
}

function seat(b: MeshBuilder, x: number, z: number, y: number, rot: number, s: Surf = M.timber) {
  b.at(x, y, z, rot, () => {
    cub(b, s, -0.22, 0.42, -0.22, 0.22, 0.46, 0.22, SIDES | T_ | D_);
    cub(b, s, -0.22, 0.46, -0.24, 0.22, 0.85, -0.2, SIDES | T_);
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cub(b, M.shopFrame, i * 0.19 - 0.02, 0, j * 0.19 - 0.02, i * 0.19 + 0.02, 0.42, j * 0.19 + 0.02, SIDES);
  });
}

function grounds(b: MeshBuilder) {
  if (b.lod === 2) return;
  const near = b.lod === 0;
  // aprons in front of the podium
  cub(b, M.paving, P.x0 - 4, 0.06, P.z1, C.x0, 0.06, 38, T_);
  cub(b, M.paving, C.x1, 0.06, P.z1, COURT.x1, 0.06, COURT.z0, T_);
  cub(b, M.paving, P.x0 - 4, 0.06, BED.z0 - 0.2, P.x1 + 1, 0.06, P.z0, T_);
  cub(b, M.paving, P.x0 - 4, 0.06, P.z0, P.x0, 0.06, P.z1, T_);
  cub(b, M.kerb, P.x0 - 4, -0.5, BED.z0 - 0.4, P.x1 + 1, 0.12, BED.z0 - 0.2, N_ | T_);
  for (const [x0, x1] of BEDS) {
    cub(b, M.kerb, x0, 0, BED.z0, x1, 0.25, BED.z1, SIDES);
    cub(b, near ? M.soil : M.lawn, x0, 0.25, BED.z0, x1, 0.25, BED.z1, T_);
  }
  // darker inlay bands and a drain across the plaza
  for (const z of [RUN_Z - 5.8, RUN_Z + 6.2]) cub(b, M.pavingDark, C.x0, 0.1, z - 0.4, C.x1, 0.1, z + 0.4, T_);
  for (let x = C.x0 + 5; x < C.x1; x += 10) cub(b, M.pavingDark, x - 0.3, 0.095, C.z0, x + 0.3, 0.095, C.z1, T_);
  cub(b, M.kerb, C.x0, -0.5, C.z1, PAV_S.x0, 0.14, C.z1 + 0.25, N_ | S_ | T_);
  if (near) cub(b, M.shopFrame, C.x0, 0.1, 33.4, C.x1, 0.1, 33.6, T_);

  for (const [x0, z0, x1, z1, y, h] of PLANTERS) {
    cub(b, M.kerb, x0, y - 0.3, z0, x1, y + h, z1, SIDES);
    const t = 0.2;
    cub(b, M.kerb, x0, y + h, z0, x1, y + h, z0 + t, T_); cub(b, M.kerb, x0, y + h, z1 - t, x1, y + h, z1, T_);
    cub(b, M.kerb, x0, y + h, z0 + t, x0 + t, y + h, z1 - t, T_); cub(b, M.kerb, x1 - t, y + h, z0 + t, x1, y + h, z1 - t, T_);
    cub(b, near ? M.soil : M.lawn, x0 + t, y + h, z0 + t, x1 - t, y + h, z1 - t, T_);
  }
  if (!near) return;
  for (const [x, z] of BOLLARDS) {
    b.cylinder(M.shopFrame, x, 0.08, z, 0.1, 0.75, 8, { top: false });
    b.cylinder(M.lamp, x, 0.83, z, 0.09, 0.12, 8, { top: false });
    b.cylinder(M.shopFrame, x, 0.95, z, 0.11, 0.06, 8);
  }
  for (const [x, z, alongX] of BENCHES) b.at(x, 0.08, z, alongX ? 0 : Math.PI / 2, () => {
    for (let i = 0; i < 4; i++) cub(b, M.timber, -1.5, 0.4, -0.25 + i * 0.13, 1.5, 0.46, -0.14 + i * 0.13, SIDES | T_ | D_);
    for (const s of [-1.1, 1.1]) cub(b, M.kerb, s - 0.1, 0, -0.22, s + 0.1, 0.4, 0.22, SIDES);
  });
  // street fixtures: hydrants and steel bollards
  for (const [x, z] of [[-10.5, BED.z0 - 0.1], [-60.75, P.z0 - 2.5], [-84, 16]]) {
    b.cylinder(M.red, x, 0.06, z, 0.13, 0.8, 8);
    b.cylinder(M.red, x, 0.86, z, 0.13, 0.12, 8, { rTop: 0.04 });
    cub(b, M.red, x - 0.22, 0.6, z - 0.06, x + 0.22, 0.72, z + 0.06, SIDES | T_);
  }
  for (let z = -16; z <= 10; z += 2.2) b.cylinder(M.steel, P.x1 + 1.2, 0.08, z, 0.1, 0.9, 8);
  for (const x of [-53.6, -72.2, 22]) b.cylinder(M.steel, x, 0.06, P.z0 - 1.5, 0.1, 0.9, 8);
  TABLES.forEach(([x, z], i) => {
    const y = 0.08;
    b.cylinder(M.white, x, y + 0.72, z, 0.45, 0.04, 12, { bottom: true });
    b.cylinder(M.shopFrame, x, y, z, 0.04, 0.72, 6, { top: false });
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + hash(i) * 3; seat(b, x + Math.sin(a) * 0.8, z + Math.cos(a) * 0.8, y, a + Math.PI); }
    if (x < C.x0) {
      b.cylinder(M.shopFrame, x, y + 0.7, z, 0.03, 1.8, 6, { top: false });
      const ring = Array.from({ length: 8 }, (_, k): Vec3 => [x + Math.cos(k * 0.785) * 1.5, y + 2.2, z + Math.sin(k * 0.785) * 1.5]);
      ring.forEach((p, k) => { const q = ring[(k + 1) % 8], t: Vec3 = [x, y + 2.6, z]; faceTo(b, M.canvas, [p, q, t], [0, 1, 0]); faceTo(b, M.canvas, [p, q, t], [0, -1, 0]); });
    }
  });
}
