// Small service fittings and street furniture seen in the reference photos.
import { rng } from '../_kit/kit';
import { LAMPS, LAMP_H } from './fixtures';
import { END, innerH, liftAt, lowBlocked } from './lattice';
import { at, CHORD_E, DECK, FRAME, HALF, heading, PIERS, podSE, range, type V3 } from './layout';
import { up, type G } from './parts';

/** Litter bin standing on p. */
function bin({ b, M }: G, [x, y, z]: V3) {
  b.cylinder(M.paint, x, y, z, 0.24, 0.08, 12, { top: false });
  b.cylinder(M.trim, x, y + 0.08, z, 0.26, 0.72, 14, { rTop: 0.28 });
  b.cylinder(M.paint, x, y + 0.8, z, 0.29, 0.1, 14, { rTop: 0.22 });
}

/** Information plate on two posts, facing along the unit vector n. */
function plate({ b, m, M }: G, p: V3, n: V3, w: number, seed: number) {
  const r: V3 = [n[2] * w * 0.5, 0, -n[0] * w * 0.5];
  const q = (k: number, h: number, o = 0): V3 => [p[0] + r[0] * k + n[0] * o, p[1] + h, p[2] + r[2] * k + n[2] * o];
  for (const k of [-0.8, 0.8]) m.rod(M.trim, q(k, 0, -0.03), q(k, 1.25, -0.03), 0.025, 6);
  b.shade({ phase: seed }, () => m.face(M.sign, q(-1, 1.2, 0.01), q(1, 1.2, 0.01), q(1, 1.75, 0.01), q(-1, 1.75, 0.01), n, [0, 0, 1, 1]));
  m.face(M.paint, q(-1, 1.2, -0.01), q(1, 1.2, -0.01), q(1, 1.75, -0.01), q(-1, 1.75, -0.01), [-n[0], 0, -n[2]]);
}

const toward = (a: V3, c: V3): V3 => { const l = Math.hypot(c[0] - a[0], c[2] - a[2]) || 1; return [(c[0] - a[0]) / l, 0, (c[2] - a[2]) / l]; };

export function fittings(g: G) {
  const { b, m, M, lod } = g;
  if (lod) return;
  const R = rng('helix-fittings');

  // Cable tray and conduits slung under the deck.
  for (let f = -END + 2; f < END - 2; f += 2) {
    const s = f * FRAME, t = s + 2 * FRAME;
    if (lowBlocked(s, -CHORD_E) || lowBlocked(t, -CHORD_E)) continue;
    b.beam(M.housing, at(s, 1.6, -0.7), at(t, 1.6, -0.7), 0.5, 0.1);
    for (const e of [-1.5, -1.65, -1.8]) m.rod(M.paint, at(s, e, -0.66), at(t, e, -0.66), 0.035, 4);
  }
  // Feed cables to the downlights.
  for (const { s, side, e } of LAMPS) {
    if (liftAt(s, side)[1] > 0) continue;
    const pts = range(e, side * 3.6, 0.6).map((k) => at(s + 0.07, k, innerH(k) - 0.06));
    m.tube(M.paint, [at(s + 0.04, e, LAMP_H), ...pts], 0.012, 3);
  }
  // A bin and an information plate on each pod, placed a little differently.
  PIERS.forEach((c, i) => {
    const d = i % 2 ? 1 : -1;
    bin(g, at(c + d * 2.1, 5.6 + 0.6 * R()));
    const p = at(...podSE(i, -d * (0.5 + 0.5 * R()), 0.82));
    plate(g, p, toward(p, at(c, 8)), 0.9, i + 1);
    if (i % 2 === 0) {
      // Electrical cabinet outside the balustrade beside the neck.
      const [x, , z] = at(c - d * 3.6, HALF + 0.45);
      b.block(M.housing, x, DECK - 0.3, z, 0.4, 0.9, 0.7, { rotY: heading(c), bevel: 0.03, bottom: true });
      m.rod(M.trim, [x, DECK - 0.3, z], up([x, DECK, z], -0.6), 0.05, 4);
    }
  });
}
