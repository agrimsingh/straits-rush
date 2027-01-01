// Riverside pool podium: rusticated end pavilions, restaurant front under a hung glass canopy, and the pool deck.
import type { Surface, Vec2, Vec3 } from '../../_kit/kit';
import { bar, on } from '../geom';
import { AWNING, BASIN, BAY_LIGHT, BEAM, BED, BEDS, BUFFET, COLUMNS, FESTOON, LIP, LOBBY, POTS, POT_SIZE, SIDE_WIN, BAYW, DECK, DECK_PALMS, DECK_POTS, DOORS, GZ, LOUNGERS, NBAY, PARASOLS, PAV, PD, PE, PENDANTS, PL, ROOM, FRONT, TABLES, TRELLIS, TRELLIS_H, beamZ, tableX } from './layout';
import { back, ball, blk, both, box, cluster, cornice, courses, edge, front, hash, horiz, member, oquad, panel, pierced, post, reveal, run, side, type C } from './model';
import { festoon, fitting, lounger, parasol, pendant, sofa, timberTable, trough } from './props';

const REAR = -PD - 3;
const SINK = -1.5;

/** Interior quad. The shader lights interiors per pixel, so one quad is enough. */
function sheet(c: C, s: Surface, o: Vec3, u: Vec3, v: Vec3) {
  const L = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
  c.b.grid(s, 1, 1, (i, j) => [o[0] + u[0] * i + v[0] * j, o[1] + u[1] * i + v[1] * j, o[2] + u[2] * i + v[2] * j], { size: [L(u), L(v)] });
}

/** Rusticated wall with one opening. */
function rusticated(c: C, x0: number, x1: number, y0: number, y1: number, [a, e, lo, hi]: readonly number[]) {
  c.b.shade({ phase: DECK - 0.55 }, () => {
    courses(c, x0, a, y0, y1, 0); courses(c, e, x1, y0, y1, 0);
    courses(c, a, e, y0, lo, 0); courses(c, a, e, hi, y1, 0);
  });
}

/** Glazed double door with a transom, in the plane z. */
function doors(c: C, x0: number, x1: number, y0: number, y1: number, z: number, leaves: number, clear: boolean) {
  const { b, m } = c;
  if (!clear) { front(b, m.glassFar, x0, x1, y0, y1, z); return; }
  front(b, m.glass, x0, x1, y0, y1, z + 0.02);
  const t = y0 + (y1 - y0) * 0.72, w = (x1 - x0) / leaves;
  member(c, m.white, x0, x1, y1 - 0.12, y1, z, 0.1);
  member(c, m.white, x0, x1, t - 0.09, t + 0.09, z, 0.1);
  member(c, m.white, x0, x1, y0, y0 + 0.3, z, 0.08);
  for (let i = 0; i <= leaves; i++) {
    const x = x0 + i * w, h = 0.08;
    member(c, m.white, Math.max(x0, x - h), Math.min(x1, x + h), y0, y1, z, 0.09);
    if (i < leaves) {
      blk(b, m.white, x + 0.06, x + w - 0.06, y0 + 0.3, y0 + 0.55, z, z + 0.06, 't');
      const hx = i % 2 ? x + 0.14 : x + w - 0.14;
      b.strut(m.brass, [hx, y0 + 0.9, z + 0.14], [hx, y0 + 1.4, z + 0.14], 0.02, 3);
    }
  }
}

