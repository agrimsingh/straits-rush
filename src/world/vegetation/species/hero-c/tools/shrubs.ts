// Third atlas (hero-c/shrubs): ti cultivars, flowering ixora and bougainvillea, groundcover, ferns and grasses.
import { Rng, madd, mix, mul, norm, rotate, type V3 } from '../../../core/build';
import { HEAD_BOX, RECIPES, along, blooming, head, jit, path, shoot, tilt, tuft, type Cell, type Leaf, type Recipe, type Shoot } from './shoots';

const fl = (base: Recipe, col: V3, p: number): Recipe => ({ ...base, flower: { ...base.flower!, col, p } });
const IX: Recipe = { ...RECIPES.ixora, L: 0.068, wide: 0.85, col: [0.058, 0.125, 0.014], young: [0.095, 0.165, 0.018] }, BG: Recipe = { ...RECIPES.boug, col: [0.054, 0.118, 0.022], young: [0.082, 0.15, 0.026] };
export const SHRUBS: Record<string, Recipe> = {
  ix0: fl(IX, [0.55, 0.015, 0.06], 0.24), ix1: fl(IX, [0.54, 0.2, 0.05], 0.24), ix2: fl(IX, [0.52, 0.2, 0.25], 0.24),
  ixL: { ...IX, flower: undefined },
  bg0: blooming(BG, [0.5, 0.12, 0.38], 0.5), bg1: blooming(BG, [0.5, 0.18, 0.08], 0.42), bg2: blooming(BG, [0.42, 0.4, 0.36], 0.36),
  // Muted pink for the drapes on bridges.
  bgD: blooming(BG, [0.42, 0.15, 0.27], 0.4),
  bgL: { ...BG, flower: undefined },
};
// Syzygium for the tall hedge: glossy opposite leaves, with a red-bronze flush of new growth.
const SYZ: Recipe = { ...IX, L: 0.055, wide: 0.85, col: [0.05, 0.098, 0.024], young: [0.1, 0.15, 0.028], youngP: 0.15, gap: 0.02, twigs: 12, flower: undefined };
SHRUBS.syL = SYZ;
SHRUBS.syR = { ...SYZ, young: [0.26, 0.08, 0.04], youngP: 0.25 };
export const TI_COL: V3[] = [[0.05, 0.02, 0.02], [0.068, 0.047, 0.032], [0.048, 0.095, 0.03]];
const FERN: V3 = [0.085, 0.175, 0.014];
const TURF: V3 = [0.05, 0.096, 0.035], DRY: V3 = [0.15, 0.115, 0.06];
const GRASS: V3[] = [[0.07, 0.034, 0.034], [0.062, 0.1, 0.034]];

type Row = [name: string, kind: string, type: string, w: number, h: number, o?: Partial<Cell>];
const rows: Row[] = [];
for (const t of Object.keys(SHRUBS)) {
  // Near flowers are separate rounded heads, so flowering types need only a head and a far cluster.
  if (t.startsWith('sy')) {
    rows.push([`${t}.s0`, 'shoot', t, 320, 320, { sheet: 1 }], [`lod-cluster.${t}`, 'lod', t, 256, 256, { sheet: 1, match: t + '.s0' }]);
    if (t === 'syL') rows.push([`${t}.s1`, 'shoot', t, 320, 320, { sheet: 1, v: 1 }], [`core.${t}`, 'core', t, 256, 256, { sheet: 1 }]);
    continue;
  }
  if (SHRUBS[t].bracts) rows.push([`head.${t}`, 'head', t, 192, 192], [`${t}.s0`, 'shoot', t, 256, 256, { sheet: 1 }]);
  else if (SHRUBS[t].flower) rows.push([`head.${t}`, 'head', t, 192, 192, { box: HEAD_BOX }]);
  else for (const v of [0, 1]) rows.push([`${t}.s${v}`, 'shoot', t, 352, 352, { sheet: 1, v }]);
  rows.push([`lod-cluster.${t}`, 'lod', t, 256, 256, { sheet: 1, match: SHRUBS[t].flower ? undefined : t + '.s0' }]);
}
for (const v of [0, 1, 2]) {
  rows.push([`ti${v}a`, 'blade', 'ti', 112, 448, { v }], [`ti${v}b`, 'blade', 'ti', 96, 384, { v }]);
  rows.push([`lod-cluster.ti${v}`, 'tihead', 'ti', 192, 320, { v, match: `ti${v}a` }]);
  rows.push([`gc${v}`, 'turf', 'gc', 320, 192, { v }]);
}
rows.push(['gcTop', 'turf', 'gctop', 288, 288, { box: 0.3 }]);
rows.push(['frondA', 'blade', 'fern', 160, 640], ['frondB', 'blade', 'fern', 144, 576, { v: 1 }]);
rows.push(['lod-cluster.frond', 'clump', 'fern', 320, 224, { match: 'frondA' }]);
for (const v of [0, 1]) {
  rows.push([`grass${v}`, 'turf', 'grass', 192, 448, { v }], [`plume${v}`, 'turf', 'plume', 80, 640, { v }]);
  rows.push([`lod-cluster.grass${v}`, 'turf', 'grassfar', 288, 288, { v, match: `grass${v}` }]);
}
rows.push(['bark3', 'stem', '', 96, 192, { sheet: 1 }]);

