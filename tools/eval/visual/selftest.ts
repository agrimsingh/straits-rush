import path from 'node:path';
import { outDir, writeOut, type Args } from '../lib/args';
import { startServer } from '../lib/browser';
import type { Report } from './report';

const EXPECT = ['hole', 'backface', 'zfight', 'pop', 'black'];

/** Runs the fixture clean, then with every fault injected, and checks each detector. */
export async function selftest(a: Args, run: (a: Args) => Promise<Report>): Promise<number> {
  const out = outDir('visual-selftest', a.out);
  const own = a.url ? null : await startServer(a.root && path.resolve(a.root), !!a.prod);
  const common = { ...a, url: a.url ?? own!.url, size: a.size ?? '960x540', sandbox: 'vprobe-faults', path: 'preset', time: a.time ?? '15' };
  try {
    const clean = await run({ ...common, query: 'faults=none', out: path.join(out, 'clean'), baseline: undefined });
    const faulty = await run({ ...common, query: 'faults=all', out: path.join(out, 'faulty'), baseline: path.join(out, 'clean') });
    const rows = EXPECT.map((k) => ({ check: k, detected: faulty.issues.some((i) => i.kind === k && (k === 'pop' || i.view === k)) }));
    const checks = [...rows, { check: 'clean scene quiet', detected: clean.issues.length === 0 }, { check: 'regression fails', detected: faulty.summary.exitCode === 4 }];
    writeOut(path.join(out, 'selftest.json'), { checks });
    for (const c of checks) console.log(`${c.detected ? 'ok  ' : 'FAIL'}  ${c.check}`);
    console.log(out);
    return checks.every((c) => c.detected) ? 0 : 3;
  } finally { await own?.close(); }
}
