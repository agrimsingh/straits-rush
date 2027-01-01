// Grind rails as built hardware: a steel rail on trestles over a ballasted base, or a jointed ledge with a steel coping.
import type { Rail } from '../../contract';
import type { Ctx, PathInfo } from '../../ctx';
import { UP, add, clamp, cross, hashStr, lerp, lin, mul, norm, rng, shade, smooth, sub, type Mat, type V3 } from '../../geo';
import { pool } from '../../props';
import type { Variant } from './flag';
import { Brush, C, M, Patch, shadeStrip, type Out } from './kit';

type Prof = [number, number][];

/** Section of one rail, `a` to `b` metres from its start. */
export interface RailRun { ctx: Ctx; pi: PathInfo; r: Rail; top: (y: number) => number; P: Patch; L: number }

export function railRun(ctx: Ctx, pi: PathInfo, r: Rail): RailRun {
  const L = r.s1 - r.s0, n = r.points.length, P = new Patch(ctx, pi, r.s0, r.s1, r.offset, 1);
  const hs = r.points.map((p, i) => p.y - P.at(0, (L * i) / (n - 1))[1]);
  const top = (y: number) => { const f = clamp(y / L, 0, 1) * (n - 1), i = Math.min(n - 2, Math.floor(f)); return lerp(hs[i]!, hs[i + 1]!, f - i); };
  return { ctx, pi, r, top, P, L };
}

/** Profile swept along the run. `prof` gives [across, up] at each station, from the right foot over the top to the left. */
function loft(p: Brush, R: RailRun, ys: number[], prof: (y: number) => Prof, m: Mat | Mat[], o: { ao?: number[]; caps?: boolean; cap?: Mat; v0?: number; upV?: boolean } = {}) {
  const g = p.g, rows = ys.map(prof), n = rows[0]!.length - 1;
  const at = (i: number, k: number) => R.P.at(rows[i]![k]![0], ys[i]!, rows[i]![k]![1]);
  const mid = rows[rows.length >> 1]!;
  let acc = 0;
  for (let k = 0; k < n; k++) {
    const dx = mid[k + 1]![0] - mid[k]![0], dy = mid[k + 1]![1] - mid[k]![1], el = Math.hypot(dx, dy) || 1e-3;
    const mm = Array.isArray(m) ? m[Math.min(k, m.length - 1)]! : m, base = g.count;
    ys.forEach((y, i) => {
      const pr = rows[i]!, ex = pr[k + 1]![0] - pr[k]![0], ey = pr[k + 1]![1] - pr[k]![1], l = Math.hypot(ex, ey) || 1;
      const nn = norm(add(mul(R.P.left(y), -ey / l), UP, ex / l)), u = y + (o.v0 ?? 0);
      const v0 = o.upV ? pr[k]![1] : acc, v1 = o.upV ? pr[k + 1]![1] : acc + el;
      g.vert(at(i, k), nn, u, v0, mm, o.ao?.[k] ?? 1); g.vert(at(i, k + 1), nn, u, v1, mm, o.ao?.[k + 1] ?? 1);
    });
    // Faces turn outward when the profile runs from right to left.
    for (let i = 0; i < ys.length - 1; i++) { const q = base + i * 2; g.idx.push(q, q + 2, q + 3, q, q + 3, q + 1); }
    acc += el;
  }
  if (o.caps) for (const i of [0, ys.length - 1]) {
    const pr = rows[i]!, nn = mul(R.P.fwd(ys[i]!), i ? 1 : -1), c = R.P.at(0, ys[i]!, Math.min(pr[0]![1], pr[n]![1]));
    for (let k = 0; k < n; k++) p.tri(c, at(i, k), at(i, k + 1), nn, o.cap ?? (Array.isArray(m) ? m[0]! : m), 0.8);
  }
}

const steps = (a: number, b: number, d: number) => { const n = Math.max(1, Math.ceil((b - a) / d - 1e-6)); return Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n)); };
const mirror = (half: Prof): Prof => [...half.map(([x, y]): [number, number] => [-x, y]), ...[...half].reverse()];

