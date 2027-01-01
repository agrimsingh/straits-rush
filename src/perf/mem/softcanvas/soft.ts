// Keeps the 2D canvases that paint textures in main memory. Chromium otherwise gives each one a GPU
// surface, and while loading also holds GPU copies of every image drawn into them and large upload buffers.
// The build (scripts/softcanvas.mjs) routes `getContext('2d')` in world code through here. Safe in workers.
import { memSave } from '../flags';

/** Smaller canvases are left alone. */
export const MIN_TEXELS = 256 * 256;
/** Workers don't see the page query, so the page tells them through their name. */
export const WORKER_TAG = 'softcanvas';

interface Nav { userAgent?: string; userAgentData?: { mobile?: boolean; brands?: { brand: string }[] } }
interface Scope { WorkerGlobalScope?: unknown; name?: string; navigator?: Nav; Worker?: typeof Worker }

/** Desktop Chromium only: other engines ignore the hint or rasterise differently. */
export function isDesktopChromium(nav: Nav | undefined): boolean {
  const d = nav?.userAgentData;
  if (!d || d.mobile || /Android|Mobile|iPhone|iPad/.test(nav?.userAgent ?? '')) return false;
  return !!d.brands?.some((b) => b.brand === 'Chromium');
}

export function decide(g: Scope, on = memSave('softcanvas')): boolean {
  if (typeof g.WorkerGlobalScope !== 'undefined') return g.name === WORKER_TAG;
  return on && isDesktopChromium(g.navigator);
}

let active: boolean | undefined;
export const softStats = { contexts: 0, bytes: 0 };

export const softOn = () => (active ??= decide(globalThis as Scope));
/** For tests. */
export function setSoft(on: boolean | undefined) { active = on; }

/** Context settings for a canvas that only feeds textures. */
export function softCanvas(c: { width: number; height: number; isConnected?: boolean } | null | undefined, o?: CanvasRenderingContext2DSettings): CanvasRenderingContext2DSettings | undefined {
  if (!c || !softOn() || c.isConnected) return o;
  const n = c.width * c.height;
  if (!(n >= MIN_TEXELS)) return o;
  softStats.contexts++; softStats.bytes += n * 4;
  return { ...o, willReadFrequently: true };
}

/** Pass the decision on to workers started from here. */
export function tagWorkers(g: Scope = globalThis as Scope) {
  const W = g.Worker;
  if (!W || !softOn() || (W as any).__soft) return;
  class Tagged extends W {
    constructor(url: string | URL, o?: WorkerOptions) { super(url, o?.name ? o : { ...o, name: WORKER_TAG }); }
  }
  (Tagged as any).__soft = true;
  g.Worker = Tagged;
  (g as any).__softCanvas = softStats;
}
