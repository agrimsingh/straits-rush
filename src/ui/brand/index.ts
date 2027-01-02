/**
 * Shared visual kit. Keep these exports stable: every feature folder imports them.
 * Functions ending in Svg return markup strings; the others return fresh elements.
 */
import './theme.css';
import { phoneArt } from '../../phone/menus/art';
import { isPhone } from '../../phone/mode';
import { DEFAULTS, type Catalog, type TrackInfo } from '../core/catalog';
import { esc, fitOutline, frag, h, outlinePath } from '../core/dom';
import type { Ui } from '../core/types';
import { classSvg, CREST, cupSvg, trophyBody } from './badges';
import { iconBody } from './icons';
import { itemBody, resolveItem, unknownItemBody } from './items';
import { kartSvg } from './karts';
import { emblemBody, faviconMarkup, logoMarkup, type LogoVariant } from './logo';
import { racerSvg, seatedRacer, sleeve } from './racers';
import { coursePhotos, coursesSettled, fetchPhoto, loadCourses, photoGrade, whenCourses, type CoursePhoto } from './courseArt';
import { courseSvg, MODE_COLORS, modeScene, trackScene } from './scenes';
import { artSettled, comboKart, hasModel, loadArt, makeTurntable, renderUrl, whenArt, type Turntable } from './vehicleArt';

export { ICON_NAMES, hasIcon, iconPath } from './icons';
export { ITEM_ICON_IDS } from './items';
export { PALETTE, type LogoVariant } from './logo';
export { cupMark } from './badges';
export { MODE_COLORS } from './scenes';
export { modelledRacers, renderUrl as vehicleRenderUrl } from './vehicleArt';

export type ArtKind = 'racer' | 'kart' | 'cup' | 'mode' | 'track' | 'class';

/** 24×24 line icon using currentColor. Unknown names fall back to a neutral glyph. */
export function iconSvg(name: string, cls = ''): string {
  return `<svg class="sr-icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="bevel" aria-hidden="true">${iconBody(name)}</svg>`;
}
export const icon = (name: string, cls = '') => frag(iconSvg(name, cls));

/**
 * Full-colour item icon (48×48 design grid). Accepts item or family ids, plus guli, tingkat and skip.
 * Triple ids draw `count` copies (three by default); pass `count` above 1 on a family id for a pair or trio.
 */
export function itemSvg(id: string, cat?: Catalog, count?: number): string {
  const it = cat?.item(id);
  const hit = resolveItem(it?.id ?? id, it?.family, it?.role);
  const n = count ?? (hit?.[1] ? 3 : 1);
  const shown = Math.max(1, Math.min(3, Math.round(n) || 1));
  const render = (!hit?.[1] || shown === 3) && (hit?.[1] || shown === 1) ? renderUrl('item', hit ? (hit[1] ? (it?.id ?? id) : hit[0]) : id) : null;
  const body = render ? `<image href="${esc(render)}" x="-2" y="-2" width="52" height="52"${hit?.[0] === 'sky_toll' ? ' class="sr-item-lift"' : ''}/>` : hit ? itemBody(hit[0], shown) : unknownItemBody(esc(it?.color ?? '#0FA3A0'));
  return `<svg class="sr-item-icon" viewBox="0 0 48 48" data-count="${count ?? 1}" data-item="${esc(hit?.[0] ?? 'unknown')}">${body}</svg>`;
}
export const itemIcon = (ui: Ui, id: string, count?: number) => frag(itemSvg(id, ui.catalog, count));

export function guliSvg(): string {
  const r = renderUrl('item', 'guli');
  return `<svg class="sr-guli" viewBox="0 0 48 48" aria-hidden="true">${r ? `<image href="${esc(r)}" width="48" height="48"/>` : itemBody('guli')}</svg>`;
}

export function emblemSvg(mono = false): string {
  return `<svg class="sr-emblem" viewBox="0 0 64 64" aria-hidden="true">${mono ? emblemBody('currentColor', 'currentColor') : emblemBody()}</svg>`;
}
export const emblem = (mono = false) => frag(emblemSvg(mono));
/** The game logo. The accessible name always comes from GAME_TITLE. `mono` draws everything in currentColor. */
export function logoSvg(variant: LogoVariant = 'full'): string { return logoMarkup(variant); }
export const logo = (variant: LogoVariant = 'full') => frag(logoSvg(variant));

