/**
 * Loading, warming and background handling for the phone version. Attaches to the running App from
 * outside, so the engine's own source stays as desktop has it.
 */
import type * as THREE from 'three';
import type { FrameInfo, GameControl, GameOptions, RaceSession, WorldContext } from '../../core/world-types';
import { launchHooks } from '../../safeguards/launch';
import { PHONE_BUILD } from './deferred';
import { HideGuard } from './visibility';
import { warmScene, within, type WarmStats } from './warm';
import { loadSkippedWorld } from './world';

export interface PhoneLoad {
  /** Render target the pipeline draws the scene into, when it does not draw straight to the canvas. */
  target?: THREE.WebGLRenderTarget | null;
  /** Objects kept out of the scene until needed (item effects). They are fully warmed before the race. */
  prepare(o: THREE.Object3D): void;
  /** Called with a track id when the track screen opens and when a launch begins. */
  onPrefetch(fn: (track: string) => void): () => void;
  /** Load world data that races skip, e.g. ['buildings']. Free roam loads all of it. */
  needWorld(ids?: readonly string[]): Promise<void>;
  readonly stats: { warm: WarmStats | null; settleMs: number; hidden: boolean; races: number; lean: boolean };
}
declare module '../../core/world-types' { interface ServiceMap { phoneLoad: PhoneLoad } }

/** Longest the loading screen waits for tracked jobs, and how often systems tick meanwhile. */
export const SETTLE = { maxMs: 6000, tickMs: 50, barMs: 3000 };

/** The parts of App (src/app/app.ts) used here. */
export interface AppLike extends GameControl {
  manual: boolean;
  frame: FrameInfo;
  loop: { acc: number };
  streamer: { stats(): { layers: string[] }; settle(ms: number): Promise<unknown> };
  tick: (now: number) => void;
  stepFrame(dt: number, live: boolean, draw?: boolean): void;
  startNow(o: GameOptions): Promise<RaceSession>;
  settleNow(ms: number, forPlay: boolean): Promise<void>;
  applyCam?(): void;
  tracked: Set<Promise<unknown>>;
  settling: { begin(ms: number): void };
  held: boolean;
  lastNow: number;
  starting: boolean;
}

export const attachable = (a: any): a is AppLike => !!a && ['tick', 'stepFrame', 'startNow', 'settleNow'].every((k) => typeof a[k] === 'function') && a.tracked instanceof Set && !!a.settling && !!a.streamer;

type Shell = { top?: string | null; race?: unknown; flow?: { pause?(): void; busy?: boolean; finishing?: boolean; sel?: { trackId?: string; mode?: string } } };
const shell = () => (globalThis as { __ui?: Shell }).__ui;

export class PhoneLoader implements PhoneLoad {
  target: THREE.WebGLRenderTarget | null = null;
  readonly stats: PhoneLoad['stats'] = { warm: null, settleMs: 0, hidden: false, races: 0, lean: PHONE_BUILD.on };
  private extra = new Set<THREE.Object3D>();
  private prefetchers = new Set<(track: string) => void>();
  private warmed = 0;
  private lastPick = '';
  private parked = false;
  private mute = false;
  private step: AppLike['stepFrame'];

