// High-tier beds and hedges. Beds plant the medium layout at full density. Both are rebuilt from geometry: an opaque
// lumpy body, domed tufts over it and bent sprigs and folded leaves on the visible surface.
// npm run headless -- src/world/vegetation/species/hero-c/tools/highModels.ts <assets/vegetation>
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { GeoBuilder, Rng, add, boundsOf, clamp01, cross, dot, len, madd, makeModel, mix, mul, norm, rotate, sub, triCount, type V3 } from '../../../core/build';
import { SPECIES, type SpeciesId } from '../../../core/catalog';
import type { AtlasCell, PlantLod } from '../../../core/model';
import { packHero } from '../../../runtime/heroEncode';
import { CITY } from './city';
import { bed, bract, hedge, isFlower, spine, type Blade, type City } from './cityModels';
import { leafRatio } from './coverage';
import { PALETTE, palettes } from './high';
import { ATLAS, ATLAS2, Field, TAU, UP, atlasIndex, cell, flowerHead, loadAtlases, noise, perp, vary, weather } from './models';

const DIR = 'hero-c-high', ONE: V3 = [1, 1, 1], HIGH = palettes(CITY);
/** Opaque core shared with the medium models, and the tint that brings it to each palette. */
const CORE: Record<string, [string, V3]> = { green: ['core.murraya', ONE], deep: ['core.ixora', [0.95, 1, 1]], gold: ['core.duranta', [1.8, 1.5, 1]], red: ['core.purple', ONE], broad: ['core.ixora', [1.05, 1.08, 1]] };
const coreTint = (pal: string, t: V3): V3 => [t[0] * CORE[pal][1][0], t[1] * CORE[pal][1][1], t[2] * CORE[pal][1][2]];
const az = (a: number, e = 0): V3 => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];

interface Ext { c: AtlasCell; part: number; x0: number; x1: number; y0: number; y1: number }
const exts = new Map<string, Ext>();
function ext(n: string): Ext {
  let e = exts.get(n);
  if (!e) {
    const c = cell(n), O = c.outline ?? [[1, 0], [1, 0.5], [1, 1], [0, 1], [0, 0.5], [0, 0]];
    exts.set(n, (e = { c, part: atlasIndex(n), x0: Math.min(...O.map((q) => q[0])), x1: Math.max(...O.map((q) => q[0])), y0: O[0][1], y1: O[2][1] }));
  }
  return e;
}

/** A point on the outer surface of the foliage. */
interface Site { p: V3; n: V3; pal: string; type: string; tint: V3; open: number; w: number }

/** Per-level settings. */
interface Level { tris: number; body: number; tuft: number; tuftShare: number; sprig: number; sides: number }
const LEVELS: Level[] = [
  { tris: 7200, body: 1.5, tuft: 0.3, tuftShare: 0.5, sprig: 1.22, sides: 5 },
  { tris: 1800, body: 2.5, tuft: 0.47, tuftShare: 0.7, sprig: 1.9, sides: 4 },
  { tris: 260, body: 4.5, tuft: 0.8, tuftShare: 1, sprig: 0, sides: 4 },
];

class Out {
  gs = [new GeoBuilder(), new GeoBuilder()];
  g = this.gs[0];
  constructor(public H: number) {}
  get tris() { return (this.gs[0].idx.length + this.gs[1].idx.length) / 3; }
  /** `open` 0 (buried) … 1 (outermost). */
  v(e: Ext, p: V3, n: V3, s: number, t: number, tint: V3, open: number, phase = 0, reach = 0) {
    const [u0, v0, u1, v1] = e.c.rect, o = clamp01(open), k = 0.66 + 0.52 * o;
    this.g = this.gs[e.part];
    return this.g.vert(p, n, u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, { tint: [tint[0] * k, tint[1] * k, tint[2] * k], ao: 0.48 + 0.52 * o, bend: clamp01(p[1] / this.H), phase, flutter: reach * 0.5, osc: reach * 0.6 });
  }
}