/** Crest rating marks. */
export function crests(n: number, max = 3): HTMLElement {
  return h('span.sr-crests', { role: 'img', 'aria-label': `${n} of ${max} crests` }, Array.from({ length: max }, (_, i) => frag(`<svg viewBox="0 0 24 24" class="${i < n ? 'on' : ''}" aria-hidden="true"><path d="${CREST}" fill="currentColor"/><path d="M4 21.5c3-1.6 5 1.6 8 0s5 1.6 8 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`)));
}
/** Gold, silver, bronze trophy for place 1..3. Pass a cup id for that cup's shape. */
export function trophySvg(place: number, cupId?: string): string {
  return `<svg class="sr-trophy" data-place="${place}" viewBox="0 0 64 80" aria-hidden="true">${trophyBody(place, cupId)}</svg>`;
}
export function trophy(place: number, cupId?: string): Element { return frag(trophySvg(place, cupId)); }

export interface ArtOpts { size?: 'thumb' | 'hero'; color?: string; racerId?: string; kartId?: string; /** Kart hero: accept the racer's combo render even in another kart. */ anyCombo?: boolean; /** Track art: override sky. */ timeOfDay?: number; weather?: string; /** Track art: leave the outline off a photo. */ bare?: boolean; /** Track art: set the outline on a dark plate over a photo. */ plate?: boolean }

const CLASS_COLORS = ['#5BD39A', '#3CC4C0', '#FFB21E', '#FF6A4D'];
export const classColor = (pips: number) => CLASS_COLORS[Math.max(0, Math.min(3, pips - 1))];

/**
 * Artwork for a thing. `size: 'thumb'` is a compact badge; 'hero' is a large preview.
 * Racer, kart, cup and class heroes have transparent backgrounds. A kart hero with `racerId` seats that racer.
 * Returned element fills its container.
 */
export function art(ui: Ui, kind: ArtKind, id: string, opts: ArtOpts = {}): HTMLElement {
  const cat = ui.catalog, hero = opts.size === 'hero';
  void loadArt(ui);
  let photo: string | null = null;
  try { photo = ui.svc('uiPreview', 'vehiclePreview')?.portrait?.(kind, id) ?? null; } catch { /* drawn */ }
  const el = h(`div.sr-art.sr-art--${kind}.sr-art--${opts.size ?? 'thumb'}`);
  let color = opts.color ?? '#0FA3A0', label = id;
  let draw: () => string;
  let find: () => string | null = () => null;

  switch (kind) {
    case 'racer': {
      const r = cat.racer(id);
      photo ??= r.portrait ?? null; color = opts.color ?? r.color; label = r.name;
      draw = () => racerSvg(r, color, hero); find = () => { const u = renderUrl('racer', r.id); return u && !hero && isPhone() ? phoneArt(u) : u; };
      break;
    }
    case 'kart': {
      const k = cat.kart(id), r = opts.racerId ? cat.racer(opts.racerId) : null;
      photo ??= k.portrait ?? null; color = opts.color ?? (r ? r.color : k.paint.primary); label = k.name;
      const combo = !!(hero && r);
      draw = () => kartSvg(k.id, { a: color, b: r ? r.palette?.secondary ?? k.paint.secondary : k.paint.secondary, t: k.paint.trim }, hero, combo && r ? { bust: seatedRacer(r), arm: r.id === 'brine' ? '' : sleeve(r) } : null);
      // A seated preview keeps its driver: without a matching combo render it stays drawn.
      find = () => (combo ? (opts.anyCombo || comboKart(r!.favoredKarts?.[0], DEFAULTS.kart, ui.catalog.karts.map((x) => x.id)) === k.id ? renderUrl('combo', r!.id) : null) : renderUrl('kart', k.id));
      break;
    }
    case 'cup': {
      const c = cat.cup(id); color = opts.color ?? c?.color ?? color; label = c?.name ?? id;
      draw = () => cupSvg(id, color, label);
      break;
    }
    case 'mode': {
      const m = cat.mode(id); color = opts.color ?? MODE_COLORS[m.mode] ?? color; label = m.name;
      draw = () => modeScene(m.mode);
      break;
    }
    case 'class': {
      const c = cat.speedClass(id); color = opts.color ?? classColor(c.pips); label = c.name;
      draw = () => classSvg(c.pips, cat.speedClasses.length, color);
      break;
    }
    case 'track': return trackArt(ui, el, id, hero, opts, photo);
    default: { const never: never = kind; void never; draw = () => cupSvg(id, color); }
  }
  el.style.setProperty('--c', color);
  const fallback = () => { el.classList.remove('has-photo'); el.innerHTML = draw(); };
  const put = (src: string) => {
    const img = h('img', { src, alt: label, draggable: 'false', decoding: 'async' });
    img.onerror = () => { if (img.parentNode === el) fallback(); };
    const show = () => { el.replaceChildren(img); el.classList.add('has-photo'); };
    if (el.firstChild) { img.onload = () => { if (!el.querySelector('canvas')) show(); }; return; }
    show();
  };
  const src = photo ?? find();
  if (src) put(src);
  else {
    fallback();
    if (!artSettled() && (kind === 'racer' || kind === 'kart')) whenArt(() => { const u = find(); if (u) put(u); });
  }
  return el;
}

