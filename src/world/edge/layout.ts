// Turns edge spans into placed props. Pure and deterministic.
import type { Vec3 } from '../../core/math';
import type { EdgeShape, EdgeSpan } from '../../sim/race/edge/types';
import type { Track } from '../../sim/track/track';
import type { TrackSample } from '../../sim/track/types';
import { hashStr, rng } from '../trackside/geo';
import { parseStyle, themeFor } from '../trackside/themes';
import type { DressingMeta, EdgeCover, SpectatorArea, StyleHints } from '../trackside/types';
import { MURALS, MURAL_PANELS } from './atlas';
import { CourseGuard, Volumes } from './guard';
import { floorAt, type Floor, type Site, type Way } from './site';
import { EDGE_VIS } from './tuning';

const { color: C, roam: RO, race: RA } = EDGE_VIS;

/** Nominal lengths of the units laid end to end; must match the models. */
export const LEN: Record<string, number> = { water: 2, concrete: 4, barricade: 2, crowd: 2.2, hoard: 2.4, halfHoard: 2.4, fence: 3, timber: 2.6, boom: 6, gate: 4.8 };
/** Half depth of each unit. */
const DEPTH: Record<string, number> = { water: 0.25, concrete: 0.3, barricade: 0.1, crowd: 0.1, hoard: 0.1, halfHoard: 0.1, fence: 0.1, timber: 0.15, boom: 0.3, gate: 0.1 };

export interface Item {
  model: string;
  x: number; y: number; z: number;
  /** Facing (+z of the model). */
  fx: number; fz: number;
  /** Stretch along x and rise per metre. */
  sx: number; slope: number;
  tint: number;
  seed: number;
}
export interface Lamp { x: number; y: number; z: number; kind: 'work' | 'hoard'; /** Direction the fitting aims. */ dx?: number; dz?: number }
export interface Spot { kind: 'closure' | 'hoarding' | 'fence' | 'water' | 'gap'; x: number; y: number; z: number; fx: number; fz: number; width: number; path?: number; s?: number; /** Direction back along the approach road. */ ax?: number; az?: number; /** Stands on a raised deck. */ deck?: boolean; /** Sideways shift per metre of approach. */ skew?: number }
export interface Layout { items: Item[]; lamps: Lamp[]; spots: Spot[]; skipped: Record<string, number> }

export interface CourseInfo { track: Track; cover?: EdgeCover; spectators?: readonly SpectatorArea[] }

interface At { x: number; y: number; z: number; nx: number; nz: number }

class Line {
  readonly c: number[] = [0];
  readonly L: number;
  constructor(readonly p: readonly Vec3[], readonly n: readonly { x: number; z: number }[]) {
    for (let i = 1; i < p.length; i++) this.c.push(this.c[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z));
    this.L = this.c[this.c.length - 1];
  }
  at(s: number): At {
    s = Math.max(0, Math.min(this.L, s));
    let i = 0;
    while (i < this.p.length - 2 && this.c[i + 1] < s) i++;
    const a = this.p[i], b = this.p[i + 1], t = (s - this.c[i]) / (this.c[i + 1] - this.c[i] || 1);
    const m = this.n[Math.min(i, this.n.length - 1)], k = this.n[Math.min(i + 1, this.n.length - 1)];
    let nx = m.x + (k.x - m.x) * t, nz = m.z + (k.z - m.z) * t;
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, nx, nz };
  }
}
const straight = (a: Vec3, b: Vec3, nx: number, nz: number) => new Line([a, b], [{ x: nx, z: nz }, { x: nx, z: nz }]);
const off = (q: At, d: number, side = 0): Vec3 => ({ x: q.x + q.nx * d + q.nz * side, y: q.y, z: q.z + q.nz * d - q.nx * side });

type Fit = (a: At, b: At) => boolean;
/** Pieces of a unit spanning a to b: [from, to] as fractions along it and the heights at each. */
type Rest = (a: At, b: At) => [number, number, number, number][];

/** Fit a unit to the ground under it. It follows a steady slope, stops short of a drop and breaks at a step. */
function conform(A: At, B: At, y: (p: Vec3) => number | null, ref?: number): [number, number, number, number][] {
  const len = Math.hypot(B.x - A.x, B.z - A.z) || 1, n = 8, s: (number | null)[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    s.push(y({ x: A.x + (B.x - A.x) * t, y: ref ?? A.y + (B.y - A.y) * t, z: A.z + (B.z - A.z) * t }));
  }
  const out: [number, number, number, number][] = [];
  // Group samples into stretches without a sudden step.
  const jump = Math.max(0.3, (len / n) * 0.9);
  for (let i = 0; i <= n;) {
    if (s[i] === null) { i++; continue; }
    let j = i;
    while (j < n && s[j + 1] !== null && Math.abs(s[j + 1]! - s[j]!) < jump) j++;
    const a = s[i]!, b = s[j]!;
    if (((j - i) / n) * len >= 0.9) {
      let low = 0;
      for (let k = i + 1; k < j; k++) low = Math.min(low, s[k]! - (a + ((b - a) * (k - i)) / (j - i)));
      const d = Math.max(low, -0.15), k = (b - a) / (j - i);
      // Reach halfway across a step so the pieces meet.
      const e0 = i > 0 && s[i - 1] !== null ? 0.5 : 0, e1 = j < n && s[j + 1] !== null ? 0.5 : 0;
      out.push([(i - e0) / n, (j + e1) / n, a - k * e0 + d, b + k * e1 + d]);
    }
    i = j + 1;
  }
  return out;
}

class Out {
  readonly L: Layout = { items: [], lamps: [], spots: [], skipped: {} };
  r = rng(1);
  put(model: string, p: Vec3, fx: number, fz: number, o: { tint?: number; sx?: number; slope?: number; turn?: number; up?: number } = {}) {
    let x = fx, z = fz;
    if (o.turn) { const c = Math.cos(o.turn), s = Math.sin(o.turn); x = fx * c + fz * s; z = fz * c - fx * s; }
    this.L.items.push({ model, x: p.x, y: p.y + (o.up ?? 0), z: p.z, fx: x, fz: z, sx: o.sx ?? 1, slope: o.slope ?? 0, tint: o.tint ?? 0xffffff, seed: this.r() });
  }
  skip(why: string) { this.L.skipped[why] = (this.L.skipped[why] ?? 0) + 1; }

