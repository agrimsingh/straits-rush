// Interactive capture: node serve.mjs [base]; POST {"q": "...", "js": "...", "out": path, "frames": n} to :5192.
import { createServer } from 'node:http';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const base = process.argv[2] ?? 'http://127.0.0.1:5173';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
let page;
async function open(r) {
  if (page) await page.close();
  page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('[err]', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || /\[crowds\]|\[characters\]/.test(m.text())) console.log('[con]', m.text().slice(0, 1500)); });
  await page.goto(`${base}/?hud=0&seed=11&manual=1&quality=medium&weather=clear&${r.q}`, { timeout: 240000 });
  await page.waitForFunction(() => window.__game, null, { timeout: 240000 });
  await page.evaluate(async () => {
    const g = window.__game; await g.ready; await g.settle(); await window.__characters?.ready;
    window.grab = (n = 8) => { g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); g.render(n); return g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.92).slice(23); };
  });
}
createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d));
  req.on('end', async () => {
    try {
      const r = JSON.parse(b);
      if (r.q !== undefined) await open(r);
      const o = r.js ? await page.evaluate(r.js) : null;
      if (r.out) mkdirSync(dirname(r.out), { recursive: true });
      if (r.out && r.frames) {
        mkdirSync(r.out + '_f', { recursive: true });
        for (let i = 0; i < r.frames; i++) writeFileSync(`${r.out}_f/${String(i).padStart(4, '0')}.jpg`, Buffer.from(await page.evaluate(() => { window.tick?.(); __game.step(1 / 30); return __game.ctx.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23); }), 'base64'));
        spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${r.out}_f/%04d.jpg`, '-c:v', 'libx264', '-crf', '24', '-pix_fmt', 'yuv420p', r.out + '.mp4']);
      } else if (r.out) writeFileSync(r.out, Buffer.from(await page.evaluate((n) => grab(n), r.n ?? 8), 'base64'));
      res.end(JSON.stringify(o ?? 'ok') + '\n');
    } catch (e) { res.end(String(e.stack ?? e)); }
  });
}).listen(5192, '127.0.0.1');
console.log('ready');
