import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createFallbackTrack } from '../../../src/sim/fallback/track';
import { RaceSim, type RaceConfig, type StepHooks } from '../../../src/sim/sim';
import type { TrackDef } from '../../../src/sim/trackTypes';
import { decodePng } from '../lib/png';
import { summarize, TrackAcc, type TrackSummary } from './aggregate';
import command, { execute, makeJobs } from './command';
import { canonical, sameFamily } from './events';
import { createFixtureRace, FIXTURE_ID } from './fixture';
import { checkGates, compare, parseGates } from './gates';
import { DEFAULT_RUN, type JobSpec, type RaceRecord, type RunOptions } from './model';
import { buildSummary, writeOutputs, type Summary } from './output';
import { autoWorkers } from './pool';
import { overtakeDetector, runRace } from './recorder';
import { createRunner, raceConfig, resolveTracks } from './runner';
import { cluster, correlation, dist } from './stats';
import { describeTrack } from './track';

const spec = (fixture: Record<string, any> = {}, run: Partial<RunOptions> = {}, config: RaceConfig = {}): JobSpec =>
  ({ run: { ...DEFAULT_RUN, ...run }, karts: 6, config: { laps: 1, skipCountdown: true, ...config, options: { fixture: { scale: 0.8, ...fixture } } } });

async function batch(sp: JobSpec, races = 4, workers = 0, wall = 60) {
  const { accs, perf } = await execute(sp, makeJobs([FIXTURE_ID], races, 1), workers, wall);
  const summary = buildSummary(accs, { tracks: [FIXTURE_ID], races, seed: 1, karts: sp.karts ?? null, config: {}, run: sp.run, overtakes: 'auto' }, [], perf);
  return { accs, summary, t: summary.tracks[0], recs: accs[0].sortedResults().map((r) => r.record) };
}
const stable = (s: Summary) => JSON.stringify({ ...s, perf: 0, tracks: s.tracks.map((t) => ({ ...t, speed: 0 })) });

let base: Awaited<ReturnType<typeof batch>>;
beforeAll(async () => { base = await batch(spec({ fall: 0.4, stuck: 0.4, take: 0.5 }), 5); });

describe('fixture metrics', () => {
  it('times and spread', () => {
    const { t } = base;
    expect(t.completed).toBe(5);
    expect(t.finishRate).toBe(1);
    expect(t.times.lap!.n).toBe(30);
    expect(t.times.winner!.mean).toBeLessThan(t.times.race!.mean);
    expect(t.spread.gap!.n).toBe(5);
    expect(t.spread.startFinishCorrelation).not.toBeNull();
    const last = t.spread.gapSeries[19];
    expect(last.races).toBe(5);
    expect(last.spread!).toBeCloseTo(t.spread.gap!.p50, 0);
  });

  it('localises incidents and slow stretches', () => {
    const I = base.t.incidents;
    expect(I.stuck.source).toBe('events');
    expect(I.fall.count).toBeGreaterThan(0);
    expect(I.fall.hotspots.length).toBe(2);
    expect(I.respawn.count).toBe(I.fall.count + I.stuck.count);
    expect(I.wallHit.count).toBeGreaterThan(0);
    expect(I.stuck.hotspots[0].share).toBe(1);
    expect(I.stuck.hotspots[0].x).toBeCloseTo(250 * 0.8 - 8, -1.5 as any);
    expect(base.t.slowSpots.length).toBeGreaterThan(0);
    expect(base.t.slowSpots[0].relative).toBeLessThan(0.75);
  });

  it('measures shortcut usage and payoff', () => {
    const [cut, mud] = base.t.shortcuts;
    expect(cut.passes).toBeGreaterThanOrEqual(25);
    expect(cut.usage).toBeGreaterThan(0.2);
    expect(cut.payoff).toBeGreaterThan(1.5);
    expect(mud.cleanPayoff).toBeLessThan(-0.3);
  });

  it('measures items', () => {
    const it2 = base.t.items, get = (id: string) => it2.items.find((i) => i.id === id)!;
    expect(get('trap').gotByPlace[0]).toBe(get('trap').got);
    expect(get('boost_x3').gotByPlace.slice(0, 3)).toEqual([0, 0, 0]);
    expect(get('boost_x3').uses).toBeGreaterThan(get('boost_x3').got);
    expect(get('seeker').hitsPerUse).toBeGreaterThan(0.4);
    expect(get('seeker').hitsTaken).toBe(get('seeker').hitsCaused);
    expect(get('boost').timeGained).toBeGreaterThan(0.1);
    expect(get('boost').gain).not.toBeNull();
    expect(get('trap').backwardShare).toBe(1);
  });

  it('counts overtakes by section', () => {
    const { t } = base;
    expect(t.overtakes.source).toBe('derived');
    expect(t.overtakes.count).toBeGreaterThan(0);
    expect(t.sections.reduce((a, s) => a + s.overtakes, 0)).toBe(t.overtakes.count);
  });
});

