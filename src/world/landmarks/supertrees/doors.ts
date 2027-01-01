// Entrances in the feet of the three large trunks.
import { TILE, tileUv } from './atlas';
import { doorAngle } from './beds';
import type { Emit, P3 } from './mesh';
import { envelopeR, type TreeShape } from './shape';
import type { TreeSite } from './sites';
import type { Mats } from './tree';

/** Half width and height of the opening kept clear of planting. */
export const doorGap = (t: TreeSite): [number, number] => (t.h === 50 ? [1.6, 3.4] : [2.5, 5.6]);
export function nearDoor(t: TreeSite, s: TreeShape, a: number, y: number, pad = 0) {
  if (t.h < 42) return false;
  const [w, h] = doorGap(t), d = a - doorAngle(t);
  return y < h + pad && Math.cos(d) > 0 && Math.abs(Math.sin(d)) * s.foot < w + pad;
}

/** Regions of the signage tiles: [tile, u0, v0, u1, v1] with v up. */
const ART = {
  name: [TILE.signs, 0, 0.58, 0.92, 0.96],
  board: [TILE.signs, 0.01, 0.01, 0.99, 0.49],
  screen: [TILE.panels, 0.01, 0.27, 0.99, 0.99],
  display: [TILE.panels, 0.01, 0.01, 0.99, 0.23],
} as const;