// --- primitives --------------------------------------------------------------
/** One leaf on a quad folded along its diagonal. */
function leaf(O: Out, name: string, at: V3, d: V3, n: V3, L: number, macro: V3, tint: V3, open: number, phase: number) {
  const e = ext(name), side = norm(cross(d, n)), nn = cross(side, d);
  const W = (L * ((e.x1 - e.x0) * e.c.sizeM[0])) / ((e.y1 - e.y0) * e.c.sizeM[1]) / 2, mid = madd(at, d, L / 2);
  const N = (s: number) => norm(add(mix(macro, norm(madd(nn, side, s)), 0.5), [0, 0.15, 0]));
  const a = O.v(e, madd(madd(mid, d, -L / 2), side, -W), N(0.3), e.x0, e.y0, tint, open - 0.25, phase, 0.2);
  const b = O.v(e, madd(madd(madd(mid, d, -L / 2), side, W), nn, W * 0.5), N(-0.3), e.x1, e.y0, tint, open - 0.2, phase, 0.3);
  const c = O.v(e, madd(madd(mid, d, L / 2), side, W), N(-0.3), e.x1, e.y1, tint, open + 0.1, phase, 1);
  const f = O.v(e, madd(madd(madd(mid, d, L / 2), side, -W), nn, W * 0.5), N(0.3), e.x0, e.y1, tint, open + 0.05, phase, 0.9);
  O.g.quad(a, b, c, f);
}

/** A short sprig, bent along its length. */
function sprig(O: Out, name: string, at: V3, d: V3, n: V3, k: number, macro: V3, tint: V3, open: number, phase: number, bend: boolean) {
  const e = ext(name), side = norm(cross(d, n)), nn = cross(side, d), [px, py] = e.c.pivot, w = e.c.sizeM[0] * k, h = e.c.sizeM[1] * k;
  const rows = bend ? [e.y0, (e.y0 + e.y1) / 2, e.y1] : [e.y0, e.y1], base = O.gs[e.part].count;
  rows.forEach((y, j) => {
    const t = j / (rows.length - 1), p = madd(madd(at, d, (y - py) * h), nn, -t * t * 0.25 * (e.y1 - e.y0) * h);
    for (const x of [e.x0, e.x1]) O.v(e, madd(p, side, (x - px) * w), norm(add(mix(macro, norm(madd(madd(nn, side, (x - 0.5) * 0.8), d, t * 0.5)), 0.45), [0, 0.15, 0])), x, y, tint, open - 0.3 + t * 0.4, phase, t);
    if (j) { const q = base + (j - 1) * 2; O.g.quad(q, q + 1, q + 3, q + 2); }
  });
}

/** A domed tuft: a shallow cone carrying a clump seen from above. */
function tuft(O: Out, r: Rng, name: string, c: V3, n: V3, size: number, tint: V3, open: number, sides: number, phase: number, depth = 0.55) {
  const e = ext(name), R = size / 2, A = rotate(perp(n, [0.6, 0.3, 0.7]), n, r.range(0, TAU)), B = cross(n, A);
  const cx = (e.x0 + e.x1) / 2, cy = (e.y0 + e.y1) / 2, hx = ((e.x1 - e.x0) / 2) * 1.08, hy = ((e.y1 - e.y0) / 2) * 1.08;
  const top = O.v(e, madd(c, n, R * depth * 0.5), norm(add(n, [0, 0.15, 0])), cx, cy, tint, open + 0.08, phase, 0.5);
  const ring: number[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * TAU, o = add(mul(A, Math.cos(a)), mul(B, Math.sin(a))), q = R * r.range(0.85, 1.15);
    ring.push(O.v(e, madd(madd(c, o, q), n, -R * depth * 0.5), norm(add(madd(n, o, 0.55), [0, 0.15, 0])), Math.min(0.99, Math.max(0.01, cx + Math.cos(a) * hx)), Math.min(0.99, Math.max(0.01, cy + Math.sin(a) * hy)), tint, open - 0.18, phase, 0.3));
  }
  for (let i = 0; i < sides; i++) O.g.tri(top, ring[i], ring[(i + 1) % sides]);
}

/** A rounded lump of petals. */
function lump(O: Out, r: Rng, name: string, c: V3, up: V3, R: number, open: number, sides: number, flat = 0.8) {
  const e = ext(name), A = rotate(perp(up, [0.6, 0.3, 0.7]), up, r.range(0, TAU)), B = cross(up, A), ox = r.range(-0.1, 0.1), oy = r.range(-0.1, 0.1);
  const top = O.v(e, madd(c, up, R * flat), up, 0.5 + ox, 0.5 + oy, ONE, open + 0.1, 0.3, 0.5);
  const low = O.v(e, madd(c, up, -R * 0.5), norm(madd(up, A, 0.5)), 0.5 - ox, 0.5 - oy, [0.8, 0.8, 0.8], open - 0.4, 0.3, 0.3);
  const ring: number[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * TAU, o = add(mul(A, Math.cos(a)), mul(B, Math.sin(a)));
    ring.push(O.v(e, madd(madd(c, o, R * r.range(0.9, 1.1)), up, R * 0.1), norm(madd(o, up, 0.6)), 0.5 + ox + Math.cos(a) * 0.3, 0.5 + oy + Math.sin(a) * 0.3, ONE, open - 0.1, 0.3, 0.5));
  }
  for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; O.g.tri(top, ring[i], ring[j]); O.g.tri(low, ring[j], ring[i]); }
}

