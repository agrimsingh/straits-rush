// Extra cells in the city atlas for the high-tier beds and hedges: rosettes seen from above for domed tufts,
// short sprigs, single leaves and flower patches. Everything else is shared with the medium models.
import { Rng, anyPerp, cross, madd, mul, norm, type V3 } from '../../../core/build';
import { RECIPES, aged, along, jit, tilt, twig, type Cell, type Leaf, type Recipe, type Shoot } from './shoots';

/** Palette that stands in for each recipe of the medium beds and hedges. */
export const PALETTE: Record<string, string> = { murraya: 'green', murrayaW: 'green', deep: 'deep', gold: 'gold', purple: 'red', ixR: 'deep', ixO: 'deep', ixP: 'deep', broad: 'broad' };
export const palettes = (C: Record<string, Recipe>): Record<string, Recipe> => ({ green: RECIPES.murraya, deep: C.deep, gold: C.gold, red: C.purple, broad: C.broad });
const BLOOMS = ['ixR', 'ixO', 'ixP', 'murrayaW'];

type Row = [name: string, kind: string, type: string, w: number, h: number, o?: Partial<Cell>];
export const HIGH_ROWS: Row[] = [];
for (const g of ['green', 'deep', 'gold', 'red', 'broad']) {
  HIGH_ROWS.push([`tuft.${g}0`, 'lod', g, 224, 224, { box: 0.16, sheet: 1 }]);
  HIGH_ROWS.push([`sprig.${g}0`, 'twig', g, 128, 176, { sheet: 1 }]);
  if (g !== 'broad') HIGH_ROWS.push([`sprig.${g}1`, 'twig', g, 128, 176, { v: 1, sheet: 1 }]);
  if (g === 'deep' || g === 'red' || g === 'broad') HIGH_ROWS.push([`leaf.${g}0`, 'leaf', g, 80, 128, { sheet: 1 }]);
}
for (const b of BLOOMS) HIGH_ROWS.push([`petal.${b}`, 'petal', b, 96, 96, { box: 0.05, sheet: 1 }]);
HIGH_ROWS.push(['blade.grass', 'leaf', 'grass', 48, 160, { sheet: 1 }]);

const Z: V3 = [0, 0, 1], Y: V3 = [0, 1, 0];
const leaf = (S: Shoot, o: Partial<Leaf> & Pick<Leaf, 'at' | 'd' | 'L' | 'kind' | 'col'>) => S.leaves.push({ n: Z, pick: 0, bend: 0.15, cup: 0.3, tr: 0.45, wide: 1, ...o });

export function growHigh(c: Cell, S: Shoot, r: Rng, C: Record<string, Recipe>) {
  const R = palettes(C)[c.type];
  if (c.kind === 'leaf') {
    if (c.type === 'grass') leaf(S, { at: [0, 0, 0], d: Y, L: 0.2, kind: 'strap', col: [0.052, 0.105, 0.024], bend: 0, cup: 0.1, fine: true, tr: 0.6, wide: 3 });
    else leaf(S, { at: [0, 0, 0], d: Y, L: 0.08, kind: R.kinds[0], pick: 0.1, col: R.col, bend: 0, cup: 0.25, fine: true, tr: R.tr, wide: R.wide });
  } else if (c.kind === 'twig') {
    // A short forked sprig of true-size leaves.
    const Q: Recipe = { ...R, L: c.type === 'green' ? 0.022 : Math.min(0.07, Math.max(R.L, 0.03)), gap: R.gap * (c.type === 'green' ? 0.85 : 1.1), youngP: c.v ? 0.5 : 0.05, spread: R.spread * 1.05 }, L = 0.13 + Q.L;
    const m = twig(S, Q, [0, 0, 0], Y, Z, L, r);
    for (const s of [-1, 1]) for (const t of [0.2, 0.5]) { const [p] = along(m, t + r.next() * 0.12); twig(S, Q, p, norm([s * 0.8, 1, r.gauss() * 0.3]), Z, L * (0.62 - t * 0.5), r); }
  } else if (c.kind === 'lod') {
    // A clump seen from above: short twigs fan out from a dense middle, layered from the inside out.
    const L = c.type === 'green' ? 0.024 : c.type === 'broad' ? 0.07 : Math.max(0.034, Math.min(0.052, R.L * 1.15)), twigs = Math.round(34 * (0.04 / L) ** 1.5), per = 6;
    for (let i = 0; i < twigs; i++) {
      const layer = i / twigs, a = i * 2.4 + r.gauss() * 0.4, reach = (0.15 - L * 0.7) * (1 - layer * 0.45) * (0.88 + 0.14 * Math.sin(a * 4 + c.v * 2));
      const e0 = reach * r.range(0, 0.5), b = a + r.gauss() * 0.7, young = layer > 0.55 && r.chance(R.youngP * 1.6);
      for (let j = 0; j < per; j++) {
        const e = e0 + ((reach - e0) * (j + 0.5)) / per, q = b + (j % 2 ? 1 : -1) * r.range(0.5, 1.1);
        const out: V3 = [Math.cos(b), Math.sin(b), 0], at: V3 = [Math.cos(a) * e0 + out[0] * (e - e0), Math.sin(a) * e0 + out[1] * (e - e0), layer * 0.07 - e * 0.35];
        const d = norm([Math.cos(q), Math.sin(q), r.range(0.1, 0.7)]);
        leaf(S, { at, d, n: tilt(norm(madd(Z, out, e * 5)), r, 0.6), L: L * r.range(0.85, 1.15), kind: r.pick(R.kinds), pick: r.next(), col: aged(jit(young && j > 2 ? R.young : mul(R.col, 0.9 + layer * 0.2), r, 0.22, 0.07), at, 1, 0.006), wide: R.wide * 1.1, tr: R.tr * (0.7 + ((i * 7 + j * 3) % 10) * 0.06) });
      }
    }
  } else if (c.kind === 'petal') {
    const F = C[c.type].flower!, size = Math.max(0.016, F.size * 1.1);
    for (let i = 0; i < 160; i++) {
      const a = i * 2.4, e = Math.sqrt(r.next()) * 0.06, o = norm([Math.cos(a) * e * 8, Math.sin(a) * e * 8, 1]);
      leaf(S, { at: [Math.cos(a) * e, Math.sin(a) * e, (i / 160) * 0.03], d: norm(cross(o, anyPerp(o))), n: tilt(o, r, 0.5), L: size * r.range(0.8, 1.2), kind: 'flower', pick: r.next(), col: jit(F.col, r, 0.18, 0.06), bend: 0, flower: true, tr: 0.3 });
    }
  }
}
