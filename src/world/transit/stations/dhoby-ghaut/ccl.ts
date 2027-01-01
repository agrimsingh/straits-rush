/** Circle Line terminus: B4 island beneath the orange-walled B3 concourse with its relief columns. */
import type { Atlas } from '../../kit/atlas';
import { fill, text } from '../../kit/atlas';
import { M, type Build, type Group } from '../../kit/build';
import { bin, boardOnWall, doors } from '../../kit/furnish';
import { P, type Surf, type V3 } from '../../kit/mesh';
import type { Network } from '../../network';
import type { StationDef } from '../types';
import { Rng } from '../../../../core/rng';
import { B2, B3, B4, CCL, CCL_AT, ID, JOIN_CCL, LINK_H, TX_CCL, frameOf } from './site';
import { DP, FE, FW, LEVELS, NEUTRAL, PI, S, WARM, allBounds, baffles, bigAd, booth, ceilingKit, wallKit, tray, eye, eyeIn, face, fine, infoStand, flight, glassLift, group, hall, inR, newBuild, pier, plaque, queue, seeFrom, to, underclad, view, way, zone } from './common';
import { turnback } from './terminus';

const E = TX_CCL - 1.82, HALF = 38, D = 44, LOW = 4.2, H3 = 4.4;
const AMB: V3 = [0.43, 0.4, 0.38];
const JX0 = JOIN_CCL.x0 - CCL_AT[0], JX1 = JOIN_CCL.x1 - CCL_AT[0], JZ = JOIN_CCL.z - CCL_AT[1];
export const CCL_L = { acc: { x: 9, z: JZ + 18 }, esc: -30, stair: 30, lift: 4 };

