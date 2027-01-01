// High-poly sprays of the source tree. Pure, shared by the texture baker and the tree builder.
// Module frame: origin at the attachment, +Y along the twig, +X sideways, +Z toward the spray's upper side.
import { Rng, anyPerp, cross, dot, madd, mix, norm, rotate, sub, type V3 } from '../../../core/build';

export interface Leaflet { p: V3; d: V3; n: V3; L: number; W: number; col: V3; tex: number; curl: number; obovate?: boolean }
export interface Twig { pts: V3[]; r0: number; r1: number; green: number }
export interface Bough { leaves: Leaflet[]; twigs: Twig[] }
export interface Recipe {
  /** Twig length, side shoots, their opening angle and depth out of plane. */
  len: number; twigs: number; spread: number; thick: number;
  /** Leaf units per metre of shoot, and the bare fraction at the base. */
  fill: number; bare: number;
  leaf: number; width: number; pairs: number; droop: number; young: number;
  /** Leaf arrangement of the later city species; unset keeps the original sprays. */
  form?: 'opposite' | 'alternate' | 'rosette';
  /** Share of leaves turning red or yellow. */
  old?: number;
}

export const UPZ: V3 = [0, 0, 1];
const perp = (d: V3, a: number) => rotate(anyPerp(d), d, a);
const jitter = (r: Rng, d: V3, k: number): V3 => norm(madd(d, r.dir(), Math.abs(r.gauss()) * k + k * 0.3));
const side = (d: V3): V3 => { const s = cross(d, UPZ); return dot(s, s) < 0.04 ? anyPerp(d) : norm(s); };

function curve(r: Rng, o: V3, d: V3, L: number, n: number, lift: number, wob = 0.12) {
  const pts: V3[] = [o];
  let p = o;
  for (let i = 0; i < n; i++) {
    d = norm(madd(jitter(r, d, wob), UPZ, ((lift * (i / n + 0.3)) / n) * 2));
    p = madd(p, d, L / n); pts.push(p);
  }
  return pts;
}
export function along(P: V3[], t: number): { p: V3; d: V3 } {
  const x = Math.max(0, Math.min(0.9999, t)) * (P.length - 1), i = Math.floor(x);
  return { p: mix(P[i], P[i + 1], x - i), d: norm(sub(P[i + 1], P[i])) };
}

function leaflet(b: Bough, r: Rng, R: Recipe, p: V3, d: V3, up: V3, age: number, tone: number, L = R.leaf) {
  const n = norm(madd(madd(up, d, -dot(up, d)), perp(d, r.range(0, 6.28)), Math.abs(r.gauss()) * (R.pairs ? 0.4 : 0.6)));
  const v = tone * (0.75 + r.next() * 0.5);
  let col: V3 = [v * (1 + r.gauss() * 0.06), v, v * (1 + r.gauss() * 0.08)];
  if (r.chance(R.young * (1 - age))) col = [v * 1.3, v * 1.22, v * 0.95];
  else if (r.chance(0.002)) col = [v * 1.6, v * 1.15, v * 0.7];
  if (R.old && r.chance(R.old)) col = r.chance(0.65) ? [v * 3.0, v * 0.55, v * 0.5] : [v * 2.4, v * 1.25, v * 0.55];
  const len = L * r.range(0.8, 1.15);
  const l: Leaflet = { p, d, n, L: len, W: len * R.width, col, tex: r.chance(0.1) ? 4 + r.int(2) : r.int(4), curl: r.range(0.1, 0.35) };
  if (R.form === 'rosette') l.obovate = true;
  b.leaves.push(l);
}

/** Sea almond: a rosette of obovate leaves crowded at an upturned shoot tip. */
function rosette(b: Bough, r: Rng, R: Recipe, o: V3, d: V3, tone: number) {
  const ax = norm(madd(jitter(r, d, 0.3), UPZ, 0.8)), n = Math.round(r.range(6, 9) * R.fill), a0 = r.range(0, 6.28);
  for (let i = 0; i < n; i++) {
    const f = i / n, open = 1.4 - f * 0.8 + r.gauss() * 0.12;
    const dir = norm(madd(madd([0, 0, 0], ax, Math.cos(open)), perp(ax, a0 + i * 2.4), Math.sin(open)));
    leaflet(b, r, R, madd(o, ax, f * 0.04), dir, ax, 1 - f, tone, R.leaf * (1.1 - f * 0.3));
  }
}

