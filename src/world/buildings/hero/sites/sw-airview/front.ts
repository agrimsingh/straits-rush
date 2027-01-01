// The two street fronts: segmental arcade, three floors of shuttered windows and the bracketed top balcony.
import type { HeroFrame, HeroSurface } from '../../api';
import { F, Q, T3, shift } from './kit';
import type { Hole, Kit } from './kit';
import { ARC, FIXTURE, FLOOR, INNER, KERB, LAMP, PIPE, REVEAL, ROSES, SOFFIT, STONES, TRIM, WALL, WALLS, WARM, shopGlass, wall } from './look';
import { BALC, CEIL, CORN, DECK, EAVE, FLR, HW, OVER, PARA, RISE, SET5, SLAB, SPRING, STONE, TERR, THICK, W2, W3, W4, W5, WALK } from './plan';
import { shop } from './shops';
import type { Shop } from './shops';
import { dims, farWindow, rnd, window3 } from './windows';
import type { Kind, Win } from './windows';

export interface Front {
  f: HeroFrame; shops: Shop[]; seed: number;
  /** Which end meets the corner recess. */
  corner: 'left' | 'right';
  rich: boolean;
  /** Openness of the shutters, 0..1. */
  airy: number;
  lit: Record<string, number>;
  pipes: number[];
  /** Fall-back of the right end wall per metre inward. */
  skew?: number;
}
export const PIER = 0.4;
export const reverse = (f: HeroFrame, s0: number, s1: number, d: number): HeroFrame => F(Q(f, s1, d), Q(f, s0, d));

/** Coursed stone base of a pier. */
export function stoneBase(k: Kit, f: HeroFrame, a: number, e: number, seed: number, openL = true, openR = true) {
  const o = 0.04, L = openL ? a - o : a, R = openR ? e + o : e, n = 4, ch = (STONE - FLR) / n;
  if (!k.near) { k.use(STONES[0]); k.box(f, L, -0.5, -THICK - o, R, STONE, o, 13); return; }
  k.use(KERB); k.box(f, L + 0.01, -0.5, -THICK - o + 0.01, R - 0.01, FLR + 0.12, o - 0.01, 15);
  for (let i = 0; i < n; i++) {
    const y0 = FLR + 0.12 + (i * (STONE - FLR - 0.12)) / n, y1 = y0 + (ch * (STONE - FLR - 0.12)) / ch;
    k.use(STONES[(i + seed) % 3]);
    const cut = L + (R - L) * (i % 2 ? 0.38 : 0.62);
    for (const [p, q] of [[L, cut - 0.01], [cut + 0.01, R]]) k.bevel(f, p, y0 + 0.01, -THICK - o, q, y1 - 0.01, o, 0.02, i === n - 1 ? 29 : 13);
    k.box(f, L, y0 + 0.006, -THICK - o, R, y1 - 0.006, 0, i === n - 1 ? 18 : 2);
  }
  k.use({ mat: 'concrete', tint: '#6f6a62' }); k.box(f, L + 0.012, FLR, -THICK - o + 0.012, R - 0.012, STONE - 0.01, o - 0.012, 15);
}

/** One opening through the arcade wall, between s0 and s1. rise 0 gives a square head. */
export function opening(k: Kit, f: HeroFrame, s0: number, s1: number, a: number, e: number, spring: number, rise: number, surf: HeroSurface = ARC) {
  const c = (a + e) / 2, hw = (e - a) / 2, seg = k.near ? 12 : 5, top = CORN + 0.1;
  const pts: [number, number][] = rise ? k.segPts(c, spring, hw, rise, seg) : [[e, spring], [a, spring]];
  k.use(surf);
  k.rect(f, s0, STONE - 0.05, a, top); k.rect(f, e, STONE - 0.05, s1, top); k.segWall(f, pts, top, 0);
  k.use(k.near ? REVEAL : surf);
  k.jamb(f, a, STONE - 0.05, spring, -THICK, 0, 1); k.jamb(f, e, STONE - 0.05, spring, -THICK, 0, -1);
  k.use(SOFFIT); k.segSoffit(f, pts, -THICK, 0);
  if (!k.near) return;
  const b = reverse(f, s0, s1, -THICK), m = (s: number) => s1 - s;
  k.use(INNER);
  k.rect(b, 0, STONE - 0.05, m(e), CEIL); k.rect(b, m(a), STONE - 0.05, s1 - s0, CEIL);
  k.segWall(b, pts.map(([s, h]) => [m(s), h] as [number, number]).reverse(), CEIL, 0);
}

