#!/usr/bin/env node
// GPU check with generated assets: npm run assets:verify -- [--out=shot.jpg]
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { ASSET_DIR, ROOT, parseArgs } from './util.mjs';

const { opt } = parseArgs(process.argv.slice(2));
const dir = join(ASSET_DIR, 'fixtures');
if (existsSync(dir)) { console.error(`${dir} already exists`); process.exit(2); }
process.on('SIGINT', () => { rmSync(dir, { recursive: true, force: true }); process.exit(130); });
execFileSync(process.execPath, [join(ROOT, 'scripts/assets/fixtures.mjs'), ASSET_DIR], { stdio: 'inherit' });
if (opt.extra) execFileSync('cp', ['-R', opt.extra + '/.', dir]);
const mac = process.platform === 'darwin';
let server, browser, failed = true;
try {
  const html = { name: 'harness', configureServer(s) { s.middlewares.use(async (q, r, n) => { if (q.url !== '/asset-harness') return n(); r.setHeader('content-type', 'text/html'); r.end(await s.transformIndexHtml(q.url, '<!doctype html><link rel="icon" href="data:,"><body style="margin:0;overflow:hidden"><script type="module" src="/scripts/assets/harness.ts"></script>')); }); } };
  server = await createServer({ root: ROOT, logLevel: 'error', configFile: join(ROOT, 'vite.config.ts'), plugins: [html], server: { port: 5311, hmr: false }, optimizeDeps: { entries: ['scripts/assets/harness.ts', 'scripts/assets/harness.worker.ts'] } });
  await server.listen();
  const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
  browser = await chromium.launch({ executablePath: exe, args: mac ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const reqs = [], errors = [];
  page.on('response', (r) => { if (r.url().includes('/__cursor/assets/')) reqs.push({ url: r.url(), status: r.status() }); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !m.location().url.endsWith('/fixtures/none.glb')) errors.push(m.text()); });
  await page.goto(new URL('asset-harness', server.resolvedUrls.local[0]).href);
  const res = await (await page.waitForFunction(() => window.result, null, { timeout: 90000 })).jsonValue();
  res.checks['no unexpected 404s'] = { ok: reqs.every((r) => r.status < 400 || r.url.endsWith('/fixtures/none.glb')), info: reqs.filter((r) => r.status >= 400).length };
  res.checks['range requests'] = { ok: reqs.some((r) => r.status === 206), info: reqs.filter((r) => r.status === 206).length };
  res.errors = errors;
  if (opt.out) await page.screenshot({ path: opt.out, quality: 85 });
  console.log(JSON.stringify(res, null, 1));
  failed = !!res.error || errors.length > 0 || Object.values(res.checks).some((c) => !c.ok);
} finally { await browser?.close(); await server?.close(); rmSync(dir, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
