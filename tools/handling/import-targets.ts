// Re-import targets from a research file:
//   npm run headless -- tools/handling/import-targets.ts <path/to/targets.json> [--out file] [--merge] [--dry-run]
// The source path may also come from HANDLING_TARGETS_SRC.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { allSuites } from './suites';
import { formatTargets, sanitiseTargets, type TargetSet } from './lib/targets';

function main(argv: string[]): number {
  const args = argv;
  const outIdx = args.indexOf('--out');
  const out = outIdx >= 0 ? args[outIdx + 1] : resolve('tools/handling/targets.json');
  const src = args.find((a, i) => !a.startsWith('--') && (outIdx < 0 || i !== outIdx + 1)) ?? process.env.HANDLING_TARGETS_SRC;
  if (!src) {
    console.error('usage: npm run headless -- tools/handling/import-targets.ts <targets.json> [--out file] [--merge] [--dry-run]');
    return 2;
  }

  const { set, skipped } = sanitiseTargets(JSON.parse(readFileSync(src, 'utf8')));
  if (!Object.keys(set.params).length) {
    console.error('No usable targets found; leaving the current file alone.');
    return 1;
  }
  const prev: TargetSet = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { version: '0', params: {} };
  if (args.includes('--merge')) set.params = { ...prev.params, ...set.params };

  const added = Object.keys(set.params).filter((k) => !prev.params[k]);
  const removed = Object.keys(prev.params).filter((k) => !set.params[k]);
  const changed = Object.keys(set.params).filter((k) => prev.params[k] && JSON.stringify(prev.params[k]) !== JSON.stringify(set.params[k]));
  const measured = allSuites.flatMap((s) => s.keys);
  console.log(`${Object.keys(set.params).length} targets (v${set.version}): ${added.length} added, ${changed.length} changed, ${removed.length} removed`);
  if (!args.includes('--dry-run')) {
    writeFileSync(out, formatTargets(set));
    console.log(`wrote ${out}`);
  }
  if (!Object.keys(prev.params).length) added.length = 0;
  for (const s of skipped) console.warn(`skipped ${s.key}: ${s.reason}`);
  for (const k of added) console.log(`  + ${k}${measured.includes(k) ? '' : ' (no measurement yet)'}`);
  for (const k of changed) console.log(`  ~ ${k}`);
  for (const k of removed) console.log(`  - ${k}${measured.includes(k) ? ' (a measurement still uses this key)' : ''}`);
  return 0;
}

// scripts/headless.mjs calls the default export and ignores its return value, so failures throw.
export default function (argv: string[]): void {
  const code = main(argv);
  if (code !== 0) throw `exit code ${code}`;
}
