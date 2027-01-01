// Compact event structures for narrow street corridors: stands, lounges and decks that follow the road.
import { COOL, M, S, WARM, Xf, cell, cloth, face, lface, mix, norm, paint, rail, steel, worklight, type G, type Rect, type V, type Yard } from './pen';
import { scaffold } from './props';
import type { Seating } from './seats';
import { undercroft } from './works';

const FAN = ['cheer', 'watch', 'clap', 'photo', 'lean', 'cheer', 'watch'];
const GUEST = ['watch', 'drink', 'talk', 'cheer', 'photo', 'watch'];
const SEATS = [[0x2a4a8a, 0xc8a030], [0x2a4a8a, 0x2f7a4a], [0x8a2c28, 0xb8b8b4], [0x2a4a8a, 0xb8b8b4]];
const ACCENT = [0x8a2a24, 0x24467a, 0x2a5a44, 0x9a7424];

/** A strip beside the road. `at(u, d, h)`: u metres along the strip, d metres back from its front, h above the road. */
export interface Strip {
  L: number;
  at(u: number, d: number, h: number): V;
  /** Height of the ground under (u, d), relative to the road. */
  foot(u: number, d: number): number;
  /** +1 when local +x of a frame facing the road runs with u. */
  dir: number;
}

/** Frame on the strip facing the road, its origin at (u, d, h). */
export function frameOn(st: Strip, u: number, d: number, h: number): Xf {
  const o = st.at(u, d, h), a = st.at(u - 1, d, h), b = st.at(u + 1, d, h);
  const x = norm([b[0] - a[0], 0, b[2] - a[2]]);
  // Local +z points toward the road.
  const q = st.at(u, d - 1, h), n: V = [q[0] - o[0], 0, q[2] - o[2]], k = n[0] * x[0] + n[2] * x[2];
  return Xf.facing(o, n[0] - x[0] * k, n[2] - x[2] * k);
}

/** Banner readable from both sides. */
function flag(g: G, r: Rect, x0: number, x1: number, y0: number, y1: number, em: number) {
  g.img(r, em, S.atlas, 0xc8c8c8);
  const w = (u: number, v: number) => 0.06 * Math.sin(u * 3.1) * Math.sin(v * 3.1);
  g.grid(2, 3, (u, v) => [mix(x0, x1, u), mix(y0, y1, v), w(u, v) + 0.01]);
  g.grid(2, 3, (u, v) => [mix(x1, x0, u), mix(y0, y1, v), w(1 - u, v) - 0.01]);
}

