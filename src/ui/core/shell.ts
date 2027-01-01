import { EventBus } from '../../core/events';
import { createPhoneFeature, dropScreen, phoneScreens, screensChanged } from '../../phone/menus/shell';
import { isPhone } from '../../phone/mode';
import type { FrameInfo, RaceSession, WorldContext } from '../../core/world-types';
import { createTrackRuntime } from '../../sim/registry';
import type { UiService, UiToast } from '../api';
import { applyTheme } from '../brand';
import { insideEdge } from '../map/edge';
import { Catalog } from './catalog';
import { featureDefs, gpCup, hasKnockout, sampleTracks, screenDefs, uiContent } from './content';
import { h, toggle } from './dom';
import { fixtureFor } from './fixtures';
import { GameFlow } from './flow';
import { installInputFilter } from './inputFilter';
import { isTestRoute } from './knownParams';
import { isNavAction } from './widgets';
import { FocusScope, NavInput, navHandlers, navItem, type NavEvent } from './nav';
import { RaceReader } from './raceView';
import { asCupBook } from './cupBook';
import { Records } from './records';
import { useCupRules } from './series';
import { SettingsStore } from './settings';
import { memoryStore, useStore } from './storage';
import type { ConfirmOpts, Feature, Feed, Screen, ScreenDef, ScreenHandle, Ui } from './types';

interface Entry { def: ScreenDef; screen: Screen | null; wrap: HTMLElement; handle: ScreenHandle; opened: number; closed: boolean }
const DIRS = ['up', 'down', 'left', 'right'];

export class Shell implements Ui {
  root: HTMLElement; hudRoot: HTMLElement;
  private screenRoot: HTMLElement; private footer: HTMLElement; private overlayRoot: HTMLElement;
  catalog: Catalog; settings: SettingsStore; records: Records; input: NavInput; flow: GameFlow; service: UiService;
  feed: Feed = { prompts: new Map(), markers: new Map(), objective: null, waypoint: null, version: 0 };
  race: RaceSession | null = null; reader: RaceReader | null = null;
  menus: boolean; demo: boolean;
  private defs = isPhone() ? phoneScreens(screenDefs()) : screenDefs();
  private stack: Entry[] = [];
  private features: { id: string; f: Feature; errs: number }[] = [];
  private bus = new EventBus<Record<string, any>>();
  private exts = new Map<string, any>();
  private raf = 0; private last = 0; private t = 0; private disposed = false;
  private offs: (() => void)[] = [];

