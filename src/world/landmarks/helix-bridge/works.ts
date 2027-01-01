import { lift } from '../_kit/kit';
import {
  arcRuns, at, BED, CHORD_E, DECK, flightP, FORKS, FRAME, HALF, heading, joinD, NORTH_PAD, PIERS, plan, podLoop, podSE,
  RAIL_E, RAIL_S0, RAIL_S1, railH, RAMPS, rampOut, range, S_N, S_S, STAIR_N, STAIR_S, TERRACE, toSE, v2r, WATER, wayAt, wayP,
  type Flight, type V2, type V3,
} from './layout';
import { balustrade, mix3, slab, strip, TAU, up, type G } from './parts';

export const KERB_STEP = 2 * FRAME;

/** Below this height the links sit on solid fill. */
export const FILL_H = 3.2;

export function deck(g: G) {
  const { b, m, M, lod } = g;
  const ss = range(S_N, S_S, b.pick(FRAME, 8, 20));
  // Rows advance with +s, so the left edge is -e.
  slab(g, M.deck, ss.map((s) => at(s, -HALF - 0.1)), ss.map((s) => at(s, HALF + 0.1)), () => 0.32, { lit: true });
  for (const side of [1, -1] as const) for (const [a, c] of arcRuns(side))
    balustrade(g, range(a, c, lod ? 10 : 5).map((s) => at(s, side * (HALF + 0.05))));
  // Kerb lights, in step with the pools in the shader.
  if (lod === 0) for (const side of [1, -1] as const) for (const [a, c] of arcRuns(side))
    for (let k = Math.ceil(a / KERB_STEP - 0.5); (k + 0.5) * KERB_STEP < c - 0.3; k++) {
      const s = (k + 0.5) * KERB_STEP, e = side * (HALF - 0.07);
      const o = at(s, 0), p = at(s, e);
      m.face(M.white, at(s - 0.12, e, 0.05), at(s + 0.12, e, 0.05), at(s + 0.12, e, 0.11), at(s - 0.12, e, 0.11), [o[0] - p[0], 0, o[2] - p[2]]);
    }
}

