// Seating layout and the people who use the hall. Pure data, shared by the geometry and the crowd groups.
import type { CrowdSpot } from '../../crowds/api';
import { rng, toWorld } from '../_kit/meta';
import { COLUMNS, FLOOR, KIOSK, KIOSK_X, ORIGIN, ROT, RUNS, STALLS, TABLES, beside, edgeDist, inRect, octDist, toPlan, type Table } from './plan';
import { frontOf } from './fronts';
import { FRAME_POSTS } from './support';

const jit = (v: number) => { const s = Math.sin(v * 12.9898 + 4.1) * 43758.5453; return s - Math.floor(s); };
/** Extra seating packed beside the corridor on either side of the kiosk. */
const MORE: Table[] = [[-1.03, 13.61, 2.77], [-2.88, 12.85, 2.77], [1.37, 12.91, 2.79], [-0.06, 10.88, 2.85], [-1.98, 10.32, 2.85], [2.28, 10.02, 2.91], [0.68, 8.12, 2.96], [-1.29, 7.77, 2.96], [3.01, 6.5, 3], [2.68, -6.18, -2.92], [0.28, -7.7, -2.84], [-1.67, -7.27, -2.82], [1.79, -9.63, -2.83], [-0.61, -10.49, -2.81], [-2.5, -9.86, -2.81]].map(([x, z, rot]) => ({ x, z, rot, long: false, tone: 1 }));
/** Seating in the open pockets along the northern half of the corridor. */
const NORTH: Table[] = [[1.88, -11.58, -2.81], [-0.2, -12.6, -2.8], [-2.4, -12.2, -2.8], [-0.3, -15.3, -2.8], [-2.5, -15.0, -2.8], [12.48, -28.89, -2.82], [13.88, -30.2, -2.82], [11.59, -30.73, -2.82], [-3.25, -26.1, -2.8], [-5.25, -26.52, -2.8], [-4.64, -28.57, -2.8], [-6.7, -24.64, -2.8]].map(([x, z, rot]) => ({ x, z, rot, long: false, tone: 2 }));
export const ALL_TABLES: Table[] = [...TABLES, ...MORE, ...NORTH];
/** Evening diners: mostly dark and mid tones, with a few pale office shirts. */
const STYLES = ['nightlife', 'shopper', 'hawker', 'nightlife', 'visitor', 'nightlife', 'tourist', 'staff', 'nightlife', 'office', 'shopper', 'seniors'];

/** Frame of a table, nudged off the grid. */
export const tablePose = (t: Table): [number, number, number] => [t.x + (jit(t.x + t.z) - 0.5) * 0.16, t.z + (jit(t.z * 2.1 - t.x) - 0.5) * 0.16, t.rot + (jit(t.x * 0.7 + t.z * 3.3) - 0.5) * 0.12];
export const isRound = (t: Table) => !t.long && octDist(t.x, t.z) < 17;

export interface Seat { sx: number; sz: number; x: number; z: number; taken: boolean }
/** Stools around table i, in the table's frame. */
export function seatsOf(t: Table, i: number): Seat[] {
  const R = rng(4000 + i * 3), round = isRound(t), e = edgeDist(t.x, t.z), north = t.z < -4 && e < 9, busy = R() < (north ? 1 : e < 12 ? 0.9 : 0.4), fill = north ? 0.6 + R() * 0.3 : 0.4 + R() * 0.45;
  const base: [number, number][] = t.long ? [[-0.42, -0.64], [-0.42, 0.64], [0.42, -0.64], [0.42, 0.64]] : [0, 1, 2, 3].map((k) => [Math.cos(k * 1.5708) * (round ? 0.78 : 0.72), Math.sin(k * 1.5708) * (round ? 0.78 : 0.72)]);
  return base.map(([sx, sz]) => {
    const taken = busy && R() < fill, k = taken ? 0.95 : 1 + R() * 0.2;
    return { sx, sz, taken, x: sx * (t.long ? 1 : k) + (R() - 0.5) * (taken ? 0.04 : 0.2), z: sz * k + (R() - 0.5) * 0.06 };
  });
}

const frame = { origin: ORIGIN, rotationY: ROT };
/** A person at local (x, z) facing the local direction (dx, dz). */
function spot(x: number, z: number, dx: number, dz: number, o: Partial<CrowdSpot>): CrowdSpot {
  const [wx, wy, wz] = toWorld(frame, [x, FLOOR, z]);
  return { pos: { x: wx, y: wy, z: wz }, heading: Math.atan2(-dx, -dz) + ROT, ...o };
}
const turn = (rot: number, x: number, z: number): [number, number] => [x * Math.cos(rot) + z * Math.sin(rot), -x * Math.sin(rot) + z * Math.cos(rot)];

/** Where staff stand inside a stall, in its frame: in the aisle behind the counter. */
export function staffSpots(id: number, w: number, d: number): [number, number][] {
  const zf = d / 2, flip = id % 2 ? -1 : 1, z = zf - 0.95;
  return d > 2.6 ? [[flip * w * 0.3, z], [-flip * w * 0.36, z - 0.25]] : [[flip * w * 0.25, z]];
}

