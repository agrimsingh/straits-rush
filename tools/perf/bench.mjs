// Frame-time, memory and size benchmark. See tools/perf/README.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { runnerImport } from 'vite';
import { buildAndServe } from './bench/build.mjs';
import { stretchPlan } from './bench/stretch.mjs';

const ROOT = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const HERE = path.join(ROOT, 'tools/perf/bench');
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.findIndex((a) => a === `--${n}` || a.startsWith(`--${n}=`)); if (i < 0) return d; return args[i].includes('=') ? args[i].slice(n.length + 3) : args[i + 1]; };
if (flag('help')) { console.log(fs.readFileSync(path.join(ROOT, 'tools/perf/README.md'), 'utf8')); process.exit(0); }

const load = async (f) => (await runnerImport(path.join(HERE, f), { root: ROOT, configFile: false, logLevel: 'error' })).module;
const A = await load('analyze.ts'), R = await load('report.ts'), { openHealthy } = await load('recover.ts'), { readPrevious } = await load('previous.ts');
const budgets = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/perf/budgets.json'), 'utf8'));
const paths = JSON.parse(fs.readFileSync(path.join(HERE, 'routes.json'), 'utf8'));

const tier = opt('tier', budgets.targetTier), quick = flag('quick');
const TB = tier === 'cinematic' ? budgets.cinematic : budgets.tiers[tier];
// Convert to the device class of the chosen tier.
const conv = (v, w) => Math.round((v / w) * (60 / TB.fps) * 1000) / 1000;
const out = path.resolve(opt('out', path.join(ROOT, 'out/perf/latest')));
const seconds = Number(opt('seconds', quick ? 4 : 12)), segments = Number(opt('segments', quick ? 2 : 4));
const timeout = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, j) => (t = setTimeout(() => j(new Error(`${what} timed out`)), ms)))]).finally(() => clearTimeout(t)); };
const git = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return 'unknown'; } };
const t0 = Date.now();
const log = (...a) => console.error(`[perf ${((Date.now() - t0) / 1000).toFixed(0)}s]`, ...a);

fs.mkdirSync(out, { recursive: true });
if (!flag('no-sync')) execFileSync(process.execPath, [path.join(ROOT, 'scripts/sync-assets.mjs')], { cwd: ROOT, stdio: 'inherit' });
// Read now, so a bad file is reported before the run and can't cost its results.
const prev = readPrevious(opt('compare'), log);
log('building');
const server = await buildAndServe(ROOT, { rebuild: !flag('no-build'), hooks: !flag('no-hooks') });

const mac = process.platform === 'darwin';
const launch = () => chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : mac ? { channel: 'chrome' } : { executablePath: ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(fs.existsSync) }),
  headless: true,
  args: [...(mac ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--enable-precise-memory-info', '--mute-audio'],
});
let browser = await launch();

function plan(tracks) {
  const night = tracks.find((t) => t.id === 'marina-night')?.time ?? paths['marina-night'].time;
  if (flag('stretch') || opt('views')) return stretchPlan(paths['marina-night'], night, opt('views') ? JSON.parse(fs.readFileSync(opt('views'), 'utf8')) : [], { seconds: Number(opt('seconds', quick ? 4 : 8)) });
  const list = [];
  const real = tracks.filter((t) => !t.stub && t.layout !== 'open').sort((a, b) => (b.id === 'marina-night') - (a.id === 'marina-night') || (b.inCity - a.inCity));
  // Every track is raced; tracks after the first get a shorter run.
  real.slice(0, quick ? 1 : Number(opt('races', 99))).forEach((t, i) => list.push({ id: `race-${t.id}`, kind: 'race', q: `track=${t.id}&autoplay=1&countdown=0`, ...(i < 1 ? { live: 8 } : { seconds: Math.min(seconds, 8) }) }));
  if (!real.length) { const t = tracks.find((x) => x.layout !== 'open'); if (t) list.push({ id: `race-${t.id}`, kind: 'race', q: `track=${t.id}&autoplay=1&countdown=0`, live: 5, segments: 2 }); }
  const roam = (id, key, env, extra = {}, only_full = false) => { if (!(quick && only_full)) list.push({ id: `roam-${id}`, kind: 'roam', q: `mode=freeroam&hud=0&${env}`, points: paths[key].points, closed: paths[key].closed, ...extra }); };
  roam('bay-night', 'marina-night', `time=${night}`);
  if (flag('all') || opt('routes')) roam('bay-day', 'marina-night', 'time=12.5', {}, true);
  roam('bay-rain', 'marina-night', 'time=21&weather=rain', {}, true);
  if (flag('all') || opt('routes')) roam('gardens', 'supertree-loop', 'time=16', {}, true);
  roam('streets', 'chinatown-sprint', 'time=15');
  if (flag('all')) roam('river', 'river-run', 'time=17.8');
  roam('skyline', 'marina-night', 'time=18.3', { height: 120, speed: 60, points: [[-500, 0, 300], [0, 0, 100], [400, 0, -150], [700, 0, -500]], closed: false });
  const only = opt('routes');
  return only ? list.filter((r) => only.split(',').some((o) => r.id.includes(o))) : list;
}

