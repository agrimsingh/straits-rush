/** The 'audio' service on phones: unlock, visibility, volumes and the driver for the current scene. */
import type { AudioApi, AudioState, EmitterOpts, MusicOpts, PlayOpts } from '../../audio/api';
import type { StingerId } from '../../audio/bank';
import { adaptEvent, v3 } from '../../audio/drive/adapt';
import { Driver } from '../../audio/drive/driver';
import type { AEvent, AFrame, AScene } from '../../audio/drive/frame';
import { isRoam } from '../../audio/drive/music';
import { audioFlags } from '../../audio/live/flags';
import type { HostVolumes } from '../../audio/live/runtime';
import { ALL_BUSES, resolveEngine, stingerRef, type Bus, type Cmd } from '../../audio/mix/commands';
import { BANK, clamp, type Pieces } from './bank';
import type { Fetch } from './loader';
import { PhoneMixer } from './mixer';

/** Touch grants audio on touchend, pointerup and click; a mouse or keyboard on pointerdown or keydown. */
export const UNLOCK_EVENTS = ['touchend', 'pointerup', 'click', 'keydown', 'pointerdown'];
const STORE = 'straits-rush.audio.v1';
const FINISH: StingerId[] = ['finishWin', 'finishMid', 'finishLow'];

export interface RuntimeOpts {
  search?: string | URLSearchParams;
  force?: boolean;
  /** Test seams. */
  open?: () => AudioContext | null;
  fetch?: Fetch;
  win?: EventTarget;
  doc?: EventTarget & { hidden: boolean };
}

function openContext(): AudioContext | null {
  const g = globalThis as any, C = g.AudioContext ?? g.webkitAudioContext;
  if (!C) return null;
  try { return new C({ latencyHint: 'interactive' }); } catch { try { return new C(); } catch { return null; } }
}
const quiet = (p: Promise<unknown> | undefined) => { p?.catch?.(() => {}); };

export class PhoneAudio implements AudioApi {
  readonly live: boolean;
  ctx: AudioContext | null = null;
  mixer: PhoneMixer | null = null;
  driver: Driver | null = null;
  private scene: AScene | null = null;
  private vols: Record<Bus, number> = { master: 1, music: 1, engine: 1, sfx: 1, ui: 1, ambience: 1 };
  private unity: Partial<Record<Bus, number>> | null = null;
  private host: (() => HostVolumes) | null = null;
  private hostMute: ((m: boolean) => boolean) | null = null;
  private hostWas = false;
  private muted = false;
  private paused = false;
  private hidden = false;
  private dead = false;
  private key: string | null = 'Digit0';
  private subs = new Set<(s: AudioState) => void>();
  private offs: (() => void)[] = [];
  private events: AEvent[] = [];
  private manual: Extract<Cmd, { c: 'music' }> | null = null;
  private late = 0;
  private em = 1;
  private doc: (EventTarget & { hidden: boolean }) | undefined;
  onForeign: (() => void) | null = null;

