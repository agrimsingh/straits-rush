/** Procedural river bumboat. Origin on the waterline amidships, bow toward -Z. */
import * as THREE from 'three';
import { Batch, type V3 } from '../../kit/batch';
import { blk, face, frame, grid, hash, MAT, puff, rbox, sag, surf, sweep, torus } from './geo';
import type { BoatSeat } from './types';

export const DIM = { length: 14.4, width: 4.2, height: 2.85, draught: 0.8, deckY: 0.4 };
const Z0 = -7.1, Z1 = 7.0, SIDE = 0.78, DECK = DIM.deckY;
const C0 = -4.3, C1 = 4.1, CW = 1.62, SILL = 1.22, EAVE = 2.42, AFT = 0.92;
const BAYS = 7, BAY = (C1 - C0) / BAYS;
const ROWS = [-2.75, -1.65, -0.55, 0.55, 1.65, 2.75];

const teak = surf(0x7a4426, 0.38, MAT.wood), dark = surf(0x55301c, 0.42, MAT.wood), light = surf(0x9a6238, 0.4, MAT.wood);
const deckS = surf(0x8a6444, 0.6, MAT.planks), ceil = surf(0x8f5a34, 0.45, MAT.planks);
const hullS = surf(0x3a2418, 0.55, MAT.hull), yellow = surf(0xe0a51c, 0.4, MAT.paint), red = surf(0xb3261e, 0.4, MAT.paint);
const rubber = surf(0x1c1c1d, 0.82, 1), steel = surf(0xb8bcc0, 0.3, 6, 1), brass = surf(0xb08a4a, 0.35, 0, 1);
const canvas = surf(0xcfc6b2, 0.85, MAT.fabric), rope = surf(0xb9a57c, 0.9, MAT.rope);
const cushion = surf(0x2f4a5c, 0.85, MAT.fabric), lantern = surf(0xc8261c, 0.6, 0, 0, 2.2), lamp = surf(0xffd9a0, 0.4, 0, 0, 5);

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Half breadth at the rubbing strake. */
export function beamAt(z: number) {
  if (z < -3.2) { const u = Math.min(1, (-3.2 - z) / (-3.2 - Z0)); return 2.02 - 1.12 * Math.pow(u, 1.8); }
  if (z > 5.2) { const u = (z - 5.2) / (Z1 - 5.2); return 2.02 - 0.18 * u * u; }
  return 2.02;
}
const sheer = (z: number) => SIDE + 0.1 * ss(-3, Z0, z);
/** Point on the hull skin; u 0 keel .. 1 strake. */
function skin(z: number, u: number, s: number): V3 {
  const top = sheer(z), y = -0.45 + (top + 0.45) * u;
  const bow = 1 - ss(Z0, -3.6, z), stern = ss(5.5, Z1, z), low = 1 - u;
  const inset = 0.42 * Math.pow(low, 2.2) + 0.06 * low;
  return [s * (beamAt(z) - inset), y, z + bow * low * 1.15 - stern * low * 0.45];
}

export function seats(): BoatSeat[] {
  const out: BoatSeat[] = [{ pos: { x: -0.78, y: DECK, z: ROWS[0] }, heading: 0, seatHeight: 0.45 }];
  for (const z of ROWS) for (const x of [-1.3, -0.72, 0.72, 1.3]) if (!(z === ROWS[0] && x < 0)) out.push({ pos: { x, y: DECK, z }, heading: 0, seatHeight: 0.45 });
  for (const s of [-1, 1]) for (const z of [5.35, 6.0]) out.push({ pos: { x: s * 1.3, y: AFT, z }, heading: (s * Math.PI) / 2, seatHeight: 0.42 });
  return out;
}

function stations(step: number) {
  const zs: number[] = [];
  for (let z = Z0; z < -3.2 - 1e-6; z += step) zs.push(z);
  for (let z = -3.2; z < 5.2 - 1e-6; z += 1.4) zs.push(z);
  for (let z = 5.2; z < Z1 - 1e-6; z += 0.6) zs.push(z);
  zs.push(Z1);
  return zs;
}