export const cornice = (k: Kit, f: HeroFrame, s0: number, s1: number, e0 = 0, e1 = 0) => {
  k.use(TRIM);
  if (k.near) k.mould(f, s0, s1, [[0, CORN], [0.08, CORN + 0.03], [0.1, CORN + 0.1], [0.24, CORN + 0.16], [0.36, CORN + 0.2], [0.4, CORN + 0.24], [0.4, DECK - 0.04], [0.36, DECK], [0, DECK]], e0, e1);
  else k.mould(f, s0, s1, [[0, CORN + 0.12], [0.36, CORN + 0.26], [0.36, DECK - 0.05], [0, DECK - 0.03]], e0, e1);
};
export const band = (k: Kit, f: HeroFrame, s0: number, s1: number, e0 = 0, e1 = 0) => {
  k.use(TRIM);
  if (k.near) k.mould(f, s0, s1, [[0, W4 - 0.26], [0.08, W4 - 0.22], [0.2, W4 - 0.16], [0.22, W4 - 0.12], [0.22, W4 - 0.02], [0.19, W4 + 0.01], [0, W4 + 0.01]], e0, e1);
  else k.mould(f, s0, s1, [[0, W4 - 0.2], [0.19, W4 - 0.14], [0.19, W4 - 0.02], [0, W4 - 0.01]], e0, e1);
};
/** Balcony slab. */
export const balcony = (k: Kit, f: HeroFrame, s0: number, s1: number, e0 = 0, e1 = 0) => {
  k.use(TRIM);
  if (k.near) {
    k.mould(f, s0, s1, [[0, SLAB - 0.3], [0.1, SLAB - 0.26], [0.12, SLAB - 0.12], [0.3, SLAB]], e0, e1);
    k.use(SOFFIT); k.mould(f, s0, s1, [[0.3, SLAB], [BALC - 0.05, SLAB + 0.04]], e0, e1);
    k.use(TRIM); k.mould(f, s0, s1, [[BALC - 0.05, SLAB + 0.04], [BALC, SLAB + 0.09], [BALC, SLAB + 0.2], [BALC + 0.06, SLAB + 0.24], [BALC + 0.06, TERR - 0.03], [BALC + 0.03, TERR], [-SET5, TERR]], e0, e1);
    for (const [s, e, sg] of [[s0, e0, -1], [s1, e1, 1]] as const) if (e === 0) k.quadT(k.p(f, s, SLAB, 0), k.p(f, s, SLAB + 0.04, BALC - 0.05), k.p(f, s, TERR, BALC), k.p(f, s, TERR, 0), T3(f, sg));
  } else k.mould(f, s0, s1, [[0, SLAB + 0.02], [BALC - 0.05, SLAB + 0.1], [BALC - 0.05, TERR - 0.05], [-SET5, TERR - 0.05]], e0, e1);
};

/** Pair of curved consoles under the balcony. */
export function consoles(k: Kit, f: HeroFrame, s: number) {
  if (!k.near) { k.use(TRIM); k.box(f, s - 0.3, SLAB - 0.8, 0, s + 0.3, SLAB + 0.05, 0.3, 13); return; }
  const prof: [number, number][] = [[0.1, SLAB - 1.25], [0.16, SLAB - 1.15], [0.14, SLAB - 1.0], [0.2, SLAB - 0.7], [0.34, SLAB - 0.42], [0.55, SLAB - 0.22], [0.78, SLAB - 0.12], [0.8, SLAB + 0.03]];
  k.use(TRIM);
  for (const x of [s - 0.2, s + 0.2]) {
    const w = 0.1;
    for (let i = 0; i + 1 < prof.length; i++) {
      const [d0, h0] = prof[i], [d1, h1] = prof[i + 1];
      k.quad(k.p(f, x - w, h0, d0), k.p(f, x + w, h0, d0), k.p(f, x + w, h1, d1), k.p(f, x - w, h1, d1));
      for (const sg of [-1, 1]) k.quadT(k.p(f, x + sg * w, h0, 0), k.p(f, x + sg * w, h0, d0), k.p(f, x + sg * w, h1, d1), k.p(f, x + sg * w, h1, 0), T3(f, sg));
    }
    k.box(f, x - w, SLAB - 1.4, 0, x + w, SLAB - 1.25, 0.12, 45);
  }
}

