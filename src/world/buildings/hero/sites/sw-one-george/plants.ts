// Clipped trees and the leafy hedge along the frontage.
import type { Vec2, Vec3 } from '../../../core/types';
import { Batch, U, WEST, add, card, cross, hash, norm } from './kit';
import type { K } from './kit';
import { M } from './look';

const UV4: Vec2[] = [[0, 0], [0.3, 0], [0.3, 0.3], [0, 0.3]];

/** One diamond leaf from `p` along `t`. */
function leaf(b: Batch, p: Vec3, t: Vec3, w: Vec3, L: number, W: number, n: Vec3) {
  const m = add(p, t, L * 0.45);
  card(b, [p, add(m, w, W), add(p, t, L), add(m, w, -W)], n, UV4);
}

/** Leaves scattered through an ellipsoid, lighter toward the outside and the top. */
function clump(bs: Batch[], c: Vec3, rx: number, ry: number, n: number, size: number, seed: number, bias = 0) {
  for (let i = 0; i < n; i++) {
    const y = hash(i, seed, 1) * 2 - 1, r = Math.sqrt(1 - y * y), a = hash(i, seed, 2) * 6.283;
    const d: Vec3 = [Math.cos(a) * r, y, Math.sin(a) * r], dep = 0.7 + 0.35 * hash(i, seed, 3);
    const p: Vec3 = [c[0] + d[0] * rx * dep, c[1] + d[1] * ry * dep, c[2] + d[2] * rx * dep];
    const t = norm([d[0] + hash(i, seed, 4) * 1.6 - 0.8, d[1] * 0.6 + hash(i, seed, 5) * 1.2 - 0.8, d[2] + hash(i, seed, 6) * 1.6 - 0.8]);
    const w = norm(cross(t, norm([d[0] + hash(i, seed, 7) - 0.5, d[1] + 0.6, d[2] + hash(i, seed, 8) - 0.5])));
    const L = size * (0.7 + hash(i, seed, 9) * 0.6);
    const tone = Math.max(0, Math.min(bs.length - 1, Math.floor((dep - 0.7) * 5 + y * 0.9 + 0.6 + bias + (hash(i, seed, 10) - 0.5) * 1.6)));
    leaf(bs[tone], p, t, w, L, L * 0.36, norm([d[0], d[1] * 0.7 + 0.6, d[2]]));
  }
}
const tones = () => M.leaves.map(() => new Batch());
const flush = (k: K, bs: Batch[]) => bs.forEach((b, i) => { k.use(M.leaves[i]); b.out(k.m); });

/** A small loose-crowned tree for the sky gardens. */
export function tree(k: K, u: number, e: number, h: number, s: number, seed: number) {
  if (k.far) return;
  const core = new Batch();
  const H = 3.6 * s, R = 1.5 * s, base = 1.0 * s;
  const c = k.P(u, h + (H + base) / 2, e), ry = (H - base) / 2;
  if (!k.near) { k.blob(core, c, R, ry, R, 6, 0.2, seed); k.use(M.leaf); core.out(k.m); return; }
  const t = new Batch(), bs = tones();
  k.beam(t, k.P(u, h, e), k.P(u, h + base + ry * 0.6, e), 0.1 * s, 3);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.4 + seed, p: Vec3 = [c[0] + Math.cos(a) * R * 0.5, c[1] + (hash(i, seed) - 0.5) * ry, c[2] + Math.sin(a) * R * 0.5];
    k.blob(core, p, R * 0.65, R * 0.55, R * 0.65, 5, 0.3, seed * 10 + i);
    clump(bs, p, R * 0.75, R * 0.65, 6, 0.9, seed * 10 + i);
  }
  k.use(M.bark); t.out(k.m);
  k.use(M.leaf); core.out(k.m);
  flush(k, bs);
}

