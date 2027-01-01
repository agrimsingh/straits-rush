// Streaming stress benchmark. Run from the repo root:
//   node src/world/engine/stream/stress/bench.mjs [--seconds=30] [--query='quality=high&stressOpt=1'] [--city] [--out=out/stress] [--name=run] [--still] [--prod]
// --still also saves matched captures along the route. Defaults measure stock streamer settings; --city drives over real content. Serves the existing build with --prod.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const has = (k) => process.argv.includes(`--${k}`);
const seconds = +arg('seconds', 30), out = arg('out', 'out/stress'), name = arg('name', 'run');
const [w, h] = arg('size', '1600x900').split('x').map(Number);
const mac = process.platform === 'darwin';
mkdirSync(out, { recursive: true });
let url = arg('url'), server;
if (!url) {
  const port = 5300 + Math.floor(Math.random() * 200);
  url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', ...(has('prod') ? ['preview'] : []), '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: [...(mac ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--enable-precise-memory-info'] });
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /stream|impost|THREE/.test(m.text()))) errors.push(m.text().slice(0, 1500)); });
  const q = `streamstress=${has('city') ? 'city' : '1'}&mode=spectate&hud=0&stressStart=0${has('city') ? '' : '&without=water,landmarks,buildings,traffic,crowds,transit,explore,audio,ui&water=0'}&time=16.8&cam=-1024,8,900,-1024,8,800&${arg('query', 'quality=high')}`;
  const t0 = Date.now();
  await page.goto(`${url}/?${q}`);
  await page.waitForFunction(() => window.ready, null, { timeout: 120000, polling: 200 }).catch((e) => { console.error(errors.join('\n')); throw e; });
  await page.evaluate(() => window.__game.app.settle(90000));
  const loadMs = Date.now() - t0;
  const gpu = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); });
  if (/swiftshader|llvmpipe/i.test(gpu)) console.warn('WARNING: software renderer');
  if (has('still')) {
    for (const [i, [d, y]] of (has('city') ? [[200, 60], [1200, 150]] : [[200, 3.5], [1250, 3.5], [2300, 120], [3000, 30]]).entries()) {
      await page.evaluate(async ([d, y]) => { window.__stress.hold(d, y); await window.__game.settle(60000); }, [d, y]);
      await page.screenshot({ path: `${out}/${name}-view${i}.jpg`, quality: 88 });
    }
    await page.evaluate(async () => { window.__stress.hold(0, 3.5); await window.__game.settle(60000); });
  }
  let res = {};
  if (seconds > 0) {
    res = await page.evaluate((s) => window.__stress.run(s), seconds);
    await page.screenshot({ path: `${out}/${name}-end.jpg`, quality: 88 });
    const { frameTimes, series, ...summary } = res;
    console.log(JSON.stringify({ name, gpu, loadMs, ...summary }, null, 1));
  } else console.log(JSON.stringify({ name, gpu, loadMs, scene: await page.evaluate(() => window.__stress.scene()) }));
  writeFileSync(`${out}/${name}.json`, JSON.stringify({ name, gpu, loadMs, ...res, errors }));
  if (errors.length) { console.error(errors.slice(0, 6).join('\n')); code = 1; }
} finally { await browser.close(); server?.kill(); }
process.exit(code);
