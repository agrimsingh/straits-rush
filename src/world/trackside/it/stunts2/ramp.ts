// Ramps assembled from separate modules that follow the simulated surface.
import { rampHeight, rampProfile } from '../../../../sim/track';
import type { Ramp } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { Frame, UP, clamp, hashStr, lerp, lin, mul, norm, rng, shade, sub, type Geo, type Mat, type V3 } from '../../geo';
import { glow } from '../../props';
import { contact, mirror, trail } from '../../water/parts';
import { shadeStrip } from '../stunts/kit';
import type { Variant } from './flag';
import { Build, cuts, type At } from './kit';
import type { Paint } from './shader';

export interface Lamp { p: V3; r: number; k: number }
export interface Out { near: Geo; far: Geo; decal: Geo; shade: Geo; fx: Geo; lamps: Lamp[]; fill: number }

const LOOKS = {
  garden: { ply: 0x8a7056, flank: 0x64503e, accent: 0x74382e, stone: 0x5c5a56, conc: 0x77736c, wood: 0x8a6a4e },
  meadow: { ply: 0xa88a68, flank: 0x7c6650, accent: 0x8a6a34, stone: 0x6c6a66, conc: 0x7e7b75, wood: 0x8a6a4e },
};

export function buildRamp(ctx: Ctx, pi: PathInfo, r: Ramp, v: Variant, o: Out) {
  const q = ctx.frameAt(pi, r.s - 0.5), water = q.kind === 'water', event = v === 'event';
  const full = r.width >= q.halfWidth * 2 - 0.5;
  const hw = full ? Math.min(q.halfWidth, ctx.frameAt(pi, r.s - r.length).halfWidth) : r.width / 2, d = full ? 0 : r.offset;
  // Keep skirts inside the barriers.
  const room = (b: number, sg: number) => { const w = Math.min(b, Math.max(0, Ctx.edge(q, sg) - (sg * d + hw) - 0.1)); return w < 0.4 ? 0 : w; };
  const bl = full ? 0 : room(r.bevelL ?? 0, 1), br = full ? 0 : room(r.bevelR ?? 0, -1);
  const L = r.length, H = r.height, s0 = r.s - L, s1 = r.s - 0.02;
  const night = ctx.track.id === 'marina-night', dusk = ctx.track.id === 'supertree-loop';
  const look = dusk ? LOOKS.garden : LOOKS.meadow;
  const lift = water ? 0.14 : ctx.lift + 0.04;

  const NR = 40, rows = Array.from({ length: NR + 1 }, (_, i) => ctx.frameAt(pi, lerp(s0, s1, i / NR)));
  const G = (y: number, x: number, h = 0): V3 => {
    const u = y / L;
    if (u < 0 || u > 1) return ctx.pt(pi, lerp(s0, s1, u), d + x, h);
    const f = u * NR, i = Math.min(NR - 1, Math.floor(f)), t = f - i, a = Ctx.pt(rows[i]!, d + x, h), b = Ctx.pt(rows[i + 1]!, d + x, h);
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  };
  const shape = { ...r, width: hw * 2, bevelL: bl, bevelR: br };
  const hgt = (x: number, y: number) => rampHeight(shape, clamp(y / L, 0, 1), x);
  const T: At = (x, y, h) => G(y, x, lift + hgt(x, y) + h);
  const fwd = norm(sub(G(L, 0), G(0, 0))), left = norm(sub(G(L / 2, 1), G(L / 2, 0)));
  const seed = hashStr(String(r.id));
  const paint: Paint = r.auto ? 'cue' : water ? (event ? 'wake' : 'barge') : event ? 'event' : 'civic';
  const size: [number, number] = [hw, L];
  const lanes = Math.max(1, Math.floor((hw * 2) / (water ? 8.5 : 4.8) + 0.5)), lw = (hw * 2) / lanes;

  if (night) {
    // Floodlights on the side pontoons and a row of low fittings behind the lip.
    o.fill = event ? 0.06 : 0.1;
    for (const x of [-hw - 1.2, hw + 1.2]) o.lamps.push({ p: G(L * 0.55, x, 3.2), r: 18, k: event ? 0.42 : 0.8 });
    o.lamps.push({ p: G(L + 4, 0, 6), r: 22, k: event ? 0.14 : 0.4 });
  } else if (dusk) {
    o.lamps.push({ p: G(L * 0.45, 0, 6), r: 13, k: 0.2 });
  }

  for (const fine of [true, false]) {
    const b = new Build(fine ? o.near : o.far, water, fine), R = rng(seed);
    const dark = b.m({ k: 'void', c: 0x151617 });
    const alu = b.m({ k: 'metal', c: 0x8e9296, m: 0.4, r: 0.5 }), iron = b.m({ k: 'metal', c: 0x34373c, m: 0.2, r: 0.6 });
    const stud = b.m({ k: 'lamp', c: r.auto ? 0xb8b0cc : water ? 0xfff0d8 : 0xffc860, p: night ? 2.0 : 1.3 });
    const path = (x: number, h: number, y0 = 0, y1 = L, n = fine ? 10 : 4) => Array.from({ length: n + 1 }, (_, i) => T(x, lerp(y0, y1, i / n), h));
    /** Low member lying on the deck between x0 and x1. */
    const strap = (x0: number, x1: number, y0: number, y1: number, h: number, m: Mat, n = fine ? Math.max(1, Math.ceil((y1 - y0) / 1.2)) : 2) => {
      b.patch(T, x0, x1, y0, y1, h, m, UP, 1, n);
      if (!fine) return;
      for (let i = 0; i < n; i++) {
        const a = lerp(y0, y1, i / n), c = lerp(y0, y1, (i + 1) / n);
        b.quad(T(x0, a, -0.01), T(x0, c, -0.01), T(x0, c, h), T(x0, a, h), mul(left, -1), m, undefined, 0.6, 0.9);
        b.quad(T(x1, a, -0.01), T(x1, c, -0.01), T(x1, c, h), T(x1, a, h), left, m, undefined, 0.6, 0.9);
      }
      b.quad(T(x0, y0, -0.01), T(x1, y0, -0.01), T(x1, y0, h), T(x0, y0, h), mul(fwd, -1), m, undefined, 0.6, 0.9);
    };

    let deck: Mat, tw: number, tl: number, stagger = 0.5, gap = 0.03, ch = 0.018;
    if (water && event) { deck = b.m({ k: 'hdpe', c: 0x7c7c7a, paint, size }); tw = lw / 4; tl = 2.7; stagger = 0; gap = 0.05; ch = 0.04; }
    else if (water) { deck = b.m({ k: 'wood', c: 0x7c6a58, paint, size }); tw = lw / 6; tl = 4; }
    else if (event) { deck = b.m({ k: 'ply', c: look.ply, paint, size }); tw = 1.25; tl = 2.5; }
    else { deck = b.m({ k: 'concrete', c: look.conc, paint, size }); tw = 2.0; tl = 2.2; stagger = 0; gap = 0.035; ch = 0.03; }

    // Bed under the joints.
    if (fine) b.patch(T, -hw, hw, 0, L, -0.06, dark, UP, 1, 8);
    if (fine) cuts(-hw, hw, tw).forEach(([x0, x1], i) => {
      for (const [y0, y1] of cuts(0, L, tl, i % 2 ? stagger : 0)) {
        const k = event ? 0.012 : 0.006;
        b.slab(T, x0, x1, y0, y1, deck, UP, { gap, ch, depth: 0.06, ny: Math.max(1, Math.round((y1 - y0) / 1.1)), tilt: [(R() - 0.5) * k, (R() - 0.5) * k] });
      }
    });
    else b.patch(T, -hw, hw, 0, L, 0, deck, UP, water ? 6 : 1, 5);

    // Members between lanes.
    for (let i = 1; i < lanes; i++) {
      const x = -hw + i * lw;
      if (water) {
        b.rail(path(x, 0.09, 0.5), 0.4, 0.16, event ? b.m({ k: 'hdpe', c: 0x34425a }) : iron, { ch: 0.05 });
        for (let y = 1.4; y < L - 0.5; y += 1.8) b.box(Frame.at(T(x, y, 0.09), q.heading), 0, 0.01, 0, 0.12, 0.03, 0.4, stud);
      } else if (fine) {
        strap(x - 0.07, x + 0.07, 0.2, L, 0.015, iron);
        for (let y = 0.6; y < L; y += 1.2) b.bolt(T(x, y, 0.015), UP, 0.025, alu);
      }
    }
    if (fine && !water && event) {
      // Grip cleats beside each lane.
      const cleat = b.m({ k: 'ply', c: 0x5c4432 });
      for (let i = 0; i < lanes; i++) for (let y = L * 0.45; y < L - 1.2; y += 0.9) for (const sg of [-1, 1]) {
        const c = -hw + (i + 0.5) * lw + sg * (lw / 2 - 0.45);
        if (Math.abs(c) < hw - 0.9) strap(c - 0.15, c + 0.15, y, y + 0.08, 0.025, cleat, 1);
      }
    }

    // Threshold and nosing.
    const toe = water ? 0.8 : 0.35;
    const toeM = water ? b.m({ k: 'rubber', c: 0x2c2e30 }) : event ? b.m({ k: 'tread', c: 0x62666a, m: 0.3 }) : b.m({ k: 'stone', c: 0x5e5c58 });
    for (const [x0, x1] of cuts(-hw, hw, fine ? 1.5 : 99)) {
      const e = fine ? 0.01 : 0;
      b.mod(x0, 0, x1 - x0, toe + 0.2);
      b.quad(G(-toe, x0 + e, water ? -0.15 : ctx.lift + 0.005), G(-toe, x1 - e, water ? -0.15 : ctx.lift + 0.005), T(x1 - e, 0.2, 0.012), T(x0 + e, 0.2, 0.012), UP, shade(toeM, 0.92 + R() * 0.14), [x0, 0, x1, 0, x1, toe + 0.2, x0, toe + 0.2]);
    }
    b.mod();
    if (water && fine) trail(o.decal, [G(-0.5, -hw), G(-0.5, 0), G(-0.5, hw)], 0.3, 0.8, 0.7);
    const nose = water && event ? b.m({ k: 'hdpe', c: 0x34507a }) : event ? alu : water ? iron : b.m({ k: 'metal', c: 0x7a6c56, m: 0.4 });
    b.rod(T(-hw, L, -0.03), T(hw, L, -0.03), 0.07, nose, 8);
    if (water) for (let x = -hw + 0.8; x < hw - 0.4; x += 1.6) b.box(Frame.at(T(x, L - 0.12, 0.02), q.heading), 0, 0, 0, 0.7, 0.05, 0.08, b.m({ k: 'lamp', c: 0xffe6c0, p: 1.1 }));

    // Edge members and marker studs.
    for (const sg of [-1, 1]) {
      const bev = sg > 0 ? bl : br, x = sg * (hw - 0.14), h = bev > 0 ? 0.05 : 0.1;
      const edgeM = water ? nose : event ? b.m({ k: 'ply', c: 0x5c4432 }) : b.m({ k: 'stone', c: 0x4a4845 });
      b.rail(path(x, h), 0.28, 0.14, edgeM);
      if (fine || night) for (let y = 1; y < L - 0.3; y += fine ? 1.5 : 3) {
        const f = Frame.at(T(x, y, h), q.heading);
        b.box(f, 0, 0.015, 0, 0.14, 0.03, 0.2, iron);
        b.box(f, 0, 0.035, 0, 0.09, 0.02, 0.13, stud);
      }
    }

    // Flanks.
    for (const sg of [-1, 1]) {
      const bev = sg > 0 ? bl : br, out = mul(left, sg);
      if (bev > 0) {
        // Flank coordinates: across from the deck edge outward, along.
        const F: At = (a, y, h) => { const t = clamp(a / bev, 0, 1); return G(y, sg * (hw + a), lerp(lift, ctx.lift + 0.03, t) + hgt(sg * (hw + a), y) + h); };
        const nx = fine ? 6 : 3;
        const ao = (a: number) => 1 - 0.25 * (a / bev);
        if (fine) b.patch(F, 0, bev, 0, L, -0.05, dark, UP, nx, 8);
        if (event) {
          // Stained boards between steel cover strips, with one painted band.
          const skin = b.m({ k: 'wood', c: look.flank, p: 1 }), band = b.m({ k: 'ply', c: r.auto ? 0x5a5664 : look.accent, p: 1 });
          const cut = Math.min(0.4, bev * 0.25);
          cuts(0, L, fine ? 1.5 : 99).forEach(([y0, y1], i) => {
            if (fine) {
              b.slab(F, 0, cut, y0, y1, band, UP, { gap: 0.03, ch: 0.015, depth: 0.05, nx: 2, ny: 2 });
              b.slab(F, cut, bev, y0, y1, skin, UP, { gap: 0.03, ch: 0.015, depth: 0.05, nx: 5, ny: 2, ao });
              if (i > 0) b.patch(F, 0, bev * 0.98, y0 - 0.06, y0 + 0.06, 0.02, iron, UP, nx, 1);
            } else {
              b.patch(F, 0, cut, y0, y1, 0, band, UP, 1, 5);
              b.patch(F, cut, bev, y0, y1, 0, skin, UP, nx, 5, ao);
            }
          });
        } else {
          // Coursed stone laid along the flank.
          const stone = b.m({ k: 'stone', c: look.stone });
          if (fine) cuts(0, bev, 0.45).forEach(([a0, a1], i) => {
            for (const [y0, y1] of cuts(0, L, 1.0, i % 2 ? 0.5 : 0)) b.slab(F, a0, a1, y0, y1, stone, UP, { gap: 0.03, ch: 0.03, depth: 0.06, nx: 1, ny: 1, h: (R() - 0.5) * 0.02, ao });
          });
          else b.patch(F, 0, bev, 0, L, 0, stone, UP, nx, 5);
        }
        // End face under the lip.
        const back = event ? b.m({ k: 'ply', c: 0x3c3f44, p: 1 }) : b.m({ k: 'concrete', c: look.conc });
        for (let k = 0; k < 5; k++) {
          const a0 = (k / 5) * bev, a1 = ((k + 1) / 5) * bev;
          b.quad(G(L, sg * (hw + a0), -0.2), G(L, sg * (hw + a1), -0.2), F(a1, L, 0), F(a0, L, 0), fwd, back, [a0, 0, a1, 0, a1, H, a0, H], 0.6, 0.9);
        }
        if (fine) {
          // The outer edge turns down into the road.
          for (const [y0, y1] of cuts(0, L, 1.5)) b.quad(G(y0, sg * (hw + bev), -0.1), G(y1, sg * (hw + bev), -0.1), F(bev, y1, 0), F(bev, y0, 0), out, iron, undefined, 0.5, 0.7);
          shadeStrip(o.shade, [G(L * 0.3, sg * (hw + bev - 0.15), ctx.lift - 0.03), G(L, sg * (hw + bev - 0.15), ctx.lift - 0.03)], [G(L * 0.3, sg * (hw + bev + 0.15), ctx.lift - 0.03), G(L, sg * (hw + bev + 0.7), ctx.lift - 0.03)], 0.8);
        }
      } else {
        // Upright side.
        const X = sg * hw, foot = water ? -0.35 : -0.1;
        const W: At = (y, h, e) => G(y, X + sg * e, h);
        const top = (y: number) => lift + rampProfile(H, clamp(y / L, 0, 1));
        const skin = water ? (event ? b.m({ k: 'hdpe', c: 0x86867f }) : b.m({ k: 'metal', c: 0x3e4a56, r: 0.6 })) : b.m({ k: 'ply', c: 0x3c3f44, p: 1 });
        for (const [y0, y1] of cuts(0, L, fine ? 2 : 4)) {
          b.mod(y0, foot, y1 - y0, top(y1) - foot);
          const e = fine ? 0.015 : 0;
          b.quad(W(y0 + e, foot, 0), W(y1 - e, foot, 0), W(y1 - e, top(y1), 0), W(y0 + e, top(y0), 0), out, shade(skin, 0.92 + R() * 0.12), [y0, foot, y1, foot, y1, top(y1), y0, top(y0)], 0.6, 1);
          if (fine && water && !event) b.bar(W(y0, 0.05, 0.06), W(y1, 0.05, 0.06), 0.14, 0.22, b.m({ k: 'rubber', c: 0x222222 }), out);
        }
        b.mod();
        if (fine) { if (water) trail(o.decal, [G(0, X), G(L, X)], 0.2, 1.0, 1.0); else shadeStrip(o.shade, [G(0, X, ctx.lift), G(L, X, ctx.lift)], [G(0, X + sg * 0.6, ctx.lift), G(L, X + sg * 1.4, ctx.lift)], 1.3); }
      }
    }

    // Back wall under the lip.
    const top = lift + H;
    const B: At = (x, h, e) => G(L + e, x, h);
    if (event && !water) {
      // Open steel frame.
      b.quad(B(-hw, -0.2, -0.5), B(hw, -0.2, -0.5), B(hw, top - 0.05, -0.5), B(-hw, top - 0.05, -0.5), fwd, dark);
      b.bar(B(-hw, top - 0.12, -0.08), B(hw, top - 0.12, -0.08), 0.14, 0.16, iron, fwd);
      for (const [x0, x1] of cuts(-hw, hw, 1.6)) {
        b.rod(B(x0, 0, -0.1), B(x0, top - 0.15, -0.1), 0.04, alu, 5);
        if (fine) b.rod(B(x0, 0.05, -0.12), B(x1, top - 0.2, -0.12), 0.03, alu, 4);
      }
    } else if (water) {
      // Floats under a beam.
      b.quad(B(-hw, -0.3, -0.6), B(hw, -0.3, -0.6), B(hw, top - 0.05, -0.6), B(-hw, top - 0.05, -0.6), fwd, dark);
      b.bar(B(-hw, top - 0.14, -0.1), B(hw, top - 0.14, -0.1), 0.16, 0.2, nose, fwd);
      const fl = event ? b.m({ k: 'hdpe', c: 0x747676 }) : b.m({ k: 'rubber', c: 0x2a2c2e });
      for (const [x0, x1] of cuts(-hw, hw, fine ? 1.6 : 6)) b.bar(B(x0 + 0.05, 0.1, -0.35), B(x1 - 0.05, 0.1, -0.35), 0.6, 0.6, fl, fwd, true);
    } else {
      const back = b.m({ k: 'concrete', c: look.conc });
      for (const [x0, x1] of cuts(-hw, hw, fine ? 2 : 99)) b.slab(B, x0, x1, -0.3, top - 0.05, back, fwd, { depth: 0.1 });
    }
    if (fine) { if (water) trail(o.decal, [G(L, -hw), G(L, hw)], 0.2, 1.0, 1.0); else shadeStrip(o.shade, [G(L, -hw - br, ctx.lift), G(L, hw + bl, ctx.lift)], [G(L + 1.6, -hw - br, ctx.lift), G(L + 1.6, hw + bl, ctx.lift)], 1.4); }

    if (water) for (const sg of [-1, 1]) pontoon(b, o, Frame.at(G(L * 0.5, sg * (hw + 1.5)), q.heading), sg, event, L);
  }
}

