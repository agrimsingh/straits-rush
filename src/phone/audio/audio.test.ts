import { describe, expect, it } from 'vitest';
import { Driver } from '../../audio/drive/driver';
import { chaseListener, kframe, type AEvent } from '../../audio/drive/frame';
import { BANK, falloff, hzAt, spriteShift, transpose, type Clip, type Pieces } from './bank';
import { PhoneAudio } from './runtime';

const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
const node = () => ({ connect() {}, disconnect() {}, gain: param(), pan: param(), frequency: param(), Q: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), playbackRate: param(), start() {}, stop() {} });
function fakeContext() {
  const c: any = {
    state: 'suspended', currentTime: 0, sampleRate: 48000, destination: node(), started: 0,
    createGain: node, createDynamicsCompressor: node, createBiquadFilter: node, createStereoPanner: node,
    createBuffer: () => ({}),
    createBufferSource: () => ({ ...node(), start: () => { c.started++; } }),
    decodeAudioData: async () => ({ length: 22050 * 120, sampleRate: 22050, numberOfChannels: 1, getChannelData: () => new Float32Array(8000) }),
    resume: async () => { c.state = 'running'; c.onstatechange?.(); },
    suspend: async () => { c.state = 'suspended'; c.onstatechange?.(); },
    close: async () => { c.state = 'closed'; },
  };
  return c;
}
const flush = () => new Promise((r) => setTimeout(r, 5));

describe('phone audio', () => {
  it('unlocks on the first touch and suspends while hidden', async () => {
    const win = new EventTarget(), doc = Object.assign(new EventTarget(), { hidden: false }), ctx = fakeContext();
    const a = new PhoneAudio({ force: true, open: () => ctx, fetch: async () => new ArrayBuffer(8), win, doc });
    expect(a.unlocked).toBe(false);
    win.dispatchEvent(new Event('touchend'));
    expect(ctx.started).toBe(1);
    await flush();
    expect(a.unlocked).toBe(true);
    doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange'));
    expect(ctx.state).toBe('suspended');
    win.dispatchEvent(new Event('touchend'));
    expect(ctx.state).toBe('suspended');
    doc.hidden = false; doc.dispatchEvent(new Event('visibilitychange'));
    expect(ctx.state).toBe('running');
    a.dispose();
    expect(ctx.state).toBe('closed');
  });

  it('plays the essentials of a race', async () => {
    const ctx = fakeContext(), got: string[] = [];
    const a = new PhoneAudio({ force: true, open: () => ctx, fetch: async (f) => { got.push(f); return new ArrayBuffer(8); }, win: new EventTarget(), doc: Object.assign(new EventTarget(), { hidden: false }) });
    a.begin({ track: 'river-run', mode: 'race', karts: ['hauler', 'louvre'], items: true });
    await a.unlock(); await flush();
    expect(got).toEqual(expect.arrayContaining(['ui.mp3', 'drive.mp3', 'items.mp3', 'eng-hauler.mp3', 'm-river-run.bin']));
    expect(got).not.toContain('eng-louvre.mp3');
    const k = kframe(0, { s: 20, th: 1, dr: 1 }), r = kframe(1, { s: 20, th: 1, kart: 'louvre', p: [5, 0, 0] });
    const ev: AEvent[] = [{ e: 'go' }, { e: 'boost', k: 0, s: 'pad' }, { e: 'wall', k: 0, v: 15 }];
    a.frame({ dt: 0.05, ph: 'racing', L: [chaseListener(k)], K: [k, r], E: [], ev });
    await flush();
    const s = a.stats();
    expect(s.music).toBe('river-run');
    expect(s.streaming).toBe(true);
    expect(s.voices).toBeGreaterThan(3);
    expect(got.filter((f) => f.startsWith('m-'))).toHaveLength(1);
    a.end();
    expect(a.stats().voices).toBe(0);
    expect(a.state().music).toBe(null);
    a.dispose();
  });

  it('covers every essential cue and track', () => {
    for (const c of ['race.count', 'race.go', 'race.lap', 'drift.loop', 'drift.tier.1', 'boost.pad', 'boost.drift.1', 'pickup.get', 'hit.wall.heavy', 'hit.knock', 'ui.select', 'ui.back', 'takraw_ball.use']) expect(BANK.cues[c], c).toBeTruthy();
    for (const t of ['menu', 'results', 'marina-night', 'river-run', 'skyline-glide', 'supertree-loop', 'chinatown-sprint']) {
      const m = BANK.music[t].main as Pieces, last = m.cuts[m.cuts.length - 1];
      expect(last[2] + last[3]).toBeCloseTo(m.dur, 3);
    }
    for (const c of Object.values(BANK.cues)) { expect(c.bus).not.toBe('ambience'); expect((c.samples[0] as Clip).at).toBeGreaterThan(0); }
    const d = new Driver({ bank: BANK, scene: { track: 'marina-night', mode: 'race' } });
    const k = kframe(0);
    const cmds = d.step({ dt: 0.05, ph: 'countdown', L: [chaseListener(k)], K: [k], E: [], ev: [{ e: 'count', v: 3 }] });
    expect(cmds.some((c) => c.c === 'play' && c.cue === 'race.count')).toBe(true);
  });

  it('measures decoder delay and follows the mixer curves', () => {
    const d = new Float32Array(8000); d[Math.round(0.074 * 22050)] = 0.8;
    expect(spriteShift(d, 22050, 0.05)).toBeCloseTo(0.024, 3);
    expect(hzAt([{ rpm: 0, hz: 50 }, { rpm: 1, hz: 200 }], 0.5)).toBeCloseTo(100);
    expect(falloff(3, 60)).toBe(1); expect(falloff(60, 60)).toBe(0);
    expect(transpose(60, 62)).toBe(2);
  });
});
