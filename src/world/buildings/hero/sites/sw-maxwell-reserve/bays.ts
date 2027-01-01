// Upper floors along Cook Street and the white south block.
import { mixHex, Rng, shadeHex } from '../../../core/geom';
import { LOCAL } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { shift } from './kit';
import type { Hole, Kit } from './kit';
import { C, M, plaster, weathered } from './look';
import { across, arched, facade, lattice, pierce, pilaster, plaque, room, sunkPanel, sweep } from './parts';
import type { Win } from './parts';
import { BAY, bayU, BEAM, east, EAVE, F1, F2, LEN, SE, SF } from './plan';

/** Recess of the wall behind the balconies. */
export const SET = 1.3;
const WALLTOP = EAVE + 0.8;

/** Projecting balcony on a moulded slab. */
function balcony(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, p: number, panels: [number, number][], cheap: boolean) {
  k.use(M.trim);
  if (k.far) { k.box(f, s0, h - 0.3, 0, s1, h + 0.95, p, 33); return; }
  if (!k.near || cheap) k.box(f, s0, h - 0.3, 0, s1, h, p, 61);
  else {
    k.box(f, s0 + 0.06, h - 0.34, 0, s1 - 0.06, h - 0.14, p - 0.06, 45);
    k.box(f, s0 - 0.04, h - 0.14, 0, s1 + 0.04, h, p + 0.04, 61);
    for (const s of [s0 + 0.15, s1 - 0.4]) sweep(k, f, s, s + 0.25, [[0, h - 0.6], [p * 0.6, h - 0.34], [0, h - 0.34]]);
  }
  pierce(k, f, s0, s1, h, 0.95, p, panels, cheap);
  if (k.near && !cheap) {
    // Sunk panels either side of the pierced centre.
    const c = (s0 + s1) / 2;
    for (const [a, b] of [[s0 + 0.18, c - 0.48], [c + 0.48, s1 - 0.18]]) sunkPanel(k, f, [a, h + 0.18, b, h + 0.74], p, 0.06, 0.08);
    k.use(M.trim); k.box(f, s0 - 0.02, h, p, s1 + 0.02, h + 0.1, p + 0.05, 29);
  }
  for (const [s, dir] of [[s0, -1], [s1, 1]]) {
    const g = across(f, s, 0, p, dir);
    k.use(M.white); k.box(g, 0, h, -0.14, p, h + 0.95, 0, k.near && !cheap ? 19 : 1);
    if (k.near && !cheap) { k.use(weathered(M.trim, 0.2)); k.box(g, 0, h + 0.84, -0.14, p, h + 0.96, 0.05, 61); sunkPanel(k, g, [0.16, h + 0.18, p - 0.16, h + 0.74], 0, 0.05, 0.08); }
  }
}

/** Three French windows of one storey. */
function trio(c: number, h: number, w: HeroWindow, o: Partial<Win>, r: Rng): [Hole, Win][] {
  const t = h + 2.75;
  return ([[-1.45, 0.42], [0, 0.58], [1.45, 0.42]] as const).map(([x, hw], i) => [
    [c + x - hw, h + 0.05, c + x + hw, t],
    { cols: 2, rows: 3, transom: 0.6, win: w, open: !o.cheap && r.chance(0.35) ? (i === 1 ? 1.5 : 0.2) + r.range(0, 0.4) : 0, ...o },
  ]);
}

/** Projecting head and sill around a French window. */
function dress(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, sill: boolean) {
  if (k.far) return;
  k.use(M.trim);
  k.box(f, s0 - 0.12, h1, 0, s1 + 0.12, h1 + 0.16, 0.1, k.near ? 61 : 33);
  if (k.near) for (const s of [s0 - 0.1, s1]) k.box(f, s, h0, 0, s + 0.1, h1, 0.06, 13);
  if (sill) { k.use(weathered(M.trim, 0.35)); k.box(f, s0 - 0.16, h0 - 0.12, 0, s1 + 0.16, h0, 0.16, 61); }
}

