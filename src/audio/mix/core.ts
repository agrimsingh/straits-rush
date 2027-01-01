/**
 * Software mixer shared by the live AudioWorklet and the offline renderer. Pure TypeScript.
 */
import type { CueDef, EngineDef, EngineLayer, SampleRef } from '../bank';
import { Rng } from '../../core/rng';
import { BUSES, mergeBanks, resolveEngine, resolveMusic, stingerRef, type Cmd, type FullBank, type Listener, type Placement, type V3 } from './commands';
import { align, cycleOf, loopBounds, mixGains, narrow, shifted, type Cycle } from './sync';
import { BLOCK, Limiter, Reverb, clamp, dbToLin, type Pcm } from './dsp';

const MUSIC = 0, ENGINE = 1, SFX = 2, UI = 3, AMB = 4;
const I16 = 1 / 32767;
/** Exactly one semitone up, so tonal cues can follow. */
const FINAL_FALLBACK_RATE = Math.pow(2, 1 / 12);
/** Authored music sits a little hot against the engine and light cues during a race. */
const RACE_MUSIC_TRIM = dbToLin(-2.5);
const NUMS = ['pitch', 'rate', 'rpm', 'load', 'lift', 'level', 'pan', 'range', 'radius', 'lp', 'dop', 'fade', 'delay', 'offset', 'db', 'dur', 'v', 'gain', 'pri', 'decay', 'wet', 'pre', 'damp'];
const finite3 = (v: unknown) => Array.isArray(v) && v.length === 3 && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);

/** Drop non-finite numbers; null when a position is unusable. */
export function sanitize(cmd: Cmd): Cmd | null {
  let c = cmd as any;
  if (!c || typeof c !== 'object') return null;
  if (c.pos !== undefined && c.pos !== null && !finite3(c.pos)) return null;
  if (c.vel && !finite3(c.vel)) c = { ...c, vel: undefined };
  for (const k of NUMS) if (c[k] !== undefined && !Number.isFinite(c[k])) { if (c === cmd) c = { ...c }; c[k] = undefined; }
  return c;
}
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

type Delayed = { at: number; cmd: Cmd };

const XFADE = 0.4;
const PROBE: Pcm = { sr: 48000, length: 1, ch: [new Int16Array(3)], lead: 0 };
const busIdx = (b: string) => { const i = (BUSES as readonly string[]).indexOf(b); return i < 0 ? SFX : i; };

class Voice {
  cue = '';
  file = '';
  bus = SFX;
  pri = 50;
  L: Int16Array;
  R: Int16Array | null;
  pos: number;
  /** Loop region in source frames; loopLen 0 = one-shot. */
  start = 0;
  end: number;
  loopLen = 0;
  base: number;
  gain = 1;
  rate = 1;
  tGain = 1;
  tRate = 1;
  gl = 0; gr = 0; gs = 0;
  /** Fade envelope. */
  env = 1;
  envStep = 0;
  send = 0;
  z1 = 0; z2 = 0;
  born = 0;
  dying = false;
  dead = false;
  fresh = true;
  cutAt = Infinity;
  smooth = 0.25;
  // spatial
  place: Placement | null = null;
  px = 0; py = 0; pz = 0;
  spGain = 1; spPan = 0; spRate = 1; spLp = 20000;
  /** Spatial values supplied by an engine instance. */
  held = false;
  bypassDuck = false;
  constructor(pcm: Pcm, sr: number) {
    this.L = pcm.ch[0];
    this.R = pcm.ch[1] ?? null;
    this.pos = pcm.lead;
    this.end = pcm.length;
    this.base = pcm.sr / sr;
  }
}

interface LoopSlot { cmd: Extract<Cmd, { c: 'loop' }>; voice: Voice | null; variation: SampleRef; baseGain: number; baseRate: number; def: CueDef; retry: number }
interface EngLayer { def: EngineLayer; voice: Voice | null; lin: number; sync: Sync | null }
/** Alignment of one engine sample against the first layer of its engine. */
interface Sync { cyc: Cycle; hz: number; shift: number; corr: number; ref: Float32Array }
interface EngInst {
  cmd: Extract<Cmd, { c: 'engine' }>; lin: number; on: EngLayer[]; off: EngLayer[]; curve: { rpm: number; hz: number }[];
  rpm: number; load: number; lift: number; level: number; probe: Voice;
  /** Master firing phase in cycles; every synced layer follows it. */
  phase: number; width: number;
  /** Start point in the loops and a slight detune, so identical engines decorrelate. */
  lap0: number; detune: number;
}
interface Duck { db: number; until: number; engine: boolean }

export interface MixerOpts { partial?: boolean; seed?: number | string; maxVoices?: number; bank?: FullBank; stems?: boolean }

const DEF_SEND: Record<number, number> = { [MUSIC]: 0, [ENGINE]: 0.25, [SFX]: 0.3, [UI]: 0, [AMB]: 0.1 };

export class Mixer {
  readonly sr: number;
  bank: FullBank;
  maxVoices: number;
  readonly samples = new Map<string, Pcm>();
  /** Samples arrive progressively (live). */
  private partial: boolean;
  frames = 0;
  stolen = 0;
  dropped = 0;
  peak = 0;
  readonly limiter: Limiter;
  private rng: Rng;
  private reverb: Reverb;
  private voices: Voice[] = [];
  private loops = new Map<string, LoopSlot>();
  private engines = new Map<string, EngInst>();
  private listeners: Listener[] = [{ pos: [0, 0, 0], fwd: [0, 0, -1], vel: [0, 0, 0] }];
  private lastTrig = new Map<string, number>();
  private lastVar = new Map<string, number>();
  private ducks: Duck[] = [];
  private later: Delayed[] = [];
  private user = [1, 1, 1, 1, 1];
  private busNow = [1, 1, 1, 1, 1];
  private master = 1;
  private masterNow = 1;
  private duckNow = 1;
  private duckEng = 1;
  private paused = false;
  private busL: Float32Array[];
  private busR: Float32Array[];
  private sendBuf = new Float32Array(BLOCK);
  private rvL = new Float32Array(BLOCK);
  private rvR = new Float32Array(BLOCK);
  private outL = new Float32Array(BLOCK);
  private outR = new Float32Array(BLOCK);
  private avail = 0;
  private rvQuiet = 10;
  /** Per-bus output of the last render, pre-limiter (6th = reverb return). */
  stems: Float32Array[][] | null = null;
  private stemBlk: Float32Array[][] | null = null;
  // music
  private musicId: string | null = null;
  private keyId: string | null = null;
  private musicCmd: Extract<Cmd, { c: 'music' }> | null = null;
  private music: Voice | null = null;
  private overlay: Voice | null = null;
  private overlayOn = false;

