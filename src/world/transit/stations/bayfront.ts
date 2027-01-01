/** Bayfront interchange: B1 concourse over two stacked cross-platform islands (B2 southbound, B3 northbound). */
import { Build, M, type Group } from '../kit/build';
import { enclosureBoards, endBoard, galleryBoards } from './bayfront/baked/gallery';
import { Marks, finishMarks } from '../kit/baked/marks';
import type { Atlas, Dir } from '../kit/atlas';
import { P, type Surf, type V3 } from '../kit/mesh';
import type { Platform } from '../kit/signs';
import { serviceCentre } from '../kit/furnish';
import { barriers, bevelColumn, bins, extinguisher, grille, hatch, notice, queuePosts, rodCamera, serviceDoor, umbrellaBags, wallServices, wetFloor } from '../kit/fixtures';
import type { Network } from '../network';
import type { Rect } from '../walk';
import { Rng } from '../../../core/rng';
import { B1, B2, B3, LIP, MASSES, SHAFTS, SLOPE, XA, XB, bfFrame } from './bayfront-site';
import type { StationDef } from './types';
import { bloomUV, rainbowUV } from './bayfront/art';
import { FE, FW, LIGHT, PI, Q, S, WARM, bench, caution, downlight, exitLampAt, glow, go, guardRail, guide, hang, inR, lights, paintF, poster, print, screens, service, stand, way } from './bayfront/common';
import { SHOP_W, atm, beam, cardVending, closedExit, counterDetail, doubleDoor, fins, lift, shop, totem } from './bayfront/fittings';
import { AMBER, BLUE, artLabel, directory, exitWall, goSign, label, liftPlate, mallBack, standMap, wayH, waySign, type Go, type Head, type Way } from './bayfront/signs';
import { F as CF } from './bayfront/concourse/finish';
import { gateHall, gateSigns, ticketMachines } from './bayfront/concourse/gates';
import { OPENINGS, clearColumns, rotunda } from './bayfront/concourse/rotunda';
import { balustrade, shipMural, walkway } from './bayfront/concourse/walkway';

const R = 6.5 / SLOPE;
const TX = 9.8, E = TX - 1.82, HALF = 38.5, D = 51, TUNNEL = 260;
const C1 = B1 + 3.9, LOW = 3.6, WEST = -11.6, EAST = 8;
/** Edges of the double-height void. */
const VW = -4.7, VE = 4.9;
const AMB: V3 = [0.36, 0.36, 0.37];
/** Opening in the upper floor for a bank rising along `dir`. */
const hole = (r: Rect, dir: number, len = 8): Rect => (dir > 0 ? [r[0], r[3] - len, r[2], r[3]] : [r[0], r[1], r[2], r[1] + len]);

