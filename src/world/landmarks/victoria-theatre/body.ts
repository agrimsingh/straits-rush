// Elevations of the theatre, the concert hall and the link between them.
import type { Vec2, Vec3 } from '../_kit/kit';
import { base, bays, course, entablature, festoons, frontRun, gateArch, highWindow, lowWindow, oculus, parapet, pediment, plainRun, posts, run, segPediment, sideRun, type Ends } from './facade';
import { arc, band, bandedPair, blk, capital, column, face, fillFlat, fillPane, key, pane, pilaster, rail, rect, slab, wall, type B, type Hole } from './geom';
import { BACK, CENTRE, CENTRE_Z, CORNICE, FLOOR, FRONT, HALL_BACK, HALL_X, HALL_Z, ORDER, OUTER, PASS_SPRING, PASS_W, PAV_Z, PORTICO_W as PW, PORTICO_X as PX, PORTICO_Z as PZ, REAR, REAR_HALL, REAR_THEATRE, THEATRE_X } from './layout';
import { S } from './look';

const BOTH: Ends = [true, true], LEFT: Ends = [true, false], RIGHT: Ends = [false, true];
export const FRIEZE_Y = ORDER + 1.1, FRIEZE_Z = PZ - 0.18;
export const APEX = 4.3;
/** Top of the lower link between the wings. */
export const LINK = 16.4;
export const LINK_BACK = 23.0;

function portico(b: B) {
  const L = 2 * PW, D = FRONT - PZ, xs = [-4.3, 0, 4.3], cols = [-5.95, -2.15, 2.15, 5.95];
  run(b, [PW, PZ], [-PW, PZ], () => {
    base(b, L, xs.map((x) => gateArch(b, x, 2.7, 5.5)), BOTH);
    festoons(b, L);
    // Glazing set back behind the columns
    const g = -1.3;
    if (b.lod === 2) pane(b, S.foyer, -PW + 1, FLOOR, PW - 1, ORDER, -0.6);
    else {
      pane(b, S.foyer, -PW + 1.1, FLOOR, PW - 1.1, ORDER, g);
      for (const x of [-5.0, -3.6, -2.15, -0.75, 0.75, 2.15, 3.6, 5.0]) if (b.near || Math.abs(x) === 2.15) blk(b, S.steel, x - 0.05, FLOOR, x + 0.05, ORDER, g, g + 0.1, 'tb');
      for (const y of [FLOOR + 3.3, FLOOR + 6.6]) blk(b, S.metal, -PW + 1.1, y - 0.05, PW - 1.1, y + 0.05, g, g + 0.08, 'lr');
      face(b, S.soffit, [[-PW, ORDER, -D], [PW, ORDER, -D], [PW, ORDER, 0], [-PW, ORDER, 0]], [0, -1, 0]);
      face(b, S.white, [[-PW, FLOOR, g], [PW, FLOOR, g], [PW, FLOOR, 0], [-PW, FLOOR, 0]], [0, 1, 0]);
    }
    for (const x of cols) {
      b.block(S.white, x, FLOOR, -0.5, 1.05, 1.0, 1.0);
      column(b, x, -0.5, FLOOR + 1.0, ORDER, 0.42);
    }
    for (const k of [-1, 1]) {
      const x = k * (PW - 0.6);
      b.block(S.white, x, FLOOR, -0.6, 1.2, 1.0, 1.2);
      b.block(S.white, x, FLOOR + 1, -0.6, 1.0, ORDER - FLOOR - 1 - (b.near ? 1.05 : 0), 1.0, { top: false });
      if (b.near) capital(b, x, ORDER, 1.0, -1.1, -0.1);
      if (b.lod < 2) b.block(S.white, x, FLOOR, -D + 0.6, 1.0, ORDER - FLOOR, 1.2, { top: false });
    }
    for (const x of xs) rail(b, x - 1.65, x + 1.65, FLOOR, 1.0, -0.3);
    entablature(b, L, BOTH);
    pediment(b, PW - 0.2, APEX);
  });
  for (const k of [-1, 1]) {
    const a: Vec2 = k > 0 ? [PW, FRONT] : [-PW, PZ], c: Vec2 = k > 0 ? [PW, PZ] : [-PW, FRONT];
    run(b, a, c, (M) => {
      base(b, M, [gateArch(b, 0, 3.4, 5.6, false)], k > 0 ? RIGHT : LEFT);
      festoons(b, M);
      pane(b, S.foyer, -M / 2 + 1.1, FLOOR, M / 2 - 1.1, ORDER, b.lod === 2 ? -0.6 : -1.1);
      if (b.lod < 2) {
        face(b, S.white, [[-M / 2, FLOOR, -1.2], [M / 2, FLOOR, -1.2], [M / 2, FLOOR, 0], [-M / 2, FLOOR, 0]], [0, 1, 0]);
        if (b.near) for (const x of [-1.2, 0, 1.2]) blk(b, S.steel, x - 0.05, FLOOR, x + 0.05, ORDER, -1.1, -1.0, 'tb');
      }
      rail(b, -M / 2 + 1.2, M / 2 - 1.2, FLOOR, 1.0, -0.3);
      entablature(b, M, k > 0 ? RIGHT : LEFT);
      parapet(b, M, 1);
    });
  }
}

