// Reviews the crowd renderer inside a real MRT station. Needs a checkout with the crowd simulation.
// node src/world/crowds/people/capture-indoor.mjs --url http://127.0.0.1:5173 --out out/indoor [--at bayfront]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/indoor');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
const metrics = {};
async function shot(p, n) {
  await p.evaluate(() => window.__game.render(8));
  await p.screenshot({ path: join(out, `${n}.jpg`), quality: 90 });
  metrics[n] = await p.evaluate(() => ({ ...window.__crowds.stats(), zones: window.__crowds.sim.buf.zones }));
  console.log(n, JSON.stringify(metrics[n]));
}
try {
  mkdirSync(out, { recursive: true });
  for (const at of arg('at', 'bayfront').split(',')) {
    const p = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => console.error('[pageerror]', e.message));
    p.on('console', (m) => { if (m.type() === 'error' && /crowd|THREE|shader/i.test(m.text())) console.error('[page]', m.text().slice(0, 2000)); });
    await p.goto(`${base}/?hud=0&seed=11&manual=1&mode=freeroam&walk=${at}&time=18&weather=clear`);
    await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 120000 });
    await p.evaluate(async () => {
      const g = window.__game; await g.ready; await g.settle();
      g.ctx.services.get('explore')?.debug?.hints(false);
      for (let i = 0; i < 90; i++) g.step(1 / 30);
      await g.settle();
      for (let i = 0; i < 30; i++) g.step(1 / 30);
    });
    await shot(p, `indoor-${at}`);
    // Turn toward the nearest standing person on this floor and close in with a longer lens.
    await p.evaluate(async () => {
      const g = window.__game, b = window.__crowds.sim.buf, c = g.ctx.camera.position;
      let k = -1, bd = 1e9;
      for (let i = 0; i < b.count; i++) {
        const d = Math.hypot(b.x[i] - c.x, b.z[i] - c.z);
        if (Math.abs(b.y[i] - (c.y - 1.6)) > 1 || d < 2.5 || b.speed[i] > 0.1) continue;
        if (d < bd) { bd = d; k = i; }
      }
      if (k < 0) return;
      const fov = Math.max(18, Math.min(60, (2 * Math.atan(1.1 / bd) * 180) / Math.PI));
      await g.setCamera([c.x, c.y, c.z, b.x[k], b.y[k] + 1.1, b.z[k]], false, fov);
      for (let i = 0; i < 10; i++) g.step(1 / 30);
    });
    await shot(p, `indoor-${at}-close`);
    await p.close();
  }
  writeFileSync(join(out, 'indoor-metrics.json'), JSON.stringify(metrics, null, 1));
} finally { await browser.close(); }