/** Sweeps along a strip in world space. */
export class Sweep {
  constructor(readonly g: G, readonly st: Strip) {}
  /** Surface between two profile points [d, h], facing `nd` (toward the road is negative) and `nh`. */
  band(u0: number, u1: number, a: [number, number], b: [number, number], nd: number, nh: number, ao0 = 1, ao1 = 1, step = 3) {
    const { g, st } = this, n = Math.max(1, Math.ceil((u1 - u0) / step - 0.01));
    for (let i = 0; i < n; i++) {
      const p = mix(u0, u1, i / n), q = mix(u0, u1, (i + 1) / n), m = (p + q) / 2, o = st.at(m, 0, 0), r = st.at(m, 1, 0);
      const N: V = [(r[0] - o[0]) * nd, nh, (r[2] - o[2]) * nd];
      face(g, st.at(p, a[0], a[1]), st.at(q, a[0], a[1]), st.at(q, b[0], b[1]), st.at(p, b[0], b[1]), N, ao0, ao1, [p, a[0] + a[1], q, a[0] + a[1], q, b[0] + b[1], p, b[0] + b[1]]);
    }
  }
  /** Printed panel facing the road (or away with `back`), readable either way. */
  print(u0: number, u1: number, d: number, h0: number, h1: number, r: Rect, em: number, tone = 0xc0c0c0, back = false, surf: number = S.atlas) {
    const { g, st } = this, m = (u0 + u1) / 2, o = st.at(m, 0, 0), w = st.at(m, 1, 0), k = back ? 1 : -1;
    const flip = (st.dir < 0) !== back, n = Math.max(1, Math.ceil((u1 - u0) / 2.5));
    g.img(r, em, surf, tone);
    for (let i = 0; i < n; i++) {
      const p = mix(u0, u1, i / n), q = mix(u0, u1, (i + 1) / n), s = mix(r[0], r[2], flip ? 1 - i / n : i / n), t = mix(r[0], r[2], flip ? 1 - (i + 1) / n : (i + 1) / n);
      face(g, st.at(p, d, h0), st.at(q, d, h0), st.at(q, d, h1), st.at(p, d, h1), [(w[0] - o[0]) * k, 0, (w[2] - o[2]) * k], 0.85, 1, [s, r[1], t, r[1], t, r[3], s, r[3]]);
    }
  }
  prints(name: string, k: number, u0: number, u1: number, d: number, h0: number, h1: number, aspect: number, em: number, vary = 0, back = false) {
    const n = Math.max(1, Math.round((u1 - u0) / ((h1 - h0) * aspect)));
    for (let i = 0; i < n; i++) this.print(mix(u0, u1, i / n) + 0.03, mix(u0, u1, (i + 1) / n) - 0.03, d, h0, h1, cell(name, k + (vary ? i % vary : 0)), em, 0xc0c0c0, back);
  }
  /** End face across the strip at u, facing along `s`. */
  end(u: number, d0: number, d1: number, h0: number, h1: number, h2: number, s: number, ao = 0.8) {
    const st = this.st, a = st.at(u, 0, 0), b = st.at(u + s, 0, 0);
    face(this.g, st.at(u, d0, h0), st.at(u, d1, h0), st.at(u, d1, h2), st.at(u, d0, h1), [b[0] - a[0], 0, b[2] - a[2]], ao * 0.7, ao);
  }
  /** Printed panel across the strip at u, facing along `s`. */
  endPrint(u: number, d0: number, d1: number, h0: number, h1: number, s: number, r: Rect, em: number) {
    const st = this.st, a = st.at(u, 0, 0), b = st.at(u + s, 0, 0), flip = s * st.dir < 0;
    const [p, q] = flip ? [r[2], r[0]] : [r[0], r[2]];
    this.g.img(r, em, S.atlas, 0xc0c0c0);
    face(this.g, st.at(u, d0, h0), st.at(u, d1, h0), st.at(u, d1, h1), st.at(u, d0, h1), [b[0] - a[0], 0, b[2] - a[2]], 0.85, 1, [p, r[1], q, r[1], q, r[3], p, r[3]]);
  }
  /** Bar along the strip. */
  along(u0: number, u1: number, d: number, h: number, w: number, hh = w, step = 4) {
    const n = Math.max(1, Math.ceil((u1 - u0) / step - 0.01));
    for (let i = 0; i < n; i++) this.g.barW(this.st.at(mix(u0, u1, i / n), d, h), this.st.at(mix(u0, u1, (i + 1) / n), d, h), w, hh);
  }
  post(u: number, d: number, h0: number, h1: number, w: number) { this.g.barW(this.st.at(u, d, h0), this.st.at(u, d, h1), w); }
  brace(u0: number, d0: number, h0: number, u1: number, d1: number, h1: number, w: number, hh = w) { this.g.barW(this.st.at(u0, d0, h0), this.st.at(u1, d1, h1), w, hh); }
  rail(u0: number, u1: number, d: number, h: number, H = 1.05, gap = 2.5) {
    steel(this.g, 0xa8acb0);
    this.along(u0, u1, d, h + H, 0.05); this.along(u0, u1, d, h + H * 0.5, 0.035);
    const n = Math.max(1, Math.round((u1 - u0) / gap));
    for (let i = 0; i <= n; i++) this.post(mix(u0, u1, i / n), d, h, h + H, 0.045);
  }
}

function person(Y: Yard, st: Strip, u: number, d: number, h: number, pose: string, yaw: number, style = 'spectator', seat?: number) {
  const f = Y.g.f; Y.g.f = frameOn(st, u, d, h); Y.person(0, 0, 0, pose, yaw, style, seat); Y.g.f = f;
}

/** Seats along a run of one row. */
function seatRun(Y: Yard, st: Strip, B: Seating, a: number, e: number, d: number, h: number) {
  const R = Y.rng, had = Y.fans.length;
  for (let u = a + 0.3; u < e - 0.2; u += R.r(0.7, 1.5)) person(Y, st, u, d, h, R.pick(['sit', 'sitCheer', 'sit', 'sitCheer']), R.r(-0.3, 0.3), 'spectator', 0.45);
  B.fans.push(...Y.fans.splice(had));
  // Short runs, so the seats follow the curve of the road.
  const runs = Math.max(1, Math.round((e - a) / 3)), at = (u: number) => { const p = st.at(u, d, h); return { x: p[0], y: p[1], z: p[2] }; };
  for (let q = 0; q < runs; q++) {
    const u0 = mix(a, e, q / runs), u1 = mix(a, e, (q + 1) / runs);
    B.rows.push({ points: [at(u0), at(u1)], heading: frameOn(st, (u0 + u1) / 2, d, h).heading(), count: Math.max(1, Math.round((u1 - u0) / 0.66)), pose: 'sit', seatHeight: 0.45 });
  }
}
function seating(Y: Yard, n: number, covered: boolean): Seating[] {
  const list: Seating[] = Array.from({ length: n }, () => ({ s0: 0, s1: 0, side: 1, covered, rows: [], fans: [] }));
  Y.seating.push(...list);
  return list;
}

