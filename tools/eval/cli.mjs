#!/usr/bin/env node
// node tools/eval/cli.mjs <command> [args]
// Each tools/eval/<name>/command.ts is a command exporting `default` of type EvalCommand (lib/args.ts).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, tsLoader, syncAssets } from './lib/node.mjs';

const here = path.join(ROOT, 'tools/eval');
const names = fs.readdirSync(here).filter((d) => fs.existsSync(path.join(here, d, 'command.ts'))).sort();
const [name, ...args] = process.argv.slice(2);
process.chdir(ROOT);
if (name === 'selftest') {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules/vitest/vitest.mjs'), 'run', '--config', 'tools/eval/vitest.config.mjs', ...args], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
const help = !name || ['help', '--help', '-h'].includes(name);

let code = 0;
if (!help && !names.includes(name)) {
  console.error(`Unknown command '${name}'. Available: ${names.join(', ')}`);
  process.exit(2);
}
if (!help && !args.includes('--help')) syncAssets();
const l = await tsLoader();
try {
  if (help) {
    console.log('Usage: node tools/eval/cli.mjs <command> [options]    (`<command> --help` for details)\n');
    for (const n of names) console.log(`  ${n.padEnd(12)} ${(await l.load(`tools/eval/${n}/command.ts`)).default.summary}`);
    console.log(`  ${'selftest'.padEnd(12)} Run the evaluation tools' own tests`);
    console.log('\nDocs: tools/eval/README.md. Paths are relative to the repo root.');
  } else {
    const cmd = (await l.load(`tools/eval/${name}/command.ts`)).default;
    if (args.includes('--help') || args.includes('-h')) console.log(`${cmd.summary}\n\n${cmd.usage.trim()}`);
    else code = (await cmd.run(args)) ?? 0;
  }
} catch (err) {
  console.error(`[eval ${name}] ${process.env.EVAL_DEBUG ? err.stack : err?.message ?? err}`);
  code = 1;
}
await l.close();
process.exit(code || process.exitCode || 0);