/** Balcony bay of nos. 6-14. */
function balconyBay(k: Kit, i: number, brick: boolean) {
  const f = east(bayU(i), bayU(i + 1)), c = BAY / 2, r = new Rng(40 + i * 7), cheap = i > 5;
  const wall = plaster(mixHex(C.white, r.pick(['#cfc8ba', '#d4d6d4', '#d8d0c0'] as const), r.range(0.3, 0.9)), +r.range(0.35, 0.55).toFixed(2));
  const g = shift(f, 0, -SET);
  const lo = room(i === 1 ? 0.6 : i === 3 ? 0.45 : undefined), up = room(i === 2 ? 0.7 : i === 5 ? 0.4 : undefined);
  if (k.far) {
    k.use(wall); k.rect(f, 0, BEAM, BAY, F1);
    k.pane(f, 0, F1, BAY, WALLTOP, -0.6, { ...up, lit: 0.6, cell: [BAY, 3.8], litShare: 0.3, frame: [0.4, 0.35], frameColor: brick ? '#b89c92' : C.white, bars: [3, 1] });
    k.use(wall); k.rect(f, 0, F1, BAY, F1 + 1);
    return;
  }
  const o = { cheap, wall };
  const lower = trio(c, F1, lo, o, r), upper = trio(c, F2, up, o, r);
  const vents: Hole[] = k.near ? [-1.45, 0, 1.45].map((x): Hole => [c + x - 0.42, F2 + 3.45, c + x + 0.42, F2 + 3.9]) : [];
  facade(k, g, 0, F1, BAY, WALLTOP, wall, [...lower, ...upper], 0, vents, cheap ? 0 : 1.5);
  for (const [h] of [...lower, ...upper]) dress(k, g, h, false);
  // String course under the upper storey.
  k.use(M.trim); k.box(g, 0, F2 - 0.22, 0, BAY, F2 - 0.04, 0.12, 49);
  // Brick surround.
  if (brick) {
    k.use({ ...M.brick, tint: shadeHex(C.brick, +r.range(0.95, 1.05).toFixed(2)) });
    for (const s of [c - 2.35, c + 2.05]) k.box(g, s, F1, 0, s + 0.3, F2 + 3.25, 0.1, 13);
    k.box(g, c - 2.05, F2 + 2.95, 0, c + 2.05, F2 + 3.25, 0.1, 49);
  }
  // Vent grilles under the eave.
  if (k.near) { const V = k.mod('vent', (q) => lattice(q, LOCAL, [-0.42, 0, 0.42, 0.45], 0, 5, 2)); for (const x of [-1.45, 0, 1.45]) k.put(V, g, c + x, F2 + 3.45, 0); }
  balcony(k, g, c - 2.1, c + 2.1, F2, 1.05, [[c, 1]], cheap);
  front(k, f, cheap);
}

/** Beam, terrace floor and pierced parapet at the street line. */
function front(k: Kit, f: HeroFrame, cheap: boolean) {
  k.use(M.white);
  k.box(f, 0, BEAM, -0.4, BAY, F1, 0, k.near ? 35 : 33);
  k.floor(f, 0, -SET, BAY, 0, F1);
  if (k.near && !cheap) {
    k.use(M.trim); k.mould(f, 0, BAY, [[0, F1 - 0.2], [0.1, F1 - 0.15], [0.14, F1 - 0.05], [0, F1]]);
    k.mould(f, 0, BAY, [[0, BEAM + 0.08], [0.07, BEAM + 0.11], [0.07, BEAM + 0.19], [0, BEAM + 0.22]]);
  }
  pierce(k, f, 0, BAY, F1, 1.0, 0, [[1.15, 2], [BAY / 2, 2], [BAY - 1.15, 2]], cheap);
}

/** Party pier between bays, with the raking strut under the eave. */
function pier(k: Kit, i: number) {
  if (k.far) return;
  const f = east(bayU(i) - 0.3, bayU(i) + 0.3), cheap = i > 5;
  k.use(M.white);
  k.box(f, 0.05, F1, -SET, 0.55, F1 + 1.25, 0.03, 29);
  if (k.near && !cheap) sweep(k, f, 0.12, 0.48, [[0, F1 + 1.25], [-SET, F1 + 1.25], [-SET, F1 + 2.6], [-0.9, F1 + 1.9]]);
  k.box(f, 0.05, F1, -SET - 0.02, 0.55, WALLTOP, -SET + 0.1, 13);
  pilaster(k, shift(f, 0, -SET), 0.3, 0.5, F1 + 1, F2 + 3.3, 0.2, cheap);
  k.use(M.trim);
  sweep(k, f, 0.2, 0.4, [[-SET, F2 + 3.2], [-SET + 0.25, F2 + 3.2], [0.5, EAVE + 0.05], [0.2, EAVE + 0.15]]);
}

