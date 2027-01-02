/** DOM of the touch controls and the pointer handling that drives them. */
import { PHONE_LAYOUT } from '../core/layout';
import { itemBody, resolveItem, unknownItemBody } from '../../ui/brand/items';
import { cluster, hitButton, METER, meterAt, PAD, padAt, padRest, SHORT, spareAt, type Cluster } from './geometry';
import { type Aim, type DriveView, type TouchButton, type TouchDrive } from './model';
import { itemInfo, type KartRead } from './read';
import { TOUCH_CSS } from './style';

const G = (d: string, vb = '0 0 24 24', cls = 'pt-g') => `<svg class="${cls}" viewBox="${vb}" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;
const GLYPH = {
  drift: G('M2 22C8 10 18 4 30 3l-1-3 11 6-9 9-1-5C20 10 13 14 10 22zM14 24c4-6 9-8 14-9l1 4c-4 1-7 3-9 5z', '0 0 40 26'),
  brake: G('M2 2h20l-10 8zM2 10h20l-10 8z', '0 0 24 18'),
  accel: G('M12 1l11 10H1zM12 12l11 10H1z'),
  item: G('M12 1l11 11-11 11L1 12zm0 6l-5 5 5 5 5-5z'),
  recover: G('M12 3a9 9 0 1 1-8.5 6H7.8A5 5 0 1 0 12 7v4L5 5l7-5z', '0 -1 24 26'),
  pause: G('M4 3h6v18H4zM14 3h6v18h-6z'),
  aim: G('M6 0h4v11h6l-8 9-8-9h6z', '0 0 16 20', ''),
};
const chev = (c: string) => G('M14 0h8L10 13l12 13h-8L2 13z', '0 0 22 26', `pt-chev ${c}`);

const el = (cls: string, html = '', tag = 'div') => { const e = document.createElement(tag); e.className = cls; if (html) e.innerHTML = html; return e; };
const setText = (e: Element, s: string) => { if (e.textContent !== s) e.textContent = s; };
const setAttr = (e: Element, k: string, v: string | null) => { if (v === null) { if (e.hasAttribute(k)) e.removeAttribute(k); } else if (e.getAttribute(k) !== v) e.setAttribute(k, v); };
const cls = (e: Element, c: string, on: boolean) => { if (e.classList.contains(c) !== on) e.classList.toggle(c, on); };
const hide = (e: HTMLElement, off: boolean) => { if (e.hidden !== off) e.hidden = off; };

const ROLL = ['kopi_boost', 'takraw_ball', 'homing_kite', 'durian_trap', 'showtime', 'chope_lane'];
function itemArt(id: string) {
  const d = itemInfo(id), hit = resolveItem(id, d?.family, d?.role);
  return `<svg viewBox="0 0 48 48" aria-hidden="true">${hit ? itemBody(hit[0]) : unknownItemBody(d?.color ?? '#F2B705')}</svg>`;
}

interface Btn { el: HTMLElement; label: HTMLElement; sub: HTMLElement }
/** `spare` fingers rest on a control another finger owns and take over when it lifts. */
interface Finger { id: number; what: TouchButton | 'steer' | 'pause'; x: number; y: number; spare: boolean }

export interface ViewHost {
  drive: TouchDrive;
  view: DriveView;
  pause(): void;
  touched(what: TouchButton | 'steer'): void;
  /** Markup of an item's icon. */
  art?(id: string): string;
}

export type HintAt = 'steer' | 'drift' | 'item';

export class TouchView {
  readonly root = el('pt');
  private readonly style = document.createElement('style');
  private readonly steerEl = el('pt-zone pt-steer');
  private readonly actEl = el('pt-zone pt-actions');
  private readonly pad = el('pt-pad');
  private readonly fill: HTMLElement; private readonly knob: HTMLElement;
  private readonly up: HTMLElement; private readonly dn: HTMLElement;
  private readonly pauseEl = el('pt-b pt-pause', `<i class="pt-s"></i>${GLYPH.pause}`);
  private readonly btn = {} as Record<TouchButton, Btn>;
  private readonly pips: HTMLElement[] = [];
  private readonly face = el('pt-face'); private readonly count = el('pt-count'); private readonly aimEl = el('pt-aim', `${GLYPH.aim}<span></span>`);
  private readonly nameEl = el('pt-name'); private nameT = 0;
  private readonly ac = new AbortController();
  private fingers: Finger[] = [];
  private geo: Cluster = cluster(false);
  private manual = false; private short = false;
  private shown = false;
  private glide = false;
  private box = { sx: 0, sy: 0, sw: 300, sh: 190, ax: 0, ay: 0, w: 800, h: 400, b: 0 };
  private stale = true;
  private readonly at = { x: 0, y: 0 };
  private padK = [-1, -1, 0, 0]; private padKey = ''; private itemKey = '-'; private itemN = 0; private rollT = 0; private rollI = 0; private aimFlash = 0; private lastAim: Aim = 0;
  private hintEl: HTMLElement | null = null; private hintOut = 0;
  private pipV = [-1, -1, -1];
  private readonly meter = el('pt-meter'); private readonly segs: HTMLElement[] = []; private segV = [-1, -1, -1];
  private readonly meterPos = { x: 0, y: 0 }; private mx = -1; private my = -1;
  private readonly spare = el('pt-spare'); private readonly spareFace = el('pt-spare-face'); private readonly spareN = el('pt-count'); private spareKey = '-'; private spareCount = 0;

  constructor(parent: HTMLElement, before: Node | null, private host: ViewHost) {
    this.style.textContent = TOUCH_CSS;
    document.head.appendChild(this.style);
    this.root.hidden = true;
    this.root.setAttribute('role', 'group'); this.root.setAttribute('aria-label', 'Driving controls');

    this.steerEl.dataset.touch = 'steer';
    this.steerEl.setAttribute('aria-label', 'Steer: drag left or right');
    this.pad.innerHTML = `<div class="pt-mast"><span>Dive</span><span>Climb</span></div><div class="pt-rail"><i class="pt-fill"></i></div>${chev('l')}${chev('r')}<i class="pt-knob"></i>`;
    const q = (s: string) => this.pad.querySelector(s) as HTMLElement;
    this.fill = q('.pt-fill'); this.knob = q('.pt-knob');
    this.up = q('.pt-mast span'); this.dn = q('.pt-mast span:last-child');
    this.steerEl.appendChild(this.pad);

    const make = (k: TouchButton, label: string, aria: string, glyph: string) => {
      const e = el(`pt-b pt-${k}`, `<i class="pt-s"></i>${glyph}`);
      e.dataset.touch = k; e.setAttribute('role', 'button'); e.setAttribute('aria-label', aria);
      const l = el('', '', 'b'), s = el('', '', 'small'); l.textContent = label; s.hidden = true;
      this.actEl.appendChild(e);
      return (this.btn[k] = { el: e, label: l, sub: s });
    };
    const d = make('drift', 'Drift', 'Drift: hold while steering', GLYPH.drift);
    const pips = el('pt-pips');
    for (let i = 0; i < 3; i++) { const p = el('', '', 'i'); this.pips.push(p); pips.appendChild(p); }
    d.el.append(d.label, d.sub, pips);
    const br = make('brake', 'Brake', 'Brake and reverse', GLYPH.brake); br.el.append(br.label);
    const ac = make('accel', 'Go', 'Accelerate', GLYPH.accel); ac.el.append(ac.label);
    const rc = make('recover', 'Recover', 'Recover to track', GLYPH.recover); rc.el.append(rc.label); rc.el.hidden = true;
    const it = make('item', '', 'Use item', ''); it.el.append(this.aimEl, this.face, this.count);
    this.nameEl.hidden = true; this.actEl.appendChild(this.nameEl);

    this.pauseEl.dataset.touch = 'pause'; this.pauseEl.setAttribute('role', 'button'); this.pauseEl.setAttribute('aria-label', 'Pause');
    this.spare.hidden = true; this.spare.append(this.spareFace, this.spareN); this.spare.setAttribute('role', 'img');
    this.actEl.appendChild(this.spare);
    for (let i = 0; i < 3; i++) { const g = el('', '', 'i'); this.segs.push(g); this.meter.appendChild(g); }
    this.meter.hidden = true; this.meter.setAttribute('aria-hidden', 'true');
    this.root.append(this.meter, this.steerEl, this.actEl, this.pauseEl);
    parent.insertBefore(this.root, before);
    this.place(false);
    this.bind();
  }

  // ------------------------------------------------------------ input
  private bind() {
    const o = { signal: this.ac.signal }, hard = { signal: this.ac.signal, passive: false };
    const on = (t: EventTarget, type: string, fn: (e: any) => void, opt: AddEventListenerOptions = o) => t.addEventListener(type, fn, opt);
    on(this.steerEl, 'pointerdown', (e: PointerEvent) => this.down(e, 'steer'));
    on(this.actEl, 'pointerdown', (e: PointerEvent) => this.down(e, 'act'));
    on(this.pauseEl, 'pointerdown', (e: PointerEvent) => this.down(e, 'pause'));
    // Assistive technology and scripts activate with a bare click.
    on(this.pauseEl, 'click', (e: MouseEvent) => { if (this.shown && e.detail === 0) this.host.pause(); });
    for (const k of ['item', 'recover'] as const) on(this.btn[k].el, 'click', (e: MouseEvent) => {
      if (!this.shown || e.detail !== 0) return;
      this.host.drive.press(k, this.host.view); this.host.drive.release(k); this.host.touched(k);
    });
    // Moves and lifts are followed on the window, so a thumb may leave its zone and a lost capture cannot strand it.
    on(window, 'pointermove', (e: PointerEvent) => this.moved(e), { ...o, capture: true });
    on(window, 'pointerup', (e: PointerEvent) => this.lift(e, false), { ...o, capture: true });
    on(window, 'pointercancel', (e: PointerEvent) => this.lift(e, true), { ...o, capture: true });
    on(this.root, 'lostpointercapture', (e: PointerEvent) => this.lift(e, true));
    // The last finger leaving the glass ends everything, whatever events went missing.
    const settle = (e: TouchEvent) => {
      this.touching = e.touches.length > 0;
      if (!this.touching && this.fingers.length) setTimeout(() => { if (this.fingers.length && !this.touching) this.releaseAll(); }, 60);
    };
    on(window, 'touchstart', (e: TouchEvent) => { this.touching = e.touches.length > 0; }, { ...o, capture: true, passive: true });
    on(window, 'touchend', settle, { ...o, capture: true, passive: true });
    on(window, 'touchcancel', settle, { ...o, capture: true, passive: true });

    const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); };
    for (const t of ['touchstart', 'touchmove', 'touchend', 'contextmenu', 'selectstart', 'dragstart', 'dblclick', 'gesturestart', 'gesturechange']) on(this.root, t, stop, hard);
    // The same guard for the scene behind the controls.
    const guard = (e: Event) => { if (this.shown && (e.target instanceof HTMLCanvasElement || e.target === document.body || e.target === document.documentElement)) stop(e); };
    for (const t of ['touchmove', 'dblclick', 'contextmenu', 'gesturestart', 'gesturechange']) on(document, t, guard, hard);
    on(document, 'gesturestart', (e) => { if (this.shown) stop(e); }, hard);

    const drop = () => this.releaseAll();
    on(window, 'blur', drop); on(window, 'pagehide', drop);
    on(document, 'visibilitychange', () => { if (document.hidden) drop(); });
    on(window, 'orientationchange', () => { drop(); this.stale = true; });
    if (screen.orientation) on(screen.orientation, 'change', () => { drop(); this.stale = true; });
    let wide = innerWidth >= innerHeight;
    on(window, 'resize', () => { const w = innerWidth >= innerHeight; if (w !== wide) { wide = w; drop(); } this.stale = true; });
  }
  private touching = false;

  private measure() {
    const s = this.steerEl.getBoundingClientRect(), a = this.actEl.getBoundingClientRect();
    // Layout offsets ignore the entrance slide.
    const r = this.root.getBoundingClientRect();
    this.box = { sx: r.left + this.steerEl.offsetLeft, sy: r.top + this.steerEl.offsetTop, sw: s.width || 300, sh: s.height || 190, ax: r.left + this.actEl.offsetLeft, ay: r.top + this.actEl.offsetTop, w: r.width || innerWidth, h: r.height || innerHeight, b: Math.max(0, r.height - this.actEl.offsetTop - this.actEl.offsetHeight - 12) };
    this.stale = false; this.padKey = '';
    if ((innerHeight < SHORT) !== this.short) { this.releaseAll(); this.place(this.manual); }
  }
  private live = (k: TouchButton) => !this.btn[k].el.hidden;
  private find(id: number) { for (let i = 0; i < this.fingers.length; i++) if (this.fingers[i].id === id) return i; return -1; }
  private owner(w: Finger['what']) { for (let i = 0; i < this.fingers.length; i++) if (this.fingers[i].what === w && !this.fingers[i].spare) return i; return -1; }

  private down(e: PointerEvent, where: 'steer' | 'act' | 'pause') {
    if (!this.shown || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.cancelable) e.preventDefault();
    if (this.stale) this.measure();
    const old = this.find(e.pointerId);
    if (old >= 0) this.end(old, true);
    const { drive, view } = this.host, B = this.box;
    let what: Finger['what'];
    if (where === 'steer') what = 'steer';
    else if (where === 'pause') what = 'pause';
    else {
      const k = hitButton(this.geo, e.clientX - B.ax, e.clientY - B.ay, this.live);
      if (!k) return;
      what = k;
    }
    const prev = this.owner(what);
    // The first finger keeps a held control. A second tap on the item counts as another use.
    let spare = prev >= 0;
    if (spare && (what === 'item' || what === 'recover')) { this.end(prev, false); spare = false; }
    if (spare && what === 'pause') return;
    this.fingers.push({ id: e.pointerId, what, x: e.clientX, y: e.clientY, spare });
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    if (spare) return;
    if (what === 'steer') this.grab(e.clientX, e.clientY);
    else if (what !== 'pause') drive.press(what, view, e.clientY);
    this.mark(what, true);
    if (what !== 'pause') this.host.touched(what);
    if (what === 'steer') this.drawPad();
  }
  private grab(x: number, y: number) { this.host.drive.stick.press(x, y, x, innerWidth - x, innerHeight); }
  private moved(e: PointerEvent) {
    if (!this.fingers.length) return;
    const i = this.find(e.pointerId);
    if (i < 0) return;
    const f = this.fingers[i], w = f.what, drive = this.host.drive;
    f.x = e.clientX; f.y = e.clientY;
    if (f.spare) return;
    if (w === 'steer') { drive.stick.move(e.clientX, e.clientY); this.drawPad(); }
    else if (w === 'accel' || (w === 'drift' && this.manual)) this.roll(f);
    else if (w !== 'pause') drive.move(w, e.clientY);
  }
  /** In manual mode one thumb rolls between Go and Drift; Drift keeps the throttle down. */
  private roll(f: Finger) {
    const to: TouchButton = f.what === 'accel' ? 'drift' : 'accel', r = this.geo[to];
    const x = f.x - this.box.ax, y = f.y - this.box.ay, inset = 10;
    if (x < r.x + inset || x > r.x + r.w - inset || y < r.y - 10 || y > r.y + r.h + 10 || this.owner(to) >= 0 || this.fingers.some((o) => o.spare && o.what === f.what)) return;
    const from = f.what as TouchButton, { drive, view } = this.host;
    f.what = to;
    drive.press(to, view, f.y); drive.release(from);
    this.mark(from, false); this.mark(to, true);
    this.host.touched(to);
  }
  private lift(e: PointerEvent, cancelled: boolean) {
    if (!this.fingers.length) return;
    const i = this.find(e.pointerId);
    if (i < 0) return;
    const { what: w, spare } = this.fingers[i];
    this.end(i, cancelled);
    // Pause on release, so the lift cannot land on the menu that opens underneath.
    if (w === 'pause' && !cancelled && !spare) {
      const r = this.pauseEl.getBoundingClientRect(), m = 24;
      if (e.clientX > r.left - m && e.clientX < r.right + m && e.clientY > r.top - m && e.clientY < r.bottom + m) this.host.pause();
    }
  }
  private end(i: number, cancelled: boolean) {
    const f = this.fingers[i], w = f.what;
    this.fingers.splice(i, 1);
    if (f.spare) return;
    const next = this.fingers.find((o) => o.what === w);
    if (next) {
      next.spare = false;
      if (w === 'steer') { this.grab(next.x, next.y); this.drawPad(); }
      return;
    }
    if (w === 'steer') { this.host.drive.stick.release(); this.drawPad(); }
    else if (w !== 'pause') this.host.drive.release(w, cancelled);
    this.mark(w, false);
  }
  private mark(w: Finger['what'], on: boolean) {
    const e = w === 'steer' ? this.steerEl : w === 'pause' ? this.pauseEl : this.btn[w].el;
    cls(e, 'is-down', on);
    if (w !== 'steer') setAttr(e, 'aria-pressed', on ? 'true' : 'false');
  }

  releaseAll() {
    this.fingers.length = 0;
    this.host.drive.releaseAll();
    this.mark('steer', false); this.mark('pause', false);
    for (const k in this.btn) this.mark(k as TouchButton, false);
    this.drawPad();
  }
  get active() { return this.fingers.length > 0; }

  // ------------------------------------------------------------ drawing
  show(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.root.hidden = !on;
    document.documentElement.classList.toggle('pt-live', on);
    if (on) { this.measure(); cls(this.root, 'pt-in', true); this.drawPad(); }
    else { this.releaseAll(); cls(this.root, 'pt-in', false); }
  }
  resized() { this.stale = true; }

  private place(manual: boolean) {
    this.manual = manual; this.short = innerHeight < SHORT; this.geo = cluster(manual, this.short);
    cls(this.root, 'pt-manual', manual); cls(this.root, 'pt-short', this.short && !manual);
    this.nameEl.style.bottom = `${PHONE_LAYOUT.actions.height - (this.geo.item.y + this.geo.item.h)}px`; this.nameEl.style.right = `${this.geo.item.w + 6}px`;
    for (const k in this.btn) {
      const r = this.geo[k as TouchButton], s = this.btn[k as TouchButton].el.style;
      s.left = `${r.x}px`; s.top = `${r.y}px`; s.width = `${r.w}px`; s.height = `${r.h}px`;
    }
    hide(this.btn.accel.el, !manual);
    const sp = spareAt(this.geo).x, st = spareAt(this.geo).y;
    this.spare.style.left = `${sp}px`; this.spare.style.top = `${st}px`;
    this.root.style.setProperty('--pt-top', `${this.geo.item.y}px`);
  }
  private drop(k: TouchButton, off: boolean) {
    const e = this.btn[k].el;
    if (e.hidden === off) return;
    if (off) for (let i = this.fingers.length - 1; i >= 0; i--) if (this.fingers[i].what === k) this.end(i, true);
    e.hidden = off;
  }

  private drawPad() {
    const s = this.host.drive.stick, B = this.box;
    const at = this.at;
    if (s.down) { padAt(s.ox - B.sx, s.oy - B.sy, B.sw, B.sh, this.glide, at); if (this.glide && this.hintEl) at.y = Math.max(at.y, Math.min(B.sh - PAD.glideH / 2, 34 + PAD.glideH / 2)); }
    else { padRest(B.sw, B.sh, at); if (this.glide) padAt(at.x, B.sh, B.sw, B.sh, true, at); }
    const dx = s.dx, kx = Math.max(-1, Math.min(1, dx / s.reachX(dx)));
    const ky = this.glide ? Math.max(-1, Math.min(1, s.dy / s.reachY(s.dy))) : 0;
    const x = Math.round(kx * 56), y = Math.round(ky * 46), px = Math.round(at.x), py = Math.round(at.y);
    const K = this.padK, all = this.padKey === '';
    if (!all && K[0] === px && K[1] === py && K[2] === x && K[3] === y) return;
    this.padKey = 'set';
    if (all || K[0] !== px || K[1] !== py) this.pad.style.transform = `translate(${px}px,${py}px)`;
    this.knob.style.transform = `translate(${x}px,${y}px)`;
    this.fill.style.transform = `scaleX(${(x / 90).toFixed(3)})`;
    K[0] = px; K[1] = py; K[2] = x; K[3] = y;
    setAttr(this.pad, 'data-dir', kx < -0.15 ? 'l' : kx > 0.15 ? 'r' : null);
    setAttr(this.pad, 'data-pitch', ky < -0.27 ? 'u' : ky > 0.27 ? 'd' : null);
  }

  frame(dt: number, r: KartRead, o: { autoAccel: boolean; invert: boolean; contrast: boolean; safe: boolean; calm: boolean; kx: number; ky: number }) {
    if (!this.shown) return;
    if (this.stale) this.measure();
    const { drive, view: v } = this.host;
    if (this.manual === o.autoAccel) { this.releaseAll(); this.place(!o.autoAccel); }
    cls(this.root, 'pt-contrast', o.contrast); cls(this.root, 'pt-safe', o.safe); cls(this.root, 'pt-calm', o.calm);

    const glide = v.mode === 'glide';
    if (glide !== this.glide) { this.glide = glide; cls(this.root, 'pt-glide', glide); this.padKey = ''; }
    if (glide) { setText(this.up, o.invert ? '▲ Climb' : '▲ Dive'); setText(this.dn, o.invert ? '▼ Dive' : '▼ Climb'); }
    this.drawPad();

    // drift
    const d = this.btn.drift, count = v.phase === 'countdown';
    let mode = 'drift', label = 'Drift', sub = '';
    if (count) {
      const now = v.countdown <= 1.88 && v.countdown >= 1.2;
      mode = drive.launching || !now ? 'launch' : 'go'; label = 'Launch';
      sub = drive.launching ? 'Hold' : now ? 'Hold now' : 'Wait for 2';
    } else if (v.canTrick || (v.onRamp && !v.driftDir)) { mode = 'trick'; label = 'Trick'; }
    else if (glide) label = 'Shift';
    else if (v.mode === 'rail' || v.mode === 'wall') label = 'Hop';
    setAttr(d.el, 'data-mode', mode);
    setText(d.label, label); setText(d.sub, sub); hide(d.sub, !sub);
    hide(this.pips[0].parentElement!, count || glide);
    this.drawMeter(r, o.kx, o.ky);
    setAttr(d.el, 'data-level', r.level > 0 && !count ? String(Math.min(3, r.level)) : null);
    for (let i = 0; i < 3; i++) {
      const f = i < r.level ? 1 : i === r.level && v.driftDir ? Math.round(r.charge * 12) / 12 : 0;
      if (f !== this.pipV[i]) { this.pipV[i] = f; this.pips[i].style.setProperty('--v', String(f)); }
    }

    // brake
    this.drop('brake', glide);
    const back = v.speed < -0.5;
    setText(this.btn.brake.label, back ? 'Reverse' : 'Brake'); cls(this.btn.brake.el, 'is-back', back);
    this.drop('recover', !drive.offerRecover && this.owner('recover') < 0);

    // item
    this.drop('item', !r.itemsOn);
    if (r.itemsOn) this.drawItem(dt, r, v.aimable);
    this.drawSpare(r);

    if (this.hintOut > 0 && (this.hintOut -= dt) <= 0) { this.hintEl?.remove(); this.hintEl = null; }
  }

  private drawItem(dt: number, r: KartRead, aimable: Aim) {
    const b = this.btn.item.el, drive = this.host.drive;
    let id = r.item;
    if (r.rolling) { if ((this.rollT -= dt) <= 0) { this.rollT = 0.08; this.rollI = (this.rollI + 1) % ROLL.length; } id = ROLL[this.rollI]; }
    const n = r.rolling ? 0 : r.count;
    if (id !== this.itemKey || n !== this.itemN) {
      const fresh = !!id && !r.rolling;
      if (id !== this.itemKey) {
        this.face.innerHTML = id ? (this.host.art?.(id) ?? itemArt(id)) : GLYPH.item;
        b.style.setProperty('--ic', itemInfo(id)?.color ?? '#F2B705');
      }
      if (fresh) { setText(this.nameEl, itemInfo(id)?.name ?? ''); this.nameT = itemInfo(id) ? 2.6 : 0; }
      else if (!id || r.rolling) this.nameT = 0;
      this.itemKey = id; this.itemN = n;
      cls(b, 'is-empty', !id); cls(b, 'is-full', !!id && !r.rolling); cls(b, 'is-rolling', r.rolling);
      cls(b, 'is-new', false);
      if (fresh) cls(b, 'is-new', true);
      hide(this.count, r.rolling || r.count < 2); setText(this.count, `×${r.count}`);
      setAttr(b, 'data-item', r.rolling ? 'rolling' : id);
      setAttr(b, 'aria-label', id && !r.rolling ? `Use ${itemInfo(id)?.name ?? 'item'}` : 'Use item');
    }
    this.nameT = Math.max(0, this.nameT - dt);
    hide(this.nameEl, this.nameT <= 0 || !!this.hintEl || !this.btn.recover.el.hidden || this.manual || (!!r.spare && this.short));
    if (drive.aim) { this.lastAim = drive.aim; this.aimFlash = 0.6; drive.aim = 0; }
    this.aimFlash = Math.max(0, this.aimFlash - dt);
    // The marker shows the throw a swipe gives: the opposite of the item's usual one.
    const dir: Aim = this.aimFlash > 0 ? this.lastAim : aimable ? (-aimable as Aim) : 0;
    hide(this.aimEl, !dir); cls(b, 'has-aim', !!dir);
    if (dir) { setAttr(this.aimEl, 'data-dir', String(dir)); setText(this.aimEl.lastElementChild!, dir < 0 ? 'Back' : 'Fwd'); }
  }

  private drawSpare(r: KartRead) {
    const on = r.itemsOn && !!r.spare && !(this.manual && !this.btn.recover.el.hidden);
    hide(this.spare, !on);
    if (!on) { this.spareKey = '-'; return; }
    const id = r.spareRolling ? ROLL[(this.rollI + 3) % ROLL.length] : r.spare, n = r.spareRolling ? 0 : r.spareCount;
    if (r.spareRolling && !r.rolling && (this.rollT -= 1 / 60) <= 0) { this.rollT = 0.08; this.rollI = (this.rollI + 1) % ROLL.length; }
    if (id === this.spareKey && n === this.spareCount) return;
    if (id !== this.spareKey) { this.spareFace.innerHTML = this.host.art?.(id) ?? itemArt(id); this.spare.style.setProperty('--ic', itemInfo(id)?.color ?? '#F2B705'); }
    this.spareKey = id; this.spareCount = n;
    cls(this.spare, 'is-rolling', r.spareRolling);
    hide(this.spareN, n < 2); setText(this.spareN, `×${n}`);
    setAttr(this.spare, 'data-spare', r.spareRolling ? 'rolling' : id);
    setAttr(this.spare, 'aria-label', `Next: ${itemInfo(id)?.name ?? 'item'}`);
  }

  private drawMeter(r: KartRead, kx: number, ky: number) {
    const v = this.host.view, on = !!v.driftDir && v.phase === 'racing';
    hide(this.meter, !on);
    if (!on) return;
    const B = this.box;
    let edge = B.ax + PHONE_LAYOUT.actions.width;
    for (const k in this.btn) { const g = this.geo[k as TouchButton]; if (g.w && g.y + g.h > 150 && !this.btn[k as TouchButton].el.hidden) edge = Math.min(edge, B.ax + g.x); }
    const m = meterAt(kx, ky, B.w, B.h, B.b, B.sx + PAD.w + 12, edge - 6, this.meterPos);
    const x = Math.round(m.x - METER.w / 2), y = Math.round(m.y - METER.h / 2);
    if (x !== this.mx || y !== this.my) { this.mx = x; this.my = y; this.meter.style.transform = `translate(${x}px,${y}px)`; }
    setAttr(this.meter, 'data-level', String(Math.min(3, r.level)));
    for (let i = 0; i < 3; i++) {
      const f = i < r.level ? 1 : i === r.level ? Math.round(r.charge * 24) / 24 : 0;
      if (f !== this.segV[i]) { this.segV[i] = f; this.segs[i].style.setProperty('--v', String(f)); cls(this.segs[i], 'full', f === 1); }
    }
  }

  hint(at: HintAt | null, tag = '', text = '') {
    cls(this.steerEl, 'is-taught', at === 'steer'); cls(this.root, 'pt-hinting', at === 'drift' || at === 'item');
    cls(this.btn.drift.el, 'is-taught', at === 'drift'); cls(this.btn.item.el, 'is-taught', at === 'item');
    if (!at) { if (this.hintEl && this.hintOut <= 0) { cls(this.hintEl, 'out', true); this.hintOut = 0.3; } return; }
    this.hintEl?.remove(); this.hintOut = 0;
    const e = (this.hintEl = el(`pt-hint at-${at}`));
    const b = el('', '', 'b'), s = el('', '', 'span'); b.textContent = tag; s.textContent = text;
    e.append(b, s);
    (at === 'steer' ? this.steerEl : this.actEl).appendChild(e);
  }

  reset() {
    this.releaseAll(); this.itemKey = this.spareKey = '-'; hide(this.meter, true); this.aimFlash = this.nameT = 0;
    this.hint(null); this.hintEl?.remove(); this.hintEl = null; this.hintOut = 0;
    hide(this.btn.recover.el, true);
  }

  dispose() {
    this.show(false); this.ac.abort();
    this.root.remove(); this.style.remove();
    document.documentElement.classList.remove('pt-live');
  }
}
