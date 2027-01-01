// Interleaved frame-time comparison of the trial spectators against the stock crowd renderer in one page.
// node tools/characters/trial/perf.mjs --url http://127.0.0.1:5173 [--rounds 12] [--query x=1] [--out perf.json]
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'http://127.0.0.1:5173'), rounds = +arg('rounds', 12), extra = arg('query', '');
const V = JSON.parse(readFileSync(new URL('./views.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
const M = {};
try {
  for (const [name, track, time, cam, fov] of V.stills) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=race&track=${track}&autoplay=1&countdown=0&weather=clear&quality=medium&time=${time}&${extra}`);
    await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 180000 });
    M[name] = await p.evaluate(async ([cam, fov, rounds]) => {
      const g = __game; await g.ready; await g.settle();
      const rt = g.ctx.race.track, dx = cam[3] - cam[0], dz = cam[5] - cam[2], l = Math.hypot(dx, dz), fx = dx / l, fz = dz / l;
      const at = { x: cam[0] + fx * 6, y: cam[1] - 2.5, z: cam[2] + fz * 6 }, q = rt.project(at);
      await g.teleport({ x: at.x, y: q.center.y, z: at.z, heading: Math.atan2(-fx, -fz) });
      g.setInput({});
      await g.setCamera(cam, true, fov);
      g.step(1 / 30); await g.settle(); __crowds.rewarm();
      for (let i = 0; i < 10; i++) g.step(1 / 30);
      await g.settle();
      const H = __crowds.host, gl = g.ctx.renderer.getContext(), px = new Uint8Array(4), T = window.__trial;
      const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const modes = {
        stock: () => { T.on = false; H.draw(5, 0); },
        trial: () => { T.on = true; H.draw(5, 0); },
        noshadow: () => { T.on = true; H.draw(5, 0); const c = H.renderer.object.getObjectByName('trial-shadow'); if (c) c.visible = false; },
        none: () => { T.on = false; H.draw(5, 0); H.renderer.object.visible = false; },
      };
      const res = {}, info = {};
      const run = (k, n = 10) => {
        H.renderer.object.visible = true; modes[k](); g.render(2); sync();
        const t = performance.now(); for (let i = 0; i < n; i++) g.render(1); sync();
        return (performance.now() - t) / n;
      };
      for (const k in modes) { run(k, 5); const s = H.renderer.stats(); info[k] = { visible: s.visible, triangles: s.triangles, draws: s.draws }; }
      const keys = Object.keys(modes);
      for (let r = 0; r < rounds; r++) for (let j = 0; j < keys.length; j++) { const k = keys[(r + j) % keys.length]; (res[k] ??= []).push(run(k)); }
      H.renderer.object.visible = true;
      const med = (a) => { const s = [...a].sort((x, y) => x - y); return +s[s.length >> 1].toFixed(2); };
      const out = {};
      for (const k of keys) out[k] = { ...info[k], medianMs: med(res[k]), minMs: +Math.min(...res[k]).toFixed(2), maxMs: +Math.max(...res[k]).toFixed(2), deltaVsStockMs: med(res[k].map((v, i) => v - res.stock[i])) };
      return out;
    }, [cam, fov, rounds]);
    console.log(name, JSON.stringify(M[name]));
    await p.close();
  }
} finally { if (arg('out')) writeFileSync(arg('out'), JSON.stringify(M, null, 1)); await browser.close(); }
