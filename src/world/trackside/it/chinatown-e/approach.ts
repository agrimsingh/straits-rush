// Satay Street beside the Lau Pa Sat approach, laid out in the plan of the hall: `u` runs southeast along
// Boon Tat Street and `v` away from the hall's gate.
import type { Track } from '../../../../sim/track';
import { Route } from '../../../lookdev/stretch/dress/site';
import { Pen, Rng, Xf, type Rect, type V } from '../chinatown-d/pen';
import { Plot, at, beside } from './ground';
import { SATAY, type Variant } from './plan';
import { curtain, dining, festoon, guest, pole, satayStall, tower } from './satay';

const O: V = [-288.5, 4, 266], ROT = (-31.5 * Math.PI) / 180, C = Math.cos(ROT), Sn = Math.sin(ROT);
const world = (u: number, v: number): V => [O[0] + u * C + v * Sn, O[1], O[2] - u * Sn + v * C];

/** [kind, u, v, yaw, ...]: `s` gazebo stall, `h` gabled stand, `t` and `l` tables, `m` menu, `w` customer. */
type Item =
  | ['s' | 'h', number, number, number, number, [number, number]]
  | ['t' | 'l' | 'm', number, number, number, number]
  | ['w', number, number, number, string];

const LAYOUT: Record<Variant, { items: Item[]; poles: [number, number][]; strings: [number, number, number][] }> = {
  row: {
    items: [
      ['h', -5.34, 56.38, -2.0, 0, [2.8, 2.2]],
      ['s', 0.3, 54.02, -1.61, 3, [3.0, 2.4]],
      ['h', 1.01, 50.36, -1.81, 1, [3.0, 2.4]],
      ['s', 4.2, 48.17, -1.66, 2, [3.0, 2.4]],
      ['m', -3.7, 54.3, -1.55, 0],
      ['w', -0.55, 53.74, 1.44, 'queue'],
      ['w', 0.22, 50.19, 1.19, 'talk'],
      ['t', 0.6, 58.0, 0.6, 0],
      ['t', 2.8, 56.6, 0.7, 0],
      ['t', 5.0, 55.2, 0.7, 0],
      ['t', 7.0, 53.6, 0.7, 0],
      ['t', 3.2, 59.2, 0.6, 0],
      ['t', 5.4, 57.8, 0.6, 0],
      ['t', 7.6, 56.4, 0.6, 0],
      ['t', 1.2, 60.8, 0.5, 0],
      ['s', 5.0, 61.2, -2.3, 5, [2.8, 2.2]],
      ['w', 3.9, 60.4, 0.9, 'queue'],
      ['s', 8.4, 51.4, -1.9, 4, [3.0, 2.4]],
      ['w', 7.2, 51.0, 1.2, 'queue'],
      ['l', 12.4, 52.4, 0.0, 0],
      ['l', 12.4, 55.1, 0.0, 0],
      ['l', 12.4, 57.8, 0.0, 0],
      ['l', 15.0, 52.4, 0.0, 0],
      ['l', 15.0, 55.1, 0.0, 0],
      ['l', 15.0, 57.8, 0.0, 0],
      ['l', 17.6, 52.4, 0.0, 0],
      ['l', 17.6, 55.1, 0.0, 0],
      ['l', 17.6, 57.8, 0.0, 0],
      ['l', 20.2, 52.4, 0.0, 0],
      ['l', 20.2, 55.1, 0.0, 0],
      ['l', 20.2, 57.8, 0.0, 0],
      ['h', 13.0, 49.8, -0.5, 4, [3.0, 2.4]],
      ['s', 16.6, 50.0, -0.3, 1, [3.0, 2.4]],
      ['h', 20.2, 50.0, -0.2, 0, [3.0, 2.4]],
      ['t', -17.71, 62.88, -2.62, 0],
      ['t', -14.73, 61.8, -2.54, 0],
      ['t', -12.2, 60.67, -2.45, 0],
    ],
    poles: [[-4.34, 54.31], [-0.9, 51.12], [9.6, 58.6], [10.6, 47.4], [22.4, 50.8], [22.4, 59.4], [-0.6, 62.6], [4.79, 46.26]],
    strings: [[0, 1, 1], [1, 7, 1], [0, 2, 0], [1, 2, 0], [1, 6, 0], [7, 6, 0], [2, 4, 0], [3, 5, 0], [4, 5, 0]],
  },
  court: {
    items: [
      ['t', -5.16, 56.62, -2.2, 0],
      ['t', -3.16, 55.28, -2.15, 0],
      ['t', -0.41, 52.46, -2.06, 0],
      ['t', 1.31, 50.77, -2.01, 0],
      ['t', 3.02, 48.91, -1.91, 0],
      ['t', -3.22, 58.54, -2.3, 0],
      ['t', -1.05, 57.04, -2.25, 0],
      ['h', 2.21, 55.64, -1.81, 0, [3.0, 2.4]],
      ['s', 4.74, 52.95, -1.76, 1, [3.0, 2.4]],
      ['h', 7.58, 50.33, -1.61, 2, [3.0, 2.4]],
      ['s', -2.2, 61.0, -2.4, 5, [2.6, 2.0]],
      ['s', 2.4, 61.6, -2.4, 3, [3.0, 2.4]],
      ['w', 1.36, 55.36, 1.24, 'queue'],
      ['w', 3.88, 52.7, 1.29, 'queue'],
      ['w', 6.42, 50.21, 1.39, 'talk'],
      ['m', -6.9, 57.3, -1.7, 1],
      ['m', 4.14, 47.25, -1.51, 0],
      ['l', 12.6, 52.4, 0.0, 0],
      ['l', 12.6, 55.2, 0.0, 0],
      ['l', 12.6, 58.0, 0.0, 0],
      ['l', 15.2, 52.4, 0.0, 0],
      ['l', 15.2, 55.2, 0.0, 0],
      ['l', 15.2, 58.0, 0.0, 0],
      ['l', 17.8, 52.4, 0.0, 0],
      ['l', 17.8, 55.2, 0.0, 0],
      ['l', 17.8, 58.0, 0.0, 0],
      ['l', 20.4, 52.4, 0.0, 0],
      ['l', 20.4, 55.2, 0.0, 0],
      ['l', 20.4, 58.0, 0.0, 0],
      ['s', 13.4, 50.0, -0.4, 3, [3.0, 2.4]],
      ['h', 17.2, 50.0, -0.3, 4, [3.0, 2.4]],
      ['t', -17.71, 62.88, -2.62, 0],
      ['t', -14.37, 61.65, -2.54, 0],
      ['t', -12.02, 60.8, -2.45, 0],
    ],
    poles: [[-6.84, 56.38], [4.73, 45.99], [1.1, 58.38], [9.94, 48.61], [22.2, 50.8], [22.2, 59.4], [10.8, 59.2]],
    strings: [[0, 1, 1], [0, 3, 0], [1, 2, 0], [2, 3, 1], [3, 5, 0], [6, 4, 0], [4, 5, 0]],
  },
};