/** Parapet with pierced X panels centred on `holes`. */
export function parapet(k: Kit, f: HeroFrame, s0: number, s1: number, holes: number[], d = BALC - 0.12, y0 = TERR, y1 = PARA, hw = 0.6) {
  const th = 0.2, a = y0 + 0.25, b = y1 - 0.25;
  k.use(TRIM);
  if (!k.near) { k.box(f, s0, y0 - 0.05, d - th, s1, y1 - 0.04, d - 0.03, 19); k.use({ mat: 'paint', tint: '#77797a' }); for (const c of holes) k.rect(f, c - hw, a, c + hw, b, d - 0.02); return; }
  const H: Hole[] = holes.map((c) => [c - hw, a, c + hw, b]);
  k.wall(f, s0, y0, s1, y1 - 0.1, d, H);
  const bk = reverse(f, s0, s1, d - th);
  k.wall(bk, 0, y0, s1 - s0, y1 - 0.1, 0, H.map(([p, q, r, t]) => [s1 - r, q, s1 - p, t]));
  k.ledge(f, s0, y1 - 0.1, d - th - 0.04, s1, y1, d + 0.04, 0.025);
  k.flat(f, s0, s1, d - th - 0.04, d - th, y1 - 0.1, true);
  for (const c of holes) {
    k.use(REVEAL); k.reveal(f, c - hw, a, c + hw, b, d - th, d);
    k.use(TRIM);
    const n = Math.max(1, Math.round((2 * hw) / 0.4)), w = (2 * hw) / n;
    for (let i = 0; i < n; i++) {
      const x0 = c - hw + i * w, x1 = x0 + w;
      k.bar(f, x0 + 0.03, a + 0.02, x1 - 0.03, b - 0.02, 0.07, d - 0.13, d - 0.07);
      k.bar(f, x0 + 0.03, b - 0.02, x1 - 0.03, a + 0.02, 0.07, d - 0.135, d - 0.075);
    }
  }
}

function pick(F0: Front, i: number, kind: Kind): Win {
  const row = { low: 0, mid: 1, high: 2, top: 3 }[kind], seed = F0.seed + i * 4 + row;
  const r = rnd(seed, 1), bias = kind === 'high' ? -0.35 : kind === 'mid' ? -0.1 : 0.1;
  const ang = (j: number) => 70 + Math.round(rnd(seed, 10 + j) * 5) * 6;
  let open: [number, number, number];
  const t = r - bias - (F0.airy - 0.5);
  if (t < 0.3) open = [ang(0), ang(1), ang(2)];
  else if (t < 0.45) open = [ang(0), 0, ang(2)];
  else if (t < 0.58) open = [0, 0, ang(2)];
  else if (t < 0.68) open = [ang(0), 0, 0];
  else if (t < 0.74) open = [0, ang(1), ang(2)];
  else open = [0, 0, 0];
  const lit = F0.lit[`${kind}${i}`] ?? 0;
  if (lit) open = [ang(0), ang(1), ang(2)];
  return { kind, open, lit, seed, blind: [0, 0, 0.3, 0.6, 0.15][Math.floor(rnd(seed, 5) * 5)] };
}

/** Wall of one bay column with its three windows. */
export function column(k: Kit, f: HeroFrame, s0: number, s1: number, c: number, wins: Win[], rich: boolean, surf: HeroSurface, h0 = DECK, h1 = SLAB) {
  const ys = { low: W2, mid: W3, high: W4, top: W5 };
  if (!k.near) {
    k.use(surf);
    k.wall(f, s0, h0, s1, h1, 0, wins.map((w) => { const [h, r] = dims(w.kind), hw = w.hw ?? HW; return [c - hw, ys[w.kind], c + hw, ys[w.kind] + h + r] as Hole; }));
    for (const w of wins) farWindow(k, f, c, ys[w.kind], w);
    return;
  }
  const map: Hole = [s0, DECK, s1, SLAB];
  k.use(surf);
  let y = h0;
  for (const w of wins) {
    const [h, r] = dims(w.kind), hw = w.hw ?? HW, y0 = ys[w.kind], y1 = y0 + h;
    k.mrect(f, s0, y, s1, y0, 0, map);
    k.mrect(f, s0, y0, c - hw, y1 + r, 0, map); k.mrect(f, c + hw, y0, s1, y1 + r, 0, map);
    if (r) k.segWall(f, k.segPts(c, y1, hw, r, rich ? 6 : 4), y1 + r, 0, map);
    y = y1 + r;
  }
  k.mrect(f, s0, y, s1, h1, 0, map);
  for (const w of wins) window3(k, f, c, ys[w.kind], w, rich);
}

