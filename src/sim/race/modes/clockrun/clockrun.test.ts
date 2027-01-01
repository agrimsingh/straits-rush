import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../../../fallback/controller';
import { createRace as engineRace } from '../../../registry';
import type { RaceSim } from '../../../sim';
import { buildCourse } from '../../course';
import { trackFromCourse } from '../../engine/track';
import { setAutopilot } from '../../race';
import type { Race } from '../../types';
import { localStore, memoryStore, indexedStore, setModeStore } from '../storage';
import { DeltaTable, EchoBuilder, F, decodeEcho, encodeEcho, sampleEcho, tryDecodeEcho, type Echo } from './echo';
import { buildPacer, setPacerBuild, type ClockRun } from './mode';
import { goalsOf, tierFor } from './goals';
import { ClockRecords } from './records';

function synth(n = 100): Echo {
  const b = new EchoBuilder();
  for (let i = 0; i < n; i++) {
    const jump = i >= 50 ? 100 : 0;
    b.push({ x: -jump - 3000.5, y: 4 + i * 0.01, z: -i * 1.4, d: i * 1.4, yaw: 3.0 + i * 0.02, pitch: 0.05, roll: -0.1, steer: Math.sin(i / 9), speed: 28, flags: (i === 50 ? F.cut : 0) | (i < 20 ? F.driftL | (2 << 2) | F.boost : 0) });
  }
  b.events.push({ t: 2.5, kind: 'respawn' });
  return b.finish({ format: 1, trackId: 't', trackVersion: 'v', classId: 'standard', handlingVersion: 'h', racerId: 'mika', kartId: 'quayside', name: 'Mika', time: n / 20, lapTimes: [n / 20], splits: [n / 20], assisted: false, pacer: false, hz: 20, stretch: 1, totalDist: (n / 20) * 28 });
}

describe('echo', () => {
  it('round-trips exactly and rejects junk', () => {
    const e = synth();
    const d = decodeEcho(encodeEcho(e));
    expect(d.header).toEqual(e.header);
    expect(d.events).toEqual(e.events);
    for (const c of ['x', 'y', 'z', 'd', 'yaw', 'pitch', 'roll', 'steer', 'speed', 'flags'] as const) expect(Array.from(d[c])).toEqual(Array.from(e[c]));
    expect(tryDecodeEcho('nope')).toBeNull();
    expect(tryDecodeEcho(encodeEcho(e).slice(0, 200))).toBeNull();
  });

  it('rejects edits and impossible headers', () => {
    const s = encodeEcho(synth());
    for (let i = 3; i < s.length; i += 7) expect(tryDecodeEcho(s.slice(0, i) + (s[i] === 'A' ? 'B' : 'A') + s.slice(i + 1))).toBeNull();
    for (const bad of [{ hz: 1000 }, { lapTimes: undefined }, { time: -1 }, { stretch: 0 }, { totalDist: 1e12 }]) {
      const e = synth();
      expect(tryDecodeEcho(encodeEcho({ ...e, header: { ...e.header, ...bad } as never }))).toBeNull();
    }
  });

  it('interpolates with shortest-arc yaw and cuts at teleports', () => {
    const e = synth();
    const p = sampleEcho(e, 0.025);
    expect(p.pos.z).toBeCloseTo(-0.7, 1);
    expect(p).toMatchObject({ drift: 1, driftLevel: 2, boost: true });
    const mid = sampleEcho(e, (7 + 0.5) / 20);
    expect(Math.abs(mid.heading)).toBeGreaterThan(3);
    expect(sampleEcho(e, 49.9 / 20).pos.x).toBeCloseTo(-3000.5, 0);
    expect(sampleEcho(e, 50 / 20)).toMatchObject({ cut: true });
    expect(sampleEcho(e, 50.5 / 20).pos.x).toBeCloseTo(-3100.5, 0);
    expect(sampleEcho(e, 99).done).toBe(true);
  });

  it('gives time at distance, honouring stretch', () => {
    const e = synth();
    expect(new DeltaTable(e).timeAt(70)).toBeCloseTo(2.5, 1);
    e.header.stretch = 1.1;
    expect(new DeltaTable(e).timeAt(70)).toBeCloseTo(2.75, 1);
  });
});

