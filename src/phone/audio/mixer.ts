/** Plays the audio driver's commands on native Web Audio nodes. */
import type { BusId, CueDef, EngineLayer } from '../../audio/bank';
import { BUSES, resolveEngine, resolveMusic, stingerRef, type Bus, type Cmd, type Listener, type Placement } from '../../audio/mix/commands';
import { BANK, clamp, dbToLin, falloff, hzAt, semis, transpose, type Clip, type Pieces } from './bank';
import { Sounds, type Fetch } from './loader';
import { MusicStream } from './music';

const MAX_SHOTS = 10, MAX_LOOPS = 7;
const TRIM = dbToLin(-2.5);
const FINAL_RATE = semis(1);
/** StereoPannerNode takes 3 dB off a centred mono source. */
const PAN_MAKEUP = Math.SQRT2;

type Of<C extends Cmd['c']> = Extract<Cmd, { c: C }>;
interface Voice { src: AudioBufferSourceNode; g: GainNode; pan: StereoPannerNode | null; cue: string; pri: number; dead: boolean }
interface Loop { cmd: Of<'loop'>; def: CueDef; clip: Clip; base: number; rate: number; v: Voice | null }
interface Engine { cmd: Of<'engine'>; id: string; lin: number; out: GainNode; lp: BiquadFilterNode; pan: StereoPannerNode | null; layers: { def: EngineLayer; lin: number; v: Voice | null }[]; off: number }

const rand = (v?: number) => (v ? (Math.random() * 2 - 1) * v : 0);

export class PhoneMixer {
  readonly sounds: Sounds;
  readonly music: MusicStream;
  private master: GainNode;
  private bus = {} as Record<BusId, GainNode>;
  private stings: GainNode;
  private user: Record<Bus, number> = { master: 1, music: 1, engine: 1, sfx: 1, ui: 1, ambience: 1 };
  private shots: Voice[] = [];
  private loops = new Map<string, Loop>();
  private engines = new Map<string, Engine>();
  private last = new Map<string, number>();
  private ear: Listener = { pos: [0, 0, 0], fwd: [0, 0, -1], vel: [0, 0, 0] };
  private later = new Set<ReturnType<typeof setTimeout>>();
  private paused = false;
  private duckUntil = 0;
  private duckDb = 0;
  private gen = 0;
  musicId: string | null = null;
  private keyId: string | null = null;
  private seg: 'main' | 'final' = 'main';
  played = 0;
  /** Called when the music changes. */
  onMusic: () => void = () => {};

  constructor(readonly ctx: BaseAudioContext, fetch?: Fetch) {
    this.sounds = new Sounds(ctx, fetch);
    this.music = new MusicStream(ctx, (this.bus.music = ctx.createGain()), this.sounds.fetch);
    this.master = ctx.createGain();
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -8; lim.knee.value = 6; lim.ratio.value = 8; lim.attack.value = 0.003; lim.release.value = 0.2;
    // The compressor adds makeup gain of its own; this brings the level back in line with desktop.
    const trim = ctx.createGain(); trim.gain.value = 0.7;
    this.master.connect(lim); lim.connect(trim); trim.connect(ctx.destination);
    for (const b of BUSES) { this.bus[b] ??= ctx.createGain(); this.bus[b].connect(this.master); }
    this.stings = ctx.createGain(); this.stings.connect(this.master);
  }

  get voices() { let n = this.shots.length; for (const l of this.loops.values()) if (l.v) n++; for (const e of this.engines.values()) for (const l of e.layers) if (l.v) n++; return n; }
  private get now() { return this.ctx.currentTime; }
  private to(p: AudioParam, v: number, t = 0.03) { if (Number.isFinite(v)) p.setTargetAtTime(v, this.now, t); }

  apply(c: Cmd) {
    const delay = (c as { delay?: number }).delay;
    if (delay && delay > 0) {
      const h = setTimeout(() => { this.later.delete(h); this.apply({ ...c, delay: 0 } as Cmd); }, delay * 1000);
      this.later.add(h);
      return;
    }
    switch (c.c) {
      case 'play': this.play(c); break;
      case 'loop': this.loop(c); break;
      case 'engine': this.engine(c); break;
      case 'stop': this.stop(c.id, c.fade ?? 0.15); break;
      case 'listen': if (c.l[0]) this.ear = c.l[0]; break;
      case 'music': this.setMusic(c); break;
      case 'stinger': this.stinger(c); break;
      case 'duck': if (!c.engine) this.duck(c.db, c.dur); break;
      case 'vol': this.user[c.bus] = c.gain !== undefined ? clamp(c.gain, 0, 4) : clamp(c.v, 0, 1) ** 2; this.mix(); break;
      case 'pause': this.paused = c.on; this.mix(); break;
      case 'reset': this.reset(!!c.keepMusic, c.fade ?? 0.25); break;
      case 'overlay': case 'zone': case 'voices': break;
      default: { const never: never = c; void never; }
    }
  }

