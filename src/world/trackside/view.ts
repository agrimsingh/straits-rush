import type * as THREE from 'three';
import { GAME_TITLE } from '../../core/brand';
import { disposeObject } from '../../core/materials';
import type { ModuleInstance, RaceSession, TrackView, WorldContext } from '../../core/world-types';
import { compileTrack, specOf, trackOf, type Track, type TrackSpec } from '../../sim/track';
import type { TrackRuntime } from '../../sim/trackTypes';
import { buildTrackside } from './build';
import { attachStunts } from './it/stunts';
import { attachModules } from './it/stunts2';
import { THEMES, themeFor } from './themes';
import { attachBuilt } from './it/stunts-d';
import { attachMore } from './it/stunts-d2';
import { hasPlanting, plantHedges, cityDecks, citySite, clearTrees, groveSpill, cutGround, crowdHandover, engineOptions, hideDeckPaint, hasCrowdsService, type CrowdHandover } from './host';
import type { DressingMeta, SpectatorArea, Trackside, TracksideOptions } from './types';

declare module '../../core/world-types' { interface ServiceMap { trackside: Trackside } }

export interface TracksideViewOptions extends TracksideOptions {
  /** 'host' (default) gives stand seats and spectator lines to the crowds service when present; 'own' always uses the kit's figures. */
  crowd?: 'own' | 'host';
  /** Add bespoke set pieces alongside the kit. */
  extra?: (track: Track, kit: Trackside, race: RaceSession, ctx: WorldContext) => THREE.Object3D | ModuleInstance | void | Promise<THREE.Object3D | ModuleInstance | void>;
}

function resolve(rt: TrackRuntime): Track {
  const t = trackOf(rt);
  if (t) return t;
  // Plain core TrackDef: rebuild an approximation from its main route.
  const d = rt.def, pts = d.main.points.map((p) => ({ x: p.x, y: p.y, z: p.z, width: p.width, style: p.tags?.join(' ') }));
  if (d.layout === 'circuit' && pts.length > 3) { const a = pts[0]!, b = pts[pts.length - 1]!; if (Math.hypot(a.x - b.x, a.z - b.z) < 1) pts.pop(); }
  const spec: TrackSpec = { id: d.id, name: d.name, closed: d.layout === 'circuit', main: pts, smooth: { mode: 'follow' }, rebase: false, auto: { boostPads: false, coins: false, itemRows: false }, meta: d.params };
  return compileTrack(spec);
}