  constructor(sr = 48000, o: MixerOpts = {}) {
    this.sr = sr;
    this.bank = o.bank ?? mergeBanks();
    this.maxVoices = o.maxVoices ?? 40;
    this.partial = !!o.partial;
    this.rng = new Rng(o.seed ?? 1);
    this.reverb = new Reverb(sr);
    this.limiter = new Limiter(sr);
    this.busL = BUSES.map(() => new Float32Array(BLOCK));
    this.busR = BUSES.map(() => new Float32Array(BLOCK));
    if (o.stems) this.stemBlk = Array.from({ length: 6 }, () => [new Float32Array(BLOCK), new Float32Array(BLOCK)]);
  }

  static STEM_NAMES = [...BUSES, 'reverb'];
  get time() { return this.frames / this.sr; }
  get activeVoices() { let n = 0; for (const v of this.voices) if (!v.dying && !v.dead) n++; return n; }
  get musicKey() {
    const d = this.keyId ? this.bank.music[this.keyId] : undefined;
    if (!d) return undefined;
    if (this.musicCmd?.seg === 'final' && this.musicId === this.keyId) return d.final ? d.finalKey ?? d.key : d.key + 1;
    return d.key;
  }

  setBank(b: FullBank) { this.bank = b; this.syncs.clear(); }
  addSample(file: string, pcm: Pcm) {
    if (!pcm.length) return;
    this.samples.set(file, pcm);
    const m = this.musicCmd;
    if (m && !this.music && this.musicId && this.segRef(m)?.file === file) this.startMusic(m, Math.max(m.fade ?? 0, 0.4));
    else if (this.overlayOn && !this.overlay) this.syncOverlay();
  }
  dropSample(file: string) {
    this.samples.delete(file);
    for (const v of this.voices) if (v.file === file) v.dead = true;
    if (this.music?.file === file) this.music = null;
    if (this.overlay?.file === file) this.overlay = null;
  }

  apply(raw: Cmd) {
    const cmd = sanitize(raw);
    if (!cmd) return;
    const delay = (cmd as { delay?: number }).delay;
    if (delay && delay > 0 && this.later.length < 256) {
      this.later.push({ at: this.time + delay, cmd: { ...cmd, delay: 0 } as Cmd });
      return;
    }
    switch (cmd.c) {
      case 'play': this.play(cmd); break;
      case 'loop': this.loop(cmd); break;
      case 'engine': if (cmd.rpm !== undefined) this.engine(cmd.load === undefined ? { ...cmd, load: 0.5 } : cmd); break;
      case 'stop': this.stop(cmd.id, cmd.fade ?? 0.15); break;
      case 'listen': {
        const ok = (cmd.l ?? []).filter((l) => l && finite3(l.pos) && finite3(l.fwd) && finite3(l.vel));
        if (ok.length) this.listeners = ok;
        break;
      }
      case 'music': this.setMusic(cmd); break;
      case 'overlay': this.overlayOn = cmd.on; this.syncOverlay(); break;
      case 'stinger': this.stinger(cmd); break;
      case 'duck': this.duck(cmd.db, cmd.dur, !!cmd.engine); break;
      case 'zone': this.reverb.set(cmd.decay, cmd.wet, cmd.pre, cmd.damp); break;
      case 'vol': {
        const v = clamp(Number(cmd.v) || 0, 0, 1), g = cmd.gain !== undefined ? clamp(cmd.gain || 0, 0, 4) : v * v;
        if (cmd.bus === 'master') this.master = g;
        else { const i = BUSES.indexOf(cmd.bus); if (i >= 0) this.user[i] = g; }
        break;
      }
      case 'pause': this.paused = cmd.on; break;
      case 'voices': this.maxVoices = clamp(cmd.n | 0, 8, 96); break;
      case 'reset': this.reset(!!cmd.keepMusic, cmd.fade ?? 0.25); break;
    }
  }

  // ------------------------------------------------------------ voices

  private pick(cue: string, def: CueDef): SampleRef | undefined {
    const s = def.samples;
    if (!s?.length) return undefined;
    if (s.length === 1) return s[0];
    if (this.partial) {
      const ok: number[] = [];
      for (let i = 0; i < s.length; i++) if (this.samples.has(s[i].file)) ok.push(i);
      if (!ok.length) return undefined;
      if (ok.length < s.length) {
        const prev = this.lastVar.get(cue), c = ok.length > 1 ? ok.filter((i) => i !== prev) : ok;
        const i = c[this.rng.int(0, c.length)];
        this.lastVar.set(cue, i);
        return s[i];
      }
    }
    const last = this.lastVar.get(cue);
    let i: number;
    if (last === undefined || last >= s.length) i = this.rng.int(0, s.length);
    else { i = this.rng.int(0, s.length - 1); if (i >= last) i++; }
    this.lastVar.set(cue, i);
    return s[i];
  }

  private rand(v?: number) { return v ? (this.rng.next() * 2 - 1) * v : 0; }

  private transpose(root?: number) {
    const key = this.musicKey;
    if (root === undefined || key === undefined) return 0;
    // Nearest transposition to the music tonic. Distant tonics map onto a related key
    // (the fifth above, then the fifth below) so resampling stays within 4 semitones.
    for (const off of [0, 7, 5, 2]) { const d = ((((key + off - root) % 12) + 18) % 12) - 6; if (Math.abs(d) <= 4) return d; }
    return 0;
  }