function blade(O: Out, b: Blade, segs: number, cols: number, k = 1, wide = 1, open = 0.8) {
  const e = ext(b.name), [px, py] = e.c.pivot;
  if (b.name.startsWith('spathe')) { bract(b, e.c, segs, k, (p, n, s, t, tint, q) => O.v(e, p, n, s, t, tint, open, b.phase, q), (i0, i1, i2, i3) => O.g.quad(i0, i1, i2, i3)); return; }
  const full = (b.L * k) / (e.y1 - e.y0), W = full * (e.c.sizeM[0] / e.c.sizeM[1]) * b.wide * wide;
  const bb = { ...b, L: b.L * k }, base = O.gs[e.part].count;
  for (let j = 0; j <= segs; j++) {
    const y = e.y0 + ((e.y1 - e.y0) * j) / segs, t = (y - py) / (e.y1 - e.y0), [p, s, n] = spine(bb, t);
    for (let i = 0; i <= cols; i++) {
      const x = e.x0 + ((e.x1 - e.x0) * i) / cols, o = (x - px) * W;
      const own = norm(add(madd(n, s, -Math.sign(o) * (Math.abs(o) > 1e-3 ? b.fold : 0)), [0, 0.6, 0]));
      O.v(e, madd(madd(p, s, o), n, cols > 1 ? Math.abs(o) * b.fold : 0), own, x, y, mul(b.tint, 1.05), open * (0.55 + 0.55 * clamp01(t)), b.phase, clamp01(t));
    }
    if (j) for (let i = 0; i < cols; i++) { const q = base + (j - 1) * (cols + 1) + i; O.g.quad(q, q + 1, q + cols + 2, q + cols + 1); }
  }
}

/** A single arching grass blade in three triangles, darker at the foot and lighter at the tip. */
function grass(O: Out, at: V3, a: number, L: number, lean: number, w: number, tint: V3, phase: number) {
  const e = ext('blade.grass'), out = az(a), side = az(a + 1.57), cx = (e.x0 + e.x1) / 2, hw = (e.x1 - e.x0) * 0.2;
  const m = add(madd(at, out, L * lean * 0.3), [0, L * 0.62, 0]), t = add(madd(at, out, L * lean), [0, L * (1.0 - lean * 0.55), 0]);
  const n = norm(add(mul(out, 0.6), UP)), tip: V3 = [tint[0] * 1.35, tint[1] * 1.25, tint[2] * 1.05];
  const i0 = O.v(e, madd(at, side, -w), n, cx - hw, e.y0 + 0.03, tint, 0.3, phase), i1 = O.v(e, madd(at, side, w), n, cx + hw, e.y0 + 0.03, tint, 0.3, phase);
  const i2 = O.v(e, madd(m, side, w * 0.8), n, cx + hw, 0.5, tint, 0.7, phase, 0.6), i3 = O.v(e, madd(m, side, -w * 0.8), n, cx - hw, 0.5, tint, 0.7, phase, 0.6);
  const i4 = O.v(e, t, n, cx, e.y1 - 0.03, tip, 1, phase, 1);
  O.g.quad(i0, i1, i2, i3); O.g.tri(i3, i2, i4);
}

/** A tuft of grass on a strip that curves outward. */
function turf(O: Out, name: string, at: V3, a: number, h: number, tint: V3, phase: number, segs: number, lean = 0.45, wide = 1) {
  const e = ext(name), k = h / (e.y1 - e.y0), W = k * (e.c.sizeM[0] / e.c.sizeM[1]) * wide, out = az(a), side = az(a + 1.57), base = O.gs[e.part].count;
  for (let j = 0; j <= segs; j++) {
    const t = j / segs, p = add(madd(at, out, h * lean * (0.3 * t + 0.7 * t * t)), [0, h * t * (1 - lean * 0.4 * t), 0]);
    for (const x of [e.x0, e.x1]) O.v(e, madd(p, side, (x - 0.5) * W), norm(add(mul(out, 0.5), UP)), x, e.y0 + (e.y1 - e.y0) * t, tint, 0.45 + 0.45 * t, phase, t);
    if (j) { const q = base + (j - 1) * 2; O.g.quad(q, q + 1, q + 3, q + 2); }
  }
}