function trackArt(ui: Ui, el: HTMLElement, id: string, hero: boolean, opts: ArtOpts, extra: string | null): HTMLElement {
  const t = ui.catalog.track(id), over = { timeOfDay: opts.timeOfDay, weather: opts.weather };
  void loadCourses(ui);
  const draw = () => { el.classList.remove('has-photo'); el.innerHTML = trackScene(t ?? { id }, hero, over); };
  if (!t) { draw(); return el; }
  const show = (c: CoursePhoto, src: string, fade: boolean) => {
    const img = h('img', { src, alt: t.name, draggable: 'false', decoding: fade ? 'async' : 'sync', class: fade ? 'is-fading' : '' });
    const grade = photoGrade(c, over);
    if (grade) img.style.filter = grade;
    if (c.stale) el.dataset.stale = '1';
    const prev = el.querySelector('img');
    if (prev && el.classList.contains('has-photo')) { prev.replaceWith(img); return; }
    el.classList.add('has-photo');
    const under = fade ? el.querySelector(':scope > .sr-scene') : null;
    el.replaceChildren(...(under ? [under] : []), img, h('i.sr-shade'));
    if (under) { img.classList.add('is-over'); setTimeout(() => { under.remove(); img.classList.remove('is-over'); }, 300); }
    const line = opts.bare ? '' : opts.plate ? courseSvg(t, true, 2.1, true) : courseSvg(t, hero, hero ? 2 : 1.5);
    if (line) {
      const inset = h(opts.plate ? 'div.sr-inset.sr-inset--plate' : 'div.sr-inset', { html: line });
      if (opts.plate) inset.style.setProperty('--ratio', inset.firstElementChild?.getAttribute('data-ratio') ?? '1.36');
      el.appendChild(inset);
    }
  };
  const run = () => {
    const list = coursePhotos(t, hero, extra).filter((c) => fetchPhoto(c.src).ok !== false);
    const first = list[0];
    if (!first) { if (!el.firstChild) draw(); return; }
    if (fetchPhoto(first.src).ok) { show(first, first.src, false); return; }
    const low = first.low && fetchPhoto(first.low).ok ? first.low : null;
    if (low) show(first, low, false);
    else if (!el.firstChild) draw();
    void (async () => {
      for (const c of list) if (await fetchPhoto(c.src).done) { show(c, c.src, !el.classList.contains('has-photo')); return; }
      draw();
    })();
  };
  if (coursesSettled() || coursePhotos(t, hero, extra).length) run();
  else {
    draw();
    whenCourses(run);
  }
  return el;
}

/** Warm the cache so switching between courses is instant. */
export function preloadCourses(ui: Ui, ids: string[], hero = false) {
  if (isPhone()) return;
  void loadCourses(ui).then(() => {
    for (const id of ids) {
      const t = ui.catalog.track(id), c = t && coursePhotos(t, hero)[0];
      if (c) { if (c.low) fetchPhoto(c.low); fetchPhoto(c.src); }
    }
  });
}