  private make(ref: SampleRef, loop: boolean, bus: number): Voice | null {
    const pcm = this.samples.get(ref.file);
    if (!pcm) return null;
    const v = new Voice(pcm, this.sr);
    v.file = ref.file; v.bus = bus; v.born = this.time;
    if (loop) {
      const [a, len] = loopBounds(ref, pcm);
      v.start = a; v.loopLen = len; v.end = a + len; v.pos = a;
    }
    return v;
  }

  private kill(v: Voice, fade = 0.02) {
    if (v.dying || v.dead) return;
    v.dying = true;
    v.envStep = -1 / Math.max(32, fade * this.sr);
  }

  private score(v: Voice) { return v.bus === MUSIC ? 1000 : v.pri + Math.min(1, v.tGain * v.spGain) * 10; }

  /** Admit a voice, stealing lower-scored ones. */
  private admit(v: Voice, def?: CueDef): boolean {
    if (def?.maxVoices) {
      let n = 0, oldest: Voice | null = null;
      for (const o of this.voices) if (o.cue === v.cue && !o.dying && !o.dead) {
        n++;
        if (!oldest || (oldest.loopLen && !o.loopLen) || (!!oldest.loopLen === !!o.loopLen && o.born < oldest.born)) oldest = o;
      }
      // In split screen every local player keeps their own copy of a loop.
      const cap = v.loopLen && v.place?.at !== undefined ? Math.max(def.maxVoices, this.listeners.length) : def.maxVoices;
      if (n >= cap && oldest) {
        if (v.loopLen && oldest.loopLen && this.score(oldest) >= this.score(v)) { this.dropped++; return false; }
        if (!v.loopLen && oldest.pri > v.pri + 10) { this.dropped++; return false; }
        this.kill(oldest); this.stolen++;
      }
    }
    let n = 0, worst: Voice | null = null, ws = Infinity;
    for (const o of this.voices) {
      if (o.dying || o.dead || o.bus === MUSIC) continue;
      n++;
      const s = this.score(o);
      if (s < ws) { ws = s; worst = o; }
    }
    if (v.bus !== MUSIC && n >= this.maxVoices && worst) {
      if (this.score(v) < ws) { this.dropped++; return false; }
      this.kill(worst); this.stolen++;
    }
    this.voices.push(v);
    return true;
  }

  private setup(v: Voice, cue: string, def: CueDef, p: Placement, gain: number, rate: number, pri?: number) {
    v.cue = cue;
    v.pri = pri ?? def.pri ?? 50;
    v.send = def.reverb ?? DEF_SEND[v.bus] ?? 0.2;
    v.place = p.range === undefined && def.range ? { ...p, range: def.range } : p;
    if (p.pos) { v.px = p.pos[0]; v.py = p.pos[1]; v.pz = p.pos[2]; }
    v.gain = v.tGain = gain * (p.level ?? 1);
    v.rate = v.tRate = rate;
    this.spatial(v, 0);
  }

  private play(cmd: Extract<Cmd, { c: 'play' }>) {
    const def = this.bank.cues[cmd.cue];
    if (!def) return;
    // Distant instances never consume the cooldown of a nearby one.
    const ck = cmd.pos && !this.listeners.some((l) => Math.hypot(cmd.pos![0] - l.pos[0], cmd.pos![2] - l.pos[2]) < 8) ? cmd.cue + '#far' : cmd.cue;
    const last = this.lastTrig.get(ck);
    if (def.cooldown && last !== undefined && this.time - last < def.cooldown) { this.dropped++; return; }
    const bus = busIdx(def.bus);
    const ref = this.pick(cmd.cue, def);
    if (!ref) return;
    const v = this.make(ref, false, bus);
    if (!v) return;
    const semis = (cmd.pitch ?? 0) + this.rand(def.pitchVar) + this.transpose(def.keyRoot);
    const gain = dbToLin((def.gain ?? 0) + this.rand(def.gainVar));
    this.setup(v, cmd.cue, def, cmd, gain, Math.pow(2, clamp(semis, -24, 24) / 12), cmd.pri);
    if (v.spGain <= 0.001) return;
    if (!this.admit(v, def)) return;
    this.lastTrig.set(ck, this.time);
    if (cmd.len! > 0) v.cutAt = this.time + cmd.len!;
    if (def.duck) this.duck(def.duck * clamp(v.spGain, 0, 1), Math.min(4, ((v.end - v.pos) / (this.sr * v.base * v.rate)) * 0.7));
  }

  private loop(cmd: Extract<Cmd, { c: 'loop' }>) {
    let s = this.loops.get(cmd.id);
    if (s && (s.cmd.cue !== cmd.cue || !s.cmd.pos !== !cmd.pos)) { this.stop(cmd.id, 0.15); s = undefined; }
    if (s) {
      const prev = s.cmd;
      s.cmd = { ...prev, ...cmd, at: cmd.at, pos: cmd.pos ?? prev.pos };
      const v = s.voice;
      if (v) {
        v.place = s.cmd;
        v.tGain = s.baseGain * (s.cmd.level ?? 1);
        v.tRate = s.baseRate * (s.cmd.rate ?? 1);
      }
      return;
    }
    const def = this.bank.cues[cmd.cue];
    if (!def) return;
    const ref = this.pick(cmd.cue, def);
    if (!ref) return;
    const semis = this.rand(def.pitchVar) + this.transpose(def.keyRoot);
    s = {
      cmd: cmd.range === undefined && def.range ? { ...cmd, range: def.range } : cmd, voice: null, variation: ref, def, retry: 0,
      baseGain: dbToLin((def.gain ?? 0) + this.rand(def.gainVar)), baseRate: Math.pow(2, clamp(semis, -24, 24) / 12),
    };
    this.loops.set(cmd.id, s);
    this.realize(s);
  }

  private realize(s: LoopSlot) {
    const bus = Math.max(0, BUSES.indexOf(s.def.bus ?? 'sfx'));
    const v = this.make(s.variation, true, bus);
    if (!v) return;
    this.setup(v, s.cmd.cue, s.def, s.cmd, s.baseGain, s.baseRate * (s.cmd.rate ?? 1));
    if (v.spGain <= 0.001) return;
    v.env = 0;
    v.envStep = 1 / Math.max(64, (s.cmd.fade ?? (bus === AMB ? 1.0 : 0.08)) * this.sr);
    if (this.admit(v, s.def)) s.voice = v;
    else s.retry = this.time + 0.3;
  }

