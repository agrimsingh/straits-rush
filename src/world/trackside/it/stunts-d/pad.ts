// Boost pads as laid-down hardware: a raised body between bolted kerb modules, with housed light bars in its bed.
import type { Pad } from '../../contract';
import type { Ctx, PathInfo } from '../../ctx';
import { UP, hashStr, lerp, lin, mul, norm, rng, shade, sub, type Mat, type V3 } from '../../geo';
import { pool } from '../../props';
import type { Variant } from './flag';
import { Brush, C, M, Patch, rect, shadeStrip, slab, type Out } from './kit';
import { CUE } from './shader';

type Q = [number, number];
const up = (d: V3): V3 => norm([d[0] * 0.3, 1, d[2] * 0.3]);

export function buildPad(ctx: Ctx, pi: PathInfo, pad: Pad, v: Variant, o: Out) {
  const q = ctx.sample(pi, pad.s), steel = v === 'steel', night = ctx.theme.id === 'night-circuit';
  const hw = Math.min(pad.width / 2, q.halfWidth), L = pad.length;
  const glide = pad.kind === 'glidePad', col = glide ? C.glide : C.boost, cue = glide ? CUE.glide : CUE.boost;
  const P = new Patch(ctx, pi, pad.s - L / 2, pad.s + L / 2, pad.offset, 1);
  const seed = hashStr(`${ctx.track.id}:${pad.id}`);
  const g0 = ctx.lift;
  const S = (x: number, y: number, h: number) => P.at(x, y, g0 + h);
  const left = (y: number) => P.left(y), fwd = (y: number) => P.fwd(y);
  const ap = (sg: number) => Math.max(0.15, Math.min(0.7, q.halfWidth - 0.1 - (sg * pad.offset + hw)));
  const toe = 1.3, tail = 0.8;
  const H = 0.1, K = 0.15, foot = -0.02;

  const plate = steel ? M.tread(0x6a6e72) : M.rubber(0x3a3b3d, 2);
  const body = steel ? M.coat(0x3c4046, 0.55, 0.4) : M.rubber(0x2e2f31);
  const kerbM = steel ? M.coat(0x7a7e83, 0.5, 0.5) : M.rubber(0x444548, 1);
  const bedM = M.bed(steel ? 0x34373b : 0x2c2d2f, cue);
  const house = M.coat(0x24262a);
  const lens = M.led(col, steel ? 0.85 : night ? 0.7 : 0.85);
  const inlay = M.paint(glide ? 0xb88c30 : night ? 0x3a746c : 0x34a08c, night ? 0.03 : 0.3);
  const band = steel ? M.hazard(0xb8922e, 0.5) : M.rubber(glide ? 0x8a7038 : 0x3c6e66, 2);

  const lanes = Math.max(1, Math.floor(hw / 2.6 + 0.5)), lw = (hw * 2) / lanes;
  const inner = 0.18, cw = Math.min(lw / 2 - 0.5, 2.1), rise = cw * 0.6, th = steel ? 0.62 : 0.7;
  const span = L - 1.0 - rise - th, cnt = Math.max(1, Math.round(span / 2.1) + 1), pitch = cnt > 1 ? span / (cnt - 1) : 0;

  for (const fine of [true, false]) {
    const p = new Brush(fine ? o.near : o.far, (seed % 89) / 10, fine), R = rng(seed);
    const rows = fine ? Math.max(2, Math.ceil(L / 2)) : 2;
    const face = (c: Q[], h: number, m: Mat, uv: number[]) => p.quad(S(c[0]![0], c[0]![1], h), S(c[1]![0], c[1]![1], h), S(c[2]![0], c[2]![1], h), S(c[3]![0], c[3]![1], h), UP, m, uv);
    p.set(hw, L, steel ? 0 : 1);
    p.grid(1, rows, (a, b) => S(lerp(-hw, hw, a), b * L, H), bedM, UP, (a, b) => [lerp(-hw, hw, a), b * L]);
    p.use();

    /** A module sloping from an inner edge at height h down to the road. Returns points on its top. */
    const wedge = (i0: Q, i1: Q, o0: Q, o1: Q, h: number, lip: number, top: Mat, slope: Mat) => {
      const len = Math.hypot(i1[0] - i0[0], i1[1] - i0[1]), w = Math.hypot(o0[0] - i0[0], o0[1] - i0[1]), t = Math.min(0.7, lip / w);
      const at = (a: Q, b: Q, f: number, y: number) => S(lerp(a[0], b[0], f), lerp(a[1], b[1], f), y);
      const A = at(i0, o0, 0, h), B = at(i1, o1, 0, h), A1 = at(i0, o0, t, h), B1 = at(i1, o1, t, h), A2 = at(i0, o0, 1, foot), B2 = at(i1, o1, 1, foot);
      const outw = sub(A2, A);
      p.quad(A, B, B1, A1, UP, top, [0, 0, len, 0, len, lip, 0, lip]);
      p.quad(A1, B1, B2, A2, up(outw), slope, [0, 0, 0, len, w, len, w, 0], 1, 0.7);
      if (fine) {
        p.quad(at(i0, o0, 0, H - 0.01), at(i1, o1, 0, H - 0.01), B, A, mul(outw, -1), body, undefined, 0.5, 0.9);
        for (const [a, b, c, d, s] of [[A, A1, A2, at(i0, o0, 0, foot), -1], [B, B1, B2, at(i1, o1, 0, foot), 1]] as [V3, V3, V3, V3, number][]) p.quad(d, c, b, a, mul(sub(B, A), s), body, undefined, 0.5, 0.8);
      }
      return (f: number, k: number, dy = 0) => at([lerp(i0[0], i1[0], f), lerp(i0[1], i1[1], f)], [lerp(o0[0], o1[0], f), lerp(o0[1], o1[1], f)], k, (k <= t ? h : lerp(h, foot, (k - t) / (1 - t))) + dy);
    };
    const run = (len: number, unit: number, f: (a: number, b: number, k: number) => void) => {
      const n = fine ? Math.max(1, Math.round(len / unit)) : 1, gap = fine ? 0.02 / len : 0;
      for (let i = 0; i < n; i++) f(i / n + gap, (i + 1) / n - gap, i);
    };
    const vary = (m: Mat) => shade(m, 0.9 + R() * 0.2);

    // Kerb modules down both sides, each carrying a lamp.
    const kw = 0.26;
    for (const sg of [-1, 1]) {
      const x0 = sg * (hw - inner), x1 = sg * (hw + ap(sg)), mid = kw / 2 / Math.abs(x1 - x0);
      run(L, steel ? 1.6 : 1.1, (a, b, k) => {
        const at = wedge([x0, a * L], [x0, b * L], [x1, a * L], [x1, b * L], K, kw, vary(kerbM), steel && k % 2 ? band : vary(plate));
        const y = ((a + b) / 2) * L;
        if (fine) {
          p.led(at(0.2, mid, 0.008), at(0.8, mid, 0.008), left(y), 0.11, UP, lens, y);
          if (steel) for (const f of [0.12, 0.88]) p.bolt(at(f, 0.65), UP, 0.035, M.steel(0x6a6c70));
        } else for (let yy = 0.3; yy < L - 0.8; yy += 1.6) p.led(S(x0 + (sg * kw) / 2, yy, K + 0.01), S(x0 + (sg * kw) / 2, yy + 0.9, K + 0.01), left(yy), 0.12, UP, lens, yy);
      });
    }
    // Entry and exit plates.
    for (const [y, e] of [[0, -toe], [L, tail]] as const) {
      run(hw * 2, steel ? 1.5 : 1.0, (a, b, k) => {
        const xa = lerp(-hw, hw, a), xb = lerp(-hw, hw, b);
        const at = wedge([xa, y], [xb, y], [xa, y + e], [xb, y + e], H + 0.012, 0.2, steel ? vary(kerbM) : band, vary(plate));
        if (fine && steel) for (const f of [0.2, 0.8]) p.bolt(at(f, 0.65), UP, 0.035, M.steel(0x6a6c70));
        if (fine && !steel && k % 2 === 0 && e < 0) p.led(at(0.25, 0.1, 0.008), at(0.75, 0.1, 0.008), fwd(0), 0.08, UP, lens, 0);
      });
      for (const sg of [-1, 1]) {
        const c = S(sg * hw, y, K), a = S(sg * (hw + ap(sg)), y, foot), b = S(sg * hw, y + e, foot), d = S(sg * (hw + ap(sg) * 0.8), y + e * 0.8, foot);
        const c2 = S(sg * (hw - inner), y, K), c3 = S(sg * (hw - inner), y, H);
        p.tri(c, a, d, UP, body, 0.85); p.tri(c, d, b, UP, body, 0.85); p.tri(c2, c, b, UP, body, 0.85); p.tri(c2, b, c3, UP, body, 0.8);
      }
    }

    // Chevrons in raised housings.
    for (let l = 0; l < lanes; l++) {
      const cx = -hw + (l + 0.5) * lw;
      if (l > 0) slab(p, S, rect(cx - lw / 2 - 0.08, 0, cx - lw / 2 + 0.08, L), H, H + 0.03, kerbM, body, 0, undefined, rows);
      for (let i = 0; i < cnt; i++) {
        const y0 = 0.5 + rise + th / 2 + i * pitch, ph = y0 + (l % 2) * 0.8;
        const yc = (x: number) => y0 - (rise * Math.abs(x - cx)) / cw;
        for (const sg of [-1, 1]) {
          const arm = (w: number, t: number): Q[] => [[cx, y0 - t / 2], [cx + sg * w, yc(cx + w) - t / 2], [cx + sg * w, yc(cx + w) + t / 2], [cx, y0 + t / 2]];
          const bar = (w: number, t: number, h: number) => { const c = arm(w, t); p.set(0, 0, ph); face(c, h, lens, c.flatMap(([x, y]) => [Math.abs(x - cx) * 1.17, (y - yc(x)) / (t / 2)])); p.use(); };
          if (steel) {
            if (fine) slab(p, S, arm(cw + 0.1, th + 0.16), H, H + 0.035, house, kerbM, 0.03);
            bar(cw, th * 0.85, H + 0.04);
          } else {
            slab(p, S, arm(cw, th), H, H + 0.03, inlay, shade(inlay, 0.55), fine ? 0.04 : 0);
            bar(cw - 0.15, night ? 0.18 : 0.26, H + 0.035);
          }
        }
      }
    }
  }

  const e = 0.6, ys = [0, L / 2, L];
  for (const sg of [-1, 1]) shadeStrip(o.shade, ys.map((y) => S(sg * (hw + ap(sg) * 0.7), y, 0)), ys.map((y) => S(sg * (hw + ap(sg) + e), y, 0)), 1.0);
  for (const [y, d] of [[-toe, -e], [L + tail, e]] as const) shadeStrip(o.shade, [S(-hw, y, 0), S(hw, y, 0)], [S(-hw, y + d, 0), S(hw, y + d, 0)], 0.9);
  pool(o.fx, P.at(0, L / 2, g0 + 0.1), Math.max(hw, L / 2) * 1.3, lin(col), night ? 0.04 : 0.05, 4);
}
