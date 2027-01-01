import { expect, it } from 'vitest';
import { MusicDirector } from './drive/music';
import { mergeBanks, type Cmd } from './mix/commands';
import { Mixer } from './mix/core';
import { toPcm } from './mix/dsp';

it('drops voices with non-finite values and keeps mixing', () => {
  const sr = 16000;
  const cue = { bus: 'sfx' as const, gain: 0, pri: 50, reverb: 0, samples: [{ file: 'a', dur: 0.5 }] };
  const m = new Mixer(sr, { bank: mergeBanks({ cues: { x: cue } }), maxVoices: 8 });
  m.addSample('a', toPcm([Float32Array.from({ length: sr / 2 }, (_, i) => Math.sin(i / 10) * 0.5)], sr));
  m.apply({ c: 'play', cue: 'x', pitch: NaN });
  m.apply({ c: 'loop', id: 'i', cue: 'x', rate: Infinity });
  m.apply({ c: 'play', cue: 'x' });
  const L = new Float32Array(sr / 4), R = new Float32Array(sr / 4);
  m.render(L, R);
  expect(L.every(Number.isFinite)).toBe(true);
  expect(Math.max(...L)).toBeGreaterThan(0.1);
});

it('plays the finish stinger when results arrive in the same frame', () => {
  const s = { file: 'm', dur: 4 };
  const bank = mergeBanks({ music: { t: { main: s, bpm: 120, beatsPerBar: 4, key: 60, scale: 'major', gain: 0 } }, stingers: { finishWin: s } });
  const d = new MusicDirector(bank, { track: 't', mode: 'race' });
  const out: Cmd[] = [];
  d.update(0.1, 'racing', [], out);
  d.update(0.1, 'racing', ['results'], out);
  d.finish(1, 1, true, out);
  expect(out.some((c) => c.c === 'stinger')).toBe(true);
});
