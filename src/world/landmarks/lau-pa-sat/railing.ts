// Cast-iron balustrade along both edges of the race corridor, in place of the trackside kit's barrier.
// It is its own group, shown only while that race runs.
import type { Geo, P3 } from './geo';
import type { Look } from './look';
import { FLOOR } from './plan';
import { INSIDE, TRACK } from './route';

const OFF = 0.4, PLINTH = 0.24, TOP = 1.1, HALF = 0.12;
// The kit's barrier resumes one sample past the stretch. Over the last stretch the railing eases toward the kit's line.
const END = 0.36, EASE = 2;

export function buildRailing(g: Geo, L: Look) {
  if (g.lod > 1) return;
  const fine = g.lod === 0, i0 = INSIDE[0], i1 = INSIDE[1] + 1;
  const off = (i: number) => { const t = Math.min(1, Math.min(i - i0, i1 - i) / EASE); return END + (OFF - END) * t * t * (3 - 2 * t); };
  for (const side of [-1, 1]) {
    // outward normal at each sample, shared by both segments that meet there
    const N = (i: number): [number, number] => { const a = TRACK[i - 1], b = TRACK[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(-side * (b[1] - a[1])) / l, (side * (b[0] - a[0])) / l]; };
    const at = (i: number, y: number, o = 0): P3 => {
      const j = Math.min(Math.floor(i), i1 - 1), t = i - j, a = TRACK[j], b = TRACK[j + 1], na = N(j), nb = N(j + 1);
      const w = a[2] + (b[2] - a[2]) * t + off(i) + o;
      return [a[0] + (b[0] - a[0]) * t + (na[0] + (nb[0] - na[0]) * t) * w, FLOOR + y, a[1] + (b[1] - a[1]) * t + (na[1] + (nb[1] - na[1]) * t) * w];
    };
    const line: number[] = [];
    for (let i = i0; i <= i1; i++) line.push(i);
    g.set(1);
    g.tube(L.railTop, line.map((i) => at(i, TOP)), 0.035, fine ? 8 : 4);
    if (fine) for (const y of [0.38, 0.9]) g.tube(L.rail, line.map((i) => at(i, y)), 0.022, 4);
    for (let i = i0; i < i1; i++) {
      const [nx, nz] = N(i);
      g.set(1);
      g.opoly(L.plinth, [at(i, PLINTH, -HALF), at(i + 1, PLINTH, -HALF), at(i + 1, PLINTH, HALF), at(i, PLINTH, HALF)], [0, 1, 0]);
      for (const s of [-1, 1]) g.opoly(L.plinth, [at(i, -0.05, s * HALF), at(i + 1, -0.05, s * HALF), at(i + 1, PLINTH, s * HALF), at(i, PLINTH, s * HALF)], [s * nx, 0, s * nz]);
      if (!fine) { g.beam(L.rail, at(i, 0.65), at(i + 1, 0.65), 0.04, 0.05); continue; }
      for (let k = 1; k < 10; k++) {
        const j = i + k / 10;
        g.set(1, 0.9);
        g.tube(L.rail, [at(j, 0.38), at(j, TOP)], 0.018, 4);
        if (k % 2) { const [x, y, z] = at(j, 0.62); g.lathe(L.rail, [[0.018, -0.06], [0.04, 0], [0.018, 0.06]], x, y, z, 4); }
      }
    }
    for (let i = i0; i <= i1; i++) {
      const [x, y, z] = at(i, PLINTH);
      if (i === i0 || i === i1) {
        // A capped stone pier closes the joint with the kit's barrier.
        g.at(x, z, Math.atan2(...N(i)), () => {
          g.set(1);
          g.blk(L.plinth, 0, FLOOR - 0.05, 0.08, 0.44, TOP + 0.12, 0.34);
          g.blk(L.plinth, 0, FLOOR + TOP + 0.07, 0.08, 0.5, 0.07, 0.38, '');
          g.lathe(L.railTop, [[0.07, 0], [0.04, 0.05], [0.07, 0.11], [0, 0.18]], 0, FLOOR + TOP + 0.14, 0.08, fine ? 8 : 4);
        });
        continue;
      }
      g.set(1);
      g.lathe(L.rail, fine ? [[0.08, 0], [0.08, 0.06], [0.05, 0.1], [0.045, 0.8], [0.06, 0.84], [0.06, 0.92]] : [[0.06, 0], [0.05, 0.9]], x, y, z, fine ? 8 : 4);
      if (fine) g.lathe(L.railTop, [[0.06, 0.92], [0.03, 0.95], [0.05, 1.0], [0, 1.06]], x, y, z, 8);
      // a lit collar on every fourth post marks the edge of the corridor
      if ((i - i0) % 4 === 1) {
        g.set(0.28);
        g.lathe(L.marker, [[0.062, 0.68], [0.062, 0.78]], x, y, z, fine ? 8 : 4);
      }
    }
  }
  g.set();
}
