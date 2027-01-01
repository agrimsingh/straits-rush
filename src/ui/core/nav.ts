/** Unified navigation for keyboard, gamepad, mouse and touch. */

export type NavAction = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'alt' | 'alt2' | 'tabPrev' | 'tabNext' | 'pause' | 'map' | 'zoomIn' | 'zoomOut' | 'interact';
export type Device = 'keyboard' | 'gamepad' | 'mouse' | 'touch';
export type PadStyle = 'xbox' | 'playstation' | 'swapped';
export interface NavEvent { action: NavAction; device: Device; repeat: boolean; code?: string; button?: number }

const KEYS: Record<string, NavAction> = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Enter: 'confirm', NumpadEnter: 'confirm', Space: 'confirm', Escape: 'back', Backspace: 'back',
  KeyX: 'alt', KeyR: 'alt', KeyC: 'alt2', KeyV: 'alt2', KeyQ: 'tabPrev', PageUp: 'tabPrev', KeyE: 'tabNext', PageDown: 'tabNext', Tab: 'tabNext',
  KeyP: 'pause', KeyM: 'map', Equal: 'zoomIn', NumpadAdd: 'zoomIn', Minus: 'zoomOut', NumpadSubtract: 'zoomOut',
};
const PAD: Record<number, NavAction> = { 0: 'confirm', 1: 'back', 2: 'alt', 3: 'alt2', 4: 'tabPrev', 5: 'tabNext', 6: 'zoomOut', 7: 'zoomIn', 9: 'pause', 13: 'down', 12: 'up', 14: 'left', 15: 'right' };
const REPEAT = new Set<NavAction>(['up', 'down', 'left', 'right', 'zoomIn', 'zoomOut']);

const PAD_LABELS: Record<PadStyle, Record<string, string>> = {
  xbox: { confirm: 'A', back: 'B', alt: 'X', alt2: 'Y', tabPrev: 'LB', tabNext: 'RB', zoomOut: 'LT', zoomIn: 'RT', pause: '☰', interact: 'E', map: 'View', move: '✚' },
  playstation: { confirm: '✕', back: '○', alt: '□', alt2: '△', tabPrev: 'L1', tabNext: 'R1', zoomOut: 'L2', zoomIn: 'R2', pause: '☰', interact: 'E', map: 'L3', move: '✚' },
  swapped: { confirm: 'B', back: 'A', alt: 'Y', alt2: 'X', tabPrev: 'L', tabNext: 'R', zoomOut: 'ZL', zoomIn: 'ZR', pause: '+', interact: 'E', map: 'L3', move: '✚' },
};
const KEY_LABELS: Record<string, string> = { confirm: 'Enter', back: 'Esc', alt: 'X', alt2: 'C', tabPrev: 'Q', tabNext: 'E', pause: 'Esc', map: 'M', zoomIn: '+', zoomOut: '−', interact: 'E', move: '←↑↓→' };

interface Rect { x: number; y: number; w: number; h: number }
/** Index of the best neighbour of `from` in a direction, or -1. */
export function neighbour(from: Rect, all: Rect[], dir: 'up' | 'down' | 'left' | 'right'): number {
  const horiz = dir === 'left' || dir === 'right', sign = dir === 'right' || dir === 'down' ? 1 : -1;
  const ax = (r: Rect) => (horiz ? [r.x, r.w, r.y, r.h] : [r.y, r.h, r.x, r.w]);
  const [fa, fs, fb, ft] = ax(from);
  let best = -1, score = Infinity;
  all.forEach((r, i) => {
    const [a, s, b, t] = ax(r);
    const along = (a + s / 2 - (fa + fs / 2)) * sign;
    if (along <= Math.max(2, fs * 0.25)) return;
    const gap = Math.max(0, sign > 0 ? a - (fa + fs) : fa - (a + s));
    const off = Math.max(0, Math.max(fb, b) - Math.min(fb + ft, b + t));
    const centre = Math.abs(b + t / 2 - (fb + ft / 2));
    const sc = gap + along * 0.25 + off * 4 + centre * (off > 0 ? 1 : 0.3);
    if (sc < score) { score = sc; best = i; }
  });
  return best;
}

