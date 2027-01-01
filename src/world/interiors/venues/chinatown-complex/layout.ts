/**
 * Plan of the section in the local frame of site.ts. The ground floor holds the entrance and a short
 * market aisle; the food centre is one storey up.
 */
import { TENANTS, type Tenant } from './tenants';

export type P2 = [number, number];
export interface Box { x0: number; z0: number; x1: number; z1: number }
export const inBox = (b: Box, x: number, z: number, m = 0) => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m;

export const L2 = 4.8, SLAB = 0.5, SOFFIT = L2 - SLAB;
/** Clear height to the slab on level 2, and the underside of its beams. */
export const H = 4.15, BEAM = 3.6, TUBE = 2.95;
export const ROOF = L2 + H;

// ---- entrance ----
// The doorway itself is fitted to the live facade in front.ts; this is the least extent of the lobby.
export const VEST: Box = { x0: -3.25, x1: 3.25, z0: 0, z1: 3.6 };
export const MARKET: Box = { x0: -3.25, x1: 9, z0: 3.6, z1: 8.2 };
/** Market aisle running alongside the escalators. */
export const SIDE: Box = { x0: 3.35, x1: 9, z0: 8.2, z1: 22 };

// ---- circulation ----
export const ESC = { z0: 5.0, flat: 1.1, run: L2 / Math.tan(Math.PI / 6), lane: 1.0, pitch: 1.55, cx: 1.65, half: 1.6, speed: 0.6 };
export const ELEN = ESC.flat * 2 + ESC.run;
export const LANES = [{ x: ESC.cx - ESC.pitch / 2, up: true }, { x: ESC.cx + ESC.pitch / 2, up: false }];
export const escY = (z: number) => Math.min(1, Math.max(0, (z - ESC.z0 - ESC.flat) / ESC.run)) * L2;

export const STAIR = { x0: -3.1, x1: -0.3, z0: 5.6, n: 15, going: 0.28, land: 1.5 };
export const RISE = L2 / (STAIR.n * 2);
const FLIGHT = STAIR.n * STAIR.going;
export const STAIR_MID = STAIR.z0 + FLIGHT, STAIR_END = STAIR_MID + STAIR.land + FLIGHT;
/** Pitch line of the stair. */
export function stairY(z: number) {
  const s = z - STAIR.z0;
  if (s <= 0) return 0;
  if (s < FLIGHT) return (s / FLIGHT) * (L2 / 2);
  if (s < FLIGHT + STAIR.land) return L2 / 2;
  return L2 / 2 + Math.min(1, (s - FLIGHT - STAIR.land) / FLIGHT) * (L2 / 2);
}
export const TOP = Math.max(ESC.z0 + ELEN, STAIR_END);
/** Opening in the upper slab. */
export const WELL: Box = { x0: STAIR.x0 - 0.1, x1: ESC.cx + ESC.half, z0: 8.2, z1: TOP };
/** Ground floor under and around the circulation. */
export const CORE: Box = { x0: WELL.x0 - 0.1, x1: WELL.x1 + 0.1, z0: MARKET.z1, z1: TOP };

// ---- level 2 ----
export const HALL: Box = { x0: -16, x1: 27.4, z0: 1, z1: 34.6 };
/** Walkable limit on the west side; beyond it lie railed-off views into further rows. */
export const EDGE = 24.6;
/** Stair rising from level 2 toward -z, closed to visitors. */
export const RISER: Box = { x0: -3.6, x1: -2.2, z0: 18.4, z1: 22.4 };
export const PITCH = 3.1, DEPTH = 3.0, BX0 = 6.6, BX1 = BX0 + PITCH * 5;

export interface Stall extends Tenant { i: number; n: number; x: number; y: number; z: number; rot: number; fx: number; fz: number; row: number; w: number; d: number }
export const stalls: Stall[] = [];
/** Rows: first stall centre, step direction, facing. */
const ROWS: { x: number; z: number; n: number; fx: number; fz: number }[] = [
  { x: BX0 + PITCH / 2, z: 4.0, n: 5, fx: 0, fz: 1 },
  { x: BX0 + PITCH / 2, z: 10.4, n: 5, fx: 0, fz: -1 },
  { x: BX0 + PITCH / 2, z: 16.4, n: 5, fx: 0, fz: 1 },
  { x: BX0 + PITCH / 2, z: 22.8, n: 5, fx: 0, fz: -1 },
  { x: BX0 + PITCH / 2, z: 28.8, n: 5, fx: 0, fz: 1 },
  { x: -9.6, z: HALL.z1 - DEPTH, n: 4, fx: 0, fz: -1 },
  { x: HALL.x0 + DEPTH, z: 3.2, n: 7, fx: 1, fz: 0 },
];
/** Aisles between the main rows; `line` is the table centre line. */
export const AISLES = [
  { z0: 4.0, z1: 10.4, line: 7.2, walk: [5.35, 9.05] },
  { z0: 16.4, z1: 22.8, line: 19.6, walk: [17.75, 21.45] },
  { z0: 28.8, z1: HALL.z1, line: 32.6, walk: [30.3] },
];
const CLOSED = new Set([4, 10, 19, 23, 32]);
/** Colour zone of the food floor: the third aisle is green, the rest red. */
export const green = (x: number, z: number) => x > 6 && z > 25.8;
ROWS.forEach((r, row) => {
  for (let k = 0; k < r.n; k++) {
    const i = stalls.length, t = TENANTS[i];
    stalls.push({ ...t, i, n: 200 + i * 7, x: r.x + k * PITCH * Math.abs(r.fz), y: L2, z: r.z + k * PITCH * r.fx, rot: Math.atan2(r.fx, r.fz), fx: r.fx, fz: r.fz, row, w: PITCH, d: DEPTH, open: !CLOSED.has(i), busy: t.busy || (i % 3 !== 0 && !t.look ? 1 + (i % 2) : 0) });
  }
});
/** Footprint of each run of stalls. */
export const BLOCKS: Box[] = [
  { x0: BX0, x1: BX1, z0: 1, z1: 4 }, { x0: BX0, x1: BX1, z0: 10.4, z1: 16.4 }, { x0: BX0, x1: BX1, z0: 22.8, z1: 28.8 },
  { x0: -9.6 - PITCH / 2, x1: -9.6 + PITCH * 3.5, z0: HALL.z1 - DEPTH, z1: HALL.z1 },
  { x0: HALL.x0, x1: HALL.x0 + DEPTH, z0: 3.2 - PITCH / 2, z1: 3.2 + PITCH * 6.5 },
];
export const TOILET: Box = { x0: 1.25, x1: 6.6, z0: 31.2, z1: HALL.z1 };