/** A smooth tapered limb through a list of points. */
function limb(b: Batch, pts: Vec3[], r0: number, r1: number, sides = 8) {
  const k0 = b.p.length;
  let x: Vec3 = [1, 0, 0], len = 0;
  pts.forEach((p, j) => {
    const q = pts[Math.min(pts.length - 1, j + 1)], o = pts[Math.max(0, j - 1)];
    const d = norm([q[0] - o[0], q[1] - o[1], q[2] - o[2]]);
    const y = norm(cross(d, x)); x = cross(y, d);
    if (j) len += Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
    const r = r0 + ((r1 - r0) * j) / (pts.length - 1);
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2, n = add(add([0, 0, 0], x, Math.cos(a)), y, Math.sin(a));
      const rr = r * (1 + 0.08 * Math.sin(a * 3 + j));
      b.v(add(p, n, rr), n, (i / sides) * 6.28 * r0, len);
      if (i && j) { const c = k0 + j * (sides + 1) + i, e = c - sides - 1; b.i.push(e - 1, e, c, e - 1, c, c - 1); }
    }
  });
}

/** Points along a gently wandering curve from p to q. */
function curve(p: Vec3, q: Vec3, n: number, wob: number, seed: number): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = Math.sin(t * Math.PI) * wob;
    out.push([p[0] + (q[0] - p[0]) * t + Math.sin(t * 3 + seed) * s, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t + Math.cos(t * 2.5 + seed * 2) * s]);
  }
  return out;
}

/** Direction from the frontage toward the approaching race camera: north-west and a little down. */
const VIEW = norm([-U[0] * 0.8 + WEST[0] * 0.6, -0.25, -U[1] * 0.8 + WEST[1] * 0.6]);

/** One-sided diamond leaf facing `face`, shaded with normal `n`. */
function fleck(b: Batch, p: Vec3, t: Vec3, w: Vec3, L: number, Wd: number, face: Vec3, n: Vec3) {
  const m = add(p, t, L * 0.45), q = [p, add(m, w, Wd), add(p, t, L), add(m, w, -Wd)];
  const g = cross([q[1][0] - p[0], q[1][1] - p[1], q[1][2] - p[2]], t), k0 = b.p.length;
  q.forEach((v, i) => b.v(v, n, (i & 1) * 0.3, (i >> 1) * 0.3));
  if (g[0] * face[0] + g[1] * face[1] + g[2] * face[2] >= 0) b.i.push(k0, k0 + 1, k0 + 2, k0, k0 + 2, k0 + 3);
  else b.i.push(k0, k0 + 2, k0 + 1, k0, k0 + 3, k0 + 2);
}

/** A ragged spray of foliage carrying the photographed canopy, facing `face`. */
function spray(b: Batch, c: Vec3, r: number, flat: number, face: Vec3, n: Vec3, seed: number, both = false) {
  const x = norm(cross(face, [0, 1, 0])), y = cross(x, face), N = 14, k0 = b.p.length;
  const ou = hash(seed, 1) * 5, ov = hash(seed, 2) * 5;
  b.v(add(c, face, r * 0.25), n, ou, ov);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, rr = r * (i % 2 ? 0.45 + 0.25 * hash(seed, i, 3) : 0.85 + 0.4 * hash(seed, i, 4));
    const px = Math.cos(a) * rr, py = Math.sin(a) * rr * flat;
    b.v(add(add(c, x, px), y, py), norm([n[0] + x[0] * px * 0.3, n[1] + py * 0.4, n[2] + x[2] * px * 0.3]), ou + px, ov + py);
  }
  // (x, y) winds clockwise seen from `face`
  for (let i = 0; i < N; i++) {
    const p = k0 + 1 + i, q = k0 + 1 + ((i + 1) % N);
    b.i.push(k0, q, p);
    if (both) b.i.push(k0, p, q);
  }
}

