/** North-South Line: the 1987 box with its B2 concourse, the lantern void over the B3 island and exits A and B. */
import type { Atlas } from '../../kit/atlas';
import { M, type Build, type Group } from '../../kit/build';
import { adRow, adWall, bin, boardOnWall, doors, terminals, totem, vending } from '../../kit/furnish';
import type { Surf, V3 } from '../../kit/mesh';
import type { Network } from '../../network';
import type { Rect } from '../../walk';
import type { StationDef } from '../types';
import { Rng } from '../../../../core/rng';
import { B2, B3, BODY, ENTRANCES, EX, EW, ID, JOIN_CCL, JOIN_NEL, JOIN_NSL, LINK_H, LIP, NSL, PLINTH, ROOF, S_DOOR, S_TOP, SLOPE, STEP_RUN, TX_NSL, XA, XB, er, ez, frameOf, mouthOf, nelToNsl, type Entrance } from './site';
import { FE, FW, LEVELS, PI, S, WARM, allBounds, art, bigAd, booth, connector, ceilingKit, wallKit, eye, eyeIn, face, infoStand, inlay, fine, flight, glassLift, group, hall, inR, mural, newBuild, nr, pier, plaque, queue, seeFrom, shop, shopGap, strips, to, underclad, view, way, zone, type Shop } from './common';

const E = TX_NSL - 1.82, HALF = 72, D = 80, LOW = 3.6, HC = 3.7, C2 = B2 + HC, TOP = B2 + 4.6;
const CW = 11, GW = -30, GE = 46;
const VX = 4.3, VZ = 17;
export const NSL_L = { CW, GW, GE, VZ, foot: 7, stair: 28, lift: -23 };
const AMB: V3 = [0.33, 0.32, 0.31];

const SHOPS: Shop[] = [
  { name: 'Alliance Medical', bg: '#1d5c8a', fg: '#fff', kind: 'clinic' },
  { name: 'Absolute Wellness', bg: '#5a3a5e', fg: '#f4e6f0', kind: 'goods' },
  { name: 'Old Chang Kee', bg: '#b3261e', fg: '#fff', kind: 'cafe' },
  { name: 'Mr Bean', bg: '#f2c230', fg: '#3a2a10', kind: 'cafe' },
];

