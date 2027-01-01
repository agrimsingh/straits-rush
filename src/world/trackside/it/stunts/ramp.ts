// Ramps built as fabricated objects: a deck with thickness, kerbs, framing, fixings and floats or footings.
import { rampHeight, rampProfile } from '../../../../sim/track';
import type { Ramp } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { Frame, UP, add, hashStr, lerp, mul, norm, rng, shade, sub, type Geo, type Mat, type V3 } from '../../geo';
import { SIGNALS } from '../../themes';
import { contact, trail } from '../../water/parts';
import type { Variant } from './flag';
import { LAND, M, Pen, shadeStrip } from './kit';
import { PAL, buoy, pylon, tower } from './props';
import { CUE } from './shader';

export interface Out { near: Geo; far: Geo; decal: Geo; shade: Geo }

/** `low` swaps the beacons beside a water ramp for low buoys. */
export function buildRamp(ctx: Ctx, pi: PathInfo, r: Ramp, v: Variant, o: Out, low?: (p: Pen, c: V3, col: number, s: number) => number) {
  const q = ctx.frameAt(pi, r.s - 0.5), water = q.kind === 'water', timber = v === 'timber';
  const full = r.width >= q.halfWidth * 2 - 0.5;
  const hw = full ? Math.min(q.halfWidth, ctx.frameAt(pi, r.s - r.length).halfWidth) : r.width / 2, d = full ? 0 : r.offset;
  const bl = full ? 0 : r.bevelL ?? 0, br = full ? 0 : r.bevelR ?? 0;
  const L = r.length, H = r.height, s0 = r.s - L, s1 = r.s - 0.02;
  const cue = r.boost ? CUE.boost : r.auto ? CUE.ride : CUE.none;
  const cueCol = r.boost ? SIGNALS.boost : r.auto ? SIGNALS.traverse : timber ? PAL.timber.amber : PAL.marine.amber;

  const deck = M.deck(timber, timber ? PAL.timber.pale : PAL.marine.deck, cue);
  const frame = timber ? M.beam(PAL.timber.dark) : M.steel(0xa8acb0, 0.5, 0.45);
  const iron = M.coat(0x3a3d42), plate = M.tread(0x8e9296);
  const skirt = timber ? (water ? M.wood(0x7a5c42) : M.wood(0x8a6a4c)) : water ? M.sheet(0x9a9c98) : M.sheet(0x3a3d42);
  const kerb = cue ? M.hazard(r.boost ? 0x4fb8a6 : 0x9a88c8, 0.8) : timber ? M.beam(0x6a4c34) : M.hazard(PAL.marine.amber, 0.7);
  const fl = timber ? M.poly(0x33373b) : M.poly(PAL.marine.accent), fl2 = timber ? M.poly(0x3c4044) : M.poly(0xcfd0cc);

  const lift = water ? 0.04 : ctx.lift + 0.03;
  // Cross-sections, cached since every part samples them.
  const NR = 48, rows = Array.from({ length: NR + 1 }, (_, i) => ctx.frameAt(pi, lerp(s0, s1, i / NR)));
  const G = (u: number, x: number, h = 0): V3 => {
    if (u < 0 || u > 1) return ctx.pt(pi, lerp(s0, s1, u), d + x, h);
    const f = u * NR, i = Math.min(NR - 1, Math.floor(f)), t = f - i, a = Ctx.pt(rows[i]!, d + x, h), b = Ctx.pt(rows[i + 1]!, d + x, h);
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  };
  const shape = { ...r, width: hw * 2, bevelL: bl, bevelR: br };
  const hgt = (u: number, x: number) => rampHeight(shape, Math.max(0, Math.min(1, u)), x);
  const T = (u: number, x: number, h = 0) => G(u, x, lift + hgt(u, x) + h);
  const fwd = norm(sub(G(1, 0), G(0, 0))), left = norm(sub(G(0.5, 1), G(0.5, 0)));
  const wy = water ? G(0.5, 0)[1] : LAND, seed = hashStr(String(r.id));
  const lanes = Math.max(1, Math.floor((hw * 2) / 4.6 + 0.5)), lw = (hw * 2) / lanes;

  for (const fine of [true, false]) {
    const p = new Pen(fine ? o.near : o.far, wy, (seed % 97) / 10, fine), R = rng(seed);
    const n = fine ? 10 : 5;
    /** Strip of the deck surface. */
    const patch = (u0: number, u1: number, x0: number, x1: number, h: number, m: Mat, nu = n, nx = 1, turn = false) =>
      p.grid(nx, nu, (a, b) => T(lerp(u0, u1, b), lerp(x0, x1, a), h), m, UP, (a, b) => { const x = lerp(x0, x1, a), y = lerp(u0, u1, b) * L; return turn ? [y, x] : [x, y]; });
    /** Raised member lying along the deck. */
    const along = (x: number, w: number, h: number, m: Mat, u0 = 0, u1 = 1) => {
      const k = fine ? 8 : 4;
      for (let i = 0; i < k; i++) {
        const a = lerp(u0, u1, i / k), b = lerp(u0, u1, (i + 1) / k), A = x - w / 2, B = x + w / 2, ya = a * L, yb = b * L;
        p.quad(T(a, A, h), T(a, B, h), T(b, B, h), T(b, A, h), UP, m, [ya, 0, ya, w, yb, w, yb, 0]);
        if (fine) for (const [e, sg] of [[A, -1], [B, 1]] as const) p.quad(T(a, e, -0.02), T(b, e, -0.02), T(b, e, h), T(a, e, h), mul(left, sg), shade(m, 0.75), [ya, 0, yb, 0, yb, h, ya, h], 0.6, 0.9);
      }
    };
    /** Raised member lying across the deck. */
    const across = (u: number, x0: number, x1: number, w: number, h: number, m: Mat) => {
      const a = u - w / 2 / L, b = u + w / 2 / L;
      p.quad(T(a, x0, h), T(a, x1, h), T(b, x1, h), T(b, x0, h), UP, m, [x0, 0, x1, 0, x1, w, x0, w]);
      p.quad(T(a, x0, -0.01), T(a, x1, -0.01), T(a, x1, h), T(a, x0, h), mul(fwd, -1), shade(m, 0.7), undefined, 0.6, 0.9);
    };

    p.use(hw, L);
    patch(0, 1, -hw, hw, 0, deck, n, fine ? Math.ceil(hw) : 1);
    p.use();

    // Kerbs down both edges.
    for (const sg of [-1, 1]) {
      const b = sg > 0 ? bl : br;
      along(sg * (hw - 0.16), 0.32, b > 0 ? 0.05 : 0.1, kerb);
      if (timber && !cue) along(sg * (hw - 0.16), 0.12, (b > 0 ? 0.05 : 0.1) + 0.005, M.mark(PAL.timber.amber, 0.1));
      if (fine) for (let y = 0.6; y < L; y += 1.2) p.bolt(T(y / L, sg * (hw - 0.16), b > 0 ? 0.035 : 0.09), UP, 0.03);
    }
    if (fine) {
      if (timber) {
        // Steel straps between the bays and grip cleats beside each lane.
        for (let i = 1; i < lanes; i++) along(-hw + i * lw + 0.3, 0.12, 0.015, iron);
        for (let i = 0; i < lanes; i++) for (let y = L * 0.4; y < L - 1.1; y += 0.9) for (const sg of [-1, 1]) {
          const c = -hw + (i + 0.5) * lw + sg * (lw / 2 - 0.42);
          if (Math.abs(c) < hw - 0.7) across(y / L, c - 0.16, c + 0.16, 0.08, 0.025, M.beam(PAL.timber.dark));
        }
      } else {
        for (let i = 1; i < lanes; i++) along(-hw + i * lw + 0.35, 0.16, 0.012, plate);
      }
    }
    // Threshold and lip.
    const toe = water ? 0.7 : 0.45;
    p.quad(G(-toe / L, -hw, water ? -0.12 : ctx.lift + 0.005), G(-toe / L, hw, water ? -0.12 : ctx.lift + 0.005), T(0.25 / L, hw, 0.012), T(0.25 / L, -hw, 0.012), UP, water ? M.rubber(0x3a3a3a) : M.tread(0x6a6c6e), [0, 0, hw * 2, 0, hw * 2, 0.95, 0, 0.95]);
    if (fine && !water) for (let x = -hw + 0.4; x < hw; x += 1) p.bolt(T(0.1 / L, x, 0.015), UP, 0.025);
    p.rod(T(1, -hw, -0.02), T(1, hw, -0.02), 0.07, timber ? iron : frame, 8);
    if (cue) across(1 - 0.1 / L, -hw, hw, 0.1, 0.03, M.lamp(cueCol, 0.7));

    // Flanks.
    for (const sg of [-1, 1]) {
      const b = sg > 0 ? bl : br, out = mul(left, sg);
      if (b > 0) {
        const X = (f: number) => sg * (hw + b * f);
        const K = (u: number, f: number, h = 0) => G(u, X(f), lift * (1 - f) + hgt(u, X(f)) + h - (water ? 0.06 * f * f * f : 0));
        const segs = fine ? Math.max(3, Math.round(L / 1.5)) : 1;
        if (!fine) p.grid(5, n, (a, c) => K(c, a), skirt, UP, (a, c) => [c * L, a * b]);
        if (fine) for (let i = 0; i < segs; i++) {
          const u0 = i / segs, u1 = (i + 1) / segs, l = (u1 - u0) * L;
          const m = shade(skirt, 0.9 + R() * 0.18);
          if (timber) p.grid(5, 2, (a, c) => K(lerp(u0, u1, c), a, 0.01), m, UP, (a, c) => [a * b, lerp(u0, u1, c) * L], (a) => 1 - 0.2 * a);
          else {
            p.use(b, l, R() * 9);
            p.grid(5, 2, (a, c) => K(lerp(u0, u1, c), a, 0.01), m, UP, (a, c) => [a * b, c * l], (a) => 1 - 0.2 * a);
            p.use();
          }
          // Cover strip over each joint.
          if (i > 0) for (let k = 0; k < 5; k++) {
            const f0 = k / 5, f1 = (k + 1) / 5, e = 0.06 / L, u = i / segs;
            p.quad(K(u - e, f0, 0.02), K(u - e, f1, 0.02), K(u + e, f1, 0.02), K(u + e, f0, 0.02), UP, timber ? iron : M.steel(0x6e7276, 0.3, 0.6));
          }
        }
        for (let k = 0; k < 5; k++) p.quad(G(1, X(k / 5), -0.3), G(1, X((k + 1) / 5), -0.3), K(1, (k + 1) / 5), K(1, k / 5), fwd, timber ? M.wood(PAL.timber.dark) : M.coat(PAL.marine.dark), [k * 0.5, 0, k * 0.5 + 0.5, 0, k * 0.5 + 0.5, H, k * 0.5, H], 0.6, 0.9);
        if (water) {
          if (fine) trail(o.decal, [G(0.1, X(0.9)), G(1, X(0.9))], 0.2, 0.8, 0.8);
        } else if (fine) shadeStrip(o.shade, [G(0.2, X(0.98), ctx.lift), G(1, X(0.98), ctx.lift)], [G(0.2, X(1) + sg * 0.4, ctx.lift), G(1, X(1) + sg * 1.2, ctx.lift)], 1.1);
      } else {
        const X = sg * hw, m = Math.max(3, Math.round(L / 1.5)), foot = water ? -0.3 : -0.1;
        for (let i = 0; i < m; i++) {
          const u0 = i / m, u1 = (i + 1) / m, h0 = lift + rampProfile(H, u0), h1 = lift + rampProfile(H, u1), Xi = X - sg * 0.3;
          p.quad(G(u0, Xi, foot), G(u1, Xi, foot), G(u1, Xi, h1), G(u0, Xi, h0), out, M.hole);
          p.bar(G(u0, X, h0 - 0.08), G(u1, X, h1 - 0.08), 0.12, 0.22, frame, left);
          if (fine && h1 > 0.35) {
            p.bar(G(u1, X - sg * 0.08, foot), G(u1, X - sg * 0.08, h1 - 0.15), 0.14, 0.14, frame, left);
            p.bar(G(u0, X - sg * 0.1, water ? 0.3 : 0.1), G(u1, X - sg * 0.1, h1 - 0.2), 0.07, 0.09, timber ? frame : iron, left);
          }
          if (water) p.bar(G(u0 + 0.05 / L, X - sg * 0.2, 0.05), G(u1 - 0.05 / L, X - sg * 0.2, 0.05), 0.6, 0.5, i % 2 ? fl : fl2, left, true);
        }
        if (!water) p.bar(G(0.2, X - sg * 0.08, 0.1), G(1, X - sg * 0.08, 0.1), 0.16, 0.14, frame, left);
        if (fine) { if (water) trail(o.decal, [G(0, X), G(1, X)], 0.2, 1.0, 1.0); else shadeStrip(o.shade, [G(0, X, ctx.lift), G(1, X, ctx.lift)], [G(0, X + sg * 0.6, ctx.lift), G(1, X + sg * 1.5, ctx.lift)], 1.3); }
      }
    }
    // Back wall under the lip.
    const nb = Math.max(2, Math.round((hw * 2) / 1.6)), bw = (hw * 2) / nb, top = lift + H;
    p.quad(G(1 - 0.25 / L, -hw, -0.3), G(1 - 0.25 / L, hw, -0.3), G(1 - 0.25 / L, hw, top), G(1 - 0.25 / L, -hw, top), fwd, M.hole);
    p.bar(G(1, -hw, top - 0.14), G(1, hw, top - 0.14), 0.16, 0.2, frame, fwd);
    for (let i = 0; i < nb; i++) {
      const x0 = -hw + i * bw;
      if (water) p.bar(G(1 - 0.3 / L, x0 + 0.06, 0.08), G(1 - 0.3 / L, x0 + bw - 0.06, 0.08), 0.7, 0.56, i % 2 ? fl : fl2, fwd, true);
      else p.quad(G(1 - 0.1 / L, x0 + 0.06, 0), G(1 - 0.1 / L, x0 + bw - 0.06, 0), G(1 - 0.1 / L, x0 + bw - 0.06, top - 0.22), G(1 - 0.1 / L, x0 + 0.06, top - 0.22), fwd, timber ? M.wood(PAL.timber.wood) : M.coat(PAL.marine.dark), [0, 0, bw, 0, bw, top, 0, top], 0.6, 0.9);
      if (fine) p.bar(G(1 - 0.05 / L, x0, 0), G(1 - 0.05 / L, x0, top - 0.2), 0.12, 0.12, frame, fwd);
    }
    if (fine) { if (water) trail(o.decal, [G(1, -hw - br), G(1, hw + bl)], 0.2, 1.0, 1.0); else shadeStrip(o.shade, [G(1, -hw - br, ctx.lift), G(1, hw + bl, ctx.lift)], [G(1 + 1.8 / L, -hw - br, ctx.lift), G(1 + 1.8 / L, hw + bl, ctx.lift)], 1.4); }

    // Markers at the lip.
    for (const sg of [-1, 1]) {
      const b = sg > 0 ? bl : br;
      if (full) {
        const base = G(1 - 0.8 / L, sg * (hw + 1.3)), f = Frame.at(base, q.heading);
        if (water && low) { low(p, base, 0xc8922a, 1.4); if (fine) contact(o.decal, f, 0.75, 0.75, 1.0, 1.0); continue; }
        if (water) {
          p.box(f, 0, 0.1, 0, 2.2, 0.6, 2.2, fl, 0.08);
          p.box(f, 0, 0.45, 0, 2.3, 0.1, 2.3, timber ? M.wood(PAL.timber.wood) : M.grate());
          if (fine) contact(o.decal, f, 1.1, 1.1, 1.2, 1.1, 0.2);
        } else p.box(f, 0, 0.15, 0, 1.6, 0.6, 1.6, M.concrete(), 0.04);
        tower(p, f.child(0, 0.5, 0), H + 3.4, cue ? cueCol : timber ? PAL.timber.amber : PAL.marine.accent, v, sg < 0);
        continue;
      }
      if (!water) continue;
      const x = sg * (hw + b + 0.75);
      if (Math.abs(d + x) > q.halfWidth - 0.6) continue;
      const base = G(1 - 0.5 / L, x);
      if (low) low(p, base, 0xc8922a, 1.1);
      else if (timber) buoy(p, base, PAL.timber.amber, 0.85, v, sg > 0); else pylon(p, base, PAL.marine.red, 2.4, 0.55);
      p.bar(add(base, UP, 0.12), G(1 - 0.5 / L, sg * (hw + b * 0.8), 0.12), 0.08, 0.08, iron);
      if (fine) contact(o.decal, Frame.at(base, 0), 0.55, 0.55, 1.0, 1.1);
    }
  }
}
