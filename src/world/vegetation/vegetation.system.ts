import type { Camera } from 'three';
import type { GameSystem } from '../../core/world-types';
import { routeItems } from './runtime/clearing';
import { VegDriver } from './runtime/driver';
import { toSource } from './runtime/field';
import { forest } from './runtime/layouts';
import { addUplights } from './runtime/uplights';
import { fitGate } from './fit/gate';
import { denseGate, denseStart, denseUpdate } from './dense/gate';
import { NightboughGate } from './nightbough/gate';
import { NearGate } from './nearleaf/gate';
import { discoverSpecies, resolveSpecies } from './runtime/species';
import { applyDecl, applyWorldDecls, vegWorld, type VegetationService, type VegWorld } from './runtime/world';

declare module '../../core/world-types' {
  interface ServiceMap { vegetation: VegetationService }
}

const landmarkMods = import.meta.glob<Record<string, any>>(['../landmarks/[!_]*/index.ts', '../landmarks/[!_]*/landmark.ts'], { eager: true });

/** Longest that live play waits for vegetation models; after that they join when ready. */
const HOLD_MS = 2500;

export default (): GameSystem => {
  let w: VegWorld | null = null, driver: VegDriver | null = null, gone = false, metaSeen = -1;
  let fit: ReturnType<typeof fitGate> | null = null;
  const offs: (() => void)[] = [], night = new NightboughGate(), near = new NearGate();
  return {
    id: 'vegetation',
    slot: 'vegetation',
    order: -10,
    inSandbox: false,
    async init(ctx) {
      const test = ctx.params.raw.get('vegtest') === '1';
      const world = (w = await ctx.track(vegWorld(ctx.world)));
      for (const m of Object.values(landmarkMods)) {
        if (m.default?.stub) continue;
        applyDecl(m.default?.vegetation ?? m.vegetation);
      }
      applyWorldDecls(ctx.world);
      if (test && !world.hasData) {
        const defs = await discoverSpecies(true);
        world.field.setCity([toSource(forest(-200, ctx.world.groundHeight(-200, 100), 100, 1800, (id) => resolveSpecies(id, defs, true)))], null);
      }
      ctx.services.provide('vegetation', world.service);
      const loading = VegDriver.create(ctx, world.field, { test, grass: true, city: true, deferImpostors: !ctx.params.manual || ctx.params.raw.get('vegdefer') === '1' }).then((d) => {
        if (gone) { d.dispose(); return; }
        driver = d;
        d.preload();
        denseGate(offs).attach(d);
        if (!test) fit = fitGate(ctx, d, offs);
        for (const o of d.objects) ctx.cityRoot.add(o);
        night.attach(d);
        near.attach(d);
        d.setSurface(ctx.surfaceVisible !== false);
        offs.push(ctx.events.on('surface:visibility', (e) => d.setSurface(e.visible)));
        if (d.view && ctx.quality.level > 0) offs.push(addUplights(world.field));
        if (ctx.params.raw.has('vegdebug')) (window as any).__veg = d;
        Object.assign(world.service, {
          setBudgetScale: (k: number) => {
            const v = d.view; if (!v) return;
            v.triBudget = (Number(ctx.params.raw.get('vegtris')) || 0) * 1000;
            if (k < 1) v.triBudget = Math.round(v.limit * k);
            // Most views sit below the budget, so pull LOD distances in as well.
            v.rangeScale = k < 1 ? 0.4 + 0.6 * k : 1;
            v.invalidate();
          },
          stats: () => d.stats(),
          reseat: () => world.field.reseat([-1e6, -1e6, 1e6, 1e6]),
          setVisible: (on: boolean) => d.setVisible(on),
          around: (cam: Camera, draw: () => void) => (d.view ? d.view.around(cam, draw) : draw()),
        });
        // Models can arrive after adaptive quality has already shed.
        const shedK = ctx.services.get<{ knobs?: { vegetationBudget?: number } }>('perfBudget')?.knobs?.vegetationBudget ?? 1;
        if (shedK < 1) world.service.setBudgetScale?.(shedK);
      });
      const settled = loading.catch((e) => { ctx.events.emit('error', { source: 'vegetation', message: String(e) }); });
      void ctx.track(ctx.params.manual ? settled : Promise.race([settled, new Promise<void>((ok) => setTimeout(ok, HOLD_MS))]));
    },
    onRaceStart(race, ctx) {
      w?.field.setRoute(ctx.inCity ? routeItems(race.track) : []);
      const dense = ctx.inCity ? denseStart(ctx, race) : undefined, lit = night.start(ctx, race);
      driver?.followRace(race.track.def);
      const leaves = near.start(ctx.inCity ? race.track.def.id : '');
      const jobs = [dense, lit, leaves].filter((j) => !!j);
      const kit = jobs.length > 1 ? Promise.all(jobs).then(() => {}) : jobs[0];
      driver?.preload();
      driver?.view?.snap();
      return kit;
    },
    onRaceEnd() { night.stop(); near.stop(); w?.field.setRoute([]); },
    onCity(on) { if (on) driver?.view?.snap(); },
    lateUpdate(f, ctx) {
      if (!ctx.inCity) return;
      if (ctx.world.meta.size !== metaSeen) { metaSeen = ctx.world.meta.size; applyWorldDecls(ctx.world); }
      denseUpdate(ctx, f.dt);
      fit?.update(f.dt);
      if (driver) driver.update(f.time, f.dt); else w?.field.sync();
      night.update();
    },
    onQuality(q) { driver?.setQuality(q); },
    dispose() { gone = true; night.dispose(); near.dispose(); offs.forEach((o) => o()); driver?.dispose(); driver = null; },
  };
};