/** Pedimented doorway surround. */
function portal(c: C, x: number, z: number) {
  const { b, m } = c, hw = 0.95, y0 = 0.3, y1 = 3.5, t0 = 3.8, t1 = 4.7;
  front(b, m.stone, x - hw, x + hw, y1, t0, z);
  reveal(c, m.trim, x - hw, x + hw, y0, y1, z, 0.45);
  reveal(c, m.trim, x - hw, x + hw, t0, t1, z, 0.3);
  front(b, c.near ? m.glass : m.glassFar, x - hw, x + hw, y0, y1, z - 0.45);
  front(b, c.near ? m.glass : m.shade, x - hw, x + hw, t0, t1, z - 0.3);
  if (c.lod === 2) return;
  if (c.near) {
    for (const k of [-1, 0, 1]) member(c, m.white, x + k * (hw - 0.06) - 0.07, x + k * (hw - 0.06) + 0.07, y0, y1, z - 0.45, 0.1);
    for (const y of [y0, y0 + 1.6, y1 - 0.14]) member(c, m.white, x - hw, x + hw, y, y + 0.16, z - 0.45, 0.08);
    blk(b, m.white, x - hw, x + hw, y0 + 0.16, y0 + 0.5, z - 0.45, z - 0.39, 't');
    for (const k of [-1, 1]) b.strut(m.brass, [x + k * 0.15, y0 + 0.9, z - 0.3], [x + k * 0.15, y0 + 1.4, z - 0.3], 0.02, 3);
    for (const a of [x - hw, x + hw - 0.08]) member(c, m.white, a, a + 0.08, t0, t1, z - 0.3, 0.06);
    bar(b, m.white, [x - hw + 0.05, t0 + 0.05], [x + hw - 0.05, t1 - 0.05], 0.08, z - 0.3, 0.06);
    bar(b, m.white, [x - hw + 0.05, t1 - 0.05], [x + hw - 0.05, t0 + 0.05], 0.08, z - 0.3, 0.07);
    box(c, m.kerb, x - hw - 0.3, x + hw + 0.3, SINK, y0, z - 0.45, z + 0.4, 0.02);
  }
  // Architrave, corbels and pediment.
  const py = 5.75, a = 1.95, rise = 0.75, d = 0.5;
  for (const k of [-1, 1]) {
    const p = x + k * (hw + 0.15);
    blk(b, m.trim, p - 0.15, p + 0.15, y0, 5.0, z - 0.08, z + 0.14, '');
    if (c.near) {
      blk(b, m.trim, p + k * 0.1 - 0.05, p + k * 0.1 + 0.05, y0, 5.0, z + 0.14, z + 0.2, '');
      blk(b, m.trim, p - 0.18, p + 0.18, y0, y0 + 0.5, z, z + 0.24, 't');
    }
    const q = x + k * 1.45;
    blk(b, m.trim, q - 0.2, q + 0.2, 4.7, py, z, z + 0.42, 'b');
    if (c.near) { blk(b, m.trim, q - 0.16, q + 0.16, 4.35, 4.7, z, z + 0.25, 'b'); blk(b, m.trim, q - 0.24, q + 0.24, py - 0.15, py, z, z + 0.47, 'b'); }
  }
  blk(b, m.trim, x - hw - 0.3, x + hw + 0.3, y1, t0, z, z + 0.2);
  if (c.near) blk(b, m.trim, x - hw - 0.34, x + hw + 0.34, t0 - 0.08, t0, z, z + 0.26);
  blk(b, m.trim, x - 0.75, x + 0.75, 4.95, py + 0.35, z, z + 0.3);
  run(c, m.trim, x - a, x + a, z, cornice(py, py + 0.25, d, c.lod));
  const yb = py + 0.25;
  b.poly(m.stone, [[x - a + 0.2, yb, z + 0.2], [x + a - 0.2, yb, z + 0.2], [x, yb + rise - 0.08, z + 0.2]]);
  for (const k of [-1, 1]) {
    b.beam(m.trim, [x + k * a, yb + 0.05, z + d / 2], [x, yb + rise + 0.05, z + d / 2], d, 0.22, c.near);
    if (c.near) b.beam(m.trim, [x + k * (a + 0.05), yb + 0.17, z + d / 2 + 0.04], [x, yb + rise + 0.17, z + d / 2 + 0.04], d + 0.08, 0.08, true);
  }
}

/** Solid parapet with coping along x. */
function parapet(c: C, x0: number, x1: number, z: number, h: number) {
  const { m } = c, t = DECK + h;
  c.b.shade({ phase: c.lod < 2 ? t - 0.2 : 0 }, () => box(c, m.stone, x0, x1, DECK, t - 0.15, z - 0.4, z));
  if (!c.near) { box(c, m.trim, x0 - 0.06, x1 + 0.06, t - 0.15, t, z - 0.46, z + 0.06); return; }
  run(c, m.trim, x0 - 0.08, x1 + 0.08, z, [[0, t - 0.24], [0.04, t - 0.22], [0.09, t - 0.15], [0.09, t - 0.04], [0.05, t], [-0.45, t], [-0.49, t - 0.04], [-0.49, t - 0.15], [-0.4, t - 0.2]]);
  run(c, m.trim, x0, x1, z, [[0.06, DECK], [0.06, DECK + 0.18], [0, DECK + 0.22]], false);
}

