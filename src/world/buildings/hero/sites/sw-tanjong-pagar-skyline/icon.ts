// Icon Village: two white-framed residential slabs with twin glass strips that rise past the roof as gridded screens.
import type { Building } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { boxFrames, clad, insetFrame, part, podium, ringOf, washed } from './kit';
import type { Kit } from './kit';
import type { RegionName } from './regions';

const BASE = 31.5, G0 = 107.75, G1 = 113.85;
interface Tower { id: string; w: number; d: number; roof: number; top: number; tex: RegionName; cols: [string, number][] }
const TOWERS: Tower[] = [
  { id: 'w325793752', w: 42.7, d: 18.9, roof: 156.55, top: 163.5, tex: 'icE', cols: [['b', 0.14], ['g', 0.19], ['c', 0.34], ['g', 0.19], ['b', 0.14]] },
  { id: 'w325793750', w: 57.2, d: 21, roof: 144.35, top: 149.5, tex: 'icW', cols: [['b', 0.1], ['g', 0.18], ['c', 0.44], ['g', 0.18], ['b', 0.1]] },
];
const WHITE = clad('#b4b8bc', 1.4);
const EDGE = clad('#7c8a96', 1.4);
const ROOF = clad('#77787a', 0.7, 'roof');

export function icon(k: Kit, b: Building) {
  const base = part(b, 'w152598430.base');
  podium(k, base.poly, 0, BASE, '#b8b3a7', { room: 'shop', cell: [6, 5.2], litShare: 0.5, kelvin: 3400 });
  for (const T of TOWERS) tower(k, T, boxFrames(part(b, T.id).obb.c, part(b, T.id).obb.u, T.w / 2, T.d / 2));
}

function tower(k: Kit, T: Tower, F: HeroFrame[]) {
  const rec = k.far ? 0 : 2.5;
  F.forEach((f, i) => {
    const long = i % 2 === 0, tex: RegionName = long ? T.tex : 'icS';
    const band = (fr: HeroFrame, y0: number, y1: number, s0 = 0, s1 = fr.len, d = 0) => {
      if (long) k.tr(tex, fr, s0, y0, s1, y1, d);
      else {
        // Ends reuse one elevation; the shorter tower skips floors under the roof.
        const sh = y0 >= G1 ? 156.55 - T.roof : 0;
        k.tr(tex, fr, s0, y0, s1, y1, d, { y0: y0 + sh, y1: y1 + sh });
      }
    };
    k.use(WHITE); k.rect(f, 0, 0, f.len, BASE);
    band(f, BASE, G0); band(f, G1, T.roof);
    band(rec ? insetFrame(f, rec) : f, G0, G1);
    if (!long) return;
    let x = 0;
    for (const [kind, fr] of T.cols) {
      const s0 = x * f.len, s1 = (x + fr) * f.len; x += fr;
      if (kind !== 'g') continue;
      // Glass strips stand slightly proud and carry on above the roof.
      if (!k.far) {
        k.tr(tex, f, s0, BASE, s1, G0, 0.8); k.tr(tex, f, s0, G1, s1, T.roof, 0.8);
        k.use(EDGE);
        for (const [a, c] of [[BASE, G0], [G1, T.roof]]) { k.side(f, s0, 0, 0.8, a, c, -1); k.side(f, s1, 0, 0.8, a, c, 1); }
      }
      const d = k.far ? 0 : 0.8;
      k.tr(tex, f, s0, T.roof, s1, T.top, d);
      const back: HeroFrame = { o: [f.o[0] + f.t[0] * s1 - f.n[0] * (1.2 - d), f.o[1] + f.t[1] * s1 - f.n[1] * (1.2 - d)], t: [-f.t[0], -f.t[1]], n: [-f.n[0], -f.n[1]], len: s1 - s0 };
      k.tr(tex, back, 0, T.roof, s1 - s0, T.top, 0, { x0: s0, x1: s1 });
      k.use(EDGE);
      k.side(f, s0, d - 1.2, d, T.roof, T.top, -1); k.side(f, s1, d - 1.2, d, T.roof, T.top, 1);
      k.flat(f, s0, s1, d - 1.2, d, T.top);
    }
  });
  const ring = ringOf(F);
  if (rec) {
    k.use(washed('#b0a898', 0.12, '#ffd09a')); k.cap(ring, G1, true);
    k.use(ROOF); k.cap(ring, G0);
    k.use(WHITE);
    for (const f of F) {
      const n = Math.max(1, Math.round(f.len / 7));
      for (let j = 0; j < n; j++) { const s = (j / n) * f.len; k.box(f, s, G0, -0.9, s + 0.9, G1, 0, 15); }
    }
  }
  k.use(ROOF); k.cap(ring, T.roof);
  const f = F[0], c0 = f.len * 0.36, c1 = f.len * 0.64;
  k.use(clad('#a4a6a6', 1.4)); k.box(f, c0, T.roof, -T.d + 5, c1, T.roof + 3.5, -5, 31);
}
