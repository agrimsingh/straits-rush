import type { GameSystem } from '../../core/world-types';

const on = (v: string | null) => v !== null && !['0', 'false', 'off', 'no'].includes(v);

/** Inert unless ?record, ?replay or ?ghost is set; everything else loads on demand. */
export default function replayModule(): GameSystem {
  let s: GameSystem | null = null;
  return {
    id: 'replay',
    // First, so playback and recording own the sim from tick 0.
    order: -1000,
    inSandbox: false,
    enabled: (ctx) => ['record', 'replay', 'ghost'].some((k) => on(ctx.params.raw.get(k))),
    async init(ctx) { s = (await (await import('./view/runtime')).createRuntime(ctx)).system; },
    onRaceStart: (r, ctx) => s?.onRaceStart?.(r, ctx),
    onRaceEnd: (r, ctx) => s?.onRaceEnd?.(r, ctx),
    update: (f, ctx) => s?.update?.(f, ctx),
    lateUpdate: (f, ctx) => s?.lateUpdate?.(f, ctx),
    dispose: (ctx) => s?.dispose?.(ctx),
  };
}
