// Small modelling helpers. Most work in a facade frame: x along the wall, z outward.
import { type Edge, type MeshBuilder, type Surface, type Vec3 } from '../_kit/kit';

export const hash = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export const onEdge = (b: MeshBuilder, e: Edge, fn: () => void) => b.at(e.mid[0], 0, e.mid[1], e.rotY, fn);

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

/** Flat disc facing +z. */
export function disc(b: MeshBuilder, s: Surface, x: number, y: number, z: number, r: number, n = 20) {
  b.poly(s, Array.from({ length: n }, (_, i): Vec3 => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r, z]));
}