/** A mass of foliage: layered sprays fringed with loose leaves. */
function mass(core: Batch, bs: Batch[], c: Vec3, r: number, flat: number, seed: number, sprays = 6, flecks = 30, view: Vec3 = VIEW, size = 1.25) {
  for (let i = 0; i < sprays; i++) {
    const a = hash(seed, i, 1) * 6.283, d = r * 0.7 * Math.sqrt(hash(seed, i, 2));
    const o: Vec3 = [c[0] + Math.cos(a) * d, c[1] + (hash(seed, i, 3) - 0.5) * r * flat, c[2] + Math.sin(a) * d];
    const face = norm([view[0] + (hash(seed, i, 4) - 0.5) * 1.3, view[1] + (hash(seed, i, 5) - 0.6) * 0.8, view[2] + (hash(seed, i, 6) - 0.5) * 1.3]);
    spray(core, o, r * (0.35 + 0.25 * hash(seed, i, 7)), flat, face, norm([face[0] * 0.6, 0.8 + (o[1] - c[1]) / r, face[2] * 0.6]), seed * 10 + i);
  }
  for (let i = 0; i < flecks; i++) {
    const yv = hash(i, seed, 11) * 2 - 1, q = Math.sqrt(1 - yv * yv), a = hash(i, seed, 12) * 6.283;
    const d: Vec3 = [Math.cos(a) * q, yv, Math.sin(a) * q], dep = 0.75 + 0.4 * hash(i, seed, 13);
    const p: Vec3 = [c[0] + d[0] * r * dep, c[1] + d[1] * r * flat * dep, c[2] + d[2] * r * dep];
    const face = norm([view[0] + d[0] * 0.6 + (hash(i, seed, 14) - 0.5), view[1] + (hash(i, seed, 15) - 0.5), view[2] + d[2] * 0.6 + (hash(i, seed, 16) - 0.5)]);
    const x = norm(cross(face, [0, 1, 0])), y = cross(x, face), ang = hash(i, seed, 17) * 6.283;
    const t = add(add([0, 0, 0], x, Math.cos(ang)), y, Math.sin(ang)), w = cross(face, t);
    const L = (0.25 + 0.25 * hash(i, seed, 18)) * size;
    const tone = Math.max(0, Math.min(3, Math.floor(1.6 + yv * 1.2 + (hash(i, seed, 19) - 0.5) * 2)));
    fleck(bs[tone], p, t, w, L, L * 0.4, face, norm([d[0] * 0.7, d[1] * 0.6 + 0.7, d[2] * 0.7]));
  }
}

/** Continuous bed of strap-leaved plants laid out from u0 to u1, built only from `from` onward. */
export function hedge(k: K, u0: number, u1: number, e0: number, e1: number, h: number, top: number, from = u0) {
  if (k.far) return;
  const em = (e0 + e1) / 2, rw = (e1 - e0) / 2;
  const nu = Math.round((u1 - u0) / 0.7), step = (u1 - u0) / nu, i0 = Math.ceil((from - u0) / step), start = u0 + i0 * step;
  if (!k.near) { k.use(M.hedge).gbox(start, e0, h, u1, e1, h + top * 0.9); return; }
  k.use(M.kerb).gbox(start, e0, h - 0.6, u1, e1, h + 0.2);
  const core = new Batch(), bs = tones();
  const o0 = k.P(0, 0, 0), o1 = k.P(0, 0, -1), west = Math.atan2(o1[2] - o0[2], o1[0] - o0[0]);
  const height = (u: number) => top * (0.92 + 0.06 * Math.sin(u * 0.7) + 0.04 * Math.sin(u * 2.3 + 1));
  const prof: Vec2[] = [[-0.8, 0], [-0.95, 0.45], [-0.8, 0.82], [-0.3, 0.94], [0.4, 0.94], [0.85, 0.78], [0.9, 0]];
  for (let i = i0; i <= nu; i++) {
    const u = u0 + ((u1 - u0) * i) / nu, taper = Math.min(1, 0.55 + Math.min(i - i0, nu - i) * 0.3);
    const hh = height(u) * (0.65 + hash(i, u0, 3) * 0.15) * taper;
    prof.forEach(([q, t], j) => {
      const wob = 1 + (hash(i, j, u0) - 0.5) * 0.2;
      const c = k.P(u, h + t * hh, em + q * rw * 0.85 * wob * taper), o = k.P(u, h + t * hh + (t > 0.7 ? 1 : 0.5), em + q * rw * 0.85 + q);
      core.v(c, norm([o[0] - c[0], o[1] - c[1], o[2] - c[2]]), u, j * 0.7);
      if (i > i0 && j) { const A = (i - i0 - 1) * prof.length + j - 1, B = (i - i0) * prof.length + j - 1; core.i.push(A, B, B + 1, A, B + 1, A + 1, A, B + 1, B, A, A + 1, B + 1); }
    });
  }
  for (const u of [start, u1]) k.blob(core, k.P(u, h + top * 0.3, em), 0.4, top * 0.3, 0.4, 6, 0.2, u);
  const n = Math.round((u1 - u0) / 0.8);
  for (let i = 0; i < n; i++) {
    const u = u0 + ((i + 0.5) / n) * (u1 - u0), hh = height(u);
    if (u < start) continue;
    // tufts of upright strap leaves across the bed
    for (let j = 0; j < 9; j++) {
      const across = hash(i, j, 5) * 1.7 - 0.95;
      const o = k.P(u + (hash(i, j, 6) - 0.5) * 0.9, h + hh * (0.15 + 0.3 * hash(i, j, 2)), em + rw * across);
      for (let q = 0; q < 6; q++) {
        const a = west + (q - 2.5) * 0.75 + (hash(i, j, 1) - 0.5), L = hh * (0.55 + hash(i, j, q + 10) * 0.4);
        const d: Vec3 = [Math.cos(a), 0, Math.sin(a)], w: Vec3 = [-d[2], 0, d[0]];
        const rise = 0.9 + 1.6 * hash(i, j, q + 20);
        const tone = Math.min(3, Math.floor(0.6 + hash(i, j, q + 30) * 2.8));
        fleck(bs[tone], o, norm([d[0], rise, d[2]]), norm(add(w, [0, 1, 0], (hash(i, j, q) - 0.5) * 0.8)), L, 0.075, VIEW, norm([d[0] * 0.7, 1, d[2] * 0.7]));
      }
    }
  }
  k.use(M.hedge); core.out(k.m);
  flush(k, bs);
}

