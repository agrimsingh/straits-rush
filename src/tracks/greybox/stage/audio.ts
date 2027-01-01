import { isBoosting, tuning, type KartEvent, type KartState } from '../../../sim/kart';
import { createMoveAudio, type MoveAudio } from './move-audio';

/** Procedural kart audio. Nothing is created until `unlock` is called from a user gesture. */
export interface StageAudio {
  readonly unlocked: boolean;
  unlock(): void;
  update(k: KartState, throttle: number, dt: number): void;
  onEvent(e: KartEvent): void;
  /** 3, 2, 1 or 0 for GO. */
  countdown(n: number): void;
  chime(): void;
  finish?(won: boolean): void;
  /** Hooks offered by richer audio backends. */
  lap?(done: number, laps: number, place?: number): void;
  rivals?(karts: readonly KartState[]): void;
  setPaused(p: boolean): void;
  setMuted(m: boolean): void;
  dispose(): void;
}

const TIER_HZ = [0, 220, 277.2, 370];

interface Graph {
  ctx: AudioContext;
  master: GainNode;
  noise: AudioBuffer;
  engA: OscillatorNode;
  engB: OscillatorNode;
  engFilter: BiquadFilterNode;
  engGain: GainNode;
  skidFilter: BiquadFilterNode;
  skidGain: GainNode;
  hum: OscillatorNode;
  humLfo: OscillatorNode;
  humGain: GainNode;
  windFilter: BiquadFilterNode;
  windGain: GainNode;
  moves?: MoveAudio;
}

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = b.getChannelData(0);
  let s = 12345;
  for (let i = 0; i < d.length; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    d[i] = s / 0x3fffffff - 1;
  }
  return b;
}

function buildGraph(ctx: AudioContext): Graph {
  const comp = ctx.createDynamicsCompressor();
  comp.connect(ctx.destination);
  const master = ctx.createGain();
  master.gain.value = tuning.stage.masterVolume;
  master.connect(comp);
  const noise = noiseBuffer(ctx);

  const osc = (type: OscillatorType, hz: number) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    o.start();
    return o;
  };
  const gain = (v: number, to: AudioNode) => {
    const g = ctx.createGain();
    g.gain.value = v;
    g.connect(to);
    return g;
  };
  const filter = (type: BiquadFilterType, hz: number, q: number, to: AudioNode) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.connect(to);
    return f;
  };
  const loop = (to: AudioNode, offset: number) => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    s.connect(to);
    s.start(0, offset);
  };

  const engGain = gain(0, master);
  const engFilter = filter('lowpass', 400, 2, engGain);
  const engA = osc('sawtooth', 45);
  const engB = osc('square', 22.5);
  engA.connect(gain(0.6, engFilter));
  engB.connect(gain(0.4, engFilter));

  const skidGain = gain(0, master);
  const skidFilter = filter('bandpass', 1100, 5, skidGain);
  loop(skidFilter, 0);

  const humGain = gain(0, master);
  const humAm = gain(0.6, humGain);
  const hum = osc('triangle', 220);
  hum.connect(humAm);
  const humLfo = osc('sine', 8);
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 0.4;
  humLfo.connect(lfoDepth).connect(humAm.gain);

  const windGain = gain(0, master);
  const windFilter = filter('bandpass', 500, 0.8, windGain);
  loop(windFilter, 0.7);

  return { ctx, master, noise, engA, engB, engFilter, engGain, skidFilter, skidGain, hum, humLfo, humGain, windFilter, windGain };
}

