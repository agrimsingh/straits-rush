import type { MapMarker } from '../api';
import type { NavEvent } from '../core/nav';
import type { Feature, FeatureDef } from '../core/types';

export interface CityMapExt {
  ready: Promise<boolean>;
  /** `scale` in px per metre; `rotation` is the heading that points up. */
  draw(g: CanvasRenderingContext2D, v: { x: number; z: number; rotation: number; scale: number; w: number; h: number }): void;
  streetAt(x: number, z: number): string | null;
  markers(): MapMarker[];
  /** Safe road pose near a point. */
  safeSpot(x: number, z: number): { x: number; z: number; heading: number } | null;
  districtAt(x: number, z: number): string | null;
}

const load = () => import('./kit');

export default { id: 'map', order: 20, create(ui): Feature {
  let impl: (CityMapExt & { roam: Feature }) | null = null, loading: Promise<unknown> | null = null, gone = false;
  const el = document.createElement('div'); el.className = 'mp-host';
  let resolve!: (v: boolean) => void;
  const ready = new Promise<boolean>((r) => (resolve = r));
  const ensure = () => (loading ??= ui.ctx.track(load().then((m) => {
    if (gone) { resolve(false); return; }
    impl = m.start(ui);
    if (impl.roam.el) el.appendChild(impl.roam.el);
    if (ui.race && ui.reader) impl.roam.onRaceStart?.(ui.race, ui.reader);
    void impl.ready.then(resolve);
  }).catch((e) => { console.error('[ui] map', e); resolve(false); })));
  // Warm up once the front end has settled so the first open is instant.
  // Direct test routes skip the warm-up unless something asks.
  const idle = ui.menus && ui.ctx.params.hud ? setTimeout(ensure, ui.demo ? 0 : 2500) : 0;
  ui.provide<CityMapExt>('cityMap', {
    get ready() { void ensure(); return ready; },
    draw: (g, v) => { if (impl) impl.draw(g, v); else void ensure(); },
    streetAt: (x, z) => impl?.streetAt(x, z) ?? null,
    markers: () => impl?.markers() ?? [],
    safeSpot: (x, z) => impl?.safeSpot(x, z) ?? null,
    districtAt: (x, z) => impl?.districtAt(x, z) ?? null,
  });
  return {
    el,
    onRaceStart(r, rd) { if (impl) impl.roam.onRaceStart?.(r, rd); else if (rd.view.mode === 'freeroam') void ensure(); },
    onRaceEnd(r) { impl?.roam.onRaceEnd?.(r); },
    frame(f, v) { impl?.roam.frame?.(f, v); },
    onAction: (e: NavEvent) => impl?.roam.onAction?.(e),
    dispose() { gone = true; clearTimeout(idle); impl?.roam.dispose?.(); },
  };
} } satisfies FeatureDef;
