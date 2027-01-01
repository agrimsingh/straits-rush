// Deeper night lighting on the marina-night track. `?baytrack=0` turns it off; `?baytrack=<look>` picks another look.
import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import type { PostPipelineApi } from '../../../render/post/index';
import { TrackPass } from './pass';
import type { Look } from './pass';

export const LOOKS: Record<string, Look> = {
  low: { spacing: 22, length: 0.4, across: 0.3, fill: 0.36, peak: 0.9, edge: 0.55, keep: 0.85, grit: 0.1, tint: 0.7, fore: 0.25 },
  pools: { spacing: 18, length: 0.36, across: 0.3, fill: 0.3, peak: 1.0, edge: 0.6, keep: 0.85, grit: 0.1, tint: 0.7, fore: 0.3 },
};
const DEFAULT = 'low';

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export default (): GameSystem => {
  let race: RaceSession | null = null, live: TrackPass | null = null, post: PostPipelineApi | null = null, name = DEFAULT;
  const sync = (ctx: WorldContext) => {
    if (!race) return;
    const api = ctx.services.get<{ pipeline?: { post?: PostPipelineApi } }>('render')?.pipeline?.post;
    if (!api) return;
    live ??= new TrackPass(race, ctx.camera, LOOKS[name] ?? LOOKS[DEFAULT]!);    // Another overlay may later wrap this one; only take the slot back when it was replaced outright.
    if (api.overlay !== live && !(api.overlay && (api.overlay as { inner?: unknown }).inner === live)) { live.inner = api.overlay ?? null; api.overlay = live; post = api; }
    const t = ctx.env.timeOfDay, h = t < 12 ? t + 24 : t;
    live.weight = name === 'off' ? 0 : ss(19.4, 19.9, h) * (1 - ss(29.5, 30.5, h)) * (1 - (ctx.env.indoor ?? 0));
  };
  const end = () => {
    if (live) { if (post?.overlay === live) post.overlay = live.inner; live.dispose(); }
    live = null; post = null; race = null;
  };
  return {
    id: 'lookdev-bay-track', order: 95, inSandbox: false,
    enabled: (ctx) => typeof document !== 'undefined' && ctx.params.raw.get('baytrack') !== '0' && budgetTier(ctx.quality) !== 'low' && !ctx.params.only,
    onRaceStart(r, ctx) {
      end();
      if (r.track.def.id !== 'marina-night' || !ctx.inCity) return;
      race = r; name = ctx.params.raw.get('baytrack') || DEFAULT;
      sync(ctx);
    },
    lateUpdate(_f, ctx) { sync(ctx); },
    onRaceEnd: end,
    dispose: end,
  };
};