/** A clipped street tree in front of the colonnade: a short trunk under a broad, rounded crown. */
export function roundTree(k: K, u: number, e: number, h: number, s: number, seed: number) {
  if (k.far) return;
  const t = new Batch(), core = new Batch(), bs = tones();
  const R = 2.45 * s, base = 2.5 * s, ry = 3.0 * s, c = k.P(u, h + base + ry, e);
  if (!k.near) { k.blob(core, c, R, ry, R, 6, 0.2, seed); k.use(M.leaf); core.out(k.m); return; }
  limb(t, curve(k.P(u, h, e), k.P(u, h + base + ry * 0.8, e), 3, 0.08, seed), 0.17 * s, 0.09 * s, 6);
  k.blob(core, [c[0], c[1] - ry * 0.1, c[2]], R * 0.68, ry * 0.72, R * 0.68, 10, 0.22, seed);
  // the crown is widest low down and narrows toward the top
  for (let i = 0; i < 15; i++) {
    const f = (i + 0.5) / 15, yv = f * 1.7 - 0.8, q = Math.sqrt(Math.max(0, 1 - yv * yv)) * (1.08 - 0.3 * yv), a = i * 2.4 + seed;
    const p: Vec3 = [c[0] + Math.cos(a) * q * R * 0.66, c[1] + yv * ry * 0.72, c[2] + Math.sin(a) * q * R * 0.66];
    mass(core, bs, p, R * (0.5 + 0.1 * hash(seed, i, 3)), 0.9, seed * 50 + i, 5, 44, VIEW, 0.62);
  }
  // crowns are clipped flat on the side facing the glass
  const w = k.P(u, h, e - 1), o = k.P(u, h, e), nx = w[0] - o[0], nz = w[2] - o[2];
  for (const b of [core, ...bs]) for (const p of b.p) {
    const d = (p[0] - o[0]) * nx + (p[2] - o[2]) * nz, q = d < 0 ? d * 0.5 : d * 0.25;
    p[0] -= nx * q; p[2] -= nz * q;
  }
  k.use(M.bark); t.out(k.m);
  k.use(M.canopy); core.out(k.m);
  flush(k, bs);
}
