/** Street structures of Bayfront exits A and B, resident independently of the interior. */
import type { Atlas } from '../kit/atlas';
import { Build, M, lit } from '../kit/build';
import { P, type Surf, type V3 } from '../kit/mesh';
import { board, dirSign, drawDest, entranceSign } from '../kit/signs';
import type { NetStation } from '../network';
import { Rng } from '../../../core/rng';
import { LIP, XA, XB, bfFrame } from './bayfront-site';

const stone: Surf = { c: 0x8e877c, p: P.stone, r: 0.75 };
const tile: Surf = { c: 0x8a8178, p: P.tile, r: 0.45 };
const pave: Surf = { c: 0x5f5b57, p: P.tile, r: 0.4 };
const flags: Surf = { c: 0x8a8276, p: P.paver, r: 0.7 };
const fascia: Surf = { c: 0x55595c, p: P.brushed, r: 0.4, m: 0.6 };
const alu: Surf = { c: 0xa9adb0, p: P.brushed, r: 0.35, m: 0.7 };
const cream: Surf = { c: 0xd2cdc2, p: P.panel, r: 0.35 };
const glazing: Surf = { c: 0x5d7f7a, r: 0.05, e: 0.3 * 8 };
const soffit: Surf = { c: 0xb8b8b4, p: P.ceiling, r: 0.45, m: 0.3 };
const PI = Math.PI, LA = XA.top + LIP, LB = XB.top + LIP;
/** The pavement around exit A stands above the station datum. */
const KERB_A = 0.17;

