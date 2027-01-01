/** Applies the refit plan of the race being run once every system has started. */
import type { WorldContext } from '../../../core/world-types';
import { levelOf, type VegDriver } from '../runtime/driver';
import { fitWanted, Refit, type FitPlan } from './index';
import { joinPlans, KitFit, kitWanted } from './kit';

const plans = import.meta.glob<FitPlan>('./plans/*.json', { import: 'default' });
/** Stretches laid out apart from the main plan. `?vegfit7=0` leaves them out. */
const extra = import.meta.glob<FitPlan>('./extra/*.json', { import: 'default' });

export function fitGate(ctx: WorldContext, d: VegDriver, offs: (() => void)[]) {
  const raw = ctx.params.raw, style = raw.get('vegfit');
  let live: Refit | null = null, kit: KitFit | null = null, gen = 0, wait = 0;
  const stop = () => { gen++; live?.dispose(); live = null; kit?.dispose(); kit = null; };
  const apply = (p: FitPlan | null) => {
    stop();
    if (!p) return 0;
    live = new Refit(d.field, p, (id, v, x, z) => d.view!.sizeAt(id, v, x, z), () => d.view?.snap());
    if (p.owner) {
      kit = new KitFit(p.kit ?? [], p.owner, () => ctx.race?.root, () => ctx.camera);
      kit.scan(); live.own(kit.live);
    }
    return live.shown;
  };
  if (raw.has('vegdebug')) (window as any).__vegfit = { apply, shown: () => live?.shown ?? 0, taken: () => kit?.taken ?? 0 };
  if (!d.view || !fitWanted(raw)) return { update() {} };
  const start = (track: string) => {
    stop();
    const load = plans[`./plans/${track}.${style}.json`] ?? plans[`./plans/${track}.json`];
    const more = kitWanted(raw) ? extra[`./extra/${track}.json`] : undefined;
    if ((!load && !more) || levelOf(ctx.quality) < 1) return;
    const my = gen;
    void ctx.track(Promise.all([load?.() ?? null, more?.() ?? null]).then(([p, q]) => { if (my === gen) apply(joinPlans(p, q)); }).catch((e) => console.warn('[vegfit] unavailable', e)));
  };
  offs.push(ctx.events.on('race:loaded', (e) => { if (ctx.inCity) start(e.trackId); }), ctx.events.on('race:unloaded', stop), stop);
  if (ctx.race && ctx.inCity) start(ctx.race.track.def.id);
  return {
    update(dt: number) {
      if (!live || ((wait -= dt) > 0 && !ctx.params.manual)) return;
      wait = 1;
      if (kit?.scan()) live.own(kit.live);
      live.refresh();
    },
  };
}
