/** Shared controls for the system screens. */
import './system.css';
import { icon, iconSvg } from '../brand';
import { attr, h, text, toggle } from '../core/dom';
import { navItem, type NavEvent } from '../core/nav';
import type { Ui } from '../core/types';
import { button, type BtnOpts } from '../core/widgets';

export const btn = (label: string, ic: string, on: () => void, o: BtnOpts = {}) => button(label, on, { icon: iconSvg(ic), id: label, group: 'rows', ...o, cls: `sy-btn ${o.cls ?? ''}` });
export const eyebrow = (t: string, ic?: string) => h('div.sy-eyebrow', null, ic && icon(ic), h('span', null, t));
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const pct = (v: number) => `${Math.round(v * 100)}%`;

export const backHome = (ui: Ui, e: NavEvent) => {
  if (e.action !== 'back' || ui.root.querySelectorAll('.sr-screen').length > 1 || ui.race) return false;
  ui.sfx('back'); ui.reset('home'); return true;
};

export const backBtn = (ui: Ui) => h('button.sy-backbtn', { type: 'button', tabindex: '-1', 'aria-label': 'Back', onclick: () => ui.input.emit('back') }, icon('back'));

/** A scrollbar that stays visible, since overlay scrollbars vanish on many systems. */
export function scrollBox(view: HTMLElement, onGrab?: () => void): HTMLElement {
  const thumb = h('i'), bar = h('div.sy-sbar', { 'aria-hidden': 'true' }, thumb);
  const box = h('div.sy-sbox', null, view, bar);
  view.classList.add('sy-sview');
  const sync = () => {
    const H = view.clientHeight, T = view.scrollHeight, on = T > H + 4;
    toggle(box, 'can-scroll', on);
    if (!on) return;
    const th = Math.max(36, (H * H) / T);
    thumb.style.height = `${th}px`;
    thumb.style.transform = `translateY(${(view.scrollTop / (T - H)) * (H - th)}px)`;
  };
  let grab: number | null = null;
  const to = (y: number) => { const r = bar.getBoundingClientRect(), th = thumb.offsetHeight; view.scrollTop = clamp((y - r.top - grab!) / Math.max(1, r.height - th), 0, 1) * (view.scrollHeight - view.clientHeight); };
  bar.addEventListener('pointerdown', (e) => {
    onGrab?.();
    const t = thumb.getBoundingClientRect();
    grab = e.target === thumb ? e.clientY - t.top : t.height / 2;
    bar.setPointerCapture(e.pointerId); e.preventDefault(); to(e.clientY);
  });
  bar.addEventListener('pointermove', (e) => { if (grab !== null) to(e.clientY); });
  const up = () => { grab = null; };
  bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  view.addEventListener('scroll', sync, { passive: true });
  if (typeof ResizeObserver === 'function') new ResizeObserver(sync).observe(view);
  new MutationObserver(sync).observe(view, { childList: true });
  (box as any).sync = sync;
  return box;
}

export interface Row extends HTMLElement { redraw(): void; act: string }

interface Base { id: string; label: string; icon?: string; note?: () => string; lock?: () => string; onFocus?: () => void }
type Call<T> = { get: () => T; set: (v: T) => void };

function frame(kind: string, b: Base, role: string, ctl: Node, act: string) {
  const note = h('small.sy-note');
  const el = h(`div.sy-row.sy-${kind}`, { role, 'aria-label': b.label, 'data-noclick': '' },
    b.icon && h('span.sy-row-icon', null, icon(b.icon)),
    h('span.sy-row-label', null, h('span', null, b.label), note), ctl) as unknown as Row;
  el.act = act;
  const locked = () => !!b.lock?.();
  const sync = () => {
    const l = b.lock?.() ?? '';
    text(note, l || (b.note?.() ?? ''));
    if (l) attr(el, 'aria-disabled', 'true'); else if (el.hasAttribute('aria-disabled')) el.removeAttribute('aria-disabled');
  };
  return { el, sync, locked };
}

export function toggleRow(ui: Ui, o: Base & Call<boolean>): Row {
  const word = h('span.sy-switch-word');
  const { el, sync, locked } = frame('toggle', o, 'switch', h('span.sy-switch', null, word, h('span.sy-track', null, h('i'))), 'Toggle');
  el.dataset.sfx = 'toggle';
  const flip = (v = !o.get()) => { if (locked()) return; if (v !== o.get()) o.set(v); el.redraw(); };
  el.redraw = () => { const v = o.get(); sync(); toggle(el, 'is-on', v); attr(el, 'aria-checked', String(v)); text(word, v ? 'On' : 'Off'); };
  navItem(el, { id: o.id, group: 'rows', onConfirm: () => flip(), onAdjust: (d) => flip(d > 0), onFocus: o.onFocus });
  el.addEventListener('click', () => click(ui, el, locked(), () => flip(), 'toggle'));
  el.redraw();
  return el;
}
function click(ui: Ui, el: HTMLElement, locked: boolean, fn: () => void, s: 'toggle' | 'slider') {
  el.dispatchEvent(new CustomEvent('sy-focus', { bubbles: true }));
  if (locked) { ui.sfx('error'); return; }
  ui.sfx(s); fn();
}

