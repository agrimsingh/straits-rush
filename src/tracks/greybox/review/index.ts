// Review scenarios for the greybox stage.
//   /?standalone=greybox&review=<id>
//   add &pin=<encoded JSON ReviewPin> to reuse a start
// or with the capture tool: --url '...&manual=1' --before "void window.__greybox.installReview('<id>')" --step 'window.__review.step(dt)'
import { expandReplay, neutralInput, SIM_DT, SIM_HZ } from '../../../sim/kart';
import type { GreyboxStage } from '../stage/types';
import { Observer, SAMPLE_EVERY } from './rehearse';
import { evaluate, prepare, type ReviewPin, type ReviewResult } from './runner';

export { scenarioIds, type PinStatus, type ReviewPin, type ReviewResult } from './runner';

export interface ReviewHandle {
  readonly id: string;
  readonly duration: number;
  readonly where: string;
  /** Outcome predicted by the offline rehearsal, including the suggested still time. */
  readonly expected: ReviewResult;
  /** Seconds played so far. */
  readonly time: number;
  readonly done: boolean;
  /** Manual mode only: advance the stage and observe. */
  step(dt: number, render?: boolean): void;
  /** What actually happened on the stage so far. */
  result(): ReviewResult;
  /** Manual mode only: fast-forward to the end without drawing. */
  run(): ReviewResult;
  restart(): void;
  dispose(): void;
}

declare global {
  interface Window {
    __review?: ReviewHandle;
  }
}

/**
 * Take over a mounted stage with a scripted scenario. Open the stage with manual=1 to step it.
 * Pass `expected.pin` from an earlier run to reuse its start.
 */
export function installReview(id: string, stage: GreyboxStage | undefined = window.__greybox, pin?: ReviewPin | null, strict = false): ReviewHandle {
  if (!stage) throw new Error('installReview: window.__greybox is not mounted');
  window.__review?.dispose();
  const g = stage;
  const p = prepare(id, g.track, pin, strict);
  const inputs = expandReplay(p.replay.karts[0]);
  const idle = neutralInput();
  const endTick = Math.round(p.duration * SIM_HZ);
  let ob = new Observer();
  const off = g.onEvent((e) => {
    if (g.session.tick <= endTick) ob.event(e);
  });

  const restart = () => {
    g.setDriver((_k, s) => {
      if (s.tick < endTick && s.tick % SAMPLE_EVERY === 0) ob.sample(s, SAMPLE_EVERY * SIM_DT);
      return inputs[s.tick] ?? idle;
    });
    ob = new Observer();
    g.restart({ replay: p.replay });
    g.advance(0, true);
  };

  const handle: ReviewHandle = {
    id,
    duration: p.duration,
    where: p.where,
    expected: p.expected,
    get time() {
      return g.session.tick * SIM_DT;
    },
    get done() {
      return g.session.tick >= endTick;
    },
    step(dt, render = true) {
      g.advance(dt, render);
    },
    result() {
      const r = evaluate(p.scenario, p.where, p.duration, ob.o);
      return { ...r, stillAt: p.expected.stillAt, pin: p.pin, ...(p.pinStatus ? { pinStatus: p.pinStatus } : {}) };
    },
    run() {
      if (g.session.tick < endTick) g.advance((endTick - g.session.tick) * SIM_DT, false);
      return handle.result();
    },
    restart,
    dispose() {
      off();
      g.setDriver(null);
      if (window.__review === handle) delete window.__review;
    },
  };
  restart();
  window.__review = handle;
  return handle;
}
