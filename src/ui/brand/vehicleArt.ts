/** Optional bridge to renders and the live preview published by the vehicles module. */
import { fetchAssetUrl, prepareAssetUrls, readyAssetUrl } from '../../core/assets-io';
import { isPhone } from '../../phone/mode';
import type { Ui } from '../core/types';

export type RenderKind = 'racer' | 'kart' | 'combo' | 'item';
export interface Turntable { show(o: { racerId?: string | null; kartId?: string; stockPaint?: boolean }): Promise<void>; emote(e: string): void; rotate(rad: number): void; autoSpin: boolean; dispose(): void }
interface VehicleUi {
  loadVehicleArt?(ctx: unknown): Promise<void>;
  vehicleArtUrl?(kind: RenderKind, id: string): string | null;
  hasVehicleModels?(): boolean;
  createTurntable?(ctx: unknown, canvas: HTMLCanvasElement): Turntable;
}

const loaders = import.meta.glob<VehicleUi>('../../vehicles/ui.ts');
const loader = Object.values(loaders)[0];

let mod: VehicleUi | null = null;
let manifest: Partial<Record<RenderKind, string[]>> & { updated?: string } | null = null;
let base = '/__cursor/assets/vehicles/ui/';
let ready: Promise<void> | null = null;
let settled = false;
const waiting = new Set<() => void>();

/** Load the render list once. Never rejects. */
export function loadArt(ui: Ui): Promise<void> {
  if (ready) return ready;
  ready = (async () => {
    try {
      if (typeof fetch !== 'function' || ui.ctx?.params?.raw?.has('noart')) return;
      // Phones read the render list directly and leave the desktop vehicle code unloaded.
      if (isPhone()) await prepareAssetUrls('vehicles/ui/').catch(() => {});
      else if (loader) {
        mod = await loader().catch(() => null);
        await Promise.resolve(mod?.loadVehicleArt?.(ui.ctx)).catch(() => {});
        // Renders go into markup, so packed ones need their URLs ready beforehand.
        await prepareAssetUrls('vehicles/ui/').catch(() => {});
        if (mod?.vehicleArtUrl) return;
      }
      base = ui.ctx?.assets?.url('vehicles/ui/') ?? base;
      const res = await fetchAssetUrl(base + 'manifest.json');
      if (!res.ok) return;
      const txt = await res.text();
      if (txt.trimStart().startsWith('{')) manifest = JSON.parse(txt);
    } catch { manifest = null; } finally {
      settled = true;
      for (const f of waiting) try { f(); } catch { /* ignore */ }
      waiting.clear();
    }
  })();
  return ready;
}
export const artSettled = () => settled;
export function whenArt(fn: () => void) { if (settled) fn(); else waiting.add(fn); }

export function renderUrl(kind: RenderKind, id: string): string | null {
  if (!id) return null;
  try { const u = mod?.vehicleArtUrl?.(kind, id); if (u) return readyAssetUrl(u); } catch { /* use manifest */ }
  const list = manifest?.[kind];
  return Array.isArray(list) && list.includes(id) ? readyAssetUrl(`${base}${kind}/${id}.webp${manifest?.updated ? `?v=${encodeURIComponent(manifest.updated)}` : ''}`) : null;
}

export interface ModelSet { racers: string[]; karts: string[] }
/** Ids with finished 3D models, or null when the vehicles service is absent. */
export function modelSet(ui: Ui): ModelSet | null {
  try {
    const a = ui.svc('vehicles')?.available?.();
    return a && Array.isArray(a.racers) && Array.isArray(a.karts) ? a : null;
  } catch { return null; }
}

/** Racers with 3D models. The service can start after the first menu opens, so the render list stands in until then. */
export function modelledRacers(ui: Ui, ids: string[]): string[] {
  return modelSet(ui)?.racers ?? ids.filter((id) => renderUrl('racer', id));
}

/** The kart a racer's combo render shows: their favourite, or the stand-in used when that had no model at render time. */
export function comboKart(favourite: string | undefined, fallback: string, kartIds: string[], rendered = (id: string) => !!renderUrl('kart', id)): string {
  const want = favourite ?? fallback, karts = kartIds.filter((id) => rendered(id));
  return karts.includes(want) ? want : karts.includes(fallback) ? fallback : karts[0] ?? want;
}

/** True when finished models exist for this pairing. */
export function hasModel(ui: Ui, racerId: string | null, kartId: string): boolean {
  if (isPhone() || !mod?.createTurntable) return false;
  if (ui.ctx.params.raw.has('live')) return true;
  try {
    const a = ui.svc('vehicles')?.available?.();
    if (mod.hasVehicleModels && !mod.hasVehicleModels()) return false;
    if (a) return (!racerId || a.racers.includes(racerId)) && a.karts.includes(kartId);
  } catch { /* fall through */ }
  return !!renderUrl('kart', kartId) && (!racerId || !!renderUrl('racer', racerId));
}
export function makeTurntable(ui: Ui, canvas: HTMLCanvasElement): Turntable | null {
  if (isPhone()) return null;
  try { return mod?.createTurntable?.(ui.ctx, canvas) ?? null; } catch { return null; }
}
