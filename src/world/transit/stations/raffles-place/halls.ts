/** B2 concourse, B1 Raffles Xchange and the entrance shafts. */
import { bevelBox } from '../../kit/bevel';
import type { Group } from '../../kit/build';
import { P, type Surf } from '../../kit/mesh';
import type { Rect } from '../../walk';
import type { StationDef } from '../types';
import { artUV } from './art';
import { F, Q, lit, paper } from './finish';
import { gates, glowPanel, kiosk, linkway, machines, poster, posterStand, print, reel, shop, staffDoor } from './fittings';
import type { Hanger } from './interior';
import { FE, FW, PI, norm, span, type Flight, type Kit } from './kit';
import { C1, C2, COLS, CX, DT, EAST, EAST_Z, GATE_Z, GLOWS, GX, HC, HP, MN, MS, MX, PAID, RUN_M, SE, SHOPS, SN, SS, SW, VOIDS, VX, WEST, WEST_Z, ZN, ZS } from './layout';
import { card, dirHead, signH, way, type Ln } from './signage';
import { B1, B2, B3, LAND, MASSES, PAV, PAVS, PLINTH, RUN_IN, SLOPE, pavR, pavZ } from './site';

const CODES = ['NS26', 'EW14'];
const trains = (d: Ln['d']): Ln => ({ d, codes: CODES, t: 'Trains' });
const ex = (d: Ln['d'], e: string, t = ''): Ln => ({ d, ex: e, t });
const to = (d: Ln['d'], ...p: string[]): Ln[] => p.map((q) => ({ d, p: q }));
const via = (...p: string[]): Ln[] => p.map((q) => ({ p: q, esc: true }));
const SOUTH = 'ACDEF', NORTH = 'BGHLM';

function wallWay(K: Kit, rows: Ln[], x: number, y: number, z: number, rot: number, w = 2.4) { K.mount(way(K.atlas, rows), x, y, z, w, signH(rows.length, w), rot, lit(0.7), 0.03, F.black); }

/** Guard an opening, leaving gaps where flights arrive. `gaps` are [side, from, to]. */
function rim(K: Kit, r: Rect, y: number, gaps: [string, number, number][], o: NonNullable<Parameters<Kit['parapet']>[5]> = {}, inset = 0) {
  const th = o.t ?? 0.3, t = th / 2 + inset, off = o.off ?? 0;
  const sides: [string, number, number, (a: number, b: number) => [number, number, number, number]][] = [
    ['n', r[0], r[2], (a, b) => [a, r[1] - t, b, r[1] - t]], ['s', r[0], r[2], (a, b) => [b, r[3] + t, a, r[3] + t]],
    ['w', r[1], r[3], (a, b) => [r[0] - t, b, r[0] - t, a]], ['e', r[1], r[3], (a, b) => [r[2] + t, a, r[2] + t, b]],
  ];
  // Whether a neighbouring side reaches the corner at coordinate `c`.
  const reaches = (k: string, c: number) => !gaps.some((g) => g[0] === k && g[1] <= c + 0.05 && g[2] >= c - 0.05);
  const meet: Record<string, [string, string, number]> = { n: ['w', 'e', r[1]], s: ['w', 'e', r[3]], w: ['n', 's', r[0]], e: ['n', 's', r[2]] };
  for (const [k, a, b, seg] of sides) {
    let p = a;
    const [m0, m1, c] = meet[k], ns = k === 'n' || k === 's', rev = k === 's' || k === 'w';
    for (const [, s, e] of [...gaps.filter((g) => g[0] === k), [k, b, b] as [string, number, number]].sort((u, v) => u[1] - v[1])) {
      if (s > p + 0.05) {
        // The north and south runs wrap the corners so that base and rail close.
        const j0 = p <= a + 0.01 && reaches(m0, c), j1 = s >= b - 0.01 && reaches(m1, c);
        const base = ns ? th + inset : 0, rail = t - off + 0.11 - base;
        const x0 = j0 ? rail : 0, x1 = j1 ? rail : 0;
        K.parapet(...seg(p - (j0 ? base : 0), s + (j1 ? base : 0)), y, { ...o, ext: rev ? [x1, x0] : [x0, x1] });
      }
      p = Math.max(p, e);
    }
  }
}

let banks: Flight[] = [];

