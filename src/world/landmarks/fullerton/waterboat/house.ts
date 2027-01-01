// The 1919 Art Deco house: curved west front, rounded tower, balcony and roof.
import type { Vec3 } from '../../_kit/kit';
import type { V } from '../plan';
import { brow, bx, cb, cheek, even, mould, on, pierced, roundEnds, shelf, skin, slab, type G, type Hole } from './geo';
import { BALCONY, BALCONY_RING, BAY, BAY0, BAY1, BODY, DOOR, EAST, F, NOSE0, NOSE1, NORTH, P, Path, ROOF_POTS, TIERS, TOWER, TOWER_BACK, TOWER_E, TOWER_IN, TOWER_RING, WEST, Y, curve, straight } from './layout';
import { M, pane } from './look';
import { downpipe, lamp, louvreDoor, railing, vents, window_ } from './parts3d';
import { BAY_WINS, DOWNLIGHTS, EAST_UP, EAST_WINS, ENTRY, LAMPS, LOOK, NORTH_WINS, SHUTTER, TOWER_WINS, UPPER, WEST_WINS, type Win } from './schedule';

const wall = (b: G, p: Path, s0: number, s1: number, y0: number, y1: number, holes: Hole[], o = 0) =>
  pierced(b, M.stone, p, s0, s1, y0, y1, b.lod === 0 ? holes : [], o);
const wins = (b: G, list: Win[]) => list.forEach((w) => window_(b, w));

/** Parapet with coping and inner face. */
function parapet(b: G, p: Path, s0: number, s1: number, top: number, deck: number) {
  skin(b, M.stoneIn, p, s0, s1, deck, top, -0.3, { inward: true });
  if (b.lod === 0) mould(b, M.trim, p, s0, s1, [[-0.02, top - 0.08], [0.05, top - 0.08], [0.05, top], [0.02, top + 0.03], [-0.34, top + 0.03], [-0.34, top - 0.05]], { caps: false });
  else shelf(b, M.trim, p, s0, s1, top, -0.3, 0);
}

export function house(b: G) {
  west(b); tower(b); east(b); north(b); balcony(b); roof(b);
  LAMPS.forEach((l) => lamp(b, l));
}

function west(b: G) {
  const L = WEST.L;
  wall(b, WEST, 0, L, Y.foot, Y.parapet, [...WEST_WINS, SHUTTER, { s0: BAY0 + 0.05, s1: BAY1 - 0.05, y0: Y.foot, y1: Y.balcony - Y.slab }]);
  wins(b, WEST_WINS);
  louvreDoor(b, WEST, SHUTTER);
  // entrance bay
  wall(b, BAY, 0, BAY.L, Y.foot, Y.balcony - Y.slab + 0.02, [...BAY_WINS, ENTRY]);
  wins(b, BAY_WINS);
  entry(b);
  // continuous eyebrow, rounded past the north corner
  brow(b, M.trim, WEST, -0.9, L, Y.brow, 0.95, 0.15, (s) => (s < 0.1 ? Math.max(0.05, Math.sqrt(Math.max(0, 1 - ((0.1 - s) / 1.0) ** 2))) : 1));
  parapet(b, WEST, 0, L, Y.parapet, Y.deck);
  for (const c of [...UPPER, 16.95]) vents(b, WEST, c, 8.45);
  downpipe(b, WEST, 0.4, 8.9);
  downpipe(b, WEST, L - 0.5, 8.9);
  // plinth
  if (b.lod === 0) slab(b, M.plinth, BAY, 0.1, ENTRY.s0, -0.2, 0.18, -0.05, 0.03, 'ft');
  if (b.lod === 0) slab(b, M.plinth, BAY, ENTRY.s1, BAY.L - 0.1, -0.2, 0.18, -0.05, 0.03, 'ft');
}

