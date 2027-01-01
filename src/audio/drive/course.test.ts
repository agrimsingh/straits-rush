import { describe, expect, it } from 'vitest';
import { EventBus } from '../../core/events';
import { createRace } from '../../sim/registry';
import { AMBIENCE } from '../ambience/map';
import type { AmbienceMap } from '../ambience/types';
import type { CueDef, MusicDef } from '../bank';
import { CityBridge } from '../live/city';
import { sceneNeeds } from '../live/plan';
import { mergeBanks, type Cmd, type V3 } from '../mix/commands';
import { Mixer } from '../mix/core';
import { toPcm } from '../mix/dsp';
import { SimReader, simScene } from './adapt';
import { rideOf, venueOf } from './city';
import { courseMap, courseMusic, courseOf } from './course';
import { Driver } from './driver';
import type { AFrame } from './frame';

const ref = { file: 'a', dur: 1 };
const cue = (o: Partial<CueDef> = {}): CueDef => ({ bus: 'ambience', gain: 0, pri: 50, samples: [ref], ...o });
const mus = (o: Partial<MusicDef> = {}): MusicDef => ({ main: ref, bpm: 120, beatsPerBar: 4, key: 60, scale: 'major', gain: 0, ...o });
const CUES = ['city.day', 'city.night', 'city.hall', 'city.tunnel', 'city.sky', 'city.plane', 'bird.canopy', 'bird.park', 'nature.night', 'crowd.spectators', 'crowd.cheer', 'crowd.murmur', 'water.river', 'water.bay', 'water.fountain', 'mrt.platform', 'mrt.chime', 'mrt.gate', 'mobile.car', 'mobile.train'];
const bank = mergeBanks({
  cues: { ...Object.fromEntries(CUES.map((c) => [`amb.${c}`, cue({ maxVoices: 2 })])), 'step.default': cue({ bus: 'sfx' }), 'ui.select': cue({ bus: 'ui' }), 'water.enter': cue({ bus: 'sfx' }) },
  music: Object.fromEntries(['marina-night', 'supertree-loop', 'river-run', 'chinatown-sprint', 'skyline-glide', 'roam'].map((k) => [k, mus()])),
});
const ac = { decay: 1, wet: 0.2, preDelay: 0, damp: 0.5, exteriorCut: 20000 };
const map = (emitters: any[] = []) => ({ beds: [{ cue: 'amb.city.day', tracks: ['roam'] }], emitters: emitters.map((e, i) => ({ id: `e${i}`, x: 0, y: 0, z: 0, radius: 20, fade: 40, ...e })), zones: { open: ac }, rain: [], defaults: {} }) as unknown as AmbienceMap;
const track = (id: string, o: any = {}, at = 0) => ({ id, name: id, layout: 'circuit', laps: 3, inCity: true, env: { timeOfDay: 14 }, main: { id: 'main', points: Array.from({ length: 80 }, (_, i) => ({ x: at + 300 * Math.cos(i / 12.7), y: 4, z: 3000 + 300 * Math.sin(i / 12.7), width: 16, surface: i > 20 && i < 45 ? 'water' : 'asphalt', tags: i > 50 && i < 58 ? ['tunnel'] : [] })) }, ...o });
const fr = (o: Partial<AFrame> = {}, pos: V3 = [0, 0, 0], vel: V3 = [0, 0, 0]): AFrame => ({ dt: 0.1, ph: 'free', L: [{ k: -1, pos, fwd: [0, 0, -1], vel }], K: [], E: [], ev: [], hour: 12, ...o });
const used = (c: Cmd[]) => c.flatMap((x) => (x.c === 'play' || x.c === 'loop' ? [x.cue] : []));