export function* concourse(K: Kit, hang: Hanger, o: { g: Group; esc: Group; cN: Flight; cS: Flight; direct: Flight[]; liftHole: Rect; z3: number }): Generator<void> {
  const A = K.atlas, W = K.walk, y = B2, g = o.g, R: Rect = [WEST, ZN, EAST, ZS], holes = [...VOIDS, o.liftHole];
  K.slab(F.hallFloor, ...R, y, holes);
  K.slab(F.ceil, ...R, C2, [], true);
  W.flat(...R, y, C2, 'marble', holes);
  K.walls(R, y, C2, {}, { dado: 0.75 });
  K.ribs(R, C2, 2.4, 2.4);

  // banks up to B1, stairs against the west wall
  const bN = K.flight(MX, MN, y, B1, -1, ['s', 'u', 'd', 'd'], { g: o.esc }), bS = K.flight(MX, MS, y, B1, 1, ['s', 'd', 'u', 'u'], { g: o.esc });
  banks = [bN, bS];
  for (const b of banks) {
    // enclose the well beside and behind each bank
    const x1 = b.r[2] + 0.5, za = b.Z(3), zb = b.dir > 0 ? ZS : ZN;
    K.fine((m) => m.box(F.enamel, b.r[2], y, za, x1, C2, zb, 'yY'), 2);
    K.fine((m) => m.box(F.red, b.r[2] - 0.01, y, za - b.dir * 0.02, x1 + 0.02, y + 0.75, zb, 'y'), 2);
    K.solid(b.r[2], y, za, x1, C2, zb); K.solid(WEST, y, b.Z(b.run - 1), x1, C2, zb); K.solid(WEST, y, b.Z(0), b.r[0], C2, zb);
    for (let i = 0; i < 4; i++) K.art(artUV('frame' + (i + (b.dir > 0 ? 4 : 0))), WEST + 0.03, y + 1.5 + i * 0.45, b.Z(0.8 + i * 1.1), 0.8, 0.4, FE);
    K.fine((m) => m.box(F.enamel, WEST, C2 - 0.35, b.Z(3.2), b.r[2], C2, b.Z(3.8), 'Y'));
    K.mount(card(A, 'exit'), MX + 1, C2 - 0.18, b.Z(3.2), 0.7, 0.26, b.dir > 0 ? PI : 0, lit(1.2), 0.02, F.black);
  }
  yield;

  // wells down to the platforms
  const z2 = K.zone; K.zone = o.z3;
  for (const v of VOIDS) { K.lining(v, B3 + HP, y); for (let z = v[1] + 3; z < v[3]; z += 7) K.strip([-2.5, y + 0.8, z], [2.5, y + 0.8, z], 2.6, 10, 0.5); }
  K.zone = z2;
  const planter = { t: 0.6, h: 0.6, plants: true, off: 0.22 };
  rim(K, VOIDS[0], y, [['n', o.cN.r[0], o.cN.r[2]]]);
  rim(K, VOIDS[1], y, o.direct.map((f): [string, number, number] => ['n', f.r[0], f.r[2]]), planter);
  rim(K, VOIDS[2], y, [['s', o.cS.r[0], o.cS.r[2]]]);
  yield;

  // columns
  for (const z of COLS) {
    if (z < ZN + 2 || z > ZS - 2) continue;
    for (const s of [-1, 1]) {
      if (z > VOIDS[1][1] - 1.5 && z < VOIDS[1][3] + 1.5) K.pier(s * (CX + 0.75), y, z, 0.9, 1.4, HC, { grow: 0.15 });
      else K.pier(s * CX, y, z, 0.9, 1.4, HC, { grow: 0.15 });
    }
  }
  for (const z of [-40, -18, 22, 42]) { K.pier(GX, y, z, 1.0, 1.4, HC); }
  for (const z of [-10, 12]) K.pier(-19.5, y, z, 1.0, 1.4, HC);

  // lighting
  for (let z = -45.6; z < ZS - 2; z += 7.2) for (const x of [-22.8, -16.8, -9.6, 0, 6.6]) {
    if (x < -18 && (z < MN - 2 || z > MS + 2)) continue;
    if (x > 6) { if (!COLS.some((c) => Math.abs(c - z) < 2)) K.cluster(x, C2, z, 2.2, 7, 0.6); continue; }
    K.cluster(x, C2, z, 2.6, 8);
    K.ventAt(x + 3.0, C2, z + 3.6);
    if (x === -9.6 && Math.round(z) % 2 === 0) K.cctv(x + 1.8, C2, z + 2.4, z);
  }
  // louvred frame around the ceiling over the central well
  const V = VOIDS[1];
  for (const x of [V[0] - 0.9, V[2] + 0.9]) K.run(x, C2, V[1] - 1, V[3] + 1, 0.8);
  for (const z of [V[1] - 1.15, V[3] + 1.15]) K.runX(z, C2, V[0] - 1.05, V[2] + 1.05, 0.8);
  K.run(-6.6, C2, -40, 40, 0.8); K.run(6.6, C2, -40, 40, 0.7);
  yield;

  // murals
  K.art(artUV('mural0'), EAST - 0.03, y + 2.05, -2, 11.4, 2.5, FW, 0.15); K.art(artUV('mural1'), EAST - 0.03, y + 2.05, 24, 11.4, 2.5, FW, 0.15);
  for (const z of [-2, 24]) { K.strip([EAST - 1.8, y + 2.8, z - 5], [EAST - 1.8, y + 2.8, z + 5], 1.0, 5, 0.1); K.mount(card(A, 'artlabel'), EAST, y + 1.5, z + 6.4, 0.4, 0.5, FW); }
  // Each historic scene hangs as three separate prints.
  for (const [k, zc] of [['old0', MN + 6.5], ['old1', MS - 6.5]] as const) {
    const [u0, v0, u1, v1] = artUV(k), du = (u1 - u0) / 3;
    for (let i = 0; i < 3; i++) K.art([u0 + i * du, v0, u0 + (i + 1) * du, v1], WEST + 0.03, y + 2.05, zc + (1 - i) * 3.45, 3.2, 2.4, FE, 0.05);
  }
  for (const z of [MN + 6.5, MS - 6.5]) { K.strip([WEST + 1.8, y + 2.8, z - 4.5], [WEST + 1.8, y + 2.8, z + 4.5], 0.8, 5, 0.1); g.spots.push({ p: [WEST + 1.6, y, z + 2], h: FE, pose: 'look' }); }
  for (const z of [-38, -20, 12, 40]) { poster(K, EAST, y, z - 1, FW, z + 40); poster(K, EAST, y, z + 1, FW, z + 42); }
  staffDoor(K, EAST, y, 50, FW); reel(K, EAST, y, -32, FW);

  // gate line
  kiosk(K, GX, y, 2, C2, g);
  const rows = GATE_Z.map((z) => gates(K, GX, y, z, 8, 1));
  const fence: [number, number][] = [...rows, [-1, 5]];
  fence.sort((a, b) => a[0] - b[0]);
  let p = PAID[0];
  for (const [a, b] of [...fence, [PAID[1], PAID[1]]]) { if (a - p > 0.2) K.barrier(GX, p, GX, a, y, 1.05); p = b; }
  for (const z of PAID) K.barrier(GX, z, EAST, z, y, 1.05);
  rows.forEach(([a, b], i) => {
    const z = (a + b) / 2;
    hang(to('u', 'A', 'B', 'C', 'D').slice(i % 2 ? 2 : 0, i % 2 ? 4 : 2), GX, y + 2.6, z - 2.4, FW, C2, [ex('u', 'ACDE'), ex('u', 'BGH')], 1.9);
    hang(to('u', 'A', 'B', 'C', 'D').slice(i % 2 ? 0 : 2, i % 2 ? 2 : 4), GX, y + 2.6, z + 2.4, FW, C2, [ex('u', 'FIJK'), ex('u', 'LM')], 1.9);
    g.paths.push({ pts: [[GX - 4, y, K.gates[i * 8 + 3].z], [GX + 4, y, K.gates[i * 8 + 3].z]], width: 0.1, both: true });
  });
  yield;

  // unpaid hall
  // Facing west, the viewer's left is +z: map first, then three directory boards under one header.
  K.mount(artUV('map'), WEST, y + 1.8, -3.45, 1.66, 1.8, FE, print(0.4), 0.02, F.black);
  for (let i = 0; i < 3; i++) K.mount(artUV('dir' + i), WEST, y + 1.8, -4.85 - i * 1.0, 0.92, 1.8, FE, print(0.4), 0.02, F.black);
  K.mount(card(A, 'notice'), WEST, y + 1.6, 5, 1.6, 1.2, FE); K.mount(card(A, 'bus'), WEST, y + 2.75, 5, 1.8, 0.45, FE, lit(0.2));
  K.mount(dirHead(A), WEST, y + 2.98, -4.97, 4.7, 0.33, FE, lit(0.7), 0.02, F.black);
  machines(K, WEST, y, 9.5, FE, 3); machines(K, WEST, y, -10, FE, 2, 'atm');
  K.strip([WEST + 1.5, y + 2.6, -8], [WEST + 1.5, y + 2.6, 10], 1.3, 5, 0.1);
  // ticket office counter
  K.sub(WEST, y, 1, FE, (m) => {
    bevelBox(m, F.white, -1.8, 0, 0, 1.8, 1.0, 0.5, 0.03, 'yz'); bevelBox(m, F.satin, -1.85, 1.0, 0, 1.85, 1.05, 0.6, 0.01, 'z');
    m.wall({ c: 0x9a968e, r: 0.6, e: 0.15 }, -1.6, 0.03, 1.6, 0.03, 1.05, 2.3); bevelBox(m, F.white, -1.8, 2.3, 0, 1.8, 3.0, 0.5, 0.03, 'z');
    m.panel(lit(0.2), 0, 1.85, 0.04, 1.0, 0.7, 0, card(A, 'notice')); m.floor({ c: 0xfff4e4, p: P.glow, e: 1.6 }, -1.4, 0.15, 1.4, 0.3, 2.29, true);
    for (const s of [-1, 1]) m.box(F.white, s * 1.6, 1.05, 0, s * 1.8, 2.3, 0.5, 'yY');
    m.panel(lit(0.7), 0, 2.65, 0.51, 3.0, 0.5, 0, card(A, 'ticket'));
    for (const s of [-0.8, 0.8]) m.cbox(F.black, s, 1.05, 0.2, 0.5, 0.35, 0.05);
  });
  K.g.wall(F.glass, WEST + 0.4, -0.6, WEST + 0.4, 2.6, y + 1.05, y + 2.3); K.solid(WEST, y, -0.8, WEST + 0.5, y + 3, 2.8);
  g.spots.push({ p: [WEST + 1.2, y, 1.5], h: FE, pose: 'queue' }, { p: [WEST + 1.2, y, 9.5], h: FE, pose: 'stand' });
  posterStand(K, -19.5, y, -7.5, FE, 1); posterStand(K, -19.5, y, 9.5, FE, 3);
  for (const [z, rot] of [[ZN, 0], [ZS, PI]] as const) { staffDoor(K, -8, y, z, rot); poster(K, -2, y, z, rot, 2); poster(K, 3, y, z, rot, 4); machines(K, -14, y, z, rot, 2, 'atm'); }
  for (const b of banks) { machines(K, b.r[2] + 0.5, y, b.Z(10), FE, 3); poster(K, b.r[2] + 0.5, y, b.Z(15), FE, 0); poster(K, b.r[2] + 0.5, y, b.Z(17), FE, 5); }

  // wayfinding
  const hy = y + 2.6;
  for (const z of [-14, 16]) hang([ex('u', 'BGH', 'Battery Rd'), ex('u', 'LM')], -16.5, hy, z, 0, C2, [ex('u', 'ACD', 'Malacca St'), ex('u', 'EFIJK')], 2.2);
  hang([ex('u', NORTH, 'Way out')], MX + 1.2, hy, MN + 2.5, 0, C2, [trains('u')], 2.2);
  hang([ex('u', SOUTH, 'Way out')], MX + 1.2, hy, MS - 2.5, PI, C2, [trains('u')], 2.2);
  hang(via('A', 'B'), 0, hy, o.cN.zHi - 2.6, PI, C2, [{ d: 'r', t: 'Way out' }, { d: 'r', t: 'Concourse' }], 1.9);
  hang(via('A', 'B'), 0, hy, o.cS.zHi + 2.6, 0, C2, [{ d: 'l', t: 'Way out' }, { d: 'l', t: 'Concourse' }], 1.9);
  for (const f of o.direct) hang(f.lanes[0].k === 'd' ? via('C', 'D') : [{ d: 'r', t: 'Way out' }, { d: 'r', t: 'Concourse' }], f.lanes[0].x, hy, DT - 2.6, PI, C2, [{ d: 'r', t: 'Way out' }, { d: 'r', t: 'Concourse' }], 1.7);
  hang([...to('u', 'A', 'B'), ...to('u', 'C', 'D')], -8.5, y + 2.45, 8, 0, C2, [...to('u', 'A', 'B'), { d: 'u', lift: true, t: 'Lift' }, { d: 'r', t: 'Way out' }], 1.9);
  hang(to('u', 'C', 'D'), -8.5, hy, -8, 0, C2, [{ d: 'r', t: 'Way out' }, { d: 'u', lift: true, t: 'Lift' }], 1.9);
  hang(to('u', 'A', 'B'), -8.5, hy, -30, 0, C2, to('u', 'C', 'D'), 1.9);
  hang([{ d: 'u', lift: true, t: 'Lift to platforms' }], -8.5, hy, 42, PI, C2, to('u', 'A', 'B'), 1.9);
  g.paths.push({ pts: [[-9, y, -40], [-9, y, 45]], width: 2, both: true }, { pts: [[-17.5, y, -30], [-17.5, y, -20], [-21.5, y, -12], [-21.5, y, 14], [-17.5, y, 24]], width: 1.5, both: true }, { pts: [[7.2, y, -35], [7.2, y, 30]], width: 0.6, both: true });
  g.areas.push({ r: [-12, 38, -6, 50], y }, { r: [-24, -10, -21, 12], y });
  for (const z of [-7, 5]) g.spots.push({ p: [-VX - 1.0, y, z], h: FW, pose: 'look' });
  yield;
}

