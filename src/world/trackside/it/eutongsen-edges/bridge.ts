// The footbridge over Eu Tong Sen Street as photographed (mapillary-1700943635158552): a ribbed concrete fascia under
// a planter trough with spaced shrubs, open railings, a slim dark roof on thin posts and a small clearance sign.
import { G, Rng } from '../../../lookdev/stretch/dress/geo';
import { K } from '../../../lookdev/stretches/merchant/material';
import type { PlantSpec } from '../../../vegetation/core/api';
import type { Span } from './flag';

const CONC = 0xb0aca4, DARK = 0x8e8b84, STEEL = 0x6a6e72, ROOF = 0x5c6064, RAIL = 0x8a867e;

/** Seven-segment strokes for the clearance figure. */
const SEG: Record<string, string> = { '4': 'fgbc', '5': 'afgcd' };
function digit(g: G, ch: string, x: number, y: number, w: number, h: number, z: number) {
  const t = w * 0.22, m = y + h / 2;
  const S: Record<string, [number, number, number, number]> = {
    a: [x, y + h - t, x + w, y + h], g: [x, m - t / 2, x + w, m + t / 2], d: [x, y, x + w, y + t],
    f: [x, m, x + t, y + h], b: [x + w - t, m, x + w, y + h], e: [x, y, x + t, m], c: [x + w - t, y, x + w, m],
  };
  for (const s of SEG[ch] ?? '') g.panel(...S[s]!, z);
}