/** Arched entrance into the central passage. */
function entrance(b: B): Hole {
  const w = PASS_W, sp = PASS_SPRING, y1 = sp + w, D = 3.2;
  return {
    x0: -w, x1: w, y0: 0, y1, arch: w, d: D, reveal: S.lobby,
    fill: (z, o) => {
      fillPane(b, S.door, -w, 0, w, y1)(z, o);
      if (b.lod === 2) return;
      face(b, S.lobbyFloor, [[-w, 0.06, 0], [w, 0.06, 0], [w, 0.06, z], [-w, 0.06, z]], [0, 1, 0]);
      band(b, S.white, 0, sp, w, w + 0.45, 0, 0.14, b.pick(16, 8));
      for (const k of [-1, 1]) {
        const a = k * w, c = k * (w + 0.45);
        blk(b, S.white, Math.min(a, c), 0, Math.max(a, c), sp, 0, 0.14, 'tb');
        blk(b, S.white, Math.min(a, c) - 0.1, sp - 0.35, Math.max(a, c) + 0.1, sp, 0, 0.24);
        // Lantern
        const x = k * (w + 1.0);
        blk(b, S.metal, x - 0.04, 3.5, x + 0.04, 3.58, 0, 0.4);
        b.block(S.lamp, x, 3.6, 0.4, 0.26, 0.45, 0.26, { bottom: true });
        b.block(S.metal, x, 4.05, 0.4, 0.36, 0.08, 0.36, { bottom: true });
        // Open gate leaf
        if (b.near) for (let i = 0; i < 9; i++) b.box(S.metal, [k * (w - 0.15) - 0.02, 0.1, -0.9 - i * 0.22], [k * (w - 0.15) + 0.02, sp, -0.86 - i * 0.22], { top: false });
      }
      key(b, S.white, 0, y1 - 0.05, y1 + 1.0, 0.8, 0, 0.3);
      if (b.near) {
        for (const k of [-1, 1]) {
          const t = Math.PI / 2 + k * 0.8, P = (r: number, s: number): Vec2 => [Math.cos(t + s) * r, sp + Math.sin(t + s) * r];
          slab(b, S.small, [P(w, -0.07), P(w + 0.85, -0.1), P(w + 0.85, 0.1), P(w, 0.07)], 0, 0.24);
        }
        blk(b, S.metal, -w, sp - 0.05, w, sp + 0.05, -0.9, -0.8, 'lr');
        for (const x of [-1.4, -0.7, 0, 0.7, 1.4]) blk(b, S.metal, x - 0.02, sp, x + 0.02, sp + Math.sqrt(w * w - x * x), -0.88, -0.83, 'tb');
        for (const x of [-1.1, 0, 1.1]) blk(b, S.steel, x - 0.05, 0, x + 0.05, 2.8, z, z + 0.1, 'tb');
        blk(b, S.steel, -w, 2.75, w, 2.9, z, z + 0.12, 'lr');
      }
    },
  };
}