function pavilion(c: C, i: number) {
  const { b, m } = c, x0 = i ? PL - PE : 0, x1 = x0 + PE, x = DOORS[i], top = DECK + PAV;
  const outer = i ? x1 : x0, inner = i ? x0 : x1;
  const [p, q]: Vec2[] = i ? [[x1, 0], [x1, REAR]] : [[x0, REAR], [x0, 0]];
  const wx = (L: number) => (i ? SIDE_WIN : L - SIDE_WIN);
  if (c.lod === 2) { front(b, m.stone, x0, x1, SINK, DECK, 0); side(b, m.rustic, outer, SINK, DECK, REAR, 0, i ? 1 : -1); }
  else {
    rusticated(c, x0, x1, SINK, DECK, [x - 0.95, x + 0.95, 0.3, 4.7]);
    portal(c, x, 0);
    edge(c, p, q, (L) => rusticated(c, 0, L, SINK, DECK, [wx(L) - 1.2, wx(L) + 1.2, 1.3, 4.9]));
    // Fill the corner behind the channels.
    if (c.near) box(c, m.shade, i ? x1 - 0.12 : x0 + 0.07, i ? x1 - 0.07 : x0 + 0.12, SINK, DECK, -0.12, -0.07);
  }
  side(b, m.rustic, inner, SINK, DECK, GZ - 0.1, 0, i ? -1 : 1);
  horiz(b, m.boards, x0, x1, REAR, 0, DECK);
  // Cornice and parapet wrapped around the front and outer side.
  const wrap = (len: number, a: number, e: number) => {
    run(c, m.trim, a, e, 0, cornice(DECK - 0.55, DECK, 0.35, c.lod), false);
    parapet(c, 0, len, 0, top - DECK);
    if (c.near) run(c, m.trim, a, e, 0, [[0.1, SINK], [0.1, 0.0], [0.1, 0.25], [0, 0.3]], false);
  };
  edge(c, [x0, 0], [x1, 0], (L) => {
    run(c, m.trim, i ? -0.2 : -0.35, i ? L + 0.35 : L + 0.2, 0, cornice(DECK - 0.55, DECK, 0.35, c.lod));
    parapet(c, 0, L, 0, top - DECK);
    if (c.near) for (const [a, e] of [[0, x - x0 - 1.25], [x - x0 + 1.25, L]]) run(c, m.trim, a, e, 0, [[0.1, SINK], [0.1, 0.25], [0, 0.3]]);
  });
  edge(c, i ? [x1, -0.4] : p, i ? q : [x0, -0.4], (L) => wrap(L, i ? -0.75 : 0, i ? L : L + 0.75));
  if (c.lod === 2) return;
  // Return of the parapet over the restaurant.
  box(c, m.stone, i ? x0 : x1 - 0.4, i ? x0 + 0.4 : x1, DECK, top, GZ - 0.3, -0.4);
  // Recessed window on the outer side.
  edge(c, p, q, (L) => {
    const cx = wx(L), a = cx - 1.2, e = cx + 1.2;
    reveal(c, m.trim, a, e, 1.3, 4.9, 0, 0.4);
    front(b, c.near ? m.glass : m.glassFar, a, e, 1.3, 4.9, -0.38);
    for (const k of [a - 0.3, e]) blk(b, m.trim, k, k + 0.3, 1.05, 5.2, -0.08, 0.14, '');
    blk(b, m.trim, a, e, 4.9, 5.2, -0.08, 0.14, 'b');
    blk(b, m.trim, a, e, 1.05, 1.3, -0.08, 0.14, 't');
    blk(b, m.trim, cx - 1.7, cx + 1.7, 0.85, 1.05, 0, 0.32);
    run(c, m.trim, cx - 1.7, cx + 1.7, 0, cornice(5.2, 5.55, 0.42, c.lod));
    if (!c.near) return;
    for (const k of [-1, 1]) blk(b, m.trim, cx + k * 1.35 - 0.14, cx + k * 1.35 + 0.14, 0.4, 0.85, 0, 0.24, 'b');
    blk(b, m.trim, cx - 0.2, cx + 0.2, 4.85, 5.3, 0, 0.24);
    for (let k = 0; k <= 3; k++) { const u = a + (k * 2.4) / 3; member(c, m.white, Math.max(a, u - 0.06), Math.min(e, u + 0.06), 1.3, 4.9, -0.4, 0.08); }
    for (const y of [1.3, 2.5, 3.8, 4.8]) member(c, m.white, a, e, y, y + (y === 3.8 ? 0.16 : 0.1), -0.4, 0.07);
  });
  if (c.near) {
    // Wall lantern and uplight fittings.
    const lx = i ? x0 + PE - 1.6 : 2.6;
    blk(b, m.iron, lx - 0.12, lx + 0.12, 3.0, 3.6, -0.08, 0.1);
    b.strut(m.iron, [lx, 3.3, 0], [lx, 3.3, 0.3], 0.03, 3);
    ball(c, m.bulb, [lx, 3.45, 0.34], 0.16, 8);
    // Kept close to the wall so they stay clear of the quay stairs.
    for (const u of [x0 + 0.6, x1 - 0.6]) fitting(c, u, 0, 0.25);
    for (const d of [-2.5, 2.5]) fitting(c, outer + (i ? 0.6 : -0.6), 0, -SIDE_WIN + d);
    lobby(c, i);
  }
}

