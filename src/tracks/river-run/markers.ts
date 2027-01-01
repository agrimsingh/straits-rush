// Channel marker piles and cloth pennants shared by the set pieces and the cut gates.
import { env } from '../../render/lighting/shared';
import { add, cross, norm, UP, type Soup, type V } from './meshkit';
import { M } from './surface';

const up = (p: V, h: number): V => [p[0], p[1] + h, p[2]];

/** Direction every pennant streams in. */
export function windDir(): V {
  const [x, z] = env.wind;
  return Math.hypot(x, z) > 0.1 ? norm([x, 0, z]) : norm([2.5, 0, -1.5]);
}

/**
 * Fixed channel beacon after the IALA-A marks used in Singapore: a steel pile with a dark wet foot,
 * a painted shaft, a ladder, a service platform, a topmark and a small lantern.
 * `o` is at the waterline.
 */
export function markerPile(g: Soup, o: V, h: number, col: number, mark: 'cross' | 'can', fine: boolean, lamp = 0xffd9a0) {
  const n = fine ? 10 : 6;
  g.surf(M.metal, 0.7, 0.3).paint(0x4a4640).tube(up(o, -1), up(o, 0.9), 0.24, 0.24, n);
  g.surf(M.vivid, 0.55).paint(col).tube(up(o, 0.9), up(o, h), 0.22, 0.18, n);
  g.surf(M.plain, 0.5).paint(0xd8d6cc).tube(up(o, h * 0.55), up(o, h * 0.55 + 0.35), 0.215, 0.212, n);
  // Platform and lantern.
  g.surf(M.metal, 0.6, 0.4).paint(0x55585a).round(up(o, h - 0.1), [[0.2, -0.25], [0.45, 0], [0.45, 0.06], [0, 0.06]], n);
  if (fine) {
    for (const s of [-0.18, 0.18]) g.tube(add(up(o, 0.6), [s, 0, 0.3]), add(up(o, h), [s, 0, 0.3]), 0.02, 0.02, 4);
    for (let y = 0.9; y < h - 0.2; y += 0.35) g.tube(add(up(o, y), [-0.18, 0, 0.3]), add(up(o, y), [0.18, 0, 0.3]), 0.015, 0.015, 3);
  }
  g.tube(up(o, h), up(o, h + 1.5), 0.05, 0.05, 5);
  g.surf(M.vivid, 0.55).paint(col);
  const c = up(o, h + 0.75);
  if (mark === 'cross') for (const s of [-1, 1]) g.beam(add(c, [s * 0.45, -0.45, 0]), add(c, [-s * 0.45, 0.45, 0]), 0.06, 0.18, true);
  else g.round(up(c, -0.4), [[0, 0], [0.4, 0], [0.4, 0.8], [0, 0.8]], n);
  g.surf(M.plain, 0.3, 0, 0.95).paint(lamp).round(up(o, h + 1.5), [[0.08, 0], [0.13, 0.08], [0.13, 0.24], [0.06, 0.32]], 8);
  g.surf(M.metal, 0.6, 0.4).paint(0x333537).round(up(o, h + 1.8), [[0.1, 0], [0.02, 0.08]], 8);
}

/** Triangular cloth pennant hoisted at `o`, streaming downwind. */
export function pennant(g: Soup, o: V, len: number, h: number, col: number, fine: boolean) {
  const d = windDir(), side = norm(cross(d, UP)), N = fine ? 8 : 4;
  const P = (i: number, e: number): V => {
    const t = i / N, half = (h / 2) * (1 - t * 0.96);
    return add(add(add(o, d, t * len), UP, -h / 2 + e * half - 0.25 * t * t), side, Math.sin(t * 7) * 0.1 * t);
  };
  for (let i = 0; i < N; i++) {
    g.surf(M.flag, 0.9, (i + 0.5) / N).paint(col, 0.92 + 0.1 * Math.sin(i * 1.7));
    const q = [P(i, -1), P(i + 1, -1), P(i + 1, 1), P(i, 1)], a = (i / N) * len, b = ((i + 1) / N) * len;
    const uv: [number, number][] = [[a, 0], [b, 0], [b, h], [a, h]];
    // Both faces share one normal so they move together.
    g.face(q, side, 1, uv, [side, side, side, side]);
    g.face(q, [-side[0], 0, -side[2]], 1, uv, [side, side, side, side]);
  }
}
