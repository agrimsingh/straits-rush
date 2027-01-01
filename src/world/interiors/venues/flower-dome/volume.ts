import { uvOf, type CellId } from './cells';
import { Geo } from './geo';
import { add, clamp, cross, dirAE, len, lerp3, madd, mix, mul, norm, perp, Rand, rot, sub, TAU, type V3 } from './util';

/** Volumetric foliage: lumpy bodies, shells of curved sprays and single modelled leaves and blooms. */
type Sh = (p: V3) => V3;
const UP: V3 = [0, 1, 0];
/** ext.z: 1 opaque projected body, 4 opaque, 2 spray with a ragged rim (ext.w), 3 single modelled part, 5 whole cluster that thins edge-on. */
const SOLID = 1, SPRAY = 2, PART = 3, TUFT = 5;

export function tint(g: Geo, r: Rand, c: V3 = [1, 1, 1], v = 0.14, sw = 0.3) {
  const k = 1 + r.g() * v, h = r.g() * 0.07;
  g.set([c[0] * k * (1 + h), c[1] * k, c[2] * k * (1 - h)], 0, sw * 255);
}
const basis = (n: V3, a: number): [V3, V3] => { const t = rot(perp(n), n, a); return [t, cross(n, t)]; };
/** Evenly spread direction i of n between two heights of the unit sphere. */
export const fib = (i: number, n: number, y0 = -0.2, y1 = 1): V3 => { const y = mix(y0, y1, (i + 0.5) / n), q = Math.sqrt(1 - y * y), a = i * 2.39996; return [q * Math.cos(a), y, q * Math.sin(a)]; };

/** Curved patch of photographed foliage, domed along `n`. `crop` < 1 samples part of the cell. */
export function spray(g: Geo, r: Rand, id: CellId, c: V3, n: V3, R: number, sh: Sh, ao: number, seg = 5, crop = 0.5, bulge = 0.4, own = 0.5) {
  const [u0, v0, u1, v1] = uvOf(id), [t, b] = basis(n, r.r(0, TAU)), h = crop / 2;
  const cu = crop < 1 ? r.r(0.5 - (0.8 - crop) / 2, 0.5 + (0.8 - crop) / 2) : 0.5, cv = crop < 1 ? r.r(0.5 - (0.75 - crop) / 2, 0.5 + (0.75 - crop) / 2) : 0.5;
  g.ext[2] = crop < 1 ? SPRAY : 0; g.ext[3] = 0;
  const p0 = madd(c, n, R * bulge), o = g.V(p0, norm(lerp3(sh(p0), n, own)), mix(u0, u1, cu), mix(v0, v1, cv), ao);
  g.ext[3] = 255;
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * TAU, x = Math.cos(a), y = Math.sin(a), d = add(mul(t, x), mul(b, y)), p = madd(c, d, R);
    g.V(p, norm(lerp3(sh(p), norm(madd(n, d, 0.9)), own)), mix(u0, u1, cu + x * h), mix(v0, v1, cv + y * h), ao * 0.8);
    g.tri(o, o + 1 + i, o + 1 + ((i + 1) % seg));
  }
  g.ext[2] = g.ext[3] = 0;
}

/** Opaque lumpy ellipsoid that gives a mass its body. */
export function body(g: Geo, id: CellId, c: V3, R: V3, seg: number, rows: number, ao: number, seed = 0, e0 = -0.3, lump = 0.12) {
  const [u0, v0, u1, v1] = uvOf(id), o = g.count;
  g.ext[2] = SOLID;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * TAU, e = mix(e0, 1.5, j / rows), d = dirAE(a, e);
    const k = 1 + lump * Math.sin(a * 3 + seed + j) * Math.cos(e * 4 + seed * 2);
    const p: V3 = [c[0] + d[0] * R[0] * k, c[1] + d[1] * R[1] * k, c[2] + d[2] * R[2] * k];
    // Bodies carry only the centre of their cell; the shader projects it.
    g.V(p, d, (u0 + u1) / 2, (v0 + v1) / 2, ao * (0.6 + 0.5 * (j / rows)));
    if (j && i) { const m = o + j * (seg + 1) + i; g.quad(m - seg - 2, m - 1, m, m - seg - 1); }
  }
  g.ext[2] = 0;
}