/** Lit room inside an end pavilion. */
function lobby(c: C, i: number) {
  const { b, m } = c, x0 = (i ? PL - PE : 0) + 0.4, x1 = x0 + PE - 0.8, z0 = -0.4, z1 = LOBBY.back, y0 = 0.3, y1 = LOBBY.ceil, w = x1 - x0, d = z0 - z1, h = y1 - y0;
  const cx = (x0 + x1) / 2, lamps: Vec3[] = [[cx, 3.6, -2.6], [cx, 3.6, -5.6]];
  sheet(c, m.inFloor, [x0, y0, z0], [w, 0, 0], [0, 0, -d]);
  sheet(c, m.inCeil, [x0, y1, z1], [w, 0, 0], [0, 0, d]);
  sheet(c, m.inWall, [x0, y0, z1], [w, 0, 0], [0, h, 0]);
  if (i) sheet(c, m.inWall, [x0, y0, z0], [0, 0, -d], [0, h, 0]); else sheet(c, m.inWall, [x1, y0, z1], [0, 0, d], [0, h, 0]);
  // Inner faces around the openings.
  const dx = DOORS[i], outer = i ? x1 : x0, sx: 1 | -1 = i ? -1 : 1, wa = -SIDE_WIN - 1.2, we = -SIDE_WIN + 1.2;
  back(b, m.inWall, x0, dx - 0.95, y0, y1, z0); back(b, m.inWall, dx + 0.95, x1, y0, y1, z0);
  back(b, m.inWall, dx - 0.95, dx + 0.95, 4.7, y1, z0); back(b, m.inWall, dx - 0.95, dx + 0.95, 3.5, 3.8, z0);
  side(b, m.inWall, outer, y0, y1, z1, wa, sx); side(b, m.inWall, outer, y0, y1, we, z0, sx);
  side(b, m.inWall, outer, y0, 1.3, wa, we, sx); side(b, m.inWall, outer, 4.9, y1, wa, we, sx);
  front(b, m.inWood, cx - 1.5, cx + 1.5, 1.8, 3.7, z1 + 0.04); front(b, m.inArt, cx - 1.4, cx + 1.4, 1.9, 3.6, z1 + 0.06);
  sofa(c, cx, y0, z1 + 0.6, 0, 2.4, m.inWood, m.inSeat2);
  timberTable(c, cx + (i ? 1.4 : -1.4), y0, -SIDE_WIN, 0.5, 2, 1, m.bulbIn);
  for (const l of lamps) pendant(c, l[0], y1, l[1], l[2], 0.26, m.bulbIn);
}

