/**
 * Discovery for sim modules. Only this file and world.ts use import.meta.glob; run them through
 * vitest or `npm run headless`. tsx/plain node cannot expand globs: construct `new RaceSim(...)` directly there.
 *
 *  src/sim/kart/controller.ts   default: () => KartController
 *  src/sim/track/runtime.ts     default: TrackRuntimeFactory
 *  src/sim/**\/*.hook.ts, src/world/**\/*.hook.ts        default: StepHooks | StepHooks[]   (slot 'ai' | 'items' | 'race' or your own)
 *  src/tracks/<id>/track.ts     default: TrackDef
 */
import { RaceSim, type KartController, type RaceConfig, type StepHooks } from './sim';
import type { CollisionProvider, TrackDef, TrackRuntime, TrackRuntimeFactory } from './trackTypes';
import { createFallbackController } from './fallback/controller';
import { createFallbackTrack, isBaseGround } from './fallback/track';
import { greybox } from './fallback/greybox';
import { fallbackAi, fallbackItems, fallbackRace } from './fallback/hooks';
import { world } from './world';
import { clearSpawn, roamCandidates } from './fallback/roam';

const controllerMod = import.meta.glob<{ default?: (config: RaceConfig) => KartController }>('./kart/controller.ts', { eager: true });
const runtimeMod = import.meta.glob<{ default?: TrackRuntimeFactory }>('./track/runtime.ts', { eager: true });
const hookMods = import.meta.glob<{ default?: StepHooks | StepHooks[] }>(['./**/*.hook.ts', '../world/**/*.hook.ts', '../tracks/*/*.hook.ts'], { eager: true });
const trackMods = import.meta.glob<{ default?: TrackDef }>('../tracks/*/track.ts', { eager: true });

export const tracks = new Map<string, TrackDef>();
for (const key of Object.keys(trackMods).sort()) {
  const def = trackMods[key].default;
  if (def?.id && (def.main || def.createRuntime)) tracks.set(def.id, def);
}

/** The placeholder circuit stays available until the track folder ships its own track.ts. */
if (!tracks.has(greybox.id)) tracks.set(greybox.id, greybox);

export function defaultTrackId(): string | undefined {
  const all = [...tracks.values()];
  return (all.find((t) => !t.stub && t.layout !== 'open') ?? all[0])?.id;
}
export function getTrackDef(id?: string): TrackDef | undefined {
  return (id && tracks.get(id)) || tracks.get(defaultTrackId() ?? '');
}

export function createTrackRuntime(def: TrackDef, extra?: CollisionProvider[]): TrackRuntime {
  const shared = runtimeMod['./track/runtime.ts']?.default;
  // The shared factory need not understand placeholder definitions.
  const f = def.createRuntime ?? (def.stub || !shared ? createFallbackTrack : shared);
  return f(def, extra);
}
export function createController(config: RaceConfig = {}): KartController {
  const f = controllerMod['./kart/controller.ts']?.default ?? createFallbackController;
  return f(config);
}
/** Global hooks plus hooks that live in this track's folder. */
export function discoverHooks(trackId?: string, defId?: string): StepHooks[] {
  const out: StepHooks[] = [fallbackRace, fallbackAi, fallbackItems];
  for (const key of Object.keys(hookMods).sort()) {
    if (key.startsWith('../tracks/')) {
      const folder = key.split('/')[2];
      const owner = trackMods[`../tracks/${folder}/track.ts`]?.default?.id ?? folder;
      if (owner !== (defId ?? trackId)) continue;
    }
    const d = hookMods[key].default;
    if (d) out.push(...(Array.isArray(d) ? d : [d]));
  }
  const claimed = new Set(out.slice(3).map((h) => h.slot ?? h.id));
  return out.filter((h, i) => i >= 3 || !claimed.has(h.slot!));
}

export interface CreateRaceOpts {
  track?: string | TrackDef | TrackRuntime;
  config?: RaceConfig;
  controller?: KartController;
  /** Replaces discovered hooks. */
  hooks?: StepHooks[];
  extraHooks?: StepHooks[];
  colliders?: CollisionProvider[];
  /** Include colliders registered by loadWorld() (default true). */
  useWorld?: boolean;
}
export function createRace(o: CreateRaceOpts = {}): RaceSim {
  let rt: TrackRuntime;
  if (o.track && typeof o.track === 'object' && 'groundAt' in o.track) rt = o.track;
  else {
    const def = o.track && typeof o.track === 'object' ? o.track : getTrackDef(o.track as string | undefined);
    if (!def) throw new Error('No track available');
    rt = createTrackRuntime(def, worldColliders(def, o));
  }
  const config = o.config ?? {};
  const hooks = [...(o.hooks ?? discoverHooks(rt.def.id)), ...(o.extraHooks ?? [])];
  return new RaceSim(rt, o.controller ?? createController(config), hooks, config);
}

/** Empty flat arena with one player kart and no hooks, for handling plots. */
export function createArena(o: CreateRaceOpts = {}): RaceSim {
  const def: TrackDef = { id: 'arena', name: 'Arena', layout: 'open', laps: 1, stub: true, killY: -100,
    main: { id: 'main', points: [{ x: 0, y: 0, z: 0, width: 2000 }, { x: 0, y: 0, z: -20000, width: 2000 }] },
    spawn: [{ pos: { x: 0, y: 0, z: 0 }, heading: 0 }] };
  return createRace({ track: createFallbackTrack(def), hooks: [], ...o, config: { mode: 'freeroam', skipCountdown: true, recordEvents: true, ...o.config } });
}

function worldColliders(def: TrackDef, o: CreateRaceOpts): CollisionProvider[] {
  const cols = [...(o.colliders ?? []), ...(def.inCity && o.useWorld !== false ? world.colliders : [])];
  const terrain = world.terrain;
  // Until roads supply ground, bare terrain is the free-roam floor.
  if (def.inCity && def.layout === 'open' && o.useWorld !== false && terrain && !cols.some(isBaseGround)) {
    cols.push({ id: 'engine:terrain', base: true, inRaces: false, groundAt: (p, up) => {
      const y = terrain(p.x, p.z);
      return Number.isFinite(y) && y <= p.y + up ? { y, normal: { x: 0, y: 1, z: 0 }, surface: 'asphalt', offroad: 0, route: def.main?.id ?? 'main' } : null;
    } });
  }
  return cols;
}

/** Placeholder free roam, spawned on clear street ground near a real course. */
export function fallbackRoam(): TrackDef {
  const make = (x: number, y: number, z: number, heading: number): TrackDef => ({
    id: 'freeroam', name: 'Free Roam', layout: 'open', laps: 1, inCity: true, stub: true, killY: -200,
    main: { id: 'main', points: [-200, 400].map((d) => ({ x: x - Math.sin(heading) * d, y, z: z - Math.cos(heading) * d, width: 20 })) },
    spawn: [{ pos: { x, y, z }, heading }],
    // No fixed bounds: the controller and the edge read the live world.bounds.
    params: {},
  });
  const home = { pos: { x: -200, y: world.groundHeight(-200, 100), z: 100 }, heading: 0 };
  const def = make(-200, home.pos.y, 100, 0);
  const rt = createTrackRuntime(def, worldColliders(def, {}));
  const cands = roamCandidates(tracks.values(), home);
  const road = rt.respawnNear?.(cands[0].pos);
  const p = clearSpawn(rt, road ? [road, ...cands] : cands) ?? road;
  return p ? make(p.pos.x, p.pos.y, p.pos.z, p.heading) : def;
}
