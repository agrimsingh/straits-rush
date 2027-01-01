// Second atlas (hero-c/city): coloured bed planting, large leaves, bracts, tufts and mulch.
import { Rng, add, madd, mix, mul, norm, rotate, type V3 } from '../../../core/build';
import { HIGH_ROWS, growHigh } from './high';
import { HEAD_BOX, RECIPES, head, jit, shoot, tilt, tuft, type Cell, type Leaf, type Recipe, type Shoot } from './shoots';

const fl = (base: Recipe, col: V3, p = base.flower!.p): Recipe => ({ ...base, flower: { ...base.flower!, col, p } });
export const CITY: Record<string, Recipe> = {
  // Murraya in flower: sparse small white stars.
  murrayaW: fl({ ...RECIPES.murraya, flower: { col: [1, 1, 1], size: 0.013, n: 5, rad: 0.016, p: 0.06 } }, [0.5, 0.49, 0.45]),
  deep: { ...RECIPES.ixora, L: 0.05, wide: 0.85, col: [0.034, 0.072, 0.031], young: [0.055, 0.1, 0.034], gap: 0.019, twigs: 12, flower: undefined },
  gold: { ...RECIPES.duranta, col: [0.088, 0.135, 0.032], young: [0.13, 0.175, 0.038], youngP: 0.25 },
  purple: { ...RECIPES.ixora, kinds: ['lance', 'clean'], L: 0.042, wide: 0.9, col: [0.075, 0.026, 0.028], young: [0.12, 0.04, 0.04], youngP: 0.2, oldP: 0, gap: 0.017, twigs: 13, twig: [0.09, 0.05, 0.035], flower: undefined },
  ixR: fl(RECIPES.ixora, [0.55, 0.015, 0.06], 0.22),
  ixO: fl(RECIPES.ixora, [0.52, 0.2, 0.05], 0.22),
  ixP: fl(RECIPES.ixora, [0.5, 0.2, 0.25], 0.22),
  // Broadleaf shrub: large ovate leaves in a loose crown.
  broad: { ...RECIPES.boug, kinds: ['clean', 'broad'], L: 0.085, wide: 1.05, col: [0.046, 0.098, 0.024], young: [0.08, 0.135, 0.03], gap: 0.03, twigs: 9, len: 0.34, tr: 0.55, flower: undefined },
};

/** Single large leaves: scan group, length, colour, width factor, pivot height in the scan. */
export const BLADES: Record<string, { kind: string; pick: number; L: number; col: V3; wide: number; piv: number; tr: number }> = {
  split0: { kind: 'split', pick: 0, L: 0.8, col: [0.04, 0.085, 0.028], wide: 1, piv: 0.12, tr: 0.8 },
  split1: { kind: 'split', pick: 0.9, L: 0.8, col: [0.045, 0.09, 0.03], wide: 1, piv: 0.12, tr: 0.8 },
  alo0: { kind: 'alocasia', pick: 0, L: 0.85, col: [0.05, 0.1, 0.03], wide: 1.1, piv: 0.36, tr: 0.8 },
  alo1: { kind: 'alocasia', pick: 0.9, L: 0.85, col: [0.055, 0.105, 0.032], wide: 1.1, piv: 0.24, tr: 0.8 },
  heart0: { kind: 'heart', pick: 0, L: 0.6, col: [0.042, 0.085, 0.03], wide: 1.1, piv: 0.37, tr: 0.8 },
  heart1: { kind: 'heart', pick: 0.9, L: 0.6, col: [0.045, 0.09, 0.03], wide: 1.15, piv: 0.24, tr: 0.8 },
  lime: { kind: 'heart', pick: 0, L: 0.4, col: [0.14, 0.21, 0.035], wide: 1.1, piv: 0.37, tr: 0.8 },
  paddle0: { kind: 'paddle', pick: 0, L: 0.52, col: [0.072, 0.14, 0.02], wide: 1, piv: 0, tr: 0.6 },
  paddle1: { kind: 'paddle', pick: 0.9, L: 0.52, col: [0.078, 0.148, 0.022], wide: 1, piv: 0, tr: 0.6 },
  ti: { kind: 'ti', pick: 0, L: 0.3, col: [0.056, 0.018, 0.021], wide: 0.78, piv: 0, tr: 0.3 },
  fern: { kind: 'fern', pick: 0, L: 0.75, col: [0.07, 0.14, 0.022], wide: 1, piv: 0, tr: 0.8 },
  fern1: { kind: 'fern', pick: 0.9, L: 0.75, col: [0.064, 0.13, 0.024], wide: 1, piv: 0, tr: 0.8 },
  // Strap-leaved clump plant, after spider lily and crinum.
  strap: { kind: 'strap', pick: 0, L: 0.6, col: [0.062, 0.125, 0.03], wide: 0.75, piv: 0, tr: 0.7 },
};
const BRACT: V3[] = [[0.64, 0.15, 0.006], [0.6, 0.06, 0.045]];

