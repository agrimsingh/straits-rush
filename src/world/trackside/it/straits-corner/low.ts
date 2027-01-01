// Lower places for the crowd outside the corner, so the tower frontage and the side road behind stay in view.
import { I, M, scaleHex, type V, type Xf } from '../../../lookdev/stretch/dress/geo';
import type { PlantSpec } from '../../../vegetation/core/api';
import { rail, rod } from '../causeway-b/kit';
import type { Corner } from '../corners/layout';
import type { Yard } from '../corners/parts';
import type { Look } from './flag';

const RUN = 0.8, RISE = 0.4, Y0 = 0.8, BED = 1.1, LIP = 0.75, STONE = 0x8f8c86;

/** A kerbed bed of shrubs in front of a flight of standing steps. */
function terrace(Y: Yard, f: Xf, w: number, rows: number, yaw: number, plants: PlantSpec[]) {
  const g = Y.g, R = Y.rng, h = w / 2, D = BED + rows * RUN; g.f = f;
  g.m(M.concrete, scaleHex(STONE, R.r(0.94, 1.04))).bx(-h, -0.4, -BED, h, LIP, 0, 8, 0.7);
  g.flat(0x34402a, 1).top(-h + 0.15, -BED, h - 0.15, -0.15, LIP + 0.01);
  for (let x = -h + 0.45; x < h - 0.3; x += Y.hi ? 0.6 : 0.8) {
    const p: V = f.p(x + R.r(-0.1, 0.1), LIP - 0.04, -BED / 2 - 0.05 + R.r(-0.1, 0.1));
    plants.push({ species: R.p(0.7) ? 'broadleaf-cluster' : 'ornamental-grass', position: p, height: R.r(0.65, 0.9) });
  }
  for (let r = 0; r < rows; r++) {
    const y = Y0 + r * RISE, z = -BED - r * RUN;
    g.m(M.concrete, scaleHex(0xa09c95, R.r(0.95, 1.03))).bx(-h, -0.4, z - RUN, h, y, z, 8 | (r < rows - 1 ? 32 : 0), 0.7);
    g.flat(0x5e5d5a, 0.8).panel(-h, y - 0.05, h, y, z + 0.01);
    for (let x = -h + 0.35 + (r % 2) * 0.28; x < h - 0.3; x += R.r(0.56, 0.68)) if (R.p(0.94)) Y.person(f, x, y, z - R.r(0.32, 0.5), yaw);
  }
  const top = Y0 + (rows - 1) * RISE;
  g.flat(0x8e9296, 0.5);
  rail(g, [-h, top, -D + 0.05], [h, top, -D + 0.05], 1.0, false);
  for (const x of [-h + 0.05, h - 0.05]) {
    rod(g, [x, Y0 + 0.95, -BED - 0.1], [x, top + 1.0, -D + 0.05], 0.03);
    rod(g, [x, Y0, -BED - 0.1], [x, Y0 + 0.95, -BED - 0.1], 0.025);
  }
  Y.blob(f, -h, h, -D, 0, 0.4, 0.4); Y.plot(f, -h, h, -D - 0.1, 0.1, false);
  g.f = I;
}

/** Lays out the corner and returns the planting it needs. */
export function lowCorner(C: Corner, look: Look): PlantSpec[] {
  const plants: PlantSpec[] = [];
  if (look === 'half') {
    const Y = C.Y;
    C.deck(C.at(0.58), 24, 5, { e: 3.5, y0: 0.7, turn: 0.4, fill: 0.95, back: Y.brand(1) });
    C.deck(594, 18, 4, { e: 3.5, y0: 0.6, turn: 0.25, fill: 0.95, key: Y.brand(3), back: Y.brand(3) });
    C.deck(C.at(0.58) - 18, 12, 4, { e: 3.5, y0: 0.6, turn: 0.2, fill: 0.95, key: Y.brand(2), back: Y.brand(2) });
    C.guard(C.at(0.1), C.at(0.95), 1.0, 'tyres', 1);
  } else if (look === 'steps') {
    let n = 0;
    C.each(C.s0 + 10, C.s1 + 16, 3.2, 6.5, (f0, L, _i, _n, s) => {
      const w = L - 0.5, a = C.p(s - 40), yaw = (a[0] - f0.o[0]) * f0.x[0] + (a[2] - f0.o[2]) * f0.x[2] > 0 ? 0.5 : -0.5;
      for (const rows of s > C.s1 ? [3, 2] : [4, 3, 2]) for (const push of [0, 0.8, 1.6, 2.6, -0.8]) {
        const f = f0.at(0, 0, -push);
        if (!C.free(f, w, BED + rows * RUN, { min: 1.5, trees: 0.7 })) continue;
        terrace(C.Y, f, w, rows, yaw, plants); n++; return;
      }
    });
    C.log.push(`steps${n}`);
  } else C.log.push('cleared');
  C.log.push(`fans${C.Y.people.length}`);
  return plants;
}
