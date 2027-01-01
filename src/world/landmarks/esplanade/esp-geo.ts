/**
 * Remodelled Esplanade shells. Each rhombus of the steel lattice carries one folded aluminium shade
 * pinned at three lattice nodes, standing off a glass shell recessed behind the lattice.
 */
import type { MeshBuilder, Surface } from '../_kit/kit';
import { type P2, type V3, add, clamp, cross, dot, hash, len, mix, mul, norm, smooth, sub } from './layout';
import type { Mesh } from './mesh';
import type { Shape } from './shape';
import { type Zone, opening } from './zones';
import { geoZone } from './esp-geo-zones';
import { geoSkin } from './esp-geo-light';

/** `?espgeo=off` restores the earlier shells. */
export const espGeoOn = typeof location === 'undefined' || new URLSearchParams(location.search).get('espgeo') !== 'off';

/** Vertex writer: rgb carries the shell normal, alpha occlusion, glow openness and phase a per-shade seed. */
class Out {
  private ao = 1; private g = 1; private ph = 0;
  private cur: Surface | null = null;
  private f = { ao: () => this.ao, glow: () => this.g, phase: () => this.ph };
  constructor(readonly b: MeshBuilder) {}
  use(s: Surface, ph = this.ph) { if (s !== this.cur) { this.b.begin(s); this.cur = s; } this.ph = ph; return this; }
  /** Draw with shell normal n stored in the vertex colour. */
  shell(n: V3, fn: () => void) { this.b.shade({ ...this.f, tint: [n[0] * 0.5 + 0.5, n[1] * 0.5 + 0.5, n[2] * 0.5 + 0.5] }, fn); }
  v(p: V3, n: V3, u: number, w: number, ao: number, g: number) {
    this.ao = ao; this.g = g;
    return this.b.vert(p[0], p[1], p[2], n[0], n[1], n[2], u, w);
  }
  /** Flat triangle facing `out`. */
  tri(a: V3, b: V3, c: V3, out: V3, uv: readonly P2[], ao: V3, g: V3 | number) {
    let n = cross(sub(b, a), sub(c, a));
    const l = len(n); if (l < 1e-7) return;
    const flip = dot(n, out) < 0;
    n = mul(n, (flip ? -1 : 1) / l);
    const G = typeof g === 'number' ? [g, g, g] : g;
    const i = this.v(a, n, uv[0][0], uv[0][1], ao[0], G[0]), j = this.v(b, n, uv[1][0], uv[1][1], ao[1], G[1]), k = this.v(c, n, uv[2][0], uv[2][1], ao[2], G[2]);
    if (flip) this.b.tri(i, k, j); else this.b.tri(i, j, k);
  }
  quad(a: V3, b: V3, c: V3, d: V3, out: V3, ao0: number, ao1: number, g0: number, g1: number, v0 = 0, v1 = 1) {
    let n = cross(sub(c, a), sub(d, b));
    const l = len(n); if (l < 1e-8) return;
    const flip = dot(n, out) < 0;
    n = mul(n, (flip ? -1 : 1) / l);
    const i = this.v(a, n, 0, v0, ao0, g0), j = this.v(b, n, 1, v0, ao0, g0), k = this.v(c, n, 1, v1, ao1, g1), m = this.v(d, n, 0, v1, ao1, g1);
    if (flip) { this.b.tri(i, k, j); this.b.tri(i, m, k); } else { this.b.tri(i, j, k); this.b.tri(i, k, m); }
  }
  /** Steel member with a ridge section: two sloping faces meeting at the crest. */
  member(a: V3, b: V3, out: V3, w: number, d: number, ao: number, g: number) {
    const f = sub(b, a); if (len(f) < 0.02) return;
    const s = norm(cross(f, out)), A = add(a, out, d), B = add(b, out, d);
    for (const k of [1, -1]) {
      const o = mul(s, (k * w) / 2), a0 = add(a, o), b0 = add(b, o);
      const n = norm(cross(sub(A, a0), f)), nn = dot(n, out) < 0 ? mul(n, -1) : n;
      const i = this.v(a0, nn, 0, 0, ao * 0.8, g), j = this.v(A, nn, 0, 1, ao, g), kk = this.v(B, nn, 1, 1, ao, g), m = this.v(b0, nn, 1, 0, ao * 0.8, g);
      if (dot(n, out) < 0) { this.b.tri(i, kk, j); this.b.tri(i, m, kk); } else { this.b.tri(i, j, kk); this.b.tri(i, kk, m); }
    }
  }
}