  private stop(id: string, fade: number) {
    const s = this.loops.get(id);
    if (s) { if (s.voice) this.kill(s.voice, fade); this.loops.delete(id); }
    const e = this.engines.get(id);
    if (e) {
      for (const l of [...e.on, ...e.off]) if (l.voice) this.kill(l.voice, fade);
      this.engines.delete(id);
    }
  }

  // ------------------------------------------------------------ engines

  private engine(cmd: Extract<Cmd, { c: 'engine' }>) {
    let e = this.engines.get(cmd.id);
    const id = resolveEngine(this.bank, cmd.eng);
    if (!id) return;
    if (e && e.cmd.eng !== id) { this.stop(cmd.id, 0.1); e = undefined; }
    if (e) {
      if (cmd.pos && !e.cmd.pos) { e.probe.px = cmd.pos[0]; e.probe.py = cmd.pos[1]; e.probe.pz = cmd.pos[2]; }
      e.cmd = { ...cmd, eng: id };
      return;
    }
    const def: EngineDef = this.bank.engines[id];
    const layers = (def.layers ?? []).filter((l) => l?.sample?.file && Number.isFinite(l.rpm)).map((def) => ({ def, voice: null, lin: dbToLin(def.gain ?? 0), sync: null }))
      .sort((a, b) => a.def.rpm - b.def.rpm);
    if (!layers.length) return;
    const on = layers.filter((l) => l.def.load !== 'off'), off = layers.filter((l) => l.def.load === 'off');
    // One rpm->Hz curve for both groups so crossfaded layers stay pitch-locked.
    const src = on.length ? on : off;
    const curve = src.map((l) => ({ rpm: l.def.rpm, hz: Math.max(1, l.def.hz || 100) }));
    e = { cmd: { ...cmd, eng: id }, lin: dbToLin(def.gain ?? 0), on, off, curve, rpm: cmd.rpm, load: cmd.load, lift: cmd.lift ?? 1, level: cmd.level ?? 1, probe: new Voice(PROBE, this.sr), phase: this.rng.next(), lap0: this.rng.next(), detune: cmd.lod ? 1 + this.rng.range(-0.018, 0.018) : 1, width: clamp(def.crossfade ?? XFADE, 0.1, 1) };
    e.probe.bus = ENGINE; e.probe.loopLen = 1;
    if (cmd.pos) { e.probe.px = cmd.pos[0]; e.probe.py = cmd.pos[1]; e.probe.pz = cmd.pos[2]; }
    this.engines.set(cmd.id, e);
  }

  private static hzAt(c: { rpm: number; hz: number }[], r: number) {
    if (c.length === 1) return c[0].hz * Math.pow(2, (r - c[0].rpm) * 1.2);
    let i = 0;
    while (i < c.length - 2 && r > c[i + 1].rpm) i++;
    const a = c[i], b = c[i + 1], span = b.rpm - a.rpm;
    if (span <= 1e-4) return a.hz;
    const t = (r - a.rpm) / span;
    return a.hz * Math.pow(b.hz / a.hz, clamp(t, -1, 2));
  }

  /** Align `l` to the nearest already aligned layer of the same engine. */
  private syncOf(e: EngInst, l: EngLayer): Sync | null {
    const key = e.cmd.eng;
    let m = this.syncs.get(key);
    if (!m) this.syncs.set(key, (m = new Map()));
    const id = l.def.sample.file + '@' + l.def.hz;
    const hit = m.get(id);
    if (hit !== undefined) return hit;
    const pcm = this.samples.get(l.def.sample.file);
    if (!pcm) return null;
    const cyc = l.def.hz > 0 ? cycleOf(pcm, l.def.sample, l.def.hz) : null;
    let s: Sync | null = null;
    if (cyc && cyc.strength > 0.05) {
      let near: Sync | null = null, nd = Infinity;
      for (const o of m.values()) if (o && Math.abs(Math.log(o.hz / l.def.hz)) < nd) { nd = Math.abs(Math.log(o.hz / l.def.hz)); near = o; }
      const hz = (cyc.cycles * pcm.sr) / cyc.len;
      if (near) {
        const a = align(near.ref, cyc.shape);
        s = { cyc, hz, shift: a.shift, corr: a.corr * Math.sqrt(cyc.strength * near.cyc.strength), ref: shifted(cyc.shape, a.shift) };
      } else s = { cyc, hz, shift: 0, corr: cyc.strength, ref: cyc.shape };
    }
    m.set(id, s);
    return s;
  }
  private syncs = new Map<string, Map<string, Sync | null>>();

