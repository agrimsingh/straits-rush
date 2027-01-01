#!/usr/bin/env node
// Bake occlusion and night light for one landmark or part.
// node src/world/landmarks/_kit/bake/tool/bake.mjs <id>[/<part>] --out <dir> [--lod 0,1] [--draft] [--png dir]
//   [--size N] [--rays N] [--threads N] [--quality medium] [--assets dir] [--tier high|ultra]
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../..');
const args = process.argv.slice(2);
if (!args.length || args[0].startsWith('-')) {
  console.error('usage: bake.mjs <id>[/<part>] --out <dir> [--lod 0,1] [--draft] [--png dir] [--size N] [--rays N] [--threads N] [--quality medium] [--tier high|ultra]');
  process.exit(2);
}
for (const f of ['--out', '--png', '--assets']) { const i = args.indexOf(f); if (i >= 0 && args[i + 1]) args[i + 1] = resolve(args[i + 1]); }
const r = spawnSync(process.execPath, ['scripts/headless.mjs', 'src/world/landmarks/_kit/bake/tool/run.ts', ...args], { cwd: root, stdio: 'inherit' });
process.exit(r.status ?? 1);