function farCard(O: Out, name: string, at: V3, d: V3, n: V3, h: number, tint = ONE) {
  const e = ext(name), k = h / (e.y1 - e.y0), W = k * (e.c.sizeM[0] / e.c.sizeM[1]), rt = cross(d, n), [px, py] = e.c.pivot;
  const id = [[e.x0, e.y0], [e.x1, e.y0], [e.x1, e.y1], [e.x0, e.y1]].map(([x, y]) => O.v(e, madd(madd(at, rt, (x - px) * W), d, (y - py) * k), norm(add(n, UP)), x, y, tint, 0.75));
  O.g.quad(id[0], id[1], id[2], id[3]);
}

// --- surfaces ----------------------------------------------------------------
interface Shape {
  sites: Site[];
  /** Body grid: point and normal at (u, w), inset by `sink`. */
  body: (u: number, w: number, sink: number) => [V3, V3];
  nu: number; nw: number;
  pal: (p: V3) => [string, V3];
  caps?: (O: Out, sink: number, step: number) => void;
}

const lumpy = (p: V3, s: number) => noise(p, 3, s) * 0.65 + noise(p, 8, s + 3) * 0.35;

function hedgeShape(P: City, v: number): Shape {
  const skin = P.skin!, r = new Rng('high/hedge' + v), L = 3, sites: Site[] = [];
  const base: V3 = v ? [1.36, 1.2, 0.8] : [1.28, 1.15, 0.82];
  const tintAt = (p: V3): V3 => { const t = clamp01((p[1] - 0.5) / 0.12); return [base[0] * (1 + 0.2 * t), base[1] * (1 + 0.18 * t), base[2]]; };
  // Walk the profile in equal steps.
  const prof: number[] = [0], acc = [0];
  for (let i = 1; i <= 200; i++) { acc.push(acc[i - 1] + len(sub(skin(i / 200, 0, 0)[0], skin((i - 1) / 200, 0, 0)[0]))); prof.push(i / 200); }
  const total = acc[200], tAt = (f: number) => { const s = clamp01(f) * total; let i = 0; while (i < 199 && acc[i + 1] < s) i++; return (i + (s - acc[i]) / Math.max(1e-6, acc[i + 1] - acc[i])) / 200; };
  const sp = 0.05;
  for (let s = 0; s < total; s += sp) for (let x = -L / 2 - 0.05; x < L / 2 + 0.05; x += sp) {
    const px = x + r.next() * sp, m = lumpy([px, s, 0], v), [p, n] = skin(tAt((s + r.next() * sp) / total), px, -0.03 - m * 0.025);
    const white = r.chance(v ? 0.35 : 0.08);
    sites.push({ p, n, pal: 'green', type: white ? 'murrayaW' : 'murraya', tint: tintAt(p), open: clamp01(0.4 + 0.5 * clamp01(p[1] / 0.62) + m * 0.2), w: 1 });
  }
  for (const s of [-1, 1]) for (let i = 0; i < 160; i++) {
    const y = r.range(0.14, 0.6), z = r.range(-0.26, 0.26);
    if (Math.abs(z) > 0.26 - Math.max(0, y - 0.45)) continue;
    const p: V3 = [s * (L / 2 - 0.02), y, z];
    sites.push({ p, n: norm([s, 0.2, z]), pal: 'green', type: 'murraya', tint: tintAt(p), open: 0.7, w: 0.5 });
  }
  const body = (u: number, w: number, sink: number): [V3, V3] => {
    const x = (u * 2 - 1) * (L / 2 + 0.06), e = clamp01((Math.abs(x) - L / 2 + 0.12) / 0.18) * 0.4, [p, n] = skin(tAt(w), x, sink - 0.05);
    return [[x, Math.max(-0.03, p[1] - 0.08 * clamp01(1 - p[1] / 0.3)) * (1 - e * 0.06), p[2] * (1 - e * 0.12)], n];
  };
  return { sites, body, nu: 20, nw: 12, pal: (p) => ['green', tintAt(p)], caps: (O, sink, step) => {
    const e = ext('core.murraya'), m = Math.max(4, Math.round(10 / step));
    for (const u of [0, 1]) {
      const s = u ? 1 : -1, c: V3 = [(u * 2 - 1) * (L / 2 + 0.06), 0.35, 0], N: V3 = norm([s, 0.3, 0]);
      const ci = O.v(e, c, N, 0.5, 0.5, base, 0.3), ring: number[] = [];
      for (let i = 0; i <= m; i++) { const [p] = body(u, i / m, sink); ring.push(O.v(e, p, N, 0.5 + p[2] * 1.2, 0.1 + p[1] * 1.2, base, 0.3)); }
      for (let i = 0; i < m; i++) O.g.tri(ci, ring[i], ring[i + 1]);
    }
  } };
}