function hull(b: Batch, hi: boolean) {
  const zs = stations(hi ? 0.26 : 0.975), us = hi ? [0, 0.15, 0.3, 0.42, 0.55, 0.7, 0.85, 1] : [0, 0.4, 1];
  b.use(hullS);
  for (const s of [-1, 1]) grid(b, zs.map((z) => us.map((u) => skin(z, u, s))), [s, 0, 0], (p) => [p[2] - Z0, p[1]]);
  const across = hi ? [-1, -0.5, 0, 0.5, 1] : [-1, 1];
  const end = (z: number, dir: number): V3[][] => across.map((a) => us.map((u) => { const p = skin(z, u, 1); return [a * p[0], p[1], p[2] + dir * 0.06 * (1 - a * a)] as V3; }));
  // Negative u selects the livery of the flat bow.
  grid(b, end(Z0, -1), [0, 0, -1], (p) => [-10 + p[0], p[1]]);
  grid(b, end(Z1, 1), [0, 0, 1], (p) => [8 + p[0], p[1]]);
  // Foredeck and side walkways.
  b.use(deckS);
  const top = (z: number, inset: number) => beamAt(z) - inset;
  const uvD = (p: V3): [number, number] => [p[2] + 3, p[0]];
  grid(b, [...zs.filter((z) => z < C0), C0].map((z) => across.map((a) => [a * top(z, 0), sheer(z), z] as V3)), [0, 1, 0], uvD);
  const rest = [C0, C1, ...zs.filter((z) => z > C1)];
  for (const s of [-1, 1]) grid(b, rest.map((z) => [[s * (CW + 0.05), sheer(z), z], [s * top(z, 0), sheer(z), z]] as V3[]), [0, 1, 0], uvD);
  grid(b, [6.7, Z1].map((z) => across.map((a) => [a * (CW + 0.1), sheer(z), z] as V3)), [0, 1, 0], uvD);
  // Rubbing strake.
  b.use(rubber);
  const loop: V3[] = [...zs.map((z) => [beamAt(z) + 0.03, sheer(z), z] as V3), [0, sheer(Z1), Z1 + 0.08], ...[...zs].reverse().map((z) => [-beamAt(z) - 0.03, sheer(z), z] as V3), [0, sheer(Z0), Z0 - 0.08]];
  loop.push(loop[0]);
  sweep(b, loop, 0.075, hi ? 8 : 4);
  if (!hi) return;
  // Raised wale along the topsides.
  b.use(dark);
  for (const s of [-1, 1]) sweep(b, zs.map((z) => { const p = skin(z, 0.86, s); return [p[0] + s * 0.01, p[1], p[2]] as V3; }), 0.03, 5);
}

/** Lining boards, frames and knees that give the cabin walls relief. */
function relief(b: Batch) {
  for (const s of [-1, 1]) {
    for (let j = 0; j < 5; j++) {
      b.use(teak).tint(0x7a4426, 0.8 + 0.35 * hash(j + s * 3));
      rbox(b, s * (CW - 0.015), DECK + 0.02 + j * 0.145, C0 + 0.03, s * CW, DECK + 0.15 + j * 0.145, C1, 0);
    }
    for (let i = 0; i <= BAYS; i++) {
      const z = C0 + i * BAY;
      b.use(dark); rbox(b, s * (CW - 0.05), DECK, z - 0.04, s * CW, 1.14, z + 0.04, 0);
      b.beam([s * (CW + 0.02), EAVE - 0.25, z], [s * (CW - 0.22), EAVE + 0.1, z], 0.05, 0.05, [0, 0, 1]);
      // Battens over the outer coaming.
      rbox(b, s * (CW + 0.1), 0.8, z - 0.03, s * (CW + 0.115), 1.06, z + 0.03, 0);
    }
    b.use(light); rbox(b, s * (CW - 0.07), 1.12, C0, s * (CW - 0.02), 1.17, C1, 0);
  }
  for (const x of [-0.7, 0.7]) { b.use(dark); rbox(b, x - 0.03, 2.6, C0, x + 0.03, 2.66, C1, 0); }
}

