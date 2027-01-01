// Eye-level captures of parks by day, with the people at leisure off and on in the same frame. The fitted pedestrians stay on for both.
//   node tools/characters/it/parks/capture.mjs --views views.json --out DIR [--url URL] [--looks 'a={};b={"busy":0.6}'] [--only a,b] [--clip view] [--cost 1]
// Cost is timed as live play draws, with the draw order that eases the paravirtual GPU's stall (`dms`), and as captures draw (`fixed`).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', 'out/parks');
const V = JSON.parse(readFileSync(arg('views', new URL('views.json', import.meta.url)), 'utf8'));
const views = V.views.filter((v) => !arg('only') || arg('only').split(',').includes(v.id));
const looks = (arg('looks', 'parks={}')).split(';').map((l) => [l.slice(0, l.indexOf('=')), JSON.parse(l.slice(l.indexOf('=') + 1))]);
const url = arg('url', 'http://127.0.0.1:5418');
const server = arg('url') ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5418', '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
for (let i = 0; i < 800; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
const executablePath = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
mkdirSync(out, { recursive: true });
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const said = new Set();
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  p.on('console', (m) => { const t = m.text(); if (said.has(t)) return; said.add(t); if (/error|warn/.test(m.type()) && /characters-parks|Shader Error|VALIDATE/.test(t)) console.error('[page]', t.slice(0, 3000)); });
  await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=spectate&cam=${views[0].cam.join(',')}&time=${V.time}&weather=clear&quality=medium`);
  await p.waitForFunction(() => window.__game && window.__crowds?.host?.renderer, null, { timeout: 240000 });
  await p.evaluate(async () => {
    const g = __game, h = __crowds.host; await g.ready; await g.settle();
    for (let i = 0; i < 300 && !window.__parks; i++) { g.step(1 / 30); await g.settle(); await new Promise((r) => setTimeout(r, 100)); }
    if (!window.__parks) throw new Error('the parks layer did not load');
    for (let i = 0; i < 100 && !window.__pedfit?.stats().proven; i++) { g.step(1 / 30); await new Promise((r) => setTimeout(r, 100)); }
    if (!window.__pedfit) console.warn('[characters-parks] fitted pedestrians are missing');
    if (window.__pedfit) __pedfit.snap = true;
    window.__quiet = (n) => {
      const sv = g.ctx.services, pipe = sv.get('pipeline');
      if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
      try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
    };
    window.__side = async (L) => {
      const c = window.__characters;
      __parks.set(L); h.draw(h.frame.time, 0);
      for (let i = 0; i < 4; i++) { if (c) c.snap = true; h.draw(h.frame.time, 0); if (c) c.snap = false; g.render(1); await c?.idle(); }
      try { g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
      g.render(10);
      return { ...__parks.stats(), pedestrians: window.__pedfit?.stats().figures ?? 0 };
    };
    window.__look = async (cam, fov) => {
      await g.setCamera(cam, true, fov); __quiet(3);
      await h.warmAt(cam[0], cam[2]); await h.stream?.ensure?.(cam[0], cam[2]);
      await g.settle(); __crowds.rewarm(); window.__pedfit?.reset(); __quiet(40); await g.settle(); __quiet(5);
    };
  });
  {
    const sides = [['main', null], ...looks], M = {};
    for (const [n] of sides) mkdirSync(`${out}/${n}`, { recursive: true });
    for (const v of views) {
      await p.evaluate(async (v) => { await __look(v.cam, v.fov); }, v);
      M[v.id] = {};
      for (const [n, L] of sides) {
        if (L) await p.evaluate((L) => { __parks.set(L); __parks.reset(); }, L);
        M[v.id][n] = await p.evaluate((L) => __side(L), L);
        await p.screenshot({ path: `${out}/${n}/${v.id}.jpg`, quality: 92 });
        if (L && arg('cost')) Object.assign(M[v.id][n], await p.evaluate(async (L) => {
          const g = __game, h = __crowds.host, gl = g.ctx.renderer.getContext(), px = new Uint8Array(4), T = [[], []], D = [];
          await g.settle();
          const fb = gl.createFramebuffer(), rb = gl.createRenderbuffer(), was = gl.getParameter(gl.RENDERBUFFER_BINDING);
          gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1); gl.bindRenderbuffer(gl.RENDERBUFFER, was);
          let flip = 0;
          // A readback alone may return early; a fresh write to a buffer of our own waits for the queue.
          const sync = () => {
            const rd = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), dr = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
            gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
            gl.clearBufferfv(gl.COLOR, 0, [flip ^= 1, 0, 0, 1]); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rd); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dr);
          };
          const frame = (on) => {
            __parks.set(on ? L : null); h.draw(h.frame.time, 0); g.render(3); sync();
            const t0 = performance.now(); for (let i = 0; i < 10; i++) { h.draw(h.frame.time, 1 / 60); g.render(1); } sync();
            return (performance.now() - t0) / 10;
          };
          if (!window.__order) { const { DrawOrder } = await import('/src/perf/stall/order.ts'); window.__order = new DrawOrder(g.ctx.renderer, g.ctx.scene, () => true); }
          const pairs = (live, T, D) => {
            __order.enabled = live;
            // Let the view settle into its steady frame time.
            for (let k = 0; k < 6; k++) frame(k % 2);
            for (let k = 0; k < 24; k++) {
              const first = k % 2, x = frame(first), y = frame(1 - first), [off, on] = first ? [y, x] : [x, y];
              T[0].push(off); T[1].push(on); D.push(on - off);
            }
            __order.enabled = false;
          };
          const F = [];
          pairs(true, T, D); pairs(false, [[], []], F);
          gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rb);
          const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
          const R = h.renderer, G = [[], []], S = [];
          for (let k = 0; k < 6; k++) {
            const on = k % 2; __parks.set(on ? L : null); h.draw(h.frame.time, 0); g.render(2);
            const s = R.stats(); S[on] = [s.triangles, s.draws];
            if (R.debug?.gpuMs) G[on].push(R.debug.gpuMs());
          }
          __parks.set(L); h.draw(h.frame.time, 0);
          const t0 = performance.now(); for (let i = 0; i < 60; i++) h.draw(h.frame.time, 1 / 60);
          const cpuOn = (performance.now() - t0) / 60, own = __parks.stats().cpuMs; __parks.set(null); h.draw(h.frame.time, 0);
          const t1 = performance.now(); for (let i = 0; i < 60; i++) h.draw(h.frame.time, 1 / 60);
          const cpuOff = (performance.now() - t1) / 60; __parks.set(L); h.draw(h.frame.time, 0);
          const r2 = (x) => +x.toFixed(2);
          return { ms: T.map((a) => r2(med(a))), dms: r2(med(D)), fixed: r2(med(F)), gpu: G.map((a) => r2(med(a) ?? 0)), cpu: [r2(cpuOff), r2(cpuOn), r2(own)], crowd: S };
        }, L));
      }
      console.log(v.id, JSON.stringify(M[v.id]));
      writeFileSync(`${out}/metrics.json`, JSON.stringify(M, null, 1));
      const cv = v.id === arg('clip') ? v : null;
      if (cv) {
        mkdirSync(`${out}/motion`, { recursive: true });
        // Every side is drawn from the same step, so all show the same crowd.
        await p.evaluate(async ([v, L]) => { await __game.setCamera(v.cam, true, v.fov); __quiet(2); __parks.set(L); __parks.reset(); await __side(L); }, [cv, looks[0][1]]);
        const ff = sides.map(([n]) => { const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-preset', 'fast', '-movflags', '+faststart', `${out}/motion/${n}.mp4`]); return [f, new Promise((r) => f.on('close', r))]; });
        for (let i = 0; i < 150; i += 5) {
          const rows = await p.evaluate(async ([c, fov, i0, sides]) => {
            const g = __game, h = __crowds.host, o = [];
            for (let i = i0; i < i0 + 5; i++) {
              const dx = (c[3] - c[0]) * 0.0008 * i, dz = (c[5] - c[2]) * 0.0008 * i;
              await g.setCamera([c[0] + dx, c[1], c[2] + dz, c[3] + dx, c[4], c[5] + dz], true, fov);
              __parks.set(sides[1][1]); __quiet(1);
              const row = [];
              for (const [, L] of sides) { __parks.set(L); h.draw(h.frame.time, 0); g.render(3); row.push(g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23)); }
              o.push(row);
            }
            return o;
          }, [cv.cam, cv.fov, i, sides]);
          for (const row of rows) row.forEach((d, k) => ff[k][0].stdin.write(Buffer.from(d, 'base64')));
        }
        for (const [f, done] of ff) { f.stdin.end(); await done; }
        console.log('clip', cv.id);
      }
    }
  }
} finally { await browser.close(); server?.kill(); }
