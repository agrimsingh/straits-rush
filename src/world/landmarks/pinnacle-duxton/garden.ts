// West front, lower court deck and upper garden deck.
import { ringCCW, type MeshBuilder, type Surf, type Vec2, type Vec3 } from '../_kit/kit';
import { estateSign, lampPost, panels, pavilion, rail, run, zigzag } from './fittings';
import { ALLOTMENT, BERM, CANOPY, CHEEKS, COURT_BOX as C, COURT_WALL, DECK_PATHS, LINK_LANDING, LINK_RAMP, LINK_STAIR, LOWER, MAIN_SIGN, PAVILIONS, PLAYGROUNDS, RAMP as R, rampFoot, SHELTER as S, SOUTH_STAIR, SPLIT, STAIR_APRON, stairSlope, SUNK, TERRACES, terraceH, TRACES, UPPER, wa, WEST, type Pad, type Terrace } from './grounds';
import { BASE, LINKWAY, mix2, TOWERS, type P2 } from './layout';
import { M } from './palette';
import { along, blk, cube, deck, field, flat, front, quadUV, ribbon, upQuad, wallSeg } from './shapes';

export const DECK_LAMPS: P2[] = [[-30, 48.6], [-12, 48.6], [5.5, 48.5], [20, 41.5], [-1.8, 64], [12.3, 60], [12.3, 78], [-36, 58], [-24, 70.5], [-48, 41], [-30, 35]].map(([s, d]) => wa(s, d));
export const LOW_LAMPS: P2[] = [[-38.5, 17], [-10, 6], [12, 6], [31, 12], [35, 22]].map(([s, d]) => wa(s, d));

// Boxes in the west frame, given by depth.
const box = (b: MeshBuilder, s: Surf, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, skip = 'b') => cube(b, s, s0, y0, -d1, s1, y1, -d0, skip);
const top = (b: MeshBuilder, s: Surf, s0: number, s1: number, d0: number, d1: number, y: number, down = false) => flat(b, s, s0, s1, -d1, -d0, y, down);
const inWest = (b: MeshBuilder, fn: () => void) => b.at(WEST.o[0], 0, WEST.o[1], WEST.rot, fn);
const onPad = (b: MeshBuilder, p: Pad, y: number, fn: () => void) => b.at(p.c[0], y, p.c[1], p.rot, fn);

/** One ramp flight in the west frame. */
function flight(b: MeshBuilder, x0: number, y0: number, x1: number, y1: number, d0: number, d1: number, foot: number) {
  const z = -d0, zb = -d1, sl = (y1 - y0) / (x1 - x0), n = Math.hypot(1, sl);
  const P = (x: number, y: number, zz: number): Vec3 => [x, y, zz];
  panels(b, x0, x1, foot, y0 - 0.35, z, 2, y1 - 0.35);
  const uv: Vec2[] = [[x0, y0 - 0.4], [x1, y1 - 0.4], [x1, y1 + 0.12], [x0, y0 + 0.12]];
  quadUV(b, M.slabDark, [P(x0, y0 - 0.4, z + 0.1), P(x1, y1 - 0.4, z + 0.1), P(x1, y1 + 0.12, z + 0.1), P(x0, y0 + 0.12, z + 0.1)], [0, 0, 1], uv);
  quadUV(b, M.slabDark, [P(x0, y0 + 0.12, z + 0.1), P(x1, y1 + 0.12, z + 0.1), P(x1, y1 + 0.12, z - 0.3), P(x0, y0 + 0.12, z - 0.3)], [-sl / n, 1 / n, 0], uv);
  quadUV(b, M.deckPath, [P(x0, y0, z), P(x1, y1, z), P(x1, y1, zb), P(x0, y0, zb)], [-sl / n, 1 / n, 0], [[x0, 0], [x1, 0], [x1, d1 - d0], [x0, d1 - d0]]);
  rail(b, x0, x1, y0 + 0.12, z - 0.15, y1 + 0.12, 1.0);
  if (b.lod === 0) {
    // Low planting behind the parapet.
    quadUV(b, M.greenWall, [P(x0, y0 + 0.45, z - 0.35), P(x1, y1 + 0.45, z - 0.35), P(x1, y1 + 0.45, z - 0.8), P(x0, y0 + 0.45, z - 0.8)], [0, 1, 0], uv);
    quadUV(b, M.greenWall, [P(x0, y0, z - 0.35), P(x1, y1, z - 0.35), P(x1, y1 + 0.45, z - 0.35), P(x0, y0 + 0.45, z - 0.35)], [0, 0, 1], uv);
  }
}