/** One paripinnate Khaya leaf: a bare petiole, then well-spaced opposite leaflet pairs. */
function compoundLeaf(b: Bough, r: Rng, R: Recipe, o: V3, d: V3, age: number, tone: number) {
  const pairs = R.pairs + r.int(2), L = R.leaf * (0.8 + pairs * 0.5);
  const P = curve(r, o, d, L, 3, -R.droop * r.range(0.6, 1.4), 0.05);
  b.twigs.push({ pts: P, r0: 0.0015, r1: 0.001, green: 1 });
  const roll = r.gauss() * 0.4;
  for (let i = 0; i < pairs; i++) {
    const t = 0.22 + (0.78 * i) / (pairs - 1), { p, d: T } = along(P, t);
    const S = rotate(side(T), T, roll), N = cross(S, T);
    const ang = i === pairs - 1 ? 0.5 : 1.1 - 0.25 * t;
    for (const s of [-1, 1]) {
      const ld = norm(madd(madd(madd([0, 0, 0], T, Math.cos(ang)), S, s * Math.sin(ang)), N, r.gauss() * 0.2 - 0.1));
      leaflet(b, r, R, p, ld, N, age, tone, R.leaf * (0.85 + 0.2 * t));
    }
  }
}

function clothe(b: Bough, r: Rng, R: Recipe, P: V3[], L: number, from: number, tone: number) {
  if (R.form === 'rosette') {
    const e = along(P, 1); rosette(b, r, R, e.p, e.d, tone);
    if (L > 0.4) { const q = along(P, 0.6); rosette(b, r, R, madd(q.p, UPZ, 0.05), q.d, tone); }
    return;
  }
  let a = r.range(0, 6.28);
  const n = Math.max(2, Math.round(L * (1 - from) * R.fill));
  for (let i = 0; i < n; i++) {
    // Leaves crowd toward the shoot tip.
    const f = 1 - Math.pow(1 - (i + r.next()) / n, 1.35);
    const { p, d } = along(P, from + (1 - from) * f);
    a += (R.form === 'opposite' ? 1.57 : R.form === 'alternate' ? 2.9 : 2.4) + r.gauss() * 0.3;
    const q = perp(d, a), rad = norm([q[0], q[1], q[2] * 0.6 + 0.2]);
    const open = 1.15 - f * 0.7;
    const dir = (s: number) => norm(madd(madd([0, 0, 0], d, Math.cos(open)), rad, s * Math.sin(open)));
    if (R.pairs) compoundLeaf(b, r, R, p, dir(1), 1 - f, tone);
    else if (R.form === 'alternate') leaflet(b, r, R, p, jitter(r, dir(1), 0.25), norm(madd(UPZ, rad, 0.4)), 1 - f, tone);
    else for (const s of [-1, 1]) leaflet(b, r, R, p, jitter(r, dir(s), 0.25), norm(madd(UPZ, rad, s * 0.5)), 1 - f, tone);
  }
}

/** A small spray: a bare length of twig that forks into a few leafy shoots. */
export function makeBough(R: Recipe, seed: string): Bough {
  const r = new Rng(seed), b: Bough = { leaves: [], twigs: [] };
  const main = curve(r, [0, 0, 0], [0, 1, 0.05], R.len, 5, -0.2, 0.08);
  b.twigs.push({ pts: main, r0: 0.0055, r1: 0.002, green: 0 });
  for (let i = 0; i < R.twigs; i++) {
    const t = R.bare * 0.8 + ((0.8 - R.bare * 0.8) * (i + r.next() * 0.6)) / R.twigs, { p, d } = along(main, t);
    const s = i % 2 ? 1 : -1, ang = R.spread * r.range(0.75, 1.2) * (1.15 - t * 0.5);
    const dir = norm([s * Math.sin(ang) + d[0], Math.cos(ang), (r.gauss() * 0.5 + 0.1) * R.thick]);
    const L = R.len * r.range(0.5, 0.7) * (1.2 - t * 0.6);
    const P = curve(r, p, dir, L, 3, -0.15, 0.12);
    b.twigs.push({ pts: P, r0: 0.0035, r1: 0.0018, green: 0.2 });
    const tone = r.range(0.9, 1.1);
    clothe(b, r, R, P, L, 0.2, tone);
    if (!R.pairs) for (let j = 0; j < (R.form === 'rosette' ? 2 : 3); j++) {
      const q = along(P, R.form === 'rosette' ? 0.4 + j * 0.3 : 0.25 + j * 0.2), sd = norm(rotate(q.d, UPZ, (j % 2 ? 1 : -1) * 0.85));
      const Q = curve(r, q.p, norm([sd[0], sd[1], sd[2] + r.gauss() * 0.3]), L * 0.55, 2, -0.2);
      b.twigs.push({ pts: Q, r0: 0.0025, r1: 0.0015, green: 0.3 });
      clothe(b, r, R, Q, L * 0.55, 0.15, tone);
    }
  }
  clothe(b, r, R, main, R.len, R.bare + 0.15, 1);
  return b;
}

