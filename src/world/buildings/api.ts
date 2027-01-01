// Public, Node-safe API of the procedural buildings layer.
import { assetIO } from '../../core/assets-io';
import { maskApplies } from '../../core/masks';
import type { Exclusion } from '../../core/masks';
import type { CityFile } from './core/data';
import { BuildingIndex } from './core/index-impl';
import type { Clearance, ExclusionSpec } from './core/index-impl';
import type { Vec2 } from './core/types';
import { OVERRIDES, REGISTRY } from './registry';

export { BuildingIndex };
export type { OpenMode, HideCollider, BuildingInfo, BuildingOverrideState, Clearance, ExclusionSpec, Collider, Arcade } from './core/index-impl';
export type { Anchor, Door, Frontage, FrontageId, FrontageKind, DoorId, BuildingId, KitId, LightEmitter, Names, NameSource, Vec2, Vec3 } from './core/types';

export const CITY_ASSET = 'buildings/city.json';
type Sampler = (x: number, z: number) => number;
let sampler: Sampler | null = null;
let loading: Promise<BuildingIndex> | null = null;
let current: BuildingIndex | null = null;

/** Must be called before the index loads. Without it the baked ground heights are used. */
export function setGroundSampler(fn: Sampler | null) { sampler = fn; }
export function createBuildingIndex(file: CityFile, ground: Sampler | null = sampler) { return new BuildingIndex(file, REGISTRY, OVERRIDES, ground); }
export function loadBuildingIndex(): Promise<BuildingIndex> {
  return (loading ??= assetIO.json<CityFile>(CITY_ASSET).then((f) => (current = createBuildingIndex(f))));
}
/** The shared index once loaded. */
export const getBuildingIndex = () => current;

/** Apply engine masks (landmarks, races) to the index. */
export function applyMasks(index: BuildingIndex, masks: readonly Exclusion[]) {
  const ex: ExclusionSpec[] = [], cl: Clearance[] = [];
  masks.forEach((m, i) => {
    const passage = m.appliesTo.includes('building-cut');
    if (m.appliesTo.includes('building-arcade')) {
      const w = m.flags?.map((f) => /^arcade:([\d.]+)$/.exec(f)).find(Boolean);
      cl.push({ id: `${m.owner}:${i}`, polygon: m.ring?.length ? m.ring.map((q) => [q[0], q[1]] as Vec2) : undefined, path: m.corridor?.path.map((q) => [q[0], q[1]] as Vec2), halfWidth: m.corridor?.halfWidth, mode: 'arcade', width: w ? Number(w[1]) : undefined });
      return;
    }
    if (!passage && !maskApplies(m, 'buildings')) return;
    if (m.flags?.includes('landmark')) { ex.push({ id: `${m.owner}:${i}`, replaces: m.replaces, polygons: m.ring?.length ? [m.ring.map((q) => [q[0], q[1]] as Vec2)] : [] }); return; }
    const cut = passage || !!m.flags?.includes('cut') || (m.maxY !== undefined && !m.flags?.includes('hide'));
    const id = `${m.owner}:${i}`;
    const ring = m.ring?.length ? (m.ring.map((q) => [q[0], q[1]]) as Vec2[]) : undefined;
    if (m.replaces?.length) ex.push({ id, replaces: m.replaces });
    if (cut || m.corridor || m.flags?.includes('clear')) cl.push({ id, polygon: ring, path: m.corridor?.path.map((q) => [q[0], q[1]] as Vec2), halfWidth: m.corridor?.halfWidth, minY: m.minY, maxY: m.maxY, mode: cut ? 'cut' : 'hide' });
    else if (ring) ex.push({ id, polygons: [ring] });
  });
  index.setExclusions('engine', ex);
  index.setClearances('engine:', cl);
}
