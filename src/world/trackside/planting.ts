import { Frame, Geo, P, UP, add, lin, mat, mul, type V3 } from './geo';

const GREENS = [0x3d6a26, 0x4a7530, 0x33602a, 0x5a7a2c].map(lin);

/** Rounded shrub whose outline the leaf shader breaks up. `flower` speckles it with blossom. */
export function shrub(g: Geo, base: V3, r: number, h: number, rand: () => number, flower?: number, fine = false) {
  const m = mat(mul(GREENS[Math.floor(rand() * GREENS.length)]!, 0.8 + rand() * 0.4), { pat: P.leaves, rough: 0.8, c2: flower });
  const f = Frame.at(base, rand() * 6);
  g.lathe(new Frame(f.o, mul(f.x, r), UP, mul(f.z, r * 0.85)), 0, 0, 0, fine ? [[0.5, 0], [0.95, h * 0.35], [1, h * 0.6], [0.65, h * 0.88], [0.01, h]] : [[0.6, 0], [1, h * 0.5], [0.6, h * 0.88], [0.01, h]], m, fine ? 8 : 6);
}

/** Spiky tropical plant: a rosette of arching blades. */
export function frond(g: Geo, base: V3, size: number, rand: () => number, n = 5) {
  const m = mat(mul(lin(0x4f7a2a), 0.8 + rand() * 0.5), { pat: P.foliage, rough: 0.7 });
  const a0 = rand() * 6;
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * 6.283, d: V3 = [Math.cos(a), 0, Math.sin(a)], w: V3 = [-d[2] * 0.16 * size, 0, d[0] * 0.16 * size];
    const mid = add(add(base, d, 0.3 * size), UP, 0.75 * size), tip = add(add(base, d, 0.8 * size), UP, (0.55 + rand() * 0.4) * size);
    const l = add(mid, w, 1), r = add(mid, w, -1), k = g.count;
    for (const [p, ao] of [[base, 0.5], [l, 0.8], [tip, 1], [r, 0.8]] as [V3, number][]) g.vert(p, UP, p[0] + p[2], p[1], m, ao);
    g.idx.push(k, k + 1, k + 2, k, k + 2, k + 3, k, k + 2, k + 1, k, k + 3, k + 2);
  }
}
