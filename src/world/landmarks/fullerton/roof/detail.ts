// Extra geometry for the high and ultra tiers, added over the baked roof.
import { Bx, on, type G } from './geo';
import { HOUSE, HS, JOIN, RUNS, Y, bayX, hash, lightsIn, openHalf, pierHalf } from './layout';
import { northF } from '../plan';
import { R } from './mat';
import { bistro, hedge, lounge } from './props';

/** Build the extra tier detail into `b`. */
export function roofDetail(b: G) {
  for (const r of RUNS) if (r.n) on(b, r.F, () => b.shade({ phase: r.i + 1 }, () => {
    const oh = openHalf(r) - 0.1, n = lightsIn(r), pitch = (2 * oh) / n, h = pierHalf(r);
    for (let k = 0; k < r.n; k++) {
      const cx = bayX(r, k);
      for (let i = 0; i < n; i++) {
        const m = cx - oh + (i + 0.5) * pitch, g = pitch * 0.35;
        // Sash bars and handles.
        for (const y of [Y.sill + 0.55, Y.sill + 1.1]) Bx(b, R.joinery, m - g, m + g, y, y + 0.035, -0.3, -0.25);
        Bx(b, R.steel, m + g - 0.1, m + g - 0.07, Y.sill + 0.7, Y.sill + 0.85, -0.28, -0.22, '');
      }
      // Modelled dentils under the corona.
      for (let x = cx - oh; x < cx + oh; x += 0.2) Bx(b, R.trim, x - 0.05, x + 0.05, Y.c0 - 0.1, Y.c0, 0, 0.3, 'b');
    }
    const d = r.kind === 'pavilion' ? 0.5 : 0.34;
    for (let k = 1; k < r.n; k++) {
      const x = r.s0 + k * r.step;
      for (const s of [-1, 1]) Bx(b, R.trim, x + s * h * 0.52 - 0.12, x + s * h * 0.52 + 0.12, Y.floor + 0.6, Y.c0 - 0.7, d, d + 0.03);
    }
  }));
  on(b, HOUSE, () => {
    for (const x of [-2.6, 2.6]) bistro(b, x, HS.floor, 1.2);
    for (let x = -2; x <= 2; x += 0.25) b.cylinder(R.wood, x, HS.floor + 1.45, -HS.d + 2.35, 0.04, 0.25, 6);
  });
}

/** Further dressing for ultra: fuller hedges, more furniture and fittings. */
export function roofUltra(b: G) {
  for (const r of RUNS) if (r.kind === 'bays') on(b, r.F, () => {
    for (let k = 0; k < r.n; k++) {
      const x = bayX(r, k), o = openHalf(r) - 0.05, id = r.i * 20 + k;
      hedge(b, x - o + 0.1, x + o - 0.1, 0.17, 0.88, Y.floor + 0.14, 0.45, hash(id * 1.3) > 0.78 ? R.bloom : R.hedge, id + 500);
    }
  });
  on(b, northF, () => {
    const J = JOIN.north, y = Y.floor - 0.03;
    hedge(b, J.x0 + 0.4, J.x1 - 0.4, J.front - 1.28, J.front - 0.42, y + 0.14, 0.8, R.hedge, 77);
    lounge(b, 3.6, y, -19.0, 3);
    bistro(b, -6.8, y, -16.8);
  });
  on(b, HOUSE, () => {
    for (let x = -2; x <= 2; x += 0.8) { b.cylinder(R.steel, x, HS.floor, -HS.d + 4.0, 0.03, 0.75, 6, { top: false }); b.cylinder(R.cushion, x, HS.floor + 0.75, -HS.d + 4.0, 0.2, 0.08, 10); }
  });
}
