// Planted beds as solid, displaced volumes under a cut-out skin of the same photograph.
import { clump, leafyBed } from '../maxwell-fit/foliage';
import { TILES, type Tile } from './atlas';
import { Geo, Rng, UP, add, mix, mul, noise, norm, sub, surf, type Surf, type V } from './geo';

export type BedKind = 'clip' | 'ixora' | 'loose' | 'mixed' | 'red' | 'broad' | 'cover' | 'block' | 'bloom' | 'leafy';
interface Kind {
  side: Tile; top: Tile;
  /** Share of the strip's height where the foliage is solid. */
  solid: number;
  /** Corner rounding as a share of height, and relief in metres. */
  round: number; relief: number; skin: number; scale: number;
  /** Mixed beds are grown as overlapping shrubs. */
  clumps?: BedKind[];
  /** Slow swell of the height, and metres between accent shrubs. */
  swell?: number; accents?: number; accent?: BedKind;
  tint: V;
}
export const KINDS: Record<BedKind, Kind> = {
  clip: { side: 'clip', top: 'top', solid: 0.88, round: 0.24, relief: 0.05, skin: 0.05, scale: 1.5, swell: 0.06, tint: [0.95, 1.05, 0.95] },
  // Clipped blocks with softened shoulders.
  block: { side: 'clip', top: 'top', solid: 0.9, round: 0.28, relief: 0.05, skin: 0.05, scale: 1.4, swell: 0.06, tint: [1.0, 1.08, 0.92] },
  ixora: { side: 'ixora', top: 'topd', solid: 0.85, round: 0.3, relief: 0.07, skin: 0.06, scale: 1.5, swell: 0.08, tint: [0.95, 1.05, 0.95] },
  // Rounded flowering shrubs grown together.
  bloom: { side: 'ixora', top: 'topd', solid: 0.85, round: 0.6, relief: 0.08, skin: 0.06, scale: 1.5, swell: 0.1, clumps: ['ixora'], tint: [1.05, 1.05, 0.95] },
  red: { side: 'red', top: 'topr', solid: 0.88, round: 0.7, relief: 0.08, skin: 0.06, scale: 1.5, swell: 0.12, clumps: ['red', 'red', 'loose'], tint: [1.0, 0.85, 0.65] },
  loose: { side: 'loose', top: 'topl', solid: 0.8, round: 0.45, relief: 0.1, skin: 0.07, scale: 1.5, swell: 0.15, accents: 5, tint: [0.95, 1.06, 1.1] },
  cover: { side: 'cover', top: 'topc', solid: 0.74, round: 0.6, relief: 0.1, skin: 0.06, scale: 1.6, swell: 0.26,  tint: [0.95, 1.02, 1.0] },
  mixed: { side: 'mixed', top: 'fern', solid: 0.62, round: 0.7, relief: 0.12, skin: 0.09, scale: 1.3, swell: 0.12, clumps: ['mixed', 'loose', 'mixed', 'ixora'], tint: [1, 1, 1] },
  broad: { side: 'broad', top: 'topb', solid: 0.74, round: 0.6, relief: 0.1, skin: 0.08, scale: 1.15, swell: 0.12, clumps: ['broad', 'broad', 'broad', 'loose'], tint: [1, 1, 1] },
  leafy: { side: 'broad', top: 'topb', solid: 0.74, round: 0.6, relief: 0.1, skin: 0.08, scale: 0.8, swell: 0.1, tint: [1, 1, 1] },
};
const leafOf = (k: BedKind, tone = 1, top = false): Surf => surf(top ? KINDS[k].top : KINDS[k].side, { leaf: 1, rough: 0.8, tint: mul(KINDS[k].tint, tone) });
/** Slow drift between yellow-green and blue-green growth along a street. */
export const drift = (p: V): V => {
  const a = noise(p[0] * 0.16 + p[1] * 0.3, p[2] * 0.16), b = noise(p[0] * 0.7 + 11, p[2] * 0.7 + p[1] * 0.8), k = 1 + b * 0.16;
  return [k * (1 + a * 0.12), k * (1 + a * 0.03), k * (1 - a * 0.14)];
};

/** A station across a bed: `at(w, h)` gives the world point w metres across and h up. */
export interface Station { at(w: number, h: number): V; out: V; d: number; width: number; height: number }
export interface BedOpts { kind: BedKind; far?: boolean; seed?: number; back?: boolean; tone?: number; caps?: boolean }

