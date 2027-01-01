// Close-range LOD0 detail for 20 Collyer Quay.
import { frameOn, SIDES } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { Rng } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { DECK, P, PDECK, S, STREET, TOP, bevelBox, bx, lf, louvres, tube, y } from './kit';
import type { C } from './kit';

/** A grid of separate slabs with chamfered joints over a backing plane. */
export function slabs(c: C, f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, a: number, b: number, surf: HeroSurface, down = false) {
  const m = c.m, ns = Math.max(1, Math.round((s1 - s0) / a)), nd = Math.max(1, Math.round((d1 - d0) / b));
  const ws = (s1 - s0) / ns, wd = (d1 - d0) / nd, g = 0.006, e = 0.008, k = down ? -1 : 1;
  m.use(surf);
  for (let i = 0; i < ns; i++) for (let j = 0; j < nd; j++) {
    const A = s0 + i * ws + g, B = A + ws - 2 * g, D0 = d0 + j * wd + g, D1 = D0 + wd - 2 * g;
    const o = [[A, D0], [A, D1], [B, D1], [B, D0]].map(([s, d]) => P(f, s, h - k * e, d));
    const n = [[A + e, D0 + e], [A + e, D1 - e], [B - e, D1 - e], [B - e, D0 + e]].map(([s, d]) => P(f, s, h, d));
    const q = (p: typeof o) => (down ? m.quad(p[3], p[2], p[1], p[0]) : m.quad(p[0], p[1], p[2], p[3]));
    q(n);
    for (let t = 0; t < 4; t++) q([o[t], o[(t + 1) % 4], n[(t + 1) % 4], n[t]]);
  }
}

/** Condenser unit with a fan grille. */
function condenser(c: C, u: number, w: number, base: number, k = 1) {
  const m = c.m, f = lf(u, w, u + 1.6 * k, w), W = 1.6 * k, H = 1.1 * k;
  m.use(S.frame); for (const s of [0.15, W - 0.25]) bx(m, f, s, base, -1.1 * k, s + 0.1, base + 0.15, 0.05, 29);
  m.use(S.plantGrey); bevelBox(m, f, 0, base + 0.15, -1.0 * k, W, base + H, 0, 0.03); bx(m, f, 0, base + 0.15, -1.0 * k, W, base + H, 0, SIDES.back);
  louvres(c, f, 0.1, base + 0.3, W - 0.1, base + H - 0.12, 0.12, S.louvre, 0.09);
  const [x, z] = [f.o[0] + f.t[0] * W / 2 - f.n[0] * 0.5 * k, f.o[1] + f.t[1] * W / 2 - f.n[1] * 0.5 * k];
  m.use(S.dark); m.cyl(x, z, 0.4 * k, y(base + H), y(base + H + 0.03), 16);
  m.use(S.duct); m.cyl(x, z, 0.44 * k, y(base + H), y(base + H + 0.1), 16, 0.44 * k, false);
  for (let i = -2; i <= 2; i++) tube(m, [x - 0.4 * k, y(base + H + 0.1), z + i * 0.13 * k], [x + 0.4 * k, y(base + H + 0.1), z + i * 0.13 * k], 0.012, 4);
  m.use(S.steel); tube(m, P(f, W, base + 0.5, -0.5 * k), P(f, W + 0.5, base + 0.5, -0.5 * k), 0.04, 8); tube(m, P(f, W + 0.5, base + 0.5, -0.5 * k), P(f, W + 0.5, base, -0.5 * k), 0.04, 8);
}

/** Ribs along a duct run in the street frame. */
function ribs(c: C, s0: number, s1: number, h0: number, h1: number, d0: number, d1: number, base: number) {
  const m = c.m; m.use(S.duct);
  for (let s = s0 + 0.6; s < s1; s += 1.2) bx(m, STREET, s, h0 - 0.03, d0 - 0.03, s + 0.05, h1 + 0.03, d1 + 0.03, 61);
  m.use(S.frame);
  for (let s = s0 + 0.3; s < s1; s += 2.4) for (const d of [d0, d1 - 0.06]) bx(m, STREET, s, base, d, s + 0.06, h0, d + 0.06, 15);
}

/** Panel seams on the sides and back of a plant housing. */
function seams(c: C, u: number, w: number, du: number, dw: number, h: number, base: number, surf: HeroSurface) {
  const m = c.m; m.use(surf);
  const pts: [number, number][] = [[u, w], [u + du, w], [u + du, w + dw], [u, w + dw]];
  for (let i = 0; i < 4; i++) {
    const f = lf(...pts[i], ...pts[(i + 1) % 4]);
    for (let s = 0.5; s < f.len - 0.2; s += 0.6) bx(m, f, s, base + 0.3, 0, s + 0.05, base + h - 0.15, 0.03, 13);
    bx(m, f, -0.05, base + h - 0.12, -0.05, f.len + 0.05, base + h + 0.04, 0.06, 61);
  }
}