/** Service pontoon moored beside a floating ramp, carrying a low floodlight. `sg` is the side it lies on. */
function pontoon(b: Build, o: Out, f: Frame, sg: number, event: boolean, len: number) {
  // In this frame +x points to the right of travel, so outward is -sg.
  const out = -sg, W = 2.6, hl = len / 2;
  const deck = event ? b.m({ k: 'hdpe', c: 0x6a6e72, p: 1 }) : b.m({ k: 'wood', c: 0x7a6450 });
  const hull = event ? b.m({ k: 'hdpe', c: 0x3a3e44 }) : b.m({ k: 'concrete', c: 0x7a7874 });
  const alu = b.m({ k: 'metal', c: 0x80848a, m: 0.4, r: 0.5 }), iron = b.m({ k: 'metal', c: 0x30343a }), lamp = b.m({ k: 'lamp', c: 0xffe8c8, p: 2.2 });
  const rubber = b.m({ k: 'rubber', c: 0x242526 });
  b.box(f, 0, 0.05, 0, W - 0.1, 0.7, len - 0.1, hull);
  const top: At = (x, z, h) => f.p(x, 0.48 + h, z);
  if (b.fine) {
    if (event) for (const [x0, x1] of cuts(-W / 2, W / 2, 0.65)) for (const [z0, z1] of cuts(-hl, hl, 0.65)) b.slab(top, x0, x1, z0, z1, deck, UP, { gap: 0.03, ch: 0.03, depth: 0.1 });
    else for (const [z0, z1] of cuts(-hl, hl, 0.2)) b.slab(top, -W / 2, W / 2, z0, z1, deck, UP, { gap: 0.015, ch: 0.01, depth: 0.08 });
    for (const z of [-hl * 0.6, 0, hl * 0.6]) b.ring(f.child(out * (W / 2 + 0.1), 0.2, z, Math.PI / 2), 0.28, 0.1, rubber);
  } else b.box(f, 0, 0.44, 0, W, 0.08, len, deck);
  for (const z of [-hl * 0.5, hl * 0.5]) b.box(f, out * (W / 2 + 0.01), 0.36, z, 0.04, 0.05, 1.2, b.m({ k: 'lamp', c: 0xffc890, p: 1.0 }));
  // Handrail on the outer edge.
  const x = out * (W / 2 - 0.12);
  for (let i = 0; i <= 4; i++) { const z = lerp(-hl + 0.2, hl - 0.2, i / 4); b.rod(f.p(x, 0.48, z), f.p(x, 1.5, z), 0.035, alu, 5); }
  b.rod(f.p(x, 1.5, -hl + 0.2), f.p(x, 1.5, hl - 0.2), 0.04, alu, 5);
  if (b.fine) b.rod(f.p(x, 1.0, -hl + 0.2), f.p(x, 1.0, hl - 0.2), 0.025, alu, 4);
  // Short truss mast with a pair of floodlights aimed across the deck.
  const mz = -0.4, mx = out * 0.5;
  b.box(f, mx, 0.68, mz, 0.8, 0.4, 0.8, iron, 0.03);
  b.g.truss(f.p(mx, 0.88, mz), f.p(mx, 3.0, mz), 0.3, alu, 0.03, f.x, b.fine);
  b.box(f, mx, 3.05, mz, 0.1, 0.1, 1.5, iron);
  for (const k of [-0.5, 0.5]) {
    b.box(f, mx - out * 0.12, 3.25, mz + k, 0.3, 0.36, 0.5, iron, 0.03, true);
    b.box(f, mx - out * 0.28, 3.25, mz + k, 0.04, 0.28, 0.42, lamp, 0, true);
  }
  // Chevron board facing oncoming karts.
  b.box(f, 0, 1.25, hl - 0.35, 1.9, 0.8, 0.08, iron);
  b.board(f, 0, 1.25, hl - 0.3, 1.8, 0.7, b.m({ k: 'arrows', c: 0xd8a428, p: 0.4 }), sg < 0);
  for (const k of [-0.7, 0.7]) b.rod(f.p(k, 0.48, hl - 0.4), f.p(k, 1.0, hl - 0.4), 0.04, alu, 4);
  // Equipment case.
  b.box(f, -out * 0.3, 0.78, -hl + 1.2, 0.7, 0.6, 1.1, b.m({ k: 'hdpe', c: 0x3c4046 }), 0.04);
  if (b.fine) {
    for (const z of [-hl + 0.4, hl - 0.9]) b.turn(f.child(out * (W / 2 - 0.4), 0.48, z), [[0.12, 0, 0.1, 0.3, alu], [0.15, 0.3, 0.15, 0.36, alu], [0.15, 0.36, 0.01, 0.38, alu]], 8);
    b.ring(f.child(x - out * 0.06, 1.1, 1.6, Math.PI / 2), 0.28, 0.07, b.m({ k: 'hdpe', c: 0xc0502a }), b.m({ k: 'hdpe', c: 0xc8c4ba }));
    glow(o.fx, f.p(mx - out * 0.4, 3.25, mz), lin(0xffe8c8), 1.4, event ? 0.3 : 0.4);
    mirror(o.decal, f.p(mx, 0, mz), 0.8, 3.0, lin(0xffe8c8), 0.4, 0.3, 0.7);
    contact(o.decal, f, W / 2, hl, 1.0, 1.0, 0.2);
  }
}