describe('unknown tracks', () => {
  it('borrows music by mood', () => {
    const dry = (id: string, o: any = {}) => { const t = track(id, o); t.main.points.forEach((p: any) => (p.surface = 'asphalt')); return courseMusic(bank, id, courseOf(t)); };
    expect(courseMusic(bank, 'x', courseOf(track('x')))).toBe('river-run');
    expect(dry('kampong-glam')).toBe('chinatown-sprint');
    expect(dry('botanic-dash')).toBe('supertree-loop');
    expect(dry('rooftop-run')).toBe('skyline-glide');
    expect(dry('q', { env: { timeOfDay: 22 } })).toBe('marina-night');
    expect(dry('q', { music: 'river-run' })).toBe('river-run');
    expect(dry('q', { params: { audio: { mood: 'garden' } } })).toBe('supertree-loop');
    expect(courseMusic(mergeBanks(bank, { music: { extra: mus({ mood: 'river' }) } }), 'x', courseOf(track('x')))).toBe('extra');
  });
  it('generates ambience when the map does not cover the course', () => {
    const c = courseOf(track('x'))!;
    const m = courseMap(map(), 'x', c)!;
    expect(m.beds.map((b) => b.cue)).toContain('amb.city.day');
    expect(m.emitters.map((e) => e.cue)).toEqual(expect.arrayContaining(['amb.crowd.spectators', 'amb.crowd.cheer', 'amb.water.river']));
    expect(m.emitters.some((e) => e.zone === 'tunnel')).toBe(true);
    const own = map([{ cue: 'amb.city.hall', x: 300, z: 3000, tracks: ['x'] }]);
    expect(courseMap(own, 'x', c)).toBe(own);
    expect(courseMap(own, 'x', courseOf(track('x', {}, 5000)))).not.toBe(own);
    const d = new Driver({ bank, ambience: map(), scene: { track: 'x', course: c } });
    expect(used(d.step(fr({ ph: 'racing' }, [300, 5, 3000])))).toEqual(expect.arrayContaining(['amb.city.day', 'amb.crowd.spectators']));
  });
  it('keeps hand-dressed courses and signals loading progress', () => {
    const sim: any = createRace({ track: 'river-run', config: { seed: '1' } as any });
    expect(courseMap(AMBIENCE, 'river-run', simScene(sim).course)).toBe(AMBIENCE);
    const r = new SimReader(sim);
    expect(r.read().ev).toContainEqual({ e: 'warm', v: 0 });
    sim.karts[0].progress.distance = sim.services.race.totalDist * 0.3;
    expect(r.read().ev).toContainEqual({ e: 'warm', v: 1 });
  });
  it('plays roam music lower', () => {
    expect(new Driver({ bank, scene: { track: 'city', mode: 'freeroam' } }).step(fr())).toContainEqual(expect.objectContaining({ c: 'music', id: 'roam', level: 0.42 }));
  });
});

