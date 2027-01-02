import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { QualityTier } from '../core/quality';
import { bridgeErrorKeys } from '../ui/safeguards/errorKeys';
import { hideLoadError, showLoadError } from './loadError';

const rec = vi.hoisted(() => ({ tier: null as QualityTier | null, retry: vi.fn() }));
vi.mock('../safeguards/recovery', () => ({ retryTier: () => rec.tier, retryLower: rec.retry }));

class El {
  style = { cssText: '' }; textContent = ''; type = ''; kids: El[] = []; parent: El | null = null;
  attrs = new Map<string, string>(); on: Record<string, () => void> = {};
  constructor(readonly tag: string, readonly doc: Doc) {}
  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  addEventListener(t: string, f: () => void) { this.on[t] = f; }
  append(...k: El[]) { for (const c of k) { c.parent = this; this.kids.push(c); } }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((c) => c !== this); }
  focus() { this.doc.active = this; this.on.focus?.(); }
  all(): El[] { return this.kids.flatMap((c) => [c, ...c.all()]); }
}
class Doc {
  body = new El('body', this); active: El | null = null; defaultView = new EventTarget();
  createElement(t: string) { return new El(t, this); }
  querySelector() { return this.body.kids.find((c) => c.attrs.has('data-load-error')) ?? null; }
  get buttons() { return this.body.all().filter((c) => c.tag === 'button'); }
  get labels() { return this.buttons.map((b) => b.textContent); }
  key(key: string, repeat = false) { this.defaultView.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key, repeat })); }
}

let doc: Doc;
const reload = vi.fn();
const show = (what: 'roads' | 'graphics' = 'graphics', passing?: boolean) => showLoadError({ what, message: 'gone', passing }, doc as unknown as Document, reload);
const wait = () => vi.advanceTimersByTime(1000);
beforeEach(() => { vi.useFakeTimers(); doc = new Doc(); rec.tier = 'medium'; });
afterEach(() => { hideLoadError(doc as unknown as Document); vi.useRealTimers(); reload.mockClear(); rec.retry.mockClear(); });

it('keeps the lone reload button without a lower tier', () => {
  rec.tier = null;
  show();
  expect(doc.labels).toEqual(['Reload']);
  doc.key('Enter');
  expect(reload).not.toHaveBeenCalled();
  wait(); doc.key('Enter');
  expect(reload).toHaveBeenCalledTimes(1);
});

it.each(['graphics', 'roads'] as const)('offers a lower tier first on a %s error', (what) => {
  show(what);
  expect(doc.labels).toEqual(['Retry on lower quality', 'Reload']);
  expect(doc.active).toBe(doc.buttons[0]);
  doc.key('Enter');
  wait(); doc.key('Enter', true); doc.key(' ');
  expect(rec.retry).not.toHaveBeenCalled();
  doc.key('Enter');
  expect(rec.retry).toHaveBeenCalledTimes(1);
  expect(reload).not.toHaveBeenCalled();
});

it('moves between the buttons and activates the focused one', () => {
  show(); wait();
  const [a, b] = doc.buttons;
  doc.key('Tab'); expect(doc.active).toBe(b);
  doc.key('ArrowLeft'); expect(doc.active).toBe(a);
  doc.key('ArrowRight'); expect(doc.active).toBe(b);
  doc.key('Enter');
  expect(reload).toHaveBeenCalledTimes(1);
  expect(rec.retry).not.toHaveBeenCalled();
  a.on.click();
  expect(rec.retry).toHaveBeenCalledTimes(1);
});

it('offers the lower tier only once a roads failure is final', () => {
  show('roads', true);
  expect(doc.labels).toEqual(['Reload']);
  show('roads', true);
  expect(doc.labels).toEqual(['Reload']);
  show('roads');
  expect(doc.body.kids).toHaveLength(1);
  expect(doc.labels).toEqual(['Retry on lower quality', 'Reload']);
});

it('takes input ahead of the menus while open', () => {
  const prev = () => false, input: any = { capture: prev };
  const stop = bridgeErrorKeys(input, doc.defaultView);
  show(); wait();
  expect(input.capture({ code: 'Tab' })).toBe(true);
  expect(doc.active).toBe(doc.buttons[1]);
  expect(input.capture({ button: 14 })).toBe(true);
  expect(doc.active).toBe(doc.buttons[0]);
  input.capture({ code: 'Enter' }); input.capture({ code: 'Enter' });
  expect(rec.retry).toHaveBeenCalledTimes(1);
  input.capture({ button: 0 });
  expect(rec.retry).toHaveBeenCalledTimes(2);
  hideLoadError(doc as unknown as Document);
  expect(input.capture).toBe(prev);
  stop();
});
