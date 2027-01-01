import type { MeshBuilder, Vec2 } from '../_kit/kit';
import { bx, cbx, circle, column, face, front, reveal, run, shape } from './geom';
import { DOOR_H, DOOR_W, FLANK_H, FLANK_X, GD, GF, GH, GW, GZ } from './layout';
import { M } from './materials';

const BACK = GZ - GD;

function leaf(b: MeshBuilder) {
  const w = DOOR_W, h = DOOR_H - 0.1;
  bx(b, M.door, 0, 0.05, -0.06, w, h, 0.06);
  if (!b.near) return;
  for (const s of [1, -1]) b.at(s > 0 ? 0 : w, 0, 0, s > 0 ? 0 : Math.PI, () => {
    const cols = 4, rows = 11, cw = (w - 0.1) / cols, rh = (h - 0.2) / rows;
    for (let i = 0; i <= cols; i++) bx(b, M.doorFine, 0.02 + i * cw, 0.1, 0.06, 0.08 + i * cw, h - 0.05, 0.1);
    for (let j = 0; j <= rows; j++) bx(b, M.doorFine, 0.02, 0.1 + j * rh, 0.06, w - 0.02, 0.15 + j * rh, 0.095);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = 0.05 + (i + 0.5) * cw, y = 0.12 + (j + 0.5) * rh;
      b.save().translate(x, y, 0.06).rotateX(Math.PI / 2);
      b.lathe(M.brass, [[0.06, 0], [0.035, 0.04], [0, 0.08]], 0, 0, 0, 5);
      b.restore();
    }
  });
}

/** Dark granite gateway with its studded doors. */
export function gate(b: MeshBuilder) {
  if (b.lod === 2) {
    bx(b, M.stone, -GW, -1, BACK, GW, GH, GF);
    front(b, M.dark, -DOOR_W, 0, DOOR_W, DOOR_H, GF + 0.05);
    return;
  }
  for (const s of [-1, 1]) {
    bx(b, M.stone, s * DOOR_W, -1, BACK, s * GW, DOOR_H, GF);
    // stepped plinth with a splayed moulding
    cbx(b, M.stoneTrim, s * (DOOR_W - 0.05), -1, BACK - 0.1, s * (GW + 0.18), 0.75, GF + 0.18);
    cbx(b, M.stoneTrim, s * (DOOR_W - 0.08), 0.75, BACK - 0.14, s * (GW + 0.24), 1.0, GF + 0.24, 0.1, true);
    cbx(b, M.stoneTrim, s * (DOOR_W - 0.02), 1.0, BACK - 0.06, s * (GW + 0.1), 1.35, GF + 0.1);
    if (b.near) {
      for (const [p, q] of [[DOOR_W + 0.05, DOOR_W + 0.3], [GW - 0.3, GW]]) {
        cbx(b, M.stoneTrim, s * p, 1.35, GF, s * q, DOOR_H, GF + 0.07);
        cbx(b, M.stoneTrim, s * (p - 0.05), 1.35, GF, s * (q + 0.05), 1.75, GF + 0.14);
      }
      cbx(b, M.stoneTrim, s * DOOR_W, 1.35, GF - 1.3, s * (DOOR_W - 0.1), DOOR_H, GF - 1.05);
      // notice board on the north pier
      if (s > 0) bx(b, M.board, 1.85, 1.85, GF, 2.3, 2.4, GF + 0.03);
      // floodlight on the pier
      b.save().translate(s * (GW + 0.1), GH - 0.2, GF + 0.45).rotateX(-0.9);
      b.block(M.iron, 0, 0, 0, 0.4, 0.1, 0.3, { bottom: true });
      b.restore();
    }
  }
  bx(b, M.stone, -GW, DOOR_H, BACK, GW, GH - 0.3, GF, true);
  cbx(b, M.stoneTrim, -GW - 0.12, GH - 0.3, BACK - 0.12, GW + 0.12, GH - 0.15, GF + 0.12, 0.03, true);
  cbx(b, M.stoneTrim, -GW - 0.3, GH - 0.15, BACK - 0.25, GW + 0.3, GH, GF + 0.25, 0.03, true);
  face(b, M.floorIn, [[-DOOR_W, 0.04, BACK], [DOOR_W, 0.04, BACK], [DOOR_W, 0.04, GF + 0.2], [-DOOR_W, 0.04, GF + 0.2]], [0, 1, 0]);
  // leaves folded inward
  b.at(-DOOR_W + 0.12, 0, GF - 1.2, Math.PI / 2 - 0.25, () => leaf(b));
  b.at(DOOR_W - 0.12, 0, GF - 1.2, Math.PI / 2 + 0.25, () => leaf(b));
  if (b.near) {
    cbx(b, M.stoneTrim, -DOOR_W, DOOR_H - 0.12, GF - 1.3, DOOR_W, DOOR_H, GF - 1.05, 0.03, true);
    b.block(M.lampIn, 0, DOOR_H - 0.06, BACK + 0.6, 0.6, 0.06, 0.15, { bottom: true });
  }
  vestibule(b);
}