const TRI: P2[] = [[0, 0], [1, 0], [0, 1]];

interface Cell {
  i: number; j: number; key: number;
  r: V3[]; c: V3; n: V3; h: number; area: number; whole: boolean;
  z: Zone; want: V3;
  /** Corner the mouth faces. */
  k: number;
  kind: 'crown' | 'closed' | 'open' | 'bare';
}

const pitchOf = (sh: Shape, lod: number) => (sh.s.name === 'theatre' ? [1.35, 1.45] : [1.4, 1.5])[lod];

type Net = ReturnType<Shape['draped']>;
const nets = new Map<string, Net>();
function netOf(sh: Shape, lod: number): Net {
  const key = sh.s.name + lod, L = pitchOf(sh, lod);
  let n = nets.get(key);
  if (!n) nets.set(key, (n = sh.draped(L, lod === 0 ? 80 : 50)));
  return n;
}

function clearBand(sh: Shape, p: V3, z: Zone, L: number) {
  const u = p[0] / sh.s.A;
  if (sh.s.name === 'concert') return Math.max(L * 0.55, 2.8 * smooth(1.1, 0.7, u) * smooth(-0.2, 0.3, u));
  return Math.max(L * 0.55, z.open > 0.6 ? 1.6 + 1.4 * smooth(0.5, 0.9, u) : 0);
}

/** Opening direction, held within reach of straight down so that one plate of every shade faces the sky. */
function aim(z: Zone, n: V3): V3 {
  const w = opening(z, n);
  let down = sub([0, -1, 0], mul(n, -n[1]));
  if (len(down) < 0.05) return w;
  down = norm(down);
  return norm(add(mul(w, 0.75), down, 0.45));
}

const id2 = (i: number, j: number) => (i + 512) * 1024 + j + 512;

/** Give every connected field of similarly aimed cells one lattice corner, so shades in a field stay parallel. */
function orient(cells: Cell[]) {
  const map = new Map<number, Cell>();
  for (const c of cells) map.set(id2(c.i, c.j), c);
  const score = (c: Cell, k: number) => dot(norm(sub(c.r[k], c.r[(k + 2) % 4])), c.want);
  const done = new Set<Cell>();
  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const grow = (seed: Cell, ok: (a: Cell, b: Cell) => boolean) => {
    const out = [seed], seen = new Set(out);
    for (let q = 0; q < out.length; q++) for (const [di, dj] of NB) {
      const a = out[q], b = map.get(id2(a.i + di, a.j + dj));
      if (b && !seen.has(b) && !done.has(b) && b.kind === 'open' && ok(a, b)) { seen.add(b); out.push(b); }
    }
    return out;
  };
  const best = (f: Cell[]) => {
    let k = 0, bs = -Infinity;
    for (let i = 0; i < 4; i++) { let s = 0; for (const c of f) s += score(c, i); if (s > bs) { bs = s; k = i; } }
    return k;
  };
  // Start from the middle of each flank, where the lattice is squarest.
  const order = cells.filter((c) => c.kind === 'open').sort((a, b) => Math.abs(b.n[2]) - Math.abs(a.n[2]));
  const small: Cell[][] = [];
  for (const seed of order) {
    if (done.has(seed)) continue;
    const field = grow(seed, (a, b) => dot(a.want, b.want) > 0.93);
    const k = best(field);
    // Keep one corner across the field; only where the lattice has turned far away does a new field begin.
    const held = grow(seed, (a, b) => dot(a.want, b.want) > 0.93 && score(b, k) > 0.2);
    for (const c of held) { c.k = k; done.add(c); }
    if (held.length < 40) small.push(held);
  }
  // Fold stray patches into the neighbouring field they fit best.
  for (const f of small) {
    const set = new Set(f), votes = [0, 0, 0, 0];
    for (const c of f) for (const [di, dj] of NB) {
      const b = map.get(id2(c.i + di, c.j + dj));
      if (b && b.kind === 'open' && !set.has(b) && dot(b.want, c.want) > 0.8) votes[b.k]++;
    }
    const k = votes.indexOf(Math.max(...votes));
    if (votes[k] > 0) for (const c of f) c.k = k;
  }
}

