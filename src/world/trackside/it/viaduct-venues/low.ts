// Lower places for the crowd under the viaducts, so the concrete piers behind stay in view.
import { I, Rng, scaleHex, type Xf } from '../../../lookdev/stretch/dress/geo';
import { Line, conc, galv, rail, rod, type Yard } from '../causeway-b/kit';
import type { Ground } from '../causeway-b/loop';
import { stand } from '../causeway-b/parts';
import type { Look } from './flag';

const POSES = ['cheer', 'clap', 'watch', 'photo', 'cheer', 'lean', 'watch'];
const RUN = 0.9, RISE = 0.45, Y0 = 0.9, STONE = 0x8d8a84;
/** Ground the grandstands stood on: [s, side, metres outside the edge, width, depth]. */
const CLEARED: [number, number, number, number, number][] = [[4286, 1, 5.6, 31, 9.25], [4284, -1, 6, 25, 6.5]];
/** Stretches beside the barrier: [s0, s1, side, metres outside the edge]. */
const SPANS: [number, number, number, number][] = [[4264, 4308, 1, 5.0], [4266, 4306, -1, 5.2]];

/** Broad concrete steps for standing spectators, in the grey of the piers. */
function steps(Y: Yard, f: Xf, w: number, rows: number, side: number) {
  const g = Y.g, R = Y.rng, h = w / 2, D = rows * RUN, up = Line.up(side), top = Y0 + (rows - 1) * RISE;
  g.f = f;
  const n = Math.max(1, Math.round(w / 3)), bw = w / n;
  for (let r = 0; r < rows; r++) {
    const y = Y0 + r * RISE, z = -r * RUN;
    for (let i = 0; i < n; i++) {
      const a = -h + i * bw, b = a + bw;
      conc(g, scaleHex(STONE, R.r(0.93, 1.04))).bx(a, -0.8, z - RUN, b, y, z, 8 | (i ? 2 : 0) | (i < n - 1 ? 1 : 0) | (r < rows - 1 ? 32 : 0), 0.7);
      g.flat(0xb0aca4, 0.7).panel(a, y - 0.06, b, y, z + 0.01);
    }
    for (let x = -h + 0.4 + (r % 2) * 0.3; x < h - 0.3; x += R.r(0.58, 0.72)) {
      if (R.p(0.93)) Y.person(f, x, y, z - R.r(0.35, 0.55), R.r(-0.3, 0.3) + up * 0.45, R.pick(POSES), 'spectator', undefined, 1 - r * 0.06);
    }
  }
  galv(g, 0xa9adb1);
  rail(g, [-h, Y0, -0.05], [h, Y0, -0.05], 1.0, false);
  rail(g, [-h, top, -D + 0.05], [h, top, -D + 0.05], 1.0, false);
  for (const x of [-h + 0.05, h - 0.05]) {
    rod(g, [x, Y0 + 1.0, -0.05], [x, top + 1.0, -D + 0.05], 0.03);
    rod(g, [x, Y0 + 0.5, -0.05], [x, top + 0.5, -D + 0.05], 0.025);
  }
  for (let x = -h + 3; x < h; x += 8) Y.lamp(f.p(x, top + 3, 2), 22, 12);
  Y.plot(f, -h - 0.3, h + 0.3, -D - 0.4, 0.6, true);
  g.f = I;
}

/** One low concrete plinth with two rows of standing spectators. */
function plinth(Y: Yard, f: Xf, w: number, side: number) {
  const g = Y.g, R = Y.rng, h = w / 2, D = 2.2, y = 0.6, up = Line.up(side);
  g.f = f;
  conc(g, STONE).bx(-h, -0.8, -D, h, y, 0, 8, 0.7);
  for (const z of [-0.55, -1.5]) for (let x = -h + 0.4; x < h - 0.3; x += R.r(0.58, 0.75)) {
    if (R.p(0.9)) Y.person(f, x, y, z + R.r(-0.15, 0.15), R.r(-0.3, 0.3) + up * 0.45, R.pick(POSES));
  }
  galv(g, 0xa9adb1);
  rail(g, [-h, y, -D + 0.05], [h, y, -D + 0.05], 1.0, false);
  Y.plot(f, -h - 0.3, h + 0.3, -D - 0.4, 0.6, true);
  g.f = I;
}

/** Lays out the crowd under the viaducts on its own random sequence. */
export function underViaducts(Y: Yard, G: Ground, look: Look) {
  const keep = Y.rng; Y.rng = new Rng(4285);
  // No trees grow under the real decks, so the ground stays as clear as the grandstands kept it.
  for (const [s, side, e, w, d] of CLEARED) Y.plot(Y.L.face(s, side, e), -w / 2, w / 2, -d, 1.5);
  for (const [s0, s1, side, e] of look === 'drop' ? [] : SPANS) {
    const n = Math.round((s1 - s0) / 11), L = (s1 - s0) / n;
    for (let i = 0; i < n; i++) {
      const s = s0 + (i + 0.5) * L, w = L - 1.2, f0 = Y.L.face(s, side, e), c = f0.p(0, 0, -1.5);
      const y = G.verge ? G.verge.foot(s, side) - 0.12 : Math.max(f0.o[1] - 0.6, Math.min(f0.o[1] + 0.6, G.below(c[0], c[2], f0.o[1])));
      const f = f0.at(0, y - f0.o[1], 0);
      if (![-w / 2, 0, w / 2].every((x) => { const p = f.p(x, 0, -3); return G.free(p[0], p[2]); })) continue;
      if (look === 'steps') steps(Y, f, w, 3, side);
      else if (look === 'walk') plinth(Y, f, w, side);
      else {
        stand(Y, f, { w, rows: 4, y0: 0.9, side, roof: 'none', masts: false, stair: false, fill: 0.92, brand: side > 0 ? 'b1' : 'b6' });
        Y.plot(f, -w / 2 - 0.3, w / 2 + 0.3, -4.3, 0.6, true);
      }
    }
  }
  Y.rng = keep;
  Y.g.f = I;
}