describe('records', () => {
  const run = (time: number, lap = time / 2) => ({ time, lapTimes: [lap, time - lap], splits: [], racerId: 'mika', kartId: 'quayside', handling: 'h1', echo: encodeEcho(synth()) });

  it('keeps the top five per track and class', () => {
    const r = new ClockRecords(memoryStore());
    const k = { trackId: 'a', classId: 'standard' };
    expect(r.add(k, '1', run(100)).rank).toBe(1);
    for (let i = 1; i < 6; i++) r.add(k, '1', run(100 + i));
    expect(r.add(k, '1', run(200, 40))).toMatchObject({ rank: 0, bestLap: true, personalBest: false });
    const o = r.add(k, '1', run(99));
    expect(o).toMatchObject({ rank: 1, personalBest: true, difference: -1 });
    expect(r.list('a', 'standard').map((x) => x.time)).toEqual([99, 100, 101, 102, 103]);
    expect(r.list('a', 'standard').filter((x) => x.hasEcho).length).toBe(1);
    expect(r.bestLap('a')).toBe(40);
    expect(r.table(k).bestSectors[0]).toBe(40);
    expect(r.list('a', 'expert')).toEqual([]);
    expect(r.echo(k)).not.toBeNull();
    r.handlings.set('expert', 'other');
    expect(r.list('a')[0].earlierHandling).toBeUndefined();
    r.handlings.set('standard', 'h2');
    expect(r.list('a')[0].earlierHandling).toBe(true);
  });

  it('discards malformed saved entries', () => {
    const store = memoryStore({ 'rec|a|L1|standard|n': JSON.stringify({ version: '1', top: [null, { time: 'x' }, { time: 90, lapTimes: 7 }] }) });
    const r = new ClockRecords(store), k = { trackId: 'a', classId: 'standard' };
    expect(r.list('a').map((x) => x.lapTimes)).toEqual([[90]]);
    expect(r.table(k).bestSectors).toEqual([90]);
    expect(r.add(k, '1', run(80)).rank).toBe(1);
  });

  it('archives records from another track version', () => {
    const r = new ClockRecords(memoryStore()), k = { trackId: 'a', classId: 'standard' };
    r.add(k, '1', run(100));
    expect(r.echo(k, '2')).toBeNull();
    expect(r.list('a')).toEqual([]);
    expect(r.archives(k)[0].top[0].time).toBe(100);
    r.clear('a');
    expect(r.store.keys()).toEqual([]);
  });

  it('persists through localStorage and survives its absence', async () => {
    const m = new Map<string, string>();
    const ls = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } };
    localStore(ls).set('x', '1');
    expect(localStore(ls).keys()).toEqual(['x']);
    const s = indexedStore(null);
    s.set('y', '2');
    expect(s.get('y')).toBe('2');
  });
});

const short = () => buildCourse({ id: 'short_run', name: 'Short', closed: false, startP: 40, finishP: 440, main: [0, 1, 2, 3, 4, 5].map((i) => ({ x: i * 10, z: -i * 110 })) });

function play(store: ReturnType<typeof memoryStore>, options: Record<string, unknown>, each?: (s: RaceSim, c: ClockRun) => void) {
  setModeStore(store);
  const sim = engineRace({ track: trackFromCourse(short()), controller: createFallbackController(), config: { mode: 'timetrial', recordEvents: true, options: { countdown: 0, ...options } } });
  const race = sim.services.race as Race, c = sim.services.clockRun as ClockRun;
  setAutopilot(race, 0, true);
  while (!c.result && sim.time < 60) { sim.step(); each?.(sim, c); }
  setModeStore(null);
  return { sim, race, c };
}

describe('clock run session', () => {
  it('records a run, then races its echo', () => {
    const store = memoryStore();
    const a = play(store, { echo: 'off' }, (s, c) => { if (s.tick === 240) { s.forced.set(c.kart, { respawn: true }); } if (s.tick === 242) s.forced.delete(c.kart); });
    expect(a.c.result!.outcome!.personalBest).toBe(true);
    const echo = decodeEcho(a.c.result!.echo!);
    expect(Array.from(echo.flags).some((f) => f & F.cut)).toBe(true);

    let seen = false, delta: unknown = null;
    const b = play(store, { echo: 'mine' }, (s) => { if (s.tick === 400) { seen = s.entities.some((e) => e.type === 'echo' && e.data.racerId); delta = s.services.hud.delta(0); } });
    expect(b.c.source).toBe('mine');
    expect(seen).toBe(true);
    expect(delta as number).toBeLessThan(0);
    const types = new Set(b.sim.eventLog.map((e) => e.type));
    for (const t of ['clock:echo', 'clock:split', 'clock:lap', 'clock:result']) expect(types.has(t as never)).toBe(true);
    const evs = b.sim.eventLog as any[];
    expect(evs.find((e) => e.type === 'clock:split').at).toBe(b.c.splits[0].time);
    expect(evs.find((e) => e.type === 'clock:lap').at).toBe(b.c.result!.lapTimes[0]);
  }, 30000);

  it('builds the pacer lazily and caches it', () => {
    const store = memoryStore();
    const a = play(store, { echo: 'pacer', pacerBuild: 'sliced', record: false }, (_s, c) => { if (c.pacerState === 'building') c.pump(500); });
    expect(a.c.source).toBe('pacer');
    expect(a.c.echo!.header.stretch).toBeGreaterThan(1);
    expect(a.c.result!.outcome).toBeNull();
    setPacerBuild('never');
    const b = play(store, { echo: 'pacer', record: false });
    setPacerBuild('now');
    expect(b.c.source).toBe('pacer');
    const g = b.c.goals!;
    expect(g.gold).toBeLessThan(g.silver); expect(g.silver).toBeLessThan(g.bronze);
    expect(tierFor(g, g.gold - 0.1)).toBe('gold'); expect(tierFor(g, g.silver - 0.01)).toBe('silver'); expect(tierFor(g, g.bronze + 1)).toBeNull();
    expect(b.c.records.goals(b.c.key.trackId, b.c.key.classId)).toEqual(goalsOf(b.c.pacer!));
    b.c.records.versions.set(b.c.key.trackId, 'another');
    expect(b.c.records.goals(b.c.key.trackId, b.c.key.classId)).toBeNull();
    expect(buildPacer(short(), 'expert', { controller: createFallbackController() })!.header.classId).toBe('expert');
  }, 30000);
});