/** Signal posts and the corner board beside the course. */
const KEEP: [number, number, number][] = [[-1.8, 54.5, 1.0], [-9.4, 58.8, 3.0], [-6.8, 59.6, 1.8], [-7.2, 63.9, 1.0], [7.7, 60.4, 1.2], [3.8, 45.1, 1.0], [-14.4, 64, 1.4]];

export function layApproach(t: Track, rects: Record<string, Rect[]>, v: Variant, hi: boolean, ground: (x: number, z: number) => number): Plot {
  const R = new Route(t, SATAY[0], SATAY[1]), P = new Pen(rects, hi, 41), plot = new Plot(P), rng = new Rng(17);
  const frame = (u: number, w: number, yaw: number) => {
    const a = world(u, w), b = world(u + Math.sin(yaw), w + Math.cos(yaw));
    return at(Xf.facing(a, b[0] - a[0], b[2] - a[2]), ground(a[0], a[2]));
  };
  const from = R.p(2045, 0);
  const nearOf = (f: Xf) => ((from[0] - f.o[0]) * f.x[0] + (from[2] - f.o[2]) * f.x[2] > 0 ? 1 : -1);
  const { items, poles, strings } = LAYOUT[v];
  items.forEach((it, i) => {
    const [kind, u, w, yaw] = it, f = frame(u, w, yaw), near = nearOf(f), seed = 100 + i * 13;
    // Down the street, behind the front stalls, fewer people show.
    const back = u > 11;
    switch (kind) {
      case 's': case 'h': {
        const k = it[4], [W, D] = it[5];
        plot.put(f, seed, W + 0.1, D + 0.1, 0.5, () => satayStall(P, { w: W, d: D, i: k, near, drinks: k === 5, gable: kind === 'h', back }));
        break;
      }
      case 't': case 'l': plot.put(f, seed, kind === 'l' ? 2.0 : 1.6, 1.0, 1.0, () => dining(P, i, kind === 'l' ? (u > 16 ? 0.4 : 0.6) : 0.9, kind === 'l')); break;
      case 'm': plot.put(f, seed, 0.8, 0.3, 0.3, () => tower(P, 0, 0, 0, it[4])); break;
      case 'w': plot.put(f, seed, 0.5, 0.25, 0.25, () => guest(P, 0, 0, 0, it[4])); break;
      default: { const never: never = kind; void never; }
    }
  });
  const H = 4.0;
  const tops = poles.map(([u, w], i) => { const f = frame(u, w, 0); plot.put(f, 900 + i, 0.5, 0.25, 0.25, () => pole(P, H)); return f.p(0, H - 0.05, 0); });
  P.object(new Xf(), 1, () => { for (const [a, b, c] of strings) if (c) curtain(P, tops[a]!, tops[b]!); else festoon(P, tops[a]!, tops[b]!, 0.5); });
  plot.closed.push([[-8, 46], [26, 46], [26, 61], [8, 61], [8, 70], [-8, 70]].map(([u, w]) => { const p = world(u!, w!); return [p[0], p[2]] as [number, number]; }));

  // Onlookers step to the free ground beside the stalls.
  for (let u = -18; u < 10; u += 0.7) for (let w = 47; w < 66; w += 0.7) {
    if (KEEP.some(([a, b, r]) => Math.hypot(u - a, w - b) < r) || (w > 62.5 && (u < -4 || u > 2))) continue;
    const p = world(u + rng.r(-0.15, 0.15), w + rng.r(-0.15, 0.15)), l = beside(R, p[0], p[2]);
    if (l.side > 0 || l.e < 1.1 || l.e > 12 || l.s < 2052 || l.s > 2077 || plot.taken(p[0], p[2], 0.45)) continue;
    const f = R.face(l.s, -1, l.e);
    plot.slots.push({ x: p[0], y: ground(p[0], p[2]), z: p[2], h: f.heading(rng.r(0, 0.7)), spare: l.e > 6 });
  }
  return plot;
}