type Handler = (e: NavEvent) => void;
const handlers = new WeakMap<HTMLElement, { onConfirm?: () => void; onFocus?: () => void; onAdjust?: (d: -1 | 1) => void }>();

/**
 * Make an element focusable. `onAdjust` receives left/right instead of moving focus.
 * `opts.group` keeps directional movement inside the group first; `opts.primary` marks the default focus.
 */
export function navItem<T extends HTMLElement>(el: T, o: { onConfirm?: () => void; onFocus?: () => void; onAdjust?: (d: -1 | 1) => void; primary?: boolean; group?: string; disabled?: boolean; id?: string } = {}): T {
  el.dataset.nav = o.id ?? '';
  el.tabIndex = -1;
  if (!el.getAttribute('role') && el.tagName !== 'BUTTON') el.setAttribute('role', 'button');
  if (o.primary) el.dataset.navPrimary = '1'; else delete el.dataset.navPrimary;
  if (o.group) el.dataset.navGroup = o.group;
  if (o.disabled) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled');
  handlers.set(el, o);
  return el;
}
export const navHandlers = (el: HTMLElement) => handlers.get(el);

/** Focus within one container. */
export class FocusScope {
  current: HTMLElement | null = null;
  /** Movement is geometric; `wrap` loops single-axis lists. */
  constructor(readonly root: HTMLElement, public wrap = false) {}
  items(): HTMLElement[] { return [...this.root.querySelectorAll<HTMLElement>('[data-nav]')].filter((e) => !e.closest('[data-nav-off]') && e.getClientRects().length > 0); }
  focus(el: HTMLElement | null, scroll = true) {
    if (el === this.current) return;
    this.current?.classList.remove('is-focus');
    this.current = el;
    if (!el) return;
    el.classList.add('is-focus');
    if (document.activeElement !== el && !(document.activeElement instanceof HTMLInputElement && this.root.contains(document.activeElement))) el.focus({ preventScroll: true });
    if (scroll) keepVisible(el);
    handlers.get(el)?.onFocus?.();
  }
  ensure() {
    if (this.current && this.root.contains(this.current) && this.current.getClientRects().length) return this.current;
    const list = this.items();
    const memo = this.current?.dataset.nav;
    this.focus((memo && list.find((e) => e.dataset.nav === memo)) || list.find((e) => e.dataset.navPrimary) || list[0] || null);
    return this.current;
  }
  move(dir: 'up' | 'down' | 'left' | 'right'): boolean {
    const cur = this.ensure(); if (!cur) return false;
    const list = this.items().filter((e) => e !== cur);
    if (!list.length) return false;
    const R = (e: HTMLElement): Rect => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
    const g = cur.dataset.navGroup;
    const pick = (c: HTMLElement[]) => { const i = neighbour(R(cur), c.map(R), dir); return i < 0 ? null : c[i]; };
    let next = (g ? pick(list.filter((e) => e.dataset.navGroup === g)) : null) ?? pick(list);
    if (!next && this.wrap) {
      const all = this.items(), i = all.indexOf(cur), d = dir === 'down' || dir === 'right' ? 1 : -1;
      const opp = ({ up: 'down', down: 'up', left: 'right', right: 'left' } as const)[dir];
      if (neighbour(R(cur), list.map(R), opp) >= 0) next = all[(i + d + all.length) % all.length];
    }
    if (next) this.focus(next);
    return !!next;
  }
}

