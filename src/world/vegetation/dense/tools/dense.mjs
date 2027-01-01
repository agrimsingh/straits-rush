#!/usr/bin/env node
// node src/world/vegetation/dense/tools/dense.mjs --help
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../../..');
const r = spawnSync(process.execPath, [resolve(root, 'tools/eval/lib/node.mjs'), resolve(here, 'run.ts'), ...process.argv.slice(2)], { stdio: 'inherit', cwd: root, env: { EVAL_NO_SYNC: '1', ...process.env } });
process.exit(r.status ?? 1);
