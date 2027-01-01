// Modelling helpers in the current frame: x along the facade, y up, z outward.
import type { MeshBuilder, Surface, Vec2, Vec3 } from '../_kit/kit';

export const hash = (i: number) => Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1;

export const front = (b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number) =>
  b.quad(s, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [x0, y0, x1, y1]);
export const back = (b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number) =>
  b.quad(s, [x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], [x1, y0, x0, y1]);
export function side(b: MeshBuilder, s: Surface, x: number, y0: number, y1: number, z0: number, z1: number, dir: 1 | -1) {
  const [a, c] = dir > 0 ? [z1, z0] : [z0, z1];
  b.quad(s, [x, y0, a], [x, y0, c], [x, y1, c], [x, y1, a], [a, y0, c, y1]);
}
export function horiz(b: MeshBuilder, s: Surface, x0: number, x1: number, z0: number, z1: number, y: number, up = true) {
  const [a, c] = up ? [z1, z0] : [z0, z1];
  b.quad(s, [x0, y, a], [x1, y, a], [x1, y, c], [x0, y, c], [x0, a, x1, c]);
}
/** Box. flags: t top, b bottom, k back. */
export function blk(b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, flags = 'tbk') {
  front(b, s, x0, x1, y0, y1, z1);
  side(b, s, x0, y0, y1, z0, z1, -1); side(b, s, x1, y0, y1, z0, z1, 1);
  if (flags.includes('t')) horiz(b, s, x0, x1, z0, z1, y1);
  if (flags.includes('b')) horiz(b, s, x0, x1, z0, z1, y0, false);
  if (flags.includes('k')) back(b, s, x0, x1, y0, y1, z0);
}
/** Thin member on a wall; a flat strip beyond LOD0. */
export function member(b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, d = 0.08) {
  if (b.lod > 0) { front(b, s, x0, x1, y0, y1, z + d); return; }
  front(b, s, x0, x1, y0, y1, z + d);
  if (x1 - x0 < y1 - y0) { side(b, s, x0, y0, y1, z, z + d, -1); side(b, s, x1, y0, y1, z, z + d, 1); }
  else { horiz(b, s, x0, x1, z, z + d, y1); horiz(b, s, x0, x1, z, z + d, y0, false); }
}
/** Reveals of an opening recessed from z by d. */
export function reveal(b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, d: number) {
  side(b, s, x0, y0, y1, z - d, z, 1); side(b, s, x1, y0, y1, z - d, z, -1);
  horiz(b, s, x0, x1, z - d, z, y1, false); horiz(b, s, x0, x1, z - d, z, y0);
}
/** Work in a frame running from a to e, +z to the right of travel. */
export function edge(b: MeshBuilder, a: Vec2, e: Vec2, fn: (len: number) => void) {
  const dx = e[0] - a[0], dz = e[1] - a[1];
  b.at(a[0], 0, a[1], Math.atan2(-dz, dx), () => fn(Math.hypot(dx, dz)));
}
/** Each face of a rectangle, seen from outside. */
export function faces(b: MeshBuilder, x0: number, x1: number, z0: number, z1: number, fn: (len: number, f: 'n' | 's' | 'e' | 'w') => void) {
  edge(b, [x0, z1], [x1, z1], (l) => fn(l, 's'));
  edge(b, [x1, z1], [x1, z0], (l) => fn(l, 'e'));
  edge(b, [x1, z0], [x0, z0], (l) => fn(l, 'n'));
  edge(b, [x0, z0], [x0, z1], (l) => fn(l, 'w'));
}
/** Two-sided quad. */
export function both(b: MeshBuilder, s: Surface, p: Vec3[], uv?: readonly [number, number, number, number]) {
  b.quad(s, p[0], p[1], p[2], p[3], uv);
  b.quad(s, p[1], p[0], p[3], p[2], uv && [uv[2], uv[1], uv[0], uv[3]]);
}
/** Glazing with its storeys starting at `base`. */
export function glaze(b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, base: number, u0 = x0, v0 = y0) {
  b.shade({ phase: base }, () => b.quad(s, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [u0, v0, u0 + x1 - x0, v0 + y1 - y0]));
}
