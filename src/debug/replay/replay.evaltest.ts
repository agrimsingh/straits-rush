import { describe, expect, it } from 'vitest';
import { createController } from '../../sim/registry';
import { RaceSim, type RaceConfig } from '../../sim/sim';
import { createFallbackController } from '../../sim/fallback/controller';
import { createFallbackTrack } from '../../sim/fallback/track';
import { greybox } from '../../sim/fallback/greybox';
import { fallbackAi, fallbackItems, fallbackRace } from '../../sim/fallback/hooks';
import type { InputFrame } from '../../sim/types';
import { seal, KIND_GHOST, toBase64 } from './core/codec';
import * as R from './index';

const factory: R.RaceFactory = (_t, config) =>
  new RaceSim(createFallbackTrack(greybox), createFallbackController(), [fallbackRace, fallbackAi, fallbackItems], config);
const CFG: RaceConfig = { seed: 'abc', kartCount: 4, skipCountdown: true };
const drive = (t: number): Partial<InputFrame> => ({
  throttle: t < 30 ? 0.37 : 1, steer: t > 100 && t < 200 ? Math.sin(t / 20) * 0.8 : 0.25, drift: t > 120 && t < 220, item: t === 300, itemAim: t > 280 ? -1 : 0,
});

function record(ticks = 605, o: R.RecordOptions = {}, extra?: (s: RaceSim, t: number) => void) {
  const sim = factory('x', CFG), rec = R.ReplayRecorder.attach(sim, o);
  for (let t = 0; t < ticks; t++) { sim.setInput(0, drive(t)); extra?.(sim, t); sim.step(); }
  return { sim, replay: rec.finish() };
}