function layout(sh: Shape, lod: number, side: number): Cell[] {
  const net = netOf(sh, lod), L = pitchOf(sh, lod);
  const F = (p: V3): V3 => [p[0], p[1], p[2] * side];
  const above = (p: V3) => p[1] - sh.base(p[0]);
  const cells: Cell[] = [];
  net.cells.forEach((r0, ci) => {
    const r = r0.map(F), [i, j] = net.ij[ci];
    const c: V3 = [0, 1, 2].map((a) => (r[0][a] + r[1][a] + r[2][a] + r[3][a]) / 4) as V3;
    const h = above(c);
    if (r.every((p) => above(p) <= 0)) return;
    const n = sh.n([c[0], Math.max(c[1], sh.base(c[0]) + 0.2), c[2]]);
    const z = geoZone(sh, c, n), whole = r.every((p) => above(p) > -0.05);
    const area = len(cross(sub(r[2], r[0]), sub(r[3], r[1]))) / 2;
    const kind: Cell['kind'] = z.led ? 'crown' : z.open < 0.4 ? 'closed' : !whole || h < clearBand(sh, c, z, L) ? 'bare' : 'open';
    cells.push({ i, j, key: i * 31 + j + 5000 + side * 977, r, c, n, h, area, whole, z, want: aim(z, n), k: 0, kind });
  });
  orient(cells);
  return cells;
}

interface Kept { feet: V3[]; glass: V3[]; T: V3; n: V3; o: number; rnd: number; edges: [V3, V3][] }
const kept = new Map<string, Kept[]>();

/** Depth of the glass behind the feet of the shades, in metres. */
const DEPTH = 0.5;

export function buildEspGeo(m: Mesh, sh: Shape) {
  const o = new Out(m.b);
  if (m.lod === 2) { far(o, sh); return; }
  const keep: Kept[] = [];
  if (m.lod === 0) kept.set(sh.s.name, keep);
  shell(o, sh, m.lod, 1, keep);
}

