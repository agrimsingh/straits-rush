/** Focus and option controls owned by the event screen. */
import { icon } from '../brand';
import { h, text, toggle } from '../core/dom';
import type { Ui } from '../core/types';
import type { Opt } from '../menus/kit';

export type Zone = 'picks' | 'pace' | 'go' | 'opts';
export interface Ctl { el: HTMLElement; zone: Zone; press(by: 'key' | 'pointer'): void; adjust?(d: number): void; enter?(): void; off?: boolean }

/** Restart a one-shot animation class. */
export function replay(el: Element, cls: string) {
  el.classList.remove(cls); void (el as HTMLElement).offsetWidth; el.classList.add(cls);
}

export class Controls {
  cur: Ctl | null = null;
  all: Ctl[] = [];
  constructor(private ui: Ui, private moved: (c: Ctl) => void = () => {}) {}

  add(el: HTMLElement, id: string, zone: Zone, o: Omit<Ctl, 'el' | 'zone'>) {
    const c: Ctl = { el, zone, ...o };
    el.dataset.ev = id; el.tabIndex = -1;
    if (o.off) el.setAttribute('aria-disabled', 'true');
    el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && this.ui.input.device === 'mouse' && this.cur !== c) this.focus(c); });
    el.addEventListener('click', (e) => {
      this.focus(c);
      if (c.off) { this.ui.sfx('error'); return; }
      if (c.adjust) { const a = (e.target as Element).closest<HTMLElement>('[data-d]'); this.ui.sfx('toggle'); c.adjust(a ? Number(a.dataset.d) : 1); return; }
      c.press('pointer');
    });
    this.all.push(c);
    return c;
  }
  zone(z: Zone) { return this.all.filter((c) => c.zone === z && c.el.isConnected && c.el.style.display !== 'none'); }
  focus(c: Ctl | null | undefined, byKey = false) {
    if (!c) return;
    if (c !== this.cur) {
      this.cur?.el.classList.remove('is-focus');
      this.cur = c; c.el.classList.add('is-focus');
      c.el.focus({ preventScroll: true });
      this.moved(c);
    }
    if (byKey) {
      c.enter?.();
      const box = c.el.closest<HTMLElement>('.ev-scroll');
      if (box && box.scrollHeight > box.clientHeight + 2 && !c.el.closest('.ev-launch')) {
        const a = c.el.getBoundingClientRect(), b = box.getBoundingClientRect(), low = b.bottom - 130;
        if (a.top < b.top + 16) box.scrollTop -= b.top + 16 - a.top; else if (a.bottom > low) box.scrollTop += a.bottom - low;
      }
    }
  }
  activate() {
    const c = this.cur; if (!c) return;
    if (c.off) { this.ui.sfx('error'); return; }
    if (c.adjust) { this.ui.sfx('toggle'); c.adjust(1); return; }
    c.press('key');
  }
}

export interface Stepper { el: HTMLElement; redraw(): void }

/** One option on the setup board: left and right change it, pips show where it sits. */
export function stepper<T>(C: Controls, label: string, opts: () => Opt<T>[], get: () => T, set: (v: T) => void, note?: () => string): Stepper {
  const val = h('b.ev-val'), sub = h('small.ev-sub'), pips = h('span.ev-pips', { 'aria-hidden': 'true' });
  const idx = (o: Opt<T>[]) => Math.max(0, o.findIndex((x) => x.v === get()));
  const el = h('div.ev-opt', { role: 'spinbutton', 'aria-label': label },
    h('span.ev-lab', null, h('span', null, label), sub),
    h('span.ev-ctl', null, h('span.ev-arr', { 'data-d': '-1', 'aria-hidden': 'true' }, icon('left')), h('span.ev-mid', null, val, pips), h('span.ev-arr', { 'data-d': '1', 'aria-hidden': 'true' }, icon('right'))));
  const redraw = () => {
    const o = opts(), i = idx(o), c = o[i], n = note?.() ?? '';
    val.replaceChildren(...(c?.icon ? [icon(c.icon)] : []), c?.label ?? '');
    text(sub, n);
    pips.replaceChildren(...o.map((x, j) => h('i', { class: (j === i ? 'on' : '') + (x.v === undefined ? ' def' : '') })));
    el.setAttribute('aria-valuenow', String(i)); el.setAttribute('aria-valuemin', '0'); el.setAttribute('aria-valuemax', String(Math.max(0, o.length - 1)));
    el.setAttribute('aria-valuetext', [c?.label, n].filter(Boolean).join(', '));
    toggle(el, 'is-set', c?.v === true);
  };
  C.add(el, label, 'opts', { press: () => {}, adjust: (d) => {
    const o = opts(); if (!o.length) return;
    set(o[(idx(o) + d + o.length) % o.length].v);
    redraw();
    el.dataset.dir = d < 0 ? 'l' : 'r'; replay(val, 'ev-bump');
  } });
  redraw();
  return { el, redraw };
}