function restaurant(c: C) {
  const { b, m } = c, R = ROOM, z = GZ, pw = 0.4;
  const holes = Array.from({ length: NBAY }, (_, i) => [PE + i * BAYW + pw, PE + (i + 1) * BAYW - pw, R.floor, R.head]);
  b.shade({ phase: c.lod < 2 ? DECK - 0.75 : 0 }, () => pierced(c, m.stone, PE, PL - PE, SINK, DECK, z, holes));
  holes.forEach(([x0, x1, y0, y1]) => {
    if (c.lod < 2) reveal(c, m.trim, x0, x1, y0, y1, z, 0.35);
    doors(c, x0, x1, y0, y1, z - (c.lod < 2 ? 0.35 : 0) + (c.lod ? 0.05 : 0), 3, c.near);
    if (c.near) {
      // Step and threshold.
      box(c, m.kerb, x0, x1, SINK, y0, z, z + 0.35);
      run(c, m.trim, x0 - 0.1, x1 + 0.1, z, [[0, y1], [0.08, y1], [0.08, y1 + 0.16], [0.14, y1 + 0.2], [0.14, y1 + 0.28], [0, y1 + 0.28]]);
    }
  });
  if (c.lod === 2) return;
  for (let i = 1; i < NBAY; i++) {
    const x = PE + i * BAYW;
    blk(b, m.trim, x - 0.3, x + 0.3, SINK, R.head + 0.3, z, z + 0.18, 't');
    blk(b, m.trim, x - 0.36, x + 0.36, SINK, 0.6, z, z + 0.25, 't');
    blk(b, m.trim, x - 0.36, x + 0.36, R.head, R.head + 0.3, z, z + 0.26);
    if (c.near) {
      b.strut(m.iron, [x, 3.5, z + 0.18], [x, 3.5, z + 0.6], 0.025, 3);
      ball(c, m.bulb, [x, 3.25, z + 0.6], 0.2, 8);
    }
  }
  run(c, m.trim, PE, PL - PE, z, cornice(DECK - 0.5, DECK, 0.3, c.lod), false);
  for (let x = PE + 0.3; x < PL - PE - 0.2; x += 0.6) blk(b, m.trim, x - 0.1, x + 0.1, DECK - 0.75, DECK - 0.4, z, z + 0.16, 'b');
  if (c.near) {
    run(c, m.trim, PE, PL - PE, z, [[0, 4.55], [0.12, 4.6], [0.12, 4.78], [0, 4.83]], false);
  }
}

function awning(c: C) {
  const { b, m } = c, A = AWNING;
  const y = (z: number) => A.y0 + ((A.y1 - A.y0) * (z - GZ)) / (A.z - GZ);
  const q: Vec3[] = [[A.x0, y(A.z), A.z], [A.x1, y(A.z), A.z], [A.x1, y(GZ), GZ], [A.x0, y(GZ), GZ]];
  if (c.near) b.quad(m.canopyGlass, q[0], q[1], q[2], q[3]);
  else { b.quad(m.roofFar, q[0], q[1], q[2], q[3]); b.quad(m.paint, q[1], q[0], q[3], q[2]); }
  box(c, m.white, A.x0, A.x1, A.y1 - 0.25, A.y1 + 0.05, A.z - 0.1, A.z + 0.05, 0, true);
  if (c.lod === 2) return;
  const zm = (GZ + A.z) / 2;
  if (c.near) for (const z of [GZ + 0.08, zm]) box(c, m.white, A.x0, A.x1, y(z) - 0.2, y(z) + 0.02, z - 0.06, z + 0.06, 0, true);
  const per = c.near ? 4 : 2, n = NBAY * per;
  for (let i = 0; i <= n; i++) {
    const x = PE + (i * BAYW) / per, main = i % per === 0;
    b.beam(m.white, [x, y(GZ) - 0.1, GZ], [x, y(A.z) - 0.1, A.z], main ? 0.16 : 0.07, main ? 0.24 : 0.12);
    if (main) {
      b.strut(m.steel, [x, DECK - 0.9, GZ], [x, y(A.z - 0.3), A.z - 0.3], 0.025, 3);
      if (c.near) blk(b, m.steel, x - 0.1, x + 0.1, DECK - 1.05, DECK - 0.75, GZ, GZ + 0.1);
    }
  }
  for (const x of [A.x0, A.x1]) b.beam(m.white, [x, y(GZ) - 0.1, GZ], [x, y(A.z) - 0.1, A.z], 0.14, 0.28);
  for (let i = 0; i < NBAY; i++) {
    pendant(c, PE + (i + 0.5) * BAYW, y(0.4), 3.9, 0.4, 0.22);
    const x = PE + i * BAYW, S = FESTOON;
    if (c.near) festoon(c, [x + 0.1, S.y, S.z], [x + BAYW - 0.1, S.y, S.z], S.sag, 9);
    else for (const t of [0.25, 0.5, 0.75]) front(b, m.bulb, x + t * BAYW - 0.08, x + t * BAYW + 0.08, S.y - 0.3, S.y - 0.14, S.z);
  }
}