/** Arched bay of nos. 4 and 16. */
function archBay(k: Kit, i: number, pediment: boolean) {
  const f = east(bayU(i), bayU(i + 1)), c = BAY / 2, r = new Rng(90 + i), cheap = pediment, set = 0.5;
  const g = shift(f, 0, -set), lo = room(pediment ? 0 : 0.5), up = room(pediment ? 0.4 : 0.65);
  if (k.far) {
    k.use(M.white); k.rect(f, 0, BEAM, BAY, F1);
    k.pane(f, 0, F1, BAY, WALLTOP, -set, { ...up, lit: 0.6, cell: [BAY, 3.8], litShare: 0.4, frame: [0.45, 0.35], frameColor: C.white, bars: [3, 1] });
    if (pediment) k.shape(f, [[0.3, WALLTOP - 0.6], [BAY - 0.3, WALLTOP - 0.6], [c, WALLTOP + 1.1]], 0);
    return;
  }
  const o = { cheap };
  const A: Hole = [c - 0.95, F2 + 0.05, c + 0.95, F2 + 3.75];
  const side = (x: number): [Hole, Win] => [[c + x - 0.25, F2 + 1.0, c + x + 0.25, F2 + 2.6], { cols: 1, rows: 3, win: up, sill: true, ...o }];
  const lower = trio(c, F1, lo, o, r);
  facade(k, g, 0, F1, BAY, EAVE + 0.4, M.white, [...lower, side(-1.75), side(1.75)], 0, [A]);
  for (const [h] of lower) dress(k, g, h, false);
  k.use(M.trim); k.box(g, 0, F2 - 0.22, 0, BAY, F2 - 0.04, 0.12, 49);
  arched(k, g, A, { win: up, cheap });
  balcony(k, g, c - 1.35, c + 1.35, F2, 1.0, [[c, 1]], cheap);
  for (const s of [0.3, BAY - 0.3]) pilaster(k, g, s, 0.5, F1 + 1, F2 + 2.9, 0.2, cheap);
  k.use(M.white); k.box(f, 0, BEAM, -set, BAY, F1, 0, k.near ? 35 : 33); k.floor(f, 0, -set, BAY, 0, F1);
  pierce(k, f, 0, BAY, F1, 1.0, 0, [[1.15, 2], [c, 2], [BAY - 1.15, 2]], cheap);
  if (pediment) {
    const y = WALLTOP - 0.5, a = 0.5, b = BAY - 0.5, top = y + 1.8;
    k.use(M.white);
    k.box(f, 0, EAVE - 0.3, -0.6, BAY, y, 0, 61);
    k.slab(f, [[a, y], [b, y], [c, top]], -5, 0);
    k.use(M.trim); k.box(f, a - 0.15, y - 0.15, -0.4, b + 0.15, y + 0.05, 0.2, 61);
    k.bar(f, a - 0.1, y, c, top, 0.2, 0, 0.24); k.bar(f, c, top, b + 0.1, y, 0.2, 0, 0.24);
  } else {
    // Close the step back to the deeper bays and the brick return.
    k.use(M.white); k.side(f, 0, -SET, -set, F1, EAVE + 0.4, -1);
  }
}

export const G1 = 4.4, G2 = 8.0, GT = 11.6;

/** Fluted apron under a window of the south block, with its sill. */
function apron(k: Kit, f: HeroFrame, [s0, h0, s1]: Hole) {
  k.use(weathered(M.trim, 0.35)); k.box(f, s0 - 0.1, h0 - 0.1, 0, s1 + 0.1, h0, 0.14, 45);
  const w = +(s1 - s0).toFixed(2);
  const m = k.mod(`apron${w}`, (q) => {
    q.use(M.trim);
    const n = Math.round(w / 0.24), e = w / n;
    for (let i = 0; i < n; i++) {
      const s = i * e;
      q.quad(q.p(LOCAL, s, 0, 0), q.p(LOCAL, s + e / 2, 0, 0.07), q.p(LOCAL, s + e / 2, 0.4, 0.07), q.p(LOCAL, s, 0.4, 0));
      q.quad(q.p(LOCAL, s + e / 2, 0, 0.07), q.p(LOCAL, s + e, 0, 0), q.p(LOCAL, s + e, 0.4, 0), q.p(LOCAL, s + e / 2, 0.4, 0.07));
    }
  });
  k.put(m, f, s0, h0 - 0.52, 0);
}

