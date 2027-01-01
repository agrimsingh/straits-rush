import { describe, expect, it } from 'vitest';
import { itemFamily } from '../drive/frame';
import { MusicDirector } from '../drive/music';
import { SimReader } from '../drive/adapt';
import { mergeBanks, type Cmd } from './commands';
import { Mixer } from './core';
import { Limiter, toPcm } from './dsp';

const ref = { file: 'a', dur: 0.5 };
const music = { main: ref, bpm: 120, beatsPerBar: 4, key: 60, scale: 'major' as const, gain: 0 };
function mk(final = true) {
  const m = new Mixer(8000, { bank: mergeBanks({ cues: { x: { bus: 'sfx', gain: 0, pri: 50, samples: [ref, ref] } }, engines: { e: { gain: 0, layers: [{ rpm: undefined as any, load: 'on', hz: 100, sample: ref }, { rpm: 0, load: 'on', hz: 100, sample: ref }] } }, music: { t: final ? { ...music, final: ref, finalKey: 62 } : music } }) });
  m.addSample('a', toPcm([Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i / 10) * 0.3)], 8000));
  return m;
}
describe('guards', () => {
  it('survives non-finite input', () => {
    const m = mk(), L = new Float32Array(800), R = new Float32Array(800);
    for (const bad of [NaN, Infinity, -Infinity]) {
      const cmds: any[] = [{ c: 'play', cue: 'x', pitch: bad, delay: bad }, { c: 'loop', id: 'l', cue: 'x', rate: bad, level: bad }, { c: 'loop', id: 'p', cue: 'x', pos: [bad, 0, 0] },
        { c: 'engine', id: 'e', eng: 'e', rpm: bad, load: bad }, { c: 'engine', id: 'f', eng: 'e', rpm: 0.5, load: bad, lift: bad }, { c: 'music', id: 't', offset: bad }, { c: 'listen', l: [{ pos: [bad, 0, 0], fwd: [0, 0, 1], vel: [0, 0, 0] }] }];
      for (const c of cmds) m.apply(c);
      m.render(L, R);
      expect(L.every(Number.isFinite)).toBe(true);
    }
  });
  it('isolates listener errors and odd ids', () => {
    let fn: any;
    new SimReader({ services: {}, karts: [], on: (f: any) => { fn = f; return () => {}; } });
    expect(() => fn({ get type() { throw new Error('x'); } })).not.toThrow();
    expect(itemFamily({} as any)).toBe('');
  });
  it('follows the final-lap key', () => {
    const a = mk(), b = mk(false);
    a.apply({ c: 'music', id: 't', seg: 'final' }); b.apply({ c: 'music', id: 't', seg: 'final' });
    expect([a.musicKey, b.musicKey]).toEqual([62, 61]);
  });
  it('leaves no silent gap without stingers', () => {
    const d = new MusicDirector(mergeBanks({ music: { t: music } }), { track: 't' }), out: Cmd[] = [];
    d.update(0.1, 'racing', [], out); d.finalLap(out); d.finish(1, 12, true, out);
    expect(out.some((c) => c.c === 'music' && c.id === null)).toBe(false);
    expect(out.at(-1)).toMatchObject({ seg: 'final', level: 0.4 });
  });
  it('starts the limiter at unity', () => {
    const l = new Limiter(8000), L = new Float32Array(400).fill(0.5), R = L.slice();
    l.process(L, R, 400); expect(L[200]).toBeCloseTo(0.5);
  });
});