function keepVisible(el: HTMLElement) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(p).overflowY)) {
      const a = el.getBoundingClientRect(), b = p.getBoundingClientRect(), m = 12;
      if (a.top < b.top + m) p.scrollTop -= b.top + m - a.top; else if (a.bottom > b.bottom - m) p.scrollTop += a.bottom - (b.bottom - m);
    }
    if (p.scrollWidth > p.clientWidth + 2 && /(auto|scroll)/.test(getComputedStyle(p).overflowX)) {
      const a = el.getBoundingClientRect(), b = p.getBoundingClientRect(), m = 12;
      if (a.left < b.left + m) p.scrollLeft -= b.left + m - a.left; else if (a.right > b.right - m) p.scrollLeft += a.right - (b.right - m);
    }
    if (p.hasAttribute('data-screen')) break;
  }
}

export function padStyleOf(id: string): PadStyle { return /054c|playstation|dualsense|dualshock|wireless controller/i.test(id) ? 'playstation' : /057e|joy-con|pro controller/i.test(id) ? 'swapped' : 'xbox'; }

/** Turns raw device input into nav actions. */
export class NavInput {
  device: Device = 'keyboard';
  padStyle: PadStyle = 'xbox';
  /** Analog state for free cursors (map panning). */
  /** Overrides for in-play gamepad bindings, e.g. to match the exploration controls. */
  padPlay: Record<number, NavAction> = { 9: 'pause', 12: 'interact', 8: 'map', 14: 'alt', 15: 'alt2' };
  padGlyphs: Record<string, string> = {};
  axes = { x: 0, y: 0, rx: 0, ry: 0, lt: 0, rt: 0 };
  held = new Set<string>();
  /** Return true to consume; raw capture for rebinding. */
  capture: ((e: { code?: string; button?: number }) => boolean) | null = null;
  onDevice: (d: Device) => void = () => {};
  onGesture: (d: Device) => void = () => {};
  onAny: (e: { device: Device; code?: string; button?: number }) => boolean = () => false;
  onPadLost: () => void = () => {};
  private prev = new Map<string, number>();
  private ac = new AbortController();
  private gestured = false;

