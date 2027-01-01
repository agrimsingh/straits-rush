// Ramps as fabricated decks: panelled or planked bays between raised stringers, a bolted threshold and a nosed lip.
import { rampHeight, rampProfile } from '../../../../sim/track';
import type { Ramp } from '../../contract';
import type { Ctx, PathInfo } from '../../ctx';
import { Frame, UP, hashStr, lerp, mul, rng, shade, type Mat } from '../../geo';
import type { Variant } from './flag';
import { Brush, C, M, Patch, rect, shadeStrip, slab, type Out } from './kit';
import { CUE } from './shader';

export function buildRamp(ctx: Ctx, pi: PathInfo, r: Ramp, v: Variant, o: Out) {
  const q = ctx.frameAt(pi, r.s - 0.5), wood = v === 'works';
  const full = r.width >= q.halfWidth * 2 - 0.5;
  const hw = full ? Math.min(q.halfWidth, ctx.frameAt(pi, r.s - r.length).halfWidth) - 0.05 : r.width / 2, d = full ? 0 : r.offset;
  const bl = full ? 0 : r.bevelL ?? 0, br = full ? 0 : r.bevelR ?? 0;
  const L = r.length - 0.02, H = r.height;
  const P = new Patch(ctx, pi, r.s - r.length, r.s - 0.02, d, 0.25);
  const cue = r.glide ? CUE.glide : r.boost ? CUE.boost : r.auto ? CUE.ride : CUE.none;
  const col = r.glide ? C.glide : r.boost ? C.boost : r.auto ? C.ride : C.amber;
  const shape = { ...r, width: hw * 2, bevelL: bl, bevelR: br };
  // Clear of the surfaces other stretches lay over the same ramps.
  const g0 = ctx.lift + 0.05;
  const hgt = (x: number, y: number) => rampHeight(shape, Math.max(0, Math.min(1, y / L)), x);
  const G = (x: number, y: number, h = 0) => P.at(x, y, h);
  const T = (x: number, y: number, h = 0) => P.at(x, y, g0 + hgt(x, y) + h);
  const seed = hashStr(`${ctx.track.id}:${r.id}`);
  const lanes = Math.max(1, Math.floor((hw * 2) / 6.0 + 0.5)), lw = (hw * 2) / lanes;
  const deck = shade(M.deck(wood ? 0x86705a : 0x4a4d52, wood), r.glide ? 0.55 : 1);
  const iron = M.coat(0x3a3d42), galv = M.steel(0x9da1a5, 0.5, 0.48);
  const frame = wood ? M.beam(0x5a4434) : galv;
  const kerb = cue ? M.hazard(col, 0.8) : wood ? M.beam(0x5e4a3a) : M.hazard(C.amber, 0.8);
  const lens = M.led(cue ? col : 0xe8a040, cue ? 0.9 : 0.7);
  const fwd = P.fwd(L), left = P.left(L / 2);

  for (const fine of [true, false]) {
    const p = new Brush(fine ? o.near : o.far, (seed % 97) / 10, fine), R = rng(seed), n = fine ? 18 : 6;
    p.set(hw, L, cue);
    p.grid(fine ? Math.ceil(hw / 2) : 2, n, (a, b) => T(lerp(-hw, hw, a), b * L), deck, UP, (a, b) => [lerp(-hw, hw, a), b * L]);
    p.use();
    const along = (x: number, w: number, h: number, m: Mat, side: Mat = shade(m, 0.7), y0 = 0, y1 = L) =>
      slab(p, T, rect(x - w / 2, y0, x + w / 2, y1), -0.01, h, m, side, 0, (a, b) => [b, a], n);

    // Kerbs and stringers.
    for (const sg of [-1, 1]) {
      const b = sg > 0 ? bl : br, h = b > 0 ? 0.05 : 0.16;
      along(sg * (hw - 0.22), 0.44, h, kerb);
      if (wood && !cue) along(sg * (hw - 0.22), 0.16, h + 0.006, M.paint(C.amber, 0.08));
      if (fine) for (let y = 0.8; y < L; y += 1.6) p.stud(T(sg * (hw - 0.22), y, h + 0.005), P.frame(0, y), iron, lens, y);
    }
    for (let i = 1; i < lanes; i++) {
      const x = -hw + i * lw;
      along(x, wood ? 0.2 : 0.36, wood ? 0.03 : 0.05, wood ? iron : M.tread(0x8a8e92), iron);
      if (fine) for (let y = 0.5; y < L; y += 1) p.bolt(T(x, y, wood ? 0.03 : 0.05), UP, 0.03);
    }
    if (fine && !wood) {
      // Cross straps over the joints.
      const rows = Math.max(2, Math.floor(L / 2.2 + 0.5));
      for (let j = 1; j < rows; j++) {
        const y = (j / rows) * L;
        for (let i = 0; i < lanes; i++) slab(p, T, rect(-hw + i * lw + (i ? 0.18 : 0.44), y - 0.06, -hw + (i + 1) * lw - (i < lanes - 1 ? 0.18 : 0.44), y + 0.06), -0.005, 0.02, M.steel(0x6c7074, 0.4, 0.55));
      }
    }
    // Threshold plates.
    const tn = fine ? Math.max(1, Math.round((hw * 2) / 1.6)) : 1, tw = (hw * 2) / tn;
    for (let i = 0; i < tn; i++) {
      const x0 = -hw + i * tw + 0.015, x1 = x0 + tw - 0.03, m = shade(wood ? M.rubber(0x343537, 2) : M.tread(0x7a7d80), 0.9 + R() * 0.2);
      p.quad(G(x0, -0.9, ctx.lift + 0.025), G(x1, -0.9, ctx.lift + 0.025), T(x1, 0.35, 0.015), T(x0, 0.35, 0.015), UP, m, [0, 0, 0, tw, 1.25, tw, 1.25, 0]);
      if (fine) for (const x of [x0 + 0.2, x1 - 0.2]) p.bolt(T(x, 0.2, 0.012), UP, 0.03);
    }
    // Nosing and lamps at the lip.
    p.rod(T(-hw, L, -0.03), T(hw, L, -0.03), 0.07, wood ? iron : galv, 8);
    if (cue && !r.glide) for (let i = 0; i < lanes; i++) p.led(T(-hw + i * lw + 0.4, L - 0.14, 0.012), T(-hw + (i + 1) * lw - 0.4, L - 0.14, 0.012), fwd, 0.1, UP, lens, -1);

    // Flanks.
    for (const sg of [-1, 1]) {
      const b = sg > 0 ? bl : br, outw = mul(left, sg);
      if (b > 0) {
        const K = (y: number, f: number, h = 0) => { const x = sg * (hw + b * f); return G(x, y, lerp(g0, ctx.lift + 0.01, f) + hgt(x, y) + h); };
        const segs = fine ? Math.max(3, Math.round(L / 1.5)) : 1;
        for (let i = 0; i < segs; i++) {
          const y0 = (i / segs) * L, y1 = ((i + 1) / segs) * L, m = shade(wood ? M.wood(0x6e5a48, 0.18) : M.sheet(0x4a4d52), 0.9 + R() * 0.2);
          if (!wood && fine) p.use(b, y1 - y0, R() * 9);
          p.grid(5, fine ? 2 : n, (a, c) => K(lerp(y0, y1, c), a, 0.01), m, UP, (a, c) => [a * b, c * (y1 - y0)], (a) => 1 - 0.2 * a);
          p.use();
          if (fine && i) for (let k = 0; k < 5; k++) p.quad(K(y0 - 0.06, k / 5, 0.02), K(y0 - 0.06, (k + 1) / 5, 0.02), K(y0 + 0.06, (k + 1) / 5, 0.02), K(y0 + 0.06, k / 5, 0.02), UP, iron);
        }
        for (let k = 0; k < 5; k++) { const X = (f: number) => sg * (hw + b * f); p.quad(G(X(k / 5), L, -0.3), G(X((k + 1) / 5), L, -0.3), K(L, (k + 1) / 5), K(L, k / 5), fwd, wood ? M.wood(0x5a4434) : iron, [k * 0.5, 0, k * 0.5 + 0.5, 0, k * 0.5 + 0.5, H, k * 0.5, H], 0.6, 0.9); }
        if (fine) shadeStrip(o.shade, [G(sg * (hw + b), L * 0.2, ctx.lift), G(sg * (hw + b), L, ctx.lift)], [G(sg * (hw + b + 0.4), L * 0.2, ctx.lift), G(sg * (hw + b + 1.1), L, ctx.lift)], 1);
      } else {
        const X = sg * hw, m = Math.max(3, Math.round(L / 1.5));
        for (let i = 0; i < m; i++) {
          const y0 = (i / m) * L, y1 = ((i + 1) / m) * L, h0 = g0 + rampProfile(H, y0 / L), h1 = g0 + rampProfile(H, y1 / L), Xi = X - sg * 0.25;
          p.quad(G(Xi, y0, -0.1), G(Xi, y1, -0.1), G(Xi, y1, h1), G(Xi, y0, h0), outw, M.hole);
          p.bar(G(X, y0, h0 - 0.1), G(X, y1, h1 - 0.1), 0.12, 0.22, frame, left);
          if (fine && h1 > 0.35) {
            p.bar(G(X - sg * 0.08, y1, -0.1), G(X - sg * 0.08, y1, h1 - 0.15), 0.14, 0.14, frame, left);
            p.bar(G(X - sg * 0.1, y0, 0.1), G(X - sg * 0.1, y1, h1 - 0.2), 0.07, 0.09, wood ? frame : iron, left);
          }
        }
        if (fine && !full) shadeStrip(o.shade, [G(X, 0, ctx.lift), G(X, L, ctx.lift)], [G(X + sg * 0.6, 0, ctx.lift), G(X + sg * 1.4, L, ctx.lift)], 1.2);
      }
    }
    // Face under the lip.
    const nb = Math.max(2, Math.round((hw * 2) / 1.6)), bw = (hw * 2) / nb, top = g0 + H, yb = L + 0.06;
    p.quad(G(-hw, yb, -0.3), G(hw, yb, -0.3), G(hw, yb, top), G(-hw, yb, top), fwd, M.hole);
    p.bar(G(-hw, yb + 0.05, top - 0.14), G(hw, yb + 0.05, top - 0.14), 0.16, 0.2, frame, fwd);
    for (let i = 0; i < nb; i++) {
      const x0 = -hw + i * bw;
      p.quad(G(x0 + 0.06, yb + 0.03, -0.1), G(x0 + bw - 0.06, yb + 0.03, -0.1), G(x0 + bw - 0.06, yb + 0.03, top - 0.22), G(x0 + 0.06, yb + 0.03, top - 0.22), fwd, wood ? M.wood(0x6e5a48) : i % 2 ? iron : M.hazard(C.amber, 0.5), [0, 0, bw, 0, bw, top, 0, top], 0.6, 0.9);
      if (fine) p.bar(G(x0, yb + 0.08, -0.1), G(x0, yb + 0.08, top - 0.2), 0.12, 0.12, frame, fwd);
    }
    if (fine && ctx.sample(pi, r.s + 3).solid) shadeStrip(o.shade, [G(-hw - br, L, ctx.lift + 0.03), G(hw + bl, L, ctx.lift + 0.03)], [G(-hw - br, L + 1.8, ctx.lift + 0.03), G(hw + bl, L + 1.8, ctx.lift + 0.03)], 1.3);

    // Marker posts beside the lip of a full-width ramp.
    if (full) for (const sg of [-1, 1]) {
      const base = G(sg * (hw + 0.45), L - 0.3), foot = ctx.onTrack(base[0], base[1], base[2], -1) ? base[1] : Math.min(base[1], ctx.base(base[0], base[2], base[1], q.kind));
      post(p, Frame.at(base, q.heading), foot - base[1], H + 2.4, wood, col, lens, sg < 0);
    }
  }
}