  /** Lay units from a to b. `pick` chooses each unit or null to leave it out. */
  run(line: Line, a: number, b: number, kind: string, y: (q: At) => number, pick: (i: number, q: At, n: number) => { model?: string; tint?: number } | null, jitter = 0.02, back = 0, fits?: Fit, rest?: Rest) {
    const len = LEN[kind], n = Math.max(1, Math.round((b - a) / len)), w = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const A = line.at(a + i * w), B = line.at(a + (i + 1) * w), M = line.at(a + (i + 0.5) * w);
      if (fits && !fits(A, B)) continue;
      const R = rest ? rest(A, B) : [[0, 1, y(A), y(B)]];
      if (!R.length) continue;
      // Units are numbered left to right as seen from the playable side.
      const ch = pick((B.x - A.x) * M.nz - (B.z - A.z) * M.nx < 0 ? n - 1 - i : i, M, n);
      if (!ch) continue;
      let ex = B.x - A.x, ez = B.z - A.z; const d = Math.hypot(ex, ez) || 1; ex /= d; ez /= d;
      const flip = -ez * M.nx + ex * M.nz < 0;
      // Model +x is (fz, -fx).
      const fx = flip ? ez : -ez, fz = flip ? -ex : ex;
      for (const [t0, t1, ya, yb] of R) {
        const j = back + (this.r() - 0.5) * jitter * 2, t = (t0 + t1) / 2, l = d * (t1 - t0);
        this.put(ch.model ?? kind, { x: A.x + (B.x - A.x) * t - fx * j, y: (ya + yb) / 2, z: A.z + (B.z - A.z) * t - fz * j }, fx, fz,
          { tint: ch.tint, sx: l / len, slope: (flip ? ya - yb : yb - ya) / l, turn: (this.r() - 0.5) * jitter });
      }
    }
    return n;
  }
}

const alt = (i: number) => (i % 2 ? C.white : C.red);

interface ClosureOpts {
  width: number;
  /** +1 when props in front may stand inside, 0 to keep everything behind the line. */
  front: number;
  major: boolean;
  path?: boolean;
  heavy?: boolean;
  ok: (p: Vec3, r: number) => boolean;
  /** Surface under a point near height `p.y`, or null where that level ends. */
  y: (p: Vec3) => number | null;
  /** Clear height above a point. */
  room?: (p: Vec3) => number;
  /** On a deck every corner of a prop must be supported. */
  deck?: boolean;
  /** Stands behind a barrier that already closes the street. */
  quiet?: boolean;
  /** Slide props aside to find room. */
  slide?: boolean;
  /** Whether a barrier unit may span a to b. */
  span?: (a: Vec3, b: Vec3) => boolean;
  /** Turn signs toward approaching racers. */
  face?: number;
  /** Sideways shift per metre of depth when the approach meets the line at a slant. */
  skew?: number;
}

/** Half width, rear and front reach, and height of each free-standing prop. */
export const FOOT: Record<string, [number, number, number, number]> = {
  closed: [0.8, 0.8, 0.2, 3.4], diversion: [0.95, 0.8, 0.2, 3.5], closedHigh: [0.8, 0.8, 0.2, 3.7], diversionHigh: [0.9, 0.8, 0.2, 3.7], workLamp: [0.6, 0.6, 0.6, 3.9],
  pathClosed: [0.8, 0.8, 0.2, 2.4], arrowBoard: [1.25, 1.35, 0.35, 3.6], works: [0.65, 0.7, 0.3, 1.7], slow: [0.65, 0.7, 0.3, 1.7],
  divertL: [0.65, 0.7, 0.3, 2.1], divertR: [0.65, 0.7, 0.3, 2.1], chevL: [0.45, 0.3, 0.2, 2], chevR: [0.45, 0.3, 0.2, 2],
  cone: [0.2, 0.2, 0.2, 0.8], clutter: [1.35, 0.55, 0.55, 1],
};

/** Rest a prop on the surface under its footprint. Null when part of it would hang or it would not fit. */
export function seat(m: string, p: Vec3, fx: number, fz: number, y: (p: Vec3) => number | null, strict: boolean, room?: (p: Vec3) => number): Vec3 | null {
  const c = y(p);
  if (c === null) return null;
  const [hw, back, fore, h] = FOOT[m] ?? [0.3, 0.3, 0.3, 1];
  if (room && room({ x: p.x, y: c, z: p.z }) < h) return null;
  let lo = c, hi = c;
  for (const [a, b] of [[-hw, -back], [hw, -back], [-hw, fore], [hw, fore], [-hw, 0], [hw, 0]]) {
    const v = y({ x: p.x + fz * a + fx * b, y: c, z: p.z - fx * a + fz * b });
    if (v === null || Math.abs(v - c) > (strict ? 0.4 : 0.8)) return null;
    lo = Math.min(lo, v); hi = Math.max(hi, v);
  }
  if (hi - lo > (strict ? 0.45 : 1)) return null;
  // Sink to the lowest corner so no foot floats.
  return { x: p.x, y: Math.max(lo, c - 0.25), z: p.z };
}