export function createStageAudio(muted = false): StageAudio {
  let g: Graph | null = null;
  let paused = false;
  let disposed = false;
  let rev = 0;
  let load = 0;
  let level = tuning.stage.masterVolume;

  const applyLevel = () => {
    if (!g) return;
    g.master.gain.setTargetAtTime(muted || paused ? 0 : tuning.stage.masterVolume, g.ctx.currentTime, 0.03);
  };

  function env(gr: Graph, t0: number, attack: number, dur: number, vol: number): GainNode {
    const n = gr.ctx.createGain();
    n.gain.setValueAtTime(0.0001, t0);
    n.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + attack);
    n.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    n.connect(gr.master);
    return n;
  }

  function tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0, attack = 0.005): void {
    if (!g) return;
    const t0 = g.ctx.currentTime + delay;
    const o = g.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    o.connect(env(g, t0, attack, dur, vol));
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  function hiss(type: BiquadFilterType, f0: number, f1: number, q: number, dur: number, vol: number, attack = 0.01, delay = 0): void {
    if (!g) return;
    const t0 = g.ctx.currentTime + delay;
    const s = g.ctx.createBufferSource();
    s.buffer = g.noise;
    s.loop = true;
    const f = g.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    s.connect(f).connect(env(g, t0, attack, dur, vol));
    s.start(t0, (t0 * 0.37) % 1.5);
    s.stop(t0 + dur + 0.02);
  }

  const arp = (type: OscillatorType, notes: number[], gap: number, dur: number, vol: number) =>
    notes.forEach((f, i) => tone(type, f, f, dur, vol, i * gap));
  const horn = (f: number, dur: number, delay: number) => {
    if (!g) return;
    const t0 = g.ctx.currentTime + delay;
    const out = g.ctx.createGain();
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.exponentialRampToValueAtTime(0.09, t0 + 0.04);
    out.gain.setValueAtTime(0.09, t0 + dur - 0.08);
    out.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    out.connect(g.master);
    const lp = g.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.connect(out);
    for (const d of [1, 1.007, 1.5]) {
      const o = g.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * d * 0.94, t0);
      o.frequency.exponentialRampToValueAtTime(f * d, t0 + 0.06);
      o.connect(lp);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    }
  };
  const thud = (m: number) => {
    tone('sine', 140, 45, 0.18 + 0.12 * m, 0.15 + 0.3 * m);
    hiss('lowpass', 900, 200, 1, 0.12 + 0.1 * m, 0.08 + 0.15 * m, 0.003);
  };

  return {
    get unlocked() {
      return g !== null && g.ctx.state === 'running';
    },
    unlock() {
      if (disposed) return;
      if (!g) {
        if (muted || typeof AudioContext === 'undefined') return;
        try {
          g = buildGraph(new AudioContext());
          g.moves = createMoveAudio(g.ctx, g.master, g.noise, { tone, hiss });
        } catch {
          return;
        }
        applyLevel();
      }
      if (g.ctx.state === 'suspended') void g.ctx.resume().catch(() => {});
    },
    update(k, throttle, dt) {
      if (!g) return;
      const t = tuning.stage;
      const now = g.ctx.currentTime;
      const set = (p: AudioParam, v: number, tc = 0.05) => p.setTargetAtTime(v, now, tc);
      const f = Math.min(1.4, Math.abs(k.speed) / Math.max(1, tuning.speed.topSpeed * k.speedScale));
      const boosting = isBoosting(k);
      let targetLoad = k.stallTime > 0 || k.mode === 'recover' || k.mode === 'knocked' ? 0 : boosting || k.mode === 'rail' || k.mode === 'wall' ? 1 : throttle;
      // Light gearing: three broad bands keep the pitch moving without big drops.
      let targetRev = f + (boosting ? 0.12 : 0);
      if (f < 1) targetRev = f * 0.85 + ((f * 3) % 1) * 0.12 + (boosting ? 0.12 : 0);
      if (k.mode === 'countdown') targetRev = throttle * 0.55;
      else if (k.mode === 'air' || k.hopping) targetRev += 0.1 * throttle;
      else targetRev += 0.04 * throttle;
      if (k.stallTime > 0) {
        targetRev = ((now * 6) % 1) * 0.15;
        targetLoad = 0.3;
      }
      rev += (targetRev - rev) * (1 - Math.exp(-(k.mode === 'countdown' ? 7 : 12) * dt));
      load += (targetLoad - load) * (1 - Math.exp(-10 * dt));
      const hz = 42 + rev * 120 + load * 8;
      set(g.engA.frequency, hz, 0.03);
      set(g.engB.frequency, hz * 0.501, 0.03);
      const water = k.mode === 'ground' ? (k.ext.waterBlend ?? 0) : 0;
      set(g.engFilter.frequency, (260 + rev * 700 + load * 1100) * (1 - 0.4 * water));
      set(g.engGain.gain, t.engineVolume * (0.45 + 0.55 * load) * (k.mode === 'recover' ? 0.2 : (g.moves?.engine(k) ?? 1)), 0.06);
      g.moves?.update(k, f);

      const skid = k.driftDir !== 0 && k.mode === 'ground' ? (0.5 + 0.5 * Math.abs(k.driftBias)) * (1 - water) : 0;
      const off = k.onOffroad && k.mode === 'ground' ? Math.min(1, f * 2) * 1.3 : 0;
      set(g.skidFilter.frequency, k.onOffroad ? 300 : 1000 + f * 400 + k.driftBias * 150);
      set(g.skidFilter.Q, k.onOffroad ? 1 : 6);
      set(g.skidGain.gain, t.skidVolume * 2.5 * Math.max(skid, off), 0.04);

      const move = k.ext.moveCharge ?? 0;
      const lvl = k.driftDir !== 0 ? k.driftLevel : Math.max(0, Math.min(3, Math.round(k.ext.moveLevel ?? 0)));
      const frac = k.driftDir !== 0 ? k.chargeFrac : lvl >= 3 ? 1 : Math.min(1, Math.max(0, move * 3 - lvl));
      if (lvl > 0) {
        const type: OscillatorType = lvl === 1 ? 'sine' : lvl === 2 ? 'triangle' : 'sawtooth';
        if (g.hum.type !== type) g.hum.type = type;
        set(g.hum.frequency, TIER_HZ[lvl] * (1 + 0.15 * frac));
        set(g.humLfo.frequency, 5 + lvl * 6);
      }
      set(g.humGain.gain, lvl > 0 ? t.humVolume * (lvl === 3 ? 0.5 : 1) : 0, 0.04);

      set(g.windFilter.frequency, 300 + f * 900);
      set(g.windGain.gain, 0.02 * f * f + (boosting ? 0.04 : 0), 0.1);
      if (level !== t.masterVolume) {
        level = t.masterVolume;
        applyLevel();
      }
    },
    onEvent(e) {
      if (!g || muted || paused) return;
      g.moves?.onEvent(e);
      switch (e.type) {
        case 'chargeLevel':
          // One, two, three chimes for the three tiers.
          hiss('highpass', 3000, 2000, 1, 0.06, 0.05, 0.002);
          if (e.level === 1) arp('triangle', [740], 0, 0.3, 0.12);
          else if (e.level === 2) arp('triangle', [932, 1245], 0.09, 0.3, 0.12);
          else arp('triangle', [1109, 1480, 1865], 0.08, 0.4, 0.12);
          break;
        case 'boostStart':
          if (e.source === 'coin') break;
          hiss('bandpass', 300, 2600, 1.2, Math.min(1.2, 0.45 + e.value * 0.3), 0.3, 0.08);
          tone('sawtooth', 90, 220, 0.4, 0.05, 0, 0.04);
          break;
        case 'launch':
          arp('triangle', [659, 880, 1319], 0.06, 0.3, 0.08);
          break;
        case 'stall':
          for (let i = 0; i < 4; i++) hiss('lowpass', 600, 150, 2, 0.12, 0.25, 0.005, i * 0.16);
          break;
        case 'hop':
          if (e.level > 0 && e.source === 'none') {
            // Charge jump, sized to its tier.
            tone('triangle', 150, 520 + 160 * e.level, 0.3, 0.13);
            tone('sine', 80, 260 + 80 * e.level, 0.3, 0.2);
            hiss('bandpass', 500, 2200, 1, 0.4, 0.15, 0.05);
          } else if (e.level > 0) tone('triangle', 300, 560, 0.12, 0.08);
          else tone('sine', 180, 300, 0.09, 0.07);
          break;
        case 'trick':
          arp('sine', [1175, 1568, 1760], 0.05, 0.2, 0.09);
          break;
        case 'coin':
          // Glass marble clack with a short tonal tail.
          hiss('bandpass', 4200, 3600, 4, 0.04, 0.25, 0.001);
          tone('sine', 2489, 2480, 0.08, 0.07, 0, 0.001);
          tone('sine', 1661, 1661, 0.25, 0.07, 0.04);
          break;
        case 'land':
          thud(Math.min(1, e.value / 20) * 0.8);
          break;
        case 'wall':
          thud(Math.min(1, 0.3 + e.value / 25));
          hiss('bandpass', 1800, 900, 2, 0.15, 0.1, 0.003);
          break;
        case 'bump':
          tone('triangle', 220, 110, 0.14, 0.2);
          thud(0.25);
          break;
        case 'knocked':
          thud(1);
          tone('square', 500, 120, 0.5, 0.05);
          break;
        case 'recoverStart':
          horn(196, 0.28, 0);
          horn(147, 0.5, 0.34);
          break;
        case 'respawn':
          thud(0.15);
          break;
        default:
          // Event types added by move modules are ignored until given a sound.
          break;
      }
    },
    countdown(n) {
      if (!g || muted) return;
      if (n > 0) tone('triangle', 440, 440, 0.3, 0.2);
      else {
        tone('triangle', 880, 880, 0.8, 0.2);
        tone('sine', 1320, 1320, 0.7, 0.08);
      }
    },
    chime() {
      if (!g || muted) return;
      arp('triangle', [659, 784, 988], 0.09, 0.4, 0.1);
    },
    finish(won) {
      if (g && !muted) arp('triangle', won ? [523, 659, 784, 1047, 1319] : [523, 659, 784], 0.11, 0.6, 0.1);
    },
    setPaused(p) {
      paused = p;
      applyLevel();
    },
    setMuted(m) {
      muted = m;
      applyLevel();
    },
    dispose() {
      disposed = true;
      if (g) void g.ctx.close().catch(() => {});
      g = null;
    },
  };
}
