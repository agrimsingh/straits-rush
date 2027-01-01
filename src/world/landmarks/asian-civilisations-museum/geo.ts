// Low-level modelling helpers. In a facade frame x runs along the wall, y up and +z outward.
import type { MeshBuilder, Surface, Vec3 } from '../_kit/kit';

export type G = MeshBuilder;
export const q4 = (b: G, a: number, c: number, d: number, e: number) => { b.tri(a, c, d); b.tri(a, d, e); };

/** Front-facing rectangle; UVs default to frame coordinates so patterns run on across pieces. */
export function front(b: G, m: Surface, x0: number, x1: number, y0: number, y1: number, z = 0, uv?: [number, number]) {
  if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
  const [u, v] = uv ?? [0, 0];
  b.begin(m);
  q4(b, b.vert(x0, y0, z, 0, 0, 1, x0 - u, y0 - v), b.vert(x1, y0, z, 0, 0, 1, x1 - u, y0 - v), b.vert(x1, y1, z, 0, 0, 1, x1 - u, y1 - v), b.vert(x0, y1, z, 0, 0, 1, x0 - u, y1 - v));
}
export function back(b: G, m: Surface, x0: number, x1: number, y0: number, y1: number, z: number) {
  if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
  b.begin(m);
  q4(b, b.vert(x1, y0, z, 0, 0, -1, -x1, y0), b.vert(x0, y0, z, 0, 0, -1, -x0, y0), b.vert(x0, y1, z, 0, 0, -1, -x0, y1), b.vert(x1, y1, z, 0, 0, -1, -x1, y1));
}
/** Horizontal rectangle. */
export function flat(b: G, m: Surface, x0: number, x1: number, y: number, z0: number, z1: number, up = true) {
  if (x1 - x0 < 1e-3 || z1 - z0 < 1e-3) return;
  b.begin(m);
  const n = up ? 1 : -1, a = up ? z1 : z0, c = up ? z0 : z1;
  q4(b, b.vert(x0, y, a, 0, n, 0, x0, -a * n), b.vert(x1, y, a, 0, n, 0, x1, -a * n), b.vert(x1, y, c, 0, n, 0, x1, -c * n), b.vert(x0, y, c, 0, n, 0, x0, -c * n));
}
/** Side rectangle at x facing dir. */
export function side(b: G, m: Surface, x: number, y0: number, y1: number, z0: number, z1: number, dir: 1 | -1) {
  if (z1 - z0 < 1e-3 || y1 - y0 < 1e-3) return;
  b.begin(m);
  const a = dir > 0 ? z1 : z0, c = dir > 0 ? z0 : z1;
  q4(b, b.vert(x, y0, a, dir, 0, 0, -a * dir, y0), b.vert(x, y0, c, dir, 0, 0, -c * dir, y0), b.vert(x, y1, c, dir, 0, 0, -c * dir, y1), b.vert(x, y1, a, dir, 0, 0, -a * dir, y1));
}
/** Box. Faces: f front, k back, l left, r right, t top, b bottom. */
export function bx(b: G, m: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, f = 'flrtb') {
  if (f.includes('f')) front(b, m, x0, x1, y0, y1, z1);
  if (f.includes('k')) back(b, m, x0, x1, y0, y1, z0);
  if (f.includes('l')) side(b, m, x0, y0, y1, z0, z1, -1);
  if (f.includes('r')) side(b, m, x1, y0, y1, z0, z1, 1);
  if (f.includes('t')) flat(b, m, x0, x1, y1, z0, z1, true);
  if (f.includes('b')) flat(b, m, x0, x1, y0, z0, z1, false);
}
/** Centred box standing on y. */
export const cb = (b: G, m: Surface, x: number, y: number, z: number, w: number, h: number, d: number, f = 'flrkt') =>
  bx(b, m, x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2, f);

/** Box with chamfered vertical front edges. */
export function chamfer(b: G, m: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c = 0.03, f = 't') {
  front(b, m, x0 + c, x1 - c, y0, y1, z1);
  side(b, m, x0, y0, y1, z0, z1 - c, -1); side(b, m, x1, y0, y1, z0, z1 - c, 1);
  b.quad(m, [x0, y0, z1 - c], [x0 + c, y0, z1], [x0 + c, y1, z1], [x0, y1, z1 - c]);
  b.quad(m, [x1 - c, y0, z1], [x1, y0, z1 - c], [x1, y1, z1 - c], [x1 - c, y1, z1]);
  const p = (y: number): Vec3[] => [[x0, y, z0], [x0, y, z1 - c], [x0 + c, y, z1], [x1 - c, y, z1], [x1, y, z1 - c], [x1, y, z0]];
  if (f.includes('t')) b.poly(m, p(y1));
  if (f.includes('b')) b.poly(m, p(y0).reverse());
}

