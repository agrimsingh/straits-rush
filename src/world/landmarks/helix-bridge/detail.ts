// Extra fittings for the high and ultra tiers.
import { clearOfRoute } from './corridor';
import { LAMPS, LAMP_H, sailP } from './fixtures';
import { CANOPIES, END, innerAt, innerH, lowBlocked, nodeAt } from './lattice';
import { arcRuns, at, CHORD_E, CHORD_H, DECK, FRAME, HALF, heading, PIERS, podSE, range, WATER, type V3 } from './layout';
import { len3, mix3, up, type G } from './parts';
import { frameStruts, ledsOn, lower, nodesAt, outer, P, tubeR } from './steelwork';

const dirTo = (a: V3, b: V3, d: number) => mix3(a, b, d / (len3(a, b) || 1));

/** Tapered clevis where a strut leaves a node. */
function clevis({ m, M }: G, a: V3, b: V3) {
  m.tube(M.node, [dirTo(a, b, 0.16), dirTo(a, b, 0.34), dirTo(a, b, 0.46)], (i) => [0.09, 0.085, 0.062][i], 6);
}

export function highDetail(g: G) {
  const { b, m, M } = g;
  for (let f = -END; f <= END; f++) {
    const s = f * FRAME;
    for (const [o, to] of frameStruts(f)) {
      const a = P(s, o), c = P(s, to);
      if (len3(a, c) > 1 && clearOfRoute(a, c, 0.06)) { clevis(g, a, c); clevis(g, c, a); }
    }
    // Longitudinal stringers under the deck.
    if (f < END && !lowBlocked(s, -CHORD_E) && !lowBlocked(s + FRAME, -CHORD_E)) {
      for (const e of [-2.4, -0.8, 0.8, 2.4]) b.beam(M.trim, at(s, e, -0.4), at(s + FRAME, e, -0.4), 0.1, 0.16);
      // Hangers for the cable tray.
      for (const e of [1.35, 1.85]) m.rod(M.trim, at(s + 1, e, -0.32), at(s + 1, e, -0.76), 0.015, 3);
      // Gusset plates where the cross beam meets the chords.
      for (const d of [1, -1]) b.beam(M.node, at(s, d * (CHORD_E - 0.5), -0.45), at(s, d * (CHORD_E - 0.1), -0.45), 0.2, 0.36, true);
    }
  }
  // Cross frames under the canopy panes.
  for (const c of CANOPIES) {
    let acc = 0, next = 2.4, prev = innerAt(c.q0);
    for (let q = c.q0; q < c.q1 - 0.02; q += 0.002) {
      const p = innerAt(q); acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]); prev = p;
      if (acc < next) continue;
      next += 2.4;
      m.tube(M.trim, [0, 0.25, 0.5, 0.75, 1].map((t) => sailP(c, q, t, 0.04)), 0.03, 4);
    }
  }
  // Housings behind the LEDs.
  for (const sp of outer) for (const { p, n } of ledsOn(sp, tubeR(0))) {
    const l = Math.hypot(...n), k = (d: number): V3 => [p[0] + (n[0] / l) * d, p[1] + (n[1] / l) * d, p[2] + (n[2] / l) * d];
    m.tube(M.node, [k(-0.05), k(-0.005)], (i) => (i ? 0.06 : 0.075), 6);
  }
  // Clamps and yokes on the downlights.
  for (const { s, e } of LAMPS) {
    const top = at(s, e, innerH(e));
    m.tube(M.node, [at(s, e - 0.12, innerH(e - 0.12)), at(s, e + 0.12, innerH(e + 0.12))], 0.07, 6);
    for (const d of [-0.11, 0.11]) m.rod(M.node, up(top, -0.05), at(s + d, e, LAMP_H - 0.08), 0.015, 3);
  }
  // Glass clamps and base plates on the balustrade posts.
  for (const side of [1, -1] as const) for (const [a, c] of arcRuns(side)) {
    const n = Math.max(1, Math.round((c - a) / 1.354));
    for (let k = 0; k <= n; k++) {
      const s = a + ((c - a) * k) / n, e = side * (HALF + 0.05);
      for (const h of [0.32, 0.95]) m.rod(M.node, at(s - 0.09, e, h), at(s + 0.09, e, h), 0.03, 4);
      m.rod(M.node, at(s, e, 0.14), at(s, e, 0.2), 0.05, 6);
    }
  }
  // Pier bearings and pod bearing plates.
  PIERS.forEach((c, i) => {
    // Bearing plates where the pod struts meet the soffit.
    for (let k = 0; k < 9; k++) {
      const [x, y, z] = at(...podSE(i, -2.4 + 0.6 * k, 0.9), -0.5);
      b.cylinder(M.node, x, y, z, 0.2, 0.14, 8, { bottom: true, top: false });
    }
    for (const side of [1, -1]) {
      const foot = at(c, side * 4.4, WATER + 1.4 - DECK);
      for (const l of [at(c, 0, -3.05), at(c - 4.2, side * 2.7, -2.3), at(c + 4.2, side * 2.7, -2.3)]) {
        m.tube(M.node, [dirTo(foot, l, 0.3), dirTo(foot, l, 1.0), dirTo(foot, l, 1.2)], (j) => [0.4, 0.36, 0.27][j], 12);
        m.tube(M.node, [dirTo(l, foot, 0), dirTo(l, foot, 0.7), dirTo(l, foot, 0.9)], (j) => [0.38, 0.34, 0.27][j], 12);
      }
    }
  });
}

