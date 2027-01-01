/** Known dining tables, read from the venues' own layouts so free seats can be filled. */
import { rng, toWorld } from '../../../world/landmarks/_kit/pure';
import { COLUMNS, FLOOR, KIOSK, KIOSK_X, ORIGIN, ROT, RUNS, edgeDist, octDist } from '../../../world/landmarks/lau-pa-sat/plan';
import { ALL_TABLES, isRound, seatsOf, tablePose } from '../../../world/landmarks/lau-pa-sat/seating';
import { FRAME_POSTS } from '../../../world/landmarks/lau-pa-sat/support';
import * as CC from '../../../world/interiors/venues/chinatown-complex/layout';
import * as CS from '../../../world/interiors/venues/chinatown-complex/site';
import * as MX from '../../../world/interiors/venues/maxwell/layout';
import { seating } from '../../../world/interiors/venues/maxwell/plan';
import { STRIDE, type Menu, type Terrace } from '../dinefit/data';
import { measured, onDeck } from './decks';

/** `own`: the venue seats someone here. `free`: nothing lies on the seat. `set`: the venue left food in front. `mx`, `mz`, `top`: where a meal goes. */
export interface Seat { x: number; z: number; h: number; own: boolean; free: boolean; set?: boolean; at?: number; mx: number; mz: number; top: number }
export interface TableDef { x: number; y: number; z: number; r: number; top: number; seat: number; round: boolean; seats: Seat[]; /** Something of the venue's stands in the middle. */ busy?: boolean; /** Room around the middle. */ room: number; /** Half length of a long table, along `ax`. */ long?: number; ax?: number }
export interface Venue { id: string; menu: Menu; x: number; z: number; reach: number; outdoor: boolean; tables: TableDef[]; clear(x: number, z: number): boolean }

const head = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const rot = (a: number, x: number, z: number): [number, number] => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];

function maxwell(): Venue {
  const { x: ox, z: oz, heading } = MX.SITE, W = (x: number, z: number) => { const [a, b] = rot(heading, x, z); return [ox + a, oz + b] as const; };
  // Replay the draws that decide which free stools hold a bag.
  const bags = new Map<MX.Table, Set<number>>(), tall = new Set<MX.Table>(), left = new Map<MX.Table, number>(), N = 6, LEN = (MX.Z1 - MX.Z0) / N;
  MX.AISLES.forEach((a, ai) => { for (let c = 0; c < N; c++) {
    const z0 = MX.Z0 + c * LEN, z1 = z0 + LEN, r = new MX.Rng(99 + c + ai * 7);
    for (const t of MX.tables) {
      if (!((c === 0 || t.z >= z0) && (c === N - 1 || t.z < z1) && t.x > a.x0 - 1 && t.x < a.x1 + 1) || t.bare) continue;
      const q = new MX.Rng(Math.floor(r.next() * 1e6)), taken = seating.get(t) ?? [], set = new Set<number>();
      q.next();
      if (q.next() < 0.3) for (let i = 0; i < 3; i++) q.next();
      if (taken.length) for (let k = 0; k < 4; k++) {
        const p = q.next();
        if (!taken.includes(k)) { if (p < 0.5) { set.add(k); q.next(); if (p >= 0.34 && p < 0.44) q.next(); } }
        else if (p < 0.22) q.next();
      }
      bags.set(t, set);
      if (taken.length && q.next() < 0.4) { q.next(); q.next(); q.next(); tall.add(t); }
      if (!taken.length && q.next() < 0.4) left.set(t, Math.floor(q.next() * 4));
    }
  } });
  const tables = MX.tables.filter((t) => !t.bare).map((t): TableDef => {
    const [x, z] = W(t.x, t.z), taken = seating.get(t) ?? [];
    return { x, y: NaN, z, r: t.r, top: 0.76, seat: 0.46, round: true, busy: tall.has(t), room: t.r - 0.2, seats: t.seats.map(([sx, sz], k) => {
      const [a, b] = W(sx, sz), f = (t.r - 0.2) / (t.r + 0.3), [mx, mz] = W(t.x + (sx - t.x) * f, t.z + (sz - t.z) * f);
      return { x: a, z: b, h: head(x - a, z - b), own: taken.includes(k), free: !bags.get(t)?.has(k), set: left.get(t) === k, mx, mz, top: 0.76 };
    }) };
  });
  return { id: 'maxwell', menu: 'hawker', x: ox, z: oz, reach: 70, outdoor: false, tables, clear: (x, z) => { const [a, b] = rot(-heading, x - ox, z - oz); return b > -32 && b < 39 && MX.AISLES.some((s) => a > s.x0 + 0.3 && a < s.x1 - 0.3); } };
}

