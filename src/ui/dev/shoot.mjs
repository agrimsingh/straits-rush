// Capture UI screenshots. node src/ui/dev/shoot.mjs --out=out/ui [--size=1600x900] [--url=http://127.0.0.1:5173] name=query ...
// Example: node src/ui/dev/shoot.mjs --out=out/ui 'home=screen=home' 'hud=demo=hud'
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = arg('out', 'out/ui'), [width, height] = arg('size', '1600x900').split('x').map(Number), settle = Number(arg('wait', '1200'));
const jobs = process.argv.slice(2).filter((a) => !a.startsWith('--')).map((a) => [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]);
mkdirSync(out, { recursive: true });
const mac = process.platform === 'darwin';
let url = arg('url'), server;
if (!url) {
  const port = 5300 + Math.floor(Math.random() * 300); url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: mac ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
try {
  for (const [name, q] of jobs) {
    const ctx = await browser.newContext({ viewport: { width, height } });
    const page = await ctx.newPage(), errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && /\[ui/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${url}/?${q}`);
    await page.waitForFunction(() => window.ready, null, { timeout: 90000 });
    await page.evaluate(async () => { await document.fonts.ready; });
    await page.waitForTimeout(settle);
    await page.screenshot({ path: `${out}/${name}.jpg`, quality: 88 });
    console.log(name, errs.length ? errs.join('\n') : 'ok');
    if (errs.length) failed = true;
    await ctx.close();
  }
} finally { await browser.close(); server?.kill(); }
process.exit(failed ? 1 : 0);