function bedShape(P: City, F: Field, v: number): Shape {
  const top = P.top!, r = new Rng('high/bed' + v), sites: Site[] = [];
  const H = (x: number, z: number) => { const y = top(x, z)[0]; return y > 0 ? y + lumpy([x, 0, z], v) * 0.06 : 0; };
  const nrm = (x: number, z: number): V3 => { const e = 0.08; return norm([H(x - e, z) - H(x + e, z), 2 * e, H(x, z - e) - H(x, z + e)]); };
  // Foliage follows each shrub's crown; the low filler under the front drifts gets less.
  for (const C of P.clumps) {
    const vis = F.sample(madd(C.c, C.n, 0.18))[0], end = Math.abs(C.n[0]) > 0.9;
    const skirt = C.n[1] < 0.3, w = end ? 0.6 : C.r > 0.17 ? 0.6 : C.n[2] > 0.6 ? 0.9 : 1.3;
    const own = vary(r, C.tint, 1.2), lift = r.range(-0.02, 0.05);
    for (let i = 0; i < 40; i++) {
      const o = norm(madd(r.dir(), C.n, 0.9)), p = madd(madd(C.c, o, C.r * r.range(0.75, 1.15)), C.n, lift + (skirt ? 0.04 : 0.03));
      if (p[1] < 0.05) continue;
      sites.push({ p, n: norm(add(o, mul(C.n, 0.8))), pal: PALETTE[C.type], type: C.type, tint: own, open: clamp01(0.15 + vis * 1.6 + dot(o, C.n) * 0.3 + o[1] * 0.15 + lift * 3) * (0.7 + 0.3 * clamp01(p[1] / 0.5)), w });
    }
  }
  const core = P.core!;
  const body = (u: number, w: number, sink: number): [V3, V3] => {
    // Follow the outline of the bushes so the foot is never a straight wall.
    const [x, , z] = core.at(u, w);
    const edge = clamp01((1 - Math.abs(w * 2 - 1)) / 0.4), end = 0.85 + 0.15 * clamp01((2.08 - Math.abs(x)) / 0.3);
    return [[x, Math.max(-0.04, (Math.max(0.22, H(x, z * 0.9)) - sink - 0.04) * Math.sqrt(edge) * end), z], nrm(x, z)];
  };
  return { sites, body, nu: 24, nw: 10, pal: (p) => { const [, t, c] = top(p[0], p[2]); return [PALETTE[t], c]; } };
}

function drawBody(O: Out, S: Shape, step: number, sink: number, open: number) {
  const nu = Math.max(3, Math.round(S.nu / step)), nw = Math.max(3, Math.round(S.nw / step));
  const G: [V3, V3][][] = [];
  for (let i = 0; i <= nu; i++) { G.push([]); for (let j = 0; j <= nw; j++) G[i].push(S.body(i / nu, j / nw, sink)); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nw; j++) {
    const q = [G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]];
    if (q.every(([p]) => p[1] < 0)) continue;
    const [pal, tint] = S.pal(mix(q[0][0], q[2][0], 0.5)), e = ext(CORE[pal][0]);
    const su = Math.min(0.85, len(sub(q[1][0], q[0][0])) / e.c.sizeM[0]), sv = Math.min(0.85, len(sub(q[3][0], q[0][0])) / e.c.sizeM[1]);
    const h = ((i * 73 + j * 151) % 97) / 97, h2 = ((i * 31 + j * 57) % 89) / 89, ox = 0.07 + h * (0.86 - su), oy = 0.07 + h2 * (0.86 - sv);
    const id = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b], k) => O.v(e, q[k][0], norm(add(q[k][1], [0, 0.2, 0])), ox + a * su, oy + b * sv, coreTint(pal, tint), open));
    const f = cross(sub(q[1][0], q[0][0]), sub(q[2][0], q[0][0]));
    if (dot(f, q[0][1]) >= 0) O.g.quad(id[0], id[1], id[2], id[3]); else O.g.quad(id[0], id[3], id[2], id[1]);
  }
  S.caps?.(O, sink, step);
}

