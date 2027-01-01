// Source sprays for the third foliage atlas: bucida, trumpet tree, weeping fig and casuarina.
// Same module frame as sprays.ts. Hanging sprays grow along +Y, which points down on the tree.
import { Rng, cross, madd, mix, norm, rotate, type V3 } from '../../../core/build';
import { STRIDE, Source, at, leaf, path, stamp, tone, twig, type Cell, type LeafCtx } from './sprays';

const Z: V3 = [0, 0, 1];
const ctx = (seed: string, aspect: number[], seg: number): LeafCtx => ({ s: new Source(), r: new Rng(seed), aspect, seg });
const fan = (r: Rng, d: V3, a: number, lift = 0.25): V3 => norm(madd(rotate(d, Z, a), Z, r.gauss() * lift));

/** Twig system: a main axis with alternating side shoots. Calls `dress` on every shoot. */
function shoots(L: LeafCtx, len: number, n: number, spread: number, reach: [number, number], pull: V3, rad: number, dress: (pts: V3[], main: boolean) => void) {
  const { s, r } = L, main = path(r, [0, 0, 0], [0, 1, 0], len, 6, [r.gauss() * 0.3, 0, 0], 0.1);
  twig(s, main, rad, rad * 0.45);
  dress(main, true);
  for (let i = 0; i < n; i++) {
    const t = 0.12 + (0.62 * (i + r.range(0, 0.7))) / n, [p, tg] = at(main, t), sg = i % 2 ? 1 : -1;
    const br = path(r, p, fan(r, tg, sg * spread * r.range(0.75, 1.2)), r.range(reach[0], reach[1]) * (1.15 - 0.5 * t), 4, pull, 0.1);
    twig(s, br, rad * 0.7, rad * 0.4);
    dress(br, false);
  }
}

// ------------------------------------------------------------------ bucida
/** Narrow obovate leaves crowded in rosettes on short spurs. */
function bucida(k: number, aspect: number[], seg: number): Source {
  const L = ctx(`bucida:${k}`, aspect, seg), { s, r } = L;
  const rosette = (o: V3, d: V3, base: number, young: number) => {
    const up = norm([r.gauss() * 0.3, r.gauss() * 0.3, 1]), a0 = r.range(0, 6.28), n = 11;
    for (let i = 0; i < n; i++) {
      const ld = norm(madd(madd(rotate(d, up, a0 + (i / n) * 6.28 + r.gauss() * 0.2), d, 0.5), up, r.range(-0.1, 0.35)));
      leaf(L, o, ld, norm(madd(up, r.dir(), 0.3)), r.range(0.045, 0.065), 0.65, tone(r, base, young), 0.3, 0.2);
    }
  };
  shoots(L, 0.62, 6, 1.0, [0.24, 0.38], [0, 0.5, 0], 0.007, (pts, main) => {
    const n = main ? 13 : 8, base = r.range(0.92, 1.08);
    for (let i = 0; i < n; i++) {
      const t = 0.25 + (0.75 * (i + 1)) / n, [p, tg] = at(pts, t), d = i === n - 1 ? tg : fan(r, tg, (i % 2 ? 1 : -1) * 1.1, 0.5);
      const q = madd(p, d, i === n - 1 ? 0 : r.range(0.03, 0.08));
      if (seg > 1 && i < n - 1) twig(s, [p, q], 0.003, 0.002);
      rosette(q, d, base, t > 0.85 ? 0.08 : 0);
    }
  });
  return s;
}

// ------------------------------------------------------------------ trumpet tree
/** Palmately compound leaf: five elliptic leaflets on one long petiole. */
function palmate(L: LeafCtx, o: V3, d: V3, size: number, base: number) {
  const { s, r } = L, up = norm([r.gauss() * 0.35, r.gauss() * 0.35, 1]);
  const pet = path(r, o, d, size * 0.6, 2, [0, 0, -0.2], 0.05), [p, tg] = at(pet, 1);
  if (L.seg > 1) twig(s, pet, 0.004, 0.003, [0.07, 0.07, 0.04]);
  for (let i = -2; i <= 2; i++) {
    const k = [1, 0.85, 0.62][Math.abs(i)];
    leaf(L, p, norm(madd(rotate(tg, up, i * 0.85 + r.gauss() * 0.1), up, r.gauss() * 0.12)), norm(madd(up, r.dir(), 0.25)), size * k * r.range(0.9, 1.1), 0.95, tone(r, base, 0), 0.5, 0.18);
  }
}