/** A road closure centred on `c`, whose normal faces the traffic being stopped. */
function closure(o: Out, c: At, k: ClosureOpts) {
  const W = k.width, kind = k.path ? (k.heavy ? 'crowd' : 'barricade') : k.heavy ? 'concrete' : 'water';
  const line = straight(off(c, 0, -W / 2), off(c, 0, W / 2), c.nx, c.nz);
  const turnOf = (t: number) => { const co = Math.cos(t), si = Math.sin(t); return [c.nx * co + c.nz * si, c.nz * co - c.nx * si]; };
  const taken: [number, number, number][] = [];
  const add = (m: string, d: number, s: number, r = 0.8, o2: { turn?: number } = {}) => {
    const turn = (o2.turn ?? k.face ?? 0) + (o.r() - 0.5) * 0.08, [fx, fz] = turnOf(turn), hw = FOOT[m]?.[0] ?? 0.3;
    const side = s + d * (k.skew ?? 0), row = d > 0 ? 1 : d > -2.5 ? 0 : -1;
    // Slide toward the middle until the whole prop stands on the surface.
    const tries = m === 'cone' ? [0] : k.deck ? [0, 0.6, 1.2, 1.8, 2.4] : k.slide ? [0, 1, -1, 2, -2, 3, -3, 4] : [0, 0.8, -0.8, 1.6, -1.6, 2.4];
    for (const t of tries) {
      const at = k.deck ? side - Math.sign(side) * Math.min(t, Math.abs(side)) : side - (Math.sign(side) || 1) * t;
      const lane = at - d * (k.skew ?? 0);
      if (!k.deck && t && Math.abs(lane) > W / 2 - hw * 0.5) continue;
      // Keep signs apart, including those in front of one another as seen from the approach.
      if (m === 'cone' && taken.some(([w, x, e]) => w === row && Math.abs(x - lane) < e + 0.4)) continue;
      if (m !== 'cone' && taken.some(([w, x, e]) => (w === row || (row >= 0 && w >= 0)) && Math.abs(x - lane) < e + hw + 0.3)) continue;
      const p = seat(m, off(c, d, at), fx, fz, k.y, !!k.deck, k.room);
      if (!p || !k.ok(p, r)) continue;
      o.put(m, p, c.nx, c.nz, { turn });
      if (m !== 'cone') taken.push([row, lane, hw]);
      return true;
    }
    return false;
  };
  const from = o.L.items.length, D = DEPTH[kind];
  o.run(line, 0, W, kind, (q) => k.y(q) ?? q.y, (i, q) => {
    const y = k.y(q);
    if (y === null || !k.ok({ x: q.x, y, z: q.z }, 0.5)) return null;
    return { tint: k.path ? 0xffffff : alt(i) };
  }, k.deck ? 0 : 0.03, 0, (A, B) => {
    if (!k.deck) {
      if (!k.span) return true;
      const ya = k.y(A), yb = k.y(B);
      return ya !== null && yb !== null && k.span({ x: A.x, y: ya, z: A.z }, { x: B.x, y: yb, z: B.z });
    }
    const ya = k.y(A), yb = k.y(B);
    if (ya === null || yb === null || Math.abs(ya - yb) > 1) return false;
    if (k.span && !k.span({ x: A.x, y: ya, z: A.z }, { x: B.x, y: yb, z: B.z })) return false;
    return [A, B].every((q) => [-D, D].every((d) => { const v = k.y(off(q, d)); return v !== null && Math.abs(v - (q === A ? ya : yb)) < 0.4; }));
  }, k.deck || k.span ? undefined : (A, B) => conform(A, B, k.y, c.y));
  const units = o.L.items.slice(from);
  if (!units.length) return false;
  // Beacons and clipped signs ride on barriers that were laid.
  const top = kind === 'concrete' ? 1.05 : kind === 'water' ? 0.9 : 1.0, every = Math.max(1, Math.round(EDGE_VIS.beaconEvery / LEN[kind]));
  units.forEach((u, i) => { if (i % every === 0 || i === units.length - 1) o.put('beacon', u, u.fx, u.fz, { up: top }); });

  // Arrow boards and diversion signs point left, so every sign at a closure agrees.
  const second = o.r() < 0.5, dir = k.major || second ? 'L' : 'R', j = () => (o.r() - 0.5) * 0.8;
  // Behind the line, raised so the legend clears the barrier.
  const behind = -1.3, closed = k.front > 0 ? 'closed' : 'closedHigh', divert = k.front > 0 ? 'diversion' : 'diversionHigh';
  const main = (s: number, r: number) => add(closed, behind, s, r) || (closed !== 'closed' && add('closed', behind, s, r));
  if (k.path) { add('pathClosed', behind, 0, 0.9); }
  else if (k.quiet) {
    // A course barrier already closes this street: one sign is enough.
    main(W > 10 ? -W * 0.15 : 0, 1);
    if (W > 16 && o.r() < 0.5) add(o.r() < 0.5 ? 'arrowBoard' : divert, behind - 0.4, W * 0.22, 1.3);
  } else if (k.major) {
    main(-W * 0.18 + j(), 1.1);
    if (!add(o.r() < 0.6 ? 'arrowBoard' : divert, behind - 0.6, W * 0.2 + j(), 1.4)) add(divert, behind, W * 0.22, 1.2);
    add(`chev${dir}`, behind, W * 0.42, 0.6);
    if (W > 14) add(`chev${dir}`, behind, -W * 0.42, 0.6);
  } else {
    main(W > 6 ? -Math.min(1.4, W * 0.18) : 0, 1);
    if (W > 6) add(second ? divert : `chev${dir}`, behind, Math.min(2.6, W * 0.3), 1);
  }
  if (k.front > 0 && !k.path) {
    add(`divert${dir}`, k.front + 1.2, -W * (k.major ? 0.3 : 0.25), 0.7);
    if (k.major) add('slow', k.front + 1.6, W * 0.3, 0.7);
    const m = Math.max(2, Math.round(W / 3));
    for (let i = 0; i <= m; i++) if (o.r() > 0.12) add('cone', k.front + (o.r() - 0.5) * 0.5, -W / 2 + 0.6 + ((W - 1.2) * i) / m + j() * 0.4, 0.3, { turn: o.r() * 3 });
  } else if (!k.path) {
    if (!k.quiet) o.put(`keep${dir}`, units[0], units[0].fx, units[0].fz, { up: 0.02 });
    for (let i = 0; i < 3; i++) add('cone', -3.2 - i * 0.4, (i - 1) * W * 0.3 + 0.8, 0.3, { turn: o.r() * 3 });
  }
  // Night light comes from a floodlight mast behind the barriers.
  if ((!k.quiet || k.major || o.r() < 0.5) && add('workLamp', -3.4, k.major ? W * 0.02 : W * 0.1, 0.7, { turn: 0 })) {
    const u = o.L.items[o.L.items.length - 1];
    o.L.lamps.push({ x: u.x + u.fx * 0.4, y: u.y + 3.5, z: u.z + u.fz * 0.4, kind: 'work', dx: u.fx, dz: u.fz });
  }
  if (!k.path && o.r() < 0.6) add('clutter', -5.5, (o.r() - 0.5) * W * 0.6, 1.5, { turn: o.r() - 0.5 });
  return true;
}

function waterRun(o: Out, line: Line, site: Site, ok: (p: Vec3) => boolean, roam: boolean) {
  const n = Math.max(1, Math.round(line.L / RO.buoyEvery)), w = line.L / n;
  const tint = C.buoy;
  for (let i = 0; i < n; i++) {
    const a = i * w, A = line.at(a + (i === 0 ? 1.5 : 0));
    if (ok(A) && site.water(A.x, A.z) !== null) o.put(roam ? (i % 4 === 1 ? 'floatSign' : 'markBuoy') : 'buoy', A, A.nx, A.nz, { turn: i % 4 === 1 ? 0 : o.r() * 6 });
    // The boom bows gently outward between anchors.
    const pts: Vec3[] = [], ns: { x: number; z: number }[] = [], m = Math.max(1, Math.round(w / LEN.boom));
    for (let j = 0; j <= m; j++) { const q = line.at(a + (i === 0 ? 2.5 : 1) + ((w - (i === 0 ? 3.5 : 2)) * j) / m); pts.push(off(q, -Math.sin((j / m) * Math.PI) * RO.bow)); ns.push({ x: q.nx, z: q.nz }); }
    const arc = new Line(pts, ns);
    o.run(arc, 0, arc.L, 'boom', (q) => q.y, (_i, q) => (ok(q) && site.water(q.x, q.z) !== null ? { tint, model: o.r() < 0.5 ? 'boom' : 'boomB' } : null), 0.01);
  }
  const M = line.at(line.L / 2);
  o.L.spots.push({ kind: 'water', x: M.x, y: M.y, z: M.z, fx: M.nx, fz: M.nz, width: line.L });
}