  // ---------------------------------------------------------------- buses

  private mix() {
    this.to(this.master.gain, this.user.master, 0.02);
    for (const b of BUSES) if (b !== 'music') this.to(this.bus[b].gain, this.user[b] * (this.paused && b !== 'ui' ? (b === 'ambience' ? 0.4 : 0.03) : 1), 0.03);
    const m = this.user.music * (this.paused ? 0.4 : 1), g = this.bus.music.gain, now = this.now;
    this.to(this.stings.gain, m, 0.03);
    g.cancelScheduledValues(now);
    if (this.duckUntil > now) { g.setTargetAtTime(m * dbToLin(-this.duckDb), now, 0.05); g.setTargetAtTime(m, this.duckUntil, 0.4); }
    else g.setTargetAtTime(m, now, 0.05);
  }
  private duck(db: number, dur: number) {
    if (!(db > 0.1 && dur > 0)) return;
    const now = this.now;
    this.duckDb = this.duckUntil > now ? Math.max(this.duckDb, db) : db;
    this.duckUntil = Math.max(this.duckUntil, now + dur);
    this.mix();
  }

  // ---------------------------------------------------------------- voices

  private spGain = 1;
  private spPan = 0;
  private place(p: Placement, range = 70) {
    this.spGain = 1; this.spPan = p.pan ?? 0;
    if (!p.pos) return;
    const e = this.ear, dx = p.pos[0] - e.pos[0], dy = p.pos[1] - e.pos[1], dz = p.pos[2] - e.pos[2];
    this.spGain = falloff(Math.hypot(dx, dy, dz), p.range ?? range);
    const fl = Math.hypot(e.fwd[0], e.fwd[2]) || 1, hx = Math.hypot(dx, dz) || 1;
    this.spPan = clamp(((dx * -e.fwd[2] + dz * e.fwd[0]) / fl / hx) * clamp(hx / 4, 0, 1) * 0.8, -1, 1);
  }
  private panner(dest: AudioNode): StereoPannerNode | null {
    if (!this.ctx.createStereoPanner) return null;
    const p = this.ctx.createStereoPanner();
    p.pan.value = this.spPan; p.connect(dest);
    return p;
  }

