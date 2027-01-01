// Festival bazaar booths across Kreta Ayer Square, from the mouth of Sago Street to Banda Street.
import type { Track } from '../../../../sim/track';
import { STRIDE, type Buf } from '../../../lookdev/stretch/dress/geo';
import { Route } from '../../../lookdev/stretch/dress/site';
import { seam } from '../chinatown-d/hand';
import { Pen, Rng, S, TUBE, WARM, Xf, bulb, canopy, cloth, lantern, mix, sheet, steel, tri, wood, type Rect, type V } from '../chinatown-d/pen';
import type { Market } from '../chinatown-d/plan';
import { FOOD, GOODS, band, counter, crates, cue, fascia, hanging, menuStand, rail, rowOf, serve, stall, valance, wares, type Slot } from '../chinatown-d/stalls';
import { Plot, at, dist } from './ground';
import { SQUARE, type Variant } from './plan';

/** Corner board of the stretch inside this span, on the right. */
const CUE = 864;
/** Poles that carry the lantern strings, on both sides. */
const POLES = [858, 868.8, 879.6, 890.4, 901.2];
const SAGO = Xf.facing([-1024.6, 4, 109.2], -0.493, 0.87);
const RED = 0x9c2e26;

/** Booth of the yearly festival bazaar: red and cream striped canopy with a scalloped hem over a cloth-covered table. */
function booth(P: Pen, o: Slot) {
  const g = P.g, r = P.rng, hw = o.w / 2, D = o.d, zb = -D, near = o.near, food = !!o.food;
  const k = o.i % (food ? FOOD.length : GOODS.length), H = 2.5, rise = 0.4, zf = Math.min(o.reach, 0.55), top = food ? 0.86 : 0.78, td = 0.7;
  const light = o.i % 2 ? TUBE : WARM;
  P.lamp(0, H - 0.15, -D * 0.4, 1.5, 3.3, light);
  P.lamp(0, 2.0, 0.9, 0.5, 2.8, light);
  P.lamp(near * (hw + 0.7), 1.9, -D * 0.4, 0.5, 2.4, light);
  const yAt = (z: number) => mix(H, H + rise, (zf - z) / (zf - zb));
  steel(g, 0x8a8c8c);
  for (const sx of [-1, 1]) {
    for (const z of [-0.04, zb + 0.04]) g.box(sx * (hw - 0.03), 0, z, 0.045, yAt(z), 0.045, 12);
    g.bar([sx * (hw - 0.03), H - 0.04, zf], [sx * (hw - 0.03), H + rise - 0.04, zb], 0.04);
  }
  for (const z of [-0.04, zb + 0.04]) g.bar([-hw, yAt(z) - 0.05, z], [hw, yAt(z) - 0.05, z], 0.04);

  // Canopy.
  const x0 = -hw - 0.08, x1 = hw + 0.08;
  g.m(S.stripe, RED);
  canopy(g, 4, 2, (u, v) => [mix(x0, x1, u), mix(H, H + rise, v) - 0.04 * Math.sin(v * Math.PI) * Math.sin(u * Math.PI), mix(zf, zb - 0.05, v)], x1 - x0, D + zf, [0.4, 0.3, 0.24]);
  P.lit(0.12, () => valance(P, x0, x1, zf, H, 0.3, RED, true), light);
  for (const s of [-1, 1]) g.in(g.f.at(s * x1, 0, (zf + zb) / 2, (s * Math.PI) / 2), () => P.lit(0.1, () => valance(P, -(D + zf) / 2, (D + zf) / 2, 0, H, 0.26, RED, true), light));
  cloth(g, 0x8a8078);
  for (const x of [x0, x1]) { const a: V = [x, H, zf], b: V = [x, H, zb], c: V = [x, H + rise, zb]; tri(g, a, b, c, [1, 0, 0]); tri(g, a, b, c, [-1, 0, 0]); }

  // Table.
  const L0 = -hw + 0.1, L1 = hw - 0.1;
  if (food) {
    cloth(g, 0x5a1e1a).bx(L0, 0.05, -td, L1, top - 0.03, -0.08, 8 | 16, 0.6);
    const src = P.img('skirt', o.i % 2 ? 3 : 0), n = Math.round((L1 - L0) / 0.22);
    P.lit(0.16, () => g.img(src, 0, S.atlas, 0xe0d8d0).grid(n, 1, (u, v) => [mix(L0, L1, u), mix(0.05, top - 0.03, v), -0.07 + (Math.round(u * n) % 2) * 0.03 * (1 - v * 0.7)]), light);
    g.flat(0xa8aaaa, 0.4).bx(L0 - 0.02, top - 0.04, -td - 0.02, L1 + 0.02, top, -0.03);
    const m = P.img('menu', k), mw = Math.min(1.5, L1 - L0 - 0.6), mh = mw / P.aspect(m);
    g.flat(0x2a2624).bx(-mw / 2 - 0.03, 0.3, -0.04, mw / 2 + 0.03, 0.36 + mh, -0.02);
    g.board(m, 0.12, 0xd8d0c8).panel(-mw / 2, 0.33, mw / 2, 0.33 + mh, -0.015);
    P.lit(0.32, () => serve(P, k, L0 + 0.05, L1 - 0.05, top, -td / 2 - 0.04, td - 0.1), light);
  } else {
    counter(P, k, L0, L1, top, -0.04, td, [1, 0, 2][o.i % 3]!, o.i, light);
    P.lit(0.32, () => wares(P, k, L0 + 0.04, L1 - 0.04, top, -td / 2 - 0.06, td - 0.08, near, o.i), light);
  }

  // Back cloth and what hangs on it.
  const wh = H + rise - 0.05;
  g.img(P.img('canvas'), 0, S.atlas, 0x8c8278).bx(-hw, 0, zb - 0.02, hw, wh, zb + 0.02, 8 | 4, 0.6);
  const src = food ? P.img('kitchen', FOOD[k]![0]) : P.img('wall', GOODS[k]!.wall);
  P.lit(0.32, () => { g.img(P.crop(src, (o.w - 0.16) / (wh - 0.8), r.next()), 0, S.atlas, 0xece6de); sheet(g, -hw + 0.08, 0.7, hw - 0.08, wh - 0.1, zb + 0.03, 0.9, 0.85); }, light);
  if (food) {
    // Printed banner of dishes across the back.
    const m = P.img('menu', k), mw = o.w - 0.5, mh = mw / P.aspect(m);
    g.board(m, 0.14, 0xd8d0c8).panel(-mw / 2, H - 0.1 - mh, mw / 2, H - 0.1, zb + 0.05);
    P.lit(0.2, () => band(P, P.img('under', 0), -hw + 0.1, hw - 0.1, 0.05, 0.7, zb + 0.04, o.i), light);
  } else {
    wood(g, 0x7a5a3c).bx(-hw + 0.08, 0.68, zb, hw - 0.08, 0.72, zb + 0.3, 32);
    P.lit(0.25, () => rowOf(P, GOODS[k]!.rows, -hw + 0.12, hw - 0.12, 0.72, zb + 0.22, 0.3, near, o.i + 3), light);
    const h = GOODS[k]!.hang;
    if (h !== 'none') P.lit(0.2, () => hanging(P, h, k, near > 0 ? hw - 1.3 : -hw + 0.1, near > 0 ? hw - 0.1 : -hw + 1.3, H - 0.3, -0.1, near), light);
  }

  // The end drivers see.
  g.in(g.f.at(near * hw, 0, -D / 2, (near * Math.PI) / 2), () => {
    const e = D / 2 - 0.1, c = -near * (e - 0.35);
    steel(g, 0x8a8c8c).bar([-e - 0.08, H - 0.32, 0.02], [e + 0.08, H - 0.32, 0.02], 0.025);
    if (food) {
      g.flat(0x2a2624).bx(c - 0.33, 1.12, -0.01, c + 0.33, 2.08, 0.03);
      g.board(P.img('board', k), 0.15, 0xd8d0c8).panel(c - 0.3, 1.15, c + 0.3, 2.05, 0.035);
      steel(g).bx(c - 0.01, 2.05, 0, c + 0.01, H - 0.32, 0.02, 12);
      P.lit(0.25, () => P.card(P.img('carriers', o.i), near * (e - 0.35), H - 0.32, 0.04, 0.36, 0.2), light);
    } else {
      const s = P.img('peg', GOODS[k]!.peg), ph = Math.min(1.1, (e * 2) / P.aspect(s)), pw = ph * P.aspect(s), q = -near * (e - pw / 2);
      g.flat(0x3e3630).bx(q - pw / 2, H - 0.36 - ph, -0.03, q + pw / 2, H - 0.36, 0);
      steel(g); for (const t of [-0.3, 0.3]) g.bx(q + t * pw - 0.01, H - 0.37, -0.02, q + t * pw + 0.01, H - 0.31, 0, 12);
      P.lit(0.3, () => P.pic(s, q - pw / 2 + 0.03, H - 0.33 - ph, q + pw / 2 - 0.03, H - 0.39, 0.005, 0, 0xece6de), light);
    }
    const a = -near * (D / 2 - 0.08), b = -near * (D / 2 - td);
    P.lit(0.15, () => band(P, P.img('skirt', 0), Math.min(a, b), Math.max(a, b), 0.06, top - 0.05, -0.09, o.i), light);
  });

  // Sign above the hem, tube light and lanterns.
  const sign = P.img(food ? 'fsign' : 'gsign', k), sw = Math.min(1.7, o.w - 0.8);
  fascia(P, sign, 0, H + 0.04, zf + 0.04, sw, 0x3a2c22, 0.16, true);
  steel(g, 0x8a8c8c); for (const s of [-0.35, 0.35]) g.bar([s * sw, H + 0.3, zf], [s * sw, H + 0.1, zf - 0.6], 0.03);
  g.glow(light, 2.4).bx(-hw * 0.5, H - 0.06, -D * 0.4 - 0.03, hw * 0.5, H - 0.02, -D * 0.4 + 0.03, 4);
  lantern(P, near * (hw - 0.05), H - 0.28, zf - 0.06, 0.17, 0xc82a16, false, 1.3, 0.04);
  if (D - td > 0.68) P.person(r.r(-0.4, 0.4), -td - Math.min(0.45, (D - td) / 2), near * r.r(0.1, 0.6));
  P.shade(0, -D / 2, o.w, D, 0.5);
  P.tally('booths');
}