/** Braced scaffold under a raised strip, with a printed skirt on its upper part. */
function base(Y: Yard, W: Sweep, D: number, top: number, k: number, skirt: 'board' | 'open' | 'clad') {
  const { g, st } = W, L = st.L, n = Math.max(1, Math.round(L / 2.6)), w = L / n;
  const low = (u: number, d: number) => Math.min(top - 0.4, st.foot(u, d) - 0.3);
  let deep = 0; for (let i = 0; i <= 4; i++) deep = Math.max(deep, top - low((L * i) / 4, 0));
  const back = Math.min(D - 0.2, 1.8);
  // Dark backing.
  g.flat(0x18191c, 0.9);
  for (let i = 0; i < n; i++) {
    const a = i * w, b = a + w, o = st.at(a, 0, 0), r = st.at(a, 1, 0);
    face(g, st.at(a, back, low(a, back)), st.at(b, back, low(b, back)), st.at(b, back, top), st.at(a, back, top), [o[0] - r[0], 0, o[2] - r[2]], 0.5, 0.7);
    face(g, st.at(a, D, low(a, D)), st.at(b, D, low(b, D)), st.at(b, D, top), st.at(a, D, top), [r[0] - o[0], 0, r[2] - o[2]], 0.5, 0.7);
  }
  const lifts = Math.max(1, Math.min(4, Math.round(deep / 2)));
  steel(g, 0x8e9296);
  for (let i = 0; i <= n; i++) {
    const u = i * w, f0 = low(u, 0.1), f1 = low(u, D - 0.1);
    W.post(u, 0.1, f0, top, 0.07); W.post(u, D - 0.1, f1, top, 0.07);
    if (i === n) break;
    for (let l = 0; l < lifts; l++) {
      const a = top - ((l + 1) * deep) / lifts + 0.3, b = top - (l * deep) / lifts - 0.3;
      if (b < f0) break;
      W.brace(u, 0.1, Math.max(a, f0 + 0.2), u + w, 0.1, Math.max(a, f0 + 0.2), 0.05);
      if ((i + l) % 2 === 0) W.brace(u, 0.06, Math.max(a, f0 + 0.2), u + w, 0.06, b, 0.045);
    }
  }
  // Edge beam and underside.
  paint(g, 0x44484e); W.band(0, L, [0, top - 0.3], [0, top], -1, 0, 0.8, 1);
  g.flat(0x2a2c30); W.band(0, L, [0, top - 0.3], [back, top - 0.3], 0, -1, 0.6, 0.6, 6);
  const sh = Math.min(skirt === 'open' ? 0.9 : 1.4, deep - 0.5);
  if (sh > 0.6) {
    if (skirt === 'clad') W.prints('skirt', k % 2, 0, L, -0.02, top - 0.1 - Math.min(deep - 0.4, 2.4), top - 0.1, 2, 0.18);
    else W.prints('board', k, 0, L, -0.02, top - 0.08 - sh, top - 0.08, 4, 0.4, 1);
  }
  // Ends.
  for (const [u, s] of [[0, -1], [L, 1]] as const) {
    const f0 = low(u, D / 2);
    g.flat(0x34363a, 0.9); W.end(u - s * 0.3, 0, D, f0, top, top, s);
    if (top - f0 > 1.2) {
      const hh = Math.min(1.5, top - f0 - 0.4), cnt = Math.max(1, Math.round(D / (hh * 2.2)));
      for (let j = 0; j < cnt; j++) W.endPrint(u + s * 0.06, (D * j) / cnt + 0.04, (D * (j + 1)) / cnt - 0.04, top - 0.1 - hh, top - 0.1, s, cell('skirt', k % 2), 0.3);
    }
    steel(g, 0x8e9296);
    const m = Math.max(1, Math.round(D / 2.2));
    for (let j = 0; j < m; j++) for (let l = 0; l < lifts; l++) {
      const a = top - ((l + 1) * (top - f0)) / lifts + 0.3, b = top - (l * (top - f0)) / lifts - 0.2, d0 = (D * j) / m, d1 = (D * (j + 1)) / m;
      W.brace(u, d0, a, u, d1, a, 0.05); W.brace(u, d0, a, u, d1, b, 0.045);
      if (l === 0 && j) W.post(u, d0, f0, top, 0.07);
    }
  }
}

export interface StandOpts { rows: number; lift: number; k: number; roof?: boolean; back?: number; flags?: boolean }
export const TREAD = 0.85, RISE = 0.5;
export const standDepth = (rows: number) => rows * TREAD + 0.9;
export const standHeight = (rows: number, lift: number, roof = false) => lift + (rows - 1) * RISE + (roof ? 3.6 : 1.9);

