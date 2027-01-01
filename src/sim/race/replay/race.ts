// Record and replay standalone gameplay races.
import { SIM_HZ, emptyInput, type InputFrame } from '../../types';
import { readInput, writeInput } from '../engine/bridge';
import { hashRace, stepRace } from '../race';
import type { Race, RaceConfig, RacerInput } from '../types';
import { Player, Recorder, type Recording, type ReplayTarget } from './index';

export type RaceMeta = Omit<RaceConfig, 'course' | 'ai' | 'controller' | 'hooks'> & { course: string; version: string; unbounded?: string[] };

export function raceTarget(race: Race): ReplayTarget {
  const inputs: (RacerInput | undefined)[] = race.racers.map(() => undefined);
  return {
    apply: (k, f) => void readInput(f, (inputs[k] ??= {} as RacerInput)),
    step: () => stepRace(race, inputs),
    hash: () => hashRace(race),
  };
}

export function recordRace(race: Race, hashEvery = SIM_HZ) {
  const { course, ai: _a, controller: _c, hooks: _h, ...rest } = race.config;
  const unbounded = Object.keys(rest).filter((k) => (rest as Record<string, unknown>)[k] === Infinity);
  const meta: RaceMeta = { ...JSON.parse(JSON.stringify(rest)), course: course.id, version: course.version, unbounded };
  return new Recorder(raceTarget(race), meta, race.racers.filter((r) => r.entrant.controller === 'human').map((r) => r.id), hashEvery);
}

/** Convert gameplay input for Recorder.step. */
export function racerInput(i: RacerInput): InputFrame {
  const f = emptyInput();
  writeInput(i, f);
  return f;
}

export function replayRace(rec: Recording<RaceMeta>, create: (meta: RaceMeta) => Race) {
  const meta: RaceMeta = { ...rec.meta };
  for (const k of meta.unbounded ?? []) (meta as Record<string, unknown>)[k] = Infinity;
  const race = create(meta);
  if (race.course.version !== rec.meta.version) throw new Error(`Recording is for course version "${rec.meta.version}"`);
  return { race, player: new Player(raceTarget(race), rec) };
}
