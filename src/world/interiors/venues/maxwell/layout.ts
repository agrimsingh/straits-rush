/**
 * Plan of Maxwell Food Centre in a local frame: -z runs toward South Bridge Road, -x toward Maxwell Road,
 * y = 0 is the hall floor.
 */
import { SEEN_OPEN, SEEN_SHUT } from './looks';
import { STALLS } from './stalls';

export const SITE = { x: -921.16, z: 290.68, heading: 0.7209, geoId: 'w47298639' };

/** Footprint in local coordinates. */
export const FOOTPRINT: [number, number][] = [[-20.7, -37.6], [-20.7, 43.1], [20.7, 43.1], [20.7, -37.6], [6.7, -37.6], [6.7, -43.2], [-3.9, -43.2], [-3.9, -37.6]];

export const Z0 = -34.5, Z1 = 41.5, X0 = -20.3, X1 = 20.3;
export const ROOF_Z0 = -35.5, ROOF_Z1 = 42.6;
/** Valley lines between the three roof bays. */
export const VALLEYS = [-20.6, -6.9, 6.9, 20.6];
export const EAVE = 4.1, RIDGE = 7.6;

export interface Stall { n: number; zh: string; en: string; kind: string; x: number; z: number; w: number; d: number; face: 1 | -1; open: boolean; row: number }
interface Row { from: number; to: number; back: number; face: 1 | -1; d: number; before: number; dir: 1 | -1 }

export const PITCH = 3.1;
export const GAP0 = 1.0, GAP1 = 4.8;
const I1 = 6.8, I2 = -8.8, D = 3.0;
/** Numbers ascend toward +z on every other row, as mapped in OpenStreetMap. */
const ROWS: Row[] = [
  { from: 1, to: 22, back: 20.1, face: -1, d: 3.1, before: 11, dir: 1 },
  { from: 23, to: 44, back: I1, face: 1, d: D, before: 11, dir: -1 },
  { from: 45, to: 65, back: I1, face: -1, d: D, before: 10, dir: 1 },
  { from: 66, to: 84, back: I2, face: 1, d: D, before: 9, dir: -1 },
  { from: 85, to: 103, back: I2, face: -1, d: D, before: 9, dir: 1 },
];

export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export class Rng {
  constructor(private s: number) { this.s = (s % 2147483646) + 1; }
  next() { this.s = (this.s * 16807) % 2147483647; return (this.s - 1) / 2147483646; }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  pick<T>(a: readonly T[]) { return a[Math.floor(this.next() * a.length)]; }
}

const ALWAYS = new Set([5, 7, 10, 11, 40, 39, 46, 47, 54, 77, 84, 94, 87, 99, 50, 8, 9, 12, ...SEEN_OPEN]), SHUT = new Set(SEEN_SHUT);
export const stalls: Stall[] = [];
ROWS.forEach((r, row) => {
  const count = r.to - r.from + 1;
  for (let i = 0; i < count; i++) {
    const slot = r.dir > 0 ? i : count - 1 - i;
    const s = STALLS[r.from - 1 + i];
    const z = slot < r.before ? GAP0 - PITCH * (r.before - slot - 0.5) : GAP1 + PITCH * (slot - r.before + 0.5);
    const named = !!(s.zh || s.en);
    stalls.push({ ...s, kind: s.kind || 'rice', x: r.back + r.face * r.d, z, w: PITCH, d: r.d, face: r.face, row, open: named && !SHUT.has(s.n) && (ALWAYS.has(s.n) || (z < -12 || hash(s.n * 3.1) > 0.2)) });
  }
});

export const TABLE_Z0 = -31;
export interface Aisle { x0: number; x1: number; r: number; step: number; lines: number[]; walk: number[]; table: number; stool: number }
const ORANGE = 0xa8683a, GREEN = 0x34644a;
export const AISLES: Aisle[] = [
  { r: 0.44, step: 2.45, x0: 9.8, x1: 17.0, lines: [12.5, 14.3], walk: [10.85, 15.95], table: ORANGE, stool: 0x2c56a0 },
  { r: 0.55, step: 2.65, x0: -5.8, x1: 3.8, lines: [-2.75, 0.75], walk: [-4.7, -1.0, 2.7], table: ORANGE, stool: 0xd0a020 },
  { r: 0.55, step: 2.65, x0: -20.1, x1: -11.8, lines: [-14.4, -17.8], walk: [-12.85, -16.1], table: GREEN, stool: 0xa83028 },
];

export interface Table { x: number; z: number; aisle: number; r: number; seats: [number, number][]; color: number; bare?: boolean }
export const tables: Table[] = [];
AISLES.forEach((a, ai) => a.lines.forEach((x0, li) => {
  const { r, step } = a, rng = new Rng(410 + ai * 17 + li * 5);
  // Each line wanders and the spacing varies, with the second line set half a step along.
  let z = TABLE_Z0 + (li ? step * 0.45 : 0);
  for (let i = 0; z < 38.3; i++, z += step * rng.range(0.9, 1.12) + (rng.next() < 0.12 ? 0.7 : 0)) {
    if (z > GAP0 - 1.1 && z < GAP1 + 1.1) { z = GAP1 + 1.1 + (li ? step * 0.4 : 0); }
    const bare = ai === 1 && li === 0 && i === 4;
    // The close reference view keeps its table where it was.
    if (bare) z = -19.8;
    const sway = ai === 0 ? 0.04 : 0.2;
    const x = bare ? -2.7 : x0 + Math.sin(z * 0.23 + li * 2 + ai) * sway + rng.range(-0.08, 0.08) * (ai === 0 ? 0.5 : 1);
    const seats: [number, number][] = [], turn = Math.PI / 4 + (bare ? 0 : rng.range(-0.3, 0.3));
    for (let k = 0; k < 4; k++) { const t = turn + (k * Math.PI) / 2, R = r + 0.3; seats.push([x + Math.cos(t) * R, z + Math.sin(t) * R]); }
    tables.push({ x, z, aisle: ai, r, seats, color: ai === 1 && (i < 2 || bare || (i + li * 2 + (z > 0 ? 2 : 0)) % 3 === 1) ? GREEN : a.table, bare });
  }
}));

export const frameZ = Array.from({ length: 25 }, (_, i) => Z0 + ((Z1 - Z0) * i) / 24);
/** Free-standing columns under each valley. */
export const columns: [number, number][] = [];
for (let i = 0; i < frameZ.length; i += 2) columns.push([-20.0, frameZ[i]], [20.2, frameZ[i]]);

export interface Box { x0: number; z0: number; x1: number; z1: number }
export const TOILET: Box = { x0: -11.8, x1: -5.8, z0: -34.2, z1: -26.9 };
export const SHRINE: Box = { x0: 11.9, x1: 14.9, z0: 39.7, z1: 41.6 };
export const PORCH = { x0: -6.5, x1: 4.5, z0: -43.0, z1: -34.5 };
