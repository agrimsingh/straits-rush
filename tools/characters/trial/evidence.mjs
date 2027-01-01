// Evidence for the relief spectators: animation, response to scene light, an orbit and close passes.
//   node tools/characters/trial/evidence.mjs --out out/evidence [--only motion,light,orbit,pass,survey] [--query k=v] [--url http://127.0.0.1:5173]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import * as D from './drive.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('out', 'out/evidence')), extra = arg('query', ''), tier = arg('quality', 'medium');
const parts = (arg('only') ?? 'motion,light,orbit,pass').split(',');
const tracks = (arg('tracks') ?? 'marina-night,chinatown-sprint,river-run,supertree-loop,skyline-glide').split(',');

// An open group of four beside the road on marina-night, and a busier row.
const GROUP = [858.97, -159.2], ROW = [444.69, -760.37];
const SUN = 16.5, NIGHT = 20.5;

let url = arg('url'), server;
if (!url) {
  const port = 5400 + Math.floor(Math.random() * 300);
  url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
  for (let i = 0; i < 200; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(join(process.cwd(), 'package.json'))('playwright-core');
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const file = join(out, 'metrics.json');
const M = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};

async function open(track, time, more = '&countdown=0') {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  p.on('console', (m) => { if (/\[characters\]|Shader Error/.test(m.text())) console.error('[page]', m.text().slice(0, 800)); });
  await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=race&track=${track}&autoplay=1${more}&weather=clear&quality=${tier}&time=${time}${extra ? '&' + extra : ''}`);
  await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 180000 });
  await p.evaluate(D.install);
  return p;
}
const save = (name, b64) => writeFileSync(join(out, name + '.jpg'), Buffer.from(b64, 'base64'));
const still = async (p, name, cam, fov) => save(name, await p.evaluate(([c, f]) => window.E.still(c, f), [cam, fov]));
const cam = (p, deg, r, up) => p.evaluate(([d, r, u]) => window.E.cam(d, r, u), [deg, r, up]);

const clip = (p, ...a) => D.clip(p, out, ...a), sheet = (...a) => D.sheet(browser, out, ...a);
let held = null;
try {
  if (parts.some((k) => ['motion', 'light', 'orbit'].includes(k))) {
    const p = await open('marina-night', SUN);
    if (parts.includes('motion')) {
      for (const [name, at, deg, r, fov] of [['motion-group', GROUP, 10, 6, 36], ['motion-row', ROW, 15, 9, 36]]) {
        await p.evaluate(([a, t]) => window.E.goto(a[0], a[1], t), [at, SUN]);
        await still(p, name, await cam(p, deg, r, 2.1), fov);
        await clip(p, name, 240, 'if (i === 90) E.excite();', [30, 150]);
      }
    }
    if (parts.includes('light')) {
      await p.evaluate(([a, t]) => window.E.goto(a[0], a[1], t), [GROUP, SUN]);
      const c = await cam(p, 10, 6, 2.1);
      M.light = {};
      const take = async (name) => { await still(p, name, c, 36); M.light[name] = await p.evaluate(() => window.E.figMean()); };
      await take('light-sun');
      await p.evaluate(() => window.E.shade(true, 6)); await take('light-half-shade');
      await p.evaluate(() => window.E.shade(true, 0)); await take('light-shade');
      await p.evaluate(() => window.E.shade(false));
      await p.evaluate(() => window.E.env(10)); await take('light-morning');
      await p.evaluate((t) => window.E.env(t), NIGHT); await take('light-night');
      console.log(JSON.stringify(M.light));
      await sheet('sheet-light', 3, [['light-sun', 'Sun, 16:30'], ['light-shade', 'Shade, 16:30 (unseen caster)'], ['light-night', 'Night, 20:30']]);
      await sheet('sheet-light-more', 2, [['light-half-shade', 'Half shade, 16:30 (unseen caster)'], ['light-morning', 'Backlit, 10:00']]);
    }
    if (parts.includes('orbit')) {
      await p.evaluate(([a, t]) => window.E.goto(a[0], a[1], t), [GROUP, SUN]);
      const A = [0, 30, 60, 90, 135, 180];
      for (const a of A) await still(p, `orbit-${a}`, await cam(p, a, 7, 2.1), 40);
      await still(p, 'orbit-above', await cam(p, 20, 5, 7), 40);
      await still(p, 'close-2m', await cam(p, 15, 2.2, 1.6), 60);
      await sheet('sheet-orbit', 3, A.map((a) => [`orbit-${a}`, `${a}° from front`]));
      await p.evaluate(() => window.__game.setCamera(window.E.cam(0, 7, 2.1), true, 40));
      await clip(p, 'orbit', 300, 'await window.__game.setCamera(E.cam((180 * i) / (n - 1), 7, 2.1), false, 40);');
      // The same rear view with the stock renderer, for comparison.
      await p.evaluate(() => { if (window.__trial) window.__trial.on = false; });
      await still(p, 'stock-orbit-180', await cam(p, 180, 7, 2.1), 40);
      await still(p, 'stock-close-2m', await cam(p, 15, 2.2, 1.6), 60);
      await p.evaluate(() => { if (window.__trial) window.__trial.on = true; });
      await sheet('sheet-handoff', 2, [['orbit-180', 'Relief, from behind'], ['stock-orbit-180', 'Stock renderer, from behind'], ['close-2m', 'Relief, 2.2 m'], ['stock-close-2m', 'Stock renderer, 2.2 m']]);
    }
    held = p;
  }
  if (parts.includes('pass') || parts.includes('survey')) {
    for (const track of parts.includes('survey') ? tracks : tracks.slice(0, 2)) {
      const time = track === 'chinatown-sprint' ? 11 : 15;
      const p = held && track === 'marina-night' ? held : await open(track, time);
      if (p === held) { held = null; await p.evaluate((t) => window.E.env(t), time); }
      if (parts.includes('survey')) {
        M['survey-' + track] = { autopilot: await p.evaluate(() => window.E.survey(0)), leftWall: await p.evaluate(() => window.E.survey(1)), rightWall: await p.evaluate(() => window.E.survey(-1)) };
        console.log(track, JSON.stringify(M['survey-' + track]));
      }
      if (parts.includes('pass') && tracks.indexOf(track) < 2) {
        const B = await p.evaluate(() => window.E.busiest());
        await p.evaluate(async (B) => { window.E.reset(); await window.E.clear(B.s); await window.E.start(B.s, B.side); }, B);
        // Keep the closest frames.
        await p.evaluate(() => { window.E.keep = []; });
        await clip(p, `pass-${track}`, 110, 'E.steer(); const d = E.sample(); if (i > 0 && (!E.keep.length || i - E.keep[E.keep.length - 1][0] > 12) && d < 8) { window.__game.render(1); E.keep.push([i, d, E.shot()]); }');
        const keep = (await p.evaluate(() => window.E.keep)).sort((a, b) => a[1] - b[1]).slice(0, 4);
        keep.forEach(([, , d], k) => save(`pass-${track}-${k}`, d));
        M['pass-' + track] = { ...B, ...(await p.evaluate(() => window.E.report())) };
        if (keep.length) await sheet(`sheet-pass-${track}`, 2, keep.map(([, d], k) => [`pass-${track}-${k}`, `Nearest spectator ${d.toFixed(1)} m`]));
        // Rear view from the same lane.
        await p.evaluate((B) => window.E.start(B.s + 40, B.side), B);
        save(`rear-${track}`, await p.evaluate(() => { window.__game.ctx.services.get('cameraRig').setMode('back'); for (let i = 0; i < 40; i++) { window.E.steer(); window.E.quiet(1); } window.__game.step(1 / 30); window.__game.render(8); return window.E.shot(); }));
        console.log(track, JSON.stringify(M['pass-' + track]));
      }
      writeFileSync(file, JSON.stringify(M, null, 1));
      await p.close();
    }
  }
} finally {
  writeFileSync(file, JSON.stringify(M, null, 1));
  await browser.close(); server?.kill();
}