/** Planters, pots and trellis on the river terrace. */
function frontage(c: C) {
  const { b, m } = c;
  for (const [x0, x1] of BEDS) {
    if (c.lod === 2) { blk(b, m.planter, x0, x1, 0, BED.h, BED.z0, BED.z1, 't'); continue; }
    trough(c, x0, x1, BED.z0, BED.z1, -0.1, BED.h + 0.1, m.planter);
  }
  if (c.lod === 2) return;
  for (const [x, z, k] of POTS) {
    const [r, h] = POT_SIZE[k], s = k === 1 || k === 3 ? m.clay : m.planter;
    if (k === 4) { post(c, m.planter, x, z, -0.1, h, r * 2, r * 2, 0.03); continue; }
    if (!c.near) { b.cylinder(s, x, -0.1, z, r, h + 0.1, 5); continue; }
    b.lathe(s, [[r * 0.7, -0.1], [r, h - 0.08], [r * 1.06, h - 0.06], [r * 1.06, h], [0, h - 0.04]], x, 0, z, 10, { crease: true });
  }
  let k = 300;
  const R = () => hash(k++);
  for (const [x0, z0, x1, z1] of TRELLIS) edge(c, [x0, z0], [x1, z1], (L) => {
    for (const x of [0, L]) post(c, m.white, x, 0, -0.1, TRELLIS_H + 0.1, 0.1);
    // Open square trellis.
    if (!c.near) panel(c, m.lattice, [0, 0], [L, 0], 0.3, TRELLIS_H);
    else {
      for (let x = 0.23; x < L - 0.1; x += 0.23) both(c, m.white, [[x - 0.025, 0.3, 0.015], [x + 0.025, 0.3, 0.015], [x + 0.025, TRELLIS_H, 0.015], [x - 0.025, TRELLIS_H, 0.015]]);
      for (let y = 0.3; y < TRELLIS_H; y += 0.23) both(c, m.white, [[0, y, -0.015], [L, y, -0.015], [L, y + 0.05, -0.015], [0, y + 0.05, -0.015]]);
    }
    box(c, m.white, -0.1, L + 0.1, TRELLIS_H, TRELLIS_H + 0.12, -0.07, 0.07, 0, true);
    if (!c.near) return;
    // Creepers climbing the trellis.
    for (let i = 0; i < 16; i++) {
      const t = i / 16, y = 0.5 + t * (TRELLIS_H - 0.3), x = L * (0.5 + 0.35 * Math.sin(t * 7 + x0)) + (R() - 0.5) * 0.4, r = 0.24 + R() * 0.14;
      for (const sd of [-1, 1]) cluster(c, R() < 0.3 ? m.bloom : m.vine, [x, y, sd * 0.1], [r, 0, (R() - 0.5) * 0.2], [0, r, sd * 0.06], [0, 0.8, sd], k, 0.3);
    }
  });
}