/** Domed patch over a whole cell. Four sides span the full square; six span the inscribed hexagon. */
export function pad(g: Geo, r: Rand, id: CellId, c: V3, n: V3, R: number, cup: number, sh: Sh, ao: number, seg = 4, own = 0.5, fl = PART) {
  const [u0, v0, u1, v1] = uvOf(id), [t, b] = basis(n, r.r(0, TAU)), k = seg === 4 ? 1.4142 : 1, a0 = seg === 4 ? 0.7854 : 0;
  g.ext[2] = fl;
  const p0 = madd(c, n, R * cup), o = g.V(p0, norm(lerp3(sh(p0), n, own)), mix(u0, u1, 0.5), mix(v0, v1, 0.5), cup < 0 ? ao * 0.75 : ao);
  for (let i = 0; i < seg; i++) {
    const a = a0 + (i / seg) * TAU, x = Math.cos(a) * k, y = Math.sin(a) * k, d = add(mul(t, x), mul(b, y)), p = madd(c, d, R);
    g.V(p, norm(lerp3(sh(p), norm(madd(n, d, cup > 0 ? 0.9 : -0.4)), own)), mix(u0, u1, 0.5 + x * 0.5), mix(v0, v1, 0.5 + y * 0.5), cup < 0 ? ao : ao * 0.78);
    g.tri(o, o + 1 + i, o + 1 + ((i + 1) % seg));
  }
  g.ext[2] = 0;
}
/** One bloom. `cup` > 0 domes it, < 0 hollows it. */
export function bloom(g: Geo, r: Rand, id: CellId, c: V3, n: V3, R: number, cup: number, sh: Sh, ao: number, fine = false) {
  if (!fine) return pad(g, r, id, c, n, R, cup, sh, ao, 4, 0.65);
  const [u0, v0, u1, v1] = uvOf(id), [t, b] = basis(n, r.r(0, TAU)), seg = 10;
  g.ext[2] = PART;
  const p0 = madd(c, n, R * cup), o = g.V(p0, norm(lerp3(sh(p0), n, 0.7)), mix(u0, u1, 0.5), mix(v0, v1, 0.5), ao);
  for (let j = 1; j <= 2; j++) for (let i = 0; i < seg; i++) {
    const a = (i / seg) * TAU, x = Math.cos(a), y = Math.sin(a), f = j / 2, d = add(mul(t, x), mul(b, y));
    const p = madd(madd(c, d, R * f * 1.04), n, R * cup * (1 - f * f));
    const m = g.V(p, norm(lerp3(sh(p), norm(madd(n, d, 1.2 * f)), 0.7)), mix(u0, u1, 0.5 + x * 0.5 * f), mix(v0, v1, 0.5 + y * 0.5 * f), ao * (1 - 0.3 * f));
    const m2 = i === seg - 1 ? m - seg + 1 : m + 1;
    if (j === 1) g.tri(o, m, m2); else g.quad(m - seg, m, m2, m2 - seg);
  }
  g.ext[2] = 0;
}

/** One leaf arching from `o` along `d`, folded on its midrib when `fold` is set. */
export function bladeOf(g: Geo, id: CellId, o: V3, d: V3, side: V3, L: number, W: number, droop: number, sh: Sh, ao0: number, ao1: number, n = 2, fold = 0.18) {
  const [u0, v0, u1, v1] = uvOf(id), b = g.count, cols = fold ? 3 : 2;
  g.ext[2] = PART;
  let p = o, dir = d;
  for (let i = 0; i <= n; i++) {
    const t = i / n, up = norm(cross(side, dir)), ao = mix(ao0, ao1, t);
    for (let k = 0; k < cols; k++) {
      const s = (k / (cols - 1)) * 2 - 1, q = madd(madd(p, side, s * W * 0.5), up, Math.abs(s) * fold * W);
      g.V(q, norm(lerp3(sh(q), norm(madd(up, side, -s * 0.5)), 0.6)), mix(u0, u1, s * 0.5 + 0.5), mix(v0, v1, t), ao);
    }
    if (i) for (let k = 0; k < cols - 1; k++) { const m = b + i * cols + k; g.quad(m - cols, m - cols + 1, m + 1, m); }
    p = madd(p, dir, L / n); dir = norm(madd(dir, UP, -droop / n));
  }
  g.ext[2] = 0;
}
/** Leaf growing outward from `o`. */
export function leafOut(g: Geo, r: Rand, id: CellId, o: V3, az: number, el: number, L: number, W: number, droop: number, sh: Sh, ao0: number, ao1: number, n = 2, fold = 0.18) {
  const d = dirAE(az, el);
  bladeOf(g, id, o, d, rot([-Math.sin(az), 0, Math.cos(az)], d, r.g() * 0.35), L, W, droop, sh, ao0, ao1, n, fold);
}