// ------------------------------------------------------------------ free roam

const HOARDS = [C.hoard, C.hoard, C.navy, 0x5d7466, 0xb9b4a8, C.hoard];

/** Roads meeting segment A-B, with the distance along it and the road's height there. */
function meetings(A: Vec3, B: Vec3, ways: readonly Way[]) {
  const out: { s: number; y: number; way: Way; dx: number; dz: number }[] = [];
  const ex = B.x - A.x, ez = B.z - A.z, L = Math.hypot(ex, ez);
  for (const e of ways) {
    if (e.grade === 'tunnel' || e.inBuilding || e.width < 3) continue;
    const P = e.pts;
    for (let i = 0; i + 5 < P.length; i += 3) {
      const fx = P[i + 3] - P[i], fz = P[i + 5] - P[i + 2], den = ex * fz - ez * fx, M = Math.hypot(fx, fz);
      if (M < 1e-3 || Math.abs(den) / (L * M) < 0.5) continue;
      const qx = P[i] - A.x, qz = P[i + 2] - A.z, u = (qx * fz - qz * fx) / den, v = (qx * ez - qz * ex) / den;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
      out.push({ s: u * L, y: P[i + 1] + (P[i + 4] - P[i + 1]) * v, way: e, dx: fx / M, dz: fz / M });
      break;
    }
  }
  return out;
}

interface Deck { a: number; b: number; y: number; raised: boolean; road: { x: number; z: number; kind: string; grade: string } | null; width: number }

/** Split a crossing into the separate surfaces it spans: one per deck, and the ground. */
function decksOf(s: EdgeSpan, line: Line, site: Site): Deck[] {
  const A = line.at(0), B = line.at(line.L), M = line.at(line.L / 2);
  const box = { minX: Math.min(A.x, B.x) - 2, minZ: Math.min(A.z, B.z) - 2, maxX: Math.max(A.x, B.x) + 2, maxZ: Math.max(A.z, B.z) + 2 };
  // Other levels have spans of their own; only roads the producer merged into this one are split out.
  const seeds = meetings(A, B, site.roads?.(box) ?? []).filter((m) => Math.abs(m.y - M.y) < 3).map((m) => ({ s: m.s, y: m.y, width: m.way.width, road: { x: m.dx, z: m.dz, kind: m.way.kind ?? '', grade: m.way.grade ?? 'ground' } as Deck['road'] }));
  seeds.push({ s: line.L / 2, y: M.y, width: s.width ?? line.L, road: site.roadDir?.(M.x, M.y, M.z) ?? null });
  const out: Deck[] = [];
  for (const q of seeds) {
    const p = line.at(q.s), f = floorAt(site, p.x, p.z, q.y);
    if (!f || Math.abs(f.y - q.y) > 2.5) continue;
    if (out.some((d) => (d.raised ? q.s >= d.a && q.s <= d.b && Math.abs(d.y - f.y) < 1.5 : !f.raised))) continue;
    if (!f.raised) { out.push({ a: 0, b: line.L, y: f.y, raised: false, road: q.road, width: s.width ?? line.L }); continue; }
    // Follow the deck outward for as long as it stays continuous.
    const reach = (dir: number) => {
      let d = q.s, y = f.y;
      const lim = dir > 0 ? line.L : 0;
      const next = (t: number, from: number) => { const r = line.at(t), g = floorAt(site, r.x, r.z, from); return g && Math.abs(g.y - from) < RO.deckStep ? g.y : null; };
      while (Math.abs(lim - d) > 1e-6) {
        const t = dir > 0 ? Math.min(lim, d + 0.5) : Math.max(lim, d - 0.5), v = next(t, y);
        if (v === null) { for (let k = 0, st = 0.25; k < 3; k++, st /= 2) { const w = d + dir * st; if (Math.abs(w - q.s) < Math.abs(lim - q.s) && next(w, y) !== null) d = w; } break; }
        d = t; y = v;
      }
      return d;
    };
    out.push({ a: reach(-1), b: reach(1), y: f.y, raised: true, road: q.road, width: q.width });
  }
  return out;
}

/** Close one level of a crossing. Returns false when nothing could be laid. */
function roamClosure(o: Out, line: Line, site: Site, d: Deck, ok: (p: Vec3) => boolean): boolean {
  const M = line.at((d.a + d.b) / 2), road = d.road;
  const f = floorAt(site, M.x, M.z, d.y);
  M.y = f && Math.abs(f.y - d.y) < 2.5 ? f.y : d.y;
  const W = d.raised ? d.b - d.a - 2 * RO.deckInset : Math.min(line.L + 1, 44);
  if (W < 1.5) return false;
  const sg = road && road.x * M.nx + road.z * M.nz < 0 ? -1 : 1, dx = road ? road.x * sg : M.nx, dz = road ? road.z * sg : M.nz;
  // On a slanted crossing keep signs in line with the approach and turn them toward it.
  const along = Math.max(0.5, dx * M.nx + dz * M.nz), side = dx * M.nz - dz * M.nx;
  const level = (p: Vec3): Floor | null => {
    const g = floorAt(site, p.x, p.z, p.y);
    if (!g || Math.abs(g.y - p.y) > (d.raised ? 0.8 : 2.5) || (!d.raised && g.raised)) return null;
    return g;
  };
  const y = (p: Vec3) => {
    const g = level(p);
    if (!g) return null;
    // Keep props on a deck clear of its edges.
    if (d.raised) for (const e of [-0.3, 0.3]) { const q = level({ x: p.x + M.nz * e, y: g.y, z: p.z - M.nx * e }); if (!q || Math.abs(q.y - g.y) > RO.deckStep) return null; }
    return g.y;
  };
  const laid = closure(o, M, { width: W, front: RO.coneInset, major: W >= RO.major, heavy: road?.kind === 'motorway', deck: d.raised, ok: d.raised ? () => true : ok, y,
    room: (p) => floorAt(site, p.x, p.z, p.y)?.room ?? Infinity, skew: side / along, face: Math.atan2(side, along) * 0.8 });
  if (!laid) return false;
  // Advance warning on the left kerb of the approach.
  if (road && !d.raised && W >= 6) {
    const half = d.width / 2 + 1.2, p = seat('works', { x: M.x + dx * RO.advance + dz * half, y: M.y, z: M.z + dz * RO.advance - dx * half }, dx, dz, y, false);
    const k = p && site.surface(p.x, p.z);
    if (p && ok(p) && k !== 'road' && k !== 'junction') o.put('works', p, dx, dz);
  }
  o.L.spots.push({ kind: 'closure', x: M.x, y: M.y, z: M.z, fx: M.nx, fz: M.nz, width: W, ax: dx, az: dz, skew: side / along, ...(d.raised ? { deck: true } : {}) });
  return true;
}

