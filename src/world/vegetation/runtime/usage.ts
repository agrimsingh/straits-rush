/** Which species and variants the city can show. Pure. */
import { MIXES } from '../core/api';
import { SPECIES, SPECIES_IDS, type SpeciesId } from '../core/catalog';
import type { SpeciesDef } from '../core/model';
import { resolveSpecies } from './species';

/** Highest variant index planted per catalog species, or -1 when absent. */
export function plantedVariants(d: { n: number; sp: ArrayLike<number>; variant: ArrayLike<number> }): Int16Array {
  const top = new Int16Array(SPECIES_IDS.length).fill(-1);
  for (let i = 0; i < d.n; i++) if (d.variant[i] > top[d.sp[i]]) top[d.sp[i]] = d.variant[i];
  return top;
}

/**
 * Number of leading variants to load per species; 0 skips it. Species that callers may plant later
 * keep at least their catalog variants. `top` is from `plantedVariants`.
 */
export function neededVariants(defs: SpeciesDef[], top: ArrayLike<number>, callers: Iterable<string>): Map<string, number> {
  const have = new Map(defs.map((d) => [d.id as string, d]));
  const later = new Set<string>(callers);
  for (const m of Object.values(MIXES)) for (const [id] of m) later.add(id);
  const out = new Map<string, number>(defs.map((d) => [d.id, 0]));
  SPECIES_IDS.forEach((id, i) => {
    const called = later.has(id);
    if (top[i] < 0 && !called) return;
    const s = resolveSpecies(id, have);
    if (!s) return;
    const n = have.get(s)!.variantCount;
    // Dropping trailing variants only keeps the mapping while every used index is below the count.
    const want = Math.max(top[i] + 1, called ? SPECIES[id].variants : 0, 1);
    out.set(s, Math.max(out.get(s)!, Math.min(n, want)));
  });
  // hero-* models stand in for other species and are few; keep them whole.
  for (const d of defs) if (SPECIES[d.id as SpeciesId].family === 'hero') out.set(d.id, d.variantCount);
  return out;
}
