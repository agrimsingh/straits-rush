/** North East Line: deep B5 hall, the B3 transfer hall under the atrium, the B2 concourse and the travellator link. */
import type { Atlas } from '../../kit/atlas';
import { M, lit, type Build } from '../../kit/build';
import { adRow, bin, floorMark, boardOnWall, doors, terminals, totem, vending } from '../../kit/furnish';
import { P, type Surf, type V3 } from '../../kit/mesh';
import { board } from '../../kit/signs';
import type { Network } from '../../network';
import type { Rect } from '../../walk';
import type { StationDef } from '../types';
import { Rng } from '../../../../core/rng';
import { B2, B3, B5, ID, JOIN_NEL, LINK_H, NEL, SLOPE, TX_NEL, frameOf, nslToNel } from './site';
import { COOL, DP, FE, FW, LEVELS, NEUTRAL, PI, S, WARM, allBounds, art, artPart, bigAd, booth, closedLink, drum, wallKit, tray, eye, eyeIn, face, fine, infoStand, underclad, wrapAd, flight, glassLift, group, hall, inR, inlay, louvres, mural, newBuild, pier, plaque, queue, seeFrom, shop, shopGap, to, travellator, view, waffle, waffleLights, way, zone, type ArtKey, type Shop } from './common';

const E = TX_NEL - 1.82, HALF = 72, D = 80, TALL = 8.4, H3 = 4.4, H2 = 3.8, ROOF = -2.6;
const AMB: V3 = [0.29, 0.275, 0.26];
/** Atrium void over the transfer hall. */
const AX0 = 18, AX1 = 42, AZ0 = 10, AZ1 = 38;
export const NEL_L = { down1: 48, down2: -40, lift: -4, up: { x: 30, z: AZ1 - 10, gap: 4.2 }, con: { x: 9, z: 0 }, gate: 30, link: 66 };

const SHOPS: Shop[] = [
  { name: '7-Eleven', bg: '#f4f4f0', fg: '#0b7a4b', kind: 'store' },
  { name: 'LiHO Tea', bg: '#e8c020', fg: '#222', kind: 'cafe' },
  { name: 'Cheers', bg: '#c8202a', fg: '#fff', kind: 'store' },
];

