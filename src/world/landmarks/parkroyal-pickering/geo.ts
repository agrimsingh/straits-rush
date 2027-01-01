// Low-level emitters for contoured edges and simple boxes.
import type { MeshBuilder, Surface, Vec2, Vec3 } from '../_kit/kit';
import type { Edge } from './plan';

type Y = number | ((i: number) => number);
const yAt = (y: Y, i: number) => (typeof y === 'number' ? y : y(i));
/** One quad of a strip, wound to face the edge's outside. */
function quad(b: MeshBuilder, flip: boolean, A: number, B: number, a: number, c: number) {
  if (flip) { b.tri(A, c, a); b.tri(A, B, c); } else { b.tri(A, a, c); b.tri(A, c, B); }
}

/** Vertical strip along an edge, facing outward. v is height. */
export function band(b: MeshBuilder, s: Surface, e: Edge, lo: Y, hi: Y, inward = false) {
  b.begin(s);
  const k = inward ? -1 : 1;
  let A = -1, B = -1;
  for (let i = 0; i < e.p.length; i++) {
    const [x, z] = e.p[i], [nx, nz] = e.n[i], y0 = yAt(lo, i), y1 = yAt(hi, i);
    const a = b.vert(x, y0, z, nx * k, 0, nz * k, e.s[i], y0), c = b.vert(x, y1, z, nx * k, 0, nz * k, e.s[i], y1);
    if (i) quad(b, inward !== !!e.flip, A, B, a, c);
    A = a; B = c;
  }
}

/** Skin between two edges with matching points. The face looks up or down, and outward when vertical. */
export function ribbon(b: MeshBuilder, s: Surface, e0: Edge, h0: Y, e1: Edge, h1: Y, up = true) {
  b.begin(s);
  const flat = Math.abs(yAt(h1, 0) - yAt(h0, 0)) < 0.3;
  let A = -1, B = -1;
  for (let i = 0; i < e0.p.length; i++) {
    const p = e0.p[i], q = e1.p[i], [nx, nz] = e0.n[i], y0 = yAt(h0, i), y1 = yAt(h1, i);
    const run = (q[0] - p[0]) * nx + (q[1] - p[1]) * nz, rise = y1 - y0;
    let h = Math.abs(rise), v = Math.abs(run) * (up ? 1 : -1);
    // Lean the normal toward the open side of the slope.
    if ((rise > 0) === (run > 0) ? up : !up) h = -h;
    if (Math.abs(run) < 1e-4) h = Math.abs(rise);
    const l = Math.hypot(h, v) || 1; h /= l; v /= l;
    const a = b.vert(p[0], y0, p[1], nx * h, v, nz * h, flat ? p[0] : e0.s[i], flat ? -p[1] : y0);
    const c = b.vert(q[0], y1, q[1], nx * h, v, nz * h, flat ? q[0] : e0.s[i], flat ? -q[1] : y1);
    if (i) {
      const o = e0.p[i - 1];
      const ux = p[0] - o[0], uz = p[1] - o[1], vx = q[0] - o[0], vz = q[1] - o[1];
      const cx = -uz * rise, cy = uz * vx - ux * vz, cz = ux * rise;
      if (cx * nx * h + cy * v + cz * nz * h >= 0) { b.tri(A, a, c); b.tri(A, c, B); } else { b.tri(A, c, a); b.tri(A, B, c); }
    }
    A = a; B = c;
  }
}

/** Flat quad with explicit outward normal; winding is fixed automatically. */
export function face(b: MeshBuilder, s: Surface, pts: readonly Vec3[], n: Vec3, uv?: readonly [number, number][]) {
  b.begin(s);
  const [p, q, r] = pts;
  const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
  const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  const l = Math.hypot(n[0], n[2]) || 1;
  const ids = pts.map((t, i) => {
    let u: number, v: number;
    if (uv) [u, v] = uv[i];
    else if (Math.abs(n[1]) > 0.7) { u = t[0]; v = -t[2]; } else { u = (t[0] * n[2] - t[2] * n[0]) / l; v = t[1]; }
    return b.vert(t[0], t[1], t[2], n[0], n[1], n[2], u, v);
  });
  for (let i = 1; i < ids.length - 1; i++) d >= 0 ? b.tri(ids[0], ids[i], ids[i + 1]) : b.tri(ids[0], ids[i + 1], ids[i]);
}

/** Vertical rectangle between two plan points, facing n. */
export function panel(b: MeshBuilder, s: Surface, a: Vec2, c: Vec2, y0: number, y1: number, n: Vec2, u0?: number) {
  const pts: Vec3[] = [[a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]]];
  if (u0 === undefined) return face(b, s, pts, [n[0], 0, n[1]]);
  const u1 = u0 + Math.hypot(c[0] - a[0], c[1] - a[1]);
  face(b, s, pts, [n[0], 0, n[1]], [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]);
}
export function slab(b: MeshBuilder, s: Surface, x0: number, x1: number, z0: number, z1: number, y: number, down = false) {
  face(b, s, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, down ? -1 : 1, 0]);
}

/** Axis-aligned box. `skip` lists faces to leave out: x X y Y z Z. */
export function cube(b: MeshBuilder, s: Surface, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'y') {
  if (!skip.includes('x')) panel(b, s, [x0, z0], [x0, z1], y0, y1, [-1, 0]);
  if (!skip.includes('X')) panel(b, s, [x1, z1], [x1, z0], y0, y1, [1, 0]);
  if (!skip.includes('z')) panel(b, s, [x1, z0], [x0, z0], y0, y1, [0, -1]);
  if (!skip.includes('Z')) panel(b, s, [x0, z1], [x1, z1], y0, y1, [0, 1]);
  if (!skip.includes('Y')) slab(b, s, x0, x1, z0, z1, y1);
  if (!skip.includes('y')) slab(b, s, x0, x1, z0, z1, y0, true);
}

/** Round column with a few rows so vertex shading can vary. */
export function column(b: MeshBuilder, s: Surface, x: number, z: number, y0: number, y1: number, r: number, seg: number) {
  const h = y1 - y0;
  b.lathe(s, b.near && h > 6 ? [[r, 0], [r, 1.5], [r, h - 2], [r, h]] : [[r, 0], [r, h]], x, y0, z, seg);
}


/** Horizontal strip between two edges, each triangle facing the way its offset implies. */
export function ledge(b: MeshBuilder, upS: Surface, downS: Surface | null, e0: Edge, e1: Edge, y: number) {
  for (let j = 0; j < e0.p.length - 1; j++) {
    const q = [e0.p[j], e0.p[j + 1], e1.p[j + 1], e1.p[j]];
    for (const t of [[0, 1, 2], [0, 2, 3]]) {
      const [a, c, d] = t.map((i) => q[i]);
      const cy = (c[1] - a[1]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[1] - a[1]);
      if (Math.abs(cy) < 1e-5) continue;
      // An inward e1 gives positive cy on an ordinary edge.
      const up = downS === null || (cy > 0) !== !!e0.flip;
      face(b, up ? upS : downS!, [a, c, d].map((p) => [p[0], y, p[1]] as Vec3), [0, up ? 1 : -1, 0]);
    }
  }
}
