// Small modelling helpers. Most work in a facade frame: x along the wall, z outward.
import type { MeshBuilder, Surface } from '../_kit/kit';

export const hash = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/** Front quad in the facade frame. */
export const front = (b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, u0 = x0) =>
  b.quad(s, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [u0, y0, u0 + x1 - x0, y1]);

/** Box without its back face. `ends` drops the side faces. */
export function bar(b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, caps = true, ends = true) {
  front(b, s, x0, x1, y0, y1, z1);
  if (ends) {
    b.quad(s, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [z0, y0, z1, y1]);
    b.quad(s, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [z1, y0, z0, y1]);
  }
  if (caps) {
    b.quad(s, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    b.quad(s, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  }
}

/** Horizontal face in the facade frame. */
export const flat = (b: MeshBuilder, s: Surface, x0: number, x1: number, y: number, z0: number, z1: number, down = false) =>
  down ? b.quad(s, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]) : b.quad(s, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]);

/** Side face at x, facing +x (dir 1) or -x (dir -1). */
export const side = (b: MeshBuilder, s: Surface, x: number, y0: number, y1: number, z0: number, z1: number, dir: number) =>
  dir > 0 ? b.quad(s, [x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], [0, y0, z1 - z0, y1])
    : b.quad(s, [x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], [0, y0, z1 - z0, y1]);

/** Work in a facade frame running from a to c, seen from outside with a on the left. fn gets the half length. */
export function run(b: MeshBuilder, a: readonly [number, number], c: readonly [number, number], fn: (hw: number) => void) {
  const dx = c[0] - a[0], dz = c[1] - a[1];
  b.at((a[0] + c[0]) / 2, 0, (a[1] + c[1]) / 2, Math.atan2(-dz, dx), () => fn(Math.hypot(dx, dz) / 2));
}