function roamLayout(shape: EdgeShape, site: Site, o: Out) {
  const spans = shape.spans.filter((s) => s.points.length > 1);
  const crossings: Vec3[] = [];
  // Only crossings at ground level shape the runs beside them.
  for (const s of spans) if (s.crossing && !floorAt(site, (s.points[0].x + s.points[s.points.length - 1].x) / 2, (s.points[0].z + s.points[s.points.length - 1].z) / 2, s.points[0].y)?.raised) crossings.push(s.points[0], s.points[s.points.length - 1]);
  const nearCross = (p: Vec3) => { let d = Infinity; for (const c of crossings) d = Math.min(d, Math.hypot(c.x - p.x, c.z - p.z)); return d; };

  for (const s of spans) {
    const line = new Line(s.points, s.inward);
    if (line.L < RO.minRun) continue;
    o.r = rng(hashStr(s.id));
    const M = line.at(line.L / 2);
    if (s.kind === 'air') continue;
    if (s.kind === 'water') { waterRun(o, line, site, () => true, true); continue; }
    const ok = (p: Vec3) => !site.solid(p.x, p.y, p.z) && (site.water(p.x, p.z) === null || site.surface(p.x, p.z) !== 'water');

    if (s.crossing || s.kind === 'road') {
      if (s.dressed) continue;
      const decks = decksOf(s, line, site);
      let low = false;
      for (const d of decks) {
        if (d.raised) { roamClosure(o, line, site, d, ok); continue; }
        if (roamClosure(o, line, site, d, ok)) { low = true; continue; }
        // A lane running into a building is closed just in front of its wall.
        if (!site.solid(M.x, d.y, M.z)) continue;
        for (let k = 2; k <= 8; k += 1) {
          if (s.points.some((p, i) => site.solid(p.x + s.inward[i].x * (k - 0.6), d.y, p.z + s.inward[i].z * (k - 0.6)))) continue;
          low = roamClosure(o, new Line(s.points.map((p, i) => ({ x: p.x + s.inward[i].x * k, y: p.y, z: p.z + s.inward[i].z * k })), s.inward), site, d, ok);
          break;
        }
      }
      if (!decks.length) o.skip('no surface');
      // A low ramp takes the place of the ground run, so line the ground beside it.
      if (low || !decks.some((d) => d.raised)) continue;
      const under = (p: Vec3) => floorAt(site, p.x, p.z, p.y - 4.5);
      const g = under(M);
      if (!g || g.raised || M.y - g.y > 3 || M.y - g.y < 0.6) continue;
      fillRun(o, new Line(s.points.map((p) => ({ ...p, y: under(p)?.y ?? g.y })), s.inward), site, nearCross);
      continue;
    }
    if (s.dressed) continue;
    fillRun(o, line, site, nearCross);
  }
}

function fillRun(o: Out, line: Line, site: Site, nearCross: (p: Vec3) => number) {
  const floor = (p: Vec3) => { const f = floorAt(site, p.x, p.z, p.y); return f && !f.raised ? f : null; };
  const y = (p: Vec3) => floor(p)?.y ?? p.y;
  const rest: Rest = (A, B) => conform(A, B, (p) => { const f = floor(p); return f && f.room > 2.8 ? f.y : null; });
  // Classify the run in short pieces, then lay each stretch with one treatment.
  const step = 4, n = Math.max(1, Math.round(line.L / step)), w = line.L / n;
  const blocked = (d: number) => { const q = line.at(d), p = off(q, 1.5); return site.solid(q.x, q.y, q.z) || site.solid(p.x, q.y, q.z) || !floor(q); };
  const classAt = (d: number): string => {
    const q = line.at(d), p = off(q, 1.5);
    if (blocked(d)) return 'solid';
    const k = site.surface(p.x, p.z), dc = nearCross(q);
    if (k === 'road' || k === 'junction') return 'water';
    if (dc < RO.wing) return 'water';
    if (dc < RO.splay) return 'halfHoard';
    const fixed = site.style?.(q.x, q.z);
    if (fixed) return fixed.kind;
    const zone = hashStr(`${Math.floor(q.x / RO.zone)}:${Math.floor(q.z / RO.zone)}`) % 10;
    if (k === 'grass' || k === 'dirt' || k === 'sand') return zone < 6 ? 'fence' : zone < 8 ? 'timber' : 'hoard';
    if (k === 'walk') return 'barricade';
    return zone < 7 ? 'hoard' : zone < 9 ? 'fence' : 'concrete';
  };
  const cls = Array.from({ length: n }, (_, i) => classAt((i + 0.5) * w));
  // Absorb lone pieces.
  for (let i = 1; i < n - 1; i++) if (cls[i] !== 'solid' && cls[i - 1] === cls[i + 1] && cls[i] !== cls[i - 1] && cls[i - 1] !== 'solid') cls[i] = cls[i - 1];
  // Carry a run on into the open part of a blocked piece beside it.
  const reach = (from: number, dir: number) => {
    let d = 0;
    while (d + 0.5 <= w && !blocked(from + dir * (d + 0.5))) d += 0.5;
    return d >= 1.2 ? d : 0;
  };
  for (let i = 0; i < n;) {
    let j = i + 1;
    const st = (k: number) => { const q = line.at((k + 0.5) * w); return site.style?.(q.x, q.z) ?? null; };
    while (j < n && cls[j] === cls[i] && (j - i) * w < RO.zone && st(j) === st(i)) j++;
    const kind = cls[i];
    let a = i * w, b = j * w;
    if (kind !== 'solid') {
      if (i > 0 && cls[i - 1] === 'solid') a -= reach(a, -1);
      if (j < n && cls[j] === 'solid') b += reach(b, 1);
    }
    i = j;
    if (kind === 'solid') {
      o.skip('building');
      // Close short open pockets between buildings.
      let from = -1;
      for (let d = a + 0.5; d <= b; d += 0.5) {
        const open = d < b && !blocked(d);
        if (open && from < 0) from = d;
        else if (!open && from >= 0) {
          const s0 = from, s1 = d - 0.5;
          from = -1;
          if (s0 - a > 0.5 && b - s1 > 0.5 && s1 - s0 >= 1.5) o.run(line, s0, s1, 'water', y, (u) => ({ tint: alt(u) }), 0, 0, undefined, rest);
        }
      }
      continue;
    }
    const S = line.at((a + b) / 2), h = hashStr(`${Math.round(S.x / 20)}:${Math.round(S.z / 20)}`);
    const fx = site.style?.(S.x, S.z);
    const tint = fx ? fx.tint ?? C.hoard : HOARDS[h % HOARDS.length], art = fx ? (fx.mural === undefined ? null : MURALS[fx.mural]) : (h >>> 3) % 5 < 2 ? MURALS[(h >>> 9) % MURALS.length] : null;
    if (kind === 'hoard') hoardRun(o, line, a, b, y, rest, floor, tint, art, h);
    else o.run(line, a, b, kind, y, (u) => {
      switch (kind) {
        case 'water': case 'concrete': return { tint: alt(u) };
        case 'halfHoard': return { tint: C.hoard };
        default: return {};
      }
    }, kind === 'halfHoard' || kind === 'fence' ? 0.006 : 0.02, 0, undefined, rest);
    if (b - a > 20) o.L.spots.push({ kind: kind === 'hoard' ? 'hoarding' : 'fence', x: S.x, y: y(S), z: S.z, fx: S.nx, fz: S.nz, width: b - a });
  }
}

