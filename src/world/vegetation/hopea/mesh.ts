/** Trunks, limbs and leaf cards of the grown trees, in the vertex layout the stretch's foliage materials read. */
import * as THREE from 'three';
import { add, cross, dot, len, mul, norm, sub, Rng, UP, type Grown } from './grow';
import type { Look, V3 } from './types';
import type { Ball, Volume } from './volume';

export interface Card { uv: [number, number, number, number]; w: number; h: number; clusters: number; cover: number }
export interface Kit { cards: Record<string, Card[]>; barkTile: number }
type Lit = [number, number, number, number];

const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

export class Soup {
  d: number[] = []; i: number[] = [];
  tint: V3 = [1, 1, 1]; reach = 0;
  constructor(readonly o: V3) {}
  get n() { return this.d.length / 19; }
  v(p: V3, n: V3, t: V3, u: number, v: number, l: Lit) {
    this.d.push(p[0] - this.o[0], p[1] - this.o[1], p[2] - this.o[2], n[0], n[1], n[2], t[0], t[1], t[2], u, v, l[0], l[1], l[2], l[3], this.tint[0], this.tint[1], this.tint[2], this.reach);
  }
  card(c: V3, face: V3, hint: V3, cd: Card, k: number, shade: (p: V3) => [V3, Lit]) {
    let r = cross(hint, face); if (len(r) < 1e-3) r = cross([1, 0, 0], face);
    r = norm(r); const up = cross(face, r), hw = (cd.w * k) / 2, hh = (cd.h * k) / 2, [u0, v0, u1, v1] = cd.uv, i = this.n;
    for (const [x, y] of CORNERS) {
      const p = add(add(c, r, x * hw), up, y * hh), [n, l] = shade(p);
      this.v(p, n, r, x < 0 ? u0 : u1, y < 0 ? v1 : v0, l);
    }
    this.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  tube(P: V3[], R: number[], sides: number, tile: number, lit: (p: V3) => Lit) {
    const i0 = this.n; let x: V3 = [0, 0, 0], v = 0;
    const rep = Math.max(0.15, (2 * Math.PI * R[0]) / tile), ru = R[0] > 0.08 ? Math.max(1, Math.round(rep)) : rep;
    P.forEach((p, j) => {
      const t = norm(sub(P[Math.min(j + 1, P.length - 1)], P[Math.max(j - 1, 0)]));
      x = norm(j ? add(x, t, -dot(x, t)) : cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : UP));
      const y = cross(t, x), l = lit(p);
      if (j) v += len(sub(p, P[j - 1])) / tile;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), n = add(mul(x, c), y, sn);
        this.v(add(p, n, R[j]), n, add(mul(x, -sn), y, c), (s / sides) * ru, -v, l);
      }
      if (j) for (let s = 0; s < sides; s++) { const a = i0 + (j - 1) * (sides + 1) + s, b = a + sides + 1; this.i.push(a, a + 1, b + 1, a, b + 1, b); }
    });
  }
  build() {
    const g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(new Float32Array(this.d), 19);
    for (const [k, s, o] of [['position', 3, 0], ['normal', 3, 3], ['aT', 3, 6], ['uv', 2, 9], ['aL', 4, 11], ['aC', 4, 15]] as const) g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, s, o));
    g.setIndex(this.i); g.computeBoundingSphere();
    return g;
  }
}

/** Cards per tuft, share of tufts drawn, card growth, trunk sides and deepest limb level. */
export interface Detail { cards: number; keep: number; grow: number; sides: number; level: number; big?: boolean }
export const LODS: Detail[] = [
  { cards: 5, keep: 1, grow: 0.9, sides: 8, level: 2 },
  { cards: 2, keep: 1, grow: 1.38, sides: 6, level: 1.5 },
  { cards: 1, keep: 0.6, grow: 1.0, sides: 4, level: 1, big: true },
];

const NONE: [V3, Lit] = [UP, [0, 0, 0, 0]];
/** Every other point of a limb, keeping both ends. */
const thin = <T,>(a: T[]) => (a.length < 5 ? a : a.filter((_, i) => i % 2 === 0 || i === a.length - 1));

export function balls(trees: Grown[], look: Look): Ball[] {
  const k = (look.depth ?? 1) * (look.cards ?? 1) * (look.card ?? 1) ** 2;
  return trees.flatMap((t) => t.tufts.map((f) => ({ p: f.p, r: f.r * 1.15, k: k * t.dense })));
}