/** Weighted random picks without replacement. */
function spread(sites: Site[], n: number, r: Rng): Site[] {
  if (n <= 0) return [];
  const out: Site[] = [];
  while (out.length < n) {
    const keyed = sites.map((s) => [Math.log(r.next() + 1e-9) / s.w, s] as [number, Site]).sort((a, b) => b[0] - a[0]);
    for (let i = 0; i < keyed.length && out.length < n; i++) out.push(keyed[i][1]);
  }
  return out;
}

function soil(O: Out, P: City, lod: number) {
  const e = ext('mulch'), S = P.soil!, nx = [16, 8, 4, 1][lod], zs = lod < 2 ? [-1, -0.7, 0.7, 1] : [-1, 0, 1];
  const rim = (x: number, s: number) => (lod > 1 ? 0.8 : 0.82 + 0.12 * Math.sin(x * 3.1 + s * 2) + 0.1 * Math.sin(x * 7.9 + s) + 0.08 * Math.sin(x * 17 + s * 3));
  for (let i = 0; i < nx; i++) for (let j = 0; j < zs.length - 1; j++) {
    const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {
      const x = ((i + a) / nx - 0.5) * S.len, z = zs[j + b];
      return O.v(e, [x, Math.abs(z) > 0.99 ? -0.04 : S.h, z * S.hw * rim(x, Math.sign(z))], UP, 0.06 + 0.88 * (i % 2 ? 1 - a : a), 0.06 + 0.44 * (z + 1), [1.1, 1.1, 1.1], 0.55);
    });
    O.g.quad(q[0], q[3], q[2], q[1]);
  }
}