export type SignFn = (i: number, p: Vec2, y: number, nx: number, nz: number, w: number) => void;

function westFront(b: MeshBuilder, sign: SignFn) {
  const lod = b.lod, D = R.depth, L = R.lane, g0 = R.head, g1 = R.head + R.gate;
  const out = (i: number, s: number, y: number, d: number, w: number) => sign(i, wa(s, d), y, -WEST.n[0], -WEST.n[1], w);
  inWest(b, () => {
    // Ramps either side of the exit.
    for (const k of [-1, 1]) {
      const X = (a: number, c: number): [number, number] => (k > 0 ? [a, c] : [-c, -a]);
      const F = (a: number, ya: number, c: number, yc: number, d0: number, d1: number, foot: number) => (k > 0 ? flight(b, a, ya, c, yc, d0, d1, foot) : flight(b, -c, yc, -a, ya, d0, d1, foot));
      F(R.mid, R.landing, rampFoot(k), 0.15, 0, L, -1);
      F(R.mid, R.landing, g0, SUNK, L, D, -1);
      const [a, c] = X(g0, g1);
      flight(b, a, SUNK, c, SUNK, L, D, -1);
      const e = k * g1;
      quadUV(b, M.stripes, [[e, -1, -L], [e, -1, -D], [e, SUNK, -D], [e, SUNK, -L]], [k, 0, 0], [[0, -1], [2, -1], [2, SUNK], [0, SUNK]]);
    }
    // Landing over the exit.
    top(b, M.deckPath, -R.mid, R.mid, 0, D, R.landing);
    for (const [a, c] of [[-R.mid, -R.exit], [R.exit, R.mid]]) panels(b, a, c, -1, R.landing - 0.35, 0, 2);
    box(b, M.canopy, -R.mid, R.mid, R.clear, R.landing + 0.12, -0.12, 0.3, 'k');
    rail(b, -R.mid, R.mid, R.landing + 0.12, -0.15, R.landing + 0.12, 1.0);
    if (lod < 2) {
      const deep = 12;
      front(b, M.shade, -R.exit, R.exit, 0, R.clear, -deep);
      top(b, M.soffit, -R.exit, R.exit, 0.3, deep, R.clear, true);
      box(b, M.concrete, -R.exit - 0.3, -R.exit, 0, R.clear, 0, deep, 'fklbt');
      box(b, M.concrete, R.exit, R.exit + 0.3, 0, R.clear, 0, deep, 'fkrbt');
      top(b, M.asphalt, -R.exit, R.exit, 0, deep, 0.1);
    } else front(b, M.void, -R.exit, R.exit, 0, R.clear, 0);
    if (lod === 0) {
      for (const x of [-2.6, 2.6]) { box(b, M.red, x - 0.22, x + 0.22, 2.99, 3.43, -0.16, -0.12, 'k'); box(b, M.railWhite, x - 0.15, x + 0.15, 3.17, 3.25, -0.18, -0.16, 'k'); }
      box(b, M.red, R.exit + 0.1, R.exit + 0.8, 1.9, 2.5, -0.1, -0.05, 'k');
      box(b, M.signBoard, R.exit + 0.1, R.exit + 0.8, 1.3, 1.9, -0.1, -0.05, 'k');
      blk(b, M.yellow, -2.6, 0, -7, 0.4, 1.1, 0.4);
      for (const x of [-R.exit, R.exit - 0.25]) box(b, M.slab, x, 0, x + 0.25, 0.2, 0, 12);
    }

    // Back wall: tall under the canopy, low beyond it.
    const wall = (a: number, c: number, y: number) => {
      panels(b, a, c, -1, y, -D, 5);
      b.at((a + c) / 2, 0, -D - 0.3, Math.PI, () => panels(b, -(c - a) / 2, (c - a) / 2, SUNK, y, 0, 5));
      box(b, M.slabDark, a, c, y - 0.25, y + 0.05, D - 0.1, D + 0.4, '');
    };
    wall(-46, -g1, SUNK + 0.1);
    rail(b, -46, -g1, SUNK + 0.15, -D - 0.15);
    wall(-g0, S.s1, CANOPY - 0.6);
    wall(g1, g1 + 1.5, SUNK + 0.1);
    rail(b, g1, g1 + 1.5, SUNK + 0.15, -D - 0.15);
    // Back of the south ramp where it crosses the forecourt.
    const back = (x: number) => R.landing + ((0.15 - R.landing) * (x - R.mid)) / (rampFoot(1) - R.mid);
    b.at(0, 0, -L, Math.PI, () => { panels(b, -rampFoot(1), -g1, -1, back(rampFoot(1)) + 0.12, 0, 3, back(g1) + 0.12); rail(b, -rampFoot(1), -g1, back(rampFoot(1)) + 0.12, -0.1, back(g1) + 0.12, 1.0); });
    wall(S.s1, g0, SUNK + 1.1);
    rail(b, S.s1, g0, SUNK + 1.15, -D - 0.15, SUNK + 1.15, 0.6);
    // Canopy: colonnade along the west side and a shelter at the north end.
    const slab = (s0: number, s1: number, d0: number, d1: number) => {
      box(b, M.linkway, s0, s1, CANOPY - 0.6, CANOPY, d0, d1, 'bt');
      top(b, M.soffit, s0, s1, d0, d1, CANOPY - 0.6, true);
      top(b, M.roof, s0, s1, d0, d1, CANOPY);
    };
    slab(S.s0, S.s1, D - 1.2, C.d0);
    slab(S.s0, C.s0, C.d0, S.d1);
    if (lod < 2) {
      top(b, M.bed, C.s0 + 1, S.s1 - 1, D + 0.2, C.d0 - 0.6, CANOPY + 0.04);
      rail(b, S.s0, S.s1, CANOPY, -D - 0.1);
      for (let x = C.s0 + 2; x < S.s1; x += 6) blk(b, M.post, x, SUNK, -C.d0 + 0.5, 0.35, CANOPY - 0.6 - SUNK, 0.35, 'bt');
      for (let d = D + 0.5; d < S.d1; d += 5.2) {
        b.strut(M.post, [S.s0 + 2.2, SUNK, -d], [S.s0 + 0.6, CANOPY - 0.6, -d], 0.22);
        blk(b, M.post, C.s0 - 0.6, SUNK, -d, 0.35, CANOPY - 0.6 - SUNK, 0.35, 'bt');
      }
    }
    // Raised planted bed behind the court.
    box(b, M.whiteWall, C.s0, C.s1, SUNK, BERM.top, BERM.d0, BERM.d1, 'bt');
    top(b, M.lawn, C.s0, C.s1, BERM.d0, BERM.d1, BERM.top - 0.1);
    b.at(0, 0, -BERM.d0 + 0.05, 0, () => panels(b, C.s0, C.s1, SUNK, BERM.top - 0.3, 0, 1));
    b.at((C.s0 + C.s1) / 2, 0, -BERM.d1 - 0.05, Math.PI, () => panels(b, -(C.s1 - C.s0) / 2, (C.s1 - C.s0) / 2, SUNK, BERM.top - 0.3, 0, 3));

    // Court and event plaza.
    const cs = (C.s0 + C.split) / 2, cd = (C.d0 + C.d1) / 2;
    b.at(cs, 0, -cd, 0, () => {
      flat(b, M.court, -16, 16, -9, 9, SUNK + 0.04);
      if (lod < 2) for (const s of [-1, 1]) {
        blk(b, M.post, s * 15, SUNK, 0, 0.2, 3.4, 0.2);
        blk(b, M.whiteWall, s * 12.8, SUNK + 2.9, 0, 0.06, 1.05, 1.8, '');
        cube(b, M.post, Math.min(s * 15, s * 12.8), SUNK + 3.3, -0.06, Math.max(s * 15, s * 12.8), SUNK + 3.4, 0.06, '');
      }
    });
    top(b, M.plaza, C.split, C.s1, C.d0, C.d1, SUNK + 0.04);
    if (lod === 0) {
      // Screen between the plaza and the heritage garden.
      b.at(C.s1, 0, -cd, Math.PI / 2, () => { rail(b, -9, 5, SUNK, 0, SUNK, 2.4); });
      rail(b, g1 + 4, C.s1, SUNK, -C.d0, SUNK, 1.2);
      for (let i = 0; i < 4; i++) b.at(2 + i * 6.5, SUNK, -(i % 2 ? 13 : 21), 0.3 * i, () => zigzag(b, M.seat));
      b.at(-38.5, SUNK, -20, Math.PI / 2, () => zigzag(b, M.seat, 2));
      for (const x of [-12, 0, 12]) b.at(x, SUNK, -6.2, 0, () => blk(b, M.seat, 0, 0, 0, 3, 0.45, 0.6));
    }
  });
  if (lod === 0) out(9, 0, 3.21, -0.16, 3.2);
  for (const c of CHEEKS) b.extrude(M.stripes, c, -1, SUNK + 0.1, { top: M.slabDark, smooth: 0 });
}

