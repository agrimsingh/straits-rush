import type * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../core/world-types';
import type { Track } from '../../../sim/track';
import { buildDressing, type Dressed } from './dress/build';
import { buildGarden, type Garden } from './nature/garden';
import { GARDEN_TRACK, SYSTEM } from './plan';

export interface Stretch { stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }


/** Dressing goes first, so the circuit kit keeps clear of the trunks the planting then regrows. */
export async function buildStretch(ctx: WorldContext, race: RaceSession, t: Track): Promise<Stretch> {
  const failed: string[] = [];
  const soft = <T>(what: string, p: Promise<T | null>) => p.catch((e) => { console.warn(`[${SYSTEM}] ${what} disabled:`, e); failed.push(`${what}: ${e}`); return null; });
  const dress: Dressed | null = t.data.id === GARDEN_TRACK ? null : await soft('dressing', buildDressing(race, ctx, t));
  const garden: Garden | null = t.data.id === GARDEN_TRACK || dress?.share.regrow ? await soft('planting', buildGarden(ctx, race, t, dress?.share)) : null;
  return {
    stats: { dress: dress?.stats, nature: garden?.stats, failed },
    update(cam) { dress?.update(); garden?.update(cam); },
    dispose() { garden?.dispose(); dress?.dispose(); },
  };
}