/** Cross-section from the near foot over the top to the far foot: [share across, share up, nw, nh]. */
function section(K: Kind, width: number, height: number, far: boolean): [number, number, number, number][] {
  const r = Math.min(K.round * height, width * 0.45), rw = r / width, rh = r / height;
  const S: [number, number, number, number][] = [[0.06, 0, -1, 0]];
  if (!far) S.push([0.01, 0.22, -1, 0.1], [0, 0.6, -1, 0.2]);
  S.push([0.005, 1 - rh, -1, 0.35]);
  if (!far) S.push([rw * 0.3, 1 - rh * 0.3, -0.7, 0.7]);
  S.push([rw, 1, -0.25, 1]);
  if (!far) S.push([0.5, 1.03, 0, 1]);
  S.push([1 - rw, 1, 0.25, 1]);
  if (!far) S.push([1 - rw * 0.3, 1 - rh * 0.3, 0.7, 0.7]);
  S.push([0.995, 1 - rh, 1, 0.35], [0.95, 0, 1, 0]);
  return S;
}

export function sample(st: Station[], d: number): Station {
  let i = 0; while (i < st.length - 2 && st[i + 1]!.d < d) i++;
  const a = st[i]!, b = st[i + 1]!, t = Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d || 1)));
  const o = mix(a.at(0, 0), b.at(0, 0), t), out = norm(mix(a.out, b.out, t));
  return { at: (w, h) => [o[0] + out[0] * w, o[1] + h, o[2] + out[2] * w], out, d, width: a.width + (b.width - a.width) * t, height: a.height + (b.height - a.height) * t };
}

const endK = (o: BedOpts, d: number, d0: number, d1: number) => (o.caps === false ? 1 : Math.min(1, 0.6 + Math.min(d - d0, d1 - d) / 0.6));
const shade = (d: number, seed: number) => 1 + noise(d * 0.21 + seed, 3.3) * 0.18;
const nrm = (s: Station, nw: number, nh: number): V => norm(add(mul(s.out, nw), UP, nh));
const repOf = (k: BedKind, h: number) => TILES[KINDS[k].side][5] * KINDS[k].scale * Math.max(0.6, h);

