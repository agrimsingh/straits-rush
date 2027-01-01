// Re-render plots: npm run headless -- src/sim/race/batch/plot.ts DIR [--out OUT]
import { basename, resolve } from 'node:path';
import { parseArgs, renderPlots } from './batch';

export default function plot([dir, ...rest]: string[]): void {
  if (!dir) throw new Error('usage: plot.ts DIR [--out OUT]');
  for (const f of renderPlots(dir, parseArgs(rest).out)) console.log(f);
}
if (process.argv[1] && basename(resolve(process.argv[1])) === 'plot.ts') plot(process.argv.slice(2));