function rail(c: C, ring: Vec2[], h: number) {
  const m = c.m; m.use(S.steel);
  for (let i = 0; i + 1 < ring.length; i++) {
    const f = frameOn(ring[i], ring[i + 1]), n = Math.max(1, Math.round(f.len / 1.8));
    for (let k = 0; k <= n; k++) tube(m, P(f, (f.len * k) / n, h), P(f, (f.len * k) / n, h + 1.1), 0.025, 6);
    for (const t of [0.55, 1.1]) tube(m, P(f, 0, h + t), P(f, f.len, h + t), 0.025, 6);
  }
}

export function roofDetail(c: C, ring: Vec2[]) {
  if (c.lod) return;
  const m = c.m, r = new Rng(1985);
  for (const [u, h, du, dw, w] of [[2.0, 3.6, 7.5, 2.6, 1.3], [11.0, 3.0, 5.0, 2.4, 1.5], [16.8, 3.0, 5.0, 2.4, 1.5]]) seams(c, u, w, du, dw, h, PDECK, S.plant);
  seams(c, 45.5, 14, 4.5, 6, 2.6, PDECK, S.white); seams(c, 43, 25, 5.5, 7, 3.0, PDECK, S.plantGrey); seams(c, 2, 29.5, 8, 4, 2.6, PDECK, S.plantGrey);
  seams(c, 3, 16, 9, 7, 2.4, DECK, S.plantGrey); seams(c, 14, 9, 8, 5, 1.8, DECK, S.duct); seams(c, 1.5, 8, 5, 3.2, 2.3, DECK, S.white);
  ribs(c, 42, 51, PDECK + 0.5, PDECK + 1.2, -9, -8, PDECK); ribs(c, 10, 44, PDECK + 0.4, PDECK + 1.1, -32, -31, PDECK);
  ribs(c, 6.5, 14, DECK + 0.6, DECK + 1.4, -10.4, -9.4, DECK); ribs(c, 12, 25, DECK + 0.8, DECK + 1.7, -20, -18.8, DECK);
  for (let i = 0; i < 4; i++) condenser(c, 45.6 + (i % 2) * 2.4, 21 + Math.floor(i / 2) * 1.8, PDECK, 0.9);
  for (let i = 0; i < 5; i++) condenser(c, 45.5 + (i % 2) * 2.3 - (i > 3 ? 4 : 0), 33 + Math.floor(i / 2) * 2.2, PDECK, 1.1);
  for (let i = 0; i < 4; i++) condenser(c, 0.5 + i * 2.6, 24.2, DECK);
  for (let i = 0; i < 3; i++) condenser(c, 14 + i * 2.6, 15.2, DECK, 0.9);
  // Exhaust stacks and cable trays.
  for (let i = 0; i < 6; i++) {
    const p = P(STREET, 36 + i * 1.1, PDECK, -1.8 - r.range(0, 0.4)), t = p[1] + r.range(1.2, 2.2);
    m.use(S.duct); m.cyl(p[0], p[2], 0.16, p[1], t, 12, 0.16, false); m.cyl(p[0], p[2], 0.3, t + 0.1, t + 0.3, 12, 0.02);
    m.use(S.frame); m.cyl(p[0], p[2], 0.3, p[1], p[1] + 0.2, 12);
  }
  m.use(S.steel);
  for (const w of [4.4]) for (let k = 0; k < 3; k++) tube(m, P(STREET, 1, PDECK + 0.25, -w - k * 0.12), P(STREET, 24, PDECK + 0.25, -w - k * 0.12), 0.04, 6);
  // Walkway pavers.
  slabs(c, STREET, 12, -30.5, 40, -29.3, PDECK + 0.04, 0.6, 0.6, { ...S.paving, tint: '#8f8c86', weather: 1.4 });
  slabs(c, STREET, 0.5, -13.0, 12, -12.0, DECK + 0.04, 0.6, 0.5, { ...S.paving, tint: '#8f8c86', weather: 1.4 });
  // Ladder up the plant drum and a guard rail inside the parapet.
  const [cx, cz] = [P(STREET, 31.5, 0, -12.3)[0], P(STREET, 31.5, 0, -12.3)[2]];
  m.use(S.steel);
  for (const o of [-0.25, 0.25]) tube(m, [cx + o, y(DECK), cz], [cx + o, y(TOP + 4.4), cz], 0.025, 6);
  for (let h = DECK + 0.3; h < TOP + 3.6; h += 0.3) tube(m, [cx - 0.25, y(h), cz], [cx + 0.25, y(h), cz], 0.015, 4);
  rail(c, [...ring, ring[0]], DECK + 0.9);
}