export function buildRail(R: RailRun, a: number, b: number, v: Variant, o: Out) {
  const { P, L, top, ctx } = R, g0 = ctx.lift, first = a <= 0, last = b >= L - 1e-6;
  const seed = hashStr(`${ctx.track.id}:${R.r.name}:${a}`);
  const cue = C.ride, lens = M.led(cue, 1.2), paint = M.paint(0x7458c4, 0.3);
  const iron = M.coat(C.iron), galv = M.steel(0x9a9ea2, 0.5, 0.5), railM = M.rail();
  const garden = ctx.theme.id === 'garden';
  const S = (x: number, y: number, h: number) => P.at(x, y, g0 + h);
  const unit = v === 'steel' ? 3 : 2.5, N = Math.max(1, Math.round(L / unit)), U = L / N;
  const i0 = Math.round(a / U), i1 = Math.round(b / U);
  const A = i0 * U, B = i1 * U;
  const nose = 1.3;

  for (const fine of [true, false]) {
    const p = new Brush(fine ? o.near : o.far, (seed % 83) / 10, fine), rnd = rng(seed);
    if (v === 'steel') {
      const r = 0.1, cy = (y: number) => top(y) - r + 0.05;
      const base = (y: number) => Math.min(g0 + 0.09, cy(y) - r - 0.02);
      // Ballasted base in bolted sections.
      const bprof = (y: number): Prof => { const h = base(y), w = 0.48 * lerp(0.7, 1, smooth(0, 3, Math.min(y, L - y))); return mirror([[w, g0 - 0.03], [w - 0.02, h - 0.03], [w - 0.1, h]]); };
      const bm = M.tread(0x80848a), sm = M.rubber(0x2a2b2d);
      if (fine) for (let i = i0; i < i1; i++) {
        const y0 = i * U + 0.02, y1 = (i + 1) * U - 0.02, m = shade(bm, 0.88 + rnd() * 0.24);
        loft(p, R, [y0, y1], bprof, [sm, M.hazard(0xb08a2c, 0.5), m, M.hazard(0xb08a2c, 0.5), sm], { ao: [0.6, 0.9, 1, 1, 0.9, 0.6], caps: true, cap: sm });
      } else loft(p, R, steps(A, B, 6), bprof, [sm, sm, bm, sm, sm], { caps: true });
      // Spine under the rail.
      const sp = (y: number): Prof => { const t = cy(y) - r * 0.7, l = Math.max(base(y), t - 0.1); return mirror([[0.05, l], [0.05, t]]); };
      if (top(B) > 0.3) loft(p, R, steps(Math.max(A, 4), B, fine ? 2.5 : 6), sp, iron, { caps: true });
      // Trestles.
      for (let i = i0; i < i1; i++) for (const f of fine ? [0.25, 0.75] : [0.5]) {
        const y = (i + f) * U, h = cy(y), lo = base(y);
        if (h - lo < 0.14) continue;
        const fr = P.frame(0, y, lo), hh = h - lo;
        for (const sg of [-1, 1]) p.bar(fr.p(sg * 0.32, 0, 0), fr.p(sg * 0.05, hh - 0.07, 0), 0.16, 0.07, galv, fr.z);
        if (fine) {
          p.box(fr, 0, 0.012, 0, 0.76, 0.024, 0.28, iron);
          p.box(fr, 0, hh - 0.07, 0, 0.2, 0.08, 0.16, iron, 0, true);
          for (const sg of [-1, 1]) for (const z of [-0.09, 0.09]) p.bolt(fr.p(sg * 0.34, 0.024, z), UP, 0.018);
        }
      }
      // Rail and couplings.
      const ys = steps(A, B, fine ? 2.5 : 5);
      p.pipe(ys.map((y) => P.at(0, y, cy(y))), r, railM, fine ? 10 : 5, A, 6, true);
      for (let i = i0; i < i1; i++) {
        const y = i * U + U / 2, h = cy(y);
        if (fine && i % 2 === 0 && i > 0) p.pipe([P.at(0, i * U - 0.08, cy(i * U)), P.at(0, i * U + 0.08, cy(i * U))], r + 0.012, iron, 10);
        // Painted collar and lamps let into the spine.
        p.pipe([P.at(0, y - 0.45, h), P.at(0, y + 0.45, h)], r + 0.006, paint, fine ? 10 : 5);
        for (const sg of [-1, 1]) {
          const sd = mul(P.left(y), sg), yy = y + 0.0;
          if (h - base(y) > 0.2) p.led(P.at(sg * 0.056, yy - 1.1, h - r - 0.035), P.at(sg * 0.056, yy + 1.1, cy(yy + 1.1) - r - 0.035), UP, 0.07, sd, lens, y);
          p.led(P.at(sg * 0.2, y - 0.55, base(y - 0.55) + 0.006), P.at(sg * 0.2, y + 0.55, base(y + 0.55) + 0.006), P.left(y), 0.1, UP, lens, y);
        }
      }
    } else {
      // Jointed ledge: precast concrete, or a timber box in the garden.
      const body = (y: number): Prof => {
        const t = top(y) - 0.02, w = lerp(0.75, 1, smooth(0, 2.5, Math.min(y, L - y)));
        return mirror([[0.46 * w, g0 - 0.05], [0.46 * w, g0 + 0.09], [0.36 * w, Math.min(t - 0.06, g0 + 0.15)], [0.24 * w, t - 0.03], [0.2 * w, t]]);
      };
      const conc = garden ? M.wood(0x7a6250, 0.12) : M.concrete(ctx.theme.id === 'night-circuit' ? 0xaaa69e : 0x98948c, U);
      for (let i = i0; i < i1; i++) {
        const y0 = i * U + (fine ? 0.02 : 0), y1 = (i + 1) * U - (fine ? 0.02 : 0), m = shade(conc, 0.9 + rnd() * 0.18);
        const end = i === 0 || i === N - 1;
        const face = end ? M.hazard(0xc0962c, 0.4) : i % 3 === 1 ? paint : m;
        if (fine) loft(p, R, [y0, (y0 + y1) / 2, y1], body, [m, m, face, m, m, m, face, m, m], { ao: [0.55, 0.85, 0.8, 1, 1, 1, 1, 0.8, 0.85, 0.55], caps: true, cap: shade(m, 0.6), v0: garden ? 0 : 0.3, upV: !garden });
        else if (i % 2 === i0 % 2) loft(p, R, steps(y0, Math.min(B, y0 + 2 * U), 5), body, m, { caps: true, upV: !garden });
        if (!fine && i % 3 === 1) loft(p, R, [y0, y1], (y) => body(y).map(([x, h]): [number, number] => [x * 1.02, h + 0.005]).slice(2, 8), paint);
        // Lamps in the shoulder.
        const ym = (y0 + y1) / 2, t = top(ym);
        if (i % 3 !== 1) for (const sg of [-1, 1]) {
          const pr = body(ym), q0 = pr[2]!, q1 = pr[3]!, f = (k: number): [number, number] => [sg * Math.abs(lerp(q0[0], q1[0], k)) + sg * 0.008, lerp(q0[1], q1[1], k)];
          const [x, h] = f(0.6), [x2, h2] = f(0.8);
          const c0 = P.at(x, ym - 0.6, h), c1 = P.at(x, ym + 0.6, h + top(ym + 0.6) - t);
          const across = norm(sub(P.at(x2, ym, h2), P.at(x, ym, h))), outw = norm(cross(across, P.fwd(ym)));
          const n = outw[1] < 0 ? mul(outw, -1) : outw;
          if (fine) p.quad(add(add(c0, across, -0.05), P.fwd(ym), -0.05), add(add(c1, across, -0.05), P.fwd(ym), 0.05), add(add(c1, across, 0.05), P.fwd(ym), 0.05), add(add(c0, across, 0.05), P.fwd(ym), -0.05), n, iron);
          p.led(add(c0, n, 0.006), add(c1, n, 0.006), across, 0.07, n, lens, ym);
        }
        if (fine) for (const sg of [-1, 1]) {
          // Lifting eyes.
          const pr = body(ym)[1]!;
          p.box(P.frame(sg * (Math.abs(pr[0]) + 0.005), ym + 0.8, g0 + 0.04), 0, 0, 0, 0.03, 0.06, 0.2, M.hole);
        }
      }
      // Steel coping.
      const cap = (y: number): Prof => { const t = top(y) + 0.05; return mirror([[0.15, t - 0.08], [0.15, t - 0.025], [0.12, t]]); };
      loft(p, R, steps(A, B, fine ? 2.5 : 5), cap, railM, { caps: true, cap: iron });
      for (let i = i0; i < i1; i++) { const y = i * U + U / 2; p.led(P.at(0, y - 0.7, top(y - 0.7) + 0.056), P.at(0, y + 0.7, top(y + 0.7) + 0.056), P.left(y), 0.07, UP, lens, y); }
    }

    // Lead-in wedge rising onto the rail, with lamps down both flanks.
    if (first) {
      const h1 = top(0.4) - 0.02, wm = v === 'steel' ? M.tread(0x84888c) : M.concrete(0x8a867e, 9), flank = M.hazard(0xb8922e, 0.4);
      const f = (y: number) => clamp((y + nose) / (nose + 0.4), 0, 1);
      const wedge = (y: number): Prof => { const k = f(y), w = lerp(0.55, 0.44, k), h = lerp(g0 + 0.02, h1, k * k * 0.4 + k * 0.6); return mirror([[w + 0.12, g0 - 0.03], [w, lerp(g0, h, 0.55)], [w - 0.12, h]]); };
      loft(p, R, steps(-nose, 0.4, 0.5), wedge, [flank, wm, wm, wm, flank], { ao: [0.7, 0.9, 1, 1, 0.9, 0.7], caps: true, cap: iron, upV: v !== 'steel' });
      for (const sg of [-1, 1]) for (let k = 0; k < 1; k++) {
        const y0 = -nose + 0.4 + k, y1 = y0 + 0.7, e = (y: number) => { const pr = wedge(y)[2]!; return P.at(sg * (Math.abs(pr[0]) - 0.12), y, pr[1] + 0.008); };
        p.led(e(y0), e(y1), P.left(0), 0.1, UP, lens, y0 + 4);
      }
      // Beacon on the crest.
      const fr = P.frame(0, 0.2, h1 - 0.02);
      p.turn(fr, [[0.16, 0, 0.16, 0.06, iron], [0.12, 0.06, 0.11, 0.2, M.led(cue, 1.6)], [0.12, 0.2, 0.01, 0.25, iron]], 10);
    }
    if (last) {
      const fr = P.frame(0, L, g0), h = top(L) - g0;
      p.box(fr, 0, h * 0.45, -0.05, 0.36, h * 0.9, 0.2, M.rubber(0x2c2d2f), 0.03);
    }
  }
  const ys = steps(A, B, 4);
  for (const sg of [-1, 1]) shadeStrip(o.shade, ys.map((y) => S(sg * 0.3, y, 0)), ys.map((y) => S(sg * 1.0, y, 0)), 1.0);
  if (first) pool(o.fx, P.at(0, 0, g0 + 0.05), 2.6, lin(cue), 0.12, 4);
}
