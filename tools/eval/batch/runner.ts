import { createRace, defaultTrackId, tracks } from '../../../src/sim/registry';
import type { RaceConfig, RaceSim, RacerSetup } from '../../../src/sim/sim';
import { MAX_KARTS } from '../../../src/sim/types';
import { loadWorld, world } from '../../../src/sim/world';
import { createFixtureRace, FIXTURE_ID } from './fixture';
import type { Job, JobResult, JobSpec, TrackInfo } from './model';
import { emptyRecord, runRace } from './recorder';
import { describeTrack } from './track';

/** Races whose paths are kept for the driven-lines map. */
const TRACE_RACES = 3;

export function resolveTracks(sel: string[]): string[] {
  if (!sel.length) {
    const d = defaultTrackId();
    if (!d) throw new Error('no tracks registered');
    return [d];
  }
  const out: string[] = [];
  for (const id of sel) {
    if (id === 'all') {
      const racable = [...tracks.values()].filter((t) => t.layout !== 'open');
      const real = racable.filter((t) => !t.stub);
      out.push(...(real.length ? real : racable).map((t) => t.id));
    } else if (id === FIXTURE_ID || tracks.has(id)) out.push(id);
    else throw new Error(`unknown track '${id}'. Known: ${[...tracks.keys(), FIXTURE_ID].join(', ')}`);
  }
  return [...new Set(out)];
}

export function raceConfig(spec: JobSpec, job: Job): RaceConfig {
  const c: RaceConfig = { mode: 'race', ...structuredClone(spec.config), seed: job.seed };
  c.options = { ...c.options };
  if (c.racers) {
    const given = c.racers;
    c.racers = Array.from({ length: Math.min(MAX_KARTS, spec.karts ?? given.length) }, (_, i): RacerSetup => ({ kind: 'ai', ...given[i] }));
    c.kartCount = c.racers.length;
  } else {
    const solo = c.mode === 'timetrial';
    const n = Math.min(MAX_KARTS, spec.karts ?? c.kartCount ?? (solo ? 1 : MAX_KARTS));
    c.kartCount = n;
    c.racers = Array.from({ length: n }, () => ({ kind: 'ai' as const }));
  }
  const fx = c.options.fixture;
  // only: [indexes] limits fixture failure injection to those races.
  if (fx?.only && !fx.only.includes(job.index)) c.options.fixture = { ...fx, crash: false, exit: false, hang: false, nan: false };
  return c;
}

export const prepareWorld = async () => { await loadWorld(); };

export function makeSim(spec: JobSpec, job: Job): RaceSim {
  const config = raceConfig(spec, job);
  world.clock = 0;
  return job.track === FIXTURE_ID ? createFixtureRace(config) : createRace({ track: job.track, config });
}

export function crashResult(job: Job, error: string, wallMs = 0): JobResult {
  return { id: job.id, record: { ...emptyRecord(job.track, job.index, job.seed), error }, acc: null, wallMs };
}

/** Runs jobs one after another in this process. Thrown errors become crash records. */
export function createRunner(spec: JobSpec) {
  const infos = new Map<string, TrackInfo>();
  return (job: Job): JobResult => {
    const t0 = performance.now();
    let fresh: TrackInfo | undefined;
    try {
      const sim = makeSim(spec, job);
      let info = infos.get(job.track);
      if (!info) infos.set(job.track, (info = fresh = describeTrack(sim, job.track, spec.run.sections)));
      const { record, acc } = runRace(sim, info, spec.run, { index: job.index, seed: job.seed, trace: job.index < TRACE_RACES });
      return { id: job.id, record, acc, wallMs: performance.now() - t0, info: fresh };
    } catch (err: any) {
      return { ...crashResult(job, String(err?.stack ?? err).split('\n').slice(0, 6).join('\n'), performance.now() - t0), info: fresh };
    }
  };
}
