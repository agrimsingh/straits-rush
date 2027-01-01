// Public, Node-safe entry for other teams: gameplay data for every landmark in world coordinates.
// Also available after loadWorld() as world.services.get('landmarks').
import type { EngineMeta } from './meta';
import { setGate } from './collision';
import { pointInRing, type Anchor, type AnchorKind, type LandmarkPath, type MetaView, type PathKind, type WorldLandmarkMeta } from './pure';

export type { InteriorVolume, Anchor, AnchorKind, Collider, DeckSurface, LandmarkPath, PathKind, Vec2, Vec3, WorldLandmarkMeta } from './pure';
export { deckHeight, headingFromBearing, pointInRing } from './pure';

const mods = import.meta.glob<{ default?: EngineMeta }>('../[!_]*/meta.ts', { eager: true });
const all: EngineMeta[] = Object.keys(mods).sort().map((k) => mods[k].default).filter((m): m is EngineMeta => !!m?.world);
const byId = new Map(all.map((m) => [m.id, m]));

export interface LandmarkIndex {
  /** World-space data. Vec3 here is [x, y, z]; Vec2 is [x, z]. */
  list(): WorldLandmarkMeta[];
  get(id: string): WorldLandmarkMeta | undefined;
  near(x: number, z: number, radius: number): WorldLandmarkMeta[];
  paths(kind?: PathKind): (LandmarkPath & { landmark: string })[];
  anchors(kind?: AnchorKind): (Anchor & { landmark: string })[];
  /** Geo building/bridge ids replaced by landmarks. */
  replaced(): Set<string>;
  /** Id of the landmark whose building exclusion contains the point. */
  at(x: number, z: number): string | null;
  views(id: string): Record<string, MetaView>;
  /** Disable (open=true) colliders tagged with this gate, usually an InteriorVolume id. */
  setInteriorOpen(id: string, gate: string, open: boolean): void;
}

export const landmarkIndex: LandmarkIndex = {
  list: () => all.map((m) => m.world),
  get: (id) => byId.get(id)?.world,
  near: (x, z, r) => all.map((m) => m.world).filter((w) => Math.hypot(w.bounds.center[0] - x, w.bounds.center[2] - z) - w.bounds.radius < r),
  paths: (k) => all.flatMap((m) => m.world.paths.filter((p) => !k || p.kind === k).map((p) => ({ ...p, landmark: m.id }))),
  anchors: (k) => all.flatMap((m) => m.world.anchors.filter((a) => !k || a.kind === k).map((a) => ({ ...a, landmark: m.id }))),
  replaced: () => new Set(all.flatMap((m) => m.replaces)),
  at(x, z) {
    for (const m of all) for (const e of m.world.exclusion) if (e.layers?.includes('buildings') && pointInRing(x, z, e.ring)) return m.id;
    return null;
  },
  views: (id) => byId.get(id)?.views ?? {},
  setInteriorOpen: setGate,
};
export const authoredMetas = (): readonly EngineMeta[] => all;
