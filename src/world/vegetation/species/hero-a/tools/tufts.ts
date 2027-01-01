// Leaf clusters for the city angsana and yellow flame. Near cards hold one short shoot; coarser
// cards hold a forked branchlet or a curtain of hanging strands. Same module frame as sprays.ts.
import { Rng, cross, madd, norm, rotate, type V3 } from '../../../core/build';
import { STRIDE, Source, at, leaf, path, stamp, tone, twig, type Cell, type LeafCtx } from './sprays';

type Sp = 'flame' | 'angsana';
const STEM: V3 = [0.065, 0.07, 0.035];
const Z: V3 = [0, 0, 1];

/** Leaf colour with a little age: most leaves green, some older and duller, a rare one yellowing. */
function aged(r: Rng, base: number, young: number, chance = 0.012): V3 {
  const c = tone(r, base, young), a = r.next();
  if (a < chance) return [c[0] * 1.5, c[1] * 1.15, c[2] * 0.8];
  if (a < 0.18) return [c[0] * 0.88, c[1] * 0.86, c[2] * 0.95];
  if (a < 0.3) return [c[0] * 1.08, c[1] * 1.02, c[2] * 1.08];
  return c;
}

/** Bipinnate yellow flame leaf: rows of pinnae, each with many small oblong leaflets. */
function frond(L: LeafCtx, o: V3, d: V3, up: V3, size: number, base: number, young: number) {
  const r = L.r, fall: V3 = [0, 0, -0.3], rach = path(r, o, d, size, 4, fall, 0.04), old = r.chance(0.03), coarse = L.seg < 2;
  if (!coarse) twig(L.s, rach, 0.003, 0.0015, STEM);
  const pairs = 6, cnt = coarse ? 6 : 7;
  for (let i = 0; i < pairs; i++) {
    const t = 0.18 + (0.8 * i) / (pairs - 1), [p, tg] = at(rach, t);
    for (const sg of [-1, 1]) {
      const pd = norm(madd(rotate(tg, up, sg * (1.2 - t * 0.45 + r.gauss() * 0.06)), up, r.gauss() * 0.12));
      const pin = path(r, p, pd, size * (0.4 + 0.14 * Math.sin(t * 3)), 2, fall, 0.04);
      if (!coarse) twig(L.s, pin, 0.0016, 0.001, STEM);
      for (let j = 0; j < cnt; j++) for (const s2 of [-1, 1]) {
        const u = (j + 0.6) / cnt, [q, t2] = at(pin, u);
        const ld = norm(madd(rotate(t2, up, s2 * r.range(1.0, 1.25)), up, r.gauss() * 0.15 - 0.04));
        leaf(L, q, ld, norm(madd(up, r.dir(), 0.3)), size * (coarse ? 0.13 : 0.105) * r.range(0.85, 1.15), 1.05, aged(r, base, young, old ? 0.3 : 0.005), 0.3, 0.2);
      }
    }
  }
}

/** Pinnate angsana leaf with 7–9 alternate ovate leaflets. */
function pinnate(L: LeafCtx, o: V3, d: V3, up: V3, fall: V3, size: number, base: number, young: number) {
  const r = L.r, rach = path(r, o, d, size, 4, fall, 0.06);
  if (L.seg > 1) twig(L.s, rach, 0.003, 0.0015, STEM);
  const cnt = 7 + r.int(3), old = r.chance(0.04);
  for (let j = 0; j < cnt; j++) {
    const u = 0.18 + (0.82 * j) / (cnt - 1), [q, t2] = at(rach, u), sg = j % 2 ? 1 : -1;
    const ld = j === cnt - 1 ? t2 : norm(madd(rotate(t2, up, sg * r.range(0.8, 1.15)), fall, 0.35));
    leaf(L, q, ld, norm(madd(up, r.dir(), 0.4)), size * (0.28 + 0.1 * u) * r.range(0.85, 1.15), 0.72, aged(r, base, young, old ? 0.35 : 0.01), 0.45, 0.2);
  }
}