/** Temporary scaffold grandstand that follows the road. */
export function stand(Y: Yard, st: Strip, o: StandOpts) {
  const g = Y.g, W = new Sweep(g, st), L = st.L, { rows, lift, k } = o, D = standDepth(rows);
  g.f = new Xf();
  const top = lift + (rows - 1) * RISE, pal = SEATS[k % SEATS.length]!;
  base(Y, W, D, lift, k, 'board');
  const blocks = Math.max(1, Math.round(L / 7)), bw = L / blocks;
  const seats = seating(Y, blocks, !!o.roof);
  for (let r = 0; r < rows; r++) {
    const h = lift + r * RISE, d0 = r ? 0.4 + r * TREAD : 0, d1 = r === rows - 1 ? D : 0.4 + (r + 1) * TREAD;
    g.flat(0x74787c, 0.6); W.band(0, L, [d0, h], [d1, h], 0, 1, 0.95, 0.8, 4);
    if (r < rows - 1) { g.flat(0x3a3c40); W.band(0, L, [d1, h], [d1, h + RISE], -1, 0, 0.6, 1, 4); }
    for (let b = 0; b < blocks; b++) {
      const a = b * bw + 0.55, e = (b + 1) * bw - 0.55, ds = 0.4 + r * TREAD;
      g.m(S.gloss, pal[(b + (r >> 2)) % 2]!, 0.1);
      W.band(a, e, [ds + 0.38, h + 0.45], [ds + 0.72, h + 0.45], 0, 1, 1, 1, 4);
      // Seat backs in pairs, with gaps between.
      const m = Math.max(1, Math.round((e - a) / (Y.hi ? 0.6 : 1.2)));
      for (let q = 0; q < m; q++) W.band(mix(a, e, q / m) + 0.05, mix(a, e, (q + 1) / m) - 0.05, [ds + 0.72, h + 0.42], [ds + 0.78, h + 0.85], -1, 0.1, 0.7, 1, 4);
      seatRun(Y, st, seats[b]!, a, e, ds + 0.55, h);
    }
  }
  // Aisle rails.
  steel(g, 0xb0b4b8);
  for (let b = 1; b < blocks; b++) { W.brace(b * bw, 0.6, lift + 0.95, b * bw, D - 0.5, top + 0.95, 0.04); W.post(b * bw, 0.6, lift, lift + 0.95, 0.04); W.post(b * bw, D - 0.5, top, top + 0.95, 0.04); }
  W.rail(0, L, 0.05, lift, 1.0);
  // Side walls.
  for (const [u, s] of [[0, -1], [L, 1]] as const) {
    // Open scaffold under the rake, backed by a dark screen set in from the end.
    g.flat(0x3a3c40, 0.9); W.end(u - s * 0.6, 0, D, lift - 0.3, lift, top, s);
    const uu = u + s * 0.02;
    paint(g, ACCENT[k % 4]!, 0.45); W.brace(uu, 0, lift, uu, D, top, 0.08, 0.5);
    steel(g, 0x9a9ea2);
    const m = Math.max(2, Math.round(D / 1.8));
    for (let j = 0; j < m; j++) {
      const d0 = (D * j) / m, d1 = (D * (j + 1)) / m, h1 = mix(lift, top, (j + 1) / m);
      W.post(uu, d1, lift - 0.3, h1 + 1.0, 0.06); W.brace(uu, d0, lift - 0.2, uu, d1, h1, 0.045);
      if (mix(lift, top, j / m) > lift + 1.5) W.brace(uu, d0, lift + 1.4, uu, d1, lift + 1.4, 0.045);
    }
    steel(g, 0xa8acb0); W.brace(uu, 0.05, lift + 1.0, uu, D, top + 1.0, 0.05);
  }
  // Back hoarding.
  const bh = o.back ?? 1.7;
  g.flat(0x24262a); W.band(0, L, [D, top - 0.2], [D, top + bh], -1, 0, 0.8, 1, 4); W.band(0, L, [D + 0.05, top - 0.2], [D + 0.05, top + bh], 1, 0, 0.8, 1, 6);
  W.prints('board', k + 2, 0, L, D - 0.03, top + 0.1, top + bh - 0.05, 4, 0.45, 2);
  const posts = Math.max(1, Math.round(L / 7));
  if (o.roof) {
    const yb = top + 2.6, yf = top + 3.5, df = 0.6;
    g.m(M.panel, 0x9a9c9e); W.band(-0.3, L + 0.3, [df, yf], [D + 0.4, yb], 0, 1, 1, 1, 4);
    Y.inside(COOL, 0.5, () => {
      g.m(M.corrugated, 0x8a8e92); W.band(-0.3, L + 0.3, [df, yf - 0.12], [D + 0.4, yb - 0.12], 0, -1, 1, 0.8, 4);
      steel(g, 0x6a6e74);
      for (let i = 0; i <= posts * 2; i++) W.brace((L * i) / (posts * 2), D, yb - 0.25, (L * i) / (posts * 2), df, yf - 0.25, 0.12);
      for (const t of [0.3, 0.65]) W.along(0, L, mix(df, D, t), mix(yf, yb, t) - 0.2, 0.08);
    }, 0.3);
    paint(g, 0x5a5e64, 0.45);
    for (let i = 0; i <= posts; i++) { const u = (L * i) / posts; W.post(u, D + 0.15, top - 1, yb + 1.6, 0.22); W.brace(u, D + 0.15, yb + 1.5, u, df + 0.5, yf, 0.05); }
    paint(g, ACCENT[k % 4]!, 0.4); W.band(-0.3, L + 0.3, [df - 0.05, yf - 0.45], [df - 0.05, yf + 0.25], -1, 0, 1, 1, 4);
    W.prints('team', k, 0, L, df - 0.08, yf - 0.4, yf + 0.2, 9, 0.8);
    g.flat(0x24262a); W.band(0, L, [D, top + bh], [D, yb], -1, 0, 0.7, 0.8, 6); W.band(0, L, [D + 0.05, top + bh], [D + 0.05, yb], 1, 0, 0.7, 0.8, 6);
    g.glow(COOL, 3.5); for (let i = 0; i < posts; i++) { const u = ((i + 0.5) * L) / posts; W.band(u - 0.8, u + 0.8, [df + 0.3, yf - 0.35], [df + 0.6, yf - 0.4], 0, -1); }
  } else {
    // Banner poles along the back.
    for (let i = 0; i <= posts; i++) {
      const fl = o.flags && (i === 0 || i === posts || (i % 2 === 0 && posts > 3)), u = clampU(L, (L * i) / posts), tall = fl ? 4.2 : 0.4;
      steel(g, 0x7a7e84); W.post(u, D + 0.1, top, top + bh + tall, 0.12);
      if (fl) {
        const f = frameOn(st, u, D + 0.1, top + bh + tall);
        g.in(f.at(0, 0, 0, -st.dir * 0.9), () => {
          steel(g, 0x7a7e84).bar([0, -0.1, 0], [1.3, -0.1, 0], 0.05);
          flag(g, cell('banner', k), 0.1, 1.25, -3.6, -0.1, 0.5);
        });
      }
    }
  }
  for (let u = 4; u < L; u += 9) Y.lamp(st.at(u, -2.5, top + 3), 24, 15);
}
const clampU = (L: number, u: number) => Math.min(L - 0.1, Math.max(0.1, u));