/** Tapered column wrapped in part of a cell: flower spikes, tulip cups, stems. */
function spire(g: Geo, id: CellId, o: V3, d: V3, L: number, R: number, prof: number[], seg: number, ao: number, box = [0.3, 0.3, 0.7, 0.7], solid = true) {
  const [u0, v0, u1, v1] = uvOf(id), [t, b] = basis(d, o[0] * 7), s = g.count;
  g.ext[2] = solid ? 4 : PART;
  prof.forEach((k, j) => {
    const f = j / (prof.length - 1), c = madd(o, d, L * f);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU, n = add(mul(t, Math.cos(a)), mul(b, Math.sin(a)));
      const m = g.V(madd(c, n, R * k), norm(madd(n, d, 0.3)), mix(u0, u1, mix(box[0], box[2], Math.abs((i / seg) * 2 - 1))), mix(v0, v1, mix(box[1], box[3], f)), ao * (0.7 + 0.3 * f));
      if (j && i) g.quad(m - seg - 2, m - seg - 1, m, m - 1);
    }
  });
  g.ext[2] = 0;
}

const around = (c: V3, k = 0.35): Sh => (p) => norm(add(norm(sub(p, c)), [0, k, 0]));

/** One small tuft: curved sprays crossing through a rounded volume. Returns points on its outer surface. */
function knot(g: Geo, r: Rand, id: CellId, c: V3, R: number, n: number, sh: Sh, ao: number, axis: V3 = UP, col: V3 = [1, 1, 1], sw = 0.3): V3[] {
  const cup = 0.35, own: Sh = (p) => norm(lerp3(sh(p), norm(add(norm(sub(p, c)), [0, 0.3, 0])), 0.5)), a0 = r.r(0, TAU), [t, b] = basis(axis, a0), out: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r.g() * 0.4, rad = add(mul(t, Math.cos(a)), mul(b, Math.sin(a)));
    // The first spray caps the tuft; the rest stand through it, leaning outward.
    const d = i === 0 ? r.jit(axis, 0.35) : norm(add(madd(rad, axis, 0.45 + r.g() * 0.3), mul(cross(axis, rad), 0.5)));
    const p = madd(madd(c, i === 0 ? axis : rad, R * (i === 0 ? 0.35 : 0.3)), axis, i === 0 ? 0 : -0.1 * R), s = R * r.r(0.95, 1.2);
    tint(g, r, col, 0.12, sw);
    pad(g, r, id, p, d, s, cup, own, clamp(ao * (i === 0 ? 1.05 : 0.92), 0.3, 1), 4, 0.25, TUFT);
    const [u, w] = basis(d, r.r(0, TAU));
    for (let k = 0; k < 3; k++) { const q = r.r(0.1, 0.5), an = r.r(0, TAU); out.push(madd(madd(madd(p, u, Math.cos(an) * q * s), w, Math.sin(an) * q * s), d, s * (cup * (1 - q) + 0.12))); }
  }
  return out;
}

