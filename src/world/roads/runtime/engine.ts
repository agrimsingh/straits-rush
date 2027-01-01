import * as THREE from 'three';
import { loadGuard, reportLoadFailure, retryLoad } from '../../../core/loadGuard';
import type { WorldContext } from '../../../core/world-types';
import { trackOutline, type TrackRuntime } from '../../../sim/trackTypes';
import type { ClearZone } from '../kit/clearance';
import { hashStr } from '../kit/geom';
import type { LayerDef, LightEmitter, Lod, Planting, RoadEnv } from '../kit/layer';
import { coverRibbons, raceRibbons, type PaintSource } from '../race/derive';
import { isSurfaceMask, RaceClearance, type RaceRibbon, type RaceSpec } from '../race/spec';
import { overheadDressing, trackPosts, type PostSource } from '../signals/race-overhead';
import { prefetchMaterials } from '../materials/prefetch';
import { loadCity, roadDataFailure } from '../sim/data';
import { LAYERS } from './layers';
import { isCoverMask, maskedRibbons } from '../race/cover';
import { spillRibbons } from '../race/spill';
import { markStreet } from '../race/street';
import { budgetLights, LEAN_LIGHTS, type CityLight } from './lights';
import { clearanceFromMasks, corridorZones } from './masks';
import { objectsAlong, objectsNear, type FoundObject, type ObjectFilter } from './objects';
import { RoadWorld } from './world';

interface RenderLights { addLights?(d: CityLight[]): () => void }

/** Bridge between the engine and the roads renderer; one per page. */
export class RoadsEngine {
  world!: RoadWorld;
  only: string[] | null = null;
  env: RoadEnv = { time: 0, night: 0, wet: 0, quality: 'medium' };
  private version = -1;
  private cur: { spec: RaceSpec; specKey: string } = { spec: { zones: [], replaced: [], landmarks: [] }, specKey: '' };
  private race: ClearZone[] = [];
  private ribbons: RaceRibbon[] = [];
  private overhead: number[] = [];
  private posts: number[] = [];

  /** Clear the driving corridor of an active race even when the track publishes no masks. */
  setRace(track: TrackRuntime | null) {
    const def = track?.def;
    this.posts = [];
    const on = !!track && !!def?.inCity && def.layout !== 'open' && !def.masks?.length;
    const next = on ? corridorZones(def!.id, trackOutline(track!, 10)) : [];
    let ribbons: RaceRibbon[] = [];
    const had = this.overhead.length; this.overhead = [];
    if (track && def?.inCity && def.layout !== 'open') {
      try {
        const kit = this.ctx.services.get<PaintSource>('trackside');
        const cover = markStreet(track, kit as { group?: THREE.Object3D } | undefined, coverRibbons(track, this.ctx.exclusions.all().filter((m) => isSurfaceMask(m.owner)), kit));
        ribbons = [...raceRibbons(track, kit), ...cover, ...spillRibbons(track, kit, cover, this.world?.city)];
        const lines = trackOutline(track, 4);
        this.overhead = overheadDressing(kit?.layers, lines);
        this.posts = trackPosts(kit as PostSource | undefined, lines);
      } catch (err) { console.warn('[roads] no race surface:', String(err)); }
    }
    if (!next.length && !this.race.length && !ribbons.length && !this.ribbons.length && !had && !this.overhead.length) return;
    this.race = next;
    this.ribbons = ribbons;
    this.version = -1;
  }

  private landmarkIds(): string[] {
    const idx = this.ctx.world.services.get('landmarks') as { list?(): { id: string }[] } | undefined;
    return idx?.list?.().map((l) => l.id) ?? [];
  }

  constructor(readonly ctx: WorldContext) {}

  async start() {
    prefetchMaterials(this.ctx.quality.tier, this.ctx.renderer);
    const ctx = this.ctx, city = await loadCity();
    this.only = ctx.params.raw.get('roadLayers')?.split(',') ?? null;
    const layers = (Object.values(LAYERS) as LayerDef[]).filter((l) => !this.only || this.only.includes(l.id));
    const render = ctx.services.get<RenderLights>('render');
    const mode = ctx.params.raw.get('roadLights'), cheap = mode ? mode === 'lean' : LEAN_LIGHTS;
    const lights = render?.addLights ? (l: LightEmitter[], lod: Lod) => render.addLights!(budgetLights(l, ctx.quality.tier, lod, cheap)) : undefined;
    const plant = (list: Planting[]) => {
      const veg = (ctx.services.get('vegetation') ?? ctx.world.services.get('vegetation')) as { plantDecl?(d: Planting): { remove(): void } } | undefined;
      if (!veg?.plantDecl) return () => {};
      const h = veg.plantDecl({ lines: list.flatMap((p) => p.lines ?? []), plants: list.flatMap((p) => p.plants ?? []), clearances: list.flatMap((p) => p.clearances ?? []), lawns: list.flatMap((p) => p.lawns ?? []) });
      return () => h.remove();
    };
    this.world = new RoadWorld(city, new RaceClearance(this.spec().spec), layers, { quality: ctx.quality.tier, materials: ctx.materials, renderer: ctx.renderer, lights, plant });
    await this.world.ready;
    this.world.group.userData.surface = true;
    ctx.cityRoot.add(this.world.group);
    ctx.services.provide('roadsView', this);
    return this;
  }