/** One short shoot: a fan of leaves, or for `hang` a pendulous strand. */
function shoot(sp: Sp, k: number, aspect: number[], seg: number, hang = false): Source {
  const s = new Source(), r = new Rng(`tuft2:${sp}:${k}:${hang}`), L: LeafCtx = { s, r, aspect, seg };
  if (sp === 'angsana') {
    const fall: V3 = hang ? [0, 0.8, 0] : [0, -0.1, -0.35];
    const dress = (pts: V3[], n: number, from: number, spread: number) => {
      for (let i = 0; i < n; i++) {
        const t = from + ((1 - from) * (i + 0.8)) / n, [p, tg] = at(pts, t), sg = i % 2 ? 1 : -1;
        const a = i === n - 1 ? r.gauss() * 0.2 : sg * spread * r.range(0.7, 1.2) * (1.2 - 0.5 * t);
        const d = norm(madd(rotate(tg, Z, a), Z, r.gauss() * 0.3));
        pinnate(L, p, d, norm([r.gauss() * 0.3, 0, 1]), fall, r.range(0.23, 0.28), 0.95 + 0.1 * t, t > 0.85 ? 0.03 : 0);
      }
    };
    const main = path(r, [0, 0, 0], [0, 1, 0], hang ? 0.62 : 0.34, 6, [r.gauss() * 0.3, 0, 0], 0.1);
    twig(s, main, 0.005, 0.003);
    dress(main, hang ? 12 : 10, 0.12, hang ? 0.95 : 1.3);
    if (k % 2) {
      const [p, tg] = at(main, 0.25), br = path(r, p, rotate(tg, Z, (k > 1 ? -1 : 1) * 0.8), hang ? 0.36 : 0.22, 4, [0, 0.8, 0], 0.1);
      twig(s, br, 0.004, 0.0025); dress(br, 6, 0.2, 0.9);
    }
    return s;
  }
  const main = path(r, [0, 0, 0], [0, 1, 0], 0.16, 3, [r.gauss() * 0.3, 0, 0], 0.1);
  twig(s, main, 0.006, 0.004);
  const n = 4 + (k % 2), fan = [3.4, 2.6, 4.0, 3.0, 3.6][k % 5];
  for (let i = 0; i < n; i++) {
    const [p, tg] = at(main, 0.3 + 0.7 * r.next()), a = ((i + r.range(0.2, 0.8)) / n - 0.5) * fan;
    const up = norm([r.gauss() * 0.25, r.gauss() * 0.25, 1]);
    frond(L, p, norm(madd(rotate(tg, Z, a), up, r.gauss() * 0.25)), up, 0.34 * r.range(0.85, 1.12), r.range(0.92, 1.08), i === 1 && r.chance(0.5) ? 0.04 : 0);
  }
  return s;
}

/** A yellow flame shoot seen from the side: fronds arch out and droop a little at their tips. */
function sideShoot(k: number, aspect: number[], seg: number): Source {
  const s = new Source(), r = new Rng(`side:${k}`), L: LeafCtx = { s, r, aspect, seg };
  const main = path(r, [0, 0, 0], [0, 1, 0], 0.12, 3, [0, 0, 0], 0.1);
  twig(s, main, 0.007, 0.005);
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6 - 0.5) * 3.0 + r.gauss() * 0.1, [p] = at(main, r.range(0.4, 1));
    const d = norm([Math.sin(a), Math.cos(a) * 0.8 + 0.1, r.gauss() * 0.5]);
    frond(L, p, d, norm([0, 0.9, 1 + r.gauss() * 0.3]), 0.33 * r.range(0.85, 1.1), r.range(0.92, 1.08), 0);
  }
  return s;
}

function mark(L: LeafCtx, n0: number) { for (let i = n0; i < L.s.n; i++) L.s.v[i * STRIDE + 14] = -1; }

function floret(L: LeafCtx, p: V3, size: number, bud: boolean) {
  const r = L.r, v = r.range(0.85, 1.1), f = norm(madd([0, 0.3, 1], r.dir(), 0.7)), side = norm(cross(f, [0.3, 1, 0.1])), a0 = r.range(0, 6.28);
  // Deep golden yellow; the lighting washes paler petals out.
  const c: V3 = bud ? [0.2 * v, 0.1 * v, 0.012 * v] : [0.4 * v, (0.25 + r.range(0, 0.04)) * v, 0.002 * v];
  const n0 = L.s.n, petals = L.seg > 1 ? 5 : 3;
  if (bud) leaf(L, p, norm(madd(side, f, 0.3)), f, size * 0.9, 1.5, c, 0.5, 0.3);
  else {
    for (let j = 0; j < petals; j++) leaf(L, p, norm(madd(rotate(side, f, a0 + (j * 6.283) / petals), f, 0.35)), f, size * (L.seg > 1 ? 1 : 1.35), 1.9, c, 0.5, 0.3);
    if (L.seg > 1) leaf(L, madd(p, f, size * 0.25), side, f, size * 0.5, 1.8, [0.3, 0.11, 0.01], 0.4, 0.2);
  }
  mark(L, n0);
}