/** A lobe of foliage: body and shells of sprays. */
export function lobe(g: Geo, r: Rand, ids: CellId[], c: V3, R: V3, n: number, sh: Sh, ao: number, o: { seg?: number; y0?: number; core?: number; size?: number; crop?: number; col?: V3; sw?: number; whole?: boolean } = {}) {
  const col = o.col ?? [1, 1, 1], core = o.core ?? (o.whole ? 0 : 0.55), y0 = o.y0 ?? -0.3, m = (R[0] + R[1] + R[2]) / 3;
  const own: Sh = (p) => norm(lerp3(sh(p), norm(sub(p, c)), 0.55));
  if (core) { tint(g, r, mul(col, 0.7), 0.05, 0); body(g, ids[0], c, mul(R, core), n > 14 ? 8 : 6, n > 14 ? 4 : 3, ao * 0.5, c[0] * 3 + c[2], Math.asin(y0)); }
  const size = (o.size ?? 1) * m * Math.min(0.95, 2.3 / Math.sqrt(n));
  for (let i = 0; i < n; i++) {
    const d = r.jit(fib(i, n, y0), 0.3), q = r.r(0.7, 1.05), p: V3 = [c[0] + d[0] * R[0] * q, c[1] + d[1] * R[1] * q, c[2] + d[2] * R[2] * q];
    tint(g, r, col, 0.14, o.sw ?? 0.3);
    const nn = norm(add(d, [0, 0.35, 0]));
    const A = clamp(ao * (0.7 + 0.35 * (d[1] * 0.5 + 0.5)) * (0.65 + 1.2 * (q - 0.7)), 0.3, 1), s = size * r.r(0.8, 1.2), fn = r.jit(nn, 0.7);
    if (o.whole) {
      // Sprays grow outward through the lobe, so it is filled from inside and has a broken outline.
      const qq = r.r(0.35, 0.85), pc: V3 = [c[0] + d[0] * R[0] * qq, c[1] + d[1] * R[1] * qq, c[2] + d[2] * R[2] * qq];
      const az = Math.atan2(d[2], d[0]) + (i % 3 === 0 ? 0 : r.r(-1.3, 1.3)), face = dirAE(az, i % 4 === 1 ? 1.1 : r.r(0.1, 0.6));
      pad(g, r, r.pick(ids), pc, face, s * 1.25, 0.3, own, clamp(ao * (0.72 + 0.3 * (d[1] * 0.5 + 0.5)) * (0.7 + 0.6 * (qq - 0.35)), 0.3, 1), 4, 0.2, TUFT);
    } else spray(g, r, r.pick(ids), p, fn, s, own, A, o.seg ?? 5, o.crop ?? 0.55, 0.5);
  }
}

interface BushO { R: number; H: number; ids: CellId[]; leaf?: CellId; leaves?: number; ll?: number; lw?: number; lobes?: number; core?: number; col?: V3; crop?: number; whole?: boolean; extra?: (g: Geo, r: Rand, sh: Sh, lod: number) => void }
/** Shrub or cushion built from overlapping lobes, with single leaves breaking the surface. */
export function bush(seed: number, o: BushO, lod: number): Geo {
  const g = new Geo(), r = new Rand(seed), { R, H } = o, sh = around([0, H * 0.25, 0], 0.4), k = o.lobes ?? 3;
  const big = clamp(R * H, 0.4, 1.6);
  for (let i = 0; i < k; i++) {
    const a = i * 2.4 + seed, d = i ? R * 0.42 : 0, s = k === 1 ? 0.9 : i ? r.r(0.48, 0.62) : 0.66, hh = H * (i ? r.r(0.28, 0.42) : k === 1 ? 0.52 : 0.48);
    const c: V3 = [Math.cos(a) * d, hh * 0.85, Math.sin(a) * d];
    lobe(g, r, o.ids, c, [R * s, hh, R * s], Math.round((lod ? 9 : o.whole ? 12 + 6 * big : 16 + 10 * big) * (i ? 0.8 : k === 1 ? 2 : 1)), sh, 1, { seg: lod || o.whole ? 4 : 5, core: o.core, crop: o.crop, col: o.col, y0: -0.45, whole: o.whole });
  }
  if (o.leaf && !lod) for (let i = 0, n = o.leaves ?? 40; i < n; i++) {
    const d = r.jit(fib(i, n, -0.1), 0.3), p: V3 = [d[0] * R * 0.6, H * 0.42 + d[1] * H * 0.4, d[2] * R * 0.6], L = (o.ll ?? R * 0.3) * r.r(0.6, 1.0);
    tint(g, r, mul(o.col ?? [1, 1, 1], 0.85), 0.25, 0.5);
    leafOut(g, r, o.leaf, p, Math.atan2(d[2], d[0]) + r.g() * 0.9, Math.asin(clamp(d[1], -1, 1)) * 0.7 + 0.1, L, L * (o.lw ?? 0.65), 0.9, sh, 0.45, 0.95, 2, 0.15);
  }
  o.extra?.(g, r, sh, lod);
  if (o.whole) contain(g, R);
  return g;
}

