import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { defaultTrackId, tracks } from '../../../src/sim/registry';
import { MAX_KARTS } from '../../../src/sim/types';
import { list, log, num, outDir, parseArgs, readJson, ROOT, writeOut, type Args, type EvalCommand } from '../lib/args';
import { TrackAcc } from './aggregate';
import { compare, GATE_FLAGS, METRICS, parseGates } from './gates';
import { DEFAULT_RUN, type Job, type JobResult, type JobSpec, type RunOptions } from './model';
import { buildSummary, writeOutputs, type Summary } from './output';
import { autoWorkers, runPool } from './pool';
import { compareMd } from './report';
import { createRunner, prepareWorld, resolveTracks } from './runner';

const usage = `
node tools/eval/cli.mjs batch [options]
node tools/eval/cli.mjs batch compare <A> <B> [--tolerance 0.1] [--strict] [--all] [--out file]
node tools/eval/cli.mjs batch list

Setup
  --track <id|a,b|all>   Tracks (default: the game's default track). @fixture is a built-in synthetic race
  --races <n>            Races per track (default 20)
  --seed <n|text>        Base seed; race i uses seed+i (default 1)
  --karts <n>            Karts per race, 1-${MAX_KARTS} (default ${MAX_KARTS})
  --class <id>           RaceConfig.speedClass
  --laps <n>             RaceConfig.laps
  --no-items             Race with items off
  --config <json|file>   Extra RaceConfig; the flags above override it
  --max-seconds <s>      Sim-time limit per race (default from track length)
  --cutoff <s>           Seconds after the winner before stragglers are counted DNF (default max(30, half the winning time))
Run
  --workers <n>          Child processes (default: one per core; 0 runs in-process)
  --wall-timeout <s>     Kill a hung worker after this many real seconds per race (default 600, 0 = never)
  --out <dir>            Output folder (default out/eval/batch)
  --no-images            Skip PNG maps and charts
  --quiet                No progress output
Analysis
  --item-window <s>      Window for gain after item use (default 5)
  --overtakes <mode>     auto | events | derived (default auto)
  --overtake-margin <m>  Lead needed for a derived overtake (default 3)
  --stuck-seconds <s>    Standstill counted as stuck when the sim emits no stuck events (default 4)
  --sections <n>         Split the track into n equal sections
Gates (exit code 1 on failure, checked per track)
  --fail-under <rate>    Same as --min-finish-rate. Rates accept 0.95 or 95%
  --min-finish-rate  --max-dnf-rate  --max-crashes
  --max-stuck  --max-falls  --max-respawns  --max-wall-hits  --max-backslides  --min-overtakes   (per race)
  --gate 'metric<=v,...' Any of: ${METRICS.join(', ')}
Compare
  A (baseline) and B (candidate) are summary.json files or their folders.
  --strict exits 1 on any regression. --out writes .json or .md.
`;

const FLAGS = ['track', 'races', 'seed', 'karts', 'class', 'laps', 'config', 'max-seconds', 'cutoff', 'workers', 'wall-timeout', 'out', 'item-window', 'overtakes', 'overtake-margin', 'stuck-seconds', 'sections', 'gate', ...Object.keys(GATE_FLAGS)];

function int(v: unknown, name: string, def: number, lo: number, hi = Infinity) {
  const n = num(v, def);
  if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(`--${name} must be an integer in ${lo}..${hi}`);
  return n;
}
function pos(v: unknown, name: string, def: number, allowZero = true) {
  if (v === undefined) return def;
  const n = num(v, def);
  if (n < 0 || (!allowZero && n === 0)) throw new Error(`--${name} must be ${allowZero ? '>= 0' : '> 0'}`);
  return n;
}

function readConfig(v: unknown): Record<string, any> {
  if (v === undefined) return {};
  const s = String(v).trim();
  let c: any;
  try { c = JSON.parse(s.startsWith('{') ? s : fs.readFileSync(path.resolve(ROOT, s.replace(/^@/, '')), 'utf8')); }
  catch (err: any) { throw new Error(`--config: ${err.message}`); }
  if (!c || typeof c !== 'object' || Array.isArray(c)) throw new Error('--config must be a JSON object');
  return c;
}

export const jobSeed = (seed: number | string, i: number) => (typeof seed === 'number' ? seed + i : `${seed}-${i}`);

export function makeJobs(ids: string[], races: number, seed: number | string): Job[] {
  // Interleave tracks so slower ones do not bunch up at the end.
  const jobs: Job[] = [];
  for (let i = 0; i < races; i++) for (const track of ids) jobs.push({ id: jobs.length, track, index: i, seed: jobSeed(seed, i) });
  return jobs;
}

export async function execute(spec: JobSpec, jobs: Job[], workers: number, wallTimeout = 600, onDone?: (done: number, r: JobResult) => void) {
  const accs = new Map<string, TrackAcc>();
  for (const j of jobs) if (!accs.has(j.track)) accs.set(j.track, new TrackAcc(j.track));
  let done = 0;
  const onResult = (r: JobResult) => { accs.get(r.record.track)!.add(r); onDone?.(++done, r); };
  const t0 = performance.now();
  if (workers === 0) { const run = createRunner(spec); for (const j of jobs) onResult(run(j)); }
  else await runPool(spec, jobs, { workers, wallTimeout, onResult });
  return { accs: [...accs.values()], perf: { workers: Math.max(1, workers), wallSeconds: (performance.now() - t0) / 1000 } };
}

function loadSummary(p: string): Summary {
  const file = path.resolve(ROOT, p);
  return readJson<Summary>(fs.existsSync(file) && fs.statSync(file).isDirectory() ? path.join(file, 'summary.json') : file);
}

