// Render the UI icons of the pickups through the studio art renderer.
//   node tools/vehicles/items/icons.mjs --url=http://127.0.0.1:5400 --out=out/ui/item [--ids=guli,tingkat]
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/ui/item'));
mkdirSync(out, { recursive: true });
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text().slice(0, 2000)); code = 1; } });
  await page.goto(`${arg('url', 'http://127.0.0.1:5400')}/?standalone=garage&manual=1&alpha=1&art=1`);
  await page.waitForFunction(() => window.garageArt, null, { timeout: 120000 });
  for (const id of arg('ids', 'guli,tingkat').split(',')) {
    const d = await page.evaluate((i) => window.garageArt.shoot('item', i), id);
    writeFileSync(join(out, `${id}.webp`), Buffer.from(d.split(',')[1], 'base64'));
    console.log(join(out, `${id}.webp`));
  }
} finally { await browser.close(); }
process.exit(code);