  constructor(readonly ctx: WorldContext) {
    const P = ctx.params, q = P.raw;
    const opener = q.get('screen');
    this.demo = q.has('demo') || !!opener;
    // Test and review routes never touch the player's saved data.
    // A known parameter of another module is treated as a test route.
    if (P.menu && !q.has('menu') && !q.has('screen') && !q.has('demo') && isTestRoute(q)) P.menu = false;
    if (!P.hud && !q.has('menu')) P.menu = false;
    if (this.demo || (!P.menu && !q.has('persist'))) useStore(memoryStore());
    this.menus = P.menu || !!opener || q.has('demo');
    this.catalog = new Catalog(q.has('extras') ? [...ctx.game.tracks, ...sampleTracks().filter((s) => !ctx.game.tracks.some((t) => t.id === s.id))] : ctx.game.tracks, uiContent(), { runtime: (d) => (d.params?.sample ? null as any : createTrackRuntime(d)), hasKnockout: hasKnockout || this.demo, assemble: gpCup?.assembleCups && ((d) => gpCup.assembleCups(d.map((t) => ({ id: t.id, cup: t.cup, layout: t.layout, params: t.params })), { minSize: 1 }).map((c: any) => ({ id: c.id, name: c.name, color: c.color, trackIds: c.trackIds, ratingGaps: c.crestGaps, source: c }))) });
    useCupRules(gpCup);
    this.settings = new SettingsStore();
    this.records = new Records();
    this.records.external = () => (this.demo ? undefined : this.svc('uiRecords', 'records'));
    this.records.cupBook = () => (this.demo ? undefined : asCupBook(this.svc('uiCups')));
    const roam = this.svc('uiRoam');
    if (roam && 'launcher' in roam) roam.launcher = ({ trackId, mode }: any) => this.flow.launchFromRoam({ trackId, mode });
    this.records.versionOf = (id) => this.catalog.track(id)?.version ?? '0';
    this.flow = new GameFlow(this.catalog, () => this);
    const built: string[] = this.demo ? [] : (this.call(() => this.svc('vehicles')?.available?.().racers) ?? []);
    const first = this.catalog.selectableRacers.find((r) => built.includes(r.id));
    if (!this.flow.hasLast && first && !built.includes(this.flow.sel.racerId)) this.flow.sel.racerId = first.id;
    this.input = new NavInput((e) => this.nav(e), (e) => this.play(e), () => this.capturing);
    this.root = h('div.sr-root', { 'data-device': 'keyboard' });
    this.hudRoot = h('div.sr-hud'); this.screenRoot = h('div.sr-screens'); this.footer = h('nav.sr-footer'); this.overlayRoot = h('div.sr-overlay');
    this.root.append(this.hudRoot, this.screenRoot, this.footer, this.overlayRoot);
    ctx.ui.appendChild(this.root);
    this.service = this.makeService();

    applyTheme(this, this.root);
    this.input.onDevice = (d) => { this.root.dataset.device = d; this.root.dataset.pad = this.input.padStyle; this.refreshHints(); this.emit('device', d); };
    this.input.onGesture = (d) => { ctx.events.emit('ui:gesture', { device: d }); this.call(() => this.svc('audio')?.unlock?.()); };
    this.input.onPadLost = () => { if (this.race && !this.top && this.ctx.params.hud) { this.flow.pause(); this.toast('Controller disconnected'); } };
    this.input.onAny = (e) => { const en = this.topEntry; if (!en?.screen?.onAnyKey || !this.capturing) return false; if (this.guarded(en)) return true; en.screen.onAnyKey(e); return true; };
    const dev = q.get('device'); if (dev === 'gamepad') { this.input.padStyle = (q.get('pad') as any) ?? 'xbox'; this.input.setDevice('gamepad'); }

    const vis = () => { if (document.hidden && this.flow.fromMenu && this.race && !this.top) this.flow.pause(); };
    document.addEventListener('visibilitychange', vis); this.offs.push(() => document.removeEventListener('visibilitychange', vis));
    this.bindPointer();
    this.bindSettings();
    this.bindEvents();
    installInputFilter(ctx, this.settings.value, () => this.capturing);

    for (const d of featureDefs()) try {
      const f = isPhone() ? createPhoneFeature(d, this) : d.create(this);
      this.features.push({ id: d.id, f, errs: 0 });
      const layer = f.el?.dataset.layer;
      if (f.el) layer === 'back' ? this.root.insertBefore(f.el, this.hudRoot) : (layer === 'overlay' ? this.overlayRoot : this.hudRoot).appendChild(f.el);
    } catch (err) { console.error(`[ui] feature ${d.id}`, err); }

    ctx.services.provide('ui', this.service);
    ctx.services.provide('uiSettings', this.settings.value);
    (window as any).__ui = this;
    this.syncVisible();
    this.raf = requestAnimationFrame(this.loop);
  }

  async boot() {
    const q = this.ctx.params.raw, opener = q.get('screen');
    if (opener) {
      const def = this.defs.get(opener);
      const params: Record<string, any> = Object.fromEntries(q);
      try { Object.assign(params, (await fixtureFor(this, opener, params)) ?? {}, (await def?.fixture?.(this, params)) ?? {}); } catch (e) { console.error('[ui] fixture', e); }
      if (def?.layer === 'overlay' && !this.race) this.open('home');
      if (def) this.open(opener, params); else console.warn(`[ui] unknown screen '${opener}'. Known: ${[...this.defs.keys()].join(', ')}`);
    } else if (q.has('demo')) await fixtureFor(this, 'demo', Object.fromEntries(q));
    else if (this.menus) this.open(this.has('title') ? 'title' : 'home');
  }

  get view() { return this.reader?.view ?? null; }
  private get topEntry(): Entry | undefined { return this.stack[this.stack.length - 1]; }
  get top() { return this.topEntry?.def.id ?? null; }
  get capturing() { return this.stack.length > 0 && this.ctx.params.hud; }
  get screenIds() { return [...this.defs.keys()]; }
  has(id: string) { return this.defs.has(id); }

