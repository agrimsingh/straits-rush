// The grind rail on Eu Tong Sen Street as street hardware: a low concrete divider on a black-and-white kerb.
// The riding line stays where the track puts it.
import { UP, add, clamp, lerp, mul, smooth, type Mat, type V3 } from '../../geo';
import { Brush, C, M, shadeStrip, type Out } from '../stunts-d/kit';
import type { RailRun } from '../stunts-d/rail';

type Prof = [number, number][];

const steps = (a: number, b: number, d: number) => { const n = Math.max(1, Math.ceil((b - a) / d - 1e-6)); return Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n)); };
const mirror = (half: Prof): Prof => [...half.map(([x, y]): [number, number] => [-x, y]), ...[...half].reverse()];

/** Profile swept along the run, listed from the right foot over the top to the left. */
function loft(p: Brush, R: RailRun, ys: number[], prof: (y: number) => Prof, m: Mat | Mat[], o: { ao?: number[]; caps?: boolean; upV?: boolean } = {}) {
  const g = p.g, rows = ys.map(prof), n = rows[0]!.length - 1, pick = (k: number) => (Array.isArray(m) ? m[Math.min(k, m.length - 1)]! : m);
  const at = (i: number, k: number) => R.P.at(rows[i]![k]![0], ys[i]!, rows[i]![k]![1]);
  let acc = 0;
  for (let k = 0; k < n; k++) {
    const mid = rows[rows.length >> 1]!, base = g.count, el = Math.hypot(mid[k + 1]![0] - mid[k]![0], mid[k + 1]![1] - mid[k]![1]);
    ys.forEach((y, i) => {
      const pr = rows[i]!, ex = pr[k + 1]![0] - pr[k]![0], ey = pr[k + 1]![1] - pr[k]![1], l = Math.hypot(ex, ey) || 1;
      const nn = add(mul(R.P.left(y), -ey / l), UP, ex / l);
      g.vert(at(i, k), nn, y, o.upV ? pr[k]![1] : acc, pick(k), o.ao?.[k] ?? 1);
      g.vert(at(i, k + 1), nn, y, o.upV ? pr[k + 1]![1] : acc + el, pick(k), o.ao?.[k + 1] ?? 1);
    });
    for (let i = 0; i < ys.length - 1; i++) { const q = base + i * 2; g.idx.push(q, q + 2, q + 3, q, q + 3, q + 1); }
    acc += el;
  }
  if (o.caps) for (const i of [0, ys.length - 1]) {
    const pr = rows[i]!, nn = mul(R.P.fwd(ys[i]!), i ? 1 : -1), c = R.P.at(0, ys[i]!, Math.min(pr[0]![1], pr[n]![1]));
    for (let k = 0; k < n; k++) p.tri(c, at(i, k), at(i, k + 1), nn, pick(k), 0.8);
  }
}

