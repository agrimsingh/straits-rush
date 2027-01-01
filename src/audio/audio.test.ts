import { beforeAll, describe, expect, it } from 'vitest';
import cuesMd from '../../tools/audio/common/CUES.md?raw';
import type { CueDef, SoundBank } from './bank';
import type { AmbienceMap } from './ambience/types';
import { adaptKart, SimReader, simScene } from './drive/adapt';
import { hourWeight } from './drive/ambience';
import { Driver } from './drive/driver';
import { chaseListener, itemFamily, kframe, type AEvent, type AFrame, type KFrame } from './drive/frame';
import { Recorder, makeSource } from './drive/timeline';
import { audioFlags } from './live/flags';
import { mergeBanks, resolveMusic, type Cmd, type FullBank } from './mix/commands';
import { Mixer } from './mix/core';
import { toPcm } from './mix/dsp';
import { RaceSim } from '../sim/sim';
import { createFallbackController } from '../sim/fallback/controller';
import { createFallbackTrack } from '../sim/fallback/track';
import { greybox } from '../sim/fallback/greybox';
import { fallbackAi, fallbackItems, fallbackRace } from '../sim/fallback/hooks';

const SR = 16000;
const sine = (sec = 0.5, hz = 200, amp = 0.5, pad = 0) => {
  const a = new Float32Array(Math.round(sec * SR));
  for (let i = pad; i < a.length; i++) a[i] = Math.sin((2 * Math.PI * hz * i) / SR) * amp;
  return a;
};
const cue = (file: string, o: Partial<CueDef> = {}): CueDef => ({ bus: 'sfx', gain: 0, pri: 50, reverb: 0, samples: [{ file, dur: 0.5 }], ...o });
const run = (m: Mixer, sec: number) => {
  const L = new Float32Array(Math.round(sec * SR)), R = new Float32Array(L.length);
  m.render(L, R);
  const e = (a: Float32Array) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
  return { L, R, l: e(L), r: e(R) };
};
function mixer(b: SoundBank, maxVoices = 8) {
  const m = new Mixer(SR, { bank: mergeBanks(b), maxVoices });
  for (const f of ['a', 'b', 'c', 'm', 'f', 'o']) m.addSample(f, toPcm([sine(0.5, f === 'a' ? 200 : 300)], SR));
  return m;
}

