// Facade geometry helpers for the rebuilt IOI shell.
import { ringEdges, type MeshBuilder, type Ring, type Surf } from '../_kit/kit';
import type { Vec3 } from '../_kit/meta';
import type { Rect } from './layout';

export const UP: Vec3 = [0, 1, 0], DOWN: Vec3 = [0, -1, 0];
export type UV = readonly [number, number, number, number];

/** Flat quad facing `out`. a→b runs along u, a→d along v. `tilt` leans the shading normal upward. */
export function quad(b: MeshBuilder, s: Surf, a: Vec3, p: Vec3, c: Vec3, d: Vec3, out: Vec3, uv?: UV, tilt = 0) {
  const e1x = c[0] - a[0], e1y = c[1] - a[1], e1z = c[2] - a[2], e2x = d[0] - p[0], e2y = d[1] - p[1], e2z = d[2] - p[2];
  let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return;
  nx /= l; ny /= l; nz /= l;
  const flip = nx * out[0] + ny * out[1] + nz * out[2] < 0;
  if (flip) { nx = -nx; ny = -ny; nz = -nz; }
  ny += tilt;
  const [u0, v0, u1, v1] = uv ?? [0, 0, Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]), Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2])];
  b.begin(s);
  const i0 = b.vert(a[0], a[1], a[2], nx, ny, nz, u0, v0), i1 = b.vert(p[0], p[1], p[2], nx, ny, nz, u1, v0);
  const i2 = b.vert(c[0], c[1], c[2], nx, ny, nz, u1, v1), i3 = b.vert(d[0], d[1], d[2], nx, ny, nz, u0, v1);
  if (flip) { b.tri(i0, i2, i1); b.tri(i0, i3, i2); } else { b.tri(i0, i1, i2); b.tri(i0, i2, i3); }
}

/** A facade plane. u runs left to right seen from outside, o runs outward. */
export interface Wall { len: number; out: Vec3; dir: Vec3; p: (u: number, y: number, o?: number) => Vec3 }

export function wall(x0: number, z0: number, x1: number, z1: number, ox: number, oz: number): Wall {
  const len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len;
  return { len, out: [ox, 0, oz], dir: [dx, 0, dz], p: (u, y, o = 0) => [x0 + dx * u + ox * o, y, z0 + dz * u + oz * o] };
}
/** Walls of a ring, each running left to right seen from outside. */
export const walls = (r: Ring): Wall[] => ringEdges(r).map((e) => {
  const fwd = (e.b[0] - e.a[0]) * e.n[1] - (e.b[1] - e.a[1]) * e.n[0] > 0;
  const [a, b] = fwd ? [e.a, e.b] : [e.b, e.a];
  return wall(a[0], a[1], b[0], b[1], e.n[0], e.n[1]);
});
/** n runs west from x1, s runs east from x0, w runs south from z0, e runs north from z1. */
export const box4 = ([x0, z0, x1, z1]: Rect) => ({ n: wall(x1, z0, x0, z0, 0, -1), s: wall(x0, z1, x1, z1, 0, 1), w: wall(x0, z0, x0, z1, -1, 0), e: wall(x1, z1, x1, z0, 1, 0) });
export const all4 = (r: Rect) => Object.values(box4(r));
export const back = (f: Wall): Vec3 => [-f.dir[0], 0, -f.dir[2]];

export const panel = (b: MeshBuilder, s: Surf, f: Wall, u0: number, u1: number, y0: number, y1: number, o = 0, uv?: UV, tilt = 0) =>
  quad(b, s, f.p(u0, y0, o), f.p(u1, y0, o), f.p(u1, y1, o), f.p(u0, y1, o), f.out, uv ?? [u0, y0, u1, y1], tilt);

export const flat = (b: MeshBuilder, s: Surf, [x0, z0, x1, z1]: Rect, y: number, down = false) =>
  quad(b, s, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], down ? DOWN : UP, [x0, z0, x1, z1]);

/** Box on a wall. `faces` picks which of front, sides, top and bottom to draw. */
export function block(b: MeshBuilder, s: Surf, f: Wall, u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, faces = 'fstb', under: Surf = s) {
  if (faces.includes('f')) panel(b, s, f, u0, u1, y0, y1, o1);
  if (faces.includes('s')) {
    quad(b, s, f.p(u0, y0, o0), f.p(u0, y0, o1), f.p(u0, y1, o1), f.p(u0, y1, o0), back(f), [o0, y0, o1, y1]);
    quad(b, s, f.p(u1, y0, o0), f.p(u1, y0, o1), f.p(u1, y1, o1), f.p(u1, y1, o0), f.dir, [o0, y0, o1, y1]);
  }
  if (faces.includes('t')) quad(b, s, f.p(u0, y1, o0), f.p(u1, y1, o0), f.p(u1, y1, o1), f.p(u0, y1, o1), UP);
  if (faces.includes('b')) quad(b, under, f.p(u0, y0, o0), f.p(u1, y0, o0), f.p(u1, y0, o1), f.p(u0, y0, o1), DOWN);
}

export const hash = (i: number, k = 0) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