/** Several sprays fanned from one branchlet, for the distant LODs. */
export function makeLimb(R: Recipe, seed: string, n: number, fan: number): Bough {
  const r = new Rng(seed), out: Bough = { leaves: [], twigs: [] };
  const main = curve(r, [0, 0, 0], [0, 1, 0], R.len * (0.6 + n * 0.1), 5, -0.1);
  out.twigs.push({ pts: main, r0: 0.006 + n * 0.0015, r1: 0.006, green: 0 });
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, { p } = along(main, 0.15 + 0.85 * f);
    const yaw = (i % 2 ? 1 : -1) * fan * (1.1 - f * 0.9) * r.range(0.6, 1.15), pitch = r.gauss() * 0.4;
    const Y = norm([Math.sin(yaw), Math.cos(yaw), pitch]), X = rotate(norm(cross(Y, UPZ)), Y, r.gauss() * 0.4), Z = cross(X, Y);
    const w = (v: V3): V3 => [X[0] * v[0] + Y[0] * v[1] + Z[0] * v[2], X[1] * v[0] + Y[1] * v[1] + Z[1] * v[2], X[2] * v[0] + Y[2] * v[1] + Z[2] * v[2]];
    const at = (v: V3): V3 => madd(p, w(v), 1);
    const b = makeBough(R, `${seed}/${i}`);
    for (const l of b.leaves) out.leaves.push({ ...l, p: at(l.p), d: w(l.d), n: w(l.n) });
    for (const t of b.twigs) out.twigs.push({ ...t, pts: t.pts.map(at) });
  }
  return out;
}

export interface Module { name: string; recipe: Recipe; limb?: [number, number]; views: number[]; px: number; kind: string }

// Khaya leaflets are 8-17 cm (NParks); Spec.scale in build.ts brings these to about 8 cm.
const K: Recipe = { len: 0.5, twigs: 4, spread: 0.9, thick: 0.6, fill: 42, bare: 0.2, leaf: 0.064, width: 0.46, pairs: 3, droop: 0.5, young: 0.12 };
// Sea apple leaves are 9-25 cm (NParks); these trees are often placed at about 1.2x.
const H: Recipe = { len: 0.45, twigs: 5, spread: 0.95, thick: 0.9, fill: 17, bare: 0.2, leaf: 0.105, width: 0.48, pairs: 0, droop: 0.3, young: 0.14 };

const m = (name: string, kind: string, recipe: Recipe, view: number, limb?: [number, number]): Module => ({ name, kind, recipe, views: [view], px: 512, ...(limb ? { limb } : {}) });
const k = (name: string, o: Partial<Recipe>, view: number, limb?: [number, number]) => m(name, 'mahogany', { ...K, ...o }, view, limb);
const h = (name: string, o: Partial<Recipe>, view: number, limb?: [number, number]) => m(name, 'syzygium', { ...H, ...o }, view, limb);

// Tembusu 5-13 cm, sea almond 8-38 cm (NParks), Hopea 7-14 cm.
const T: Recipe = { len: 0.55, twigs: 6, spread: 1.0, thick: 0.8, fill: 60, bare: 0.18, leaf: 0.07, width: 0.36, pairs: 0, droop: 0.3, young: 0.16, form: 'opposite' };
const A: Recipe = { len: 0.6, twigs: 5, spread: 1.05, thick: 0.7, fill: 0.85, bare: 0.18, leaf: 0.2, width: 0.52, pairs: 0, droop: 0.3, young: 0.1, form: 'rosette', old: 0.012 };
const Y: Recipe = { len: 0.42, twigs: 5, spread: 0.95, thick: 0.8, fill: 100, bare: 0.18, leaf: 0.07, width: 0.42, pairs: 0, droop: 0.3, young: 0.14, form: 'alternate' };
const c = (base: Recipe, kind: string) => (name: string, o: Partial<Recipe>, view: number, limb?: [number, number]): Module => m(name, kind, { ...base, ...o }, view, limb);
const t = c(T, 'tembusu'), a = c(A, 'almond'), y = c(Y, 'hopea');
const half = (...ms: Module[]) => ms.map((q) => ({ ...q, px: 256 }));