export interface LoungeOpts { d: number; lift: number; k: number; floors?: number; open?: boolean }
export const loungeHeight = (lift: number, floors = 1) => lift + floors * 3.2 + 1.2;

/** Raised hospitality gallery that follows the road: a balcony before glazed rooms under a canopy. */
export function lounge(Y: Yard, st: Strip, o: LoungeOpts) {
  const g = Y.g, R = Y.rng, W = new Sweep(g, st), L = st.L, { d, lift, k } = o, floors = o.floors ?? 1, F = 3.2;
  g.f = new Xf();
  const acc = ACCENT[k % 4]!, n = Math.max(1, Math.round(L / 4)), bw = L / n, bal = Math.min(1.5, d * 0.35);
  base(Y, W, d, lift, k, 'clad');
  for (let f = 0; f < floors; f++) {
    const h = lift + f * F, dz = bal + f * 0.3;
    g.m(S.planks, 0x7a6652); W.band(0, L, [0, h], [dz, h], 0, 1, 1, 0.8, 4);
    paint(g, acc, 0.4); W.band(-0.1, L + 0.1, [-0.12, h - 0.6], [-0.12, h + 0.02], -1, 0, 1, 1, 4);
    g.flat(0x2a2c30); W.band(-0.1, L + 0.1, [-0.12, h - 0.6], [f ? dz + 0.2 : 0.4, h - 0.6], 0, -1, 0.7, 0.7, 6);
    W.prints('board', k + f * 2, 0, L, -0.15, h - 0.56, h - 0.02, 5, 0.6, 3);
    for (let i = 0; i < n; i++) {
      const a = i * bw, b = a + bw;
      if (o.open) {
        // Open bar with a lit back wall.
        W.print(a + 0.1, b - 0.1, d - 0.1, h + 0.1, h + F - 0.4, cell('stall', k + i), 1.6, 0xb8b8b8);
        Y.inside(WARM, 0.9, () => { g.m(S.planks, 0x8a7058); W.band(a, b, [dz, h], [d, h], 0, 1); g.m(M['timber-painted'], acc); W.band(a + 0.4, b - 0.4, [d - 1.3, h], [d - 1.3, h + 1.05], -1, 0, 0.7, 1); g.m(M.timber, 0xa08060); W.band(a + 0.4, b - 0.4, [d - 1.4, h + 1.05], [d - 0.9, h + 1.05], 0, 1); }, 0.2);
      } else {
        const o0 = st.at(a, 0, 0), o1 = st.at(a, 1, 0);
        g.m(S.room, 0xffe6c8, R.r(0.7, 1.15), [6, 5, 6, 3][(k + i + f) % 4]! + R.r(0.5, 0.95));
        face(g, st.at(a + 0.1, dz + 0.2, h + 0.1), st.at(b - 0.1, dz + 0.2, h + 0.1), st.at(b - 0.1, dz + 0.2, h + F - 0.4), st.at(a + 0.1, dz + 0.2, h + F - 0.4), [o0[0] - o1[0], 0, o0[2] - o1[2]], 1, 1, [0, 0, 1, 0, 1, 1, 0, 1]);
        g.flat(0x24262a);
        for (const q of [1, 2]) W.post(a + (bw * q) / 3, dz + 0.15, h, h + F - 0.4, 0.08);
        W.band(a, b, [dz + 0.12, h + 2.2], [dz + 0.12, h + 2.28], -1, 0); W.band(a, b, [dz + 0.12, h], [dz + 0.12, h + 0.3], -1, 0);
      }
      g.flat(0x24262a); W.post(a, dz, h, h + F - 0.4, 0.2);
      if (i === n - 1) W.post(b, dz, h, h + F - 0.4, 0.2);
      Y.lamp(st.at(a + bw / 2, -0.6, h + 2), 6, 8, WARM);
    }
    g.flat(0x24262a); W.band(0, L, [dz - 0.1, h + F - 0.45], [dz - 0.1, h + F], -1, 0, 1, 1, 4);
    W.prints('clad', k, 0, L, d, h, h + F - 0.4, 1.8, 0.15, 2, true);
    for (const [u, s] of [[0, -1], [L, 1]] as const) {
      const a = st.at(u, 0, 0), b = st.at(u + s, 0, 0), N: V = [b[0] - a[0], 0, b[2] - a[2]];
      g.m(S.room, 0xffe6c8, 0.9, 6.7);
      face(g, st.at(u, dz, h + 0.1), st.at(u, d, h + 0.1), st.at(u, d, h + F - 0.4), st.at(u, dz, h + F - 0.4), N, 1, 1, [0, 0, 1, 0, 1, 1, 0, 1]);
      g.flat(0x24262a); W.post(u, (dz + d) / 2, h, h + F - 0.4, 0.12); W.post(u, d, h, h + F - 0.4, 0.16);
      W.end(u + s * 0.02, dz - 0.1, d, h + F - 0.45, h + F + 0.3, h + F + 0.1, s);
      paint(g, acc, 0.4); W.end(u + s * 0.1, -0.12, d, h - 0.6, h + 0.02, h + 0.02, s, 1);
      g.flat(0x24262a); W.end(u + s * 0.02, dz - 0.1, d, h - 0.1, h + 0.12, h + 0.12, s);
      steel(g, 0xb0b4b8); W.brace(u, 0.1, h + 1.05, u, dz, h + 1.05, 0.05);
    }
    W.rail(0, L, 0.1, h, 1.05);
    for (let u = 0.6; u < L - 0.5; u += R.r(0.9, 2.0)) person(Y, st, u, R.r(0.45, dz - 0.25), h, R.pick(GUEST), R.r(-0.6, 0.6));
  }
  const top = lift + floors * F, yf = top + 0.6, df = -0.4;
  g.m(M.panel, 0xa0a2a2); W.band(-0.4, L + 0.4, [df, yf], [d + 0.3, top + 0.15], 0, 1, 1, 1, 4);
  Y.inside(WARM, 0.75, () => { g.m(S.planks, 0xa08a70); W.band(-0.4, L + 0.4, [df, yf - 0.25], [d + 0.3, top - 0.1], 0, -1, 1, 0.8, 4); }, 0.1);
  paint(g, acc, 0.4); W.band(-0.4, L + 0.4, [df - 0.05, yf - 0.35], [df - 0.05, yf + 0.25], -1, 0, 1, 1, 4);
  W.prints('team', k, 0, L, df - 0.08, yf - 0.3, yf + 0.2, 9, 0.9, 2);
  for (const [u, s] of [[-0.4, -1], [L + 0.4, 1]] as const) {
    const a = st.at(u, 0, 0), b = st.at(u + s, 0, 0);
    face(g, st.at(u, df, yf - 0.3), st.at(u, d + 0.3, top - 0.1), st.at(u, d + 0.3, top + 0.15), st.at(u, df, yf), [b[0] - a[0], 0, b[2] - a[2]]);
  }
  steel(g, 0x3a3d42);
  for (let i = 0; i <= n; i++) { W.post(i * bw, 0.2, lift, yf - 0.45, 0.13); W.brace(i * bw, d, top - 0.2, i * bw, df + 0.1, yf - 0.38, 0.1); }
  g.glow(COOL, 3.5); for (let i = 0; i < n; i++) { const u = (i + 0.5) * bw; W.band(u - 0.6, u + 0.6, [df + 0.3, yf - 0.4], [df + 0.5, yf - 0.43], 0, -1); }
  for (let u = 4; u < L; u += 10) Y.lamp(st.at(u, -3, top), 16, 14, WARM);
}

