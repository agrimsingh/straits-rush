/** Browser-side audio runtime: settings, unlock, loading, driver hosting, recording. */
import { bootSave } from '../../perf/mem/boot/gate';
import { LateMusicClock } from '../../perf/mem/boot/lateMusic';
import type { AmbienceMap } from '../ambience/types';
import type { AudioApi, AudioState, EmitterOpts, EnvInput, MusicOpts, PlayOpts } from '../api';
import type { SoundBank, StingerId } from '../bank';
import { adaptEntity, adaptEvent, adaptKart, q3, v3 } from '../drive/adapt';
import { Driver } from '../drive/driver';
import { chaseListener, type AEvent, type AFrame, type AListener, type AScene, type KFrame } from '../drive/frame';
import { isRoam } from '../drive/music';
import { Recorder, type Timeline } from '../drive/timeline';
import type { Pcm } from '../mix/dsp';
import { ALL_BUSES, mergeBanks, musicFiles, resolveEngine, resolveMusic, stingerRef, type Bus, type Cmd, type FullBank, type Listener, type Placement } from '../mix/commands';
import { audioFlags, type AudioFlags } from './flags';
import { connect, openContext, resume, type Output } from './output';
import { Loader, type Urgency } from './loader';
import { itemCues, sceneNeeds } from './plan';
import { mountToggle, type Toggle } from './toggle';

export interface KartLike {
  speed?: number; pos?: { x: number; y: number; z: number }; vel?: { x: number; y: number; z: number }; heading?: number;
  throttle?: number; brake?: number; steer?: number; kartId?: string; topSpeed?: number; surface?: string;
  mode?: string; grounded?: boolean; drift?: boolean | { active: boolean; level?: number }; driftLevel?: number;
  boost?: boolean | number | { time: number }; id?: number; [k: string]: any;
}

export interface AudioOptions {
  /** Track id for music and ambience. Default 'roam'. */
  track?: string;
  mode?: string;
  seed?: number | string;
  /** false disables automatic music. */
  music?: boolean;
  /** Extra bank merged over the built-in ones. */
  bank?: SoundBank;
  ambience?: AmbienceMap;
  /** URL prefix for samples. */
  assetBase?: string;
  /** Built-in mute toggle. A parent element, or false to omit. */
  toggle?: boolean | HTMLElement;
  /** Mute key code; null disables. Default 'Digit0'. */
  muteKey?: string | null;
  /** Listen for the first input to unlock. Default true. */
  autoUnlock?: boolean;
  /** Ignore `?manual`, `?mute` and automation checks. */
  force?: boolean;
  muted?: boolean;
  /** Persist volumes and mute in localStorage. Default true. */
  persist?: boolean;
  search?: string | URLSearchParams;
  /** Start without a scene (the game system supplies one). */
  deferScene?: boolean;
  hud?: boolean;
}

export type HostVolumes = Partial<Record<Bus, number>> & { muted?: boolean };

type UpdateOpts = { throttle?: number; phase?: string; focus?: number; entities?: unknown[] };

interface Emitter { cue: string; o: EmitterOpts; on: boolean; dirty: boolean }

const STORE = 'straits-rush.audio.v1';
const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'touchend', 'click', 'keydown'];
const MAX_EMITTERS = 6;

const lin = (v?: number) => (v === undefined ? undefined : Math.max(0, Number(v) || 0));
const strip = <T extends object>(o: T): T => { for (const k in o) if (o[k] === undefined) delete o[k]; return o; };

export class Runtime implements AudioApi {
  readonly flags: AudioFlags;
  bank: FullBank;
  private o: AudioOptions;
  private ambience?: AmbienceMap;
  private vols: Record<Bus, number> = { master: 1, music: 1, engine: 1, sfx: 1, ui: 1, ambience: 1 };
  private muted = false;
  private subs = new Set<(s: AudioState) => void>();
  private ctx: AudioContext | null = null;
  out: Output | null = null;
  private opening: Promise<boolean> | null = null;
  private disposed = false;
  private warned = false;
  private cleanup: (() => void)[] = [];
  private queue: Cmd[] = [];
  private flushSoon = false;
  // loading
  loader: Loader | null = null;
  private voices = 40;
  private frugal = false;
  private wanted = new Set<string>();
  private waiting: { file: string; cmd: Cmd; at: number; max: number }[] = [];
  private musicId: string | null = null;
  private owned = new Set<string>();
  private stale = new Set<string>();
  // scene
  private scene: AScene | null = null;
  driver: Driver | null = null;
  private rec: Recorder | null = null;
  private events: AEvent[] = [];
  private listener: Listener | null = null;
  private env: EnvInput = {};
  private emitters = new Map<number, Emitter>();
  private nextEm = 1;
  private ear: Listener[] = [];
  private emT = 0;
  private key: string | null;
  private tog: Toggle | null = null;
  private showToggle: boolean;
  private padTried = false;