describe('fallbacks and endings', () => {
  it('uses overtake events, derives stalls and reads event laps', async () => {
    const { t } = await batch(spec({ overtakeEvents: true, stuckEvents: false, stuck: 1, eventLaps: true }, {}, { laps: 2 }), 1);
    expect(t.overtakes.source).toBe('events');
    expect(t.incidents.stuck.source).toBe('derived');
    expect(t.incidents.stuck.count).toBeGreaterThan(0);
    expect(t.times.lap!.n).toBe(12);
    expect(t.times.lapMedianByLap[1]!).toBeLessThan(t.times.race!.p50 * 0.7);
  });

  it('reads the private item stream', async () => {
    const a = (await batch(spec(), 1)).t.items, b = (await batch(spec({ sideItems: true }), 1)).t.items;
    expect(b.gets).toBe(a.gets);
    expect(b.uses).toBe(a.uses);
    expect(b.hits).toBe(a.hits);
  });

  it('honours --no-items, timeout and cutoff', async () => {
    const off = await batch(spec({ retire: true, fall: 0, stuck: 0 }, { cutoff: 15 }, { items: false }), 1);
    expect(off.recs[0].end).toBe('cutoff');
    expect(off.t.dnfRate).toBeCloseTo(1 / 6, 2);
    expect(off.t.items.gets).toBe(0);
    const short = await batch(spec({}, { maxSeconds: 5 }), 1);
    expect(short.recs[0].end).toBe('timeout');
    expect(short.recs[0].duration).toBeCloseTo(5, 0);
  });

  it('isolates exceptions and NaN state', async () => {
    for (const bad of ['crash', 'nan']) {
      const { t } = await batch(spec({ [bad]: true, only: [0] }, { maxSeconds: 3 }), 2);
      expect(t.crashes).toBe(1);
      expect(t.completed).toBe(1);
      expect(t.errors[0].seed).toBe(1);
    }
  });
});

/** Minimal scripted sim on the engine's frozen placeholder runtime. */
function scripted(def: TrackDef, drive: (sim: RaceSim, t: number) => number, extra?: (sim: RaceSim, emit: (type: string, e: any) => void) => void): { rec: RaceRecord; t: TrackSummary } {
  const rt = createFallbackTrack(def);
  let cur = 0;
  const place = (k: { pos: object }) => Object.assign(k.pos, rt.pointAt(cur));
  const hook: StepHooks = { id: 'x', order: 5, postStep(sim) {
    const s = sim as RaceSim;
    cur = drive(s, s.time);
    s.karts.forEach((k) => { place(k); k.progress.distance = cur; });
    extra?.(s, (type, e) => s.emit(type as any, e));
  } };
  const ctl = createFixtureRace().controller;
  const sim = new RaceSim(rt, { ...ctl, init() {}, step(k) { k.speed = 20; place(k); } }, [hook], { kartCount: 1, skipCountdown: true });
  const info = describeTrack(sim, def.id);
  const acc = new TrackAcc(def.id);
  const out = runRace(sim, info, { ...DEFAULT_RUN, maxSeconds: 12 }, { index: 0, seed: 1 });
  acc.add({ id: 0, ...out, wallMs: 1, info });
  return { rec: out.record, t: summarize(acc, { itemWindow: 5 }) };
}

