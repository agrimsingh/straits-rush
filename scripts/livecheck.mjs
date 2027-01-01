// Race marina-night in real time on a production build and fail on GPU trouble.
// Usage: npm run livecheck -- [--runs=N] [--ref=<commit>] [--seconds=15] [--query='a=1&b=2']
// --query adds URL params. Separate variants with | to interleave them on one build: --query='|ramp=0' --runs=6
// runs six pairs of the default and ramp=0, swapping which goes first in every other pair.
// Fails on a lost WebGL context, Metal command buffer errors, 0 draw calls, or a race that never gets going.
// Exit codes: 0 passed or skipped (no GPU), 3 the race failed, 1 the check could not run.
import { existsSync, lstatSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { cleanupAll, installSignals, onExit, parseArgs, run, withTimeout } from './qa/lib/common.mjs';
import { findChrome, isMac, isSoftware, launchBrowser, serveStatic } from './qa/lib/browser.mjs';
import { addWorktree, prepare } from './qa/lib/worktree.mjs';
import { gpuError, LIVE_FAILED, liveQueries, liveVerdict } from './qa/lib/live.mjs';

const QUERY = 'track=marina-night&autoplay=1&quality=medium&seed=1';
const VIEWPORT = { width: 1920, height: 1080 };
const ASSETS = 'public/__cursor/assets';

installSignals();
const A = parseArgs(process.argv.slice(2), ['runs', 'ref', 'seconds', 'query']);
const runs = Number(A.runs ?? 1), seconds = Number(A.seconds ?? 15);
const log = (m) => console.log(`[livecheck] ${m}`);
const finish = (code, m) => { if (m) (code ? console.error : console.log)(`[livecheck] ${m}`); cleanupAll(); process.exit(code); };
if (!Number.isInteger(runs) || runs < 1) finish(1, '--runs must be a whole number, 1 or more');
if (!(seconds > 0)) finish(1, '--seconds must be a positive number');
if (A.ref === true) finish(1, '--ref needs a commit');
if (A.query === true) finish(1, '--query needs URL params');
const variants = liveQueries(QUERY, A.query ?? '').map((v) => ({ ...v, name: v.extra || 'default', failed: 0, longest: 0 }));
const many = variants.length > 1;

const home = resolve('.');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const closeBrowser = (b) => withTimeout(b.close(), 15000, 'closing the browser').catch(() => {});

/** Name of the hardware WebGL renderer, or null when there is none. */
async function findGpu() {
  // launchBrowser only asks for a hardware GPU on macOS.
  if (!isMac || !findChrome()) return null;
  const b = await launchBrowser(home);
  try {
    const page = await b.newPage();
    const gl = await withTimeout(page.evaluate(() => {
      const c = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
      if (!c) return null;
      const x = c.getExtension('WEBGL_debug_renderer_info');
      return String(c.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : c.RENDERER));
    }), 30000, 'GPU probe');
    return gl && !isSoftware(gl) ? gl : null;
  } finally { await closeBrowser(b); }
}

/** Link everything under `from` into `to`, descending where the build already made a folder. */
function linkTree(from, to) {
  for (const e of readdirSync(from)) {
    const src = realpathSync(join(from, e)), dst = join(to, e);
    if (!existsSync(dst)) symlinkSync(src, dst);
    else if (lstatSync(dst).isDirectory() && lstatSync(src).isDirectory()) linkTree(src, dst);
  }
}

async function build(root) {
  const out = realpathSync(mkdtempSync(join(tmpdir(), 'livecheck-')));
  onExit(() => rmSync(out, { recursive: true, force: true }));
  const code = `const { build } = await import('vite');
await build({ root: process.cwd(), logLevel: 'error', build: { outDir: process.argv[1], emptyOutDir: true, copyPublicDir: false } });
process.exit(0);`;
  const r = await run(process.execPath, ['--input-type=module', '-e', code, out], { cwd: root, timeout: 600000, env: { NODE_ENV: 'production' } });
  if (!r.ok || !existsSync(join(out, 'index.html'))) throw new Error(`build failed${r.timedOut ? ' (timed out)' : ''}\n${r.out.slice(-4000)}`);
  if (existsSync(join(root, 'public'))) linkTree(join(root, 'public'), out);
  return { out, ms: r.ms };
}

async function source() {
  if (!A.ref) return home;
  const wt = addWorktree(home, A.ref);
  onExit(() => wt.remove());
  await prepare(wt.dir, home, { linkAssets: true });
  return wt.dir;
}

