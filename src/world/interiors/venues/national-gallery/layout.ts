import { anchor, F0, F1, F2, FB, lx, lz } from './frame';

export { F0, F1, F2, FB };
export type P2 = [number, number];
export interface Box2 { x0: number; x1: number; z0: number; z1: number }
export const box = (x0: number, x1: number, z0: number, z1: number): Box2 => ({ x0, x1, z0, z1 });
export const inBox = (b: Box2, x: number, z: number, m = 0) => x >= b.x0 - m && x <= b.x1 + m && z >= b.z0 - m && z <= b.z1 + m;
export const ringOf = (b: Box2): P2[] => [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]];

/** Inner faces of the atrium, just inside the landmark shell. */
export const AX = -16.25, XR = -8.75, XL = -23.75, XI = -28.65, ZI0 = -20.85, ZI1 = 8.05, ZF = 21.5, ZB = -29.7;
export const ROOF = 24.6, SLAB = 0.55;
/** Glazed filigree zone of the canopy; broad gold soffits close both ends. */
export const SKY = { z0: -9, z1: 12 };
export const leftX = (z: number) => (z > ZI0 && z < ZI1 ? XI : XL);
export const inAtrium = (x: number, z: number, m = 0) => z > ZB - m && z < ZF + m && x < XR + m && x > (z > ZI0 - m && z < ZI1 + m ? XI : XL) - m;
export const ATRIUM: P2[] = [[XL, ZF], [XR, ZF], [XR, ZB], [XL, ZB], [XL, ZI0], [XI, ZI0], [XI, ZI1], [XL, ZI1]];

/** A straight flight from (za, ya) up to (zb, yb), broken by flat landings. With `ax` it runs along x and the axes swap. */
export interface Flight { x0: number; x1: number; za: number; zb: number; ya: number; yb: number; runs: number; land: number; steps: number; ax?: boolean }
export function flightLen(f: Flight) { return Math.abs(f.zb - f.za); }
export function flightRuns(f: Flight) {
  const L = flightLen(f), run = (L - f.land * (f.runs - 1)) / f.runs, rise = (f.yb - f.ya) / f.runs;
  return Array.from({ length: f.runs }, (_, i) => ({ s0: i * (run + f.land), s1: i * (run + f.land) + run, y0: f.ya + i * rise, y1: f.ya + (i + 1) * rise }));
}
export function flightY(f: Flight, s: number) {
  const L = flightLen(f), run = (L - f.land * (f.runs - 1)) / f.runs, rise = (f.yb - f.ya) / f.runs;
  if (s <= 0) return f.ya; if (s >= L) return f.yb;
  const i = Math.min(f.runs - 1, Math.floor(s / (run + f.land)));
  return f.ya + rise * (i + Math.min(1, (s - i * (run + f.land)) / run));
}
export const flightS = (f: Flight, z: number) => (z - f.za) * Math.sign(f.zb - f.za);
export const flightZ = (f: Flight, s: number) => f.za + s * Math.sign(f.zb - f.za);
/** Plan point of a flight: across a, along s. */
export const fpt = (f: { ax?: boolean }, a: number, s: number): P2 => (f.ax ? [s, a] : [a, s]);
export const fbox = (f: { ax?: boolean }, a0: number, a1: number, s0: number, s1: number) => { const p = fpt(f, a0, Math.min(s0, s1)), q = fpt(f, a1, Math.max(s0, s1)); return box(p[0], q[0], p[1], q[1]); };

/** The sunken concourse of the Padang Atrium between two descending stairs. */
export const PIT = box(-20.2, -9.9, -26.2, 17.6);
const flight = (x0: number, x1: number, za: number, zb: number, ya = FB, yb = F0, ax = false): Flight => ({ x0, x1, za, zb, ya, yb, runs: 2, land: 1.5, steps: 17, ax });
export const REAR = flight(PIT.x0, -11.95, -13.6, PIT.z0);
export const FRONT = flight(PIT.x0, -11.95, 5.0, PIT.z1);

/** Escalator climbing from za to zb. */
export interface Esc { x: number; za: number; zb: number; ya: number; yb: number; ax?: boolean }
export const ESC_FLAT = 1.3, ESC_SPEED = 0.9;
export const escLen = (e: Esc) => Math.abs(e.zb - e.za);
export const escY = (e: Esc, s: number) => e.ya + (e.yb - e.ya) * Math.min(1, Math.max(0, (s - ESC_FLAT) / (escLen(e) - 2 * ESC_FLAT)));
const esc = (f: Flight, x: number): Esc => ({ x, za: f.za, zb: f.zb, ya: f.ya, yb: f.yb, ax: f.ax });

export const B1 = box(XI, XR, -7.7, -3.5);
export const B2 = box(XI, XR, -11.6, -7.6);
export const TREES = [{ x: -18.6, z: -0.6, y: FB, fork: 17.0, spread: 5.4 }, { x: -22.0, z: -16.5, y: F0, fork: 17.6, spread: 4.2 }];

