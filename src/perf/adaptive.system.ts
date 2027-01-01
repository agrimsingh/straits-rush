import type { EventBus } from '../core/events';
import type { QualityTier } from '../core/quality';
import type { GameSystem, RenderPipeline, WorldContext } from '../core/world-types';
import { heldChoice, releaseRecovery } from '../safeguards/recovery';
import { budgetTier, isCinematic } from './budgets';
import { applyCinematic } from './cinematic';
import { ScaleApplier } from './adaptive/applyScale';
import { initialScale, lowerTier } from './adaptive/classify';
import { DynResController, dynResForTier, type FrameSample } from './adaptive/controller';
import { GpuTimer } from './adaptive/gpuTimer';
import { isLoading, LoadGate, type LoadState } from './adaptive/loadGate';
import type { AdaptiveService, AdaptiveState } from './adaptive/index';
import { mayReload, RELOAD_DELAY_MS, ReloadLater } from './adaptive/reload';
import { ShedApplier } from './adaptive/shed';
import { browserStorage, detectTier, isAutomated, selectStartupQuality, takePreselection, type Selection } from './adaptive/select';
import { evaluationGate, featureGate, isTier, loadLearned, lowered, raised, loadPrefs, saveLearned, type Learned, prefsFromUi, saveCache, savePrefs, type KeyValueStore, type PlayerPrefs, type QualityChoice } from './adaptive/settings';

type PerfCounters = LoadState & { perf?: { simMs: number; updateMs: number; renderMs: number }; manual?: boolean };