export const bayWall = (i: number): HeroSurface => ({ ...WALLS[i % 4], sculpt: 'bay' });

export function lamp(k: Kit, f: HeroFrame, s: number, d: number, power = 0.5) {
  const [x, z] = Q(f, s, d);
  if (k.near) {
    k.use(FIXTURE); k.cyl(x, z, 0.08, CEIL - 0.08, CEIL, 6, 0.08, false);
    k.use(LAMP); k.lathe(x, z, [[0.02, CEIL - 0.38], [0.13, CEIL - 0.28], [0.15, CEIL - 0.14], [0.1, CEIL - 0.08]], 8);
  }
  k.light([x, k.g + CEIL - 0.6, z], WARM, power, 5);
}

export function front(k: Kit, Fr: Front) {
  const { f, shops, rich } = Fr, n = shops.length, A = f.len / n, w = A / 2, L = f.len, sk = Fr.skew ?? 0;
  /** Right limit of the wing at depth d. */
  const R = (d: number) => L + sk * Math.min(d, 0);
  const left = Fr.corner === 'left';
  if (k.far) {
    k.use(WALL); k.rect(f, 0, -0.5, L, SLAB);
    k.pane(f, 0.3, 0.2, L - 0.3, 3.8, 0.05, { room: 'restaurant', lit: 0.5, kelvin: 2900, cell: [A, 3.6], litShare: 0.8, frame: [0.15, 0], frameColor: '#c8cbcd' });
    k.pane(f, 0, W2 - 1.2, L, W2 - 1.2 + 3 * 3.9 - 1.0, 0.05, { room: 'office', lit: 0.4, kelvin: 3000, cell: [w, 3.9], litShare: 0.1, frame: [0.45, 0.35], frameColor: '#d0d2d4', bars: [3, 1] });
    k.use(ROSES[0]); for (let i = 0; i < 2 * n; i++) for (const y of [W2, W3, W4]) if (rnd(i, y + Fr.seed) < 0.6) k.rect(f, (i + 0.5) * w - HW, y, (i + 0.5) * w + HW, y + 1.6, 0.1);
    k.use(TRIM); k.box(f, 0, SLAB, -SET5, L, PARA, BALC, 49);
    k.use(WALL); k.rect(f, 0, PARA - 0.5, R(-SET5), EAVE + 0.8, -SET5);
    k.pane(f, 0, PARA, R(-SET5), W5 + 1.5, -SET5 + 0.05, { room: 'restaurant', lit: 0.5, kelvin: 3200, cell: [w, 1.25], litShare: 0.6, frame: [0.45, 0], frameColor: '#c8cbcd' });
    return;
  }
  // arcade
  shops.forEach((s, i) => {
    const s0 = i * A, s1 = s0 + A;
    opening(k, f, s0, s1, s0 + PIER, s1 - PIER, SPRING, RISE);
    if (k.near) {
      shop(k, f, s0, s1, s, Fr.seed + i, sk);
      if (i < n - 1) { k.use(SOFFIT); k.box(f, s1 - 0.2, CEIL - 0.3, -WALK, s1 + 0.2, CEIL, -THICK, 44); }
    } else if (s !== 'passage') k.pane(f, s0 + 0.45, FLR, s1 - 0.45, 3.75, -WALK + 0.05, shopGlass(Fr.seed + i, 0.5, { bars: [5, 1], frameColor: '#2e2724', grade: { gain: 0.85, bar: 0.12 } }));
    else { k.use({ mat: 'paint', tint: '#8a8c8c' }); k.rect(f, s0, 0, s1, CEIL, -WALK + 0.05); }
    lamp(k, f, s0 + A / 2, -1.5, 0.3 + 0.08 * (i % 3));
  });
  for (let i = 0; i <= n; i++) stoneBase(k, f, i ? i * A - PIER : 0, i < n ? i * A + PIER : L, i, i > 0, i < n);
  const strip = (d: number, h: number) => [k.p(f, 0, h, d), k.p(f, R(d), h, d), k.p(f, R(-WALK), h, -WALK), k.p(f, 0, h, -WALK)] as const;
  k.use(FLOOR); k.quadT(...strip(0, FLR), [0, 1, 0]);
  k.use(KERB); k.rect(f, 0, -0.6, L, FLR, -0.03);
  k.use(SOFFIT); k.quadT(...strip(-THICK, CEIL), [0, -1, 0]);
  if (!k.near) { k.use(INNER); k.rect(f, 0, 0, R(-WALK), CEIL, -WALK); }
  if (!left) { const e = left ? F(Q(f, R(-WALK) - 0.05, -WALK), Q(f, R(-THICK) - 0.05, -THICK)) : F(Q(f, 0.05, -THICK), Q(f, 0.05, -WALK)); k.use(INNER); k.rect(e, 0, 0, e.len, CEIL); }

  const e0 = left ? 1 : 0, e1 = left ? 0 : 1;
  cornice(k, f, 0, L, left ? 0.001 : 0, left ? 0 : 0.001);
  band(k, f, 0, L, e0, e1);
  balcony(k, f, 0, L, e0, e1);
  if (sk && k.near) { k.use(TRIM); k.box(f, L - 0.2, TERR, -SET5 - 0.2, L, PARA, BALC - 0.3, 31); }

  const holes: number[] = [];
  for (let i = 0; i < 2 * n; i++) {
    const c = (i + 0.5) * w;
    holes.push(c);
    column(k, f, i * w, (i + 1) * w, c, [pick(Fr, i, 'low'), pick(Fr, i, 'mid'), pick(Fr, i, 'high')], rich, k.near ? bayWall(i + Fr.seed) : WALL);
    if (k.near && i % 2 === (left ? 1 : 0)) {
      const x = (i + (left ? 1 : 0)) * w + (i === 2 * n - 1 ? -0.3 : i === 0 ? 0.3 : 0);
      k.use(FIXTURE); k.box(f, x - 0.03, DECK + 0.1, 0, x + 0.03, DECK + 0.16, 0.2, 29); k.box(f, x - 0.08, DECK + 0.16, 0.13, x + 0.08, DECK + 0.29, 0.24, 63);
    }
  }
  for (let i = 0; i <= n; i++) consoles(k, f, Math.min(L - 0.45, Math.max(0.45, i * A)));
  parapet(k, f, left ? -BALC + 0.12 : 0, left ? L : L + BALC - 0.12, holes);
  if (k.near) {
    // thin handrail over the parapet
    k.use(PIPE); k.box(f, 0, PARA + 0.22, BALC - 0.25, L, PARA + 0.27, BALC - 0.2, 51);
    for (let i = 0; i <= n; i++) { const x = Math.min(L - 0.1, Math.max(0.1, i * A)); k.box(f, x - 0.025, PARA, BALC - 0.25, x + 0.025, PARA + 0.22, BALC - 0.2, 13); }
  }

  // fifth floor behind the balcony
  const g = shift(f, 0, -SET5);
  const H: Hole[] = [], tops: Win[] = [];
  const topH = EAVE + 0.42 * (SET5 + OVER) - 0.1;
  for (let i = 0; i < 2 * n; i++) {
    const c = (i + 0.5) * w, seed = Fr.seed + 200 + i;
    const lit = Fr.lit[`top${i}`] ?? (rnd(seed, 2) < 0.8 ? 0.8 + 0.2 * rnd(seed, 4) : 0);
    tops.push({ kind: 'top', open: rnd(seed, 6) < 0.6 ? [80, 85, 80] : [80, 0, 80], lit, seed, hw: 0.7 });
    H.push([c - 0.7, W5, c + 0.7, W5 + 1.5]);
  }
  k.use(wall('#cdd0d3', { bounce: 0.55 }));
  k.wall(g, left ? SET5 : 0, TERR - 0.05, left ? R(-SET5) : L - SET5, topH, 0, H);
  tops.forEach((t, i) => (k.near ? window3(k, g, (i + 0.5) * w, W5, t, false) : farWindow(k, g, (i + 0.5) * w, W5, { ...t, bare: true })));
  if (k.near) for (let i = 0; i < n; i++) { k.light(k.p(g, (i + 0.5) * A, EAVE - 0.2, 0.8), WARM, 0.8, 7); k.use(LAMP); k.box(g, (i + 0.5) * A - 0.12, W5 + 1.75, 0.3, (i + 0.5) * A + 0.12, W5 + 1.85, 0.5, 45); }

  if (k.near) for (const i of Fr.pipes) {
    const s = i * w;
    k.use(PIPE);
    const pts: [number, number][] = [[EAVE, 0.7], [EAVE - 0.25, 0.7], [EAVE - 1.0, -SET5 + 0.12], [TERR, -SET5 + 0.12]];
    for (let j = 0; j + 1 < pts.length; j++) k.rod(k.p(f, s, ...pts[j]), k.p(f, s, ...pts[j + 1]), 0.07, 6);
  }
}
