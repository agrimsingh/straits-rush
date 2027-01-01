// Node orchestration for batches: arguments, worker processes, output files.
import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { isClassId, CLASS_IDS } from '../classes';
import { gapChart, positionChart, traceMap } from './charts';
import { checkTable, evaluate, pairedTable, ratioChecks, sweepTable } from './compare';
import { aggregate, cpuStats, type Metrics } from './metrics';
import { SCENARIOS, proxySkill } from './scenarios';
import { runJob, type BatchJob, type Incident, type Outline, type RaceFactory, type RaceRecord } from './runner';

export const USAGE = `batch --course X --races N [--class standard] [--items on|off|both] [--out DIR]
  [--workers N] [--seed S] [--laps L] [--karts K] [--limit SECONDS] [--trace N] [--plots on|off]
  [--spread on|off] [--courses a,b|all] [--scenario default|spread|equal|proxy|delay] [--proxy mid|novice|ace|N]
  [--pacing on|off|both] [--delay 6] [--delay-at 40]
  [--engine gameplay|fallback|sim|bare] [--options JSON] [--factory file.ts]`;

export function parseArgs(argv: string[]): Record<string, string> {
  const o: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([\w-]+)(?:=(.*))?$/.exec(argv[i]);
    if (!m) throw new Error(`Unexpected argument ${argv[i]}\n${USAGE}`);
    o[m[1]] = m[2] ?? (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : 'on');
  }
  return o;
}

export function makeJobs(o: Record<string, string>): BatchJob[] {
  const num = (k: string, d: number) => { const v = o[k] === undefined ? d : Number(o[k]); if (!Number.isFinite(v) || v < 0) throw new Error(`Bad --${k}`); return v; };
  const classId = o.class ?? 'standard';
  if (!isClassId(classId)) throw new Error(`--class must be one of ${CLASS_IDS.join(', ')}`);
  const items = o.items ?? 'on';
  if (items !== 'on' && items !== 'off') throw new Error('--items must be on or off');
  const n = num('races', 10), seed = num('seed', 1), traces = o.trace === 'on' ? n : num('trace', Math.min(n, 3));
  const sc = o.scenario;
  if (sc && !(SCENARIOS as readonly string[]).includes(sc)) throw new Error(`--scenario must be one of ${SCENARIOS.join(', ')}`);
  if (o.proxy) proxySkill(o.proxy, classId);
  const extra: Partial<BatchJob> = { ...(sc && { scenario: sc }), ...(o.proxy && { proxy: o.proxy }), ...(o.pacing && { pacing: o.pacing !== 'off' }), ...(sc === 'delay' && { delayAt: num('delay-at', 40), delay: num('delay', 6) }) };
  return Array.from({ length: n }, (_, index) => ({ ...extra,
    index, course: o.course, seed: seed + index, classId, items: items === 'on', timeLimit: num('limit', 400),
    laps: o.laps ? num('laps', 1) : undefined, karts: o.karts ? num('karts', 12) : undefined,
    trace: index < traces, spread: (o.spread ?? 'on') === 'on', options: o.options ? JSON.parse(o.options) : undefined,
  }));
}

const log = (s: string) => process.stderr.write(s + '\n');

async function work(factory: RaceFactory, dir: string) {
  const jobs: BatchJob[] = JSON.parse(readFileSync(join(dir, 'jobs.json'), 'utf8'));
  for (const j of jobs) {
    try { closeSync(openSync(join(dir, `${j.index}.claim`), 'wx')); } catch { continue; }
    writeFileSync(join(dir, `${j.index}.json`), JSON.stringify(await runJob(factory, j, () => performance.now())));
  }
}

export function renderPlots(dir: string, out = dir): string[] {
  const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const m: Metrics = read('metrics.json'), sc = read('scene.json') as { outline: Outline[]; incidents: Incident[] };
  const td = join(dir, 'traces');
  const traces: RaceRecord[] = existsSync(td) ? readdirSync(td).filter((f) => f.endsWith('.json')).sort().map((f) => read(`traces/${f}`)) : [];
  mkdirSync(out, { recursive: true });
  const files: string[] = [];
  const save = (f: string, b: Uint8Array) => { writeFileSync(join(out, f), b); files.push(join(out, f)); };
  save('traces.jpg', traceMap(sc.outline, sc.incidents, traces, m));
  traces.forEach((t, i) => {
    save(`positions-${t.index}.jpg`, positionChart(t));
    if (i === 0) save(`gaps-${t.index}.jpg`, gapChart(t));
  });
  return files;
}

export function writeBatch(dir: string, recs: RaceRecord[], workers: number, wall: number, job?: BatchJob) {
  recs.sort((a, b) => a.index - b.index);
  mkdirSync(dir, { recursive: true });
  rmSync(join(dir, 'traces'), { recursive: true, force: true });
  const metrics = aggregate(recs), cpu = cpuStats(recs, workers, wall);
  const scenario = job?.scenario ?? (job?.spread ? 'spread' : 'default');
  const targets = evaluate(metrics, scenario, job?.proxy);
  writeFileSync(join(dir, 'metrics.json'), JSON.stringify({ scenario, pacing: job?.pacing ?? true, ...metrics, targets, cpu }, null, 1));
  writeFileSync(join(dir, 'summary.md'), `## ${metrics.course} ${metrics.classId} items ${metrics.items ? 'on' : 'off'} ${scenario}\n\n${checkTable(targets)}\n`);
  writeFileSync(join(dir, 'scene.json'), JSON.stringify({ outline: recs[0]?.outline ?? [], incidents: recs.flatMap((r) => r.incidents) }));
  for (const r of recs) if (r.trace) {
    mkdirSync(join(dir, 'traces'), { recursive: true });
    writeFileSync(join(dir, 'traces', `race-${String(r.index).padStart(4, '0')}.json`), JSON.stringify({ ...r, outline: undefined }));
  }
  return { ...metrics, targets, cpu };
}