function heritage(b: MeshBuilder) {
  if (b.lod > 0) return;
  inWest(b, () => {
    // Display panels in two rows.
    for (let i = 0; i < 4; i++) {
      const s = 30 + (i % 2) * 4, d = i < 2 ? 11 : 18;
      b.at(s, SUNK, -d, i < 3 ? 0.5 : -0.4, () => {
        blk(b, M.post, 0, 0, 0, 2.6, 0.3, 0.5);
        blk(b, i % 2 ? M.signBoard : M.slabDark, 0, 0.3, 0, 2.4, 2.3, 0.12, '');
        for (const z of [-0.08, 0.08]) {
          blk(b, [M.playBlue, M.orange, M.teal][i % 3], -0.4, 0.7, z, 1.1, 1.1, 0.04, '');
          blk(b, M.yellow, 0.6, 1.2, z, 0.6, 0.9, 0.04, '');
        }
      });
    }
    for (const [s, d] of [[29.5, 7.5], [38.5, 21.5]]) b.at(s, SUNK, -d, 0.2, () => zigzag(b, M.seat, 2));
    // Slatted kiosk.
    b.at(35.5, SUNK, -27.5, 0.6, () => { blk(b, M.timber, 0, 0, 0, 3, 2.8, 3); blk(b, M.canopy, 0, 2.8, 0, 3.4, 0.2, 3.4, ''); });
  });
}