/** The part of a strip behind `d0`. */
export const behind = (st: Strip, d0: number): Strip => ({ L: st.L, dir: st.dir, at: (u, d, h) => st.at(u, d + d0, h), foot: (u, d) => st.foot(u, d + d0) });

/** Raked seating in front of a raised hospitality floor. */
export function grand(Y: Yard, st: Strip, rows: number, d: number, lift: number, k: number) {
  stand(Y, st, { rows, lift, k, back: 0.9 });
  const D = standDepth(rows), up = lift + (rows - 1) * RISE + 1.3;
  lounge(Y, behind(st, D + 0.3), { d: d - D - 0.3, lift: up, k });
}

/** Narrow raised viewing deck for standing spectators, under a light canopy when `roof`, with benches when `seated`, or without a back wall when `open`. */
export function deck(Y: Yard, st: Strip, o: { d: number; lift: number; k: number; roof?: boolean; seated?: boolean; open?: boolean }) {
  const g = Y.g, R = Y.rng, W = new Sweep(g, st), L = st.L, { d, lift, k } = o;
  g.f = new Xf();
  base(Y, W, d, lift, k, 'board');
  g.m(S.planks, 0x7a6652); W.band(0, L, [0, lift], [d, lift], 0, 1, 1, 0.85, 4);
  // A second step at the back.
  const step = d > 2.6;
  if (step) { g.flat(0x74787c); W.band(0, L, [d * 0.55, lift + 0.4], [d, lift + 0.4], 0, 1, 1, 0.9, 4); g.flat(0x3a3c40); W.band(0, L, [d * 0.55, lift], [d * 0.55, lift + 0.4], -1, 0, 0.6, 1, 4); }
  W.rail(0, L, 0.05, lift, 1.05);
  for (const [u, s] of [[0, -1], [L, 1]] as const) { steel(g, 0xa8acb0); W.brace(u, 0, lift + 1.05, u, d, lift + 1.05, 0.05); W.post(u, d, lift, lift + 1.05, 0.05); paint(g, 0x44484e); W.end(u, 0, d, lift - 0.3, lift, lift, s); }
  const hb = o.roof ? 2.7 : 1.6;
  if (!o.open) { g.flat(0x24262a); W.band(0, L, [d, lift], [d, lift + hb], -1, 0, 0.8, 1, 4); W.band(0, L, [d + 0.05, lift], [d + 0.05, lift + hb], 1, 0, 0.8, 1, 6); }
  if (o.open) {
    // Only a rail at the back, so what lies behind stays in view.
    W.rail(0, L, d, lift + (step ? 0.4 : 0), 1.0);
    for (let u = 4; u < L; u += 9) Y.lamp(st.at(u, -2.5, lift + 3.5), 16, 12);
  } else if (o.roof) {
    W.prints('skirt', k % 2, 0, L, d - 0.03, lift + 0.3, lift + hb - 0.1, 2, 0.35);
    const n = Math.max(1, Math.round(L / 5)), bw = L / n;
    for (let i = 0; i < n; i++) {
      const a = i * bw + 0.05, b = a + bw - 0.1;
      const at = (u: number, v: number, off = 0) => st.at(mix(a, b, u), mix(-0.3, d + 0.2, v), lift + mix(3.3, 2.7, v) - 0.2 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) - off);
      cloth(g, 0xc4c2bc, 0.3).grid(3, 2, (u, v) => at(st.dir > 0 ? u : 1 - u, v), bw, d);
      Y.inside(WARM, 1.0, () => { cloth(g, 0xc4c2bc).grid(3, 2, (u, v) => at(st.dir > 0 ? 1 - u : u, v, 0.04), bw, d); }, 0.05);
      g.glow(WARM, 3); W.band(a + bw / 2 - 0.6, a + bw / 2 + 0.6, [d / 2, lift + 2.75], [d / 2 + 0.12, lift + 2.74], 0, -1);
      Y.lamp(st.at(a + bw / 2, 0.5, lift + 2.3), 8, 8, WARM);
    }
    steel(g, 0x3a3d42);
    for (let i = 0; i <= n; i++) { W.post(i * bw, 0.15, lift, lift + 3.25, 0.1); W.post(i * bw, d, lift, lift + 2.75, 0.1); W.brace(i * bw, -0.3, lift + 3.25, i * bw, d + 0.2, lift + 2.65, 0.08); }
    W.prints('team', k, 0, L, -0.32, lift + 2.85, lift + 3.35, 9, 0.8);
    g.flat(0x24262a); W.band(0, L, [-0.28, lift + 2.85], [-0.28, lift + 3.35], 1, 0, 1, 1, 6);
  } else {
    W.prints('board', k + 1, 0, L, d - 0.03, lift + 0.3, lift + hb - 0.05, 4, 0.45, 2);
    for (let u = 4; u < L; u += 9) Y.lamp(st.at(u, -2.5, lift + 3.5), 16, 12);
  }
  if (o.seated) {
    const blocks = Math.max(1, Math.round(L / 7)), bw = L / blocks, seats = seating(Y, blocks, !!o.roof), pal = SEATS[k % SEATS.length]!;
    const rows: [number, number][] = [[0.75, lift]];
    if (step) rows.push([d * 0.55 + 0.6, lift + 0.4]);
    for (let b = 0; b < blocks; b++) for (const [ds, h] of rows) {
      const a = b * bw + 0.55, e = (b + 1) * bw - 0.55;
      g.m(S.gloss, pal[b % 2]!, 0.1);
      W.band(a, e, [ds - 0.17, h + 0.45], [ds + 0.17, h + 0.45], 0, 1, 1, 1, 4);
      W.band(a, e, [ds + 0.17, h + 0.42], [ds + 0.23, h + 0.85], -1, 0.1, 0.7, 1, 4);
      seatRun(Y, st, seats[b]!, a, e, ds, h);
    }
    return;
  }
  for (let u = 0.6; u < L - 0.5; u += R.r(0.7, 1.4)) person(Y, st, u, R.r(0.4, 0.8), lift, R.pick(FAN), R.r(-0.5, 0.5));
  if (step) for (let u = 0.8; u < L - 0.5; u += R.r(0.9, 1.9)) person(Y, st, u, R.r(d * 0.55 + 0.3, d - 0.3), lift + 0.4, R.pick(FAN), R.r(-0.5, 0.5));
}

