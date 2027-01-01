// Shopfronts and the few things standing in front of them inside the arcade.
import type { HeroFrame, HeroSurface } from '../../api';
import { F, Q } from './kit';
import type { Kit } from './kit';
import { INNER, IRON, RED, SHOP, STEEL, WOOD, paint, shopGlass, tile } from './look';
import { CEIL, FLR, WALK } from './plan';

export type Shop = 'hwang' | 'hwang-sign' | 'mouth' | 'mimi' | 'mimi2' | 'hyang' | 'lobby' | 'lobby2' | 'passage';
const HEAD = 3.75, TRANSOM = 2.85;

/** Dark timber shopfront with a glazed transom. */
export function shopfront(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, seed: number, lit: number, n = 5, door = 2, o: { room?: 'restaurant' | 'lobby' | 'cafe'; stripe?: boolean; top?: number } = {}) {
  const top = o.top ?? HEAD, g = d - 0.16, tr = Math.min(TRANSOM, top - 0.7);
  k.use(SHOP); k.reveal(f, s0, FLR, s1, top, g, d);
  k.pane(f, s0, FLR, s1, top, g, shopGlass(seed, lit, { room: o.room ?? 'restaurant' }));
  k.use(SHOP);
  const w = (s1 - s0) / n, dd = g + 0.08;
  k.box(f, s0, FLR, g, s0 + 0.1, top, dd, 9); k.box(f, s1 - 0.1, FLR, g, s1, top, dd, 5);
  k.box(f, s0, top - 0.12, g, s1, top, dd, 33);
  k.box(f, s0, tr - 0.07, g, s1, tr + 0.07, dd + 0.02, 49);
  k.box(f, s0, FLR, g, s1, FLR + 0.16, dd, 17);
  for (let i = 1; i < n; i++) k.box(f, s0 + i * w - 0.05, FLR, g, s0 + i * w + 0.05, top, dd, 13);
  for (let i = 0; i < n; i++) {
    const x = s0 + (i + 0.5) * w;
    k.rect(f, x - 0.025, tr, x + 0.025, top, dd - 0.02);
    if (i === door || i === door + 1) {
      k.box(f, s0 + i * w + 0.05, 1.05, g, s0 + (i + 1) * w - 0.05, 1.12, dd - 0.01, 49);
      k.use(STEEL); const hx = i === door ? s0 + (i + 1) * w - 0.14 : s0 + i * w + 0.14; k.box(f, hx - 0.02, 0.95, dd, hx + 0.02, 1.5, dd + 0.06, 61); k.use(SHOP);
    } else if (o.stripe) { k.use(RED); k.rect(f, s0 + i * w + 0.05, 1.22, s0 + (i + 1) * w - 0.05, 1.32, g + 0.012); k.use(SHOP); }
  }
  k.rect(f, s0, (tr + top) / 2 - 0.025, s1, (tr + top) / 2 + 0.025, dd - 0.02);
}

/** Framed board standing proud of a wall. */
export function board(k: Kit, f: HeroFrame, name: string, c: number, y: number, w: number, h: number, d: number, o: Partial<HeroSurface> = {}, edge: HeroSurface = SHOP) {
  k.use(edge); k.box(f, c - w / 2 - 0.03, y - 0.03, d, c + w / 2 + 0.03, y + h + 0.03, d + 0.07, 62);
  k.use(tile(name, o)); k.rect(f, c - w / 2, y, c + w / 2, y + h, d + 0.075);
}

function banner(k: Kit, f: HeroFrame, s: number, d: number, name: string, turn = 0) {
  const a = turn, o = Q(f, s, d);
  const g: HeroFrame = { o, t: [f.t[0] * Math.cos(a) + f.n[0] * Math.sin(a), f.t[1] * Math.cos(a) + f.n[1] * Math.sin(a)], n: [f.n[0] * Math.cos(a) - f.t[0] * Math.sin(a), f.n[1] * Math.cos(a) - f.t[1] * Math.sin(a)], len: 1 };
  k.contact(g, 0, 0, FLR, 0.5, 0.35);
  k.use(STEEL); k.box(g, -0.33, FLR, -0.12, 0.33, FLR + 0.07, 0.12, 31);
  k.box(g, -0.3, FLR + 1.9, -0.02, 0.3, FLR + 1.93, 0.02, 63);
  k.use(paint('#d8d6d0')); k.box(g, -0.3, FLR + 0.07, -0.01, 0.3, FLR + 1.9, 0.0, 14);
  k.use(tile(name)); k.rect(g, -0.3, FLR + 0.07, 0.3, FLR + 1.9, 0.005);
}