export function buildExterior(A: Atlas, st: NetStation, ground: number) {
  const B = new Build(bfFrame(ground), A, 0);
  B.chunk('exterior');
  const o = B.o, g = B.g;
  const lamps: V3[] = [];
  const zone = B.bakes.zone(15, -2, -130, 45, 15, 125, [0.22, 0.21, 0.19]);
  B.bakes.zones[zone].corners = false; B.zone = zone;
  // Covered lobbies are partly sheltered; everything else is open air.
  const covered = (x: number, y: number, z: number) =>
    (x > 21.7 && x < 28.3 && z > 58 && z < LA + 0.2 && y < 3.5) || (x > 31 && x < 36.2 && z > -118 && z < LB + 0.2 && y < 3.6);
  B.bakes.enclosure = (x, y, z) => (covered(x, y, z) ? 0.55 : 0);
  const lamp = (x: number, y: number, z: number) => { B.downlight(x, y + 0.01, z, 6, 7); };
  const led = A.add('led', 256, 36, (c, w, h) => drawDest(c, w, h, 'Welcome to Bayfront'));

  // ---------- Exit A ----------
  const H = 3.6, front = 21.0, K = KERB_A, zs = XA.top - 1.5;
  o.floor(pave, 21.2, 58, XA.x1, zs, K);
  o.floor(pave, 21.2, zs, XA.x0, LA, K);
  o.box(pave, 21.2, -0.3, 58, XA.x1, K, zs, 'yY');
  o.box(pave, 21.2, -0.3, zs, XA.x0, K, LA, 'yY');
  B.slope(M.tread, XA.x0, XA.x1, zs - 1.2, K + 0.005, zs, 0.02);
  // canopy with a slim metal edge
  o.box(fascia, front - 0.4, H + 0.01, 57.6, 29.8, H + 0.4, 108, 'y');
  o.floor(soffit, front - 0.4, 57.6, 29.8, 108, H + 0.01, true);
  o.box(alu, front - 0.44, H + 0.3, 57.56, front - 0.4, H + 0.42, 108);
  o.box(alu, front - 0.44, H + 0.3, 57.56, 29.8, H + 0.42, 57.6);
  for (let z = 60; z < 108; z += 2.6) o.box(fascia, front - 0.3, H - 0.12, z - 0.06, 22.6, H, z + 0.06, 'Y');
  // curved louvred cowl above the lobby
  const cowl: [number, number][] = [[22.6, H + 0.4], [29.8, H + 0.4], [29.8, H + 3.0], [25.2, H + 3.0]];
  for (let i = 1; i <= 10; i++) { const a = PI / 2 + (i / 10) * PI / 2; cowl.push([25.2 + Math.cos(a) * 2.6, H + 0.4 + Math.sin(a) * 2.6]); }
  cowl.pop();
  o.extrude({ c: 0x9a9fa2, p: P.louvre, r: 0.4, m: 0.6 }, cowl, 59, 84, { closed: true, caps: true });
  for (let z = 59; z <= 84.1; z += 2.5) o.extrude(fascia, cowl.map(([x, y]) => [x - 0.06, y + 0.06] as [number, number]), z - 0.05, z + 0.05, { closed: true });
  // rear wall
  o.box(stone, XA.x1, -0.3, 58, 29.8, H + 0.4, 84, 'yxY');
  o.wall(tile, XA.x1, 58, XA.x1, LA, 0, H);
  o.box(stone, XA.x0 - 0.2, 0, LA, XA.x1, H, 84, 'yYz');
  o.wall(tile, XA.x0 - 0.2, LA, XA.x1, LA, 0, H);
  B.onWall(dirSign(A, [{ d: 'd', codes: ['CC34', 'DT16'], t: 'MRT' }]), XA.x, 2.3, LA, 2.8, 0.34, PI, lit());
  o.box({ c: 0x9a9c9c, p: P.brushed, r: 0.4, m: 0.4 }, XA.x1 - 0.5, K, 59, XA.x1, 1.25, 62.4, 'y');
  B.onWall(board(A, 'map'), XA.x1, 1.7, 64.8, 1.2, 1.2, -PI / 2);
  B.onWall(led, XA.x1, 2.9, 64.8, 3.0, 0.42, -PI / 2, lit(1.2));
  // glazing with steel fins
  const glaze = (ax: number, az: number, bx: number, bz: number) => {
    g.wall(glazing, ax, az, bx, bz, K, H);
    const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 1.8));
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    o.box(fascia, x0 - 0.08, 0, z0 - 0.08, x1 + 0.08, K + 0.15, z1 + 0.08);
    for (let i = 0; i <= n; i++) o.cbox(M.steel, ax + ((bx - ax) * i) / n, K, az + ((bz - az) * i) / n, 0.1, H - K, 0.1, 'yY');
    o.box(M.steel, x0 - 0.04, 2.7, z0 - 0.04, x1 + 0.04, 2.76, z1 + 0.04);
    o.box(fascia, x0 - 0.06, H - 0.15, z0 - 0.06, x1 + 0.06, H, z1 + 0.06);
  };
  glaze(21.75, 58.2, XA.x1, 58.2); glaze(21.75, 58.2, 21.75, 62.2); glaze(21.75, 67.5, 21.75, LA); glaze(21.75, LA, XA.x0 - 0.2, LA);
  // flood-gate portal in stainless
  for (const z of [62.2, 67.5]) { o.cbox(alu, 21.8, K, z, 0.45, H - K, 0.4, 'yY'); o.cbox(M.darkMetal, 21.8, K, z + (z < 64 ? 0.2 : -0.2), 0.12, 2.6, 0.03, 'yY'); }
  o.box(alu, 21.6, 2.75, 62.2, 22.0, H, 67.5, 'Y');
  o.panel(lit(), 21.59, 3.17, 64.85, 4.6, 0.65, -PI / 2, entranceSign(A, st, 'A'));
  // kerb wall beside the escalators
  o.box(M.wall, XA.x0 - 0.25, -0.5, 68.5, XA.x0, 1.1, LA, 'y');
  o.box(alu, XA.x0 - 0.28, 1.1, 68.47, XA.x0 + 0.03, 1.14, LA);
  B.hang(entranceSign(A, st, 'A'), 21.6, 3.1, 70.2, 3.2, 0.45, -PI / 2, H, null);
  for (const z of [76.5, 81]) B.hang(entranceSign(A, st, 'A'), XA.x0 - 0.25, 2.9, z, 3.2, 0.45, -PI / 2, H, null);
  B.hang(entranceSign(A, st, 'A'), 25.2, 3.1, 58.05, 3.6, 0.5, PI, H, null);
  B.hang(dirSign(A, [{ d: 'd', t: 'Way in' }]), XA.x, 2.95, XA.top - 1.6, 1.8, 0.22, PI, H, dirSign(A, [{ d: 'u', t: 'Bayfront Ave', ex: 'A' }]));
  for (let z = 60; z < LA; z += 4) { lamp(22.7, H, z); lamp(26.5, H, z); }
  lamps.push([23, 3, 64], [23, 3, 71]);

  // ventilation block
  o.box(stone, 22.6, -0.5, 84, 29.8, 9.5, 115.5, 'y');
  o.box(fascia, 22.4, 9.5, 83.8, 30, 9.9, 115.7);
  o.box({ c: 0x6f6a62, p: P.stone, r: 0.8 }, 21.4, -0.5, 84, 22.6, 0.6, 115.5, 'y');
  const louv: Surf = { c: 0x3c3f42, p: P.louvre, r: 0.5, m: 0.5 };
  const vent = (x: number, z: number, rot: number, w: number, y0: number, y1: number) => o.at(x, 0, z, rot, () => {
    o.wall(louv, -w / 2, 0.03, w / 2, 0.03, y0, y1);
    o.box(fascia, -w / 2 - 0.1, y0 - 0.1, 0, w / 2 + 0.1, y0, 0.12); o.box(fascia, -w / 2 - 0.1, y1, 0, w / 2 + 0.1, y1 + 0.1, 0.12);
    const n = Math.round(w / 1.8);
    for (let i = 0; i <= n; i++) o.cbox(fascia, -w / 2 + (w * i) / n, y0, 0.06, 0.1, y1 - y0, 0.12, 'yY');
    for (let y = y0 + 0.3; y < y1; y += 0.45) o.quad(fascia, [-w / 2, y, 0.12], [w / 2, y, 0.12], [w / 2, y + 0.12, 0.03], [-w / 2, y + 0.12, 0.03]);
  });
  for (let z = 88.7; z < 112; z += 7) {
    vent(22.6, z, -PI / 2, 5.4, 5.0, 8.8); vent(29.8, z, PI / 2, 5.4, 5.0, 8.8);
    o.wall({ c: 0x55585a, r: 0.5, m: 0.4 }, 22.57, z - 1.2, 22.57, z + 0.8, 0.6, 2.9);
  }
  vent(26.2, 84, PI, 5.6, 7.0, 9.1); vent(26.2, 115.5, 0, 5.6, 5, 8.8);
  // taxi kerb canopy columns
  for (let z = 74; z < 108; z += 5.2) { o.cyl(alu, 21.6, 0, z, 0.12, H, 10); lamp(21.9, H, z + 2.6); }
  lamps.push([21.5, 3, 80], [21.5, 3, 96]);

  // planting beds
  const r = new Rng(12);
  const bed = (x0: number, z0: number, x1: number, z1: number, n: number) => {
    o.box({ c: 0x9a968e, r: 0.8 }, x0, -0.4, z0, x1, 0.45, z1, 'yY');
    o.floor({ c: 0x3d3226, p: P.concrete, r: 0.95 }, x0, z0, x1, z1, 0.45);
    for (let i = 0; i < n; i++) shrub(B, r, r.range(x0 + 0.25, x1 - 0.25), 0.45, r.range(z0 + 0.25, z1 - 0.25));
  };
  bed(21.2, 55, 29.8, 57.9, 36);
  bed(22.2, 73.6, 23.1, 83.6, 22);
  bed(21.0, 58.4, 21.6, 61.8, 7);

  // ---------- Exit B: recessed beneath a forecourt canopy tied into the hotel front ----------
  const HB = 3.8, zf = -121, zb = -104, xw = 30.0, xe = 40.5, bs = XB.top - 1.5;
  o.floor(flags, xw, zf, xe, bs, 0.02);
  o.floor(flags, xw, bs, XB.x0, LB, 0.02);
  o.floor(flags, XB.x1, bs, xe, LB, 0.02);
  // canopy
  o.box({ c: 0xc9c6bf, r: 0.5 }, xw, HB + 0.01, zf + 0.5, xe, HB + 0.32, zb, 'y');
  o.floor({ c: 0xcfcfcb, p: P.ceiling, r: 0.4, m: 0.3 }, xw, zf + 0.5, xe, zb, HB + 0.01, true);
  o.box(alu, xw - 0.03, HB, zf + 0.47, xe, HB + 0.08, zb, 'yY');
  // enclosure
  o.box(cream, XB.x0 - 0.4, -0.5, -114.5, XB.x0, HB, zb, 'yY');
  o.box(cream, XB.x1, -0.5, -116, xe, HB, zb, 'yY');
  o.box(cream, XB.x0, 0, LB, XB.x1, HB, zb, 'yY');
  for (const [a, b, c, d] of [[XB.x0 - 0.41, -114.51, XB.x0 + 0.01, zb + 0.01], [XB.x1 - 0.01, -116.01, xe, zb + 0.01]]) o.box(M.skirt, a, 0, b, c, 0.15, d, 'yY');
  vent(XB.x0 - 0.4, -109.5, -PI / 2, 6, 1.2, 3.0); vent(XB.x, zb, 0, 3.6, 1.2, 3.0);
  B.onWall(dirSign(A, [{ d: 'd', codes: ['CC34', 'DT16'], t: 'MRT' }]), XB.x, 2.3, LB, 2.8, 0.34, PI, lit());
  o.box(cream, XB.x0 - 0.4, 3.0, -114.6, XB.x1, HB, -114.2, 'Y');
  o.panel(lit(), XB.x, 3.4, -114.62, 4.4, 0.62, PI, entranceSign(A, st, 'B'));
  // lift lobby beside the escalators
  o.box(M.steel, XB.x1 + 0.9, 0, -116.06, XB.x1 + 2.1, 2.2, -116, 'yZ');
  o.box(M.darkMetal, XB.x1 + 1.49, 0, -116.07, XB.x1 + 1.51, 2.2, -116, 'yZ');
  B.onWall(dirSign(A, [{ i: 'lift', t: 'MRT' }]), XB.x1 + 1.5, 2.9, -116, 1.6, 0.3, PI, lit());
  // columns on stone plinths
  for (const z of [-119.6, -110.5]) {
    o.cbox({ c: 0xdcdcd8, r: 0.5 }, xw + 0.6, 0, z, 0.5, HB, 0.5, 'yY');
    o.cbox(flags, xw + 0.6, -0.2, z, 0.9, 1.0, 0.9);
  }
  B.onWall(board(A, 'info'), xw + 0.6, 1.8, -119.85, 0.4, 0.6, PI);
  o.panel(lit(), xw - 0.04, HB - 0.3, -117.5, 3.0, 0.42, -PI / 2, entranceSign(A, st, 'B'));
  o.box(M.black, xw - 0.03, HB - 0.53, -119.02, xw + 0.03, HB, -115.98);
  for (let z = -118.5; z < LB; z += 3.5) { lamp(32.4, HB, z); lamp(34.8, HB, z); }
  lamp(37.3, HB, -118.5);
  lamps.push([33.6, 3, -116], [33.6, 3, -110]);
  return { B, lamps };
}

