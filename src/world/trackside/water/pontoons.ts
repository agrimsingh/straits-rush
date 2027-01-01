// Floating platforms: marshal pontoons beside the course and the floats under floating ramps.
import { Frame, P, UP, add, lerp, lerp3, lin, mat, shade, type Geo, type Mat, type V3 } from '../geo';
import { M, afloat, contact, face, hull, lamp, lit, mirror, paint, pick, ring, trail, type Level, type Look } from './parts';

/** Half width and half length of a marshal pontoon. */
export const PONTOON = { hw: 1.5, hl: 3.2 };

/**
 * Marshal pontoon lying along z, with the course on its -x side.
 * `g` takes the body and `d` the small fittings. Returns the position of its lamp.
 */
export function pontoon(g: Geo, d: Geo, dec: Geo, f: Frame, look: Look, l: Level, seed: number): V3 {
  const { hw, hl } = PONTOON, y = 0.5, river = look === 'river', night = look === 'night';
  const float = hull(river ? 0x3c4448 : night ? 0x4e5256 : 0x7c8084);
  const top = river ? M.timber : mat(night ? 0x6e6458 : 0x8a8c8a, { pat: night ? P.wood : P.plate, rough: 0.85 });
  const edge = river ? mat(0x4a3426, { pat: P.wood, rough: 0.8 }) : M.steel;
  const rail = river ? M.darkWood : M.steel;
  const cloth = mat(river ? 0x34508a : night ? 0x8c9298 : 0xd8d6ce, { pat: P.cloth, rough: 0.9 });

  // Separate float modules with gaps between them.
  const mods = pick(l, 1, 3, 4), ml = (hl * 2) / mods;
  afloat(g, f.o[1], () => {
    for (let i = 0; i < mods; i++) g.box(f, 0, 0.0, -hl + (i + 0.5) * ml, hw * 2 - 0.2, 0.6, ml - (mods > 1 ? 0.14 : 0), shade(float, 0.9 + 0.15 * ((i * 7) % 3) / 2));
  });
  g.box(f, 0, y - 0.1, 0, hw * 2, 0.2, hl * 2, edge, true);
  // Deck boards across the platform, each its own tone.
  const nb = pick(l, 1, 16, 26), bw = (hl * 2 - 0.16) / nb;
  face(g, f.p(-hw + 0.08, y + 0.005, -hl + 0.08), f.p(hw - 0.08, y + 0.005, -hl + 0.08), f.p(hw - 0.08, y + 0.005, hl - 0.08), f.p(-hw + 0.08, y + 0.005, hl - 0.08), UP, shade(top, 0.3));
  for (let i = 0; i < nb; i++) {
    const z0 = -hl + 0.08 + i * bw + 0.012, z1 = z0 + bw - 0.024, x = hw - 0.08, yy = y + 0.015, o = (i * 0.37) % 1;
    g.quad(f.p(-x, yy, z1), f.p(x, yy, z1), f.p(x, yy, z0), f.p(-x, yy, z0), shade(top, 0.62 + 0.25 * ((i * 0.618) % 1)), [o, o, o + 2 * x, o, o + 2 * x, o + bw, o, o + bw]);
  }
  // Fender along the course side and mooring cleats.
  g.tube(f.p(-hw - 0.05, y - 0.12, -hl + 0.1), f.p(-hw - 0.05, y - 0.12, hl - 0.1), 0.09, 0.09, M.rubber, pick(l, 3, 5, 8));
  if (l) for (const z of [-hl + 0.4, hl - 0.4]) {
    d.box(f, -hw + 0.25, y + 0.06, z, 0.1, 0.1, 0.12, M.iron); d.box(f, -hw + 0.25, y + 0.13, z, 0.08, 0.05, 0.36, M.iron, true);
  }
  if (river && l) for (const z of [-1.8, 0, 1.8]) ring(d, f.child(-hw - 0.14, y - 0.25, z, Math.PI / 2), 0.2, 0.08, M.rubber, 7);

  // Railing on the outer side and both ends.
  const R = 1.0, posts: [number, number][] = [[-hw * 0.2, -hl + 0.1], [hw - 0.1, -hl + 0.1], [hw - 0.1, hl - 0.1], [-hw * 0.2, hl - 0.1]];
  for (let i = 0; i < 3; i++) {
    const [x0, z0] = posts[i]!, [x1, z1] = posts[i + 1]!, n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.6));
    for (let k = 0; k <= n; k++) if (k || !i) { const x = lerp(x0, x1, k / n), z = lerp(z0, z1, k / n); g.beam(f, [x, y, z], [x, y + R, z], 0.035, rail, 3); }
    g.beam(f, [x0, y + R, z0], [x1, y + R, z1], 0.04, rail, 4);
    if (l) d.beam(f, [x0, y + R / 2, z0], [x1, y + R / 2, z1], 0.025, rail, 3);
  }
  if (l) ring(d, f.child(hw - 0.02, y + 0.65, 1.6, Math.PI / 2), 0.26, 0.07, M.orange, 8, l === 2 ? M.white : undefined);

  // Shelter over one half.
  const zc = (seed > 0.5 ? 1 : -1) * 1.2, cw = 1.15, cl = 1.4, H = y + 2.2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.beam(f, [sx * cw, y, zc + sz * cl], [sx * cw, H, zc + sz * cl], 0.04, rail, 4);
  const apex = (sz: number) => f.p(0, H + 0.55, zc + sz * (cl + 0.15));
  for (const sx of [-1, 1]) {
    const a = f.p(sx * (cw + 0.15), H, zc - cl - 0.15), b = f.p(sx * (cw + 0.15), H, zc + cl + 0.15);
    g.quad2(a, b, apex(1), apex(-1), cloth);
    g.quad2(add(a, UP, -0.22), add(b, UP, -0.22), b, a, shade(cloth, 0.8));
  }
  for (const sz of [-1, 1]) { const a = f.p(-cw - 0.15, H, zc + sz * (cl + 0.15)), b = f.p(cw + 0.15, H, zc + sz * (cl + 0.15)); g.tri3(a, b, apex(sz), shade(cloth, 0.85)); g.tri3(b, a, apex(sz), shade(cloth, 0.85)); }
  g.box(f, 0, H - 0.05, zc, 0.5, 0.08, 0.5, lit(0xffd0a0, 2.5), true);
  // Bench and equipment locker.
  g.box(f, 0.6, y + 0.42, zc, 0.4, 0.06, 1.8, M.timber, true);
  for (const z of [-0.7, 0.7]) g.box(f, 0.6, y + 0.2, zc + z, 0.3, 0.4, 0.06, M.iron);
  g.box(f, 0.7, y + 0.35, -zc, 0.7, 0.7, 1.1, paint(river ? 0x5a6a60 : 0xb85a24));
  g.box(f, 0.7, y + 0.73, -zc, 0.76, 0.06, 1.16, M.dark);
  if (night) {
    g.box(f, -hw - 0.02, y - 0.02, 0, 0.04, 0.04, hl * 2 - 0.2, lit(0xffc890, 0.8));
    for (const sz of [-1, 1]) g.box(f, 0, y - 0.02, sz * (hl + 0.02), hw * 2 - 0.2, 0.04, 0.04, lit(0xffc890, 0.8));
    g.box(f, hw - 0.14, y + R - 0.05, 0, 0.03, 0.03, hl * 2 - 0.4, lit(0xffc890, 0.7), true);
  }

  // Lamp mast with a pennant.
  const mz = -Math.sign(zc) * (hl - 0.3), mx = hw - 0.3, mh = y + 3.6;
  g.beam(f, [mx, y, mz], [mx, mh, mz], 0.05, rail, 4);
  g.tube(f.p(mx, mh, mz), f.p(mx, mh + 0.25, mz), 0.12, 0.1, lamp(0xffc070, 2), 6, true);
  const pen = mat(0xc8602a, { pat: P.cloth, rough: 0.9 }), pa = f.p(mx, mh - 0.2, mz), pb = f.p(mx, mh - 0.8, mz), pc = f.p(mx + 0.3, mh - 0.5, mz - Math.sign(mz) * 1.1);
  g.tri3(pa, pb, pc, pen); g.tri3(pb, pa, pc, pen);

  for (const z of [-1.6, 1.6]) mirror(dec, f.p(0, 0, z), 1.5, 1.2, lin(0x4a4a48), 0.2, 0.15, 0.8);
  contact(dec, f, hw - 0.1, hl - 0.1, 1.1, 0.8, 0.2);
  return f.p(mx, mh + 0.12, mz);
}

