#!/usr/bin/env node
// Real-time flight across the whole city on a production build.
// node src/world/engine/bench/flight.mjs --dist=dist --out=out/flight.json [--seconds=90] [--speed=125]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const dist = arg('dist', 'dist'), out = arg('out', 'out/flight.json'), seconds = +arg('seconds', 90), speed = +arg('speed', 125);
// Loop over the current city: CBD, river, Civic District, Marina Bay, Gardens, Tanjong Pagar.
const path = [[-300, 300], [-900, -100], [-700, -900], [200, -1300], [900, -900], [1300, 0], [1500, 900], [600, 1300], [-400, 1500], [-1500, 1700], [-1900, 600], [-300, 300]];
const port = 5600 + Math.floor(Math.random() * 200);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', dist, '--port', String(port), '--strictPort'], { stdio: 'ignore' });
const url = `http://127.0.0.1:${port}`;
for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
const mac = process.platform === 'darwin';
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, args: [...(mac ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const glmem = resolve('tools/perf/bench/glmem.js');
  if (existsSync(glmem)) await page.addInitScript({ path: glmem });
  const t0 = Date.now();
  await page.goto(`${url}/?mode=spectate&quality=medium&time=15&hud=0&cam=${path[0][0]},60,${path[0][1]},${path[1][0]},20,${path[1][1]}`);
  await page.waitForFunction(() => window.__game, null, { timeout: 60000 });
  await page.evaluate(() => window.__game.ready);
  const bootS = (Date.now() - t0) / 1000;
  const r = await page.evaluate(async ({ path, seconds, speed }) => {
    const g = window.__game, app = g.app, MB = 1048576;
    const seg = path.slice(1).map((b, i) => Math.hypot(b[0] - path[i][0], b[1] - path[i][1])), total = seg.reduce((a, b) => a + b, 0);
    const at = (s) => { s = ((s % total) + total) % total; let i = 0; while (s > seg[i]) s -= seg[i++]; const a = path[i], b = path[i + 1], t = s / seg[i]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    const pose = { pos: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } };
    const place = (s) => {
      const [x, z] = at(s), [tx, tz] = at(s + 250), gy = Math.max(4, g.ctx.world.groundHeight(x, z) || 4);
      pose.pos.x = x; pose.pos.z = z; pose.pos.y = gy + 50; pose.target.x = tx; pose.target.z = tz; pose.target.y = gy + 10;
      app.camOverride = pose;
    };
    const gpu = () => { const m = window.__glmem; return m ? Math.round((m.buffer + m.texture + m.renderbuffer) / MB) : 0; };
    const heap = () => Math.round((performance.memory?.usedJSHeapSize ?? 0) / MB);
    const frames = [], samples = [];
    let near = 0, missing = 0, coarse = 0, worst = 0, streamMs = 0;
    const upd = app.streamer.update.bind(app.streamer);
    let updMax = 0;
    app.streamer.update = (f, force) => { const t = performance.now(); upd(f, force); const d = performance.now() - t; streamMs += d; if (d > updMax) updMax = d; };
    place(0);
    await app.settle(30000);
    await new Promise((r) => setTimeout(r, 1000));
    window.gc?.();
    const start = { heapMB: heap(), gpuMB: gpu() };
    await new Promise((done) => {
      let first = 0, last = 0, nextS = 0, nextT = 0;
      const tick = (now) => {
        if (!first) first = last = now; else { frames.push(now - last); last = now; }
        const t = (now - first) / 1000;
        place(t * speed);
        if (t >= nextT) {
          nextT = t + 0.5;
          let n = 0, m = 0;
          for (const c of app.streamer.tiles()) if (c.dist < 250) { n++; if (c.lod < 0) m++; else if (c.lod > c.want) coarse++; }
          near += n; missing += m; worst = Math.max(worst, n ? m / n : 0);
        }
        if (t >= nextS) { nextS = t + 10; const p = g.perf(); samples.push({ t: Math.round(t), heapMB: heap(), gpuMB: gpu(), streamMB: p.stream.memoryMB, tiles: p.stream.loaded, pending: p.stream.pending, draws: p.drawCalls, ktris: Math.round(p.triangles / 1000) }); }
        if (t < seconds) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
    const s = [...frames].sort((a, b) => a - b), q = (p) => +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1);
    const st = app.streamer.stats();
    window.gc?.();
    const end = { heapMB: heap(), gpuMB: gpu() };
    return {
      km: +((seconds * speed) / 1000).toFixed(1), frames: s.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1), hitches: s.filter((x) => x > 50).length,
      streamMsPerFrame: +(streamMs / s.length).toFixed(3), streamMaxMs: +updMax.toFixed(1),
      start, end, peakHeapMB: Math.max(end.heapMB, ...samples.map((x) => x.heapMB)), peakGpuMB: Math.max(end.gpuMB, ...samples.map((x) => x.gpuMB)),
      nearMissingPct: +((100 * missing) / Math.max(1, near)).toFixed(2), nearWorstPct: +(100 * worst).toFixed(1), nearCoarsePct: +((100 * coarse) / Math.max(1, near)).toFixed(2),
      focus: [Math.round(app.frame.focus.x), Math.round(app.frame.focus.z)], loads: st.loads, cancels: st.cancels, masks: g.ctx.exclusions.all().length, errors: g.getState().errors.map((e) => e.source + ': ' + e.message).slice(0, 5), samples,
    };
  }, { path, seconds, speed });
  r.bootS = +bootS.toFixed(1);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(r, null, 1));
  const { samples, ...brief } = r;
  console.log(JSON.stringify(brief));
} finally { await browser.close(); server.kill(); }
