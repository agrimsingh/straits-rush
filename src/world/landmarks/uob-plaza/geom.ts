// Small modelling helpers for UOB Plaza. Most work in a facade frame: x along the wall, z outward.
import { type Edge, type MeshBuilder, type Surface, type Vec2, type Vec3 } from '../_kit/kit';

export const hash = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export const rect = (a: number, c: number, d: number, e: number): Vec2[] => [[a, c], [a, e], [d, e], [d, c]];
export const onEdge = (b: MeshBuilder, e: Edge, fn: () => void) => b.at(e.mid[0], 0, e.mid[1], e.rotY, fn);

/** Front quad in the facade frame. */
export const front = (b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number) =>
  b.quad(s, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [x0, y0, x1, y1]);

/** Box without its back face; cheaper than b.box for applied trim. */
export function bar(b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, caps = true) {
  front(b, s, x0, x1, y0, y1, z1);
  b.quad(s, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  b.quad(s, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
  if (caps) {
    b.quad(s, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    b.quad(s, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  }
}

/** Prism with chamfered vertical corners. */
export function post(b: MeshBuilder, s: Surface, x: number, z: number, hw: number, hd: number, y0: number, y1: number, c = 0.08, o: { top?: boolean; bottom?: boolean; rows?: number } = {}) {
  if (b.lod > 0) { b.box(s, [x - hw, y0, z - hd], [x + hw, y1, z + hd], { top: o.top ?? false, bottom: o.bottom, rows: o.rows }); return; }
  const r: Vec2[] = [[-hw + c, -hd], [hw - c, -hd], [hw, -hd + c], [hw, hd - c], [hw - c, hd], [-hw + c, hd], [-hw, hd - c], [-hw, -hd + c]];
  b.extrude(s, r.map(([a, d]): Vec2 => [x + a, z + d]), y0, y1, { top: o.top ?? false, bottom: o.bottom, smooth: 0, rows: o.rows });
}

/** Flat ring facing +z in the facade frame. */
export function hoop(b: MeshBuilder, s: Surface, x: number, y: number, z: number, r: number, w: number, n = 24, depth = 0.08) {
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const P = (a: number, rr: number, zz = z): Vec3 => [x + Math.cos(a) * rr, y + Math.sin(a) * rr, zz];
    b.quad(s, P(a0, r - w), P(a0, r), P(a1, r), P(a1, r - w));
    b.quad(s, P(a0, r), P(a0, r, z - depth), P(a1, r, z - depth), P(a1, r));
  }
}

/** The round medallion set into the glazing over each entrance. */
export function medallion(b: MeshBuilder, s: Surface, x: number, y: number, z: number, r: number) {
  hoop(b, s, x, y, z, r, r * 0.1, b.pick(28, 12));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, c = Math.cos(a), d = Math.sin(a);
    b.beam(s, [x + c * r * 0.4, y + d * r * 0.4, z - 0.04], [x + c * r * 0.95, y + d * r * 0.95, z - 0.04], r * 0.08, 0.08);
    const a2 = a + Math.PI / 2, k = r * 0.42;
    b.beam(s, [x + c * k, y + d * k, z - 0.04], [x + Math.cos(a2) * k, y + Math.sin(a2) * k, z - 0.04], r * 0.07, 0.08);
  }
}

/** Faces of Plaza One that the river-run approach sees. */
export const seen = (e: Edge) => e.n[1] < -0.3 || e.n[0] < -0.3 || e.mid[1] < -8;