describe('venues and fixes', () => {
  it('classifies venues and rides', () => {
    expect(['national-gallery', 'the-shoppes', 'flower-dome', 'cloud-forest', 'maxwell', 'st-andrews', 'buddha-tooth', 'some-cafe', 'esplanade-theatre', 'zzz'].map((v) => venueOf(v)))
      .toEqual(['museum', 'mall', 'conservatory', 'waterfall', 'hawker', 'worship', 'worship', 'cafe', 'arena', 'hall']);
    expect(venueOf('x', 'mall', 'arena')).toBe('arena');
    expect([rideOf('bumboat-1'), rideOf('singapore-flyer'), rideOf('lift')]).toEqual(['boat', 'flyer', '']);
  });
  it('reads tags and tells concourse from platform', () => {
    const bus = new EventBus<any>(), svc = new Map<string, any>();
    const b = new CityBridge({ get: (n) => svc.get(n), on: (t, f) => bus.on(t, f) }, () => {});
    svc.set('interiors', { current: () => 'v', list: () => [{ id: 'v', kind: 'x', audio: { kind: 'museum', zone: 'tunnel' } }] });
    expect(b.sample([0, 0, 0], 1, false)).toMatchObject({ venue: 'museum', zone: 'tunnel' });
    svc.clear();
    svc.set('explore', { active: true, mode: 'ride', player: () => ({ pos: { x: 0, y: 50, z: 0 }, vel: { x: 0, y: 1, z: 0 } }), rideT: { id: 'flyer-capsule' } });
    expect(b.sample([0, 50, 0], 1, false)?.rideKind).toBe('flyer');
    svc.clear();
    svc.set('transit', { where: () => ({ station: 's', level: 'B1' }), trains: () => [{ id: 't', pos: { x: 0, y: -20, z: 0 }, speed: 5 }] });
    expect(b.sample([0, -10, 0], 1, false)?.concourse).toBe(1);
    expect(b.sample([0, -19, 0], 1, false)?.concourse).toBeUndefined();
  });
  it('uses new cues and falls back without them', () => {
    const more = mergeBanks(bank, { cues: { 'amb.room.museum': cue(), 'amb.mrt.cabin': cue(), 'amb.ride.flyer': cue(), 'step.wood': cue(), 'ui.interact': cue() } });
    const go = (bk: typeof bank, o: Partial<AFrame>) => used(new Driver({ bank: bk, scene: { track: 'roam' } }).step(fr(o)));
    const ev = [{ e: 'c.step', s: 'timber' }, { e: 'c.interact' }];
    expect(go(more, { city: { venue: 'museum' }, ev })).toEqual(['step.wood', 'ui.interact', 'amb.room.museum']);
    expect(go(bank, { city: { venue: 'museum' }, ev })).toEqual(['step.default', 'ui.select', 'amb.city.hall']);
    expect(go(more, { city: { mrt: 'train', rideKind: 'train', ride: 10 } })).toEqual(['amb.mrt.cabin']);
    expect(go(bank, { city: { rideKind: 'flyer' } })).toEqual(['amb.city.sky']);
  });
  it('maps footstep surfaces', () => {
    const bk = mergeBanks(bank, { cues: { 'step.grass': cue(), 'step.indoor': cue() } });
    const d = new Driver({ bank: bk, scene: { track: 'roam' } });
    const got = ['dirt', 'tile', 'marble', 'stone'].flatMap((s) => used(d.step(fr({ dt: 0.25, ev: [{ e: 'c.step', s }] }))));
    expect(got).toEqual(['step.grass', 'step.indoor', 'step.indoor', 'step.indoor']);
  });
  it('caps city loops, shares beds and isolates stations', () => {
    const d = () => new Driver({ bank, ambience: map([{ cue: 'amb.city.hall', x: 40 }, { cue: 'amb.city.plane', onEnter: true }, { cue: 'amb.mrt.chime', onEnter: true }]), scene: { track: 'roam' } });
    expect(used(d().step(fr({ city: { mv: [1, 2, 3, 4].map((i) => [`v${i}`, 'car', i, 0, 0, 0, 5]) as any } }))).filter((c) => c === 'amb.mobile.car')).toHaveLength(2);
    expect(used(d().step(fr({ city: { venue: 'hall' } }))).filter((c) => c === 'amb.city.hall')).toHaveLength(1);
    expect(used(d().step(fr({ city: { has: 1, mrt: 'station' } })))).toEqual(['amb.mrt.platform']);
    expect(used(d().step(fr({ city: { has: 1 } })))).toContain('amb.mrt.chime');
  });
  it('times entry one-shots near the source and shares the cheer cooldown', () => {
    const d = new Driver({ bank, ambience: map([{ cue: 'amb.crowd.cheer', radius: 50, fade: 70, onEnter: true }]), scene: { track: 'roam' } });
    let at = 0, n = 0;
    for (let x = -130; x < 0; x += 3) if (used(d.step(fr({ ev: x > 0 - 20 ? [{ e: 'c.cheer', p: [0, 0, 0] }] : [] }, [x, 0, 0], [30, 0, 0]))).includes('amb.crowd.cheer')) { at = x; n++; }
    expect(n).toBe(1); expect(at).toBeGreaterThan(-45);
  });
  it('prefetches on low and trims one-shots', () => {
    expect(sceneNeeds(bank, 'race', true, true).map((n) => n.id)).toContain('water.enter');
    const m = new Mixer(8000, { bank });
    m.addSample('a', toPcm([new Float32Array(16000).fill(0.2)], 8000));
    m.apply({ c: 'play', cue: 'amb.city.day', len: 0.2 });
    m.render(new Float32Array(8000), new Float32Array(8000));
    expect(m.activeVoices).toBe(0);
  });
});