type Row = [name: string, kind: string, type: string, w: number, h: number, o?: Partial<Cell>];
const rows: Row[] = [];
for (const t of Object.keys(CITY)) {
  if (!t.startsWith('ix')) rows.push([t + '0', 'shoot', t, 288, 288, { sheet: 1 }]);
  rows.push([`lod-cluster.${t}0`, 'lod', t, 208, 208, { sheet: 1, match: t + '0' }]);
  if (t.startsWith('ix')) rows.push([`head.${t}`, 'head', t, 160, 160, { box: HEAD_BOX }]);
}
rows.push(['core.purple', 'core', 'purple', 256, 256, { sheet: 1 }]);
const big: Record<string, [number, number]> = { split0: [416, 480], split1: [352, 416], alo0: [368, 480], alo1: [320, 400], heart0: [304, 368], heart1: [272, 336], lime: [192, 240], paddle0: [128, 448], paddle1: [112, 416], ti: [80, 320], fern: [144, 512], fern1: [128, 448], strap: [64, 320] };
for (const [k, [w, h]] of Object.entries(big)) rows.push([k, 'blade', k, w, h]);
rows.push(['bract0', 'bract', '', 192, 192], ['bract1', 'bract', '', 192, 192, { v: 1 }]);
rows.push(['spathe0', 'spathe', '', 64, 192], ['spathe1', 'spathe', '', 64, 192, { v: 1 }]);
rows.push(['tube0', 'spathe', 'tube', 48, 160], ['tube1', 'spathe', 'tube', 48, 160, { v: 1 }]);
rows.push(...HIGH_ROWS);
rows.push(['turf0', 'turf', '', 320, 224], ['turf1', 'turf', '', 288, 208, { v: 1 }]);
rows.push(['spray', 'turf', 'spray', 160, 288]);
rows.push(['mulch', 'mulch', '', 256, 256, { box: 0.5 }]);
rows.push(['lod-cluster.heli0', 'stand', '', 192, 288], ['lod-cluster.heli1', 'stand', '', 192, 288, { v: 1 }]);
for (const k of ['split0', 'alo0', 'heart0', 'lime', 'ti', 'fern', 'strap']) rows.push([`lod-cluster.${k}`, 'clump', k, k === 'fern' ? 320 : 224, k === 'fern' ? 224 : 192]);

export const CITY_CELLS: Cell[] = (() => {
  const step = 16, sky = new Array(2048 / step).fill(0);
  return rows.slice().sort((a, b) => Math.max(b[3], b[4]) - Math.max(a[3], a[4])).map(([name, kind, type, w, h, o]) => {
    const k = w / step; let best = 0, by = 1e9;
    for (let x = 0; x + k <= sky.length; x++) { const y = Math.max(...sky.slice(x, x + k)); if (y < by) { by = y; best = x; } }
    if (by + h > 2048) throw new Error('atlas full at ' + name);
    for (let i = 0; i < k; i++) sky[best + i] = by + h;
    return { name, kind, type, v: 0, rect: [best * step, by, w, h] as Cell['rect'], sheet: 2, ...o };
  });
})();