export function ramps(g: G) {
  const { b, m, M, lod, glare } = g;
  RAMPS.forEach((r, i) => {
    const o = rampOut(r), F = FORKS[i];
    // The edge facing the arc is held to the walkway edge while the two overlap.
    const edge = (d: number, outer: boolean, grow = 0.1): V3 => {
      const p = wayP(r, d, (outer ? o : -o) * (r.half(d) + grow));
      if (outer || d > F.inn.d + 2) return p;
      const [s, e] = toSE(p[0], p[2]);
      if (e > -HALF) { const q = plan(s, -HALF + 0.05); return [q[0], p[1], q[1]]; }
      return p;
    };
    let fill = r.len;
    for (let d = F.inn.d; d < r.len; d += 0.5) if (wayAt(r, d).y < FILL_H) { fill = d; break; }
    const step = b.pick(2.5, 7, 16);
    const sides = (ds: number[], grow = 0.1) => [ds.map((d) => edge(d, o < 0, grow)), ds.map((d) => edge(d, o > 0, grow))];
    const hw = r.half(r.len * 0.5);
    const top = (ds: number[], L: V3[], R: V3[]) => b.shade({ phase: hw }, () =>
      m.sheet(M.ramp, L.map((p, k) => [p, R[k]]), (k, j) => [ds[k], (j ? 1 : -1) * hw], true, true));

    // Suspended span.
    const A = range(Math.max(0, F.out.d - 0.5), fill, step), [AL, AR] = sides(A);
    top(A, AL, AR);
    const dep = 0.55, ALb = AL.map((p) => up(p, -dep)), ARb = AR.map((p) => up(p, -dep));
    strip(g, M.fascia, ALb, AL, 0.5, true);
    strip(g, M.fascia, AR, ARb, 0.5, true);
    if (lod < 2) {
      b.shade({ ao: 0.6 }, () => strip(g, M.soffit, ARb, ALb, 7));
      const [LL, LR] = sides(A, 0.13), h = 0.12;
      if (lod) {
        strip(g, M.edge, LL.map((p) => up(p, -0.15 - h)), LL.map((p) => up(p, -0.15)));
        strip(g, M.edge, LR.map((p) => up(p, -0.15)), LR.map((p) => up(p, -0.15 - h)));
      }
    }
    // Embankment.
    const B = range(fill, r.len, step), [BL, BR] = sides(B);
    top(B, BL, BR);
    const foot = (p: V3): V3 => [p[0], -1.5, p[2]];
    b.shade({ ao: (_x, y) => (y < 0 ? 0.7 : 1) }, () => {
      strip(g, M.concrete, BL.map(foot), BL, 3, true);
      strip(g, M.concrete, BR, BR.map(foot), 3, true);
    });
    const st = wayAt(r, fill), en = wayAt(r, r.len), last = B.length - 1;
    m.face(M.concrete, foot(BL[last]), foot(BR[last]), BR[last], BL[last], [en.tx, 0, en.tz]);
    m.face(M.concrete, foot(BL[0]), foot(BR[0]), BR[0], BL[0], [-st.tx, 0, -st.tz]);

    const end = r.id === 'south' ? joinD(r) - 1 : r.len - 4;
    for (const [outer, d0, s0] of [[true, F.out.d, F.out.s], [false, F.inn.d, F.inn.s]] as const) {
      balustrade(g, [at(s0, -HALF - 0.05), ...range(d0 + 0.5, end, lod ? 8 : 3).map((d) => edge(d, outer, 0.05))]);
      if (lod < 2 && r.id === 'south' && !outer) {
        // Low kerb on the open side of the run-out; the road side meets the pavement flush.
        b.sweep(M.concrete, range(end, r.len, 4).map((d) => edge(d, outer, 0.05)), [[0.15, 0], [0.12, 0.2], [-0.12, 0.2], [-0.15, 0]], { open: true });
      }
    }

    // Chevron board across the nose of the fork, guiding karts onto the link.
    if (lod < 2) {
      const d = F.inn.d + 2, p = wayAt(r, d), c = wayP(r, d, -o * (r.half(d) + 0.9));
      const n: V3 = [-p.tx, 0, -p.tz], rx = -p.tz * 0.7, rz = p.tx * 0.7;
      const q = (k: number, h: number): V3 => [c[0] + rx * k, c[1] + h, c[2] + rz * k];
      const flip = r.id === 'north' ? 1 : -1;
      m.face(M.guide, q(-1, 0.3), q(1, 0.3), q(1, 1.1), q(-1, 1.1), n, [0, 0.1, 1.4 * flip, 0.9]);
      m.face(M.node, q(-1, 0.3), q(1, 0.3), q(1, 1.1), q(-1, 1.1), [p.tx, 0, p.tz]);
    }

    // Lamps set in the balustrade along the link.
    if (lod < 2) for (let k = 2; k * 10 + 5 < end; k++) {
      const d = k * 10 + 5;
      if (d < F.inn.d) continue;
      const side = (k % 2) * 2 - 1, p = wayP(r, d, side * (r.half(d) - 0.02), 1.0);
      if (!lod) m.bead(M.white, p, 0.06);
      glare.add(p, 0xfff0e0, 0.3, 0.5);
    }

    if (lod === 2) return;
    const span = fill - F.inn.d, n = Math.max(1, Math.round(span / 16));
    for (let k = 0; k < n; k++) {
      const d = F.inn.d + 4 + ((span - 14) * k) / Math.max(1, n - 1);
      const p = wayAt(r, d), w = r.half(d);
      for (const sgn of [-1, 1]) {
        const ft = wayP(r, d, sgn * 1.2, -p.y - 3), hd = wayP(r, d, sgn * (w - 1.2), -dep);
        m.rod(M.pier, ft, hd, 0.28, lod ? 5 : 10);
      }
      b.beam(M.trim, wayP(r, d, -w + 0.6, -dep - 0.15), wayP(r, d, w - 0.6, -dep - 0.15), 0.4, 0.35);
    }
  });
}