/** Bay of the plainer south block: paired triple windows, fluted aprons and a continuous sunshade. */
function plainBay(k: Kit, f: HeroFrame, w: number, n: number, seed: number, crest = false) {
  const r = new Rng(seed), wall: HeroSurface = plaster(mixHex(C.white, '#cfcabe', r.range(0, 0.8)), +r.range(0.35, 0.55).toFixed(2));
  const top = crest ? GT + 1.5 : GT;
  if (k.far) {
    k.use(wall); k.rect(f, 0, BEAM, w, G1);
    k.pane(f, 0, G1, w, top, 0, { room: 'hotel', lit: 0.6, cell: [w / n, 3.6], litShare: 0.25, frame: [0.3, 0.5], frameColor: C.white, bars: [3, 1] });
    return;
  }
  const pw = w / n, wins: [Hole, Win][] = [];
  for (const h of [G1, G2]) {
    const rw = room();
    for (let j = 0; j < n; j++) { const m = pw * (j + 0.5), hw = Math.min(1.25, pw / 2 - 0.45); wins.push([[m - hw, h + 1.15, m + hw, h + 2.85], { cols: 3, rows: 2, win: rw, cheap: true, depth: 0.28 }]); }
  }
  facade(k, f, 0, BEAM, w, top, wall, wins);
  k.use(M.soffit); k.box(f, 0, BEAM, -0.4, w, G1, 0, 34);
  k.use(M.trim);
  k.box(f, 0, G2 + 0.25, 0, w, G2 + 0.42, 0.7, 61);
  k.box(f, 0, GT - 0.15, 0, w, GT + 0.05, 0.8, 61);
  if (!k.near) return;
  for (const [o] of wins) apron(k, f, o);
  k.use(M.trim);
  for (let j = 0; j <= n; j++) k.box(f, Math.max(0, j * pw - 0.22), BEAM, 0, Math.min(w, j * pw + 0.22), GT - 0.15, 0.18, 13);
  for (let s = 0.6; s < w - 0.3; s += 1.2) k.box(f, s - 0.12, GT - 0.45, 0, s + 0.12, GT - 0.15, 0.55, 45);
}

export function bays(k: Kit) {
  archBay(k, 0, false);
  for (let i = 1; i <= 5; i++) balconyBay(k, i, i <= 3);
  archBay(k, 6, true);
  for (let i = 1; i <= 6; i++) pier(k, i);
  // Return walls where the recessed run meets its neighbours.
  k.use(M.white);
  k.side(east(bayU(6), bayU(7)), BAY, -SET, -0.5, F1, EAVE + 0.4, 1);
  k.side(east(0, bayU(0)), 0, -0.5, 0, BEAM, EAVE, -1);
  k.side(east(bayU(7), bayU(8)), BAY, -17.5, 0, GT - 0.5, WALLTOP, -1);
  for (let i = 7; i <= 12; i++) {
    const f = east(bayU(i), i === 12 ? LEN : bayU(i + 1));
    plainBay(k, f, f.len, 2, 300 + i, i === 7 || i === 12);
    if (i === 7 && !k.far) { k.use(M.trim); k.box(f, -0.05, GT + 1.4, -0.4, f.len + 0.05, GT + 1.55, 0.1, 63); k.use(M.white); k.box(f, 0, GT - 0.2, -0.35, f.len, GT + 1.45, 0, 14); plaque(k, f, f.len / 2, GT + 0.75, 0.4, 0.05, 'crest'); }
  }
  // South face and chamfer.
  for (let j = 0; j < 3; j++) { const w = SF.len / 3; plainBay(k, shift(SF, j * w, 0, w), w, 1, 400 + j, j === 2); }
  southCorner(k);
}

function southCorner(k: Kit) {
  const f = SE, w = f.len, c = w / 2, top = GT + 1.5;
  if (k.far) {
    k.use(M.white); k.rect(f, 0, BEAM, w, G1);
    k.pane(f, 0, G1, w, top, 0, { room: 'hotel', lit: 0.5, cell: [w, 4.4], litShare: 0.5, frame: [0.4, 0.5], frameColor: C.white });
    return;
  }
  const wins: [Hole, Win][] = [G1, G2].map((h, i) => [[c - 1.15, h + 1.15, c + 1.15, h + 2.85], { cols: 4, rows: 2, win: room(i ? 0.6 : 0), cheap: true }]);
  facade(k, f, 0, BEAM, w, top, M.white, wins);
  k.use(M.white); for (const s of [0, w - 0.8]) k.box(f, s, BEAM, 0, s + 0.8, GT + 0.1, 0.15, 13);
  k.use(weathered(M.trim, 0.2));
  for (const h of [G1 + 3.05, G2 + 3.05]) k.box(f, c - 1.35, h, 0, c + 1.35, h + 0.18, 0.6, 61);
  k.box(f, 0, top - 0.15, -0.4, w, top, 0.1, 61);
  plaque(k, f, c, top - 0.72, 0.4, 0.05, 'crest');
  if (k.near) {
    for (const [o] of wins) apron(k, f, o);
    k.use({ ...M.trim, joints: [0.18, 0, 0.03, 0.5] }); k.rect(f, 0.1, GT + 0.1, w - 0.1, top - 0.2, 0.02);
  }
}