export interface LivePreview { el: HTMLElement; show(racerId: string | null, kartId: string, opts?: ArtOpts): void; emote(name: 'select' | 'cheer' | 'win' | 'lose'): void; rotate(rad: number): void; suspend(): void; dispose(): void }

/**
 * Large preview of a racer in a kart. Uses the live 3D turntable when finished models exist and drawn or
 * rendered art otherwise. Keep one open at a time and call dispose().
 */
export function livePreview(ui: Ui): LivePreview {
  const el = h('div.sr-live');
  const slot = h('div.sr-live-art');
  el.appendChild(slot);
  let tt: Turntable | null = null, canvas: HTMLCanvasElement | null = null, key = '', dead = false;
  const stop = () => { try { tt?.dispose(); } catch { /* ignore */ } tt = null; canvas?.remove(); canvas = null; el.classList.remove('is-live'); };
  const api: LivePreview = {
    el,
    show(racerId, kartId, opts = {}) {
      const k = `${racerId}|${kartId}|${opts.color ?? ''}`;
      if (dead || k === key) return;
      key = k;
      slot.replaceChildren(art(ui, 'kart', kartId, { ...opts, size: 'hero', racerId: racerId ?? undefined }));
      if (racerId) el.style.setProperty('--c', ui.catalog.racer(racerId).color);
      if (!artSettled()) { whenArt(() => { if (!dead && key === k) go(racerId, kartId); }); return; }
      go(racerId, kartId);
    },
    emote(n) { try { tt?.emote(n); } catch { /* ignore */ } },
    rotate(rad) { try { tt?.rotate(rad); } catch { /* ignore */ } },
    suspend() { key = ''; stop(); },
    dispose() { dead = true; stop(); },
  };
  function go(racerId: string | null, kartId: string) {
    if (isPhone() || !hasModel(ui, racerId, kartId)) { el.classList.remove('is-live'); canvas?.remove(); return; }
    if (!tt) {
      canvas = h('canvas.sr-live-canvas', { width: 840, height: 560 });
      tt = makeTurntable(ui, canvas);
      if (!tt) { canvas = null; return; }
      tt.autoSpin = !ui.settings.value.reducedMotion;
      let x0: number | null = null;
      canvas.addEventListener('pointerdown', (e) => { x0 = e.clientX; canvas?.setPointerCapture(e.pointerId); });
      canvas.addEventListener('pointermove', (e) => { if (x0 === null) return; api.rotate((e.clientX - x0) * 0.01); x0 = e.clientX; });
      canvas.addEventListener('pointerup', () => (x0 = null));
      canvas.addEventListener('pointercancel', () => (x0 = null));
    }
    const want = key, t = tt;
    Promise.resolve(t.show({ racerId, kartId })).then(() => {
      if (dead || tt !== t || want !== key || !canvas) return;
      if (!canvas.parentNode) el.appendChild(canvas);
      el.classList.add('is-live');
    }).catch(() => { if (tt === t) stop(); });
  }
  return api;
}

export function trackSvg(t: Pick<TrackInfo, 'outline' | 'layout'>, w = 200, hh = 140): string {
  const f = fitOutline(t.outline, w, hh, 14);
  return `<svg class="sr-outline" viewBox="0 0 ${w} ${hh}"><path d="${outlinePath(t.outline, f, t.layout === 'circuit')}" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/></svg>`;
}

export function applyTheme(ui: Ui, _root: HTMLElement) {
  let link = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
  link.type = 'image/svg+xml'; link.href = 'data:image/svg+xml,' + encodeURIComponent(faviconMarkup());
  if (!ui?.ctx?.params?.hud) return;
  const p = Promise.all([loadArt(ui), loadCourses(ui)]);
  if (ui.menus) {
    ui.ctx.track?.(Promise.race([p, new Promise((r) => setTimeout(r, 1500))]));
    preloadCourses(ui, (ui.catalog?.tracks ?? []).map((t) => t.id));
    if (ui.flow?.sel?.trackId) preloadCourses(ui, [ui.flow.sel.trackId], true);
  }
}
export { createBackdrop, type Backdrop } from './backdrop';