export interface BedO { H: number; head: CellId; size: number; n: number; cup: number; leaf: CellId; fill: CellId; kind?: 'cup' | 'spike'; fine?: boolean }
/** Folds stray spray corners back inside a footprint and above the soil. */
function contain(g: Geo, R: number) {
  const a = g.p.a;
  for (let i = 0; i < g.p.n; i += 3) {
    const d = Math.hypot(a[i], a[i + 2]);
    if (d > R) { const k = (R + (d - R) * 0.35) / d; a[i] *= k; a[i + 2] *= k; }
    if (a[i + 1] < 0.05) a[i + 1] = 0.05 + (a[i + 1] - 0.05) * 0.3;
  }
}

/** Bedding: several tufts of crossed sprays at varied heights, with separate blooms seated on them. */
export function bed(seed: number, o: BedO, lod: number): Geo {
  const g = new Geo(), r = new Rand(seed), R = 0.6, H = o.H, sh = around([0, -H * 0.4, 0], 0.7);
  const green = !!o.kind || !!o.fine, K = lod ? 4 : 7, spots: V3[] = [];
  tint(g, r, [0.6, 0.6, 0.6], 0.05, 0); body(g, 'topG', [0, 0, 0], [R * 0.6, H * 0.45, R * 0.6], 6, 3, 0.4, seed, 0);
  const kr = (lod ? 0.33 : 0.25) * (0.85 + H * 0.25);
  for (let i = 0; i < K; i++) {
    const a = i * 2.4 + seed, d = i ? R * (lod ? 0.5 : 0.58) * r.r(0.85, 1.1) : 0, top = H * (i ? r.r(0.62, 0.95) : 1.02);
    const c: V3 = [Math.cos(a) * d, Math.max(kr * 0.6, top - kr * 0.7), Math.sin(a) * d], ax = norm([c[0] * 0.9, 1, c[2] * 0.9]);
    const id = !lod && !green && i === 3 ? 'kLeaf' : o.fill;
    const s = knot(g, r, id, c, kr * r.r(0.9, 1.1), lod ? 4 : 5, sh, 0.78 + 0.22 * (top / H), ax);
    if (id === o.fill) spots.push(...s);
    // Lower tufts fill down to the soil.
    if (!lod && c[1] > kr * 1.1 && i % 2) knot(g, r, o.fill, [c[0] * 1.1, c[1] * 0.5, c[2] * 1.1], kr, 3, sh, 0.65, norm([c[0], 0.6, c[2]]));
  }
  if (lod && !green) { contain(g, R); return g; }
  if (!lod) for (let i = 0; i < 24; i++) {
    const d = r.jit(fib(i, 24, -0.1, 0.8), 0.3), L = r.r(0.08, 0.12) * (green ? 1.4 : 1);
    tint(g, r, [0.95, 0.95, 0.95], 0.2, 0.3);
    leafOut(g, r, o.leaf, [d[0] * R * 0.75, H * 0.15 + d[1] * H * 0.65, d[2] * R * 0.75], Math.atan2(d[2], d[0]) + r.g() * 0.5, 0.2 + d[1] * 0.6, L, L * (o.leaf === 'lStrap' ? 0.3 : 0.65), 0.8, sh, 0.5, 1, 2, 0);
  }
  const n = lod ? Math.ceil(o.n * 0.4) : o.n;
  for (let i = 0; i < n; i++) {
    const d = r.jit(fib(i, n, 0.15), 0.25), s = o.size * r.r(0.8, 1.2) * (lod ? 1.35 : 1);
    const p: V3 = green ? [d[0] * R * 0.95, H * 0.25 + d[1] * H * 0.8 * r.r(0.9, 1.08), d[2] * R * 0.95] : spots[Math.floor((i * spots.length) / n)];
    const out = norm([p[0], (p[1] - H * 0.3) * 1.2, p[2]]);
    tint(g, r, [1, 1, 1], 0.12, 0.5);
    const ao = clamp(0.65 + 0.4 * (p[1] / H), 0.6, 1);
    if (o.kind === 'cup') {
      const ax = norm(add(mul(d, 0.4), UP));
      if (!lod) spire(g, 'lStrap', madd(p, ax, -0.3), ax, 0.3, 0.008, [1, 1], 3, 0.6);
      spire(g, o.head, p, ax, s * 2.2, s, lod ? [0.6, 1] : [0.3, 0.95, 1, 0.8], lod ? 4 : 6, ao, [0.25, 0.1, 0.75, 0.85]);
    } else if (o.kind === 'spike') spire(g, o.head, madd(p, UP, -0.12), norm(add(mul(d, 0.45), UP)), s * 6, s, lod ? [1, 0.2] : [0.8, 1, 0.7, 0.1], lod ? 3 : 5, ao, [0.2, 0.2, 0.8, 0.8]);
    else bloom(g, r, o.head, p, r.jit(norm(add(out, [0, 0.6, 0])), 0.4), s, o.cup, sh, ao, o.fine && !lod);
  }
  contain(g, R);
  return g;
}

