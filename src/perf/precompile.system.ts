import type { GameSystem, WorldContext } from '../core/world-types';
import { emptyResult, emptyStats, hub, prewarmBlock, type PrewarmService } from './precompile/index';
import { Warmer } from './precompile/warmer';

const off = (reason: string): PrewarmService => ({
  prewarm: async () => emptyResult('skipped'),
  registerPrewarm: (id, f) => hub.register(id, f),
  prewarmPass: async () => emptyResult('skipped'),
  stats: () => ({ ...emptyStats(false, reason), registered: [...hub.factories.keys()] }),
  idle: async () => true,
  resetStats() {},
});

export default (): GameSystem => {
  let w: Warmer | null = null, forced = false, offs: (() => void)[] = [];
  const guard = (fn: (w: Warmer) => void) => {
    if (!w) return;
    try { fn(w); } catch (err) { console.warn('[perf] prewarm disabled after error', err); w.dispose(); hub.detach(); w = null; }
  };
  const manual = (c: WorldContext) => !forced && (c.game as { manual?: boolean }).manual === true;
  return {
    id: 'perf-precompile',
    order: 1000, // after every other system has added its content
    inSandbox: true,
    init(ctx) {
      const why = prewarmBlock(ctx);
      forced = ctx.params.raw.get('prewarm') === '1';
      if (!why) try { w = new Warmer(ctx, hub); } catch (err) { console.warn('[perf] prewarm unavailable', err); }
      if (!w) { hub.detach(); ctx.services.provide('perfPrewarm', off(why ?? 'error')); return; }
      hub.attach(w);
      ctx.services.provide('perfPrewarm', w);
      offs.push(ctx.events.on('quality:changed', () => guard((x) => x.invalidate())));
    },
    async onRaceStart(_r, ctx) {
      if (manual(ctx)) return;
      try { await w?.loadScene(); } catch (err) { console.warn('[perf] prewarm failed', err); }
    },
    onRaceEnd() { guard((x) => x.endRace()); },
    lateUpdate(_f, ctx) { if (w && !manual(ctx)) guard((x) => x.frame()); },
    dispose() { offs.forEach((f) => f()); offs = []; w?.dispose(); w = null; hub.detach(); },
  };
};
