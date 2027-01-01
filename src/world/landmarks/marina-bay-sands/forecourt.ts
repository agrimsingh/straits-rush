// Layout of the tower feet, lobby entrances and forecourt beds. Pure data shared by the builder, bake and planting.
import { HALF, LINKS, P, section, TOWERS, type P3, type Tower } from './layout';

export const BAY = (2 * HALF) / 11;
/** Top of the glazed base under the west curtain wall. */
export const BASE_H = 9;
export const FLOOR = 0.45;
export const APRON = 0.15;
export const APRON_D = 9;
/** Setback of the lobby glazing and depth of the room behind the facade line. */
export const GLASS_IN = 1.3, ROOM_D = 11.5, DOOR_IN = 3.2;
export const CANOPY = { y: 5.2, out: 7.2, half: 1.5 * BAY + 0.6 };

/** marina-night centreline past towers 2 and 3: [x, z, half width]. */
const COURSE: number[][] = [[64.2,50.4,9],[68.1,43.4,9],[72,36.4,9],[79.3,27.4,9],[82.7,24.9,9],[89.9,21.4,9],[97.6,19.2,9],[105.3,17.2,9],[113,15,9],[120.2,11.5,9],[125.5,7.2,9],[131.1,0.1,9],[134.3,-7.2,9],[136,-15,9],[137.5,-22.9,9],[138.9,-30.7,9],[140.3,-38.6,9],[141.7,-46.5,9],[143.2,-54.3,9],[144.6,-62.2,9],[146,-70.1,9],[147.5,-77.9,9],[148.9,-85.8,9],[150.3,-93.7,9],[151.7,-101.6,9],[153.2,-109.4,9],[154.6,-117.3,9],[155.7,-123.9,9],[157,-133.1,9],[158,-141.1,9],[159,-149,9],[160,-156.9,9],[161,-164.9,9],[161.9,-172.8,9]];
/** Metres outside the edge of the course. */
export function courseGap(p: P3) {
  let best = 1e9;
  for (let i = 0; i + 1 < COURSE.length; i++) {
    const a = COURSE[i], c = COURSE[i + 1], dx = c[0] - a[0], dz = c[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[1]) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(p[0] - a[0] - dx * t, p[2] - a[1] - dz * t) - (a[2] + (c[2] - a[2]) * t));
  }
  return best;
}
/** Margin kept between the forecourt and the course edge. */
const MARGIN = 1.6;

/** A straight frame on a facade: x runs along it, z points outward. */
export interface Front { o: P3; ax: P3; out: P3; at(x: number, y: number, z: number): P3; dir(x: number, y: number, z: number): P3 }

export function front(a: P3, c: P3, outward: P3): Front {
  const l = Math.hypot(c[0] - a[0], c[2] - a[2]);
  const ax: P3 = [(c[0] - a[0]) / l, 0, (c[2] - a[2]) / l];
  let out: P3 = [-ax[2], 0, ax[0]];
  if (out[0] * outward[0] + out[2] * outward[2] < 0) out = [-out[0], 0, -out[2]];
  const o: P3 = [(a[0] + c[0]) / 2, 0, (a[2] + c[2]) / 2];
  const dir = (x: number, y: number, z: number): P3 => [ax[0] * x + out[0] * z, y, ax[2] * x + out[2] * z];
  return { o, ax, out, dir, at: (x, y, z) => { const d = dir(x, y, z); return [o[0] + d[0], y, o[2] + d[2]]; } };
}

export interface Foot {
  t: Tower; F: Front;
  /** Half length of the chord. */
  half: number;
  /** Centre of the entrance along the chord. */
  door: number;
  /** Pier positions along the chord. */
  piers: number[];
  beds: { x0: number; x1: number; z0: number; z1: number }[];
  /** Projection of the entrance canopy. */
  out: number;
  /** Depth of the apron at x, trimmed back from the course. */
  apron(x: number): number;
}

