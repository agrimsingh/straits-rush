import type { GameSystem, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { RoadTex, loadRoadTex } from './index';

/** Tracks that keep their original road surfaces, exactly as with `?roadtex=0`. */
export const ROADTEX_OFF = new Set(['supertree-loop']);

/** Whether the treatment runs on a track. `?roadtex=0` turns it off everywhere and `?roadtex=1` forces it on. */
export const roadtexOn = (track: string, flag: string | null) => flag !== '0' && (flag === '1' || !ROADTEX_OFF.has(track));

const flag = () => (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('roadtex') : null);

/** Baked photographic asphalt and worn paint on every track outside ROADTEX_OFF. High quality and up add a second grain read. `?roadtex=0` turns it off. */
export default (): GameSystem => {
  let rt: RoadTex | null = null, loading: Promise<void> | null = null, frames = 0;
  let track = '', off = false;
  const load = (ctx: WorldContext) => {
    const tier = budgetTier(ctx.quality), rich = tier !== 'low' && tier !== 'medium';
    return (loading ??= loadRoadTex(rich ? 16 : 8).then((t) => {
    if (!t) return;
    rt = new RoadTex(t, rich);
    rt.setNight(ctx.env.night);
    rt.forTrack(track);
    (window as unknown as Record<string, unknown>).__roadtex = rt;
    rt.scan(ctx.scene);
  }).catch((e) => console.warn('[roadtex] disabled:', e)));
  };
  const drop = () => { rt?.dispose(); rt = null; loading = null; };
  return {
    id: 'roadtex', order: 95, inSandbox: false,
    enabled: () => typeof location !== 'undefined' && flag() !== '0',
    async onRaceStart(race, ctx) {
      track = race.track.def.id;
      off = !roadtexOn(track, flag());
      if (off) {
        // Materials shared with an earlier race get their own hooks back.
        if (loading) { await loading; drop(); delete (window as unknown as Record<string, unknown>).__roadtex; }
        return;
      }
      await ctx.track(load(ctx)); rt?.forTrack(track); rt?.scan(ctx.scene); frames = 0;
    },
    lateUpdate(_f, ctx) {
      if (!rt || off) return;
      rt.setNight(ctx.env.night);
      // Road materials arrive while the route and its stretches finish building.
      if (frames++ % (frames < 240 ? 10 : 60) === 0) rt.scan(ctx.scene);
    },
    onRaceEnd() { frames = 0; },
    dispose: drop,
  };
};