function post(p: Brush, f: Frame, y0: number, h: number, wood: boolean, col: number, lens: Mat, flip: boolean) {
  const iron = M.coat(C.iron), m = wood ? M.beam(0x5a4434) : M.steel(0x9da1a5);
  if (wood) p.box(f, 0, (h + y0) / 2, 0, 0.2, h - y0, 0.2, m, 0.02);
  else p.rod(f.p(0, y0 - 0.3, 0), f.p(0, h, 0), 0.08, m, 10, true, 0.065);
  p.box(f, 0, 1.15, 0, 0.3, 0.08, 0.3, iron);
  for (let y = 1.5; y < h - 1.2; y += 0.5) p.rod(f.p(0, y, 0), f.p(0, y + 0.25, 0), wood ? 0.15 : 0.085, M.paint(col, 0.1), 8);
  p.box(f, 0, h - 0.75, 0.14, 0.9, 0.6, 0.08, iron, 0.02, true);
  p.panel(f, 0, h - 0.75, 0.185, 0.84, 0.54, M.board(col, 0.5), flip);
  p.turn(f, [[0.14, h - 0.05, 0.14, h + 0.03, iron], [0.1, h + 0.03, 0.1, h + 0.3, lens], [0.13, h + 0.3, 0.01, h + 0.38, iron]], 10);
}