export interface Hole { x0: number; x1: number; y0: number; y1: number }

/** Wall with rectangular openings. */
export function pierced(b: G, m: Surface, x0: number, x1: number, y0: number, y1: number, holes: Hole[], z = 0, draw: (b: G, m: Surface, x0: number, x1: number, y0: number, y1: number, z: number) => void = front) {
  const hs = holes.filter((h) => h.x1 > x0 && h.x0 < x1 && h.y1 > y0 && h.y0 < y1);
  const cuts = [...new Set([x0, x1, ...hs.flatMap((h) => [Math.max(x0, h.x0), Math.min(x1, h.x1)])])].sort((a, c) => a - c);
  const spans = (x: number) => {
    const col = hs.filter((h) => h.x0 <= x && h.x1 >= x).sort((a, c) => a.y0 - c.y0), out: [number, number][] = [];
    let y = y0;
    for (const h of col) { if (h.y0 > y) out.push([y, h.y0]); y = Math.max(y, h.y1); }
    if (y < y1) out.push([y, y1]);
    return out;
  };
  let start = cuts[0], cur = spans((cuts[0] + cuts[1]) / 2);
  for (let i = 1; i < cuts.length; i++) {
    const next = i < cuts.length - 1 ? spans((cuts[i] + cuts[i + 1]) / 2) : null;
    if (next && next.join() === cur.join()) continue;
    for (const [a, c] of cur) draw(b, m, start, cuts[i], a, c, z);
    start = cuts[i]; if (next) cur = next;
  }
}
export function reveal(b: G, m: Surface, h: Hole, depth: number, z = 0, sill = true) {
  side(b, m, h.x0, h.y0, h.y1, z - depth, z, 1); side(b, m, h.x1, h.y0, h.y1, z - depth, z, -1);
  flat(b, m, h.x0, h.x1, h.y1, z - depth, z, false);
  if (sill) flat(b, m, h.x0, h.x1, h.y0, z - depth, z, true);
}

/**
 * Moulding swept along x. The profile lists [z, y] from the wall outward under the moulding, up its face and back over the top.
 * e0/e1 extend each end by that multiple of the projection (1 mitres an outer corner, -1 an inner one).
 */
export function mould(b: G, m: Surface, x0: number, x1: number, prof: readonly (readonly [number, number])[], e0 = 0, e1 = 0, caps = false) {
  b.begin(m);
  let v = prof[0][1];
  for (let i = 0; i + 1 < prof.length; i++) {
    const [za, ya] = prof[i], [zb, yb] = prof[i + 1], l = Math.hypot(zb - za, yb - ya);
    if (l < 1e-5) continue;
    const nz = (yb - ya) / l, ny = -(zb - za) / l;
    const a0 = x0 - za * e0, a1 = x1 + za * e1, c0 = x0 - zb * e0, c1 = x1 + zb * e1;
    q4(b, b.vert(a0, ya, za, 0, ny, nz, a0, v), b.vert(a1, ya, za, 0, ny, nz, a1, v), b.vert(c1, yb, zb, 0, ny, nz, c1, v + l), b.vert(c0, yb, zb, 0, ny, nz, c0, v + l));
    v += l;
  }
  if (caps) {
    b.poly(m, prof.map(([z, y]) => [x0, y, z] as Vec3));
    b.poly(m, prof.map(([z, y]) => [x1, y, z] as Vec3).reverse());
  }
}

/** Point on an elliptical arch. */
export const arc = (cx: number, cy: number, rx: number, ry: number, t: number): [number, number] => [cx - Math.cos(t * Math.PI) * rx, cy + Math.sin(t * Math.PI) * ry];

