/** Remembers a race load that never finished and starts the next visit one tier lower. */
import { contextLoss } from '../core/contextLoss';
import type { QualityTier } from '../core/quality';
import type { GameControl, WorldContext } from '../core/world-types';
import type { GameParams } from '../core/params';
import { lowerTier, minTier } from '../perf/adaptive/classify';
import type { LoadState } from '../perf/adaptive/loadGate';
import { browserStorage, isAutomated, type Selection } from '../perf/adaptive/select';
import { DROP_TTL_MS, evaluationGate, featureGate, isTier, lowered, prefsFromUi, UI_SETTINGS_KEY, type KeyValueStore, type QualityChoice } from '../perf/adaptive/settings';
import { wantsCinematic } from '../perf/cinematic';
import { launchHooks, type LaunchHooks } from './launch';

export interface RecoveryNotice {
  /** Tier the failed load ran on. */
  from: QualityTier;
  /** Tier in use now. Equal to `from` when there was nothing lower. */
  to: QualityTier;
  reason: 'crash' | 'context-lost' | 'retry';
}
type Reason = RecoveryNotice['reason'];

/** Present while a launch is unproven. */
export const MARKER_KEY = 'straits-rush.recovery.launch';
/** Highest tier allowed after a failed load. */
export const CEILING_KEY = 'straits-rush.recovery.ceiling';
export const CEILING_TTL_MS = DROP_TTL_MS;
export const PROVEN_MS = 30000;
const TICK_MS = 500;

interface Marker { tier: QualityTier; at: number; id?: string }
/** `fresh` holds until the next visit has reported it. */
interface Ceiling { tier: QualityTier; at: number; from: QualityTier; reason: Reason; fresh?: boolean }

