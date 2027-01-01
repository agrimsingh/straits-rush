/** Synthetic plantings for the sandbox and ?vegtest=1. */
import { pickSpecies } from '../core/api';
import { Rng } from '../core/build';
import { SPECIES, type SpeciesId } from '../core/catalog';
import type { PlantInstance } from '../core/placement';

/**
 * Dense park crossed by a north–south lane through (cx, cz). Near the lane understory and trees
 * are dense; farther out only trees and palms continue to `extent`.
 */
export function forest(cx: number, y: number, cz: number, extent: number, pick: (id: SpeciesId) => SpeciesId | null, seed = 7): PlantInstance[] {
  const r = new Rng(seed), out: PlantInstance[] = [];
  const put = (id: SpeciesId, x: number, z: number, o: Partial<PlantInstance> = {}) => {
    const s = pick(id);
    if (!s) return;
    const rank = r.next();
    out.push({ species: s, x: cx + x, y, z: cz + z, heading: r.range(0, Math.PI * 2), scale: r.range(0.85, 1.2), spread: r.range(0.92, 1.08), variant: r.int(SPECIES[s].variants), seed: r.int(64), flags: 0, rank: rank < 0.45 ? 0 : rank < 0.7 ? 1 : rank < 0.88 ? 2 : 3, ...o });
  };
  // Avenue.
  for (let z = -400; z < 200; z += 22) for (const side of [-1, 1]) put(z > -120 ? 'rain-tree' : 'royal-palm', side * 13, z + r.range(-2, 2), { rank: 0 });
  for (let z = -300; z < 150; z += 3) for (const side of [-1, 1]) put('hedge-low', side * 8.6, z, { heading: Math.PI / 2, scale: 1, spread: 1, rank: 0 });
  for (let z = -300; z < 150; z += 1.6) for (const side of [-1, 1]) put(pickSpecies('mix-shrub', r.next()), side * r.range(10, 20), z + r.next());
  // Clumpy park.
  const clump = (x: number, z: number) => 0.55 + 0.3 * Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.013) + 0.2 * Math.sin(x * 0.031 + z * 0.023);
  const near = Math.min(extent, 450);
  for (let x = -near; x < near; x += 11) for (let z = -near; z < near; z += 11) {
    const px = x + r.range(0, 11), pz = z + r.range(0, 11);
    if (Math.abs(px) < 18 || !r.chance(clump(px, pz))) continue;
    put(pickSpecies(r.chance(0.75) ? 'mix-canopy' : r.chance(0.5) ? 'mix-palm' : 'mix-garden-tree', r.next()), px, pz);
    for (let k = 0; k < 4; k++) if (Math.hypot(px, pz) < 260) put(pickSpecies(r.chance(0.7) ? 'mix-tropical' : 'mix-flowering', r.next()), px + r.range(-6, 6), pz + r.range(-6, 6));
  }
  for (let x = -extent; x < extent; x += 24) for (let z = -extent; z < extent; z += 24) {
    if (Math.abs(x) < near && Math.abs(z) < near) continue;
    const px = x + r.range(0, 24), pz = z + r.range(0, 24);
    if (r.chance(clump(px * 0.5, pz * 0.5) * 0.45)) put(pickSpecies(r.chance(0.85) ? 'mix-canopy' : 'mix-palm', r.next()), px, pz);
  }
  return out;
}