  constructor(private app: AppLike, private ctx: WorldContext, doc: EventTarget & { hidden: boolean } = document, win: EventTarget = window) {
    ctx.services.provide('phoneLoad', this);
    const step = (this.step = app.stepFrame.bind(app)), tick = app.tick;
    const startNow = app.startNow.bind(app), settleNow = app.settleNow.bind(app);

    app.tick = (now) => { if (this.stats.hidden) { this.parked = true; return; } tick(now); };
    app.stepFrame = (dt, live, draw = true) => step(dt, live, draw && !(this.mute && !live) && !this.stats.hidden);
    app.startNow = async (o) => {
      this.lastPick = '';
      const def = o.track ? app.tracks.find((t) => t.id === o.track) : undefined;
      if (o.mode === 'freeroam' || (def?.layout === 'open' && def.inCity)) await loadSkippedWorld();
      if (app.manual) return startNow(o);
      // The engine draws its first frame before returning; hold that back until shaders are ready.
      this.mute = true;
      let r: RaceSession;
      try { r = await startNow(o); this.stats.races++; await this.warm(); } finally { this.mute = false; }
      if (!this.stats.hidden) step(0, false);
      return r;
    };
    app.settleNow = async (ms, forPlay) => {
      if (app.manual) return settleNow(ms, forPlay);
      if (!ctx.race) { step(0, false, false); return; }
      if (forPlay) app.settling.begin(SETTLE.barMs);
      app.held = true;
      try { await this.settle(ms); } finally { app.held = false; app.lastNow = 0; }
    };

    new HideGuard({
      pausable: () => !!ctx.race && !app.paused && !app.starting && ctx.race.sim.status.phase !== 'finished',
      pause: () => {
        const ui = shell();
        if (ui?.flow?.pause && ctx.params.hud && ui.race && !ui.top && !ui.flow.busy && !ui.flow.finishing) {
          ui.flow.pause();
          if (app.paused) return false;
        }
        if (ui?.top || ui?.flow?.finishing) return false;
        app.pause(true);
        return true;
      },
      resume: () => app.pause(false),
      stopFrames: () => { this.stats.hidden = true; },
      startFrames: () => {
        this.stats.hidden = false;
        app.lastNow = 0; app.loop.acc = 0;
        if (this.parked) { this.parked = false; requestAnimationFrame(app.tick); }
      },
    }, doc, win);

    launchHooks.push({ before: (_c, o) => { if (o.track) this.prefetch(o.track); } });
    const ev = ctx.events as any;
    ev.on('ui:screen', (e: { screen: string | null }) => {
      const s = shell()?.flow?.sel;
      if (e?.screen === 'event' && s?.trackId && s.mode !== 'freeroam') this.prefetch(s.trackId);
    });
    ev.on('race:unloaded', () => { this.extra.clear(); this.warmed = 0; ctx.renderer.renderLists.dispose(); });
  }

  prepare(o: THREE.Object3D) { this.extra.add(o); }
  onPrefetch(fn: (track: string) => void) { this.prefetchers.add(fn); return () => { this.prefetchers.delete(fn); }; }
  private prefetch(track: string) {
    if (track === this.lastPick) return;
    this.lastPick = track;
    for (const fn of this.prefetchers) try { fn(track); } catch (err) { console.warn('[load] prefetch failed', err); }
  }
  needWorld(ids?: readonly string[]) { return loadSkippedWorld(ids); }

  private draw = () => {
    const { ctx } = this;
    ctx.renderer.info.reset();
    ctx.services.get('pipeline')!.render(0, ctx.views, this.app.frame.time);
  };
  private async warm(again = false) {
    const { ctx } = this;
    const extra = [...this.extra].filter((o) => !o.parent);
    for (const o of extra) ctx.scene.add(o);
    try {
      const w = await warmScene(ctx.renderer, ctx.scene, ctx.camera, this.draw, this.target, this.extra), was = this.stats.warm;
      this.stats.warm = again && was ? { ms: was.ms + w.ms, programs: w.programs, objects: Math.max(was.objects, w.objects) } : w;
    }
    finally { for (const o of extra) ctx.scene.remove(o); this.extra.clear(); }
    this.warmed = this.count();
  }
  private count() { let n = 0; this.ctx.scene.traverse(() => { n++; }); return n; }

  /** Wait for what the race still loads, but not for long, then warm whatever arrived. */
  private async settle(timeoutMs: number) {
    const { app, ctx } = this, t0 = performance.now(), end = t0 + Math.min(timeoutMs, SETTLE.maxMs), race = ctx.race;
    const left = () => Math.max(0, end - performance.now());
    app.applyCam?.();
    this.step(0, false, false);
    let waited = false;
    if (app.streamer.stats().layers.length) { waited = true; await within(app.streamer.settle(left()), left()); }
    while (app.tracked.size && left() > 0 && ctx.race === race) {
      waited = true;
      await within(Promise.allSettled([...app.tracked]), Math.min(SETTLE.tickMs, left()));
      if (ctx.race === race) this.step(0, false, false);
    }
    if (ctx.race !== race) return;
    if (waited || this.extra.size || this.count() !== this.warmed) await this.warm(true);
    if (!this.stats.hidden) this.draw();
    this.stats.settleMs = Math.round(performance.now() - t0);
  }
}

export function attachLoader(ctx: WorldContext): PhoneLoader | null {
  const app = ctx.game as unknown;
  if (!attachable(app)) { console.warn('[load] engine internals changed; phone loading is off'); return null; }
  return new PhoneLoader(app, ctx);
}
