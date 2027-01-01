// Render transparent UI art. node tools/vehicles/art.mjs --out=out/ui [--only=racer,kart]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/ui'));
const only = arg('only')?.split(',');
const port = 5700 + Math.floor(Math.random() * 200), url = arg('url', `http://127.0.0.1:${port}`);
const server = arg('url') ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--bypass-lock'], { stdio: 'ignore' });
for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  page.on('pageerror', (e) => console.error(String(e)));
  page.on('console', (m) => m.type() === 'error' && console.error(m.text()));
  await page.goto(`${url}/?standalone=garage&manual=1&alpha=1&art=1`);
  await page.waitForFunction(() => window.garageArt, null, { timeout: 120000 });
  const list = await page.evaluate(() => window.garageArt.list());
  const mf = join(out, 'manifest.json');
  const man = existsSync(mf) ? JSON.parse(readFileSync(mf, 'utf8')) : { version: 1, racer: [], kart: [], combo: [], item: [] };
  for (const [kind, ids] of Object.entries(list)) {
    if (only && !only.includes(kind)) continue;
    mkdirSync(join(out, kind), { recursive: true });
    man[kind] = [];
    for (const id of ids) {
      try {
        const d = await page.evaluate(([k, i]) => window.garageArt.shoot(k, i), [kind, id]);
        writeFileSync(join(out, kind, `${id}.webp`), Buffer.from(d.split(',')[1], 'base64'));
        man[kind].push(id);
      } catch (e) { console.error(kind, id, e.message); }
    }
    console.log(kind, man[kind].join(' '));
  }
  man.updated = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 19) + '+08:00';
  mkdirSync(out, { recursive: true });
  writeFileSync(mf, JSON.stringify(man, null, 1));
} finally { await browser.close(); server?.kill(); }