function entry(b: G) {
  const h = ENTRY;
  if (b.lod > 0) {
    b.shade({ phase: 0.3, glow: 1.1 }, () => skin(b, pane(h.s1 - h.s0, h.y1 - h.y0, 0, 2, 1, true, 0), BAY, h.s0, h.s1, h.y0, h.y1, 0.03, { uv: [h.s0, h.y0] }));
    return;
  }
  const dep = 1.1;
  // left jamb straight, right jamb a sweeping marble curve
  cheek(b, M.marble, BAY, h.s0, h.y0, h.y1, -dep, 0, 1);
  const sw = 0.8;
  const sweep = curve([BAY.at(h.s1 - sw, -dep), BAY.at(h.s1 - sw + 0.12, -dep * 0.55), BAY.at(h.s1 - 0.4, -0.22), BAY.at(h.s1, 0)], 5);
  skin(b, M.marble, sweep, 0, sweep.L, 0.45, h.y1, 0, { step: 0.15 });
  skin(b, M.dark, sweep, 0, sweep.L, 0, 0.45, 0.01, { step: 0.15 });
  cheek(b, M.dark, BAY, h.s0 + 0.01, 0, 0.45, -dep, 0, 1);
  shelf(b, M.soffit, BAY, h.s0, h.s1, h.y1, -dep, 0, false);
  shelf(b, M.plinth, BAY, h.s0, h.s1, 0.14, -dep, -0.5, true);
  skin(b, M.plinth, BAY, h.s0, h.s1, -0.1, 0.14, -0.5);
  shelf(b, M.pave, BAY, h.s0, h.s1, 0.03, -0.5, 0.05, true);
  // door frame
  const d0 = h.s0 + 0.1, d1 = h.s1 - sw - 0.1, dh = 2.85;
  b.shade({ ao: 0.6 }, () => {
    skin(b, M.frame, BAY, h.s0, h.s1, dh, h.y1, -dep);
    skin(b, M.frame, BAY, h.s0, d0, 0.14, dh, -dep); skin(b, M.frame, BAY, d1, h.s1, 0.14, dh, -dep);
  });
  // lobby
  const a = h.s0 - 1.2, c = h.s1 + 1.2, back = -dep - 3.2, fl = 0.14, top = 3.4;
  b.shade({ ao: 0.55 }, () => {
    skin(b, M.inGold, BAY, a, c, fl, top, back, { step: 1 });
    shelf(b, M.inTile, BAY, a, c, fl, back, -dep, true, 1); shelf(b, M.inCeil, BAY, a, c, top, back, -dep, false, 1);
    cheek(b, M.inWarm, BAY, a, fl, top, back, -dep, 1); cheek(b, M.inWarm, BAY, c, fl, top, back, -dep, -1);
    skin(b, M.inWarm, BAY, a, c, dh, top, -dep - 0.05, { inward: true, step: 1 });
    skin(b, M.inWarm, BAY, a, d0, fl, dh, -dep - 0.05, { inward: true, step: 1 }); skin(b, M.inWarm, BAY, d1, c, fl, dh, -dep - 0.05, { inward: true, step: 1 });
    on(b, BAY, (d0 + d1) / 2, fl, back, () => {
      bx(b, M.inWood, -0.9, 0.9, 0, 1.05, 0.5, 1.0); bx(b, M.inCloth, -0.95, 0.95, 1.05, 1.1, 0.45, 1.05);
      bx(b, M.inWood, -0.7, 0.7, 1.5, 2.5, 0, 0.04, 'f'); bx(b, M.inArt, -0.62, 0.62, 1.58, 2.42, 0.04, 0.05, 'f');
      b.ellipsoid(M.pendant, [0, 2.6, 1.8], [0.25, 0.18, 0.25], 10, 6);
    });
  });
  // open door leaf
  on(b, BAY, d1, fl, -dep, () => {
    b.rotateY(-1.5);
    bx(b, M.frame, -0.95, 0, 0, 0.25, -0.03, 0.03, 'fkt'); bx(b, M.frame, -0.95, 0, 2.55, 2.7, -0.03, 0.03, 'fkb');
    bx(b, M.frame, -0.95, -0.85, 0.25, 2.55, -0.03, 0.03, 'fklr'); bx(b, M.frame, -0.1, 0, 0.25, 2.55, -0.03, 0.03, 'fklr');
    bx(b, M.brass, -0.81, -0.78, 0.9, 1.5, -0.08, 0.08, 'flr');
  });
  on(b, BAY, DOOR, h.y1, -0.6, () => b.cylinder(M.down, 0, -0.02, 0, 0.1, 0.02, 8, { bottom: true, top: false }));
  // plaques
  on(b, BAY, h.s1 + 0.45, 1.95, 0, () => { bx(b, M.plaque, -0.2, 0.2, 0, 0.7, -0.02, 0.04); bx(b, M.bronze, -0.15, 0.15, -0.35, -0.1, -0.02, 0.03); });
  on(b, BAY, h.s0 - 0.4, 1.75, 0, () => bx(b, M.bronze, -0.17, 0.17, 0, 0.26, -0.02, 0.03));
}

