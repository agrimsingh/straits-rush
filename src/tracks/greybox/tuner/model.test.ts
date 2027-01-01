import { afterEach, describe, expect, it } from 'vitest';
import { applyTuning, createSession, flatWorld, defaultTuning, placeKart, releaseFromCountdown, resetTuning, SIM_DT, stepSession, tuning, neutralInput, type KartEvent, type KartInput, type KartSession, type KartState } from '../../../sim/kart';
import type { GreyboxTrack } from '../layout/types';
import type { GreyboxStage } from '../stage/types';
import { inferRange, matches, STORAGE_KEY, TunerModel, type KeyValueStore } from './model';
import { describeEvent, readTelemetry, RunController } from './runs';

const sample = () => ({
  speed: { topSpeed: 28, accelMin: 1.2 },
  drift: { chargeThresholds: [0.85, 1.8, 2.75] },
  extra: { enabled: 1, on: false, name: 'x', none: null, nested: { deep: { zero: 0, neg: -4, tiny: 0.003, table: [{ a: 2 }] } } },
});

function memStore(): KeyValueStore & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

afterEach(resetTuning);

describe('tuner model', () => {
  it('builds controls for arbitrary trees', () => {
    const m = new TunerModel(sample(), sample());
    expect(m.controls).toHaveLength(12);
    expect(m.find('drift.chargeThresholds.1')).toMatchObject({ label: 'chargeThresholds[1]', kind: 'number', max: 6, group: '' });
    expect(m.find('extra.enabled')!.kind).toBe('flag');
    expect(m.find('extra.on')!.kind).toBe('boolean');
    expect(m.find('extra.name')!.kind).toBe('string');
    expect(m.find('extra.nested.deep.table.0.a')).toMatchObject({ group: 'nested.deep.table.0', section: 'extra' });
  });

  it('gives every live control a usable range containing its default', () => {
    for (const c of new TunerModel(tuning, defaultTuning()).controls) {
      if (c.kind !== 'number') continue;
      expect(c.max, c.id).toBeGreaterThan(c.min);
      expect(c.step, c.id).toBeGreaterThan(0);
      expect(c.def as number).toBeGreaterThanOrEqual(c.min);
      expect(c.def as number).toBeLessThanOrEqual(c.max);
    }
    expect(inferRange(-4, 'x').min).toBeLessThan(-4);
    expect(inferRange(10, 'count').step).toBe(1);
  });

  it('edits the live object in place and resets', () => {
    const arr = tuning.drift.chargeThresholds;
    const m = new TunerModel(tuning, defaultTuning());
    const seen: string[] = [];
    m.onChange((ids) => seen.push(...ids));
    m.set('speed.topSpeed', 40);
    m.set('drift.chargeThresholds.0', 0.5);
    expect(tuning.speed.topSpeed).toBe(40);
    expect(arr[0]).toBe(0.5);
    expect(m.set('speed.topSpeed', NaN)).toBe(false);
    expect(m.modifiedCount()).toBe(2);
    m.reset('speed.topSpeed');
    expect(tuning.speed.topSpeed).toBe(defaultTuning().speed.topSpeed);
    m.resetAll();
    expect(tuning).toEqual(defaultTuning());
    expect(seen).toContain('drift.chargeThresholds.0');
  });

  it('searches paths and help', () => {
    const c = new TunerModel(sample(), sample()).find('speed.topSpeed')!;
    expect(matches(c, 'speed TOP')).toBe(true);
    expect(matches(c, 'coins')).toBe(true);
    expect(matches(c, 'camera')).toBe(false);
  });

  it('round-trips exported JSON and validates imports', () => {
    const m = new TunerModel(tuning, defaultTuning());
    m.set('steer.yawRateDeg', 51.5);
    const text = m.exportJson();
    const other = defaultTuning();
    applyTuning(JSON.parse(text), other);
    expect(other).toEqual(tuning);
    m.resetAll();
    expect(m.importJson(text)).toEqual({ applied: 1, unknown: [], invalid: [] });

    const s = sample();
    const n = new TunerModel(s, sample());
    const r = n.importJson('{"speed":{"topSpeed":"fast","accelMin":2,"nope":1},"drift":{"chargeThresholds":[1]},"__proto__":{"x":1}}');
    expect(r).toEqual({ applied: 1, unknown: ['speed.nope', '__proto__'], invalid: ['speed.topSpeed', 'drift.chargeThresholds'] });
    expect(s.speed.accelMin).toBe(2);
    expect(n.importJson('{bad').error).toBeTruthy();
    expect(n.importJson('{"foo":1}', true).error).toBeTruthy();
    expect(s.speed.accelMin).toBe(2);
    n.importJson('{"speed":{"topSpeed":30}}', true);
    expect(s.speed).toEqual({ topSpeed: 30, accelMin: 1.2 });
  });

  it('compares two snapshots', () => {
    const s = sample();
    const m = new TunerModel(s, sample());
    m.set('speed.topSpeed', 30);
    m.copyToOther();
    m.select('B');
    expect(s.speed.topSpeed).toBe(30);
    m.set('speed.topSpeed', 35);
    expect(m.otherValue('speed.topSpeed')).toBe(30);
    expect(m.diffCount()).toBe(1);
    m.select('A');
    expect(s.speed.topSpeed).toBe(30);
    m.select('B');
    expect(s.speed.topSpeed).toBe(35);
  });

  it('persists only diffs and ignores stale or corrupt saves', () => {
    const store = memStore();
    const a = new TunerModel(sample(), sample(), store);
    a.set('speed.topSpeed', 33);
    a.select('B');
    a.set('extra.on', true);
    const s = sample();
    const b = new TunerModel(s, sample(), store);
    expect(s.extra.on).toBe(false);
    expect(b.load()).toBe(1);
    expect(b.active).toBe('B');
    b.select('A');
    expect(s.speed.topSpeed).toBe(33);

    const newer = sample();
    newer.speed.topSpeed = 31;
    const defaults = JSON.parse(JSON.stringify(newer));
    new TunerModel(newer, defaults, store).load();
    expect(newer.speed.topSpeed).toBe(31);

    store.m.set(STORAGE_KEY, 'garbage');
    expect(new TunerModel(sample(), sample(), store).load()).toBe(0);
  });
});

