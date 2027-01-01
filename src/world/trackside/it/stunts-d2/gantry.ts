// Start and finish gantries: an open box-truss portal carrying a deep banner and a start light rig.
import { Frame, UP, lerp } from '../../geo';
import type { Art } from './art';
import { K, both, type Look, type Out, type Rig } from './kit';

export interface GantrySite { f: Frame; x0: number; x1: number; H: number; slope: number; start: boolean; drop: [number, number] }

export function buildGantry(G: GantrySite, k: Look, art: Art, o: Out, seed: number) {
  const { f, x0, x1, H } = G, cx = (x0 + x1) / 2;
  const bw = Math.min(x1 - x0 - 5, 14), bh = bw / art.title.aspect;
  o.lamps.push({ p: f.p(cx, H + 1, 8), r: 26, k: 1.0 });
  both(o, k, art, seed, (b) => {
    const legs: Legs = [[x0, 1, G.drop[0]], [x1, -1, G.drop[1]]];
    for (const [x, , drop] of legs) b.shadow(f.p(x, -x * G.slope - drop, 0), 2.0);
    trussPortal(b, G, legs, bw, bh);
  });
}

type Legs = [number, number, number][];

/** Deep two-tier truss portal with a banner set into it and a separate light truss below. */
function trussPortal(b: Rig, G: GantrySite, legs: Legs, bw: number, bh: number) {
  const { f, x0, x1, H } = G, k = b.k, span = x1 - x0, cx = (x0 + x1) / 2;
  const D = 2.1, Z = 1.3, y0s = H + 0.4, by = y0s + D / 2, top = y0s + D + 0.5;
  const alu = k.alu;
  for (const [x, sg, drop] of legs) {
    const y0 = -x * G.slope - drop;
    b.ballast(f, x, y0, 0, 2.0, 0.6, 2.8);
    b.truss(f.p(x, y0 + 0.6, 0), f.p(x, top, 0), 1.1, alu, f.z, Z, 0.065);
    b.box(f, x, top + 0.04, 0, 1.25, 0.08, Z + 0.15, k.galv, 0, true);
    b.block(f, x, y0 + 0.6, 0, 1.5, 1.4, Z + 0.4, k.accent);
    if (k.night) b.face(f, x, y0 + 1.3, Z / 2 + 0.215, 1.4, 0.5, K.chequer(k.pale, 0.25));
    // Sponsor sleeve on the tower.
    const sp = b.art.sponsors[(sg > 0 ? 1 : 2) % b.art.sponsors.length]!;
    const sl = Math.min(4.2, y0s - y0 - 2.8);
    if (sl > 1.5) {
      const g = new Frame(f.p(x, y0 + 2.4 + sl / 2, Z / 2 + 0.1), f.y, [-f.x[0], 0, -f.x[2]], f.z);
      b.board(g, 0, 0, 0, sl, sl / sp.aspect, sp, 0.06, k.iron, 0.6);
    }
    for (const z of [-0.55, 0.55]) {
      b.t(f.p(x + sg * 0.55, y0s - 2.0, z), f.p(x + sg * 2.6, y0s, z), 0.06, alu, 6);
      b.t(f.p(x + sg * 0.55, y0s - 1.0, z), f.p(x + sg * 1.55, y0s - 1.0, z), 0.04, alu, 4);
    }
    b.beacon(f.p(x, top + 0.08, 0), 0xff8a20, true, 1.4);
    if (b.fine) {
      b.box(f, x - sg * 0.8, y0 + 1.3, -0.7, 0.35, 0.9, 0.6, K.coat(0x8a8c88, 0.6), 0.02, true);
      b.g.sweepTube([f.p(x - sg * 0.8, y0 + 1.7, -0.7), f.p(x - sg * 0.6, y0 + 2.6, -0.6), f.p(x - sg * 0.6, y0s, -0.6)], 0.035, K.rubber(), 4);
    }
  }
  const xl = x0 + 0.55, xr = x1 - 0.55;
  b.truss(f.p(xl, by, 0), f.p(xr, by, 0), Z, alu, UP, D, 0.08);
  const ty = y0s + D;
  b.box(f, cx, ty + 0.07, 0, xr - xl, 0.05, Z - 0.1, K.tread(0x7a7e82), 0, true);
  for (const z of [-Z / 2, Z / 2]) b.guard(f.p(xl + 0.2, ty + 0.1, z), f.p(xr - 0.2, ty + 0.1, z), 1.0);
  const z = Z / 2 + 0.14;
  b.board(f, cx, by, z, bw, bh, b.art.title, 0.1, k.iron, 0.8);
  b.board(f.child(cx, 0, 0, Math.PI), 0, by, z, bw, bh, b.art.title, 0.1, k.iron, 0.35);
  for (const s of [-1, 1]) b.bar(f.p(cx - bw / 2 - 0.1, by + s * (bh / 2 + 0.1), z), f.p(cx + bw / 2 + 0.1, by + s * (bh / 2 + 0.1), z), 0.16, 0.08, k.galv);
  // Floods over the banner.
  const n = Math.max(2, Math.round(bw / 3.2));
  for (let i = 0; i < n; i++) {
    const x = cx + lerp(-bw / 2, bw / 2, (i + 0.5) / n);
    b.t(f.p(x, ty, Z / 2), f.p(x, ty + 0.7, z + 1.0), 0.03, k.iron, 4);
    b.flood(f.child(x, ty + 0.7, z + 1.0, Math.PI), 0, 0, 0, 0.7, 0.9);
  }
  // Light truss hung below.
  const ly = y0s - 0.45, lw = span - 5;
  b.truss(f.p(cx - lw / 2, ly, 0.2), f.p(cx + lw / 2, ly, 0.2), 0.4, k.alu);
  for (let i = 0; i <= 4; i++) { const x = cx + lerp(-lw / 2 + 0.3, lw / 2 - 0.3, i / 4); b.t(f.p(x, ly + 0.2, 0.2), f.p(x, y0s, 0.2), 0.03, k.iron, 3); }
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const x = cx + s * lerp(4.0, lw / 2 - 0.5, i / 2);
    b.flood(f, x, ly - 0.5, 0.2, 0.9, 0.6);
  }
  b.startLights(f, cx, ly - 0.3, 0.3, G.start, 0.9);
}