export function* buildCcl(A: Atlas, net: Network, ground: number, door: (i: number) => number): Generator<void, StationDef> {
  turnback(net.route('CCL_BRANCH:0')!);
  const f = frameOf(CCL, ground), B = newBuild(f, A, AMB), W = B.walk, K = B.bakes, rng = new Rng('dg-ccl');
  const gP = group(B, 'platform', 'plat', 0.08), gC = group(B, 'concourse', 'con', 0.06), gE = group(B, 'esc', 'esc', 0.03);
  const zP = zone(B, [-11, -D - 1, 11, D + 1], B4 - 1.6, B3 - 0.2, AMB);
  const zC = zone(B, [-12, -34, 16, 34], B3 - 0.2, -4, AMB);

  B.chunk('core'); B.zone = zP;
  const esc = flight(B, 0, CCL_L.esc, B4, B3, 1, ['u', 'd'], B4 + LOW, gE, 9);
  const stair = flight(B, 0, CCL_L.stair, B4, B3, -1, ['s'], B4 + LOW, gE, 9);
  underclad(B, esc.r, B4, 1, LOW, S.greyCol); underclad(B, stair.r, B4, -1, LOW, S.greyCol);
  glassLift(B, 0, CCL_L.lift, [{ id: 'lift4', y: B4, name: 'Platforms' }, { id: 'lift3', y: B3, name: 'Concourse' }], B3 + H3, -1);
  yield;

  // ---------- platform ----------
  B.chunk('plat');
  const holes = [esc.h, stair.h], ceil = B4 + LOW;
  B.slab(S.cclPlat, -E, -D, E, D, B4); W.flat(-E, -D, E, D, B4, ceil);
  B.slab({ c: 0x5a5854, r: 0.8 }, -E, -D, E, D, ceil + 0.2, holes, true);
  baffles(B, [-E + 1.4, -D, E - 1.9, D], ceil + 0.2, 0.3, 0.2, holes, { c: 0xb4b2ac, r: 0.5, m: 0.4 });
  ceilingKit(B, [-E + 1.6, -D, E - 2.1, D], ceil, holes, false, 6);
  for (const s of [-1, 1]) {
    B.vquad(s > 0 ? S.orange : S.silver, s * E, -HALF, B4 + 3.5, ceil + 0.2, HALF, B4 + 3.5, ceil + 0.2, -s);
    K.light(zP, [s * 3, ceil - 0.4, -D], [s * 3, ceil - 0.4, D], 1.8, NEUTRAL, 8, 0.5);
    for (let z = -D + 3; z < D; z += 5.7) B.downlight(s * 3, ceil, z, 1.6, 7, NEUTRAL);
  }
  // orange cladding sweeping down over the northern screen doors
  fine(B, (o) => { o.extrude(S.orange, [[E, ceil + 0.2], [E - 1.9, ceil + 0.2], [E - 1.9, ceil - 0.05], [E - 0.1, B4 + 3.6], [E, B4 + 3.6]], -HALF, HALF, { flat: true, closed: true }); });
  fine(B, (o) => { for (let z = -D + 6; z < D; z += 11.4) if (!holes.some((h) => inR(h, 0, z, 0.5))) o.box(S.silver, -E + 1.4, ceil - 0.15, z - 0.25, E - 1.9, ceil + 0.2, z + 0.25, 'Y'); }, 4);
  yield;
  // riders arriving on the inbound route pull in on the train that turns back here
  face(B, net, 'CCL_BRANCH:0', 'A', -1, 1, TX_CCL, B4, 'B4', door, { dest: 'via Promenade' }).accepts = 'CCL_BRANCH:1';
  face(B, net, 'CCL_BRANCH:0', 'B', 1, 1, TX_CCL, B4, 'B4', door, { dest: 'via Promenade' });
  yield;
  for (const s of [-1, 1]) {
    const [z0, z1] = s > 0 ? [HALF, D] : [-D, -HALF];
    B.room(-E, z0, E, z1, B4, ceil + 0.2, s > 0 ? { n: [[-E, E]] } : { s: [[-E, E]] }, S.greyCol);
    doors(B, -2.5, B4, s * D, s > 0 ? PI : 0); boardOnWall(B, 'map', 1.5, B4, s * D, s > 0 ? PI : 0, 1.4);
  }
  for (const z of [-13, -7, 11]) matrixSeat(B, 0, B4, z, gP);
  infoStand(B, 0, B4, -2, 0);
  for (const d of [esc, stair]) {
    const z = d.lo - d.dir * 3, ahead: [number, number] = [0, d.top];
    way(B, 0, B4 + 2.7, z, d.dir > 0 ? PI : 0, ceil, [to.out(ahead, ''), to.nsl(ahead), to.nel(ahead)], [to.prom([-20, z]), to.prom([20, z]), to.out([0, -d.top], '')], 2.5);
  }
  queue(B, gP, rng, 0.8);
  for (const x of [-3, 3]) gP.paths.push({ pts: [[x, B4, -34], [x, B4, 34]], width: 1, both: true });
  B.chunk('track'); B.track(-TX_CCL, -1, B4, 270, D, HALF); B.track(TX_CCL, 1, B4, 270, D, HALF);
  yield;

  // ---------- B3 concourse ----------
  B.chunk('concourse'); B.zone = zC;
  const X0 = -10, X1 = 13, Z0 = -32, Z1 = 32, C3 = B3 + H3;
  const acc = flight(B, CCL_L.acc.x, CCL_L.acc.z, B3, B2, -1, ['u', 'd'], C3, gE);
  underclad(B, acc.r, B3, -1, H3, S.greyCol);
  hall(B, [X0, Z0, X1, Z1], B3, H3, {}, { floor: S.cclHall, wall: S.white, ceil: { c: 0x55534f, r: 0.8 }, holes, ceilHoles: [acc.h], strips: 'none', lift: 0.2 });
  baffles(B, [X0, Z0, X1, Z1], C3 + 0.2, 0.4, 0.2, [acc.h], { c: 0x8e8c88, r: 0.5, m: 0.4 });
  tray(B, -8, C3 - 0.25, Z0 + 1, Z1 - 1, C3 + 0.2);
  // sweeping orange wall on the north side
  const sweep = (z: number) => X1 - 0.3 - 1.0 * (0.5 + 0.5 * Math.cos((z / 32) * PI));
  B.o.grid(S.orange, 48, 6, (u, v) => { const z = Z1 - u * (Z1 - Z0), lean = 0.5 * Math.sin(v * PI); return [sweep(z) - lean * 0.4 + 0.2, B3 + v * (H3 + 0.2), z]; }, [64, 4.6], true);
  for (let z = Z0; z < Z1; z += 2) W.solid(Math.min(sweep(z), sweep(z + 2)), B3, z, X1, B3 + 3, z + 2);
  fine(B, (o) => {
    for (let z = Z0; z < Z1; z += 2) {
      const a = sweep(z) - 0.03, b = sweep(z + 2) - 0.03;
      o.quad({ c: 0xffd8b0, p: P.glow, e: 2.5 }, [a, B3 + 2.6, z], [b, B3 + 2.6, z + 2], [b, B3 + 2.7, z + 2], [a, B3 + 2.7, z]);
    }
  });
  K.light(zC, [X1 - 3, B3 + 2.8, Z0], [X1 - 3, B3 + 2.8, Z1], 1.5, [1, 0.85, 0.7], 8, 0.1);
  for (let z = -28; z <= 28; z += 5.6) for (const x of [-7, -2.5, 3, 6.5]) B.downlight(x, C3, z, 2.3, 8, NEUTRAL);
  yield;
  for (const [i, z] of [-10, 0, 10].entries()) reliefColumn(B, 4, B3, z, H3 + 0.2, i);
  yield;
  plaque(B, 'Man and Environment', 'Baet Yeok Kuan', X0, B3, 0, FE);
  booth(B, X0, -16, X0 + 4, -10, B3, C3, { c: 0xc8c8c4, r: 0.3 });
  bigAd(B, X0, B3 + 0.8, 8, FE, 5, 2.5, 0); bigAd(B, X0, B3 + 0.8, 20, FE, 5, 2.5, 2); bigAd(B, 0, B3 + 0.8, Z1, PI, 5, 2.5, 3);
  doors(B, -4, B3, Z0, 0); boardOnWall(B, 'map', 4, B3, Z0, 0, 1.6); bin(B, X0 + 0.6, B3, 14);
  wallKit(B, X0, B3, -5, FE, 0); wallKit(B, X0, B3, -24, FE, 2); wallKit(B, X0, B3, 27, FE, 1); wallKit(B, -6, B3, Z1, PI, 2); wallKit(B, 6, B3, Z1, PI, 0); wallKit(B, 0, B4, D, PI, 0); wallKit(B, 0, B4, -D, 0, 1);
  pier(B, -5, B3, 14, 0.9, 0.9, H3 + 0.2, S.greyCol); pier(B, -5, B3, -2, 0.9, 0.9, H3 + 0.2, S.greyCol);
  const out: [number, number] = [9, -20];
  way(B, 9, B3 + 2.7, CCL_L.acc.z + 3, 0, C3, [to.nsl(out), to.nel(out), to.out(out, '')], [to.prom([0, -15]), to.ccl([0, 15]), { at: [0, 15], codes: ['CC2'], t: 'Bras Basah' }]);
  way(B, 0, B3 + 2.7, esc.top + 3, 0, C3, [to.prom([0, -60]), { at: [0, -60], codes: ['CC6'], t: 'Stadium', to: true }], [to.nsl([9, 19]), to.nel([9, 19])]);
  way(B, 0, B3 + 2.7, stair.top - 3, PI, C3, [to.prom([0, 60]), { at: [0, 60], codes: ['CC6'], t: 'Stadium', to: true }], [to.nsl([9, 19]), to.nel([9, 19])]);
  gC.paths.push({ pts: [[9, B3, 20], [6.5, B3, 22], [1.8, B3, 14], [1.8, B3, -14]], width: 1.4, both: true });
  for (const z of [-10, 0, 10]) gC.spots.push({ p: [1.6, B3, z + 0.5], h: FW, pose: 'look' });

  // ---------- B2 landing ----------
  hall(B, [JX0 - 1, JZ, JX1 + 1, acc.top + 12], B2, LINK_H, { n: [[JX0, JX1]] }, { floor: S.granite, wall: S.orange, ceil: S.perf, holes: [acc.h], spacing: 3.5, light: 1.4, color: WARM });
  way(B, 9, B2 + 2.55, acc.top - 2.6, PI, B2 + LINK_H, [to.ccl([9, 40]), to.prom([9, 40])], [to.nsl([0, -20]), to.nel([9, -20])]);
  bigAd(B, JX0 - 1, B2 + 0.6, JZ + 8, FE, 4.4, 2.2, 1);

  const within = (x: number, z: number) => x > -11 && x < 14.5 && Math.abs(z) < 46, inside = () => within(eye.x - CCL_AT[0], eye.z - CCL_AT[1]);
  return {
    id: ID, build: B, tunnel: 270, mouths: [], levels: LEVELS, bounds: allBounds(f),
    enclosed: (x, y, z) => { seeFrom(f, x, y, z); return y < -2.5; },
    enclosure: (_x, y) => Math.max(0, Math.min(1, (-y - 0.3) / 4)),
    chunkVisible: (c, y, cz) => {
      if (!within(...eyeIn(f, cz))) return c === 'concourse' && y > B2 - 1 && eye.x > 0 && eye.x < 70 && eye.z > -60 && eye.z < -10;
      if (c === 'track') return y < B4 + 5;
      if (c === 'plat') return y < B3 + 1;
      if (c === 'concourse') return y > B3 - 4;
      return true;
    },
    crowdVisible: (l, y) => inside() && (l === 'plat' ? y < B3 + 3 : l === 'con' ? y > B3 - 2 && y < B2 + 1 : true),
    escChunk: (e) => (e.y0 < B3 - 1 ? 'core' : 'concourse'),
    probes: [{ at: [0, B4 + 1.7, -8], box: [E, 1.7, 2.5, 30] }, { at: [0, B3 + 1.7, -6], box: [11, 1.7, 2.7, 25] }],
    spawn: { p: [-3, B4, -8], h: PI },
    views: {
      platform: view([2.4, B4 + 1.65, 36], [-1, B4 + 2.0, 20], 68),
      platLong: view([-2.6, B4 + 1.65, -37], [0.5, B4 + 1.9, -20], 68),
      platA: view([-2.6, B4 + 1.65, 2], [-5.5, B4 + 1.5, -12], 66),
      concourse: view([-1.5, B3 + 1.65, -16], [6, B3 + 2, 6], 70),
      relief: view([1.2, B3 + 1.65, -3], [4, B3 + 1.8, 0], 60),
    },
  };
}

