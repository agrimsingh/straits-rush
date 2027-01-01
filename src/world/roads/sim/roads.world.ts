import type { Vec3 } from '../../../core/math';
import type { CollisionProvider, WallHit } from '../../../sim/trackTypes';
import { worldClock, type WorldData, type WorldShared } from '../../../sim/world';
import { Clearance } from '../kit/clearance';
import { clearanceFromMasks } from '../runtime/masks';
import { loadRoads, type Roads } from './api';

/** Layers whose colliders ship in the precomputed side file. */
const LAYERS = new Set(['ground', 'surface', 'markings', 'structures', 'signals', 'furniture']);

export function registerRoads(w: WorldShared, roads: Roads) {
  if (w.terrain) roads.setBaseTerrain(w.terrain);
  w.terrain = (x, z) => roads.groundHeight(x, z);
  const C = () => roads.collision;
  const others = () => [...w.colliders].filter((c) => c !== provider && c.exclusiveAt);
  let excl: CollisionProvider[] = [], seen = -1;
  /** Yield inside another provider's exclusive volume (stairs, interiors below terrain). */
  const yielded = (p: Vec3) => {
    if (seen !== w.colliders.size) { excl = others(); seen = w.colliders.size; }
    for (let i = 0; i < excl.length; i++) if (excl[i].exclusiveAt!(p)) return true;
    return false;
  };
  const provider: CollisionProvider & { wallsAt(p: Vec3, r: number): WallHit[] } = { id: 'roads', wallsAt: (p, r) => (yielded(p) ? [] : C().wallsAt(p, r)), base: true, inRaces: false, groundAt: (p, s) => (yielded(p) ? null : C().groundAt(p, s)), wallAt: (p, r) => (yielded(p) ? null : C().wallAt(p, r)), exclusiveAt: (p) => !yielded(p) && C().exclusiveAt(p), respawnNear: (p) => C().respawnNear!(p) };
  w.colliders.add(provider);
  w.services.set('roads', roads);
  // Built on first access so that modes that never read them skip the cost.
  const lazy = <T extends object>(get: () => T): T => new Proxy({} as T, {
    get: (_t, k) => { const o = get(), v = Reflect.get(o, k, o); return typeof v === 'function' && k !== 'constructor' ? v.bind(o) : v; },
    has: (_t, k) => k in get(),
  });
  w.services.set('laneGraph', lazy(() => roads.laneGraph));
  w.services.set('signals', roads.signals);
}

export default {
  id: 'roads',
  order: -10,
  async load(w) {
    const roads = await loadRoads();
    if (!roads) return;
    roads.setClock(worldClock);
    roads.prepareCollision(() => {
      const clear = new Clearance(clearanceFromMasks(w.masks.all().filter((m) => !m.owner.startsWith('track:'))));
      return {
          allow: clear.empty ? undefined : (x, z, y, kind) => !LAYERS.has(kind) || !clear.blocked('props', x, z, 0, y, y + 1),
      };
    });
    registerRoads(w, roads);
  },
} satisfies WorldData;
