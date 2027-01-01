// Lays the night market along Smith Street and the bend toward Sago Street.
import type { Track } from '../../../../sim/track';
import type { CrowdSpot } from '../../../crowds/api';
import { STRIDE, Xf, type Buf, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import { Route } from '../../../lookdev/stretch/dress/site';
import { AXIS } from '../../../lookdev/stretch/dress/structures';
import { seam } from './hand';
import { Pen, Rng, clamp } from './pen';
import { MARKET, type Market, type Variant } from './plan';
import { bayAwning, clutter, cue, lanternFrame, lanternPost, menuStand, rail, stall, trestle, type Slot } from './stalls';

/** Corner boards on the outside of the left-hand bend. */
const CUES = [790, 804, 818, 834, 850];

interface Bay { no: number; x0: number; x1: number; /** Stretch free for a stall. */ free?: [number, number]; /** Clear depth behind the front line. */ deep: number; ceil: number; /** Loose dressing here gives way. */ clear?: boolean }
interface Row { f: Xf; side: number; bays: Bay[] }

const rowFrame = (a: [number, number], b: [number, number], y: number) => Xf.facing([a[0], y, a[1]], -(b[1] - a[1]), b[0] - a[0]);
const local = (f: Xf, x: number, z: number): [number, number] => { const dx = x - f.o[0], dz = z - f.o[2]; return [dx * f.x[0] + dz * f.x[2], dx * f.z[0] + dz * f.z[2]]; };

type Spec = [no: number, x0: number, x1: number, free: [number, number] | null, deep?: number, ceil?: number];
/** Free stretches in the five-foot ways of the two authored rows, measured between their piers and fittings. */
const SOUTH: Spec[] = [
  [5, 0, 5.2, [0.7, 4.5], 2.0, 2.85],
  [7, 5.2, 10.57, null],
  [9, 10.57, 16.21, [1.4, 4.9], 1.7, 2.9],
  [11, 16.21, 21.72, [0.95, 4.55], 2.0, 2.85],
  [13, 21.72, 26.78, null],
  [15, 26.78, 31.93, null],
  [17, 31.93, 36.99, null],
  [19, 36.99, 42.05, null],
  [21, 42.05, 46.97, [0.95, 3.95], 1.6],
  [23, 46.97, 52.12, [0.95, 4.2], 2.0],
  [25, 52.12, 57.09, [0.95, 4.0], 2.0],
  [27, 57.09, 62.69, [0.95, 3.5], 1.1],
  [29, 62.69, 67.84, null],
];
const NORTH: Spec[] = [
  [30, 0, 5.56, [2.1, 5.0], 0.65, 3.3],
  [28, 5.56, 11.06, [0.6, 4.6], 0.95, 3.3],
  [26, 11.06, 16.57, null],
  [24, 16.57, 22.08, [1.1, 4.4], 0.75, 3.3],
  [22, 22.08, 27.59, [0.85, 3.3], 1.75, 3.3],
  [20, 27.59, 33.14, [2.5, 5.0], 1.6, 3.3],
  [18, 33.14, 38.65, null],
  [16, 38.65, 44.16, [0.85, 4.4], 1.9, 2.85],
  [14, 44.16, 49.66, null],
  [12, 49.66, 55.22, [0.85, 5.0], 2.0, 3.1],
  [10, 55.22, 60.64, null],
  [8, 60.64, 65.52, null],
];

function rows(m: Market): Row[] {
  const out: Row[] = [];
  const add = (id: string, a: [number, number], b: [number, number], side: number, list: Spec[]) => {
    const y = m.hero(id); if (y === undefined) return;
    out.push({ f: rowFrame(a, b, y + 0.12), side, bays: list.map(([no, x0, x1, free, deep = 0, ceil = 3.05]) => ({ no, x0, x1, free: free ?? undefined, deep, ceil, clear: side > 0 && !!free && no >= 11 })) });
  };
  add('sw-smith-st-south', [-923.9, 117.1], [-983.0, 83.8], 1, SOUTH);
  add('sw-smith-st-north', [-975.7, 74.8], [-918.7, 107.1], -1, NORTH);
  return out;
}

/** Loose dressing of the stretch that the market replaces. The same for every variant. */
export function cleared(m: Market): ((x: number, y: number, z: number) => boolean) | null {
  const list = rows(m).flatMap((r) => r.bays.filter((b) => b.clear).map((b) => ({ f: r.f, b })));
  if (!list.length) return null;
  return (x, y, z) => list.some(({ f, b }) => {
    if (y < f.o[1] - 0.2 || y > f.o[1] + 2.6) return false;
    const [u, v] = local(f, x, z);
    return u > b.x0 + 0.5 && u < b.x1 - 0.5 && v > -2.2 && v < 0.8;
  });
}

/** Quarter-metre cells holding standing geometry between knee and head height. */
function occupancy(bufs: { layer: string; b: Buf }[], floor: number, skip: (x: number, y: number, z: number) => boolean, box: number[]) {
  const cells = new Set<number>(), key = (x: number, z: number) => (Math.floor(x * 4) + 32768) * 65536 + Math.floor(z * 4) + 32768;
  const lo = floor + 0.3, hi = floor + 2.9;
  for (const { layer, b } of bufs) {
    const a = b.a, I = b.idx;
    for (let t = 0; t < b.ni; t += 3) {
      const p = I[t]! * STRIDE, q = I[t + 1]! * STRIDE, r = I[t + 2]! * STRIDE;
      const px = a[p]!, py = a[p + 1]!, pz = a[p + 2]!;
      if (px < box[0]! || px > box[2]! || pz < box[1]! || pz > box[3]!) continue;
      const qy = a[q + 1]!, ry = a[r + 1]!;
      if (Math.max(py, qy, ry) < lo || Math.min(py, qy, ry) > hi) continue;
      if (layer === 'overhead' && (a[p + 12] === 45 || a[p + 12] === 54 || a[p + 12] === 59)) continue;
      const ux = a[q]! - px, uy = qy - py, uz = a[q + 2]! - pz, vx = a[r]! - px, vy = ry - py, vz = a[r + 2]! - pz;
      const n = Math.min(60, Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) / 0.2)));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const s = i / n, u = j / n, y = py + uy * s + vy * u;
        if (y < lo || y > hi) continue;
        const x = px + ux * s + vx * u, z = pz + uz * s + vz * u, k = key(x, z);
        if (!cells.has(k) && !skip(x, y, z)) cells.add(k);
      }
    }
  }
  return (x: number, z: number) => cells.has(key(x, z));
}