/** Coaming sides with the yellow and red livery. */
function coaming(b: Batch) {
  for (const s of [-1, 1]) {
    const x = s * (CW + 0.1), xi = s * CW;
    b.use(yellow); rbox(b, xi + s * 0.06, 0.77, C0, x, 1.06, 6.72, 0.01);
    b.use(red); rbox(b, xi + s * 0.06, 1.06, C0, x + s * 0.005, 1.14, 6.72, 0.01);
    b.use(dark); rbox(b, xi - s * 0.03, 1.14, C0 - 0.03, x + s * 0.03, SILL, 6.76, 0.015);
    b.use(teak); rbox(b, xi, DECK, C0, xi + s * 0.06, 1.14, 6.72, 0);
  }
}

function cabin(b: Batch, hi: boolean) {
  const c = hi ? 0.014 : 0;
  for (const s of [-1, 1]) {
    for (let i = 0; i <= BAYS; i++) {
      const z = C0 + i * BAY, x = s * (CW + 0.05);
      b.use(dark); blk(b, x, 1.14, z, 0.11, EAVE - 1.08, i === 0 || i === BAYS ? 0.14 : 0.1, c);
      if (i === BAYS) break;
      if (hi) {
        // Louvre fanlight above each opening.
        b.use(teak);
        for (let k = 0; k < 4; k++) {
          b.push(x, EAVE - 0.045 - k * 0.052, z + BAY / 2, 0, 0, s * 0.5);
          b.box(-0.035, -0.008, -BAY / 2 + 0.05, 0.035, 0.008, BAY / 2 - 0.05); b.pop();
        }
        b.use(dark); rbox(b, x - 0.045, EAVE - 0.29, z, x + 0.045, EAVE - 0.25, z + BAY, 0);
      }
    }
    b.use(dark); rbox(b, s * (CW - 0.01), EAVE, C0 - 0.07, s * (CW + 0.12), EAVE + 0.16, C1 + 0.07, 0);
  }
  // Front: low bulkhead, two slim posts wide apart and an open, unobstructed windscreen.
  b.use(yellow); rbox(b, -CW - 0.1, 0.77, C0 - 0.08, CW + 0.1, 1.06, C0 - 0.02, 0.01);
  b.use(red); rbox(b, -CW - 0.1, 1.06, C0 - 0.085, CW + 0.1, 1.14, C0 - 0.02, 0.01);
  b.use(teak); rbox(b, -CW, DECK, C0 - 0.02, CW, 1.14, C0 + 0.03, 0);
  b.use(dark); rbox(b, -CW - 0.13, 1.14, C0 - 0.12, CW + 0.13, SILL - 0.01, C0 + 0.14, c);
  rbox(b, -CW, EAVE - 0.02, C0 - 0.06, CW, EAVE + 0.26, C0 + 0.06, 0);
  b.use(dark); blk(b, 0.55, SILL, C0, 0.06, EAVE - SILL, 0.07, c);
  // Aft bulkhead with a centre doorway.
  for (const s of [-1, 1]) {
    b.use(teak); rbox(b, s * 0.5, DECK, C1 - 0.04, s * CW, 1.2, C1 + 0.04, 0);
    b.use(dark); blk(b, s * 0.52, SILL - 0.1, C1, 0.09, EAVE - SILL + 0.1, 0.1, c);
    if (hi) { b.use(teak); for (let k = 1; k < 8; k++) { const x = s * (0.56 + k * 0.135); b.box(x - 0.015, 1.2, C1 - 0.015, x + 0.015, EAVE, C1 + 0.015, 'yY'); } }
  }
  b.use(dark); rbox(b, -CW, EAVE - 0.08, C1 - 0.06, CW, EAVE + 0.26, C1 + 0.06, 0);
  // Floor, ceiling and roof.
  b.use(deckS); grid(b, zsFor(C0, C1, hi ? 6 : 1).map((z) => [-CW, -0.8, 0, 0.8, CW].map((x) => [x, DECK, z] as V3)), [0, 1, 0], (p) => [p[2], p[0]]);
  const roofY = (x: number) => 2.6 + 0.13 * (1 - (x / 1.95) ** 2);
  const xs = hi ? [-1.95, -1.62, -1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2, 1.62, 1.95] : [-1.95, 0, 1.95];
  const rz = zsFor(C0 - 0.35, C1 + 0.3, hi ? 10 : 1);
  b.use(ceil); grid(b, rz.map((z) => xs.map((x) => [x, roofY(x) - 0.06, z] as V3)), [0, -1, 0], (p) => [p[2], p[0]]);
  b.use(canvas); grid(b, rz.map((z) => xs.map((x) => [x, roofY(x) + 0.02, z] as V3)), [0, 1, 0], (p) => [p[0], p[2]]);
  b.use(dark);
  for (const s of [-1, 1]) rbox(b, s * 1.93, 2.5, C0 - 0.37, s * 2.0, 2.64, C1 + 0.32, c);
  for (const z of [C0 - 0.36, C1 + 0.31]) for (let i = 0; i < xs.length - 1; i++) for (const d of [-1, 1])
    face(b, [xs[i], roofY(xs[i]) - 0.1, z + d * 0.01], [xs[i + 1], roofY(xs[i + 1]) - 0.1, z + d * 0.01], [xs[i + 1], roofY(xs[i + 1]) + 0.03, z + d * 0.01], [xs[i], roofY(xs[i]) + 0.03, z + d * 0.01], [0, 0, d]);
  if (!hi) return;
  for (let i = 0; i <= BAYS; i++) {
    const z = C0 + i * BAY;
    b.use(dark);
    for (let k = 1; k < xs.length - 2; k++) b.beam([xs[k], roofY(xs[k]) - 0.09, z], [xs[k + 1], roofY(xs[k + 1]) - 0.09, z], 0.07, 0.07);
    if (i < BAYS && i % 2 === 0) {
      b.use(brass); b.cyl(0, roofY(0) - 0.1, z + BAY, 0.13, 0.04, 12);
      b.use(lamp); b.lathe(0, roofY(0) - 0.15, z + BAY, [[0, 0], [0.08, 0.01], [0.11, 0.05]], 12, true);
    }
  }
  // Thin nav strip under the eave and sun panels on the roof.
  b.use(surf(0xffb060, 0.4, 0, 0, 3));
  for (const s of [-1, 1]) rbox(b, s * 2.0, 2.55, C0 - 0.3, s * 2.012, 2.58, C1 + 0.25, 0);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
    b.push(s * 0.72, roofY(0.72) + 0.045, C0 + 1.1 + i * 2.05, 0, 0, -s * 0.05);
    b.use(steel); b.box(-0.55, -0.02, -0.9, 0.55, 0.01, 0.9);
    b.use(surf(0x16233a, 0.18, 2, 0.3)); b.box(-0.52, 0.01, -0.87, 0.52, 0.016, 0.87, 'y');
    b.pop();
  }
}
const zsFor = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