describe('tuner telemetry and runs', () => {
  function fakeStage() {
    const at = (a: number) => ({ x: 80 * Math.cos(a), y: 0, z: -80 * Math.sin(a), heading: a });
    const world = flatWorld();
    const L = 2 * Math.PI * 80;
    world.probe = (x, _y, z) => {
      const a = ((Math.atan2(-z, x) / (2 * Math.PI)) + 1) % 1 * (2 * Math.PI);
      return { s: a * 80, length: L, offset: 0, halfWidth: 10, heading: a, centre: at(a) };
    };
    world.poseAt = (d) => at(d / 80);
    const samples = Array.from({ length: 100 }, (_, i) => {
      const a = (i / 100) * 2 * Math.PI;
      return { s: a * 80, pos: at(a), tangent: { x: -Math.sin(a), y: 0, z: -Math.cos(a) }, left: { x: -Math.cos(a), y: 0, z: Math.sin(a) }, halfWidth: 10, surface: 'road', solid: true };
    });
    const track = { world, layout: { spawns: [at(0)], ribbons: [{ closed: true, length: L, samples }] } } as unknown as GreyboxTrack;
    const session = createSession(track.world, [track.layout.spawns[0]], { countdown: 1 });
    const kart = session.karts[0];
    let driver: ((k: KartState, s: KartSession) => KartInput) | null = null;
    const events: KartEvent[] = [];
    const stage = {
      session, track, view: kart,
      setDriver: (fn: typeof driver) => void (driver = fn),
      teleport: (p: typeof kart.lastSafe, v?: number) => {
        releaseFromCountdown(kart, []);
        session.countdownTicks = 0;
        placeKart(kart, p, v);
      },
    } as unknown as GreyboxStage;
    const run = (sec: number) => {
      for (let i = 0; i < sec / SIM_DT; i++) {
        stepSession(session, [driver ? driver(kart, session) : neutralInput()]);
        events.push(...session.events);
      }
    };
    return { stage, kart, run, events, driving: () => driver !== null };
  }

  it('reads telemetry', () => {
    const f = fakeStage();
    f.kart.speed = 20;
    f.kart.yawRate = 0.5;
    f.kart.charge = tuning.drift.chargeThresholds[2] / 2;
    const d = readTelemetry(f.kart, tuning);
    expect(d.radius).toBe(40);
    expect(d.chargeFrac).toBeCloseTo(0.5);
    expect(d.marks[2]).toBe(1);
  });

  it('runs scripted measurements and hands control back', () => {
    const f = fakeStage();
    const done: string[] = [];
    const c = new RunController(f.stage, (r) => done.push(r.result));
    c.start('accel');
    f.run(10);
    expect(done[0]).toMatch(/0→50% \d/);
    expect(f.driving()).toBe(false);
    c.start('drift');
    f.run(10);
    expect(done[1]).toMatch(/T1 \d/);
    expect(f.events.map(describeEvent).join()).toContain('charge tier 1');
    c.start('autopilot');
    c.stop();
    expect(f.driving()).toBe(false);
  });
});