function runCompare(argv: string[]) {
  const a = parseArgs(argv, { known: ['tolerance', 'out'], bools: ['strict', 'all'] });
  if (a._.length !== 2) throw new Error('usage: batch compare <A.json> <B.json>');
  const c = compare(loadSummary(a._[0]), loadSummary(a._[1]), pos(a.tolerance, 'tolerance', 0.1));
  const md = compareMd(c, a._[0], a._[1], !!a.all);
  console.log(md);
  if (a.out) writeOut(path.resolve(ROOT, a.out), String(a.out).endsWith('.json') ? c : md);
  return a.strict && c.regressions ? 1 : 0;
}

function commit(): string | undefined {
  try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || undefined; } catch { return undefined; }
}

async function runBatch(a: Args) {
  const races = int(a.races, 'races', 20, 1);
  const gates = parseGates(a);
  const config = readConfig(a.config);
  if (a.class !== undefined) config.speedClass = String(a.class);
  if (a.laps !== undefined) config.laps = int(a.laps, 'laps', 1, 1);
  if (a.items !== undefined) config.items = a.items;
  const rawSeed = a.seed ?? config.seed ?? 1;
  delete config.seed;
  const seed = /^-?\d+$/.test(String(rawSeed)) ? Number(rawSeed) : String(rawSeed);
  const karts = a.karts === undefined ? undefined : int(a.karts, 'karts', MAX_KARTS, 1, MAX_KARTS);
  const run: RunOptions = {
    maxSeconds: pos(a['max-seconds'], 'max-seconds', DEFAULT_RUN.maxSeconds, false),
    cutoff: pos(a.cutoff, 'cutoff', DEFAULT_RUN.cutoff),
    itemWindow: pos(a['item-window'], 'item-window', DEFAULT_RUN.itemWindow, false),
    overtakeMargin: pos(a['overtake-margin'], 'overtake-margin', DEFAULT_RUN.overtakeMargin),
    stuckSeconds: pos(a['stuck-seconds'], 'stuck-seconds', DEFAULT_RUN.stuckSeconds, false),
    sections: int(a.sections, 'sections', 0, 0, 200),
  };
  const mode = String(a.overtakes ?? 'auto');
  if (!['auto', 'events', 'derived'].includes(mode)) throw new Error('--overtakes must be auto, events or derived');

  await prepareWorld();
  const ids = resolveTracks(list(a.track));
  const jobs = makeJobs(ids, races, seed);
  const workers = a.workers === undefined || a.workers === 'auto' ? autoWorkers(jobs.length) : Math.min(jobs.length, int(a.workers, 'workers', 1, 0, 256));
  const dir = outDir('batch', a.out);
  if (!a.quiet) log(`batch: ${jobs.length} races on ${ids.join(', ')} with ${workers || 'no'} worker(s)`);
  const t0 = performance.now();
  let lastLog = t0;
  const { accs, perf } = await execute({ run, config, karts }, jobs, workers, pos(a['wall-timeout'], 'wall-timeout', 600), (done, r) => {
    if (r.record.error) log(`crash on ${r.record.track} seed ${r.record.seed}: ${r.record.error.split('\n')[0]}`);
    const now = performance.now();
    if (!a.quiet && now - lastLog > 5000) {
      lastLog = now;
      log(`${done}/${jobs.length} races, ${(((now - t0) / 1000 / done) * (jobs.length - done)).toFixed(0)}s left`);
    }
  });
  const s = buildSummary(accs, { tracks: ids, races, seed, karts: karts ?? null, config, run, overtakes: mode }, gates, perf);
  s.commit = commit();
  writeOutputs(dir, s, accs, a.images !== false);

  for (const t of s.tracks) {
    const m = t.metrics;
    console.log(`${t.id}: finish ${(t.finishRate * 100).toFixed(1)}%  crashes ${t.crashes}  lap ${m.lap ?? '-'}s  stuck/race ${m.stuck ?? '-'}  falls/race ${m.falls ?? '-'}  overtakes/race ${m.overtakes ?? '-'}  gap ${m.spread ?? '-'}s`);
  }
  console.log(`${s.perf.racesPerMinute} races/min on ${s.perf.workers} worker(s), ${s.perf.realtimeFactor}x realtime, ${s.perf.wallSeconds}s`);
  console.log(`wrote ${path.relative(ROOT, path.join(dir, 'report.md'))}`);
  for (const g of s.gates.results) if (!g.pass) console.error(`GATE FAILED ${g.track}: ${g.gate} (actual ${g.actual ?? 'n/a'})`);
  if (s.overall.crashes === s.overall.races) { console.error('every race crashed'); return 1; }
  return s.gates.pass ? 0 : 1;
}

export default {
  summary: 'Parallel headless AI races with balance metrics, heatmaps and regression checks',
  usage,
  async run(argv) {
    if (argv[0] === 'compare') return runCompare(argv.slice(1));
    if (argv[0] === 'list') {
      await prepareWorld();
      for (const t of tracks.values()) console.log(`${t.id}\t${t.layout}\t${t.laps} laps\t${t.name}${t.stub ? ' [stub]' : ''}${t.id === defaultTrackId() ? ' [default]' : ''}`);
      return 0;
    }
    const a = parseArgs(argv, { known: FLAGS, bools: ['items', 'images', 'quiet'], alias: { n: 'races', t: 'track', j: 'workers' } });
    if (a._.length) throw new Error(`unexpected argument '${a._[0]}' (see --help)`);
    return runBatch(a);
  },
} satisfies EvalCommand;
