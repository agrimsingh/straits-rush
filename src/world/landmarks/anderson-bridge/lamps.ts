import { spline, type MeshBuilder } from '../_kit/kit';
import { range, rod, type P3 } from '../_river-bridges/shape';
import { S } from './look';

/** Hexagonal lantern standing on y; about 0.72·k tall. */
export function lantern(b: MeshBuilder, x: number, y: number, z: number, k = 1) {
  if (b.lod === 2) return;
  if (b.lod === 1) {
    b.lathe(S.lamp, [[0.06 * k, 0.05 * k], [0.22 * k, 0.48 * k]], x, y, z, 4);
    b.lathe(S.iron, [[0.26 * k, 0.48 * k], [0, 0.72 * k]], x, y, z, 4);
    return;
  }
  const P = (pts: [number, number][]) => pts.map(([r, h]): [number, number] => [r * k, h * k]);
  b.lathe(S.iron, P([[0, -0.06], [0.05, 0.02], [0.12, 0.1]]), x, y, z, 6);
  b.lathe(S.lamp, P([[0.11, 0.1], [0.18, 0.46]]), x, y, z, 6, { flat: true });
  b.lathe(S.iron, P([[0.17, 0.45], [0.22, 0.47], [0.14, 0.56], [0.07, 0.6], [0.06, 0.66], [0, 0.74]]), x, y, z, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, c = Math.cos(a), d = -Math.sin(a);
    rod(b, S.iron, [x + c * 0.112 * k, y + 0.1 * k, z + d * 0.112 * k], [x + c * 0.182 * k, y + 0.46 * k, z + d * 0.182 * k], 0.013 * k, 3);
  }
}

export function iron(b: MeshBuilder, pts: P3[], r = 0.022, n = 0) {
  if (pts.length === 2) rod(b, S.iron, pts[0], pts[1], r, b.lod ? 3 : 4);
  else b.tube(S.iron, n ? spline(pts, n) : pts, r, { radial: 4, caps: false });
}

/** Spiral scroll in the XY plane. */
export const curl = (cx: number, cy: number, z: number, r: number, a0: number, turn: number, n = 10): P3[] =>
  range(0, 1, n).map((t) => { const a = a0 + turn * t, q = r * (1 - 0.72 * t); return [cx + Math.cos(a) * q, cy + Math.sin(a) * q, z]; });
