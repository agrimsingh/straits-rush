/**
 * Pure, Node-safe city data for gameplay: masks, colliders, ground height and shared lookups.
 * Contribute with `src/**\/*.world.ts` (default export WorldData) or landmark `meta.ts`.
 * Call `await loadWorld()` before relying on it.
 */
import { bootTrace } from '../core/bootTrace';
import { phoneSkipsWorld } from '../phone/mode';
import { Exclusions, type MaskDef } from '../core/masks';
import { PLAY_AREA, unionRect, type Rect2, type Ring } from '../core/geo';
import type { CollisionProvider } from './trackTypes';

export interface WorldData {
  id: string;
  /** Lower loads first. Providers of services others read go early. */
  order?: number;
  stub?: boolean;
  /** Awaited before any visual system or race starts. Load assets with `assetIO` from core/assets-io. */
  load?(w: WorldShared): void | Promise<void>;
  /** Area this content covers; widens world.bounds. */
  bounds?: Rect2;
  masks?: MaskDef[];
  colliders?: CollisionProvider[];
  /** Anything, e.g. named paths and anchors. */
  meta?: Record<string, any>;
}

export interface LandmarkMeta {
  id?: string;
  footprint?: Ring[];
  excludes?: string[];
  replaces?: string[];
  masks?: MaskDef[];
  collisions?: CollisionProvider[];
  [k: string]: any;
}

export const LANDMARK_EXCLUDES = ['buildings', 'vegetation', 'props'];

export class WorldShared {
  readonly masks = new Exclusions();
  readonly colliders = new Set<CollisionProvider>();
  /** Shared lookups such as 'laneGraph', 'signals', 'terrain'. */
  readonly services = new Map<string, any>();
  /** metadata by contributor id */
  readonly meta = new Map<string, Record<string, any>>();
  entries: WorldData[] = [];
  /** Terrain height in metres. Until the terrain owner assigns `terrain`, street level is assumed at 4. */
  terrain: ((x: number, z: number) => number) | null = null;
  groundHeight(x: number, z: number) { return this.terrain ? this.terrain(x, z) : 4; }
  clock = 0;
  /** Current playable extent. Starts at PLAY_AREA and grows as content providers call extendBounds. */
  bounds: Rect2 = { ...PLAY_AREA };
  extendBounds(r: Rect2) { this.bounds = unionRect(this.bounds, r); }
  addMasks(owner: string, m: LandmarkMeta) {
    const t = m.excludes ?? LANDMARK_EXCLUDES;
    for (const ring of m.footprint ?? []) this.masks.addMask(owner, { ring, appliesTo: t });
    if (m.replaces?.length) this.masks.addMask(owner, { replaces: m.replaces, appliesTo: t });
    for (const k of m.masks ?? []) this.masks.addMask(owner, { appliesTo: t, ...k });
    for (const c of m.collisions ?? []) this.colliders.add(c);
  }
}
export const world = new WorldShared();

const dataMods = import.meta.glob<{ default?: WorldData | WorldData[] }>('../**/*.world.ts', { eager: true });
const metaMods = import.meta.glob<{ default?: LandmarkMeta }>('../world/landmarks/[!_]*/meta.ts', { eager: true });

let loading: Promise<WorldShared> | null = null;
export function loadWorld(onError: (id: string, e: unknown) => void = (id, e) => console.error(`[world] ${id}`, e)): Promise<WorldShared> {
  return (loading ??= (async () => {
    for (const k of Object.keys(metaMods).sort()) {
      const m = metaMods[k].default;
      if (!m || typeof m !== 'object' || !(m.footprint || m.masks || m.replaces || m.collisions)) continue;
      const id = m.id ?? k.split('/')[3];
      world.addMasks(id, m); world.meta.set(id, m);
    }
    const list = Object.keys(dataMods).sort().flatMap((k) => [dataMods[k].default ?? []].flat());
    world.entries = list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    for (const e of list) {
      if (phoneSkipsWorld(e.id)) continue;
      try { await bootTrace.span(`world:${e.id}`, () => e.load?.(world)); } catch (err) { onError(e.id, err); continue; }
      if (e.bounds) world.extendBounds(e.bounds);
      world.addMasks(e.id, { masks: e.masks, collisions: e.colliders });
      if (e.meta) world.meta.set(e.id, e.meta);
    }
    return world;
  })());
}

/** Shared gameplay clock in seconds for signals, trains and doors. */
export const worldClock = () => world.clock;
