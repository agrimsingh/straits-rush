// Planted verges on Maxwell Road, chinatown-sprint s 1200–1500. `?it.duskverges=0` turns them off, `?it.duskverges=seat` picks raised seat walls.
import type { GameSystem, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { photoSwitches, STRETCHES } from '../../../lookdev/photo/core/api';
import { denseHolds } from '../../../vegetation/dense/gate';
import { itperfOn } from '../itperf/flag';
import type { Built, Stock, Variant } from './build';
import { host, type CrowdHost, type EdgeHost } from './hook';

const FLAG = 'it.duskverges';
const w = globalThis as { __duskV?: { live: Built | null; err: string; set(v: Variant | null): Promise<unknown> } };

/** Whether the stretch these verges dress will stream in during this race. */
function expected(ctx: WorldContext) {
  const raw = ctx.params.raw, st = STRETCHES.find((s) => s.id === 'chinatown-1200');
  if (!st || !itperfOn(raw) || denseHolds(ctx.params) || budgetTier(ctx.quality) === 'low' || !photoSwitches(raw).on || ctx.params.without.has('lookdev-photo')) return false;
  const d = Math.abs(ctx.env.timeOfDay - st.hour) % 24;
  return Math.min(d, 24 - d) <= (st.tolerance ?? 0.75);
}

export default (): GameSystem => {
  let live: Built | null = null, edge: EdgeHost | null = null, crowd: CrowdHost | null = null, variant: Variant | null = 'kerb', gen = 0, err = '', timer = 0;
  let stock: Promise<Stock | null> | null = null;
  const stop = () => { gen++; live?.dispose(); live = null; };
  const make = async (ctx: WorldContext) => {
    stop(); edge = host.edge; crowd = host.crowd;
    const my = gen, e = edge, c = crowd;
    if (!e || !variant) return null;
    try {
      const b = await ctx.track((await import('./build')).build(e, c, variant, stock, () => my === gen));
      if (my !== gen) { b?.dispose(); return null; }
      live = b; if (!b) err = 'no kit';
      return b;
    } catch (x) { err = String((x as Error)?.stack ?? x); console.error('[it-duskverges] unavailable', err); return null; }
  };
  const end = () => { clearTimeout(timer); host.changed = null; stop(); edge = crowd = null; delete w.__duskV; void stock?.then((s) => s?.dispose(), () => {}); stock = null; };
  return {
    id: 'it-duskverges', order: 69, inSandbox: false,
    onRaceStart(r, ctx) {
      end(); err = '';
      const q = ctx.params.raw.get(FLAG);
      if (r.track.def.id !== 'chinatown-sprint' || !ctx.inCity || typeof document === 'undefined' || q === '0') return;
      variant = q === 'seat' ? 'seat' : 'kerb';
      w.__duskV = { get live() { return live; }, get err() { return err; }, set: (v) => { variant = v; return make(ctx).then((b) => b?.stats); } };
      // Fetched behind the loading screen and kept for the whole race.
      if (expected(ctx)) stock = ctx.track(import('./build').then((m) => m.prepare(ctx)).catch((x) => { console.warn('[it-duskverges] preload failed', x); return null; }));
      host.changed = () => {
        clearTimeout(timer);
        if (!host.edge) { stop(); edge = crowd = null; return; }
        if (host.edge === edge && host.crowd === crowd) return;
        // The edge and the crowd load side by side; build once both are in.
        if (host.crowd) void make(ctx);
        else timer = setTimeout(() => void make(ctx), 6000) as unknown as number;
      };
    },
    onRaceEnd: end,
    dispose: end,
  };
};