function fittings(b: Batch, hi: boolean) {
  for (const z of ROWS) for (const s of [-1, 1]) {
    const x0 = Math.min(s * 0.38, s * 1.6), x1 = Math.max(s * 0.38, s * 1.6);
    if (!hi) { b.use(light); b.box(x0, DECK, z - 0.2, x1, DECK + 0.45, z + 0.2, 'y'); continue; }
    b.use(light);
    rbox(b, x0, DECK + 0.36, z - 0.21, x1, DECK + 0.4, z + 0.21, 0.01);
    b.use(cushion); for (const q of [0.25, 0.75]) puff(b, x0 + (x1 - x0) * q, DECK + 0.395, z, (x1 - x0) / 2 - 0.02, 0.08, 0.4, 0.35, 10);
    for (const x of [x0 + 0.08, x1 - 0.12]) {
      b.use(dark);
      rbox(b, x, DECK, z - 0.17, x + 0.045, DECK + 0.36, z - 0.12, 0);
      b.beam([x + 0.02, DECK, z + 0.17], [x + 0.02, DECK + 0.86, z + 0.3], 0.045);
    }
    b.use(light);
    for (let k = 0; k < 3; k++) {
      const y = DECK + 0.58 + k * 0.12, zz = z + 0.17 + ((y - DECK) / 0.86) * 0.13 - 0.035;
      b.beam([x0, y, zz], [x1, y, zz], 0.025, 0.085, [0, 1, 0.15]);
    }
    rbox(b, x0 - 0.01, DECK + 0.86, z + 0.27, x1 + 0.01, DECK + 0.9, z + 0.34, 0.01);
  }
  if (!hi) return;
  // Helm on the starboard side.
  b.use(dark); rbox(b, 0.72, DECK, C0 + 0.03, 1.5, 1.14, C0 + 0.5, 0.02);
  b.push(1.11, 1.2, C0 + 0.3, 0, 0.35);
  b.use(surf(0x24221f, 0.5)); b.box(-0.38, -0.05, -0.2, 0.38, 0.04, 0.2);
  for (const x of [-0.2, 0, 0.2]) { b.use(brass); b.cyl(x, 0.04, 0, 0.065, 0.015, 14); b.use(surf(0x101418, 0.2, 0, 0, 0.6)); b.cyl(x, 0.05, 0, 0.052, 0.01, 14); }
  b.pop();
  b.push(1.11, 1.15, C0 + 0.58, 0, -0.45);
  b.use(light); torus(b, [0, 0, 0], 0.2, 0.02, 'z', 20, 6);
  b.use(brass); for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3; b.tube([Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0], [-Math.cos(a) * 0.2, -Math.sin(a) * 0.2, 0], 0.011, 5); }
  b.tube([0, 0, -0.12], [0, 0, 0.03], 0.035, 10);
  b.pop();
  b.use(brass); b.tube([1.54, DECK, C0 + 0.4], [1.54, 1.25, C0 + 0.4], 0.05, 8); b.tube([1.5, 1.25, C0 + 0.4], [1.46, 1.5, C0 + 0.32], 0.012, 5);
  b.use(rubber); b.ball(1.46, 1.52, C0 + 0.31, 0.035, 1, 8);
  b.use(steel); b.cyl(1.1, DECK, C0 + 1.0, 0.04, 0.55, 8); b.use(surf(0x3b2a20, 0.5, MAT.fabric)); puff(b, 1.1, DECK + 0.54, C0 + 1.0, 0.46, 0.12, 0.42, 0.4, 10);
  // Low cabinet to port with a lifejacket stack.
  b.use(teak); rbox(b, -1.58, DECK, C0 + 0.04, -0.5, 0.95, C0 + 0.42, 0.01);
  b.use(light); rbox(b, -1.58, 0.95, C0 + 0.04, -0.48, 0.99, C0 + 0.45, 0.01);
  for (const x of [-1.3, -0.78]) { b.use(dark); rbox(b, x - 0.2, 0.5, C0 + 0.42, x + 0.2, 0.88, C0 + 0.428, 0); b.use(light); frame(b, x - 0.16, 0.54, x + 0.16, 0.84, 0.05, C0 + 0.42, C0 + 0.45); }
  b.use(brass); for (const x of [-1.115, -0.965]) b.ball(x, 0.72, C0 + 0.465, 0.016, 1, 6);
  b.use(surf(0xd9661c, 0.8, MAT.fabric)); puff(b, -1.275, 0.99, C0 + 0.24, 0.46, 0.11, 0.33, 0.45, 10); puff(b, -1.28, 1.09, C0 + 0.25, 0.42, 0.1, 0.31, 0.45, 10);
  b.use(surf(0x2a2a2a, 0.8)); rbox(b, -1.34, 0.985, C0 + 0.075, -1.22, 1.185, C0 + 0.405, 0);
  // Extinguisher.
  b.use(surf(0xa8160f, 0.35)); b.lathe(-0.42, 0.62, C0 + 0.12, [[0, 0], [0.065, 0], [0.065, 0.36], [0.03, 0.42], [0, 0.43]], 12);
  b.use(rubber); b.cyl(-0.42, 1.04, C0 + 0.12, 0.02, 0.08, 6);
  // Navigation lamps.
  for (const s of [-1, 1]) { b.use(surf(s < 0 ? 0xff2010 : 0x10e050, 0.3, 0, 0, 4)); b.ball(s * 2.03, 2.57, C0 - 0.2, 0.05, 1, 8); }
}

