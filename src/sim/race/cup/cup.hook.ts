// Saves cup progress as each cup race ends, whoever started it.
import type { SimApi, StepHooks } from '../../sim';
import { attach } from '../race';
import { carriedCup, getCupBook, type CupBook, type CupCommit } from './book';
import { contest, isCupDone, recordCupResult, standings, type CupContest, type CupState, type StandingRow } from './index';

declare module '../../events' {
  interface SimEventMap { 'cup:progress': { cup: string; round: number; rounds: number; done: boolean; improved: boolean } }
}

/** `sim.services.cup` during a cup race. */
export interface CupSession { state: CupState; table: StandingRow[]; contest: CupContest; commit: CupCommit | null; book: CupBook | null }

const open = (sim: SimApi) => {
  const o = sim.config.options, state = carriedCup(o);
  if (!state || !attach(sim)) return;
  const human = sim.karts.some((k) => k.kind === 'player') && !o.autoplay;
  const book: CupBook | null = o.cupBook ?? (human && o.saveCup !== false ? getCupBook() : null);
  // Restarting a cup discards the save of that same run.
  const old = book?.saved()?.state;
  if (book && old && !state.results.length && old.cup.id === state.cup.id && old.classId === state.classId && state.restartedFrom === old.seed) book.abandon();
  sim.services.cup = { state, table: standings(state), contest: contest(state), commit: null, book } satisfies CupSession;
};

const preview = (state: CupState): CupCommit => ({ state, table: standings(state), contest: contest(state), done: isCupDone(state), improved: false });

const hook: StepHooks = {
  id: 'cup', order: 30,
  enabled: (c) => !!c.options.cup?.state && c.options.gameplay !== false,
  init: open,
  onRestore: open,
  lateStep(sim) {
    const c: CupSession | undefined = sim.services.cup, race = sim.services.race;
    if (!c || c.commit || !race?.result) return;
    try {
      const done = c.book ? c.book.commit(c.state, race.result) : preview(recordCupResult(c.state, race.result));
      Object.assign(c, { state: done.state, table: done.table, contest: done.contest, commit: done });
      sim.emit('cup:progress', { cup: done.state.cup.id, round: done.state.results.length, rounds: done.state.cup.trackIds.length, done: done.done, improved: done.improved });
    } catch (e) { console.warn('[cup]', e); delete sim.services.cup; }
  },
};
export default hook;