function petal(L: LeafCtx, o: V3, d: V3, up: V3, len: number, w: number, c: V3) {
  const n0 = L.s.n;
  leaf(L, o, d, up, len, w, c, 0.5, 0.25);
  for (let i = n0; i < L.s.n; i++) L.s.v[i * STRIDE + 14] = -1;
}

/** Terminal cluster of pink trumpet flowers. */
function truss(L: LeafCtx, o: V3, d: V3, n: number) {
  const { s, r } = L, shade = r.range(0.85, 1.12), pale = r.next();
  for (let i = 0; i < n; i++) {
    const f = norm(madd(madd(d, r.dir(), 0.9), Z, 0.7)), p = madd(o, f, r.range(0.05, 0.13));
    if (L.seg > 1) twig(s, [o, p], 0.003, 0.002);
    const v = shade * r.range(0.88, 1.1), w = pale * 0.5 + r.next() * 0.5;
    const c: V3 = [0.44 * v, (0.13 + 0.1 * w) * v, (0.18 + 0.08 * w) * v];
    const a0 = r.range(0, 6.28), side = norm(cross(f, [0.3, 1, 0.1]));
    for (let j = 0; j < 5; j++) petal(L, p, norm(madd(rotate(side, f, a0 + j * 1.2566), f, 0.45)), f, r.range(0.05, 0.065), 1.6, c);
    petal(L, madd(p, f, 0.012), side, f, 0.025, 1.6, [0.36, 0.27, 0.12]);
  }
}

function trumpet(k: number, aspect: number[], seg: number, bloom: number): Source {
  const L = ctx(`trumpet:${k}`, aspect, seg), { r } = L;
  shoots(L, 0.75, 3, 0.9, [0.35, 0.5], [0, 0.4, 0], 0.011, (pts, main) => {
    const n = bloom > 0.8 ? 1 : bloom ? 3 : main ? 8 : 6;
    for (let i = 0; i < n; i++) {
      const t = 0.3 + (0.65 * (i + r.next())) / n, [p, tg] = at(pts, t);
      palmate(L, p, fan(r, tg, (i % 2 ? 1 : -1) * r.range(0.5, 1.3), 0.4), r.range(0.15, 0.2), r.range(0.92, 1.08));
    }
    const [e, ed] = at(pts, 1);
    if (!bloom) { palmate(L, e, ed, 0.18, 1.05); return; }
    truss(L, e, ed, 9);
    for (let i = 0; i < (bloom > 0.8 ? 3 : 2); i++) {
      const [p, tg] = at(pts, r.range(0.45, 0.85));
      truss(L, p, fan(r, tg, (i % 2 ? 1 : -1) * 0.9, 0.4), 6);
    }
  });
  return L.s;
}