const res = { version: 1, date: new Date().toISOString(), tz: opt('tz', 'UTC'), commit: git('rev-parse', '--short', 'HEAD'), ref: opt('ref', 'main'), tier, quick, host: os.cpus()[0]?.model, conversion: { vmGpu: Number(opt('gpu-factor', conv(budgets.conversion.vmGpu, TB.work))), vmCpu: Number(opt('cpu-factor', conv(budgets.conversion.vmCpu, TB.cpuWork))) }, routes: [] };

// Separate from --no-retry, which only governs repeating slow or noisy routes.
const recoveries = flag('no-recover') ? 0 : 2, wantQuery = !flag('no-query');
async function open(q) {
  const p = await openHealthy({
    open: () => openOnce(q), close: (x) => x.page.close(), log: (m) => log(`${q}: ${m}`), retries: recoveries, wantQuery,
    // A GPU process that crashed while loading can refuse new contexts until the browser restarts.
    reset: async () => { await browser.close().catch(() => {}); browser = await launch(); },
  });
  if (p.recovered && p.info.timer !== 'query') { wantQuery = false; log('timer queries stay unavailable; accepting sync timing'); }
  if (p.recovered) (res.recovered ??= []).push({ q, why: p.recovered });
  return p;
}

async function openOnce(q) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  try { return await start(page, q); } catch (e) { await page.close().catch(() => {}); throw e; }
}

async function start(page, q) {
  page.on('pageerror', (e) => log('page error:', e.message));
  // Broken shaders draw nothing and make frames look cheap.
  const shaderErrors = [];
  page.on('console', (m) => { if (m.type() === 'error' && /Shader Error|VALIDATE_STATUS|Program Info Log/.test(m.text())) { if (!shaderErrors.length) log('shader error:', m.text().slice(0, 300)); shaderErrors.push((m.text().match(/ERROR:[^\n]*/) ?? [m.text().slice(0, 120)])[0]); } });
  await page.addInitScript({ path: path.join(HERE, 'glmem.js') });
  if (flag('no-query')) await page.addInitScript('window.__perfNoQuery = true');
  const extra = opt('query') ? `&${opt('query')}` : '';
  await page.goto(`${server.url}/?${q}${flag('capture') ? '&manual=1' : ''}&menu=0&seed=1&perf=bench${/prewarm/.test(extra) ? '' : '&prewarm=1'}&quality=${tier}${extra}`, { timeout: 60000 });
  await page.waitForFunction(() => window.__game && window.__perf, null, { timeout: 60000 });
  const info = await timeout(page.evaluate(() => window.__perf.init()), 180000, 'load');
  return { page, info, shaderErrors };
}

