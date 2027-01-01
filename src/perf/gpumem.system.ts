import type { GameSystem, WorldContext } from '../core/world-types';
import { gpuMemOn } from './gpumem/flags';
import { TexturePacker } from './gpumem/packer';

/** Seconds between scans, stretching while nothing new turns up. */
const EVERY_S = 3, IDLE_S = 12;
/** How often textures uploaded behind a loading screen are looked for. */
const LOAD_EVERY_MS = 500;

/** Block-compresses large static colour textures of the city on low and medium. `?gpumem=0` disables it. */
export default (): GameSystem => {
  let p: TexturePacker | null = null, wait = 1, gap = EVERY_S, on = () => false, loading = () => false, timer: ReturnType<typeof setInterval> | undefined;
  const stop = () => { clearInterval(timer); timer = undefined; };
  // Compress while the loading screen is up, so the countdown and the race are spared.
  const watch = (ctx: WorldContext) => {
    stop();
    if (!p || !loading()) return;
    timer = setInterval(() => { if (!p || !loading()) stop(); else if (on() && ctx.inCity) void p.scan(); }, LOAD_EVERY_MS);
  };
  return {
    id: 'perf-gpu-mem',
    order: 996,
    inSandbox: false,
    init(ctx) {
      const r = ctx.renderer;
      if (!gpuMemOn('tex') || ctx.sandbox || !(r as { isWebGLRenderer?: boolean })?.isWebGLRenderer || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
      if (!r.extensions.has('WEBGL_compressed_texture_s3tc') || !r.extensions.has('WEBGL_compressed_texture_s3tc_srgb')) return;
      loading = () => !!ctx.services.get('firstDraws')?.loading;
      const packer = (p = new TexturePacker(r, ctx.scene, undefined, loading));
      on = () => ctx.quality.level < 2;
      ctx.services.provide('perfGpuMem', { stats: () => ({ ...packer.stats }), notes: packer.notes, scan: () => packer.scan(), show: (v: boolean) => packer.show(v) });
    },
    update(f, ctx) {
      if (!p || !on() || !ctx.inCity) return;
      wait -= f.dt; if (wait > 0) return;
      const n = p.notes.length; void p.scan();
      gap = p.notes.length > n ? EVERY_S : Math.min(IDLE_S, gap * 1.5); wait = gap;
    },
    onRaceStart(_r, ctx) { gap = EVERY_S; wait = 1; watch(ctx); },
    onRaceEnd: stop,
    dispose() { stop(); p?.dispose(); p = null; },
  };
};
