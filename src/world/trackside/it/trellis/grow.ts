// Planting that belongs to the structures: climbers and clipped mounds.
import { Leaf, type Cell } from '../../../lookdev/stretch/nature/assets';
import { add, cross, dirOf, dot, len, lift, mul, norm, outward, Rng, sideOf, sub, UP, type V } from '../garden/geo';
import type { Piece } from './site';

const jit = (R: Rng, a: number): V => [R.r(-a, a), R.r(-a, a), R.r(-a, a)];

const VINE = { cells: ['murraya0', 'murraya1', 'twig.murraya0'], tone: [1.0, 1.08, 0.95] as V };

/** One sprig centred on `p`. */
function sprig(S: Piece, cell: Cell, p: V, out: V, size: number, tone: V, ao: number, nrm: (p: V) => V) {
  const R = S.R, face = norm(add(out, jit(R, 0.7)));
  let d = norm(add(add(out, UP, 0.6), jit(R, 0.8)));
  d = norm(add(d, face, -dot(d, face)));
  if (len(d) < 0.5) d = norm(cross(face, [0.3, 1, 0.2]));
  S.g.c = mul(tone, R.r(0.8, 1.15));
  S.g.card(cell, add(p, d, -size * (0.5 - cell.pivot[1])), d, face, size, nrm, ao * 0.75, ao, R.next() < 0.5 ? 0.2 : 0);
}

/** A loose clump of climber leaves around `c`. */
export function clump(S: Piece, c: V, r: V, n: number, size = 0.5, ao = 1) {
  const H = S.W.cells[Leaf.Hedge]!, v = VINE, R = S.R, nrm = outward(lift(c, -r[1] * 0.6), 0.5);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + R.next(), y = R.r(-0.8, 1), q = Math.sqrt(1 - y * y), k = R.r(0.55, 1);
    const u: V = [Math.cos(a) * q, y, Math.sin(a) * q];
    sprig(S, H[R.pick(v.cells)]!, add(c, [u[0] * r[0] * k, u[1] * r[1] * k, u[2] * r[2] * k]), u, size * R.r(0.75, 1.25), v.tone, ao * (0.55 + 0.45 * (y * 0.5 + 0.5)), nrm);
  }
}

/** A hanging strand. */
export function trail(S: Piece, p: V, L: number) {
  const H = S.W.cells[Leaf.Hedge]!, v = VINE, R = S.R, n = Math.max(2, Math.round(L / 0.22)), sway = jit(R, 0.15);
  for (let i = 0; i < n; i++) {
    const t = i / n, q = add(lift(p, -L * t), sway, t), a = R.r(0, 6.28), d = dirOf(a, 0.2);
    sprig(S, H[R.pick(v.cells)]!, q, d, 0.34 * (1 - t * 0.5), v.tone, 0.9 - t * 0.2, () => norm(add(d, UP, 0.4)));
  }
}

/** Clipped mound with a solid leafy heart. */
export function mound(S: Piece, o: V, r: number, h: number, kind = 'murraya', tone: V = [1.05, 1.12, 0.95]) {
  const H = S.W.cells[Leaf.Hedge]!, g = S.g, R = S.R, core = H[`core.${kind}`]!, [u0, v0, u1, v1] = core.rect;
  const nu = 10, nv = 4, ph = R.r(0, 6), k = R.r(0.9, 1.1);
  const P = (i: number, j: number): V => {
    const a = (i / nu) * 6.2832, th = (j / nv) * 1.75, l = 1 + 0.07 * Math.sin(a * 3 + ph);
    return [o[0] + Math.sin(th) * Math.cos(a) * r * l, o[1] + Math.cos(th) * h - 0.03, o[2] + Math.sin(th) * Math.sin(a) * r * l];
  };
  const nrm = (p: V) => norm([(p[0] - o[0]) / (r * r), (p[1] - o[1] + 0.1) / (h * h), (p[2] - o[2]) / (r * r)]);
  const ao = (p: V) => 0.4 + 0.6 * Math.min(1, Math.max(0, (p[1] - o[1]) / h));
  const ins = (t: number, a: number, b: number) => a + (b - a) * (0.08 + 0.84 * t);
  g.use(core.layer, mul(tone, 0.75 * k));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const b = g.count, a0 = R.r(0, 0.5), b0 = R.r(0, 0.5);
    for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) { const p = P(i + di, j + dj); g.vert(p, nrm(p), ins(a0 + di * 0.5, u0, u1), ins(b0 + dj * 0.5, v0, v1), ao(p)); }
    g.grid(b, 2, 2);
  }
  const n = Math.round(14 + r * 14);
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / n) * 1.05, a = i * 2.4 + ph, q = Math.sqrt(Math.max(0, 1 - y * y));
    const p: V = [o[0] + Math.cos(a) * q * r, o[1] + y * h, o[2] + Math.sin(a) * q * r], nn = nrm(p);
    const d = norm(add(sideOf(a + R.r(-1, 1)), UP, 0.4)), cell = H[`${kind}${i % 2}`]!, s = Math.min(0.5, 0.3 + r * 0.25);
    g.c = mul(tone, k * R.r(0.95, 1.2));
    g.card(cell, add(p, d, -s * (0.5 - cell.pivot[1])), d, norm(add(nn, jit(R, 0.4))), s, nrm, ao(p), ao(p));
  }
}