describe('scripted events', () => {
  const def: TrackDef = {
    id: 'loop', name: 'Loop', layout: 'circuit', laps: 3, main: { id: 'main', points: [[0, 0], [0, -100], [100, -100], [100, 0]].map(([x, z]) => ({ x, y: 0, z, width: 12 })) },
    shortcuts: [{ id: 'diag', sStart: 120, sEnd: 280, points: [{ x: 20, y: 0, z: -100, width: 8 }, { x: 100, y: 0, z: -20, width: 8 }] }],
  };

  it('understands custom event names and event-only shortcuts', () => {
    const { rec } = scripted(def, (_s, t) => 5 + t * 30, (s, emit) => {
      if (s.tick === 120) { emit('kart:stuck', { kart: 0, pos: { x: 1, y: 0, z: -30 } }); emit('item:granted', { racer: 0, item: 'orb_x3' }); emit('item:used', { racer: 0, item: 'orb_x3' }); }
      if (s.tick > 200 && s.tick < 230) emit('wallHit', { kart: 0, impact: 9 });
      if (s.tick === 480) emit('shortcut', { kart: 0, shortcut: 'diag' });
      if (s.tick === 1080) emit('shortcutExit', { kart: 0, shortcut: 'diag' });
      if (s.tick === 700) emit('mystery', { kart: 0 });
    });
    expect(rec.incidents.stuck![0].slice(0, 2)).toEqual([1, -30]);
    expect(rec.incidents.wallHit!.length).toBe(1);
    expect(rec.items.uses[0].gain).toBe(0);
    expect(rec.events.mystery).toBe(1);
    expect(rec.shortcuts).toHaveLength(1);
    expect(rec.shortcuts[0].took).toBe(true);
    expect(rec.shortcuts[0].time).toBeCloseTo(160 / 30, 1);
  });

  it('handles sprints whose hook counts sectors as laps', () => {
    const sprint: TrackDef = { id: 'sp', name: 'Sp', layout: 'sprint', laps: 3, main: { id: 'main', points: [0, 400].map((z) => ({ x: 0, y: 0, z: -z, width: 12 })) } };
    const { rec, t } = scripted(sprint, (s, time) => {
      s.status.laps = 3;
      const k = s.karts[0];
      if (time * 40 >= 392 && !k.progress.finished) { k.progress.finished = true; k.progress.finishTime = s.status.clock; k.progress.lapTimes = [3, 3, s.status.clock - 6]; }
      return time * 40;
    });
    expect(rec.end).toBe('complete');
    expect(t.times.lap!.n).toBe(3);
  });

  it('prefers the detailed item stream of the gameplay adapter', () => {
    const { rec, t } = scripted(def, (_s, time) => 5 + time * 20, (s, emit) => {
      if (s.tick === 60) { emit('itemGet', { kart: 0, item: 'dart_x3' }); emit('itemUse', { kart: 0, item: 'dart_x3' }); }
      if (s.tick === 240) {
        emit('hit', { kart: 0, kind: 'tumble', source: 'item' });
        emit('item:event', { kind: 'hit', racer: 0, target: 0, item: 'seeking_dart' });
      }
    });
    expect(rec.items.hits).toEqual([{ source: 'seeking_dart', item: 'dart_x3', victim: 0, by: 0, blocked: false }]);
    expect(t.items.items[0].selfHits).toBe(1);
  });

  it('ignores route overlap at shortcut mouths', () => {
    const { rec } = scripted(def, (_s, t) => 5 + t * 30, (s, emit) => {
      if (s.tick === 480) emit('shortcut', { kart: 0, shortcut: 'diag' });
      if (s.tick === 600) emit('shortcutExit', { kart: 0, shortcut: 'diag' });
      if (s.tick === 960) emit('shortcut', { kart: 0, shortcut: 'diag' });
    });
    expect(rec.shortcuts).toHaveLength(1);
    expect(rec.shortcuts[0]).toMatchObject({ took: false, share: 0 });
    expect(rec.shortcuts[0].partial).toBeUndefined();
  });

  it('detects lost progress without events', () => {
    const { rec, t } = scripted(def, (_s, time) => (time < 4 ? 5 + time * 25 : time < 6 ? 105 - (time - 4) * 8 : 89 + (time - 6) * 25));
    expect(rec.incidents.backslide).toHaveLength(1);
    expect(rec.incidents.backslide![0][5]).toBeCloseTo(16, 0);
    expect(t.incidents.backslide.hotspots[0].s).toBeGreaterThan(90);
  });

  it('hysteresis ignores dithering', () => {
    const d = overtakeDetector([0, 1], 3);
    const seen: number[] = [];
    for (let i = 0; i < 20; i++) d.update(0.05, i % 2 ? [1, 2] : [2, 1], () => 1, (p) => seen.push(p));
    expect(seen).toEqual([]);
    d.update(0.05, [2, 1], () => 4, (p) => seen.push(p));
    expect(seen).toEqual([1]);
    for (let i = 0; i < 20; i++) d.update(0.05, [1, 2], () => NaN, (p) => seen.push(p));
    expect(seen).toEqual([1, 0]);
  });
});