/** Food cells that read as a meal. */
const DISHES = [12, 1, 4, 11, 7, 13];

/** Square table with stools on the street outside the eating houses. */
function supper(P: Pen, i: number, most = 3) {
  const g = P.g, r = P.rng, top = 0.74;
  P.lamp(0, 2.6, 0.4, 1.2, 3.4);
  steel(g).box(0, 0, 0, 0.07, top, 0.07, 12); g.box(0, 0, 0, 0.45, 0.03, 0.45);
  g.flat(0x8a8478, 0.5).bx(-0.36, top - 0.04, -0.36, 0.36, top, 0.36);
  const seats: [number, number, number][] = [[-0.66, 0, Math.PI / 2], [0.66, 0, -Math.PI / 2], [0, -0.66, 0]];
  seats.forEach(([x, z, yaw], j) => {
    g.flat([0x7a3028, 0x34507a, 0x5a4a3a][i % 3]!, 0.5).lathe(x, 0, z, [[0.17, 0], [0.13, 0.4], [0.16, 0.42], [0.16, 0.45], [0, 0.45]], 8, { ao: (t) => 0.55 + 0.45 * t });
    if (j >= most || (j === 2 && r.p(0.4))) return;
    const p = g.f.p(x * 0.94, 0, z * 0.94);
    P.people.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: g.f.heading(yaw + r.r(-0.2, 0.2)), pose: 'eat', seatHeight: 0.45, style: r.pick(['tourist', 'mixed', 'hawker']) });
    const px = x * 0.3, pz = z * 0.3;
    P.lit(0.3, () => {
      g.flat(0xd8d4cc, 0.5).lathe(px, top, pz, [[0.07, 0], [0.12, 0.04]], 10);
      g.in(g.f.tilt(px, top + 0.042, pz, -Math.PI / 2), () => g.img(P.img('food', DISHES[(i + j) % DISHES.length]!)).disc(0, 0, 0, 0.1, 10));
      g.flat([0x8a5a30, 0xc8b060, 0x6a3a20][(i + j) % 3]!, 0.4).cyl(px + (z ? 0.2 : 0.02), top, pz + (z ? 0 : 0.19), 0.03, 0.13, 6, 0.04);
    });
  });
  P.shade(0, -0.2, 1.6, 1.2, 0.4);
  P.tally('tables');
}