export const SHRUB_CELLS: Cell[] = (() => {
  const step = 16, sky = new Array(2048 / step).fill(0);
  return rows.slice().sort((a, b) => Math.max(b[3], b[4]) - Math.max(a[3], a[4])).map(([name, kind, type, w, h, o]) => {
    const k = w / step; let best = 0, by = 1e9;
    for (let x = 0; x + k <= sky.length; x++) { const y = Math.max(...sky.slice(x, x + k)); if (y < by) { by = y; best = x; } }
    if (by + h > 2048) throw new Error('atlas full at ' + name);
    for (let i = 0; i < k; i++) sky[best + i] = by + h;
    return { name, kind, type, v: 0, rect: [best * step, by, w, h] as Cell['rect'], sheet: 3, ...o };
  });
})();

const Z: V3 = [0, 0, 1], Y: V3 = [0, 1, 0];
const leaf = (S: Shoot, o: Partial<Leaf> & Pick<Leaf, 'at' | 'd' | 'L' | 'kind' | 'col'>) => S.leaves.push({ n: Z, pick: 0, bend: 0, cup: 0.2, tr: 0.55, wide: 1, ...o });
const floret = (S: Shoot, at: V3, L: number, col: V3, r: Rng) => leaf(S, { at, d: tilt(Y, r, 1), n: tilt(Z, r, 0.6), L, kind: 'floret', col: jit(col, r, 0.15, 0.08), flower: true, tr: 0.6 });

/** A strap blade that leans by `a` and arches over. */
function strap(S: Shoot, r: Rng, at: V3, a: number, L: number, kind: string, col: V3, wide: number, arch: number) {
  leaf(S, { at, d: rotate(Y, Z, a), n: norm([Math.sign(a || 1) * 0.8, 0.2, r.range(0.3, 1)]), L, kind, col, wide, bend: arch, cup: 0.3, tr: 0.6, fine: true });
}

function spike(S: Shoot, r: Rng, at: V3, a: number, L: number, v: number, k = 1) {
  const pts = path(at, rotate(Y, Z, a), L, [-a * 0.3, -0.15, 0], r, 8);
  S.twigs.push({ pts, r0: 0.0035, r1: 0.0025, col: GRASS[v] });
  if (v === 0) {
    // Pennisetum: a soft bottlebrush plume.
    for (let i = 0; i < 150; i++) {
      const u = i / 150, [p, d] = along(pts, 0.74 + u * 0.26), l = (0.03 * Math.sin(Math.PI * (0.12 + u * 0.85)) + 0.006) * k;
      const o = norm(madd(r.dir(), d, 0.7));
      S.twigs.push({ pts: [p, madd(p, o, l)], r0: 0.003 * k, r1: 0.002 * k, col: mix([0.12, 0.065, 0.065], [0.2, 0.13, 0.12], r.next() * 0.6 + u * 0.4) });
    }
  } else for (let i = 0; i < 34; i++) floret(S, madd(along(pts, 1 - 0.16 * r.next() ** 1.5)[0], r.dir(), 0.018), 0.022 * k, [0.1, 0.1, 0.36], r);
}

function grassBlades(S: Shoot, r: Rng, v: number, n: number, spread: number, L: number, k = 1) {
  for (let i = 0; i < n; i++) {
    const a = Math.max(-2, Math.min(2, r.gauss())) * spread, kind = v ? (r.chance(0.3) ? 'lime' : 'strap') : 'wine';
    strap(S, r, [r.range(-0.04, 0.04), 0, r.range(-0.06, 0.06)], a, L * r.range(0.65, 1), kind, r.chance(0.05) ? DRY : jit(GRASS[v], r, 0.2, 0.06), (v ? 0.3 : 0.22) * k, r.range(0.05, 0.3));
  }
}