function stairs(b: MeshBuilder, sign: SignFn) {
  const f = SOUTH_STAIR;
  b.cap(M.deckPath, STAIR_APRON, 0.15);
  run(b, f, { top: M.deckPath, side: M.concrete, foot: -1, steps: 40, rails: [-2.8, 2.8] });
  if (b.lod === 0) {
    const { p, n, y, w } = MAIN_SIGN;
    b.at(p[0], 0, p[1], Math.atan2(n[0], n[1]), () => estateSign(b, 0, y, -0.1, w));
    sign(0, [p[0] - n[0] * 0.06, p[1] - n[1] * 0.06], y, n[0], n[1], w - 0.3);
  }
  // Chequered retaining wall and a planted slope on the outer side of the stair.
  const [h, e] = COURT_WALL;
  along(b, h, e, (l) => {
    cube(b, M.checker, 0, -1, -0.4, l, SUNK + 0.4, 0.05, 'bt');
    flat(b, M.slabDark, 0, l, -0.4, 0.05, SUNK + 0.4);
    rail(b, 0, l, SUNK + 0.4, -0.15);
  });
  const n = b.pick(8, 4, 2);
  field(b, M.lawn, n, 3, stairSlope);
  const ring = [...Array.from({ length: n + 1 }, (_, i) => stairSlope(i / n, 1)), stairSlope(1, 0)];
  for (let i = 1; i < ring.length; i++) {
    const p = ring[i - 1], q = ring[i];
    wallSeg(b, M.slab, [p[0], p[2]], [q[0], q[2]], -0.5, p[1] + 0.05, -0.5, q[1] + 0.05, true);
  }
  run(b, LINK_RAMP, { top: M.deckPath, side: M.whiteWall, foot: SUNK - 0.2, rails: [-1.6, 1.6] });
  b.extrude(M.whiteWall, LINK_LANDING, SUNK - 0.2, BASE, { top: M.deckPath, smooth: 0 });
  run(b, LINK_STAIR, { top: M.deckPath, side: M.whiteWall, foot: SUNK - 0.2, steps: 20, rails: [-1.4, 1.4] });
}