  private engGroup(e: EngInst, all: EngLayer[], w: number, hz: number, total: number) {
    // Until everything has arrived, bridge gaps with whichever layers are loaded.
    let g = all;
    if (this.partial && all.some((l) => !this.samples.has(l.def.sample.file))) g = all.filter((l) => this.samples.has(l.def.sample.file));
    const n = g.length;
    if (!n) return;
    let i = 0;
    while (i < n - 1 && e.rpm >= g[i + 1].def.rpm) i++;
    let t = 0;
    if (i < n - 1 && e.rpm > g[i].def.rpm) t = narrow((e.rpm - g[i].def.rpm) / Math.max(1e-4, g[i + 1].def.rpm - g[i].def.rpm), e.width);
    let ga = 1 - (t >= 1 ? 1 : 0), gb = 1 - ga;
    if (t > 0 && t < 1) {
      const a = (g[i].sync ??= this.syncOf(e, g[i])), b = (g[i + 1].sync ??= this.syncOf(e, g[i + 1]));
      [ga, gb] = mixGains(t, a && b ? Math.min(a.corr, b.corr) : 0);
    }
    for (let j = 0; j < n; j++) {
      const l = g[j];
      const target = (j === i ? ga : j === i + 1 ? gb : 0) * w * total * l.lin;
      if (!l.voice && target < 0.002) continue;
      l.sync ??= this.syncOf(e, l);
      const own = l.sync ? l.sync.hz : Math.max(1, l.def.hz || hz);
      const rate = clamp(hz / own, 0.5, 2);
      if (!l.voice) {
        const v = this.make(l.def.sample, true, ENGINE);
        if (!v) continue;
        v.pri = e.cmd.lod ? 55 : 95; v.send = 0.25; v.cue = 'engine'; v.held = true;
        v.fresh = false; v.gain = 0; v.smooth = 0.2;
        if (!this.admit(v)) continue;
        if (l.sync) {
          const n = l.sync.cyc.cycles, per = l.sync.cyc.len / n;
          v.pos = v.start + ((Math.floor(e.lap0 * n) + ((((e.phase + l.sync.shift) % 1) + 1) % 1)) * per) % v.loopLen;
        } else v.pos = v.start + e.lap0 * v.loopLen * 0.99;
        l.voice = v;
      }
      const v = l.voice;
      v.tGain = target;
      // Locked layers share one rate exactly so their phase relation holds.
      v.tRate = v.rate = rate * e.lift * e.probe.spRate;
      v.place = e.cmd; v.spGain = e.probe.spGain; v.spPan = e.probe.spPan; v.spLp = e.probe.spLp;
      if (target < 0.0005 && v.gain < 0.0005) { v.dead = true; l.voice = null; }
    }
  }

  private updateEngine(e: EngInst, dt: number) {
    const c = e.cmd;
    const k = 1 - Math.exp(-dt * 30);
    e.rpm += (clamp(c.rpm, 0, 1) - e.rpm) * k;
    e.load += (clamp(c.load, 0, 1) - e.load) * k;
    e.lift += ((c.lift ?? 1) - e.lift) * k;
    e.level += ((c.level ?? 1) - e.level) * k;
    e.probe.place = c;
    this.spatial(e.probe, dt);
    for (const g of [e.on, e.off]) for (const l of g) if (l.voice && (l.voice.dead || l.voice.dying)) l.voice = null;
    const hz = Mixer.hzAt(e.curve, e.rpm) * e.detune;
    const total = e.lin * e.level;
    if (!e.off.length) this.engGroup(e, e.on, 1, hz, total * (0.6 + 0.4 * e.load));
    else if (!e.on.length) this.engGroup(e, e.off, 1, hz, total);
    else if (c.lod) {
      const on = e.load > 0.4;
      this.engGroup(e, e.on, on ? 1 : 0, hz, total);
      this.engGroup(e, e.off, on ? 0 : 1, hz, total);
    } else {
      const u = narrow(e.load, 0.6);
      let corr = 0;
      if (u > 0 && u < 1) {
        const a = e.on.find((l) => l.voice)?.sync, b = e.off.find((l) => l.voice)?.sync;
        if (a && b) corr = Math.min(a.corr, b.corr);
      }
      const [off, on] = mixGains(u, corr);
      this.engGroup(e, e.on, on, hz, total);
      this.engGroup(e, e.off, off, hz, total);
    }
    e.phase = (e.phase + hz * e.lift * e.probe.spRate * dt) % 1;
  }

  // ------------------------------------------------------------ music

  private segRef(m: Extract<Cmd, { c: 'music' }>) {
    const d = this.musicId ? this.bank.music[this.musicId] : undefined;
    return d && (m.seg === 'final' && d.final ? d.final : d.main);
  }

  private standIn: Voice | null = null;
  private setMusic(cmd: Extract<Cmd, { c: 'music' }>) {
    const id = resolveMusic(this.bank, cmd.id);
    const fade = cmd.fade ?? 1;
    if (this.standIn) { this.kill(this.standIn, fade); this.standIn = null; }
    if (cmd.key) this.keyId = resolveMusic(this.bank, cmd.key);
    if (id && id === this.musicId && (cmd.seg ?? 'main') === (this.musicCmd?.seg ?? 'main') && this.music) {
      this.music.tGain = this.musicGain(cmd);
      this.music.smooth = 0.02;
      return;
    }
    // Keep the current mix running until a late-loading segment of the same track arrives.
    const want = id && cmd.seg === 'final' ? this.bank.music[id]?.final : undefined;
    if (this.partial && want && id === this.musicId && this.music && !this.samples.has(want.file)) {
      if (this.standIn) this.kill(this.standIn, 0.3);
      this.standIn = this.music; this.music = null;
    }
    if (this.music) this.kill(this.music, fade);
    if (this.overlay) this.kill(this.overlay, Math.min(fade, 0.4));
    this.music = this.overlay = null;
    this.musicId = id;
    this.musicCmd = id ? cmd : null;
    if (id) { this.keyId = id; this.startMusic(cmd, fade); }
  }

  private musicGain(cmd: Extract<Cmd, { c: 'music' }>) {
    const d = this.bank.music[this.musicId!];
    return dbToLin(num(d.gain, 0)) * (cmd.level ?? 1) * (cmd.trim ? RACE_MUSIC_TRIM : 1);
  }

  private startMusic(cmd: Extract<Cmd, { c: 'music' }>, fade: number) {
    const d = this.bank.music[this.musicId!]!, ref = this.segRef(cmd)!;
    const v = this.make(ref, true, MUSIC);
    if (!v) return;
    v.cue = 'music'; v.pri = 100;
    v.gain = v.tGain = this.musicGain(cmd);
    if (cmd.seg === 'final' && !d.final) v.rate = v.tRate = FINAL_FALLBACK_RATE;
    const pcm = this.samples.get(ref.file)!;
    if (cmd.offset) v.pos = v.start + ((Math.round(cmd.offset * pcm.sr * v.rate) % v.loopLen) + v.loopLen) % v.loopLen;
    if (fade > 0.01) { v.env = 0; v.envStep = 1 / (fade * this.sr); }
    if (this.standIn) { this.kill(this.standIn, Math.max(fade, 0.4)); this.standIn = null; if (v.envStep === 0) { v.env = 0; v.envStep = 1 / (0.4 * this.sr); } }
    this.voices.push(v);
    this.music = v;
    this.syncOverlay();
  }