function panicle(L: LeafCtx, o: V3, d: V3, size: number, petal = 0.018) {
  const r = L.r, ax = path(r, o, d, size, 4, [0, 0.3, 0], 0.05), rust: V3 = [0.1, 0.055, 0.028];
  twig(L.s, ax, size * 0.016, size * 0.008, rust);
  const n = 10;
  for (let i = 0; i < n; i++) {
    const t = 0.25 + (0.7 * i) / n, [p, tg] = at(ax, t);
    const sd = norm(madd(rotate(tg, Z, (i % 2 ? 1 : -1) * r.range(0.7, 1.0)), Z, r.gauss() * 0.4));
    const side = path(r, p, sd, size * 0.4 * (1.2 - t), 2, [0, 0.5, 0], 0.08);
    if (L.seg > 1) twig(L.s, side, size * 0.01, size * 0.006, rust);
    const m = L.seg > 1 ? 5 : 4;
    for (let j = 0; j < m; j++) floret(L, madd(at(side, 0.4 + (0.6 * (j + r.next())) / m)[0], r.dir(), size * 0.07), petal * r.range(0.85, 1.15), (t > 0.8 && r.chance(0.6)) || r.chance(0.08));
  }
  for (let j = 0; j < 5; j++) floret(L, madd(at(ax, r.range(0.8, 1))[0], r.dir(), size * 0.05), petal, r.chance(0.6));
}

/** Copper seed pods that hang among the flowers. */
function pods(L: LeafCtx, o: V3, n: number, size = 0.08) {
  const r = L.r, n0 = L.s.n;
  for (let i = 0; i < n; i++) {
    const v = r.range(0.8, 1.2);
    leaf(L, madd(o, r.dir(), size * 0.3), norm([r.gauss() * 0.8, 0.6, r.gauss() * 0.3]), Z, size, 0.7, [0.2 * v, 0.075 * v, 0.03 * v], 0.2, 0.2);
  }
  mark(L, n0);
}

/** Loose groups of upright panicles. */
function bloom(k: number, aspect: number[]): Source {
  const s = new Source(), r = new Rng(`tuft-bloom2:${k}`), L: LeafCtx = { s, r, aspect, seg: 2 };
  const forms: [number, number][][] = [[[0.05, 0.36], [-0.75, 0.26], [0.7, 0.28]], [[-0.4, 0.34], [0.5, 0.3], [1.1, 0.22]], [[0.2, 0.32], [-0.9, 0.27], [0.95, 0.25], [-0.35, 0.24]]];
  forms[k].forEach(([x, size], i) => panicle(L, [0, 0.01 * i, 0.04 * (i % 2 ? 1 : -1)], norm([x, 1, 0.15 * (i - 1)]), size));
  if (k === 2) pods(L, [0.08, 0.1, 0.06], 5, 0.06);
  return s;
}

/** Epiphytic fern clump that sits on old angsana limbs. */
function fern(aspect: number[]): Source {
  const s = new Source(), r = new Rng('fern'), L: LeafCtx = { s, r, aspect, seg: 2 };
  for (let i = 0; i < 9; i++) {
    const a = ((i + 0.5) / 9 - 0.5) * 2.8 + r.gauss() * 0.1, d = norm([Math.sin(a), Math.cos(a) + 0.3, r.gauss() * 0.3]);
    const rach = path(r, [0, 0, 0], d, r.range(0.4, 0.65), 6, [0, -0.9, 0], 0.05), b = r.range(0.95, 1.2);
    twig(s, rach, 0.004, 0.002, STEM);
    for (let j = 0; j < 12; j++) for (const sg of [-1, 1]) {
      const t = 0.15 + (0.85 * j) / 12, [p, tg] = at(rach, t);
      leaf(L, p, rotate(tg, Z, sg * 1.1), Z, 0.09 * (1.1 - 0.8 * t * t), 0.6, tone(r, b, 0.04), 0.2, 0.1);
    }
  }
  return s;
}

