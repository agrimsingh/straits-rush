// Foliage cards of the garden and glazing pass: shrub masses under the wings and on the sky terraces.
import { type MeshBuilder, type Surface } from '../_kit/kit';
import { MASSES } from './parkroyal-geo-garden';
import { gardenMass } from './parkroyal-mat-leaves';

/** A card centred at (x, y, z) facing (nx, nz), bowed outward by `bow`. */
function card(b: MeshBuilder, s: Surface, x: number, y: number, z: number, nx: number, nz: number, hw: number, hh: number, seed: number, shade: number, bow: number, n: number) {
  // Tangent runs to the viewer's right.
  const tx = nz, tz = -nx;
  b.shade({ phase: seed, glow: 0.4, tint: [hw / 8, hh / 8, shade] }, () => {
    b.begin(s);
    const ids: number[] = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const u = (i / n) * 2 - 1, v = (j / n) * 2 - 1;
      const o = bow * (1 - 0.5 * (u * u + v * v));
      ids.push(b.vert(x + tx * u * hw + nx * o, y + v * hh, z + tz * u * hw + nz * o, nx + tx * u * 0.4, v * 0.3, nz + tz * u * 0.4, u * hw, v * hh));
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const A = ids[j * (n + 1) + i], B = A + 1, C = A + n + 1, D = C + 1;
      b.tri(A, B, D); b.tri(A, D, C);
    }
  });
}

export function gardenCards(b: MeshBuilder) {
  if (b.lod > 1) return;
  MASSES.forEach((m, i) => {
    if (!b.near && i % 2) return;
    const nx = Math.sin(m.a), nz = -Math.cos(m.a);
    card(b, gardenMass, m.x, m.y + m.h / 2 - 0.2, m.z, nx, nz, m.w / 2, m.h / 2, m.seed, m.shade, 0.5, b.near ? 2 : 1);
    if (b.near) card(b, gardenMass, m.x, m.y + m.h * 0.45 - 0.2, m.z, nx * 0.5 + nz * 0.87, nz * 0.5 - nx * 0.87, m.w * 0.4, m.h * 0.45, m.seed + 3, m.shade * 0.9, 0.3, 1);
  });
}
