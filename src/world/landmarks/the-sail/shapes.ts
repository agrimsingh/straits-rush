import type { MeshBuilder, Surf } from '../_kit/kit';
import type { Vec3 } from '../_kit/meta';

/** Emit a flat quad whose winding is chosen to face `out`. UV = [u0, v0, u1, v1]; a→b along u, a→d along v. */
export function face(b: MeshBuilder, s: Surf, a: Vec3, bb: Vec3, c: Vec3, d: Vec3, out: Vec3, uv?: readonly [number, number, number, number]) {
  let e1x = c[0] - a[0], e1y = c[1] - a[1], e1z = c[2] - a[2];
  let e2x = d[0] - bb[0], e2y = d[1] - bb[1], e2z = d[2] - bb[2];
  let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return;
  nx /= l; ny /= l; nz /= l;
  const flip = nx * out[0] + ny * out[1] + nz * out[2] < 0;
  if (flip) { nx = -nx; ny = -ny; nz = -nz; }
  e1x = bb[0] - a[0]; e1y = bb[1] - a[1]; e1z = bb[2] - a[2];
  e2x = d[0] - a[0]; e2y = d[1] - a[1]; e2z = d[2] - a[2];
  const u0 = uv ? uv[0] : 0, v0 = uv ? uv[1] : 0;
  const u1 = uv ? uv[2] : Math.hypot(e1x, e1y, e1z), v1 = uv ? uv[3] : Math.hypot(e2x, e2y, e2z);
  b.begin(s);
  const i0 = b.vert(a[0], a[1], a[2], nx, ny, nz, u0, v0);
  const i1 = b.vert(bb[0], bb[1], bb[2], nx, ny, nz, u1, v0);
  const i2 = b.vert(c[0], c[1], c[2], nx, ny, nz, u1, v1);
  const i3 = b.vert(d[0], d[1], d[2], nx, ny, nz, u0, v1);
  if (flip) { b.tri(i0, i2, i1); b.tri(i0, i3, i2); } else { b.tri(i0, i1, i2); b.tri(i0, i2, i3); }
}

/** One facade plane of a rectangle in the current frame: maps (along, y, outward) to xyz. */
export interface Side {
  len: number;
  out: Vec3;
  p: (u: number, y: number, o?: number) => Vec3;
}

/** Side running from (x0,z0) to (x1,z1); `out` is the outward xz direction. */
export function side(x0: number, z0: number, x1: number, z1: number, ox: number, oz: number): Side {
  const len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len;
  return { len, out: [ox, 0, oz], p: (u, y, o = 0) => [x0 + dx * u + ox * o, y, z0 + dz * u + oz * o] };
}

/** The four sides of an axis-aligned rectangle: n (-z), s (+z), w (-x), e (+x). */
export function sides(x0: number, z0: number, x1: number, z1: number) {
  return {
    n: side(x1, z0, x0, z0, 0, -1),
    s: side(x0, z1, x1, z1, 0, 1),
    w: side(x0, z0, x0, z1, -1, 0),
    e: side(x1, z1, x1, z0, 1, 0),
  };
}

/** Flat panel on a side with metric uvs (v = y). */
export function panel(b: MeshBuilder, s: Surf, f: Side, u0: number, u1: number, y0: number, y1: number, o = 0, top1 = y1, uo = 0) {
  face(b, s, f.p(u0, y0, o), f.p(u1, y0, o), f.p(u1, top1, o), f.p(u0, y1, o), f.out, [u0 + uo, y0, u1 + uo, y1]);
}

/** Ledge projecting from a side: front, top and underside, plus end caps when asked. */
export function ledge(b: MeshBuilder, s: Surf, f: Side, u0: number, u1: number, y: number, h: number, depth: number, ends = false) {
  face(b, s, f.p(u0, y, depth), f.p(u1, y, depth), f.p(u1, y + h, depth), f.p(u0, y + h, depth), f.out, [u0, y, u1, y + h]);
  face(b, s, f.p(u0, y + h, 0), f.p(u1, y + h, 0), f.p(u1, y + h, depth), f.p(u0, y + h, depth), [0, 1, 0]);
  face(b, s, f.p(u0, y, 0), f.p(u1, y, 0), f.p(u1, y, depth), f.p(u0, y, depth), [0, -1, 0]);
  if (ends) {
    const a = f.p(u0, 0), c = f.p(u0 + 1, 0);
    const d: Vec3 = [c[0] - a[0], 0, c[2] - a[2]];
    face(b, s, f.p(u0, y, 0), f.p(u0, y, depth), f.p(u0, y + h, depth), f.p(u0, y + h, 0), [-d[0], 0, -d[2]]);
    face(b, s, f.p(u1, y, 0), f.p(u1, y, depth), f.p(u1, y + h, depth), f.p(u1, y + h, 0), d);
  }
}