const put = (s: Source, src: Source, o: V3, ang: number, sc: number, gain: number, r: Rng) => {
  const Y = norm([Math.sin(ang), Math.cos(ang), r.gauss() * 0.25]), X = norm(cross(Y, [r.gauss() * 0.4, r.gauss() * 0.4, 1]));
  stamp(s, src, o, X, Y, cross(X, Y), sc, gain);
};

/** Forked branchlet for the coarser levels, with shoots strung along its twigs. */
function branchlet(sp: Sp, k: number, aspect: number[], lod: number, flowers: boolean): Source {
  const s = new Source(), r = new Rng(`branchlet:${sp}:${k}:${lod}:${flowers}`), big = lod === 2;
  const parts = [0, 1, 2, 3].map((i) => shoot(sp, i + k, aspect, 1));
  const U = big ? 2.6 : 1.15, sc0 = big ? 1.9 : 1.2, tips: V3[] = [];
  const grow = (o: V3, ang: number, L: number, depth: number, rad: number) => {
    const pts = path(r, o, [Math.sin(ang), Math.cos(ang), 0], L, 4, [0, 0.2, 0], 0.12);
    if (depth < (big ? 2 : 1)) twig(s, pts, rad, rad * 0.5);
    if (depth > 0) {
      const n = depth === 2 ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const t = 0.25 + (0.75 * i) / (n - 1), side = i === n - 1 ? r.gauss() * 0.2 : ((i + k) % 2 ? 1 : -1) * r.range(0.55, 0.95);
        grow(at(pts, t)[0], ang + side, L * r.range(0.6, 0.8), depth - 1, rad * 0.6);
      }
    }
    const per = depth === 0 ? (sp === 'angsana' ? 6 : 5) : depth === 1 ? (sp === 'angsana' ? 5 : 4) : 0;
    for (let i = 0; i < per; i++) {
      const [p] = at(pts, 0.3 + (0.7 * (i + 1)) / per), a = ang + (i % 2 ? 1 : -1) * r.range(0.2, 1.1), sc = sc0 * r.range(0.85, 1.15);
      const q = madd(p, Z, r.gauss() * 0.12 * U);
      put(s, r.pick(parts), q, a, sc, r.range(0.9, 1.1) * (0.94 + 0.12 * Math.min(1, p[1] / (U * 1.4))), r);
      tips.push(madd(q, [Math.sin(a), Math.cos(a), 0.4], 0.25 * sc));
    }
  };
  grow([0, 0, 0], r.gauss() * 0.1, U * (big ? 0.75 : 0.9), big ? 2 : 1, 0.015 * U);
  if (flowers) {
    const L: LeafCtx = { s, r, aspect, seg: 1 };
    for (const p of tips) if (r.chance(0.9)) panicle(L, madd(p, Z, 0.3 * sc0), norm([p[0] / U + r.gauss() * 0.3, 0.8, 0.2]), 0.32 * sc0 * r.range(0.8, 1.2), 0.026 * sc0);
  }
  return s;
}

/** Curtain of hanging angsana strands of uneven length. */
function curtain(k: number, aspect: number[], lod: number): Source {
  const s = new Source(), r = new Rng(`curtain:${k}:${lod}`), big = lod === 2;
  const parts = [0, 1, 2, 3].map((i) => shoot('angsana', i, aspect, 1, true));
  const W = big ? 3.2 : 1.4, H = big ? 3.6 : 1.7, sc0 = big ? 1.8 : 1.2, n = big ? 11 : 6;
  for (let i = 0; i < n; i++) {
    const u = (i + r.range(0.2, 0.8)) / n - 0.5, x = u * W, L = H * r.range(0.35, 1) * (1 - 1.6 * u * u);
    const pts = path(r, [x, Math.abs(u) * 0.5 * H * 0.5 + r.range(0, 0.15) * H, r.gauss() * 0.2], norm([u * 0.3, 1, 0]), L, 5, [0, 1, 0], 0.08);
    const per = Math.max(2, Math.ceil(L / (0.28 * sc0)));
    for (let j = 0; j < per; j++) put(s, r.pick(parts), madd(at(pts, j / per)[0], [1, 0, 0.5], r.gauss() * 0.1 * sc0), r.gauss() * 0.4 + u * 0.5, sc0 * r.range(0.85, 1.15) * (1 - 0.25 * (j / per)), r.range(0.9, 1.1), r);
  }
  return s;
}

