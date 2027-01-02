#!/usr/bin/env node
// Release check on total process memory of the first race. `npm run qa:memory`. See scripts/qa/MEMORY.md.
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { cleanupAll, git, HOME_ROOT, installSignals, QA_DIR, run } from './lib/common.mjs';
import { locateChrome, makeMeter, runOnce, serve, settleMachine } from './lib/memory/browser.mjs';
import { header, render, runLine, runName } from './lib/memory/report.mjs';
import { aggregate, compare, evaluate, EXIT, MIB, noiseWarnings, parseCli, parseConfig, resolveOptions, schedule, scrubber, showPath, UsageError } from './lib/memory/rules.mjs';

const HELP = `usage: npm run qa:memory -- [options]

Opens a production build in a fresh Chrome, goes through the menus into the first race,
drives, and checks peak renderer + GPU process memory against scripts/qa/memory-budget.json.

  --dist <dir>          build to test (default dist)
  --url <url>           test a running server instead
  --build               rebuild dist/ first
  --runs <n>            measured runs per build (default 1, or 3 with --compare)
  --no-warmup           skip the discarded warm-up run that precedes measuring
  --compare <dir|url>   baseline to compare against, alternating runs (alias --baseline)
  --compare-query <q>   extra URL params for the baseline only; alone, compares one build with itself
  --labels <a,b>        names for baseline and candidate
  --quality <tier>      pin low, medium, high or ultra (default auto: plain URL)
  --query <a=1&b=2>     extra URL params; menu=1 and loadGuard=1 are added
  --budget <MiB|off>    override the configured budget
  --judge <median|max>  which peak of several runs is held to the budget
  --config <file>       another config file
  --json <file>         write the full report here (default out/memory/report.json)
  --seconds <n>         seconds of racing (default 20)
  --skip <n>            move n tracks along on the track screen
  --gc                  also record memory after a forced collection, taken after the measured window
  --size <WxH>          window size (default 1280x800)
  --chrome <path>       browser binary (or CHROME_PATH)
  --chrome-args "<a>"   extra browser flags
  --headless, --headed  force a window mode
  --allow-software      measure even with software rendering
  --quiet               one line per run

Exit codes: 0 pass, 1 over budget or failed run, 2 the check could not start.`;