function stair(g: G, fl: Flight[]) {
  const { b, m, M, lod } = g;
  const hw = fl[0].w / 2;
  const ground = (p: V3): V3 => [p[0], -1.5, p[2]];
  fl.forEach((f, i) => {
    const run = Math.hypot(f.b[0] - f.a[0], f.b[2] - f.a[2]), drop = f.a[1] - f.b[1];
    const down: V3 = [f.ux, 0, f.uz];
    // Travel is downhill, so left is -k.
    if (lod === 0 && drop > 0) {
      const n = Math.round(drop / 0.17);
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        const P = (t: number, s: number, yy: number): V3 => { const p = flightP(f, t, s * hw); p[1] = yy; return p; };
        const y0 = f.a[1] - (drop * k) / n, y1 = y0 - drop / n;
        b.shade({ ao: 0.75 }, () => m.face(M.concrete, P(t0, -1, y1), P(t0, 1, y1), P(t0, 1, y0), P(t0, -1, y0), down));
        m.face(M.concrete, P(t0, -1, y1), P(t0, 1, y1), P(t1, 1, y1), P(t1, -1, y1), [0, 1, 0]);
      }
    } else b.shade({ phase: hw }, () => strip(g, M.ramp, [flightP(f, 0, -hw), flightP(f, 1, -hw)], [flightP(f, 0, hw), flightP(f, 1, hw)], 2 * hw, false, -hw));
    // Upper flights are open beneath; lower ones sit on fill.
    const open = f.b[1] > 5;
    const base = (p: V3): V3 => (open ? up(p, -1.1) : ground(p));
    if (open) {
      b.shade({ ao: 0.65 }, () => m.face(M.soffit, base(flightP(f, 0, -hw - 0.3, 0.5)), base(flightP(f, 0, hw + 0.3, 0.5)), base(flightP(f, 1, hw + 0.3, 0.5)), base(flightP(f, 1, -hw - 0.3, 0.5)), [0, -1, 0]));
      if (i === 0) m.face(M.concrete, base(flightP(f, 0, -hw - 0.3, 0.5)), base(flightP(f, 0, hw + 0.3, 0.5)), flightP(f, 0, hw + 0.3), flightP(f, 0, -hw - 0.3), [-f.ux, 0, -f.uz]);
      if (drop === 0) {
        const c = flightP(f, 0.5);
        b.block(M.concrete, c[0], -1.5, c[2], f.w * 0.6, c[1] + 1.0, 1.0, { rotY: Math.atan2(f.ux, f.uz), top: false, bevel: 0.08 });
      }
    } else if (i > 0 && f.a[1] > 5) {
      m.face(M.concrete, ground(flightP(f, 0, -hw - 0.3)), ground(flightP(f, 0, hw + 0.3)), flightP(f, 0, hw + 0.3), flightP(f, 0, -hw - 0.3), [-f.ux, 0, -f.uz]);
    }
    for (const s of [-1, 1]) {
      const A = flightP(f, 0, s * hw), B = flightP(f, 1, s * hw), C = flightP(f, 0, s * (hw + 0.3), 0.5), D = flightP(f, 1, s * (hw + 0.3), 0.5);
      const n: V3 = [-f.uz * s, 0, f.ux * s];
      m.face(M.concrete, base(C), base(D), D, C, n);
      m.face(M.concrete, up(A, 0.5), up(B, 0.5), D, C, [0, 1, 0]);
      if (lod < 2) m.face(M.concrete, up(A, -0.2), up(B, -0.2), up(B, 0.5), up(A, 0.5), [-n[0], 0, -n[2]]);
      if (i === fl.length - 1) m.face(M.concrete, ground(B), ground(D), D, up(B, 0.5), down);
      if (lod === 0) {
        m.rod(M.trim, up(A, 1.0), up(B, 1.0), 0.03, 4);
        const cnt = Math.max(1, Math.round(run / 2));
        for (let k = 0; k <= cnt; k++) m.rod(M.trim, flightP(f, k / cnt, s * hw, 0.5), flightP(f, k / cnt, s * hw, 1.0), 0.025, 3);
      }
      if (lod < 2 && drop > 0) for (const t of [0.25, 0.75]) {
        const p = flightP(f, t, s * (hw - 0.04), 0.3);
        m.bead(M.warm, p, lod ? 0.12 : 0.06);
      }
    }
    if (lod === 0 && drop > 0) for (const k of hw > 2.5 ? [-1, 1] : [0]) {
      m.rod(M.trim, flightP(f, 0, k, 0.95), flightP(f, 1, k, 0.95), 0.03, 4);
      for (const t of [0.05, 0.5, 0.95]) m.rod(M.trim, flightP(f, t, k), flightP(f, t, k, 0.95), 0.025, 3);
    }
  });
}

