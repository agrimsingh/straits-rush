import { contextLoss } from '../core/contextLoss';
import { reportLoadFailure, wantsLoadGuard } from '../core/loadGuard';
import type { GameParams } from '../core/params';
import { isAutomated } from '../perf/adaptive/select';

/** Live play in an ordinary browser. `?loadGuard=0|1` overrides. */
export function wantsContextGuard(p: GameParams, automated = isAutomated()): boolean {
  return wantsLoadGuard(p) && (!automated || p.raw.has('loadGuard'));
}

/**
 * Whether systems may drop CPU copies. Unlike the reload screen this covers automated live runs and
 * benchmarks, so they exercise what players get. `?release=0|1` overrides, and `?loadGuard=1` turns it on.
 */
export function wantsRelease(p: GameParams): boolean {
  const q = p.raw, f = q.get('release');
  if (f !== null) return !['0', 'false', 'off', 'no'].includes(f);
  if (q.has('loadGuard') && wantsLoadGuard(p)) return true;
  if (p.manual || p.cam || p.view || p.sandbox !== undefined || p.mode === 'spectate') return false;
  if (['manual', 'capture', 'cam', 'standalone', 'cinematic'].some((k) => q.has(k)) || q.get('quality') === 'cinematic') return false;
  return true;
}

interface Host {
  readonly params: GameParams;
  readonly ctx?: { events: { emit(type: 'gl:lost', e: { message: string }): void } };
  pause(p: boolean): void;
}

/**
 * Stop the game for good when the main canvas loses its context. Several systems free their CPU
 * copies after upload, so a restored context would draw broken content.
 */
export function guardContext(app: Host, canvas: EventTarget, automated?: boolean) {
  contextLoss.lost = false;
  contextLoss.canRelease = wantsRelease(app.params);
  contextLoss.guarded = wantsContextGuard(app.params, automated);
  if (!contextLoss.guarded) return;
  canvas.addEventListener('webglcontextlost', (e) => {
    if (contextLoss.lost) return;
    contextLoss.lost = true;
    const message = (e as WebGLContextEvent).statusMessage || 'WebGL context lost';
    reportLoadFailure('graphics', message);
    if (!app.ctx) return;
    try { app.pause(true); app.ctx.events.emit('gl:lost', { message }); } catch (err) { console.warn('[app] context loss handler', err); }
  });
}