function centre(b: B) {
  run(b, [CENTRE, CENTRE_Z], [-CENTRE, CENTRE_Z], (L) => {
    base(b, L, [entrance(b)], BOTH);
    const split = FLOOR + 6.6, R = 2.7;
    wall(b, S.grey, -R, R, FLOOR, split, [highWindow(b, 0, { w: 2.0, y0: FLOOR + 1.2, y1: FLOOR + 5.0, s: S.winLit, seg: true })]);
    wall(b, S.grey, -R, R, split, ORDER, [-1.7, 0, 1.7].map((x): Hole => ({ x0: x - 0.3, x1: x + 0.3, y0: split + 0.6, y1: ORDER - 0.4, d: 0.15, fill: fillPane(b, S.win, x - 0.3, split + 0.6, x + 0.3, ORDER - 0.4) })));
    for (const k of [-1, 1]) {
      bandedPair(b, k * 0.85, split + 0.5, ORDER - 0.3, 0.2, 0, 2);
      const a = k < 0 ? -CENTRE : R, c = k < 0 ? -R : CENTRE;
      blk(b, S.white, a, FLOOR, c, ORDER, -0.2, 0.1, 'tb');
      blk(b, S.white, a - 0.05, FLOOR, c + 0.05, FLOOR + 0.9, 0, 0.55, 'b');
      for (const o of [3.3, 4.4]) b.at(0, 0, 0.1, 0, () => pilaster(b, k * o, FLOOR + 0.9, ORDER, 0.8, 0.3));
      b.at(k * (CENTRE + R) / 2, 0, 0.35, 0, () => entablature(b, CENTRE - R, BOTH));
    }
    entablature(b, L, BOTH);
    segPediment(b, 4.3, 2.9, CORNICE, 1.2);
  });
  for (const k of [-1, 1]) {
    const a: Vec2 = k > 0 ? [CENTRE, FRONT] : [-CENTRE, CENTRE_Z], c: Vec2 = k > 0 ? [CENTRE, CENTRE_Z] : [-CENTRE, FRONT];
    run(b, a, c, (M) => { rect(b, S.base, -M / 2, -0.6, M / 2, FLOOR); rect(b, S.white, -M / 2, FLOOR, M / 2, ORDER); course(b, M); });
  }
}

/** Pavilion on the Connaught Drive side. */
function hallPavilion(b: B, L: number) {
  base(b, L, [lowWindow(b, -L * 0.2, 1.5), lowWindow(b, L * 0.2, 1.5)], BOTH);
  const R = L / 2 - 1.8, split = FLOOR + 6.4;
  const holes: Hole[] = [-1.5, 0, 1.5].map((x) => ({ x0: x - 0.45, x1: x + 0.45, y0: FLOOR + 1.2, y1: FLOOR + 4.0, d: 0.25, fill: fillPane(b, S.win, x - 0.45, FLOOR + 1.2, x + 0.45, FLOOR + 4.0) }));
  wall(b, S.whiteFar, -R, R, FLOOR, split, holes);
  wall(b, S.whiteFar, -R, R, split, ORDER, [-1.5, 0, 1.5].map((x): Hole => ({ x0: x - 0.28, x1: x + 0.28, y0: split + 0.5, y1: ORDER - 0.5, d: 0.2, fill: fillPane(b, S.win, x - 0.28, split + 0.5, x + 0.28, ORDER - 0.5) })));
  for (const k of [-1, 1]) {
    bandedPair(b, k * 0.75, split + 0.4, ORDER - 0.4, 0.18, 0, 2);
    const a = k < 0 ? -L / 2 : R, c = k < 0 ? -R : L / 2;
    blk(b, S.white, a, FLOOR, c, ORDER, -0.3, 0.1, 'tb');
    for (const o of [0.5, 1.35]) b.at(0, 0, 0.1, 0, () => pilaster(b, k * (R + o), FLOOR, ORDER, 0.65, 0.25));
  }
  if (b.lod < 2) {
    band(b, S.white, 0, FLOOR + 4.5, 1.0, 1.35, 0, 0.15, b.pick(10, 5));
    fillFlat(b, S.recess)(0.03, arc(0, FLOOR + 4.5, 1.0, 8));
    blk(b, S.white, -R, split - 0.1, R, split + 0.2, 0, 0.25);
  }
  entablature(b, L, BOTH);
  segPediment(b, L / 2 - 0.3, 3.2, CORNICE, 1.4);
}