/** String of bulbs between two world points. */
function lights(P: Pen, a: V, b: V) {
  const g = P.g, L = dist(a, b), n = Math.max(2, Math.round(L / 0.6));
  const p = (t: number): V => [mix(a[0], b[0], t), mix(a[1], b[1], t) - 0.35 * 4 * t * (1 - t), mix(a[2], b[2], t)];
  g.flat(0x151515); for (let j = 0; j < 5; j++) g.barW(p(j / 5), p((j + 1) / 5), 0.018);
  for (let j = 1; j < n; j++) { const q = p(j / n); bulb(g, q[0], q[1] - 0.06, q[2], 0xffc070, 3.5, 0.045); }
}

/** Quarter-metre cells holding standing geometry between knee and head height. */
function occupancy(bufs: { layer: string; b: Buf }[], floor: number, box: number[]) {
  const cells = new Set<number>(), key = (x: number, z: number) => (Math.floor(x * 4) + 32768) * 65536 + Math.floor(z * 4) + 32768;
  const lo = floor + 0.3, hi = floor + 2.9;
  for (const { layer, b } of bufs) {
    if (layer === 'overhead') continue;
    const a = b.a, I = b.idx;
    for (let t = 0; t < b.ni; t += 3) {
      const p = I[t]! * STRIDE, q = I[t + 1]! * STRIDE, r = I[t + 2]! * STRIDE;
      const px = a[p]!, py = a[p + 1]!, pz = a[p + 2]!;
      if (px < box[0]! || px > box[2]! || pz < box[1]! || pz > box[3]!) continue;
      const qy = a[q + 1]!, ry = a[r + 1]!;
      if (Math.max(py, qy, ry) < lo || Math.min(py, qy, ry) > hi) continue;
      const ux = a[q]! - px, uy = qy - py, uz = a[q + 2]! - pz, vx = a[r]! - px, vy = ry - py, vz = a[r + 2]! - pz;
      const n = Math.min(60, Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) / 0.2)));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const s = i / n, u = j / n, y = py + uy * s + vy * u;
        if (y >= lo && y <= hi) cells.add(key(px + ux * s + vx * u, pz + uz * s + vz * u));
      }
    }
  }
  return (x: number, z: number) => cells.has(key(x, z));
}

