import * as THREE from 'three';
import { DEFAULT_WATER_Y } from '../../core/geo';
import { makeMask, type Exclusion } from '../../core/masks';
import type { Vec3 } from '../../core/math';
import { hashString } from '../../core/rng';
import type { FrameInfo, GameSystem, RaceSession, WorldContext } from '../../core/world-types';
import type { BoatRoute, Release, TrafficService, TrafficVehicle, TrafficZone } from './api';
import { TimetableClock } from './host/clock';
import { clearancesFor, clearsCorridor, NO_CLEARANCE } from './sim/clearance';
import { boxTouches, qualityScale, type FleetPart, type LifeFrame, type MarineInstance, type MarinePart, type Obstacle, type RoadInstance, type RoadPart } from './sim/shared';

const marineParts = import.meta.glob<{ default: MarinePart }>('./marine/*.part.ts', { eager: true });
const fleetParts = import.meta.glob<{ default: FleetPart }>('./fleet/*.part.ts');
const roadParts = import.meta.glob<{ default: RoadPart }>('./road/*.part.ts');
const first = <T>(m: Record<string, T>): T | undefined => m[Object.keys(m).sort()[0]];

/** Whether this boot goes straight into a race held in the city. Mirrors the app's choice of track. */
function bootsIntoCityRace(c: WorldContext) {
  const P = c.params, all = c.game?.tracks;
  if (!P || !all || c.sandbox || P.menu || P.mode === 'spectate' || (P.view && !P.autoplay && !P.track)) return false;
  if (!P.track && P.mode === 'freeroam') return !!(all.find((t) => t.layout === 'open') ?? { inCity: true }).inCity;
  const def = (P.track ? all.find((t) => t.id === P.track) : undefined) ?? all.find((t) => !t.stub && t.layout !== 'open') ?? all[0];
  return !!def?.inCity;
}

const set = (o: Vec3, x: number, y: number, z: number) => { o.x = x; o.y = y; o.z = z; };