/** Column wrapped in white gypsum relief panels. */
function reliefColumn(B: Build, x: number, y: number, z: number, h: number, seed: number) {
  const R = 0.95, r = new Rng(500 + seed), gyp: Surf = { c: 0xe8e6e0, p: DP.relief, r: 0.75 };
  B.o.cyl(M.skirt, x, y, z, R - 0.05, 0.2, 24);
  B.o.cyl(gyp, x, y + 0.2, z, R - 0.02, h - 0.2, 24);
  for (let row = 0; row < 3; row++) for (let k = 0; k < 4; k++) {
    const a0 = (k / 4) * PI * 2 + 0.03, a1 = ((k + 1) / 4) * PI * 2 - 0.03, y0 = y + 0.25 + row * 1.05, kind = r.int(0, 4), ph = r.range(0, 6);
    const bumps = Array.from({ length: 5 }, () => [r.range(0.15, 0.85), r.range(0.15, 0.85), r.range(0.12, 0.3)]);
    const hgt = (u: number, v: number) => {
      const edge = Math.min(1, Math.min(u, 1 - u, v, 1 - v) * 10);
      let q = 0;
      if (kind === 0) q = 0.5 + 0.5 * Math.sin(u * 22 + Math.sin(v * 5 + ph) * 2.5);
      else if (kind === 1) q = 0.5 + 0.5 * Math.sin(Math.hypot(u - 0.5, v - 0.5) * 30 + ph);
      else if (kind === 2) for (const [bu, bv, br] of bumps) q = Math.max(q, Math.sqrt(Math.max(0, 1 - ((u - bu) ** 2 + (v - bv) ** 2) / (br * br))));
      else q = Math.abs(Math.sin((u + v) * 12 + ph)) * Math.abs(Math.sin((u - v) * 9));
      return 0.015 + 0.05 * q * edge;
    };
    B.o.grid(gyp, 22, 16, (u, v) => { const a = a1 + (a0 - a1) * u, rr = R + hgt(u, v); return [x + Math.cos(a) * rr, y0 + v, z + Math.sin(a) * rr]; }, [1.5, 1]);
  }
  B.walk.solid(x - R, y, z - R, x + R, y + 3, z + R); B.bakes.block(x - R * 0.8, y, z - R * 0.8, x + R * 0.8, y + h, z + R * 0.8);
  B.bakes.light(B.zone, [x - 2.2, y + 3.6, z], null, 3, WARM, 6, 0.3);
}