/** `export default tracksideView({ theme: 'night-circuit' });` in src/tracks/<id>/view.ts. */
export function tracksideView(o: TracksideViewOptions = {}): TrackView {
  return {
    drawsRoad: true,
    async build(race, ctx) {
      const { crowd: mode, extra, ...opts } = o;
      const track = resolve(race.track), def = race.track.def;
      const share = mode !== 'own' && opts.drawCrowd === undefined;
      let tried = share && hasCrowdsService(ctx);
      const base = engineOptions(ctx, !!def.inCity, specOf(def)?.baseY ?? 4);
      const found = opts.site ?? (def.inCity ? await citySite(ctx, track) : undefined);
      const deckAt = def.inCity && !found?.deckAt ? cityDecks(ctx) : undefined;
      const site = deckAt ? { ...found, deckAt } : found;
      const asked = opts.theme ?? opts.dressing?.theme ?? (track.data.meta?.dressing as DressingMeta | undefined)?.theme;
      // A street circuit is resurfaced, so its tarmac covers the city road.
      const reskin = base.roadOverlay === 'markings' && THEMES[asked && THEMES[asked] ? asked : themeFor(track.data)].resurface;
      const flag = ctx.params.raw.get('tsscan'), fewer = ctx.params.raw.get('tsshare') !== '0';
      if (def.inCity && base.host && flag !== '0' && asked !== 'night-circuit') Object.assign(base.host, await groveSpill(ctx, track).catch(() => ({})));
      // Loaded on demand: the street survey data is large.
      const street = def.inCity && ctx.params.raw.get('street') !== '0' ? (await import('./street')).streetHook(ctx) : null;
      const kit = buildTrackside(track, (street?.options ?? ((x) => x))({ brand: GAME_TITLE, ...base, ...(reskin ? { roadOverlay: 'full' as const, cutGround: true } : {}), ...(tried ? { drawCrowd: false } : {}), ...opts, scanned: flag === '0' ? false : flag === '1' && !opts.scanned ? true : opts.scanned ?? true, streamNow: opts.streamNow ?? ctx.params.manual, holdFallback: opts.holdFallback ?? fewer, share: opts.share ?? fewer, lean: opts.lean ?? ctx.params.raw.get('tslean') !== '0', hostPlanting: opts.hostPlanting ?? (!!def.inCity && hasPlanting(ctx)), holdBake: !!extra, site }));
      const unstreet = street?.attach(kit);
      attachStunts(kit);
      attachModules(kit);
      // Settling waits for the scans and the bake. Registering the kit is not held up, since other systems read it at race start.
      if (kit.ready) void ctx.track(kit.ready);
      attachBuilt(kit);
      attachMore(kit);
      let shared: CrowdHandover | null = null, shown = true;
      const dropped: ((a: SpectatorArea) => boolean)[] = [];
      kit.dropSpectators = (match) => { dropped.push(match); shared?.drop?.(match); };
      const handOff = () => { tried = true; kit.setOwnCrowd(false); shared = crowdHandover(ctx, kit.spectators.filter((a) => !dropped.some((m) => m(a)))); if (!shared) kit.setOwnCrowd(true); };
      if (tried) handOff();
      const uncut = cutGround(ctx, def.id, kit.groundCuts), paint = hideDeckPaint(ctx, kit.deckCover ?? [], kit.layers.road);
      const unclear = def.inCity ? clearTrees(kit.clearings ?? []) : () => {}, unplant = plantHedges(kit.planting ?? []);
      ctx.services.provide('trackside', kit);
      let more: ModuleInstance | null = null;
      if (extra) {
        const x = await Promise.resolve().then(() => extra(track, kit, race, ctx)).finally(() => kit.startBake?.());
        if (x) { more = (x as THREE.Object3D).isObject3D ? { object: x as THREE.Object3D } : (x as ModuleInstance); kit.group.add(more.object); }
      }
      let cheer = 0.3;
      race.onType('raceStart', () => (cheer = 1));
      race.onType('finish', (e) => { if (e.kart === race.focus || e.place === 1) cheer = 1; });
      race.onType('lap', (e) => { if (e.final && e.kart === race.focus) cheer = 0.9; });
      race.onType('overtake', (e) => { if (e.kart === race.focus) cheer = Math.max(cheer, 0.6); });
      const st = race.sim.status, span = Math.max(3, st.countdown), t0 = race.sim.time;
      return {
        object: kit.group, trackside: kit,
        update(f, c, dist) {
          if (share && !tried && f.frame % 30 === 0 && hasCrowdsService(c)) handOff();
          if (shared && f.frame % 20 === 0) shared.tend?.(c.camera.position.x, c.camera.position.z);
          if (shared) { const v = kit.isLayerVisible('crowd') && kit.group.visible; if (v !== shown) shared.setVisible((shown = v)); }
          // Play began before the scans arrived: show the procedural look meanwhile.
          if (kit.stats.scan?.state === 'loading' && race.sim.time - t0 > 0.2) kit.showFallback?.();
          kit.update(f.dt, c.camera, f.time, race.sim.time);
          paint.update();
          if (st.phase === 'countdown') kit.setStartLights(Math.min(5, Math.ceil((span - st.countdown) / 0.5)));
          else kit.setStartLights(st.phase === 'racing' && st.clock < 4 && !race.sim.config.skipCountdown ? 'go' : 'off');
          cheer = Math.max(0.3, cheer - f.dt * 0.12); kit.setCheer(cheer);
          more?.update?.(f, c, dist);
        },
        dispose() {
          if (more) { if (more.dispose) more.dispose(); else disposeObject(more.object); more.object.removeFromParent(); }
          shared?.release(); unstreet?.(); uncut(); unclear(); unplant(); paint.release();
          if (ctx.services.get('trackside') === kit) ctx.services.provide('trackside', undefined as unknown as Trackside);
          kit.dispose();
        },
      } satisfies ModuleInstance;
    },
  };
}