export const COLS: P2[] = [
  [12.8, 7.2], [19.0, 7.2], [12.8, 19.6], [19.0, 19.6], [19.0, 32.6],
  [-6.6, 8], [-6.6, 14], [-6.6, 20], [-6.6, 26], [-1.0, 20], [-1.0, 26], [4.8, 8], [4.8, 14], [4.8, 20], [4.8, 26],
];
export const COL = 0.27;

export interface Table { x: number; z: number; round: boolean; along: 'x' | 'z'; color: number; seat: number; seats: P2[]; diners: number[]; hw: number; hd: number }
export const tables: Table[] = [];
export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export class Rng {
  constructor(private s: number) { this.s = (Math.floor(s) % 2147483646) + 1; }
  next() { this.s = (this.s * 16807) % 2147483647; return (this.s - 1) / 2147483646; }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  pick<T>(a: readonly T[]) { return a[Math.floor(this.next() * a.length)]; }
}
const rng = new Rng(335);
function addTable(x: number, z: number, along: 'x' | 'z', round = false, fill = 0.74) {
  const seats: P2[] = [], hw = round ? 0.55 : along === 'x' ? 0.6 : 0.38, hd = round ? 0.55 : along === 'x' ? 0.38 : 0.6;
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    if (round) { const t = Math.PI / 4; seats.push([x + a * 0.82 * Math.cos(t), z + b * 0.82 * Math.sin(t)]); }
    else seats.push(along === 'x' ? [x + a * 0.3, z + b * 0.68] : [x + b * 0.68, z + a * 0.3]);
  }
  const diners: number[] = [];
  if (rng.next() < 0.95 || fill === 0) for (let k = 0; k < 4; k++) if (rng.next() < fill) diners.push(k);
  tables.push({ x, z, round, along, hw, hd, seats, diners, color: green(x, z) ? 0x96a070 : [0x96342e, 0x8e302c, 0x9a3830][tables.length % 3], seat: green(x, z) ? (round ? 0xd6d2c2 : 0xa8c8b4) : 0x92302a });
}
for (const [ai, a] of AISLES.entries()) {
  if (ai === 2) {
    for (const x of [12.6, 16.6]) addTable(x, x === 12.6 ? 32.0 : a.line, 'x', true, 0);
    for (const x of [8.0, 9.25, 21.0, 22.25]) addTable(x, a.line, 'x', false, 0.5);
    continue;
  }
  // Pairs of tables between the columns, with a gap to cross.
  for (const x of [7.6, 8.85, 11.4, 14.2, 15.45, 17.6, 20.4, 21.65]) if (ai === 0 || (x > 9 && x < 20)) addTable(x, a.line, 'x', false, ai ? 0.3 : 0.74);
}
// Open seating east of the core and beyond the landing, in tight pairs.
for (const z0 of [3.4, 9.4, 15.4, 21.4]) for (let k = 0; k < 3; k++) {
  const z = z0 + k * 1.25;
  if (z > 4) { addTable(-10.2, z, 'z'); addTable(-6.6, z, 'z'); }
}
addTable(-10.2, 27.6, 'z'); addTable(-6.6, 27.6, 'z'); addTable(-12.6, 26.5, 'z'); addTable(-12.6, 27.75, 'z');
for (const z of [21.1, 22.35, 23.6, 24.85]) { if (z > 23) addTable(-3.0, z, 'z'); addTable(1.0, z, 'z'); }
for (const x of [-3.6, -2.35, 0.4, 1.65]) addTable(x, 28.0, 'x');

/** Tray return stations: x, z, rotation. */
export const RACKS: [number, number, number][] = [[EDGE - 0.4, 13.4, -Math.PI / 2], [EDGE - 0.4, 25.8, -Math.PI / 2], [-13.6, 31.0, Math.PI / 2]];

/** Fluorescent battens on level 2: x, z, and whether they run along x. */
export const TUBES: [number, number, boolean][] = [];
for (const a of AISLES) for (let x = 5.6; x < EDGE - 1; x += 2.6) for (const z of a.walk.length > 1 ? [a.line - 1.5, a.line + 1.5] : [a.line - 1.9, a.line + 0.6]) TUBES.push([x, z, a.walk.length > 1]);
for (let z = 3; z < 31; z += 2.8) for (const x of [-10, -5.2, -1.6, 2.4]) if (!(z > 28 && x > 0) && !inBox(RISER, x, z, 0.5)) TUBES.push([x, z, false]);
for (const z of [12, 14.8, 24.4, 27.2, 7.2, 19.6, 31.7]) TUBES.push([z > 11 && z < 28 && z !== 19.6 ? 23.3 : 25.8, z, false]);
for (let z = 4; z < 31; z += 3.2) TUBES.push([-11.8, z, false]);
TUBES.push([2.4, 30.2, true], [4.6, 30.2, true], [-14.2, 27, false]);