describe('mixer', () => {
  it('plays and ends one-shots, ignores unknown cues', () => {
    const m = mixer({ cues: { x: cue('a') } });
    m.apply({ c: 'play', cue: 'nope' });
    m.apply({ c: 'play', cue: 'x' });
    expect(run(m, 0.4).l).toBeGreaterThan(0.25);
    run(m, 0.2);
    expect(m.activeVoices).toBe(0);
  });
  it('trims decoder lead-in', () => {
    expect(toPcm([sine(0.3, 200, 0.5, 400)], SR).lead).toBeGreaterThan(370);
  });
  it('loops seamlessly between loop points', () => {
    const m = mixer({ cues: { l: cue('lp', { samples: [{ file: 'lp', dur: 0.2, loopStart: 0.1, loopEnd: 0.3 }] }), w: cue('a') } });
    m.addSample('lp', toPcm([sine(0.4)], SR));
    for (const c of ['l', 'w']) {
      m.apply({ c: 'reset', fade: 0.01 }); run(m, 0.05);
      m.apply({ c: 'loop', id: 'i', cue: c, fade: 0.01 });
      run(m, 0.1);
      const { L, l } = run(m, 1.2);
      expect(l).toBeGreaterThan(0.3);
      let jump = 0; for (let i = 1; i < L.length; i++) jump = Math.max(jump, Math.abs(L[i] - L[i - 1]));
      expect(jump).toBeLessThan(0.06);
    }
  });
  it('starts loops whose sample arrives late', () => {
    const m = mixer({ cues: { l: cue('late') } });
    m.apply({ c: 'loop', id: 'i', cue: 'l' }); run(m, 0.1);
    m.addSample('late', toPcm([sine()], SR)); run(m, 0.3);
    expect(m.activeVoices).toBe(1);
  });
  it('enforces cooldowns, limits and priority', () => {
    const m = mixer({ cues: { c: cue('a', { cooldown: 1 }), lo: cue('a', { pri: 10 }), hi: cue('a', { pri: 90 }) } }, 3);
    m.apply({ c: 'play', cue: 'c' }); m.apply({ c: 'play', cue: 'c' });
    expect(m.activeVoices).toBe(1);
    for (let i = 0; i < 5; i++) m.apply({ c: 'play', cue: 'hi' });
    expect(m.activeVoices).toBe(3);
    m.apply({ c: 'play', cue: 'lo' });
    expect(m.activeVoices).toBe(3); expect(m.dropped).toBe(2);
  });
  it('does not repeat variations', () => {
    const m = mixer({ cues: { v: cue('a', { samples: [{ file: 'a', dur: 0.5 }, { file: 'none', dur: 0.5 }] }) } });
    let last = 0, prevPlays: boolean | null = null;
    for (let i = 0; i < 6; i++) {
      run(m, 0.6); m.apply({ c: 'play', cue: 'v' });
      const p = m.activeVoices > 0; if (p) last++;
      if (prevPlays !== null) expect(p).not.toBe(prevPlays);
      prevPlays = p;
    }
    expect(last).toBe(3);
  });
  it('scales buses and limits peaks', () => {
    const m = mixer({ cues: { x: cue('a', { gain: 12 }) } });
    m.apply({ c: 'play', cue: 'x' });
    expect(Math.max(...run(m, 0.3).L)).toBeLessThanOrEqual(0.9);
    m.apply({ c: 'vol', bus: 'sfx', v: 0 }); run(m, 0.1);
    expect(run(m, 0.05).l).toBeLessThan(0.01);
  });
  it('pans and attenuates by position', () => {
    const level = (x: number) => { const m = mixer({ cues: { x: cue('a') } }); m.apply({ c: 'play', cue: 'x', pos: [x, 0, -2] }); return run(m, 0.3); };
    const near = level(5), far = level(40);
    expect(near.r).toBeGreaterThan(near.l * 2);
    expect(far.r).toBeLessThan(near.r * 0.5);
    expect(level(500).r).toBe(0);
  });
  it('ducks music and keeps stingers audible', () => {
    const m = mixer({ music: { t: { main: { file: 'm', dur: 0.5 }, bpm: 120, beatsPerBar: 4, key: 62, scale: 'major', gain: 0 } }, stingers: { intro: { file: 'a', dur: 0.5 } } });
    m.apply({ c: 'music', id: 't', fade: 0 });
    const a = run(m, 0.3).l;
    m.apply({ c: 'duck', db: 12, dur: 1 }); run(m, 0.3);
    expect(run(m, 0.3).l).toBeLessThan(a * 0.4);
    m.apply({ c: 'stinger', id: 'intro' });
    expect(run(m, 0.2).l).toBeGreaterThan(a * 0.8);
  });
  it('renders engine layers and reverb tails without NaN', () => {
    const L = (rpm: number, load: 'on' | 'off') => ({ rpm, load, hz: 50 + rpm * 100, sample: { file: 'a', dur: 0.5 } });
    const m = mixer({ engines: { quayside: { gain: -6, layers: [L(0, 'on'), L(1, 'on'), L(0, 'off'), L(1, 'off')] } } });
    m.apply({ c: 'zone', decay: 2, wet: 0.5, pre: 0.02, damp: 0.4 });
    for (let i = 0; i <= 10; i++) { m.apply({ c: 'engine', id: 'e', eng: 'other', rpm: i / 10, load: (i % 3) / 2 }); expect(run(m, 0.1).l).toBeGreaterThan(0.01); }
    m.apply({ c: 'stop', id: 'e', fade: 0.02 }); run(m, 0.05);
    expect(run(m, 0.2).l).toBeGreaterThan(1e-4);
  });
});