function terrace(b: MeshBuilder, t: Terrace) {
  const r = ringCCW(t.ring), c: P2 = [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
  const V = (p: Vec2): Vec3 => [p[0], terraceH(t, p), p[1]];
  r.forEach((p, i) => {
    const q = r[(i + 1) % r.length];
    wallSeg(b, M.whiteWall, p, q, BASE, terraceH(t, p) + 0.08, BASE, terraceH(t, q) + 0.08);
    const m = mix2(p, q, 0.5);
    upQuad(b, M.lawn, [V(c), V(p), V(m), V(q)]);
  });
}

function playground(b: MeshBuilder, p: Pad, i: number) {
  onPad(b, p, BASE, () => {
    const a = p.l / 2, c = p.w / 2, k = 1.2;
    b.shade({ phase: i * 2 }, () => deck(b, M.play, [[-a + k, -c], [a - k, -c], [a, -c + k], [a, c - k], [a - k, c], [-a + k, c], [-a, c - k], [-a, -c + k]], 0.1, (q) => q));
    if (b.lod > 0) return;
    const frame = [M.yellow, M.playBlue, M.orange][i % 3];
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) blk(b, frame, x - 1, 0, z, 0.14, 3.2, 0.14);
    blk(b, M.playBlue, -1, 1.3, 0, 2.2, 0.14, 2.2, '');
    b.cylinder(M.playRed, -1, 3.2, 0, 1.8, 1.1, 4, { rTop: 0.05, flat: true, bottom: true });
    b.beam(M.orange, [0, 1.35, 0], [3, 0.3, 0], 0.8, 0.1, true);
    blk(b, M.teal, -1, 1.44, 1, 1.8, 0.8, 0.08, '');
    blk(b, M.gym, -2, 1.44, 0, 0.08, 0.8, 1.8, '');
    if (i !== 2) {
      for (const z of [-1.2, 1.2]) { b.beam(M.post, [-a + 0.8, 0, z], [-a + 1.4, 2.4, z], 0.1); b.beam(M.post, [-a + 2, 0, z], [-a + 1.4, 2.4, z], 0.1); }
      cube(b, M.post, -a + 1.35, 2.35, -1.2, -a + 1.45, 2.45, 1.2, '');
      blk(b, M.post, -a + 1.4, 0.5, 0, 0.3, 0.06, 0.5, '');
    }
    rail(b, -a + k, a - k, 0, c + 0.2, 0, 1.2);
    rail(b, -a + k, a - 4, 0, -c - 0.2, 0, 1.2);
  });
}

