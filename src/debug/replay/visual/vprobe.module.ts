import type { GameSystem } from '../../../core/world-types';

/** ?vprobe=1 loads window.__vprobe, the scene probes behind `tools/eval/cli.mjs visual`. */
export default (): GameSystem => ({
  id: 'vprobe', order: -1000, inSandbox: true,
  enabled: (ctx) => { const v = ctx.params.raw.get('vprobe'); return v !== null && v !== '0'; },
  // Lazy on purpose: the probe code must not load in normal play.
  async init(ctx) { (await import('./probe')).install(ctx); },
});
