// Checks that the relief spectator shaders are compiled before their first draw in live play.
//   node tools/characters/refresh-perf/warm.mjs [--url http://127.0.0.1:5173] [--query trialWarm=0] [--out file.json]
// The spectators are held back until the race is running, then released; programs created by their first frames are counted.
import { existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'http://127.0.0.1:5173'), extra = arg('query', ''), track = arg('track', 'marina-night'), time = arg('time', '15');
const { chromium } = createRequire(join(process.cwd(), 'package.json'))('playwright-core');
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await p.addInitScript(() => {
    let v;
    Object.defineProperty(window, '__trial', { configurable: true, get: () => v, set: (x) => { v = x; if (x) x.on = false; } });
  });
  await p.goto(`${url}/?hud=0&seed=11&mode=race&track=${track}&autoplay=1&countdown=0&weather=clear&quality=medium&time=${time}${extra ? '&' + extra : ''}`);
  await p.waitForFunction(() => window.__game && window.__crowds && window.__trial, null, { timeout: 180000 });
  const res = await p.evaluate(async () => {
    const g = window.__game; await g.ready; await g.settle();
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const svc = g.ctx.services.get('perfPrewarm');
    await svc?.idle?.(8000); await wait(5000);
    g.setManual(true);
    const R = g.ctx.renderer, gl = R.getContext(), px = new Uint8Array(4);
    const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const grp = __crowds.host.renderer.object.getObjectByName('trial-fans');
    const mats = new Set();
    grp.traverse((o) => { if (o.isMesh) mats.add(o.customDepthMaterial ?? o.material); });
    const progs = () => [...mats].map((m) => R.properties.get(m).programs?.size ?? 0);
    const frame = () => { sync(); const t = performance.now(); g.step(1 / 60); sync(); return +(performance.now() - t).toFixed(1); };
    const host = __crowds.host, buf = __crowds.sim.buf;
    const draw = () => { sync(); const t = performance.now(); g.render(1); sync(); return +(performance.now() - t).toFixed(1); };
    frame();
    const idle = [draw(), draw(), draw(), draw(), draw()];
    const before = progs();
    window.__trial.on = true;
    const t0 = performance.now(); host.renderer.update(buf, { ...host.frame, dt: 1 / 60 }); const updateMs = +(performance.now() - t0).toFixed(1);
    const first = [draw(), draw(), draw(), draw(), draw()];
    const after = progs();
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    return { warm: window.__trial.warm ?? 'none', figures: window.__trial.figures, casters: window.__trial.casters, programsBefore: sum(before), latePrograms: sum(after) - sum(before), updateMs, idleMs: idle, firstMs: first };
  });
  console.log(JSON.stringify(res));
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify(res, null, 1));
} finally { await browser.close(); }