export function bed(g: Geo, st: Station[], o: BedOpts) {
  if (st.length < 2) return;
  if (o.kind === 'leafy') return leafyBed(g, st, o.seed ?? 1, !!o.far, o.tone);
  const K = KINDS[o.kind], far = !!o.far, seed = o.seed ?? 1, rng = new Rng(seed * 31 + 7), tone = o.tone ?? 1;
  const d0 = st[0]!.d, d1 = st[st.length - 1]!.d;
  if (K.swell) st = st.map((s) => {
    const bulge = K.swell! * 0.5 * noise(s.d * 0.8 + seed, 8.1);
    return { ...s, at: (w: number, h: number) => s.at(w - bulge, h), width: s.width + bulge, height: s.height * (1 + K.swell! * (noise(s.d * 0.45 + seed, 1.7) + 0.5 * noise(s.d * 1.5, seed + 4))) };
  });
  if (K.accents && !far) for (let d = d0 + rng.r(1, K.accents); d < d1 - 1; d += K.accents * rng.r(0.6, 1.4)) {
    const s = sample(st, d);
    shrub(g, s.at(s.width * rng.r(0.45, 0.7), 0.1), Math.min(0.75, s.width * 0.45), s.height * rng.r(1.1, 1.4), rng.f() < 0.6 ? K.accent ?? 'broad' : 'loose', Math.floor(rng.f() * 1e6), false, tone);
  }
  if (K.clumps && !far) {
    // A low continuous heart, then shrubs of mixed size crowded along it.
    core(g, st.map((s) => ({ ...s, at: (w: number, h: number) => s.at(w + s.width * 0.15, h), width: s.width * 0.7, height: s.height * 0.62 })), o, seed, tone * 0.8);
    const rows = st[0]!.width > 1.1 ? 2 : 1;
    for (let r = 0; r < rows; r++) for (let d = d0 + 0.35 + r * 0.4; d < d1 - 0.2;) {
      const s = sample(st, d), rad = Math.min(s.width * (rows > 1 ? 0.36 : 0.55), rng.r(0.45, 0.7));
      const kind = rng.pick(K.clumps), tall = kind === 'mixed' || kind === 'broad' ? 1.1 : o.kind === 'bloom' || o.kind === 'red' ? 1.05 : 0.9;
      const w = rows > 1 ? s.width * (r ? 0.68 : 0.32) : s.width / 2;
      shrub(g, s.at(w + rng.r(-0.08, 0.08), -0.03), rad, s.height * rng.r(0.8, 1.15) * tall * (r ? 1.1 : 0.92), kind, Math.floor(rng.f() * 1e6), false, tone * rng.r(0.88, 1.1));
      d += rad * rng.r(1.15, 1.5);
    }
    return;
  }
  core(g, st, o, seed, tone);
  const rep = repOf(o.kind, st[0]!.height), u0 = rng.f() * 4;
  g.use(leafOf(o.kind, tone));
  // Cut-out skin standing off the core, its ragged top rising past the shoulder.
  const skin = (side: 0 | 1, grow: number, lift: number, shift: number, aoK: number, v0 = 0) => {
    const rows = far ? 1 : 3;
    g.grid(st.length - 1, rows, (i, j) => {
      const s = st[i]!, t = v0 + ((1 - v0) * j) / rows, e = endK(o, s.d, d0, d1), inset = (1 - e) * 0.4 * s.width, sg = side ? 1 : -1;
      const wob = K.relief * noise(s.d * 1.1 + shift * 9, t * 2 + seed) * 1.2, lean = 0.06 * t * t;
      const off = grow + wob - lean - inset, w = side ? s.width + off : -off;
      const h = t * s.height * lift * (0.75 + 0.25 * e) + noise(s.d * 0.9 + shift * 5, seed) * (0.05 + K.swell! * 0.5) * t;
      return [s.at(w, h - 0.03), nrm(s, sg, 0.15 + t * 0.6), s.d / rep + u0 + shift, t, (0.4 + 0.6 * Math.min(1, t * 1.5)) * aoK, shade(s.d, seed)];
    });
  };
  skin(0, K.skin, 1.06, 0.37, 1);
  if (far) return;
  skin(0, -0.1, 1.07, 0.71, 1, 0.7);
  if (o.back !== false) skin(1, K.skin, 1.03, 0.53, 1);
  // Short fins across the shoulder break up the outline seen along the street.
  for (let d = d0 + 0.3; d < d1 - 0.2; d += rng.r(0.6, 1.1) * (K.accents || K.swell! > 0.2 ? 0.6 : 1)) {
    const s = sample(st, d), fwd = norm(sub(sample(st, Math.min(d1, d + 0.2)).at(0, 0), sample(st, Math.max(d0, d - 0.2)).at(0, 0)));
    const span = Math.min(s.width, rng.r(0.6, 1.0)), c = s.at(rng.r(0.3, 0.7) * s.width, 0);
    const ax = norm(add(s.out, fwd, rng.r(-0.8, 0.8))), h1 = s.height * rng.r(1.02, K.accents ? 1.16 : 1.08), h0 = s.height * (K.accents ? 0.55 : 0.68);
    const n = nrm(s, -0.4, 1), uu = rng.f() * 3, du = span / rep;
    const A = add(c, ax, -span / 2), B = add(c, ax, span / 2), M = add(c, fwd, -0.1);
    const lo = (p: V, u: number) => g.vert(add(p, UP, h0), n, u, h0 / h1, 0.8, shade(d, seed));
    const hi = (p: V, u: number) => g.vert(add(p, UP, h1), n, u, 1, 1, shade(d, seed));
    const a0 = lo(A, uu), a1 = lo(M, uu + du / 2), a2 = lo(B, uu + du), b0 = hi(A, uu), b1 = hi(M, uu + du / 2), b2 = hi(B, uu + du);
    g.quadI(a0, a1, b1, b0); g.quadI(a1, a2, b2, b1);
  }
}