const root = realpathSync(HOME_ROOT);
const extra = [[resolve(HOME_ROOT), '.']];
let scrub = scrubber({ root, extra });
const say = (s = '') => console.log(scrub(s));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadConfig(file) {
  const f = file ? resolve(file) : join(QA_DIR, 'memory-budget.json');
  let raw;
  try { raw = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { throw new UsageError(`cannot read config ${showPath(f, root)}: ${e.code ?? e.message}`); }
  return parseConfig(raw);
}

async function main() {
  const cli = parseCli(process.argv.slice(2));
  if (cli.help) { console.log(HELP); return EXIT.pass; }
  const config = loadConfig(cli.config);
  const opts = resolveOptions(cli, config, join(root, 'dist'));
  if (typeof WebSocket === 'undefined') throw new UsageError('Node 22 or newer is required');
  installSignals();
  const chrome = locateChrome(opts.chrome);
  const meter = await makeMeter();

  if (opts.build) {
    say('Building dist/ ...');
    const r = await run(process.execPath, [join(QA_DIR, 'lib', 'build.mjs'), root], { cwd: root, timeout: 600000 });
    if (!r.ok) throw new UsageError(`build failed:\n${r.out.trim().split('\n').slice(-15).join('\n')}`);
  }

  const servers = new Map();
  for (const s of opts.sides) {
    if (s.kind === 'url') { s.name = s.target; s.base = s.target; continue; }
    const dir = resolve(s.target);
    if (!existsSync(join(dir, 'index.html'))) throw new UsageError(`no index.html in ${showPath(dir, root)}; run npm run build or pass --build`);
    extra.push([dir, showPath(dir, root)]);
    if (!servers.has(dir)) servers.set(dir, await serve(dir));
    s.server = servers.get(dir); s.base = s.server.url; s.name = showPath(dir, root);
  }
  scrub = scrubber({ root, extra });

  const rep = {
    version: 1, startedAt: new Date().toISOString(), commit: git(root, ['rev-parse', '--short', 'HEAD']).out || null,
    unit: 'MiB', method: meter.method, provisional: config.provisional && opts.budget === null,
    budget: opts.budget ?? config.budgetMiB, machine: { platform: process.platform, arch: process.arch, cores: cpus().length, memoryMiB: Math.round(totalmem() / MIB) },
    options: { runs: opts.runs, warmup: opts.warmup, warmupSeconds: opts.warmupSeconds, quality: opts.quality, judge: opts.judge, menuSeconds: opts.menuSeconds, raceSeconds: opts.raceSeconds, window: opts.window, sampleMs: opts.sampleMs, skip: opts.skip, gc: opts.gc, chromeArgs: opts.chromeArgs },
    sides: opts.sides.map(({ role, label, name, query, pinned }) => ({ role, label, name, query, pinned })),
    runs: [], summary: {}, diff: null, verdict: null,
  };
  const file = opts.json ? resolve(opts.json) : join(root, 'out', 'memory', 'report.json');
  const save = () => writeFileSync(file, JSON.stringify(rep, (_, v) => (typeof v === 'string' ? scrub(v) : v), 1) + '\n');
  try {
    if (statSync(file, { throwIfNoEntry: false })?.isDirectory()) throw new Error('it is a folder');
    mkdirSync(dirname(file), { recursive: true }); save();
  } catch (e) { throw new UsageError(`cannot write ${showPath(file, root)}: ${e.code ?? e.message}`); }

  say(header(rep));
  const plan = schedule(opts.sides, opts.runs, opts.warmup);
  for (const [i, step] of plan.entries()) {
    if (i) await sleep(opts.cooldownSeconds * 1000);
    const s = opts.sides.find((x) => x.role === step.side);
    const u = new URL(s.base);
    const url = s.query ? `${u.origin}${u.pathname}?${s.query}${u.hash}` : u.href;
    const name = runName(step, rep.sides);
    say(`\n[${i + 1}/${plan.length}] ${name}${step.warmup ? ' (discarded)' : ''}`);
    const machine = step.warmup ? null : await settleMachine();
    const t0 = Date.now();
    const before = s.server ? { ...s.server.stats, missing: s.server.stats.missing.length } : null;
    const r = await runOnce({ chrome, meter, url, pinned: s.pinned, opts, warmup: step.warmup, raceSeconds: step.warmup ? Math.min(opts.warmupSeconds, opts.raceSeconds) : opts.raceSeconds, log: opts.quiet ? undefined : (m) => say(`  ${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s  ${m}`) });
    if (machine) { r.machine = machine; r.warnings.push(...noiseWarnings(machine)); }
    if (before) {
      const st = s.server.stats, missing = st.missing.slice(before.missing);
      r.downloadMiB = Math.round((st.bytes - before.bytes) / MIB); r.requests = st.requests - before.requests; r.missing = missing.slice(0, 20);
      if (missing.length) r.warnings.push(`${missing.length} missing files, first ${missing[0]}`);
    }
    if (r.errors.length && !r.error) r.warnings.push(`${r.errors.length} page errors, first: ${r.errors[0]}`);
    rep.runs.push({ ...step, ...r });
    say(`  ${runLine(r)}`);
    save();
    // Problems with the machine or the options repeat on every run.
    if (['setup', 'browser', 'unreachable'].includes(r.kind)) break;
  }
  for (const s of servers.values()) s.close();

  rep.method = rep.runs.find((r) => r.samples)?.method ?? rep.method;
  for (const s of opts.sides) rep.summary[s.role] = aggregate(rep.runs, s.role);
  if (opts.comparing) rep.diff = compare(rep.summary.baseline, rep.summary.candidate);
  rep.verdict = evaluate(rep.runs, { sides: opts.sides, budgetMiB: config.budgetMiB, budget: opts.budget, judge: opts.judge });
  rep.finishedAt = new Date().toISOString();
  save();
  say(render(rep));
  say(`Report: ${showPath(file, root)}`);
  const setup = rep.runs.every((r) => ['setup', 'browser', 'unreachable'].includes(r.kind));
  return setup ? EXIT.error : EXIT[rep.verdict.status];
}

let code;
try { code = await main(); } catch (e) {
  console.error(scrub(e instanceof UsageError ? `memory check: ${e.message}\n(see --help)` : `memory check could not run: ${e?.stack ?? e}`));
  code = EXIT.error;
}
cleanupAll();
// Let piped output drain before exiting.
await Promise.all([process.stdout, process.stderr].map((s) => new Promise((r) => s.write('', r))));
process.exit(code);
