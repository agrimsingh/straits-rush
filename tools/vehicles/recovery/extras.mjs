// Captures Skip's lamp expressions and renders its UI icon the way the art studio does.
//   node tools/vehicles/recovery/extras.mjs --url=http://127.0.0.1:5173 --out=out/
import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const url = arg('url', 'http://127.0.0.1:5173'), out = resolve(arg('out', 'out'));
mkdirSync(out, { recursive: true });
const mac = process.platform === 'darwin';
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: mac ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const tmp = mkdtempSync(join(tmpdir(), 'skip-'));
const save = (f, d) => writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));
try {
  const page = await browser.newPage({ viewport: { width: 480, height: 360 } });
  page.on('pageerror', (e) => { console.error(String(e)); process.exitCode = 1; });
  const open = async (q) => { await page.goto(`${url}/?standalone=garage&manual=1&${q}`); await page.waitForFunction(() => window.ready, null, { timeout: 120000 }); };
  const moods = ['calm', 'joy', 'droop', 'wink'];
  for (const [i, m] of moods.entries()) {
    await open(`show=skip&still=1&mood=${m}`);
    save(join(tmp, `${i}.jpg`), await page.evaluate(() => { window.garage.setView([12, 6, 2.6, 1.2, 30]); return window.garage.renderer.domElement.toDataURL('image/jpeg', 0.92); }));
  }
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(tmp, '%d.jpg'), '-vf', 'tile=4x1', '-frames:v', '1', '-q:v', '3', join(out, 'expressions.jpg')], { stdio: 'inherit' });
  await open('art=1');
  const icon = await page.evaluate(() => window.garageArt.shoot('item', 'skip'));
  save(join(out, icon.startsWith('data:image/webp') ? 'icon.webp' : 'icon.png'), icon);
} finally { await browser.close(); rmSync(tmp, { recursive: true, force: true }); }