export function buildDoor(e: Emit, M: Mats, t: TreeSite, s: TreeShape) {
  const a = doorAngle(t), r = envelopeR(s, 0.5) + (t.h === 50 ? 0.1 : -0.5);
  const ox = Math.cos(a), oz = -Math.sin(a), rx = -Math.sin(a), rz = -Math.cos(a);
  // x to the right of a visitor facing the door, z outward.
  const at = (x: number, y: number, z: number): P3 => [ox * (r + z) + rx * x, y, oz * (r + z) + rz * x];
  const kit = (fn: Parameters<Emit['kit']>[0], glow = 0.3) => e.kit((k) => k.at(ox * r, 0, oz * r, a + Math.PI / 2, () => fn(k)), 0, glow, 0.9);
  const art = (q: readonly number[], x: number, y: number, z: number, w: number, h: number, glow = 0.6) => {
    e.use(M.art); e.glow = glow;
    const [u0, v0] = tileUv(q[0], q[1], q[2]), [u1, v1] = tileUv(q[0], q[3], q[4]);
    const c = (px: number, py: number, u: number, v: number) => { const p = at(px, py, z); return e.v(p[0], p[1], p[2], ox, 0, oz, u, v); };
    e.quad(c(x - w / 2, y, u0, v0), c(x + w / 2, y, u1, v0), c(x + w / 2, y + h, u1, v1), c(x - w / 2, y + h, u0, v1));
    e.glow = 1;
  };

  if (t.h === 50) {
    // A wide, gently curved glass canopy on dark posts wraps the foot. It is shallower than the real one to stay off the road.
    const R0 = r - 1.2, R1 = 9.0, H = 3.1, half = 0.85;
    const arc = { from: a - half, to: a + half };
    e.use(M.canopyGlass); e.rev([[R1, H + 0.05], [R0, H + 0.25]], 14, arc);
    e.use(M.dark);
    e.rev([[R1, H - 0.12], [R1, H + 0.08]], 14, arc);
    e.rev([[R1 - 0.7, H - 0.2], [R1 - 0.7, H + 0.05]], 14, arc);
    for (let i = 0; i <= 10; i++) {
      const b = a - half + (2 * half * i) / 10, p = (q: number, y: number): P3 => [Math.cos(b) * q, y, -Math.sin(b) * q];
      e.member([p(R0, H + 0.18), p(R1, H)], 0.1, 0.1, 3, 0, 0);
      if (i % 2 === 1) e.member([p(R1 - 0.7, -0.2), p(R1 - 0.7, H)], 0.2, 0.2, 4, 0, 0);
    }
    e.use(M.fitting);
    for (let i = 0; i < 6; i++) { const b = a - 0.7 + i * 0.28; e.rev([[R1 - 0.9, H + 0.02], [R1 - 1.1, H + 0.04]], 1, { from: b, to: b + 0.03 }); }
    kit((k) => {
      // Doorway.
      k.block(M.dark, -0.6, -0.3, -0.6, 2.6, 3.3, 1.4);
      k.block(M.door, -0.6, 0.05, 0.12, 2.0, 2.6, 0.06);
      k.block(M.dark, -0.6, 0.05, 0.16, 0.08, 2.6, 0.06);
      // Counter with a purple front.
      k.block(M.purple, 2.2, 0, 1.0, 3.0, 1.05, 0.6);
      k.block(M.dark, 2.2, 1.05, 1.0, 3.1, 0.05, 0.7);
      // Queue posts and belts.
      for (const [x0, x1, z] of [[-4.2, -1.2, 1.9], [0.4, 4.0, 1.9]]) {
        for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / 3) k.cylinder(M.steel, x, 0, z, 0.03, 0.95, 6);
        k.block(M.purple, (x0 + x1) / 2, 0.86, z, x1 - x0, 0.06, 0.02, { bottom: true });
      }
    });
    art(ART.name, 0, H + 0.1, R1 - r - 0.5, 3.0, 1.24, 1);
    // Display boards either side of the door, following the curve of the trunk.
    for (const d of [0.45, -0.5]) {
      const b = a - d, q = r + 0.6, c = Math.cos(b), sn = -Math.sin(b), tx = -Math.sin(b), tz = -Math.cos(b);
      const [u0, v0] = tileUv(TILE.panels, 0.01, 0.01), [u1, v1] = tileUv(TILE.panels, 0.45, 0.23);
      const v = (x: number, y: number, u: number, w: number) => e.v(c * q + tx * x, y, sn * q + tz * x, c, 0, sn, u, w);
      e.kit((k) => k.block(M.dark, c * (q - 0.06), 1.05, sn * (q - 0.06), 2.5, 1.3, 0.08, { rotY: b + Math.PI / 2, bottom: true }), 0, 0.3, 0.9);
      e.use(M.art); e.glow = 0.5;
      e.quad(v(-1.2, 1.1, u0, v0), v(1.2, 1.1, u1, v0), v(1.2, 2.3, u1, v1), v(-1.2, 2.3, u0, v1));
      e.glow = 1;
    }
    return;
  }

  // Skyway lift: an A-frame of magenta tubes over a floral cut-out screen and a stainless door.
  e.use(M.tube);
  for (const sx of [-1, 1]) {
    e.member([at(sx * 2.3, -0.3, 1.0), at(sx * 2.0, 2.6, 0.9), at(sx * 0.0, 5.3, 0.2)], 0.42, 0.36, 6, 0, 0);
    e.member([at(sx * 2.0, 2.6, 0.9), at(sx * 1.9, 7.5, -0.6)], 0.36, 0.3, 6, 0, 0);
  }
  // Gable of screen.
  e.use(M.art); e.glow = 0.25;
  const [u0, v0] = tileUv(TILE.panels, 0.01, 0.27), [u1, v1] = tileUv(TILE.panels, 0.99, 0.99);
  const g = (x: number, y: number) => { const p = at(x, y, 0.3); return e.v(p[0], p[1], p[2], ox, 0, oz, u0 + ((x + 2.2) / 4.4) * 0.62 * (u1 - u0), v0 + (y / 5.3) * (v1 - v0)); };
  const gl = g(-2.2, 0), gr = g(2.2, 0), tr = g(2.0, 2.6), top = g(0, 5.2), tl = g(-2.0, 2.6);
  e.quad(gl, gr, tr, tl); e.tri(tl, tr, top);
  e.glow = 1;
  kit((k) => {
    k.block(M.dark, 0, 0, 0.32, 1.7, 2.9, 0.08);
    for (const sx of [-1, 1]) k.block(M.steel, sx * 0.3, 0.05, 0.37, 0.58, 2.2, 0.04);
    k.block(M.fitting, 0, 2.55, 0.37, 0.5, 0.1, 0.04);
    k.block(M.kerb, 0, -0.5, 0.9, 4.2, 0.56, 2.4);
    k.block(M.dark, 0, 0, -0.8, 4.2, 2.6, 2.1);
    k.cylinder(M.purple, 1.35, 0, 0.7, 0.2, 1.1, 8);
  });
  art(ART.board, -1.35, 1.5, 0.36, 0.8, 0.4);
}