/**
 * Floats and framing under a ramp on the water. `at(u, x, h)` gives a point u of the way up the ramp,
 * x across it and h above the water. `sides` lists the open flanks.
 */
export function rampFloats(g: Geo, dec: Geo, at: (u: number, x: number, h: number) => V3, rise: (u: number) => number, hw: number, L: number, H: number, sides: number[], skirts: [number, number][], l: Level) {
  const water = at(0, 0, 0)[1];
  const pod = hull(0x4a5c6a), pod2 = hull(0x56687a), recess = { ...paint(0x1c2228, 0.9), ao: 0.6 }, beam = M.steel;
  const fwd = at(1, 0, 0), back = at(0, 0, 0), dir: V3 = [fwd[0] - back[0], 0, fwd[2] - back[2]];
  const fh = Math.min(0.4, H * 0.5);
  /** One wall of pods between two points on the water, under a sloping top. */
  const wall = (a: V3, b: V3, ta: number, tb: number, out: V3, n: number) => {
    const P3 = (t: number, h: number, o = 0): V3 => add(add(lerp3(a, b, t), UP, h), out, o);
    face(g, P3(0, -0.3, -0.12), P3(1, -0.3, -0.12), P3(1, tb, -0.12), P3(0, ta, -0.12), out, recess);
    afloat(g, water, () => {
      for (let i = 0; i < n; i++) {
        const t0 = (i + 0.04) / n, t1 = (i + 0.96) / n, h0 = Math.min(fh, lerp(ta, tb, t0)), h1 = Math.min(fh, lerp(ta, tb, t1));
        if (h1 < 0.06 && h0 < 0.06) continue;
        const m: Mat = i % 2 ? pod : pod2;
        face(g, P3(t0, -0.3, 0.02), P3(t1, -0.3, 0.02), P3(t1, h1, 0.02), P3(t0, h0, 0.02), out, m, 0.7);
        if (l) face(g, P3(t0, h0, 0.02), P3(t1, h1, 0.02), P3(t1, h1, -0.12), P3(t0, h0, -0.12), UP, shade(m, 0.8));
      }
    });
    // Stringer under the deck and struts down to the floats.
    face(g, P3(0, Math.max(0, ta - 0.14), 0.03), P3(1, Math.max(0, tb - 0.14), 0.03), P3(1, tb, 0.03), P3(0, ta, 0.03), out, beam);
    if (l) for (let i = 0; i <= n; i++) { const t = i / n, h = lerp(ta, tb, t); if (h > fh + 0.2) g.tube(P3(t, fh, -0.02), P3(t, h - 0.1, -0.02), 0.05, 0.05, beam, 3); }
    trail(dec, [P3(0, 0), P3(1, 0)], 0.1, 0.9);
  };
  const side = (sg: number): V3 => { const a = at(0.5, 0, 0), b = at(0.5, sg, 0); return [b[0] - a[0], 0, b[2] - a[2]]; };
  const n = Math.max(2, Math.round(L / pick(l, 3, 1.8, 1.2)));
  for (const sg of sides) wall(at(0, sg * hw, 0), at(1, sg * hw, 0), rise(0), rise(1), side(sg), n);
  const nl = Math.max(2, Math.round((hw * 2) / pick(l, 3, 1.8, 1.2)));
  wall(at(1, -hw, 0), at(1, hw, 0), H, H, [dir[0] / L, 0, dir[2] / L], nl);
  // Froth where the skirts and the foot of the deck meet the water.
  for (const [sg, b] of skirts) {
    trail(dec, [at(0.15, sg * (hw + b * 0.95), 0), at(1, sg * (hw + b * 0.95), 0)], 0.15, 0.9);
    trail(dec, [at(1, sg * hw, 0), at(1, sg * (hw + b), 0)], 0.1, 0.8);
  }
}