/** Landing at the foot of each entrance flight. */
export const landing = (i: number): Rect => pavR(PAVS[i], -PAV.shaft, PAV.top + RUN_IN, PAV.shaft, LAND);

export function* mall(K: Kit, hang: Hanger, g: Group): Generator<void> {
  const A = K.atlas, y = B1, W = K.walk, wall = { f: F.mallWall, dado: 0.12, low: F.dark };
  const room = (r: Rect, open: Parameters<Kit['walls']>[3], holes: Rect[] = []) => {
    K.slab(F.mallFloor, ...r, y, holes); K.slab(F.mallCeil, ...r, C1, [], true); W.flat(...r, y, C1, 'tile', holes); K.walls(r, y, C1, open, wall);
  };
  const [bN, bS] = banks, hN = span(bN, 1.5, bN.run), hS = span(bS, 1.5, bS.run);
  const nH: Rect = [WEST, SN, SW, MN + 0], sH: Rect = [WEST, MS, SW, MS + RUN_M + 10];
  const lA = landing(0), lB = landing(1);
  const op = (z: number, w = 6.4): [number, number, number] => [z - w / 2, z + w / 2, 2.6];
  room([SW, SN, SE, SS], { w: [[nH[1], nH[3]], [sH[1], sH[3]], ...WEST_Z.map((z) => op(z)), op(-2, 5)], e: [[lA[1], lA[3]], [lB[1], lB[3]], ...EAST_Z.map((z) => op(z)), op(3, 5)], n: [[-16.5, -12, 2.6]], s: [[-16.5, -12, 2.6]] });
  room(nH, { e: [[nH[1], nH[3]]] }, [hN]); room(sH, { e: [[sH[1], sH[3]]] }, [hS]);
  for (const l of [lA, lB]) room([SE, l[1], l[0], l[3]], { w: [[l[1], l[3]]], e: [[l[1], l[3]]] });
  for (const [b, h] of [[bN, hN], [bS, hS]] as [Flight, Rect][]) {
    K.lining(h, C2, y);
    rim(K, h, y, [[b.dir > 0 ? 's' : 'n', h[0], h[2]], ['w', h[1], h[3]]], { h: 0.7 });
    K.walk.solid(WEST, y, h[1], h[0], y + 2, h[3]);
    K.light(MX, y + 1.5, (h[1] + h[3]) / 2, 2, 7, 0.3);
  }
  for (let i = 0; i < SHOPS.length; i++) { const S = SHOPS[i]; shop(K, S, S.side < 0 ? SW : SE, y, S.z, S.side < 0 ? FE : FW, 6.4, g); if (i === 2 || i === 7) yield; }
  for (const [sd, z, c] of GLOWS) glowPanel(K, sd < 0 ? SW : SE, y, z, sd < 0 ? FE : FW, c);
  machines(K, WEST, y, -40, FE, 3, 'atm'); poster(K, WEST, y, -36, FE, 2);
  yield;
  const link = (x: number, z: number, rot: number, w: number, rows: Ln[]) => linkway(K, x, y, z, rot, w, 2.6, way(A, rows), 1 / signH(rows.length, 1));
  link(SW, -2, FE, 5, [ex('u', 'L', 'One Raffles Place')]); link(SE, 3, FW, 5, [ex('u', 'M', 'CIMB Plaza')]);
  link(-14.25, SN, 0, 4.5, [ex('u', 'GH', 'Battery Road')]); link(-14.25, SS, PI, 4.5, [ex('u', 'CDEFIJK')]);

  // Recessed linear lamps and slot diffusers in the metal ceiling.
  const strip = (f: Surf, x: number, z: number, wd: number, ln: number, alongX = false) => {
    const yy = C1 - 0.012, a = wd / 2, b = ln / 2;
    if (alongX) K.o.quad(f, [x - b, yy, z + a], [x - b, yy, z - a], [x + b, yy, z - a], [x + b, yy, z + a], [0, 0, 1, ln], 0);
    else K.o.quad(f, [x - a, yy, z - b], [x + a, yy, z - b], [x + a, yy, z + b], [x - a, yy, z + b], [0, 0, 1, ln], 0);
  };
  for (let z = SN + 2.4, k = 0; z < SS - 1; z += 3.6, k++) {
    const sg = k % 2 ? 1 : -1, x = -14.25 + sg * 1.5;
    if (k % 3 === 2) strip(F.lamp, x, z, 0.14, 2.0, true); else strip(F.lamp, x, z, 0.3, 1.8);
    K.light(x, C1 - 0.4, z, 2.0, 6.5, 0.8);
    strip(F.slot, -14.25 - sg * 2.4, z, 0.3, 1.2);
    if (k % 2) { K.o.disc(F.white, -14.25 - sg * 1.2, C1 - 0.01, z + 0.6, 0.2, 14, true); K.o.disc(F.dark, -14.25 - sg * 1.2, C1 - 0.014, z + 0.6, 0.13, 14, true, 0.1); }
  }
  K.fine((m) => { for (const x of [SW + 0.4, SE - 0.4]) m.box({ c: 0x7c7e80, r: 0.5 }, x - 0.4, C1 - 0.06, SN, x + 0.4, C1, SS, 'Y'); }, 4);
  for (const h of [nH, sH]) for (let z = h[1] + 3; z < h[3]; z += 4.8) { strip(F.lamp, -21.5, z, 0.3, 2.4, true); strip(F.slot, -21.5, z + 2.2, 0.22, 1.2, true); K.light(-21.5, C1 - 0.4, z, 2.0, 7, 0.8); }
  [lA, lB].forEach((l, k) => {
    // dark granite portal framing the way to each exit
    // The deep jamb on the approach side carries the exit totem and map.
    const zc = (l[1] + l[3]) / 2, frame: Surf = { c: 0x8e8676, p: Q.clad, r: 0.3 }, inner: Surf = { c: 0x0c0c0e, p: Q.polish, r: 0.2 };
    const near = k ? l[3] : l[1], far = k ? l[1] : l[3], sg = k ? -1 : 1, J = 1.3, D0 = SE - 0.1, D1 = SE + 0.5;
    K.fine((m) => {
      bevelBox(m, frame, D0, y, near - sg * 1.6, D1, C1, near + sg * J, 0.02, 'yY');
      bevelBox(m, frame, D0, y, far + sg * 1.2, D1, C1, far - sg * 0.6, 0.02, 'yY');
      m.box(frame, D0 + 0.005, y + 2.75, near + sg * J, D1 - 0.005, C1, far - sg * 0.6, 'YzZ');
      for (const z of [l[1], l[3]]) m.box(inner, D1, y, z, l[0], C1, z + (z === l[1] ? 0.04 : -0.04), 'yY');
      // polished black reveals inside the opening
      m.box(inner, D0 + 0.02, y, near + sg * J, D1, y + 2.75, near + sg * (J + 0.03), 'yY');
      m.box(inner, D0 + 0.02, y, far - sg * 0.6, D1, y + 2.75, far - sg * 0.63, 'yY');
      m.box(inner, D0 + 0.02, y + 2.72, near + sg * J, D1, y + 2.75, far - sg * 0.6, 'YzZ');
    }, 1.2);
    W.solid(D0, y, near - sg * 1.6, D1, C1, near + sg * J); W.solid(D0, y, far + sg * 1.2, D1, C1, far - sg * 0.6);
    K.bakes.block(D0 + 0.05, y, Math.min(near, near + sg * J) + 0.05, D1 - 0.05, C1, Math.max(near, near + sg * J) - 0.05);
    const mz = near + sg * (J - 0.55);
    K.mount(artUV('totem' + PAVS[k].id), D0, y + 2.05, mz, 0.6, 1.2, FW, print(0.45), 0.015, F.black);
    K.mount(artUV('tmap'), D0, y + 0.98, mz, 0.76, 0.88, FW, print(0.35), 0.015, F.black);
    K.mount(way(A, [ex('u', PAVS[k].id, k ? 'Raffles Place' : 'Malacca Street')]), D0, y + 3.0, zc + sg * 0.45, 2.8, signH(1, 2.8), FW, lit(0.7), 0.02, F.black);
    for (const d of [-1.5, 0, 1.5]) K.o.disc({ c: 0xffd8a0, p: P.glow, e: 2.6 }, -8.8, C1 - 0.01, zc + d, 0.12, 10, true);
    K.light(-8.6, C1 - 0.4, zc, 3.8, 7, 0.5, [1, 0.72, 0.45]); K.light(SE - 2.5, y + 2.4, zc, 1.2, 7, 0.3);
  });

  // furnishing in the leftover wall bays
  machines(K, SE, y, 44, FW, 3, 'atm'); poster(K, SE, y, 49.5, FW, 1); poster(K, SE, y, 51.5, FW, 3);
  staffDoor(K, SW, y, 52, FE, false); K.mount(card(A, 'toilet'), SW, y + 2.6, 52, 0.9, 0.45, FE, lit());
  K.mount(artUV('map'), SW, y + 1.6, 59.6, 1.3, 1.4, FE, print(0.3)); for (let i = 0; i < 3; i++) K.mount(artUV('dir' + i), SW, y + 1.6, 58.5 - i * 0.8, 0.72, 1.4, FE, print(0.3));
  K.mount(artUV('map'), SE, y + 1.6, -40, 1.3, 1.4, FW, print(0.3));
  K.mount(artUV('dir0'), SE, y + 1.6, -25.9, 0.66, 1.3, FW, print(0.3)); K.mount(artUV('dir1'), SE, y + 1.6, -25.15, 0.66, 1.3, FW, print(0.3)); poster(K, SE, y, -37.6, FW, 2); poster(K, SE, y, -43, FW, 5);
  poster(K, SE, y, 65.5, FW, 0);
  poster(K, SW, y, 63, FE, 1); machines(K, WEST, y, 40, FE, 2, 'atm');

  const hy = y + 2.45, cx = (SW + SE) / 2;
  K.board(card(A, 'xchange'), cx, y + 2.85, 25.5, 3.2, 0.5, 0, C1, card(A, 'xchange'));
  hang([ex('u', 'BGH'), ex('u', 'LM')], cx, hy, 18, 0, C1, [ex('u', 'ACDE'), trains('ur')], 2.2);
  hang([ex('l', 'L'), ex('r', 'M')], cx, hy, 7, 0, C1, [ex('u', 'ACDE'), trains('u')], 2.2);
  hang([ex('u', 'BGH'), trains('ul')], cx, hy, -14, 0, C1, [ex('u', 'ACDE'), ex('l', 'M')], 2.2);
  hang([ex('r', 'B', 'Raffles Place'), ex('u', 'GH')], cx, hy, lB[3] + 1.5, 0, C1, [ex('u', 'ACDE'), trains('u')], 2.2);
  hang([ex('l', 'A', 'Malacca St'), ex('u', 'CDEF')], cx, hy, lA[1] - 1.5, PI, C1, [ex('u', 'BGH'), trains('u')], 2.2);
  hang([trains('u')], MX + 1, hy, bN.zHi - 3, PI, C1, [ex('l', 'BGH')], 2.2);
  hang([trains('u')], MX + 1, hy, bS.zHi + 3, 0, C1, [ex('r', 'ACDE')], 2.2);
  g.paths.push({ pts: [[-15, y, -42], [-15, y, 64]], width: 1.2, both: true }, { pts: [[-13, y, 64], [-13, y, -42]], width: 1.2, both: true });
  g.areas.push({ r: [-17, 46, -12, 54], y });
  yield;
}

