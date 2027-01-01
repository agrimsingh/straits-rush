/** Raffles Place interchange: B1 shops, B2 concourse, B3 platforms A/B and B4 platforms C/D. */
import type { Atlas } from '../../kit/atlas';
import type { Group } from '../../kit/build';
import type { V3 } from '../../kit/mesh';
import type { Platform } from '../../kit/signs';
import type { Network } from '../../network';
import type { Rect } from '../../walk';
import type { StationDef } from '../types';
import { bevelBox } from '../../kit/bevel';
import { AD_COUNT } from './adverts';
import { artUV } from './art';
import { COOL, F, NEUTRAL, lit } from './finish';
import { clock, glassLift, poster, print, reel, screenDoors, staffDoor } from './fittings';
import { concourse, mall, shafts } from './halls';
import { FE, FW, Kit, PI, inR, span, type Flight } from './kit';
import { C1, C2, COLS, CX, DT, DZ, E, FX, HALF, HP, LIFT, MN, MS, NZ, RUN_T, SZ, TUNNEL, TX, VOIDS, VX, WEST, EAST, ZN, ZS, SS, SN } from './layout';
import { DEST, card, colOf, signH, way, type Ln } from './signage';
import { B1, B2, B3, B4, rpFrame } from './site';

export type Hanger = (rows: Ln[], x: number, y: number, z: number, rot: number, ceil: number, back?: Ln[], w?: number) => void;
export const hanger = (K: Kit): Hanger => (rows, x, y, z, rot, ceil, back, w = 1.8) => {
  const n = Math.max(rows.length, back?.length ?? 0), pad = (r: Ln[]) => [...r, ...Array.from({ length: n - r.length }, () => ({ t: '' }))];
  const h = signH(n, w); K.board(way(K.atlas, pad(rows)), x, y + h / 2, z, w, h, rot, ceil, back ? way(K.atlas, pad(back)) : null);
};
/** Left/right rows for the two platforms of a level as seen on a sign facing `rot`. */
export const across = (rot: number, west: string, east: string): Ln[] => (Math.cos(rot) > 0 ? [{ d: 'l', p: west }, { d: 'r', p: east }] : [{ d: 'l', p: east }, { d: 'r', p: west }]);
export const down = (...p: string[]): Ln[] => p.map((q) => ({ p: q, esc: true }));
export const out = (d: Ln['d'] = 'u'): Ln => ({ d, t: 'Way out' });

