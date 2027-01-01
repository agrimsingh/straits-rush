// Reviews the crowd renderer inside the marina-night race. Needs a checkout that has the crowd simulation.
// node src/world/crowds/people/capture-race.mjs --url http://127.0.0.1:5173 --out out/race
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/race');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
const metrics = {};
async function open(q) {
  const p = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  p.on('console', (m) => { if (m.type() === 'error' && /crowd|THREE|shader/i.test(m.text())) console.error('[page]', m.text().slice(0, 2000)); });
  await p.goto(`${base}/?hud=0&seed=11&manual=1&${q}`);
  await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 120000 });
  await p.evaluate(async () => { await window.__game.ready; await window.__game.settle(); for (let i = 0; i < 30; i++) window.__game.step(1 / 30); });
  return p;
}
async function shot(p, n) {
  await p.evaluate(() => window.__game.render(8));
  await p.screenshot({ path: join(out, `${n}.jpg`), quality: 90 });
  metrics[n] = await p.evaluate(() => { const c = window.__crowds, r = c.host?.renderer; return { ...c.stats(), ...(r?.debug ? { perLod: [...r.stats().perLod], ...r.debug.detail() } : {}) }; });
  console.log(n, JSON.stringify(metrics[n]));
}
// Look from the kart's position on the track at a spectator about `dist` metres away, through a longer lens.
const face = (p, dist, fov) => p.evaluate(async ([dist, fov]) => {
  const g = window.__game, b = window.__crowds.sim.buf;
  const c = (window.__raceCam ??= { x: g.ctx.camera.position.x, y: g.ctx.camera.position.y, z: g.ctx.camera.position.z });
  let best = -1, bd = 1e9;
  for (let i = 0; i < b.count; i++) { const d = Math.abs(Math.hypot(b.x[i] - c.x, b.z[i] - c.z) - dist); if (b.style[i] === 7 && d < bd) { bd = d; best = i; } }
  if (best < 0) return;
  await g.setCamera([c.x, c.y + 1, c.z, b.x[best], b.y[best] + 1, b.z[best]], false, fov);
  for (let i = 0; i < 20; i++) g.step(1 / 30);
  await g.settle();
}, [dist, fov]);
try {
  mkdirSync(out, { recursive: true });
  for (const [tag, t] of [['night', 20], ['day', 15]]) {
    const p = await open(`mode=race&track=marina-night&time=${t}&weather=clear`);
    await shot(p, `race-${tag}`);
    metrics[`race-${tag}`].gpuMs = await p.evaluate(() => { const d = window.__crowds.host?.renderer?.debug; return d && [0, 1, 2].map(() => d.gpuMs()).sort((a, b) => a - b)[1]; });
    console.log('gpuMs', metrics[`race-${tag}`].gpuMs);
    await face(p, 0, 30); await shot(p, `race-${tag}-close`);
    await face(p, 50, 25); await shot(p, `race-${tag}-far`);
    await p.close();
  }
  const p = await open('mode=spectate&crowdAt=promenade&time=20&weather=clear');
  await p.evaluate(() => { for (let i = 0; i < 60; i++) window.__crowds.sim.update(1 / 30); window.__game.step(1 / 30); });
  await shot(p, 'promenade-night');
  await p.evaluate(() => { const g = window.__game, b = window.__crowds.sim.buf, c = g.ctx.camera.position; let k = 0, bd = 1e9; for (let i = 0; i < b.count; i++) { const d = Math.abs(Math.hypot(b.x[i] - c.x, b.z[i] - c.z) - 25) + (b.z[i] > c.z ? 100 : 0); if (d < bd) { bd = d; k = i; } } return g.setCamera([c.x, c.y, c.z, b.x[k], b.y[k] + 1, b.z[k]], false, 25); });
  await p.evaluate(() => { for (let i = 0; i < 10; i++) window.__game.step(1 / 30); });
  await shot(p, 'promenade-night-close');
  await p.close();
  writeFileSync(join(out, 'race-metrics.json'), JSON.stringify(metrics, null, 1));
} finally { await browser.close(); }