/** Runs in the page before the game. Other canvases release their own contexts on purpose, so only note which were lost. */
function watch() {
  const L = (window.__live = { lost: new Set() });
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const c = get.call(this, type, ...rest);
    if (c && /webgl/.test(type)) this.addEventListener('webglcontextlost', () => L.lost.add(this));
    return c;
  };
  L.isLost = () => { const r = window.__game?.renderer; return !!r && (L.lost.has(r.domElement) || r.getContext().isContextLost()); };
  L.ready = async () => {
    await new Promise((ok, no) => {
      const t = setInterval(() => { if (L.isLost()) { clearInterval(t); ok(); } }, 500);
      window.__game.ready.then(() => { clearInterval(t); ok(); }, (e) => { clearInterval(t); no(e); });
    });
    return { lost: L.isLost(), race: !!window.__game.sim };
  };
  /** Watch the game's own frames for `ms` without stepping or redrawing anything. */
  L.race = (ms) => new Promise((ok) => {
    const g = window.__game, app = g.app, t0 = performance.now();
    const count = () => app?.frame?.frame;
    const calls = () => (app?.perf ?? g.perf()).drawCalls ?? 0;
    let seen = count(), last = t0, frames = 0, longest = 0, drawCalls = 0, emptyFrom = null, emptyMs = 0;
    let over = false;
    const sample = (now) => {
      const c = count();
      if (c === undefined || c !== seen) {
        frames += c === undefined ? 1 : c - seen; seen = c;
        longest = Math.max(longest, now - last); last = now;
        drawCalls = calls();
        if (drawCalls) emptyFrom = null;
        else { emptyFrom ??= now; emptyMs = Math.max(emptyMs, now - emptyFrom); }
      }
      return now;
    };
    const done = (now) => {
      over = true; clearInterval(guard);
      // A stall still open at the end counts as a frame that long.
      ok({ lost: L.isLost(), frames, longestMs: Math.round(Math.max(longest, now - last)), ms: Math.round(now - t0), drawCalls, emptyMs: Math.round(emptyMs) });
    };
    const tick = () => {
      if (over) return;
      const now = sample(performance.now());
      if (L.isLost() || now - t0 >= ms) done(now); else requestAnimationFrame(tick);
    };
    // Ends the wait when animation frames stop arriving.
    const guard = setInterval(() => { if (L.isLost() || performance.now() - t0 >= ms + 2000) done(sample(performance.now())); }, 500);
    requestAnimationFrame(tick);
  });
}

async function race(url, query) {
  const r = { gpuErrors: [], lost: false };
  const b = await launchBrowser(home);
  try {
    const page = await b.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
    let onGpu;
    const gpu = new Promise((ok) => (onGpu = ok));
    const note = (t) => { const e = gpuError(t); if (e) { if (r.gpuErrors.length < 5) r.gpuErrors.push(e); onGpu(); } };
    page.on('console', (m) => note(m.text()));
    page.on('pageerror', (e) => note(String(e)));
    await page.addInitScript(watch);
    const t0 = Date.now();
    const body = (async () => {
      await page.goto(`${url}/?${query}`, { timeout: 90000 });
      await page.waitForFunction(() => window.__game, null, { timeout: 60000 });
      const s = await withTimeout(page.evaluate(() => window.__live.ready()), 180000, 'ready');
      r.lost = s.lost;
      if (s.lost) return;
      r.readyS = Math.round((Date.now() - t0) / 1000);
      if (!s.race) { r.error = 'no race started'; return; }
      Object.assign(r, await withTimeout(page.evaluate((ms) => window.__live.race(ms), seconds * 1000), seconds * 1000 + 90000, 'live frames'));
    })();
    body.catch(() => {});
    try {
      await Promise.race([body, gpu]);
      if (r.lost || r.gpuErrors.length) {
        // Give the console and the page a moment to report the rest.
        await Promise.race([body.catch(() => {}), sleep(3000)]);
        await Promise.race([gpu, sleep(1000)]);
        r.lost ||= await withTimeout(page.evaluate(() => window.__live.isLost()), 10000, 'context probe').catch(() => false);
        r.lost ||= r.gpuErrors.some((e) => /context/i.test(e) && /lost/i.test(e));
      }
    } catch (e) {
      r.error = String(e.message ?? e).split('\n')[0].slice(0, 300);
      r.lost ||= await withTimeout(page.evaluate(() => window.__live.isLost()), 10000, 'context probe').catch(() => false);
    }
    return r;
  } finally { await closeBrowser(b); }
}

try {
  const gpu = await findGpu();
  if (!gpu) finish(0, 'skipped: no hardware GPU');
  if (!existsSync(join(home, ASSETS))) log(`warning: ${ASSETS} is missing, so the race runs without baked assets (node scripts/sync-assets.mjs)`);
  const root = await source();
  const { out, ms } = await build(root);
  log(`built ${A.ref ? String(A.ref).replace(/^([0-9a-f]{8})[0-9a-f]{32}$/, '$1') : 'working tree'} in ${Math.round(ms / 1000)} s; ${gpu}`);
  const server = await serveStatic(out);
  onExit(() => server.close());
  if (!many && variants[0].extra) log(`query ${variants[0].query}`);
  for (let i = 1; i <= runs; i++) for (const v of i % 2 ? variants : [...variants].reverse()) {
    const r = await race(server.url, v.query);
    const why = liveVerdict(r);
    if (why.length) v.failed++;
    v.longest = Math.max(v.longest, r.longestMs ?? 0);
    const stats = r.frames ? `${(r.frames * 1000 / r.ms).toFixed(1)} fps, longest frame ${r.longestMs} ms, ${r.drawCalls} draw calls` : 'no live frames';
    const ready = r.readyS === undefined ? '' : `, ready in ${r.readyS} s`;
    log(`run ${i}/${runs}${many ? ` [${v.name}]` : ''} ${why.length ? 'FAIL' : 'ok'}: ${stats}${ready}${why.length ? `\n  ${why.join('\n  ')}` : ''}`);
  }
  for (const { name, failed, longest } of variants) {
    const total = `${many ? `[${name}] ` : ''}${runs - failed}/${runs} run(s) passed${longest ? `, longest frame ${longest} ms` : ''}`;
    (failed ? console.error : console.log)(`[livecheck] ${failed ? 'FAIL' : 'ok'}: ${total}`);
  }
  finish(variants.some((v) => v.failed) ? LIVE_FAILED : 0);
} catch (e) {
  finish(1, String(e.message ?? e));
}