/** The first bays of the prayer hall, seen through the doors. */
function vestibule(b: MeshBuilder) {
  const z0 = -2.6, z1 = -11, w = 3.2, h = 4.6;
  face(b, M.floorIn, [[-w, 0.04, z0], [w, 0.04, z0], [w, 0.04, z1], [-w, 0.04, z1]], [0, 1, 0]);
  face(b, M.ceiling, [[-w, h, z0], [w, h, z0], [w, h, z1], [-w, h, z1]], [0, -1, 0]);
  face(b, M.inside, [[-w, 0, z0], [-w, 0, z1], [-w, h, z1], [-w, h, z0]], [1, 0, 0]);
  face(b, M.inside, [[w, 0, z0], [w, 0, z1], [w, h, z1], [w, h, z0]], [-1, 0, 0]);
  front(b, M.inside, -w, 0, w, h, z1);
  front(b, M.dark, -1.2, 0, 1.2, 3, z1 + 0.02);
  bx(b, M.gold, -0.4, 0.6, z1, 0.4, 2.2, z1 + 0.3);
  for (const s of [-1, 1]) bx(b, M.insideRed, s * 1.2, 0, z1, s * 1.5, 3, z1 + 0.25);
  bx(b, M.insideRed, -1.6, 3, z1, 1.6, 3.5, z1 + 0.3);
  for (const z of [-5, -8.5]) {
    for (const s of [-1, 1]) column(b, M.inside, M.insideRed, s * 2.2, 0, z, h, 0.45);
    bx(b, M.insideRed, -w, h - 0.35, z - 0.25, w, h, z + 0.25, true);
    b.block(M.lampIn, 0, h - 0.5, z - 1.5, 1, 0.06, 0.2, { bottom: true });
  }
  if (b.near) for (let i = 0; i < 3; i++) b.block(M.accent[i], 0, 3.6 + i * 0.25, z1 + 0.1, 4 - i, 0.25, 0.2);
}

/** Cream wings either side of the gate with round lattice windows. */
export function flanks(b: MeshBuilder) {
  for (const s of [-1, 1]) {
    const zf = 0, x0 = GW, x1 = FLANK_X, depth = 2.6, eave = 3.15;
    const cx = s * 4.45;
    b.at(0, 0, zf, 0, () => {
      const a = Math.min(s * x0, s * x1), c = Math.max(s * x0, s * x1);
      const outer: Vec2[] = [[a, -1], [c, -1], [c, eave], [a, eave]];
      if (b.lod === 2) front(b, M.flank, a, 0, c, eave);
      else {
        const hole = circle(cx, 1.55, 0.55, b.pick(24, 10));
        shape(b, M.flank, outer, [hole]);
        reveal(b, M.niche, hole, 0.25);
        shape(b, M.niche, hole, [], -0.25);
        if (b.near) {
          for (let i = -2; i <= 2; i++) {
            const o = i * 0.2, l = Math.sqrt(0.56 * 0.56 - o * o);
            bx(b, M.redFine, cx + o - 0.035, 1.55 - l, -0.16, cx + o + 0.035, 1.55 + l, -0.08);
            bx(b, M.redFine, cx - l, 1.55 + o - 0.035, -0.15, cx + l, 1.55 + o + 0.035, -0.09);
          }
          b.tube(M.redFine, [...circle(cx, 1.55, 0.56, 24), [cx + 0.56, 1.55] as Vec2].map(([x, y]) => [x, y, -0.04] as const), 0.06, { radial: 6, caps: false });
        } else shape(b, M.niche, hole, [], -0.1);
      }
      // side and back
      const ox = s * x1;
      face(b, M.flank, [[ox, -1, 0], [ox, -1, -depth], [ox, FLANK_H, -depth], [ox, FLANK_H, -0.3], [ox, eave, -0.3], [ox, eave, 0]], [s, 0, 0]);
      // sloping red eave on brackets
      run(b, M.red, a - (s < 0 ? 0.3 : 0), c + (s > 0 ? 0.3 : 0), [[0.6, eave - 0.12], [0.6, eave], [-0.3, eave + 0.65], [-0.3, eave + 0.4], [0, eave - 0.12]]);
      if (b.near) {
        cbx(b, M.redFine, ox - 0.12, eave - 0.9, 0, ox + 0.12, eave - 0.1, 0.22, 0.03, true);
        cbx(b, M.redFine, ox - 0.12, eave - 0.4, 0, ox + 0.12, eave - 0.1, 0.45, 0.03, true);
        b.lathe(M.redFine, [[0, -0.2], [0.1, -0.05], [0.12, 0]], ox, eave - 0.9, 0.11, 8);
      }
      bx(b, M.flank, a, eave, -depth, c, FLANK_H, -0.3);
      if (b.near) for (let x = a + 0.15; x < c - 0.1; x += 0.3) front(b, M.dark, x, eave + 0.75, x + 0.1, eave + 0.95, -0.29);
      // plinth under the shrine figures
      cbx(b, M.trim, a, FLANK_H - 0.15, -1.2, c, FLANK_H, -0.15, 0.03, true);
    });
  }
  // shoe rack
  if (b.near) b.at(4.6, 0, 0.3, 0, () => {
    for (let i = 0; i < 3; i++) b.block(M.metal, 0, 0.15 + i * 0.28, 0, 1.5, 0.03, 0.35, { bottom: true });
    for (const x of [-0.75, 0, 0.75]) b.block(M.metal, x, 0, 0, 0.03, 0.75, 0.03);
  });
}
