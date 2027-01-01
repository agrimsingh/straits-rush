/** Shared building blocks of the redesigned menus. */
import type { TrackInfo } from '../core/catalog';
import { fitOutline, h, outlinePath, text } from '../core/dom';
import type { NavAction } from '../core/nav';
import type { Ui } from '../core/types';
import { clock, plate, stageOf, type Move } from './plates';

export const two = (n: number) => String(n).padStart(2, '0');
export const step = (a: NavAction) => (a === 'left' ? -1 : a === 'right' ? 1 : 0);
export const mv = (d: number): Move => (d < 0 ? 'left' : 'right');
export const HUES = ['#E8432A', '#F2B705', '#1E7FD8', '#1FA36A', '#E8E4DA'];
export const MODE_HUE: Record<string, string> = { race: HUES[0], gp: HUES[1], timetrial: HUES[2], freeroam: HUES[3], knockout: HUES[4] };

/** Headline broken over two lines. */
export function headline(tag: string, s: string) {
  const w = s.split(' '), cut = w.length > 2 ? w.length - 1 : 1, lines = w.length > 1 ? [w.slice(0, cut).join(' '), w.slice(cut).join(' ')] : w;
  const e = h(`${tag}.im-hl`, null, lines.map((l, i) => h(i ? 'em' : 'span', null, l)));
  e.style.setProperty('--len', String(Math.max(...lines.map((l) => l.length))));
  return e;
}
export const mark = () => h('div.im-mark', { role: 'img', 'aria-label': 'Straits Rush' }, h('span', null, 'Straits'), h('em', null, 'Rush'));
export const fig = (v: string, l: string) => h('div.im-fig', null, h('b', null, v), h('small', null, l));

export interface KitOpts {
  /** Keep the stage behind this screen even while a race is running. */
  stage?: boolean;
  /** Leave out the wash and tyre marks, for overlays. */
  bare?: boolean;
}
export function kit(ui: Ui, name: string, o: KitOpts = {}) {
  const st = stageOf(ui), timers = new Set<number>();
  const el = h(`div.im.im-${name}`, { 'data-stage': o.stage }, !o.bare && [h('div.im-wash'), h('i.im-skid')]);
  const later = (fn: () => void, ms: number) => { const t = window.setTimeout(() => { timers.delete(t); fn(); }, ui.settings.value.reducedMotion ? 0 : ms); timers.add(t); return t; };
  const cancel = () => { timers.forEach(clearTimeout); timers.clear(); };
  const key = (a: NavAction) => h('kbd.im-key', { 'data-k': a }, ui.input.glyph(a));
  const off = ui.on('device', () => { for (const k of el.querySelectorAll<HTMLElement>('[data-k]')) text(k, ui.input.glyph(k.dataset.k as NavAction)); });
  const btn = (cls: string, on: () => void, ...kids: any[]) => h(`button.${cls}`, { type: 'button', tabindex: '-1', onclick: (e: Event) => { e.stopPropagation(); on(); } }, kids);
  const go = (label: string, on: () => void) => btn('im-go', on, h('span', null, label), key('confirm'), h('i.im-arr', null, '›'));
  const mast = (left: Node | string, right?: Node | null) => h('header.im-mast', null, h('div', null, left), right);
  /** Secondary action with its shortcut. */
  const act = (a: NavAction, label: string, on: () => void) => btn('im-act', on, key(a), h('span', null, label));
  /** Brief confirmation stamp. */
  const stamp = (label: string) => { el.querySelector(':scope > .im-stamp')?.remove(); const s = h('div.im-stamp', { 'aria-hidden': 'true' }, label); el.appendChild(s); setTimeout(() => s.remove(), 700); };
  return { st, el, later, cancel, key, btn, go, act, stamp, mast, dispose: () => { off(); cancel(); } };
}
/** Replace a host's content. `host.dataset.move` ('left', 'right', 'in') varies the entrance. */
export function swap(host: HTMLElement, ...kids: (Node | false | null | undefined | string)[]) {
  host.replaceChildren(...kids.filter((k): k is Node | string => !!k));
  host.classList.remove('im-in'); void host.offsetWidth; host.classList.add('im-in');
}
export const caption = (id: string) => { const p = plate(id); return p ? h('div.im-cap', null, h('i'), h('span', null, p.place)) : h('div.im-cap'); };

export function route(t: TrackInfo | undefined, w: number, hh: number, edge = false) {
  if (!t || t.outline.length < 2) return h('span');
  const f = fitOutline(t.outline, w, hh, 8), d = outlinePath(t.outline, f, t.layout === 'circuit'), a = t.outline[0];
  return h('span.im-route', { html: `<svg viewBox="0 0 ${w} ${hh}">${edge ? `<path class="im-route-edge" d="${d}" pathLength="1"/>` : ''}<path d="${d}" pathLength="1"/><circle cx="${f.X(a.x).toFixed(1)}" cy="${f.Y(a.z).toFixed(1)}" r="5"/></svg>` });
}

/** Place and clock time of a plate. */
export const timedCaption = (id: string) => { const p = plate(id); return p ? h('div.im-cap', null, h('b', null, clock(p.time)), h('i'), h('span', null, p.place)) : h('div.im-cap'); };