describe('replay', () => {
  it('round-trips through bytes and text', () => {
    const { replay } = record(605, { meta: { note: 'héllo' } });
    const bytes = R.encodeReplay(replay), back = R.decodeReplay(bytes);
    expect(back).toEqual(replay);
    expect(R.encodeReplay(back)).toEqual(bytes);
    expect(R.decodeReplay(R.replayToString(replay))).toEqual(replay);
    expect(R.sniffReplayData(bytes)).toBe('replay');
    expect(back.config.seed).toBe('abc');
    expect(R.inputAtTick(back.inputs[0], 150)!.input!.steer).toBe(drive(150).steer);
    expect(R.inputAtTick(back.inputs[0], 281)!.input!.itemAim).toBe(-1);
  });

  it('rejects damaged data', () => {
    const bytes = R.encodeReplay(record(60).replay);
    for (const cut of [0, 5, 40, bytes.length - 1]) expect(() => R.decodeReplay(bytes.slice(0, cut))).toThrow(R.ReplayFormatError);
    const flip = bytes.slice(); flip[100] ^= 4;
    expect(() => R.decodeReplay(flip)).toThrow(/checksum/);
    const v = bytes.slice(); v[3] = 99;
    expect(() => R.decodeReplay(v)).toThrow(/version/);
  });

  it('records deterministically and re-simulates exactly', () => {
    const extra = (s: RaceSim, t: number) => {
      if (t === 50) s.forced.set(2, { throttle: 0.5, steer: -1 });
      if (t === 90) s.forced.delete(2);
      if (t === 95) s.forced.set(0, { throttle: 1, steer: 1 });
      if (t === 110) s.forced.delete(0);
      if (t === 130) s.karts[0].assist = true;
      if (t === 200) s.teleport(1, s.track.respawnPose(300));
    };
    const a = record(480, {}, extra).replay, b = record(480, {}, extra).replay;
    expect(R.encodeReplay(a)).toEqual(R.encodeReplay(b));
    expect(a.actions.length).toBe(2);
    expect(a.inputs.map((i) => i.kart)).toEqual([0, 2]);
    const res = R.verifyReplay(R.decodeReplay(R.encodeReplay(a)), factory);
    expect(res.desync).toBeNull();
    expect(res.ticks).toBe(480);
    expect(Math.max(...res.drift)).toBeLessThan(0.1);
  });

  it('stays exact with quantized input and uneven lengths', () => {
    for (const n of [0, 1, 60, 133]) expect(R.verifyReplay(R.decodeReplay(R.encodeReplay(record(n, { quantize: true, fineHashes: false }).replay)), factory).ok).toBe(true);
  });

  it('reports the first diverging tick', () => {
    const nudge = (s: RaceSim, t: number) => { if (t === 250) s.karts[3].pos.x += 0.001; };
    const fine = R.verifyReplay(record(480).replay, factory, { onTick: nudge });
    expect(fine.ok).toBe(false);
    expect(fine.desync!.tick).toBeGreaterThanOrEqual(251);
    expect(fine.desync!.tick).toBeLessThanOrEqual(253);
    const coarse = R.verifyReplay(record(480, { fineHashes: false }).replay, factory, { onTick: nudge });
    expect(coarse.desync).toMatchObject({ tick: 300, lastGoodTick: 240, resolution: 60 });
    const other = R.verifyReplay(record(120).replay, (t, c) => factory(t, { ...c, seed: 'zzz' }));
    expect(other.desync).toMatchObject({ tick: 0, lastGoodTick: -1 });
    const r = record(480).replay;
    expect(R.verifyReplay(r, factory, { tolerance: 0.5, onTick: nudge }).ok).toBe(true);
    const far = R.verifyReplay(r, factory, { tolerance: 0.5, onTick: (s, t) => { if (t === 250) s.karts[3].pos.y += 3; } });
    expect(far.desync).toMatchObject({ tick: 252, lastGoodTick: 240, kart: 3 });
  });

  it('reproduces an autoplay setup applied after construction', () => {
    const sim = factory('x', CFG);
    sim.karts[0].kind = 'ai'; sim.karts[0].ext.autoplay = true;
    const rec = R.ReplayRecorder.attach(sim); sim.step(240);
    const r = rec.finish();
    expect(r.inputs).toEqual([]);
    expect(R.verifyReplay(r, factory).ok).toBe(true);
  });

  it('plays back poses after the physics changed', () => {
    const truth: { x: number; y: number; z: number }[] = [];
    const { sim, replay } = record(600, {}, (s) => truth.push({ ...s.karts[1].pos }));
    const changed: R.RaceFactory = (t, c) => {
      const s = factory(t, c), step = s.controller.step;
      s.controller.step = (k, i, dt, api) => step(k, { ...i, throttle: i.throttle * 0.4 }, dt, api);
      return s;
    };
    expect(R.verifyReplay(replay, changed, { keepGoing: true }).drift[1]).toBeGreaterThan(5);
    const puppet = changed('x', CFG), seen: string[] = [];
    puppet.on((e) => seen.push(e.type));
    const pb = new R.PosePlayback(puppet, R.decodeReplay(R.encodeReplay(replay)));
    pb.seek(317);
    const p = puppet.karts[1].pos, q = truth[317];
    expect(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)).toBeLessThan(0.3);
    expect(seen).toEqual([]);
    pb.seek(0);
    while (pb.tick < 600) pb.advance(7);
    expect(seen.length).toBe(replay.events.length);
    expect(puppet.drainEvents().length).toBe(replay.events.length);
    expect(puppet.karts[1].progress.distance).toBeCloseTo(sim.karts[1].progress.distance, 0);
    expect(puppet.status.clock).toBeCloseTo(sim.status.clock, 3);
  });

  it('carries flags and does not interpolate across jumps', () => {
    const g = new R.GhostRecorder({ track: 't' });
    g.push(0, { pos: { x: 0, y: 0, z: 0 }, heading: 3.1, drift: { active: true, dir: -1, level: 2, angle: -0.3 }, boost: { time: 1 } });
    g.push(0.1, { pos: { x: 1, y: 0, z: 0 }, heading: -3.1, mode: 'air', airborne: true });
    for (let i = 3; i <= 12; i++) g.push((i + 9) / 120, { pos: { x: 500, y: 0, z: 0 }, heading: 0 });
    const back = R.deserializeGhost(R.serializeGhost(g.finish()));
    expect(R.sampleGhost(back, 0.05)).toMatchObject({ drifting: true, driftDir: -1, driftLevel: 2, boosting: true, grounded: true });
    expect(Math.abs(R.sampleGhost(back, 0.05).heading)).toBeGreaterThan(3.1);
    expect(R.sampleGhost(back, 0.1)).toMatchObject({ grounded: false, mode: 'air' });
    expect(R.sampleGhost(back, 0.15)).toMatchObject({ cut: true, pos: { x: 1 } });
    expect(R.sampleGhost(back, 9).pos.x).toBe(500);
  });

  it('verifies on the registered controller', () => {
    const f: R.RaceFactory = (_t, config) => new RaceSim(createFallbackTrack(greybox), createController(config), [fallbackRace, fallbackAi], config);
    const sim = f('x', { seed: 2, kartCount: 3 }), rec = R.ReplayRecorder.attach(sim);
    for (let t = 0; t < 300; t++) { sim.setInput(0, drive(t)); sim.step(); }
    const r = R.decodeReplay(R.encodeReplay(rec.finish()));
    expect(R.verifyReplay(r, f).ok).toBe(true);
    new R.PosePlayback(f('x', { seed: 2, kartCount: 3 }), r).advance(150);
  });

  it('ignores transient mode entities in hashes', () => {
    const withEcho = (on: boolean): R.RaceFactory => (_t, config) => new RaceSim(createFallbackTrack(greybox), createFallbackController(), [fallbackRace, fallbackAi, fallbackItems,
      { id: 'eco', order: 1, init: (s) => { if (on) s.spawnEntity({ type: 'echo', pos: { x: 1, y: 2, z: 3 }, data: { modes: 1 } }); } }], config);
    const sim = withEcho(true)('x', CFG), rec = R.ReplayRecorder.attach(sim, { meta: { engine: 'a' } });
    sim.step(240);
    const r = rec.finish();
    expect(R.verifyReplay(r, withEcho(false)).ok).toBe(true);
    expect(R.hashSim(sim, 1)).not.toBe(R.hashSim(sim, 2));
    expect(R.crossEngine(r, 'a')).toBe(0);
    expect(R.crossEngine(r, 'b')).toBeGreaterThan(0);
  });
});