/** A layer of yellow flame foliage seen from the side, flowers standing along its top. */
function layer(k: number, aspect: number[], lod: number, flowers: boolean): Source {
  const s = new Source(), r = new Rng(`layer:${k}:${lod}:${flowers}`), big = lod === 2;
  const parts = [0, 1, 2].map((i) => sideShoot(i, aspect, 1));
  const W = big ? 3.4 : 1.5, sc0 = big ? 1.9 : 1.2, n = big ? 9 : 5, L: LeafCtx = { s, r, aspect, seg: 1 };
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n - 0.5, top: V3 = [u * W * 0.85 + r.gauss() * 0.05 * W, W * (0.42 - 0.5 * u * u) + r.gauss() * 0.06 * W, r.gauss() * 0.1 * W];
    twig(s, path(r, [u * W * 0.5, W * 0.22, 0], norm(top), W * 0.15, 3, [0, 0, 0], 0.1), 0.01 * sc0, 0.006 * sc0);
    for (let j = 0; j < 5; j++) {
      const q = madd(top, [r.gauss() * 0.3, -Math.abs(r.gauss()) * 0.35, r.gauss() * 0.2], sc0 * 0.6);
      put(s, r.pick(parts), q, u * 1.2 + r.gauss() * 0.3, sc0 * r.range(0.85, 1.15), r.range(0.9, 1.1), r);
    }
    if (flowers) for (let j = 0; j < 4; j++) if (r.chance(0.85)) panicle(L, madd(top, [r.gauss() * 0.2, 0.02 + r.range(-0.1, 0.1), 0.4], sc0), norm([u + r.gauss() * 0.3, 1, 0.2]), 0.32 * sc0 * r.range(0.8, 1.25), 0.026 * sc0);
  }
  return s;
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const cell = (sp: Sp, k: number, lod: number, o: { hang?: boolean; bloom?: boolean; side?: boolean } = {}): Cell => ({
  id: `${lod ? `lod${lod}-` : ''}${sp}${o.hang ? '-hang' : o.side ? '-side' : ''}${o.bloom ? '-bloom' : ''}${k}`, set: sp, lod, hang: !!o.hang, bloom: !!o.bloom,
  make: (a) => (lod ? (o.hang ? curtain(k, a, lod) : o.side ? layer(k, a, lod, !!o.bloom) : branchlet(sp, k, a, lod, !!o.bloom))
    : o.bloom ? bloom(k, a) : o.side ? sideShoot(k, a, 2) : shoot(sp, k, a, sp === 'flame' ? 2 : 3, !!o.hang)),
});

export const FINE_TUFTS: Cell[] = [
  ...range(4).map((k) => cell('flame', k, 0)), ...range(2).map((k) => cell('flame', k, 0, { side: true })), ...range(3).map((k) => cell('flame', k, 0, { bloom: true })),
  cell('flame', 0, 1), cell('flame', 1, 1, { bloom: true }), cell('flame', 0, 1, { side: true }), cell('flame', 1, 1, { side: true, bloom: true }),
  cell('flame', 0, 2), cell('flame', 0, 2, { side: true }), cell('flame', 1, 2, { side: true, bloom: true }),
];
export const LEAF_TUFTS: Cell[] = [
  ...range(4).map((k) => cell('angsana', k, 0)), ...range(4).map((k) => cell('angsana', k, 0, { hang: true })),
  { id: 'fern0', set: 'fern', lod: 0, hang: false, bloom: false, make: fern },
  ...range(2).map((k) => cell('angsana', k, 1)), ...range(2).map((k) => cell('angsana', k + 2, 1, { hang: true })),
  cell('angsana', 0, 2), cell('angsana', 1, 2, { hang: true }), cell('angsana', 2, 2, { hang: true }),
];