export function surveySquare(t: Track, m: Market, bufs: Market['bufs']) {
  const R = new Route(t, SQUARE[0], SQUARE[1]), floor = R.p(880, 0)[1];
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let s = SQUARE[0] - 10; s <= SQUARE[1] + 10; s += 10) { const p = R.p(s, 0); box[0] = Math.min(box[0]!, p[0] - 30); box[1] = Math.min(box[1]!, p[2] - 30); box[2] = Math.max(box[2]!, p[0] + 30); box[3] = Math.max(box[3]!, p[2] + 30); }
  const occ = occupancy(bufs, floor, box);
  const posts: [number, number, number][] = m.site.plants.filter((p) => (p.height ?? 5) > 3).map((p) => [p.position[0], p.position[2], 1.1]);
  // Trunks of the city's trees on the square.
  posts.push([-1019.0, 149.3, 1.1], [-1024.8, 121.7, 1.1], [-1043.1, 122.2, 1.1]);
  for (const s of POLES) for (const side of [1, -1]) { const p = R.out(s, side, 2.5); posts.push([p[0], p[2], 0.25]); }
  const solid = (x: number, z: number) => m.solid(x, z) || occ(x, z) || posts.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < r * r);
  const cache = new Map<number, number>();
  const room = (s: number, side: number) => {
    const k = Math.round(s * 2) * 2 + (side > 0 ? 1 : 0); let d = cache.get(k);
    if (d !== undefined) return d;
    d = 10;
    for (let e = 0; e < 10; e += 0.2) { const p = R.out(Math.round(s * 2) / 2, side, e); if (solid(p[0], p[2])) { d = e; break; } }
    cache.set(k, d); return d;
  };
  const least = (a: number, b: number, side: number) => { let d = 10; for (let s = a; s <= b + 0.01; s += 0.5) if (!POLES.some((q) => Math.abs(q - s) < 0.6)) d = Math.min(d, room(s, side)); return d; };
  return { R, room, least, solid, y: (p: V) => Math.max(p[1], m.ground(p[0], p[2])) + 0.06 };
}

