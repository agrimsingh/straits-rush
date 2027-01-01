#!/usr/bin/env node
// Bytes of vegetation fetched on a cold boot.
//   node src/world/vegetation/runtime/tools/download.mjs [--url=http://127.0.0.1:5173] [--query=...] [--out=file.json] [--wait=20]
// Without --url a Vite dev server is started. "boot" is what had been requested when the game became ready;
// "later" is what followed in the next --wait seconds.
import { chromium } from 'playwright-core';
import { existsSync, writeFileSync } from 'node:fs';

const opt = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
let url = opt('url', ''), server;
if (!url) {
  const { createServer } = await import('vite');
  server = await createServer({ logLevel: 'error', server: { port: 5290, host: '127.0.0.1' } });
  await server.listen();
  url = 'http://127.0.0.1:5290';
}
const exe = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.error('page error:', e.message));
page.on('console', (m) => { if (/\[vegetation\]/.test(m.text())) console.error(m.text().slice(0, 400)); });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
const reqs = new Map();
let phase = 'boot';
const MARK = '/__cursor/assets/vegetation/';
cdp.on('Network.requestWillBeSent', (e) => {
  const i = e.request.url.indexOf(MARK);
  if (i >= 0) reqs.set(e.requestId, { file: e.request.url.slice(i + MARK.length), bytes: 0, status: 0, phase });
});
cdp.on('Network.responseReceived', (e) => {
  const r = reqs.get(e.requestId);
  if (r) r.status = e.response.mimeType === 'text/html' ? 404 : e.response.status;
});
cdp.on('Network.dataReceived', (e) => { const r = reqs.get(e.requestId); if (r) r.bytes += e.dataLength; });
const target = `${url}/?${opt('query', 'mode=freeroam')}&menu=0&hud=0&seed=1&vegdebug=1&quality=${opt('quality', 'medium')}`;
// A dev server that re-optimises its dependencies answers 504 once.
page.on('response', (r) => { if (r.status() === 504) setTimeout(() => { reqs.clear(); page.goto(target).catch(() => {}); }, 1500); });
const t0 = Date.now();
await page.goto(target, { timeout: 120000 });
await page.waitForFunction(() => window.__game, null, { timeout: 120000 });
await page.evaluate(() => window.__game.ready);
const readyMs = Date.now() - t0;
phase = 'later';
await page.waitForFunction(() => window.__veg, null, { timeout: 120000 });
const vegMs = Date.now() - t0;
await new Promise((r) => setTimeout(r, Number(opt('wait', '3')) * 1000));
const info = await page.evaluate(() => {
  const d = window.__veg, v = d.view, c = window.__game.camera.position;
  const dims = (t) => (t ? `${t.image.width}x${t.image.depth}` : null);
  return v && { camera: [c.x, c.y, c.z].map(Math.round), plants: d.field.d.n, groundTiles: d.field.ground?.tiles.size ?? 0, models: v.lib.models.length, atlases: v.lib.atlases, compressed: v.lib.compressed, texMB: +v.lib.textureMB.toFixed(1), failed: v.lib.failed,
    arrays: { leaf: dims(v.lib.albedo), leafSurface: dims(v.lib.surface), bark: dims(v.lib.bark.albedo), barkSurface: dims(v.lib.bark.surface), hero: dims(v.lib.big?.albedo), heroSurface: dims(v.lib.big?.surface) }, stream: d.stats().stream };
});
await browser.close();
await server?.close();
const list = [...reqs.values()].filter((r) => r.status && r.status < 400);
const MB = (n) => +(n / 1048576).toFixed(2);
const sum = (f) => MB(list.filter(f).reduce((a, r) => a + r.bytes, 0));
const group = (f) => (f.endsWith('.ktx2') ? 'ktx2' : f.endsWith('.webp') ? 'webp' : f.endsWith('.json') ? 'json' : f.includes('placement') || /(plants|ground)\./.test(f) ? 'placement' : 'models');
const groups = {};
for (const r of list) { const k = `${r.phase}:${group(r.file)}`; groups[k] = (groups[k] ?? 0) + r.bytes; }
const out = { readyMs, vegMs, bootMB: sum((r) => r.phase === 'boot'), laterMB: sum((r) => r.phase === 'later'), totalMB: sum(() => true), files: list.length,
  groups: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, MB(v)])), missing: [...reqs.values()].filter((r) => r.status >= 400).map((r) => r.file), info };
console.log(JSON.stringify(out, null, 1));
if (opt('out')) writeFileSync(opt('out'), JSON.stringify({ ...out, list: list.sort((a, b) => b.bytes - a.bytes) }, null, 1));
process.exit(0);
