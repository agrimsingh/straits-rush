// Readings for the straight-line drift exploit; the pass/fail checks are probes in lib/known-issues.ts.
import { SNAKE_PATTERNS, bestSnake, type SnakeResult } from '../lib/snake';
import type { Suite } from '../lib/suite';

const describe = ({ pattern: p }: SnakeResult) =>
  `tier ${p.tier}, stick ${p.bias}${p.lead ? ` after ${p.lead} s of counter-steer` : ''}, ${p.rest} s between drifts`;

export const snakeSuite: Suite = {
  id: 'snake',
  stage: 'B',
  keys: [],
  measure(ctx) {
    ctx.info.patterns = SNAKE_PATTERNS.length;
    for (const [name, s] of [['walled16m', bestSnake(ctx.tuning, 'standard', 8)], ['open', bestSnake(ctx.tuning)]] as const) {
      ctx.info[`${name}.gain`] = s.gain;
      ctx.info[`${name}.width`] = s.width;
      ctx.info[`${name}.best`] = describe(s);
    }
  },
};