function tower(b: G) {
  const split = NOSE1 + 2.6; // where the raised roof block begins on the south face
  wall(b, TOWER, 0, TOWER.L, Y.foot, Y.crown, TOWER_WINS);
  wall(b, TOWER, split, TOWER.L, Y.crown, Y.top, []);
  wins(b, TOWER_WINS);
  const e = NOSE1 + 3.4;
  for (const [y0, y1] of TIERS) {
    brow(b, M.trim, TOWER, -0.3, e, y1 + 0.45, 0.8, 0.14, roundEnds(-0.3, e, 0.6, 0.35));
    // recessed band and continuous sill ledge
    if (b.lod === 0) {
      slab(b, M.trim, TOWER, NOSE0, e - 0.3, y0 - 0.12, y0 - 0.02, -0.02, 0.12);
    }
  }
  // crown lip over the nose
  brow(b, M.trim, TOWER, -0.3, split + 0.6, Y.crown - 0.12, 0.4, 0.14, roundEnds(-0.3, split + 0.6, 0.4));
  skin(b, M.stoneIn, TOWER, 0, split, Y.crown - 0.8, Y.crown, -0.3, { inward: true });
  shelf(b, M.trim, TOWER, 0, split, Y.crown + 0.02, -0.3, 0);
  // stepped flag brackets
  if (b.lod === 0) for (let i = 0; i < 3; i++) {
    const s = NOSE0 + 0.7, y = Y.crown - 0.5 - i * 0.32, w = 0.36 - i * 0.07;
    mould(b, M.trim, TOWER, s - w, s + w, [[-0.05, y], [0.3, y + 0.08], [0.3, y + 0.2], [-0.05, y + 0.2]]);
  }
  // raised block behind the nose, its roof slab wrapping the south-east corner
  const k0 = TOWER.at(split + 1.6, -4.0), k1 = EAST.at(TOWER_E, -4.4);
  const blockRing: V[] = [TOWER.at(split, 0), ...EAST.line(0, TOWER_E, 0, 1.2), k1, k0];
  const back = straight(EAST.at(TOWER_E), k1, 250), back2 = straight(k1, k0, 260), side = straight(k0, TOWER.at(split, 0), 270);
  for (const p of [back, back2, side]) skin(b, M.stone, p, 0, p.L, Y.deck, Y.top);
  const low = straight(EAST.at(TOWER_E), TOWER_IN, 240);
  skin(b, M.stone, low, 0, low.L, Y.deck, Y.crown); skin(b, M.stoneIn, low, 0, low.L, Y.crown - 0.8, Y.crown, -0.3, { inward: true }); shelf(b, M.trim, low, 0, low.L, Y.crown, -0.3, 0);
  const ret = straight(TOWER_IN, TOWER_BACK, 280), ret2 = straight(TOWER_BACK, TOWER.at(0, 0), 290);
  for (const p of [ret, ret2]) { skin(b, M.stone, p, 0, p.L, p === ret2 ? Y.foot : Y.deck, Y.crown); skin(b, M.stoneIn, p, 0, p.L, Y.crown - 0.8, Y.crown, -0.3, { inward: true }); shelf(b, M.trim, p, 0, p.L, Y.crown, -0.3, 0); }
  b.cap(M.deck, TOWER_RING, Y.crown - 0.8);
  const ov = LOOK.out + 0.7, corner: V[] = [];
  const c0 = EAST.at(0), nA = TOWER.n(TOWER.L), nB = EAST.n(0);
  for (let i = 1; i < 6; i++) {
    const t = i / 6, x = nA[0] + (nB[0] - nA[0]) * t, z = nA[1] + (nB[1] - nA[1]) * t, l = Math.hypot(x, z), r = 0.8 + (ov - 0.8) * t;
    corner.push([c0[0] + (x / l) * r, c0[1] + (z / l) * r]);
  }
  const roofR: V[] = [TOWER.at(split - 0.9, 0.8), TOWER.at(TOWER.L, 0.8), ...corner, ...EAST.line(0, TOWER_E - 0.6, ov, 1.5), EAST.at(TOWER_E + 0.6, ov - 0.8), EAST.at(TOWER_E + 0.4, -4.6), TOWER.at(split + 1.3, -4.3)];
  b.extrude(M.trim, roofR, Y.top, Y.top + 0.18, { top: M.deck, bottom: M.soffit });
  if (b.lod === 0) {
    const c = EAST.frame(3.6, -2.2);
    b.at(c.o[0], Y.top + 0.18, c.o[1], c.rot, () => {
      cb(b, M.louvreGrey, 0, 0, 0, 2.6, 0.8, 1.6, 'flrk'); cb(b, M.plant, 0, 0.8, 0, 2.7, 0.06, 1.7, 'flrkt');
      for (const [x0, z0, x1, z1] of [[-1.8, 1.3, 1.8, 1.3], [1.8, 1.3, 1.8, -1.3], [-1.8, 1.3, -1.8, -1.3]]) {
        for (const y of [0.5, 1.0]) b.strut(M.rail, [x0, y, z0], [x1, y, z1], 0.02, 4);
        for (const t of [0, 0.5, 1]) b.strut(M.rail, [x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t], [x0 + (x1 - x0) * t, 1.0, z0 + (z1 - z0) * t], 0.02, 4);
      }
    });
  }
  // flagpoles and dish
  const poles: [V, number][] = [[TOWER.at(NOSE0 + 0.7, 0.18), Y.crown - 1.2], [TOWER.at(NOSE1 - 0.3, -0.5), Y.crown - 0.8], [TOWER.at(0.3, -0.5), Y.crown - 0.8], [TOWER.at(NOSE1 + 1.8, -0.5), Y.crown - 0.8], [TOWER.at(split + 1.0, -0.6), Y.top + 0.18]];
  poles.forEach(([q, y], i) => {
    const top = 16.0 - (i % 2) * 0.6;
    b.cylinder(M.pipe, q[0], y, q[1], b.lod ? 0.08 : 0.055, top - y, b.pick(8, 4), { rTop: 0.04, top: false });
    if (b.lod === 0) b.ellipsoid(M.brass, [q[0], top + 0.05, q[1]], 0.08, 6, 4);
    if (i === 1) flag(b, [q[0], top - 1.3, q[1]]);
  });
  const dq = EAST.at(0.9, -0.9);
  b.at(dq[0], Y.top + 0.18, dq[1], TOWER.frame(NOSE1 + 3).rot - 0.6, () => {
    b.cylinder(M.steel, 0, 0, 0, 0.06, 1.9, 6, { top: false });
    b.translate(0, 2.2, 0).rotateX(1.1);
    b.lathe(M.pipe, [[0, -0.12], [0.45, -0.05], [0.75, 0.15]], 0, 0, 0, b.pick(16, 8));
    b.lathe(M.pipe, [[0.75, 0.15], [0.45, -0.02], [0, -0.08]], 0, 0, 0, b.pick(16, 8));
    if (b.lod === 0) b.strut(M.steel, [0, 0, 0], [0, 0.6, 0], 0.02, 4);
  });
}