/** Town Restaurant: woven ceiling behind a curved beam, round timber columns and a raised buffet behind glass. */
function interior(c: C) {
  const { b, m } = c, R = ROOM, z = GZ - 0.35, U = BUFFET;
  const w = R.x1 - R.x0, d = z - R.back, h = R.ceil - R.floor;
  sheet(c, m.inFloor, [R.x0, R.floor, z], [w, 0, 0], [0, 0, U.z - z]);
  sheet(c, m.inCeil, [R.x0, R.ceil, R.back], [w, 0, 0], [0, 0, d]);
  sheet(c, m.inWall, [R.x0, R.floor, R.back], [w, 0, 0], [0, h, 0]);
  sheet(c, m.inWall, [R.x0, R.floor, z], [0, 0, -d], [0, h, 0]);
  sheet(c, m.inWall, [R.x1, R.floor, R.back], [0, 0, d], [0, h, 0]);
  // Inner face of the front wall.
  back(b, m.inWall, R.x0, R.x1, R.head, R.ceil, z);
  for (let i = 0; i <= NBAY; i++) { const x = PE + i * BAYW; back(b, m.inWall, Math.max(R.x0, x - 0.4), Math.min(R.x1, x + 0.4), R.floor, R.head, z); }
  // Curved dark beam along the edge of the woven ceiling.
  const N = 28, lo = R.ceil - BEAM.drop;
  for (let i = 0; i < N; i++) {
    const a = R.x0 + (w * i) / N, e = R.x0 + (w * (i + 1)) / N, za = beamZ(a), ze = beamZ(e);
    oquad(b, m.inBeam, [[a, lo, za + 0.2], [e, lo, ze + 0.2], [e, R.ceil, ze + 0.2], [a, R.ceil, za + 0.2]], [0, 0, 1]);
    oquad(b, m.inBeam, [[a, lo, za - 0.2], [e, lo, ze - 0.2], [e, R.ceil, ze - 0.2], [a, R.ceil, za - 0.2]], [0, 0, -1]);
    oquad(b, m.inBeam, [[a, lo, za + 0.2], [e, lo, ze + 0.2], [e, lo, ze - 0.2], [a, lo, za - 0.2]], [0, -1, 0]);
  }
  for (let i = 1; i < NBAY; i++) {
    const x = PE + i * BAYW, { z: cz, r } = COLUMNS;
    b.cylinder(m.inColumn, x, R.floor, cz, r, h, 14, { top: false });
    for (const y of [R.floor + 1.0, R.floor + 2.4, R.ceil - 0.5]) b.cylinder(m.inBeam, x, y, cz, r + 0.015, 0.05, 14, { top: false });
  }
  // Raised buffet level.
  const y = U.y, gap = [PL / 2 - 1.2, PL / 2 + 1.2];
  sheet(c, m.inFloor, [R.x0, y, U.z], [w, 0, 0], [0, 0, R.back - U.z]);
  front(b, m.inBeam, R.x0, R.x1, R.floor, y, U.z);
  for (let k = 0; k < 2; k++) box(c, m.inStone, gap[0], gap[1], R.floor, y - 0.15 * (k + 1), U.z, U.z + 0.32 * (k + 1));
  for (const [a, e] of [[R.x0, gap[0]], [gap[1], R.x1]]) {
    box(c, m.inBeam, a, e, y, y + 0.5, U.z - 0.2, U.z);
    front(b, m.glass, a, e, y + 0.5, U.screen, U.z - 0.1);
    box(c, m.inWood, a, e, U.screen, U.screen + 0.08, U.z - 0.16, U.z - 0.04, 0, true);
    const n = Math.round((e - a) / 1.6);
    for (let i = 0; i <= n; i++) post(c, m.inWood, a + ((e - a) * i) / n, U.z - 0.1, y + 0.5, U.screen, 0.06);
    // Counters.
    const ca = a + 0.8, ce = e - 0.6, cz = U.counter;
    blk(b, m.inWood, ca, ce, y, y + 0.85, cz - 0.45, cz + 0.45, '');
    box(c, m.inStone, ca - 0.05, ce + 0.05, y + 0.85, y + 0.9, cz - 0.5, cz + 0.5);
    horiz(b, m.inFood, ca + 0.1, ce - 0.1, cz - 0.35, cz + 0.35, y + 0.93);
    // Back counter.
    blk(b, m.inWood, a + 0.3, e, y, y + 0.9, R.back, R.back + 0.5, '');
    horiz(b, m.inStone, a + 0.3, e, R.back, R.back + 0.5, y + 0.9);
  }
  TABLES.forEach(([t, tz, rot, n, kind], i) => {
    const L = BAY_LIGHT[Math.floor(t)];
    timberTable(c, tableX(t), R.floor, tz, rot, n, kind, hash(i * 1.3) < L[0] * 0.8 ? (L[1] > 0.5 ? m.bulbWarm : m.bulbIn) : undefined);
  });
  BAY_LIGHT.forEach(([k, warm, off], i) => {
    const x = PE + (i + 0.5) * BAYW + off, s = warm > 0.5 ? m.bulbWarm : m.bulbIn;
    PENDANTS.forEach(([py, pz], j) => pendant(c, j ? x - 2 * off : x, R.ceil, py, pz, 0.1 + 0.06 * k, s));
    // Downlight bar over the counter.
    if (k > 0.5) box(c, s, x - 0.9, x + 0.9, 3.0, 3.06, U.counter - 0.05, U.counter + 0.05, 0, true);
  });
}