/** Clump of arching leaves. */
function shrub(B: Build, r: Rng, x: number, y: number, z: number) {
  const h = r.range(0.45, 0.9), c = r.pick([0x3f5a28, 0x4d6a2c, 0x6e3328, 0x5a3028, 0x35502a, 0x58702e]);
  const f: Surf = { c, p: P.leaf, r: 0.6 };
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = r.range(0, PI * 2), ca = Math.cos(a), sa = Math.sin(a), L = h * r.range(0.6, 1.15), reach = L * r.range(0.35, 0.9), w = r.range(0.07, 0.12);
    const ox = x + ca * 0.08, oz = z + sa * 0.08;
    const pt = (t: number, s: number): V3 => {
      const d = reach * t * t + 0.05 * t, ww = w * Math.sin(Math.PI * Math.min(0.98, t * 0.9 + 0.08)) * s;
      return [ox + ca * d - sa * ww, y + L * Math.sin(t * 2.0) * 1.1, oz + sa * d + ca * ww];
    };
    for (let k = 0; k < 2; k++) {
      const t0 = k / 2, t1 = (k + 1) / 2, uv: [number, number, number, number] = [0, t0, 1, t1];
      B.o.quad(f, pt(t0, -1), pt(t0, 1), pt(t1, 1), pt(t1, -1), uv, 0);
      B.o.quad(f, pt(t0, 1), pt(t0, -1), pt(t1, -1), pt(t1, 1), uv, 0);
    }
  }
}