function ring(b: Batch, c: V3, axis: 'x' | 'y' | 'z', R = 0.3) {
  const o = surf(0xe2581c, 0.45, MAT.paint), w = surf(0xdcd8cf, 0.5);
  torus(b, c, R, 0.07, axis, 20, 8, 0.9, (i) => b.use(i % 5 === 0 ? w : o));
}

function ends(b: Batch, hi: boolean) {
  // Aft deck.
  b.use(deckS); grid(b, zsFor(C1, 6.75, hi ? 3 : 1).map((z) => [-CW - 0.05, 0, CW + 0.05].map((x) => [x, AFT, z] as V3)), [0, 1, 0], (p) => [p[2], p[0]]);
  b.use(teak); rbox(b, -CW - 0.1, 0.77, 6.7, CW + 0.1, AFT + 0.2, 6.76, 0);
  b.use(light); rbox(b, -0.48, DECK, C1 - 0.55, 0.48, DECK + 0.17, C1 - 0.27, 0.01); rbox(b, -0.48, DECK, C1 - 0.27, 0.48, DECK + 0.34, C1, 0.01);
  b.use(dark); rbox(b, -0.48, DECK, C1 - 0.02, 0.48, AFT, C1 + 0.03, 0);
  const rail = AFT + 0.78, zEnd = 6.72;
  const run = (a: V3, c: V3) => {
    b.use(dark); sweep(b, [a, c], 0.04, hi ? 8 : 4);
    if (!hi) { b.use(teak); face(b, [a[0], AFT + 0.2, a[2]], [c[0], AFT + 0.2, c[2]], c, a, [a[0] + c[0], 0, 1]); return; }
    const L = Math.hypot(c[0] - a[0], c[2] - a[2]), n = Math.round(L / 0.15);
    b.use(teak);
    b.beam([a[0], AFT + 0.4, a[2]], [c[0], AFT + 0.4, c[2]], 0.05, 0.05);
    for (let i = 1; i < n; i++) { const t = i / n, x = a[0] + (c[0] - a[0]) * t, z = a[2] + (c[2] - a[2]) * t; b.box(x - 0.016, SILL, z - 0.016, x + 0.016, rail, z + 0.016, 'yY'); }
  };
  const sideX = CW + 0.06;
  // Boarding gap on the port side.
  run([sideX, rail, C1], [sideX, rail, zEnd]); run([-sideX, rail, C1 + 0.95], [-sideX, rail, zEnd]); run([-sideX, rail, zEnd], [sideX, rail, zEnd]);
  b.use(dark); rbox(b, -CW, AFT + 0.18, 6.68, CW, SILL, 6.78, 0);
  for (const [x, z] of [[sideX, zEnd], [-sideX, zEnd], [-sideX, C1 + 0.95], [sideX, 5.4], [0, zEnd]]) blk(b, x, 1.1, z, 0.09, rail - 1.05, 0.09);
  if (hi) for (const s of [-1, 1]) {
    b.use(light); for (let j = 0; j < 4; j++) rbox(b, s * (1.12 + j * 0.12), AFT + 0.38, 5.1, s * (1.225 + j * 0.12), AFT + 0.42, 6.65, 0);
    b.use(dark); for (const z of [5.2, 6.5]) blk(b, s * 1.2, AFT, z, 0.06, 0.38, 0.06, 0);
  }
  if (!hi) return;
  ring(b, [-1.0, AFT + 0.42, zEnd + 0.1], 'z'); ring(b, [1.0, AFT + 0.42, zEnd + 0.1], 'z'); ring(b, [CW + 0.2, 1.25, C0 + 0.35], 'x'); ring(b, [-CW - 0.2, 1.25, C0 + 0.35], 'x');

  // Foredeck: pulpit rail, bollards, coiled line and a hatch.
  b.use(steel);
  for (const s of [-1, 1]) {
    const pts: V3[] = [];
    for (const z of [-4.6, -5.6, -6.7]) { const x = s * (beamAt(z) - 0.22); b.tube([x, sheer(z), z], [x, sheer(z) + 0.55, z], 0.02, 6); pts.push([x, sheer(z) + 0.55, z]); }
    pts.push([s * 0.3, sheer(-6.8) + 0.55, -6.85]);
    sweep(b, pts, 0.022, 6, true);
    b.use(surf(0x2b2d2e, 0.5, 1, 0.6));
    b.lathe(s * 0.55, sheer(-6.4), -6.4, [[0.11, 0], [0.07, 0.04], [0.065, 0.2], [0.1, 0.22], [0.09, 0.26], [0, 0.27]], 12);
    b.use(steel);
  }
  b.use(rope);
  const coil: V3[] = []; for (let i = 0; i <= 60; i++) { const a = i * 0.42, r = 0.1 + i * 0.0032; coil.push([0.25 + Math.cos(a) * r, sheer(-5.7) + 0.02 + 0.006 * (i % 2), -5.7 + Math.sin(a) * r]); }
  sweep(b, coil, 0.02, 5);
  b.use(dark); rbox(b, -0.75, sheer(-5.2) - 0.03, -5.6, -0.15, sheer(-5.2) + 0.08, -4.9, 0.02);

  // Tyre fenders.
  b.use(rubber); torus(b, [0, 0.52, Z0 - 0.16], 0.27, 0.12, 'z', 20, 8, 1.0);
  b.use(rope); b.tube([0, 0.85, Z0 - 0.16], [0, sheer(Z0) + 0.06, Z0 + 0.05], 0.018, 5);
  for (const s of [-1, 1]) for (const z of [-3.6, -1.2, 1.2, 3.6, 5.8]) {
    const x = s * (beamAt(z) + 0.13), z2 = z + (s < 0 ? 0.15 : 0);
    b.use(rubber); torus(b, [x, 0.48, z2], 0.21, 0.1, 'x', 16, 8, 0.95);
    b.use(rope); sweep(b, [[x, 0.75, z2], [s * (beamAt(z) + 0.02), sheer(z) + 0.09, z2 + 0.05], [s * (CW + 0.1), sheer(z) + 0.15, z2 + 0.2]], 0.016, 5);
  }
  // String of lanterns and swags along the eaves.
  for (const s of [-1, 1]) for (let i = 0; i < BAYS; i++) {
    const x = s * 1.93, z = C0 + i * BAY;
    b.use(rope); sweep(b, sag([x, 2.5, z], [x, 2.5, z + BAY], 0.16, 6), 0.01, 4);
    if (i === 0) continue;
    b.use(lantern); b.lathe(x, 2.2, z, [[0.03, 0], [0.09, 0.03], [0.115, 0.11], [0.09, 0.19], [0.03, 0.22]], 10, true);
    b.use(brass); b.cyl(x, 2.42, z, 0.045, 0.08, 8); b.cyl(x, 2.08, z, 0.012, 0.12, 4);
  }
}