/** Supreme Court wing. */
export const RX = -63.7;
export const LIB = { x: RX, z: -5.6, r: 7.8, col: 5.5, mezz: 4.1, spring: 7.6, dome: 4.2 };
export const CORR = box(RX + LIB.r + 0.4, XI - 0.3, -8.2, -3.0);
export const CORR_H = 4.2, VAULT = 1.5;
/** Side corridor past the library to the historical lobby. */
export const LINK = box(-54.6, -49.4, CORR.z1, 11);
export const OCULUS = { x: -52, z: 4, r: 1.2 };
/** Historical lobby under the great dome; the arcades stand `aisle` inside its walls. */
export const LOBBY = box(-74.6, -49.4, 11, 26.6);
export const LOBBY_H = 8.6, AISLE = 3.2, AISLE_H = 5.0;
export const VOID = box(-68, -60, 17.3, 20.3);
/** Stair to the library mezzanine, behind the west wall. */
export const LSTH = box(RX - 15.4, RX - 8.2, -7.4, -3.8);
/** Switchback: the first flight climbs west, the second returns east to the mezzanine. */
export const LST: Flight = { x0: -7.4, x1: -5.7, za: RX - 9.8, zb: RX - 13.8, ya: F1, yb: F1 + LIB.mezz / 2, runs: 1, land: 0, steps: 12, ax: true };
export const LST2: Flight = { x0: -5.5, x1: -3.8, za: RX - 13.8, zb: RX - 9.8, ya: F1 + LIB.mezz / 2, yb: F1 + LIB.mezz, runs: 1, land: 0, steps: 12, ax: true };

/** City Hall wing. */
export const SPINE = box(PIT.x1, 9, -9.6, -0.4);
export const SPINE_H = 4.8, JAMB = 1.6;
/** Singapore Courtyard floor; its galleries reach GAL further out. */
export const CT = box(4, 36, -13, 3);
export const GAL = 3, CT_ROOF = 19.2;
export const CT_OUT = box(CT.x0 - GAL, CT.x1 + GAL, CT.z0 - GAL, CT.z1 + GAL);
export const WELL = box(SPINE.x1, 22.4, -9.6, -0.4);
export const CST = flight(-6.0, WELL.z1, WELL.x0, WELL.x1, FB, F0, true);
export const ESCS: Esc[] = [esc(REAR, -10.75), esc(FRONT, -10.75), esc(CST, -8.75), esc(CST, -7.2)];
export const G1 = box(8, 32, CT_OUT.z1 + 0.5, 19.5);
export const G1_H = 4.0;
export const G2 = box(8, 30, -29.5, CT_OUT.z0 - 0.5);
export const G2_H = 4.0;
/** Lift lobbies on the bridge levels, opening onto galleries over the courtyard. */
export const U3 = box(XR + 0.8, CT.x0, -12, 1);
export const U_H = 3.8;
export const BAL3 = box(CT.x0, CT.x0 + 3, CT.z0, CT.z1);

/** Doorways: centre along the wall and half width. */
export const D_CORR = { z: -5.6, half: 1.4, h: 3.4 };
export const D_U3 = { z: -5.6, half: 1.5, h: 3.3 };
export const D_U4 = { z: -9.6, half: 1.4, h: 3.2 };
export const D_G1 = { x: 29.14, half: 1.6, h: 3.2 };
export const D_G2 = { x: 24.57, half: 1.6, h: 3.2 };

/** Lift stops: where the doors are, facing (dx, dz). */
export const LIFTS = [
  { name: 'B1 Concourse', x: 2, y: FB, z: SPINE.z0, dz: 1 },
  { name: 'Level 3 · Lower Link Bridge', x: -3, y: F1, z: U3.z1, dz: -1 },
  { name: 'Level 4 · Upper Link Bridge', x: -3, y: F2, z: U3.z1, dz: -1 },
];

export interface Door { id: string; x: number; z: number; out: number; half: number; h: number }
function door(id: string, z: number, out: number): Door {
  const a = anchor(id);
  // Anchors sit half a metre outside the glazing.
  const x = a ? lx(a.pos[0], a.pos[2]) : AX, zz = a ? lz(a.pos[0], a.pos[2]) - out * 0.5 : z;
  const ok = Math.abs(x - AX) < 3 && Math.abs(zz - z) < 3;
  return { id, x: ok ? x : AX, z: ok ? zz : z, out, half: 2.4, h: 3.2 };
}
export const DOORS: Door[] = [door('padang-entrance', ZF, 1), door('lane-entrance', ZB, -1)];
export const APRON = 3.5;

export type Zone = 'atrium' | 'corr' | 'lib' | 'lobby' | 'spine' | 'court' | 'g1' | 'g2' | 'upper';
export function zoneAt(x: number, y: number, z: number): Zone | null {
  if (y < FB - 1) return null;
  if (inAtrium(x, z, 0.3)) return y < ROOF + 1 ? 'atrium' : null;
  if (x > PIT.x1 - 0.5) {
    if (y < -1) return inBox(SPINE, x, z, 0.5) ? 'spine' : inBox(WELL, x, z, 0.5) ? 'court' : null;
    if (y > F1 - 0.6 && inBox(U3, x, z, 1) && x < CT.x0) return 'upper';
    if (inBox(CT_OUT, x, z, 0.3) && y < CT_ROOF) return 'court';
    return inBox(G1, x, z, 0.6) ? 'g1' : inBox(G2, x, z, 0.6) ? 'g2' : null;
  }
  if (y < F1 - 1) return null;
  if (Math.hypot(x - LIB.x, z - LIB.z) < LIB.r + 0.3 || inBox(LSTH, x, z, 0.3)) return 'lib';
  if (inBox(CORR, x, z, 0.6) || inBox(LINK, x, z, 0.3)) return 'corr';
  return inBox(LOBBY, x, z, 0.3) ? 'lobby' : null;
}