  private syncOverlay() {
    const d = this.musicId ? this.bank.music[this.musicId] : undefined;
    if (!this.overlayOn || !this.music || !d?.overlay) {
      if (this.overlay) this.kill(this.overlay, 0.5);
      this.overlay = null;
      return;
    }
    if (this.overlay) return;
    const v = this.make(d.overlay, true, MUSIC);
    if (!v) return;
    const isFinal = this.musicCmd?.seg === 'final' && !!d.final;
    const ratio = isFinal && d.finalBpm && d.bpm ? d.finalBpm / d.bpm : 1;
    v.cue = 'overlay'; v.pri = 100;
    v.rate = v.tRate = ratio * this.music.rate;
    v.gain = v.tGain = dbToLin(d.gain ?? 0) * (this.musicCmd?.trim ? RACE_MUSIC_TRIM : 1);
    const main = this.samples.get(this.music.file)!, pcm = this.samples.get(d.overlay.file)!;
    const elapsed = (this.music.pos - this.music.start) / main.sr;
    v.pos = v.start + ((elapsed * ratio * pcm.sr) % v.loopLen);
    v.env = 0; v.envStep = 1 / (0.15 * this.sr);
    this.voices.push(v);
    this.overlay = v;
  }

  private stinger(cmd: Extract<Cmd, { c: 'stinger' }>) {
    const ref = stingerRef(this.bank, this.keyId, cmd.id);
    if (!ref) return;
    const v = this.make(ref, false, MUSIC);
    if (!v) return;
    const d = this.keyId ? this.bank.music[this.keyId] : undefined;
    v.cue = 'stinger'; v.pri = 100;
    v.gain = v.tGain = dbToLin(d?.gain ?? -4);
    v.bypassDuck = true;
    this.voices.push(v);
    this.duck(cmd.duck ?? 10, Math.max(0.3, (ref.dur || (v.end - v.pos) / this.sr) * 0.75));
  }

  private duck(db: number, dur: number, engine = false) {
    if (db > 0.1 && dur > 0) this.ducks.push({ db, until: this.time + dur, engine });
  }

  private reset(keepMusic: boolean, fade: number) {
    this.loops.clear(); this.engines.clear(); this.ducks = []; this.later = [];
    this.overlayOn = false;
    for (const v of this.voices) if (!(keepMusic && v === this.music)) this.kill(v, fade);
    this.overlay = null; this.standIn = null;
    if (!keepMusic) { this.music = null; this.musicId = null; this.musicCmd = null; }
  }

  // ------------------------------------------------------------ spatial

  private spatial(v: Voice, dt: number) {
    const p = v.place;
    if (!p) return;
    const lp = p.lp ?? 20000;
    if (!p.pos) {
      const own = p.at !== undefined ? this.listeners[p.at]?.pan ?? 0 : 0;
      v.spGain = 1; v.spRate = 1; v.spLp = lp;
      v.spPan = clamp((p.pan ?? 0) + own, -1, 1);
      return;
    }
    const tx = p.pos[0], ty = p.pos[1], tz = p.pos[2];
    const vel = p.vel;
    if (dt > 0 && v.loopLen) {
      const jump = Math.abs(tx - v.px) + Math.abs(ty - v.py) + Math.abs(tz - v.pz);
      if (jump > 25) { v.px = tx; v.py = ty; v.pz = tz; }
      else {
        const k = Math.min(1, dt * 25);
        if (vel) { v.px += vel[0] * dt; v.py += vel[1] * dt; v.pz += vel[2] * dt; }
        v.px += (tx - v.px) * k; v.py += (ty - v.py) * k; v.pz += (tz - v.pz) * k;
      }
    }
    let best = Infinity, li: Listener = this.listeners[0];
    if (p.at !== undefined && this.listeners[p.at]) {
      li = this.listeners[p.at];
      best = Math.hypot(v.px - li.pos[0], v.py - li.pos[1], v.pz - li.pos[2]);
    } else for (const l of this.listeners) {
      const d = Math.hypot(v.px - l.pos[0], v.py - l.pos[1], v.pz - l.pos[2]);
      if (d < best) { best = d; li = l; }
    }
    const dx = v.px - li.pos[0], dy = v.py - li.pos[1], dz = v.pz - li.pos[2];
    const d = Math.max(best, 1e-3);
    const range = p.range ?? (v.bus === AMB ? 80 : 70);
    let f: number, gain: number;
    if (p.radius !== undefined) {
      f = clamp((d - p.radius) / Math.max(0.1, range), 0, 1);
      gain = 1 - f; gain = gain * gain * (3 - 2 * gain);
    } else {
      f = clamp(d / range, 0, 1);
      const ref = 6;
      const edge = clamp((1 - f) / 0.35, 0, 1);
      gain = (d <= ref ? 1 : Math.pow(ref / d, 0.9)) * edge * edge;
    }
    v.spGain = d >= range + (p.radius ?? 0) ? 0 : gain;
    // Right vector = forward x up.
    let fx = li.fwd[0], fz = li.fwd[2];
    const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const hx = Math.hypot(dx, dz) || 1;
    let side = (dx * -fz + dz * fx) / hx;
    const front = (dx * fx + dz * fz) / hx;
    // Nearby sources widen smoothly rather than snapping across.
    const near = p.radius !== undefined ? clamp(d / Math.max(4, p.radius), 0.15, 0.8) : clamp(hx / 4, 0, 1) * 0.85;
    side *= near;
    if (this.listeners.length > 1) side = side * 0.5 + (li.pan ?? 0);
    const tgtPan = clamp(side + (p.pan ?? 0), -1, 1);
    let dop = 1;
    const scale = p.dop ?? (v.bus === AMB && p.radius !== undefined ? 0 : 1);
    if (scale > 0) {
      const ux = dx / d, uy = dy / d, uz = dz / d;
      const s: V3 | undefined = vel;
      const vs = s ? -(s[0] * ux + s[1] * uy + s[2] * uz) : 0; // source toward listener
      const vl = li.vel[0] * ux + li.vel[1] * uy + li.vel[2] * uz; // listener toward source
      const C = 343;
      dop = clamp(1 + ((C + vl * scale) / Math.max(100, C - vs * scale) - 1), 0.7, 1.4);
      dop = 1 + (dop - 1) * clamp(d / 5, 0, 1);
    }
    const k = dt > 0 && !v.fresh ? Math.min(1, dt * 20) : 1;
    v.spPan += (tgtPan - v.spPan) * k;
    v.spRate += (dop - v.spRate) * k;
    const air = 18000 * Math.pow(1500 / 18000, f);
    const behind = front < 0 ? 1 + front * 0.35 * near : 1;
    v.spLp = Math.min(lp, air * behind);
  }