export function* buildNsl(A: Atlas, net: Network, ground: number, door: (i: number) => number): Generator<void, StationDef> {
  const f = frameOf(NSL, ground), B = newBuild(f, A, AMB), W = B.walk, K = B.bakes, rng = new Rng('dg-nsl');
  const gP = group(B, 'platform', 'plat', 0.16), gC = group(B, 'concourse', 'con', 0.14, 'mixed'), gE = group(B, 'esc', 'esc', 0.06), gL = group(B, 'link', 'link', 0.04);
  const zP = zone(B, [-12, -D - 1, 12, D + 1], B3 - 1.6, B3 + LOW + 0.05, AMB);
  const zC = zone(B, [-30, -90, 50, 105], B2 - 2.5, 6, AMB, zP);
  zone(B, [-VX - 0.1, -VZ - 0.1, VX + 0.1, VZ + 0.1], B3 - 0.5, TOP + 0.1, AMB, zP);

  // ---------- circulation ----------
  B.chunk('core'); B.zone = zP;
  const wellR: Rect = [-VX, -VZ, VX, VZ];
  const fW = B.bank(0, -NSL_L.foot, B3, B2, -1, ['d', 'u'], gE), fE = B.bank(0, NSL_L.foot, B3, B2, 1, ['u', 'd'], gE);
  underclad(B, fW, B3, -1, LOW, S.plaster); underclad(B, fE, B3, 1, LOW, S.plaster);
  const st = flight(B, 0, NSL_L.stair, B3, B2, 1, ['s'], B3 + LOW, gE);
  glassLift(B, 0, NSL_L.lift, [{ id: 'lift3', y: B3, name: 'Platforms' }, { id: 'lift2', y: B2, name: 'Concourse' }], C2, 1);
  for (const x of [-3.6, 3.6]) for (const z of [-4, 4]) pier(B, x, B3, z, 1.2, 1.2, TOP - B3);
  yield;

  // ---------- the void ----------
  const edge = (ax: number, az: number, bx: number, bz: number) => {
    B.o.wall(S.plaster, ax, az, bx, bz, B3 + LOW, B2 + 1.0);
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    B.o.wall(S.plaster, bx, bz, ax, az, B2, B2 + 1.0);
    fine(B, (o) => {
      o.box({ c: 0xd8d8d4, r: 0.4 }, x0 - 0.12, B2 + 1.0, z0 - 0.12, x1 + 0.12, B2 + 1.08, z1 + 0.12);
      o.tube(M.chrome, [ax, B2 + 1.25, az], [bx, B2 + 1.25, bz], 0.025, 6);
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2));
      for (let i = 0; i <= n; i++) o.cyl(M.chrome, ax + ((bx - ax) * i) / n, B2 + 1.08, az + ((bz - az) * i) / n, 0.02, 0.17, 5);
      for (const y of [B3 + LOW + 0.5, B2 - 0.3]) o.box(M.skirt, x0 - 0.012, y, z0 - 0.012, x1 + 0.012, y + 0.04, z1 + 0.012, 'yY');
    });
    W.solid(x0 - 0.1, B2 - 0.5, z0 - 0.1, x1 + 0.1, B2 + 1.5, z1 + 0.1);
  };
  edge(-VX, VZ, -VX, -VZ); edge(VX, -VZ, VX, VZ);
  for (const s of [-1, 1]) {
    B.o.wall(S.plaster, s * VX, s * VZ, -s * VX, s * VZ, B3 + LOW, B2);
    edge(s * -VX, s * VZ, s * -1.7, s * VZ); edge(s * 1.7, s * VZ, s * VX, s * VZ);
  }
  // maroon coffered ceiling
  B.o.floor({ c: 0x1e1a1a, r: 0.8 }, -VX, -VZ, VX, VZ, TOP, true);
  B.room(-VX, -VZ, VX, VZ, C2, TOP, {}, S.maroon);
  fine(B, (o) => {
    for (let z = -VZ + 2; z < VZ; z += 3) o.box(S.maroon, -VX, TOP - 0.7, z - 0.15, VX, TOP, z + 0.15, 'Y');
    for (const x of [-2.2, 2.2]) o.box(S.maroon, x - 0.15, TOP - 0.7, -VZ, x + 0.15, TOP, VZ, 'Y');
    for (const z of [-8, 0, 8]) for (let k = 0; k < 4; k++) o.at(0, 0, z, PI / 4 + (k * PI) / 2, () => o.box(S.maroon, -2.6, TOP - 0.75, 2.5, 2.6, TOP - 0.1, 2.8, 'Y'));
    for (let z = -VZ + 3.5; z < VZ; z += 6) for (const x of [-3.2, 3.2]) { o.cyl(M.black, x, TOP - 0.9, z, 0.12, 0.3, 8); o.disc(M.lamp, x, TOP - 0.91, z, 0.1, 8, true); }
  });
  for (let z = -14; z <= 14; z += 7) K.light(zP, [0, B2 + 2.5, z], null, 5, WARM, 16, 0.5);
  lantern(B, 0, B2 + 0.3, 0, 2.2, 2.7, rng, true);
  lantern(B, 2.4, B2 + 1.3, -12.5, 0.75, 1.5, rng, false); lantern(B, -2.4, B2 + 1.3, 12.5, 0.75, 1.5, rng, false);
  yield;

  // ---------- platform ----------
  B.chunk('plat'); B.zone = zP;
  const ceilHoles = [wellR, st.h];
  B.slab(S.nslPlat, -E, -D, E, D, B3);
  W.flat(-E, -D, E, D, B3, B3 + LOW);
  B.slab(S.nslCeil, -E, -D, E, D, B3 + LOW, ceilHoles, true);
  strips(B, [-E + 1.4, -D, E - 1.4, D], B3 + LOW, 'z', 3.6, 1.5, WARM, ceilHoles);
  ceilingKit(B, [-E + 1.6, -D, E - 1.6, D], B3 + LOW, ceilHoles, true, 6);
  fine(B, (o) => { for (let z = -D + 6; z < D; z += 11.4) if (Math.abs(z) > VZ + 1 && !inR(st.h, 0, z, 1)) o.box({ c: 0xc8c2b6, r: 0.5 }, -E + 1.4, B3 + LOW - 0.2, z - 0.4, E - 1.4, B3 + LOW, z + 0.4, 'Y'); }, 4);
  yield;
  face(B, net, 'NSL_MAIN:1', 'A', -1, -1, TX_NSL, B3, 'B3', door);
  yield;
  face(B, net, 'NSL_MAIN:0', 'B', 1, 1, TX_NSL, B3, 'B3', door);
  yield;
  for (const s of [-1, 1]) {
    const [z0, z1] = s > 0 ? [HALF, D] : [-D, -HALF];
    B.room(-E, z0, E, z1, B3, B3 + LOW, s > 0 ? { n: [[-E, E]] } : { s: [[-E, E]] }, S.cream);
    doors(B, -4, B3, s * D, s > 0 ? PI : 0); boardOnWall(B, 'map', 0, B3, s * D, s > 0 ? PI : 0, 1.4); doors(B, 4, B3, s * D, s > 0 ? PI : 0, false);
    adWall(B, -E, B3, s * 76, FE, s + 1); adWall(B, E, B3, s * 76, FW, s + 2);
    bin(B, 2.4, B3, s * 70); wallKit(B, 2, B3, s * D, s > 0 ? PI : 0, 0); wallKit(B, -2, B3, s * D, s > 0 ? PI : 0, 1);
  }
  for (const z of [-62, -50, -38, 48, 60]) {
    pier(B, 0, B3, z - 4, 0.9, 0.9, LOW);
    B.bench(-0.35, B3, z, FW, gP); B.bench(0.35, B3, z, FE, gP);
    gP.areas.push({ r: [-3.5, z + 2, 3.5, z + 6], y: B3 });
  }
  infoStand(B, 0, B3, 22, 0); infoStand(B, 0, B3, -31, PI);
  inlay(B, 'emblem', 0, B3, 0, 4.6, 4.6, { ...S.art, r: 0.18 });
  const plats = (z: number) => [to.je([-20, z]), to.msp([20, z])];
  for (const s of [-1, 1]) {
    const z = s * (NSL_L.foot - 2.2), rot = s > 0 ? PI : 0;
    way(B, 0, B3 + 2.55, z, rot, TOP, [to.out([0, s * 30], s > 0 ? 'A' : 'B'), to.nel([0, s * 30]), to.ccl([0, s * 30])], [...plats(z), to.out([0, -s * 30], s > 0 ? 'B' : 'A')]);
  }
  way(B, 0, B3 + 2.6, -44, PI, B3 + LOW, [to.out([0, 0], 'AB'), to.nel([0, 0])], plats(-44));
  way(B, 0, B3 + 2.6, 54, 0, B3 + LOW, [to.out([0, 0], 'AB'), to.ccl([0, 0])], plats(54));
  queue(B, gP, rng, 0.7);
  for (const x of [-4.6, 4.6]) gP.paths.push({ pts: [[x, B3, -60], [x, B3, 60]], width: 1.0, both: true });
  B.chunk('track'); B.track(-TX_NSL, -1, B3, 330, D, HALF); B.track(TX_NSL, 1, B3, 330, D, HALF);
  yield;

  // ---------- paid concourse ----------
  B.chunk('concourse'); B.zone = zC;
  const H = { floor: S.nslHall, wall: S.cream, ceil: S.nslCeil, color: WARM, spacing: 4.4, light: 1.5 };
  const JZ0 = JOIN_NSL.z, JZ1 = JOIN_CCL.z;
  hall(B, [-CW, GW, CW, GE], B2, HC, { n: [[-CW, CW]], s: [[-CW, CW]], e: [[GW, JZ1]] }, { ...H, holes: [wellR, st.h], ceilHoles: [wellR] });
  for (const z of [-26, 22, 40]) for (const x of [-5.2, 5.2]) pier(B, x, B2, z, 1.0, 1.0, HC);
  // heritage mural along the south wall
  for (let i = 0; i < 3; i++) mural(B, art('comic'), -CW, B2 + 0.7, -12 + i * 10, 10, 2.5, FE, { ...S.art, e: 0.08 });
  plaque(B, 'Comic Connect', 'Lola Liu, Anthony Chong, Rene Foo', -CW, B2, 14.2, FE);
  K.light(zC, [-CW + 1.5, B2 + 3.2, -16], [-CW + 1.5, B2 + 3.2, 12], 1.4, WARM, 6, 0.2);
  adRow(B, -CW, B2, 24, FE, 4); adRow(B, CW, B2, 30, FW, 4, 1); bigAd(B, CW, B2 + 0.6, 8, FW, 5, 2.5, 0); bigAd(B, CW, B2 + 0.6, -6, FW, 5, 2.5, 3);
  wallKit(B, CW, B2, 1, FW, 0); wallKit(B, CW, B2, 18, FW, 2); wallKit(B, CW, B2, 40, FW, 1); wallKit(B, -CW, B2, 40, FE, 0); wallKit(B, -CW, B2, -27, FE, 2); wallKit(B, CW, B2, -13, FW, 2);
  bin(B, 10.4, B2, 16); bin(B, -10.4, B2, 17);
  doors(B, -CW, B2, 34, FE, false); adWall(B, -CW, B2, -23, FE, 2);
  B.decal(M.tactile, 6.0, GW + 3, 6.3, GE - 3, B2);
  const link: [number, number] = [30, -25];
  for (const s of [-1, 1]) {
    const z = s * (VZ + 2.6), rot = s > 0 ? 0 : PI;
    way(B, 0, B2 + 2.6, z, rot, C2, [to.je([0, 0]), to.msp([0, 0])], [to.out([0, s * 60], s > 0 ? 'A' : 'B'), to.nel(link)]);
  }
  way(B, 7.6, B2 + 2.6, 14, 0, C2, [to.nel(link), to.ccl(link), to.out([7.6, -60], 'B')], [to.out([7.6, 60], 'A'), to.je([0, 30]), to.msp([0, 30])]);
  way(B, -7.6, B2 + 2.6, 14, 0, C2, [to.nel(link), to.out([-7.6, -60], 'B')], [to.out([-7.6, 60], 'A'), to.nsl([0, 30])]);
  way(B, 7.6, B2 + 2.6, -24, FW, C2, [to.nel(link), to.ccl(link)], [to.nsl([-10, -24]), to.out([0, -60], 'B')]);
  gC.paths.push({ pts: [[-7.6, B2, -27], [-7.6, B2, 43]], width: 1.6, both: true }, { pts: [[8, B2, 43], [8, B2, -22], [16, B2, -25]], width: 1.6, both: true });
  for (let i = 0; i < 6; i++) gC.spots.push({ p: [-CW + 1.6, B2, -14 + i * 4.5], h: FE, pose: i % 2 ? 'look' : 'photo' });
  for (const z of [-10, -2, 9]) gC.spots.push({ p: [VX + 0.6, B2, z], h: FE, pose: 'look' });
  yield;

  // gate lines
  for (const [z, into] of [[GW, 1], [GE, -1]] as [number, 1 | -1][]) {
    booth(B, -CW, z - 2.6, -6.6, z + 2.6, B2, C2);
    const [a, b] = B.gateRow(1.6, B2, z, 11, into);
    B.rail(-6.6, z, a, z, B2, 'steel'); B.rail(b, z, CW, z, B2, 'steel');
    const ex = into > 0 ? 'B' : 'A';
    for (const x of [-1.8, 5]) way(B, x, B2 + 2.6, z, into > 0 ? PI : 0, C2, [to.nsl([x, 0]), to.nel([x, 0]), to.ccl([x, 0])], [to.out([x, z * 2], ex), to.place([x, z * 2], ex === 'A' ? 'Handy Road' : 'Penang Road'), to.place([x, z * 2], 'Dhoby Ghaut Green')], 2.5);
    B.decal(M.tactile, a, z - 1.7, b, z - 1.4, B2); B.decal(M.tactile, a, z + 1.4, b, z + 1.7, B2);
  }

  // ---------- unpaid halls ----------
  for (const e of ENTRANCES) {
    const west = e.dir > 0, g = west ? GW : GE, end = e.bottom, x0 = -15, x1 = 15;
    const r = nr(x0, g, x1, end), mid = (g + end) / 2;
    const gapS: [number, number, number] = [EX - EW, EX + EW, 3.2];
    const shops: [number, number][] = [shopGap(mid - 3.6, 6.4), shopGap(mid + 3.6, 6.4)];
    hall(B, r, B2, HC, west ? { s: [[-CW, CW]], n: [gapS], w: shops } : { n: [[-CW, CW]], s: [gapS], w: shops }, H);
    shop(B, SHOPS[west ? 0 : 2], x0, B2, mid - 3.6, FE, 6.4, HC, 4, gC); shop(B, SHOPS[west ? 1 : 3], x0, B2, mid + 3.6, FE, 6.4, HC, 4, gC);
    terminals(B, x1, B2, mid - 3, FW, 4); terminals(B, x1, B2, mid + 4, FW, 2, 'atm');
    const wr = west ? 0 : PI;
    adRow(B, 9, B2, end, wr, 4, west ? 0 : 2); vending(B, -10, B2, end, wr, 2); boardOnWall(B, 'local', -6.5, B2, end, wr, 1.4);
    pier(B, -8.5, B2, mid, 1, 1, HC); pier(B, 8.5, B2, mid, 1, 1, HC);
    wallKit(B, x1, B2, mid + 0.8, FW, 0); wallKit(B, -13, B2, end, wr, 2);
    totem(B, 5.5, B2, mid + e.dir * 1, 0); bin(B, -9.6, B2, mid + 1.2);
    way(B, EX, B2 + 2.65, end + e.dir * 3, west ? 0 : PI, C2, [to.out([EX, e.top], e.id), to.place([EX, e.top], west ? 'Penang Road' : 'Handy Road')], [to.trains([EX, 0]), to.place([EX, 0], 'Dhoby Ghaut')]);
    gC.areas.push({ r: nr(-7, mid - 3, -3, mid + 3), y: B2 });
    gC.paths.push({ pts: [[EX + 1, B2, end + e.dir * 1], [2, B2, mid], [3, B2, g - e.dir * 2]], width: 2, both: true });
  }
  yield;

  // ---------- transfer junction ----------
  B.chunk('link'); B.zone = zC;
  const JX = 44, LH = { floor: S.granite, wall: S.white, ceil: S.perf, spacing: 3.5, light: 1.4 };
  hall(B, [CW, JZ0, JX, JZ1], B2, LINK_H, { w: [[GW, JZ1]], n: [[JOIN_NSL.x0, JOIN_NSL.x1]], s: [[JOIN_CCL.x0, JOIN_CCL.x1]] }, { ...LH, strips: 'x' });
  // the concourse ceiling is 0.1 higher
  B.o.wall(S.white, CW, JZ1, CW, GW, B2 + LINK_H, C2);
  connector(B, [JOIN_NSL.x0, JZ0], [JOIN_NSL.x1, JZ0], nelToNsl(JOIN_NEL.x, JOIN_NEL.z1), nelToNsl(JOIN_NEL.x, JOIN_NEL.z0), B2, LINK_H, S.granite, S.white, S.perf);
  pier(B, 20, B2, -25, 1.1, 1.1, LINK_H, S.white);
  bigAd(B, 18, B2 + 0.5, JZ0, 0, 5, 2.5, 1); bigAd(B, 19, B2 + 0.5, JZ1, PI, 5, 2.5, 2);
  boardOnWall(B, 'map', JX, B2, -25, FW, 1.6); wallKit(B, JX, B2, -29, FW, 0); wallKit(B, JX, B2, -21, FW, 2); wallKit(B, 24, B2, JZ0, 0, 1); wallKit(B, 25, B2, JZ1, PI, 2); bin(B, JX - 0.6, B2, -27); plaque(B, 'Lantern of Music', 'Tan Ping Chiang', -CW, B2, -19.5, FE);
  const nelAt: [number, number] = [32, -60], cclAt: [number, number] = [33, 0];
  way(B, 24, B2 + 2.55, -25, FW, B2 + LINK_H, [to.nel(nelAt), to.ccl(cclAt)], [to.nsl([0, -25]), to.out([0, -25], 'AB')]);
  way(B, 32, B2 + 2.6, JZ0 + 1.2, 0, B2 + LINK_H, [to.nel(nelAt, 'u'), to.out(nelAt, 'CDEF', 'u')], [to.nsl([0, -25]), to.ccl(cclAt, 'u')]);
  way(B, 33, B2 + 2.6, JZ1 - 1.2, PI, B2 + LINK_H, [to.ccl(cclAt, 'u'), to.prom(cclAt, 'u')], [to.nel(nelAt, 'u'), to.nsl([0, -25])]);
  gL.paths.push({ pts: [[12, B2, -27], [30, B2, -28], [32, B2, -36]], width: 2, both: true }, { pts: [[12, B2, -22], [30, B2, -22], [33, B2, -18]], width: 1.5, both: true });
  yield;

  // ---------- entrance shafts ----------
  const mouths: StationDef['mouths'] = [];
  for (const e of ENTRANCES) mouths.push(shaft(B, e, group(B, 'shaft' + e.id, 'shaft', 0.02, 'mixed')));

  const nearShaft = (x: number, z: number) => ENTRANCES.some((e) => inR(er(e, EX - EW, S_TOP - 2, EX + EW, S_TOP + LIP + 5), x, z, 1));
  K.enclosure = (x, y, z) => (y > -3 && nearShaft(x, z) ? 0.75 + 0.25 * Math.max(0, Math.min(1, -y / 3)) : 1);
  return {
    id: ID, build: B, tunnel: 330, mouths, levels: LEVELS, bounds: allBounds(f),
    enclosed: (x, y, z) => { seeFrom(f, x, y, z); return y < -2.5 && !nearShaft(x, z); },
    enclosure: (_x, y) => Math.max(0, Math.min(1, (-y - 0.3) / 4)),
    chunkVisible: (c, y, cz) => {
      const [x, z] = eyeIn(f, cz), home = x < 13 && z > -70 && z < 90, link = x >= 11 && x < 50 && z > -45 && z < -14;
      const far = !home && !link;
      if (far) return (c === 'link' || c === 'concourse') && y > B2 - 1 && x < 90 && z > -75 && z < 0;
      if (c === 'track') return y < B3 + 5;
      if (c === 'plat') return y < B2 + 1 && (home || x < 20);
      if (c === 'link') return y > B2 - 3;
      if (c === 'concourse') return y > B2 - 3 || Math.abs(z) < 30;
      return true;
    },
    crowdVisible: (l, y) => { const near = eye.x < 50 && eye.z > -75 && eye.z < 90; return near && (l === 'plat' ? y < B2 + 3 : l === 'esc' ? true : y > B2 - 2); },
    escChunk: (e) => (e.y1 > B2 + 1 ? 'shaft' + (e.p0 > 0 ? 'A' : 'B') : 'core'),
    probes: [{ at: [0, B3 + 1.7, -44], box: [E, 1.7, 1.9, 30] }, { at: [0, B3 + 1.7, 54], box: [E, 1.7, 1.9, 30] }, { at: [0, B2 + 1.7, 24], box: [CW, 1.7, 2, 25] }, { at: [0, B2 + 1.7, -39], box: [15, 1.7, 2, 10] }, { at: [0, B2 + 1.7, 56], box: [15, 1.7, 2, 10] }],
    spawn: { p: [-4.8, B3, -26], h: PI - 0.25 },
    views: {
      platform: view([1.2, B3 + 1.65, -3.4], [-0.4, B3 + 2.0, 14], 68),
      platA: view([-3.6, B3 + 1.65, -40], [-6.5, B3 + 1.5, -54], 66),
      platLong: view([0.6, B3 + 1.65, 24.5], [0, B3 + 1.6, 40], 66),
      void: view([-5.2, B2 + 2.1, -9.5], [1.5, B3 + 3.5, 3], 68),
      lantern: view([0, B2 + 1.9, 9.5], [0, B2 + 1.1, 0], 64),
      concourse: view([-6.2, B2 + 1.65, 30], [-8.5, B2 + 1.4, 0], 66),
      gates: view([3.5, B2 + 1.65, -40], [-2, B2 + 1.4, -30], 66),
      shops: view([-3, B2 + 1.65, 50], [-15, B2 + 1.5, 57], 66),
      junction: view([14, B2 + 1.65, -28.5], [34, B2 + 1.5, -27], 66),
      exitA: view([17, 1.8, ez(XA, 4)], [3, 2.6, ez(XA, 13)], 62),
      exitB: view([17, 1.7, ez(XB, 16)], [3, 2.6, ez(XB, 11)], 62),
      exitBwide: view([19, 2.2, ez(XB, -8)], [0, 2.5, ez(XB, 14)], 60),
      graze: view([-7.4, B2 + 0.7, 31], [-5.6, B2 + 0.6, 20], 60),
      shaftB: view([EX + 1, PLINTH + 1.65, ez(XB, 12)], [EX, -3, ez(XB, 26)], 66),
    },
  };
}