  constructor(bank: FullBank, ambience: AmbienceMap | undefined, o: AudioOptions = {}) {
    this.o = o;
    this.bank = o.bank ? mergeBanks(bank, o.bank) : bank;
    this.ambience = o.ambience ?? ambience;
    const f = audioFlags(o.search ?? (globalThis as any).location?.search ?? '');
    if (o.force) f.mode = 'live';
    this.flags = f;
    this.key = o.muteKey === undefined ? 'Digit0' : o.muteKey;
    this.showToggle = f.toggle && o.toggle !== false && (o.hud ?? f.hud);
    if (f.record) this.rec = new Recorder();
    if (!this.live) { if (!o.deferScene && this.rec) this.begin(this.defaultScene()); this.expose(); return; }
    if (o.persist !== false) this.restore();
    if (o.muted !== undefined) this.muted = o.muted;
    if (!o.deferScene) this.begin(this.defaultScene());
    if (typeof window !== 'undefined' && typeof document !== 'undefined') this.bind();
    this.expose();
  }

  private get live() { return this.flags.mode === 'live'; }
  /** True when frames are being consumed. */
  get active() { return !!this.out || !!this.rec; }
  get unlocked() { return !!this.ctx && this.ctx.state === 'running'; }
  private defaultScene(): AScene { return { track: this.o.track ?? 'roam', mode: this.o.mode ?? (this.o.track ? 'free' : 'freeroam'), seed: this.o.seed ?? 1, music: this.o.music }; }

  private warn(msg: string) { if (this.warned) return; this.warned = true; console.warn(`[audio] ${msg} (further audio warnings suppressed)`); }