function flag(b: G, at: Vec3) {
  const m = M.flagSG, n = b.pick(8, 2);
  b.at(at[0], at[1], at[2], -0.75, () => {
    for (const side of [1, -1]) {
      b.begin(m);
      let A = -1, B = -1;
      for (let i = 0; i <= n; i++) {
        const x = (1.8 * i) / n, z = Math.sin(x * 4) * 0.08 * x, dy = -0.12 * x;
        const C = b.vert(x, dy, z, 0, 0, side, x, 0), D = b.vert(x, dy + 1.2, z, 0, 0, side, x, 1.2);
        if (A >= 0) { if (side > 0) { b.tri(A, C, D); b.tri(A, D, B); } else { b.tri(C, A, B); b.tri(C, B, D); } }
        A = C; B = D;
      }
    }
  });
}

function east(b: G) {
  const L = EAST.L;
  wall(b, EAST, 0, TOWER_E, Y.foot, Y.top, EAST_WINS);
  wall(b, EAST, TOWER_E, L, Y.foot, Y.parapet, EAST_WINS);
  wins(b, EAST_WINS);
  parapet(b, EAST, TOWER_E, L, Y.parapet, Y.deck);
  brow(b, M.trim, EAST, 2.0, L + 0.8, Y.brow, 0.9, 0.15, (s) => Math.min(roundEnds(2.0, 99, 0.8)(s), roundEnds(-99, L + 0.8, 0.9)(s)));
  for (const c of EAST_UP) vents(b, EAST, c, 8.45);
  downpipe(b, EAST, L - 0.4, 8.9);
  // lookout
  const { s0, s1, out, y0, y1, y2 } = LOOK;
  const o = (s: number) => out * roundEnds(s0, s1, 1.1, 0.15)(s);
  const ring = new Path(even(s0, s1, 0.25).map((s) => EAST.at(s, o(s))), 300);
  skin(b, M.stone, ring, 0, ring.L, y0, y1);
  shelf(b, M.soffit, EAST, s0, s1, y0, -0.05, o, false, b.pick(0.3, 1));
  cheek(b, M.stone, EAST, s0, y0, y1, 0, 0.15, -1); cheek(b, M.stone, EAST, s1, y0, y1, 0, 0.15, 1);
  const cols = Math.round(ring.L / 0.62);
  b.shade({ phase: 0.42, glow: 0.8 }, () => skin(b, pane(ring.L, y2 - y1, 0.4, cols, 1, b.lod > 0, 0.3), ring, 0, ring.L, y1, y2, -0.08, { uv: [0, y1] }));
  skin(b, M.stone, ring, 0, ring.L, y2, Y.top);
  if (b.lod === 0) {
    for (let i = 0; i <= cols; i++) { const s = Math.min(ring.L - 0.04, Math.max(0.04, (ring.L * i) / cols)); slab(b, M.frame, ring, s - 0.035, s + 0.035, y1, y2, -0.1, -0.03, 'fe'); }
    slab(b, M.frame, ring, 0, ring.L, y1, y1 + 0.07, -0.1, -0.03, 'ft'); slab(b, M.frame, ring, 0, ring.L, y2 - 0.07, y2, -0.1, -0.03, 'fb');
    shelf(b, M.trim, ring, 0, ring.L, y1, -0.1, 0); shelf(b, M.trim, ring, 0, ring.L, y2, -0.1, 0, false);
    for (let i = 0; i < 6; i++) lamp(b, { p: ring, s: 1 + (i * (ring.L - 2)) / 5, y: y1 - 0.35 });
  }
  // portholes
  if (b.lod === 0) for (const y of [2.8, 6.4]) on(b, EAST, 1.3, y, 0, () => {
    b.rotateX(Math.PI / 2);
    b.lathe(M.trim, [[0.55, -0.02], [0.55, 0.1], [0.42, 0.12], [0.4, 0.02]], 0, 0, 0, 16);
    b.lathe(M.vent, [[0.4, 0.03], [0, 0.03]], 0, 0, 0, 16);
  });
  // small balcony wrapping the north-east corner
  const nb = curve([EAST.at(L - 2.4, 0), EAST.at(L - 2.3, 1.0), EAST.at(L - 1.2, 1.25), EAST.at(L + 0.6, 0.9), NORTH.at(1.5, 1.2), NORTH.at(3.2, 1.1), NORTH.at(3.5, 0)], 5, 320);
  const nr: V[] = [...nb.line(0, nb.L, 0, b.pick(0.4, 1)), EAST.at(L - 0.5, -0.5)];
  b.extrude(M.trim, nr, Y.annexe - 0.25, Y.annexe, { top: M.pave, bottom: M.soffit });
  railing(b, nb, 0.1, nb.L - 0.1, Y.annexe, -0.08, 1.0, 4);
}

