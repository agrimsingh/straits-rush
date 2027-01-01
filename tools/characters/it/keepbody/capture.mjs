// Same-frame stills and clips with kept bodies off (`main`) and on (`base`).
// node tools/characters/it/keepbody/capture.mjs --out DIR [--views file] [--looks main,base] [--only a,b] [--time 14] [--cost 1]
//   [--clip view --secs 5 --push 4] [--walk secs] [--query k=v]
// `--walk` moves the camera forward and counts people who switch bodies; give it one look per run.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/keepbody'), only = arg('only')?.split(',');
const V = JSON.parse(readFileSync(arg('views', new URL('./views.json', import.meta.url)), 'utf8'));
const views = (V.views ?? V).filter((v) => (!only || only.includes(v.id)) && (!arg('time') || String(v.time ?? 14) === arg('time')));
const looks = arg('looks', 'main,base').split(',');
for (const k of looks) mkdirSync(join(out, k), { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
const M = {};
let code = 0;
try {
  for (const time of [...new Set(views.map((v) => v.time ?? 14))]) {
    const set = views.filter((v) => (v.time ?? 14) === time);
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => console.error('[pageerror]', e.message));
    p.on('console', (m) => { if (/keepbody|\[characters|THREE.WebGLProgram/.test(m.text())) console.error('[page]', m.text().slice(0, 3000)); });
    await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=spectate&crowdAt=${set[0].at}&time=${time}&weather=clear&quality=medium${arg('query') ? '&' + arg('query') : ''}`);
    await p.waitForFunction(() => window.__game && window.__crowds?.host?.renderer, null, { timeout: 240000 });
    await p.evaluate(async () => { await __game.ready; await __game.settle(); window.__h = await import('/tools/characters/it/keepbody/harness.js'); });
    await p.waitForFunction(() => !!window.__keepbody, null, { timeout: 30000 }).catch(() => console.error('keepbody did not start'));
    for (const v of set) {
      M[v.id] = { cam: await p.evaluate((v) => __h.place(v), v) };
      if (arg('cliponly')) continue;
      for (const k of looks) {
        M[v.id][k] = await p.evaluate((k) => __h.show(k), k);
        writeFileSync(join(out, k, `${v.id}.jpg`), Buffer.from(await p.evaluate(() => __h.shot()), 'base64'));
        if (arg('walk')) M[v.id][k].walk = await p.evaluate((a) => __h.switches(...a), [M[v.id].cam, v.fov, +arg('walk'), +arg('push', '3')]);
        if (arg('cost')) M[v.id][k].gpuMs = await p.evaluate(() => __h.gpu());
      }
      if (arg('cost')) { M[v.id].cpuMs = await p.evaluate(() => __h.pair()); M[v.id].movingMs = await p.evaluate(() => __h.pair(8, 60, 0.3)); }
      console.log(v.id, JSON.stringify(M[v.id]));
      writeFileSync(join(out, 'stats.json'), JSON.stringify(M, null, 1));
    }
    const cv = set.find((v) => v.id === arg('clip'));
    if (cv) {
      mkdirSync(join(out, 'motion'), { recursive: true });
      // Each look replays the same seeded start.
      for (const k of looks) {
        await p.evaluate((k) => __h.use(k), k);
        const cam = await p.evaluate((v) => __h.place(v), cv);
        await p.evaluate((k) => __h.show(k), k);
        const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'fast', '-movflags', '+faststart', join(out, 'motion', `${k}.mp4`)]);
        const done = new Promise((r) => ff.on('close', r));
        for (let i = 0, n = +arg('secs', '5') * 30; i < n; i += 10) {
          const fr = await p.evaluate((a) => __h.frames(...a), [i, Math.min(10, n - i), cam, cv.fov, +arg('push', '0')]);
          for (const f of fr) ff.stdin.write(Buffer.from(f, 'base64'));
        }
        ff.stdin.end(); await done;
      }
    }
    await p.close();
  }
} catch (e) { console.error(e); code = 1; } finally { await browser.close(); process.exit(code); }