  // ------------------------------------------------------------ render

  /** Render `n` frames into L and R from `off`. */
  render(L: Float32Array, R: Float32Array, n = L.length, off = 0) {
    if (this.stemBlk && (!this.stems || this.stems[0][0].length < n)) this.stems = Array.from({ length: 6 }, () => [new Float32Array(n), new Float32Array(n)]);
    let w = 0, peak = 0;
    while (w < n) {
      if (this.avail === 0) { this.block(); this.avail = BLOCK; }
      const m = Math.min(this.avail, n - w), s = BLOCK - this.avail;
      for (let i = 0; i < m; i++) {
        const l = this.outL[s + i], r = this.outR[s + i];
        L[off + w + i] = l; R[off + w + i] = r;
        const a = l < 0 ? -l : l;
        if (a > peak) peak = a;
      }
      if (this.stems && this.stemBlk) for (let b = 0; b < 6; b++) for (let c = 0; c < 2; c++)
        this.stems[b][c].set(this.stemBlk[b][c].subarray(s, s + m), w);
      w += m; this.avail -= m;
    }
    this.peak = Math.max(peak, this.peak * 0.95);
  }

  private block() {
    const n = BLOCK, dt = n / this.sr, now = this.time;
    if (this.later.length) {
      const due = this.later.filter((d) => d.at <= now);
      if (due.length) { this.later = this.later.filter((d) => d.at > now); for (const d of due) this.apply(d.cmd); }
    }
    // Realize loops whose samples arrived late or that were stolen.
    if (((this.frames / BLOCK) | 0) % 16 === 0) for (const s of this.loops.values()) {
      if (s.voice && (s.voice.dead || s.voice.dying)) { s.retry = now + (s.voice.dying ? 0.5 : 0); s.voice = null; }
      if (!s.voice && now >= s.retry) this.realize(s);
    }
    for (const e of this.engines.values()) this.updateEngine(e, dt);

    let duck = 0, duckE = 0;
    if (this.ducks.length) {
      let j = 0;
      for (const d of this.ducks) if (d.until > now) { this.ducks[j++] = d; if (d.engine) duckE = Math.max(duckE, d.db); else duck = Math.max(duck, d.db); }
      this.ducks.length = j;
    }
    const td = dbToLin(-duck), te = dbToLin(-duckE);
    this.duckNow += (td - this.duckNow) * (1 - Math.exp(-dt * (td < this.duckNow ? 20 : 2.5)));
    this.duckEng += (te - this.duckEng) * (1 - Math.exp(-dt * (te < this.duckEng ? 20 : 4)));

    for (let b = 0; b < 5; b++) { this.busL[b].fill(0); this.busR[b].fill(0); }
    this.sendBuf.fill(0);
    let stL: Float32Array | null = null, stR: Float32Array | null = null;

    let j = 0;
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      if (v.dead) continue;
      if (now >= v.cutAt) this.kill(v, 0.4);
      if (v.place && !v.held) this.spatial(v, dt);
      v.gain += (v.tGain - v.gain) * v.smooth;
      if (Math.abs(v.tGain - v.gain) < 1e-5) v.gain = v.tGain;
      v.rate += (v.tRate - v.rate) * 0.3;
      if (v.bypassDuck) {
        stL ??= this.tmpL; stR ??= this.tmpR;
        this.mixVoice(v, stL, stR);
      } else this.mixVoice(v, this.busL[v.bus], this.busR[v.bus]);
      if (!v.dead) this.voices[j++] = v;
    }
    this.voices.length = j;
    if (this.music?.dead) this.music = null;