function core(g: Geo, st: Station[], o: BedOpts, seed: number, tone: number) {
  const K = KINDS[o.kind], far = !!o.far, d0 = st[0]!.d, d1 = st[st.length - 1]!.d, u0 = (seed * 0.37) % 1;
  const rep = repOf(o.kind, st[0]!.height), topRep = TILES[K.top][5] * 1.5;
  const sec = section(K, st[0]!.width, st[0]!.height * K.solid, far);
  const relief = (d: number, a: number) => (far ? 0 : K.relief * (noise(d * 1.3 + seed, a * 1.7) * 1.2 + noise(d * 3.1, a * 3.3 + seed) * 0.6));
  const point = (s: Station, q: [number, number, number, number]): V => {
    const e = endK(o, s.d, d0, d1), inset = (1 - e) * 0.4, w = (inset + q[0] * (1 - 2 * inset)) * s.width;
    const h = q[1] * s.height * K.solid * (0.7 + 0.3 * e), bump = q[1] > 0.01 ? relief(s.d, q[0] * s.width + q[1]) : 0;
    return s.at(w + q[2] * bump, h + q[3] * bump - (q[1] < 0.01 ? 0.08 : 0));
  };
  const mid = sec.findIndex((q) => q[1] >= 1), mid2 = sec.length - 1 - [...sec].reverse().findIndex((q) => q[1] >= 1);
  const strip = (a: number, b: number, top: boolean) => {
    g.use(leafOf(o.kind, tone, top));
    g.grid(st.length - 1, b - a, (i, j) => {
      const s = st[i]!, q = sec[a + j]!, p = point(s, q), n = nrm(s, q[2], q[3] + 0.2);
      const ao = (0.25 + 0.75 * Math.min(1, q[1] * 1.15)) * (far || top ? 1 : 0.75) * (top ? 0.85 + 0.25 * noise(s.d * 0.9 + seed, q[0] * 2) : 1);
      return top ? [p, n, s.d / topRep + u0, (q[0] * s.width) / topRep + u0, ao, shade(s.d, seed)] : [p, n, s.d / rep + u0, q[1] * K.solid * 0.97, ao, shade(s.d, seed)];
    });
  };
  strip(0, mid, false); strip(mid, mid2, true);
  if (o.back !== false) strip(mid2, sec.length - 1, false);
  if (o.caps === false) return;
  g.use(leafOf(o.kind, tone));
  for (const [s, t] of [[st[0]!, st[1]!], [st[st.length - 1]!, st[st.length - 2]!]] as const) {
    const dir = norm(sub(s.at(0, 0), t.at(0, 0))), c = add(s.at(s.width / 2, s.height * K.solid * 0.4), dir, 0.08);
    const n = norm(add(dir, UP, 0.4)), ci = g.vert(c, n, u0 + 0.3, 0.35, 0.7);
    const ring = sec.map((q) => g.vert(point(s, q), norm(add(n, nrm(s, q[2], q[3]), 0.6)), u0 + 0.3 + ((q[0] - 0.5) * s.width) / rep, q[1] * K.solid * 0.9, 0.45 + 0.45 * q[1]));
    for (let i = 0; i < ring.length - 1; i++) g.idx.push(ci, ring[i]!, ring[i + 1]!);
  }
}

/** A rounded shrub: a lumpy dome inside a flared drum of cut-out foliage. */
export function shrub(g: Geo, c: V, r: number, h: number, kind: BedKind, seed: number, far = false, tone = 1) {
  if (kind === 'leafy') return clump(g, c, r, h, seed, tone);
  const K = KINDS[kind], rng = new Rng(seed), seg = far ? 6 : 8, rows = far ? 2 : 3, u0 = rng.f() * 3, ph = rng.f() * 6;
  const rep = repOf(kind, h), du = (6.28 * r) / rep, strap = kind === 'mixed' || kind === 'broad';
  const lump = (a: number) => 1 + 0.16 * Math.sin(a * 2 + ph) + 0.08 * Math.sin(a * 3 + ph * 2);
  const body = h * (strap ? 0.62 : 0.85);
  g.use(leafOf(kind, tone * 0.92));
  g.grid(seg, rows, (i, j) => {
    const a = (i / seg) * Math.PI * 2 + ph, t = j / rows, el = -0.25 + t * 1.75, rr = r * 0.92 * Math.cos(el) * lump(a);
    const y = j ? body * (0.3 + 0.7 * Math.sin(el)) : -0.05;
    const n = norm([Math.cos(a) * Math.cos(el), Math.sin(el) + 0.35, Math.sin(a) * Math.cos(el)]);
    return [[c[0] + Math.cos(a) * rr, c[1] + y, c[2] + Math.sin(a) * rr], n, u0 + (i / seg) * du, 0.08 + t * (K.solid - 0.12), 0.35 + 0.6 * t];
  });
  if (far) return;
  g.use(leafOf(kind, tone));
  g.grid(seg, 2, (i, j) => {
    const a = (i / seg) * Math.PI * 2 + ph + 0.3, t = j / 2;
    const rr = r * lump(a) * (strap ? 0.75 + 0.4 * t : [0.85, 1.08, 0.82][j]!);
    const n = norm([Math.cos(a), 0.3 + t * 0.8, Math.sin(a)]);
    return [[c[0] + Math.cos(a) * rr, c[1] + h * (0.12 + t * 0.98), c[2] + Math.sin(a) * rr], n, u0 + 0.4 + (i / seg) * du, 0.12 + t * 0.88, 0.5 + 0.5 * t];
  });
  // A bowed crest through the middle fills the crown.
  for (let k = 0; k < (strap ? 2 : 1); k++) {
    const a = ph + k * 1.7, ax: V = [Math.cos(a), 0, Math.sin(a)], bow: V = [-ax[2] * 0.2 * r, 0, ax[0] * 0.2 * r], uu = rng.f() * 3;
    g.grid(2, 1, (i, j) => {
      const p = add(add(c, ax, (i - 1) * r * 0.95), bow, i === 1 ? 1 : 0);
      return [add(p, UP, h * (j ? 1.15 : 0.45)), norm(add(mul(ax, (i - 1) * 0.6), UP, 1)), uu + (i * r) / rep, j ? 1 : 0.4, j ? 1 : 0.7];
    });
  }
}