export function hallPeople(): { diners: CrowdSpot[]; staff: CrowdSpot[]; queue: CrowdSpot[] } {
  const R = rng('lps-people'), diners: CrowdSpot[] = [], staff: CrowdSpot[] = [], queue: CrowdSpot[] = [];
  const styles = STYLES;
  ALL_TABLES.forEach((t, i) => {
    const [px, pz, rot] = tablePose(t), near = edgeDist(t.x, t.z) < 14, style = styles[Math.floor(R() * styles.length)];
    for (const s of seatsOf(t, i)) {
      if (!s.taken) continue;
      const [ox, oz] = turn(rot, s.x, s.z), [fx, fz] = turn(rot, t.long ? 0 : -s.x, -s.z), q = R();
      diners.push(spot(px + ox, pz + oz, fx, fz, { pose: q < 0.55 ? 'eat' : q < 0.72 ? 'drink' : q < 0.88 ? 'sitphone' : 'sit', seatHeight: 0.55, style: R() < 0.25 ? style : styles[Math.floor(R() * styles.length)], pinned: near }));
    }
  });
  const free = (x: number, z: number) => edgeDist(x, z) > 0.8 && octDist(x, z) < 33 && octDist(x - KIOSK_X, z) > KIOSK + 0.3
    && !COLUMNS.some((c) => !c.hung && Math.hypot(c.x - x, c.z - z) < 0.6) && !FRAME_POSTS.some((c) => Math.hypot(c[0] - x, c[1] - z) < 0.7)
    && !ALL_TABLES.some((t) => Math.hypot(t.x - x, t.z - z) < 1.2)
    && !RUNS.some((r) => { const [a, b] = turn(-r.rot, x - r.x, z - r.z); return Math.abs(a) < r.w / 2 + 0.2 && Math.abs(b) < r.d / 2 + 0.2; });
  for (const s of STALLS) {
    const [fx, fz] = turn(s.rot, 0, 1), near = !!s.near;
    staffSpots(s.id, s.w, s.d).forEach(([a, b], j) => {
      if (j && R() < 0.5) return;
      const [x, z] = inRect(s, a, b), sg = j ? -1 : 1;
      staff.push(spot(x, z, fx * sg, fz * sg, { pose: j ? 'work' : R() < 0.5 ? 'work' : 'stand', style: 'hawker', pinned: near }));
    });
    const n = near ? 2 + Math.floor(R() * 2) : Math.floor(R() * 1.6);
    for (let j = 0; j < n; j++) {
      const f = frontOf(s.id, s.out);
      const [x, z] = inRect(s, ((j + 0.2 + R() * 0.6) / n - 0.5) * s.w * 0.9, s.d / 2 + Math.max(f.pushA, f.pushB) + 0.42 + R() * 0.2);
      // most face the counter; some turn along the aisle or toward a neighbour
      const a = R() < 0.65 ? (R() - 0.5) * 0.8 : (R() < 0.5 ? -1 : 1) * (1.2 + R() * 0.8), [dx, dz] = turn(a, -fx, -fz);
      if (free(x, z)) queue.push(spot(x, z, dx, dz, { pose: ['queue', 'browse', 'phone', 'wait', 'look', 'talk', 'stand'][Math.floor(R() * 7)], style: styles[Math.floor(R() * styles.length)], pinned: near }));
    }
  }
  for (let k = 0; k < 8; k++) {
    const [fx, fz] = toPlan(k, 0, 1);
    const [sx, sz] = toPlan(k, (R() - 0.5) * 1.2, KIOSK - 0.95);
    staff.push(spot(sx + KIOSK_X, sz, fx, fz, { pose: 'work', style: 'staff', pinned: true }));
    for (let j = 0; j < 2; j++) {
      const [x, z] = toPlan(k, (j - 0.5) * 1.3 + (R() - 0.5) * 0.4, KIOSK + 1.0 + R() * 0.3);
      if (R() < 0.7 && free(x + KIOSK_X, z)) queue.push(spot(x + KIOSK_X, z, -fx, -fz, { pose: j ? 'talk' : 'queue', style: styles[(k * 2 + j) % styles.length], pinned: true }));
    }
  }
  // people standing in pairs and threes in the open floor beside the corridor
  for (let i = 23; i < 49; i += 0.7) for (const sd of [-1, 1]) {
    if (R() < 0.5 || (sd < 0 && i > 36 && i < 44)) continue;
    const [cx, cz] = beside(i, sd, 1.2 + R() * 3);
    const n = 1 + Math.floor(R() * 3);
    for (let j = 0; j < n; j++) {
      const a = j * 2.1 + i, ox = n > 1 ? Math.cos(a) * 0.45 : 0, oz = n > 1 ? Math.sin(a) * 0.45 : 0;
      if (!free(cx + ox, cz + oz) || octDist(cx - KIOSK_X, cz) < KIOSK + 1.2 || ALL_TABLES.some((t) => Math.hypot(t.x - cx - ox, t.z - cz - oz) < 1.35)) continue;
      queue.push(spot(cx + ox, cz + oz, n > 1 ? -ox : Math.cos(a), n > 1 ? -oz : Math.sin(a), { pose: n > 1 ? 'talk' : 'phone', style: styles[Math.floor(R() * styles.length)], pinned: true }));
    }
  }
  return { diners, staff, queue };
}
