/** Discovery of species generators. Safe in workers and Node. */
import { SPECIES, isSpecies, type SpeciesId } from '../core/catalog';
import type { SpeciesDef } from '../core/model';
import { testSpecies } from './testplants';

const mods = import.meta.glob<{ species?: SpeciesDef[] }>('../species/*/index.ts');

/** The definition each hero rebuild replaced, kept for when the rebuild's assets are missing. */
const replaced = new WeakMap<SpeciesDef, SpeciesDef>();
export const fallbackOf = (d: SpeciesDef): SpeciesDef | undefined => replaced.get(d);

/** Whether overriding definitions apply. `?veggrown=0` turns them off. */
export const overrides = { on: typeof location === 'undefined' || new URLSearchParams(location.search).get('veggrown') !== '0' };

export async function discoverSpecies(test: boolean, legacy = false, level = 1): Promise<Map<string, SpeciesDef>> {
  const keys = Object.keys(mods).sort();
  const res = await Promise.allSettled(keys.map((k) => mods[k]()));
  const all: SpeciesDef[] = [];
  res.forEach((r, i) => {
    if (r.status === 'rejected') { console.debug(`[vegetation] ${keys[i]} failed to load`, r.reason); return; }
    all.push(...(r.value.species ?? []).filter((d) => overrides.on || !d.override));
  });
  const out = pickDefs(all, legacy, level);
  if (test) for (const d of testSpecies) if (!out.has(d.id)) out.set(d.id, d);
  return out;
}

/** One definition per id. With `legacy`, rebuilds that replaced an older definition are left out. */
export function pickDefs(all: SpeciesDef[], legacy = false, level = 1): Map<string, SpeciesDef> {
  const rank = (d: SpeciesDef) => d.minLevel ?? 0;
  const order = (d: SpeciesDef) => rank(d) + (d.override ? 100 : 0);
  const richer = all.filter((d) => d?.hero && rank(d) > 0 && rank(d) <= level).sort((a, b) => order(a) - order(b));
  const out = new Map<string, SpeciesDef>();
  const old = new Map<string, SpeciesDef>();
  {
    for (const d of all) {
      if (!d || !isSpecies(d.id) || !(d.variantCount > 0) || (d.hero && rank(d) > 0)) continue;
      // A hero rebuild takes precedence, then a baked model over a generated one.
      if (!d.hero && !(old.get(d.id)?.baked && !d.baked)) old.set(d.id, d);
      const prev = out.get(d.id);
      if (prev?.hero && !d.hero) continue;
      if (prev?.baked && !d.baked && !d.hero) continue;
      out.set(d.id, d);
    }
  }
  for (const [id, d] of out) {
    const o = d.hero ? old.get(id) : undefined;
    if (!o) continue;
    replaced.set(d, o);
    if (legacy) out.set(id, o);
  }
  if (!legacy) for (const d of richer) {
    if (!isSpecies(d.id) || !(d.variantCount > 0)) continue;
    const below = out.get(d.id);
    if (below) replaced.set(d, below);
    out.set(d.id, d);
  }
  return out;
}

/**
 * Which available species stands in for `id`. Follows the catalog fallback chain; with test
 * content enabled any missing species borrows the nearest-sized one of the same kind.
 */
export function resolveSpecies(id: SpeciesId, have: { has(id: string): boolean }, loose = false): SpeciesId | null {
  const seen = new Set<string>();
  for (let s: string | undefined = id; s && isSpecies(s) && !seen.has(s); s = SPECIES[s].fallback) {
    if (have.has(s)) return s;
    seen.add(s);
  }
  if (!loose) return null;
  const me = SPECIES[id];
  let best: SpeciesId | null = null, score = Infinity;
  for (const o of Object.values(SPECIES)) {
    if (o.kind !== me.kind || !have.has(o.id)) continue;
    const d = Math.abs(Math.log(o.height / me.height)) + Math.abs(Math.log(o.crown / me.crown));
    if (d < score) { score = d; best = o.id; }
  }
  return best;
}
