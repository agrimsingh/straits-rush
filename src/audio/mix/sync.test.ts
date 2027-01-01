import { describe, expect, it } from 'vitest';
import { engineState, stepEngine } from '../drive/engine';
import { kframe } from '../drive/frame';
import { mergeBanks } from './commands';
import { Mixer } from './core';
import { toPcm } from './dsp';
import { align, cycleOf, mixGains } from './sync';

const SR = 16000;
const tone = (hz: number, ph: number) => toPcm([Float32Array.from({ length: SR }, (_, i) => { const a = (2 * Math.PI * hz * i) / SR + ph; return 0.2 * Math.sin(a) + 0.05 * Math.sin(2 * a); })], SR);
const ref = (file: string) => ({ file, dur: 1 });

describe('engine sync', () => {
  it('finds the phase offset between cycles', () => {
    const a = cycleOf(tone(100, 0), ref('a'), 100)!, b = cycleOf(tone(140, 1), ref('b'), 140)!;
    const r = align(a.shape, b.shape);
    expect(r.corr).toBeGreaterThan(0.98);
    expect(r.shift).toBeCloseTo(1 - 1 / (2 * Math.PI), 1);
    const [x, y] = mixGains(0.5, 1); expect(x + y).toBeCloseTo(1);
  });
  it('holds level through a crossfade whatever the authored phase', () => {
    const level = (ph: number) => {
      const m = new Mixer(SR, { stems: true, bank: mergeBanks({ engines: { quayside: { gain: 0, layers: [{ rpm: 0.5, load: 'on', hz: 100, sample: ref('a') }, { rpm: 0.75, load: 'on', hz: 140, sample: ref('b') }] } } }) });
      m.addSample('a', tone(100, 0)); m.addSample('b', tone(140, ph));
      const L = new Float32Array(800), R = new Float32Array(800);
      for (let i = 0; i < 6; i++) { m.apply({ c: 'engine', id: 'e', eng: 'quayside', rpm: 0.5 + i * 0.025, load: 1 }); m.render(L, R); }
      m.render(L, R); m.render(L, R);
      return Math.sqrt(m.stems![1][0].reduce((s, v) => s + v * v, 0) / 800);
    };
    const ls = [0, 1.5, 3.14, 4.7].map(level);
    expect(20 * Math.log10(Math.max(...ls) / Math.min(...ls))).toBeLessThan(0.7);
    expect(ls[0]).toBeGreaterThan(0.12); expect(ls[0]).toBeLessThan(0.16);
  });
  it('raises revs clearly on boost', () => {
    const e = engineState(), k = kframe(0, { s: 28, top: 28, th: 1 });
    for (let i = 0; i < 30; i++) stepEngine(e, k, 1 / 30);
    const cruise = e.rpm;
    for (let i = 0; i < 10; i++) stepEngine(e, { ...k, s: 31, bo: 0.5 }, 1 / 30);
    expect(e.rpm - cruise).toBeGreaterThan(0.15);
    expect(e.lift).toBeGreaterThan(1.03);
    for (let i = 0; i < 30; i++) stepEngine(e, { ...k, s: 28 * 1.13, bo: 0.5 }, 1 / 30);
    const small = e.rpm;
    for (let i = 0; i < 30; i++) stepEngine(e, { ...k, s: 28 * 1.25, bo: 0.5 }, 1 / 30);
    expect(e.rpm - small).toBeGreaterThan(0.05);
  });
});