const cache = new Map<string, Shoot>();
export function growShrub(name: string): Shoot {
  const hit = cache.get(name); if (hit) return hit;
  const c = SHRUB_CELLS.find((q) => q.name === name)!, r = new Rng('hero-c/shrubs/' + name), S: Shoot = { leaves: [], twigs: [] }, v = c.v;
  const R = SHRUBS[c.type];
  if (c.kind === 'shoot') {
    shoot(S, R, [0, 0, 0], norm([r.gauss() * 0.1, 1, 0]), Z, R.len, r);
    tuft(S, R, r, v ? -1 : 1, 1);
  } else if (c.kind === 'head') {
    head(S, R, r, c.type.startsWith('bg'));
  } else if (c.kind === 'lod' || c.kind === 'core') {
    const core = c.kind === 'core', n = core ? 44 : 30;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4, e = Math.sqrt((i + 0.5) / n) * (core ? 0.34 : 0.3), at: V3 = [Math.cos(a) * e, Math.sin(a) * e * 0.9 - 0.1, -e * 0.3 + r.range(-0.08, 0.08)];
      const d = norm([Math.cos(a) * 0.8 + r.gauss() * 0.4, 0.8 + Math.sin(a) * 0.5, r.gauss() * 0.2]);
      shoot(S, R, madd(at, d, -0.12), d, tilt(Z, r, 0.4), R.len * 1.05, r, { k: 1.35, twigs: Math.round(R.twigs * 0.7), flowers: R.bracts ? 0.9 : 0.8 });
    }
  } else if (c.kind === 'blade' && c.type === 'ti') leaf(S, { at: [0, 0, 0], d: Y, L: 0.45, kind: 'ti' + v, pick: name.endsWith('b') ? 0.9 : 0, col: TI_COL[v], wide: 0.8, cup: 0.12, fine: true, tr: 0.3 });
  else if (c.kind === 'blade') leaf(S, { at: [0, 0, 0], d: Y, L: 0.85, kind: 'fern', pick: v ? 0.9 : 0, col: FERN, wide: 1.1, cup: 0.1, tr: 0.55, fine: true });
  else if (c.kind === 'tihead') {
    S.twigs.push({ pts: [[0, 0, 0], [0.01, 1.0, 0]], r0: 0.016, r1: 0.012, col: [0.1, 0.09, 0.075] });
    for (let i = 0; i < 26; i++) {
      const u = i / 25, s = i % 2 ? 1 : -1;
      leaf(S, { at: [0, 1.0 - u * 0.4, r.range(-0.1, 0.1)], d: rotate(Y, Z, s * (0.2 + u * 1.5 + r.gauss() * 0.15)), n: tilt(Z, r, 0.9), L: 0.4 * r.range(0.8, 1.1), kind: 'ti' + v, pick: r.next(), col: jit(TI_COL[v], r, 0.15, 0.05), wide: 0.85, bend: 0.6 });
    }
  } else if (c.kind === 'clump') {
    for (let i = 0; i < 40; i++) {
      const a = (i / 39 - 0.5) * 2.7 + r.gauss() * 0.1;
      leaf(S, { at: [r.gauss() * 0.04, 0.03, r.range(-0.2, 0.2)], d: rotate(Y, Z, a * 0.8), n: norm([Math.sign(a) * 0.8, 0.3, 0.6]), L: r.range(0.6, 0.85), kind: 'fern', pick: r.next(), col: jit(FERN, r, 0.15, 0.06), wide: 1.3, bend: 0.5 + Math.abs(a) * 0.5, tr: 0.65 });
    }
  } else if (c.type === 'gc') {
    for (let i = 0; i < 280; i++) {
      const x = r.range(-0.17, 0.17), a = -x * 1.2 + r.range(-0.5, 0.5);
      strap(S, r, [x, 0, r.range(-0.06, 0.06)], a, r.range(0.22, 0.36), v === 2 && r.chance(0.75) ? 'variegated' : 'strap', r.chance(0.05) ? DRY : jit(TURF, r, 0.25, 0.08), 0.36, r.range(0.1, 0.6));
    }
    if (v === 1) for (let i = 0; i < 3; i++) {
      const x = -0.1 + i * 0.1 + r.gauss() * 0.01, top: V3 = [x + r.gauss() * 0.02, r.range(0.28, 0.36), 0.1];
      S.twigs.push({ pts: [[x, 0, 0.1], top], r0: 0.003, r1: 0.002, col: [0.07, 0.08, 0.04] });
      for (let k = 0; k < 36; k++) floret(S, [top[0] + r.gauss() * 0.007, top[1] - r.range(0, 0.11), 0.12], 0.012, [0.2, 0.15, 0.32], r);
    }
  } else if (c.type === 'gctop') {
    // Seen from above: a rosette of blades, used as a low mat that closes gaps.
    for (let i = 0; i < 260; i++) {
      const a = r.range(0, 6.283), d: V3 = [Math.cos(a), Math.sin(a), 0.1];
      leaf(S, { at: [r.gauss() * 0.05, r.gauss() * 0.05, r.range(-0.05, 0.05)], d: norm(d), n: tilt(Z, r, 0.6), L: r.range(0.14, 0.26), kind: 'strap', col: mul(jit(TURF, r, 0.25, 0.08), 0.85), wide: 0.45, bend: 0.3 });
    }
  } else if (c.type === 'grass') grassBlades(S, r, v, 60, 0.07, 0.9);
  else if (c.type === 'plume') spike(S, r, [0, 0, 0], 0, 0.9, v);
  else if (c.type === 'grassfar') {
    grassBlades(S, r, v, 260, 0.3, 0.95, 1.8);
    for (let i = 0; i < (v ? 5 : 12); i++) spike(S, r, [0, 0, 0.1], r.range(-0.5, 0.5), r.range(0.85, 1.05), v, 1.5);
  }
  cache.set(name, S);
  return S;
}
