// Fixed review cameras in the city and on the race track. Needs a checkout that has the crowd simulation.
// node src/world/crowds/people/capture-city.mjs --url http://127.0.0.1:5173 --out out/city [--only name,name] [--compare module#export]
// --compare names a dev-server module exporting (version) => Promise; 'r2' swaps in another renderer and 'r3' restores this one.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/city'), compare = arg('compare', '');
const only = arg('only', '') ? arg('only').split(',') : null;
const want = (n) => !only || only.includes(n);

const CITY = [
  ['city-merlion-shade', 17.5, [150, 6, -400, 165, 5.2, -425]],
  ['city-merlion', 15, [138, 6, -428, 165, 5.6, -418]],
  ['city-plaza', 16, 'event-plaza'],
  ['city-rain', 15, [140, 6, -410, 165, 5.4, -425], 'rain'],
];
const RACE = [['city-race-start', 20, 20], ['city-race-final', 20, 3130], ['city-race-stand', 20, 'stand'], ['city-race-stand-day', 15, 'stand'], ['city-race-bend', 15, 270]];
const CLIPS = [['city-walk', 15, [150, 6, -400, 165, 5.2, -425]]];

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
const metrics = {};
async function open(q, w = 1600, h = 900) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  p.on('console', (m) => { if (m.type() === 'error' && /crowd|THREE|shader/i.test(m.text())) console.error('[page]', m.text().slice(0, 2000)); });
  await p.goto(`${base}/?hud=0&seed=11&manual=1&${q}`);
  await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 120000 });
  await p.evaluate(async () => { await window.__game.ready; await window.__game.settle(); });
  return p;
}
const place = (p, time, cam, weather) => p.evaluate(async ([time, cam, weather]) => {
  const g = window.__game, c = window.__crowds;
  await g.setEnv({ time, weather });
  if (typeof cam === 'string') { g.clearCamera(); await c.goto(cam); await g.settle(); } else { await g.setCamera(cam, true, 55); g.step(1 / 30); await g.settle(); c.rewarm(); }
  for (let i = 0; i < 60; i++) c.sim.update(1 / 30);
  for (let i = 0; i < 15; i++) g.step(1 / 30);
}, [time, cam, weather]);
async function shot(p, n, query) {
  await p.evaluate(() => window.__game.render(8));
  await p.screenshot({ path: join(out, 'shots', `${n}.jpg`), quality: 90 });
  metrics[n] = await p.evaluate((query) => { const r = window.__crowds.host?.renderer; return { query, ...window.__crowds.stats(), ...(r?.debug ? { perLod: [...r.stats().perLod], ...r.debug.detail() } : {}) }; }, query);
  console.log(n, JSON.stringify(metrics[n]));
  if (compare) {
    const sw = (v) => p.evaluate(async ([m, f, v]) => (await import(m))[f](v), [...compare.split('#'), v]);
    await sw('r2'); await p.screenshot({ path: join(out, 'before', `${n}.jpg`), quality: 90 }); await sw('r3');
  }
}
try {
  for (const d of ['shots', 'clips', ...(compare ? ['before'] : [])]) mkdirSync(join(out, d), { recursive: true });
  for (const w of ['clear', 'rain']) {
    const city = CITY.filter(([n, , , cw = 'clear']) => cw === w && want(n));
    if (!city.length) continue;
    const p = await open(`mode=spectate&crowdAt=merlion&time=15&weather=${w}`);
    for (const [n, t, cam] of city) { await place(p, t, cam, w); await shot(p, n, `mode=spectate&time=${t}&weather=${w}&${typeof cam === 'string' ? `crowdAt=${cam}` : `cam=${cam.join(',')}`}`); }
    await p.close();
  }
  for (const t of [20, 15]) {
    const list = RACE.filter(([n, tt]) => tt === t && want(n));
    if (!list.length) continue;
    const q = `mode=race&track=marina-night&autoplay=1&countdown=0&time=${t}`;
    const p = await open(q);
    for (const [n, , s] of list) {
      await p.evaluate(async (s) => {
        const g = window.__game, sim = window.__crowds.sim;
        g.clearCamera(); await g.teleport({ s: s === 'stand' ? 40 : s }); g.step(1 / 30); await g.settle();
        for (let i = 0; i < 30; i++) g.step(1 / 30);
        await g.settle(); g.step(1 / 30);
        if (s !== 'stand') return;
        const rt = g.ctx.race.track, a = [...sim.fans.sets.values()].filter((q) => q.id.startsWith('tracks:')).sort((m, n) => n.shown - m.shown)[0];
        if (!a) return;
        const c = a.chunks[a.chunks.length >> 1], e = rt.sampleAt(rt.project(c).s - 22).center;
        await g.setCamera([e.x, e.y + 2.2, e.z, c.x, c.y + 1, c.z], true, 50);
        sim.fans.excite(c.x, c.z, 1.2, 80, 5);
        for (let i = 0; i < 40; i++) sim.update(1 / 30);
        g.step(1 / 30);
      }, s);
      await shot(p, n, `${q} (${s === 'stand' ? 'camera on the track facing the main stand' : `teleport s=${s}`})`);
    }
    await p.close();
  }
  for (const [n, t, cam] of CLIPS) {
    if (!want(n)) continue;
    const p = await open('mode=spectate&crowdAt=merlion&time=15&weather=clear', 1280, 720);
    await place(p, t, cam, 'clear');
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'fast', '-movflags', '+faststart', join(out, 'clips', `${n}.mp4`)]);
    const done = new Promise((r) => ff.on('close', r));
    for (let i = 0; i < 240; i++) {
      const b64 = await p.evaluate(() => { window.__game.step(1 / 30); return window.__game.ctx.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23); });
      if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
    }
    ff.stdin.end(); await done; await p.close(); console.log('clip', n);
  }
  writeFileSync(join(out, 'city-metrics.json'), JSON.stringify(metrics, null, 1));
} finally { await browser.close(); }
