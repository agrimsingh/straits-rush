import type { CrowdPath, CrowdSpot } from '../../../crowds/api';
import type { Span } from '../../../trackside/it/eutongsen-edges/flag';
import { headingAlong, type PlantSpec } from '../../../vegetation/core/api';
import { G, Xf, type Rect, type V } from '../../stretch/dress/geo';
import type { Run } from './layout';
import { K, type SignId } from './material';
import { cladBox, cladFace, gableWall, gateFront, limeWall, roofSlope, shopBase, tiledWalk } from './walls';

type XZ = [number, number];
const Y = 4;
const WHITE = 0xe6e6e2, CONC = 0x8f8a82, STEEL = 0x6f7478, TIMBER = 0x4a3326, ROOF = 0x55585a, RED = 0x7a2a22;

export interface Built { g: G; spots: CrowdSpot[]; paths: CrowdPath[]; plants: PlantSpec[]; island: PlantSpec[]; clear: { path: XZ[]; half: number }[]; span?: Span }

/** Frame on the ground running from a to b along +x. */
function along(a: XZ, b: XZ, y = Y) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  return { f: Xf.facing([a[0], y, a[1]], -dz / L, dx / L), L };
}
/** Frame whose +z faces oncoming drivers. */
function facing(run: Run, s: number, side: number, e: number, h = 0) {
  const q = run.at(s);
  return Xf.facing(run.out(s, side, e, h), -q.fx, -q.fz);
}
const v3 = (p: V) => ({ x: p[0], y: p[1], z: p[2] });