export default (): GameSystem => {
  let ctx: WorldContext;
  let sel: Selection;
  let store: KeyValueStore | null = null;
  let choice: QualityChoice = 'auto';
  let dynOn = false, dynBlocked: string | null = null;
  let ctl: DynResController | null = null;
  let applier: ScaleApplier | null = null;
  let timer: GpuTimer | null = null;
  let droppedFrom: QualityTier | null = null;
  let pendingTier: QualityTier | null = null;
  let shedder: ShedApplier;
  let learned: (Learned & { tier: QualityTier }) | null = null;
  let racing = false, racedS = 0;
  let cine = false, live = false, stepped = 0, capOnly = false;
  /** A pick that waits for the page to reload. */
  let next: { tier: QualityTier; cine: boolean; auto: boolean } | null = null;
  let cityLoaded = false;
  let applying = false, raf = 0, last = 0, lastEnv = -1e9;
  let timed: RenderPipeline | null = null, untime: (() => void) | null = null;
  const sample: FrameSample = { frameMs: 0 };
  const loadGate = new LoadGate();
  const subs = new Set<(s: AdaptiveState) => void>();
  const offs: (() => void)[] = [];
  const game = () => ctx.game as unknown as PerfCounters;

  const state = (): AdaptiveState => ({
    tier: ctx.quality.tier, mode: sel.mode, source: sel.source, choice,
    autoTier: sessionTier(), gpu: sel.cache?.gpu ?? null, score: sel.cache?.score ?? null,
    autoBlocked: sel.gate, dynres: dynOn, dynresBlocked: dynBlocked,
    scale: ctl?.scale ?? 1, minScale: ctl ? ctl.steps[ctl.steps.length - 1] : dynResForTier(budgetTier(ctx.quality)).minScale,
    status: ctl?.status ?? 'off', frameMs: ctl?.frameMs ?? 0, cpuMs: ctl?.cpuMs ?? null, gpuMs: ctl?.gpuMs ?? null,
    scalePath: applier?.path ?? null, scaleChanges: ctl?.changes ?? 0, droppedFrom, pendingTier, shed: ctl?.shed ?? 0, cinematic: next ? next.cine : isCinematic(ctx.quality), reloading: !!next, reloads: defers(), pixelCap: applier?.cap ?? 1,
  });
  const emit = () => { if (subs.size) { const s = state(); for (const f of subs) try { f(s); } catch (e) { console.warn('[perf]', e); } } };
  // setQuality invalidates streaming, so only call it for a real change.
  const apply = (t: QualityTier, force = false) => {
    if (t === ctx.quality.tier && !force) return;
    applying = true;
    try { ctx.setQuality(t); } finally { applying = false; }
  };
  const persist = (p: PlayerPrefs, on = true) => { if (on && sel.active) savePrefs(store, p); };
  const cfg = () => {
    const c = dynResForTier(budgetTier(ctx.quality), ctx.quality.targetFps);
    return ctx.params.raw.get('shed') === '0' ? { ...c, shedLevels: 0 } : c;
  };
  const show = () => { if (ctl && applier) { applier.set(ctl.scale); shedder.set(ctl.shed); } };
  const remember = () => {
    // Only a race that ran long enough to settle is worth reusing.
    if (!ctl || !racing || racedS < 10 || cine) return;
    learned = { tier: ctx.quality.tier, scale: ctl.scale, shed: ctl.shed };
    if (sel.active) saveLearned(store, learned.tier, { scale: learned.scale, shed: learned.shed }, Date.now());
  };
  const recall = () => {
    if (!ctl) return;
    if (cine) return;
    const l = learned?.tier === ctx.quality.tier ? learned : sel.active ? loadLearned(store, ctx.quality.tier, Date.now()) : null;
    if (l) { ctl.seed(l.scale, Math.min(1, l.shed)); show(); }
    else if (ctl.changes === 0 && sel.mode === 'auto' && sel.cache) {
      // A masked GPU without a probe result carries only a placeholder score, and a learned promotion outweighs it.
      const k = sel.cache, known = !k.raisedAt && (!!k.probeScore || (k.gpu?.confidence ?? 0) > 0.3);
      const s = known ? initialScale(k.score, ctx.quality.tier) : 1;
      if (s < 1) { ctl.seed(s, 0, true); show(); }
    }
  };

  const watchRender = () => {
    const p = ctx.services.get('pipeline');
    if (!timer || timer.dead || !p || p === timed) return;
    untime?.(); untime = null; timed = p;
    const inner = p.render, t = timer;
    const wrapped: RenderPipeline['render'] = (dt, views, time) => {
      t.begin();
      try { inner.call(p, dt, views, time); } finally { t.end(); }
    };
    try { p.render = wrapped; } catch { /* frozen */ }
    if (p.render === wrapped) untime = () => { if (p.render === wrapped) p.render = inner; };
    else t.disable();
  };

  const dropTier = () => {
    const from = ctx.quality.tier, to = lowerTier(from);
    if (!to || droppedFrom || sel.mode !== 'auto') return;
    droppedFrom = from;
    if (sel.cache) { sel.cache = lowered(sel.cache, to, Date.now()); saveCache(store, sel.cache); }
    // Changing tier rebuilds the city and compiles its shaders in one burst, which can lose the WebGL context
    // even behind the menu. The saved tier takes effect on the next visit.
    pendingTier = to;
    emit();
  };
  /** Remember a higher tier for the next visit; switching now would stall. */
  const raiseTier = () => {
    if (sel.mode !== 'auto' || !sel.cache || droppedFrom || !racing) return;
    const next = raised(sel.cache, Date.now());
    if (!next) return;
    sel.cache = next; saveCache(store, next);
    emit();
  };
  /** Automatic tier for this visit: a step-down decided now waits for the next one. */
  const sessionTier = () => (droppedFrom && sel.cache ? droppedFrom : sel.cache?.tier ?? null);

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    // Paced presets skip display refreshes: measure between frames the engine actually ran.
    if (cine && stepped === 0 && last) return;
    const ran = stepped > 0;
    stepped = 0;
    let dt = last ? now - last : 0;
    last = now;
    if (capOnly) { applier?.tick(); return; }
    if (!ctl || !applier || dt <= 0) return;
    if (game().manual || ctx.game.paused || document.hidden) { ctl.suspend(1); return; }
    applier.tick();
    watchRender();
    const loading = isLoading(game());
    if (loading) ctl.suspend(0.5);
    dt = loadGate.step(dt, ran, loading);
    if (dt <= 0) return;
    // Loading screens and menus say little about race cost.
    if (!racing && (ctx.params.menu || ctx.race || ctx.params.track)) return;
    racedS += Math.min(dt, 250) / 1000;
    const perf = game().perf;
    sample.frameMs = dt;
    sample.cpuMs = perf ? perf.simMs + perf.updateMs + perf.renderMs : null;
    sample.submitMs = perf ? perf.renderMs : null;
    sample.gpuMs = timer ? timer.poll() : null;
    if (ctl.push(sample)) { show(); emit(); }
    if (ctl.dropRequested && ctl.consumeDrop()) dropTier();
    if (ctl.raiseRequested && ctl.consumeRaise()) raiseTier();
  };

  const newApplier = () => new ScaleApplier(ctx, [innerWidth, innerHeight], undefined, live);
  /** With dynamic resolution off, live play still keeps the tier's pixel cap. */
  const startCap = () => {
    if (!live || applier) return;
    capOnly = true; applier = newApplier(); applier.bind(); last = 0;
    raf = requestAnimationFrame(frame);
  };
  const startDyn = () => {
    if (ctl) return;
    if (capOnly) stopDyn();
    dynOn = true;
    ctl = new DynResController(cfg());
    applier = newApplier();
    applier.bind();
    timer = ctx.params.raw.get('gputimer') === '0' ? null : GpuTimer.create(ctx.renderer.getContext());
    last = 0;
    watchRender();
    if (racing) recall();
    raf = requestAnimationFrame(frame);
  };
  const stopDyn = () => {
    dynOn = capOnly = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    untime?.(); untime = null; timed = null;
    timer?.disable(); timer = null;
    applier?.release(); applier = null; ctl = null; shedder?.set(0);
  };
  const resetDyn = () => { if (ctl && applier) { ctl.reset(cfg()); applier.set(1); shedder.set(0); } };
  const detect = (): QualityTier | null => {
    try {
      const d = detectTier(ctx.params, { store, gl: ctx.renderer.getContext() });
      sel.cache = d.cache; sel.device = d.device;
      return d.cache ? d.tier : null;
    } catch (e) { console.warn('[perf] detection failed', e); return null; }
  };

  // The UI keeps no record of this choice, so leaving it is always remembered.
  const leaveCine = (save: boolean) => { cine = false; if (save || sel.active) savePrefs(store, { cinematic: false }); };

  const later = new ReloadLater(() => {
    const want = next;
    if (!want) return;
    let got: Selection | null = null;
    try { got = selectStartupQuality(ctx.params, 'medium', { store, gl: ctx.renderer.getContext() }); } catch { /* apply live */ }
    if (got && (want.auto ? got.mode === 'auto' : got.tier === want.tier) && !!got.cinematic === want.cine) { location.reload(); return; }
    // Storage did not keep the choice, so a reload would lose it.
    next = null;
    const forced = want.cine !== cine;
    cine = want.cine;
    apply(want.tier, forced);
    emit();
  });
  /** A player's pick reloads the page once the city is loaded, where a live switch is unsafe, and on low, where systems gated off at boot stay off. */
  const defers = () => !!next || ((cityLoaded || !!ctx.race || ctx.inCity || ctx.quality.tier === 'low') && typeof location !== 'undefined' && !game().manual && mayReload(ctx.params, sel.active, isAutomated(), store));
  const defer = (tier: QualityTier | null, toCine: boolean, auto = false) => {
    const was = !!next;
    next = null; later.cancel();
    const t = tier ?? ctx.quality.tier;
    if (t === ctx.quality.tier && toCine === cine) return;
    next = { tier: t, cine: toCine, auto };
    later.ask();
    if (!was) (ctx.events as unknown as EventBus<Record<string, unknown>>).emit('ui:toast', { text: 'Reloading to apply quality', sub: ctx.race ? 'This race will end.' : undefined, duration: RELOAD_DELAY_MS / 1000 + 1 });
  };

  const service: AdaptiveService = {
    getState: state,
    setQuality(c, save = true) {
      if (sel.active && (c === 'auto' || isTier(c)) && releaseRecovery(store) && !droppedFrom) sel.cache = undefined;
      if ((c === 'auto' || isTier(c)) && defers()) {
        const t = c === 'auto' ? sessionTier() ?? detect() : c;
        pendingTier = null; choice = c;
        if (c !== 'auto') { sel.mode = 'manual'; sel.source = 'saved'; } else if (t) { sel.mode = 'auto'; sel.source = 'detected'; }
        savePrefs(store, { quality: c, cinematic: false });
        defer(t, false, c === 'auto');
        emit();
        return;
      }
      pendingTier = null;
      if (cine && (c === 'auto' || isTier(c))) { leaveCine(save); if (c === 'ultra') apply('ultra', true); else if (c === 'auto' && !(sel.cache?.tier ?? detect())) apply('ultra', true); }
      if (c === 'auto') {
        const t = sessionTier() ?? detect();
        choice = 'auto'; persist({ quality: 'auto' }, save);
        if (t) { sel.mode = 'auto'; sel.source = 'detected'; apply(t); }
      } else if (isTier(c)) {
        choice = c; sel.mode = 'manual'; sel.source = 'saved';
        persist({ quality: c }, save);
        apply(c);
      }
      emit();
    },
    setDynamicResolution(on, save = true) {
      // Capture and evaluation sessions stay fixed even if a UI asks.
      if (dynBlocked && (dynBlocked !== 'dynres=0' || evaluationGate(ctx.params))) return;
      if (save) savePrefs(store, { dynres: on });
      if (on) startDyn(); else { stopDyn(); startCap(); }
      emit();
    },
    setCinematic(on, save = true) {
      if (evaluationGate(ctx.params)) return;
      if (on && sel.active && releaseRecovery(store) && !droppedFrom) sel.cache = undefined;
      if (on && defers()) {
        pendingTier = null; choice = 'ultra'; sel.mode = 'manual'; sel.source = 'saved';
        savePrefs(store, { cinematic: true });
        defer('ultra', true);
        emit();
        return;
      }
      if (!on && next?.cine) { const back = loadPrefs(store).quality; service.setQuality(back ?? 'auto', save); return; }
      if (on === cine) return;
      pendingTier = null;
      if (on) {
        cine = true; choice = 'ultra'; sel.mode = 'manual'; sel.source = 'saved';
        if (save && sel.active) savePrefs(store, { cinematic: true });
        apply('ultra', true);
      } else {
        leaveCine(save);
        const back = loadPrefs(store).quality;
        if (isTier(back) && back !== 'ultra') { choice = back; apply(back); }
        else if (back !== 'ultra' && sel.active && !sel.gate) {
          const t = sessionTier() ?? detect();
          choice = 'auto';
          if (t) { sel.mode = 'auto'; sel.source = 'detected'; }
          apply(t ?? 'medium', true);
        } else apply('ultra', true);
      }
      emit();
    },
    suspend(s) { ctl?.suspend(s); },
    redetect() {
      saveCache(store, null);
      pendingTier = droppedFrom = null;
      const t = detect();
      if (t && sel.mode === 'auto') apply(t);
      emit();
      return t;
    },
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
  };

  return {
    id: 'perf-adaptive',
    // Runs before every other system so their init sees the chosen tier.
    order: -1000,
    inSandbox: true,
    init(c) {
      ctx = c;
      store = browserStorage();
      const gl = c.renderer.getContext();
      try { sel = takePreselection() ?? selectStartupQuality(c.params, c.quality.tier, { store, gl }); }
      catch (e) { console.warn('[perf] selection failed', e); sel = { tier: c.quality.tier, source: 'default', mode: 'manual', active: false, gate: 'error' }; }
      const gate = featureGate(c.params, 'dynres', isAutomated());
      const prefs = sel.active || gate.on ? loadPrefs(store) : {};
      choice = (sel.active && heldChoice()) || (sel.source === 'url' || (sel.source === 'saved' && !sel.cinematic) ? sel.tier : prefs.quality ?? 'auto');
      live = !evaluationGate(c.params) && (sel.active || gate.on);
      if (sel.cinematic) {
        cine = true; choice = 'ultra';
        apply('ultra');
        // The engine does not call onQuality on a system that is still initialising.
        if (!isCinematic(c.quality)) applyCinematic(c.quality);
      } else apply(sel.tier);
      c.services.provide('perfAdaptive', service);
      shedder = new ShedApplier(c);
      c.services.provide('perfBudget', shedder);

      dynBlocked = gate.reason;
      offs.push(
        c.events.on('quality:changed', ({ tier }) => {
          if (!applying && isTier(tier)) { next = null; later.cancel(); pendingTier = null; cine = false; sel.mode = 'manual'; sel.source = 'external'; choice = tier; }
          resetDyn();
          if (!applying) emit();
        }),
        (c.events as unknown as EventBus<Record<string, { key?: string; settings?: Record<string, unknown> }>>).on('ui:settings', (e) => {
          // Runs after every listener, whichever subscribed first, so the dynamic scale lands on top of the player's.
          if (applier) queueMicrotask(() => applier?.tick());
          if (!sel.active && !gate.on) return;
          const k = e?.key ?? '*', p = prefsFromUi(e?.settings);
          // Only a deliberate pick leaves cinematic; a reset of the tab is handled by the UI.
          if (sel.active && p.quality && (k === 'quality' || (k === '*' && !cine)) && p.quality !== choice) service.setQuality(p.quality, false);
          if (p.dynres !== undefined && (k === 'dynres' || k === 'dynamicResolution' || k === '*') && p.dynres !== dynOn) service.setDynamicResolution(p.dynres, false);
        }),
        c.events.on('race:loaded', () => { racing = cityLoaded = true; racedS = 0; recall(); ctl?.beginRace(); }),
        c.events.on('race:unloaded', () => { racing = false; ctl?.suspend(2); }),
        c.events.on('env:changed', () => { const n = performance.now(); if (ctl && n - lastEnv > 5000) ctl.suspend(1); lastEnv = n; }),
        c.events.on('resize', (e) => { applier?.onResize(e.width, e.height); ctl?.suspend(1.5); }),
      );
      if (gate.on && (gate.forced || prefs.dynres !== false)) startDyn(); else startCap();
    },
    onRaceStart() { cityLoaded = true; },
    onRaceEnd() { remember(); racing = false; },
    update() { stepped++; },
    onQuality(q) {
      // Runs first, so every other system sees the cinematic settings.
      if (cine && q.tier === 'ultra') applyCinematic(q);
      // Reset before the engine's follow-up resize so it uses the new base.
      resetDyn();
      applier?.onQuality();
    },
    dispose() { later.cancel(); stopDyn(); offs.forEach((f) => f()); subs.clear(); },
  };
};