describe('ghost', () => {
  const line = (speed: number, secs = 10.03, hz = 10) => {
    const rec = new R.GhostRecorder({ track: 't', trackVersion: '2', name: 'A', lapTimes: [5], meta: { a: 1 } }, { hz });
    for (let i = 0; i <= Math.round(secs * 120); i++) rec.push(i / 120, { pos: { x: 0, y: 2, z: (-speed * i) / 120 }, heading: 0, progress: { distance: (speed * i) / 120 } });
    return rec.finish();
  };

  it('serializes compactly and round-trips', () => {
    for (const [secs, hz] of [[10.03, 10], [3, 15], [0, 10], [2.5, 7]]) {
      const g = line(25, secs, hz), s = R.serializeGhost(g);
      expect(R.deserializeGhost(s)).toEqual(g);
      expect(R.deserializeGhost(R.encodeGhost(g))).toEqual(g);
    }
    expect(R.serializeGhost(line(25, 60)).length).toBeLessThan(20000);
    expect(R.ghostMatches(line(1, 1), { id: 't', version: '2' })).toBe(true);
    expect(R.ghostMatches(line(1, 1), { id: 't', version: '3' })).toBe(false);
  });

  it('samples poses and computes time deltas', () => {
    const g = line(20), p = R.sampleGhost(g, 2.55);
    expect(p.pos.z).toBeCloseTo(-51, 1);
    expect(p.speed).toBeCloseTo(20, 0);
    expect(R.sampleGhost(g, -3).pos.z).toBe(0);
    expect(R.ghostTimeAt(g, 100)).toBeCloseTo(5, 2);
    expect(R.ghostTimeDelta(g, 100, 6)).toBeCloseTo(1, 2);
    expect(R.ghostTimeDelta(g, 100, 4.5)).toBeCloseTo(-0.5, 2);
    expect(R.ghostTimeDelta(g, 5000, 6)).toBeNull();
  });

  it('handles progress that dips backward', () => {
    const rec = new R.GhostRecorder({ track: 't' }, { hz: 2 });
    [0, 10, 4, 20].forEach((d, i) => rec.push(i / 2, { pos: { x: i, y: 0, z: 0 }, heading: 0, progress: { distance: d } }));
    const g = rec.finish();
    expect(R.ghostTimeAt(g, 10)).toBeCloseTo(0.5);
    expect(R.ghostTimeAt(g, 12)).toBeCloseTo(1.25);
  });

  it('validates input', () => {
    const g = line(20), s = R.serializeGhost(g), b = R.encodeGhost(g);
    expect(R.tryDeserializeGhost(s)).not.toBeNull();
    for (const bad of ['', 'hello', 'g1.!!!!', 'g1.', s.slice(0, -8), s.slice(0, 20) + (s[20] === 'A' ? 'B' : 'A') + s.slice(21), 'g1.' + R.replayToString(record(2).replay), '{"json":1}'])
      expect(R.tryDeserializeGhost(bad)).toBeNull();
    expect(R.tryDeserializeGhost(null)).toBeNull();
    expect(() => R.deserializeGhost(42 as any)).toThrow(R.ReplayFormatError);
    // Damage behind a valid checksum surfaces as a format error at worst.
    for (let i = 4; i < b.length - 4; i += 3) {
      const body = b.slice(4, -4); body[i - 4] ^= 0x5a;
      const forged = 'g1.' + toBase64(seal(KIND_GHOST, body));
      try { R.deserializeGhost(forged); } catch (e) { expect(e).toBeInstanceOf(R.ReplayFormatError); }
    }
  });

  it('records from a sim and from a replay', () => {
    const sim = factory('x', { ...CFG, skipCountdown: false }), rec = R.ReplayRecorder.attach(sim), g = new R.GhostRecorder();
    for (let t = 0; t < 720; t++) { sim.step(); g.record(sim, 1); }
    const a = g.finish(), b = R.ghostFromReplay(rec.finish(), 1);
    expect(a.track).toBe(greybox.id);
    expect(a.duration).toBeCloseTo(sim.status.clock, 1);
    expect(Math.abs(a.duration - b.duration)).toBeLessThan(0.05);
    expect(Math.abs(R.sampleGhost(a, 1.5).progress - R.sampleGhost(b, 1.5).progress)).toBeLessThan(1.5);
  });
});
