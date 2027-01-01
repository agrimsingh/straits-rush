import { tuning, type KartEvent, type KartState } from '../../../sim/kart';

/** One-shot voices borrowed from the stage audio. */
export interface Synth {
  tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay?: number, attack?: number): void;
  hiss(type: BiquadFilterType, f0: number, f1: number, q: number, dur: number, vol: number, attack?: number, delay?: number): void;
}

export interface MoveAudio {
  update(k: KartState, speedFrac: number): void;
  onEvent(e: KartEvent): void;
  /** Multiplier for the engine loop. */
  engine(k: KartState): number;
}

const waterOf = (k: KartState) => (k.mode === 'ground' ? (k.ext.waterBlend ?? (k.onWater ? 1 : 0)) : 0);

/** Continuous beds and cues for gliding, rails, wall rides, water and slipstream. */
export function createMoveAudio(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, sx: Synth): MoveAudio {
  const { tone, hiss } = sx;
  const bed = (type: BiquadFilterType, q: number, offset: number, wobble: number) => {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(out);
    const am = ctx.createGain();
    am.gain.value = 0.7;
    am.connect(g);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = wobble;
    const depth = ctx.createGain();
    depth.gain.value = 0.3;
    lfo.connect(depth).connect(am.gain);
    lfo.start();
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.connect(am);
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.connect(f);
    src.start(0, offset);
    return (level: number, hz: number, tc = 0.08) => {
      const now = ctx.currentTime;
      g.gain.setTargetAtTime(Math.max(0, level) * tuning.stage.moveVolume, now, tc);
      if (level > 0) f.frequency.setTargetAtTime(hz, now, tc);
    };
  };
  const glide = bed('bandpass', 0.7, 0.3, 3);
  const grind = bed('bandpass', 3, 1.1, 23);
  const grindLow = bed('bandpass', 6, 0.2, 9);
  const ride = bed('lowpass', 1.5, 0.5, 14);
  const wake = bed('lowpass', 0.6, 1.4, 1.7);
  const spray = bed('highpass', 0.7, 1.6, 5);
  const draft = bed('bandpass', 4, 0.9, 9);
  let lastWake = -10;

  return {
    engine: (k) => (k.mode === 'glide' ? 0.3 : k.mode === 'rail' ? 0.5 : 1 - 0.25 * waterOf(k)),
    update(k, f) {
      const bank = Math.min(1, Math.abs(k.ext.bodyRoll ?? 0));
      glide(k.mode === 'glide' ? 0.14 + 0.06 * bank + 0.1 * Math.max(0, f - 0.9) : 0, 250 + 450 * f + 200 * bank, 0.15);
      const rail = k.mode === 'rail';
      grind(rail ? 0.25 : 0, 2600 + 900 * f + 400 * (k.ext.moveLevel ?? 0), 0.03);
      grindLow(rail ? 0.3 : 0, 500 + 300 * f, 0.03);
      ride(k.mode === 'wall' ? 0.35 : 0, 450 + 500 * f, 0.04);
      const water = waterOf(k);
      const w = (k.ext.waterWake ?? (k.onWater ? Math.min(1, f) : 0)) * water;
      wake(0.03 * water + 0.14 * w, 700 + 1300 * w, 0.12);
      spray(0.025 * w, 3000, 0.12);
      draft(k.drafting ? 0.12 + 0.3 * k.draftCharge : 0, 500 + 1400 * k.draftCharge, 0.12);
    },
    onEvent(e) {
      switch (e.type) {
        case 'boostStart':
          if (e.source === 'pad') {
            tone('triangle', 587, 587, 0.2, 0.07);
            tone('triangle', 880, 880, 0.3, 0.07, 0.06);
          } else if (e.source === 'draft') [660, 990, 1320].forEach((f, i) => tone('sine', f, f, 0.4, 0.08, i * 0.07));
          break;
        case 'draftStart':
          if (ctx.currentTime - lastWake > 1) hiss('bandpass', 400, 900, 2, 0.4, 0.12, 0.12);
          lastWake = ctx.currentTime;
          break;
        case 'splash': {
          const m = Math.min(1, Math.max(0.1, e.value));
          hiss('lowpass', 5000, 500, 0.8, 0.3 + 0.6 * m, 0.08 + 0.3 * m, 0.01);
          hiss('highpass', 2500, 4000, 0.7, 0.2 + 0.4 * m, 0.03 + 0.06 * m, 0.03, 0.04);
          if (m > 0.3) tone('sine', 160, 60, 0.25, 0.25 * m);
          break;
        }
        case 'glideStart':
          // A sail unfurls and fills.
          for (let i = 0; i < 3; i++) hiss('bandpass', 700 + i * 200, 1100, 1, 0.07, 0.25, 0.01, i * 0.06);
          hiss('bandpass', 300, 900, 0.8, 0.6, 0.2, 0.15, 0.12);
          tone('sine', 587, 587, 0.4, 0.06);
          tone('sine', 880, 880, 0.5, 0.06, 0.1);
          break;
        case 'glideEnd':
          hiss('bandpass', 1000, 400, 1, 0.18, 0.15, 0.02);
          break;
        case 'railStart':
          tone('sine', 1320, 1300, 0.35, 0.07, 0, 0.002);
          tone('sine', 2217, 2200, 0.25, 0.04, 0, 0.002);
          tone('triangle', 196, 150, 0.12, 0.14);
          hiss('highpass', 3500, 2500, 1, 0.2, 0.1, 0.005);
          break;
        case 'railEnd':
          tone('sine', 990, e.level === 0 ? 880 : 1100, 0.15, 0.05);
          break;
        case 'wallRideStart':
          tone('sine', 140, 50, 0.22, 0.3);
          hiss('bandpass', 1200, 600, 1.5, 0.35, 0.2, 0.02);
          tone('triangle', 440, 440, 0.25, 0.06, 0.03);
          tone('triangle', 659, 659, 0.3, 0.06, 0.1);
          break;
        case 'wallRideEnd':
          if (e.level === 0) tone('triangle', 400, 200, 0.25, 0.06);
          break;
      }
    },
  };
}