export type Launcher = (args: string[]) => string[];

/** `make` builds this process's factory; `launch` gives argv for a child that reruns the same entry. */
export async function main(argv: string[], make: (o: Record<string, string>) => Promise<RaceFactory>, launch: Launcher, list?: () => string[]): Promise<ReturnType<typeof writeBatch> | void> {
  const o = parseArgs(argv);
  if (o.help || (!o.course && !o.courses && !o.worker)) { log(USAGE); return; }
  if (!o.worker && (o.courses || o.items === 'both' || o.pacing === 'both')) return sweep(o, make, launch, list);
  const factory = await make(o);
  if (o.worker) return work(factory, o.worker);
  const jobs = makeJobs(o);
  if (!jobs.length) throw new Error('--races must be positive');
  const workers = Math.max(1, Math.min(jobs.length, Number(o.workers ?? availableParallelism())));
  const dir = o.out ?? join('out', 'batch', `${o.course}-${jobs[0].classId}-${jobs[0].items ? 'on' : 'off'}`);
  const t0 = performance.now();
  let recs: RaceRecord[] = [];
  if (workers === 1) for (const j of jobs) recs.push(await runJob(factory, j, () => performance.now()));
  else {
    const tmp = mkdtempSync(join(tmpdir(), 'race-batch-'));
    writeFileSync(join(tmp, 'jobs.json'), JSON.stringify(jobs));
    const kids = Array.from({ length: workers }, () => spawn(process.execPath, launch([...argv, '--worker', tmp]), { stdio: ['ignore', 'ignore', 'inherit'] }));
    const timer = setInterval(() => log(`${readdirSync(tmp).filter((f) => f.endsWith('.json')).length - 1}/${jobs.length}`), 10000);
    try {
      await Promise.all(kids.map((c) => new Promise<void>((ok, no) => { c.on('error', no); c.on('exit', (code) => (code ? no(new Error(`Worker exited with ${code}`)) : ok())); })));
      recs = jobs.map((j) => JSON.parse(readFileSync(join(tmp, `${j.index}.json`), 'utf8')));
    } finally { clearInterval(timer); kids.forEach((c) => c.kill()); rmSync(tmp, { recursive: true, force: true }); }
  }
  const m = writeBatch(dir, recs, workers, performance.now() - t0, jobs[0]);
  if (o.plots !== 'off') renderPlots(dir);
  console.log(JSON.stringify({ out: dir, races: m.races, finishRate: m.completion.finishRate, winner: m.completion.winnerTime.median, spreadPct: m.spread.firstToLastPct.median, respawns: m.respawns.perRacer, overtakes: m.action.overtakes.mean, msPerTick: m.cpu.msPerTick, wall: m.cpu.wallSeconds }));
  if (!o.quiet) console.log(checkTable(m.targets));
  return m;
}

/** Several courses and/or paired variants, then one combined summary. */
async function sweep(o: Record<string, string>, make: (o: Record<string, string>) => Promise<RaceFactory>, launch: Launcher, list?: () => string[]) {
  const { courses, out, ...rest } = o;
  const ids = courses === 'all' ? list?.() ?? [] : (courses ?? o.course).split(',');
  const root = out ?? join('out', 'batch', 'sweep');
  const runs: { name: string; m: Metrics; checks: ReturnType<typeof evaluate> }[] = [];
  const doc: string[] = [];
  const variants = (key: string, dflt: string) => (o[key] === 'both' ? ['on', 'off'] : [o[key] ?? dflt]);
  for (const id of ids) {
    const pair: Record<string, Metrics> = {};
    for (const items of variants('items', 'on')) for (const pacing of variants('pacing', 'on')) {
      const tag = [o.items === 'both' && `items-${items}`, o.pacing === 'both' && `pacing-${pacing}`].filter(Boolean).join('_');
      const args = { ...rest, course: id, items, quiet: 'on', out: join(root, tag ? `${id}_${tag}` : id), ...(o.pacing && { pacing }) };
      const m = (await main(Object.entries(args).flatMap(([k, v]) => [`--${k}`, v]), make, launch))!;
      pair[`${items}/${pacing}`] = m;
      runs.push({ name: `${id}${tag ? ' ' + tag : ''}`, m, checks: m.targets });
    }
    for (const p of variants('pacing', 'on')) if (pair[`on/${p}`] && pair[`off/${p}`]) doc.push(`## ${id}: items on vs off (pacing ${p})\n\n${pairedTable(pair[`on/${p}`], pair[`off/${p}`], 'on', 'off')}\n\n${checkTable(ratioChecks(pair[`on/${p}`], pair[`off/${p}`]))}`);
    for (const i of variants('items', 'on')) if (pair[`${i}/on`] && pair[`${i}/off`]) doc.push(`## ${id}: pacing on vs off (items ${i})\n\n${pairedTable(pair[`${i}/on`], pair[`${i}/off`], 'on', 'off')}`);
  }
  const text = ['## Targets', sweepTable(runs), ...doc].join('\n\n') + '\n';
  writeFileSync(join(root, 'summary.md'), text);
  writeFileSync(join(root, 'summary.json'), JSON.stringify(runs.map((r) => ({ name: r.name, targets: r.checks })), null, 1));
  console.log(text);
}