// ------------------------------------------------------------------ banyan
/** Weeping fig: slender shoots with alternate ovate leaves. */
function ficus(k: number, aspect: number[], seg: number, hang: boolean): Source {
  const L = ctx(`ficus:${k}`, aspect, seg), { s, r } = L;
  const dress = (pts: V3[], n: number, base: number) => {
    for (let i = 0; i < n; i++) {
      const t = 0.1 + (0.9 * (i + 0.5)) / n, [p, tg] = at(pts, t);
      const d = norm(madd(rotate(tg, Z, (i % 2 ? 1 : -1) * r.range(0.6, 1.2)), [0, hang ? 0.5 : 0, -0.2], 0.6));
      leaf(L, p, d, norm(madd(Z, r.dir(), 0.45)), r.range(0.09, 0.12) * (1.1 - 0.3 * t), 1.0, tone(r, base, t > 0.85 ? 0.1 : 0), 0.4, 0.2);
    }
  };
  shoots(L, hang ? 1.3 : 1.0, 6, hang ? 1.0 : 1.05, hang ? [0.6, 0.9] : [0.45, 0.65], [0, hang ? 1.0 : 0.4, 0], 0.009, (pts, main) => {
    const base = r.range(0.9, 1.1);
    dress(pts, main ? 26 : 15, base);
    for (let i = 0; i < (main ? 8 : 5); i++) {
      const [p, tg] = at(pts, r.range(0.2, 0.85));
      const q = path(r, p, fan(r, tg, (i % 2 ? 1 : -1) * r.range(0.5, 1.0), 0.5), r.range(0.25, 0.4), 3, [0, hang ? 1.2 : 0.3, 0], 0.1);
      if (seg > 1) twig(s, q, 0.004, 0.002);
      dress(q, 10, base * r.range(0.92, 1.08));
    }
  });
  return s;
}

// ------------------------------------------------------------------ casuarina
/** One drooping needle-like branchlet, drawn as a thin ribbon. */
function needle(L: LeafCtx, o: V3, d: V3, len: number, w: number, c: V3) {
  const { s, r } = L, n = L.seg > 1 ? 4 : 2, b0 = s.n, tr = r.range(0.6, 0.9), tilt = r.gauss() * 0.5;
  let p = o;
  for (let i = 0; i <= n; i++) {
    const side = norm(cross(d, Z)), ww = w * (1 - (0.6 * i) / n), g = 0.85 + (0.3 * i) / n;
    const N = norm(madd(Z, side, tilt));
    s.vert(madd(p, side, -ww), N, side, -2, 0, [c[0] * g, c[1] * g, c[2] * g], tr);
    s.vert(madd(p, side, ww), N, side, -2, 0, [c[0] * g, c[1] * g, c[2] * g], tr);
    if (i) { const a = b0 + (i - 1) * 2; s.quad(a, a + 1, a + 3, a + 2); }
    p = madd(p, d, len / n);
    d = norm(madd(d, [0, 1, 0], 0.9 / n));
  }
  s.leaves.push(p[0], p[1], p[2], len * w * 1.6);
}

function casuarina(k: number, aspect: number[], seg: number): Source {
  const L = ctx(`casuarina:${k}`, aspect, seg), { s, r } = L;
  const plume = (pts: V3[], n: number, base: number) => {
    for (let i = 0; i < n; i++) {
      const t = 0.15 + (0.85 * (i + r.next())) / n, [p, tg] = at(pts, t);
      needle(L, p, fan(r, tg, r.gauss() * 0.55, 0.35), r.range(0.3, 0.6), seg > 1 ? 0.0042 : 0.0075, tone(r, base, t > 0.8 ? 0.05 : 0));
    }
  };
  // Open, stringy tufts with sky between them.
  shoots(L, 1.1, 6, 1.15, [0.45, 0.8], [0, 0.8, 0], 0.007, (pts, main) => {
    const base = r.range(0.88, 1.12);
    plume(pts, main ? 40 : 34, base);
    for (let i = 0; i < 3; i++) {
      const [p, tg] = at(pts, r.range(0.35, 0.9)), q = path(r, p, fan(r, tg, (i % 2 ? 1 : -1) * 0.8, 0.4), r.range(0.2, 0.4), 3, [0, 1, 0], 0.1);
      if (seg > 1) twig(s, q, 0.004, 0.002);
      plume(q, 16, base * r.range(0.92, 1.08));
    }
  });
  return s;
}

