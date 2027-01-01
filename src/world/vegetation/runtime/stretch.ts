/** Hero planting inside the Fullerton Road stretch: stand-ins for ordinary species and coexistence with landscaping. Pure. */
import { clearanceBounds, clearanceSpan, inPolygon, type Clearance, type ResolvedPlant, type XZ } from '../core/api';
import { SPECIES, type SpeciesId } from '../core/catalog';
import { heroStandIn } from './hero';

/** The hand-planted zone around Fullerton Road. */
export const STRETCH_ZONE: XZ[] = [[-130, -480], [180, -480], [180, -160], [45, -160], [45, -144], [-30, -144], [-30, -160], [-130, -160]];
export const inStretch = (x: number, z: number) => x > -130 && x < 180 && z > -480 && z < -144 && inPolygon(x, z, STRETCH_ZONE);

const PREFER: Partial<Record<SpeciesId, SpeciesId>> = {
  'rain-tree': 'hero-spreading-tree', banyan: 'hero-spreading-tree', angsana: 'hero-spreading-tree', 'yellow-flame': 'hero-spreading-tree',
  mahogany: 'hero-street-tree', tembusu: 'hero-street-tree', 'sea-almond': 'hero-street-tree', casuarina: 'hero-street-tree', pulai: 'hero-street-tree',
  'trumpet-tree': 'hero-small-tree', gelam: 'hero-small-tree', 'young-street-tree': 'hero-small-tree', bucida: 'hero-small-tree', frangipani: 'hero-small-tree',
  'hedge-low': 'hero-hedge', 'hedge-tall': 'hero-hedge', 'bed-layered': 'hero-bed',
};
const FLOWERING = new Set<string>(['ixora', 'hibiscus', 'bougainvillea', 'heliconia', 'ti-plant']);

/** Which available hero-* model stands in for an ordinary species in the stretch. Palms, drapes and groundcover keep theirs. */
export function stretchStandIn(id: SpeciesId, have: SpeciesId[]): SpeciesId | null {
  const s = SPECIES[id];
  if (s.family === 'hero' || (s.kind !== 'tree' && s.kind !== 'shrub' && s.kind !== 'segment')) return null;
  const p = PREFER[id];
  if (p && have.includes(p)) return p;
  return heroStandIn(id, have, 0);
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Scale and spread that give the stand-in roughly the size asked of the original. */
export function standInFit(from: SpeciesId, to: SpeciesId, scale: number, spread: number): [number, number] {
  const a = SPECIES[from], b = SPECIES[to];
  if (a.kind === 'segment') {
    // Length must be kept so runs still join; height follows only partway.
    const along = (scale * spread * a.length) / b.length;
    const up = clamp((scale * a.height) / b.height, Math.max(0.75, along * 0.85), Math.max(along * 0.85, Math.min(1.3, along * 1.2)));
    return [up, along / up];
  }
  const k = clamp((scale * a.height) / b.height, a.kind === 'tree' ? 0.55 : 0.7, a.kind === 'tree' ? 1.4 : 1.3);
  const w = (scale * spread * a.crown) / (b.crown * k);
  return [k, clamp(w, 0.85, 1.2)];
}

/** Variant of a stand-in: one per run for hedges, and flowering shrubs only where the original flowered. */
export function standInVariant(from: SpeciesId, to: SpeciesId, v: number, n: number, run: number): number {
  if (to === 'hero-hedge') return run % n;
  if (to === 'hero-shrub' && n >= 3) return FLOWERING.has(from) ? 2 : v % 2;
  return v % n;
}

/** Height of the landscaping planted inside an understory clearance that came with it. */
const planted = new WeakMap<Clearance, number>();

/** Remember which clearances of a declaration guard its own planting. */
export function noteLandscaping(clearances: readonly Clearance[], plants: readonly ResolvedPlant[]) {
  for (const c of clearances) {
    if (!c?.corridor || c.affects !== 'understory') continue;
    const [x0, z0, x1, z1] = clearanceBounds(c);
    if (x1 < -130 || x0 > 180 || z1 < -480 || z0 > -144) continue;
    let y = Infinity;
    for (const p of plants) {
      if (p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1 || p.y >= y) continue;
      if (clearanceSpan(c, p.x, p.z)) y = p.y;
    }
    if (y < Infinity) planted.set(c, y);
  }
}

/** Landscaping planted less than this above the ground is on an open verge; higher up it sits in a kerbed bed. */
const KERB = 0.12;

/** True when an authored plant at height y outranks the landscaping behind clearance c. */
export function outranks(c: Clearance, y: number): boolean {
  const at = planted.get(c);
  return at !== undefined && at - y < KERB;
}

/**
 * Clearances around street furniture carry a metre or two of padding meant for generated planting.
 * Hand-placed plants only give way near the object itself. Returns the tighter shape, or null.
 */
export function furnitureCore(c: Clearance): Clearance | null {
  const L = c.corridor, hw = c.halfWidth ?? 0;
  if (!L || L.length !== 2 || L[0].length !== 2 || c.yMin !== undefined || c.yMax !== undefined || c.margin !== undefined) return null;
  if (planted.has(c) || hw < 1 || hw > 4 || !inStretch(L[0][0], L[0][1])) return null;
  if (Math.hypot(L[1][0] - L[0][0], L[1][1] - L[0][1]) > 8) return null;
  return { ...c, halfWidth: Math.max(0.5, hw - 1.2), margin: 0 };
}

/** Footprint radius used to keep landscaping off authored plants. */
export function footprint(id: SpeciesId, scale: number) {
  const s = SPECIES[id];
  return s.kind === 'tree' || s.kind === 'palm' ? Math.max(2.5, s.crown * scale * 0.3) : Math.max(0.8, (s.length || s.crown) * scale * 0.5);
}