  private voice(clip: Clip, dest: AudioNode, gain: number, rate: number, loop: boolean, cue: string, pri: number, panned: boolean, fade = 0, from = 0): Voice | null {
    const s = this.sounds.get(clip.file);
    if (!s || !Number.isFinite(gain) || !Number.isFinite(rate)) return null;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    const pan = panned ? this.panner(dest) : null;
    const k = pan ? PAN_MAKEUP : 1, now = this.now, at = Math.max(0, clip.at + s.shift);
    src.buffer = s.buf; src.playbackRate.value = rate;
    if (fade > 0) { g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(gain * k, now + fade); } else g.gain.value = gain * k;
    src.connect(g); g.connect(pan ?? dest);
    const v: Voice = { src, g, pan, cue, pri, dead: false };
    src.onended = () => { v.dead = true; src.disconnect(); g.disconnect(); pan?.disconnect(); const i = this.shots.indexOf(v); if (i >= 0) this.shots.splice(i, 1); };
    if (loop) { src.loop = true; src.loopStart = at; src.loopEnd = at + clip.dur; src.start(now, at + from * clip.dur); }
    else src.start(now, at, clip.dur);
    this.played++;
    return v;
  }
  private set(v: Voice, gain: number, rate: number, t = 0.04) {
    this.to(v.g.gain, gain * (v.pan ? PAN_MAKEUP : 1), t);
    this.to(v.src.playbackRate, rate, 0.03);
    if (v.pan) this.to(v.pan.pan, this.spPan, 0.05);
  }
  private kill(v: Voice | null, fade = 0.03) {
    if (!v || v.dead) return;
    v.dead = true;
    const now = this.now, f = Math.max(0.02, fade), g = v.g.gain;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + f);
    try { v.src.stop(now + f + 0.02); } catch { /* already stopped */ }
  }

  private get key() {
    const d = this.keyId ? BANK.music[this.keyId] : undefined;
    return d ? d.key + (this.seg === 'final' && this.musicId === this.keyId ? 1 : 0) : undefined;
  }

  /** Run `fn` once `file` is decoded, unless too much time passed or the scene changed. */
  private soon(file: string, max: number, fn: () => void) {
    const t = performance.now(), gen = this.gen;
    void this.sounds.load(file).then((s) => { if (s && gen === this.gen && performance.now() - t < max) fn(); });
  }

  private play(c: Of<'play'>) {
    const def = BANK.cues[c.cue], clip = def?.samples[0] as Clip | undefined;
    if (!clip) return;
    const ui = def.bus === 'ui';
    if (this.paused && !ui) return;
    this.place(c, def.range);
    if (this.spGain < 0.02) return;
    if (!this.sounds.get(clip.file)) { this.soon(clip.file, ui ? 600 : 300, () => this.play(c)); return; }
    const ck = c.pos ? c.cue + '#' : c.cue, last = this.last.get(ck);
    if (def.cooldown && last !== undefined && this.now - last < def.cooldown) return;
    const pri = c.pri ?? def.pri;
    let same = 0, oldest: Voice | null = null, worst: Voice | null = null;
    for (const v of this.shots) { if (v.dead) continue; if (v.cue === c.cue) { same++; oldest ??= v; } if (!worst || v.pri < worst.pri) worst = v; }
    if (same >= (def.maxVoices ?? 2) && oldest) this.drop(oldest);
    else if (this.shots.length >= MAX_SHOTS && worst) { if (worst.pri > pri) return; this.drop(worst); }
    const rate = semis((c.pitch ?? 0) + rand(def.pitchVar) + transpose(def.keyRoot, this.key));
    const gain = dbToLin(def.gain + rand(def.gainVar)) * (c.level ?? 1) * this.spGain;
    const v = this.voice(clip, this.bus[def.bus] ?? this.bus.sfx, gain, rate, false, c.cue, pri, !!c.pos || !!c.pan);
    if (!v) return;
    this.shots.push(v); this.last.set(ck, this.now);
    if (def.duck) this.duck(def.duck * this.spGain, Math.min(4, (clip.dur / rate) * 0.7));
  }
  private drop(v: Voice) { this.kill(v); const i = this.shots.indexOf(v); if (i >= 0) this.shots.splice(i, 1); }

  private loop(c: Of<'loop'>) {
    let l = this.loops.get(c.id);
    if (l && l.cmd.cue !== c.cue) { this.stop(c.id, 0.15); l = undefined; }
    if (!l) {
      const def = BANK.cues[c.cue], clip = def?.samples[0] as Clip | undefined;
      if (!clip) return;
      l = { cmd: c, def, clip, base: dbToLin(def.gain), rate: semis(transpose(def.keyRoot, this.key)), v: null };
      this.loops.set(c.id, l);
    } else l.cmd = c;
    this.tune(l);
  }
  private tune(l: Loop) {
    const c = l.cmd;
    this.place(c, l.def.range);
    const gain = l.base * (c.level ?? 1) * this.spGain, rate = l.rate * (c.rate ?? 1);
    if (l.v) { this.set(l.v, gain, rate); return; }
    if (gain < 0.004) return;
    if (!this.sounds.get(l.clip.file)) { void this.sounds.load(l.clip.file).then((s) => { if (s && this.loops.get(c.id) === l && !l.v) this.tune(l); }); return; }
    let n = 0;
    for (const o of this.loops.values()) if (o.v) n++;
    if (n >= MAX_LOOPS && c.pos) return;
    l.v = this.voice(l.clip, this.bus[l.def.bus] ?? this.bus.sfx, gain, rate, true, c.cue, l.def.pri, !!c.pos, Math.max(0.03, c.fade ?? 0.08));
  }
  /** Loops that hold still send no updates, so positional ones follow the listener here. */
  follow() { for (const l of this.loops.values()) if (l.cmd.pos) this.tune(l); }

  private stop(id: string, fade: number) {
    const l = this.loops.get(id);
    if (l) { this.kill(l.v, fade); this.loops.delete(id); }
    const e = this.engines.get(id);
    if (e) {
      this.engines.delete(id);
      for (const x of e.layers) this.kill(x.v, fade);
      setTimeout(() => { e.out.disconnect(); e.lp.disconnect(); e.pan?.disconnect(); }, (fade + 0.2) * 1000);
    }
  }

  // ---------------------------------------------------------------- engines

  private engine(c: Of<'engine'>) {
    const id = resolveEngine(BANK, c.eng);
    if (!id || !Number.isFinite(c.rpm)) return;
    let e = this.engines.get(c.id);
    if (e && e.id !== id) { this.stop(c.id, 0.1); e = undefined; }
    this.place(c, 80);
    if (!e) {
      const def = BANK.engines[id], out = this.ctx.createGain(), lp = this.ctx.createBiquadFilter();
      const pan = c.pos ? this.panner(this.bus.engine) : null;
      lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = 6000;
      out.gain.value = 0;
      out.connect(lp); lp.connect(pan ?? this.bus.engine);
      // Rivals make do with two layers.
      const all = c.lod ? def.layers.filter((_, i) => i % 2 === 1) : def.layers;
      e = { cmd: c, id, lin: dbToLin(def.gain) * (pan ? PAN_MAKEUP : 1), out, lp, pan, layers: all.map((d) => ({ def: d, lin: dbToLin(d.gain ?? 0), v: null })), off: Math.random() * 0.9 };
      this.engines.set(c.id, e);
      const made = e;
      void this.sounds.load(def.layers[0].sample.file).then((s) => { if (s && this.engines.get(c.id) === made) { this.place(made.cmd, 80); this.rev(made); } });
    }
    e.cmd = c;
    this.rev(e);
  }
  private rev(e: Engine) {
    const c = e.cmd, L = e.layers, n = L.length, rpm = clamp(c.rpm, 0, 1), load = clamp(c.load ?? 0.5, 0, 1);
    const hz = hzAt(BANK.engines[e.id].layers, rpm) * (c.lift ?? 1);
    let i = 0;
    while (i < n - 1 && rpm >= L[i + 1].def.rpm) i++;
    let t = 0;
    if (i < n - 1 && rpm > L[i].def.rpm) { t = clamp(((rpm - L[i].def.rpm) / (L[i + 1].def.rpm - L[i].def.rpm) - 0.5) / 0.5 + 0.5, 0, 1); t = t * t * (3 - 2 * t); }
    for (let j = 0; j < n; j++) {
      const l = L[j], w = (j === i ? Math.cos(t * Math.PI * 0.5) : j === i + 1 ? Math.sin(t * Math.PI * 0.5) : 0) * l.lin;
      const rate = clamp(hz / l.def.hz, 0.5, 2);
      if (!l.v) { if (w > 0.003) l.v = this.voice(l.def.sample as Clip, e.out, w, rate, true, 'engine', 90, false, 0.08, e.off); }
      else if (w < 0.001) { this.kill(l.v, 0.08); l.v = null; }
      else this.set(l.v, w, rate, 0.04);
    }
    // Off the throttle the engine gets quieter and duller.
    this.to(e.out.gain, e.lin * (c.level ?? 1) * this.spGain * (0.55 + 0.45 * load), 0.05);
    this.to(e.lp.frequency, c.lod ? 2500 : 1400 + 7000 * load, 0.06);
    if (e.pan) this.to(e.pan.pan, this.spPan, 0.05);
  }

  // ---------------------------------------------------------------- music

  private setMusic(c: Of<'music'>) {
    const id = resolveMusic(BANK, c.id), fade = c.fade ?? 1, seg = c.seg ?? 'main';
    if (c.key) this.keyId = resolveMusic(BANK, c.key);
    if (!id) { this.music.stop(fade); this.musicId = null; this.seg = 'main'; this.onMusic(); return; }
    const d = BANK.music[id], gain = dbToLin(d.gain) * (c.level ?? 1) * (c.trim ? TRIM : 1);
    this.keyId = id;
    if (id === this.musicId && seg === this.seg) { this.music.setGain(gain, fade || 0.2); return; }
    this.musicId = id; this.seg = seg;
    this.music.start(d.main as Pieces, gain, fade, seg === 'final' ? FINAL_RATE : 1, c.offset ?? 0);
    this.onMusic();
  }
  private stinger(c: Of<'stinger'>) {
    const clip = stingerRef(BANK, this.keyId, c.id) as Clip | undefined;
    if (!clip) return;
    if (!this.sounds.get(clip.file)) { this.soon(clip.file, 900, () => this.stinger(c)); return; }
    const d = this.keyId ? BANK.music[this.keyId] : undefined;
    const v = this.voice(clip, this.stings, dbToLin(d?.gain ?? -4), 1, false, 'stinger', 1000, false);
    if (v) { this.shots.push(v); this.duck(c.duck ?? 10, Math.max(0.3, clip.dur * 0.75)); }
  }

  private reset(keepMusic: boolean, fade: number) {
    this.gen++;
    for (const h of this.later) clearTimeout(h);
    this.later.clear();
    for (const id of [...this.loops.keys(), ...this.engines.keys()]) this.stop(id, fade);
    for (const v of this.shots.splice(0)) this.kill(v, fade);
    this.last.clear();
    this.duckUntil = 0; this.mix();
    if (!keepMusic) { this.music.stop(fade); this.musicId = null; this.seg = 'main'; this.onMusic(); }
  }

  close() { this.reset(false, 0.02); this.music.close(); this.sounds.close(); this.master.disconnect(); }
}