export default (): GameSystem => {
  let ctx: WorldContext;
  const root = new THREE.Group();
  root.name = 'traffic';
  root.userData.perfLayer = 'traffic';
  root.userData.surface = true;
  const marinePart = first(marineParts)?.default ?? null;
  let routes: BoatRoute[] = [];
  let marine: MarineInstance | null = null, road: RoadInstance | null = null;
  let loading: Promise<void> | null = null;
  let race: RaceSession | null = null;
  let maskVersion = -1, dirty = true;
  const zones = new Map<string, Exclusion>();
  const clock = new TimetableClock();
  const life: LifeFrame = { time: 0, clock: 0, night: 0, scale: 1, racing: false, focus: { x: 0, y: 0, z: 0 }, player: null };
  const player: Obstacle = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, radius: 1 };
  let base = { road: NO_CLEARANCE, water: NO_CLEARANCE };

  const applyClearance = () => {
    if (maskVersion !== ctx.exclusions.version) {
      maskVersion = ctx.exclusions.version;
      base = clearancesFor(race?.track ?? null, race?.sim.config.mode ?? 'spectate', ctx.exclusions.all());
    }
    dirty = false;
    const z = [...zones.values()];
    road?.setClearance(base.road.with(z));
    marine?.setClearance(base.water.with(z));
  };

  const load = () => (loading ??= ctx.track((async () => {
    const geo = ctx.world.services.get('geo');
    const waterY: number = geo?.waterY ?? DEFAULT_WATER_Y;
    const seed = hashString(String(ctx.params.seed));
    const off = new Set((ctx.params.raw.get('trafficOff') ?? '').split(','));
    const water = (async () => {
      if (!marinePart || off.has('marine')) return;
      marine = await marinePart.create(ctx, group('marine'), { routes, waterY, seed });
      dirty = true;
    })().catch((e) => console.error('[traffic] marine', e));
    const street = (async () => {
      const r = first(roadParts), f = first(fleetParts);
      if (!r || off.has('road')) return;
      const [rp, fp] = await Promise.all([r(), f ? f() : null]);
      road = await rp.default.create(ctx, group('road'), { seed, fleet: fp?.default ?? null, emit: (t, p) => (ctx.events.emit as (t: string, p: unknown) => void).call(ctx.events, t, p) });
      road?.setRace(race);
      dirty = true;
    })().catch((e) => console.error('[traffic] road', e));
    await Promise.all([water, street]);
    applyClearance();
  })()));
  const group = (n: string) => { const g = new THREE.Group(); g.name = n; root.add(g); return g; };

  const boatsOn = (a: Vec3, b: Vec3, half: number, sec: number) => {
    if (!marine) return false;
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    return marine.near(mx, mz, Math.hypot(a.x - b.x, a.z - b.z) / 2 + half + 30 + sec * 10)
      .some((v) => Math.abs(v.pos.y - a.y) < 6 && boxTouches(v.pos.x, v.pos.z, v.heading, v.length, v.width, a, b, half, v.speed * sec));
  };

  const service: TrafficService = {
    near(x, z, r, kind) {
      let out: TrafficVehicle[] = [];
      if (road && kind !== 'boat' && kind !== 'ship') out = road.near(x, z, r, kind);
      if (marine && (!kind || kind === 'boat' || kind === 'ship')) for (const v of marine.near(x, z, r)) if (!kind || v.kind === kind) out.push(v);
      return out;
    },
    forEachDrawn(x, z, r, visit) {
      road?.forEachDrawn?.(x, z, r, visit);
      if (marine) for (const v of marine.near(x, z, r)) visit(v.id, v.pos.x, v.pos.y, v.pos.z, v.heading, 0, v.length, v.width, v.height ?? 3, v.speed);
    },
    occupied: (a, b, h) => !!road?.occupied(a, b, h, 0) || boatsOn(a, b, h, 0),
    approaching: (a, b, h, s) => !!road?.occupied(a, b, h, s) || boatsOn(a, b, h, s),
    yieldTo: (id, a, b): Release => road?.yieldTo(id, a, b) ?? (() => {}),
    suppress(id: string, zone: TrafficZone) {
      const m = makeMask(`suppress:${id}`, { ring: zone.ring, minY: zone.minY, maxY: zone.maxY, appliesTo: ['all'] });
      const key = `${id}#${++zoneSeq}`;
      zones.set(key, m); dirty = true;
      return () => { if (zones.delete(key)) dirty = true; };
    },
    boatRoutes: () => routes,
    createBoat: marinePart ? (o) => marinePart.createBoat(ctx, o?.detail ?? 'hero') : undefined,
    stats: () => ({ ...prefix('road', road?.stats?.()), ...prefix('marine', marine?.stats?.()) }),
  };
  let zoneSeq = 0;
  const prefix = (p: string, s?: Record<string, number | string>) => Object.fromEntries(Object.entries(s ?? {}).map(([k, v]) => [`${p}.${k}`, v]));

  const fill = (f: FrameInfo) => {
    life.time = ctx.world.clock;
    life.clock = clock.read(ctx.env.timeOfDay, ctx.env.timeScale, life.time);
    life.night = ctx.env.night;
    life.scale = qualityScale(ctx.quality.level);
    life.racing = !!race && clearsCorridor(race.sim.config.mode, race.track.def.layout);
    life.focus = f.focus;
    life.player = null;
    const t = ctx.game.traversal;
    if (t) {
      const ex = ctx.services.get<any>('explore');
      if (ex?.mode !== 'aerial' && ex?.mode !== 'ride' && (!ex || ex.mode === 'foot')) {
        const p = ex?.player?.() ?? { pos: t.focus, vel: { x: 0, y: 0, z: 0 } };
        set(player.pos, p.pos.x, p.pos.y, p.pos.z); set(player.vel, p.vel?.x ?? 0, 0, p.vel?.z ?? 0);
        player.radius = 0.5; life.player = player;
      }
    } else if (race && !life.racing) {
      const k = race.sim.karts[race.focus];
      if (k) { set(player.pos, k.pos.x, k.pos.y, k.pos.z); set(player.vel, k.vel.x, k.vel.y, k.vel.z); player.radius = 1.1; life.player = player; }
    }
  };

  return {
    id: 'traffic', slot: 'traffic', order: 0, inSandbox: false,
    init(c) {
      ctx = c;
      const geo = c.world.services.get('geo');
      try { routes = marinePart?.routes(geo?.waterY ?? DEFAULT_WATER_Y, (x, z) => c.world.groundHeight(x, z)) ?? []; }
      catch (e) { console.error('[traffic] routes', e); }
      c.cityRoot.add(root);
      const f = first(fleetParts);
      if (f && first(roadParts) && bootsIntoCityRace(c) && !(c.params.raw.get('trafficOff') ?? '').split(',').includes('road'))
        f().then((p) => p.default.prepare?.(c)).catch((e) => console.warn('[traffic] fleet prepare', e));
      c.services.provide('traffic', service);
      (globalThis as any).__trafficService = { service, root, life, get road() { return road; }, get marine() { return marine; } };
    },
    onCity(active) { if (active) void load(); },
    async onRaceStart(r) {
      race = r; maskVersion = -1;
      if (r.track.def.inCity) await load();
      applyClearance();
      road?.setRace(r);
    },
    onRaceEnd() { race = null; road?.setRace(null); maskVersion = -1; },
    lateUpdate(f) {
      if (!ctx.inCity) return;
      if (dirty || maskVersion !== ctx.exclusions.version) applyClearance();
      if (ctx.surfaceVisible === false) return;
      fill(f);
      life.veil = ctx.services.get<{ veil?: LifeFrame['veil'] }>('edgeView')?.veil ?? null;
      road?.update(f, life);
      marine?.update(f, life);
    },
    dispose() { road?.dispose(); marine?.dispose(); root.removeFromParent(); },
  };
};