function shell(o: Out, sh: Shape, lod: number, side: number, keep: Kept[]) {
  const near = lod === 0, L = pitchOf(sh, lod), sk = geoSkin(sh.s.name, L, near);
  const cells = layout(sh, lod, side);
  const above = (p: V3) => p[1] - sh.base(p[0]);
  const nodes = new Map<string, V3>();
  const nk = (p: V3) => `${Math.round(p[0] * 200)},${Math.round(p[1] * 200)},${Math.round(p[2] * 200)}`;
  const nrm = (p: V3) => { const k = nk(p); let n = nodes.get(k); if (!n) nodes.set(k, (n = sh.n([p[0], Math.max(p[1], sh.base(p[0]) + 0.3), p[2]]))); return n; };
  const W = (p: V3) => sh.world(p);
  const edges = new Set<string>();
  const depth = near ? DEPTH : 0.4;

  const clip = (q: V3[], uv: P2[]) => {
    const Q: V3[] = [], U: P2[] = [];
    for (let i = 0; i < q.length; i++) {
      const j = (i + 1) % q.length, a = q[i], b = q[j], fa = above(a), fb = above(b);
      if (fa >= -0.05) { Q.push(a); U.push(uv[i]); }
      if ((fa >= -0.05) !== (fb >= -0.05)) {
        const t = clamp(fa / (fa - fb));
        Q.push(mix(a, b, t)); U.push([uv[i][0] + (uv[j][0] - uv[i][0]) * t, uv[i][1] + (uv[j][1] - uv[i][1]) * t]);
      }
    }
    return { Q, U };
  };
  const fan = (P: V3[], N: V3[], U: P2[], out: V3, ao: number[], g: number[]) => {
    const ids = P.map((p, i) => o.v(p, N[i], U[i][0], U[i][1], ao[i], g[i]));
    let wn: V3 = [0, 0, 0];
    for (let i = 1; i < P.length - 1; i++) wn = add(wn, cross(sub(P[i], P[0]), sub(P[i + 1], P[0])));
    const ccw = dot(wn, out) > 0;
    for (let i = 1; i < ids.length - 1; i++) if (ccw) o.b.tri(ids[0], ids[i], ids[i + 1]); else o.b.tri(ids[0], ids[i + 1], ids[i]);
  };
  const edge = (a: V3, b: V3, n: V3, lift: number, w: number, d: number, g: number) => {
    const ka = nk(a), kb = nk(b), key = ka < kb ? ka + kb : kb + ka;
    if (edges.has(key)) return;
    edges.add(key);
    const fa = above(a), fb = above(b);
    if (fa < 0 && fb < 0) return;
    const A = fa < 0 ? mix(a, b, fa / (fa - fb)) : a, B = fb < 0 ? mix(b, a, fb / (fb - fa)) : b;
    o.use(sk.steel, 0.5);
    o.member(W(add(A, nrm(a), lift)), W(add(B, nrm(b), lift)), sh.dir(n), w, d, 0.9, g);
  };

  const cell = (c: Cell) => {
    const nw = sh.dir(c.n), rnd = hash(c.key, 3);
    const guv: P2[] = [[c.i, c.j], [c.i + 1, c.j], [c.i + 1, c.j + 1], [c.i, c.j + 1]];

    if (c.kind === 'crown') {
      const { Q, U } = c.whole ? { Q: c.r, U: guv } : clip(c.r, guv);
      if (Q.length < 3) return;
      const w = Q.map(W);
      o.use(sk.crown, rnd);
      if (near && c.whole) {
        const T = W(add(c.c, c.n, 0.16 * L)), cu: P2 = [c.i + 0.5, c.j + 0.5];
        for (let i = 0; i < 4; i++) { const k = (i + 1) % 4; o.tri(w[i], w[k], T, nw, [U[i], U[k], cu], [0.85, 0.85, 1], 0); }
      } else fan(w, Q.map((p) => sh.dir(nrm(p))), U, nw, Q.map(() => 1), Q.map(() => 0));
      return;
    }

    if (c.kind === 'closed') {
      // Closed plating: two plates folded along one diagonal, with a shadow joint around the rhombus.
      const { Q, U } = c.whole ? { Q: c.r, U: guv } : clip(c.r, guv);
      if (Q.length < 3) return;
      o.use(sk.plate, rnd);
      if (!c.whole) { fan(Q.map(W), Q.map(() => nw), U, nw, Q.map(() => 0.9), Q.map(() => 0)); return; }
      const lift = 0.2 * L;
      const ring = c.r.map((p, i) => W(add(mix(c.c, p, near ? 0.95 : 1), c.n, i % 2 ? 0 : lift)));
      if (near) {
        const lo = c.r.map((p) => W(add(p, c.n, -0.12)));
        for (let i = 0; i < 4; i++) { const k = (i + 1) % 4; o.quad(lo[i], lo[k], ring[k], ring[i], add(sub(mix(ring[i], ring[k], 0.5), W(c.c)), nw, 0.8), 0.55, 0.85, 0, 0); }
      }
      o.tri(ring[0], ring[1], ring[2], nw, TRI, [1, 0.85, 1], 0);
      o.use(sk.plate, hash(c.key, 8));
      o.tri(ring[0], ring[3], ring[2], nw, TRI, [1, 0.85, 1], 0);
      return;
    }

    // Corners in shade order: back, side, front, side.
    const at = (i: number) => (c.k + 2 + i) % 4;
    const [K0, A0, F0, B0] = [0, 1, 2, 3].map((i) => c.r[at(i)]);
    const open = c.kind === 'open' ? clamp((c.z.open - 0.5) / 0.5) : 1;
    const bare = c.kind === 'bare';

    // Recessed glass. uv runs in lattice cells turned so that the back corner is the cell origin.
    const turn = (p: P2): P2 => {
      const k = at(0);
      return k === 0 ? p : k === 1 ? [p[1], -p[0]] : k === 2 ? [-p[0], -p[1]] : [-p[1], p[0]];
    };
    const gq = [0, 1, 2, 3].map((i) => c.r[at(i)]), gu = [0, 1, 2, 3].map((i) => turn(guv[at(i)]));
    const { Q, U } = c.whole ? { Q: gq, U: gu } : clip(gq, gu);
    if (Q.length >= 3) {
      const G = Q.map((p) => W(add(p, nrm(p), -depth)));
      o.use(sk.glass, rnd);
      const ao = c.whole && !bare ? [0.5, 0.8, 1, 0.8] : Q.map(() => 1);
      const ex = c.whole && !bare ? [0.6 + 0.3 * open, 0.9, 1, 0.9] : Q.map(() => 1);
      // Start the fan on a side corner so the split follows the mouth diagonal.
      const ord = c.whole ? [1, 2, 3, 0] : Q.map((_, i) => i);
      fan(ord.map((i) => G[i]), ord.map((i) => sh.dir(nrm(Q[i]))), ord.map((i) => U[i]), nw, ord.map((i) => ao[i]), ord.map((i) => ex[i]));
    }

    if (near) {
      const lift = -depth + 0.22;
      for (let i = 0; i < 4; i++) edge(c.r[i], c.r[(i + 1) % 4], c.n, lift, 0.2, 0.14, 1);
      edge(A0, B0, c.n, lift - 0.02, 0.17, 0.12, 1);
    }
    if (bare) return;

    // The shade: feet on three lattice nodes, ridge from the back foot out to the apex over the mouth.
    const M0 = mix(A0, B0, 0.5);
    const half = len(sub(A0, B0)) / 2, back = len(sub(K0, M0));
    const size = clamp(Math.sqrt(c.area) * Math.SQRT1_2, 0.5 * L, 0.85 * L);
    // Slender blades: the feet draw in toward the ridge as the field opens, leaving the lattice and glass in view.
    const blade = smooth(0, 0.8, open);
    const shrink = 0.97 - 0.15 * blade, narrow = 0.97 - 0.25 * blade;
    const foot = (p: V3) => add(mix(K0, mix(M0, p, narrow), shrink), nrm(p), 0.04);
    const K = foot(K0), A = foot(A0), B = foot(B0);
    const M = mix(A, B, 0.5);
    const fwd = norm(sub(F0, K0)), lat = norm(cross(c.n, fwd));
    const reach = (0.5 - 0.15 * blade) * Math.min(back, size * 1.1) * shrink;
    const skew = clamp(dot(c.want, lat), -0.6, 0.6) * 0.3 * Math.min(half, size * 1.2);
    const hgt = size * (0.55 + 0.6 * smooth(0, 0.5, open)) * (0.97 + 0.06 * rnd);
    const T = W(add(add(add(M, fwd, reach), lat, skew), c.n, hgt));
    const wK = W(K), wA = W(A), wB = W(B), wM = W(M);
    const core = mix(mix(wK, wM, 0.6), T, 0.35);
    const g0 = 0.4 + 0.6 * open;
    const faceN = (S: V3) => {
      const out = sub(mix(mix(wK, S, 0.5), T, 0.33), core), fn = norm(cross(sub(S, wK), sub(T, wK)));
      return dot(fn, out) < 0 ? mul(fn, -1) : fn;
    };
    // The plate that looks further down, or round the shell, takes the light from the eave.
    const tang = norm(cross([0, 1, 0], nw)), key = add(mul(tang, 0.8), [0, -1, 0]);
    const litSide = dot(faceN(wA), key) > dot(faceN(wB), key) ? 0 : 1;

    [wA, wB].forEach((S, s) => {
      const fn = faceN(S), g = g0 + (s === litSide ? 2 : 0);
      o.use(sk.alu, s ? hash(c.key, 21) : rnd);
      if (near) {
        // A shallow crease behind the mouth edge catches its own highlight.
        const c1 = add(mix(S, wK, 0.14), fn, 0.035), c2 = add(mix(T, wK, 0.14), fn, 0.035);
        o.tri(wK, c1, c2, fn, [[0, 0], [0.86, 0], [0, 0.86]], [0.62, 0.9, 1], g);
        const bn = norm(add(fn, sub(wM, wK), 0.25 / Math.max(back, 0.3)));
        const i0 = o.v(c1, bn, 0.86, 0, 0.9, g), i1 = o.v(S, bn, 1, 0, 0.95, g), i2 = o.v(T, bn, 0, 1, 1, g), i3 = o.v(c2, bn, 0, 0.86, 1, g);
        if (dot(cross(sub(S, c1), sub(T, c1)), fn) > 0) { o.b.tri(i0, i1, i2); o.b.tri(i0, i2, i3); } else { o.b.tri(i0, i2, i1); o.b.tri(i0, i3, i2); }
        const inn = (p: V3) => add(p, fn, -0.04);
        const iK = inn(wK), iS = inn(S), iT = inn(T);
        o.use(sk.lip, rnd);
        o.quad(S, T, iT, iS, sub(mix(S, T, 0.5), core), 1, 1, g, g);
        o.use(sk.under, rnd);
        o.tri(iK, iS, iT, mul(fn, -1), TRI, [0.5, 0.85, 0.8], g);
      } else {
        o.tri(wK, S, T, fn, TRI, [0.7, 0.92, 1], g);
        o.use(sk.under, rnd);
        o.tri(wK, S, T, mul(fn, -1), TRI, [0.55, 0.85, 0.8], g);
      }
    });
    if (near) keep.push({ feet: [wK, wA, wB], glass: [K, A, B].map((p) => W(add(p, c.n, -depth))), T, n: nw, o: g0, rnd, edges: [[W(add(K0, c.n, -depth)), W(add(F0, c.n, -depth))]] });
  };
  for (const c of cells) o.shell(sh.dir(c.n), () => cell(c));
}