function lauPaSat(): Venue {
  const f = { origin: ORIGIN, rotationY: ROT }, W = (x: number, z: number) => toWorld(f, [x, FLOOR, z]);
  const tables = ALL_TABLES.map((t, i): TableDef => {
    const [px, pz, a] = tablePose(t), [x, y, z] = W(px, pz), S = seatsOf(t, i), R = rng(100 + (2000 + i) * 7);
    R(); for (const s of S) { R(); if (s.taken) for (let k = 0; k < 5; k++) R(); }
    const busy = S.some((s) => s.taken), bag = S.map(() => false), set = S.map((s) => s.taken);
    let mid = false;
    if (edgeDist(t.x, t.z) < 14 || R() >= 0.6) {
      if (busy) {
        for (let k = 0; k < 4; k++) R();
        if (R() < 0.7) { mid = true; for (let k = 0; k < 4; k++) R(); }
        if (R() < 0.35) { mid = true; for (let k = 0; k < 2; k++) R(); }
      } else if (R() < 0.5) { mid = true; R(); R(); R(); }
      S.forEach((s, j) => {
        const q = R();
        if (s.taken) return;
        if (!busy) { if (q < 0.08) R(); return; }
        if (q < 0.45) { R(); R(); bag[j] = true; } else if (q < 0.75) { R(); R(); R(); if (R() >= 0.5) R(); set[j] = true; }
        if (R() < 0.5) { R(); R(); bag[j] = true; }
      });
    }
    const round = isRound(t);
    const [lx, lz] = rot(a + ROT, 1, 0);
    return { x, y, z, r: round ? 0.52 : t.long ? 0.4 : 0.42, top: 0.78, seat: 0.55, round: !t.long, busy: mid, room: t.long ? 0.3 : round ? 0.26 : 0.24, ...(t.long ? { long: 0.8, ax: Math.atan2(lx, lz) } : {}), seats: S.map((s, j) => {
      const [ox, oz] = rot(a, s.x, s.z), [fx, fz] = rot(a, t.long ? 0 : -s.x, -s.z), [wx, , wz] = W(px + ox, pz + oz);
      const k = set[j] && !s.taken ? 0.8 : 1, [qx, qz] = rot(a, s.sx * (t.long ? 1 : 0.33) * k, s.sz * (t.long ? 0.3 : 0.33) * k), [mx, , mz] = W(px + qx, pz + qz);
      return { x: wx, z: wz, h: head(fx, fz) + ROT, own: s.taken, free: !bag[j], set: set[j] && !s.taken, mx, mz, top: set[j] ? 0.805 : 0.78 };
    }) };
  });
  return { id: 'lau-pa-sat', menu: 'satay', x: ORIGIN[0], z: ORIGIN[2], reach: 70, outdoor: false, tables, clear: (wx, wz) => {
    const [x, z] = rot(-ROT, wx - ORIGIN[0], wz - ORIGIN[2]);
    return edgeDist(x, z) > 0.6 && octDist(x, z) < 32 && octDist(x - KIOSK_X, z) > KIOSK + 0.4 && !COLUMNS.some((c) => !c.hung && Math.hypot(c.x - x, c.z - z) < 0.6)
      && !FRAME_POSTS.some((c) => Math.hypot(c[0] - x, c[1] - z) < 0.7)
      && !RUNS.some((r) => { const [a, b] = rot(-r.rot, x - r.x, z - r.z); return Math.abs(a) < r.w / 2 + 0.3 && Math.abs(b) < r.d / 2 + 0.3; });
  } };
}

function complex(): Venue {
  const tables = CC.tables.map((t): TableDef => ({
    x: CS.wx(t.x, t.z), y: NaN, z: CS.wz(t.x, t.z), r: Math.min(t.hw, t.hd), top: 0.762, seat: 0.46, round: t.round, room: t.round ? 0.33 : 0.2,
    seats: t.seats.map(([x, z], k) => {
      const dx = t.round ? (x - t.x) / 0.82 : t.along === 'x' ? 0 : Math.sign(x - t.x), dz = t.round ? (z - t.z) / 0.82 : t.along === 'x' ? Math.sign(z - t.z) : 0;
      const mx = t.round ? t.x + dx * 0.33 : t.along === 'x' ? x : t.x + dx * 0.2, mz = t.round ? t.z + dz * 0.33 : t.along === 'x' ? t.z + dz * 0.2 : z;
      return { x: CS.wx(x, z), z: CS.wz(x, z), h: t.round ? CS.heading(t.x - x, t.z - z) : t.along === 'x' ? CS.heading(0, t.z - z) : CS.heading(t.x - x, 0), own: t.diners.includes(k), free: false, mx: CS.wx(mx, mz), mz: CS.wz(mx, mz), top: 0.762 };
    }),
  }));
  return { id: 'chinatown-complex', menu: 'hawker', x: CS.wx(8, 18), z: CS.wz(8, 18), reach: 60, outdoor: false, tables, clear: () => true };
}