    const L = this.outL, R = this.outR;
    L.fill(0); R.fill(0);
    const masterPrev = this.masterNow;
    this.masterNow += (this.master - this.masterNow) * (1 - Math.exp(-dt * 60));
    if (Math.abs(this.master - this.masterNow) < 1e-4) this.masterNow = this.master;
    let sfxG = 1;
    const sm = 1 - Math.exp(-dt * 60);
    for (let b = 0; b < 5; b++) {
      let t = this.user[b];
      if (b === MUSIC || b === AMB) t *= this.duckNow;
      if (b === ENGINE) t *= this.duckEng;
      const unducked = this.user[b] * (this.paused ? 0.4 : 1);
      if (this.paused) t *= b === ENGINE || b === SFX ? 0.03 : b === UI ? 1 : 0.4;
      const g0 = this.busNow[b];
      let g1 = g0 + (t - g0) * sm;
      if (Math.abs(t - g1) < 1e-4) g1 = t;
      this.busNow[b] = g1;
      if (b === SFX) sfxG = g1;
      const bl = this.busL[b], br = this.busR[b], dg = (g1 - g0) / n;
      let g = g0;
      for (let i = 0; i < n; i++) { g += dg; bl[i] *= g; br[i] *= g; }
      if (b === MUSIC && stL && stR) for (let i = 0; i < n; i++) { bl[i] += stL[i] * unducked; br[i] += stR[i] * unducked; stL[i] = 0; stR[i] = 0; }
      for (let i = 0; i < n; i++) { L[i] += bl[i]; R[i] += br[i]; }
    }
    // Reverb send is pre-fader; scale the return with the sfx bus.
    this.rvL.fill(0); this.rvR.fill(0);
    let any = false;
    for (let i = 0; i < n; i += 8) if (this.sendBuf[i] !== 0) { any = true; break; }
    this.rvQuiet = any ? 0 : this.rvQuiet + dt;
    if (this.rvQuiet < 6) {
      for (let i = 0; i < n; i++) this.sendBuf[i] *= sfxG;
      this.reverb.process(this.sendBuf, this.rvL, this.rvR, n);
      for (let i = 0; i < n; i++) { L[i] += this.rvL[i]; R[i] += this.rvR[i]; }
    }
    if (this.stemBlk) for (let b = 0; b < 6; b++) {
      const a = b < 5 ? this.busL[b] : this.rvL, c = b < 5 ? this.busR[b] : this.rvR;
      this.stemBlk[b][0].set(a); this.stemBlk[b][1].set(c);
    }
    const dm = (this.masterNow - masterPrev) / n;
    let m = masterPrev;
    if (m !== 1 || dm !== 0) for (let i = 0; i < n; i++) { m += dm; L[i] *= m; R[i] *= m; }
    this.limiter.process(L, R, n);
    this.frames += n;
  }
  private tmpL = new Float32Array(BLOCK);
  private tmpR = new Float32Array(BLOCK);

  private mixVoice(v: Voice, oL: Float32Array, oR: Float32Array) {
    const n = BLOCK;
    const e0 = v.env;
    let e1 = e0;
    if (v.envStep !== 0) {
      e1 = e0 + v.envStep * n;
      if (e1 >= 1) { e1 = 1; v.envStep = 0; }
      if (e1 <= 0 && v.dying) { e1 = 0; v.dead = true; }
      v.env = e1;
    }
    const amp = v.gain * v.spGain * e1 * I16;
    const pan = v.spPan;
    let pl: number, pr: number;
    if (v.R) { pl = pan > 0 ? 1 - pan : 1; pr = pan < 0 ? 1 + pan : 1; }
    else {
      const a = (pan + 1) * 0.785398163;
      // Equal power with unity at centre, since mono assets are measured dual-mono.
      pl = Math.min(1.2, Math.cos(a) * 1.41421356); pr = Math.min(1.2, Math.sin(a) * 1.41421356);
    }
    const tl = amp * pl, tr = amp * pr, ts = amp * v.send;
    const raw = v.base * v.rate * v.spRate;
    if (!(Number.isFinite(raw) && v.pos >= 0 && v.pos < 1e12 && v.end > 0 && Number.isFinite(tl + tr + ts))) { v.dead = true; return; }
    if (v.fresh) { v.fresh = false; if (e0 >= 1) { v.gl = tl; v.gr = tr; v.gs = ts; } }
    let gl = v.gl, gr = v.gr, gs = v.gs;
    const dgl = (tl - gl) / n, dgr = (tr - gr) / n, dgs = (ts - gs) / n;
    v.gl = tl; v.gr = tr; v.gs = ts;
    const step = clamp(raw, 0.05, 8);
    const srcL = v.L, srcR = v.R, end = v.end, loop = v.loopLen, send = this.sendBuf;
    const seam = loop && end >= srcL.length - 2 ? 1 : 0;
    let pos = v.pos;
    if (tl < 1e-9 && tr < 1e-9 && gl < 1e-9 && gr < 1e-9) {
      pos += step * n;
      if (pos >= end) { if (loop) pos = v.start + ((pos - v.start) % loop); else v.dead = true; }
      v.pos = pos;
      return;
    }
    const filt = v.spLp < 16000;
    const k = filt ? 1 - Math.exp((-6.283185 * Math.max(200, v.spLp)) / this.sr) : 1;
    const doSend = ts > 0 || gs > 0;
    let z1 = v.z1, z2 = v.z2;
    let i = 0;
    while (i < n) {
      // Frames available before reaching `end`.
      let run = Math.min(n - i, Math.ceil((end - pos) / step));
      if (run <= 0) run = 0;
      let stopAt = i + run;
      // Guard against rounding past the end on the last frame.
      // Loops that end at the buffer end need a wrapped neighbour for the last frame.
      while (stopAt > i && pos + step * (stopAt - i - 1) >= end - seam) stopAt--;
      const seamOnly = loop && stopAt === i && pos < end;
      if (!srcR) {
        for (; i < stopAt; i++) {
          const q = pos | 0, s0 = srcL[q];
          let s = s0 + (srcL[q + 1] - s0) * (pos - q);
          pos += step;
          if (filt) { z1 += k * (s - z1); s = z1; }
          gl += dgl; gr += dgr;
          oL[i] += s * gl; oR[i] += s * gr;
          if (doSend) { gs += dgs; send[i] += s * gs; }
        }
      } else {
        for (; i < stopAt; i++) {
          const q = pos | 0, f = pos - q, a0 = srcL[q], b0 = srcR[q];
          let a = a0 + (srcL[q + 1] - a0) * f, b = b0 + (srcR[q + 1] - b0) * f;
          pos += step;
          if (filt) { z1 += k * (a - z1); z2 += k * (b - z2); a = z1; b = z2; }
          gl += dgl; gr += dgr;
          oL[i] += a * gl; oR[i] += b * gr;
          if (doSend) { gs += dgs; send[i] += (a + b) * 0.5 * gs; }
        }
      }
      if (seamOnly && i < n) {
        const q = pos | 0, f = pos - q, q2 = q + 1 >= end ? q + 1 - loop : q + 1;
        const a = srcL[q] + (srcL[q2] - srcL[q]) * f;
        const b = srcR ? srcR[q] + (srcR[q2] - srcR[q]) * f : a;
        pos += step; gl += dgl; gr += dgr;
        oL[i] += a * gl; oR[i] += b * gr;
        if (doSend) { gs += dgs; send[i] += (a + b) * 0.5 * gs; }
        i++;
      }
      if (pos >= end) {
        if (loop) { while (pos >= end) pos -= loop; }
        else { v.dead = true; break; }
      } else if (run === 0 && !seamOnly) { pos = end; if (loop) pos -= loop; else { v.dead = true; break; } }
    }
    if (!filt) { z1 = srcL[Math.min(srcL.length - 1, pos | 0)]; z2 = srcR ? srcR[Math.min(srcR.length - 1, pos | 0)] : z1; }
    v.z1 = z1; v.z2 = z2; v.pos = pos;
  }
}