/** High (1): standoffs under each foot and a second chord on the glass. Ultra (2): node caps and a brace in each mouth. */
export function espGeoDetail(m: Mesh, sh: Shape, level: number) {
  const list = kept.get(sh.s.name);
  if (!list) return;
  const sk = geoSkin(sh.s.name, pitchOf(sh, 0), true);
  const o = new Out(m.b);
  for (const v of list) {
    o.shell(v.n, () => {
      const mouth = norm(sub(mix(v.feet[1], v.feet[2], 0.5), v.feet[0]));
      o.use(sk.steel, 0.5);
      if (level === 1) {
        for (const i of [0, 1, 2]) o.member(v.glass[i], v.feet[i], mouth, 0.07, 0.05, 0.8, 1);
        o.member(v.glass[1], v.glass[2], v.n, 0.16, 0.06, 0.7, 1);
      } else {
        const s = norm(cross(v.n, mouth)), t = cross(v.n, s);
        for (const i of [1, 2]) {
          const c = v.feet[i], tip = add(c, v.n, 0.1);
          const q = [add(c, s, 0.11), add(c, t, 0.11), add(c, s, -0.11), add(c, t, -0.11)];
          for (let j = 0; j < 4; j++) o.tri(q[j], q[(j + 1) % 4], tip, v.n, TRI, [0.9, 0.9, 1], 1);
        }
        const [a, b] = v.edges[0];
        o.member(a, b, v.n, 0.12, 0.05, 0.7, 1);
        o.use(sk.under, v.rnd);
        const core = mix(mix(v.feet[0], mix(v.feet[1], v.feet[2], 0.5), 0.6), v.T, 0.3);
        const A = mix(v.feet[1], core, 0.2), B = mix(v.feet[2], core, 0.2);
        o.quad(A, B, add(B, v.n, 0.06), add(A, v.n, 0.06), mouth, 0.7, 0.7, v.o, v.o);
        o.quad(A, B, add(B, v.n, 0.06), add(A, v.n, 0.06), mul(mouth, -1), 0.7, 0.7, v.o, v.o);
      }
    });
  }
}

/** LOD2: one smooth skin; the shader paints shades and LEDs from the zone map. */
function far(o: Out, sh: Shape) {
  const n = 48, rows = 12;
  o.use(geoSkin(sh.s.name, 2, false).far, 0.5);
  const rim = sh.rim(n);
  const P = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: rows + 1 }, (_, j) => {
    const s = j / rows, p = sh.meridian(rim[i % n], s), nn = sh.n(p), w = sh.dir(nn);
    let id = 0;
    o.shell(w, () => { id = o.v(sh.world(add(p, nn, 0.3)), w, i / n, s, 1, 1); });
    return id;
  }));
  const w0 = sh.world(rim[0]), flip = dot(cross(sub(sh.world(rim[1]), w0), [0, 1, 0]), sub([w0[0], 0, w0[2]], [sh.s.cx, 0, sh.s.cz])) < 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    const a = P[i][j], b = P[i + 1][j], c = P[i + 1][j + 1], d = P[i][j + 1];
    if (flip) { o.b.tri(a, c, b); o.b.tri(a, d, c); } else { o.b.tri(a, b, c); o.b.tri(a, c, d); }
  }
}
