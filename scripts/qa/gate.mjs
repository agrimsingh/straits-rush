#!/usr/bin/env node
// Integration gate. `npm run qa` / `npm run qa:quick`. See scripts/qa/README.md.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { dep, fileIn, finding, git, HOME_ROOT, installSignals, list, onExit, parseArgs, QA_DIR, repoFiles, round, run } from './lib/common.mjs';
import { checkRepoContract } from './lib/contract.mjs';
import { repoHealth } from './lib/hygiene.mjs';
import { runMatrix } from './lib/matrix.mjs';
import { gateDefault, memoryStage, wantsMemory } from './lib/memory/integrate.mjs';
import { markdown, sortFindings, verdict } from './lib/report.mjs';
import { addWorktree, prepare } from './lib/worktree.mjs';

const STAGES = ['typecheck', 'test', 'build', 'size', 'hygiene', 'contract', 'sim', 'eval', 'browser', 'memory'];
const A = parseArgs(process.argv.slice(2), ['root', 'ref', 'out', 'only', 'skip', 'case', 'lock', 'budget', 'label', 'eval']);
if (A.help) {
  console.log(`usage: node scripts/qa/gate.mjs [options]
  --quick            reduced matrix, aims for under 2 minutes
  --ref=<ref>        test a git ref in a temporary worktree (e.g. origin/main)
  --root=<dir>       test another checkout
  --out=<dir>        output folder (default out/qa)
  --only=a,b         run only these stages
  --skip=a,b         skip these stages
  --case=<text>      only browser cases whose name contains <text>
  --budget=<sec>     time budget for the browser matrix
  --memory           also run the process memory check (scripts/qa/MEMORY.md)
  --strict           exit nonzero on warnings too
  --eval=a,b         also run these tools/eval/cli.mjs commands
  --dev              use the vite dev server for the browser stage
  --no-sync          do not run scripts/sync-assets.mjs first
stages: ${STAGES.join(', ')} (memory is opt-in)`);
  process.exit(0);
}
installSignals();
const quick = !!A.quick;
const out = resolve(A.out ?? join(HOME_ROOT, 'out', 'qa'));
let root = resolve(A.root ?? HOME_ROOT), wt, offExit;
const t0 = Date.now();
if (A.ref) {
  wt = addWorktree(root, A.ref);
  offExit = onExit(() => wt.remove());
  await syncAssets(root);
  try { await prepare(wt.dir, root); } catch (e) { console.error(e.message); wt.remove(); process.exit(1); }
  root = wt.dir;
} else await syncAssets(root);
async function syncAssets(dir) {
  if (A['no-sync'] || !existsSync(join(dir, 'scripts/sync-assets.mjs'))) return;
  await run(process.execPath, ['scripts/sync-assets.mjs'], { cwd: dir, timeout: 120000 });
}

mkdirSync(out, { recursive: true });
for (const f of ['shots', 'logs', 'report.json', 'report.md', 'contact-sheet.jpg', 'sim.json']) rmSync(join(out, f), { recursive: true, force: true });
mkdirSync(join(out, 'logs'));

const only = list(A.only), skip = new Set(list(A.skip));
for (const s of [...only, ...skip]) if (!STAGES.includes(s)) { console.error(`unknown stage '${s}' (${STAGES.join(', ')})`); process.exit(2); }
const enabled = (s) => (!only.length || only.includes(s)) && !skip.has(s);

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const commit = git(root, ['rev-parse', 'HEAD']).out || 'unknown';
const branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).out;
const report = { status: 'pass', mode: quick ? 'quick' : 'full', ref: A.label ?? A.ref ?? branch, commit, dirty: !!git(root, ['status', '--porcelain', '--untracked-files=no']).out, startedAt: new Date(t0).toISOString(), stages: [], findings: [], data: {} };
const node = (args, timeout = quick ? 300000 : 600000) => run(process.execPath, args, { cwd: root, timeout });
const npm = (s, timeout) => run('npm', ['run', '-s', s], { cwd: root, timeout });
console.log(`QA gate (${report.mode}) ${report.ref} @ ${commit.slice(0, 8)} -> ${out}`);