export function* buildBayfront(A: Atlas, net: Network, ground: number, door: (i: number) => number): Generator<void, StationDef> {
  const f = bfFrame(ground), B = new Build(f, A, 1.3), st = net.stations.get('bayfront')!;
  const W = B.walk, K = B.bakes, rng = new Rng('bayfront');
  // Geometry the baked hall replaces when its assets are present.
  const ONLY_BAKED = 'bakedOnly', X = new Marks(B, { id: 'b2', manifest: 'bayfront/hall.json', signs: ONLY_BAKED, keep: [66] }), shell = <T>(fn: () => T) => X.mark({ kind: 'shell' }, fn), top = <T>(fn: () => T) => X.mark({ kind: 'ceiling' }, fn);
  const Y = new Marks(B, { id: 'b3', manifest: 'bayfront-b3/hall.json', signs: 'bakedOnlyB3', keep: [66] });
  const bank = (id: string, x: number, z: number, y0: number, y1: number, dir: 1 | -1, lanes: ('u' | 'd' | 's')[]) => X.mark({ kind: 'bank', id, x, z, y0, y1, dir, lanes }, () => B.bank(x, z, y0, y1, dir, lanes, gEsc));
  const grab = (x: number, y: number, z0: number, z1: number) => X.mark({ kind: 'guardRail', x, y, z0, z1 }, () => guardRail(B, x, y, z0, z1));
  const path = (ax: number, az: number, bx: number, bz: number, y: number) => X.mark({ kind: 'guide', a: [ax, az], b: [bx, bz], y }, () => guide(B, ax, az, bx, bz, y));
  K.gain = 5.6; K.contrast = 1; K.defaultAmb = [0.5, 0.5, 0.5];
  K.look = { exposure: 0.82, ambient: 0.35, direct: 1.3, shadow: 0.65, balance: 1.15, green: 0.5 };
  const grp = (id: string, level: string, share: number, style = 'commuter'): Group => { const g: Group = { id, level, share, spots: [], paths: [], areas: [], style }; B.groups.push(g); return g; };
  const gUp = grp('upper', 'B2', 0.3), gLo = grp('lower', 'B3', 0.22), gCon = grp('concourse', 'B1', 0.32, 'mixed'), gEsc = grp('escalators', 'all', 0.14);

  // Lower end of each flight, from north to south.
  const U2 = -31, LZ = -23.5, S1 = 1.5, L1 = S1 - R, STAND = 11, U1 = 16, L2 = 45;
  const well: Rect = [VW, S1 - R, VE, U1 + R];
  const [, N0, , S0] = well;

  const zLo = K.zone(-TX - 3, B3 - 1.6, -D - 0.3, TX + 3, B3 + LOW + 0.03, D + 0.3, AMB);
  const zStair = K.zone(-5, B3 + LOW, -D, 5, B2 - 0.05, D, AMB); Object.assign(K.zones[zStair], { share: zLo, corners: false });
  const zMain = K.zone(-40, B1 - 0.3, -130, 80, 2, 100, AMB); K.zones[zMain].corners = false;
  const zMid = K.zone(-TX - 3, B2 - 1.6, -D - 0.3, TX + 3, B1 - 0.3, D + 0.3, AMB); Object.assign(K.zones[zMid], { share: zMain, corners: false });

  // ---------- destinations ----------
  const destS = net.route('DTL_MAIN:0')!.mainHead, destN = net.route('DTL_MAIN:1')!.mainHead;
  const codeOf = (name: string) => net.line('DTL')!.stations.find(([id]) => net.stations.get(id)?.name === name)?.[1] ?? 'DT35';
  const head = (letter: string, route: string, code: string, dest: string, next: string, toward: 'l' | 'r', codes: string[], to: string): Head => {
    const d = code.startsWith('DT');
    const p: Platform = { letter, code, dest, next, toward, st, color: d ? BLUE : AMBER, lineName: d ? 'Downtown Line' : 'Circle Line' };
    return { p, route, codes, to, via: !d };
  };
  const hA = head('A', 'DTL_MAIN:0', 'DT16', destS, 'downtown', 'l', [codeOf(destS)], destS);
  const hB = head('B', 'CCL:1', 'CC34', 'Clockwise', 'marina-bay', 'r', ['CC33'], 'Marina Bay');
  const hC = head('C', 'DTL_MAIN:1', 'DT16', destN, 'promenade', 'r', [codeOf(destN)], destN);
  const hD = head('D', 'CCL:0', 'CC34', 'Anticlockwise', 'promenade', 'l', ['CC4'], 'Promenade');
  const to = (d: Dir, ...hs: Head[]): Go[] => hs.map((H) => ({ d, H }));
  const out = (d: Dir, ex: string): Way => ({ d, t: 'Way out', ex });
  const trains: Way = { d: 'u', t: 'Trains' };

  // ---------- circulation ----------
  B.chunk('core');
  const u1 = bank('u1', 0, U1, B2, B1, 1, ['d', 'd', 'u', 'u']);
  const s1 = bank('s1', 0, S1, B2, B1, -1, ['s']);
  // Escalators to B3 flank the central stair and descend beneath its line.
  const l1 = bank('l1', -2.15, L1, B3, B2, 1, ['u']), l3 = bank('l3', 2.15, L1, B3, B2, 1, ['d']);
  const clad: Surf = { c: 0xa4a6a6, p: Q.wall, r: 0.32, m: 0.3 };
  Y.mark({ kind: 'block', x: 3.02, inner: 1.3, y: B3, z0: L1, z1: S1 }, () => {
    B.block(clad, -1.3, B3, L1 + 0.4, 1.3, B3 + LOW, S1);
    B.o.box(S.frost, -1.31, B3 + 2.7, L1 + 0.39, 1.31, B3 + LOW, S1, 'yY');
    B.o.box(M.skirt, -1.31, B3, L1 + 0.39, 1.31, B3 + 0.12, S1, 'y');
    B.onWall(standMap(A, 0), -0.5, B3 + 1.5, L1 + 0.4, 0.7, 1.27, PI, glow(0.5)); B.onWall(directory(A), 0.5, B3 + 1.5, L1 + 0.4, 0.76, 1.27, PI, glow(0.5));
    // clad the space beneath both flights
    for (const s of [-1, 1]) {
      const x = s * 3.02;
      B.vquad(clad, x, L1 + 2.2, B3, B3 + 0.3, L1 + 7.6, B3, B3 + LOW, s);
      B.vquad(clad, x, L1 + 7.6, B3, B3 + LOW, S1, B3, B3 + LOW, s);
      B.o.box(M.skirt, x - 0.01, B3, L1 + 2.2, x + 0.01, B3 + 0.12, S1, 'y');
      B.onWall(liftPlate(A, s > 0 ? 'l' : 'r'), x, B3 + 1.6, S1 - 2.4, 0.4, 0.8, s * FE, print, 0);
    }
    serviceDoor(B, 3.02, B3, S1 - 1.0, FE); grille(B, -3.02, B3 + 0.7, S1 - 1.1, FW, 1.4, 0.7); grille(B, -3.02, B3 + 2.6, S1 - 1.1, FW, 1.4, 0.6);
    B.o.wall(clad, -3.02, S1, 3.02, S1, B3, B3 + LOW);
    B.o.box(M.skirt, -3.02, B3, S1, 3.02, B3 + 0.12, S1 + 0.015, 'y');
    K.block(-3.02, B3, L1 + 5, 3.02, B3 + LOW, S1);
    doubleDoor(B, -1.4, B3, S1, 0, false); grille(B, -1.4, B3 + 2.95, S1, 0, 1.8, 0.5);
    wallServices(B, 1.3, B3, S1, 0, 0); B.onWall(standMap(A, 1), 2.5, B3 + 1.5, S1, 0.6, 1.09, 0, print);
    grille(B, 1.4, B3 + 3.0, S1, 0, 2.2, 0.4);
  });
  const l2 = bank('l2', 0, L2, B3, B2, -1, ['d', 'u']);
  const u2 = bank('u2', 0, U2, B2, B1, -1, ['u', 's', 'd']);
  lift(B, 0, LZ, [
    { id: 'lift3', y: B3, name: 'Platforms C & D', ceil: B3 + LOW, sign: goSign(A, to('u', hA, hB)) },
    { id: 'lift2', y: B2, name: 'Platforms A & B', ceil: B2 + LOW, sign: goSign(A, to('d', hC, hD)) },
    { id: 'lift1', y: B1, name: 'Concourse', ceil: C1, sign: goSign(A, to('d', hA, hC)) },
  ], C1, (fn) => X.mark({ kind: 'lift', x: 0, z: LZ }, fn), (fn) => Y.mark({ kind: 'lift', x: 0, y: B3, z: LZ }, fn));
  yield;

  // ---------- platforms ----------
  const l2h = hole(l2, -1), lowerHoles = [hole(l1, 1), hole(l3, 1), l2h], upperHoles = [hole(u2, -1)];

  const trough = (h: Rect, y: number) => {
    const a = y + LOW, b = y + 6.5;
    B.vquad(S.soffit, h[0], h[1], a, b, h[3], a, b, 1); B.vquad(S.soffit, h[2], h[1], a, b, h[3], a, b, -1);
    if (h === l2h || h === upperHoles[0]) B.o.panel(S.soffit, (h[0] + h[2]) / 2, (a + b) / 2, h[3], h[2] - h[0], b - a, PI);
    else B.o.panel(S.soffit, (h[0] + h[2]) / 2, (a + b) / 2, h[1], h[2] - h[0], b - a, 0);
    K.light(B.zone, [(h[0] + h[2]) / 2, b - 0.2, (h[1] + h[3]) / 2], null, 3, LIGHT, 8);
  };
  const deck = (y: number, floorHoles: Rect[], ceilHoles: Rect[]) => {
    const sh = y === B2 ? shell : <T>(fn: () => T) => Y.mark(null, fn), tp = y === B2 ? top : sh;
    sh(() => B.slab(S.floor, -E, -D, E, D, y, floorHoles));
    W.flat(-E, -D, E, D, y, y + LOW, 'marble', floorHoles);
    for (const h of floorHoles) sh(() => B.guard(h, y, h === l2h ? -1 : 1, 1.2));
    for (const h of ceilHoles) if (h !== well) sh(() => trough(h, y));
    sh(() => B.slab(S.platCeil, -E, -D, E, D, y + LOW, ceilHoles, true));
    const free = (x: number, z: number) => !ceilHoles.some((h) => inR(h, x, z, 0.5));
    let n = y < B2 ? 3 : 0;
    for (let z = -48.6; z < D - 1; z += 4.8) for (const x of [-4.0, -1.8, 1.8, 4.0]) {
      if (!free(x, z)) continue;
      tp(() => downlight(B, x, y + LOW, z, y < B2 ? 1.5 : 1.8, 8));
      n++;
      const cx = x * 0.72, cz = z + 2.4;
      if (free(cx, cz)) tp(() => { if (n % 13 === 5) hatch(B, cx, y + LOW, cz); else service(B, cx, y + LOW, cz, n); });
      if (Math.abs(x) > 3 && n % 5 === 0 && Math.abs(z) < HALF - 3) tp(() => rodCamera(B, Math.sign(x) * 6.0, y + LOW, z + 1.2, (z > 0 ? PI : 0) + Math.sign(x) * 0.3, 0.3));
    }
    for (const s of [-1, 1]) {
      const z0 = Math.min(s * HALF, s * D), z1 = Math.max(s * HALF, s * D), face = s > 0 ? PI : 0;
      sh(() => B.room(-E, z0, E, z1, y, y + LOW, s > 0 ? { n: [[-E, E]] } : { s: [[-E, E]] }, S.wall));
      for (const x of [-5.6, 5.6]) doubleDoor(B, x, y, s * D, face);
      grille(B, 0, y + 3.0, s * D, face, 3, 0.5);
      B.hoseReel(-E, y, s * (HALF + 3), FE); wallServices(B, E, y, s * (HALF + 3), FW, s + 1);
      poster(B, -E, y, s * (HALF + 7), FE, s + 2); poster(B, E, y, s * (HALF + 7), FW, s + 5);
      serviceDoor(B, E, y, s * (HALF + 10.5), FW);
      B.onWall(standMap(A, 1), -0.5, y + 1.5, s * D, 0.8, 1.45, face, glow(0.45)); B.onWall(standMap(A, 2), 0.5, y + 1.5, s * D, 0.8, 1.45, face, glow(0.45));
    }
  };
  const face = (H: Head, side: number, y: number, i: number) =>
    screens(B, { plat: H.p, route: H.route, side, x: side * TX, y, level: y === B2 ? 'B2' : 'B3', dirZ: y === B2 ? 1 : -1 }, H, net, () => door(i), HALF);

  B.chunk('upper'); B.zone = zMid;
  deck(B2, lowerHoles, [well, ...upperHoles]);
  yield;
  X.mark({ kind: 'screens', side: -1 }, () => face(hA, -1, B2, 0)); X.mark({ kind: 'screens', side: 1 }, () => face(hB, 1, B2, 1));
  yield;
  B.chunk('lower'); B.zone = zLo;
  deck(B3, [], lowerHoles);
  yield;
  Y.mark(null, () => { face(hC, -1, B3, 2); face(hD, 1, B3, 3); });
  yield;
  B.chunk('trackUp'); B.zone = zMid; B.track(-TX, -1, B2, TUNNEL, D, HALF); B.track(TX, 1, B2, TUNNEL, D, HALF);
  yield;
  B.chunk('trackLo'); B.zone = zLo; B.track(-TX, -1, B3, TUNNEL, D, HALF); B.track(TX, 1, B3, TUNNEL, D, HALF);
  yield;

  // ---------- platform furnishing ----------
  B.chunk('upper'); B.zone = zMid;
  X.mark({ kind: 'stand', x: 0, y: B2, z: STAND, rot: PI, n: 3 }, () => stand(B, 0, B2, STAND, PI, 3, waySign(A, [out('u', 'AE')], 400)));
  caution(B, 0, B2, 4.8, 0); caution(B, -2.15, B2, U2 + 3.2, 0, 1.0); caution(B, 2.15, B2, S1 + 3.2, 0, 1.0);
  caution(B, 1.7, B2, U1 - 3.2, PI);
  for (const x of [-3.5, 0, 3.5]) grab(x, B2, U1 - 3.0, U1 - 1.95);
  go(B, [{ d: 'l', H: hB }, { d: 'r', H: hA }], 0, B2 + 2.9, S1 - 0.6, PI, C1, [out('u', 'BCD'), { d: 'u', t: 'The Shoppes', i: 'mbs' }]);
  way(B, [out('u', 'AE'), { d: 'u', t: 'Concourse' }], 1.7, B2 + 3.0, U1 - 1.3, PI, C1, undefined, 2.2);
  way(B, [out('u', 'BCD')], -0.9, B2 + 2.7, U2 + 2.6, 0, B2 + LOW, undefined, 2.0);
  go(B, to('d', hC, hD), 2.4, B2 + 2.75, S1 + 2.8, 0, C1, [{ d: 'l', H: hA }, { d: 'r', H: hB }], 1.6);
  exitLampAt(B, -3.8, B2 + 2.9, -20, 0, B2 + LOW); exitLampAt(B, 3.8, B2 + 2.9, 36, PI, B2 + LOW);
  path(0, LZ + 1.7, 0, LZ + 4.5, B2); path(-5.6, LZ + 4.5, 5.6, LZ + 4.5, B2);
  B.chunk('lower'); B.zone = zLo;
  go(B, to('u', hA, hB), -1.6, B3 + 2.55, L1 - 3.0, PI, B3 + LOW, [{ d: 'l', H: hC }, { d: 'r', H: hD }], 1.6);
  way(B, [out('u', 'BCD')], 1.4, B3 + 2.75, L1 - 3.0, PI, B3 + LOW, undefined, 1.9);
  go(B, to('u', hA, hB), 0.85, B3 + 2.55, L2 + 2.8, 0, B3 + LOW, [{ d: 'l', H: hD }, { d: 'r', H: hC }], 1.6);
  Y.mark({ kind: 'stand', x: 0, y: B3, z: -30, rot: PI, n: 3, head: false }, () => stand(B, 0, B3, -30, PI));
  caution(B, -2.15, B3, L1 - 3.2, PI, 1.0); caution(B, 0.85, B3, L2 + 3.2, 0, 1.0);
  for (const x of [-3.1, -1.2]) Y.mark({ kind: 'guardRail', x, y: B3, z0: L1 - 3.0, z1: L1 - 1.95 }, () => guardRail(B, x, B3, L1 - 3.0, L1 - 1.95));
  exitLampAt(B, 3.8, B3 + 2.9, 20, PI, B3 + LOW); exitLampAt(B, -3.8, B3 + 2.9, -36, 0, B3 + LOW);
  for (const [ax, az, bx, bz] of [[0, LZ + 1.7, 0, LZ + 4.5], [-5.6, LZ + 4.5, 5.6, LZ + 4.5]]) Y.mark({ kind: 'guide', a: [ax, az], b: [bx, bz], y: B3 }, () => guide(B, ax, az, bx, bz, B3));
  for (const [y, g, ch, free] of [[B2, gUp, 'upper', [-45, -15, 46]], [B3, gLo, 'lower', [10, 16, 28, -40]]] as [number, Group, string, number[]][]) {
    B.chunk(ch);
    for (const z of free) { if (y === B2) X.mark({ kind: 'bench', x: 0, y, z, rot: FE }, () => bench(B, 0, y, z, FE, g)); else Y.mark({ kind: 'bench', x: 0, y, z, rot: FE }, () => bench(B, 0, y, z, FE, g)); g.areas.push({ r: [-3.5, z - 4, 3.5, z + 4], y }); }
    for (const F of B.faces) if (F.y === y) for (const d of F.doors) for (const k of [-1, 1, 1]) {
      const q = rng.range(1.4, 2.6);
      g.spots.push({ p: [F.psdX - F.side * q, y, d + k * rng.range(0.95, 1.35)], h: F.side > 0 ? FW : FE, pose: rng.chance(0.3) ? 'phone' : 'wait' });
    }
    for (const x of [-4.4, 4.4]) g.paths.push({ pts: [[x, y, -30], [x, y, 30]], width: 1.2, both: true });
  }

  // ---------- the void ----------
  B.chunk('core'); B.zone = zMain;
  const frit: Surf = { c: 0x7a8684, p: Q.frit, r: 0.3 };
  const fascia = (ax: number, az: number, bx: number, bz: number) => {
    shell(() => {
      B.o.wall(frit, ax, az, bx, bz, B2 + LOW, B1);
      const t = B.o.tess; B.o.tess = 0;
      for (const y of [B2 + LOW, B1 - 0.06]) B.o.box(S.steel, Math.min(ax, bx) - 0.03, y, Math.min(az, bz) - 0.03, Math.max(ax, bx) + 0.03, y + 0.06, Math.max(az, bz) + 0.03);
      B.o.tess = t;
    });
  };
  fascia(VW, S0, VW, N0); fascia(VE, N0, VE, S0); fascia(VW, N0, VE, N0); fascia(VE, S0, VW, S0);
  balustrade(B, VW, N0, VW, S0, B1);
  balustrade(B, VW, N0, s1[0], N0, B1); balustrade(B, s1[2], N0, VE, N0, B1);
  balustrade(B, VW, S0, u1[0], S0, B1); balustrade(B, u1[2], S0, VE, S0, B1);
  // close the returns beside the eastern flank
  B.wallRun(VE, S0, EAST, S0, B1, C1, S.wall); B.wallRun(EAST, N0, VE, N0, B1, C1, S.wall);
  // solid eastern flank with a glazed band
  shell(() => B.wallRun(VE, N0, VE, S0, B1, C1, S.wall));
  B.onWall(standMap(A, 0), 5.9, B1 + 1.5, S0, 0.8, 1.45, 0, glow(0.5)); B.onWall(directory(A), 6.95, B1 + 1.5, S0, 0.87, 1.45, 0, glow(0.5));
  const glaze: Surf = { c: 0x2c3236, p: P.glassDark, r: 0.15, m: 0.2 };
  shell(() => {
    B.vquad(glaze, VE - 0.015, N0, B1 + 0.5, B1 + 2.1, S0, B1 + 0.5, B1 + 2.1, -1);
    B.sub(0, 0, 0, 0, (o) => { for (let z = N0; z <= S0; z += (S0 - N0) / 16) o.box(S.steel, VE - 0.05, B1 + 0.5, z - 0.025, VE, B1 + 2.1, z + 0.025); });
  });
  B.chunk(ONLY_BAKED); enclosureBoards(B, 3.4, B2, U1 + R, to('d', hC, hD));
  const gallery = galleryBoards(B, EAST - 0.16, B1, N0, S0, to('d', hA, hB)); B.chunk('core');
  // slotted ceiling and light reaching the platform
  for (let z = N0 + 3, i = 0; z < S0 - 1; z += 6, i++) {
    beam(B, WEST, VE, z, C1, 1.7, VW, top);
    K.light(zMain, [VW + 1, B1 + 0.5, z], [VE - 1, B1 + 0.5, z], 5.4, LIGHT, 13, 0.45);
    top(() => { for (const x of [-2.4, 2.4]) downlight(B, x, C1, z + 3, 2.4, 9); });
    service(B, -7 + (i % 2) * 1.5, C1, z + 3, i * 2);
  }
  yield;

  // ---------- paid concourse ----------
  B.chunk('concourse'); B.zone = zMain;
  const GN = -50, GS = 50, HC = C1 - B1;
  const hall = (x0: number, z0: number, x1: number, z1: number, open: Parameters<Build['room']>[6], o: { floor?: Surf; wall?: Surf; ceil?: Surf; at?: [number, number]; h?: number; holes?: Rect[]; dark?: boolean } = {}) => {
    const top = B1 + (o.h ?? HC);
    B.slab(o.floor ?? S.floor, x0, z0, x1, z1, B1, o.holes ?? [], false, o.at);
    B.slab(o.ceil ?? S.ceil, x0, z0, x1, z1, top, [], true);
    W.flat(x0, z0, x1, z1, B1, top, 'marble', o.holes ?? []);
    B.room(x0, z0, x1, z1, B1, top, open, o.wall ?? S.wall);
    if (!o.dark) lights(B, [x0, z0, x1, z1], top, 4.2, 4.5, 2.8);
  };
  const col = (x: number, z: number, w: number, d: number) => bevelColumn(B, x, B1, z, w, d, HC, S.pier);
  const onWallWay = (rows: Way[], x: number, y: number, z: number, rot: number, w = 2.6) => B.onWall(waySign(A, rows), x, y, z, w, wayH(rows.length, w), rot, glow(0.6), 0.02);
  hall(WEST, GN, EAST, GS, { n: [[WEST, EAST]], s: [[WEST, EAST]], e: [[N0, S0]] }, { holes: [well, ...upperHoles], dark: true });
  for (const h of upperHoles) B.guard(h, B1, -1, 1.0);
  for (const [a, b] of [[GN, N0], [S0, GS]]) {
    const slots: number[] = []; for (let z = a + 5; z < b - 3; z += 7.5) { beam(B, WEST, EAST, z, C1, 2.0); slots.push(z); }
    const clear = (_x: number, z: number) => slots.some((c) => Math.abs(z - c) < 1);
    lights(B, [WEST, a, VW, b], C1, 4.4, 5, 1.6, clear); lights(B, [VW, a, EAST, b], C1, 4.2, 5, 1.8, clear);
  }
  // "When the Ship Comes In" along the west wall of the open walkway
  const ART0 = -11.2, artEnd = shipMural(B, WEST, B1, ART0);
  B.onWall(artLabel(A), WEST, B1 + 1.5, artEnd + 1.2, 0.48, 0.6, FE, print, 0.01);
  walkway(B, { west: WEST, edge: VW, y: B1, ceil: C1 });
  guide(B, -7.4, GN + 5, -7.4, GS - 5, B1);
  col(VW - 0.9, S0 - 17, 1.0, 1.6);
  B.onWall(liftPlate(A, 'l'), VW - 0.9, B1 + 1.7, S0 - 17 + 0.8, 0.4, 0.8, 0, print, 0);
  for (const z of [-28, 38]) col(4.2, z, 1.1, 1.4);
  poster(B, EAST, B1, -40, FW, 2); poster(B, EAST, B1, -16, FW, 7); poster(B, EAST, B1, 38, FW, 1); poster(B, WEST, B1, -30, FE, 4);
  doubleDoor(B, EAST, B1, -22, FW); doubleDoor(B, WEST, B1, 36, FE, false);
  wallServices(B, EAST, B1, -32, FW, 1); wallServices(B, WEST, B1, -22, FE, 2); wallServices(B, EAST, B1, 33, FW, 0);
  const down = to('u', hA, hC);
  way(B, [out('u', 'AE'), { d: 'u', t: 'Sands Expo', i: 'mbs' }], -8.6, B1 + 2.6, 12, PI, C1, [out('u', 'BCD'), { d: 'u', t: 'Gardens by the Bay', i: 'garden' }], 2.3);
  way(B, [out('u', 'AE')], -8.6, B1 + 2.7, 30, PI, C1, [{ d: 'u', t: 'Marina Bay Sands', i: 'mbs' }]);
  go(B, down, -1.7, B1 + 2.6, S0 + 2.6, 0, C1, [out('u', 'AE'), { ...out('r', 'BCD'), rule: true }], 2.0);
  go(B, to('u', hB, hD), 1.7, B1 + 2.6, S0 + 2.6, 0, C1, [out('u', 'AE'), { ...out('r', 'BCD'), rule: true }], 2.0);
  go(B, down, 0, B1 + 2.6, N0 - 1.2, PI, C1, [out('u', 'BCD'), { ...out('l', 'AE'), rule: true }]);
  go(B, down, 1.5, B1 + 2.6, u2[1] - 2.4, PI, C1, [out('u', 'BCD'), { d: 'u', t: 'The Shoppes', i: 'mbs' }]);
  caution(B, -1.7, B1, S0 + 3.2, 0); caution(B, 2.15, B1, u2[1] - 3.2, PI, 1.0);
  for (const x of [-3.5, 0, 3.5]) guardRail(B, x, B1, S0 + 1.95, S0 + 3.0);
  gCon.paths.push({ pts: [[-7.4, B1, -30], [-7.4, B1, 35]], width: 1.2, both: true }, { pts: [[-9.4, B1, -44], [-9.4, B1, 44]], width: 1.5, both: true });
  for (let i = 0; i < 6; i++) gCon.spots.push({ p: [WEST + rng.range(1.0, 1.4), B1, ART0 + 2 + i * 6.5 + rng.range(0, 3)], h: FE, pose: i % 2 ? 'look' : 'photo' });
  for (let i = 0; i < 6; i++) gCon.spots.push({ p: [VW - 0.55, B1, N0 + 4 + i * 2 + (i > 2 ? 14 : 0)], h: FW, pose: i % 3 ? 'look' : 'photo' });
  yield;

  // gate lines
  for (const [z, into] of [[GN, 1], [GS, -1]] as [number, 1 | -1][]) {
    serviceCentre(B, WEST, z - 3.4, -7.4, z + 3.4, B1, C1); counterDetail(B, -7.4, B1, z);
    const [a, b] = B.gateRow(-0.6, B1, z, 10, into);
    B.rail(-7.4, z, a, z, B1, 'steel'); B.rail(b, z, EAST, z, B1);
    fins(B, -7.3, EAST, z, C1, 1.6, into > 0 ? 2.0 : 2.6);
    const back = into > 0 ? [out('u', 'BCD'), { d: 'u' as Dir, i: 'mbs' as const, t: 'The Shoppes' }] : [out('u', 'AE'), { d: 'u' as Dir, t: 'Bayfront Avenue' }];
    const line = { z, into, y: B1, ceil: C1, a, b, west: WEST, east: EAST, back, g: gCon };
    gateSigns(B, line); gateHall(B, line, into > 0 ? -17 : -15, into > 0 ? 15 : 11);
    gCon.spots.push({ p: [-10.2, B1, z - into * 4.0], h: into > 0 ? PI : 0, pose: 'talk' });
  }

  // ---------- north concourse (exits B, C, D) ----------
  const NW = -17, NE = 15, NN = -106, RC: [number, number] = [-1, -82];
  const PB: [number, number] = [XB.back - 6.5, XB.back], PM = (PB[0] + PB[1]) / 2;
  const SX = 3.8;
  hall(NW, NN, NE, GN, { n: [OPENINGS.d, [SX - SHOP_W / 2, SX + SHOP_W / 2, HC]], w: [OPENINGS.c], s: [OPENINGS.office, [WEST, EAST]], e: [[PB[0], PB[1], 3.2]] }, { floor: CF.floor, at: RC, dark: true });
  rotunda(B, { west: NW, east: NE, north: NN, y: B1, ceil: C1, c: RC, g: gCon });
  lights(B, [NW, NN, NE, GN], C1, 4.5, 4.5, 3.4, (x, z) => Math.hypot(x - RC[0], z - RC[1]) < 9.3 || Math.abs(z + 67) < 1.6 || Math.abs(z + 99) < 1.6);
  shop(B, SX, B1, NN, 0, HC);
  // beside exit C: teal board, extinguisher and service door
  B.onWall(exitWall(A, 'C', 'u', 'Marina Bay Sands', 'Shoppes / Theatres / Museum', 'Hotel / SkyPark'), NW, B1 + 2.75, -101.3, 3.0, 0.75, FE, glow(0.45), 0.01);
  extinguisher(B, NW, B1, -100.6, FE); notice(B, 'evac', NW, B1 + 1.9, -101.4, FE, 0.42); serviceDoor(B, NW, B1, -103.6, FE);
  queuePosts(B, NW + 3.5, -104.5, NW + 3.5, -102.5, B1, 3, paintF(0xc8a020));
  for (const z of [-94.5, -98, -101.5]) K.light(zMain, [NW + 2.2, C1 - 0.5, z], null, 2.4, LIGHT, 7, 0.5);
  atm(B, 10.5, B1, NN, 0); cardVending(B, 12.3, B1, NN, 0);
  B.onWall(exitWall(A, 'B', 'l', 'Gardens by the Bay', 'Bayfront Avenue', 'Bus stop / Taxi stand'), NE, B1 + 2.7, -88.8, 2.6, 0.65, FW, glow(0.45), 0.01);
  totem(B, -10, B1, -61, 0);
  serviceDoor(B, -14, B1, NN, 0); wallServices(B, NE, B1, -102, FW, 2);
  B.onWall(standMap(A, 0), NW, B1 + 1.5, -81.5, 0.85, 1.55, FE, glow(0.45));
  fins(B, NW, NE, -67, C1, 1.2, 3.4); fins(B, NW, NE, -99, C1, 1.2, 3.4);
  way(B, [{ d: 'ul', ex: 'CD', t: 'Marina Bay Sands', i: 'mbs' }, { t: 'The Shoppes / Hotel' }, { d: 'r', ex: 'B', t: 'Gardens by the Bay', i: 'garden', rule: true }], -1, B1 + 2.55, -64, 0, C1, [trains, { d: 'u', t: 'Passenger Service', i: 'svc' }, { d: 'u', t: 'Lift', i: 'lift' }], 2.6);
  way(B, [{ d: 'u', ex: 'B', t: 'Bayfront Avenue' }, { d: 'u', t: 'Gardens by the Bay', i: 'garden' }], 14.6, B1 + 2.68, PM + 1.4, FW, C1, [trains, { d: 'u', ex: 'CD', t: 'The Shoppes' }], 2.8);
  // dark portal around the passage to exit B
  B.sub(NE, B1, PM, FW, (o) => {
    const h = 3.25, k = paintF(0x3a3c40, 0.5, 0.3);
    o.box(k, -h - 0.16, 0, -0.3, -h + 0.02, 3.36, 0.05, 'y'); o.box(k, h - 0.02, 0, -0.3, h + 0.16, 3.36, 0.05, 'y'); o.box(k, -h - 0.16, 3.18, -0.3, h + 0.16, 3.36, 0.05);
  });
  B.onWall(liftPlate(A, 'l'), NE, B1 + 1.6, PB[0] - 0.8, 0.45, 0.9, FW, print, 0);
  guide(B, NE - 8, -94, NE, -94, B1);
  wetFloor(B, -13.5, B1, -84, 0.6);
  gCon.areas.push({ r: [-8, -88, 6, -76], y: B1 }, { r: [-12, -68, 10, -58], y: B1 }); clearColumns(gCon);
  gCon.paths.push({ pts: [[-7, B1, NN + 1], [-5, B1, -90], [-5, B1, -60], [-6, B1, -54]], width: 2, both: true },
    { pts: [[NW + 1, B1, -96], [2, B1, -88], [12, B1, -94], [XB.x - 1, B1, XB.back - 3]], width: 2, both: true });
  yield;

  // ---------- south concourse (exits A, E) ----------
  const SW = -15, SE = 11, SS = XA.back + 2, CH = 3.3;
  const PA: [number, number] = [XA.back - 5.5, XA.back];
  hall(SW, GS, SE, SS, { n: [[WEST, EAST]], e: [[PA[0], PA[1], CH]], s: [[-8, 0, 3.1]] }, { dark: true });
  lights(B, [SW, GS, SE, SS], C1, 4.2, 4.5, 2.4, (_x, z) => [58, 70, 82].some((c) => Math.abs(z - c) < 1.5));
  fins(B, SW, SE, 70, C1); fins(B, SW, SE, 82, C1, 1.0); fins(B, SW, SE, 58, C1, 1.0);
  for (const z of [62, 78]) for (const x of [-7, 4]) col(x, z, 1.2, 1.2);
  B.onWall(liftPlate(A, 'u'), 4, B1 + 1.7, 77.4, 0.4, 0.8, PI, print, 0); notice(B, 'cctv', -7, B1 + 1.6, 61.4, PI);
  closedExit(B, -4, B1, SS, PI, 8);
  barriers(B, -7.5, SS - 0.6, -0.5, SS - 0.6, B1);
  B.onWall(exitWall(A, 'E', 'u', 'Sands Expo', 'Convention Centre', 'Bayfront Avenue'), -11.5, B1 + 2.7, SS, 3.0, 0.75, PI, glow(0.45), 0.01);
  doubleDoor(B, 6, B1, SS, PI); wallServices(B, 3, B1, SS, PI, 1); grille(B, -11.5, B1 + 0.7, SS, PI, 2, 0.7);
  ticketMachines(B, SE, B1, 62, FW, 3); ticketMachines(B, SW, B1, 60, FE, 2);
  cardVending(B, SW, B1, 64.5, FE); atm(B, SW, B1, 66.2, FE); totem(B, 6, B1, 70, PI);
  for (let i = 0; i < 3; i++) poster(B, SW, B1, 70 + i * 2.2, FE, i + 3);
  poster(B, SE, B1, 70, FW, 0); poster(B, SE, B1, 72.2, FW, 6);
  wallServices(B, SE, B1, 76, FW, 2); serviceDoor(B, SW, B1, 84, FE); doubleDoor(B, SW, B1, 55, FE, false);
  B.onWall(standMap(A, 0), SE, B1 + 1.5, 78.3, 0.85, 1.55, FW, glow(0.45)); B.onWall(directory(A), SW, B1 + 1.5, 80, 0.9, 1.5, FE, glow(0.45));
  B.onWall(exitWall(A, 'A', 'r', 'Bayfront Avenue', 'Bus stop / Taxi stand', 'Marina Bay Sands'), SE, B1 + 2.75, PA[0] - 1.9, 2.6, 0.65, FW, glow(0.45), 0.01);
  guide(B, 2, 56, 2, 85.5, B1); guide(B, 2, 85.5, XA.x0, 85.5, B1);
  way(B, [{ d: 'ul', ex: 'A', t: 'Bayfront Avenue' }, { d: 'u', ex: 'E', t: 'Sands Expo', i: 'mbs' }], -1.5, B1 + 2.65, 64, PI, C1, [trains, { d: 'u', t: 'Passenger Service', i: 'svc' }], 2.5);
  way(B, [out('u', 'A')], 8.5, B1 + 2.75, (PA[0] + PA[1]) / 2, FW, C1, [trains], 2.2);
  gCon.areas.push({ r: [-5, 58, 2, 84], y: B1 });
  gCon.paths.push({ pts: [[-3, B1, 54], [-1.5, B1, 74], [8, B1, PA[0] + 2.5], [XA.x - 1, B1, PA[0] + 2.5]], width: 1.8, both: true });

  // ---------- passages and shafts ----------
  const CHB = 3.2;
  const pale: Surf = { c: 0xccccca, p: Q.wall, r: 0.35, m: 0.1 }, plaster: Surf = { c: 0xb4b4b2, p: P.metalCeil, r: 0.7 };
  hall(NE, PB[0], XB.x0, PB[1], { w: [PB], e: [PB] }, { h: CHB, wall: pale, ceil: plaster, floor: S.tiles, dark: true });
  lights(B, [NE, PB[0], XB.x0, PB[1]], B1 + CHB, 3.2, 3.2, 2.4);
  stand(B, 22, B1, PB[1] - 0.3, PI, 3); umbrellaBags(B, 24.2, B1, PB[1] - 0.3, PI);
  poster(B, 19, B1, PB[1], PI, 7); poster(B, 20, B1, PB[0], 0, 5); B.onWall(liftPlate(A, 'u'), 17, B1 + 1.5, PB[0], 0.5, 1.0, 0, print, 0); poster(B, 27.5, B1, PB[1], PI, 2);
  guide(B, NE, -94, XB.x0, -94, B1);
  // stub of the underpass to the Gardens
  const UB: [number, number] = [PB[0], PB[1]], UE = 62;
  hall(XB.x1, UB[0], UE, UB[1], { w: [UB] }, { h: CHB, dark: true, wall: pale, ceil: plaster, floor: S.tiles });
  const MX = XB.x1 + 3, mural: Surf = { c: 0xc8c8c8, p: Q.art, r: 0.35, e: 0.1 };
  // rainbow mural at the mouth, then mirrors between floral panels under a floating ceiling with lit coves
  const M0 = 44.4;
  B.o.panel(mural, (XB.x1 + 0.4 + M0) / 2, B1 + 1.3, UB[0] + 0.02, M0 - XB.x1 - 0.4, 2.2, 0, rainbowUV);
  for (let x = XB.x1 + 1.5; x < UE; x += 3) for (const z of [UB[0] + 2.1, UB[1] - 2.1]) downlight(B, x, B1 + (x > MX ? 2.95 : CHB), z, 1.05, 6.5);
  const mirror: Surf = { c: 0xc0c4c4, p: Q.mirror, r: 0.6, e: 1 }, cove: Surf = { c: 0xfff0dc, p: Q.trough, e: 3 }, shade = paintF(0x6e6c6a, 0.7);
  B.sub(0, 0, 0, 0, (o) => {
    o.wall(mirror, M0, UB[0] + 0.02, UE, UB[0] + 0.02, B1 + 0.12, B1 + 2.8);
    o.wall(mirror, UE, UB[1] - 0.02, MX, UB[1] - 0.02, B1 + 0.12, B1 + 2.8);
    for (const [z, s] of [[UB[0] + 1.0, -1], [UB[1] - 1.0, 1]]) {
      o.box(cove, MX, B1 + 2.86, z - s * 0.01, UE, B1 + 2.95, z); o.floor(cove, MX, Math.min(z, z - s * 0.3), UE, Math.max(z, z - s * 0.3), B1 + 2.944, true);
    }
    o.box(M.black, M0, B1 + 2.78, UB[0], UE, B1 + 2.82, UB[0] + 0.04); o.box(M.black, MX, B1 + 2.78, UB[1] - 0.04, UE, B1 + 2.82, UB[1]);
  });
  B.o.box(plaster, MX, B1 + 2.95, UB[0] + 1.0, UE, B1 + CHB, UB[1] - 1.0, 'Y');
  B.o.box(shade, MX, B1 + 2.8, UB[0], UE, B1 + 2.86, UB[0] + 1.0, 'Y'); B.o.box(shade, MX, B1 + 2.8, UB[1] - 1.0, UE, B1 + 2.86, UB[1], 'Y');
  B.o.box(shade, MX, B1 + 2.86, UB[0], UE, B1 + CHB, UB[0] + 0.9, 'Yy'); B.o.box(shade, MX, B1 + 2.86, UB[1] - 0.9, UE, B1 + CHB, UB[1], 'Yy');
  for (const z of [UB[0] + 0.6, UB[1] - 0.6]) K.light(zMain, [MX, B1 + 2.6, z], [UE, B1 + 2.6, z], 1.2, WARM, 4, 0.2);
  for (let i = 0, x = 41; x < UE - 1; x += 3.4, i++) for (const k of [0, 1]) {
    if (!k && x < M0 + 0.7) continue;
    B.o.panel(mural, x, B1 + 1.45, k ? UB[1] - 0.03 : UB[0] + 0.03, 1.5, 2.66, k ? PI : 0, bloomUV(i + k * 3));
  }
  B.o.panel(glow(0.45), UE - 0.03, B1 + 1.4, PM, 6.4, 2.4, FW, mallBack(A, 1));
  barriers(B, 43, PM + 0.2, UE - 3, PM + 0.2, B1, paintF(0x8a6aa8, 0.5, 0.2));
  hang(B, label(A, 'Gardens by the Bay', '#1f5a3a', '#fff', 448, 56), XB.x1 + 1.5, B1 + 2.6, PM, 2.8, 0.35, FW, B1 + CHB);
  gCon.paths.push({ pts: [[XB.x + 1, B1, UB[0] + 1.5], [UE - 1, B1, UB[0] + 1.5]], width: 1.2, both: true });

  hall(SE, PA[0], XA.x0, PA[1], { w: [PA], e: [PA] }, { h: CH, wall: pale, ceil: plaster, floor: S.tiles });
  poster(B, 17, B1, PA[1], PI, 2); umbrellaBags(B, 20, B1, PA[1] - 0.3, PI); bins(B, 21.8, B1, PA[0] + 0.3, 0);
  yield;

  const mouths: StationDef['mouths'] = [];
  for (const [x0, z0, x1, z1, h] of MASSES) if (h > 2) W.solid(x0, -0.5, z0, x1, h + 0.5, z1);
  for (const sh of SHAFTS) {
    const ch = 'shaft' + sh.id, open = sh.id === 'A' ? PA : PB, ch2 = sh.id === 'A' ? CH : CHB;
    B.chunk(ch);
    const gS = grp('shaft' + sh.id, ch, 0.05, 'mixed');
    const b = B.bank(sh.x, sh.bottom, B1, 0, -1, ['d', 'u'], gS);
    const Y = (z: number) => -Math.max(0, Math.min(-B1, (z - sh.top) * SLOPE));
    const flatC = B1 + ch2, zs = sh.top - 1.5;
    const sides = (a: number, c: number, top: number) => {
      B.vquad(M.lightWall, sh.x0, a, Y(a) - 0.2, top, c, Y(c) - 0.2, top, 1); B.vquad(M.lightWall, sh.x1, a, Y(a) - 0.2, top, c, Y(c) - 0.2, top, -1);
    };
    const lip = sh.top + LIP, knee = sh.top + (-flatC - 0.1) / SLOPE + LIP;
    sides(zs, sh.top, -0.25); sides(sh.top, lip, -0.25);
    // collar hides the edge of the street cut around the opening
    const collar: Surf = { c: 0x84827e, p: P.stone, r: 0.55 }, lipF: Surf = { c: 0x7c7a76, r: 0.85 };
    B.o.box(collar, sh.x0 - 0.6, -0.3, zs, sh.x0 + 0.03, 0.32, lip, 'y'); B.o.box(collar, sh.x1 - 0.03, -0.3, zs, sh.x1 + 0.6, 0.32, lip, 'y');
    B.o.box(lipF, sh.x0, -0.6, zs - 0.3, sh.x1, 0.0, zs - 0.01);
    B.o.box(collar, sh.x0 - 0.6, -0.3, lip - 0.06, sh.x1 + 0.6, 0.3, lip + 0.6, 'y');
    for (const [x, sg] of [[sh.x0, 1], [sh.x1, -1]]) { B.vquad(M.lightWall, x, lip, Y(lip) - 0.2, -0.1, knee, Y(knee) - 0.2, flatC, sg); }
    sides(knee, sh.bottom, flatC); sides(sh.bottom, open[0], flatC);
    B.slope(M.ceil, sh.x0, sh.x1, lip, -0.1, knee, flatC, true);
    B.o.floor(M.ceil, sh.x0, knee, sh.x1, sh.back, flatC, true);
    for (const x of [-0.9, 0.9]) B.slope(M.strip, sh.x + x - 0.06, sh.x + x + 0.06, lip + 1, -0.72, knee - 1, flatC + 0.58, true);
    B.o.floor(M.floor, sh.x0, sh.bottom, sh.x1, sh.back, B1);
    B.room(sh.x0, open[0], sh.x1, sh.back, B1, flatC, { n: [[sh.x0, sh.x1]], w: [open], e: sh.id === 'B' ? [open] : [] }, M.lightWall);
    W.enclose(sh.x0, zs - 2, sh.x1, open[0], B1, 'xX');
    W.flat(sh.x0, sh.bottom, sh.x1, sh.back, B1, flatC);
    // flanks of the flight
    for (const [a, c] of [[sh.x0, b[0]], [b[2], sh.x1]]) {
      B.slope(M.soffit, a, c, sh.bottom, B1 + 0.3, sh.top, 0.3);
      B.o.box(M.wall, a, 0, zs, c, 0.3, sh.top, 'y');
      B.o.panel(M.wall, (a + c) / 2, B1 + 0.15, sh.bottom, c - a, 0.3, 0);
    }
    B.o.panel(lipF, sh.x, -0.55, zs + 0.02, sh.x1 - sh.x0, 1.35, 0); B.o.floor(lipF, sh.x0, zs, sh.x1, sh.top, -0.6);
    B.slope(M.concrete, sh.x0, sh.x1, sh.top, -0.5, sh.bottom, B1 - 0.5);
    for (let z = sh.top + 2; z < sh.bottom; z += 4) {
      K.light(zMain, [sh.x, Y(z) + 2.6, z], null, 3, WARM, 8, 0.3);
    }
    downlight(B, sh.x, flatC, (open[0] + open[1]) / 2, 2.8, 8);
    if (sh.id === 'A') onWallWay([{ d: 'r', t: 'Trains' }], sh.x, B1 + 2.3, sh.back, PI, 2.8);
    else onWallWay([{ d: 'r', t: 'Trains' }, { d: 'l', t: 'Gardens by the Bay', i: 'garden' }], sh.x, B1 + 2.3, sh.back, PI, 2.8);
    const lx = sh.id === 'A' ? 18.5 : sh.x0 - 4;
    mouths.push({ chunk: ch, r: [sh.x0, zs, sh.x1, lip], lobby: [lx, sh.front - 4, sh.x1 + 1, sh.back + 1] });
    W.flat(lx - 1, sh.front - 5, sh.x1 + 2, sh.back + 2, 0, sh.roof, 'tile', [[sh.x0, sh.top - 1, sh.x1, sh.bottom]]);
    W.solid(sh.x0, -1, zs, b[0], 3, sh.bottom); W.solid(b[2], -1, zs, sh.x1, 3, sh.bottom);
  }

  const shaftDist = (x: number, z: number) => Math.min(...SHAFTS.map((sh) => Math.hypot(Math.max(sh.x0 - x, 0, x - sh.x1), Math.max(sh.top - z, 0, z - (sh.top + LIP + 6)))));
  const depthIn = (x: number, y: number, z: number) => {
    const near = SHAFTS.find((sh) => x > sh.x0 - 0.5 && x < sh.x1 + 0.5 && z > sh.front - 3 && z < sh.top + LIP + 4);
    return near ? Math.max(0, Math.min(1, -y / 4)) : 1;
  };
  K.enclosure = (x, y, z) => 0.75 + 0.25 * depthIn(x, y, z);
  X.layout = {
    B1, B2, B3, C1, LOW, TX, E, HALF, D, VW, VE, WEST, EAST, well, lowerHoles, upperHoles, gallery,
    faces: B.faces.filter((q) => q.y === B2).map((q) => ({ side: q.side, x: q.psdX, doors: q.doors })),
  };
  B.chunk(Y.opt.signs!);
  const boards = [endBoard(B, 0, B3 + 2.95, L2 - R - 0.04, -1, 2.4, to('u', hA, hB))];
  Y.layout = {
    model: 'hall_b3', B2, B3, LOW, TX, E, HALF, D, lowerHoles, boards,
    faces: B.faces.filter((q) => q.y === B3).map((q) => ({ side: q.side, x: q.psdX, y: q.y, doors: q.doors })),
    // The flights themselves belong to the B2 hall; B3 encloses the space beneath them.
    flights: X.parts.filter((q) => q.kind === 'bank' && q.y0 === B3),
  };
  finishMarks(B);
  const view = (p: V3, t: V3, fov = 62) => ({ p, t, fov });
  return {
    id: 'bayfront', build: B, tunnel: TUNNEL, mouths,
    crowdVisible: (level, y) => (level === 'B3' ? y < B2 + 6 : level === 'B2' ? y < 0 : y > B2 - 1),
    probes: [{ at: [0, B1 + 1.7, -82], box: [16, 1.7, 2.2, 26] }, { at: [-2, B1 + 1.7, -56], box: [10, 1.7, 2.2, 20] }, { at: [-2, B1 + 1.7, -18], box: [10, 1.7, 2.2, 20] }, { at: [-8, B1 + 1.7, 10], box: [6, 1.7, 2.2, 20] }, { at: [0, B1 + 1.7, 40], box: [10, 1.7, 2.2, 20] }, { at: [-2, B1 + 1.7, 68], box: [13, 1.7, 2.2, 20] }, { at: [0, B2 + 1.7, 7], box: [8, 1.7, 3.5, 30] }, { at: [-3, B2 + 1.7, -18], box: [8, 1.7, 1.9, 30] }, { at: [0, B3 + 1.7, 15], box: [8, 1.7, 1.9, 30] }, { at: [-3, B3 + 1.7, -18], box: [8, 1.7, 1.9, 30] }],
    levels: [{ name: 'B1', y: B1, ceil: C1 }, { name: 'B2', y: B2, ceil: B2 + LOW }, { name: 'B3', y: B3, ceil: B3 + LOW }],
    bounds: [NW - 1, XB.front - 2, UE + 1, SS + 1],
    enclosed: (x, y, z) => y < -2.5 && shaftDist(x, z) > 3,
    enclosure: (_x, y) => Math.max(0, Math.min(1, (-y - 0.3) / 4)),
    chunkVisible: (c, y) => (c === 'trackLo' ? y < B3 + 5 : c === 'lower' ? y < B2 + 5 : c === 'concourse' ? y > B2 - 2 : c === 'trackUp' ? y > B3 + 3 : true),
    escChunk: (e) => (e.y1 > B1 + 1 ? 'shaft' + SHAFTS.find((sh) => e.r[0] > sh.x0 && e.r[2] < sh.x1)!.id : ''),
    spawn: { p: [-4.6, B2, 4], h: Math.PI - 0.35 },
    views: {
      platform: view([0.3, B2 + 1.65, 4.2], [0, B2 + 2.6, U1 + 4], 64),
      balcony: view([-4.1, B1 + 2.0, S0 + 0.2], [0.5, B2 + 2.0, 2], 62),
      stairs: view([-4.2, B2 + 1.65, 10], [0.5, B2 + 2.4, -2], 64),
      doors: view([-3.2, B2 + 1.65, 6.5], [-8, B2 + 1.4, 0], 64),
      lower: view([-3.6, B3 + 1.65, 8], [-7.5, B3 + 1.6, -6], 64),
      lower2: view([1.5, B3 + 1.65, -19], [-0.5, B3 + 1.8, -4], 64),
      walkway: view([-7, B1 + 1.65, -14], [-9.5, B1 + 1.5, 10], 64),
      gates: view([3, B1 + 1.65, -66], [-3, B1 + 1.5, -50], 64),
      rotunda: view([3.5, B1 + 1.65, -72], [-6, B1 + 1.8, -100], 66),
      underpass: view([XB.x1 - 1, B1 + 1.65, -94], [60, B1 + 1.5, -94], 64),
      south: view([-1.5, B1 + 1.65, 40], [-1.5, B1 + 1.4, 60], 64),
      exitA: view([6, 1.8, 46], [24, 3, 74], 55),
      exitAin: view([17.6, 1.8, 64.8], [28, 2.0, 64.8], 68),
      shaftA: view([25.2, 1.7, 64.5], [25.8, -3, 78], 66),
      exitB: view([32, 1.7, -124], [33.6, 0.8, -108], 66),
    },
  };
}