export function ultraDetail(g: G) {
  const { b, m, M } = g;
  for (let f = -END; f < END; f++) {
    const s = f * FRAME;
    // Plan bracing between the lower tubes.
    const low = nodesAt(lower, f).filter((n) => n.h < -0.7);
    for (const n of low) {
      const nx = nodeAt(n.span, f + 1);
      if (nx && !lowBlocked(s, n.e) && !lowBlocked(s + FRAME, n.e)) m.rod(M.cable, P(s, n), at(s + FRAME, Math.sign(n.e || 1) * CHORD_E, CHORD_H), 0.022, 3);
    }
  }
  // Spider fittings at the canopy corners.
  for (const c of CANOPIES) for (let q = c.q0 + 0.08; q < c.q1 - 0.05; q += 0.14) for (const t of [0.25, 0.5, 0.75]) {
    const p = sailP(c, q, t, 0.06);
    for (const [dq, dt] of [[0.012, 0.023], [-0.012, 0.023], [0.012, -0.023], [-0.012, -0.023]]) m.rod(M.node, p, sailP(c, q + dq, t + dt, 0.01), 0.015, 3);
  }
  // Drainage grates along the kerbs.
  for (const side of [1, -1] as const) for (const [a, c] of arcRuns(side)) for (let s = Math.ceil(a / 10.833) * 10.833; s < c - 1; s += 10.833) {
    const e0 = side * (HALF - 0.35), e1 = side * (HALF - 0.12);
    m.face(M.rubber, at(s - 0.4, e0, 0.006), at(s + 0.4, e0, 0.006), at(s + 0.4, e1, 0.006), at(s - 0.4, e1, 0.006), [0, 1, 0]);
  }
  // Anchor bolts on the pier feet and a rim stiffener under each pod.
  PIERS.forEach((c, i) => {
    m.tube(M.trim, range(-2.6, 2.6, 0.26).map((a) => at(...podSE(i, a, 0.9), -0.47)), 0.07, 6);
    for (const side of [1, -1]) {
      const [x, , z] = at(c, side * 4.4);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        b.cylinder(M.node, x + Math.cos(a) * 0.72, WATER + 1.6, z + Math.sin(a) * 0.72, 0.04, 0.07, 6);
      }
      b.block(M.node, x, WATER + 1.38, z, 2.0, 0.06, 2.0, { rotY: heading(c) });
    }
  });
}
