import { Group, Mesh, Vector3 } from 'three';
import type { GameSystem, WorldContext } from '../../core/world-types';
import { registerMenuSample, sampleGeometry } from '../engine/stream/menuSamples';
import { applyMasks, getBuildingIndex } from './api';
import type { BuildingIndex } from './api';
import { budgetTier } from '../../perf/budgets';
import { tierLevel } from './core/tiers';
import { BuildingsRuntime, attachRuntime } from './runtime';
import { perTower, perTowerClock } from './night/pertower/look';

declare module '../../core/world-types' {
  interface ServiceMap { buildings: BuildingIndex; buildingsRuntime: BuildingsRuntime }
}

export default (): GameSystem => {
  /** Frames taken for review must show every sign and merged batch. The benchmark steps by hand but measures play. */
  const exact = (ctx: WorldContext) => {
    const q = ctx.params.raw, cap = q.get('capture'), game = ctx.game as { manual?: boolean };
    if (ctx.params.manual || (cap !== null && !['0', 'false', 'off', 'no'].includes(cap))) return true;
    return !!game?.manual && q.get('perf') !== 'bench';
  };
  let rt: BuildingsRuntime | null = null, ver = -1, tracking = false, lx = 1e9, lz = 0, jump = false, heroOn = false, heroWait = false, heroIdle = 0, unsample = () => {}, unwait = () => {};
  const dir = new Vector3();
  /** Tell the hero planner where the camera looks. */
  const aim = (ctx: WorldContext, f: { x: number; y: number; z: number }, dt: number) => {
    const hero = rt?.hero; if (!hero) return;
    const cam = ctx.views?.[0]?.camera ?? ctx.camera;
    if ((ctx.views?.length ?? 1) > 1 || Math.hypot(cam.position.x - f.x, cam.position.z - f.z) > 150) { hero.look(null); return; }
    const fx = ctx.services.get<{ lookBack?: boolean; shot?: string }>('cameraFx'), game = ctx.game as { camOverride?: unknown };
    // a glance behind, the opening shot and loading previews shouldn't reshuffle detail
    if (!game.camOverride && (fx?.lookBack || fx?.shot === 'intro' || rt!.hero!.pace?.loading)) return;
    const still = ctx.params.manual || !!game.camOverride || Math.hypot(f.x - lx, f.z - lz) > 80;
    hero.look(cam.getWorldDirection(dir), dt, still);
  };
  const step = (ctx: WorldContext, f: { x: number; y: number; z: number }, dt = 0) => {
    if (!rt) return;
    if (ctx.exclusions.version !== ver) { ver = ctx.exclusions.version; applyMasks(rt.index, ctx.exclusions.all()); }
    rt.syncEnv(ctx.env.night, ctx.env.wetness, ctx.env.sunDir);
    perTowerClock(ctx.env.timeOfDay, ctx.env.night);
    aim(ctx, f, dt);
    if (Math.hypot(f.x - lx, f.z - lz) > 80) jump = true; lx = f.x; lz = f.z;
    rt.update(f.x, f.y, f.z);
    if (rt.hero) {
      // captures wait for hero assets; in play they stream in after the first tiles
      const capture = ctx.params.manual || ctx.params.mode === 'spectate' || ctx.params.raw.has('perf') || ctx.params.raw.get('hero') === 'wait' || ctx.params.raw.has('herolod') || ctx.params.raw.has('gibake');
      if (!heroOn && (capture || (!rt.stats.pending && ++heroIdle > 30))) { heroOn = true; void rt.hero.start(); }
      if (heroOn && rt.hero.stats.pending && !heroWait && capture) { heroWait = true; void ctx.track(rt.settle(15000, true).finally(() => { heroWait = false; })); }
    }
    if (!rt.stats.pending && !tracking) jump = false;
    if (rt.stats.pending && !tracking) { tracking = true; void ctx.track(rt.settle(15000, ctx.params.manual || jump, !(jump || exact(ctx) || rt.hero?.pace?.loading)).finally(() => { tracking = false; jump = false; })); }
  };
  return {
    id: 'buildings', slot: 'buildings',
    init(ctx) {
      const index = getBuildingIndex(); if (!index) return;
      rt = new BuildingsRuntime(index, { level: ctx.quality.level, tier: tierLevel(budgetTier(ctx.quality)), scale: ctx.quality.distanceScale, shadows: ctx.quality.shadows,
        hero: ctx.params.raw.get('hero') === '0' ? undefined : { renderer: ctx.renderer, fixedLod: ctx.params.raw.has('herolod') ? Number(ctx.params.raw.get('herolod')) : undefined,
          fixedRange: ctx.params.raw.has('herorange') ? Number(ctx.params.raw.get('herorange')) : undefined, baking: !!ctx.params.raw.get('gibake'), legacyPlan: ctx.params.raw.get('heroplan') === 'legacy', exact: () => exact(ctx),
          around: (cam, draw) => { const v = ctx.services.get<{ around?: (c: typeof cam, d: () => void) => void }>('vegetation'); if (v?.around) v.around(cam, draw); else draw(); },
          extend: (m) => { ctx.materials.extend?.(m, { wettable: 1, kind: 'buildings' }); perTower(m); } },
        modules: ctx.quality.level >= 1 && ctx.params.raw.get('modules') !== '0' ? { renderer: ctx.renderer, extend: (m) => { ctx.materials.extend?.(m, { wettable: 1, kind: 'buildings' }); perTower(m); } } : undefined });
      ctx.materials.extend?.(rt.mats.opaque, { wettable: 1, kind: 'buildings' });
      perTower(rt.mats.opaque);
      ctx.cityRoot.add(rt.root);
      ctx.services.provide('buildings', index);
      ctx.services.provide('buildingsRuntime', rt);
      attachRuntime(rt);
      const { mats: M, hero } = rt;
      unsample = registerMenuSample('buildings', () => {
        const g = sampleGeometry(), root = new Group();
        for (const m of [...(ctx.quality.level >= 1 ? [M.opaque, M.far, M.fade, M.text] : [M.opaque, M.far, M.text]), ...(hero?.sampleMaterials() ?? [])]) { const o = new Mesh(g, m); o.castShadow = m === M.opaque; o.receiveShadow = true; root.add(o); }
        return root;
      });
      // Pick the day or night shader before the race's programs are precompiled.
      ctx.events.on('env:changed', () => { rt?.hero?.reflections?.forget(); perTowerClock(ctx.env.timeOfDay, ctx.env.night); if (!ctx.params.manual) rt?.syncEnv(ctx.env.night, ctx.env.wetness, ctx.env.sunDir); });
    },
    onRaceStart(r, ctx) {
      rt?.hero?.reflections?.forget();
      // On a cold load too few frames run to start heroes, and their shaders would compile in the countdown.
      const rt0 = rt, hero = rt0?.hero, draws = ctx.services.get('firstDraws'), mode = r.sim.config.mode;
      if (!rt0 || !hero || !draws?.loading || !ctx.inCity || ctx.params.manual || mode === 'freeroam' || mode === 'spectate') return;
      const pose = r.pose(r.focus), p = pose?.pos;
      if (!p) return;
      hero.pace = draws;
      if ((ctx.views?.length ?? 1) <= 1 && Number.isFinite(pose.heading)) hero.look({ x: -Math.sin(pose.heading), z: -Math.cos(pose.heading) }, 0, true);
      hero.update(p.x, p.y, p.z);
      heroOn = true;
      // After the race's own start work, so the two don't compete.
      unwait(); unwait = ctx.events.once('race:loaded', () => { void hero.start(); });
      const eye = new Vector3();
      draws.late = {
        ready: () => hero.settle(),
        owes: () => { hero.reflections?.update(); return !!hero.reflections?.owes((ctx.views[0]?.camera ?? ctx.camera).getWorldPosition(eye)); },
      };
    },
    lateUpdate(f, ctx) { if (ctx.inCity) step(ctx, f.focus ?? ctx.camera.position, f.dt); },
    onRaceEnd() { rt?.hero?.reflections?.forget(); },
    onQuality(q) { rt?.setScale(q.distanceScale, tierLevel(budgetTier(q))); },
    dispose() { unwait(); unsample(); rt?.dispose(); attachRuntime(null); rt = null; },
  };
};