export function* buildNel(A: Atlas, net: Network, ground: number, door: (i: number) => number): Generator<void, StationDef> {
  const f = frameOf(NEL, ground), B = newBuild(f, A, AMB), W = B.walk, K = B.bakes, rng = new Rng('dg-nel');
  const gP = group(B, 'platform', 'plat', 0.14), gT = group(B, 'transfer', 'hall', 0.12), gC = group(B, 'concourse', 'con', 0.08, 'mixed'), gE = group(B, 'esc', 'esc', 0.06), gL = group(B, 'link', 'link', 0.05);
  const zP = zone(B, [-12, -D - 1, 12, D + 1], B5 - 1.6, B3 - 0.2, AMB);
  const zT = zone(B, [-30, -30, 90, 80], B3 - 0.2, -1, AMB);

  // ---------- long escalators ----------
  B.chunk('core'); B.zone = zP;
  const d1 = flight(B, 0, NEL_L.down1, B5, B3, -1, ['d', 'u'], B5 + TALL, gE, 12);
  const d2 = flight(B, 0, NEL_L.down2, B5, B3, 1, ['u', 'd'], B5 + TALL, gE, 12);
  for (const d of [d1, d2]) truss(B, d.lo, d.dir);
  glassLift(B, 0, NEL_L.lift, [{ id: 'lift5', y: B5, name: 'Platforms' }, { id: 'lift3', y: B3, name: 'Transfer hall' }, { id: 'lift2', y: B2, name: 'Concourse' }], B2 + H2, 1);
  yield;

  // ---------- B5 hall ----------
  B.chunk('plat');
  const holes = [d1.h, d2.h], ceil = B5 + TALL;
  B.slab(S.nelPlat, -E, -D, E, D, B5); W.flat(-E, -D, E, D, B5, ceil);
  B.slab({ c: 0x8e9194, p: DP.perf, r: 0.4, m: 0.5 }, -E, -D, E, D, ceil, holes, true);
  for (const s of [-1, 1]) {
    B.vquad(S.white, s * E, -HALF, B5 + 3.5, ceil, HALF, B5 + 3.5, ceil, -s);
    fine(B, (o) => {
      // cornice over the screen doors and a suspended light raft
      o.box(S.silver, s * (E - 1.5), B5 + 3.6, -HALF, s * E, B5 + 3.9, HALF);
      o.box(S.silver, s * 3.6, ceil - 1.3, -D, s * 4.6, ceil - 1.1, D);
      o.floor(S.lampCool, Math.min(s * 3.9, s * 4.3), -D + 1, Math.max(s * 3.9, s * 4.3), D - 1, ceil - 1.31, true);
      for (let z = -HALF; z <= HALF; z += 11.4) {
        o.box(S.silver, s * (E - 0.5), B5 + 3.9, z - 0.7, s * E, ceil, z + 0.7, 'yY');
        o.cyl(M.darkMetal, s * 4.1, ceil - 1.1, z, 0.02, 1.1, 4);
      }
    });
    K.light(zP, [s * 4.1, B5 + 5, -D], [s * 4.1, B5 + 5, D], 4.2, NEUTRAL, 12, 0.5);
    tray(B, s * 2.8, ceil - 0.9, s > 0 ? -D : -18, s > 0 ? -32 : 26, ceil);
    K.light(zP, [s * (E - 1.6), B5 + 4.2, -HALF], [s * (E - 1.6), B5 + 4.2, HALF], 1.6, NEUTRAL, 7, 0);
    let i = s > 0 ? 0 : 2;
    for (let z = -HALF + 5.7; z < HALF; z += 11.4) bigAd(B, s * E, B5 + 4.5, z, s > 0 ? FW : FE, 6.4, 3.2, i++);
  }
  fine(B, (o) => { for (let z = -D + 5; z < D; z += 11.4) if (!holes.some((h) => inR(h, 0, z, 0.5))) o.box(S.silver, -E, ceil - 0.6, z - 0.3, E, ceil, z + 0.3, 'Y'); }, 4);
  yield;
  face(B, net, 'NEL_MAIN:1', 'A', 1, 1, TX_NEL, B5, 'B5', door);
  yield;
  face(B, net, 'NEL_MAIN:0', 'B', -1, -1, TX_NEL, B5, 'B5', door);
  yield;
  for (const s of [-1, 1]) {
    const [z0, z1] = s > 0 ? [HALF, D] : [-D, -HALF];
    B.room(-E, z0, E, z1, B5, ceil, s > 0 ? { n: [[-E, E]] } : { s: [[-E, E]] }, S.white);
    doors(B, -3.5, B5, s * D, s > 0 ? PI : 0); doors(B, 3.5, B5, s * D, s > 0 ? PI : 0); louvres(B, 0, B5 + 3.5, s * D, s > 0 ? PI : 0, 8, 3.5);
  }
  for (const z of [-62, -50, 8, 16, 64]) { B.bench(-0.35, B5, z, FW, gP); B.bench(0.35, B5, z, FE, gP); }
  infoStand(B, 0, B5, 3, 0); infoStand(B, 0, B5, 58, 0); infoStand(B, 0, B5, -56, PI);
  for (const z of [-68, 22, 69]) bin(B, 0, B5, z);
  for (const s of [-1, 1]) { wallKit(B, -1, B5, s * D, s > 0 ? PI : 0, 0); wallKit(B, 1, B5, s * D, s > 0 ? PI : 0, 2); wallKit(B, -E, B5, s * 76, FE, 1); }
  const plats = (z: number) => [to.hf([20, z]), to.pc([-20, z])];
  for (const d of [d1, d2]) {
    const z = d.lo - d.dir * 3.2, ahead: [number, number] = [0, d.top];
    way(B, 0, B5 + 2.7, z, d.dir > 0 ? PI : 0, ceil, [to.out(ahead, ''), to.nsl(ahead), to.ccl(ahead)], [...plats(z), to.out([0, -d.top], '')], 2.5);
  }
  queue(B, gP, rng, 0.6);
  for (const x of [-3.6, 3.6]) gP.paths.push({ pts: [[x, B5, -60], [x, B5, 60]], width: 1.2, both: true });
  gP.areas.push({ r: [-2.5, 11, 2.5, 13.5], y: B5 });
  B.chunk('track'); B.track(-TX_NEL, -1, B5, 330, D, HALF); B.track(TX_NEL, 1, B5, 330, D, HALF);
  yield;

  // ---------- B3 transfer hall ----------
  B.chunk('hall'); B.zone = zT;
  const T: Rect = [-10, -24, 46, 44], C3 = B3 + H3, voidR: Rect = [AX0, AZ0, AX1, AZ1];
  const up = flight(B, NEL_L.con.x, NEL_L.con.z, B3, B2, 1, ['u', 'd'], C3, gE);
  underclad(B, up.r, B3, 1, H3);
  const U = NEL_L.up, bW = B.bank(U.x - U.gap, U.z, B3, B2, 1, ['d', 'd'], gE), bE = B.bank(U.x + U.gap, U.z, B3, B2, 1, ['u', 'u'], gE);
  underclad(B, bW, B3, 1, H3); underclad(B, bE, B3, 1, H3);
  hall(B, T, B3, H3, {}, { floor: S.granite, wall: S.white, ceil: { c: 0x8a8884, r: 0.8 }, holes, ceilHoles: [up.h, voidR], strips: 'none', lift: 0.45 });
  waffle(B, T, C3 + 0.45, 1.5, 0.45, [up.h, voidR]);
  waffleLights(B, T, C3 + 0.45, 1.5, 4, 3.2, [up.h, voidR]);
  // fascia closing the waffle around its openings
  for (const h of [up.h, voidR]) { const e = 0.15; B.o.box(S.waffle, h[0] - e, C3 - 0.05, h[1] - e, h[2] + e, C3 + 0.45, h[1], 'Y'); B.o.box(S.waffle, h[0] - e, C3 - 0.05, h[3], h[2] + e, C3 + 0.45, h[3] + e, 'Y'); B.o.box(S.waffle, h[0] - e, C3 - 0.05, h[1], h[0], C3 + 0.45, h[3], 'Y'); B.o.box(S.waffle, h[2], C3 - 0.05, h[1], h[2] + e, C3 + 0.45, h[3], 'Y'); }
  yield;

  // atrium
  const silver: Surf = { c: 0xc8c8c6, p: DP.clad, r: 0.45, m: 0.4 };
  B.o.wall(silver, AX0, AZ1, AX0, AZ0, C3, ROOF); B.o.wall(silver, AX1, AZ0, AX1, AZ1, C3, ROOF);
  B.o.wall(silver, AX0, AZ0, AX1, AZ0, C3, ROOF); B.o.wall(silver, AX1, AZ1, AX0, AZ1, C3, B2);
  // deep downstand beams with a lit reveal where the atrium opens
  fine(B, (o) => {
    const y0 = C3 - 0.5, y1 = C3 + 1.0;
    o.box(silver, AX0 - 0.4, y0, AZ0 - 0.4, AX0 + 0.8, y1, AZ1); o.box(silver, AX1 - 0.8, y0, AZ0 - 0.4, AX1 + 0.4, y1, AZ1);
    o.box(silver, AX0 + 0.8, y0, AZ0 - 0.4, AX1 - 0.8, y1, AZ0 + 0.8, 'xX'); o.box(silver, AX0 + 0.8, y0, AZ1 - 0.6, AX1 - 0.8, B2 - 0.01, AZ1 + 0.4, 'xX');
    o.floor(S.lampCool, AX0 + 0.8, AZ0 + 0.8, AX0 + 0.95, AZ1 - 0.6, y1 + 0.01); o.floor(S.lampCool, AX1 - 0.95, AZ0 + 0.8, AX1 - 0.8, AZ1 - 0.6, y1 + 0.01); o.floor(S.lampCool, AX0 + 0.95, AZ0 + 0.8, AX1 - 0.95, AZ0 + 0.95, y1 + 0.01);
    // raking ribs on the side walls
    for (let z = AZ0 + 3; z < AZ1 - 1; z += 6) for (const [x, s] of [[AX0, 1], [AX1, -1]]) o.box(silver, x, y1, z - 0.4, x + s * 0.5, ROOF, z + 0.4, 'yY');
  }, 3);
  B.o.floor(S.perf, AX0, AZ0, AX1, AZ1, ROOF, true);
  fine(B, (o) => {
    // daylight well
    o.floor({ c: 0xe4eeff, p: P.glow, e: 2.2 }, AX0 + 6, AZ0 + 6, AX1 - 6, AZ1 - 6, ROOF - 0.02, true);
    for (let x = AX0 + 6; x <= AX1 - 5.9; x += 2) o.box(S.silver, x - 0.08, ROOF - 0.6, AZ0 + 6, x + 0.08, ROOF, AZ1 - 6, 'Y');
    for (let z = AZ0 + 6; z <= AZ1 - 5.9; z += 2) o.box(S.silver, AX0 + 6, ROOF - 0.6, z - 0.08, AX1 - 6, ROOF, z + 0.08, 'Y');
    for (let z = AZ0 + 3; z < AZ1 - 1; z += 6) o.box(silver, AX0, ROOF - 2.2, z - 0.4, AX1, ROOF - 1.0, z + 0.4);
  }, 4);
  for (const x of [24, 36]) for (const z of [17, 31]) K.light(zT, [x, B2 + 1, z], null, 10, COOL, 20, 0.5);
  K.light(zT, [AX0 + 2, B3 + 5, AZ0 + 2], [AX1 - 2, B3 + 5, AZ0 + 2], 3, NEUTRAL, 12, 0);
  bigAd(B, 30, B3 + 6.5, AZ0, 0, 10, 5, 1);
  B.rail(AX0, AZ1, bW[0], AZ1, B2); B.rail(bW[2], AZ1, bE[0], AZ1, B2); B.rail(bE[2], AZ1, AX1, AZ1, B2);
  // ceramic pillars and floor mosaic
  const pillars: ArtKey[] = ['pillar0', 'pillar1', 'pillar2', 'pillar3'];
  [[21.8, 27], [30, 27], [38.2, 27], [30, 34]].forEach(([x, z], i) => {
    drum(B, x, B3, z, 0.85, 5.3, { ...S.mosaic, r: 0.3 }, art(pillars[i]));
    drum(B, x, B3 + 5.15, z, 0.85, 5.45, { ...S.mosaic, r: 0.3 }, art(pillars[i]));
    B.o.cyl(S.white, x, B3 + 10.6, z, 0.85, ROOF - B3 - 10.6, 24);
    B.o.disc({ c: 0x2a2a2c, r: 0.3 }, x, B3 + 0.012, z, 1.25, 24);
    K.light(zT, [x, B3 + 3, z - 2.5], null, 3, WARM, 7, 0.2);
  });
  inlay(B, 'floorMosaic', 30, B3, 20.5, 20, 10);
  yield;

  // Interchange mural on the west wall
  for (let i = 0; i < 3; i++) mural(B, artPart('mural', i / 3, (i + 1) / 3), -10, B3 + 0.4, 30 - i * 6.4, 6.4, 3.6, FE);
  plaque(B, 'Interchange', 'Milenko & Delia Prvacki', -10, B3, 35, FE);
  K.light(zT, [-8, B3 + 3.6, 14], [-8, B3 + 3.6, 33], 1.8, WARM, 7, 0.1);
  [[-5, -8], [-5, 6], [-5, 40], [11, 30], [11, 40], [20, -10], [32, -10], [20, 2], [32, 2], [42, -10], [42, 2]].forEach(([x, z], i) => { drum(B, x, B3, z, 0.7, H3 + 0.45, S.white); if (i % 2) wrapAd(B, x, B3 + 0.6, z, 0.7, i >> 1); });
  louvres(B, 46, B3 + 0.3, 0, FW, 10, 3.4); louvres(B, 20, B3 + 0.3, 44, PI, 8, 3.4); louvres(B, -10, B3 + 0.3, -12, FE, 8, 3.4);
  doors(B, 46, B3, 24, FW); doors(B, 6, B3, -24, 0); adRow(B, 30, B3, -24, 0, 5); adRow(B, 6, B3, 44, PI, 4, 2); adRow(B, 46, B3, 16, FW, 3, 1); adRow(B, 46, B3, 32, FW, 3, 3); bigAd(B, 17, B3 + 0.8, -24, 0, 5, 2.5, 2); doors(B, 41, B3, -24, 0, false); B.hoseReel(46, B3, 7, FW);
  boardOnWall(B, 'map', -10, B3, 39, FE, 1.6); for (const z of [-1, 3]) B.bench(-9.2, B3, z + 9, FE, gT); bin(B, 12.3, B3, 30); bin(B, 21.3, B3, 2);
  wallKit(B, 46, B3, 40, FW, 0); wallKit(B, 46, B3, -18, FW, 2); wallKit(B, -6, B3, -24, 0, 0); wallKit(B, 12, B3, -24, 0, 2); wallKit(B, 12, B3, 44, PI, 0); wallKit(B, -10, B3, -20, FE, 1); wallKit(B, 30, B3, 44, PI, 2); wallKit(B, 40, B3, 44, PI, 0);
  infoStand(B, 26, B3, 6, 0); infoStand(B, 6, B3, 36, FE); totem(B, 14, B3, -14, 0); floorMark(B, 9, B3, -3.2);
  const conAt: [number, number] = [9, 40], dn1: [number, number] = [0, 24], dn2: [number, number] = [0, -18];
  for (const x of [U.x - U.gap, U.x + U.gap]) way(B, x, B3 + 2.8, 24, PI, ROOF, [to.nsl([x, 60]), to.ccl([x, 60]), to.out([x, 60], 'AB')], [to.nel([0, 24]), to.out([9, 10], 'CDEF'), to.hf([0, 24])], 2.6);
  way(B, 9, B3 + 2.7, -3.4, PI, C3, [to.out(conAt, 'CDEF'), to.place(conAt, 'Plaza Singapura')], [to.nel(dn2), to.nsl([30, 26])]);
  way(B, 0, B3 + 2.7, d1.top - 3, PI, C3, [to.hf([0, 60]), to.pc([0, 60])], [to.nsl([30, 26]), to.out(conAt, 'CDEF')]);
  way(B, 0, B3 + 2.7, d2.top + 3, 0, C3, [to.hf([0, -60]), to.pc([0, -60])], [to.nsl([30, 26]), to.out([9, 0], 'CDEF')]);
  way(B, 16, B3 + 2.7, 16, FE, C3, [to.nel(dn1), to.out([9, -2], 'CDEF')], [to.nsl([30, 26]), to.ccl([30, 26])]);
  gT.paths.push({ pts: [[2, B3, 23], [16, B3, 20], [26, B3, 24]], width: 2.5, both: true }, { pts: [[3, B3, 23], [14, B3, 13], [34, B3, 14], [34, B3, 24]], width: 2.5, both: true }, { pts: [[2, B3, -15], [9, B3, -10], [9, B3, -3]], width: 2, both: true }, { pts: [[1, B3, 23], [6, B3, 8], [9, B3, -3]], width: 2, both: true });
  gT.areas.push({ r: [12, 4, 18, 10], y: B3 }, { r: [22, 14, 27, 20], y: B3 });
  for (let i = 0; i < 4; i++) gT.spots.push({ p: [-7.8, B3, 17 + i * 4], h: FE, pose: i % 2 ? 'photo' : 'look' });
  yield;

  // ---------- B2 gallery and link ----------
  B.chunk('link'); B.zone = zT;
  const LH = { floor: S.granite, wall: S.white, ceil: S.perf, spacing: 3.5, light: 1.4 };
  const G: Rect = [AX0, AZ1, 46, JOIN_NEL.z1];
  hall(B, G, B2, LINK_H, { n: [[AX0, AX1]], e: [[JOIN_NEL.z0, JOIN_NEL.z1]] }, LH);
  B.o.wall(silver, AX1, AZ1, AX0, AZ1, B2 + LINK_H, ROOF);
  hall(B, [46, JOIN_NEL.z0, JOIN_NEL.x, JOIN_NEL.z1], B2, LINK_H, { w: [[JOIN_NEL.z0, JOIN_NEL.z1]], e: [[JOIN_NEL.z0, JOIN_NEL.z1]] }, { ...LH, strips: 'x' });
  travellator(B, 'x', 69.2, 50, 82, B2, -1, gL); travellator(B, 'x', 70.95, 50, 82, B2, 1, gL);
  for (let x = 56; x < 84; x += 16) wallKit(B, x, B2, JOIN_NEL.z0, 0, x > 60 ? 0 : 1);
  for (let x = 52; x < 84; x += 8) { bigAd(B, x, B2 + 0.6, JOIN_NEL.z0, 0, 4.4, 2.2, (x - 52) / 8); }
  fine(B, (o) => { o.box({ c: 0x6a8cff, p: P.glow, e: 1.4 }, 47, B2 + 3.2, JOIN_NEL.z1 - 0.06, 85, B2 + 3.3, JOIN_NEL.z1); o.box({ c: 0x6a8cff, p: P.glow, e: 1.4 }, 47, B2 + 3.2, JOIN_NEL.z0, 85, B2 + 3.3, JOIN_NEL.z0 + 0.06); });
  mural(B, art('mural'), AX0, B2 + 0.4, 55, 16, 3.0, FE);
  infoStand(B, 38, B2, 56, FE); bin(B, 35.3, B2, 52); adRow(B, 46, B2, 43, FW, 3);
  K.light(zT, [AX0 + 2, B2 + 3, 47], [AX0 + 2, B2 + 3, 63], 1.6, WARM, 7, 0.1);
  drum(B, 34, B2, 52, 0.7, LINK_H); drum(B, 26, B2, 58, 0.7, LINK_H);
  adRow(B, 32, B2, JOIN_NEL.z1, PI, 5, 1); boardOnWall(B, 'map', 46, B2, 50, FW, 1.6);
  const nslAt: [number, number] = [120, 66];
  for (const x of [U.x - U.gap, U.x + U.gap]) way(B, x, B2 + 2.55, 41, 0, B2 + LINK_H, [to.hf([x, 0]), to.pc([x, 0]), to.out([x, 0], 'CDEF')], [to.nsl(nslAt), to.ccl(nslAt), to.out(nslAt, 'AB')]);
  way(B, 47, B2 + 2.55, 64, FE, B2 + LINK_H, [to.nel([30, 30]), to.out([30, 30], 'CDEF')], [to.nsl(nslAt, 'u'), to.ccl(nslAt, 'u')]);
  way(B, 66, B2 + 2.55, 64, FE, B2 + LINK_H, [to.nel([0, 64]), to.out([0, 64], 'CDEF')], [to.nsl(nslAt), to.out(nslAt, 'AB')]);
  gL.paths.push({ pts: [[26, B2, 41], [30, B2, 62], [40, B2, 64], [85, B2, 64]], width: 2.5, both: true });
  yield;

  // ---------- B2 concourse ----------
  B.chunk('concourse'); B.zone = zT;
  const X0 = -22, X1 = 16, Z0 = -10, Z1 = 60, GZ = NEL_L.gate, C2 = B2 + H2;
  const CH = { floor: S.granite, wall: S.white, ceil: S.perf, spacing: 4.5, light: 1.5 };
  hall(B, [X0, Z0, X1, GZ], B2, H2, { s: [[X0, X1]] }, { ...CH, ceil: { c: 0x8a8884, r: 0.8 }, holes: [up.h], strips: 'none', lift: 0.4 });
  waffle(B, [X0, Z0, X1, GZ], C2 + 0.4, 1.2, 0.4); waffleLights(B, [X0, Z0, X1, GZ], C2 + 0.4, 1.2, 4, 2.6);
  B.o.wall(S.white, X1, GZ, X0, GZ, C2, C2 + 0.4);
  hall(B, [X0, GZ, X1, Z1], B2, H2, { n: [[X0, X1]], w: [shopGap(38, 7), shopGap(46, 7), [51, 57]], s: [[-8, 0], shopGap(8, 7)] }, { ...CH, strips: 'x' });
  shop(B, SHOPS[0], X0, B2, 38, FE, 7, H2, 4, gC); shop(B, SHOPS[1], X0, B2, 46, FE, 7, H2, 4, gC); shop(B, SHOPS[2], 8, B2, Z1, PI, 7, H2, 4, gC);
  closedLink(B, X0, B2, 54, FE, 6, H2, [{ d: 'u', ex: 'D', t: 'Plaza Singapura' }]);
  closedLink(B, -4, B2, Z1, PI, 8, H2, [{ d: 'u', ex: 'CE', t: 'Orchard Road' }]);
  booth(B, -8, GZ - 2.6, -3, GZ + 2.6, B2, C2);
  const [a, b] = B.gateRow(5, B2, GZ, 10, -1), [c, d] = B.gateRow(-14, B2, GZ, 7, -1);
  B.rail(X0, GZ, c, GZ, B2, 'steel'); B.rail(d, GZ, -8, GZ, B2, 'steel'); B.rail(-3, GZ, a, GZ, B2, 'steel'); B.rail(b, GZ, X1, GZ, B2, 'steel');
  for (const x of [-14, 5]) way(B, x, B2 + 2.6, GZ, 0, C2, [to.nel([x, 0]), to.nsl([x, 0]), to.ccl([x, 0])], [to.out([x, 80], 'CDEF'), to.place([x, 80], 'Plaza Singapura'), to.place([x, 80], 'The Atrium@Orchard')], 2.5);
  way(B, 9, B2 + 2.6, 13, 0, C2, [to.hf([9, -20]), to.pc([9, -20]), to.nsl([9, -20])], [to.out([9, 80], 'CDEF'), to.place([9, 80], 'Plaza Singapura'), to.place([9, 80], 'Orchard Road')]);
  way(B, -4, B2 + 2.6, 50, PI, C2, [to.place([-4, 80], 'Orchard Road', 'CE'), to.place([-40, 54], 'Plaza Singapura', 'D')], [to.trains([-4, 0]), to.nel([-4, 0])]);
  // Universal Language
  mural(B, art('glassMural'), -8, B2 + 0.5, Z0, 6, 3, 0, { ...S.art, r: 0.15 });
  plaque(B, 'Universal Language', 'Sun Yu-Li', -4, B2, Z0, 0);
  K.light(zT, [-11, B2 + 3.2, Z0 + 1.5], [-5, B2 + 3.2, Z0 + 1.5], 1.8, WARM, 6, 0.1);
  inlay(B, 'glassMural', -6, B2, 4, 8, 4);
  for (let i = 0; i < 12; i++) inlay(B, (['glyph0', 'glyph1', 'glyph2'] as const)[i % 3], i < 6 ? -6 : -4, B2, i < 6 ? 9 + i * 3 : 37 + (i - 6) * 3.6, 0.8, 0.8, { ...S.art, r: 0.2 });
  [[-14, 2], [-14, 16], [2, 14], [-12, 44], [6, 44], [12, 20]].forEach(([x, z], i) => { drum(B, x, B2, z, 0.7, H2 + (z < GZ ? 0.4 : 0)); if (i % 2 === 0) wrapAd(B, x, B2 + 0.6, z, 0.7, i >> 1); });
  wallKit(B, X1, B2, 14, FW, 0); wallKit(B, X1, B2, 22, FW, 2); wallKit(B, -16, B2, Z0, 0, 2); wallKit(B, 1, B2, Z0, 0, 0); wallKit(B, X1, B2, 41, FW, 1); wallKit(B, -11, B2, Z1, PI, 0);
  infoStand(B, -10, B2, 20, 0); infoStand(B, 12, B2, 50, FE); adRow(B, X0, B2, 22, FE, 3, 2); adRow(B, X0, B2, -6, FE, 3);
  louvres(B, X0, B2 + 0.3, 8, FE, 10, 3); louvres(B, 8, B2 + 0.3, Z0, 0, 8, 3);
  terminals(B, X1, B2, 36, FW, 4); terminals(B, X1, B2, 46, FW, 2, 'atm'); vending(B, X1, B2, 54, FW, 2);
  doors(B, -16, B2, Z1, PI, false); B.onWall(board(A,'toilet'), -16, B2 + 2.7, Z1, 0.9, 0.45, PI, lit());
  adRow(B, X1, B2, 4, FW, 4); totem(B, 1, B2, 40, 0); bin(B, 7.2, B2, 45);
  gC.paths.push({ pts: [[-4, B2, 59], [-1, B2, 45], [4, B2, 33]], width: 2.5, both: true }, { pts: [[-21, B2, 54], [-14, B2, 40], [-14, B2, 33]], width: 2, both: true }, { pts: [[5, B2, 27], [9, B2, 13]], width: 2, both: true });
  gC.areas.push({ r: [-9, 36, -6, 48], y: B2 });

  const local = () => nslToNel(eye.x, eye.z);
  return {
    id: ID, build: B, tunnel: 330, mouths: [], levels: LEVELS, bounds: allBounds(f),
    enclosed: (x, y, z) => { seeFrom(f, x, y, z); return y < -2.5; },
    enclosure: (_x, y) => Math.max(0, Math.min(1, (-y - 0.3) / 4)),
    chunkVisible: (c, y, cz) => {
      const [x, z] = eyeIn(f, cz), home = x < 47 && x > -30 && z > -85 && z < 85;
      if (!home) return y > B2 - 1 && x < 125 && z > 40 && z < 100 && (c === 'link' || (c === 'hall' && x < 70));
      if (c === 'track') return y < B5 + 5;
      if (c === 'plat') return y < B3 + 1 && x < 20;
      if (c === 'core') return y < B2 + 1;
      if (c === 'hall') return y > B5 + 6;
      if (c === 'link') return y > B3 - 1 && x > 0;
      return y > B2 - 4 || (y > B3 - 1 && x < 20);
    },
    crowdVisible: (l, y) => {
      const [x, z] = local();
      if (l === 'link') return y > B3 && x < 120 && z > 0 && z < 100;
      if (x > 60 || z > 85) return false;
      return l === 'plat' ? y < B3 + 3 : l === 'esc' ? true : l === 'hall' ? y > B5 + 8 : y > B2 - 2;
    },
    escChunk: (e) => (e.y0 < B3 - 1 ? 'core' : 'hall'),
    probes: [{ at: [0, B5 + 1.7, 12], box: [E, 1.7, 6.7, 30] }, { at: [0, B5 + 1.7, -46], box: [E, 1.7, 6.7, 30] }, { at: [14, B3 + 1.7, 20], box: [20, 1.7, 2.7, 30] }, { at: [0, B2 + 1.7, 42], box: [19, 1.7, 2.1, 15] }, { at: [0, B2 + 1.7, 20], box: [19, 1.7, 2.1, 15] }],
    spawn: { p: [-3.5, B5, 60], h: 0 },
    views: {
      platform: view([-3.8, B5 + 1.65, 64], [0.5, B5 + 3.2, 40], 68),
      hallLong: view([3.5, B5 + 1.65, 20], [-1, B5 + 3.5, -20], 68),
      platA: view([3.2, B5 + 1.65, -50], [6.5, B5 + 1.6, -64], 66),
      atrium: view([27.5, B3 + 1.65, 18.5], [31.5, B3 + 4.0, 34], 70),
      transfer: view([5, B3 + 1.65, 30], [26, B3 + 2.2, 24], 68),
      mural: view([-3.5, B3 + 1.65, 13], [-10, B3 + 2.1, 26], 66),
      gallery: view([30, B2 + 1.8, 39.5], [28, B3 + 2, 16], 70),
      graze: view([60, B2 + 0.7, 61.5], [72, B2 + 0.5, 62.5], 60),
      link: view([84, B2 + 1.65, 63], [40, B2 + 1.5, 67], 66),
      gates: view([10, B2 + 1.65, 40], [2, B2 + 1.7, 28], 68),
      concourse: view([-4, B2 + 1.65, 13], [-7, B2 + 1.2, -10], 68),
    },
  };
}

/** Steel supports under a long escalator. */
function truss(B: Build, lo: number, dir: number) {
  for (const s of [8, 14]) {
    const z = lo + dir * s, h = s * SLOPE - 1.1;
    pier(B, 0, B5, z, 2.6, 0.8, h, S.silver);
  }
}