/** A hoarding run in bays: murals, banded or plain panels, viewing windows and the odd site gate. */
function hoardRun(o: Out, line: Line, a: number, b: number, y: (p: Vec3) => number, rest: Rest, floor: (p: Vec3) => Floor | null, tint: number, art: string | null, h: number) {
  const n = Math.max(1, Math.round((b - a) / LEN.hoard)), w = (b - a) / n;
  // Split off two-panel gates on level ground.
  const gates: number[] = [];
  if (n >= (art ? MURAL_PANELS + 6 : 5)) {
    const count = Math.max(1, Math.round((b - a) / RO.gateEvery));
    for (let k = 0; k < count; k++) {
      const lo = art ? MURAL_PANELS + 1 : 1, at = Math.min(n - 2 - lo, Math.max(lo, Math.round(((k + 0.5) / count) * n) - 1 + (((h >>> (k + 4)) % 3) - 1)));
      for (const g of [at, at + 2, at - 2]) {
        if (g < lo || g + 2 + lo > n || gates.some((q) => Math.abs(q - g) < 6)) continue;
        const A = line.at(a + g * w), B = line.at(a + (g + 2) * w);
        const r = rest(A, B);
        if (r.length !== 1 || r[0][1] - r[0][0] < 1 || Math.abs(r[0][2] - r[0][3]) > 0.4 || (floor(A)?.room ?? 0) < 3.6) continue;
        gates.push(g);
        o.run(line, a + g * w, a + (g + 2) * w, 'gate', y, () => ({ tint: tint === C.hoard ? C.navy : 0x8d9296 }), 0);
        break;
      }
    }
  }
  const cuts = [-2, ...gates.sort((p, q) => p - q), n];
  for (let c = 0; c + 1 < cuts.length; c++) {
    const s0 = cuts[c] + 2, s1 = cuts[c + 1];
    if (s1 <= s0) continue;
    // Plan the panels of this piece in bays of uneven length.
    const m = s1 - s0, plan: string[] = [], banded = (h >>> 12) % 3 !== 0;
    let bay = 0;
    while (plan.length < m) {
      const left = m - plan.length;
      if (art && left >= MURAL_PANELS && bay % 2 === 0) { for (let k = 0; k < MURAL_PANELS; k++) plan.push(`${art}${k}`); bay++; continue; }
      const len = Math.min(left, art ? 3 + Math.floor(o.r() * 4) : 5 + Math.floor(o.r() * 7));
      const base = banded && (art || bay % 3 !== 2) ? 'hoardBand' : 'hoard';
      const mark = len >= 5 ? 2 + Math.floor(o.r() * (len - 4)) : -1, pick = o.r();
      for (let k = 0; k < len; k++) plan.push(k === mark ? (pick < 0.45 ? 'hoardWindow' : pick < 0.75 ? 'hoardNotice' : 'hoardSite') : base);
      bay++;
    }
    // Notices flank each gate.
    if (c > 0 && !plan[0].startsWith('mural')) plan[0] = 'hoardSite';
    if (c + 2 < cuts.length && !plan[m - 1].startsWith('mural') && o.r() < 0.5) plan[m - 1] = 'hoardNotice';
    o.run(line, a + s0 * w, a + s1 * w, 'hoard', y, (u, q) => {
      if ((s0 + u) % 10 === 5 && (floor(q)?.room ?? 0) > 4) {
        const g = y(q);
        o.put('hoardLamp', { x: q.x, y: g, z: q.z }, q.nx, q.nz);
        const l = off(q, 1.3);
        o.L.lamps.push({ x: l.x, y: g + 3.3, z: l.z, kind: 'hoard', dx: q.nx, dz: q.nz });
      }
      return { model: plan[u], tint };
    }, 0.006, 0, undefined, rest);
  }
}

// ------------------------------------------------------------------ races

/** Authored stretches where the track's own set pieces or open drops stand in for a barrier. */
export function authored(h: StyleHints) {
  const sup = h.suppress ?? [];
  return h.barrier === 'none' || (h.structure === 'none' && h.surface === 'none') || sup.includes('all') || sup.includes('barriers');
}