function read(store: KeyValueStore | null, k: string): Record<string, any> | null {
  try { const v = store?.getItem(k); const o = v ? JSON.parse(v) : null; return o && typeof o === 'object' ? o : null; } catch { return null; }
}
function write(store: KeyValueStore | null, k: string, v: unknown): boolean {
  if (!store) return false;
  try { if (v === null) store.removeItem(k); else store.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
}
const live = (at: unknown, now: number) => typeof at === 'number' && now - at >= -60000 && now - at < CEILING_TTL_MS;
const REASONS: Reason[] = ['crash', 'context-lost', 'retry'];

function loadCeiling(store: KeyValueStore | null, now: number): Ceiling | null {
  const o = read(store, CEILING_KEY);
  if (!o) return null;
  if (isTier(o.tier) && isTier(o.from) && REASONS.includes(o.reason) && live(o.at, now)) return o as Ceiling;
  write(store, CEILING_KEY, null);
  return null;
}
function lower(store: KeyValueStore | null, from: QualityTier, reason: Reason, now: number): Ceiling {
  const step = lowerTier(from) ?? from, prev = loadCeiling(store, now);
  const c: Ceiling = { tier: prev ? minTier(prev.tier, step) : step, at: now, from, reason, fresh: true };
  write(store, CEILING_KEY, c);
  write(store, MARKER_KEY, null);
  return c;
}

/** What this page load decided, so later selections leave alone the records this page wrote. */
interface Visit { store: KeyValueStore; ceiling: Ceiling | null; held: QualityChoice | null; tier?: QualityTier; news?: boolean }
let visit: Visit | null = null;
let notice: RecoveryNotice | null = null;
let off = false;

function readVisit(store: KeyValueStore, now: number): Visit {
  const m = read(store, MARKER_KEY);
  // A tab the browser unloaded in the background did not crash.
  const discarded = typeof document !== 'undefined' && (document as { wasDiscarded?: boolean }).wasDiscarded === true;
  if (m) { if (!discarded && isTier(m.tier) && live(m.at, now)) lower(store, m.tier, 'crash', now); else write(store, MARKER_KEY, null); }
  const c = loadCeiling(store, now);
  const v: Visit = { store, ceiling: c, held: null };
  if (c?.fresh) {
    delete c.fresh;
    write(store, CEILING_KEY, c);
    notice = { from: c.from, to: c.tier, reason: c.reason };
    v.news = true;
  }
  return v;
}

/** Applied to every startup selection. Must be idempotent within one page load. */
export function applyRecovery(sel: Selection, store: KeyValueStore | null, now: number): Selection {
  if (off || !store || !sel.active || sel.source === 'url') return sel;
  if (visit?.store !== store) notice = null;
  if (visit?.store !== store || !guard?.wrote) visit = readVisit(store, now);
  const v = visit, c = v.ceiling;
  v.tier = c ? minTier(sel.tier, c.tier) : sel.tier;
  if (!c) return sel;
  const tier = minTier(sel.tier, c.tier);
  if (v.news && notice) { notice.to = minTier(tier, notice.from); v.news = false; }
  if (sel.mode === 'auto') return { ...sel, tier, ...(sel.cache ? { cache: lowered(sel.cache, tier, c.at) } : {}) };
  if (tier === sel.tier && !sel.cinematic) return sel;
  // The settings row keeps showing the saved choice; matching it stops unrelated resets from re-applying it.
  v.held = prefsFromUi(read(store, UI_SETTINGS_KEY)).quality ?? (sel.cinematic ? 'auto' : sel.tier);
  return { ...sel, tier, ...(sel.cinematic ? { cinematic: false } : {}) };
}

/** What this visit changed after a failed load, or null. */
export function recoveryNotice(): RecoveryNotice | null { return notice; }

/** Forget the lowered tier. Takes effect on the next page load. */
export function clearRecovery(): void {
  if (off) return;
  write(visit?.store ?? guard?.store ?? browserStorage(), CEILING_KEY, null);
  if (visit) visit.ceiling = null;
}

/** The saved choice the settings row shows while recovery holds a lower tier. */
export const heldChoice = (): QualityChoice | null => visit?.held ?? null;

/** A deliberate pick in settings outranks recovery. True when a ceiling was in force. */
export function releaseRecovery(store: KeyValueStore | null): boolean {
  if (off || !store) return false;
  const had = !!visit?.ceiling || !!read(store, CEILING_KEY);
  if (had) write(store, CEILING_KEY, null);
  if (visit) { visit.ceiling = null; visit.held = null; }
  if (guard) guard.wrote = true;
  return had;
}

type Host = GameControl & { readonly params: GameParams; readonly ctx?: WorldContext };
interface Guard { store: KeyValueStore; app: Host; done: Reason | null; writable: boolean; wrote: boolean; stop(): void; lose(): void; dispose(): void }
let guard: Guard | null = null;

const running = (g: Guard): QualityTier | null => { const t = g.app.ctx ? g.app.ctx.quality?.tier : visit?.tier; return isTier(t) ? t : null; };

/** Tier a retry would use, or null when recovery is off or the game is already on the lowest tier. */
export function retryTier(): QualityTier | null {
  if (!guard || !guard.writable || !guard.app.params.menu) return null;
  // The error screen asks before `gl:lost` is emitted.
  if (contextLoss.lost) guard.lose();
  const t = running(guard);
  return t ? lowerTier(t) : null;
}

/** Save the lower tier and reload. */
export function retryLower(): void {
  if (guard && retryTier()) {
    guard.stop();
    guard.done = 'retry'; guard.wrote = true;
    lower(guard.store, running(guard)!, 'retry', Date.now());
  }
  if (typeof location !== 'undefined') location.reload();
}

export function wantsRecovery(p: GameParams, automated = isAutomated()): boolean {
  const g = featureGate(p, 'autoq', automated);
  if (!g.on && !(g.reason === 'autoq=0' && !evaluationGate(p) && !automated)) return false;
  if (!p.menu || p.quality || wantsCinematic(p.raw) || p.raw.has('demo') || p.raw.has('screen')) return false;
  return !p.without?.has('perf-adaptive') && !(p.only && !p.only.has('perf-adaptive'));
}

/** Called once from the App constructor. */
export function installRecovery(app: Host): void {
  if (guard) return;
  if (!wantsRecovery(app.params)) { off = true; return; }
  const store = browserStorage();
  if (!store) return;
  const probe = `${MARKER_KEY}.probe`;
  let writable = false;
  try { writable = write(store, probe, 1) && store.getItem(probe) === '1'; } catch { /* blocked */ }
  write(store, probe, null);

  let marker: Marker | null = null, parked: Marker | null = null;
  let loaded = false, racing = false, played = 0, last = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let bound = false;
  const id = Math.random().toString(36).slice(2);
  const offs: (() => void)[] = [];
  const hidden = () => typeof document !== 'undefined' && document.hidden === true;
  const halt = () => { if (timer !== null) clearInterval(timer); timer = null; };
  const stop = () => { halt(); if (marker && read(store, MARKER_KEY)?.id === id) write(store, MARKER_KEY, null); marker = parked = null; };
  const g: Guard = guard = {
    store, app, done: null, writable, wrote: false, stop,
    dispose() { halt(); for (const f of offs) f(); launchHooks.splice(launchHooks.indexOf(hooks), 1); },
    lose() {
      if (g.done || !app.params.menu) return;
      const t = running(g) ?? marker?.tier;
      if (!t) return;
      stop(); g.done = 'context-lost'; g.wrote = true;
      lower(store, t, 'context-lost', Date.now());
    },
  };
  const tick = () => {
    if (contextLoss.lost) { g.lose(); return; }
    const now = Date.now(), dt = Math.min(Math.max(0, now - last), TICK_MS * 2);
    last = now;
    // Not `isLoading`: the rest of boot may still run behind a race started early.
    const l = app as unknown as LoadState;
    if (!racing || app.paused || hidden() || !app.ctx?.race || l.starting || l.held || l.holdSim) return;
    played += dt;
    if (played >= PROVEN_MS) stop();
  };
  const run = () => { halt(); last = Date.now(); timer = setInterval(tick, TICK_MS); };
  const bind = () => {
    const ev = app.ctx?.events;
    if (bound || !ev) return;
    bound = true;
    offs.push(
      ev.on('gl:lost', () => g.lose()),
      ev.on('race:loaded', () => { loaded = true; }),
      // Starting a race first unloads the one before it.
      ev.on('race:unloaded', () => { if (contextLoss.lost) g.lose(); else if (loaded) stop(); }),
    );
    if (contextLoss.lost) g.lose();
  };
  bind();

  const hooks: LaunchHooks = {
    before() {
      bind();
      if (g.done || contextLoss.lost || !app.params.menu) return;
      const tier = running(g);
      if (!tier) return;
      g.wrote = true;
      marker = { tier, at: Date.now(), id }; parked = null;
      loaded = racing = false; played = 0;
      write(store, MARKER_KEY, marker);
      run();
    },
    started() { if (marker || parked) { loaded = racing = true; last = Date.now(); } },
    failed() { if (contextLoss.lost) g.lose(); else stop(); },
  };
  launchHooks.push(hooks);

  if (typeof addEventListener === 'function') {
    const on = (type: string, fn: (e: Event) => void, capture = false) => {
      addEventListener(type, fn, capture);
      offs.push(() => removeEventListener(type, fn, capture));
    };
    // The context exists only after construction. This event does not bubble, but capture sees it.
    on('webglcontextlost', () => setTimeout(() => { if (contextLoss.lost) g.lose(); }, 0), true);
    on('pagehide', () => {
      if (contextLoss.lost) g.lose();
      if (!marker) return;
      const m = marker;
      stop(); parked = m;
    });
    on('pageshow', (e) => {
      if (!(e as PageTransitionEvent).persisted || !parked || g.done) return;
      marker = { ...parked, at: Date.now() }; parked = null;
      write(store, MARKER_KEY, marker);
      run();
    });
  }
}

/** Forget this page load's state, as a reload would. For tests. */
export function resetRecovery(): void {
  guard?.dispose();
  guard = visit = notice = null; off = false;
}