export function drawBridge(g: G, B: Span, rich: boolean, plants: PlantSpec[]) {
  const { f, L, under, top, hw } = B, rng = new Rng(45);
  const use = (k: number, hex: number, par = 0.7) => g.m(k, hex, 0, par);
  const both = (x0: number, y0: number, x1: number, y1: number, z: number) => { g.panel(x0, y0, x1, y1, z); g.back(x0, y0, x1, y1, z); };
  const lip = top + 0.2, edge = hw + 0.4, railZ = hw - 0.15, roof = top + 2.75;

  g.in(f, () => {
    // Deck slab over a narrower soffit beam.
    use(K.concrete, CONC);
    g.bx(0, under + 0.45, -hw, L, top, hw);
    use(K.concrete, DARK); g.bx(0, under + 0.15, -hw * 0.6, L, under + 0.45, hw * 0.6, 4, 0.8);
    for (const sd of [-1, 1]) {
      const z = (d: number) => sd * d, span = (d0: number, d1: number): [number, number] => (sd > 0 ? [d0, d1] : [-d1, -d0]);
      // Planter trough hung outside the deck, its face ribbed.
      const [z0, z1] = span(hw, edge);
      use(K.concrete, CONC); g.bx(0, under + 0.45, z0, L, lip, z1, 4 | (sd > 0 ? 32 : 16));
      for (const y of [under + 0.62, under + 0.8]) { const [a, b] = span(edge, edge + 0.03); use(K.concrete, DARK); g.bx(0, y, a, L, y + 0.05, b, sd > 0 ? 32 : 16); }
      use(K.flat, 0x3a3028, 1); g.top(0.1, z0 + 0.05, L - 0.1, z1 - 0.05, lip + 0.005);
      use(K.concrete, 0xbab6ae); { const [a, b] = span(edge - 0.08, edge + 0.03); g.bx(0, lip - 0.06, a, L, lip + 0.04, b); }
      // Open railing behind the trough.
      const rz = z(railZ);
      use(K.metal, RAIL);
      g.bx(0, top + 1.12, rz - 0.03, L, top + 1.18, rz + 0.03);
      g.bx(0, top + 0.62, rz - 0.02, L, top + 0.66, rz + 0.02, 8);
      for (let x = 0.1; x < L; x += rich ? 0.16 : 0.32) both(x, top, x + 0.03, top + 1.12, rz);
      for (let x = 0.5; x < L; x += 2.5) g.box(x, top, rz, 0.06, 1.18, 0.06, 12);
    }
    // Slim roof on paired posts.
    const bays = Math.round(L / 5), bay = L / bays;
    use(K.metal, STEEL);
    for (let i = 0; i <= bays; i++) {
      const x = Math.min(L - 0.3, Math.max(0.3, i * bay));
      for (const sd of [-1, 1]) g.box(x, top, sd * (railZ - 0.08), 0.08, roof - top, 0.08, 12);
      g.bx(x - 0.04, roof - 0.12, -hw, x + 0.04, roof, hw, 4);
    }
    use(K.coat, ROOF, 0.6);
    g.bx(0, roof, -hw - 0.15, L, roof + 0.1, hw + 0.15);
    for (const sd of [-1, 1]) g.bx(0, roof - 0.14, sd > 0 ? hw + 0.1 : -hw - 0.17, L, roof + 0.12, sd > 0 ? hw + 0.17 : -hw - 0.1);
    // Piers.
    use(K.concrete, CONC);
    for (const x of B.piers) { g.bx(x - 0.45, -0.5, -0.55, x + 0.45, under + 0.15, 0.55, 12, 0.7); g.bx(x - 0.55, under - 0.4, -hw * 0.8, x + 0.55, under + 0.15, hw * 0.8, 4); }
  });

  // Face seen by drivers: flood lamps on brackets and the clearance sign.
  const face = f.at(B.mid, 0, 0, B.flip ? Math.PI : 0), x0 = B.flip ? B.mid - L : -B.mid, x1 = x0 + L;
  const lamps: number[] = [];
  for (let x = -24; x <= 24; x += 4) if (x > x0 + 2 && x < x1 - 2 && Math.abs(x - 2) > 1) lamps.push(x);
  g.in(face, () => {
    for (const x of lamps) {
      use(K.metal, 0x8d9194); g.bx(x - 0.02, under + 0.7, edge, x + 0.02, under + 0.74, edge + 0.4);
      use(K.coat, 0xa9adb0, 0.5); g.bx(x - 0.16, under + 0.62, edge + 0.36, x + 0.16, under + 0.86, edge + 0.5);
    }
    const sx = 2, sy = under + 0.8, s = 0.45, z = edge + 0.06;
    use(K.metal, 0x6a6e72); g.bx(sx - s, sy - s, edge, sx + s, sy + s, z);
    use(K.flat, 0xd8d8d2, 0.6); g.panel(sx - s, sy - s, sx + s, sy + s, z + 0.005);
    use(K.flat, 0xb02a28, 0.6); g.disc(sx, sy, z + 0.01, s * 0.94, 24);
    use(K.flat, 0xdcdcd6, 0.6); g.disc(sx, sy, z + 0.015, s * 0.74, 24);
    use(K.flat, 0x1c1c1c, 0.6);
    const zf = z + 0.02;
    g.tri([sx - 0.09, sy + 0.27, zf], [sx, sy + 0.17, zf], [sx + 0.09, sy + 0.27, zf]);
    g.tri([sx - 0.09, sy - 0.27, zf], [sx + 0.09, sy - 0.27, zf], [sx, sy - 0.17, zf]);
    digit(g, '4', sx - 0.2, sy - 0.1, 0.11, 0.2, zf);
    g.panel(sx - 0.06, sy - 0.1, sx - 0.03, sy - 0.07, zf);
    digit(g, '5', sx, sy - 0.1, 0.11, 0.2, zf);
    for (const d of [0.14, 0.19, 0.24]) g.panel(sx + d, sy - 0.1, sx + d + 0.025, sy + 0.02, zf);
    g.panel(sx + 0.14, sy, sx + 0.265, sy + 0.025, zf);
  });

  // Shrubs in spaced clumps along the trough drivers see.
  const front = B.flip ? -1 : 1;
  for (let x = 2 + rng.r(0, 1); x < L - 1.5; x += rng.r(3.0, 4.6)) {
    const k = rng.next(), sp = k < 0.4 ? 'hero-shrub' : k < 0.65 ? 'bougainvillea' : 'broadleaf-cluster';
    plants.push({ species: sp, position: f.p(x, lip - 0.08, front * (hw + 0.25)), height: rng.r(0.75, 1.1), crown: rng.r(1.4, 2.0), variant: sp === 'hero-shrub' ? rng.i(2) : 0 });
  }
}