  spec() {
    const ex = this.ctx.exclusions;
    if (this.laid.track !== (this.ctx.race?.track ?? null)) { this.laid = { track: this.ctx.race?.track ?? null, key: '', ribbons: [] }; this.version = -1; }
    if (ex.version !== this.version) {
      this.version = ex.version;
      const spec: RaceSpec = clearanceFromMasks(ex.all(), 'roads', this.landmarkIds());
      const laid = this.covered();
      if (laid.length) spec.covered = laid;
      spec.zones.push(...this.race);
      if (this.ribbons.length) spec.race = this.ribbons;
      if (this.overhead.length) spec.overhead = this.overhead;
      if (this.posts.length) spec.posts = this.posts;
      const specKey = String(hashStr(JSON.stringify(spec)));
      if (specKey !== this.cur.specKey) {
        this.cur = { spec, specKey };
        this.world?.setClearance(new RaceClearance(spec), true);
      }
    }
    return this.cur;
  }

  private laid: { track: TrackRuntime | null; key: string; ribbons: RaceRibbon[] } = { track: null, key: '', ribbons: [] };
  /** Route stretches under `cover` masks, which may arrive after the race has started. */
  private covered(): RaceRibbon[] {
    const track = this.ctx.race?.track ?? null, def = track?.def;
    const masks = track && def?.inCity && def.layout !== 'open' ? this.ctx.exclusions.all().filter(isCoverMask) : [];
    if (!masks.length) return [];
    const key = JSON.stringify(masks);
    if (key !== this.laid.key) {
      let ribbons: RaceRibbon[] = [];
      try { ribbons = maskedRibbons(track!, masks); } catch (err) { console.warn('[roads] no cover surface:', String(err)); }
      this.laid = { track, key, ribbons };
    }
    return this.laid.ribbons;
  }

  /** Lamps, furniture, signs and signals drawn within `radius` metres of (x, z), nearest first. */
  propsNear(x: number, z: number, radius: number, filter?: ObjectFilter): FoundObject[] { return objectsNear(this.world.objects(), x, z, radius, filter); }
  /** The same along a centreline of [x, z] points. */
  propsAlong(path: readonly (readonly [number, number])[], halfWidth: number, filter?: ObjectFilter): FoundObject[] { return objectsAlong(this.world.objects(), path, halfWidth, filter); }
  /** True when the tile at (x, z) is loaded at full detail and built with the current masks. */
  propsReady(x: number, z: number): boolean { return this.world.hasObjects(x, z) && this.masksApplied(); }
  /** True once every live tile reflects the current masks. */
  masksApplied(): boolean {
    const key = this.spec().specKey;
    if (!this.built.size) return false;
    for (const k of this.built.values()) if (k !== key) return false;
    return true;
  }

  /** spec key each live tile was built with */
  built = new Map<string, string>();

  update(focus: THREE.Vector3) {
    const key = this.spec().specKey;
    // Catches masks that changed without the engine invalidating tiles.
    for (const k of this.built.values()) if (k !== key) { this.built.clear(); this.ctx.streamer.invalidate('roads'); break; }
    const e = this.ctx.env;
    this.env.time = this.ctx.world.clock; this.env.night = e.night; this.env.wet = e.wetness; this.env.quality = this.ctx.quality.tier;
    this.world.setFocus(focus.x, focus.z);
    // While the streamer is busy, amortise merging; finish at once when it goes idle (and for captures).
    this.world.flush(this.ctx.streamer.stats().pending ? 2 : Infinity);
    this.world.update(this.env);
  }
}

let engine: Promise<RoadsEngine | null> | null = null;
export let activeEngine: RoadsEngine | null = null;
export function startEngine(ctx: WorldContext) {
  if (!engine && loadGuard.on) engine = startGuarded(ctx);
  return (engine ??= new RoadsEngine(ctx).start().then((e) => (activeEngine = e), (err) => { console.warn('[roads] unavailable, using plain ground:', String(err)); return null; }));
}

async function startGuarded(ctx: WorldContext): Promise<RoadsEngine | null> {
  let loaded = false;
  try {
    // The simulation gave up on this data at boot, so the city has no road collision.
    const lost = roadDataFailure();
    if (lost) throw lost;
    await loadCity();
    loaded = true;
    return (activeEngine = await retryLoad('roads', () => new RoadsEngine(ctx).start()));
  } catch (err) {
    console.warn('[roads] unavailable, using plain ground:', String(err));
    if (loaded || roadDataFailure()) reportLoadFailure('roads', err);
    return null;
  }
}
