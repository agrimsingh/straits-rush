// Materials and small parts shared by the river course, jetty and quay.
import { E, Frame, UP, cross, mat, norm, type Mat, type V3 } from '../../geo';
import { turned } from '../riverfix/marks';
import { M, type Pen } from '../stunts/kit';
import { R } from './shader';

const mk = (c: number, pat: number, rough: number, par = 0) => mat(c, { pat, rough, glow: par, mode: E.none });

export const C = { red: 0xb44a3a, ochre: 0xcb942a, white: 0xdedad0, dark: 0x2e3134 };

export const K = {
  deck: (c: number, stone: boolean) => mk(c, R.deck, 0.88, stone ? 1 : 0),
  rubble: (c = 0x9a9184) => mk(c, R.rubble, 0.9),
  granite: (c = 0xa8a49c, course = 0.45) => mk(c, R.granite, 0.85, course),
  rail: M.coat(0xc4c6c4, 0.5),
  iron: M.coat(0x2c3034),
  rubber: M.rubber(C.dark),
};

/** Frame with +x along `dir` (levelled) and +z to its right. */
export function level(o: V3, dir: V3): Frame {
  const x = norm([dir[0], 0, dir[2]]);
  return new Frame(o, x, UP, cross(x, UP));
}

/** Mooring bollard. */
export function bollard(p: Pen, f: Frame, s = 1) {
  const m = K.iron;
  turned(p, f, [[0.17 * s, 0, m], [0.12 * s, 0.08 * s, m], [0.11 * s, 0.34 * s, m], [0.17 * s, 0.38 * s, m], [0.16 * s, 0.44 * s, m], [0.001, 0.47 * s]], 8);
}

/** Open steel railing along a polyline standing on `pts`. */
export function railing(p: Pen, pts: V3[], h = 1.05, m: Mat = K.rail, pitch = 2) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!, L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const at = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t];
    p.bar(at(0, h), at(1, h), 0.07, 0.06, m);
    for (const y of p.fine ? [0.72, 0.45, 0.18] : [0.55]) p.bar(at(0, y * h), at(1, y * h), 0.035, 0.045, m);
    const n = Math.max(1, Math.round(L / (p.fine ? pitch : pitch * 2)));
    for (let k = i ? 1 : 0; k <= n; k++) p.bar(at(k / n, 0), at(k / n, h), 0.06, 0.06, m);
  }
}