/** Back-to-back bench after the Matrix art seats. */
function matrixSeat(B: Build, x: number, y: number, z: number, g: Group) {
  const uv = B.atlas.add('matrix', 512, 64, (c, w, h) => {
    fill(c, '#1c1c1e', 0, 0, w, h);
    text(c, 'DHOBY GHAUT', w / 2, h / 2, 48, '#b8b8b8', { a: 'center', max: w - 30 });
    c.fillStyle = '#1c1c1e'; for (let i = 0; i < w; i += 6) c.fillRect(i, 0, 2, h); for (let j = 0; j < h; j += 6) c.fillRect(0, j, w, 2);
  });
  const seat: Surf = { c: 0x1e1e20, r: 0.35 };
  B.sub(x, y, z, 0, (o) => {
    o.box(seat, -0.5, 0.38, -2, 0.5, 0.45, 2);
    o.quad({ c: 0xffffff, p: P.sign, r: 0.35 }, [0.45, 0.455, 1.8], [0.45, 0.455, -1.8], [0.05, 0.455, -1.8], [0.05, 0.455, 1.8], uv);
    o.quad({ c: 0xffffff, p: P.sign, r: 0.35 }, [-0.45, 0.455, -1.8], [-0.45, 0.455, 1.8], [-0.05, 0.455, 1.8], [-0.05, 0.455, -1.8], uv);
    for (let k = -2; k <= 2; k += 0.8) { o.pipe(M.chrome, [[-0.45, 0, k], [-0.45, 0.62, k], [-0.38, 0.68, k], [0.38, 0.68, k], [0.45, 0.62, k], [0.45, 0, k]], 0.022, 5); }
  });
  B.walk.solid(x - 0.5, y - 0.2, z - 2, x + 0.5, y + 0.9, z + 2);
  for (const k of [-1.6, 0, 1.6]) { g.spots.push({ p: [x + 0.25, y, z + k], h: FW, pose: 'sit', seat: 0.45 }); g.spots.push({ p: [x - 0.25, y, z + k], h: FE, pose: 'sit', seat: 0.45 }); }
}
