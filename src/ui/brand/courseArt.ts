/** Optional in-game course previews, published under /__cursor/assets/ui/courses/ by src/ui/menus/dev/capture.mjs. */
import { assetImageUrl, fetchAssetUrl, setImageSrc } from '../../core/assets-io';
import { phoneArt } from '../../phone/menus/art';
import { ImageShelf, onMenuRelease } from '../../phone/menus/release';
import { isPhone } from '../../phone/mode';
import type { TrackInfo } from '../core/catalog';
import type { Ui } from '../core/types';

export interface CourseShot { id: string; version?: string; hero?: string; thumb?: string; timeOfDay?: number; weather?: string }
export interface CoursePhoto { src: string; /** Smaller stand-in shown while src loads. */ low?: string; stale?: boolean; timeOfDay?: number; weather?: string }

const DIR = 'ui/courses/';
let shots = new Map<string, CourseShot>();
let resolveUrl = (p: string) => `/__cursor/assets/${p}`;
let ready: Promise<void> | null = null;
let settled = false;
const waiting = new Set<() => void>();

export function setCourses(m: unknown, url: (p: string) => string = resolveUrl) {
  resolveUrl = url; shots = new Map();
  const list = (m as any)?.courses;
  if (!list || typeof list !== 'object') return;
  for (const [k, v] of Object.entries<any>(Array.isArray(list) ? Object.fromEntries(list.map((e) => [e?.id, e])) : list)) {
    if (v && (typeof v.hero === 'string' || typeof v.thumb === 'string')) shots.set(typeof v.id === 'string' ? v.id : k, v);
  }
}

/** Load the preview list once. Never rejects. */
export function loadCourses(ui: Ui): Promise<void> {
  if (ready) return ready;
  ready = (async () => {
    try {
      if (typeof fetch !== 'function' || ui.ctx?.params?.raw?.has('noart')) return;
      const a = ui.ctx?.assets, path = DIR + 'manifest.json';
      if (a?.json && a.tryLoad) setCourses(await a.tryLoad(a.json(path)), (p) => a.url(p));
      else {
        const res = await fetchAssetUrl(resolveUrl(path));
        const txt = res.ok ? await res.text() : '';
        if (txt.trimStart().startsWith('{')) setCourses(JSON.parse(txt));
      }
    } catch { /* drawn scenes */ } finally {
      settled = true;
      for (const f of waiting) try { f(); } catch { /* ignore */ }
      waiting.clear();
    }
  })();
  return ready;
}
export const coursesSettled = () => settled;
export function whenCourses(fn: () => void) { if (settled) fn(); else waiting.add(fn); }

const desktopFile = (f: unknown) => (typeof f === 'string' && f ? (/^(https?:|data:|blob:|\/)/.test(f) ? f : resolveUrl(DIR + f)) : undefined);
const file = (f: unknown) => { const u = desktopFile(f); return u && isPhone() ? phoneArt(u) : u; };

/** Candidate images, best first. An explicit preview on the track wins over a captured one. */
export function coursePhotos(t: Pick<TrackInfo, 'id' | 'version' | 'preview' | 'def'>, hero: boolean, extra?: string | null): CoursePhoto[] {
  const out: CoursePhoto[] = [];
  const own = t.def?.params?.preview ?? t.preview;
  for (const src of [own, extra]) if (typeof src === 'string' && src && !out.some((o) => o.src === src)) out.push({ src });
  const c = shots.get(t.id);
  if (c) {
    const big = file(c.hero), small = file(c.thumb);
    const meta = { stale: c.version !== undefined && String(c.version) !== String(t.version), timeOfDay: c.timeOfDay, weather: c.weather };
    if (hero && big) out.push({ src: big, low: small, ...meta });
    const src = hero ? small : small ?? big;
    if (src) out.push({ src, ...meta });
  }
  return out;
}

// Decoded images stay referenced so rebuilding a panel never shows an empty frame.
const cache = new Map<string, { img: HTMLImageElement; done: Promise<boolean>; ok?: boolean }>();
let shelf: ImageShelf | null = null;
export function fetchPhoto(src: string): { done: Promise<boolean>; ok?: boolean } {
  if (isPhone()) {
    if (!shelf) { const s = (shelf = new ImageShelf((u, i) => assetImageUrl(u, i).then(() => true), 8)); onMenuRelease(() => s.clear()); }
    return shelf.get(src);
  }
  let e = cache.get(src);
  if (e) return e;
  const img = new Image();
  img.decoding = 'async';
  const entry: { img: HTMLImageElement; done: Promise<boolean>; ok?: boolean } = { img, done: Promise.resolve(false) };
  entry.done = new Promise<boolean>((res) => {
    img.onload = () => { (img.decode?.() ?? Promise.resolve()).catch(() => {}).then(() => res(img.naturalWidth > 0)); };
    img.onerror = () => res(false);
  }).then((ok) => (entry.ok = ok));
  setImageSrc(img, src);
  cache.set(src, (e = entry));
  return e;
}

/** Light grade so a single capture roughly follows a chosen time of day or weather. */
export function photoGrade(c: CoursePhoto, over: { timeOfDay?: number; weather?: string }): string {
  const night = (h: number) => h >= 19.5 || h < 6;
  const f: string[] = [];
  if (over.timeOfDay !== undefined && c.timeOfDay !== undefined) {
    if (night(over.timeOfDay) && !night(c.timeOfDay)) f.push('brightness(.55) saturate(.8) hue-rotate(12deg)');
    else if (!night(over.timeOfDay) && night(c.timeOfDay)) f.push('brightness(1.35) saturate(.9)');
    else if (over.timeOfDay >= 17.5 && over.timeOfDay < 19.5 && c.timeOfDay < 17 && c.timeOfDay >= 6) f.push('sepia(.3) saturate(1.2)');
  }
  if (over.weather && over.weather !== (c.weather ?? 'clear') && over.weather !== 'clear') f.push(over.weather === 'cloudy' ? 'saturate(.75) brightness(.9)' : 'saturate(.6) brightness(.8) contrast(.95)');
  return f.join(' ');
}
