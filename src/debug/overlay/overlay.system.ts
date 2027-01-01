/**
 * Developer overlay. Only this listener is resident; the panel and 3D views load on first use.
 * Backquote toggles the panel. ?debug= (or game.setDebug) takes any of:
 * stats, fps, collision, walls, line, checkpoints, zones, colliders, wireframe, tiles, all.
 */
import type { GameSystem, WorldContext } from '../../core/world-types';
import { canon } from './flags';
import type { Overlay } from './overlay';

export default (): GameSystem => {
  let ov: Overlay | null = null, loading: Promise<Overlay> | null = null, gone = false;
  let ctx: WorldContext;
  const undo: (() => void)[] = [];
  let compact = false;
  const errors: { source: string; message: string }[] = [];

  const ensure = () => (loading ??= ctx.track(import('./overlay').then((m) => {
    ov = new m.Overlay(ctx, errors);
    if (gone) ov.dispose();
    return ov;
  })));
  const wanted = () => [...ctx.params.debug].some((f) => canon(f));
  const sync = () => {
    if (ov) ov.sync(compact);
    else if (wanted()) void ensure().then((o) => { if (!gone) { o.sync(compact); } });
  };
  const toggle = () => {
    const open = [...ctx.params.debug].find((f) => canon(f) === 'stats') ?? ([...ctx.params.debug].find((f) => canon(f) === 'fps'));
    if (open && (compact || canon(open) === 'fps')) { compact = false; if (open !== 'stats') { ctx.game.setDebug(open, false); } ctx.game.setDebug('stats', true); return; }
    compact = false;
    ctx.game.setDebug(open ?? 'stats', !open);
  };

  return {
    id: 'debug-overlay', order: 200, inSandbox: true,
    init(c) {
      ctx = c;
      // Take over the engine's built-in stats and collision views.
      c.services.provide('debugViews', {
        handles: (flag: string) => !gone && !!canon(flag),
        set: (flag: string, on: boolean) => {
          if (canon(flag) === 'stats' && !on) compact = false;
          queueMicrotask(() => { if (!gone) sync(); });
        },
      });

      const ac = new AbortController(), o = { capture: true, signal: ac.signal };
      let lastKey = 0;
      addEventListener('keydown', (e) => {
        if (e.code !== 'Backquote' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
        const t = e.target as HTMLElement | null;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        lastKey = performance.now(); toggle();
      }, o);
      // Rebound keys arrive only as an input action.
      undo.push((c.events as any).on('input:action', (e: any) => { if (e?.action === 'toggleDebug' && performance.now() - lastKey > 500) toggle(); }));
      // The player's FPS preference gets the small readout.
      undo.push((c.events as any).on('ui:settings', (e: any) => { if (e?.key === 'showFps') compact = !!e.settings?.showFps; }));
      const note = (source: string, message: string) => { if (errors.length < 50) errors.push({ source, message: String(message).slice(0, 240) }); };
      addEventListener('error', (e) => note('window', e.message), { signal: ac.signal });
      addEventListener('unhandledrejection', (e) => note('promise', e.reason?.message ?? e.reason), { signal: ac.signal });
      undo.push(() => ac.abort());

      if (!c.params.raw.has('debug') && c.params.debug.has('stats')) compact = true;
      if (wanted()) void ensure().then((x) => { if (!gone) x.sync(compact); });
    },
    onRaceStart() { ov?.raceChanged(); },
    onRaceEnd() { ov?.raceEnded(); },
    lateUpdate(f) { if (ov !== null) ov.frame(f); },
    dispose() { gone = true; undo.forEach((f) => f()); ov?.dispose(); ov = null; },
  };
};
