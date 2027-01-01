// Batch entry point: npm run headless -- src/sim/race/batch/cli.ts --course X --races N --class C --items on|off --out DIR
// `npx tsx` also works and hands over to the same Vite-based runner, which module discovery needs.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const TARGET = 'src/sim/race/batch/discovered.ts';
const RUNNER = 'scripts/headless.mjs';

export default async function cli(argv: string[]): Promise<void> {
  const path = '/' + TARGET;
  await (await import(/* @vite-ignore */ path)).default(argv);
}

if (process.argv[1]?.endsWith('cli.ts') && resolve(process.argv[1]) === resolve('src/sim/race/batch/cli.ts')) {
  process.exit(spawnSync(process.execPath, [RUNNER, TARGET, ...process.argv.slice(2)], { stdio: 'inherit' }).status ?? 1);
}