// ------------------------------------------------------------------ clusters
interface Clump { len: number; reach: number; n: number; spread: number; scale: number; bare?: boolean }
function cluster(seed: string, parts: Source[], C: Clump): Source {
  const s = new Source(), r = new Rng(seed), main = path(r, [0, 0, 0], [0, 1, 0], C.len * 0.7, 6, [0, 0, 0], 0.1);
  if (!C.bare) twig(s, main, C.len * 0.01, C.len * 0.004);
  for (let i = 0; i < C.n; i++) {
    // Fill an oval evenly, so the middle of the clump is as full as its flanks.
    const a = i * 2.4 + r.gauss() * 0.3, q = Math.sqrt((i + 0.5) / C.n), x = Math.cos(a) * q, y = Math.sin(a) * q;
    const ang = x * C.spread + r.gauss() * 0.35;
    const o: V3 = [x * C.reach - Math.sin(ang) * C.len * 0.15, C.len * (0.4 + 0.45 * y), r.gauss() * C.len * 0.12];
    const [p] = at(main, Math.max(0.1, Math.min(1, (o[1] / C.len - 0.15) / 0.7)));
    if (!C.bare && i % 3 === 0 && Math.abs(o[0]) > C.len * 0.15) twig(s, [p, mix(p, o, 0.5), o], C.len * 0.004, C.len * 0.003);
    const Y = norm([Math.sin(ang), Math.cos(ang), r.gauss() * 0.35]), X = norm(cross(Y, [r.gauss() * 0.4, 0, 1]));
    stamp(s, parts[i % parts.length], o, X, Y, cross(X, Y), C.scale * r.range(0.9, 1.15), r.range(0.88, 1.12));
  }
  return s;
}

const mid = (u: number, spread = 1.3): Clump => ({ len: 1.6 * u, reach: 0.75 * u, n: 13, spread, scale: 1.1 });
const big = (u: number, spread = 1.3): Clump => ({ len: 2.8 * u, reach: 1.4 * u, n: 32, spread, scale: 1.35 });

type Make = (k: number, a: number[], seg: number) => Source;
const near = (id: string, set: string, f: Make, k: number, o: Partial<Cell> = {}): Cell => ({ id, set, lod: 0, hang: false, ...o, make: (a) => f(k, a, 2) });
const far = (id: string, set: string, lod: number, f: Make[], C: Clump, o: Partial<Cell> = {}): Cell => ({ id: `lod-${id}`, set, lod, hang: false, ...o, make: (a) => cluster(id, f.map((g, i) => g(10 + i, a, 1)), C) });

const figUp: Make = (k, a, s) => ficus(k, a, s, false), figHang: Make = (k, a, s) => ficus(k, a, s, true);
const green: Make = (k, a, s) => trumpet(k, a, s, 0), half: Make = (k, a, s) => trumpet(k, a, s, 0.5), full: Make = (k, a, s) => trumpet(k, a, s, 1);

export const GROVE: Cell[] = [
  near('bucida0', 'bucida', bucida, 0), near('bucida1', 'bucida', bucida, 1),
  far('bucida2', 'bucida', 1, [bucida, bucida], { ...mid(0.7), reach: 0.7, len: 0.9 }), far('bucida3', 'bucida', 2, [bucida, bucida], { ...big(0.6), reach: 1.1, len: 1.4 }),
  near('trumpet0', 'trumpet', green, 0), near('trumpet1', 'trumpet', half, 1, { bloom: true }), near('trumpet2', 'trumpet', full, 2, { bloom: true }),
  far('trumpet3', 'trumpet', 1, [green, green], mid(1.1)), far('trumpet4', 'trumpet', 1, [full, full, full, half], { ...mid(1.1), n: 16 }, { bloom: true }),
  { ...far('ficus0', 'ficus', 0, [figUp, figUp], { len: 1.1, reach: 0.55, n: 6, spread: 1.6, scale: 0.9 }), id: 'ficus0' }, near('ficus1', 'ficus', figHang, 1, { hang: true }),
  far('ficus2', 'ficus', 1, [figUp, figUp], mid(1.4)), far('ficus3', 'ficus', 2, [figUp, figUp], big(1.5)),
  near('casuarina0', 'casuarina', casuarina, 0, { hang: true }),
  far('casuarina1', 'casuarina', 1, [casuarina, casuarina], { ...mid(1.3, 0.7), n: 8, bare: true }, { hang: true }), far('casuarina2', 'casuarina', 2, [casuarina, casuarina], { ...big(1.2, 0.8), n: 18, bare: true }, { hang: true }),
];