function upper(b: MeshBuilder) {
  const lod = b.lod, y = BASE;
  b.cap(M.lawn, UPPER, y);
  // Retaining wall down to the lower deck.
  for (let i = 1; i < SPLIT.length; i++) {
    const a = SPLIT[i - 1], c = SPLIT[i], last = i === SPLIT.length - 1;
    along(b, a, c, (l) => {
      panels(b, 0, l, last ? -1 : SUNK, y - 0.3, 0, i);
      cube(b, M.whiteWall, -0.1, y - 0.3, -0.4, l + 0.1, y + 0.15, 0.12, 'b');
      // Leave gaps where the ramp and stair arrive.
      const gaps: [number, number][] = i === 5 ? [[25, 29], [75.5, 78.5]] : [];
      let x = 0;
      for (const [g0, g1] of [...gaps, [l, l]]) { rail(b, x, g0, y + 0.15, -0.15); x = g1; }
    });
  }
  // Walks.
  ribbon(b, M.deckPath, LINKWAY, 7, 0.05, y);
  for (const p of DECK_PATHS) ribbon(b, M.deckPath, p, 3.4, 0.08, y);
  if (lod < 2) for (const p of DECK_PATHS) for (const q of p.slice(1, -1)) b.cylinder(M.deckPath, q[0], y, q[1], 1.7, 0.07, 10);
  // Lawn enclosure edged in white, with outlines of the former blocks.
  const r = ringCCW(TRACES);
  r.forEach((p, i) => along(b, p, r[(i + 1) % r.length], (l) => cube(b, M.whiteWall, -0.2, y, -0.25, l + 0.2, y + 0.6, 0.25, 'b')));
  if (lod < 2) inWest(b, () => {
    const outline = (pts: P2[]) => { for (let i = 1; i < pts.length; i++) along(b, [pts[i - 1][0], -pts[i - 1][1]], [pts[i][0], -pts[i][1]], (l) => cube(b, M.whiteWall, -0.2, y, -0.25, l + 0.2, y + 0.45, 0.25, 'b')); };
    outline([[-31, 53], [-26, 53], [-26, 56], [-22, 56], [-22, 53.5]]);
    outline([[-24, 60], [-20, 62.5], [-17, 60], [-19, 58]]);
    outline([[-16, 53], [-12, 53], [-12, 58], [-15, 58], [-15, 55.5], [-13.5, 55.5]]);
  });
  for (const t of TERRACES) terrace(b, t);
  PLAYGROUNDS.forEach((p, i) => playground(b, p, i));
  if (lod === 2) return;
  for (const p of PAVILIONS) onPad(b, p, y, () => pavilion(b, p.l));
  onPad(b, ALLOTMENT, y, () => {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { blk(b, M.timber, -1.7 + i * 1.7, 0, -1.2 + j * 2.4, 1.2, 0.4, 1.8); flat(b, M.mulch, -2.2 + i * 1.7, -1.2 + i * 1.7, -2 + j * 2.4, -0.4 + j * 2.4, 0.42); }
    rail(b, -2.8, 2.8, 0, 2.6, 0, 1); rail(b, -2.8, 2.8, 0, -2.6, 0, 1);
  });
  // Covered linkway.
  for (let i = 1; i < LINKWAY.length; i++) along(b, LINKWAY[i - 1], LINKWAY[i], (l) => {
    cube(b, M.linkway, -1.5, y + 3.6, -1.8, l + 1.5, y + 3.95, 1.8, 'b');
    flat(b, M.soffit, -1.5, l + 1.5, -1.8, 1.8, y + 3.6, true);
    if (lod === 0) for (let x = 2; x < l; x += 6) blk(b, M.post, x, y, 1.4, 0.2, 3.6, 0.2, 'bt');
  });
  // Preschool fronts on 1D and 1E.
  for (const [t, u0, u1] of [[TOWERS[3], -6, 14], [TOWERS[4], -16, 0]] as const) b.at(t.x, y, t.z, t.rot, () => {
    const z = t.W / 2 + 0.1;
    front(b, M.shop, u0, u1, 0, 2.6, z, 0, u1 - u0, 0, 2.6);
    if (lod === 0) for (let u = u0 + 1; u < u1 - 1; u += 1.1) cube(b, [M.red, M.yellow, M.gym, M.playBlue, M.orange][Math.round(u - u0) % 5], u, 2.62, z, u + 0.8, 2.95, z + 0.08, 'k');
  });
  if (lod === 0) {
    for (const p of DECK_LAMPS) lampPost(b, p, y, 3.6);
    inWest(b, () => {
      for (const [s, d, a] of [[14, 45, 0.4], [-9.5, 69, 0.2], [13.5, 55, 1.57], [-52, 44, 1.2]] as const) b.at(s, y, -d, a, () => zigzag(b, M.seat));
      for (const [s, d] of [[-28, 55.5], [-18, 56]]) b.at(s, y, -d, 0.7, () => zigzag(b, M.slabDark, 2));
    });
  }
}

export function buildGarden(b: MeshBuilder, sign: SignFn) {
  b.cap(M.deckPath, LOWER, SUNK);
  westFront(b, sign);
  heritage(b);
  stairs(b, sign);
  upper(b);
}