const vehicle = cuesMd.split('## items')[0];
const NAMES = [...new Set([
  ...[...vehicle.matchAll(/\b([a-z]+(?:\.[a-z0-9]+)+)/g)].map((x) => x[1]),
  ...[...cuesMd.split('## items')[1].split('## ambience')[0].matchAll(/(?<![>.\w])([a-z_]+\.[a-z_.]+)/g)].map((x) => x[1]),
  ...['homing_kite', 'kopi_boost', 'showtime', 'chope_lane'].flatMap((i) => ['use', 'loop', 'hit', 'warn', 'end', 'block'].map((s) => `${i}.${s}`)),
])];
let bank: FullBank;
beforeAll(() => {
  const ref = { file: 'a', dur: 1 };
  bank = mergeBanks({
    cues: Object.fromEntries([...NAMES, 'amb.day', 'amb.night', 'amb.e', 'amb.r'].map((n) => [n, cue('a')])),
    engines: { quayside: { gain: 0, layers: [{ rpm: 0, load: 'on', hz: 60, sample: ref }] }, hauler: { gain: 0, layers: [{ rpm: 0, load: 'on', hz: 60, sample: ref }] } },
    music: { 'marina-night': { main: ref, final: ref, overlay: ref, bpm: 120, beatsPerBar: 4, key: 60, scale: 'major', gain: 0 }, menu: { main: ref, bpm: 100, beatsPerBar: 4, key: 60, scale: 'major', gain: 0 } },
    stingers: { finalLap: { file: 's', dur: 2 }, finishWin: { file: 's', dur: 2 } },
  });
});
const me = (o: Partial<KFrame> = {}) => kframe(0, { s: 25, v: [0, 0, -25], th: 1, ...o });
const fr = (K: KFrame[], ev: AEvent[] = [], o: Partial<AFrame> = {}): AFrame => ({ dt: 0.1, ph: 'racing', L: [chaseListener(K[0])], K, E: [], ev, ...o });
const drv = (track = 'greybox', ambience?: AmbienceMap) => new Driver({ bank, scene: { track, seed: 3 }, ambience });
const used = (c: Cmd[]) => c.flatMap((x) => (x.c === 'play' || x.c === 'loop' ? [x.cue] : []));