  private call<T>(fn: () => T): T | undefined { try { return fn(); } catch (e) { console.warn('[ui]', e); return undefined; } }
  svc<T = any>(...names: string[]): T | undefined { for (const n of names) { const s = this.ctx.services.get<T>(n) ?? this.ctx.world?.services?.get(n); if (s) return s as T; } return undefined; }
  provide<T>(n: string, impl: T) { this.exts.set(n, impl); }
  ext<T = any>(n: string) { return this.exts.get(n) as T | undefined; }
  on(ev: string, fn: (p: any) => void) { return this.bus.on(ev, fn); }
  emit(ev: string, p?: any) { this.bus.emit(ev, p); }
  toast(t: UiToast | string) { this.emit('toast', typeof t === 'string' ? { text: t } : t); }
  sfx(s: Parameters<Ui['sfx']>[0]) { this.ctx.events.emit('ui:sound', { sound: s, cue: `ui.${s}` }); }

  // ---------- screens ----------
  open(id: string, params: Record<string, any> = {}) {
    const def = this.defs.get(id) ?? (id === 'confirm' ? this.fallbackConfirm : null);
    if (!def) { console.warn(`[ui] no screen '${id}'`); return; }
    const prev = this.top;
    const wrap = h('div.sr-screen', { 'data-screen': id, 'data-layer': def.layer ?? 'screen', role: def.layer === 'overlay' ? 'dialog' : 'main' });
    const focus = new FocusScope(wrap, !!def.wrap);
    const en: Entry = { def, screen: null, wrap, opened: this.t, closed: false, handle: { id, focus, close: () => this.remove(en), refresh: () => this.refreshHints() } };
    if (id === 'standings' && params.view === 'podium' && !this.demo && this.flow.series?.done) (this.ctx.events as any).emit('audio:stinger', { id: 'cupWin' });
    this.stack.push(en); this.screenRoot.appendChild(wrap);
    const mount = (s: Screen) => {
      if (en.closed) { s.dispose?.(); return; }
      en.screen = s; en.opened = this.t; wrap.appendChild(s.el);
      if (this.topEntry === en) focus.ensure();
      this.layout(prev);
    };
    try {
      const r = def.create(this, params, en.handle);
      if (r instanceof Promise) { this.layout(prev); this.ctx.track(r.then(mount, (e) => this.fail(en, e))); } else mount(r);
    } catch (e) { this.fail(en, e); }
  }
  private fail(en: Entry, e: unknown) {
    console.error(`[ui] screen ${en.def.id}`, e);
    this.remove(en);
    if (!this.stack.length && this.menus && !this.race && en.def.id !== 'home') this.open('home');
  }
  close(id?: string) { const en = id ? [...this.stack].reverse().find((e) => e.def.id === id) : this.topEntry; if (en) this.remove(en); }
  reset(id?: string, params?: Record<string, any>) {
    const prev = this.top;
    for (const e of this.stack.splice(0)) this.drop(e);
    if (id) this.open(id, params); else this.layout(prev);
  }
  private drop(e: Entry) { e.closed = true; this.call(() => e.screen?.dispose?.()); (document.activeElement as HTMLElement | null)?.blur?.(); e.wrap.remove(); if (isPhone()) { dropScreen(e.wrap); e.screen = null; } }
  private remove(e: Entry) {
    const i = this.stack.indexOf(e); if (i < 0) return;
    const prev = this.top;
    this.stack.splice(i, 1); this.drop(e);
    const t = this.topEntry;
    this.layout(prev);
    if (t?.screen) { this.call(() => t.screen!.onResume?.()); const c = t.handle.focus.ensure(); c?.focus({ preventScroll: true }); this.refreshHints(); }
  }
  private layout(prev: string | null) {
    let covered = false, hideHud = false;
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const e = this.stack[i], base = (e.def.layer ?? 'screen') === 'screen';
      e.wrap.style.display = covered ? 'none' : '';
      toggle(e.wrap, 'is-under', i !== this.stack.length - 1);
      if (e.def.hideHud ?? base) hideHud = true;
      if (base) covered = true;
    }
    this.root.dataset.screen = this.top ?? '';
    toggle(this.root, 'in-menu', this.stack.length > 0);
    toggle(this.root, 'hud-hidden', hideHud);
    this.refreshHints();
    const cap = this.stack.length > 0 && !!this.race;
    if (cap !== !!this.release) {
      if (cap) { if (document.pointerLockElement) document.exitPointerLock(); this.release = this.call(() => this.svc('explore')?.hold?.({ look: false })) ?? (() => {}); }
      else { this.call(() => this.release?.()); this.release = null; }
    }
    if (prev !== this.top) { const p = { screen: this.top, previous: prev, depth: this.stack.length }; this.ctx.events.emit('ui:screen', p); this.emit('screen', p); }
    if (isPhone()) screensChanged(this, this.stack.length);
  }
  refreshHints() {
    const hints = this.call(() => this.topEntry?.screen?.hints?.()) ?? [];
    this.footer.replaceChildren(...hints.map((x) => {
      const b = h('button.sr-hint', { tabindex: '-1', type: 'button', onclick: () => { if (isNavAction(x.action)) this.nav({ action: x.action, device: 'mouse', repeat: false }); } }, h('kbd.sr-key', { 'data-action': x.action }, this.input.glyph(x.action)), h('span', null, x.label));
      if (x.action === 'move') b.disabled = true;
      return b;
    }));
    toggle(this.root, 'has-footer', hints.length > 0);
  }
  confirm(o: ConfirmOpts) { return new Promise<boolean>((done) => this.open('confirm', { ...o, done })); }
  private fallbackConfirm: ScreenDef = { id: 'confirm', layer: 'overlay', wrap: true, create: (_ui, p, hd) => {
    let res = false;
    const b = (l: string, v: boolean) => navItem(h('button.sr-btn', { type: 'button' }, l), { onConfirm: () => { res = v; hd.close(); }, primary: p.danger ? !v : v });
    return { el: h('div.sr-modal', null, h('div.sr-panel.sr-dialog', null, h('h2', null, p.title), p.body && h('p', null, p.body), h('div.sr-row', null, b(p.cancel ?? 'Cancel', false), b(p.confirm ?? 'OK', true)))), dispose: () => p.done?.(res) };
  } };

  // ---------- input ----------
  private guarded(e: Entry) { return this.t - e.opened < (e.def.guard ?? 0); }
  private activate(el: HTMLElement) {
    if (el.getAttribute('aria-disabled') === 'true') { this.sfx('error'); return; }
    const hd = navHandlers(el);
    if (hd?.onConfirm) { if (!el.dataset.silent) this.sfx((el.dataset.sfx as any) ?? 'select'); hd.onConfirm(); }
    else if (hd?.onAdjust) { this.sfx('toggle'); hd.onAdjust(1); }
  }
  nav(e: NavEvent) {
    const en = this.topEntry;
    if (!en?.screen || this.guarded(en)) return;
    if (en.screen.onNav?.(e)) return;
    const f = en.handle.focus, a = e.action;
    if (DIRS.includes(a)) {
      const had = f.current && en.wrap.contains(f.current);
      const cur = f.ensure();
      const adj = cur && navHandlers(cur)?.onAdjust;
      if (adj && (a === 'left' || a === 'right')) { this.sfx((cur!.dataset.sfx as any) ?? 'toggle'); adj(a === 'left' ? -1 : 1); return; }
      if (had && f.move(a as any)) this.sfx('move');
    } else if (a === 'confirm') {
      const cur = f.current && en.wrap.contains(f.current) ? f.current : null;
      if (cur) this.activate(cur); else f.ensure();
    } else if (a === 'back') {
      if (en.def.id === 'pause') this.flow.resume();
      else if (this.stack.length > 1 || this.race) { if (en.def.id !== 'loading') { this.sfx('back'); this.close(); } }
    } else if (a === 'pause') { if (this.race && !this.flow.outcome && this.stack.some((s) => s.def.id === 'pause')) this.flow.resume(); }
  }
  play(e: NavEvent) {
    if (this.race && !this.ctx.params.hud) { if (e.action === 'pause') this.ctx.game.pause(!this.ctx.game.paused); return; }
    if (!this.race) return;
    if (this.flow.outcome) return;
    for (const x of [...this.features].reverse()) if (this.call(() => x.f.onAction?.(e))) return;
    if (e.action === 'pause') { if (this.flow.finishing) this.flow.skip(); else this.flow.pause(); }
    else if ((e.action === 'confirm' || e.action === 'interact') && this.flow.finishing) this.flow.skip();
    else if (e.action === 'map' && this.flow.roaming && this.has('map')) { this.sfx('select'); this.open('map'); }
  }
  private bindPointer() {
    const item = (ev: Event) => { const el = (ev.target as Element).closest?.('[data-nav]') as HTMLElement | null; const en = this.topEntry; return el && en && en.wrap.contains(el) ? { el, en } : null; };
    this.screenRoot.addEventListener('pointermove', (ev) => { if (ev.pointerType !== 'mouse' || this.input.device !== 'mouse') return; const m = item(ev); if (m && m.el !== m.en.handle.focus.current) { this.sfx('move'); m.en.handle.focus.focus(m.el, false); } });
    this.screenRoot.addEventListener('click', (ev) => {
      const top = this.topEntry;
      if (top?.screen?.onAnyKey) { if (!this.guarded(top)) top.screen.onAnyKey({ device: 'mouse' }); return; }
      const m = item(ev); if (!m || this.guarded(m.en) || m.el.hasAttribute('data-noclick')) return;
      m.en.handle.focus.focus(m.el, false); this.activate(m.el);
    });
  }
  private bindSettings() {
    const css = () => {
      const s = this.settings.value;
      this.root.style.setProperty('--hud-scale', String(s.hudScale));
      toggle(this.root, 'reduce-motion', s.reducedMotion); toggle(this.root, 'color-safe', s.colorSafe); toggle(this.root, 'high-contrast', s.highContrast);
    };
    css();
    const apply = (key: string) => {
      const s = this.settings.value;
      if ((key === 'quality' || key === '*') && !this.adaptive() && s.quality !== 'auto' && s.quality !== this.ctx.quality.tier) this.ctx.setQuality(s.quality);
      if (key === 'showFps' || key === '*') { if (this.ctx.params.debug.has('stats') !== s.showFps) this.ctx.game.setDebug('stats', s.showFps); }
      if ((key === 'cruiseThrottle' || key === '*') && this.svc('kartInput')) this.svc('kartInput').autoAccel = s.cruiseThrottle;
      if (key === 'steerAssist' && this.race) { const k = this.race.sim.karts[this.race.focus]; if (k?.kind === 'player') k.assist = s.steerAssist; }
      this.call(() => this.svc('settingsTarget')?.apply?.(s, key));
    };
    this.offs.push(this.settings.on((key, s) => { css(); apply(key); this.ctx.events.emit('ui:settings', { settings: s, key }); this.emit('settings', key); }));
    const direct = !this.ctx.params.menu;
    if (!direct && !this.adaptive() && this.settings.value.quality !== 'auto' && !this.ctx.params.quality) setTimeout(() => apply('quality'), 0);
    if (!direct && this.settings.value.showFps) this.ctx.params.debug.add('stats');
  }
  /** The adaptive quality controller follows uiSettings on its own. */
  private adaptive() { return !!this.svc('perfAdaptive'); }

  // ---------- service ----------
  private touch(what: string) { this.feed.version++; this.emit('feed', what); }
  private makeService(): UiService {
    const self = this, F = this.feed;
    return {
      toast: (t) => this.toast(t),
      prompt: (p) => { F.prompts.set(p.id, p); this.touch('prompts'); return () => { if (F.prompts.get(p.id) === p) this.service.clearPrompt(p.id); }; },
      clearPrompt: (id) => { if (F.prompts.delete(id)) this.touch('prompts'); },
      addMarker: (m) => { F.markers.set(m.id, m); this.touch('markers'); return () => this.service.removeMarker(m.id); },
      removeMarker: (id) => { if (F.markers.delete(id)) this.touch('markers'); },
      objective: (o) => { F.objective = o; this.touch('objective'); },
      announce: (title, sub) => this.emit('announce', { title, sub }),
      setWaypoint: (w) => { if (w) w = insideEdge(this, w); F.waypoint = w; this.touch('waypoint'); this.ctx.events.emit('ui:waypoint', { waypoint: w }); },
      get waypoint() { return F.waypoint; },
      get settings() { return self.settings.value; },
      get screen() { return self.top; },
      get ending() { return !!self.race && self.ctx.params.hud && (self.flow.finishing || (!!self.flow.outcome && self.has('results'))); },
      open: (id, p) => this.open(id, p), close: (id) => this.close(id),
      get capturing() { return self.capturing; },
      get device() { return self.input.device; },
      hudSlot: (w) => { let el = this.hudRoot.querySelector<HTMLElement>(`.sr-slot[data-at="${w}"]`); if (!el) this.hudRoot.appendChild((el = h('div.sr-slot', { 'data-at': w }))); return el; },
    };
  }
  private release: (() => void) | null = null;
  private bindEvents() {
    const E = this.ctx.events, S = this.service;
    this.offs.push((E as unknown as EventBus<Record<string, any>>).on('input:action', ({ action }: any) => {
      const ki = this.svc('kartInput'), k = this.race?.sim.karts[this.race.focus];
      if (action === 'toggleAutoAccel' && ki) {
        // In free roam the View button belongs to the map.
        if (!ki.setFreeRoam && this.view?.mode === 'freeroam' && this.input.device === 'gamepad' && this.input.padPlay[8] === 'map') ki.autoAccel = !ki.autoAccel;
        else this.toast(`Cruise throttle ${ki.autoAccel ? 'on' : 'off'}`);
      }
      if (action === 'toggleAssist' && k && this.view?.mode !== 'timetrial') this.toast(`Steering assist ${k.assist ? 'on' : 'off'}`);
    }));
    this.offs.push(E.on('ui:toast', S.toast), E.on('ui:prompt', (p) => (p.prompt ? void S.prompt(p.prompt) : S.clearPrompt(p.id))), E.on('ui:marker', (p) => (p.marker ? void S.addMarker(p.marker) : S.removeMarker(p.id))), E.on('ui:objective', (p) => S.objective(p.objective)), E.on('ui:announce', (p) => S.announce(p.title, p.sub)));
  }

  // ---------- lifecycle ----------
  private each(fn: (f: Feature) => void) {
    for (const x of this.features) {
      if (x.errs > 5) continue;
      try { fn(x.f); } catch (e) { x.errs++; console.error(`[ui] ${x.id}`, e); if (x.errs > 5) x.f.el?.remove(); }
    }
  }
  startRace(r: RaceSession) {
    this.race = r; this.reader = r.sim.karts.length ? new RaceReader(r.sim, r.focus, this.catalog) : null;
    // A race started from outside (debug API) while menus are open dismisses them.
    if (this.top && this.top !== 'loading' && !this.ctx.params.raw.has('screen')) this.reset();
    this.flow.started(r); this.reader?.update();
    const kept = this.feed.waypoint;
    if (kept && insideEdge(this, kept) !== kept) this.service.setWaypoint(kept);
    const ki = this.svc('kartInput'); if (ki && this.flow.fromMenu) ki.autoAccel = this.settings.value.cruiseThrottle;
    toggle(this.root, 'in-race', true); this.root.dataset.mode = this.reader?.view.mode ?? '';
    if (this.reader) this.each((f) => f.onRaceStart?.(r, this.reader!));
  }
  endRace(r: RaceSession) {
    this.each((f) => f.onRaceEnd?.(r));
    this.flow.ended(); this.race = null; this.reader = null;
    toggle(this.root, 'in-race', false); this.root.dataset.mode = '';
    queueMicrotask(() => { if (!this.disposed && !this.race && !this.ctx.race && !this.top && this.ctx.params.menu && !this.demo) this.open('home'); });
  }
  private syncVisible() { const d = this.ctx.params.hud ? '' : 'none'; if (this.root.style.display !== d) this.root.style.display = d; }
  frame(f: FrameInfo) {
    this.syncVisible();
    if (!this.ctx.params.hud) return;
    if (this.reader && this.race) { this.reader.focus = this.race.focus; this.reader.update(); this.flow.tick(this.reader, f.dt); }
    this.each((x) => x.frame?.(f, this.view));
  }
  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0; this.last = now;
    this.advance(dt);
  };
  advance(dt: number) {
    this.t += dt;
    this.input.poll(dt);
    const e = this.topEntry;
    if (e?.screen?.update) this.call(() => e.screen!.update!(dt, this.t - e.opened));
    this.each((f) => f.update?.(dt, this.t));
  }
  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.input.dispose(); this.offs.forEach((f) => f());
    for (const e of this.stack) this.drop(e);
    this.each((f) => f.dispose?.()); this.root.remove(); delete (window as any).__ui;
  }
}