  constructor(private dispatch: Handler, private playAction: (e: NavEvent) => void, private inMenu: () => boolean) {
    const o = { signal: this.ac.signal };
    addEventListener('keydown', (e) => this.key(e), { ...o, capture: true });
    addEventListener('keyup', (e) => this.held.delete(e.code), o);
    addEventListener('blur', () => this.held.clear(), o);
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.setDevice('mouse'); }, o);
    addEventListener('pointerdown', (e) => { this.setDevice(e.pointerType === 'mouse' ? 'mouse' : 'touch'); this.gesture(); }, { ...o, capture: true });
    addEventListener('gamepaddisconnected', () => { if (this.device === 'gamepad') { this.setDevice('keyboard'); this.onPadLost(); } }, o);
  }
  dispose() { this.ac.abort(); }
  setDevice(d: Device) { if (d !== this.device) { this.device = d; this.onDevice(d); } }
  gesture() { if (!this.gestured) { this.gestured = true; this.onGesture(this.device); } }
  /** Label for an action on the active device ('move' for directions). */
  glyph(a: NavAction | 'move'): string { return this.device === 'gamepad' ? (PAD_LABELS[this.padStyle][a] ?? '') : (KEY_LABELS[a] ?? ''); }

  private key(e: KeyboardEvent) {
    if (this.capture?.( { code: e.code })) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || /^F\d+$|^(Shift|Tab)Left|^Shift|^CapsLock|^Alt|^Meta|^Control/.test(e.code)) return;
    this.setDevice('keyboard'); this.gesture(); this.held.add(e.code);
    if (!e.repeat && this.onAny({ device: 'keyboard', code: e.code })) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    const t = e.target as HTMLElement;
    if (t instanceof HTMLInputElement && /text|search|number/.test(t.type) && !['Escape', 'Enter', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) return;
    if (this.inMenu()) {
      const a = e.code === 'Tab' && e.shiftKey ? 'tabPrev' : KEYS[e.code];
      if (!a) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat && !REPEAT.has(a)) return;
      this.dispatch({ action: a, device: 'keyboard', repeat: e.repeat, code: e.code });
    } else if (!e.repeat) {
      const a: NavAction | undefined = e.code === 'Escape' || e.code === 'KeyP' ? 'pause' : e.code === 'KeyM' ? 'map' : e.code === 'KeyE' || e.code === 'Enter' ? 'interact' : e.code === 'NumpadEnter' ? 'confirm' : e.code === 'KeyB' ? 'alt' : e.code === 'KeyZ' ? 'alt2' : undefined;
      if (a) this.playAction({ action: a, device: 'keyboard', repeat: false, code: e.code });
    }
  }
  /** Label for an in-play prompt on the active device. */
  playGlyph(a: string): string {
    if (this.device === 'gamepad') {
      const play: Record<string, string> = { interact: this.padGlyphs.interact ?? '↑', confirm: this.padGlyphs.interact ?? '↑', alt: '←', alt2: '→', pause: this.glyph('pause'), map: this.padStyle === 'playstation' ? 'Share' : 'View' };
      return play[a] ?? this.glyph(a as NavAction);
    }
    return ({ interact: 'E', alt: 'B', alt2: 'Z', confirm: 'E', pause: 'Esc', map: 'M' } as Record<string, string>)[a] ?? '';
  }

  /** Poll gamepads once per real frame. `play` maps are kept clear of driving buttons. */
  poll(dt: number) {
    const pads = navigator.getGamepads?.() ?? [];
    const now = new Map<string, { a: NavAction; b: number }>();
    const ax = { x: 0, y: 0, rx: 0, ry: 0, lt: 0, rt: 0 };
    for (const g of pads) {
      if (!g?.connected) continue;
      const axv = (i: number) => { const v = g.axes[i] ?? 0; return Math.abs(v) < 0.18 ? 0 : v; };
      const val = (i: number) => g.buttons[i]?.value ?? (g.buttons[i]?.pressed ? 1 : 0);
      let active = false;
      g.buttons.forEach((b, i) => {
        if (!(b.pressed || b.value > 0.5)) return;
        active = true;
        now.set('b' + i, { a: PAD[i], b: i });
      });
      const x = axv(0), y = axv(1);
      if (Math.abs(x) > 0.55 || Math.abs(y) > 0.55) { active = true; now.set('s', { a: Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down', b: -1 }); }
      ax.x ||= x; ax.y ||= y; ax.rx ||= axv(2); ax.ry ||= axv(3); ax.lt ||= val(6); ax.rt ||= val(7);
      if (active && this.device !== 'gamepad') { this.padStyle = padStyleOf(g.id); this.setDevice('gamepad'); }
    }
    this.axes = ax;
    for (const k of [...this.prev.keys()]) if (!now.has(k)) this.prev.delete(k);
    for (const [k, { a, b }] of now) {
      const t = this.prev.get(k);
      if (t === undefined) {
        this.prev.set(k, 0.38); this.gesture();
        if (b >= 0 && this.capture?.({ button: b })) continue;
        if (b >= 0 && this.onAny({ device: 'gamepad', button: b })) continue;
        if (this.inMenu()) { if (a) this.dispatch({ action: a, device: 'gamepad', repeat: false, button: b }); }
        else {
          const p: NavAction | undefined = this.padPlay[b];
          if (p) this.playAction({ action: p, device: 'gamepad', repeat: false, button: b });
        }
      } else if (a && REPEAT.has(a) && this.inMenu()) {
        const n = t - dt;
        if (n <= 0) { this.prev.set(k, 0.1); this.dispatch({ action: a, device: 'gamepad', repeat: true, button: b }); } else this.prev.set(k, n);
      }
    }
  }
  emit(action: NavAction) { this.dispatch({ action, device: this.device, repeat: false }); }
}