/** Tables of the terraces whose chairs dinefit fills. `seat.at` is the chair's index across all terraces. */
export function terraceVenues(list: Terrace[]): Venue[] {
  let k0 = 0;
  return list.map((T) => {
    const S = T.seats, by = new Map<number, number[]>();
    for (let i = 0; i < S.length / STRIDE; i++) { const id = S[i * STRIDE + 7]!; by.set(id, [...(by.get(id) ?? []), i]); }
    const tables = [...by.values()].map((l): TableDef => {
      const g = (i: number, c: number) => S[i * STRIDE + c]!, i0 = l[0]!, x = g(i0, 9), z = g(i0, 10);
      const d = l.reduce((a, i) => a + Math.hypot(g(i, 0) - x, g(i, 2) - z) - g(i, 5), 0) / l.length;
      return { x, y: g(i0, 1), z, r: Math.max(0.35, Math.min(0.85, d + 0.05)), top: g(i0, 6) + 0.005, seat: g(i0, 4), round: l.length > 2, room: g(i0, 11),
        seats: l.map((i) => ({ x: g(i, 0), z: g(i, 2), h: g(i, 3), own: true, free: false, at: k0 + i, mx: g(i, 0) - Math.sin(g(i, 3)) * g(i, 8), mz: g(i, 2) - Math.cos(g(i, 3)) * g(i, 8), top: g(i, 6) + 0.005 })) };
    });
    k0 += S.length / STRIDE;
    // Stay on the floor, clear of rails and furniture, or else among the chairs.
    const clear = measured(T.x, T.z) ? onDeck : (x: number, z: number) => { let n = 0, sx = 0, sz = 0; for (let i = 0; i < S.length; i += STRIDE) { const dx = S[i]! - x, dz = S[i + 2]! - z; if (dx * dx + dz * dz < 6) { n++; sx += dx; sz += dz; } } return n >= 3 && Math.hypot(sx, sz) / n < 1.1; };
    return { id: T.id, menu: 'dine', x: T.x, z: T.z, reach: T.r + 40, outdoor: true, tables, clear };
  });
}

const makers: [number, number, () => Venue][] = [[MX.SITE.x, MX.SITE.z, maxwell], [ORIGIN[0], ORIGIN[2], lauPaSat], [CS.wx(8, 18), CS.wz(8, 18), complex]];
const made = new Map<number, Venue>();
/** Neighbouring terraces count as one venue. */
export function joinTerraces(list: Venue[]): Venue[] {
  const out: Venue[] = [], left = [...list];
  while (left.length) {
    const g = [left.pop()!];
    for (let i = 0; i < g.length; i++) for (let j = left.length - 1; j >= 0; j--) if (Math.hypot(g[i]!.x - left[j]!.x, g[i]!.z - left[j]!.z) < 80) g.push(...left.splice(j, 1));
    if (g.length === 1) { out.push(g[0]!); continue; }
    const x = g.reduce((a, v) => a + v.x, 0) / g.length, z = g.reduce((a, v) => a + v.z, 0) / g.length;
    out.push({ id: g[0]!.id, menu: 'dine', x, z, reach: Math.max(...g.map((v) => Math.hypot(v.x - x, v.z - z) + v.reach)), outdoor: true, tables: g.flatMap((v) => v.tables), clear: (px, pz) => g.some((v) => v.clear(px, pz)) });
  }
  return out;
}

/** The venue around a point, built on first use. */
export function venueAt(x: number, z: number, more: Venue[] = []): Venue | null {
  for (const v of more) if (Math.hypot(v.x - x, v.z - z) < v.reach) return v;
  for (let i = 0; i < makers.length; i++) {
    const [vx, vz, mk] = makers[i]!;
    if (Math.hypot(vx - x, vz - z) > 90) continue;
    let v = made.get(i); if (!v) made.set(i, (v = mk()));
    return v;
  }
  return null;
}