/** Loose mass of blooms for topiary, arches and garlands. */
export function ball(lod: number): Geo {
  const g = new Geo(), r = new Rand(3), c: V3 = [0, 0.5, 0], sh = around(c, 0.3), K = lod ? 6 : 10;
  for (let i = 0; i < K; i++) {
    const d = r.jit(fib(i, K, -0.8), 0.3), q = r.r(0.16, 0.34), p: V3 = [d[0] * q * 1.1, c[1] + d[1] * q * 0.85, d[2] * q * 1.1];
    knot(g, r, i % 3 ? 'kFine' : 'kBeg', p, (lod ? 0.34 : 0.25) * r.r(0.8, 1.2), lod ? 4 : 5, sh, 0.85 + 0.15 * d[1], d, [1, 1, 1], 0);
  }
  return g;
}

/** Fountain of single arching leaves. */
export function fountain(seed: number, id: CellId, n: number, L: number, W: number, lod: number, o: { droop?: number; col?: V3; el?: [number, number]; spread?: number; fill?: CellId; seg?: number; extra?: BushO['extra'] } = {}): Geo {
  const g = new Geo(), r = new Rand(seed), sh = around([0, -L * 0.3, 0], 0.5), [e0, e1] = o.el ?? [1.45, 0.55], m = lod ? Math.ceil(n * 0.4) : n, sp = o.spread ?? 0.06;
  if (o.fill) lobe(g, r, [o.fill], [0, L * 0.2, 0], [L * 0.35, L * 0.3, L * 0.35], lod ? 6 : 8, sh, 0.75, { seg: 4, core: 0, col: o.col });
  for (let i = 0; i < m; i++) {
    const t = i / m, a = i * 2.4 + r.g() * 0.3, l = L * r.r(0.75, 1.1);
    tint(g, r, o.col, 0.18, 0.7);
    leafOut(g, r, id, [Math.cos(a) * sp * (0.3 + t), -0.03, Math.sin(a) * sp * (0.3 + t)], a, mix(e0, e1, t) + r.g() * 0.1, l, W * r.r(0.8, 1.2) * (lod ? 1.6 : 1), (o.droop ?? 1) * r.r(0.6, 1.4), sh, 0.35, 1, lod ? 2 : o.seg ?? 4, lod || W < 0.08 ? 0 : 0.2);
  }
  o.extra?.(g, r, sh, lod);
  return g;
}