export interface Laid { pen: Pen; fans: CrowdSpot[]; street: CrowdSpot[]; guests: CrowdSpot[] }

/** Surroundings shared by every variant. */
export function survey(t: Track, m: Market) {
  const R = new Route(t, MARKET[0], MARKET[1]), floor = R.p(800, 0)[1];
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let s = MARKET[0]; s <= MARKET[1]; s += 10) { const p = R.p(s, 0); box[0] = Math.min(box[0]!, p[0] - 20); box[1] = Math.min(box[1]!, p[2] - 20); box[2] = Math.max(box[2]!, p[0] + 20); box[3] = Math.max(box[3]!, p[2] + 20); }
  const gone = cleared(m) ?? (() => false);
  const occ = occupancy(m.bufs, floor, gone, box);
  const trunks = m.site.plants.filter((p) => (p.height ?? 5) > 3).map((p) => p.position);
  const cache = new Map<number, number>();
  /** Open depth outside the edge. */
  const room = (s: number, side: number) => {
    const k = Math.round(s * 2) * 2 + (side > 0 ? 1 : 0); let d = cache.get(k);
    if (d !== undefined) return d;
    d = 8;
    for (let e = 0; e < 8; e += 0.2) {
      const p = R.out(Math.round(s * 2) / 2, side, e);
      if (m.solid(p[0], p[2]) || occ(p[0], p[2]) || trunks.some((q) => (q[0] - p[0]) ** 2 + (q[2] - p[2]) ** 2 < 1.2)) { d = e; break; }
    }
    cache.set(k, d); return d;
  };
  const least = (a: number, b: number, side: number) => { let d = 8; for (let s = a; s <= b + 0.01; s += 0.5) d = Math.min(d, room(s, side)); return d; };
  const loc = (x: number, z: number) => { const l = R.loc(x, z), side = l.offset > 0 ? 1 : -1; return { s: l.s, side, e: Math.abs(l.offset) - R.edge(l.s, side) }; };
  const fans = m.site.fans.map((f) => ({ f, ...loc(f.pos.x, f.pos.z) }));
  const street = m.site.people.map((f) => ({ f, ...loc(f.pos.x, f.pos.z) }));
  return { R, room, least, loc, fans, street, rows: rows(m), floor };
}
export type Survey = ReturnType<typeof survey>;