export const FOOTS: Foot[] = TOWERS.map((t) => {
  const d = section(t, 0)[0];
  const a = P(t.s - HALF, d, 0), c = P(t.s + HALF, d, 0), m = P(t.s, d, 0), w = P(t.s, d - 1, 0);
  const F = front(a, c, [w[0] - m[0], 0, w[2] - m[2]]);
  const half = Math.hypot(c[0] - a[0], c[2] - a[2]) / 2, k = half / HALF;
  // Tower 2's entrance sits at the south end, where the course swings away.
  const door = (t.id === 2 ? -3 : 0) * BAY * k;
  const apron = (x: number) => Math.max(1.0, Math.min(APRON_D, courseGap(F.at(x, 0, 0)) - MARGIN));
  const out = Math.min(CANOPY.out, Math.min(apron(door - CANOPY.half), apron(door + CANOPY.half)) - 1.4);
  const piers = [-half + 0.7];
  for (const sg of [-1, 1]) {
    const x0 = door + sg * 1.5 * BAY * k, x1 = sg * (half - 0.7), n = Math.round(Math.abs(x1 - x0) / (2 * BAY));
    for (let i = 0; i < n; i++) piers.push(x0 + ((x1 - x0) * i) / n);
  }
  piers.push(half - 0.7);
  piers.sort((p, q) => p - q);
  const beds: Foot['beds'] = [];
  for (const sg of [-1, 1]) {
    const x0 = door + sg * (CANOPY.half + 1.5), x1 = sg * (half - 1);
    const n = Math.abs(x1 - x0) > 14 ? 2 : 1, len = (Math.abs(x1 - x0) - (n - 1) * 2.5) / n;
    if (Math.abs(x1 - x0) < 4 || sg * (x1 - x0) < 0) continue;
    for (let i = 0; i < n; i++) {
      const p = x0 + sg * i * (len + 2.5), q = p + sg * len;
      let a0 = Math.min(p, q), a1 = Math.max(p, q);
      const z0 = t.id === 1 ? 4.6 : 2.8;
      // shorten the bed until it fits between the walkway and the course
      while (a1 - a0 > 4 && apron(a0) < z0 + 2.6) a0 += 0.5;
      while (a1 - a0 > 4 && apron(a1) < z0 + 2.6) a1 -= 0.5;
      const room = Math.min(apron(a0), apron(a1)) - 0.6;
      if (room < z0 + 2) continue;
      beds.push({ x0: a0, x1: a1, z0, z1: Math.min(z0 + 2.8, room) });
    }
  }
  if (!beds.length) {
    // one low bed hugging the glass where there is still room
    const a0 = door + CANOPY.half + 1;
    let a1 = a0;
    while (a1 < half - 1 && apron(a1 + 0.5) > 3.4) a1 += 0.5;
    if (a1 - a0 > 3) beds.push({ x0: a0, x1: a1, z0: 1.2, z1: 3.0 });
  }
  return { t, F, half, door, piers, beds, out, apron };
});
export const BED_TOP = APRON + 0.55;

/** West wall of each link between towers, with its entrance. */
export const LINK_FRONTS = LINKS.map((_, i) => {
  const a = TOWERS[i], c = TOWERS[i + 1];
  const s0 = a.s + HALF - 1, s1 = c.s - HALF + 1;
  const w0 = section(a, 0)[1] + 0.5, w1 = section(c, 0)[1] + 0.5;
  const A = P(s0, w0, 0), C = P(s1, w1, 0), W = P(s0, w0 - 1, 0);
  const F = front(A, C, [W[0] - A[0], 0, W[2] - A[2]]);
  const half = Math.hypot(C[0] - A[0], C[2] - A[2]) / 2;
  // Keep clear of the link bridge and the round pavilion on the first link.
  const k = i === 0 ? 0.68 : 0.42;
  return { F, half, door: (k * 2 - 1) * half };
});
export const LINK_BASE = 12;

/** Main entrance under the porte-cochère at the south end of tower 1. */
export const SOUTH = (() => {
  const t = TOWERS[0], s = t.s - HALF - 1.5, lo = section(t, 0);
  const A = P(s, lo[1] + 0.5, 0), C = P(s + t.shift, lo[2], 0), S = P(s - 1, lo[1] + 0.5, 0);
  return { F: front(A, C, [S[0] - A[0], 0, S[2] - A[2]]), half: Math.hypot(C[0] - A[0], C[2] - A[2]) / 2, h: 8.5 };
})();