/** Flower spikes standing out of a clump. */
export const spikes = (id: CellId, box: number[], n: number, R: number, H: number, L: number, w: number, stem: CellId = 'lSage'): NonNullable<BushO['extra']> => (g, r, _sh, lod) => {
  for (let i = 0, m = lod ? n / 3 : n; i < m; i++) {
    const d = r.jit(fib(i, m, 0.35), 0.2), ax = norm(add(mul(d, 0.8), UP)), p: V3 = [d[0] * R, H * (0.55 + 0.45 * d[1]) * r.r(0.9, 1.1), d[2] * R];
    tint(g, r, [1, 1, 1], 0.2, 0.8);
    if (!lod) spire(g, stem, [p[0] * 0.5, H * 0.3, p[2] * 0.5], norm(sub(p, [p[0] * 0.5, H * 0.3, p[2] * 0.5])), len(sub(p, [p[0] * 0.5, H * 0.3, p[2] * 0.5])), 0.007, [1, 1], 3, 0.6);
    spire(g, id, p, ax, L * r.r(0.8, 1.2), w * (lod ? 1.6 : 1), lod ? [1, 0.2] : [0.8, 1, 0.15], lod ? 3 : 4, 1, box);
  }
};
/** Cupped flower heads on a shrub, wrapped in part of its photograph. */
export const cups = (id: CellId, box: number[], n: number, R: number, H: number, s: number): NonNullable<BushO['extra']> => (g, r, _sh, lod) => {
  for (let i = 0; i < (lod ? 3 : n); i++) {
    const d = fib(i, n, 0.45), p: V3 = [d[0] * R, H * 0.45 + d[1] * H * 0.5, d[2] * R];
    tint(g, r); spire(g, id, p, norm(add(d, UP)), s * 2, s, [0.3, 0.9, 1, 0.75, 0.2], lod ? 5 : 8, 1, box);
  }
};
/** Scattered blooms over a shrub. */
export const blooms = (id: CellId, n: number, R: number, H: number, s: number): NonNullable<BushO['extra']> => (g, r, sh, lod) => {
  for (let i = 0, m = lod ? 6 : n; i < m; i++) {
    const d = r.jit(fib(i, m, 0), 0.3); tint(g, r);
    bloom(g, r, id, [d[0] * R * 0.95, H * 0.42 + d[1] * H * 0.55, d[2] * R * 0.95], norm(add(d, [0, 0.5, 0])), s * (lod ? 1.5 : r.r(0.8, 1.2)), 0.35, sh, 1);
  }
};
/** Arching sprays of orchid blooms. */
export const orchid = (g: Geo, r: Rand, sh: Sh, lod: number) => {
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1; let p: V3 = [0, 0.1, 0];
    for (let i = 0; i < 7; i++) {
      const q = madd(p, dirAE(a, 1.5 - i * 0.28), 0.12); tint(g, r);
      if (!lod) spire(g, 'lOval', p, norm(sub(q, p)), 0.12, 0.006, [1, 1], 3, 0.7);
      if (i > 2) bloom(g, r, 'hPet', q, norm(add(dirAE(a + (i % 2 ? 1 : -1), 0.3), [0, 0.2, 0])), 0.065, -0.25, sh, 1);
      p = q;
    }
  }
};

/** Creeper standing proud of a wall that lies behind z = 0. */
export function creeper(id: CellId, lod: number): Geo {
  const g = new Geo(), r = new Rand(9), sh: Sh = (p) => norm([p[0] * 0.6, p[1] * 0.6 + 0.4, 1]);
  const n = lod ? 16 : 60;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, q = Math.sqrt((i + 0.5) / n), x = Math.cos(a) * q * 1.35, y = Math.sin(a) * q * 1.15, z = 0.05 + (0.3 * (1 - q * q) + 0.08 * Math.sin(x * 4 + y * 3)) * r.r(0.5, 1.1);
    tint(g, r, [1, 1, 1], 0.16, 0);
    spray(g, r, id, [x, y, z], r.jit(norm([x * 0.4, y * 0.4 + 0.3, 1]), 0.6), (lod ? 0.6 : 0.36) * r.r(0.8, 1.2), sh, clamp(0.5 + z * 1.6, 0.4, 1), lod ? 4 : 5, 0.5, 0.5);
  }
  if (!lod) for (let i = 0; i < 70; i++) {
    const x = r.g() * 1.2, y = r.g() * 1.0, z = 0.1 + 0.25 * clamp(1 - Math.hypot(x, y) / 1.5), L = r.r(0.1, 0.16);
    tint(g, r, [0.9, 0.9, 0.9], 0.25, 0.2);
    leafOut(g, r, 'lIvy', [x, y, z], 1.57 + r.g() * 1.2, r.r(-1.1, 0.2), L, L, 0.6, sh, 0.55, 1, 2, 0.15);
  }
  return g;
}