try {
  const boot = await open(opt('first', 'mode=freeroam&hud=0'));
  const I = boot.info;
  if (/swiftshader|llvmpipe/i.test(I.renderer) && !flag('allow-software')) throw new Error(`software renderer: ${I.renderer}`);
  Object.assign(res, { renderer: I.renderer, timer: I.timer, size: I.size, wrapped: I.wrapped, load: { ms: I.readyMs, route: 'freeroam', transfer: A.transferByGroup(I.res) },
    content: { placeholders: I.systems.some((s) => s.slot === 'vehicles' && s.stub) ? ['vehicles'] : [], systems: I.systems.filter((s) => !s.stub).length, ids: I.systems.filter((s) => !s.stub).map((s) => s.id), landmarks: I.landmarks, renderSystems: I.renderSystems, post: I.post, tracks: I.tracks } });
  log(`loaded in ${I.readyMs} ms, timer=${I.timer}, wrapped=${I.wrapped}${I.pace ? `, paced ${I.pace.programs} programs in ${I.pace.waits} waits` : ''}`);
  let reusable = boot; let nRoam = 0, retries = 0;
  for (const r of plan(I.tracks)) {
    let cur;
    try {
      if (r.kind === 'roam' && reusable && nRoam < 3) {
        cur = reusable; const p = new URLSearchParams(r.q);
        await cur.page.evaluate((e) => window.__game.setEnv(e), { time: Number(p.get('time')), weather: p.get('weather') ?? 'clear' });
      } else if (r.kind === 'roam') { if (reusable) await reusable.page.close(); cur = reusable = await open(r.q); nRoam = 0; }
      else { if (reusable) { await reusable.page.close(); reusable = null; } cur = await open(r.q); }
      if (cur.recovered) { cur.why = cur.recovered; delete cur.recovered; }
      if (r.kind === 'roam') nRoam++; else cur.info && (res.raceLoad ??= { ms: cur.info.readyMs, route: r.id, transfer: A.transferByGroup(cur.info.res) });
      if (flag('selftest')) await cur.page.evaluate(() => window.__perf.injectLoad('buildings', 600));
      const spec = { seconds, segments, ...r };
      const run = () => timeout(cur.page.evaluate(([s, o]) => window.__perf.runRoute(s, o), [spec, { ablate: !flag('no-ablate'), live: quick ? 0 : r.live, ...res.conversion }]), 400000, r.id);
      let m = await run();
      // The host GPU is shared. Confirm a miss, or repeat a visibly noisy run, and keep the cleaner one.
      const miss = (x) => !A.verdict({ routes: [x] }).holds;
      const ref = Number(opt('ref-ms', 0));
      if (!quick && !flag('no-retry') && retries < 3 && (m.est.p50 < 30 && miss(m) || m.spread > 1.3 || (ref && m.refMs > ref * 1.25))) {
        retries++; log(`${r.id}: confirming (p95 ${m.est.p95}, spread ${m.spread}, ref ${m.refMs})`);
        if (r.kind === 'race') { await cur.page.close(); cur = await open(r.q); }
        const again = await run(); again.retried = true;
        if (again.est.p50 + again.est.p95 < m.est.p50 + m.est.p95) m = again; else m.retried = true;
      }
      if (m.pacedInMeasure) log(`${r.id}: warning, ${m.pacedInMeasure} programs were paced while measuring`);
      if (cur.why) { m.recovered = cur.why; delete cur.why; }
      if (cur.shaderErrors.length) m.shaderErrors = { count: cur.shaderErrors.length, first: cur.shaderErrors[0] };
      res.routes.push(m);
      log(`${r.id}: est p50 ${m.est.p50} p95 ${m.est.p95} (vm ${m.frame.p50}, cpu ${m.cpu.p50}, gpu ${m.gpu.p50}, piped ${m.pipelinedMs}) draws ${m.mainDraws.p95}/${m.draws.p95} tris ${m.mainTris.p95}`);
    } catch (e) {
      log(`${r.id} failed: ${e.message}`); res.routes.push({ id: r.id, error: e.message });
      if (cur === reusable) { await reusable?.page.close().catch(() => {}); reusable = null; }
    }
    if (cur && cur !== reusable) await cur.page.close();
  }
  res.layers = A.aggregate(res.routes); res.refBase = Number(opt('ref-ms', 0));
  res.repo = A.repoInventory(ROOT); res.assets = A.assetInventory(ROOT); res.bundle = A.bundleInventory(server.outDir);
  res.durationS = (Date.now() - t0) / 1000;
  if (prev) {
    res.delta = res.routes.filter((r) => !r.error).flatMap((r) => { const p = prev.routes.find((x) => x.id === r.id && !x.error); return p ? [{ id: r.id, before: p.est.p50, after: r.est.p50, p95Before: p.est.p95, p95After: r.est.p95 }] : []; });
    const moved = res.delta.filter((d) => Math.abs(d.after - d.before) > Math.max(1, d.before * 0.15));
    res.previous = `Compared with ${prev.commit}: ${moved.length ? moved.map((d) => `${d.id} ${d.before}→${d.after} ms`).join(', ') : 'no route median moved more than 15%'}.`;
  }
  res.violations = A.violations(res); res.verdict = A.verdict(res);
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(res));
  fs.writeFileSync(path.join(out, 'report.md'), R.report(res));
  const pg = await browser.newPage();
  const url = await pg.evaluate(`(${R.CHART})(${JSON.stringify(res)})`);
  fs.writeFileSync(path.join(out, 'chart.jpg'), Buffer.from(url.split(',')[1], 'base64'));
  log(`wrote ${out}`);
} finally {
  await browser.close(); await server.close();
}
process.exit(res.verdict?.failed.length ? 1 : 0);
