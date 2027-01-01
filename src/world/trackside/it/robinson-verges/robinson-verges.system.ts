// Planted verges in place of the event barriers on the left of Robinson Road, chinatown-sprint s 1860–1962.
// `?it.robinson-verges=0` restores the barriers, `=<look>` picks another look, `=dev` exposes `__robinsonVerges.set(on)`.
import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import { SYSTEM, TRACK } from '../../../lookdev/stretches/robinson/plan';
import type { Built } from './build';
import { LOOKS, type Look } from './layout';

const FLAG = 'it.robinson-verges';
const w = globalThis as { __robinsonVerges?: { stats: Built['stats'] | null; set(on: boolean): void; show(look: Look | null): Promise<unknown> } };

export default (): GameSystem => {
  const made = new Map<Look, Built>();
  let cur: Built | null = null, gen = 0, timer: ReturnType<typeof setInterval> | undefined;
  const end = () => { gen++; clearInterval(timer); for (const b of [...made.values()].reverse()) b.dispose(); made.clear(); cur = null; delete w.__robinsonVerges; };
  return {
    id: 'it-robinson-verges', order: 95, inSandbox: false,
    onRaceStart(r, ctx) {
      end();
      const q = ctx.params.raw.get(FLAG), t = trackOf(r.track);
      if (r.track.def.id !== TRACK || !t || !ctx.inCity || typeof document === 'undefined' || q === '0' || ctx.params.only) return;
      const my = gen, look = LOOKS.find((l) => l === q) ?? LOOKS[0];
      const show = async (l: Look | null) => {
        try {
          let b = l ? made.get(l) ?? null : null;
          if (l && !b) {
            cur?.show(false);
            b = await ctx.track((await import('./build')).build(ctx, r, t, l, () => my === gen));
            if (my !== gen) { b?.dispose(); return null; }
            if (b) made.set(l, b);
          }
          if (cur !== b) cur?.show(false);
          cur = b; b?.show(true);
          return b?.stats ?? null;
        } catch (x) { console.error('[it-robinson-verges] unavailable', String((x as Error)?.stack ?? x)); return null; }
      };
      const start = async () => {
        await show(look);
        if (q === 'dev' && my === gen) w.__robinsonVerges = { get stats() { return cur?.stats ?? null; }, set: (on) => cur?.show(on), show };
      };
      // The authored stretch builds first; its barriers and onlookers are in place once it joins the scene.
      if (r.root.getObjectByName(SYSTEM)) return ctx.track(start());
      let tries = 0;
      timer = setInterval(() => {
        if (r.root.getObjectByName(SYSTEM)) { clearInterval(timer); void start(); } else if (++tries > 240) clearInterval(timer);
      }, 250);
    },
    onRaceEnd: end,
    dispose: end,
  };
};
