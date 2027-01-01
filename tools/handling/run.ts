// Headless kart handling evaluation. See README.md.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { hashKarts, type Replay } from '../../src/sim/kart/replay';
import { applyTuning, defaultTuning, tuning as liveTuning } from '../../src/sim/kart/tuning';
import { knownMetricIssues, probes } from './lib/known-issues';
import { dashboard } from './lib/plot';
import { rasterise } from './lib/raster';
import { fmt, fmtValue, summarise, toMarkdown, type SeriesFile } from './lib/report';
import { playReplay } from './lib/rig';
import { score, type Stage } from './lib/suite';
import { sanitiseTargets } from './lib/targets';
import { allSuites, cloneTuning, runEvaluation } from './suites';


class UsageError extends Error {}

function main(argv: string[]): number {
  try {
    return run(argv);
  } catch (e) {
    if (!(e instanceof UsageError) && !String((e as { code?: string }).code).startsWith('ERR_PARSE_ARGS')) throw e;
    console.error((e as Error).message);
    return 2;
  }
}

const HELP = `npm run headless -- tools/handling/run.ts [options]
  --out <dir>          output folder (default out/handling)
  --tuning <file>      partial tuning JSON merged over src/sim/kart/tuning.json
  --compare <file>     series.json (or its folder) from another run to overlay
  --label <text>       name for this run
  --suite <a,b>        only these suites: ${allSuites.map((s) => s.id).join(', ')}
  --stage <A|B>        only suites of one stage
  --targets <file>     use another targets file
  --replay <file|dir>  play scripted replays instead and write their traces
  --no-raster          skip PNG/JPG conversion
  --strict             exit 1 if any metric or probe fails, or a metric is missing`;

