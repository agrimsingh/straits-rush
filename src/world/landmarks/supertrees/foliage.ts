// Modelled planting for the trunks: bromeliad rosettes, hanging ferns, trailing vines and leaf masses.
import type { Surface } from '../_kit/kit';
import { TILE, tileUv } from './atlas';
import { sf } from './look';
import { cross, norm, type Emit, type P3 } from './mesh';
import type { Cluster } from './sites';

export interface Planting {
  /** Average colour of the backing and of its drifts. */
  base: number; drift: number;
  leaf: Surface[]; heart: Surface[];
  /** Tints for textured cards; the first is the most common. */
  card: Surface[];
  /** Atlas tiles for the four species drifts. */
  tiles: readonly number[];
  /** Share of the atlas colour kept on the backing (0 = recoloured to `base`). */
  keep: number;
}

const T = TILE;
// Card tints are stored at half strength; 0xbcbcbc is neutral.
const PAL: Record<Cluster, { base: number; drift: number; leaf: number[]; heart: number[]; tint: number[]; tiles: number[]; keep: number }[]> = {
  grove: [
    { base: 0x3e4a2c, drift: 0x5a4036, leaf: [0x4e6234, 0x62703a, 0x6e4a44], heart: [0x7e4a44, 0x8a6a44], tint: [0xbcbcbc, 0xc4b4ac, 0xb4bcae], tiles: [T.fine, T.mixed, T.ferns, T.plum], keep: 0.6 },
    { base: 0x42482c, drift: 0x62423e, leaf: [0x4c6034, 0x70484a, 0x5c6e3a], heart: [0x86504a, 0x7a4c5c], tint: [0xbcbcbc, 0xccb0aa, 0xb6bab0], tiles: [T.fine, T.mixed, T.lime, T.plum], keep: 0.6 },
    { base: 0x3e4c2c, drift: 0x5c6034, leaf: [0x526a36, 0x68743c, 0x6a5050], heart: [0x8a7c48, 0x864c54], tint: [0xbcbcbc, 0xc6bea8, 0xb2bcae], tiles: [T.mixed, T.fine, T.ferns, T.lime], keep: 0.6 },
  ],
  golden: [{ base: 0x5a5a32, drift: 0x726a3e, leaf: [0x6c6c40, 0x847a48, 0x7a5e40], heart: [0x9c8648, 0x986c40], tint: [0xc0bcb0, 0xc4b8a8], tiles: [T.gold, T.lime, T.gold, T.fine], keep: 0.5 }],
  silver: [{ base: 0x4c5840, drift: 0x66705e, leaf: [0x6a7464, 0x7c8476, 0x5c6652], heart: [0x8a7e88, 0x969c8c], tint: [0xbcbcbc, 0xc0c0bc], tiles: [T.silver, T.fine, T.silver, T.ferns], keep: 0.4 }],
};

const cache = new Map<string, Planting>();
export function planting(c: Cluster, i: number): Planting {
  const list = PAL[c], k = i % list.length, key = c + k;
  let p = cache.get(key);
  if (!p) {
    const q = list[k], mk = (role: 'leaf' | 'card', r: number) => (color: number) => sf(role, { color, roughness: r, variation: 0, relief: 0, grime: 0, bake: { density: 0, opacity: role === 'card' ? 0.35 : 0.7 } });
    p = { base: q.base, drift: q.drift, leaf: q.leaf.map(mk('leaf', 0.7)), heart: q.heart.map(mk('leaf', 0.7)), card: q.tint.map(mk('card', 0.85)), tiles: q.tiles, keep: q.keep };
    cache.set(key, p);
  }
  return p;
}

const cardOf = (P: Planting, R: () => number) => P.card[R() < 0.5 ? 0 : 1 + Math.floor(R() * (P.card.length - 1))];
const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
const uvOf = (t: number, flip = false): [number, number, number, number] => {
  const a = tileUv(t, 0, 0), b = tileUv(t, 1, 1);
  return flip ? [b[0], a[0], a[1], b[1]] : [a[0], b[0], a[1], b[1]];
};
const UV = Array.from({ length: 16 }, (_, i) => uvOf(i));
const UVF = Array.from({ length: 16 }, (_, i) => uvOf(i, true));

/** Frame on the trunk: outward normal n, tangent t. */
interface F { p: P3; n: P3; t: P3 }
export const frame = (a: number, r: number, y: number): F => {
  const c = Math.cos(a), s = -Math.sin(a);
  return { p: [c * r, y, s * r], n: [c, 0, s], t: [-s, 0, c] };
};
const dir = (f: F, an: number, out: number): P3 => [f.t[0] * Math.cos(an) + f.n[0] * out, Math.sin(an), f.t[2] * Math.cos(an) + f.n[2] * out];