/** Near atlas: single sprays for every species. `views` are roll angles of the bake camera about the twig axis: 0 looks down on it, 1.57 from the side. */
export const MODULES: Module[] = [
  k('k0', {}, 0.2), k('k1', { len: 0.55, spread: 1.1 }, -0.4), k('k2', { len: 0.46, twigs: 5 }, 0.5), k('k3', { len: 0.52, droop: 0.9 }, -0.15),
  k('k4', { len: 0.55, twigs: 5, spread: 0.8 }, 0.35),
  h('h0', {}, 0.2), h('h2', { len: 0.42, twigs: 6 }, 0.5), h('h4', { len: 0.48, twigs: 6, spread: 0.85 }, 0.35),
  t('t0', {}, 0.25), t('t2', { len: 0.5, twigs: 7 }, 0.6),
  a('a1', { len: 0.65, spread: 1.2 }, -0.55), a('a2', { len: 0.55, twigs: 6, old: 0.03 }, 0.7),
  y('y0', {}, 0.25), y('y1', { len: 0.46, spread: 1.1 }, -0.5),
  ...half(
    k('ke', { len: 0.6, twigs: 3, fill: 30, bare: 0.3, young: 0.22 }, 0.3), h('he', { len: 0.52, twigs: 3, fill: 13, bare: 0.3, young: 0.22 }, 0.3),
    h('h3', { len: 0.44, thick: 0.9 }, -0.15), t('t1', { len: 0.6, spread: 1.15 }, -0.5), a('a0', {}, 0.3),
    t('te', { len: 0.6, twigs: 4, fill: 45, bare: 0.28, young: 0.24 }, 0.3), a('ae', { len: 0.65, twigs: 3, bare: 0.28 }, 0.4),
    y('ye', { len: 0.48, twigs: 3, fill: 80, bare: 0.28, young: 0.22 }, 0.3),
  ),
];

const K1 = { len: 0.65, twigs: 5, fill: 46, bare: 0.1, leaf: 0.072 }, K2 = { ...K1, len: 0.85, fill: 38, leaf: 0.088 }, K3 = { ...K1, len: 1.05, twigs: 6, fill: 28, leaf: 0.115 };
const H1 = { len: 0.55, twigs: 6, fill: 22, bare: 0.1, leaf: 0.11 }, H2 = { ...H1, len: 0.7, fill: 20, leaf: 0.125 }, H3 = { ...H1, len: 0.85, twigs: 7, fill: 20, leaf: 0.14 };
const T1 = { len: 0.65, fill: 70, bare: 0.05, leaf: 0.08 }, T2 = { len: 0.8, fill: 62, bare: 0.05, leaf: 0.095 }, T3 = { len: 1.0, fill: 50, bare: 0.05, leaf: 0.12 };
const A1 = { len: 0.65, twigs: 6, fill: 1.0, bare: 0.05, leaf: 0.21 }, A2 = { len: 0.8, twigs: 7, fill: 1.1, bare: 0.05, leaf: 0.22 }, A3 = { len: 1.0, twigs: 8, fill: 1.3, bare: 0.05, leaf: 0.24 };
const Y1 = { len: 0.45, twigs: 6, fill: 115, bare: 0.05, leaf: 0.08 }, Y2 = { len: 0.55, twigs: 6, fill: 100, bare: 0.05, leaf: 0.095 };

/** Distant atlas: branchlet clusters for LOD1, LOD2 and LOD3. */
export const FAR_MODULES: Module[] = [
  k('ka0', K1, 0.3, [4, 1.0]), k('ka1', K1, -0.6, [4, 1.2]), k('ka2', K1, 0.8, [5, 1.0]),
  k('kb0', K2, 0.3, [6, 1.1]), k('kb2', K2, 0.9, [6, 1.0]), k('kd0', K3, 0.35, [9, 1.2]),
  h('ha0', H1, 0.3, [4, 1.0]), h('hb0', H2, 0.3, [6, 1.1]),
  t('ta0', T1, 0.3, [5, 1.2]), t('ta1', T1, -0.7, [5, 1.2]), a('aa0', A1, 0.4, [5, 1.2]), a('aa1', A1, -0.7, [5, 1.2]),
  ...half(
    k('kb1', K2, -0.7, [5, 1.2]), k('kd1', K3, -0.8, [9, 1.2]),
    h('ha1', H1, -0.6, [4, 1.2]), h('hb1', H2, -0.7, [5, 1.2]), h('hd0', H3, 0.35, [6, 1.2]), h('hd1', H3, -0.8, [6, 1.2]),
    t('tb0', T2, 0.3, [6, 1.2]), t('tb1', T2, -0.8, [6, 1.2]), t('td0', T3, 0.35, [8, 1.2]),
    a('ab0', A2, 0.35, [6, 1.2]), a('ab1', A2, -0.8, [6, 1.2]), a('ad0', A3, 0.4, [8, 1.2]),
    y('ya0', Y1, 0.3, [4, 1.2]), y('ya1', Y1, -0.7, [4, 1.2]), y('yb0', Y2, 0.3, [5, 1.2]), y('yd0', { ...Y2, len: 0.65, leaf: 0.11 }, -0.6, [6, 1.2]),
  ),
];

export const buildModule = (m: Module) => (m.limb ? makeLimb(m.recipe, m.name, m.limb[0], m.limb[1]) : makeBough(m.recipe, m.name));
/** Camera axes of a view in module space: right and toward-camera. Screen up is +Y. */
export const viewAxes = (a: number): { X: V3; F: V3 } => ({ X: [Math.cos(a), 0, -Math.sin(a)], F: [Math.sin(a), 0, Math.cos(a)] });
