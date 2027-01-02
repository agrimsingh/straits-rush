import type { FrameInfo, GameSystem } from '../../../core/world-types';
import type { LandmarkManager } from '../landmarks';
import type { TileStreamer } from '../streamer';
import { CompileBatch } from './compileBatch';
import { FIRST_DRAWS, FirstDraws, SERIAL_DRAWS, type FirstDrawHost } from './firstDraws';
import { ManualPace } from './manualPace';
import { wantsPaceGuard } from './paceGate';
import { SERIAL_TAIL, TAIL } from './tail';
import { startEarly, wantsPlaySettle } from './playSettle';

interface Host { frame?: FrameInfo; systems?: GameSystem[]; landmarks?: LandmarkManager; camOverride?: unknown; manual?: boolean }

// Publishes the 'streaming' and 'farField' services before other systems initialize. Does no per-frame work.
const system: GameSystem = {
  id: 'streaming', order: -90, inSandbox: true,
  init(ctx) {
    const s = ctx.streamer as TileStreamer;
    s.attach?.(ctx);
    const app = ctx.game as unknown as Host | undefined;
    const raw = ctx.params?.raw;
    const parallel = CompileBatch.supported(ctx.renderer), base = parallel ? FIRST_DRAWS : SERIAL_DRAWS, guard = wantsPaceGuard(ctx.params);
    if (raw && !ctx.params.manual && ctx.params.sandbox === undefined && !raw.has('perf') && !raw.has('capture') && raw.get('prewarm') !== '0' && (parallel || (guard && FirstDraws.supported(ctx.renderer)))) {
      // Installed first so CompileBatch's probes never reach it.
      if (raw.get('ramp') !== '0') ctx.services.provide('firstDraws', new FirstDraws(ctx.renderer, ctx.scene, () => ctx.views[0]?.camera ?? ctx.camera, { ...base, tail: guard && raw.get('ramptail') !== '0' ? (parallel ? TAIL : SERIAL_TAIL) : null, linkAhead: raw.get('linkahead') === '0' ? 0 : base.linkAhead, lateMs: raw.get('herowarm') === '0' ? 0 : FIRST_DRAWS.lateMs, chaseMs: raw.get('warmext') === '0' ? 0 : FIRST_DRAWS.chaseMs }, () => {
        const pipe = ctx.services.get<{ pipeline?: FirstDrawHost }>('render')?.pipeline;
        return { batch: ctx.services.get<CompileBatch>('compileBatch'), post: pipe?.post, systems: pipe?.systems, resetCulling: () => ctx.services.get<{ reset?(): void }>('perfOcclusion')?.reset?.(), probes: ctx.services.get<{ hero?: FirstDrawHost['probes'] }>('buildingsRuntime')?.hero };
      }));
    }
    // Captures must keep every draw and frame, so manual mode only waits for the GPU between new programs.
    if (raw && ctx.params.manual && ctx.params.sandbox === undefined && !raw.has('perf') && raw.get('ramp') !== '0' && ManualPace.supported(ctx.renderer)) {
      ctx.services.provide('manualPace', new ManualPace(ctx.renderer));
    }
    if (raw && !ctx.params.manual && ctx.params.sandbox === undefined && !raw.has('perf') && !raw.has('capture') && raw.get('compileBatch') !== '0' && raw.get('prewarm') !== '0' && CompileBatch.supported(ctx.renderer)) {
      ctx.services.provide('compileBatch', new CompileBatch(ctx.renderer, ctx.scene));
    }
    if (!app?.landmarks || !app.systems || !app.frame || !wantsPlaySettle(ctx)) return;
    s.onWarm = () => {
      if (app.manual) return;
      const chase = !app.camOverride && app.systems!.some((x) => x.slot === 'camera' && !x.stub);
      // The city is switched on right after this call.
      queueMicrotask(() => { try { startEarly(ctx, app.frame!, app.systems!, app.landmarks!, chase); } catch (err) { console.warn('[stream] early start failed', err); } });
    };
  },
};
export default system;