/** [s0, s1, side, setback, trades]: a trade below 10 sells goods, from 10 up food. */
type Run = [number, number, number, number, number[]];
const RUNS: Record<Variant, Run[]> = {
  row: [
    [854.6, 857.7, 1, 0.25, [11]],
    [858.4, 861.4, 1, 0.25, [3]],
    [869.4, 876.2, 1, 0.25, [13, 6]],
    [882.6, 890, 1, 0.25, [12, 9, 14]],
    [893.6, 900.8, 1, 0.25, [10, 1]],
    [870.2, 879.2, -1, 0.25, [9, 12, 3]],
    [880.2, 883.6, -1, 0.25, [14]],
    [894.2, 900.6, -1, 0.25, [11, 6]],
  ],
  court: [
    [854.6, 857.7, 1, 0.25, [11]],
    [858.4, 861.4, 1, 0.25, [3]],
    [870, 876.4, 1, 2.0, [13, 6]],
    [882.4, 890, 1, 2.2, [12, 9, 14]],
    [893.6, 903, 1, 2.2, [10, 1, 11]],
    [870.4, 879.2, -1, 1.6, [9, 12, 3]],
    [880.2, 884.6, -1, 2.2, [14]],
    [894.4, 899.6, -1, 1.2, [11, 6]],
  ],
};