// --- assembly ----------------------------------------------------------------
function mesh(P: City, S: Shape, lod: number, isHedge: boolean): PlantLod {
  const Lv = LEVELS[lod], O = new Out(P.H), r = new Rng('highmesh' + lod);
  const small = isHedge || !!P.calm, cap = Math.round(Lv.tris * (!small ? 1 : [isHedge ? 0.75 : 0.65, 0.68, 0.8][lod]));
  if (P.soil) soil(O, P, lod);
  drawBody(O, S, Lv.body, [0.1, 0.1, 0.09][lod], [0.3, 0.35, 0.5][lod]);

  P.accents.forEach((A, ai) => {
    if (A.low) {
      if (lod === 2) { if (ai % 2 === 0) { const f = az(-1.57 + r.gauss() * 0.5), d = norm(add(UP, mul(f, 0.3))); farCard(O, A.far, A.at, d, perp(d, f), A.h * 1.2, A.blades[0].tint); } return; }
      A.blades.forEach((b, i) => { if (!lod) blade(O, b, b.segs, 1); else if (i % 3 === 0) blade(O, b, 2, 1, 1.05, 1.5); });
      if (lod) { const f = az(ai), d = norm(add(UP, mul(f, 0.25))); farCard(O, A.far, A.at, d, perp(d, f), A.h, A.blades[0].tint); }
      return;
    }
    if (lod === 2) { for (let i = 0; i < 2; i++) { const a = i * 1.7 + 0.4, d = norm(add(UP, mul(az(a), 0.25))); farCard(O, A.far, A.at, d, perp(d, az(a, 0.3)), A.h * 0.95); } return; }
    A.blades.forEach((b, i) => {
      if (lod === 0) blade(O, b, b.segs, b.L > 0.55 && !b.name.startsWith('paddle') && !isFlower(b.name) ? 4 : b.cols);
      else if (isFlower(b.name)) { if (b.name.startsWith('spathe') && b.i === 0) blade(O, { ...b, name: 'bract' + b.name.slice(6), rise: 1.5, fall: 0, roll: 0, fold: 0 }, 1, 1, 1.6); }
      else if (i % 2 === 0) blade(O, b, 2, 1, 1.05, 1.2);
    });
  });

  // Grass clumps: sprays arching out of one crown, with single blades among them.
  P.grasses.forEach((G, i) => {
    const at = add(G.at, [0, -0.02, 0]), ph = r.next();
    if (G.low) {
      if (i % [1, 2, 3][lod] === 0) turf(O, G.name, at, G.a, G.h * (1 + lod * 0.25), G.tint, ph, lod ? 1 : 2, 0.5, lod ? 1.3 : 1);
      if (!lod) for (let k = 0; k < 4; k++) grass(O, add(at, [r.gauss() * 0.12, 0, 0.05]), G.a + r.gauss() * 0.9, G.h * r.range(1.0, 1.5), r.range(0.4, 0.8), 0.008, vary(r, G.tint, 1.8), ph);
      return;
    }
    if (lod === 2) { if (i % 2 === 0) turf(O, G.name, at, -1.57 + r.gauss() * 0.4, G.h * 1.2, G.tint, ph, 1); return; }
    if (lod) { for (let k = 0; k < 2; k++) turf(O, G.name, at, G.a + k * 1.57, G.h * 1.15, G.tint, ph, 1); return; }
    turf(O, G.name, at, G.a, G.h, G.tint, ph, 2);
    for (let k = 0; k < 6; k++) turf(O, 'spray', madd(at, az(G.a + k * 1.05), 0.04), G.a + k * 1.05 + r.gauss() * 0.2, G.h * r.range(1.05, 1.35), vary(r, G.tint, 1.2), ph, 3, r.range(0.5, 0.9), 1.3);
    for (let k = 0; k < 12; k++) { const a = r.range(0, TAU); grass(O, madd(at, az(a), r.range(0, 0.1)), a, G.h * r.range(0.9, 1.4), r.range(0.35, 0.9), 0.009, vary(r, G.tint, 1.8), ph); }
  });

  P.heads.forEach((h, i) => {
    const type = h.name.slice(5), c = madd(h.c, h.up, 0.05);
    if (i % [1, 2, 4][lod]) return;
    const k = [1, 1.3, 1.8][lod];
    if (lod === 2) { lump(O, r, 'petal.' + type, c, h.up, (h.size / 2) * k, 0.95, 3); return; }
    const e = ext(h.name);
    flowerHead(e.c, c, h.up, h.size * k, lod ? 4 : 6, i + 0.5, false, (p, n, s, t) => O.v(e, p, n, s, t, ONE, 0.95, 0.3, 0.5), (a, b, d) => O.g.tri(a, b, d));
  });

  const left = cap - O.tris, nT = Math.floor((left * (isHedge && !lod ? 0.3 : Lv.tuftShare)) / Lv.sides);
  for (const s of spread(S.sites, nT, r)) {
    const n = norm(madd(add(s.n, [0, 0.3, 0]), r.dir(), isHedge ? 0.3 : 0.6)), size = Lv.tuft * r.range(isHedge ? 0.9 : 0.75, isHedge ? 1.15 : 1.3) * (isHedge ? 1 : small ? 1 : 1.1);
    const depth = r.range(isHedge && !lod ? 0.07 : 0.02, isHedge ? (lod ? 0.05 : 0.09) : 0.08) * (lod ? 1.2 : 1) - (isHedge ? 0 : 0.03);
    tuft(O, r, `tuft.${s.pal}0`, madd(madd(s.p, s.n, -depth), r.dir(), 0.03), n, size, vary(r, s.tint, isHedge ? 0.7 : 1.2), s.open * 0.85, Lv.sides, r.next(), isHedge ? r.range(0.2, 0.3) : r.range(0.4, 0.8));
    if (s.type === 'murrayaW' && !lod && r.chance(0.15)) lump(O, r, 'petal.murrayaW', madd(s.p, s.n, -0.01), s.n, 0.011, 0.8, 3);
  }
  if (Lv.sprig) {
    const per = lod ? 2 : 2.5, nS = Math.floor((cap - O.tris) / per);
    for (const s of spread(S.sites, nS, r)) {
      const R = HIGH[s.pal], phase = r.next(), young = s.pal !== 'broad' && r.chance(R.youngP * 1.3), tint = vary(r, s.tint, isHedge ? 0.8 : 1.3);
      if (isHedge && !lod && r.chance(0.6)) {
        // Finer, denser shoots lying close to the clipped face.
        const hd = norm(add(add(mul(s.n, r.range(0.2, 0.5)), mul(perp(s.n, r.dir()), 1)), [0, 0.4, 0]));
        const hf = rotate(perp(hd, s.n), hd, (r.chance(0.5) ? 1 : -1) * r.range(0.15, 0.7)), hk = r.range(0.62, 0.74);
        sprig(O, r.chance(0.5) ? 'murraya0' : 'murraya1', madd(madd(s.p, s.n, -0.06), hd, -0.13 * hk), hd, hf, hk, s.n, tint, s.open, phase, false);
        continue;
      }
      const d = norm(add(add(mul(s.n, r.range(0.5, 1.1) * (isHedge ? 0.35 : 1)), mul(perp(s.n, r.dir()), 0.8)), [0, isHedge ? 0.3 : 0.45, 0]));
      const face = rotate(perp(d, norm(madd(add(s.n, mul(UP, 0.5)), r.dir(), 0.4))), d, r.gauss() * 0.5);
      const at = madd(madd(s.p, s.n, -r.range(0.04, 0.09) * Lv.sprig * (isHedge ? 1.1 : 1)), r.dir(), 0.03);
      if (O.tris + 4 > cap) break;
      if (!lod && s.pal === 'broad' && r.chance(0.6)) leaf(O, 'leaf.broad0', madd(at, d, 0.04), d, face, R.L * r.range(1.2, 1.6), s.n, tint, s.open, phase);
      else if (!lod && (s.pal === 'deep' || s.pal === 'red') && r.chance(0.4)) leaf(O, `leaf.${s.pal}0`, madd(at, d, 0.05), d, face, R.L * (s.pal === 'red' ? r.range(1.0, 1.2) : r.range(1.3, 1.6)), s.n, tint, s.open, phase);
      else sprig(O, `sprig.${s.pal}${young ? 1 : 0}`, at, d, face, Lv.sprig * r.range(0.85, 1.15) * (s.pal === 'broad' ? 1.05 : R.L > 0.04 || isHedge ? 0.9 : 1), s.n, tint, s.open, phase, !lod && r.chance(0.25));
    }
  }
  return { parts: O.gs.map((g, i) => ({ atlas: i ? ATLAS2 : ATLAS, geometry: g.finish() })).filter((p) => p.geometry.index.length) };
}