function bench(k: Kit, f: HeroFrame, s: number, d: number, len = 1.5) {
  k.contact(f, s, d, FLR, len * 0.65, 0.4);
  k.use(WOOD);
  for (let i = 0; i < 3; i++) k.box(f, s - len / 2, FLR + 0.4, d - 0.2 + i * 0.14, s + len / 2, FLR + 0.45, d - 0.08 + i * 0.14, 63);
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(f, s + x * (len / 2 - 0.12) - 0.03, FLR, d + z * 0.15 - 0.03, s + x * (len / 2 - 0.12) + 0.03, FLR + 0.4, d + z * 0.15 + 0.03, 15);
  k.box(f, s - len / 2 + 0.12, FLR + 0.15, d - 0.02, s + len / 2 - 0.12, FLR + 0.2, d + 0.02, 51);
}

function stand(k: Kit, f: HeroFrame, s: number, d: number) {
  k.contact(f, s, d, FLR, 0.35, 0.35);
  k.use(STEEL);
  const [x, z] = Q(f, s, d);
  k.cyl(x, z, 0.18, FLR, FLR + 0.03, 8); k.cyl(x, z, 0.02, FLR, FLR + 1.0, 5, 0.02, false);
  k.box(f, s - 0.25, FLR + 0.95, d - 0.12, s + 0.25, FLR + 0.99, d + 0.12, 63);
  k.use(paint('#e8e4da')); k.quad(k.p(f, s - 0.22, FLR + 1.0, d + 0.12), k.p(f, s + 0.22, FLR + 1.0, d + 0.12), k.p(f, s + 0.22, FLR + 1.3, d - 0.1), k.p(f, s - 0.22, FLR + 1.3, d - 0.1));
}