/** Side streets and promenades meeting a course where the producer reported none. */
export function extraCrossings(shape: EdgeShape, t: Track, ways: readonly Way[], minWidth: number): EdgeSpan[] {
  const out: EdgeSpan[] = [];
  const grid = new Map<number, Way[]>();
  const key = (x: number, z: number) => (Math.floor(x / 32) + 4096) * 8192 + Math.floor(z / 32) + 4096;
  for (const e of ways) {
    if (e.width < minWidth || e.inBuilding || (e.grade && e.grade !== 'ground')) continue;
    const seen = new Set<number>();
    for (let i = 0; i + 5 < e.pts.length; i += 3) for (let n = Math.ceil(Math.hypot(e.pts[i + 3] - e.pts[i], e.pts[i + 5] - e.pts[i + 2]) / 16) || 1, j = 0; j <= n; j++) {
      const f = j / n;
      const k = key(e.pts[i] + (e.pts[i + 3] - e.pts[i]) * f, e.pts[i + 2] + (e.pts[i + 5] - e.pts[i + 2]) * f);
      if (seen.has(k)) continue; seen.add(k);
      const l = grid.get(k); if (l) l.push(e); else grid.set(k, [e]);
    }
  }
  for (const s of shape.spans) {
    if (s.crossing || (s.kind !== 'road' && s.kind !== 'ground')) continue;
    for (let i = 0; i + 1 < s.points.length; i++) {
      const A = s.points[i], B = s.points[i + 1], ex = B.x - A.x, ez = B.z - A.z, L = Math.hypot(ex, ez);
      if (L < 0.1) continue;
      const near = new Set<Way>();
      for (let f = 0; f <= L; f += 16) for (const e of grid.get(key(A.x + (ex * f) / L, A.z + (ez * f) / L)) ?? []) near.add(e);
      for (const e of grid.get(key(B.x, B.z)) ?? []) near.add(e);
      for (const e of near) for (let k = 0; k + 5 < e.pts.length; k += 3) {
        const P = e.pts, fx = P[k + 3] - P[k], fz = P[k + 5] - P[k + 2], den = ex * fz - ez * fx, M = Math.hypot(fx, fz);
        if (M < 0.01 || Math.abs(den) / (L * M) < 0.6) continue;
        const qx = P[k] - A.x, qz = P[k + 2] - A.z, u = (qx * fz - qz * fx) / den, v = (qx * ez - qz * ex) / den;
        if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
        const y = A.y + (B.y - A.y) * u;
        if (Math.abs(P[k + 1] + (P[k + 4] - P[k + 1]) * v - y) > 2.5) continue;
        const c = { x: A.x + ex * u, y, z: A.z + ez * u }, n = s.inward[i];
        if (t.locate(c.x - n.x * 12, y, c.z - n.z * 12).outside < 4) continue;
        const h = Math.max(e.width, 6) / 2;
        out.push({ id: `x${out.length}:${s.id}`, points: [{ x: c.x - (ex / L) * h, y, z: c.z - (ez / L) * h }, { x: c.x + (ex / L) * h, y, z: c.z + (ez / L) * h }], inward: [n, n], kind: e.kind === 'pedestrian' ? 'ground' : 'road', crossing: true, dressed: s.dressed, width: e.width });
      }
    }
  }
  return out;
}

function inRing(r: readonly [number, number][], x: number, z: number) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
}

