// Lower places for the crowd outside the Commerce Street corner, so the junction, lawn and towers behind stay in view.
import { I, M, scaleHex, type V, type Xf } from '../../../lookdev/stretch/dress/geo';
import type { PlantSpec } from '../../../vegetation/core/api';
import { rail, rod } from '../causeway-b/kit';
import type { Corner } from '../corners/layout';
import type { Yard } from '../corners/parts';
import type { Look } from './flag';

const BED = 1.0, ROW = 0.85, RUN = 0.8, RISE = 0.4, Y0 = 0.75, GREEN = 0x2f4a38;

/** A low hedge along the front of a frame. */
function hedge(Y: Yard, f: Xf, w: number, y: number, plants: PlantSpec[]) {
  const R = Y.rng, n = Math.max(1, Math.round(w / 3)), L = w / n, d = f.d(1, 0, 0);
  for (let i = 0; i < n; i++) {
    const p: V = f.p(-w / 2 + (i + 0.5) * L, y, -BED / 2);
    plants.push({ species: 'hedge-low', position: p, scale: L / 3, crown: BED, heading: Math.atan2(-d[2], d[0]) + (R.p(0.5) ? Math.PI : 0) });
  }
}

/** One raised lawn behind loose shrubs, with a few loose rows of standing spectators. */
function bank(C: Corner, f: Xf, w: number, rows: number, yaw: number, plants: PlantSpec[]) {
  const Y = C.Y, g = Y.g, R = Y.rng, h = w / 2, D = BED + rows * ROW, y = 0.7; g.f = f;
  g.m(M.foliage, 0x5d7a3a).mould(-h - 0.1, h + 0.1, 0, 0, [[0, -0.4], [0, 0.15], [-BED, y], [-D, y], [-D - 0.6, -0.4]]);
  for (let x = -h + 0.4; x < h - 0.2; x += Y.hi ? 0.7 : 0.9) {
    const p: V = f.p(x + R.r(-0.15, 0.15), 0.3, -0.5 + R.r(-0.15, 0.15));
    plants.push({ species: R.p(0.6) ? 'broadleaf-cluster' : 'ornamental-grass', position: p, height: R.r(0.7, 1.0) });
  }
  g.flat(GREEN, 0.6);
  rail(g, [-h, y, -BED - 0.05], [h, y, -BED - 0.05], 1.0, false);
  for (let r = 0; r < rows; r++) for (let x = -h + 0.3 + (r % 2) * 0.3; x < h - 0.2; x += R.r(0.55, 0.7) + r * 0.06) {
    if (R.p(0.95 - r * 0.1)) Y.person(f, x, y, -BED - 0.45 - r * ROW + R.r(-0.1, 0.1), yaw);
  }
  Y.plot(f, -h, h, -D - 0.5, 0, false);
  g.f = I;
}

/** A kerbed hedge in front of a few low standing steps. */
function steps(C: Corner, f: Xf, w: number, rows: number, yaw: number, plants: PlantSpec[]) {
  const Y = C.Y, g = Y.g, R = Y.rng, h = w / 2, D = BED + rows * RUN, lip = 0.65; g.f = f;
  g.m(M.concrete, scaleHex(0x8f8c86, R.r(0.94, 1.04))).bx(-h, -0.4, -BED, h, lip, 0, 8, 0.7);
  g.flat(0x34402a, 1).top(-h + 0.12, -BED, h - 0.12, -0.12, lip + 0.01);
  hedge(Y, f, w - 0.2, lip - 0.05, plants);
  for (let r = 0; r < rows; r++) {
    const y = Y0 + r * RISE, z = -BED - r * RUN;
    g.m(M.concrete, scaleHex(0xa09c95, R.r(0.95, 1.03))).bx(-h, -0.4, z - RUN, h, y, z, 8 | (r < rows - 1 ? 32 : 0), 0.7);
    for (let x = -h + 0.35 + (r % 2) * 0.28; x < h - 0.3; x += R.r(0.56, 0.68)) if (R.p(0.94)) Y.person(f, x, y, z - R.r(0.32, 0.5), yaw);
  }
  const top = Y0 + (rows - 1) * RISE;
  g.flat(GREEN, 0.6);
  rail(g, [-h, top, -D + 0.05], [h, top, -D + 0.05], 1.0, false);
  for (const x of [-h + 0.05, h - 0.05]) rod(g, [x, Y0 + 0.95, -BED - 0.1], [x, top + 1.0, -D + 0.05], 0.03);
  Y.blob(f, -h, h, -D, 0, 0.4, 0.4); Y.plot(f, -h, h, -D - 0.1, 0.1, false);
  g.f = I;
}

/** Lays out the corner and returns the planting it needs. */
export function lowCommerce(C: Corner, look: Look): PlantSpec[] {
  const plants: PlantSpec[] = [], Y = C.Y;
  if (look === 'half') {
    C.deck(768, 24, 5, { e: 3.5, y0: 0.6, turn: 0.4, fill: 0.95, back: Y.brand(1) });
    C.deck(790, 18, 4, { e: 3.5, y0: 0.5, turn: 0.25, fill: 0.95, key: Y.brand(3), back: Y.brand(3) });
    C.deck(748, 12, 4, { e: 3.5, y0: 0.5, turn: 0.2, fill: 0.95, key: Y.brand(2), back: Y.brand(2) });
    C.guard(C.at(0.1), C.at(0.95), 1.0, 'tyres', 1);
  } else if (look === 'drop') C.log.push('cleared');
  else {
    const flat = look === 'bank';
    let n = 0;
    C.each(C.s0 + 8, C.s1 + 14, 3.0, 6, (f0, L, _i, _n, s) => {
      const w = L - (flat ? 0.2 : 0.5), a = C.p(s - 40), yaw = (a[0] - f0.o[0]) * f0.x[0] + (a[2] - f0.o[2]) * f0.x[2] > 0 ? 0.5 : -0.5;
      for (const rows of s > C.s1 ? [2] : [3, 2]) for (const push of [0, 0.8, 1.6, 2.6, 3.6, -0.8]) {
        const f = f0.at(0, 0, -push);
        if (!C.free(f, w, BED + rows * (flat ? ROW : RUN), { min: 1.5, trees: 0.7 })) continue;
        (flat ? bank : steps)(C, f, w, rows, yaw, plants); n++; return;
      }
    });
    C.log.push(`${look}${n}`);
  }
  C.log.push(`fans${Y.people.length}`);
  return plants;
}