export function layMarket(sv: Survey, m: Market, rects: Record<string, Rect[]>, v: Variant, hi: boolean): Laid {
  const { R, room, least, loc } = sv, mixed = v === 'mixed';
  const P = new Pen(rects, hi, 23), rng = new Rng(9);
  /** Stretches of edge [s0, s1, side, depth] that hold stalls. */
  const taken: [number, number, number, number][] = [];
  const closed: [number, number, number][] = [];
  const isTaken = (s: number, side: number, pad = 0) => taken.some(([a, b, d]) => d === side && s > a - pad && s < b + pad);
  const y = (p: V) => Math.max(p[1], m.ground(p[0], p[2])) + 0.06;
  const seat = (f: Xf) => { f.o = [f.o[0], y(f.o), f.o[2]]; return f; };
  /** Frame along the chord from s0 to s1 at e, +z toward the road. */
  const along = (s0: number, s1: number, side: number, e: number): [Xf, number] => {
    const a = R.out(s0, side, e), b = R.out(s1, side, e), c = R.p((s0 + s1) / 2, 0), mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2;
    let nx = -(b[2] - a[2]), nz = b[0] - a[0];
    if (nx * (c[0] - mx) + nz * (c[2] - mz) < 0) { nx = -nx; nz = -nz; }
    return [seat(Xf.facing([mx, a[1], mz], nx, nz)), Math.hypot(b[0] - a[0], b[2] - a[2])];
  };
  let built = 0, cooks = 0;
  const build = (f: Xf, o: Slot) => {
    built++;
    if (mixed && built % 3 === 2) { o.food = true; o.i = cooks++; }
    if (mixed && !o.bay && built % 2 === 0) o.tent = true;
    P.object(f, 100 + o.i * 7 + (o.food ? 3 : 0), () => stall(P, o));
  };
  let idx = 0;
  const ORDER = [0, 1, 6, 4, 3, 5, 7, 9, 2, 8];
  const next = () => { const i = idx++; return ORDER[i % 10]! + 10 * Math.floor(i / 10); };

  // ---- five-foot ways
  const posts = [10, 38, 66].map((t) => AXIS.p(0, 0, -t));
  const lamps = [729, 757].map((s) => R.out(s, -1, 1.0));
  const inRow: { f: Xf; x0: number; x1: number; z0: number }[] = [];
  for (const row of sv.rows) {
    const near = -row.side;
    const at = (f: Xf, x: number) => { const p = f.p(x, 0, 0); return loc(p[0], p[2]); };
    const blocks = [...posts, ...(row.side < 0 ? lamps : [])].map((p) => local(row.f, p[0], p[2])[0]);
    row.bays.forEach((b, bi) => {
      const gap = Math.min(at(row.f, b.x0 + 1).e, at(row.f, b.x1 - 1).e);
      const front = Math.max(-0.2, gap - 0.08);
      const blocked = blocks.some((x) => x > b.x0 - 0.3 && x < b.x1 + 0.3);
      if (b.free) {
        let a = b.x0 + b.free[0], c = b.x0 + b.free[1];
        for (const x of blocks) if (x > a - 0.5 && x < c + 0.5) { if (x - a > c - x) c = x - 0.55; else a = x + 0.55; }
        const w = Math.min(3.3, c - a), d = Math.min(2.1, front + b.deep);
        if (w < 1.5 || d < 0.5) return;
        // Sit toward the end drivers see first.
        const slack = (c - a - w) * 0.3, cx = near < 0 ? a + w / 2 + slack : c - w / 2 - slack;
        const f = row.f.at(cx, 0, front);
        const o: Slot = { w, d, top: b.ceil, reach: clamp(gap - front + 1.1, 0.3, 1.2), near, i: next(), bay: true, step: front > 0.1 ? 0.12 : 0 };
        if (d < 0.9) P.object(f, 300 + o.i, () => trestle(P, o)); else build(f, o);
        inRow.push({ f: row.f, x0: cx - w / 2 - 0.35, x1: cx + w / 2 + 0.35, z0: front - d - 0.3 });
        const sa = at(f, -w / 2).s, sb = at(f, w / 2).s;
        closed.push([Math.min(sa, sb), Math.max(sa, sb), row.side]);
        // A vendor beside a shallow stall.
        if (d < 1.3 && c - a - w > 0.7) { const p = row.f.p(near < 0 ? c - 0.3 : a + 0.3, 0, -0.3); P.people.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: row.f.heading(near * 0.6), pose: 'work' }); }
      } else if (!blocked && b.no !== 18) {
        const f = row.f.at((b.x0 + b.x1) / 2, 0, 0.12);
        P.object(f, 500 + bi, () => bayAwning(P, b.x1 - b.x0 - 1.5, row.side > 0 ? 3.15 : 3.25, clamp(gap + 1.0, 1.2, 2.0), bi + (row.side > 0 ? 0 : 3)));
      }
    });
  }

  // ---- corner cues
  for (const s of CUES) {
    const p = R.out(s, -1, 1.3), c = R.p(s - 25, 0);
    const f = seat(Xf.facing(p, c[0] - p[0], c[2] - p[2]));
    P.object(f, s, () => cue(P, 2.2, 2.2));
    // Each board stands in a gap of spectators, so no stall hides or touches it.
    taken.push([s - 2.6, s + 1.8, -1, 0]);
  }

  // ---- open ground: pairs of stalls with spectators between
  const open: [number, number, number][] = [[692, 704, 1], [776, 854, 1], [773, 777, -1], [790, 854, -1]];
  const W = 3.1, E = 0.2;
  let gaps = 0;
  for (const [s0, s1, side] of open) {
    let s = s0 + (side > 0 ? 0 : 1), run = 0, group = 3;
    while (s < s1 - 2) {
      // Metres of route per metre of edge.
      const a = R.out(s, side, E), b = R.out(s + 2, side, E), k = clamp(2 / Math.max(0.5, Math.hypot(b[0] - a[0], b[2] - a[2])), 0.7, 1.5);
      let len = W * k;
      // Between two corner boards the stalls share the free ground evenly.
      const bend = side < 0;
      const stop = bend ? Math.min(s1, ...taken.filter(([a, , d, dep]) => d === side && !dep && a > s).map(([a]) => a - 0.55)) : s1;
      if (bend && stop - s > 2.2 * k) len = Math.min(3.5 * k, (stop - s) / Math.max(1, Math.round((stop - s) / len)) - 0.3 * k);
      const e1 = s + len;
      if (e1 > s1) break;
      if (run >= group && !bend) {
        const gl = 5 * k;
        if (s + gl < s1 && !isTaken(s + gl / 2, side, gl / 2 - 0.3) && least(s, s + gl, side) > 1.2) {
          const [f, L] = along(s + 0.5, s + gl - 0.5, side, 0.5);
          gaps++;
          const low = s < 828;
          if (gaps % 3 === 1) P.object(f, 700 + Math.round(s), () => lanternFrame(P, L, gaps, low ? 3.3 : 3.9, 1.1));
          else if (gaps % 3 === 2 && !low) P.object(f.at(-side * (L / 2 - 0.3), 0, -0.1), 700 + Math.round(s), () => lanternPost(P, gaps, 1.5, 4.5, true));
        }
        s += gl; run = 0; group = rng.p(0.7) ? 3 : 2;
        continue;
      }
      let hit = false;
      for (let u = s; u <= e1; u += 0.5) if (isTaken(u, side, 0.5)) { hit = true; break; }
      const d = Math.min(2.0, least(s, e1, side) - E - 0.4);
      if (hit || d < 1.1) { s += 0.5; if (run) run = bend ? 0 : group; continue; }
      // Turned a little toward approaching drivers.
      const [f0, L] = along(s, e1, side, E), turn = 0.14;
      const f = f0.at(0, 0, -Math.sin(turn) * L * 0.5, -side * turn);
      // Lower roofs along the shophouses keep their upper floors in view.
      const low = side > 0 && s < 828;
      build(f, { w: L - 0.15, d, top: low ? 3.3 : bend ? 3.5 : 3.7, reach: 1.0, near: -side, i: next() });
      taken.push([s, e1, side, E + d + 0.4]); closed.push([s - 0.2, e1 + 0.2, side]);
      s = e1 + 0.3 * k; run++;
      if (run >= group && !bend && least(s, s + 1.6, side) > 2.2 && !isTaken(s + 0.8, side, 1.2) && rng.p(0.7)) {
        const [g] = along(s + 0.2, s + 1.6, side, 1.2);
        if (rng.p(0.5)) P.object(g.at(0, 0, 0.3, -side * 0.9), 900 + Math.round(s), () => menuStand(P, idx, mixed));
        else P.object(g.at(-0.3, 0, -0.4), 900 + Math.round(s), () => clutter(P, idx));
        taken.push([s, s + 1.6, side, 2.0]);
        s += 1.6;
      }
    }
  }

  // ---- rails wherever no stall closes the edge
  for (const side of [1, -1]) {
    let s = MARKET[0], i = side > 0 ? 0 : 2;
    const end = seam(m.site.route, side);
    while (s < end) {
      const solid = (u: number) => closed.some(([a, b, d]) => d === side && u > a && u < b);
      if (solid(s + 0.25)) { s += 0.5; continue; }
      let e = s + 0.5;
      while (e < end && !solid(e + 0.25)) e += 0.5;
      e = Math.min(e, end);
      const n = Math.max(1, Math.round((e - s) / 2.4));
      const pts: V[] = [], nrm: [number, number][] = [];
      for (let j = 0; j < n; j++) {
        const a = s + ((e - s) * j) / n, b = s + ((e - s) * (j + 1)) / n;
        const [f, L] = along(a, b, side, 0.22);
        f.o = [f.o[0], R.p(a, 0)[1], f.o[2]];
        P.object(f, 2000 + i, () => rail(P, L, i, i % 5 === 3 && L > 2));
        pts.push(f.p(0, 0, 0)); nrm.push([f.z[0], f.z[2]]); i++;
      }
      if (pts.length > 1) P.shades.push({ pts, nrm, hw: 0.7, a: 0.3 });
      P.tally('rail', Math.round(e - s));
      s = e;
    }
  }

  // ---- people
  const inside = (x: number, z: number, l: { s: number; side: number; e: number }, pad = 0.3) =>
    taken.some(([a, b, d, dep]) => d === l.side && dep > 0 && l.s > a - pad && l.s < b + pad && l.e < dep + pad) ||
    inRow.some((q) => { const [u, w] = local(q.f, x, z); return u > q.x0 && u < q.x1 && w > q.z0 && w < 2; });
  const fans: CrowdSpot[] = [];
  let moved = 0;
  for (const q of sv.fans) {
    if (q.s < MARKET[0] - 2 || q.s > MARKET[1] + 2 || !inside(q.f.pos.x, q.f.pos.z, q)) { fans.push(q.f); continue; }
    moved++;
  }
  // Stand the displaced spectators in the gaps and behind the stalls, so the crowd stays as full as before.
  const key = (x: number, z: number) => Math.floor(x / 0.55) * 65536 + Math.floor(z / 0.55);
  const have = new Set(fans.map((f) => key(f.pos.x, f.pos.z)));
  const spots: { f: Xf; side: number; rank: number; h?: number }[] = [];
  for (const side of [1, -1]) for (let s = MARKET[0] + 3; s < MARKET[1]; s += hi ? 0.62 : 0.72) {
    if (s > 705 && s < 776) continue;
    const r = room(s, side);
    for (let row = 0; row < 5; row++) {
      const e = 0.85 + row * 0.65 + rng.r(-0.05, 0.1), u = s + (row % 2) * 0.3;
      if (e > r - 0.35) break;
      if (inside(0, 0, { s: u, side, e }, 0.4)) continue;
      const f = seat(R.face(u, side, e));
      if (!have.has(key(f.o[0], f.o[2]))) spots.push({ f, side, rank: e + rng.r(0, 1.5) });
    }
  }
  // Spectators also fill the free floor of the five-foot ways.
  for (const q of sv.fans) {
    if (q.s < 706 || q.s > 775 || inside(q.f.pos.x, q.f.pos.z, q)) continue;
    for (const [dx, dz] of [[0.45, 0.25], [-0.4, -0.3]] as const) {
      const x = q.f.pos.x + dx, z = q.f.pos.z + dz, l = loc(x, z);
      if (l.e < 0.7 || inside(x, z, l) || have.has(key(x, z))) continue;
      have.add(key(x, z));
      spots.push({ f: new Xf(undefined, undefined, undefined, [x, q.f.pos.y, z]), side: q.side, rank: rng.r(0, 1.2), h: q.f.heading });
    }
  }
  spots.sort((p, q) => p.rank - q.rank);
  for (const { f, side, h } of spots.slice(0, Math.max(0, moved - P.people.length) + 40)) fans.push({ pos: { x: f.o[0], y: f.o[1], z: f.o[2] }, heading: h ?? f.heading(-side * rng.r(0, 0.6) + rng.r(-0.25, 0.25)), pose: 'watch' });
  P.tally('fans', fans.length);
  const street = sv.street.filter((q) => !inside(q.f.pos.x, q.f.pos.z, q)).map((q) => q.f);
  const gone = cleared(m);
  const guests = gone ? m.site.guests.filter((q) => !gone(q.pos.x, q.pos.y + 0.5, q.pos.z)) : m.site.guests;
  return { pen: P, fans: [...fans, ...P.people], street, guests };
}