/** Colonnade between the pavilions. */
function colonnade(b: B, L: number) {
  const n = 6, xs = bays(L, n), top = 14.8, ord = 13.3, g = -1.8;
  base(b, L, xs.map((x) => gateArch(b, x, 2.9, 5.8, false)));
  pane(b, S.foyer, -L / 2, FLOOR, L / 2, ord, g);
  if (b.lod < 2) {
    face(b, S.soffit, [[-L / 2, ord, g], [L / 2, ord, g], [L / 2, ord, 0], [-L / 2, ord, 0]], [0, -1, 0]);
    face(b, S.white, [[-L / 2, FLOOR, g], [L / 2, FLOOR, g], [L / 2, FLOOR, 0], [-L / 2, FLOOR, 0]], [0, 1, 0]);
    for (const k of [-1, 1]) face(b, S.white, [[k * L / 2, FLOOR, g], [k * L / 2, ord, g], [k * L / 2, ord, 0], [k * L / 2, FLOOR, 0]], [-k, 0, 0]);
    if (b.near) for (const x of xs) for (const o of [-0.8, 0.8]) blk(b, S.steel, x + o - 0.05, FLOOR, x + o + 0.05, ord, g, g + 0.1, 'tb');
  }
  for (const x of posts(L, n, 0.6)) {
    b.block(S.white, x, FLOOR, -0.4, 1.2, 1.0, 0.8);
    if (b.lod === 2) b.block(S.white, x, FLOOR + 1, -0.4, 1.0, ord - FLOOR - 1, 0.6, { top: false });
    else bandedPair(b, x, FLOOR + 1, ord, 0.24, -0.5);
  }
  for (const x of xs) rail(b, x - L / n / 2 + 0.6, x + L / n / 2 - 0.6, FLOOR, 1.0, -0.2);
  entablature(b, L, [false, false], ord, top);
  // Attic with blind niches
  const z = -2.4, m = 12;
  face(b, S.deck, [[-L / 2, top, z], [L / 2, top, z], [L / 2, top, -0.5], [-L / 2, top, -0.5]], [0, 1, 0]);
  for (const k of [-1, 1]) face(b, S.white, [[k * L / 2, top, z], [k * L / 2, CORNICE, z], [k * L / 2, CORNICE, 0], [k * L / 2, top, 0]], [-k, 0, 0]);
  b.at(0, 0, z, 0, () => {
    wall(b, S.white, -L / 2, L / 2, top, ORDER + 0.6, b.lod === 2 ? [] : bays(L, m).map((x): Hole => ({ x0: x - 0.5, x1: x + 0.5, y0: top + 0.6, y1: ORDER + 0.2, arch: 0.5, d: 0.2, fill: fillFlat(b, S.whiteFar) })));
    if (b.near) for (const x of posts(L, m, 0.5).slice(1, -1)) bandedPair(b, x, top + 0.5, ORDER + 0.3, 0.14, 0, 2);
    entablature(b, L, [false, false], ORDER + 0.6, CORNICE);
    parapet(b, L, 6);
  });
}

/** Rear projection with a pediment over its middle bays. */
function rearBlock(b: B, L: number) {
  const mid = 11.4, side = (L - mid) / 2;
  for (const k of [-1, 1]) b.at(k * (mid + side) / 2, 0, 0, 0, () => frontRun(b, side, 1, k < 0 ? LEFT : RIGHT));
  const xs = bays(mid, 3);
  base(b, mid, xs.map((x) => lowWindow(b, x, 1.7, true)));
  const split = FLOOR + 6.2;
  wall(b, S.white, -mid / 2, mid / 2, FLOOR, split, xs.map((x) => highWindow(b, x)));
  wall(b, S.white, -mid / 2, mid / 2, split, ORDER, xs.map((x) => oculus(b, x, FLOOR + 7.6, 0.62, S.white)));
  for (const x of posts(mid, 3)) pilaster(b, x, FLOOR, ORDER);
  entablature(b, mid);
  pediment(b, mid / 2, 3.6);
}