function north(b: G) {
  wall(b, NORTH, 0, NORTH.L, Y.foot, Y.parapet, NORTH_WINS);
  wins(b, NORTH_WINS);
  parapet(b, NORTH, 0, NORTH.L, Y.parapet, Y.deck);
  if (b.lod === 0) slab(b, M.trim, NORTH, 0, NORTH.L, Y.parapet - 0.3, Y.parapet - 0.15, 0, 0.25, 'ftb');
}

function balcony(b: G) {
  const y = Y.balcony, t = Y.slab;
  const ring = b.lod === 0 ? BALCONY_RING : [...BALCONY.line(0, BALCONY.L, 0, 1.4), TOWER.at(NOSE0 + 1.5, -0.6), WEST.at(WEST.L, -0.3), WEST.at(11, -0.3), WEST.at(5, -0.3)];
  if (b.lod === 0) mould(b, M.trim, BALCONY, 0, BALCONY.L, [[-0.06, y - t], [0, y - t + 0.05], [0, y - 0.03], [-0.03, y]], { caps: false, step: 0.4 });
  else skin(b, M.trim, BALCONY, 0, BALCONY.L, y - t, y);
  b.cap(M.pave, ring, y); b.cap(M.soffit, ring, y - t, true);
  railing(b, BALCONY, 0.15, BALCONY.L - 0.15, y, -0.1, 1.05, 5);
  if (b.lod > 0) return;
  for (const s of DOWNLIGHTS) on(b, WEST, s, y - t, 1.7, () => b.cylinder(M.down, 0, -0.02, 0, 0.09, 0.02, 8, { bottom: true, top: false }));
  // gooseneck lamps over the sign
  for (const s of [9.4, 12.6]) on(b, WEST, s, y - 0.1, 2.75, () => {
    b.tube(M.iron, [[0, 0.2, 0], [0, 0.3, 0.2], [0, 0.1, 0.4], [0, -0.35, 0.4], [0, -0.45, 0.25]], 0.02, { radial: 4, caps: false });
    b.cylinder(M.bulb, 0, -0.55, 0.2, 0.08, 0.1, 8, { bottom: true });
  });
  // café tables
  for (const s of [7.5, 13.5]) on(b, WEST, s, y, 1.3, () => cafe(b));
}