/** Row of tall banners on ballasted masts along a strip. */
export function banners(Y: Yard, st: Strip, k: number, gap = 8, h = 6.5) {
  const g = Y.g, n = Math.max(1, Math.round(st.L / gap));
  for (let i = 0; i <= n; i++) {
    const u = (st.L * i) / n, f = frameOn(st, u, 0, st.foot(u, 0));
    g.in(f.at(0, 0, 0, -st.dir * 1.0), () => {
      g.m(M.concrete, 0x8a8884).box(0, -0.2, 0, 0.9, 0.8, 0.9, 8, 0.7);
      steel(g, 0x8a8e92).bar([0, 0.6, 0], [0, h, 0], 0.1);
      for (const y of [h - 3.9, h - 0.1]) g.bar([0, y, 0], [1.4, y, 0], 0.05);
      flag(g, cell('banner', k + (i % 2)), 0.1, 1.4, h - 3.9, h - 0.1, 0.45);
      Y.lamp(g.f.p(0.7, h - 4.5, 2), 6, 7);
    });
  }
}

/** Low clad marshal hut raised on scaffold, compact enough for a verge. */
export function hut(Y: Yard, y: number, k: number, drop = 0) {
  const g = Y.g, w = 1.5, d = 1.2;
  g.in(g.f.at(0, -drop, 0), () => scaffold(Y, 3, 2.4, y + drop, 2));
  g.in(g.f.at(0, y, d), () => undercroft(Y, -w, w, Math.min(2.5, y + drop), 0.05, k, false));
  g.img(cell('post', k), 0.3, S.atlas, 0xc8c8c8).panel(-0.5, y - 1.4, 0.5, y - 0.4, d + 0.1);
  paint(g, 0xc4c4be).bx(-w, y, -d, w, y + 1.0, -d + 0.1, 8);
  g.bx(-w, y, -d, -w + 0.1, y + 2.4, d * 0.2, 8); g.bx(w - 0.1, y, -d, w, y + 2.4, d * 0.2, 8);
  g.img(cell('window', k), 1.2, S.atlas, 0xa0a0a0).panel(-w + 0.1, y + 1.0, w - 0.1, y + 2.3, -d + 0.05);
  paint(g, 0xc4c4be).back(-w, y, w, y + 2.4, -d);
  paint(g, 0xc8602a).panel(-w, y + 0.55, w, y + 0.95, d + 0.05);
  steel(g, 0xa8acb0); rail(g, [-w, y, d], [w, y, d], 1.05, 1.5);
  g.m(M.corrugated, 0x8a8e92).quad([-w - 0.2, y + 2.7, d + 0.3], [w + 0.2, y + 2.7, d + 0.3], [w + 0.2, y + 2.4, -d - 0.2], [-w - 0.2, y + 2.4, -d - 0.2]);
  lface(g, [-w - 0.2, y + 2.66, d + 0.3], [w + 0.2, y + 2.66, d + 0.3], [w + 0.2, y + 2.36, -d - 0.2], [-w - 0.2, y + 2.36, -d - 0.2], [0, -1, 0]);
  steel(g, 0x8a8e92); for (const s of [-1, 1]) g.bar([s * w, y, d], [s * w, y + 2.65, d], 0.06);
  g.in(g.f.at(w + 0.5, y + 2.2, d), () => { g.flat(0x1a1a1c).bx(-0.4, -0.4, -0.1, 0.4, 0.4, 0.1); g.glow(0x30d060, 2).panel(-0.3, -0.3, 0.3, 0.3, 0.11); });
  worklight(Y, 0, y + 2.55, 0.3, 0, 0.4, 0);
  Y.person(0.3, y, 0.5, 'watch', 0.2);
  Y.lamp(g.f.p(0, y + 2.2, 2.5), 8, 8);
}