/** Bromeliad: two whorls of arched, channelled leaves around a coloured heart. */
export function rosette(e: Emit, R: () => number, P: Planting, f: F, size: number, fine: boolean) {
  const outer = P.leaf[Math.floor(R() * P.leaf.length)], heart = P.heart[Math.floor(R() * P.heart.length)];
  const nOut = fine ? 11 : 7, spin = R() * 6.28;
  const whorl = (n: number, len: number, out: number, droop: number, off: number) => {
    for (let i = 0; i < n; i++) {
      const an = spin + off + (i / n) * 6.283 + (R() - 0.5) * 0.3, l = len * (0.8 + 0.35 * R());
      const d = dir(f, an, 0), side = norm(...cross(d, f.n));
      const at = (s: number, o: number): P3 => { const q = add(add(f.p, d, s * l), f.n, o * l); q[1] -= droop * s * s * l; return q; };
      const pts = fine ? [at(0.05, 0), at(0.4, out * 0.7), at(0.75, out), at(1, out * 0.95)] : [at(0.05, 0), at(0.55, out * 0.85), at(1, out)];
      const w = l * 0.13;
      const ws = fine ? [0.7, 1, 0.7, 0.05] : [0.8, 1, 0.05];
      e.ribbon(pts, ws.map((k) => mul(side, w * k)), (j) => norm(...add(add(f.n, d, 0.5 - j * 0.1), [0, 0.4, 0])), [0, 1, 0, 1], 0.45, 1, fine ? w * 0.45 : 0);
    }
  };
  e.use(outer); whorl(nOut, size, 0.55, 0.25, 0);
  if (fine) { e.use(R() < 0.6 ? heart : outer); whorl(6, size * 0.62, 0.95, 0.05, 0.4); }
}

/** Fern: arching pinnate fronds that droop down the trunk. */
export function fern(e: Emit, R: () => number, P: Planting, f: F, size: number, n: number) {
  e.use(cardOf(P, R));
  for (let i = 0; i < n; i++) {
    const an = -Math.PI / 2 + ((i / (n - 1)) - 0.5) * 3.6 + (R() - 0.5) * 0.4, l = size * (0.75 + 0.5 * R());
    const d = dir(f, an, 0), side = norm(...cross(d, f.n)), o = 0.35 + 0.3 * R();
    const at = (s: number): P3 => { const q = add(add(f.p, d, s * l), f.n, o * l * Math.sin(s * 2.2)); q[1] -= 0.45 * s * s * l; return q; };
    const w = mul(side, l * 0.17);
    e.ribbon([at(0), at(0.45), at(1)], [w, w, w], () => norm(f.n[0] + d[0] * 0.4, 0.5 + d[1] * 0.3, f.n[2] + d[2] * 0.4), UV[T.fern], 0.55, 1);
  }
}

/** Vine hanging from a point and swinging clear of the trunk. */
export function vine(e: Emit, R: () => number, P: Planting, f: F, len: number, tile: number = T.vine) {
  e.use(cardOf(P, R));
  const w = mul(f.t, len * 0.4), o = 0.2 + 0.25 * R();
  const at = (s: number): P3 => add(add(f.p, f.n, o * (0.4 + s)), [0, -len * s, 0]);
  const u = (R() < 0.5 ? UVF : UV)[tile];
  e.ribbon([at(0), at(0.5), at(1)], [w, w, w], () => norm(f.n[0], 0.3, f.n[2]), [u[0], u[1], u[3], u[2]], 0.7, 1);
}

/** Leaf mass: a card bulging out of the trunk, optionally crossed by a tilted one. */
export function mass(e: Emit, R: () => number, P: Planting, tile: number, f: F, w: number, depth: number, mode: 0 | 1 | 2) {
  e.use(cardOf(P, R));
  const u = (R() < 0.5 ? UVF : UV)[tile];
  const tilt = (R() - 0.5) * 1.1, roll = (R() - 0.5) * 1.2, tone = 0.7 + 0.4 * R();
  const ax = norm(...add(f.t, f.n, tilt));
  const up = add(mul(ax, Math.sin(roll)), [0, Math.cos(roll), 0]), across = add(mul(ax, Math.cos(roll)), [0, -Math.sin(roll), 0]);
  // Masses run taller than wide, following the strips of planting.
  const at = (s: number, o: number): P3 => add(add(f.p, f.n, o), up, s * w * 1.25);
  const side = mul(across, w);
  if (mode === 0) {
    const lean = (R() - 0.5) * 0.5;
    e.ribbon([at(-1, depth - lean), at(1, depth + lean)], [side, side], (j) => norm(f.n[0], (j - 0.5) * up[1] * 0.6 + 0.3, f.n[2]), u, 0.8 * tone, tone);
    return;
  }
  e.ribbon([at(-1, depth * 0.3), at(0, depth), at(1, depth * 0.5)], [side, side, side], (j) => norm(f.n[0] + up[0] * (j - 1) * 0.3, up[1] * (j - 1) * 0.35 + 0.3, f.n[2] + up[2] * (j - 1) * 0.3), u, 0.75 * tone, tone);
  if (mode === 2) {
    const bx = norm(...add(f.n, f.t, (R() < 0.5 ? 1 : -1) * 0.6)), c = add(f.p, f.n, depth * 0.7), s2 = mul(bx, w * 0.8);
    e.ribbon([add(c, [0, -w * 0.8, 0]), add(c, [0, w * 0.8, 0])], [s2, s2], () => norm(f.n[0], 0.3, f.n[2]), u, 0.7, 1);
  }
}

/** Upright epiphyte leaning out from the trunk. */
export function spray(e: Emit, R: () => number, P: Planting, tile: number, f: F, s: number) {
  e.use(cardOf(P, R));
  const ax = norm(...add(f.t, f.n, (R() - 0.5) * 1.4)), w = mul(ax, s);
  e.ribbon([add(f.p, [0, -s * 0.6, 0]), add(add(f.p, f.n, s * 0.8), [0, s * 1.2, 0])], [w, w], () => norm(f.n[0], 0.5, f.n[2]), (R() < 0.5 ? UVF : UV)[tile], 0.65, 1);
}