export function body(b: B) {
  const inner = PX - PW, outer = PX + PW;
  for (const k of [-1, 1]) {
    b.at(k * PX, 0, 0, 0, () => portico(b));
    if (k > 0) { run(b, [inner, FRONT], [CENTRE, FRONT], (L) => frontRun(b, L, 2)); run(b, [OUTER, FRONT], [outer, FRONT], (L) => frontRun(b, L, 2, LEFT)); }
    else { run(b, [-CENTRE, FRONT], [-inner, FRONT], (L) => frontRun(b, L, 2)); run(b, [-outer, FRONT], [-OUTER, FRONT], (L) => frontRun(b, L, 2, RIGHT)); }
  }
  centre(b);

  // Concert hall side
  run(b, [-OUTER, FRONT], [-OUTER, PAV_Z], (L) => hallPavilion(b, L));
  run(b, [-OUTER, PAV_Z], [HALL_X, PAV_Z], (L) => plainRun(b, L, S.white, LEFT));
  run(b, [HALL_X, PAV_Z], [HALL_X, HALL_Z], (L) => colonnade(b, L));
  run(b, [HALL_X, HALL_Z], [-OUTER, HALL_Z], (L) => plainRun(b, L, S.white, RIGHT));
  run(b, [-OUTER, HALL_Z], [-OUTER, HALL_BACK], (L) => hallPavilion(b, L));
  run(b, [-OUTER, HALL_BACK], [REAR_HALL[0], HALL_BACK], (L) => frontRun(b, L, 1, LEFT));

  // Theatre side
  run(b, [OUTER, PAV_Z], [OUTER, FRONT], (L) => frontRun(b, L, 2, BOTH));
  run(b, [THEATRE_X, PAV_Z], [OUTER, PAV_Z], (L) => plainRun(b, L, S.grey, RIGHT));
  run(b, [THEATRE_X, BACK], [THEATRE_X, PAV_Z], (L) => sideRun(b, L, 9, LEFT));
  run(b, [REAR_THEATRE[1], BACK], [THEATRE_X, BACK], (L) => sideRun(b, L, 1, RIGHT));

  // Rear
  for (const [x0, x1] of [REAR_HALL, REAR_THEATRE]) {
    run(b, [x0, x0 === REAR_HALL[0] ? HALL_BACK : BACK], [x0, REAR], (L) => plainRun(b, L, S.grey, RIGHT));
    run(b, [x0, REAR], [x1, REAR], (L) => rearBlock(b, L));
    run(b, [x1, REAR], [x1, BACK], (L) => plainRun(b, L, S.grey, LEFT));
  }
  const C = 4.4;
  run(b, [REAR_HALL[1], BACK], [-C, BACK], (L) => sideRun(b, L, 2, RIGHT, LINK, false));
  run(b, [C, BACK], [REAR_THEATRE[0], BACK], (L) => sideRun(b, L, 1, LEFT, LINK, false));
  run(b, [-C, BACK], [-C, LINK_BACK], (L) => plainRun(b, L, S.white, LEFT, LINK));
  run(b, [C, LINK_BACK], [C, BACK], (L) => plainRun(b, L, S.white, RIGHT, LINK));
  run(b, [-C, LINK_BACK], [C, LINK_BACK], (L) => {
    base(b, L, [entrance(b)]);
    const ord = LINK - 2.1;
    wall(b, S.white, -L / 2, L / 2, FLOOR, ord, [-2, 0, 2].map((x) => highWindow(b, x, { w: 1.1, y0: FLOOR + 1, y1: ord - 1.6 })));
    entablature(b, L, [false, false], ord, LINK);
  });
  // Walls of the wings rising above the link
  for (const [x, k] of [[REAR_HALL[1], 1], [REAR_THEATRE[0], -1]] as const) {
    const pts: Vec3[] = [[x, LINK - 0.5, -12], [x, CORNICE, -12], [x, CORNICE, BACK], [x, LINK - 0.5, BACK]];
    face(b, S.white, pts, [k, 0, 0]);
  }
}