/** Spandrel filling the rectangle above an arch up to `top`. */
export function spandrel(b: G, m: Surface, cx: number, cy: number, rx: number, ry: number, top: number, z: number, n: number, rear = false) {
  b.begin(m);
  const s = rear ? -1 : 1;
  let A = -1, C = -1;
  for (let i = 0; i <= n; i++) {
    const [x, y] = arc(cx, cy, rx, ry, i / n);
    const a = b.vert(x, y, z, 0, 0, s, x * s, y), c = b.vert(x, top, z, 0, 0, s, x * s, top);
    if (i) { if (rear) q4(b, a, A, C, c); else q4(b, A, a, c, C); }
    A = a; C = c;
  }
}
/** Intrados of an arch. */
export function intrados(b: G, m: Surface, cx: number, cy: number, rx: number, ry: number, z0: number, z1: number, n: number) {
  b.begin(m);
  let A = -1, C = -1;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI, [x, y] = arc(cx, cy, rx, ry, i / n), nx = Math.cos(t), ny = -Math.sin(t), u = t * rx;
    const a = b.vert(x, y, z1, nx, ny, 0, u, z1), c = b.vert(x, y, z0, nx, ny, 0, u, z0);
    if (i) q4(b, A, a, c, C);
    A = a; C = c;
  }
}
/** Raised archivolt band. */
export function archivolt(b: G, m: Surface, cx: number, cy: number, rx: number, ry: number, w: number, z: number, d: number, n: number) {
  b.begin(m);
  let A = -1, C = -1, D = -1;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI, [x, y] = arc(cx, cy, rx, ry, i / n), [X, Yy] = arc(cx, cy, rx + w, ry + w, i / n);
    const a = b.vert(x, y, z + d, 0, 0, 1, x, y), c = b.vert(X, Yy, z + d, 0, 0, 1, X, Yy);
    const e = b.vert(X, Yy, z, -Math.cos(t), Math.sin(t), 0.6, t * rx, 0);
    if (i) { q4(b, A, a, c, C); q4(b, C, c, e, D); }
    A = a; C = c; D = e;
  }
}
/** Filled half-disc; UVs relative to (u, v). */
export function fan(b: G, m: Surface, cx: number, cy: number, rx: number, ry: number, z: number, n: number, u = cx - rx, v = cy) {
  b.begin(m);
  const o = b.vert(cx, cy, z, 0, 0, 1, cx - u, cy - v);
  let p = -1;
  for (let i = 0; i <= n; i++) {
    const [x, y] = arc(cx, cy, rx, ry, i / n), k = b.vert(x, y, z, 0, 0, 1, x - u, cy - v + (y - cy));
    if (i) b.tri(o, k, p);
    p = k;
  }
}
/** Arbitrary planar polygon with explicit UVs, wound to face `hint`. */
export function facet(b: G, m: Surface, pts: Vec3[], uv: (p: Vec3) => [number, number], hint: Vec3 = [0, 1, 0]) {
  const [a, c, d] = pts;
  let n: [number, number, number] = [(c[1] - a[1]) * (d[2] - a[2]) - (c[2] - a[2]) * (d[1] - a[1]), (c[2] - a[2]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[2] - a[2]), (c[0] - a[0]) * (d[1] - a[1]) - (c[1] - a[1]) * (d[0] - a[0])];
  const l = Math.hypot(...n) || 1;
  let P = pts;
  if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) { n = [-n[0], -n[1], -n[2]]; P = [...pts].reverse(); }
  b.begin(m);
  const ids = P.map((p) => b.vert(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, ...uv(p)));
  for (let i = 1; i + 1 < ids.length; i++) b.tri(ids[0], ids[i], ids[i + 1]);
}
/** Run fn in a facade frame from p to q: x along the segment, +z to the right of travel seen from above. */
export function along(b: G, p: readonly [number, number], q: readonly [number, number], fn: (L: number) => void) {
  const dx = q[0] - p[0], dz = q[1] - p[1];
  b.at(p[0], 0, p[1], -Math.atan2(dz, dx), () => fn(Math.hypot(dx, dz)));
}
/** Horizontal disc. */
export function disc(b: G, m: Surface, x: number, y: number, z: number, r: number, n: number, up = true) {
  b.begin(m);
  const s = up ? 1 : -1, o = b.vert(x, y, z, 0, s, 0, 0, 0);
  let p = -1;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2, u = Math.cos(t) * r, v = Math.sin(t) * r, k = b.vert(x + u, y, z + v, 0, s, 0, u, v);
    if (i) { if (up) b.tri(o, k, p); else b.tri(o, p, k); }
    p = k;
  }
}