  constructor(private o: RuntimeOpts = {}) {
    this.live = !!o.force || audioFlags(o.search ?? '').mode === 'live';
    if (!this.live) return;
    this.restore();
    const win = o.win ?? (typeof window !== 'undefined' ? window : undefined);
    this.doc = o.doc ?? (typeof document !== 'undefined' ? document : undefined);
    const on = (t: EventTarget | undefined, ev: string, fn: (e: any) => void) => {
      if (!t) return;
      t.addEventListener(ev, fn, { capture: true, passive: true });
      this.offs.push(() => t.removeEventListener(ev, fn, { capture: true }));
    };
    // Listeners stay for the whole session: iOS may interrupt output after a call or a trip to the background.
    for (const ev of UNLOCK_EVENTS) on(win, ev, (e) => {
      if (this.hidden && this.doc && !this.doc.hidden) this.setHidden(false);
      if (this.unlocked || (ev === 'pointerdown' && e.pointerType === 'touch')) return;
      void this.unlock();
    });
    on(win, 'keydown', (e: KeyboardEvent) => {
      if (!this.key || e.code !== this.key || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement | null)?.tagName ?? '')) return;
      if (this.hostMute?.(!this.muted)) this.syncHost(); else this.toggle();
    });
    on(this.doc, 'visibilitychange', () => this.setHidden(!!this.doc!.hidden));
    on(win, 'pagehide', () => this.setHidden(true));
    on(win, 'pageshow', () => this.setHidden(!!this.doc?.hidden));
    this.hidden = !!this.doc?.hidden;
  }

  get unlocked() { return this.ctx?.state === 'running'; }
  get active() { return !!this.mixer && !this.hidden && this.unlocked; }

  /** Must run inside a user gesture the first time. */
  unlock(): Promise<boolean> {
    if (!this.live || this.dead || this.hidden) return Promise.resolve(false);
    if (this.ctx?.state === 'closed') { this.mixer?.close(); this.mixer = null; this.ctx = null; this.driver = null; }
    if (!this.ctx) {
      const ctx = (this.o.open ?? openContext)();
      if (!ctx) return Promise.resolve(false);
      this.ctx = ctx;
      try {
        this.mixer = new PhoneMixer(ctx, this.o.fetch);
      } catch { quiet(ctx.close()); this.ctx = null; return Promise.resolve(false); }
      this.mixer.onMusic = () => this.changed();
      ctx.onstatechange = () => {
        if (this.ctx !== ctx) return;
        if (this.hidden && ctx.state === 'running') quiet(ctx.suspend());
        this.changed();
      };
      for (const b of ALL_BUSES) this.sendVol(b);
      if (this.paused) this.mixer.apply({ c: 'pause', on: true });
      void this.mixer.sounds.load('ui.mp3');
      if (this.manual) this.mixer.apply({ ...this.manual, fade: 0.5 });
      if (this.scene) this.startDriver();
    }
    const ctx = this.ctx;
    if (ctx.state === 'running') return Promise.resolve(true);
    try {
      // Older iOS only opens output once a buffer has started inside the gesture.
      const s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, 22050);
      s.connect(ctx.destination);
      s.onended = () => s.disconnect();
      s.start(0);
    } catch { /* ignore */ }
    // resume() can stay pending when the gesture did not count, so never wait on it for long.
    return new Promise((res) => {
      const done = () => res(this.unlocked);
      try { const p = ctx.resume(); if (p?.then) p.then(done, done); else done(); } catch { done(); }
      setTimeout(done, 1000);
    });
  }

  setHidden(h: boolean) {
    if (h === this.hidden) return;
    this.hidden = h;
    if (!this.ctx || this.ctx.state === 'closed') return;
    try { quiet(h ? this.ctx.suspend() : this.ctx.resume()); } catch { /* the next touch retries */ }
  }

  // ---------------------------------------------------------------- scenes

  begin(scene: AScene) {
    if (!this.live) return;
    this.end();
    this.scene = scene; this.manual = null; this.events = [];
    if (this.mixer) this.startDriver();
  }
  end() {
    if (this.driver && this.mixer) for (const c of this.driver.end()) this.mixer.apply(c);
    this.driver = null; this.scene = null;
  }
  private startDriver() {
    const m = this.mixer!, sc = this.scene!;
    const d = (this.driver = new Driver({ bank: BANK, scene: sc }));
    d.maxRivals = 1;
    this.late = 0;
    const id = d.music.id, def = id ? BANK.music[id] : undefined;
    const race = sc.track !== 'menu';
    const eng = race ? resolveEngine(BANK, sc.karts?.[0]) : null;
    const engFile = eng ? BANK.engines[eng].layers[0].sample.file : '';
    const own = new Set<string>(Object.values(def?.stingers ?? {}).map((s) => s!.file));
    // Effects stay for the session; other engines and other tracks' stingers go.
    m.sounds.retain((f) => f === 'ui.mp3' || f === 'drive.mp3' || f === 'items.mp3' || f === engFile || own.has(f) || (!!race && f.startsWith('s-finish')));
    if (this.manual) d.music.override();
    else if (def) m.music.prefetch(def.main as Pieces);
    if (!race) return;
    void m.sounds.load('drive.mp3');
    if (engFile) void m.sounds.load(engFile);
    const intro = stingerRef(BANK, id, 'intro');
    if (intro && !isRoam(sc)) void m.sounds.load(intro.file);
    if (sc.items !== false && !isRoam(sc)) void m.sounds.load('items.mp3');
  }
  private warmLate(stage: number) {
    if (stage <= this.late || !this.mixer || !this.driver) return;
    this.late = stage;
    const id = this.driver.music.id, load = (s: StingerId) => { const r = stingerRef(BANK, id, s); if (r) void this.mixer!.sounds.load(r.file); };
    load('finalLap');
    if (stage >= 2) { FINISH.forEach(load); if (/time|clock/.test(this.scene?.mode ?? '')) load('record'); }
  }

  event(e: unknown) {
    if (!this.active) return;
    try { const a = adaptEvent(e); if (a && this.events.length < 64) this.events.push(a); } catch { /* ignore */ }
  }

  frame(f: AFrame) {
    const d = this.driver, m = this.mixer;
    if (!d || !m) return;
    if (this.events.length) f.ev = f.ev.concat(this.events.splice(0));
    if (this.late < 2) for (const e of f.ev) {
      if (e.e === 'warm') this.warmLate(e.v ?? 0);
      else if (e.e === 'final') this.warmLate(2);
    }
    // Rivals borrow the player's engine, so one engine set is enough.
    const eng = d.scene.karts?.[0];
    for (const c of d.step(f)) m.apply(c.c === 'engine' && eng ? { ...c, eng } : c);
    if (++this.n % 4 === 0) m.follow();
  }
  private n = 0;

  // ---------------------------------------------------------------- volumes

  private sendVol(b: Bus) {
    const v = b === 'master' && this.muted ? 0 : this.vols[b], ref = this.unity?.[b];
    this.mixer?.apply(ref ? { c: 'vol', bus: b, v, gain: Math.min(2.5, (v / ref) ** 2) } : { c: 'vol', bus: b, v });
  }
  get hosted() { return !!this.host; }
  followHost(read: () => HostVolumes, unity: Partial<Record<Bus, number>>, mute?: (m: boolean) => boolean) {
    if (this.host) return;
    this.host = read; this.unity = unity; this.hostMute = mute ?? null;
    this.syncHost(true);
  }
  syncHost(force = false) {
    if (!this.host) return;
    const s = this.host();
    let dirty = force;
    if (force || !!s.muted !== this.hostWas) this.hostWas = !!s.muted; else s.muted = this.muted;
    if (!!s.muted !== this.muted) { this.muted = !!s.muted; dirty = true; this.sendVol('master'); }
    for (const b of ALL_BUSES) {
      const v = s[b], c = typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 1) : this.vols[b];
      if (c !== this.vols[b] || force) { this.vols[b] = c; dirty = true; this.sendVol(b); }
    }
    if (dirty) this.changed();
  }
  setVolume(bus: Bus, v: number) {
    if (!ALL_BUSES.includes(bus) || !Number.isFinite(v)) return;
    this.onForeign?.();
    if (this.host) {
      const s = this.host(), h = s[bus];
      if (typeof h === 'number' && (Math.abs(h - v) < 1e-6 || (s.muted && v === 0))) { this.syncHost(); return; }
    }
    this.vols[bus] = clamp(v, 0, 1);
    this.sendVol(bus); this.save();
  }
  getVolume(bus: Bus) { return this.vols[bus] ?? 0; }
  setMuted(m: boolean) { m = !!m; if (m === this.muted) return; this.muted = m; this.sendVol('master'); this.save(); }
  toggle() { this.setMuted(!this.muted); return this.muted; }
  isMuted() { return this.muted; }
  private restore() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) ?? 'null');
      if (!s) return;
      for (const b of ALL_BUSES) if (typeof s.volumes?.[b] === 'number') this.vols[b] = clamp(s.volumes[b], 0, 1);
      this.muted = !!s.muted;
    } catch { /* storage unavailable */ }
  }
  private save() {
    if (this.live && !this.host) try { localStorage.setItem(STORE, JSON.stringify({ volumes: this.vols, muted: this.muted })); } catch { /* ignore */ }
    this.changed();
  }

  // ---------------------------------------------------------------- the rest of the API

  onChange(fn: (s: AudioState) => void) { this.subs.add(fn); return () => { this.subs.delete(fn); }; }
  state(): AudioState { return { unlocked: this.unlocked, muted: this.muted, mode: this.live ? 'live' : 'inert', volumes: { ...this.vols }, music: this.mixer?.musicId ?? null }; }
  private changed() { if (!this.subs.size) return; const s = this.state(); for (const fn of [...this.subs]) try { fn(s); } catch { /* isolate */ } }

  has(cue: string) { return typeof cue === 'string' && !!BANK.cues[cue]; }
  play(cue: string, o: PlayOpts = {}) {
    if (!this.has(cue)) return false;
    this.mixer?.apply({ c: 'play', cue, pos: o.pos ? v3(o.pos) : undefined, level: o.volume, pitch: o.pitch, pan: o.pan, delay: o.delay, range: o.range, pri: o.priority });
    return true;
  }
  ui(name: string) { return typeof name === 'string' && !!name && this.play(name.startsWith('ui.') ? name : `ui.${name}`); }
  stinger(id: StingerId) { this.mixer?.apply({ c: 'stinger', id }); }
  setMusic(id: string | null, o: MusicOpts = {}) {
    this.manual = { c: 'music', id, seg: o.seg, fade: o.fade ?? 1, offset: o.offset, level: o.volume };
    this.driver?.music.override();
    this.mixer?.apply({ ...this.manual });
  }
  attachEmitter(cue: string, o: EmitterOpts) {
    const h = this.em++;
    if (this.has(cue) && o?.pos) this.mixer?.apply({ c: 'loop', id: `u${h}`, cue, pos: v3(o.pos), level: o.volume, rate: o.rate, range: o.range ?? 60, fade: 0.4 });
    return h;
  }
  updateEmitter() {}
  removeEmitter(h: number, fade = 0.3) { this.mixer?.apply({ c: 'stop', id: `u${h}`, fade }); }
  setToggleVisible() {}
  setMuteKey(code: string | null) { this.key = code; }
  setPaused(p: boolean) { if (!!p === this.paused) return; this.paused = !!p; this.mixer?.apply({ c: 'pause', on: this.paused }); }
  setEnv() {}

  stats() {
    const m = this.mixer, mb = (n: number) => +(n / 1048576).toFixed(2);
    return {
      kind: m ? 'webaudio' : null, state: this.ctx?.state ?? null, hidden: this.hidden, voices: m?.voices ?? 0, played: m?.played ?? 0,
      loaded: m?.sounds.count ?? 0, failed: m?.sounds.failed ?? 0, downloadMB: mb((m?.sounds.bytes ?? 0) + (m?.music.bytes ?? 0)),
      pcmMB: mb((m?.sounds.pcm ?? 0) + (m?.music.pcm ?? 0)), heldMB: mb(m?.music.held ?? 0),
      hosted: this.hosted, screen: this.scene?.track ?? null, music: m?.musicId ?? null, streaming: !!m?.music.playing, sampleRate: this.ctx?.sampleRate,
    };
  }

  dispose() {
    this.dead = true;
    this.offs.splice(0).forEach((f) => f());
    this.subs.clear();
    this.mixer?.close(); this.mixer = null; this.driver = null; this.scene = null;
    if (this.ctx) { this.ctx.onstatechange = null; try { quiet(this.ctx.close()); } catch { /* ignore */ } }
    this.ctx = null;
  }
}