const Z: V3 = [0, 0, 1], Y: V3 = [0, 1, 0];
const leaf = (S: Shoot, o: Partial<Leaf> & Pick<Leaf, 'at' | 'd' | 'L' | 'kind' | 'col'>) => S.leaves.push({ n: Z, pick: 0, bend: 0, cup: 0.2, tr: 0.6, wide: 1, ...o });
const blade = (S: Shoot, k: string, at: V3, d: V3, n: V3, L: number, col?: V3, o: Partial<Leaf> = {}) => {
  const B = BLADES[k];
  leaf(S, { at: madd(at, d, -B.piv * L), d, n, L, kind: B.kind, pick: B.pick, col: col ?? B.col, wide: B.wide, tr: B.tr, fine: true, ...o });
};

/** Heliconia psittacorum: two narrow bracts opening from one point around a fan of slim dark-tipped florets. */
function bract(S: Shoot, v: number, at: V3, L: number, r: Rng) {
  const col = BRACT[v], p = madd(at, Y, L * 0.1);
  S.twigs.push({ pts: [at, p], r0: L * 0.03, r1: L * 0.03, col: mix(col, [0.2, 0.2, 0.05], 0.4) });
  for (const [a, k] of [[-0.95, 1], [0.75, 0.85]]) leaf(S, { at: add(p, [0, 0, -0.01]), d: rotate(Y, Z, a), L: L * k, kind: 'bract', col: jit(col, r, 0.08, 0.05), wide: 0.6, cup: 0.5, fine: true, tr: 0.3 });
  for (let k = 0; k < 7; k++) leaf(S, { at: add(p, [0, L * 0.12, 0.02 + k * 0.003]), d: rotate(Y, Z, -0.8 + k * 0.25 + r.gauss() * 0.08), L: L * r.range(0.55, 0.75), kind: 'tube', col: jit(col, r, 0.1, 0.05), wide: 0.8, cup: 0.4, tr: 0.3 });
}

