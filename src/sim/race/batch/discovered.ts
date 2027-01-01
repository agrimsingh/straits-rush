// Batch entry over discovered tracks, controllers and hooks. Needs `npm run headless`.
import { relative, resolve } from 'node:path';
import { createFallbackController } from '../../fallback/controller';
import { createRace, createTrackRuntime, tracks } from '../../registry';
import type { TrackRuntime } from '../../trackTypes';
import { loadWorld, world } from '../../world';
import { FIXTURE_IDS, fixtureCourse } from '../fixtures';
import { main } from './batch';
import { anySimRace, raceFactory } from './courserace';
import type { RaceFactory } from './runner';
import { fallbackFactory, jobConfig } from './simrace';

const SELF = 'src/sim/race/batch/discovered.ts';
const ENGINES = ['gameplay', 'fallback', 'sim', 'bare'];

export async function discoveredFactory(o: Record<string, string>): Promise<RaceFactory> {
  const path = o.factory && '/' + relative(process.cwd(), resolve(o.factory));
  if (path) return (await import(/* @vite-ignore */ path)).default;
  const engine = o.engine ?? 'gameplay';
  if (!ENGINES.includes(engine)) throw new Error(`--engine must be one of ${ENGINES.join(', ')}`);
  if (engine === 'bare') return fallbackFactory;
  const ctl = () => (engine === 'fallback' ? createFallbackController() : undefined);
  if (o.course && !tracks.has(o.course) && (engine === 'sim' || !FIXTURE_IDS.includes(o.course)))
    throw new Error(`Unknown course "${o.course}". Known: ${[...FIXTURE_IDS, ...tracks.keys()].join(', ')}`);
  const def = tracks.get(o.course);
  if (def && (engine === 'sim' || !FIXTURE_IDS.includes(o.course))) {
    if (def.inCity) await loadWorld();
    const t: TrackRuntime = createTrackRuntime(def, def.inCity ? [...world.colliders] : []);
    return (job) => anySimRace(createRace({ track: t, config: jobConfig(job), controller: ctl() }), job.timeLimit, job);
  }
  return (job) => raceFactory(fixtureCourse, engine === 'fallback' ? { controller: ctl() } : {})(job);
}

export default (argv: string[]) => main(argv, discoveredFactory, (a) => ['scripts/headless.mjs', SELF, ...a], () => [...tracks.values()].filter((t) => t.layout !== 'open').map((t) => t.id));