async function stage(name, fn) {
  if (!enabled(name)) return;
  const s0 = Date.now();
  let r;
  try { r = await fn(); } catch (e) { r = { findings: [finding(name, 'fail', 'stage-crashed', e.stack ?? e, { file: 'scripts/qa/gate.mjs' })], summary: 'crashed' }; }
  if (!r) return;
  const findings = r.findings ?? [];
  const st = { name, status: r.skipped && !findings.some((f) => f.severity === 'fail') ? 'skipped' : verdict(findings), summary: r.summary ?? `${findings.length} findings`, ms: Date.now() - s0, order: STAGES.indexOf(name) };
  report.stages.push(st); report.findings.push(...findings);
  console.log(`[${st.status}] ${name} (${round(st.ms / 1000)}s) ${st.summary}`);
}
// Serialises browser runs when several gates share one machine.
async function lock(dir) {
  for (;;) {
    try { mkdirSync(dir); writeFileSync(join(dir, 'pid'), String(process.pid)); break; } catch {
      try { const pid = Number(readFileSync(join(dir, 'pid'), 'utf8')); try { process.kill(pid, 0); } catch { rmSync(dir, { recursive: true, force: true }); } } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  const free = () => rmSync(dir, { recursive: true, force: true });
  const off = onExit(free);
  return () => { off(); free(); };
}
const saveLog = (name, r) => writeFileSync(join(out, 'logs', `${name}.log`), r.out);
const cmdFail = (name, r, rule = `${name}-failed`) => {
  const at = name === 'build' ? r.out.search(/error during build/) : -1;
  if (at >= 0 && !r.timedOut) return finding(name, 'fail', rule, r.out.slice(at).split('\n').filter((l) => l.trim() && !/^\s+at /.test(l)).slice(1, 8).join('\n'), { file: fileIn(r.out.slice(at)) });
  const tail = r.out.trim().split('\n').filter((l) => !/^\s*(>|$)/.test(l)).slice(-25).join('\n');
  const file = fileIn(r.out.split('\n').filter((l) => /error|FAIL|❯|×/i.test(l)).join('\n')) ?? fileIn(tail);
  return finding(name, 'fail', r.timedOut ? `${name}-timeout` : rule, r.timedOut ? `timed out after ${round(r.ms / 1000)}s\n${tail}` : tail || `exit ${r.code}`, { file });
};

// Static checks first: they are cheap and feed the rest.
const files = repoFiles(root);
const tsMod = await dep(root, 'typescript');
const ts = tsMod.createSourceFile ? tsMod : tsMod.default;
const health = enabled('size') || enabled('hygiene') ? await repoHealth(root, files, ts) : null;
await stage('size', () => { report.data.size = health.size; return { findings: health.sizeFindings, summary: `${(health.size.gzipBytes / 1048576).toFixed(2)} MB gzipped` }; });
await stage('hygiene', () => ({ findings: health.hygiene }));
let contract = checkRepoContract(root, files, { ts });

// Optional reuse of tools/eval: tools/eval/gate.json = { "stages": [{ "name", "cmd": [..], "quick": [..] | false, "replaces": "sim", "timeout": 300, "severity": "fail" }] }
let evalStages = [];
const evalFindings = [];
const manifest = join(root, 'tools/eval/gate.json');
if (existsSync(manifest)) {
  try { const m = JSON.parse(readFileSync(manifest, 'utf8')); evalStages = (Array.isArray(m) ? m : m.stages ?? []).filter((s) => Array.isArray(s.cmd) && !(quick && s.quick === false)); }
  catch (e) { evalFindings.push(finding('eval', 'warn', 'bad-manifest', e.message, { file: 'tools/eval/gate.json' })); }
} else {
  for (const s of Object.keys(pkg.scripts ?? {})) if (/^eval:(gate|smoke|check|quick)$/.test(s)) evalStages.push({ name: s, cmd: ['npm', 'run', '-s', s] });
  if (existsSync(join(root, 'tools/eval/cli.mjs'))) {
    for (const n of ['gate', 'smoke', 'regress', 'regression']) if (existsSync(join(root, `tools/eval/${n}/command.ts`))) evalStages.push({ name: n, cmd: [process.execPath, 'tools/eval/cli.mjs', n] });
  }
  for (const n of list(A.eval)) evalStages.push({ name: n, cmd: [process.execPath, 'tools/eval/cli.mjs', ...n.split(/\s+/)] });
}
if (enabled('eval') && existsSync(join(root, 'tools/eval')) && !evalStages.length && !evalFindings.length) evalFindings.push(finding('eval', 'info', 'not-wired', 'tools/eval exists but exposes nothing to the gate (add tools/eval/gate.json or an eval:gate script)', { file: 'tools/eval/', owner: 'eval' }));
const replaced = new Set(enabled('eval') ? evalStages.map((s) => s.replaces).filter(Boolean) : []);

let built = false;
const simOpts = quick ? { races: 1, seconds: 15, overlap: false, countdown: false, budgetMs: 25000 } : { races: 4, seconds: 60, budgetMs: 240000 };
await Promise.all([
  stage('typecheck', async () => {
    const r = /tsc --noEmit$/.test(pkg.scripts?.typecheck ?? '') ? await node(['--max-old-space-size=6144', 'node_modules/typescript/bin/tsc', '--noEmit', '--pretty', 'false']) : await npm('typecheck');
    saveLog('typecheck', r);
    if (r.ok) return { summary: 'clean' };
    const byFile = new Map();
    for (const m of r.out.matchAll(/^([^\s(][^(]*)\((\d+),\d+\): (error TS\d+: .*)$/gm)) byFile.set(m[1], [...(byFile.get(m[1]) ?? []), `L${m[2]} ${m[3]}`]);
    if (!byFile.size || r.timedOut) return { findings: [cmdFail('typecheck', r)], summary: 'failed' };
    return { findings: [...byFile].map(([file, e]) => finding('typecheck', 'fail', 'type-error', `${e.length > 1 ? `${e.length} errors; ` : ''}${e[0]}`, { file })), summary: `${[...byFile.values()].flat().length} errors in ${byFile.size} files` };
  }),
  stage('test', async () => {
    const jf = join(out, 'logs', 'vitest.json');
    const r = /^vitest( run)?$/.test(pkg.scripts?.test ?? '') ? await node(['node_modules/vitest/vitest.mjs', 'run', '--reporter=default', '--reporter=json', `--outputFile.json=${jf}`]) : await npm('test');
    saveLog('test', r);
    let j = null; try { j = JSON.parse(readFileSync(jf, 'utf8')); } catch {}
    const rel = (f) => (f.startsWith(root + '/') ? f.slice(root.length + 1) : f);
    const summary = j ? `${j.numPassedTests}/${j.numTotalTests} passed` : r.ok ? 'passed' : 'failed';
    if (r.ok) return { summary };
    const fs = [];
    for (const t of j?.testResults ?? []) {
      const failed = t.assertionResults.filter((a) => a.status === 'failed');
      for (const a of failed.slice(0, 5)) fs.push(finding('test', 'fail', 'test-failed', `${a.fullName}: ${(a.failureMessages[0] ?? '').split('\n').slice(0, 4).join(' ')}`, { file: rel(t.name) }));
      if (failed.length > 5) fs.push(finding('test', 'fail', 'test-failed', `${failed.length - 5} more failures`, { file: rel(t.name) }));
      if (!failed.length && t.status === 'failed') fs.push(finding('test', 'fail', 'suite-failed', (t.message || 'suite failed').slice(0, 600), { file: rel(t.name) }));
    }
    return { findings: fs.length && !r.timedOut ? fs : [cmdFail('test', r)], summary };
  }),
  stage('build', async () => {
    const r = pkg.scripts?.build === 'vite build' ? await node([join(QA_DIR, 'lib', 'build.mjs'), root]) : await npm('build');
    saveLog('build', r);
    built = r.ok;
    if (!r.ok) return { findings: [cmdFail('build', r)], summary: 'failed' };
    let bytes = 0;
    const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) { if (e.name !== '__cursor') walk(p); } else bytes += statSync(p).size; } };
    if (existsSync(join(root, 'dist'))) walk(join(root, 'dist'));
    report.data.buildBytes = bytes;
    return { summary: `${(bytes / 1048576).toFixed(1)} MB in dist` };
  }),
  replaced.has('sim') ? null : stage('sim', async () => {
    const f = join(out, 'sim.json');
    const opts = { ...simOpts, opaque: contract.modules.filter((m) => !['controller', 'runtime', 'builder', 'view'].includes(m.kind) && (m.opaque || m.partial || m.opaqueKeys)).map((m) => m.file), trackFiles: Object.fromEntries(contract.modules.filter((m) => m.kind === 'track' && m.id).map((m) => [m.id, m.file])) };
    const r = await node([join(QA_DIR, 'simcheck.mjs'), root, f, JSON.stringify(opts)], simOpts.budgetMs + 90000);
    saveLog('sim', r);
    const j = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : { results: [], findings: [] };
    if (!r.ok) j.findings.push(cmdFail('sim', r, 'sim-crashed'));
    rmSync(f, { force: true });
    if (j.inventory?.resolved && Object.keys(j.inventory.resolved).length) { contract = checkRepoContract(root, files, { ts, resolved: new Map(Object.entries(j.inventory.resolved)) }); delete j.inventory.resolved; }
    report.data.sim = { results: j.results, inventory: j.inventory };
    return { findings: j.findings, summary: `${j.results.length} tracks, ${j.results.reduce((n, x) => n + x.races, 0)} races` };
  }),
]);
report.data.modules = contract.modules;
await stage('contract', () => ({ findings: contract.findings, summary: `${contract.modules.length} modules, ${contract.findings.length} findings` }));

await stage('eval', async () => {
  for (const s of evalStages) {
    const [cmd, ...args] = (quick && Array.isArray(s.quick) ? s.quick : s.cmd).map(String);
    const r = await run(cmd, args, { cwd: root, timeout: (s.timeout ?? (quick ? 60 : 300)) * 1000, env: { QA_OUT: out, QA_MODE: report.mode } });
    saveLog(`eval-${String(s.name).replace(/\W+/g, '-')}`, r);
    if (!r.ok) evalFindings.push({ ...cmdFail('eval', r), owner: 'eval', case: s.name, severity: s.severity === 'warn' ? 'warn' : 'fail' });
  }
  return { findings: evalFindings, summary: evalStages.length ? `${evalStages.length} tools/eval stages` : 'nothing wired from tools/eval' };
});

if (!replaced.has('browser')) await stage('browser', async () => {
  if (enabled('build') && !built && !A.dev) return { skipped: true, findings: [finding('browser', 'warn', 'no-build', 'skipped because the production build failed (use --dev to try the dev server)')], summary: 'skipped: no build' };
  const lockStart = Date.now();
  const release = A.lock ? await lock(A.lock) : () => {};
  const waited = Date.now() - lockStart;
  const budgetMs = A.budget ? Number(A.budget) * 1000 : quick ? Math.max(240000, 300000 - (Date.now() - t0 - waited)) : 1200000;
  const a = join(root, 'public/__cursor/assets');
  const { findings, ...data } = await runMatrix({ root, out, quick, budgetMs, only: A.case, modules: contract.modules, hasAssets: existsSync(a) && readdirSync(a).length > 0, inventory: { ...report.data.sim?.inventory, prod: built && !A.dev, label: `${report.ref} ${commit.slice(0, 8)}` } }).finally(release);
  report.data.browser = data;
  const n = (s) => data.cases.filter((c) => c.status === s).length;
  return { findings, skipped: data.skipped, summary: data.skipped ? 'no browser' : `${data.cases.length} cases: ${n('pass')} pass, ${n('warn')} warn, ${n('fail')} fail${n('skipped') ? `, ${n('skipped')} skipped` : ''}` };
});

if (wantsMemory({ asked: !!A.memory, quick, only, skip: [...skip], inGate: gateDefault(root) })) await stage('memory', async () => {
  if (enabled('build') && !built) return { skipped: true, findings: [finding('memory', 'warn', 'no-build', 'skipped because the production build failed')], summary: 'skipped: no build' };
  const release = A.lock ? await lock(A.lock) : () => {};
  const { data, log, ...r } = await memoryStage({ root, out, asked: !!A.memory || only.includes('memory') }).finally(release);
  saveLog('memory', { out: log });
  if (data) report.data.memory = data;
  return r;
});

for (const s of report.stages.sort((a, b) => a.order - b.order)) delete s.order;
report.findings = sortFindings(report.findings);
const blamed = new Map();
for (const f of report.findings) if (f.file && f.severity !== 'info') {
  if (!blamed.has(f.file)) blamed.set(f.file, blamed.size < 60 ? git(root, ['log', '-1', '--format=%h', '--', f.file]).out : '');
  if (blamed.get(f.file)) f.commit = blamed.get(f.file);
}
report.status = verdict(report.findings);
report.counts = Object.fromEntries(['fail', 'warn', 'info'].map((s) => [s, report.findings.filter((f) => f.severity === s).length]));
report.ms = Date.now() - t0;
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
writeFileSync(join(out, 'report.md'), markdown(report));
for (const f of report.findings.filter((x) => x.severity !== 'info').slice(0, 40)) console.log(`  ${f.severity.toUpperCase()} [${f.owner}] ${f.rule} ${f.file ?? f.case ?? ''}: ${f.message.split('\n').slice(0, 3).join(' ').slice(0, 240)}`);
console.log(`QA ${report.status.toUpperCase()}: ${report.counts.fail} fail, ${report.counts.warn} warn in ${round(report.ms / 1000)}s. Report: ${join(out, 'report.md')}`);
offExit?.(); wt?.remove();
process.exit(report.status === 'fail' || (A.strict && report.status === 'warn') ? 1 : 0);
