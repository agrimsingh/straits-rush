import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { liveDriver } from '../dense/gate';
import type { Fix, FixPlan } from './index';

const ID = 'vegetation-sm-day';
const TRACKS = ['skyline-glide', 'river-run'];
const plans = import.meta.glob<FixPlan>('./*/plan.json', { import: 'default' });

/**
 * Hand-fitted tree fixes on the daytime routes. `?smday=0` turns them all off and `?smday.<id>=0` one.
 * `?smday=dev` exposes `__smday.set(on, id?)`.
 */
export default (): GameSystem => {
  const live = new Map<string, Fix>();
  let gen = 0, wait = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __smday?: unknown };
  const stop = () => { gen++; for (const f of live.values()) f.dispose(); live.clear(); delete win.__smday; };
  return {
    id: ID,
    // After the race dressing, the authored stretches and the other planting layers.
    order: 97,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, track = race.track.def.id, mode = raw.get('smday');
      const dev = mode === 'dev' || raw.has('vegdebug'), on = mode !== '0' && mode !== 'off';
      if (!TRACKS.includes(track) || !ctx.inCity || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation') || (!on && !dev)) return;
      if (!dev && !Object.keys(plans).length) return;
      const my = gen, hold = ctx.params.manual || mode === 'dev' || raw.get('perf') === 'bench';
      const load = Promise.all(Object.entries(plans).map(async ([k, l]) => [k.split('/')[1], await l()] as const));
      const job = Promise.all([liveDriver(hold ? 20000 : 60000), load, import('./index')]).then(([d, all, m]) => {
        const view = d?.view;
        if (my !== gen || !d || !view) return;
        const mine = new Map(all.filter(([, p]) => p.track === track));
        const put = (id: string, p: FixPlan | null) => {
          live.get(id)?.dispose(); live.delete(id);
          if (!p) return null;
          const f = new m.Fix(d.field, p, (s, v, x, z) => view.sizeAt(s, v, x, z), () => view.snap(), { root: () => ctx.race?.root, cam: () => ctx.camera });
          live.set(id, f);
          return f.stats;
        };
        const set = (show: boolean, id?: string) => {
          for (const k of id ? [id] : [...mine.keys()]) put(k, show ? mine.get(k) ?? null : null);
          return Object.fromEntries([...live].map(([k, f]) => [k, f.stats]));
        };
        if (on) for (const [k, p] of mine) if (raw.get(`smday.${k}`) !== '0') put(k, p);
        if (dev) win.__smday = { set, put, stats: () => Object.fromEntries([...live].map(([k, f]) => [k, f.stats])) };
      }).catch((e) => console.warn('[smday] unavailable', e));
      if (hold) return ctx.track(job);
    },
    update(f, ctx) {
      if (!live.size || ((wait -= f.dt) > 0 && !ctx.params.manual)) return;
      wait = 1;
      for (const x of live.values()) x.refresh();
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
