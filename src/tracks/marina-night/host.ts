// Connects the marina dressing to the city around it.
import { Group } from 'three';
import type { ModuleInstance, RaceSession, WorldContext } from '../../core/world-types';
import { budgetTier } from '../../perf/budgets';
import { trackOf } from '../../sim/track';
import { SPAN, reserve } from '../../world/lookdev/stretches/esplanade/plan';
import { prepare as prepareRaffles } from '../../world/lookdev/stretches/raffles/plan';
import { tracksideView } from '../../world/trackside';
import type { DressingMeta, TracksideHost } from '../../world/trackside/types';
import { plant, trunksNear } from '../../world/vegetation/api';
import { FENCED } from './circuit';
import { dressMarina, dressingFor, type Dressed } from './setpieces';
import { buildLand } from './standin-land';

interface RoadsLike {
  surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string; grade?: string } | null;
  featuresNear?(x: number, z: number, r: number, kind?: string): { kind: string }[];
  gantries?(): { x: number; z: number }[];
}
const FURNITURE = new Set(['barrierGate', 'bench', 'bikeParking', 'bin', 'bollard', 'busStop', 'cabinet', 'camera', 'drinkingFountain', 'erp', 'gantry', 'guardRail', 'hydrant', 'lamp', 'lift', 'linkway', 'mirror', 'mrtEntrance', 'postBox', 'retainingWall', 'sign', 'taxiStand']);
const OWNER = 'track:marina-night:dressing';

export async function build(race: RaceSession, ctx: WorldContext) {
  const roads = ctx.world.services.get('roads') as RoadsLike | undefined;
  const over = roads?.gantries?.() ?? [];
  const tier = budgetTier(ctx.quality);
  let d: Dressed | null = null, host: TracksideHost | undefined;
  const authored = trackOf(race.track)?.data.meta?.dressing as DressingMeta | undefined;
  const base = dressingFor(authored), dressing = await reserve(ctx, base);
  const raffles = await prepareRaffles(ctx, authored, dressing);
  const yieldLight: [number, number][] = [...(dressing !== base ? [[SPAN.s0, SPAN.s1] as [number, number]] : []), ...(raffles ? [raffles.span] : [])];
  return tracksideView({
    theme: 'night-circuit',
    crowd: 'host',
    walledSpans: FENCED,
    dressing: raffles?.meta ?? dressing,
    dress(c) {
      host = c.opts.host;
      d = dressMarina(c, {
        yieldLight,
        rich: tier === 'high' || tier === 'ultra' || tier === 'cinematic',
        surface: roads?.surfaceAt ? (x, z, y) => roads.surfaceAt!(x, z, y) : undefined,
        tree: (x, z, r) => trunksNear(x, z, r).length > 0,
        furniture: roads?.featuresNear ? (x, z, r) => roads.featuresNear!(x, z, r).some((f) => FURNITURE.has(f.kind)) : undefined,
        junction: roads?.featuresNear ? (x, z, r) => roads.featuresNear!(x, z, r, 'yellowBox').length > 0 : undefined,
        overhead: (x, z, r) => over.some((o) => Math.hypot(o.x - x, o.z - z) < r),
      });
      raffles?.dress(c, (x, z, r) => trunksNear(x, z, r).length > 0);
    },
    extra: () => attach(ctx, d, host),
  }).build!(race, ctx);
}

function attach(ctx: WorldContext, d: Dressed | null, host?: TracksideHost): ModuleInstance {
  const unlit = d?.spill.length ? host?.addLights?.(d.spill, true) : undefined;
  const veg = d?.plants.length ? [plant(d.plants)] : [];
  // `clearProps` also removes understory.
  for (const k of d?.keepClear ?? []) {
    ctx.exclusions.addMask(OWNER, { ring: k.ring, minY: k.y - 2, maxY: k.y + 14, appliesTo: ['clearProps'] });
  }
  const land = ctx.streamer.stats().layers?.includes('ground') ? buildLand(ctx) : null;
  return {
    object: land?.object ?? new Group(),
    dispose() { unlit?.(); ctx.exclusions.removeOwner(OWNER); veg.forEach((v) => v.remove()); land?.dispose?.(); },
  };
}