export function landings(g: G) {
  const { b, m, M, lod } = g;
  // North: a level landing bridging the promenade path, on a pier, then the stair.
  const [w0, w1, e1, e0] = NORTH_PAD;
  slab(g, M.deck, [w0, w1], [e0, e1], () => 0.8, { side: M.concrete, lit: true });
  balustrade(g, [w0, w1]);
  balustrade(g, [e0, e1]);
  const st = STAIR_N[0], pc = flightP(st, 0);
  b.block(M.concrete, pc[0], -1.5, pc[2], 4.4, DECK + 0.8, 1.2, { rotY: Math.atan2(st.ux, st.uz), top: false, bevel: 0.08 });
  stair(g, STAIR_N);

  // South: terrace in front of The Shoppes on a tapered concrete core, stair to the west.
  const ring = TERRACE.map(v2r);
  b.extrude(M.concrete, ring, DECK - 0.8, DECK, { top: M.deck, bottom: M.soffit, smooth: 0 });
  balustrade(g, TERRACE.slice(0, 4));
  balustrade(g, TERRACE.slice(4));
  const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
  const core = (k: number) => ring.map((p): V2 => [cx + (p[0] - cx) * k, cz + (p[1] - cz) * k]);
  b.shade({ ao: (_x, y) => 0.6 + 0.4 * Math.min(1, Math.max(0, 1 - y / DECK)) }, () =>
    b.loft(M.concrete, [lift(core(0.62), -1.5), lift(core(0.55), DECK - 2.5), lift(core(0.9), DECK - 0.8)], { smooth: 0, smoothAlong: false }));
  stair(g, STAIR_S);
}

export function pods(g: G) {
  const { b, m, M, lod } = g;
  const n = b.pick(36, 16, 8);
  PIERS.forEach((c, i) => {
    const loop = podLoop(i, n), ring = loop.map((p) => [p[0], p[2]] as V2);
    b.extrude(M.fascia, ring, DECK - 0.32, DECK, { top: M.deck, bottom: lod < 2 ? undefined : M.soffit, smooth: 40 });
    if (lod < 2) {
      const dish = (k: number, h: number) => range(0, TAU, TAU / n).slice(1).map((a) => at(...podSE(i, a, k), h));
      b.shade({ ao: 0.65 }, () => {
        b.loft(M.soffit, [dish(0.55, -0.75), dish(1, -0.32)], { capStart: true });
        b.extrude(M.soffit, ring, DECK - 0.34, DECK - 0.32, { top: false, sides: false, bottom: true });
      });
      const hub = at(c, 7.6, -2.3);
      for (const d of [-2, 2]) m.rod(M.pier, at(c + d, 0.5, -2.9), hub, 0.2, lod ? 4 : 8);
      m.rod(M.pier, at(c, CHORD_E, -0.5), hub, 0.15, lod ? 4 : 6);
      m.rod(M.pier, hub, up(hub, 2), 0.16, lod ? 4 : 6);
      const fan = lod ? 5 : 9;
      for (let k = 0; k < fan; k++) m.rod(M.pier, hub, at(...podSE(i, -2.4 + (4.8 * k) / (fan - 1), 0.9), -0.45), lod ? 0.14 : 0.11, lod ? 3 : 6);
      if (!lod) m.tube(M.node, [up(hub, -0.3), up(hub, -0.15), up(hub, 0.2), up(hub, 0.35)], (k) => [0.2, 0.36, 0.36, 0.2][k], 10);
      if (lod) m.tube(M.edge, range(-2.6, 2.6, 5.2 / n).map((a) => at(...podSE(i, a, 1.01), -0.15)), 0.07, 3);
      else for (const a of [-1.6, 0, 1.6]) m.bead(M.white, at(...podSE(i, a, 0.97), 0.2), 0.06);
    }
    balustrade(g, loop);
  });
}