export function cafe(b: G) {
  b.cylinder(M.timber, 0, 0.72, 0, 0.4, 0.04, 10, { bottom: true });
  b.cylinder(M.iron, 0, 0, 0, 0.04, 0.72, 5, { top: false });
  for (const k of [-1, 1]) {
    cb(b, M.cushion, k * 0.7, 0.4, 0, 0.45, 0.08, 0.45, 'flrktb');
    cb(b, M.cushion, k * 0.92, 0.45, 0, 0.07, 0.45, 0.45);
    cb(b, M.iron, k * 0.7, 0, 0, 0.4, 0.4, 0.4, 'lr');
  }
}

function roof(b: G) {
  b.cap(M.deck, BODY, Y.deck);
  railing(b, WEST, 0.2, WEST.L - 0.3, Y.parapet, -0.18, 0.6, 3);
  railing(b, EAST, TOWER_E + 0.2, EAST.L - 0.2, Y.parapet, -0.18, 0.6, 3);
  railing(b, NORTH, 0.2, NORTH.L - 0.2, Y.parapet, -0.18, 0.6, 3);
  // plant deck
  const c = P(8.5, 5.2);
  b.at(c[0], Y.deck, c[1], F.rot, () => {
    cb(b, M.deck, 0, 0, 0, 7, 0.5, 3.4);
    for (let i = 0; i < 4; i++) {
      const x = -2.6 + i * 0.75;
      b.cylinder(M.steel, x, 0.5, 0.8, 0.32, 2.3, b.pick(12, 6));
      if (b.lod === 0) { b.cylinder(M.steel, x, 2.8, 0.8, 0.32, 0.15, 12, { rTop: 0.15 }); b.strut(M.steel, [x, 2.9, 0.8], [x, 2.9, -0.6], 0.04, 4); }
    }
    for (let i = 0; i < 3; i++) {
      const x = 0.6 + i * 1.0;
      cb(b, M.louvreGrey, x, 0.5, -0.6, 0.9, 1.6, 1.2, 'flrk'); cb(b, M.plant, x, 2.1, -0.6, 0.9, 0.05, 1.2);
      if (b.lod === 0) b.cylinder(M.iron, x, 2.15, -0.6, 0.35, 0.04, 10);
    }
    if (b.lod === 0) cb(b, M.steel, -1.5, 0.5, -0.9, 3.5, 0.6, 0.6);
  });
  if (b.lod > 0) return;
  // condensers along the north parapet
  for (let i = 0; i < 4; i++) on(b, WEST, 1.5 + i * 1.1, Y.deck, -2.6, () => { cb(b, M.plant, 0, 0.9, 0, 0.9, 0.7, 0.4); cb(b, M.iron, 0, 0, 0, 0.8, 0.9, 0.3, 'lr'); cb(b, M.vent, 0, 1.0, 0.2, 0.5, 0.5, 0.01, 'f'); });
  for (const q of ROOF_POTS) b.cylinder(M.pot, q[0], Y.deck, q[1], 0.35, 0.7, 10, { rTop: 0.45 });
}