function bake(p: THREE.Vector3, n: THREE.Vector3, o: number[]) {
  const ax = Math.abs(p.x);
  const under = ss(2.15, 1.6, ax) * ss(C0 - 0.5, C0 + 0.3, p.z) * (1 - ss(C1 - 0.2, C1 + 0.6, p.z)) * (1 - ss(2.62, 2.8, p.y));
  const outward = ax > CW + 0.08 ? ss(0.3, 0.8, n.x * Math.sign(p.x)) : 0;
  const k = under * (1 - outward * 0.85);
  const deep = 1 - ss(0.4, 1.7, ax);
  o[0] = 1 - k * (0.42 + 0.2 * deep + (n.y < -0.5 ? 0.15 : 0));
  let ao = 1;
  if (ax < CW + 0.02 && p.z > C0 - 0.05 && p.z < C1 + 0.05 && p.y < 1.2) ao *= 0.55 + 0.45 * ss(DECK, 1.2, p.y) * (1 - 0.25 * ss(1.1, 1.62, ax));
  if (n.y < -0.5) ao *= 0.75;
  if (ax > CW + 0.08 && ax < CW + 0.14 && p.y > 1.0 && p.y < 1.14) ao *= 0.8;
  if (p.y > 0.7 && p.y < 0.95 && n.y > 0.5 && ax > CW && p.z > C0) ao *= 0.8 + 0.2 * ss(CW + 0.1, 2.0, ax);
  o[1] = ao;
  // Warm pool from the ceiling lamps.
  o[2] = k * (0.5 + 0.7 * ss(DECK, 2.4, p.y)) *  + (p.z > C1 && ax < 1.8 ? 0.5 * (1 - ss(C1, C1 + 2.5, p.z)) : 0);
}

export async function buildBoatGeometry(hi: boolean, pause: () => Promise<void> = async () => {}) {
  const b = new Batch();
  hull(b, hi);
  if (hi) await pause();
  coaming(b); cabin(b, hi);
  if (hi) relief(b);
  if (hi) await pause();
  fittings(b, hi); ends(b, hi);
  return b.build(bake);
}
export const BOARDING = { x: -CW, y: AFT, z: C1 + 0.5 };