function run(argv: string[]): number {
  const { values: a } = parseArgs({
    args: argv,
    options: {
      out: { type: 'string', default: 'out/handling' }, tuning: { type: 'string' }, compare: { type: 'string' }, label: { type: 'string' },
      suite: { type: 'string' }, stage: { type: 'string' }, targets: { type: 'string' }, replay: { type: 'string' },
      'no-raster': { type: 'boolean' }, strict: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  });
  if (a.help) {
    console.log(HELP);
    return 0;
  }
  const die = (msg: string): never => {
    throw new UsageError(msg);
  };
  const readJson = (p: string) => {
    if (!existsSync(p)) die(`file not found: ${p}`);
    return JSON.parse(readFileSync(p, 'utf8'));
  };

  const base = defaultTuning();
  const override = a.tuning ? readJson(a.tuning) : undefined;
  function warnUnknown(o: unknown, ref: unknown, path = ''): void {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return;
    for (const [k, v] of Object.entries(o)) {
      const r = (ref as Record<string, unknown> | undefined)?.[k];
      if (r === undefined || typeof r !== typeof v) console.warn(`warning: ignoring unknown tuning key ${path}${k}`);
      else warnUnknown(v, r, `${path}${k}.`);
    }
  }
  warnUnknown(override, base);
  // Move modules or helpers that read the live tuning should see the override too.
  applyTuning(override, liveTuning);
  const tuning = cloneTuning(base, override);
  const out = a.out!;

  if (a.replay) {
    mkdirSync(out, { recursive: true });
    const files = statSync(a.replay).isDirectory() ? readdirSync(a.replay).filter((f) => f.endsWith('.json')).sort().map((f) => join(a.replay!, f)) : [a.replay];
    for (const f of files) {
      const r = readJson(f) as Replay;
      const trace: number[][] = [];
      const rig = playReplay(r, tuning, (q) => {
        if (q.s.tick % 4 === 0) for (const k of q.s.karts) trace.push([q.time, k.id, k.pos.x, k.pos.y, k.pos.z, k.heading, k.speed, k.slipAngle, k.charge].map((v) => +v.toFixed(4)));
      });
      const hash = hashKarts(rig.s.karts);
      writeFileSync(join(out, `replay-${r.name}.json`), JSON.stringify({
        name: r.name, hash, columns: ['t', 'kart', 'x', 'y', 'z', 'heading', 'speed', 'slip', 'charge'], trace,
        events: rig.events.map((e) => ({ t: +e.time.toFixed(4), kart: e.kart, type: e.type, value: e.value, level: e.level, source: e.source })),
      }));
      const counts: Record<string, number> = {};
      for (const e of rig.events) counts[e.type] = (counts[e.type] ?? 0) + 1;
      console.log(`${r.name.padEnd(18)} ${hash}  ${Object.entries(counts).map(([k, n]) => `${k}:${n}`).join(' ')}`);
    }
    return 0;
  }

  let cmp: SeriesFile | undefined;
  if (a.compare) {
    let p = a.compare;
    if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'series.json');
    else if (basename(p) === 'metrics.json') p = join(dirname(p), 'series.json');
    cmp = readJson(p) as SeriesFile;
    if (!cmp.series) die(`${p} is not a series.json from a previous run`);
    if (resolve(p) === resolve(out, 'series.json')) {
      writeFileSync(join(out, 'baseline.json'), JSON.stringify(cmp));
      console.log(`kept the compared run as ${join(out, 'baseline.json')}`);
    }
  }

  const only = a.suite?.split(',');
  for (const s of only ?? []) if (!allSuites.some((x) => x.id === s)) die(`unknown suite '${s}'\n${HELP}`);
  const stage = a.stage?.toUpperCase() as Stage | undefined;
  if (stage && stage !== 'A' && stage !== 'B') die('--stage must be A or B');
  const label = a.label ?? (a.tuning ? basename(a.tuning, '.json') : 'default tuning');

  const t0 = performance.now();
  const res = runEvaluation({ tuning: base, override, only, stage, targets: a.targets ? sanitiseTargets(readJson(a.targets)).set : undefined });
  const ms = Math.round(performance.now() - t0);
  const summary = summarise(res.metrics);
  if (cmp) {
    // Judge the other run against today's targets.
    const now = new Map(res.metrics.map((m) => [m.key, m]));
    cmp = { ...cmp, metrics: cmp.metrics.map((o) => {
      const m = now.get(o.key);
      if (!m || (JSON.stringify(m.target) === JSON.stringify(o.target) && m.tol === o.tol)) return o;
      const sc = score(o.measured, m.target, m.tol, m.mode);
      return sc ? { ...o, target: m.target, tol: m.tol, ...sc, status: sc.score <= 1 + 1e-9 ? 'pass' as const : 'fail' as const } : { ...o, error: null, score: null };
    }) };
  }
  const file: SeriesFile = { label, tuning, metrics: res.metrics, series: res.series };

  const checked = probes.map((p) => ({ id: p.id, title: p.title, problem: p.check(cloneTuning(tuning)), knownBug: p.bug ?? null }));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'metrics.json'), JSON.stringify({ label, summary, errors: res.errors, probes: checked, metrics: res.metrics, info: res.info }, null, 1));
  writeFileSync(join(out, 'series.json'), JSON.stringify(file));
  writeFileSync(join(out, 'metrics.md'), toMarkdown(res.metrics, res.info, label, cmp) +
    `\n## Behaviour probes\n\n${checked.map((c) => `- ${c.problem ? `**fail**: ${c.title} (${c.problem})` : `pass: ${c.title}`}`).join('\n')}\n`);
  const { svg, width, height } = dashboard(file, cmp);
  const svgPath = join(out, 'dashboard.svg');
  writeFileSync(svgPath, svg);
  const raster = a['no-raster'] ? [] : rasterise(svgPath, join(out, 'dashboard'), width, height);
  if (!a['no-raster'] && !raster.length) console.warn('No SVG rasteriser found (rsvg-convert, ffmpeg with librsvg, Chrome, ImageMagick); wrote SVG only.');

  for (const e of res.errors) console.error(`ERROR in suite ${e.suite}: ${e.message}`);
  for (const m of res.metrics) {
    if (m.status === 'fail' || m.status === 'missing')
      console.log(`${m.status.toUpperCase().padEnd(8)} ${m.key.padEnd(30)} ${fmtValue(m.measured, m, true)} vs ${fmtValue(m.target, m)} ±${fmt(m.tol)} ${m.unit} [${m.confidence}]${m.note ? `  (${m.note})` : ''}`);
  }
  if (cmp) {
    const prev = new Map(cmp.metrics.map((m) => [m.key, m]));
    for (const m of res.metrics) {
      const o = prev.get(m.key);
      if (o && (o.status !== m.status || fmtValue(o.measured, o, true) !== fmtValue(m.measured, m, true)))
        console.log(`CHANGED  ${m.key.padEnd(30)} ${fmtValue(o.measured, o, true)} -> ${fmtValue(m.measured, m, true)}${o.status !== m.status ? `  (${o.status} -> ${m.status})` : ''}`);
    }
  }
  for (const c of checked) {
    if (c.problem) console.log(`${'BUG'.padEnd(8)} ${c.id.padEnd(30)} ${c.problem}`);
    else if (c.knownBug) console.log(`FIXED?   ${c.id} now passes; remove its bug note in tools/handling/lib/known-issues.ts`);
  }
  for (const m of res.metrics) if (m.status === 'pass' && knownMetricIssues[m.key]) console.log(`FIXED?   ${m.key} now passes; remove it from tools/handling/lib/known-issues.ts`);
  console.log(`${summary.pass} pass, ${summary.fail} fail, ${summary.missing} missing, ${summary.unmeasured} unmeasured, ${summary.pending} pending Stage B (${ms} ms)`);
  console.log(`wrote ${['metrics.json', 'metrics.md', 'series.json', 'dashboard.svg', ...raster.map((r) => basename(r))].join(', ')} in ${out}`);
  return res.errors.length || (a.strict && (summary.fail + summary.missing > 0 || checked.some((c) => c.problem))) ? 1 : 0;
}

// scripts/headless.mjs calls the default export and ignores its return value, so failures throw.
export default function (argv: string[]): void {
  const code = main(argv);
  if (code !== 0) throw `exit code ${code}`;
}
