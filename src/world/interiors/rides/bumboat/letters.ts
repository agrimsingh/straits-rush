/** Built-up capitals for the kiosk fascias, drawn in units of cap height. */
import * as THREE from 'three';
import type { Batch, Surf } from '../../kit/batch';
import { face } from './geo';

type P = [number, number];
const T = 0.2, B = 0.17;
const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 8): P[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });

const G: Record<string, [number, P[], P[]?]> = {
  I: [T, [[0, 0], [T, 0], [T, 1], [0, 1]]],
  V: [0.86, [[0, 1], [0.32, 0], [0.54, 0], [0.86, 1], [0.65, 1], [0.43, 0.27], [0.21, 1]]],
  E: [0.64, [[0, 0], [0.64, 0], [0.64, B], [T, B], [T, 0.43], [0.58, 0.43], [0.58, 0.43 + B], [T, 0.43 + B], [T, 1 - B], [0.63, 1 - B], [0.63, 1], [0, 1]]],
  U: [0.8, [[0, 1], ...arc(0.4, 0.36, 0.4, 0.37, 180, 360), [0.8, 1], [0.8 - T, 1], ...arc(0.4, 0.36, 0.4 - T, 0.37 - B, 0, -180), [T, 1]]],
  C: [0.86, [...arc(0.47, 0.5, 0.47, 0.51, 38, 322, 14), ...arc(0.48, 0.5, 0.28, 0.34, 318, 42, 10)]],
  S: [0.76, [...arc(0.38, 0.72, 0.36, 0.29, 25, 255, 9), ...arc(0.38, 0.28, 0.18, 0.13, 105, -150, 7), ...arc(0.38, 0.28, 0.38, 0.29, -155, 75, 9), ...arc(0.38, 0.72, 0.16, 0.13, -75, -335, 7)]],
  R: [0.78, [[0, 0], [T, 0], [T, 0.39], [0.36, 0.39], [0.57, 0], [0.79, 0], [0.56, 0.42], ...arc(0.45, 0.695, 0.3, 0.305, -60, 90, 6), [0, 1]],
    [[T, 0.55], ...arc(0.44, 0.695, 0.12, 0.145, -90, 90, 5), [T, 0.84]]],
};

const area = (p: P[]) => p.reduce((s, a, i) => { const c = p[(i + 1) % p.length]; return s + a[0] * c[1] - c[0] * a[1]; }, 0);
const v2 = (p: P) => new THREE.Vector2(p[0], p[1]);

/** Solid outline standing off a wall from z0 to z1. */
export function relief(b: Batch, o: P[], z0: number, z1: number, front: Surf, side: Surf, hole?: P[]) {
  const out = area(o) < 0 ? [...o].reverse() : o, inn = hole && (area(hole) > 0 ? [...hole].reverse() : hole);
  b.use(front);
  const k = b.count;
  for (const [x, y] of [...out, ...(inn ?? [])]) b.vert(x, y, z1, 0, 0, 1, x, y);
  for (const [i, j, l] of THREE.ShapeUtils.triangulateShape(out.map(v2), inn ? [inn.map(v2)] : [])) b.tri(k + i, k + j, k + l);
  b.use(side);
  for (const L of inn ? [out, inn] : [out]) L.forEach((p, i) => {
    const q = L[(i + 1) % L.length];
    face(b, [p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1], [q[1] - p[1], p[0] - q[0], 0]);
  });
}

/** "RIVER CRUISE" centred on cx, baseline at y. */
export function lettering(b: Batch, cx: number, y: number, width: number, cap: number, z0: number, z1: number, front: Surf, side: Surf) {
  const text = 'RIVER CRUISE', adv = (c: string) => (c === ' ' ? 0.4 : G[c][0] + 0.16);
  const total = [...text].reduce((s, c) => s + adv(c), -0.16), sx = width / total;
  let x = cx - width / 2;
  for (const c of text) {
    const g = G[c], M = (p: P): P => [x + p[0] * sx, y + p[1] * cap];
    if (g) relief(b, g[1].map(M), z0, z1, front, side, g[2]?.map(M));
    x += adv(c) * sx;
  }
}

/** Disc outline. */
export const disc = (x: number, y: number, r: number, n = 16): P[] => arc(x, y, r, r, 0, 360, n).slice(0, -1);