function deck(c: C) {
  const { b, m } = c, B = BASIN, inner = GZ - LIP.t;
  const outer: Vec2[] = [[PE, GZ], [PL - PE, GZ], [PL - PE, REAR], [PE, REAR]];
  const pool: Vec2[] = [[B.x0, B.z1], [B.x1, B.z1], [B.x1, B.z0], [B.x0, B.z0]];
  // Low solid edge over the restaurant, with glass above.
  const top = DECK + LIP.h, gt = DECK + LIP.glass, gz = GZ - LIP.t / 2;
  box(c, m.stone, PE, PL - PE, DECK, top, inner, GZ);
  if (c.lod === 2) {
    b.cap(m.deck, outer, DECK); b.cap(m.pool, pool, DECK + 0.1);
    box(c, m.railGlass, PE, PL - PE, gt - 0.06, gt, gz - 0.03, gz + 0.03);
    for (const [x, z] of PARASOLS.slice(0, 5)) parasol(c, x, DECK, z, 1.4);
    return;
  }
  if (c.near) {
    both(c, m.glass, [[PE, top, gz], [PL - PE, top, gz], [PL - PE, gt, gz], [PE, gt, gz]]);
    box(c, m.steel, PE, PL - PE, top, top + 0.08, gz - 0.04, gz + 0.04);
    for (let i = 1; i < NBAY * 3; i++) post(c, m.steel, PE + (i * BAYW) / 3, gz, top, top + 0.16, 0.05, 0.1);
  }
  box(c, m.steel, PE, PL - PE, gt - 0.03, gt + 0.02, gz - 0.03, gz + 0.03, 0, c.near);
  // The basin and its overflow gutter share one opening in the deck.
  const hole: Vec2[] = [[B.x0, inner], [B.x1, inner], [B.x1, B.z0], [B.x0, B.z0]];
  b.cap(m.deck, outer, DECK, false, [hole]);
  b.wall(m.poolTile, [hole[0], ...hole.slice().reverse()], DECK - 0.4, DECK, { smooth: 0 });
  // Infinity edge: water runs level with the lip into the gutter.
  b.cap(m.pool, pool, DECK - 0.03);
  front(b, m.poolTile, B.x0, B.x1, DECK - 0.4, DECK - 0.03, B.z1);
  horiz(b, m.poolTile, B.x0, B.x1, B.z1, inner, DECK - 0.35);
  // Coping on the three dry sides.
  const w = 0.4, h = DECK + 0.03;
  box(c, m.kerb, B.x0 - w, B.x1 + w, DECK, h, B.z0 - w, B.z0);
  box(c, m.kerb, B.x0 - w, B.x0, DECK, h, B.z0, inner); box(c, m.kerb, B.x1, B.x1 + w, DECK, h, B.z0, inner);
  for (const [x, zz] of DECK_PALMS) { post(c, m.pot, x, zz, DECK, DECK + 0.6, 1.3, 1.3, 0.04); horiz(b, m.soil, x - 0.55, x + 0.55, zz - 0.55, zz + 0.55, DECK + 0.61); }
  for (const [x, zz] of DECK_POTS) b.cylinder(m.urn, x, DECK, zz, 0.4, 0.65, c.near ? 10 : 5, { rTop: 0.5 });
  for (const [x, zz] of PARASOLS) parasol(c, x, DECK, zz, 1.35);
  for (const [x, zz, r] of LOUNGERS) lounger(c, x, DECK, zz, r, m.linen);
  if (c.near) for (const x of [B.x0 + 3.2, B.x1 - 3.2]) for (const k of [-0.25, 0.25])
    b.tube(m.steel, [[x + k, DECK - 0.3, B.z0 + 0.1], [x + k, DECK + 0.7, B.z0 + 0.1], [x + k, DECK + 0.8, B.z0 - 0.2], [x + k, DECK, B.z0 - 0.3]], 0.025, { radial: 4, caps: false });
}

export function podium(c: C) {
  on(c.b, FRONT, () => {
    pavilion(c, 0); pavilion(c, 1);
    restaurant(c); awning(c); frontage(c); deck(c);
    if (c.near) interior(c);
  });
}