const cache = new Map<string, Shoot>();
export function growCity(name: string): Shoot {
  const hit = cache.get(name); if (hit) return hit;
  const c = CITY_CELLS.find((q) => q.name === name)!, r = new Rng('hero-c/city/' + name), S: Shoot = { leaves: [], twigs: [] };
  const R = CITY[c.type];
  if (/^(tuft|sprig|leaf|petal|blade)\./.test(name)) growHigh(c, S, r, CITY);
  else if (c.kind === 'shoot') {
    shoot(S, R, [0, 0, 0], norm([r.gauss() * 0.1, 1, 0]), Z, R.len, r);
    tuft(S, R, r, 1, 1);
  } else if (c.kind === 'head') head(S, R, r);
  else if (c.kind === 'spathe') leaf(S, { at: [0, 0, 0], d: Y, L: 0.14, kind: c.type || 'bract', col: BRACT[c.v], wide: c.type ? 0.7 : 0.9, cup: 0.3, fine: true, tr: 0.3 });
  else if (c.kind === 'lod' || c.kind === 'core') {
    const core = c.kind === 'core', rad = core ? 0.34 : 0.3, n = core ? 44 : 30;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4, e = Math.sqrt((i + 0.5) / n) * rad;
      const at: V3 = [Math.cos(a) * e, Math.sin(a) * e * 0.9 - 0.1, -e * 0.3 + r.range(-0.08, 0.08)];
      const d = norm([Math.cos(a) * 0.8 + r.gauss() * 0.4, 0.8 + Math.sin(a) * 0.5, r.gauss() * 0.2]);
      shoot(S, R, madd(at, d, -0.12), d, tilt(Z, r, 0.4), R.len * 1.05, r, { k: R.L < 0.03 ? 1.8 : 1.4, twigs: Math.round(R.twigs * 0.7), flowers: core ? 0 : 0.3 });
    }
  } else if (c.kind === 'blade') {
    const B = BLADES[c.type];
    blade(S, c.type, [0, 0, 0], Y, Z, B.L, undefined, { cup: 0.12 });
  } else if (c.kind === 'bract') bract(S, c.v, [0, 0, 0], 0.34, r);
  else if (c.kind === 'turf' && c.type === 'spray') {
    // A fan of grass blades from one foot, bent over an arc in the mesh.
    for (let i = 0; i < 22; i++) {
      const a = ((i + r.next()) / 22 - 0.5) * 0.8, col = jit([0.064, 0.122, 0.028], r, 0.22, 0.08);
      leaf(S, { at: [r.range(-0.03, 0.03), 0, r.range(-0.02, 0.02)], d: rotate(Y, Z, a), n: tilt(Z, r, 0.5), L: r.range(0.3, 0.45) * (1 - Math.abs(a) * 0.6), kind: 'strap', col, wide: 0.2, tr: 0.7 });
    }
  } else if (c.kind === 'turf') {
    // A fountain of arching blades seen from the side.
    for (let i = 0; i < 240; i++) {
      const x = r.gauss() * 0.06, s = r.chance(0.5) ? 1 : -1, a = s * r.range(0.05, 1.0);
      const col: V3 = c.v && r.chance(0.2) ? [0.17, 0.2, 0.1] : r.chance(0.04) ? [0.15, 0.12, 0.06] : jit(c.v ? [0.058, 0.115, 0.03] : [0.066, 0.125, 0.028], r, 0.25, 0.08);
      // Facing inward and toward the viewer, so the blade arches outward.
      leaf(S, { at: [x, 0, r.range(-0.08, 0.08)], d: rotate(Y, Z, a), n: norm([s, 0.3, r.range(0.3, 0.9)]), L: r.range(0.28, 0.5), kind: 'strap', col, wide: 0.26, bend: r.range(0.5, 1.1), tr: 0.7 });
    }
  } else if (c.kind === 'mulch') {
    leaf(S, { at: [0, -0.6, 0], d: Y, L: 1.2, kind: 'mulch', col: [0.058, 0.042, 0.031], cup: 0, tr: 0.04 });
  } else if (c.kind === 'stand') {
    for (let i = 0; i < 9; i++) {
      const x = r.range(-0.25, 0.25), top: V3 = [x * 1.3, r.range(0.6, 1.05), r.range(-0.2, 0.2)];
      S.twigs.push({ pts: [[x, 0, top[2]], top], r0: 0.012, r1: 0.008, col: [0.06, 0.09, 0.03] });
      for (let k = 0; k < 5; k++) blade(S, 'paddle' + (k % 2), mix([x, 0, top[2]], top, 0.25 + k * 0.17), rotate(Y, Z, (k % 2 ? 1 : -1) * r.range(0.25, 0.9)), tilt(Z, r, 0.8), 0.48, jit(BLADES.paddle0.col, r), { wide: 1.1 });
      if (i % 3 === 0) bract(S, c.v, add(top, [0, 0.08, 0.3]), 0.28, r);
    }
  } else if (c.kind === 'clump') {
    const B = BLADES[c.type], n = c.type === 'fern' ? 44 : c.type === 'ti' || c.type === 'strap' ? 30 : 18;
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5) * 2.6 + r.gauss() * 0.1, d = rotate(Y, Z, a);
      const reach = c.type === 'fern' || c.type === 'strap' ? 0.05 : B.L * r.range(0.5, 0.9) * (1 - Math.abs(a) * 0.3);
      const at = add(mul(d, reach), [0, 0.1, r.range(-0.2, 0.2)]);
      if (reach > 0.1) S.twigs.push({ pts: [[0, 0, at[2]], at], r0: 0.012, r1: 0.008, col: [0.06, 0.09, 0.03] });
      if (c.type === 'fern' || c.type === 'strap') {
        const s = a > 0 ? 1 : -1, up = rotate(Y, Z, a * 0.75);
        blade(S, c.type, add(at, [r.gauss() * 0.08, -0.1, 0]), up, norm([s, 0.2, r.range(0.4, 1)]), B.L * r.range(0.7, 1.1), jit(B.col, r, 0.15, 0.06), { bend: r.range(0.5, 1.0), wide: B.wide * 1.2, fine: false });
        continue;
      }
      blade(S, c.type, at, norm(add(d, [0, -0.5, 0])), tilt(Z, r, 0.9), B.L * r.range(0.85, 1.1), jit(B.col, r, 0.12, 0.06));
    }
  }
  cache.set(name, S);
  return S;
}