function raceLayout(shape: EdgeShape, site: Site, info: CourseInfo, o: Out) {
  const t = info.track, d = t.data, guard = new CourseGuard(t);
  const meta = (d.meta?.dressing ?? {}) as DressingMeta, theme = meta.theme ?? themeFor(d);
  const styles = new Map<string, StyleHints>();
  const style = (q: TrackSample) => { let h = styles.get(q.style); if (!h) styles.set(q.style, (h = parseStyle(q.style, meta.styles))); return h; };
  const walls = new Map(d.walls.map((w) => [w.id, w]));
  const wallOf = (s: EdgeSpan) => walls.get(s.id.slice(0, s.id.lastIndexOf(':')));
  const sampleAt = (p: Vec3, path?: number) => {
    const l = path === undefined ? t.locate(p.x, p.y, p.z) : t.locateOn(path, p.x, p.y, p.z);
    const Q = d.paths[l.path].samples;
    return { l, q: Q[Math.min(l.index, Q.length - 1)] };
  };

  const cover = new Volumes();
  for (const b of info.cover?.barriers ?? []) cover.line(b.points.map(([x, y, z]) => ({ x, y, z })), RA.cover, 2, 3);
  const covered = (s: EdgeSpan, p: Vec3) => (info.cover ? cover.hits(p.x, p.z, p.y, p.y + 1) : s.dressed);
  const taken = info.cover?.taken ?? [], closed = info.cover?.closures ?? [];
  const crowd = new Volumes(), watchers = new Volumes();
  for (const a of info.spectators ?? []) for (const r of a.rows) {
    const m = a.kind === 'marshal' ? 2 : RA.crowd;
    if (r.points.length === 1) crowd.add(r.points[0], r.points[0], m, m, r.points[0].y - 3, r.points[0].y + 6);
    else crowd.line(r.points, m, 3, 6);
    if (a.kind !== 'marshal') watchers.line(r.points, RA.crowd, 3, 6);
  }
  const posts = new Volumes();
  const boards = new Volumes();
  for (const c of info.cover?.posts ?? []) {
    const p = { x: c.x, y: c.y, z: c.z };
    posts.add(p, p, c.r, c.r, c.y - 2, c.y + 4);
    if (c.sign) boards.add(p, p, RA.boards, RA.boards, c.y - 3, c.y + 5);
  }
  const blocked = (p: Vec3, r: number) => posts.hits(p.x, p.z, p.y, p.y + 3, r) || !!site.cluttered?.(p.x, p.y, p.z, r);
  const busy = (p: Vec3, r: number) =>
    crowd.hits(p.x, p.z, p.y, p.y + 3, r) ||
    taken.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < c.r + r) || (meta.exclude ?? []).some(([x, z, e]) => Math.hypot(x - p.x, z - p.z) < e + r) ||
    (info.spectators ?? []).some((a) => a.footprint.length > 2 && inRing(a.footprint, p.x, p.z));
  const free = (p: Vec3, r: number) => guard.clear(p.x, p.y, p.z, Math.max(RA.margin, r)) && !site.solid(p.x, p.y, p.z) && (site.water(p.x, p.z) === null || !!floorAt(site, p.x, p.z, p.y)?.raised) && !busy(p, r * 0.5) && !blocked(p, r * 0.8) && !boards.hits(p.x, p.z, p.y, p.y + 3);

  // ---- gaps in the barriers
  const gapKind = theme === 'garden' ? 'timber' : theme === 'night-circuit' ? 'concrete' : 'water';
  for (const s of shape.spans) {
    if (s.points.length < 2 || s.kind === 'air') continue;
    const line = new Line(s.points, s.inward), w = wallOf(s);
    o.r = rng(hashStr(s.id));
    if (s.kind === 'water') { if (!s.dressed && line.L > 8) waterRun(o, new Line(s.points.map((p, i) => ({ x: p.x - s.inward[i].x * 1.5, y: p.y, z: p.z - s.inward[i].z * 1.5 })), s.inward), { ...site, water: () => 0 }, (p) => guard.clear(p.x, p.y, p.z), false); continue; }
    if (s.crossing && !s.dressed) continue;
    if (!info.cover && s.dressed) continue;
    if (!w) { if (!s.dressed) o.skip('open edge'); continue; }
    if (w.rideable) continue;
    const n = Math.max(1, Math.round(line.L / 2)), st = line.L / n;
    const need = (i: number) => {
      const q = line.at((i + 0.5) * st);
      if (covered(s, q)) return false;
      const { q: k } = sampleAt(q, w.path);
      if (!k.solid || k.kind === 'interior' || k.kind === 'rail' || k.rideL || k.rideR) return false;
      if (authored(style(k))) { o.skip('authored'); return false; }
      if (info.cover && s.dressed) { o.skip('kit junction'); return false; }
      return true;
    };
    for (let i = 0; i < n; i++) {
      if (!need(i)) continue;
      let j = i + 1; while (j < n && need(j)) j++;
      const a = i * st, b = j * st; i = j;
      if (b - a < RA.minGap) continue;
      const back = DEPTH[gapKind] + 0.05;
      const cnt = o.run(line, a, b, gapKind, (q) => q.y, (u, q) => {
        const p = off(q, -back - 0.4);
        return guard.clear(p.x, p.y, p.z, 0.3) ? { tint: gapKind === 'timber' ? 0xffffff : alt(u) } : null;
      }, 0.01, back);
      const M = line.at((a + b) / 2), { l } = sampleAt(M, w.path);
      if (cnt) o.L.spots.push({ kind: 'gap', x: M.x, y: M.y, z: M.z, fx: M.nx, fz: M.nz, width: b - a, path: l.path, s: l.s });
    }
  }

  // ---- side streets
  let cross = shape.spans.filter((s) => s.crossing && s.points.length > 1);
  if (cross.length < 4) {
    const roads = (site.roads?.(d.bounds) ?? []).filter((e) => e.kind !== 'service');
    cross = [...cross, ...extraCrossings(shape, t, roads, 5)];
    if (cross.length < 4) cross = [...cross, ...extraCrossings(shape, t, (site.walks?.(d.bounds) ?? []).filter((e) => e.kind === 'pedestrian'), 4)];
  }
  const placed: Vec3[] = [];
  const cands = cross.map((s) => ({ s, line: new Line(s.points, s.inward) })).sort((a, b) => b.line.L - a.line.L);
  for (const { s, line } of cands) {
    if (placed.length >= RA.maxClosures) break;
    const M = line.at(line.L / 2), w = wallOf(s), { l, q } = sampleAt(M, w?.path);
    if (placed.some((p) => Math.hypot(p.x - M.x, p.z - M.z) < RA.spacing)) { o.skip('spacing'); continue; }
    if (closed.some((c) => Math.hypot(c.x - M.x, c.z - M.z) < c.r + 10)) { o.skip('kit closure'); continue; }
    if (!q.solid || (q.kind !== 'road' && q.kind !== 'deck') || w?.rideable || (l.offset > 0 ? q.rideL : q.rideR) || authored(style(q))) { o.skip('not street'); continue; }
    const dressed = covered(s, M) || s.dressed;
    let W = Math.max(4, Math.min(RA.maxWidth, line.L));
    // Square the closure to the side street when it leaves at a slant.
    let nx = M.nx, nz = M.nz;
    const road = s.kind === 'road' ? site.roadDir?.(M.x - nx * 6, M.y, M.z - nz * 6) : null;
    if (road) {
      const sg = road.x * nx + road.z * nz < 0 ? -1 : 1, dt = (road.x * nx + road.z * nz) * sg;
      if (dt > 0.6) { nx = nx + road.x * sg; nz = nz + road.z * sg; const k = Math.hypot(nx, nz); nx /= k; nz /= k; }
    }
    o.r = rng(hashStr(s.id));
    const base = dressed ? RA.setback : DEPTH.water + 0.1;
    let done = false, shift = 0;
    // Keep to the widest part of the street that no chevron board or crowd stands in front of.
    let best = 0, start = -W / 2, from = -1;
    const cells = Math.ceil(W), cw = W / cells;
    for (let i = 0; i <= cells; i++) {
      const u = -W / 2 + (i + 0.5) * cw;
      const open = i < cells && [0, base, base + 2].every((d) => { const p = off(M, -d, u); return !boards.hits(p.x, p.z, M.y, M.y + 3) && !watchers.hits(p.x, p.z, M.y, M.y + 3); });
      if (open && from < 0) from = i;
      else if (!open && from >= 0) { if (i - from > best) { best = i - from; start = -W / 2 + from * cw; } from = -1; }
    }
    if (best < cells) {
      if (best * cw < Math.max(5, W * 0.4)) { o.skip('beside boards or crowd'); continue; }
      W = best * cw; shift = start + W / 2;
    }
    for (const extra of dressed ? [0, 2.5, 5] : [0, 1.5]) {
      const c: At = { ...off(M, -(base + extra), shift), nx, nz };
      const f = floorAt(site, c.x, c.z, M.y);
      if (!f || Math.abs(f.y - M.y) > RA.step) break;
      const g = f.y, deck = f.raised;
      const level = (p: Vec3) => { const h = floorAt(site, p.x, p.z, g); return h && h.raised === deck && Math.abs(h.y - g) < 1.2 ? h.y : null; };
      const gy = (p: Vec3) => level(p) ?? Infinity;
      c.y = g;
      const ends = [-0.5, -0.25, 0, 0.25, 0.5].map((f) => off(c, 0, f * W));
      const good = ends.filter((p) => { p.y = gy(p); return Math.abs(p.y - g) < 1 && free(p, 0.6); }).length;
      if (good < 4 || !free(c, 0.6)) continue;
      // A board standing in front would hide the closure.
      if (extra < 5 && dressed && [-0.35, -0.15, 0, 0.15, 0.35].some((u) => { const p = off(c, 1.5, u * W); return posts.hits(p.x, p.z, g, g + 3, 1.5); })) continue;
      // Lean signs toward racers coming up the course.
      const tx = -Math.sin(q.heading), tz = -Math.cos(q.heading);
      const face = (tx * nz - tz * nx) > 0 ? -0.45 : 0.45;
      if (!closure(o, c, { width: W, front: 0, major: W >= 12, deck, path: s.kind === 'ground' || theme === 'garden', heavy: (theme === 'night-circuit' && W > 14) || (theme === 'garden' && placed.length % 2 === 1), ok: free, y: level, slide: true, quiet: dressed, span: (a, b) => guard.clear(a.x, a.y, a.z, 0.4) && guard.clear(b.x, b.y, b.z, 0.4) && !blocked(a, 0.3) && !blocked(b, 0.3), room: (p) => floorAt(site, p.x, p.z, p.y)?.room ?? Infinity, face })) continue;
      placed.push(c);
      o.L.spots.push({ kind: 'closure', x: c.x, y: c.y, z: c.z, fx: nx, fz: nz, width: W, path: l.path, s: l.s });
      done = true; break;
    }
    if (!done) o.skip('no room');
  }
}

export function layoutEdge(shape: EdgeShape, site: Site, course?: CourseInfo): Layout {
  const o = new Out();
  if (shape.mode === 'roam') roamLayout(shape, site, o);
  else if (course) raceLayout(shape, site, course, o);
  return o.L;
}