  private bind() {
    const listen = (t: EventTarget, ev: string, fn: EventListener) => { t.addEventListener(ev, fn, { capture: true, passive: true }); this.cleanup.push(() => t.removeEventListener(ev, fn, { capture: true })); };
    if (this.o.autoUnlock !== false) for (const ev of UNLOCK_EVENTS) listen(window, ev, () => { if (!this.unlocked) void this.unlock(); });
    if (this.o.autoUnlock !== false) listen(window, 'gamepadconnected', () => this.tryGamepad());
    listen(window, 'keydown', ((e: KeyboardEvent) => {
      if (!this.key || e.code !== this.key || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable)) return;
      if (this.hostMute?.(!this.muted)) this.syncHost(); else this.toggle();
    }) as EventListener);
    listen(document, 'visibilitychange', () => {
      if (!this.ctx) return;
      try { if (document.hidden) void this.ctx.suspend?.().catch?.(() => {}); else resume(this.ctx); } catch { /* ignore */ }
    });
    this.syncToggle();
  }

  /** Gamepad presses are not user activation in most browsers; try once. */
  tryGamepad() { if (this.live && !this.padTried && !this.ctx && this.o.autoUnlock !== false) { this.padTried = true; void this.unlock(); } }

  private syncToggle() {
    if (!this.live || typeof document === 'undefined') return;
    const b = this.bank;
    const any = Object.keys(b.cues).length + Object.keys(b.engines).length + Object.keys(b.music).length + Object.keys(b.stingers).length > 0;
    const show = this.showToggle && !this.off && any;
    if (show && !this.tog) {
      const host = typeof this.o.toggle === 'object' ? this.o.toggle : document.body;
      if (host) this.tog = mountToggle(host, () => { void this.unlock(); this.toggle(); });
    } else if (!show && this.tog) { this.tog.remove(); this.tog = null; }
    this.tog?.set(this.muted, this.key);
  }

  // ---------------------------------------------------------------- unlock and loading

  unlock(): Promise<boolean> {
    if (!this.live || this.disposed) return Promise.resolve(false);
    if (this.ctx && this.opening) { resume(this.ctx); return this.opening; }
    const ctx = (this.ctx = openContext());
    if (!ctx) { this.warn('Web Audio unavailable'); return Promise.resolve(false); }
    ctx.onstatechange = () => this.changed();
    this.opening = connect(ctx, this.flags.fallback).then((out) => {
      if (this.disposed) { out.close(); return false; }
      this.attach(out);
      this.changed();
      return true;
    }).catch(() => { this.warn('audio output failed'); this.opening = null; this.ctx = null; return false; });
    return this.opening;
  }

  private recovered = false;
  private attach(out: Output) {
    this.out = out;
    out.onFail = () => this.recover(out);
    out.send({ m: 'init', bank: this.bank, seed: this.o.seed ?? 1, maxVoices: this.voices, partial: true });
    this.loader = new Loader(out.ctx, (f) => this.url(f), (f, pcm) => this.arrived(f, pcm), (f) => out.send({ m: 'drop', file: f }));
    const amb = new Set<string>();
    for (const c of Object.values(this.bank.cues)) if (c?.bus === 'ambience') for (const s of c.samples ?? []) amb.add(s.file);
    this.loader.keep = (f) => amb.has(f);
    for (const b of ALL_BUSES) this.sendVol(b);
    if (this.paused) this.send({ c: 'pause', on: true });
    if (this.manualMusic) this.send({ ...this.manualMusic, fade: 0.5 });
    if (this.listener) this.send({ c: 'listen', l: [this.listener] });
    if (this.scene && !this.driver) this.startDriver();
    else this.warm();
    this.flush();
  }
  /** Rebuild output once on the same context after the renderer dies. */
  private recover(dead: Output) {
    if (this.out !== dead || this.disposed) return;
    this.warn('audio renderer failed');
    try { dead.node.disconnect(); } catch { /* ignore */ }
    this.loader?.close(); this.loader = null; this.out = null; this.driver = null;
    this.queue = []; this.waiting = []; this.musicId = null; this.engLoaded.clear(); this.wanted.clear(); this.forgetEmitters();
    if (this.recovered) return;
    this.recovered = true;
    connect(dead.ctx, this.flags.fallback).then((o) => { if (!this.disposed) this.attach(o); }).catch(() => {});
  }

  private warm() {
    const s = this.scene;
    const kind = !s || s.track === 'menu' ? 'menu' : isRoam(s) || s.mode === 'free' ? 'free' : 'race';
    for (const n of sceneNeeds(this.bank, kind, s?.items ?? kind === 'race', this.frugal)) this.loadCue(n.id, n.u, n.n);
    if (s) {
      if (s.karts?.[0]) this.loadEngine(s.karts[0], false);
      for (const k of s.karts?.slice(1) ?? []) this.loadEngine(k, true);
    }
  }
  private loadCue(id: string, u: Urgency, n = 1) { for (const r of this.bank.cues[id]?.samples.slice(0, n) ?? []) this.loader?.load(r.file, u); }
  /** Fetch the cues of an item family before they are needed. */
  prefetchItem(item: string) {
    if (!this.loader || this.wanted.has(item)) return;
    this.wanted.add(item);
    for (const c of itemCues(this.bank, item)) this.loadCue(c, 1);
  }
  // Ambience is long and spread over the city: fetch ahead of the listener and evict what was left behind.
  private ambUse = new Map<string, number>();
  private ambOn = new Map<string, string>();
  private ambT = 0;
  private touch(cue: string) { this.ambUse.set(cue, performance.now()); }
  private tendAmbience(dt: number) {
    if ((this.ambT -= dt) > 0 || !this.driver || !this.loader) return;
    this.ambT = 1;
    for (const c of this.driver.amb.soon) { this.touch(c); this.loadCue(c, 2); }
    for (const c of this.ambOn.values()) this.touch(c);
    const secs = (c: string) => (this.bank.cues[c]?.samples ?? []).reduce((a, r) => a + (this.loader!.status(r.file) === 'ok' ? r.dur || 0 : 0), 0);
    let total = 0;
    const list = [...this.ambUse].map(([c, t]) => { const s = secs(c); total += s; return { c, t, s }; });
    const race = !!this.scene && !isRoam(this.scene) && this.scene.mode !== 'free';
    // A course revisits the same sounds every lap, so hold more of them.
    const budget = (this.frugal ? 70 : 110) * (race ? 1.6 : 1); // seconds of decoded ambience
    if (total <= budget) return;
    const now = performance.now();
    for (const { c, t, s } of list.sort((a, b) => a.t - b.t)) {
      if (total <= budget || now - t < 15000) break;
      for (const r of this.bank.cues[c]?.samples ?? []) this.loader.free(r.file);
      this.ambUse.delete(c); this.wanted.delete(c); total -= s;
    }
  }
  private cueReady(id: string) { return this.bank.cues[id]?.samples.some((r) => this.loader?.status(r.file) === 'ok') ?? false; }

  private url(file: string) { return /^(blob:|data:|https?:|\/)/.test(file) ? file : (this.o.assetBase ?? '/__cursor/assets/audio/') + file; }

  private arrived(file: string, pcm: Pcm | null) {
    if (file === this.mainFile) this.loader?.release();
    if (!pcm) { this.warn(`could not load ${file}`); return; }
    this.out?.send({ m: 'pcm', file, sr: pcm.sr, length: pcm.length, ch: pcm.ch }, pcm.ch.map((c) => c.buffer as ArrayBuffer));
    const now = performance.now();
    this.waiting = this.waiting.filter((w) => { if (w.file !== file) return now - w.at < w.max; if (now - w.at < w.max) this.queue1(w.cmd); return false; });
  }
  /** Resolves when loading is idle (tests). */
  async settled() { while (this.loader && !this.loader.idle && !this.disposed) await new Promise((r) => setTimeout(r, 50)); }

  /** Scale voice count and prefetching to the quality tier. */
  setQuality(tier: string) {
    this.voices = tier === 'low' ? 24 : tier === 'high' || tier === 'ultra' ? 48 : 36;
    this.frugal = tier === 'low';
    if (this.driver) this.driver.maxRivals = this.frugal ? 3 : 4;
    if (this.out) this.queue1({ c: 'voices', n: this.voices });
  }

  private mainFile = '';
  /** Keep only one track's music resident. Secondary files follow the main loop. */
  private useMusic(id: string | null) {
    if (!id || id === this.musicId || !this.loader) return;
    const prev = musicFiles(this.musicId ? this.bank.music[this.musicId] : undefined);
    const d = this.bank.music[id];
    this.musicId = id;
    this.owned = new Set(musicFiles(d));
    const shared = new Set(Object.values(this.bank.stingers).map((s) => s?.file));
    const drop = prev.filter((f) => !this.owned.has(f) && !shared.has(f));
    if (drop.length) setTimeout(() => { for (const f of drop) if (!this.owned.has(f)) this.loader?.free(f); }, 2500);
    this.mainFile = d.main.file;
    const ms = this.loader.status(d.main.file);
    this.loader.holdBackground = ms !== 'ok' && ms !== 'failed';
    this.loader.load(d.main.file, 0);
    this.loader.load(d.stingers?.intro?.file, 0);
    const race = this.scene && this.scene.track !== 'menu' && !isRoam(this.scene);
    for (const f of this.owned) {
      // The final lap is fetched later by warmLate.
      if (f !== d.final?.file || (race && this.late > 0)) this.loader.load(f, 2);
    }
    this.changed();
  }

  // ---------------------------------------------------------------- commands

  private send(c: Cmd) {
    const L = this.loader;
    if (!this.out || !L) return;
    if (c.c === 'loop') { if (!this.cueReady(c.cue)) this.loadCue(c.cue, 0); if (this.bank.cues[c.cue]?.bus === 'ambience') { this.touch(c.cue); this.ambOn.set(c.id, c.cue); } }
    else if (c.c === 'stop') this.ambOn.delete(c.id);
    else if (c.c === 'engine') this.loadEngine(c.eng, !!c.lod);
    else if (c.c === 'music' && c.id) {
      const id = resolveMusic(this.bank, c.id);
      this.useMusic(id);
      if (id && c.seg === 'final') L.load(this.bank.music[id].final?.file, 0);
    } else if (c.c === 'overlay' && c.on && this.musicId) L.load(this.bank.music[this.musicId].overlay?.file, 0);
    else if (c.c === 'stinger') {
      if (c.id === 'finalLap' && this.musicId) L.load(this.bank.music[this.musicId].final?.file, 0);
      const f = stingerRef(this.bank, this.musicId, c.id)?.file;
      if (f && L.status(f) !== 'ok') return this.later(f, c, 600);
    } else if (c.c === 'play') {
      const sm = this.bank.cues[c.cue]?.samples;
      if (!sm?.length) return;
      const amb = this.bank.cues[c.cue].bus === 'ambience';
      if (!this.cueReady(c.cue)) { this.touch(c.cue); return this.later(sm[0].file, c, amb ? 1200 : 300); }
      if (amb) this.touch(c.cue);
      // Further variations follow once a cue has proved useful.
      if (sm.length > 1 && !this.frugal && !this.wanted.has(c.cue)) { this.wanted.add(c.cue); this.loadCue(c.cue, 2, amb ? 2 : 4); }
    } else if (c.c === 'reset') { this.forgetEmitters(); this.ambOn.clear(); }
    this.queue1(c);
  }
  private later(f: string, c: Cmd, max: number) {
    this.loader!.load(f, 0);
    if (this.loader!.status(f) !== 'failed' && this.waiting.length < 16) this.waiting.push({ file: f, cmd: c, at: performance.now(), max });
  }
  private queue1(c: Cmd) {
    this.queue.push(c);
    if (!this.flushSoon) { this.flushSoon = true; queueMicrotask(() => this.flush()); }
  }
  private engLoaded = new Set<string>();
  /** Rivals get every other on-load layer; the player gets them all. */
  private loadEngine(id: string, lod: boolean) {
    const k = resolveEngine(this.bank, id);
    if (!k || !this.loader) return;
    const key = lod ? k + '#lod' : k;
    if (this.engLoaded.has(key) || this.engLoaded.has(k)) return;
    this.engLoaded.add(key);
    const layers = this.bank.engines[k].layers;
    if (lod) {
      const on = layers.filter((l) => l.load !== 'off').sort((a, b) => a.rpm - b.rpm), src = on.length ? on : layers;
      src.forEach((l, i) => { if (i % 2 === (src.length - 1) % 2) this.loader!.load(l.sample?.file, 1); });
    } else for (const l of [...layers].sort((a, b) => a.rpm - b.rpm)) this.loader.load(l.sample?.file, l.load === 'off' || l.rpm > 0.6 ? 1 : 0);
  }
  private forgetEmitters() { for (const e of this.emitters.values()) e.on = false; }
  private flush() {
    this.flushSoon = false;
    if (this.out && this.queue.length) { this.out.send({ m: 'cmds', cmds: this.queue }); this.queue = []; }
  }
  /** Command from API callers: recorded as well as played. */
  private api(c: Cmd) {
    c = strip(c);
    if (c.c !== 'pause') this.rec?.cmd(c);
    this.send(c);
  }

  /** Merge an extra bank at runtime (tooling). */
  addBank(b: SoundBank) {
    this.bank = mergeBanks(this.bank, b);
    this.out?.send({ m: 'bank', bank: this.bank });
    this.engLoaded.clear();
    this.wanted.clear();
    this.syncToggle();
    if (this.scene && this.out) this.startDriver();
  }

  // ---------------------------------------------------------------- scenes

  begin(scene: AScene, keepEvents = false) {
    if (this.flags.mode === 'off') return;
    this.end();
    this.scene = { ...scene, music: scene.music ?? this.o.music };
    this.manualMusic = null;
    if (!keepEvents) this.events = [];
    this.rec?.begin(this.scene);
    if (this.out) this.startDriver();
  }
  private startDriver() {
    this.driver = new Driver({ bank: this.bank, ambience: this.ambience, scene: this.scene! });
    if (this.manualMusic) this.driver.music.override();
    else this.useMusic(this.driver.music.enabled ? this.driver.music.id : null);
    if (this.frugal) this.driver.maxRivals = 3;
    const d = this.driver, sc = this.scene!;
    this.late = 0; this.tracked = false; this.lateClock = null;
    if (isRoam(sc)) for (const c of Object.keys(this.bank.cues)) if (c.startsWith('step.')) this.loadCue(c, 2);
    if (sc.track !== 'menu' && !isRoam(sc) && sc.mode !== 'free') {
      // Long races fetch their closing music near the end; short or unknown ones after a delay.
      const laps = sc.laps ?? 0;
      // Progress events normally trigger this; timers are the backstop.
      if (bootSave()) this.lateClock = new LateMusicClock(laps);
      else {
      setTimeout(() => { if (this.driver === d && !this.tracked) this.warmLate(1); }, laps > 2 ? 90000 : laps === 2 ? 40000 : 15000);
      setTimeout(() => { if (this.driver === d && !this.tracked) this.warmLate(2); }, laps >= 2 ? 150000 : 30000);
      }
    }
    this.warm();
  }
  private late = 0;
  private tracked = false;
  private lateClock: LateMusicClock | null = null;
  private warmLate(stage: number) {
    if (stage <= this.late || !this.loader) return;
    this.late = stage;
    const m = this.musicId ? this.bank.music[this.musicId] : undefined;
    this.loader.load(m?.final?.file, 2);
    this.loader.load(stingerRef(this.bank, this.musicId, 'finalLap')?.file, 2);
    if (stage < 2) return;
    for (const s of ['finishWin', 'finishMid', 'finishLow'] as const) this.loader.load(stingerRef(this.bank, this.musicId, s)?.file, 2);
    if (this.scene?.mode === 'timetrial' || this.scene?.mode === 'clock_run') this.loader.load(stingerRef(this.bank, this.musicId, 'record')?.file, 2);
  }
  end() {
    if (!this.scene) return;
    if (this.driver) for (const c of this.driver.end()) this.send(c);
    this.driver = null; this.scene = null;
  }

  /** Queue a game event for the next frame. */
  event(e: unknown) {
    if (!this.active) return;
    let a: AEvent | null = null;
    try { a = adaptEvent(e); } catch { return; }
    if (a && this.events.length < 512) this.events.push(a);
  }

  frame(f: AFrame) {
    if (!this.active || !this.scene) return;
    if (this.events.length) f.ev = f.ev.concat(this.events.splice(0));
    if (this.env.hour !== undefined) f.hour = this.env.hour;
    if (this.env.rain !== undefined) f.rain = this.env.rain;
    if (this.env.indoor !== undefined) f.indoor = this.env.indoor;
    if (this.env.zone) f.zone = this.env.zone;
    this.rec?.frame(f);
    if (this.driver) {
      if (this.late < 2 && f.ev.length) for (const e of f.ev) {
        if (e.e === 'warm') { this.tracked = true; this.warmLate(e.v ?? 0); }
        else if (e.e === 'final') this.warmLate(2);
        else if (e.e === 'lap' && (e.v ?? 0) >= (this.scene.laps ?? 0) - 1) this.warmLate(1);
      }
      if (this.lateClock && !this.tracked) { const due = this.lateClock.step(f.dt); if (due) this.warmLate(due); }
      for (const c of this.driver.step(f)) this.send(c);
      this.tendAmbience(f.dt);
    }
    if (f.L.length) this.ear = f.L;
    this.framedAt = performance.now();
    this.syncEmitters(f.dt);
  }

  /** Convenience for standalone scenes: drive one or more kart-like objects. The first is the local player. */
  update(karts: KartLike | KartLike[] | null, dt: number, o: UpdateOpts = {}) {
    if (!this.active) return;
    try { this.drive(karts, Number.isFinite(dt) ? dt : 0, o ?? {}); } catch { this.warn('bad kart state'); }
  }
  private drive(karts: KartLike | KartLike[] | null, dt: number, o: UpdateOpts) {
    const list = !karts ? [] : Array.isArray(karts) ? karts : [karts];
    const focus = o.focus ?? 0;
    const K: KFrame[] = list.map((k, i) => adaptKart(k, { index: i, input: i === focus && o.throttle !== undefined ? { throttle: o.throttle, brake: k.brake ?? 0, steer: k.steer ?? 0 } : undefined }));
    const me = K[focus];
    const L: AListener[] = this.listener ? [{ ...this.listener, k: me && Math.hypot(me.p[0] - this.listener.pos[0], me.p[2] - this.listener.pos[2]) < 25 ? me.id : -1 }]
      : me ? [chaseListener(me)] : [{ k: -1, pos: [0, 0, 0], fwd: [0, 0, -1], vel: [0, 0, 0] }];
    const ph = o.phase ?? (me?.grid ? 'countdown' : this.scene && (isRoam(this.scene) || this.scene.mode === 'free') ? 'free' : this.scene?.track === 'menu' ? 'menu' : 'racing');
    this.frame({ dt, ph, L, K, E: (o.entities ?? []).map(adaptEntity).filter((e) => !!e) as any[], ev: [] });
  }

  setListener(pos: PlayOpts['pos'], forward?: PlayOpts['pos'], vel?: PlayOpts['pos']) {
    this.listener = { pos: q3(v3(pos)), fwd: forward ? v3(forward) : [0, 0, -1], vel: q3(v3(vel)) };
    if (!this.scene || performance.now() - this.framedAt > 500) { this.ear = [this.listener]; this.api({ c: 'listen', l: [this.listener] }); this.syncEmitters(1); }
  }
  private framedAt = -1e9;

  // ---------------------------------------------------------------- API

  private vol(b: Bus) { return b === 'master' && (this.muted || this.off) ? 0 : this.vols[b]; }
  /** Slider positions that mean unity gain once the game UI owns settings. */
  private unity: Partial<Record<Bus, number>> | null = null;
  private host: (() => HostVolumes) | null = null;
  private sendVol(b: Bus) {
    const v = this.vol(b), ref = this.unity?.[b];
    this.send(ref ? { c: 'vol', bus: b, v, gain: Math.min(2.5, (v / ref) ** 2) } : { c: 'vol', bus: b, v });
  }
  private hostMute: ((m: boolean) => boolean) | null = null;
  private hostWas = false;
  /** Hand settings and the toggle to the game UI. The mute key keeps working. */
  followHost(read: () => HostVolumes, unity: Partial<Record<Bus, number>>, mute?: (m: boolean) => boolean) {
    if (this.host) return;
    this.host = read; this.unity = unity; this.hostMute = mute ?? null;
    this.showToggle = false;
    this.syncHost(true);
    this.syncToggle();
  }
  get hosted() { return !!this.host; }
  syncHost(force = false) {
    if (!this.host) return;
    const s = this.host();
    let dirty = force;
    if (force || !!s.muted !== this.hostWas) { this.hostWas = !!s.muted; }
    else s.muted = this.muted;
    if (!!s.muted !== this.muted) { this.muted = !!s.muted; dirty = true; this.sendVol('master'); }
    for (const b of ALL_BUSES) {
      const v = s[b], c = typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : this.vols[b];
      if (c !== this.vols[b] || force) { this.vols[b] = c; dirty = true; this.sendVol(b); }
    }
    if (dirty) this.changed();
  }
  /** Called on external volume changes so a late UI service is noticed. */
  onForeign: (() => void) | null = null;
  private off = false;
  /** Host-imposed silence that is neither persisted nor shown as mute. */
  disable(v: boolean) {
    this.off = v;
    this.sendVol('master');
    this.syncToggle();
  }
  setVolume(bus: Bus, v: number) {
    if (!ALL_BUSES.includes(bus) || !Number.isFinite(v)) return;
    this.onForeign?.();
    if (this.host) {
      // The UI pushes its own values here; read them at the source so `muted` stays distinct.
      const s = this.host(), h = s[bus];
      if (typeof h === 'number' && (Math.abs(h - v) < 1e-6 || (s.muted && v === 0))) { this.syncHost(); return; }
    }
    this.vols[bus] = Math.min(1, Math.max(0, v));
    this.sendVol(bus);
    this.save();
  }
  getVolume(bus: Bus) { return this.vols[bus] ?? 0; }
  setMuted(m: boolean) {
    m = !!m;
    if (m === this.muted) return;
    this.muted = m;
    this.sendVol('master');
    this.syncToggle();
    this.save();
  }
  toggle() { this.setMuted(!this.muted); return this.muted; }
  isMuted() { return this.muted; }
  onChange(fn: (s: AudioState) => void) { this.subs.add(fn); return () => { this.subs.delete(fn); }; }
  state(): AudioState { return { unlocked: this.unlocked, muted: this.muted, mode: this.live ? 'live' : 'inert', volumes: { ...this.vols }, music: this.musicId }; }
  private changed() { if (!this.subs.size) return; const s = this.state(); for (const fn of [...this.subs]) try { fn(s); } catch { /* isolate */ } }
  private restore() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) ?? 'null');
      if (!s) return;
      for (const b of ALL_BUSES) if (typeof s.volumes?.[b] === 'number') this.vols[b] = Math.min(1, Math.max(0, s.volumes[b]));
      this.muted = !!s.muted;
    } catch { /* storage unavailable */ }
  }
  private save() {
    if (this.live && this.o.persist !== false && !this.host) try { localStorage.setItem(STORE, JSON.stringify({ volumes: this.vols, muted: this.muted })); } catch { /* ignore */ }
    this.changed();
  }
  setToggleVisible(v: boolean) { this.showToggle = !!v; this.syncToggle(); }
  setMuteKey(code: string | null) { this.key = code; this.syncToggle(); }
  private paused = false;
  setPaused(p: boolean) { if (!!p === this.paused) return; this.paused = !!p; this.send({ c: 'pause', on: this.paused }); }
  setEnv(e: EnvInput) { Object.assign(this.env, e); }

  has(cue: string) { return typeof cue === 'string' && !!this.bank.cues[cue]?.samples?.length; }
  private known(cue: string) {
    if (this.has(cue)) return true;
    if (this.rec) return true; // may exist by the time the timeline is rendered
    if (this.live && Object.keys(this.bank.cues).length) this.warn(`unknown cue '${cue}'`);
    return false;
  }
  play(cue: string, o: PlayOpts = {}) {
    if (!this.known(cue)) return false;
    this.api({ c: 'play', cue, pos: o.pos && q3(v3(o.pos)), vel: o.vel && q3(v3(o.vel)), level: lin(o.volume), pitch: o.pitch, pan: o.pan, delay: o.delay, range: o.range, pri: o.priority });
    return true;
  }
  ui(name: string) { return typeof name === 'string' && !!name && this.play(name.startsWith('ui.') ? name : `ui.${name}`); }
  stinger(id: StingerId) { this.api({ c: 'stinger', id }); }
  private manualMusic: Extract<Cmd, { c: 'music' }> | null = null;
  setMusic(id: string | null, o: MusicOpts = {}) {
    this.manualMusic = strip({ c: 'music' as const, id, seg: o.seg, fade: o.fade ?? 1, offset: o.offset, level: lin(o.volume) });
    this.driver?.music.override();
    this.api({ ...this.manualMusic });
  }

  attachEmitter(cue: string, o: EmitterOpts) {
    const h = this.nextEm++;
    if (this.flags.mode === 'off' || !o?.pos) return h;
    this.emitters.set(h, { cue, o: { ...o }, on: false, dirty: true });
    return h;
  }
  updateEmitter(h: number, o: Partial<EmitterOpts>) { const e = this.emitters.get(h); if (e) { Object.assign(e.o, o); e.dirty = true; } }
  removeEmitter(h: number, fade = 0.3) { const e = this.emitters.get(h); if (e?.on) this.api({ c: 'stop', id: `u${h}`, fade }); this.emitters.delete(h); }

  /** Only the nearest few attached emitters get a voice. */
  private syncEmitters(dt: number) {
    if (!this.emitters.size || !this.ear.length) return;
    this.emT -= dt;
    if (this.emT > 0) return;
    this.emT = 1 / 20;
    const cand: [number, number][] = [];
    for (const [h, e] of this.emitters) {
      if (!this.known(e.cue)) { this.emitters.delete(h); continue; }
      const p = v3(e.o.pos), reach = (e.o.range ?? this.bank.cues[e.cue]?.range ?? 80) + (e.o.radius ?? 0);
      let d = Infinity;
      for (const l of this.ear) d = Math.min(d, Math.hypot(p[0] - l.pos[0], p[1] - l.pos[1], p[2] - l.pos[2]));
      if (d < reach) cand.push([d - (e.on ? 5 : 0), h]);
    }
    const keep = new Set(cand.sort((a, b) => a[0] - b[0]).slice(0, MAX_EMITTERS).map((c) => c[1]));
    for (const [h, e] of this.emitters) {
      if (keep.has(h)) {
        if (e.on && !e.dirty) continue;
        const o = e.o;
        const pl: Placement = { pos: q3(v3(o.pos)), vel: q3(v3(o.vel)), level: lin(o.volume) ?? 1, range: o.range ?? 80, radius: o.radius, dop: 1 };
        this.api({ c: 'loop', id: `u${h}`, cue: e.cue, rate: o.rate ?? 1, fade: 0.4, ...pl });
        e.on = true; e.dirty = false;
      } else if (e.on) { this.api({ c: 'stop', id: `u${h}`, fade: 0.4 }); e.on = false; }
    }
  }

  // ---------------------------------------------------------------- debug surface

  timeline(): Timeline | null { return this.rec?.timeline() ?? null; }
  saveTimeline(name = 'audio-timeline.json') {
    const tl = this.timeline();
    if (!tl || typeof document === 'undefined') return false;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(tl)], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    return true;
  }
  clearTimeline() { this.rec?.clear(); }
  readonly record = () => { this.rec ??= new Recorder(); if (this.scene) this.rec.begin(this.scene); else if (!this.o.deferScene) this.begin(this.defaultScene()); };

  private expose() {
    const w = (globalThis as any).window;
    if (!w || (this.flags.mode === 'off' && w.__audio?.mode !== undefined && w.__audio.mode !== 'off')) return;
    const dur = () => this.rec?.duration ?? 0;
    w.__audio = {
      mode: this.flags.mode, api: this,
      timeline: () => this.timeline(), save: (n?: string) => this.saveTimeline(n), clear: () => this.clearTimeline(), record: () => this.record(),
      get duration() { return dur(); },
      addBank: (b: SoundBank) => this.addBank(b), settled: () => this.settled(), output: () => this.out,
      stats: () => ({ kind: this.out?.kind ?? null, state: this.ctx?.state ?? null, ...(this.out?.stats ?? {}), loaded: this.loader?.loaded ?? 0, downloadMB: +((this.loader?.stats.bytes ?? 0) / 1e6).toFixed(2), pcmMB: +((this.loader?.stats.pcmBytes ?? 0) / 1e6).toFixed(1), maxSliceMs: +(this.loader?.stats.maxSliceMs ?? 0).toFixed(2), hosted: this.hosted, screen: this.driver?.scene.track ?? null, music: this.musicId, sampleRate: this.ctx?.sampleRate }),
    };
  }

  dispose() {
    this.disposed = true;
    this.cleanup.forEach((f) => f()); this.cleanup = [];
    this.tog?.remove(); this.tog = null;
    this.subs.clear(); this.emitters.clear(); this.loader?.close();
    const w = (globalThis as any).window;
    if (w?.__audio?.api === this) delete w.__audio;
    try { if (this.out) this.out.close(); else if (this.ctx) void this.ctx.close().catch(() => {}); } catch { /* ignore */ }
    this.out = null; this.ctx = null; this.driver = null;
  }
}