export function drawRail(R: RailRun, a: number, b: number, o: Out) {
  const { P, L, top, ctx } = R, g0 = ctx.lift, first = a <= 0, last = b >= L - 1e-6;
  const nose = 1.6, tail = 1.2;
  const white = M.paint(0xb4b2ac), black = M.paint(0x2c2c2d), conc = M.concrete(0x8f8c86, 4), galv = M.steel(0xa8acb0, 0.45, 0.45), railM = M.rail(0xb0b4b8);
  const cue = M.paint(0x7458c4, 0.3), lens = M.led(C.ride, 1.0);
  // Height of the riding surface, running down to the road at both ends.
  const crest = (y: number) => {
    const t = top(clamp(y, 0, L)) + 0.05, k = Math.min(clamp((y + nose) / (nose + 0.6), 0, 1), clamp((L + tail - y) / (tail + 0.6), 0, 1));
    return lerp(g0 + 0.03, t, k * k * (3 - 2 * k) * 0.5 + k * 0.5);
  };
  const wide = (y: number) => lerp(0.55, 1, smooth(-nose, 1.5, Math.min(y, L - y - 0.4)));
  const A = first ? -nose : a, B = last ? L + tail : b;
  const kw = 0.36, kh = (y: number) => Math.min(g0 + 0.13, crest(y) - 0.01);

  for (const fine of [true, false]) {
    const p = new Brush(fine ? o.near : o.far, 3.1, fine);
    // Kerb in one-metre black and white lengths.
    const kerb = (y: number): Prof => { const w = kw * wide(y), h = kh(y); return mirror([[w, g0 - 0.04], [w - 0.01, h - 0.025], [w - 0.035, h]]); };
    const n = Math.max(1, Math.round(B - A)), u = (B - A) / n;
    if (fine) for (let i = 0; i < n; i++) {
      const y0 = A + i * u;
      loft(p, R, [y0, y0 + u], kerb, (Math.round(y0 + 100) % 2) ? white : black, { ao: [0.6, 0.95, 1, 1, 0.95, 0.6], caps: (first && i === 0) || (last && i === n - 1) });
    } else loft(p, R, steps(A, B, 6), kerb, M.paint(0x7c7b78), { caps: true });

    // Divider wall carrying a galvanised rail on short posts.
    const r = 0.055, cy = (y: number) => Math.max(kh(y) + r * 0.5, crest(y) - r);
    const crown = (y: number) => Math.max(kh(y) + 0.005, cy(y) - 0.13);
    const body = (y: number): Prof => {
      const w = wide(y), lo = kh(y) - 0.01, t = crown(y);
      return mirror([[0.24 * w, lo], [0.18 * w, lerp(lo, t, 0.35)], [0.16 * w, t - 0.02], [0.14 * w, t]]);
    };
    const ys = steps(A, B, fine ? 1.5 : 5);
    loft(p, R, ys, body, conc, { ao: [0.65, 0.9, 1, 1, 1, 1, 0.9, 0.65], caps: true, upV: true });
    const rs = steps(Math.max(A, -0.8), Math.min(B, L + 0.5), fine ? 2 : 5);
    p.pipe(rs.map((y) => P.at(0, y, cy(y))), r, railM, fine ? 10 : 5, A, 6, true);
    for (let y = Math.ceil(a / 2) * 2; y < b; y += 2) {
      const lo = crown(y), h = cy(y);
      if (h - lo > 0.07) p.box(P.frame(0, y, lo - 0.01), 0, (h - lo) / 2, 0, 0.07, h - lo, 0.09, galv);
    }
    // Small cue reflectors let into both flanks.
    for (let y = Math.ceil(a / 4) * 4 + 1; y < b - 0.5; y += 4) {
      if (y < 4 || y > L - 3) continue;
      if (y % 8 === 5) p.pipe([P.at(0, y - 0.1, cy(y)), P.at(0, y + 0.7, cy(y + 0.7))], r + 0.005, cue, fine ? 10 : 5);
      for (const sg of [-1, 1]) {
        const f = (yy: number, k: number): V3 => { const pr = body(yy), q0 = pr[1]!, q1 = pr[2]!; return P.at(sg * (Math.abs(lerp(q0[0], q1[0], k)) + 0.006), yy, lerp(q0[1], q1[1], k)); };
        p.quad(f(y, 0.15), f(y + 0.6, 0.15), f(y + 0.6, 0.85), f(y, 0.85), add(mul(P.left(y), sg), UP, 0.2), cue);
      }
    }

    // Entry: hazard flanks on the nose and one small lamp either side.
    if (first) {
      for (const sg of [-1, 1]) {
        const e = (y: number, k: number): V3 => P.at(sg * kw * wide(y) * k, y, kh(y) + 0.006);
        p.quad(e(-1.2, 0.55), e(1.6, 0.62), e(1.6, 0.9), e(-1.2, 0.9), UP, M.hazard(0xb8922e, 0.5));
        p.led(e(1.8, 0.78), e(2.8, 0.78), P.left(2), 0.06, UP, lens, 6);
      }
    }
  }
  const ys = steps(A, B, 4);
  for (const sg of [-1, 1]) shadeStrip(o.shade, ys.map((y) => P.at(sg * (kw - 0.1), y, g0)), ys.map((y) => P.at(sg * (kw + 0.5), y, g0)), 0.9);
}