describe('helpers', () => {
  it('stats, clustering and aliases', () => {
    expect(dist([])).toBeNull();
    expect(dist([1, 2, 3, 4, 5])!.p50).toBe(3);
    expect(correlation([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1);
    const pts = [...Array.from({ length: 9 }, (_, i) => [i % 3, i % 2, 100, i]), [500, 500, 300, 0], [503, 500, 302, 1]];
    const h = cluster(pts, 20, 5, 9, () => 'S');
    expect(h.map((x) => x.count)).toEqual([9, 2]);
    expect(h[1].s).toBe(301);
    expect(canonical('item:used')).toBe('itemUse');
    expect(canonical('toString')).toBeNull();
    expect(sameFamily('orb_x3', 'orb_shot')).toBe(true);
    expect(sameFamily('dart_x3', 'seeking_dart')).toBe(true);
    expect(sameFamily('orb', 'kite')).toBe(false);
  });

  it('config and pool sizing', () => {
    expect(autoWorkers(100, 8, 16 * 2 ** 30)).toBe(8);
    expect(autoWorkers(3, 8, 16 * 2 ** 30)).toBe(3);
    const c = raceConfig({ run: DEFAULT_RUN, config: {}, karts: 4 }, { id: 0, track: 'x', index: 0, seed: 9 });
    expect(c.seed).toBe(9);
    expect(c.racers!.every((r) => r.kind === 'ai')).toBe(true);
    expect(resolveTracks(['all']).length).toBeGreaterThan(0);
    expect(() => resolveTracks(['no-such-track-xyz'])).toThrow(/unknown track/);
  });
});

describe('gates and compare', () => {
  it('evaluates gates', () => {
    const g = parseGates({ 'fail-under': '95%', 'max-stuck': '100', gate: 'spread<1000,lap>=1' });
    expect(g[0].value).toBe(0.95);
    expect(checkGates(g, [base.t]).every((r) => r.pass)).toBe(true);
    expect(checkGates(parseGates({ 'max-falls': 0 }), [base.t])[0].pass).toBe(false);
    expect(() => parseGates({ gate: 'nope<1' })).toThrow();
  });

  it('flags regressions', () => {
    expect(compare(base.summary, base.summary).regressions).toBe(0);
    const b: Summary = structuredClone(base.summary);
    b.tracks[0].metrics['finish-rate'] = 0.5;
    b.tracks[0].metrics.falls = base.t.metrics.falls! * 4;
    b.tracks[0].sections; // keep shape
    b.tracks[0].metrics.respawns = 0;
    const c = compare(base.summary, b);
    expect(c.changes.filter((x) => x.verdict === 'regression').map((x) => x.metric)).toEqual(['finish-rate', 'falls']);
    expect(c.improvements).toBe(1);
  });
});

describe('execution', () => {
  it('gives identical results across worker counts', async () => {
    const sp = spec({}, {}, { skipCountdown: false });
    const one = await batch(sp, 3, 0), two = await batch(sp, 3, 2);
    expect(two.recs).toEqual(one.recs);
    expect(stable(two.summary)).toBe(stable(one.summary));
    expect(Array.from(two.accs[0].bins!)).toEqual(Array.from(one.accs[0].bins!));
  });

  it('survives a worker process dying', async () => {
    const dead = await batch(spec({ exit: true, only: [1] }, { maxSeconds: 2 }), 3, 1);
    expect(dead.recs.map((r) => r.end)).toEqual(['timeout', 'crash', 'timeout']);
    expect(dead.recs[1].error).toMatch(/exit 7/);
  });

  it('starts the registered game sim', () => {
    const r = createRunner({ run: { ...DEFAULT_RUN, maxSeconds: 1 }, config: { skipCountdown: true }, karts: 2 })(makeJobs(resolveTracks([]), 1, 1)[0]);
    expect(r.record.error).toBeUndefined();
    expect(r.record.karts.length).toBeGreaterThan(0);
  });

  it('writes outputs and returns gate exit codes', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-batch-'));
    const spies = [vi.spyOn(console, 'log').mockImplementation(() => {}), vi.spyOn(console, 'error').mockImplementation(() => {})];
    try {
      writeOutputs(dir, structuredClone(base.summary), base.accs);
      expect(fs.readFileSync(path.join(dir, 'races.jsonl'), 'utf8').trim().split('\n')).toHaveLength(5);
      expect(fs.readFileSync(path.join(dir, 'report.md'), 'utf8')).toContain('neck-jump');
      for (const n of ['stuck', 'falls', 'crashes', 'overtakes', 'speed', 'lines', 'lap-times', 'spread', 'items']) expect(fs.existsSync(path.join(dir, `fixture-${n}.png`))).toBe(true);
      expect(decodePng(fs.readFileSync(path.join(dir, 'fixture-items.png'))).width).toBeGreaterThan(500);
      const b = path.join(dir, 'b');
      const args = ['--track', FIXTURE_ID, '--races', '1', '--karts', '3', '--workers', '0', '--max-seconds', '3', '--no-images', '--no-items', '--class', 'casual', '--config', '{"laps":2}', '--out', b];
      expect(await command.run([...args, '--fail-under', '0.9'])).toBe(1);
      const s: Summary = JSON.parse(fs.readFileSync(path.join(b, 'summary.json'), 'utf8'));
      expect(s.tracks[0]).toMatchObject({ karts: 3, laps: 2, speedClass: 'casual', itemsOn: false });
      expect(await command.run(['compare', dir, b, '--strict'])).toBe(1);
    } finally {
      spies.forEach((x) => x.mockRestore());
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