function stadium(c: number, half: number, rad: number, n: number): V2[] {
  const out: V2[] = [], k = half - rad;
  for (const [sign, a0] of [[1, -Math.PI / 2], [-1, Math.PI / 2]])
    for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * Math.PI; out.push(plan(c + rad * Math.sin(a), sign * k + rad * Math.cos(a))); }
  return out;
}

export function piers(g: G) {
  const { b, m, M, lod } = g;
  const top = WATER + 1.4, n = b.pick(10, 5, 2);
  for (const c of PIERS) {
    const ring = stadium(c, 7.8, 3, n), inner = stadium(c, 6.6, 2.2, n);
    if (lod < 2) {
      b.extrude(M.cap, ring, BED, top - 0.35, { top: false, smooth: 40 });
      b.loft(M.cap, [lift(ring, top - 0.35), lift(inner, top)], { capEnd: true, smooth: 40 });
    } else b.extrude(M.cap, ring, WATER - 0.5, top);
    for (const side of [1, -1]) {
      const foot = at(c, side * 4.4, top - DECK);
      if (lod < 2) b.cylinder(M.node, foot[0], top - 0.1, foot[2], 0.85, 0.3, lod ? 6 : 14, { rTop: 0.78 });
      const legs: V3[] = [at(c, 0, -3.05), at(c - 4.2, side * 2.7, -2.3), at(c + 4.2, side * 2.7, -2.3)];
      // Three-sided legs at the far LOD so they show from every side.
      for (const l of lod === 2 ? legs.slice(1) : legs) m.rod(M.pier, foot, l, b.pick(0.27, 0.32, 0.6), b.pick(12, 5, 3));
      // Uplights beside each foot.
      if (!lod) for (const d of [-1, 1]) {
        const p = at(c + d * 1.3, side * 4.4, top - DECK + 0.05);
        m.can(M.node, M.warm, p, mix3(p, at(c + d * 4.2, side * 2.7, -2.3), 0.035), 0.12, 8);
      }
    }
    if (lod < 2) {
      m.rod(M.pier, at(c, -2.7, -2.4), at(c, 2.7, -2.4), 0.25, lod ? 4 : 8);
      for (const side of [1, -1]) m.rod(M.pier, at(c - 4.2, side * 2.7, -2.3), at(c + 4.2, side * 2.7, -2.3), 0.2, lod ? 4 : 8);
    }
    if (!lod) for (const f of [-1, 1]) for (let e = -4; e <= 4; e += 2) {
      const [x, , z] = at(c + f * 3.08, e);
      b.block(M.rubber, x, WATER + 0.35, z, 1.2, 0.3, 0.2, { rotY: heading(c), bottom: true, bevel: 0.04 });
    }
  }
  // Long raking struts from the outer piers to the landings.
  if (lod < 2) for (const d of [1, -1]) m.rod(M.pier, at(d * 97.5, 4.4, top - DECK), at(d * (S_S + 1), 2.5, -0.7), 0.22, lod ? 4 : 8);
}

export function grindRail({ m, M, lod }: G) {
  if (lod === 2) return;
  const ss = range(RAIL_S0, RAIL_S1, lod ? 12 : 2.5);
  m.tube(M.rail, ss.map((s) => at(s, RAIL_E, railH(s) - 0.06)), lod ? 0.1 : 0.06, lod ? 3 : 8);
  if (!lod) for (let s = RAIL_S0 - 2; s > RAIL_S1; s -= 4) {
    m.rod(M.trim, at(s, -HALF, 0.1), at(s, RAIL_E, railH(s) - 0.1), 0.035, 4);
  }
}