/** Lantern mobile: a lit cube hung from one corner, with a fringe of discs. */
function lantern(B: Build, x: number, y: number, z: number, s: number, h: number, rng: Rng, big: boolean) {
  const o = B.o, c = [0, 1, 2, 3].map((k) => [x + Math.cos((k * PI) / 2) * s, z + Math.sin((k * PI) / 2) * s]);
  const glow: Surf = { ...S.art, r: 0.5, e: 0.5 }, k1 = s / 2.2;
  // the corners facing along the void dip, so each pair of faces reads as a tilted cube
  const lo = (i: number) => y + (i % 2 ? -0.55 : 0.35) * k1, hi = (i: number) => y + h + (i % 2 ? 0.55 : -0.35) * k1;
  const brass: Surf = { c: 0xc8b088, r: 0.3, m: 0.8 };
  fine(B, () => {
    for (let k = 0; k < 4; k++) {
      const a = c[k], b = c[(k + 1) % 4];
      const uv = big ? art((['lantern0', 'lantern1', 'lantern2', 'lantern3'] as const)[k]) : art((['mask0', 'mask1', 'mask2'] as const)[(k + (z > 0 ? 1 : 0)) % 3]);
      // a->b runs clockwise seen from above, so b->a faces out
      o.quad(glow, [b[0], lo(k + 1), b[1]], [a[0], lo(k), a[1]], [a[0], hi(k), a[1]], [b[0], hi(k + 1), b[1]], uv, 0);
      o.tube(M.chrome, [a[0], lo(k), a[1]], [b[0], lo(k + 1), b[1]], 0.03, 5); o.tube(M.chrome, [a[0], hi(k), a[1]], [b[0], hi(k + 1), b[1]], 0.03, 5);
      o.tube(M.chrome, [a[0], lo(k), a[1]], [a[0], hi(k), a[1]], 0.035, 5);
      o.tube(M.darkMetal, [a[0], hi(k), a[1]], [a[0], TOP, a[1]], 0.012, 3);
      const n = big ? 16 : 6, nx = (a[0] + b[0]) / 2 - x, nz = (a[1] + b[1]) / 2 - z, l = Math.hypot(nx, nz);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, inset = i % 2 ? 0.97 : 0.8, px = x + (a[0] + (b[0] - a[0]) * t - x) * inset, pz = z + (a[1] + (b[1] - a[1]) * t - z) * inset, py = lo(k) + (lo(k + 1) - lo(k)) * t;
        const drop = (0.5 + (1 - Math.abs(pz - z) / s) * 1.3 + rng.range(0, 0.7)) * (big ? 1 : 0.6), r = big ? 0.1 : 0.07;
        o.tube(M.darkMetal, [px, py, pz], [px, py - drop, pz], 0.005, 3);
        o.tube(brass, [px, py - drop, pz], [px + (nx / l) * 0.02, py - drop, pz + (nz / l) * 0.02], r, 10, true);
      }
    }
    o.quad({ c: 0xd8d4cc, r: 0.6 }, [c[0][0], lo(0), c[0][1]], [c[1][0], lo(1), c[1][1]], [c[2][0], lo(2), c[2][1]], [c[3][0], lo(3), c[3][1]]);
  });
  B.bakes.light(B.zone, [x, y + h / 2, z], null, big ? 3 : 1.5, WARM, 7, 0);
}