export function shop(k: Kit, f: HeroFrame, s0: number, s1: number, kind: Shop, seed: number, skew = 0) {
  const d = -WALK, c = (s0 + s1) / 2, g = d - 0.16 + 0.015;
  if (kind === 'passage') {
    // open way through to the lane behind, following the skewed end wall
    const X = (u: number, z: number) => s0 + u + skew * (z - d), back = -6.6, w = s1 - s0 + skew * d - 0.4, a = 0.5, e = w;
    k.use(INNER); k.wall(f, s0, 0, s1 + skew * d, CEIL, d, [[X(a, d), 0, X(e, d), 3.6]]);
    const L = F(Q(f, X(a, d), d), Q(f, X(a, back), back)), Rf = F(Q(f, X(e, back), back), Q(f, X(e, d), d));
    k.wall(L, 0, 0, L.len, 3.6, 0, [[1.4, 0, 2.6, 2.6]]); k.rect(Rf, 0, 0, Rf.len, 3.6);
    shopfront(k, L, 1.4, 2.6, 0, seed, 0.3, 1, 0, { room: 'lobby', top: 2.6 });
    k.use(INNER); k.box(Rf, 0, 0, 0, Rf.len, 0.5, 0.04, 17);
    const fl = (h: number) => [k.p(f, X(a, d), h, d), k.p(f, X(e, d), h, d), k.p(f, X(e, back), h, back), k.p(f, X(a, back), h, back)] as const;
    k.quadT(...fl(3.6), [0, -1, 0]);
    k.use({ mat: 'paving', tint: '#8f8a84', bounce: 0.5 }); k.quadT(...fl(FLR), [0, 1, 0]);
    const b0 = X(a, back), b1 = X(e, back);
    k.use(paint('#a9aaa8', { bounce: 0.8 })); k.rect(f, b0, 0, b1, 3.6, back);
    k.use(IRON); for (let x = b0 + 0.15; x < b1; x += 0.3) k.box(f, x - 0.02, FLR, back + 0.3, x + 0.02, 2.2, back + 0.34, 13);
    k.box(f, b0, 2.1, back + 0.3, b1, 2.16, back + 0.35, 49);
    return;
  }
  if (kind === 'lobby' || kind === 'lobby2') {
    const flip = kind === 'lobby2', X = (u: number) => (flip ? s1 - u : s0 + u);
    const span = (u0: number, u1: number): [number, number] => [Math.min(X(u0), X(u1)), Math.max(X(u0), X(u1))];
    const [a0, a1] = span(0.5, 1.7), [b0, b1] = span(2.7, s1 - s0 - 0.4);
    k.use(INNER); k.wall(f, s0, 0, s1, CEIL, d, [[a0, 0, a1, HEAD], [b0, 0, b1, HEAD]]);
    shopfront(k, f, a0, a1, d, seed, 0.3, 1, 0, { room: 'lobby' });
    shopfront(k, f, b0, b1, d, seed + 1, 0.4, 3, 1, { room: 'lobby' });
    const hx = X(2.2);
    k.use(RED); k.box(f, hx - 0.3, 0.9, d, hx + 0.3, 1.6, d + 0.08, 61);
    k.use(paint('#5a1c1a')); k.rect(f, hx - 0.2, 1.0, hx + 0.2, 1.45, d + 0.085);
    return;
  }
  const a = s0 + 0.45, e = s1 - (kind === 'hwang-sign' ? 1.5 : 0.45);
  k.use(INNER); k.wall(f, s0, 0, s1, CEIL, d, [[a, 0, e, HEAD]]);
  k.box(f, s0 - 0.3, 0, d, s0 + 0.3, CEIL, d + 0.12, 13);
  const lit = { hwang: 0.22 + 0.08 * (seed % 3), 'hwang-sign': 0.4, mouth: 0.4, mimi: 0.35, mimi2: 0.3, hyang: 0.35 }[kind];
  const hw = kind === 'hwang' || kind === 'hwang-sign';
  shopfront(k, f, a, e, d, seed, lit, kind === 'hwang-sign' ? 4 : 5, kind === 'mimi' ? 2 : 1 + (seed % 2), { stripe: hw && seed % 3 !== 0 });
  const lit2 = { glow: 0.3, glowColor: '#fff0dc' as const }, gold = { glow: 0.6, glowColor: '#ffb060' as const };
  if (hw) {
    if (kind === 'hwang-sign') {
      board(k, f, 'hwang', (a + e) / 2 + 0.5, 2.85, 2.0, 0.84, d - 0.08, gold);
      board(k, f, 'hwangv', s1 - 0.85, 1.5, 0.9, 1.8, d, gold);
      stand(k, f, e - 0.3, d + 0.5);
    } else if (seed % 2 === 0) board(k, f, 'dish', s0, 1.5, 0.5, 1.25, d + 0.12);
    for (let i = 0; i < 1 + (seed % 3); i++) { const x = a + 0.5 + ((i * 1.37 + seed * 0.7) % (e - a - 1.2)); k.use(paint(i === 1 ? '#c9b898' : '#cfcfcb', { bounce: 0.5 })); k.rect(f, x, 1.45 + (i % 2) * 0.1, x + 0.24, 1.78 + (i % 2) * 0.1, g); }
  } else if (kind === 'mouth') {
    board(k, f, 'mouth', c, 2.95, 1.9, 0.85, d - 0.08, gold);
    stand(k, f, a + 1.2, d + 0.45);
  } else if (kind === 'hyang') {
    board(k, f, 'hyang', c, 3.0, 1.6, 0.7, d - 0.08, lit2);
    banner(k, f, s0 + 0.5, -0.95, 'ban2', 0.3);
    bench(k, f, e - 1.0, d + 0.5, 1.3);
  } else {
    board(k, f, 'mimi', c, 3.0, 1.6, 0.8, d - 0.08, lit2);
    if (kind === 'mimi') { k.use(tile('ban1')); k.rect(f, a + 0.25, 0.5, a + 1.05, 2.3, g); bench(k, f, s1 - 0.2, d + 0.7); stand(k, f, c + 0.6, d + 0.5); }
    else { banner(k, f, s0 + 0.2, -0.9, 'ban1', -0.25); banner(k, f, s0 + 1.3, -1.2, 'ban2', 0.15); banner(k, f, s1 - 0.4, -1.0, 'ban1', 0.2); }
  }
}