/** Bridges, frontages and street furniture modelled after photos of this stretch. Frontages yield to authored heroes. */
export function buildStructures(run: Run, rects: Record<SignId, Rect>, rich: boolean, clear: (x: number, z: number) => number, authored: ReadonlySet<string> = new Set()): Built {
  const g = new G(); g.q = rich ? 1 : 0.6;
  const out: Built = { g, spots: [], paths: [], plants: [], island: [], clear: [] };
  const use = (k: number, hex: number, em = 0, par = 0.7) => g.m(k, hex, em, par);
  const sign = (id: SignId, x0: number, y0: number, x1: number, y1: number, z: number, em = 0, cut = false) => { g.img(rects[id], em, cut ? K.cut : K.sign); g.panel(x0, y0, x1, y1, z); };
  const person = (p: V, heading: number, pose: string) => out.spots.push({ pos: v3(p), heading, pose });
  const shrub = (p: V, species = 'hero-shrub', height = 1, crown = 1.4) => out.plants.push({ species, position: p, height, crown });

  /** Open concrete footbridge on single piers, after LTA's surveyed spans. */
  function bridge(a: XZ, b: XZ, under: number, w: number, roofed: boolean) {
    const { f, L } = along(a, b), top = under + 0.9, hw = w / 2, from = g.b.ni;
    const span: Span = { f, L, under, top, hw, piers: [], mid: 0, flip: false, range: [from, from] };
    out.clear.push({ path: [a, b], half: hw + 1.5 });
    g.in(f, () => {
      use(K.concrete, CONC); g.bx(0, under + 0.35, -hw, L, top, hw); g.bx(0, under, -hw * 0.55, L, under + 0.35, hw * 0.55, 4);
      for (const z of [-hw + 0.08, hw - 0.08]) {
        g.bx(0, top, z - 0.08, L, top + 0.3, z + 0.08, 8);
      }
      use(K.metal, 0x8a5a48);
      for (const z of [-hw + 0.08, hw - 0.08]) {
        g.bx(0, top + 1.15, z - 0.04, L, top + 1.23, z + 0.04);
        const gap = rich ? 0.25 : 0.6;
        for (let x = 0.1; x < L; x += gap) { g.panel(x, top + 0.3, x + 0.04, top + 1.15, z); g.back(x, top + 0.3, x + 0.04, top + 1.15, z); }
      }
      if (roofed) {
        use(K.metal, STEEL);
        for (let x = 1; x < L; x += 5) for (const z of [-hw + 0.1, hw - 0.1]) g.box(x, top, z, 0.1, 2.7, 0.1);
        use(K.metal, 0x7d8286); g.bx(0, top + 2.7, -hw - 0.2, L, top + 2.85, hw + 0.2);
      }
      use(K.concrete, CONC);
      // Piers stand wherever the span is clear of the race corridor.
      let last = -20;
      for (let x = 2; x < L - 1; x += 1) {
        const p = f.p(x, 0, 0);
        if (x - last < 16 || clear(p[0], p[2]) < 1.6) continue;
        last = x; span.piers.push(x); g.bx(x - 0.5, -0.5, -0.6, x + 0.5, under, 0.6, 12, 0.7); g.bx(x - 0.6, under - 0.6, -hw * 0.8, x + 0.6, under, hw * 0.8, 4);
      }
      // Race banner on the face drivers see.
      let mx = 0, best = 1e9;
      for (let x = 0; x < L; x++) { const p = f.p(x, 0, 0), c = clear(p[0], p[2]); if (c < best) { best = c; mx = x; } }
      const back = run.p(run.track.locate(f.p(mx, 0, 0)[0], Y, f.p(mx, 0, 0)[2]).s - 40, 0), to = f.d(0, 0, 1), c0 = f.p(mx, 0, 0);
      const flip = (back[0] - c0[0]) * to[0] + (back[2] - c0[2]) * to[2] < 0;
      span.mid = mx; span.flip = flip;
      g.in(f.at(mx, 0, 0, flip ? Math.PI : 0), () => { use(K.flat, 0x333333); g.bx(-4.5, under + 0.1, hw, 4.5, under + 1.8, hw + 0.08); sign('banner', -4.5, under + 0.1, 4.5, under + 1.8, hw + 0.1, 0.4); });
      span.range[1] = g.b.ni;
      out.paths.push({ points: [v3(f.p(1, top, 0)), v3(f.p(L - 1, top, 0))], width: w - 1, both: true });
    });
    return { f, L, top, span };
  }
  /** Straight flight of stairs leaving a bridge end. */
  function stairs(f: Xf, x: number, z: number, yaw: number, top: number) {
    g.in(f.at(x, 0, z, yaw), () => {
      const run_ = top * 1.9;
      const a = g.f.p(0, 0, 0), b = g.f.p(0, 0, run_);
      out.clear.push({ path: [[a[0], a[2]], [b[0], b[2]]], half: 3 });
      use(K.concrete, CONC);
      g.bar([0, top - 0.2, 0], [0, -0.2, run_], 2.2, 0.4);
      use(K.metal, 0x8a5a48);
      for (const o of [-1.1, 1.1]) { g.bar([o, top + 1.1, 0], [o, 1.1, run_], 0.06); for (let i = 0; i <= 8; i++) { const t = i / 8; g.box(o, top * (1 - t), run_ * t, 0.05, 1.1, 0.05); } }
    });
  }
  const b1 = bridge([-834, -451.5], [-796, -419.5], 5.7, 3.4, true);
  out.span = b1.span;
  stairs(b1.f, b1.L, 1.7, 0, b1.top); stairs(b1.f, 1, -1.7, Math.PI, b1.top);
  const b2 = bridge([-852.5, -515], [-813.5, -551.8], 5.9, 3.2, true);
  stairs(b2.f, 1, 1.6, 0, b2.top); stairs(b2.f, b2.L, -1.6, Math.PI, b2.top);

  /** Covered walkway with a slatted or solid roof. */
  function linkway(a: XZ, b: XZ, w: number, h: number, slats: boolean) {
    const { f, L } = along(a, b);
    g.in(f, () => {
      use(slats ? K.timber : K.metal, slats ? TIMBER : STEEL);
      for (let x = 0.2; x <= L; x += 4) for (const z of [-w / 2 + 0.2, w / 2 - 0.2]) g.box(x, -0.3, z, 0.16, h + 0.3, 0.16);
      for (const z of [-w / 2 + 0.2, w / 2 - 0.2]) g.bx(0, h - 0.2, z - 0.07, L, h, z + 0.07);
      if (slats) {
        use(K.tile, ROOF);
        for (const sd of [-1, 1]) { const e = sd * (w / 2 + 0.4); if (sd > 0) g.quad2([0, h, e], [L, h, e], [L, h + 0.6, 0], [0, h + 0.6, 0]); else g.quad2([L, h, e], [0, h, e], [0, h + 0.6, 0], [L, h + 0.6, 0]); }
      } else { use(K.metal, 0x9a9ea0); g.bx(0, h, -w / 2 - 0.2, L, h + 0.18, w / 2 + 0.2); }
    });
  }
  linkway([-861, -429.5], [-844.5, -447], 3.6, 3.6, false);

  // ---- Havelock II: faceted white skin with a glazed band over the street front.
  if (!authored.has('w44414594')) {
    const { f, L } = along([-861.9, -424.7], [-835.1, -455.5]);
    g.in(f, () => {
      const x0 = 1.5, x1 = L - 6, y0 = 4.2, y1 = 11, z = 0.6;
      use(K.coat, 0xb8babd, 0, 0.5); g.bx(x0, y0, -4, x1, y1, z - 0.7, 8 | 16);
      cladFace(g, x0, x1, y0, y1, z, 5, rich, 1);
      g.in(f.at(x1, 0, z, Math.PI / 2), () => cladFace(g, 0, 4.6, y0, y1, 0, 1.2, rich, 2));
      use(K.concrete, 0x8a8680); g.bx(x0, y0 - 0.3, -4, x1, y0, z + 0.1);
      shopBase(g, x0 + 0.5, x1, y0 - 0.3, 0.25, 3);
    });
  }

  // ---- Former Thong Chai Medical Institution: white halls, scalloped gables and grey tiled roofs.
  {
    const { f, L } = along([-817.2, -467.5], [-807, -482.1]), D = 62;
    const gable = (half: number, h: number, rise: number) => gableWall(g, half, h, rise, rich, true);
    /** A hall whose ridge runs along z of the current frame, from z0 to z1, with a gable at z1. */
    const hall = (fr: Xf, half: number, z0: number, z1: number, h: number, rise: number, both: boolean) => g.in(fr, () => {
      use(K.lime, 0xe4e3de, 0, 1); g.bx(-half, -0.5, z0, half, h, z1, 12, 0.75);
      use(K.tile, ROOF);
      g.quad2([half + 0.8, h - 0.3, z1], [half + 0.8, h - 0.3, z0], [0, h + rise, z0], [0, h + rise, z1]);
      g.quad2([-half - 0.8, h - 0.3, z0], [-half - 0.8, h - 0.3, z1], [0, h + rise, z1], [0, h + rise, z0]);
      g.bx(-0.2, h + rise - 0.1, z0, 0.2, h + rise + 0.35, z1);
      g.in(fr.at(0, 0, z1), () => gable(half, h, rise));
      if (both) g.in(fr.at(0, 0, z0, Math.PI), () => gable(half, h, rise));
    });
    // Gate hall: its gable faces Eu Tong Sen Street and its entrance the footbridge.
    const GX = 5.6, GH = 5.2, GZ = -1.6, GB = -17, H = 7.0, RISE = 3.6;
    g.in(f.at(GX, 0, GZ), () => gableWall(g, GH, H, RISE, rich, false, 3.3));
    g.in(f.at(GX, 0, GB, Math.PI), () => gableWall(g, GH, H, RISE, rich));
    g.in(f.at(GX - GH, 0, (GZ + GB) / 2, -Math.PI / 2), () => gateFront(g, (GZ - GB) / 2, H, rects.plaque, rich));
    g.in(f.at(GX + GH, 0, (GZ + GB) / 2, Math.PI / 2), () => limeWall(g, (GB - GZ) / 2, -0.5, (GZ - GB) / 2, H, 0));
    g.in(f.at(GX, 0, 0), () => {
      roofSlope(g, [GH + 0.6, H + 0.1, GZ - 0.5], [GH + 0.6, H + 0.1, GB + 0.5], [0, H + RISE, GB + 0.5], [0, H + RISE, GZ - 0.5]);
      const ra = GZ - 0.8, rb = GB + 0.8;
      roofSlope(g, [-GH + 4.1, H + 2.25, rb], [-GH + 4.1, H + 2.25, ra], [0, H + RISE + 0.2, ra], [0, H + RISE + 0.2, rb]);
      roofSlope(g, [-GH + 0.3, H + 0.6, GB + 0.5], [-GH + 0.3, H + 0.6, GZ - 0.5], [0, H + RISE, GZ - 0.5], [0, H + RISE, GB + 0.5]);
      // Close the ends of the raised roof.
      use(K.lime, 0xd8d6d0, 0, 1);
      g.quad([-GH + 4.1, H, ra], [0, H, ra], [0, H + RISE + 0.1, ra], [-GH + 4.1, H + 2.15, ra]);
      g.quad([0, H, rb], [-GH + 4.1, H, rb], [-GH + 4.1, H + 2.15, rb], [0, H + RISE + 0.1, rb]);
      use(K.roof, 0x3e4042, 0, 0); g.bx(-0.25, H + RISE - 0.1, GB + 0.5, 0.25, H + RISE + 0.6, GZ - 0.5);
      // Projecting pier at the edge of the gable.
      const px = GH - 0.1;
      use(K.lime, 0xe8e7e2, 0, 1); g.bx(px - 0.6, -0.5, GZ - 0.6, px + 0.6, H + 0.6, GZ + 0.5, 8, 0.7);
      g.bx(px - 0.75, -0.5, GZ - 0.7, px + 0.75, 3.4, GZ + 0.65, 8, 0.7);
      use(K.lime, 0xc8c6c0, 0, 1); g.bx(-GH - 0.05, -0.5, GZ - 0.1, px - 0.75, 0.4, GZ + 0.08, 8 | 32, 0.7);
    });
    hall(f.at(L / 2, 0, -30, Math.PI / 2), 7.5, -L / 2 + 0.3, L / 2 - 0.3, 7.5, 3.6, true);
    hall(f.at(L / 2, 0, -53, Math.PI / 2), 8.5, -L / 2 + 0.3, L / 2 - 0.3, 6.5, 3.2, true);
    g.in(f, () => {
      sign('hotel', 6.6, 5.6, 9.8, 6.2, GZ + 0.06, 0, true);
      sign('bird', 7.3, 6.3, 9.1, 8.1, GZ + 0.08, 0.3, true);
      // Porch on columns.
      const X = GX + GH;
      use(K.lime, 0xe4e3de, 0, 1); g.bx(X, -0.5, -17, L - 0.3, 6.2, -7, 12, 0.75);
      use(K.concrete, 0x77756f); for (const x of [X + 0.8, L - 0.8]) g.box(x, -0.5, -4.4, 0.6, 5.6, 0.6, 8, 0.75);
      use(K.timber, TIMBER); g.bx(X, 4.8, -7, L - 0.3, 5.6, -4);
      use(K.tile, ROOF); g.quad2([X, 5.6, -3.6], [L, 5.6, -3.6], [L, 6.6, -7], [X, 6.6, -7]);
      use(K.timber, 0x2e2420); g.panel(12.4, 0.4, L - 2, 3.8, -6.97);
      use(K.concrete, 0x9a968e); g.bx(X, -0.5, -7, L - 0.3, 0.3, -4);
      // End of Havelock II's clad podium behind the footbridge stair.
      if (!authored.has('w44414594')) {
      const c0 = -27, c1 = -7, cz = -6.2;
      use(K.coat, 0xb8babd, 0, 0.5); g.bx(c0, 4.0, -16, c1, 10.4, cz - 0.7, 8 | 16);
      cladFace(g, c0, c1, 4.0, 10.4, cz, 3, rich, 4);
      g.in(f.at(c1, 0, cz, Math.PI / 2), () => cladFace(g, 0, 9.8, 4.0, 10.4, 0, 2, rich, 5));
      use(K.concrete, 0x8a8680); g.bx(c0, 3.7, -16, c1, 4.0, cz + 0.1);
      use(K.flat, 0x3a3c3c, 0, 0.9); g.bx(c0, -0.5, -16, c1 - 0.2, 3.7, cz - 0.6, 12);
      shopBase(g, c0, c1 - 0.4, 3.7, cz - 0.5, 6);
      }
      // Paved forecourt.
      use(K.concrete, 0x8e8b86); g.top(-24, -16, GX + GH, 1.1, 0.1);
      // Boundary walls between the halls.
      use(K.lime, 0xe4e3de, 0, 1);
      for (const x of [0.5, L - 0.5]) g.bx(x - 0.25, -0.5, -D, x + 0.25, 4.2, -17, 8, 0.75);
      g.bx(0.3, -0.5, -D, L - 0.3, 4.2, -D + 0.5, 8, 0.75);
      use(K.tile, ROOF); for (const x of [0.5, L - 0.5]) g.bx(x - 0.4, 4.2, -D, x + 0.4, 4.4, -17);
    });
    g.in(f.at(L - 0.2, 0, 0, Math.PI / 2), () => {
      for (let x = 9, i = 0; x < D - 3; x += 4.5, i++) {
        const z = x < 17 ? -0.07 : 0.03;
        if (i % 2) { use(K.timber, RED); g.panel(x - 0.8, 0.3, x + 0.8, 3.0, z); use(K.plaster, 0xcfcfca); g.bx(x - 1, 3.0, z - 0.03, x + 1, 3.25, z + 0.1); }
        else { use(K.plaster, 0xcfcfca); g.disc(x, 2.4, z, 0.85, 16); use(K.flat, 0x2a2622, 0, 0.6); g.disc(x, 2.4, z + 0.03, 0.68, 16); }
      }
      use(K.timber, RED);
      for (const [a, b] of [[8, 16], [24, 36], [46, 60]] as const) for (let x = a + 0.5; x < b - 1; x += 3) g.panel(x, 4.8, x + 1.1, 6.0, -0.07);
    });
    const xz = (x: number, z: number): XZ => { const p = f.p(x, 0, z); return [p[0], p[2]]; };
    // Walkway from the foot of the stair across the gable to its pier, with a hedge before it.
    {
      g.in(f.at(-9, 0, GZ + 1.55), () => tiledWalk(g, 9 + GX + GH - 1.0, 2.1, 3.0, rich));
      const hedge = rich ? 'hero-hedge' : 'hedge-low';
      for (let x = -22; x < -10; x += 3) {
        const a = f.p(x, 0.1, 0.2), b = f.p(x + 3, 0.1, 0.2);
        out.island.push({ species: hedge, position: f.p(x + 1.5, 0.1, 0.2), scale: 1.05, crown: 1.5, heading: headingAlong(b[0] - a[0], b[2] - a[2]), variant: 0 });
      }
      for (const x of [-20, -15.5, -11.5]) out.island.push({ species: 'hero-shrub', position: f.p(x, 0.1, -0.6), height: 1.7, crown: 2.2 });
      g.in(f, () => {
        use(K.coat, 0xb8c0b4, 0, 0.6); g.bx(-24.5, 0.4, -0.4, -22.3, 2.3, 0.5, 8);
        use(K.concrete, 0x8a8680); g.bx(-24.6, -0.5, -0.5, -22.2, 0.4, 0.6, 8);
        use(K.flat, 0x55585a); g.panel(-23.42, 0.5, -23.38, 2.2, 0.51);
      });
    }
    linkway(xz(L + 1.6, -20), xz(L + 1.6, -52), 2.4, 3.2, true);
    out.clear.push({ path: [xz(-10, 0), xz(12, 0)], half: 5 });
  }

  // ---- The white "clarke quay central" block over a colonnade.
  {
    const { f, L } = along([-787, -530.5], [-778.5, -522.9]);
    const { L: D } = along([-778.5, -522.9], [-738, -567.9]);
    g.in(f, () => {
      const x0 = -9, x1 = L + 1, z1 = 3, h0 = 5.2, h1 = 17;
      if (!authored.has('w934538830')) {
      use(K.panel, 0xe2e5e6); g.bx(x0, h0, -D, x1, h1, z1, 8 | 16 | 1 | 2);
      cladBox(g, f.at(x0, 0, z1), x1 - x0, h0, h1);
      cladBox(g, f.at(x1, 0, z1, Math.PI / 2), D + z1, h0, h1);
      cladBox(g, f.at(x0, 0, -D, -Math.PI / 2), D + z1, h0, h1);
      use(K.flat, 0x8c8e90, 0, 0.8); g.under(x0, -D, x1, z1, h0, 0.6);
      // Letters stand off the cladding.
      sign('central', x0 + 0.6, 9.5, x1 - 0.6, 9.5 + (x1 - x0 - 1.2) * 0.195, z1 + 0.3, 0.8, true);
      use(K.glass, 0x6a7a84); g.bx(x0 + 3, -0.5, -D + 2, x1 - 3, h0, z1 - 4, 12);
      use(K.concrete, 0x8a8884); g.bx(x0 + 1, -0.5, -D, x1 - 1, 0.9, z1 - 1.5, 8); g.bx(x0 + 1, -0.5, z1 - 1.5, x1 - 1, 0.45, z1 - 0.5, 8);
      use(K.metal, 0xd8dadc);
      // Canopy projecting over the forecourt and wrapping the corner.
      for (let x = x0 + 0.8; x <= x1 + 4; x += (x1 - x0 + 2.4) / 5) g.cyl(x, 0, z1 + 6.5, 0.25, 4.8, 10);
      for (let z = z1 - 1; z > -D; z -= 6) g.cyl(x1 - 0.5, 0, z, 0.22, h0, 8);
      for (let z = z1; z > z1 - 20; z -= 6) g.cyl(x1 + 3.2, 0, z, 0.25, 4.8, 10);
      use(K.metal, 0xb4b8bc); g.bx(x0 - 0.5, 4.8, z1, x1 + 4, 5.3, z1 + 7.5); g.bx(x1, 4.8, z1 - 20, x1 + 4, 5.3, z1, 16);
      use(K.lamp, 0xffe2b8, 2); for (let x = x0 + 3; x < x1 - 2; x += 4) g.under(x, z1 - 2.5, x + 1.2, z1 - 2.2, h0 - 0.02);
      }
      for (let i = 0; i < 5; i++) person(f.p(x0 + 3 + i * 3.4, 0, z1 + 4 + (i % 2) * 5), f.heading(i * 1.3), ['wait', 'phone', 'talk', 'talk', 'look'][i]!);
    });
    const xz = (x: number, z: number): XZ => { const p = f.p(x, 0, z); return [p[0], p[2]]; };
    out.clear.push({ path: [xz(-8, 9), xz(L + 2, 9)], half: 7 });
  }

  // ---- The Maybank building beyond the junction: a green glass slab between wings of white diamond lattice.
  {
    const { f, L } = along([-701.6, -532.1], [-737.7, -486.4]), D = 17, a = 14, b = L - 13;
    g.in(f, () => {
      use(K.glass, 0x56646c); g.bx(2, -0.5, -D + 2, L - 2, 8, -4, 12);
      use(K.lattice, 0xcfd2d4); g.bx(0, 8, -D, L, 28, -1.5, 8);
      use(K.glass, 0x5c8484); g.bx(a, 8, -D + 3, b, 34, 1.5, 8);
      use(K.concrete, 0xb8bcbe);
      g.bx(-0.2, 7.6, -D - 0.2, L + 0.2, 8.2, -1.3); g.bx(-0.2, 27.8, -D - 0.2, L + 0.2, 28.4, -1.3); g.bx(a - 0.2, 7.6, -1.5, b + 0.2, 8.2, 1.7);
      use(K.flat, 0xd8a020, 0.3, 0.5); g.panel(b - 12, 30.5, b - 3, 32.7, 1.56);
      // V-shaped struts under the overhang.
      use(K.concrete, 0xb4b8bc);
      for (let x = 5; x < L - 2; x += 9) for (const o of [-2.2, 2.2]) g.bar([x, 0, -2.6], [x + o, 7.8, -2.2], 0.6);
    });
  }

  // ---- 21 Merchant Road: a green curtain wall over white piers, with the seafood sign.
  if (!authored.has('w172021054')) {
    const { f, L } = along([-878, -531.3], [-890, -541.4]);
    g.in(f, () => {
      use(K.glass, 0x4f9c98); g.bx(-0.3, 6.4, -0.6, L + 0.3, 34.5, 0.9);
      use(K.panel, WHITE); g.bx(-0.5, 5, -0.5, L + 0.5, 6.4, 1.2);
      for (const x of [0.3, L - 0.3]) g.box(x, -0.5, 0.6, 1.2, 5.5, 1.2, 8, 0.75);
      sign('seafood', 2, 5.05, L - 2, 6.35, 1.22, 0.6);
    });
    for (const [a, b] of [[[-874.1, -525.2], [-879.1, -529.6]], [[-891.4, -540.2], [-901.3, -549.3]]] as [XZ, XZ][]) {
      const w = along(a, b);
      g.in(w.f, () => { use(K.glass, 0x4f9c98); g.bx(0, 6.4, -0.6, w.L, 34.5, 0.9); use(K.panel, WHITE); g.bx(0, 5, -0.5, w.L, 6.4, 1.2); });
    }
  }

  // ---- The hotel's covered side entrance on Read Crescent.
  {
    const { f, L } = along([-866.5, -631], [-864.4, -607.3]);
    g.in(f, () => {
      const x0 = 5, x1 = L - 5, PINK = 0xe2d2c0;
      use(K.plaster, PINK);
      for (const x of [x0, x1]) g.bx(x - 0.6, -0.5, -1, x + 0.6, 6, 2.2, 8, 0.8);
      g.bx(x0 - 0.6, 5.6, -1, x1 + 0.6, 6.6, 2.2);
      use(K.plaster, 0x9c6658); g.bx(x0 - 0.65, 5.6, 2.2, x1 + 0.65, 6.2, 2.25);
      use(K.plaster, 0xeae0d2); g.bx(x0 - 1, 6.6, -1, x1 + 1, 7.1, 3.4);
      use(K.tile, 0x8a5040); g.quad([x0 - 1, 7.1, 3.4], [x1 + 1, 7.1, 3.4], [x1 + 1, 8, -1], [x0 - 1, 8, -1]);
      use(K.flat, 0x3a2c28, 0, 0.9); g.panel(x0 + 0.6, 0, x1 - 0.6, 5.6, 0.4, 0.6, 0.4);
      use(K.glass, 0x4a4a48); g.panel(x0 + 1, 3.4, x1 - 1, 5.3, 0.45); g.panel(L / 2 - 1.6, 0.1, L / 2 + 1.6, 2.8, 0.45);
      use(K.flat, 0xa86a50, 0, 0.8); g.bx(x0, -0.5, 0, x1, 0.22, 4, 8);
      for (const x of [1.5, 3, L - 3, L - 1.5]) shrub(f.p(x, 0, 1.6), 'hero-shrub', 1.0, 1.4);
    });
  }

  // ---- Roadside signs.
  const board = (s: number, side: number, e: number, id: SignId, w: number, h: number, y: number) => g.in(facing(run, s, side, e), () => {
    use(K.metal, 0x9a9ea2); g.cyl(0, 0, 0, 0.045, y + h, 6);
    if (id === 'keep') { sign(id, -w / 2, y, w / 2, y + h, 0.06, 0, true); return; }
    use(K.metal, 0x8a8e92); g.bx(-w / 2, y, 0.04, w / 2, y + h, 0.06);
    sign(id, -w / 2, y, w / 2, y + h, 0.065);
  });
  board(756, -1, 0.4, 'hump', 0.9, 1.05, 2.0);
  board(750, -1, 0.4, 'keep', 0.6, 0.6, 1.6);
  board(700, -1, 0.4, 'street', 1.6, 0.35, 3.0);
  board(822, -1, 0.6, 'hump', 0.9, 1.05, 2.0);

  // ---- Bollards closing Read Crescent toward the promenade, outside the corridor.
  use(K.metal, 0x3a3c3e);
  for (let i = 0; i < 4; i++) {
    const p = run.out(859, 1, 0.6 + i * 1.5);
    if (clear(p[0], p[2]) > 0.3) g.cyl(p[0], p[1] - 0.3, p[2], 0.09, 1.25, 8);
  }

  // ---- Planting and people beside the road.
  // Tall trees along the left verge of Merchant Road, with burgundy shrubs behind the path.
  const ROW = ['mahogany', 'hero-street-tree', 'tembusu'];
  [710, 722, 733, 752, 763, 774, 785, 796].forEach((s, i) => shrub(run.out(s, 1, 3.0 + (i % 2) * 0.5, 0.1), ROW[i % 3]!, 17 + (i % 3) * 1.5, 11));
  for (let s = 708, i = 0; s < 798; s += 5.2, i++) {
    const q = run.at(s), e = 6.9;
    // Variant 5 of the layered bed is a single burgundy mass.
    out.plants.push({ species: 'bed-layered', position: run.out(s, 1, e, 0.05), scale: 1.6, crown: 2.0, heading: headingAlong(q.fx, q.fz), variant: 5 });
    for (const o of rich ? [-1.6, 0, 1.6] : [-1.2, 1.2]) out.plants.push({ species: 'ti-plant', position: run.out(s + o, 1, e + 0.5, 0.05), height: 2.0 + ((i * 0.37 + o) % 0.5), crown: 1.9, variant: 0 });
  }
  // Hedged grass island on the outside of the Read Crescent turn. Its kerb is flush and its hedge stands
  // at least 6 m clear of every racing line.
  {
    const K0: [number, number][] = [[810, 9.6], [812, 6.4], [815, 4.6], [819, 3.8], [825, 3.4], [832, 2.6]];
    const dAt = (s: number) => { let i = 1; while (i < K0.length - 1 && K0[i]![0] < s) i++; const [s0, d0] = K0[i - 1]!, [s1, d1] = K0[i]!; return d0 + ((d1 - d0) * (s - s0)) / (s1 - s0); };
    const edge = (s: number, o = 0, h = 0.04) => run.p(s, Math.min(dAt(s), run.at(s).l) + o, h);
    for (let s = 810, i = 0; s < 830; s++, i++) {
      use(K.flat, i % 2 ? 0x2a2a2a : 0xc8c8c4, 0, 0.8);
      g.quad2(edge(s), edge(s + 1), edge(s + 1, 0.35), edge(s, 0.35));
    }
    const hedge = rich ? 'hero-hedge' : 'hedge-low';
    const run_ = (pts: V[]) => pts.slice(1).forEach((b, i) => {
      const a = pts[i]!, dx = b[0] - a[0], dz = b[2] - a[2];
      out.island.push({ species: hedge, position: [(a[0] + b[0]) / 2, a[1] - 0.05, (a[2] + b[2]) / 2], scale: Math.hypot(dx, dz) / 2.9, crown: 1.3, heading: headingAlong(dx, dz), variant: 0 });
    });
    run_([edge(814, 2.4, 0), edge(818, 2.4, 0), edge(822.5, 2.6, 0), edge(827, 3.2, 0)]);
  }
  // Replace the coarse foliage over the right of the Read Crescent turn.
  {
    out.clear.push({ path: [780, 800, 820, 840, 865].map((s): XZ => { const p = run.out(s, -1, 9); return [p[0], p[2]]; }), half: 9 });
    shrub(run.out(790, -1, 7), 'hero-street-tree', 17, 11); shrub(run.out(852, -1, 8), 'hero-street-tree', 16, 10);
  }
  const walk = (a: number, b: number, side: number, e: number) => {
    const pts = []; for (let s = a; s <= b; s += 8) pts.push(v3(run.out(s, side, e, 0.2)));
    out.paths.push({ points: pts, width: 1.2, both: true });
  };
  walk(700, 760, 1, 4.9);
  for (const [s, pose] of [[580, 'wait'], [582, 'phone'], [586, 'wait']] as const) {
    const q = run.at(s); person(run.out(s, 1, 1.6, 0.18), Math.atan2(q.fz, -q.fx), pose);
  }
  return out;
}