export function shafts(K: Kit, hang: Hanger, zone: number, grp: (id: string, level: string, share: number, style?: string) => Group): StationDef['mouths'] {
  const W = K.walk, A = K.atlas, out: StationDef['mouths'] = [];
  for (const [x0, z0, x1, z1, h] of MASSES) if (h > 2 || h < 1) W.solid(x0, -0.5, z0, x1, h + 0.5, z1);
  const wall: Surf = { ...F.enamel, c: 0x8a847a };
  PAVS.forEach((p, i) => {
    const ch = 'shaft' + p.id; K.chunk(ch); K.zone = zone;
    const g = grp(ch, ch, 0.02, 'office'), Z = (v: number) => pavZ(p, v), x0 = p.x - PAV.shaft, x1 = p.x + PAV.shaft;
    const f = K.flight(p.x, Z(PAV.top + RUN_IN), B1, PLINTH, p.dir > 0 ? -1 : 1, p.dir > 0 ? ['u', ['s', 3.0], 'd'] : ['d', ['s', 3.0], 'u'], { g, buried: true });
    const Y = (v: number) => PLINTH - Math.max(0, Math.min(PLINTH - B1, (v - PAV.top) * SLOPE));
    const bot = PAV.top + RUN_IN, knee = PAV.lip + (-0.1 - C1) / SLOPE, back = p.dir > 0 ? PI : 0;
    const side = (a: number, b: number, ta: number, tb: number, lo = -0.3) => { K.vquad(wall, x0, Z(a), Y(a) + lo, ta, Z(b), Y(b) + lo, tb, 1); K.vquad(wall, x1, Z(a), Y(a) + lo, ta, Z(b), Y(b) + lo, tb, -1); };
    side(PAV.mouth, PAV.top, PLINTH, PLINTH); side(PAV.top, PAV.lip, PLINTH, PLINTH);
    side(PAV.lip, knee, -0.1, C1); side(knee, bot, C1, C1);
    K.o.panel(wall, p.x, (PLINTH - 0.1) / 2, Z(PAV.lip), x1 - x0, PLINTH + 0.1, back);
    K.slope(F.ceil, x0, x1, Z(PAV.lip), -0.1, Z(knee), C1, true);
    const r1 = norm(x0, Z(knee), x1, Z(LAND)); K.o.floor(F.ceil, ...r1, C1, true);
    for (const s of [-1.6, 1.6]) K.slope(F.warm, p.x + s - 0.06, p.x + s + 0.06, Z(PAV.lip + 0.6), -0.48, Z(knee - 0.4), C1 + 0.22, true);
    K.o.panel(F.dark, p.x, PLINTH / 2 - 0.3, Z(PAV.mouth), x1 - x0, PLINTH + 0.6, p.dir > 0 ? 0 : PI);
    K.o.floor({ c: 0x343436, p: Q.pave, r: 0.5 }, ...norm(x0, Z(PAV.mouth), x1, Z(PAV.top)), PLINTH);
    K.slope(F.dark, x0, x1, Z(PAV.top), -0.4, Z(bot), B1 - 0.4);
    // flanks
    for (const [a, b] of [[x0, f.r[0]], [f.r[2], x1]]) {
      K.slope(F.red, a, b, Z(PAV.top), PLINTH + 0.3, Z(bot), B1 + 0.3);
      const inner = a === x0 ? b - 0.01 : a + 0.01; K.vquad(F.red, inner, Z(PAV.top), B1, PLINTH + 0.3, Z(bot), B1, B1 + 0.3, a === x0 ? 1 : -1);
      K.o.box(F.red, a, -0.6, Z(PAV.mouth), b, PLINTH + 0.3, Z(PAV.top), 'y' + (a === x0 ? 'x' : 'X'));
      K.o.panel(F.red, (a + b) / 2, B1 + 0.15, Z(bot), b - a, 0.3, p.dir > 0 ? 0 : PI);
      W.solid(a, -1, Z(PAV.mouth), b, 3, Z(bot));
    }
    for (let v = PAV.top + 4; v < bot; v += 3.5) K.light(p.x, Y(v) + 2.5, Z(v), 2.2, 7, 0.4);
    K.light(p.x, 1.6, Z(PAV.top - 1.5), 0.5, 5, 0);
    const L = landing(i);
    K.o.floor(F.mallFloor, ...L, B1);
    K.walls(L, B1, C1, { [p.dir > 0 ? 'n' : 's']: [[x0, x1]], w: [[L[1], L[3]]] }, { f: { ...F.enamel, c: 0xc8b498 }, dado: 0.12, low: F.dark });
    W.flat(...L, B1, C1, 'tile');
    W.solid(x0 - 0.4, B1, Z(bot), x0, B1 + 3, Z(PAV.top)); W.solid(x1, B1, Z(bot), x1 + 0.4, B1 + 3, Z(PAV.top));
    K.tint = [1, 0.76, 0.5]; K.cluster(p.x, C1, Z(bot + 4), 2.8, 7, 0.7);
    wallWay(K, [trains(p.dir > 0 ? 'r' : 'l')], p.x, B1 + 2.2, Z(LAND), back, 2.6);
    K.mount(card(A, 'blast'), x1, B1 + 2.3, Z(bot + 3.5), 0.8, 0.2, FW, paper);
    // civil defence blast door parked beside the opening
    K.fine((m) => { m.box({ c: 0x6a6e70, r: 0.5, m: 0.5 }, x1 - 0.35, B1, Z(bot + 1.5), x1, B1 + 2.1, Z(bot + 5.5), 'yX'); for (let k = 0; k < 4; k++) m.box(F.dark, x1 - 0.4, B1 + 0.3 + k * 0.5, Z(bot + 1.6), x1 - 0.35, B1 + 0.4 + k * 0.5, Z(bot + 5.4)); });
    W.solid(x1 - 0.4, B1, Z(bot + 1.5), x1, B1 + 2.5, Z(bot + 5.5));
    hang([ex('u', p.id, p.id === 'A' ? 'Malacca Street' : 'Raffles Place')], p.x, B1 + 2.5, Z(bot + 2.2), p.dir > 0 ? 0 : PI, C1, [trains('u')], 2.2);
    const lobby = pavR(p, -PAV.hw - 2, -5, PAV.hw + 2, LAND + 1);
    out.push({ chunk: ch, r: pavR(p, -PAV.shaft, PAV.mouth, PAV.shaft, PAV.lip), lobby });
    const hole = pavR(p, -PAV.shaft, PAV.top - 1, PAV.shaft, bot);
    W.flat(...pavR(p, -PAV.hw - 3, -6, PAV.hw + 3, LAND + 2), 0, 8, 'concrete', [hole]);
    // steps up into the porch
    W.flat(...pavR(p, -PAV.hw, 1.0, PAV.hw, PAV.len), PLINTH, PAV.eave, 'tile', [hole]);
    W.flat(...pavR(p, -PAV.hw + 0.9, 0, PAV.hw - 0.9, 1.0), PLINTH / 3 * 1, PAV.eave);
    W.flat(...pavR(p, -PAV.hw + 0.9, 0.35, PAV.hw - 0.9, 1.0), PLINTH / 3 * 2, PAV.eave);
    W.flat(...pavR(p, -PAV.hw + 0.9, 0.7, PAV.hw - 0.9, 1.0), PLINTH, PAV.eave);
    for (const s of [-1, 1]) { W.flat(...pavR(p, s * PAV.hw, 0.9, s * (PAV.hw - 0.35), PAV.porch), PLINTH * 2 / 3, PAV.eave); }
  });
  return out;
}