export interface Choice<T> { v: T; label: string; icon?: string }
export function stepRow<T>(ui: Ui, o: Base & Call<T> & { choices: Choice<T>[] | (() => Choice<T>[]) }): Row {
  const list = () => (typeof o.choices === 'function' ? o.choices() : o.choices);
  const val = h('span.sy-step-val'), pips = h('span.sy-pips', { 'aria-hidden': 'true' });
  const { el, sync, locked } = frame('step', o, 'spinbutton', h('span.sy-stepper', null,
    h('span.sy-arrow', { 'data-d': '-1' }, icon('left')), h('span.sy-step-mid', null, val, pips), h('span.sy-arrow', { 'data-d': '1' }, icon('right'))), 'Change');
  const at = () => Math.max(0, list().findIndex((c) => c.v === o.get()));
  el.dataset.sfx = 'toggle';
  let drawn = '';
  el.redraw = () => {
    sync();
    const l = list(), i = at(), c = l[i], sig = c ? `${i}/${l.length}/${c.label}/${c.icon ?? ''}` : '';
    if (sig === drawn) return;
    drawn = sig;
    val.replaceChildren(...(c?.icon ? [icon(c.icon)] : []), c?.label ?? '');
    pips.replaceChildren(...l.map((_, k) => h('i', { class: k === i ? 'on' : '' })));
    attr(el, 'aria-valuetext', c?.label ?? '');
  };
  const adj = (d: number) => { const l = list(); if (locked() || !l.length) return; o.set(l[(at() + d + l.length) % l.length].v); el.redraw(); };
  navItem(el, { id: o.id, group: 'rows', onAdjust: adj, onConfirm: () => adj(1), onFocus: o.onFocus });
  el.addEventListener('click', (e) => { const a = (e.target as Element).closest<HTMLElement>('[data-d]'); click(ui, el, locked(), () => adj(a ? Number(a.dataset.d) : 1), 'toggle'); });
  el.redraw();
  return el;
}

export const snap = (v: number, min: number, max: number, step: number) => clamp(Math.round((Math.round((v - min) / step) * step + min) * 1e4) / 1e4, min, max);

export function sliderRow(ui: Ui, o: Base & Call<number> & { min: number; max: number; step: number; mark?: number; fmt?: (v: number) => string; live?: boolean }): Row {
  const fmt = o.fmt ?? pct;
  const frac = (v: number) => clamp((v - o.min) / (o.max - o.min), 0, 1);
  const rail = h('span.sy-rail', null, h('span.sy-fill'), o.mark !== undefined && h('span.sy-mark', { style: `left:${frac(o.mark) * 100}%` }), h('span.sy-knob'));
  const hit = h('span.sy-hit', null, rail), val = h('span.sy-val.sr-mono');
  const { el, sync, locked } = frame('slider', o, 'slider', h('span.sy-slide', null,
    h('span.sy-arrow.sy-nudge', { 'data-d': '-1' }, icon('minus')), hit, h('span.sy-arrow.sy-nudge', { 'data-d': '1' }, icon('plus')), val), '');
  attr(el, 'aria-valuemin', String(o.min)); attr(el, 'aria-valuemax', String(o.max));
  el.dataset.sfx = 'slider';
  let shown = NaN, pending: number | null = null;
  const cur = () => { if (pending !== null) return pending; const v = Number(o.get()); return Number.isFinite(v) ? v : o.min; };
  const paint = (v: number) => {
    sync();
    if (v === shown) return;
    shown = v; text(val, fmt(v)); rail.style.setProperty('--f', String(frac(v)));
    attr(el, 'aria-valuenow', String(v)); attr(el, 'aria-valuetext', fmt(v));
  };
  el.redraw = () => paint(cur());
  const put = (v: number) => { const n = snap(v, o.min, o.max, o.step); if (n !== o.get()) o.set(n); el.redraw(); };
  const adj = (d: number) => { if (!locked()) put(cur() + d * o.step); };
  navItem(el, { id: o.id, group: 'rows', onAdjust: adj, onFocus: o.onFocus });

  const fromX = (x: number) => { const r = rail.getBoundingClientRect(); return snap(o.min + clamp((x - r.left) / Math.max(1, r.width), 0, 1) * (o.max - o.min), o.min, o.max, o.step); };
  let lastTick = 0;
  const drag = (x: number) => {
    const v = fromX(x);
    if (v === cur()) return;
    if (o.live === false) { pending = v; paint(v); } else put(v);
    const now = performance.now();
    if (now - lastTick > 60) { lastTick = now; ui.sfx('slider'); }
  };
  hit.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    el.dispatchEvent(new CustomEvent('sy-focus', { bubbles: true }));
    if (locked()) { ui.sfx('error'); return; }
    hit.setPointerCapture(e.pointerId); el.classList.add('is-drag'); e.preventDefault(); drag(e.clientX);
  });
  hit.addEventListener('pointermove', (e) => { if (el.classList.contains('is-drag')) drag(e.clientX); });
  const end = () => {
    if (!el.classList.contains('is-drag')) return;
    el.classList.remove('is-drag');
    if (pending !== null) { const v = pending; pending = null; put(v); }
  };
  hit.addEventListener('pointerup', end); hit.addEventListener('pointercancel', end); hit.addEventListener('lostpointercapture', end);
  el.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLElement>('[data-d]');
    if (a) click(ui, el, locked(), () => adj(Number(a.dataset.d)), 'slider');
    else el.dispatchEvent(new CustomEvent('sy-focus', { bubbles: true }));
  });
  el.redraw();
  return el;
}

/** Rows handle their own clicks, so route their focus requests to the screen. */
export function wireFocus(root: HTMLElement, focus: (el: HTMLElement) => void) {
  root.addEventListener('sy-focus', (e) => focus(e.target as HTMLElement));
}