// ---------- link bridge joint ----------
const BRIDGE_A: [number, number] = [46, 50], BRIDGE_B: [number, number] = [118, 81];
/** Glazing plane of the link fronts. */
export const LINK_GLASS = -1.2;
/** Where the link bridge meets the first link front. */
export const JOINT = (() => {
  const F = LINK_FRONTS[0].F, L = Math.hypot(BRIDGE_B[0] - BRIDGE_A[0], BRIDGE_B[1] - BRIDGE_A[1]);
  const u = [(BRIDGE_B[0] - BRIDGE_A[0]) / L, (BRIDGE_B[1] - BRIDGE_A[1]) / L];
  const loc = (t: number, o: number) => {
    const x = BRIDGE_A[0] + u[0] * t - u[1] * o - F.o[0], z = BRIDGE_A[1] + u[1] * t + u[0] * o - F.o[2];
    return [x * F.ax[0] + z * F.ax[2], x * F.out[0] + z * F.out[2]];
  };
  /** Distance along the bridge at which offset `o` crosses the plane z of the front. */
  const tAt = (o: number, z: number) => { const a = loc(0, o)[1], c = loc(L, o)[1]; return ((z - a) / (c - a)) * L; };
  const xAt = (o: number, z = LINK_GLASS) => loc(tAt(o, z), o)[0];
  const a = xAt(-3.6), c = xAt(3.6);
  return { tAt, x0: Math.min(a, c), x1: Math.max(a, c), floor: 12.6, head: 16, under: 10.5, roof: 18 };
})();
/** Ceiling of the lobby on the first link, high enough to take the bridge. */
export const LINK_HALL = 19.5;

// ---------- porte-cochère, laid out in the frame of the south entrance ----------
export const PORTE = { x0: -19, x1: 17, z0: -3, z1: 25, y: 9, cols: [-16, -9.5, 9.5, 14.5], rows: [5, 22] };

// ---------- lobby plans ----------
export type Style = 'reception' | 'cafe' | 'gallery' | 'garden' | 'arcade' | 'grand';
export interface Lobby {
  F: Front; style: Style; x0: number; x1: number; top: number; z0: number; depth: number; door: number;
  /** Potted plants [x, z, height]. */
  pots: [number, number, number][];
  /** Planted islands [x, z, radius]. */
  islands: [number, number][];
  light: number;
}
function lobby(F: Front, style: Style, x0: number, x1: number, top: number, z0: number, depth: number, door: number, light: number): Lobby {
  const pots: [number, number, number][] = [], islands: [number, number][] = [];
  const zm = z0 - depth * 0.42;
  const ok = (x: number) => x > x0 + 1.3 && x < x1 - 1.3;
  for (const sg of [-1, 1]) if (ok(door + sg * 5.2)) pots.push([door + sg * 5.2, z0 - 3.4, 2.8]);
  if (style === 'grand') for (const sg of [-1, 1]) pots.push([sg * 12.5, z0 - 1.6, 2.6], [sg * 7.6, z0 - depth + 4.2, 3]);
  else for (let x = x0 + 3.5; x < x1 - 3; x += 7.5) {
    if (Math.abs(x - door) < 7.5) continue;
    const k = Math.round((x - x0) / 7.5);
    if (style === 'garden' || (style === 'arcade' && k % 2)) islands.push([x, zm]);
    else if (style === 'cafe') { if (x + 3.75 < x1 - 1.3 && Math.abs(x + 3.75 - door) > 6.5) pots.push([x + 3.75, zm + 1.6, 2.6]); }
    else if (style === 'gallery' || k % 2 === 0) pots.push([x + 3 < x1 - 1.3 && Math.abs(x + 3.3 - door) > 6.5 ? x + 3.3 : x - 3.2, zm + 1.2, 2.4 + (k % 3) * 0.4]);
  }
  return { F, style, x0, x1, top, z0, depth, door, pots: pots.filter((p) => ok(p[0])), islands, light };
}
export const POT_H = 1.1;
const FOOT_STYLE: [Style, number][] = [['reception', 0xffc48c], ['cafe', 0xffbc80], ['gallery', 0xffcc98]];
export const LOBBIES: Lobby[] = [
  ...FOOTS.map(({ t, F, half, door }, i) => lobby(F, FOOT_STYLE[i][0], -half + (t.id === 1 ? 1.2 : 0.4), half - 0.4, BASE_H - 0.9, -GLASS_IN, ROOM_D - GLASS_IN, door, FOOT_STYLE[i][1])),
  lobby(LINK_FRONTS[0].F, 'garden', -LINK_FRONTS[0].half + 1, LINK_FRONTS[0].half - 1, LINK_HALL, LINK_GLASS, 11, LINK_FRONTS[0].door, 0xffc890),
  lobby(LINK_FRONTS[1].F, 'arcade', -LINK_FRONTS[1].half + 1, LINK_FRONTS[1].half - 1, LINK_BASE - 0.6, LINK_GLASS, 10, LINK_FRONTS[1].door, 0xffc088),
  lobby(SOUTH.F, 'grand', -SOUTH.half + 0.5, SOUTH.half, SOUTH.h - 0.6, -1.5, 12, 0, 0xffc088),
];