const DEFS: [SpeciesId, (v: number) => City, number][] = [['bed-layered', (v) => bed(v, 1), 6], ['hedge-low', hedge, 2]];

export default async function main([root = 'public/__cursor/assets/vegetation', only]: string[]) {
  loadAtlases(root);
  mkdirSync(`${root}/models/${DIR}`, { recursive: true });
  const report: Record<string, unknown[]> = {};
  for (const [id, gen, count] of DEFS) {
    const info = SPECIES[id]; report[id] = [];
    for (let v = 0; v < count; v++) {
      if (only && only !== `${id}-${v}`) continue;
      const t = performance.now(), P = gen(v), isHedge = id === 'hedge-low';
      const S = isHedge ? hedgeShape(P, v) : bedShape(P, new Field(P), v);
      const lods = [0, 1, 2].map((l) => mesh(P, S, l, isHedge)) as [PlantLod, PlantLod, PlantLod];
      const b = boundsOf(lods[0]), ez = b.max[2] - b.min[2];
      const cl = (x: number, n: number) => Math.max(n * 0.94, Math.min(n * 1.06, x)) / x;
      const ky = cl(b.max[1], P.nominal), kz = cl(ez, info.crown);
      for (const l of lods) for (const { geometry: g } of l.parts) for (let q = 0; q < g.position.length; q += 3) { g.position[q + 1] *= ky; g.position[q + 2] *= kz; }
      const m = makeModel(id, v, lods, { sway: P.sway, branchSway: P.sway * 0.7, clearHeight: P.clear });
      m.crown = m.max[2] - m.min[2];
      weather(m, id + v);
      const bin = gzipSync(await packHero(m), { level: 9 });
      writeFileSync(`${root}/models/${DIR}/${id}-${v}.bin`, bin);
      const row = { variant: v, tris: lods.map(triCount), leafArea: leafRatio(root, lods, m.min, m.max), ...(P.top ? { plants: P.plants, flowers: P.heads.length } : {}), bakeMs: Math.round(performance.now() - t), bytes: bin.length, height: +m.height.toFixed(2), crown: +m.crown.toFixed(2) };
      report[id].push(row);
      console.log(id, JSON.stringify(row), 'raw', b.max[1].toFixed(2), ez.toFixed(2));
    }
  }
  if (!only) writeFileSync('.cache/hero/high-models.json', JSON.stringify(report));
}