export function* buildInterior(A: Atlas, net: Network, ground: number, door: (i: number) => number): Generator<void, StationDef> {
  const K = new Kit(rpFrame(ground), A, 1.2), W = K.walk, L = K.bakes, rng = K.rng, st = net.stations.get('raffles-place')!;
  const hang = hanger(K);
  // The shared baker already halves ambient and meters exposure, so the trim here only eases its contrast.
  L.gain = 4.6; L.contrast = 1; L.defaultAmb = [0.36, 0.35, 0.33];
  L.look = { ambient: 0.85, direct: 0.8, bounce: 0.18, ceiling: 0.52, shadow: 0.4, exposure: 1.08, balance: 1.17, green: 0.495 };
  const grp = (id: string, level: string, share: number, style = 'commuter'): Group => { const g: Group = { id, level, share, spots: [], paths: [], areas: [], style }; K.groups.push(g); return g; };
  const g3 = grp('upper', 'B3', 0.26), g4 = grp('lower', 'B4', 0.22), g2 = grp('concourse', 'B2', 0.24, 'office'), g1 = grp('mall', 'B1', 0.14, 'office'), gE = grp('escalators', 'all', 0.1);

  const amb: V3 = [0.37, 0.355, 0.325], amb2: V3 = [0.4, 0.39, 0.375];
  const z4 = L.zone(-TX - 3, B4 - 1.6, -HALF - 0.5, TX + 3, B3 - 0.05, HALF + 0.5, amb); L.zones[z4].corners = false;
  const z2 = L.zone(WEST - 1, B2 - 0.3, ZN - 1, EAST + 1, B1 - 0.3, ZS + 1, amb2); L.zones[z2].corners = false;
  const z3 = L.zone(-TX - 3, B3 - 1.6, -HALF - 0.5, TX + 3, B2 - 0.3, HALF + 0.5, amb); L.zones[z3].corners = false;
  const z1 = L.zone(WEST - 6, B1 - 0.3, SN - 7, 8, 2, SS + 7, [0.3, 0.3, 0.3]); L.zones[z1].corners = false;
  // The wells between levels take light from the level below them.
  const zw = L.zone(-VX, B3 - 1.7, -HALF, VX, B3 - 0.05, HALF, amb); Object.assign(L.zones[zw], { share: z4, corners: false });
  const zv = L.zone(-VX, B2 - 1.3, -HALF, VX, B2 - 0.05, HALF, amb); Object.assign(L.zones[zv], { share: z3, corners: false });

  // ---------- circulation between the platforms ----------
  K.chunk('core'); K.zone = z4;
  const pair = (zLo: number, y0: number, y1: number, dir: 1 | -1, open = false): Flight[] => [
    K.flight(-FX, zLo, y0, y1, dir, [dir > 0 ? 'u' : 'd'], { g: gE, open }), K.flight(FX, zLo, y0, y1, dir, [dir > 0 ? 'd' : 'u'], { g: gE, open }),
  ];
  const tN = pair(NZ - RUN_T, B4, B3, 1), tS = pair(SZ + RUN_T, B4, B3, -1);
  const direct = pair(DZ, B4, B2, -1, true);
  yield;
  K.zone = z3;
  const cN = K.flight(0, NZ, B3, B2, -1, [['s', 2.2], 'u'], { g: gE, cheeks: true });
  const cS = K.flight(0, SZ, B3, B2, 1, ['u', ['s', 2.2]], { g: gE, cheeks: true });
  glassLift(K, 0, LIFT, [{ y: B4, name: 'Platforms C & D', ceil: B4 + HP }, { y: B3, name: 'Platforms A & B', ceil: B3 + HP }, { y: B2, name: 'Concourse', ceil: C2 }], -1);
  // shaft between slabs
  for (const [a, b] of [[B4 + HP, B3], [B3 + HP, B2]]) K.lining([-1.35, LIFT - 1.35, 1.35, LIFT + 1.35], a, b, 'xXzZ', F.dark);
  yield;

  const transfers = [...tN, ...tS];
  // One opening in B3 carries both direct escalators.
  const tHoles = transfers.map((f) => span(f, 2, f.run)), well: Rect = [direct[0].r[0], direct[0].Z(15.5), direct[1].r[2], direct[0].Z(1.5)];
  const liftHole: Rect = [-1.35, LIFT - 1.35, 1.35, LIFT + 1.35];
  const holes3 = [...tHoles, well];

  // ---------- platform decks ----------
  const deck = (y: number, fh: Rect[], ch: Rect[], g: Group, upper: boolean) => {
    K.slab(F.platFloor, -E, -HALF, E, HALF, y, fh);
    W.flat(-E, -HALF, E, HALF, y, y + HP, 'marble', fh);
    K.slab(F.ceil, -E, -HALF, E, HALF, y + HP, ch, true);
    K.ribs([-E, -HALF, E, HALF], y + HP, 2.4, 2.4, ch);
    for (const s of [-1, 1]) {
      K.run(s * 6.6, y + HP, -HALF + 1, HALF - 1, 1.5);
      // dropped bulkhead along the screen doors
      K.fine((o) => o.box(F.enamelPlain, s * (E - 0.5), y + HP - 0.18, -HALF, s * E, y + HP, HALF, 'Y' + (s > 0 ? 'X' : 'x')), 4);
    }
    let i = 0;
    for (let z = -67.2; z <= 68; z += 7.2, i++) {
      const open = !ch.some((h) => inR(h, 0, z, 1.3));
      if (open) K.cluster(0, y + HP, z, 3.4, 7.5);
      for (const s of [-1, 1]) {
        const x = s * 3.6, zz = z + 3.6;
        if (ch.some((h) => inR(h, x, zz, 1.2)) || COLS.some((c) => Math.abs(c - zz) < 1.6)) { if (!ch.some((h) => inR(h, s * 5.4, zz, 0.6))) K.ventAt(s * 5.4, y + HP, zz); continue; }
        if (upper) K.saucer(x, y + HP, zz, 3.2); else K.cluster(x, y + HP, zz, 2.4, 6.5, 0.6);
        K.ventAt(s * 5.4, y + HP, z + 1.2);
      }
    }
    COLS.forEach((z, k) => {
      for (const s of [-1, 1]) {
        const x = s * CX; K.pier(x, y, z, 0.9, 1.5, HP, { grow: 0.15 });
        const face = x + s * 0.45, rot = s > 0 ? FE : FW;
        K.mount(card(A, s < 0 ? 'colname' : 'colname2'), face, y + 2.05, z, 1.0, 0.375, rot, { ...lit(0.15) }, 0.01);
        if (k % 3 === 0) K.mount(card(A, 'local'), face, y + 1.3, z, 0.9, 0.72, rot, lit(0.2), 0.02);
        else if (k % 3 === 1) { poster2(face, y, z - 0.3, rot, k); poster2(face, y, z + 0.3, rot, k + 3); }
        else reel(K, face, y - 0.05, z, rot);
        for (const e of [-1, 1]) K.mount(card(A, 'rules'), x, y + 2.1, z + e * 0.75, 0.5, 0.17, e > 0 ? 0 : PI, undefined, 0);
        if (k % 4 === 1) K.cctv(x + s * 0.6, y + HP, z + 1.2, k);
      }
    });
    for (const e of [-1, 1]) {
      const z = e * HALF, rot = e > 0 ? PI : 0;
      if (e > 0) K.clad(E, z, -E, z, y, y + HP); else K.clad(-E, z, E, z, y, y + HP);
      for (const x of [-3, 3]) staffDoor(K, x, y, z, rot);
      K.mount(card(A, 'local'), 0, y + 1.6, z, 1.6, 1.28, rot, lit(0.25));
      poster(K, -6, y, z, rot, e + 2); poster(K, 6, y, z, rot, e + 4);
      K.seat(0, y, z - e * 2.2, rot, 3.2, g);
      for (const s of [-1, 1]) K.seat(s * CX, y, e > 0 ? 55 : -56, s > 0 ? FE : FW, 2.4, g);
    }
    for (const x of [-6.2, 6.2]) g.paths.push({ pts: [[x, y, -55], [x, y, 55]], width: 0.8, both: true });
    g.areas.push({ r: [-3, -66, 3, -46], y }, { r: [-3, 55, 3, 67], y });
  };
  const poster2 = (x: number, y: number, z: number, rot: number, i: number) => K.mount(artUV('ad' + (i % AD_COUNT)), x, y + 1.35, z, 0.46, 0.8, rot, print(0.2), 0.015);

  K.chunk('upper'); K.zone = z3;
  deck(B3, [...holes3, liftHole], [...VOIDS, liftHole], g3, true);
  // guards around the openings in B3
  transfers.forEach((f, i) => {
    const h = tHoles[i], outer = f.r[0] < 0 ? h[0] : h[2], sg = f.r[0] < 0 ? -1 : 1, zb = h[f.dir > 0 ? 1 : 3];
    K.parapet(outer + sg * 0.1, h[1], outer + sg * 0.1, h[3], B3, { t: 0.2, h: 0.55 });
    K.parapet(h[0], zb - f.dir * 0.15, h[2], zb - f.dir * 0.15, B3, { h: 0.55 });
    K.seat(outer + sg * 0.47, B3, zb + f.dir * 2.6, sg > 0 ? FE : FW, 3.0, g3);
  });
  for (const f of [cN, cS]) {
    // bulkhead framing the head of each well
    K.fine((o) => o.box(F.enamel, -2.1, B3 + HP - 0.25, f.Z(1.0), 2.1, B3 + HP, f.Z(1.5), 'Y'));
    // close the gap between the central flight and the transfer wells
    for (const s of [-1, 1]) K.fine((o) => o.box(F.red, s * 1.9, B3, f.Z(0), s * 1.95, B3 + 0.75, f.Z(8), 'y'));
  }
  {
    const h = well;
    for (const [x, s] of [[h[0], -1], [h[2], 1]]) K.parapet(x + s * 0.12, h[1], x + s * 0.12, h[3], B3, { t: 0.24, ext: [0.15, 0.15] });
    K.parapet(h[0] - 0.24, h[3] + 0.15, h[2] + 0.24, h[3] + 0.15, B3);
    K.parapet(h[0] - 0.24, h[1] - 0.15, h[2] + 0.24, h[1] - 0.15, B3);
    // enamel-clad pier between the escalators at the head of the opening, with a tiled soffit and a rail on top
    const pz = h[3] - 2.2, py = B4 + HP - 0.2, pt = B3;
    K.fine((o) => {
      bevelBox(o, F.enamel, -1.9, py, pz, 1.9, pt, h[3], 0.02, 'Zy');
      o.floor(F.ceil, -1.95, pz - 0.5, 1.95, h[3], py - 0.08, true);
      o.box(F.enamelPlain, -1.95, py - 0.08, pz - 0.5, 1.95, py, h[3], 'yZ');
      for (let x = -1.5; x <= 1.51; x += 0.6) o.box(F.dark, x - 0.008, py - 0.085, pz - 0.5, x + 0.008, py - 0.08, h[3], 'Y');
      for (let z = pz; z < h[3]; z += 0.6) o.box(F.dark, -1.95, py - 0.085, z - 0.008, 1.95, py - 0.08, z + 0.008, 'Y');
      for (const s of [-1, 1]) o.disc(F.warm, s * 1.2, py - 0.09, pz + 0.4, 0.07, 10, true);
    }, 1.2);
    K.parapet(-1.9, pz + 0.15, 1.9, pz + 0.15, B3, { ext: [0, 0] });
    for (const s of [-1, 1]) K.parapet(s * 1.75, pz + 0.3, s * 1.55, h[3], B3);
  }
  direct.forEach((f) => {
    const h = well;
    K.seat(f.r[0] < 0 ? h[0] - 0.5 : h[2] + 0.5, B3, -2, f.r[0] < 0 ? FW : FE, 2.4, g3);
    K.seat(f.r[0] < 0 ? h[0] - 0.5 : h[2] + 0.5, B3, -12.5, f.r[0] < 0 ? FW : FE, 2.4, g3);
  });
  yield;
  K.chunk('lower'); K.zone = z4;
  deck(B4, [], [...holes3, liftHole], g4, false);
  for (const h of tHoles) K.lining(h, B4 + HP, B3);
  {
    // Deep clad bulkheads flank the well; the coves sit in their undersides.
    const [x0, z0, x1, z1] = well, by = B4 + 3.05, bw = 0.45;
    K.lining(well, by, B3, 'xX'); K.lining(well, B4 + HP, B3, 'zZ');
    K.fine((o) => {
      for (const s of [-1, 1]) {
        const x = s < 0 ? x0 : x1;
        bevelBox(o, F.enamel, x, by, z0 - 0.4, x + s * bw, B4 + HP, z1 + 0.4, 0.02, 'Y' + (s < 0 ? 'X' : 'x'));
        // bulkhead over the foot of each escalator, clear of riders' heads
        const f = direct[s < 0 ? 0 : 1];
        bevelBox(o, F.enamel, f.r[0], B4 + 3.15, z1, f.r[2], B4 + HP, z1 + 0.7, 0.02, 'Yz');
      }
      bevelBox(o, F.enamel, x0 - bw, by, z0 - 0.4, x1 + bw, B4 + HP, z0, 0.02, 'YZ');
    }, 1.5);
    for (const s of [-1, 1]) { const x = s * (x1 + 0.22); K.troffer(x, by, (z0 + z1) / 2, 0.14, z1 - z0 - 1); K.strip([x - s * 0.6, by - 0.2, z0 + 1], [x - s * 0.6, by - 0.2, z1 - 1], 1.0, 5, 0.5); }
  }
  for (const h of tHoles) K.light((h[0] + h[2]) / 2, B3 + 0.5, (h[1] + h[3]) / 2, 2.2, 7, 0.3);
  for (const z of [well[1] + 3, well[3] - 4]) K.light(0, B3 + 1.5, z, 3.5, 11, 0.4);
  for (const f of direct) for (const s of [-1, 1]) { const x = f.lanes[0].x + s * 0.75; K.barrier(x, f.Z(2), x, f.Z(5.5), B4); }
  for (const f of direct) K.barrier(f.r[0] + 0.05, f.Z(5.5), f.r[2] - 0.05, f.Z(5.5), B4);
  // dropped bulkheads over the transfer escalators
  for (const z of [NZ - RUN_T - 0.5, SZ + RUN_T + 0.5]) K.fine((o) => bevelBox(o, F.enamel, -3.7, B4 + 3.05, z - 0.5, 3.7, B4 + HP, z + 0.5, 0.02, 'Y'), 2);
  for (const z of [16, -22]) for (const s of [-1, 1]) K.seat(s * 1.6, B4, z, s > 0 ? FE : FW, 2.4, g4);
  yield;

  // ---------- screen doors ----------
  const faces: [string, string, number, number, number][] = [['A', 'EWL_MAIN:1', -1, B3, -1], ['B', 'NSL_MAIN:1', 1, B3, -1], ['C', 'EWL_MAIN:0', -1, B4, 1], ['D', 'NSL_MAIN:0', 1, B4, 1]];
  for (let i = 0; i < 4; i++) {
    const [l, route, side, y, dirZ] = faces[i], r = net.route(route)!, line = net.line(r.line)!, code = l === 'A' || l === 'C' ? 'EW14' : 'NS26';
    const toward = side * dirZ > 0 ? 'r' : 'l', dest = r.mainHead || DEST[l].t;
    const plat: Platform = { letter: l, code, dest, next: r.stops[r.stopIndex('raffles-place') + 1].station, toward, st, color: colOf(code), lineName: line.name.replace('-', ' ') };
    let names = line.stations.map(([id]) => net.stations.get(id)?.name ?? id);
    const at = line.stations.findIndex(([id]) => id === 'raffles-place'), a0 = Math.max(0, Math.min(names.length - 16, at - 8));
    names = names.slice(a0, a0 + 16); let k = at - a0;
    // line order runs with increasing code numbers; B3 runs toward decreasing numbers
    if ((dirZ < 0) === (toward === 'r')) { names.reverse(); k = names.length - 1 - k; }
    K.chunk(y === B3 ? 'upper' : 'lower'); K.zone = y === B3 ? z3 : z4;
    const fc = screenDoors(K, { plat, route, side, x: side * TX, y, level: y === B3 ? 'B3' : 'B4', dirZ }, { l, code, color: plat.color, dest, toward, stops: names, at: k }, HALF, HP, () => door(i));
    const g = y === B3 ? g3 : g4;
    for (const d of fc.doors) if (Math.abs(d) < 60) for (const s of [-1, 1]) g.spots.push({ p: [fc.psdX - side * rng.range(1.2, 2.4), y, d + s * rng.range(1.7, 2.1)], h: side > 0 ? FW : FE, pose: rng.chance(0.35) ? 'phone' : 'wait' });
    yield;
  }
  K.chunk('trackUp'); K.zone = z3; K.track(-TX, -1, B3, TUNNEL, HALF + 2, HALF); K.track(TX, 1, B3, TUNNEL, HALF + 2, HALF);
  yield;
  K.chunk('trackLo'); K.zone = z4; K.track(-TX, -1, B4, TUNNEL, HALF + 2, HALF); K.track(TX, 1, B4, TUNNEL, HALF + 2, HALF);
  yield;

  // ---------- platform wayfinding ----------
  K.chunk('upper'); K.zone = z3;
  for (const [c, t] of [[cN, tN], [cS, tS]] as [Flight, Flight[]][]) {
    const front = c.dir > 0 ? PI : 0, z = c.Z(-2.2);
    hang([out(), { d: 'u', t: 'Concourse' }], 0, B3 + 2.55, z, front, B3 + HP, across(front + PI, 'A', 'B'));
    for (const f of t) hang(f.lanes[0].k === 'd' ? down('C', 'D') : across(front, 'A', 'B'), f.lanes[0].x, B3 + 2.55, z, front, B3 + HP, across(front + PI, 'A', 'B'), 1.6);
  }
  for (const [z, rot] of [[-56, PI], [44, 0], [12, PI], [-22, 0]] as const) for (const s of [-1, 1]) hang(across(rot, 'A', 'B'), s * 2.6, B3 + 2.6, z, rot, B3 + HP, [out(), { d: 'u', t: 'Concourse' }], 1.7);
  clock(K, -5.6, B3 + 2.85, -12, B3 + HP); clock(K, 5.6, B3 + 2.85, 20, B3 + HP);
  K.chunk('lower'); K.zone = z4;
  for (const t of [tN, tS]) for (const f of t) {
    const front = f.dir > 0 ? PI : 0;
    hang(f.lanes[0].k === 'u' ? down('A', 'B') : across(front, 'C', 'D'), f.lanes[0].x, B4 + 2.55, f.Z(-1.6), front, B4 + HP, across(front + PI, 'C', 'D'), 1.6);
  }
  for (const f of direct) {
    hang(f.lanes[0].k === 'u' ? [out(), { d: 'u', t: 'Concourse' }] : across(0, 'C', 'D'), f.lanes[0].x, B4 + 2.55, f.Z(-2), 0, B4 + HP, across(PI, 'C', 'D'), 1.6);
  }
  for (const [z, rot] of [[-56, PI], [44, 0], [18, PI]] as const) for (const s of [-1, 1]) hang(across(rot, 'C', 'D'), s * 2.6, B4 + 2.6, z, rot, B4 + HP, [out(), { d: 'u', t: 'Concourse' }], 1.7);
  clock(K, 5.6, B4 + 2.85, -12, B4 + HP); clock(K, -5.6, B4 + 2.85, 20, B4 + HP);
  yield;

  // ---------- concourse, mall and shafts ----------
  K.chunk('concourse'); K.zone = z2; K.tint = NEUTRAL;
  yield* concourse(K, hang, { g: g2, esc: gE, cN, cS, direct, liftHole, z3 });
  K.chunk('concourse'); K.zone = z1; K.tint = COOL;
  yield* mall(K, hang, g1);
  const mouths = shafts(K, hang, z1, grp);

  const view = (p: V3, t: V3, fov = 62) => ({ p, t, fov });
  const near = (x: number, z: number) => Math.min(...mouths.map((m) => Math.hypot(Math.max(m.r[0] - x, 0, x - m.r[2]), Math.max(m.r[1] - z, 0, z - m.r[3]))));
  L.enclosure = (x, y, z) => (y > B1 + 0.5 && near(x, z) < 3 ? 0.75 + 0.25 * Math.min(1, Math.max(0, -y / 4)) : 1);
  return {
    id: 'raffles-place', build: K, tunnel: TUNNEL, mouths,
    levels: [{ name: 'B1', y: B1, ceil: C1 }, { name: 'B2', y: B2, ceil: C2 }, { name: 'B3', y: B3, ceil: B3 + HP }, { name: 'B4', y: B4, ceil: B4 + HP }],
    bounds: [WEST - 8, -HALF - 2, 14, HALF + 4],
    enclosed: (x, y, z) => y < -2.5 && near(x, z) > 2.5,
    enclosure: (_x, y) => Math.max(0, Math.min(1, (-y - 0.2) / 3)),
    chunkVisible: (c, y, z) => (c === 'trackLo' ? y < B4 + 5 : c === 'lower' ? y < B3 + 4 : c === 'trackUp' ? y > B3 - 3 && y < B2 + 2 : c === 'upper' ? y < B1 - 1 : c === 'concourse' ? y > B3 - 2 || (z > DT - 30 && z < DZ + 30) : c === 'core' ? y < B1 - 1 : true),
    crowdVisible: (l, y) => (l === 'B4' ? y < B3 + 3 : l === 'B3' ? y > B3 - 1 && y < B2 + 4 : l === 'B2' ? y > B3 && y < B1 + 3 : l === 'all' ? y < B1 + 4 : y > B2 + 1),
    escChunk: (e) => (e.y1 > 0 ? (e.p0 > 0 ? 'shaftA' : 'shaftB') : e.y0 >= B2 ? 'concourse' : e.y1 <= B3 ? 'lower' : 'core'),
    probes: [
      { at: [-14, B1 + 1.7, 10], box: [5, 1.7, 1.6, 30] }, { at: [-8.5, B2 + 1.7, 0], box: [14, 1.7, 1.9, 30] }, { at: [-19, B2 + 1.7, -10], box: [8, 1.7, 1.9, 30] },
      { at: [0, B3 + 1.7, -20], box: [8, 1.7, 1.8, 30] }, { at: [0, B3 + 1.7, 42], box: [8, 1.7, 1.8, 30] }, { at: [0, B4 + 1.7, 42], box: [8, 1.7, 1.8, 30] }, { at: [0, B4 + 1.7, -20], box: [8, 1.7, 1.8, 30] },
    ],
    spawn: { p: [-0.5, B3, 18], h: PI },
    views: {
      platform: view([0, B3 + 1.6, SZ - 9], [0, B3 + 1.7, SZ + 6], 60),
      platformN: view([6.9, B3 + 1.6, NZ + 9], [2, B3 + 1.5, NZ - 6], 62),
      well: view([7.2, B3 + 1.6, -22], [3.5, B3 + 1.4, -6], 62),
      doorsA: view([-2.2, B3 + 1.6, 16], [-7.5, B3 + 1.5, 24], 62),
      doorsB: view([5.4, B3 + 1.6, 14], [8, B3 + 1.4, 2], 62),
      lower: view([0, B4 + 1.6, SZ + RUN_T + 8], [0, B4 + 1.7, SZ], 60),
      under: view([0.6, B4 + 1.6, DZ + 6], [0, B4 + 2.2, DZ - 8], 64),
      lift: view([0, B3 + 1.6, LIFT - 12], [0, B3 + 1.6, LIFT], 60),
      lowerC: view([-6.9, B4 + 1.6, 48], [-3, B4 + 1.5, 30], 62),
      doorsC: view([-6.8, B4 + 1.6, 20], [-5.5, B4 + 1.4, 0], 62),
      paid: view([-10.5, B2 + 1.65, -22], [-5, B2 + 1.45, 0], 62),
      paidS: view([-7, B2 + 1.65, -36], [-9, B2 + 1.4, 0], 62),
      mural: view([-5.4, B2 + 2.0, -3.5], [8.5, B2 + 1.3, -1.5], 62),
      gates: view([-18, B2 + 1.65, -3], [-13, B2 + 1.45, -14], 62),
      history: view([-21.2, B2 + 1.65, MN + 10], [-23.5, B2 + 1.7, MN - 4], 62),
      historyS: view([-18.5, B2 + 1.65, MS - 9.5], [-24, B2 + 1.65, MS + 2], 62),
      directory: view([-21.8, B2 + 1.8, -4.75], [-26, B2 + 2.0, -4.75], 62),
      mall: view([-16.5, B1 + 1.65, -30.5], [-4, B1 + 1.5, -32], 64),
      shops: view([-12.5, B1 + 1.65, 32], [-16, B1 + 1.45, 10], 62),
      exitA: view([-4.4, 1.6, 20], [-4.4, 4.5, 37], 55),
      exitB: view([-4.4, 1.6, 7], [-4.4, 4.5, -10], 55),
      shaftA: view([-3.9, 2.1, 42.5], [-4.4, -1.2, 54], 66),
    },
  };
}
