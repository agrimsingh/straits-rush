// Render preview views. Usage: node src/world/buildings/tools/shoot.mjs views.json outDir [filter]
// views.json: [{ name, ids?, preset?, camera?, tod?, lod?, width?, height?, overrides?, context? }] or { views: [...] }
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [file, out = 'out/shots', filter] = process.argv.slice(2);
const raw = JSON.parse(readFileSync(file, 'utf8'));
const views = (Array.isArray(raw) ? raw : raw.views).filter((v) => !filter || v.name.includes(filter));
mkdirSync(out, { recursive: true });
const port = 5400 + Math.floor(Math.random() * 300);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
const url = `http://127.0.0.1:${port}`;
for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
const mac = process.platform === 'darwin';
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: mac ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0; const res = [];
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (e) => { bad++; console.error('pageerror', e.message); });
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) { bad++; console.error(m.text().slice(0, 3000)); } });
  page.on('response', (r) => { if (r.status() >= 400 && !/favicon|assets\/buildings\/text/.test(r.url())) console.error(r.status(), r.url()); });
  await page.goto(`${url}/src/world/buildings/preview/index.html`);
  for (let i = 0; ; i++) { if (await page.evaluate(() => !!window.ready)) break; if (bad || i > 600) throw new Error('preview failed to load'); await new Promise((r) => setTimeout(r, 200)); }
  for (const v of views) {
    await page.setViewportSize({ width: v.width ?? 1600, height: v.height ?? 900 });
    const r = await page.evaluate((v) => window.bp.shoot(v), v);
    await (v.labels ? page : page.locator('canvas')).screenshot({ path: join(out, `${v.name}.jpg`), quality: 88 });
    res.push({ ...v, ...r });
    console.log(`${v.name}: ${r.tris} tris, ${r.ms} ms${r.errors.length ? ' ERRORS ' + JSON.stringify(r.errors.slice(0, 2)) : ''}`);
    if (r.errors.length) bad++;
  }
  writeFileSync(join(out, 'shots.json'), JSON.stringify(res, null, 1));
} finally { await browser.close(); server.kill(); }
process.exit(bad ? 1 : 0);
