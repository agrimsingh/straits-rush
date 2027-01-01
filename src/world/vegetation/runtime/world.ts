/** Node-safe vegetation world state shared by the data module and the render system. */
import { readPacked } from './derived';
import type { WorldShared } from '../../../sim/world';
import { query } from '../core/api';
import { FLAG_ABSOLUTE_Y, decodeGround, decodePlants, groundPath, plantsPath, type GroundRaster, type PlantTile } from '../core/placement';
import { INFO, VegField } from './field';
import { discoverSpecies, resolveSpecies } from './species';
import { createService, safeDecl, type FramedDecl, type VegetationService } from './service';

export type { VegetationService };


async function loadGround(): Promise<GroundRaster | null> {
  const g = await readPacked(groundPath);
  try { return g ? decodeGround(g) : null; } catch (e) { console.debug('[vegetation] bad ground file', e); return null; }
}

export async function loadPlacement(): Promise<{ tiles: PlantTile[] }> {
  const p = await readPacked(plantsPath);
  try { return { tiles: p ? decodePlants(p).tiles : [] }; } catch (e) { console.debug('[vegetation] bad plants file', e); return { tiles: [] }; }
}

interface RoadSurfaces { surfaceKind?(x: number, z: number, y?: number): string | null }
const CARRIAGEWAY = new Set(['road', 'junction', 'water']);

/** Drop baked plants that the live road network puts on a carriageway or in water. */
export function offRoad(t: PlantTile, roads: RoadSurfaces | undefined, terrain?: ((x: number, z: number) => number) | null): PlantTile {
  if (!roads?.surfaceKind) return t;
  let n = 0;
  const cols = [t.species, t.x, t.y, t.z, t.heading, t.scale, t.spread, t.variant, t.seed, t.flags, t.rank] as { [i: number]: number }[];
  for (let i = 0; i < t.count; i++) {
    if (!(t.flags[i] & FLAG_ABSOLUTE_Y)) {
      const y = terrain ? terrain(t.x[i], t.z[i]) : t.y[i];
      if (CARRIAGEWAY.has(roads.surfaceKind(t.x[i], t.z[i], y) ?? '')) continue;
    }
    if (n !== i) for (const c of cols) c[n] = c[i];
    n++;
  }
  t.count = n;
  return t;
}

const declared = new WeakSet<object>();
/** Apply a declarative planting block (or a list of them) once per source object. */
export function applyDecl(d: FramedDecl | FramedDecl[] | undefined | null) {
  if (!d || typeof d !== 'object') return;
  if (Array.isArray(d)) { d.forEach(applyDecl); return; }
  if (declared.has(d)) return;
  declared.add(d);
  safeDecl(d);
}

export function applyWorldDecls(w: WorldShared) {
  for (const m of w.meta.values()) if (m?.vegetation) applyDecl(m.vegetation);
}

export interface VegWorld { field: VegField; service: VegetationService; hasData: boolean }
let shared: Promise<VegWorld> | null = null;
export const service = createService();

export function vegWorld(w: WorldShared): Promise<VegWorld> {
  if (!w.services.has('vegetation')) w.services.set('vegetation', service);
  return (shared ??= (async () => {
    const { tiles } = await loadPlacement();
    const field = new VegField({ masks: w.masks, terrain: () => w.terrain });
    // Plants without a model are invisible, so they must not collide or shade either.
    const defs = await discoverSpecies(false);
    field.drawn = Uint8Array.from(INFO, (s) => (resolveSpecies(s.id, defs) ? 1 : 0));
    applyWorldDecls(w);
    const roads = w.services.get('roads') as RoadSurfaces | undefined;
    field.setCity(tiles.map((t) => offRoad(t, roads, w.terrain)), null);
    field.deferGround(loadGround);
    // Optional surface lookup so near-field grass can stop at live path and kerb edges.
    if (roads?.surfaceKind) {
      const kind = roads.surfaceKind.bind(roads);
      Object.assign(field.source, { surface: (x: number, z: number, y: number) => (field.hidesGrass(x, z) ? 'cleared' : field.grassSurface(x, y, z, kind)) });
    }
    query.current = field;
    w.colliders.add(field.collider);
    w.services.set('vegetation', service);
    return { field, service, hasData: tiles.length > 0 };
  })());
}