/** Escalator shaft from a pavilion lobby down to B2. */
function shaft(B: Build, e: Entrance, g: Group): StationDef['mouths'][number] {
  const ch = 'shaft' + e.id, W = B.walk, d = e.dir, x0 = EX - EW, x1 = EX + EW;
  B.chunk(ch);
  const b = B.bank(EX, e.bottom, B2, PLINTH, d > 0 ? -1 : 1, d > 0 ? ['u', 's', 'd'] : ['d', 's', 'u'], g);
  const run = (PLINTH - B2) / SLOPE, Z = (s: number) => e.top + d * s, Y = (s: number) => PLINTH - Math.max(0, Math.min(run, s)) * SLOPE;
  const flatC = B2 + 3.2, wallF = S.cream, faceIn = d > 0 ? 0 : PI;
  const knee = LIP + (0.2 - flatC) / SLOPE;
  const sides = (a: number, c: number, ta: number, tc: number) => {
    B.vquad(wallF, x0, Z(a), Y(a) - 0.6, ta, Z(c), Y(c) - 0.6, tc, 1); B.vquad(wallF, x1, Z(a), Y(a) - 0.6, ta, Z(c), Y(c) - 0.6, tc, -1);
  };
  sides(-1.5, 0, PLINTH, PLINTH); sides(0, LIP, PLINTH, PLINTH); sides(LIP, knee, 0.2, flatC); sides(knee, run, flatC, flatC);
  B.slope(S.nslCeil, x0, x1, Z(LIP), 0.2, Z(knee), flatC, true);
  const cr = nr(x0, Z(knee), x1, Z(run)); B.o.floor(S.nslCeil, ...cr, flatC, true);
  for (const x of [-1.8, 1.8]) B.slope(S.lampSoft, EX + x - 0.07, EX + x + 0.07, Z(LIP + 0.8), 0.2 - 0.5, Z(knee - 0.8), flatC + 0.46, true);
  // pit under the flight
  B.o.panel(M.concrete, EX, PLINTH - 0.6, Z(-1.5), EW * 2, 1.2, faceIn);
  B.o.floor(M.concrete, ...nr(x0, Z(-1.5), x1, Z(0)), PLINTH - 0.6);
  B.slope(M.concrete, x0, x1, Z(0), PLINTH - 0.6, Z(run), B2 - 0.6);
  for (const [a, c] of [[x0, b[0]], [b[2], x1]]) {
    B.slope(S.plaster, a, c, Z(run), B2 + 0.3, Z(0), PLINTH + 0.3);
    B.o.box(S.plaster, a, PLINTH - 0.6, Z(-1.5), c, PLINTH + 0.3, Z(0), 'y');
    B.o.panel(S.plaster, (a + c) / 2, B2 + 0.15, Z(run), c - a, 0.3, faceIn);
    W.solid(a, B2, Z(-1.5), c, PLINTH + 3, Z(run));
  }
  for (let s = 2; s < run; s += 4) B.bakes.light(B.zone, [EX, Y(s) + 2.6, Z(s)], null, 3, WARM, 8, 0.3);
  const sr = nr(x0, Z(-1.5), x1, Z(run));
  W.solid(x0 - 0.4, B2, sr[1], x0, PLINTH + 3, sr[3]); W.solid(x1, B2, sr[1], x1 + 0.4, PLINTH + 3, sr[3]);

  // lobby at street level
  const lobby = er(e, BODY[0] - STEP_RUN - 1.5, S_DOOR[0] - 1, BODY[1] + STEP_RUN + 1.5, S_TOP + LIP + 2);
  const inner = er(e, BODY[0], S_DOOR[0], BODY[1], S_TOP);
  W.flat(...inner, PLINTH, ROOF, 'tile');
  const door = er(e, 0, S_DOOR[0], 1, S_DOOR[1]);
  for (const s of [-1, 1]) {
    const xi = s > 0 ? BODY[1] : BODY[0], xo = xi + s * STEP_RUN, xf = xi + s * (STEP_RUN + 3);
    W.ramp({ r: nr(xi, door[1], xo, door[3]), axis: 'x', p0: xo, y0: e.apron, p1: xi, y1: PLINTH, dir: 0, speed: 0, kind: 'stairs', flat: 0 });
    W.flat(...nr(xo, lobby[1] - 1, xf, lobby[3] + 1), e.apron, 20, 'concrete');
    // walls of the pavilion beside the doorway
    W.solid(...box3(nr(xi - s * 0.5, lobby[1] - 1, xi, door[1]), -1, 6)); W.solid(...box3(nr(xi - s * 0.5, door[3], xi, lobby[3] + 1), -1, 6));
    W.solid(...box3(nr(xi, door[1] - 0.3, xo, door[1]), -1, 2)); W.solid(...box3(nr(xi, door[3], xo, door[3] + 0.3), -1, 2));
  }
  W.solid(...box3(er(e, BODY[0], S_DOOR[0] - 0.5, BODY[1], S_DOOR[0]), -1, 6));
  W.solid(...box3(er(e, BODY[0], S_TOP - 1.5, x0, S_TOP + LIP + 3), -1, 6)); W.solid(...box3(er(e, x1, S_TOP - 1.5, BODY[1], S_TOP + LIP + 3), -1, 6));
  return { chunk: ch, r: mouthOf(e), lobby };
}
const box3 = (r: Rect, y0: number, y1: number): [number, number, number, number, number, number] => [r[0], y0, r[1], r[2], y1, r[3]];
