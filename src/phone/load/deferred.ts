/** Filled in by tools/phone/load/build.mjs in the separate phone build. Empty everywhere else. */
import type { WorldData } from '../../sim/world';

/** Set for the session when the phone build turns out to lack something. */
export const FULL_BUILD_KEY = 'straits-rush.fullBuild';

export const PHONE_BUILD: {
  /** True inside the separate phone build. */
  on: boolean;
  /** World modules left out of startup, by id. */
  world: Record<string, () => Promise<{ default?: WorldData | WorldData[] }>>;
  /** Desktop modules the build kept reachable, or null when it kept them all. */
  kept: string[] | null;
  /** Loaders of the kept desktop modules, to fetch them while world data loads. */
  early: (() => Promise<unknown>)[];
} = { on: false, world: {}, kept: null, early: [] };