export function laySquare(sv: ReturnType<typeof surveySquare>, m: Market, rects: Record<string, Rect[]>, v: Variant, hi: boolean): Plot {
  const { R, room, least, solid, y } = sv, court = v === 'court';
  const P = new Pen(rects, hi, 31), plot = new Plot(P), rng = new Rng(5);
  const seat = (f: Xf) => at(f, y(f.o));
  const along = (s0: number, s1: number, side: number, e: number): [Xf, number] => {
    const a = R.out(s0, side, e), b = R.out(s1, side, e), c = R.p((s0 + s1) / 2, 0), mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2;
    let nx = -(b[2] - a[2]), nz = b[0] - a[0];
    if (nx * (c[0] - mx) + nz * (c[2] - mz) < 0) { nx = -nx; nz = -nz; }
    return [seat(Xf.facing([mx, a[1], mz], nx, nz)), dist(a, b)];
  };
  const closed: [number, number, number][] = [];

  {
    const p = R.out(CUE, -1, 1.3), c = R.p(CUE - 25, 0);
    P.object(seat(Xf.facing(p, c[0] - p[0], c[2] - p[2])), CUE, () => cue(P, 2.2, 2.2));
  }

  let n = 0;
  for (const [s0, s1, side, e, trades] of RUNS[v]) {
    const step = (s1 - s0) / trades.length;
    trades.forEach((tr, j) => {
      const a = s0 + j * step + 0.1, b = a + step - 0.2, food = tr >= 10;
      const d = Math.min(2.0, least(a, b, side) - e - 0.35);
      if (d < 1.4) { P.tally('skipped'); return; }
      const [f0, L] = along(a, b, side, e), turn = e > 1 ? 0.3 : 0.16;
      const f = f0.at(0, 0, -Math.sin(turn) * L * 0.5, -side * turn);
      const o: Slot = { w: L - 0.1, d, top: 3.5, reach: 0.9, near: -side, i: food ? tr - 10 : tr, food, tent: court && n % 2 === 0 };
      n++;
      // Some booths keep the awning of the Smith Street stalls; behind the spectators most do.
      const kept = court ? n % 3 !== 0 : n % 3 === 0;
      const before = P.people.length;
      plot.put(f, 400 + n * 7, o.w, d + 0.1, 0.4, () => (kept ? stall(P, o) : booth(P, o)));
      if (e < 1) closed.push([a - 0.2, b + 0.2, side]);
      // Spectators hide the keepers of stalls that sell goods.
      else if (!food) P.people.length = before;
    });
    // A board beside the first booth of a run.
    if (least(s0 - 1.4, s0 - 0.2, side) > e + 2) {
      const [g] = along(s0 - 1.3, s0 - 0.3, side, e + 1.0);
      plot.put(g.at(0, 0, 0, -side * 0.9), 600 + s0, 0.9, 0.3, 0.3, () => menuStand(P, n, true));
    }
  }

  // Supper tables in the mouth of Sago Street, under strings of bulbs.
  const tables: [number, number][] = court ? [[1.5, 4.2], [3.6, 6.4], [6.2, 4.4], [9.5, 5.6], [12.5, 5.2]] : [[2.2, 5.6], [5.0, 6.6], [9.8, 5.4]];
  tables.forEach(([x, z], i) => plot.put(seat(SAGO.at(x, 0, z, 0.3 * i)), 800 + i, 1.8, 1.0, 0.6, () => supper(P, i, z > 6 ? 1 : 3)));
  P.object(new Xf(), 1, () => { lights(P, SAGO.p(1, 3.5, 0.3), SAGO.p(5, 3.8, 10)); lights(P, SAGO.p(10, 3.5, 0.3), SAGO.p(5, 3.8, 10)); lights(P, SAGO.p(11, 3.5, 0.3), SAGO.p(15, 3.8, 10)); });
  if (court) {
    // More tables on the open ground south of the visitor centre.
    [[885, 7.0], [897, 7.0], [900.5, 7.6]].forEach(([s, e], i) => plot.put(seat(R.face(s!, 1, e!)), 820 + i, 1.8, 1.0, 0.6, () => supper(P, i + 1, 1)));
    const [g] = along(891.6, 892.8, 1, 3.4);
    plot.put(g, 830, 1.2, 0.3, 0.3, () => { P.lamp(0, 2.2, 0.8, 0.6, 3); crates(P, -0.3, 0, 3, 1); crates(P, 0.3, 0, 2, 2); });
  }

  for (const side of [1, -1]) {
    let s = seam(m.site.route, side), i = side > 0 ? 1 : 3;
    const end = seam(m.site.route, side, SQUARE[1]);
    const shut = (u: number) => closed.some(([a, b, d]) => d === side && u > a && u < b);
    while (s < end) {
      if (shut(s + 0.25)) { s += 0.5; continue; }
      let e = s + 0.5;
      while (e < end && !shut(e + 0.25)) e += 0.5;
      e = Math.min(e, end);
      const k = Math.max(1, Math.round((e - s) / 2.4));
      for (let j = 0; j < k; j++) {
        const a = s + ((e - s) * j) / k, b = s + ((e - s) * (j + 1)) / k, [f, L] = along(a, b, side, 0.22);
        at(f, R.p(a, 0)[1]);
        P.object(f, 3000 + i, () => rail(P, L, i, i % 6 === 3 && L > 2)); i++;
      }
      s = e;
    }
  }

  // Free places for spectators, clear of those already standing.
  const key = (x: number, z: number) => Math.floor(x / 0.6) * 65536 + Math.floor(z / 0.6);
  const have = new Set(m.site.fans.map((f) => key(f.pos.x, f.pos.z)));
  for (const side of [1, -1]) for (let s = SQUARE[0] - 4; s < SQUARE[1] + 12; s += 0.7) {
    if (side < 0 && Math.abs(s - CUE) < 2) continue;
    const r = room(s, side);
    for (let row = 0; row < 6; row++) {
      const e = 0.9 + row * 0.65 + rng.r(-0.05, 0.1), u = s + (row % 2) * 0.35;
      if (e > r - 0.4) break;
      const f = seat(R.face(u, side, e)), [x, h, z] = f.o;
      if (have.has(key(x, z)) || plot.taken(x, z, 0.5) || solid(x, z)) continue;
      plot.slots.push({ x, y: h, z, h: f.heading(-side * rng.r(0, 0.6) + rng.r(-0.25, 0.25)), spare: row > 3 });
    }
  }
  return plot;
}