export function meshTree(t: Grown, wood: Soup, leaf: Soup, kit: Kit, vol: Volume, D: Detail, look: Look) {
  const R = new Rng(t.seed + 101);
  wood.reach = 0.5;
  for (const l of t.limbs) {
    if (l.level > D.level || (l.level === 2 && l.r[0] < 0.05)) continue;
    const sides = l.level === 0 ? D.sides : l.level === 1 ? Math.max(4, D.sides - 3) : l.level < 2 && D.sides > 6 ? 4 : 3;
    const y0 = t.pos[1], far = D.sides < 8;
    wood.tube(far ? thin(l.p) : l.p, far ? thin(l.r) : l.r, sides, kit.barkTile, (p) => {
      const [s, k, b] = vol.at(p), foot = (0.55 + 0.45 * Math.min(1, Math.max(0, (p[1] - y0) / 1.8))) * (0.85 + 0.15 * Math.sin(p[1] * 1.7 + p[0] * 2.3 + p[2]));
      wood.tint = [foot, foot * 0.98, foot * 0.95];
      return [s, k, 0.5, b * 0.1];
    });
  }
  leaf.reach = t.rad * 1.1 + 1;
  const size = look.card ?? 1, fine = look.fine ?? 0.3, many = look.cards ?? 1;
  t.tufts.forEach((f, i) => {
    if (D.keep < 1 && (i * 0.618) % 1 > D.keep) return;
    const hue = Math.sin(f.p[0] * 0.9 + f.p[1] * 1.3) * Math.sin(f.p[2] * 0.8 - f.p[1]) * 0.5;
    leaf.tint = [t.tint[0] * f.k * (1 + hue * 0.3), t.tint[1] * f.k * (1 + hue * 0.12), t.tint[2] * f.k * (1 - hue * 0.15)];
    const n = Math.max(1, Math.round(D.cards * many * Math.sqrt(t.dense)));
    for (let j = 0; j < n; j++) {
      const yy = 1 - (2 * (j + R.f())) / n, a = j * 2.4 + R.f() * 2, rr = Math.sqrt(Math.max(0, 1 - yy * yy));
      const o: V3 = [Math.cos(a) * rr, yy, Math.sin(a) * rr];
      const kind = R.f() < fine ? 'tree2' : 'tree';
      const side = !D.big && R.f() < 0.4, cd = R.pick(kit.cards[`${kind}_${D.big ? 'big' : side ? 'side' : 'face'}`]);
      const p = add(f.p, o, f.r * (D.big ? 0.2 : R.r(0.35, 0.8)));
      const d = norm(add(add(add(o, f.out, 0.9), UP, 0.2), R.g3(0.3)));
      const face = D.big ? norm(add([Math.cos(a), 0.15, Math.sin(a)], f.out, 0.4)) : side ? norm(cross(d, R.g3())) : norm(add(d, R.g3(0.5)));
      // Cards are sized by the leaf area they cover, so both sets fill the crown alike.
      const want = (D.big ? 1.8 : 0.95) * size * D.grow * (f.r / 1.25) * Math.sqrt(t.dense) * R.r(0.85, 1.15);
      const k = want / Math.sqrt(cd.cover), tint = R.f();
      leaf.card(p, face, side ? d : add(UP, R.g3(0.5)), cd, k, (q) => {
        const l = norm(sub(q, f.p)), nn = norm(add(add(mul(f.out, 0.6), l, 0.4), UP, 0.1));
        const [s, kv, b] = vol.at(q);
        return [nn, [s, kv, tint, b * 0.1]];
      });
    }
  });
}

/** Coarse crossed clusters that throw the crown's shade. */
export function castTree(t: Grown, wood: Soup, leaf: Soup, kit: Kit, look: Look) {
  const R = new Rng(t.seed + 7), k = look.shade ?? 1;
  for (const l of t.limbs) if (l.level <= 1) wood.tube(thin(l.p), thin(l.r), 4, kit.barkTile, () => NONE[1]);
  // Every tuft casts, through smaller clusters, so the shade on the road stays dappled.
  for (const f of t.tufts) {
    const a0 = R.r(0, 6.28);
    for (let j = 0; j < 2; j++) {
      const a = a0 + j * 1.57, cd = R.pick(kit.cards[j ? 'tree_face' : 'tree_side']);
      leaf.card(add(add(f.p, R.g3(f.r * 0.4)), t.cast, 0.6 + 0.8 * f.t), norm([Math.cos(a), j ? 1.5 : 0.75, Math.sin(a)]), R.g3(), cd, ((f.r * 1.6 * k) / Math.max(cd.w, cd.h)) * R.r(0.85, 1.15), () => NONE);
    }
  }
}
