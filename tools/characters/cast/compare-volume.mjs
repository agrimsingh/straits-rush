// In-place comparison of relief and solid spectators on the trial's fixed views, toggled in one page.
// node tools/characters/cast/compare-volume.mjs --url http://127.0.0.1:5173 --out out/vol [--rounds 8]
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'http://127.0.0.1:5173'), rounds = +arg('rounds', 8), extra = arg('query', ''), out = resolve(arg('out', 'out/vol'));
for (const s of ['before', 'after']) mkdirSync(join(out, s), { recursive: true });
const V = JSON.parse(readFileSync(new URL('../trial/views.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
const M = {};
try {
  for (const [name, track, time, cam, fov, , close] of V.stills) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=race&track=${track}&autoplay=1&countdown=0&weather=clear&quality=medium&time=${time}&${extra}`);
    await p.waitForFunction(() => window.__game && window.__crowds && window.__volume, null, { timeout: 180000 });
    await p.evaluate(async ([cam, fov]) => {
      const g = __game; await g.ready; await g.settle();
      const rt = g.ctx.race.track, dx = cam[3] - cam[0], dz = cam[5] - cam[2], l = Math.hypot(dx, dz), fx = dx / l, fz = dz / l;
      const at = { x: cam[0] + fx * 6, y: cam[1] - 2.5, z: cam[2] + fz * 6 }, q = rt.project(at);
      await g.teleport({ x: at.x, y: q.center.y, z: at.z, heading: Math.atan2(-fx, -fz) });
      g.setInput({});
      await g.setCamera(cam, true, fov);
      g.step(1 / 30); await g.settle(); __crowds.rewarm();
      for (let i = 0; i < 10; i++) g.step(1 / 30);
      await g.settle();
      const H = __crowds.host, gl = g.ctx.renderer.getContext(), px = new Uint8Array(4), T = window.__trial, S = window.__volume;
      const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      window.__mode = (on, grey = 0, spin = 0) => { S.on = !!on; T.tune.y = grey; T.spin = spin; H.draw(5, 2); H.draw(5, 2); };
      window.__still = async (c, f, on, grey, spin) => {
        await g.setCamera(c, true, f); g.render(1); await g.settle();
        __mode(on, grey, spin);
        try { g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
        g.render(12);
      };
      window.__perf = (rounds) => {
        const res = [[], []], info = [];
        const run = (k, n = 10) => { __mode(k); g.render(2); sync(); const t = performance.now(); for (let i = 0; i < n; i++) g.render(1); sync(); return (performance.now() - t) / n; };
        for (const k of [0, 1]) { run(k, 5); const s = H.renderer.stats(); info[k] = { visible: s.visible, triangles: s.triangles, draws: s.draws, solid: S.figures, solidTriangles: S.triangles }; }
        for (let r = 0; r < rounds; r++) for (const k of r % 2 ? [1, 0] : [0, 1]) res[k].push(run(k));
        const med = (a) => +[...a].sort((x, y) => x - y)[a.length >> 1].toFixed(2);
        return { before: { ...info[0], frameMs: med(res[0]) }, after: { ...info[1], frameMs: med(res[1]) }, deltaMs: med(res[1].map((v, i) => v - res[0][i])), textureMB: S.textureMB, downloadKB: S.downloadKB };
      };
    }, [cam, fov]);
    const shots = [['', cam, fov, 0, 0], ['-mid', ...close.mid, 0, 0], ['-near', ...close.near, 0, 0], ['-near-turned', ...close.near, 0, 1.2], ['-grey', ...close.near, 1, 0]];
    M[name] = {};
    for (const [suf, c, f, grey, spin] of shots) {
      for (const [s, on] of [['before', 0], ['after', 1]]) {
        await p.evaluate((a) => __still(...a), [c, f, on, grey, spin]);
        await p.screenshot({ path: join(out, s, `${name}${suf}.jpg`), quality: 92 });
      }
      if (suf === '' || suf === '-near') { M[name][suf ? 'near' : 'chase'] = await p.evaluate((r) => __perf(r), rounds); console.log(name + suf, JSON.stringify(M[name][suf ? 'near' : 'chase'])); }
    }
    await p.close();
  }
} finally { writeFileSync(join(out, 'perf.json'), JSON.stringify(M, null, 1)); await browser.close(); }