/** Spray of foliage growing from `o` along `d`, arched and twisted. */
export function bough(g: Geo, r: Rand, id: CellId, o: V3, d: V3, face: V3, L: number, sh: Sh, ao0: number, ao1: number, lod: number, droop = 0.5) {
  const [u0, v0, u1, v1] = uvOf(id), b = g.count, rows = lod ? 1 : 2;
  let side = cross(d, face); side = len(side) < 0.05 ? perp(d) : norm(side); side = rot(side, d, r.g() * 0.5);
  let p = o, dir = d; const tw = r.g() * 0.6;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, up = norm(cross(side, dir)), sd = rot(side, dir, tw * t);
    for (const s of [-1, 1]) {
      const q = madd(p, sd, s * L * 0.5);
      g.V(q, norm(lerp3(sh(q), norm(madd(up, sd, s * 0.5)), 0.15)), s < 0 ? u0 : u1, mix(v0, v1, t), mix(ao0, ao1, t));
    }
    if (i) { const m = b + i * 2; g.quad(m - 2, m - 1, m + 1, m); }
    p = madd(p, dir, L / rows); dir = norm(madd(dir, UP, -droop / rows));
  }
}

/** Crown clump: a domed heart of dense foliage inside bent sprays fanning out through a rounded volume. */
export function crownLobe(g: Geo, r: Rand, ids: CellId[], heart: CellId, c: V3, R: number, n: number, sh: Sh, ao: number, lod: number, col?: V3, open = false) {
  const own: Sh = (p) => norm(lerp3(sh(p), norm(add(norm(sub(p, c)), [0, 0.5, 0])), 0.35));
  const a0 = r.r(0, TAU), k = open ? 0 : lod ? 2 : 3;
  for (let i = 0; i < k; i++) {
    const d = r.jit(rot(fib(i, k, -0.7), UP, a0), 0.4);
    tint(g, r, col, 0.14, 0.8);
    pad(g, r, heart, madd(c, [d[0], d[1] * 0.7, d[2]], R * r.r(0.3, 0.55)), r.jit(d, 0.6), R * (lod ? 1.0 : 0.8) * r.r(0.85, 1.15), 0.35, own, clamp(ao * (0.85 + 0.12 * d[1]), 0.3, 1), 4, 0.2, 0);
  }
  for (let i = 0; i < n; i++) {
    const f = fib(i, n, -0.6), d = r.jit(rot(f, UP, a0 + 1), 0.45), inner = open && !lod && i % 4 === 0;
    const L = R * (lod ? 2.3 : 1.7) * r.r(0.8, 1.2), grow = norm(add(d, [0, 0.25, 0]));
    const o = madd(madd(c, [d[0], d[1] * 0.75, d[2]], R * (inner ? 0.15 : r.r(0.6, 0.95))), grow, -L * 0.5);
    // Faces alternate between outward and upward so the clump is filled from every side.
    const face = i % 3 === 0 ? norm(add(UP, r.dir())) : i % 3 === 1 ? norm(add(d, [0, 0.6, 0])) : r.dir();
    tint(g, r, col, 0.16, 1);
    const A = clamp(ao * (0.8 + 0.3 * (d[1] * 0.5 + 0.5)) * (inner ? 0.7 : 1), 0.3, 1);
    bough(g, r, r.pick(ids), o, grow, face, L * (open ? 0.85 : 1), own, A * 0.7, A, lod, r.r(0.2, 0.8));
  }
}