describe('driver', () => {
  it('reaches every vehicle cue', () => {
    const seen = new Set<string>();
    const go = (frames: AFrame[]) => { const d = drv(); for (const f of frames) used(d.step(f)).forEach((c) => seen.add(c)); };
    const st = (o: Partial<KFrame>) => go([fr([me(o)]), fr([me(o)])]);
    for (const surf of ['asphalt', 'kerb', 'grass', 'dirt', 'sand']) st({ surf, bo: 1, draft: 0.8, wall: 1, spin: 1, br: 1 });
    for (let dr = 0; dr <= 3; dr++) st({ dr });
    for (const m of ['water', 'rail', 'wall', 'glide', 'recover'] as const) { st({ m, dr: 1 }); st({ m, s: 0 }); }
    const E = (e: string, x: Partial<AEvent> = {}, o: Partial<KFrame> = {}) => go([fr([me(o)]), fr([me(o)], [{ e, k: 0, ...x }])]);
    for (const e of ['hop', 'drift', 'boostEnd', 'trick', 'takeoff', 'draft', 'stall', 'launch', 'knock', 'splash', 'respawn', 'rescue', 'glide.on', 'glide.off', 'rail.on', 'rail.off', 'wallride.on', 'wallride.off']) E(e);
    for (let l = 1; l <= 3; l++) { E('tier', { l }); E('boost', { s: 'drift', l }); }
    for (const s of ['pad', 'item', 'trick', 'slipstream', 'other']) E('boost', { s });
    for (const v of [5, 20]) { E('wall', { v }); E('bump', { v, o: 1 }); E('land', { v, o: 1 }); }
    E('land', { v: 3, o: 0.2 }); E('land', { v: 9, o: 1, t: 'water' });
    E('hop', {}, { m: 'water' }); E('surface', { s: 'water', t: 'asphalt' }); E('surface', { s: 'asphalt', t: 'water' });
    go([...Array.from({ length: 40 }, (_, i) => fr([me({ s: i * 0.7 })])), fr([me({ s: 27, th: 0 })])]);
    const want = NAMES.filter((n) => vehicle.includes(n) && !n.endsWith('.md'));
    expect(want.length).toBeGreaterThan(50);
    expect(want.filter((n) => !seen.has(n))).toEqual([]);
  });
  it('revs in the air and on the grid', () => {
    const d = drv();
    for (let i = 0; i < 10; i++) d.step(fr([me({ s: 0, grid: 1 })], [], { ph: 'countdown' }));
    expect(d.engineOf(0)!.rpm).toBeGreaterThan(0.5);
    const g = drv(), a = drv();
    for (let i = 0; i < 10; i++) { g.step(fr([me({ s: 16 })])); a.step(fr([me({ s: 16, m: 'air', air: 1 })])); }
    expect(a.engineOf(0)!.rpm).toBeGreaterThan(g.engineOf(0)!.rpm);
  });
  it('voices only the nearest rivals, positionally, with their own engine', () => {
    const K = [me({ kart: 'hauler' }), ...Array.from({ length: 10 }, (_, i) => kframe(i + 1, { p: [5 + i, 0, 0], s: 20 }))];
    const eng = drv().step(fr(K)).filter((c): c is Extract<Cmd, { c: 'engine' }> => c.c === 'engine');
    expect(eng).toHaveLength(5);
    expect(eng[0].eng).toBe('hauler'); expect(eng[0].pos).toBeUndefined();
    expect(eng.slice(1).every((c) => c.pos && c.lod)).toBe(true);
  });
  it('maps item variants, entity loops and threats', () => {
    expect(['kopi_x3', 'takraw_x3', 'kite_x3', 'durian_x3'].map(itemFamily)).toEqual(['kopi_boost', 'takraw_ball', 'homing_kite', 'durian_trap']);
    const k = adaptKart({ id: 0, pos: { x: 0, y: 0, z: 0 }, speed: 20 }, { racer: { entrant: { kart: 'hauler' } }, items: { slots: [{ roll: 1 }], effects: [{ kind: 'invincible', item: 'showtime' }], threats: [{ item: 'homing_kite', eta: 1, bearing: 1 }] } });
    expect(k.kart).toBe('hauler');
    const c = drv().step(fr([k], [{ e: 'i.used', k: 0, s: 'kopi_x3' }], { E: [{ id: 4, item: 'homing_kite', kind: 'seeker', ph: 'chase', t: 0, p: [0, 0, 10], v: [0, 0, 0], own: 1, tgt: 0 }] }));
    expect(used(c)).toEqual(expect.arrayContaining(['kopi_boost.use', 'pickup.roll', 'homing_kite.loop', 'homing_kite.warn']));
    expect(c).toContainEqual({ c: 'overlay', on: true });
  });
  it('runs the final-lap transition once in split screen', () => {
    const d = drv('unknown'), K = [me(), me({ id: 1 })], L = K.map(chaseListener);
    const all: Cmd[] = [];
    all.push(...d.step(fr(K, [], { L, ph: 'countdown' })));
    all.push(...d.step(fr(K, [{ e: 'go' }], { L })));
    all.push(...d.step(fr(K, [{ e: 'lap', k: 0 }, { e: 'final', k: 0 }, { e: 'final', k: 1 }], { L })));
    for (let i = 0; i < 40; i++) all.push(...d.step(fr(K, [], { L })));
    expect(all.filter((c) => c.c === 'stinger')).toHaveLength(1);
    expect(used(all)).not.toContain('race.lap');
    const segs = all.flatMap((c) => (c.c === 'music' && c.id && c.level === undefined ? [`${c.id}:${c.seg}`] : []));
    expect(segs).toEqual(['marina-night:main', 'marina-night:final']);
    all.push(...d.step(fr(K, [{ e: 'finish', k: 0, v: 1 }], { L })));
    expect(all).toContainEqual({ c: 'stinger', id: 'finishWin' });
    expect(resolveMusic(bank, 'menu')).toBe('menu');
  });
  it('places ambience by hour, rain and distance', () => {
    expect(hourWeight([20, 6], 2)).toBe(1); expect(hourWeight([20, 6], 12)).toBe(0);
    const ac = { decay: 1, wet: 0.2, preDelay: 0, damp: 0.5, exteriorCut: 20000 };
    const map = { beds: [{ cue: 'amb.day', hours: [7, 19] }, { cue: 'amb.night', hours: [19, 7] }], defaults: {}, rain: [{ cue: 'amb.r', peakAt: 1, width: 0.8 }],
      zones: { open: ac, tunnel: { ...ac, decay: 3, exteriorCut: 800 } },
      emitters: Array.from({ length: 12 }, (_, i) => ({ id: `e${i}`, cue: 'amb.e', x: i, y: 0, z: 0, radius: 20, fade: 10, zone: i ? undefined : 'tunnel' })) } as unknown as AmbienceMap;
    const c = drv('greybox', map).step(fr([me()], [], { hour: 22, rain: 1 }));
    const u = used(c);
    expect(u).toContain('amb.night'); expect(u).not.toContain('amb.day'); expect(u).toContain('amb.r');
    expect(u.filter((x) => x === 'amb.e')).toHaveLength(1);
    expect(c.find((x) => x.c === 'zone')).toMatchObject({ decay: 3 });
  });
  it('is deterministic over a race and round-trips a recording', () => {
    const once = () => {
      const sim = new RaceSim(createFallbackTrack(greybox), createFallbackController(), [fallbackRace, fallbackAi, fallbackItems], { seed: 2, racers: Array.from({ length: 4 }, () => ({ kind: 'ai' as const })) });
      const r = new SimReader(sim), rec = new Recorder(), d = new Driver({ bank, scene: simScene(sim) }), out: Cmd[] = [];
      rec.begin(simScene(sim));
      for (let i = 0; i < 240; i++) { for (let j = 0; j < 4; j++) sim.step(); const f = r.read(); const F = { dt: 1 / 30, ...f, L: [chaseListener(f.K[0])] }; F.L[0] = JSON.parse(JSON.stringify(F.L[0])); rec.frame(F); out.push(...d.step(F)); }
      return { out, tl: rec.timeline() };
    };
    const a = once();
    expect(used(a.out)).toEqual(expect.arrayContaining(['race.count', 'race.go']));
    const replay = makeSource(bank, undefined, JSON.parse(JSON.stringify(a.tl))).until(100);
    expect(used(replay).filter((c) => /^race\.(count|go)/.test(c))).toEqual(used(a.out).filter((c) => /^race\.(count|go)/.test(c)));
    expect(once().out).toEqual(a.out);
  });
  it('plays cue sheets', () => {
    const s = makeSource(bank, undefined, null, { duration: 2, cues: [{ t: 1, cue: 'race.go' }], music: [{ t: 0, id: 'x' }], listener: [{ t: 0, pos: [0, 0, 0] }, { t: 2, pos: [20, 0, 0] }] });
    const a = s.until(0.5), b = s.until(1.1);
    expect(used(a)).toEqual([]); expect(used(b)).toEqual(['race.go']);
    expect(a[0].c).toBe('listen');
  });
});

describe('flags', () => {
  it('stays inert in capture and automation', () => {
    expect(audioFlags('', false).mode).toBe('live');
    for (const q of ['manual=1', 'capture=1', 'mute=1']) expect(audioFlags(q, false).mode).toBe('off');
    expect(audioFlags('', true).mode).toBe('off');
    expect(audioFlags('audio=1', true).mode).toBe('live');
    expect(audioFlags('manual=1&audiorec=1', true).mode).toBe('record');
  });
});
