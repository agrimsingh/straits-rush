// Eye-level captures of market streets. `main` and every look come from the same frame.
//   node tools/characters/it/market/capture.mjs --url http://127.0.0.1:5173 --out DIR [--views file] [--only a,b]
//        [--looks base,full] [--clip view --secs 5] [--cliponly 1] [--cost N] [--attach http://127.0.0.1:9333]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const url = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/market'), attach = arg('attach');
const V = JSON.parse(readFileSync(arg('views', new URL('./views.json', import.meta.url).pathname), 'utf8'));
const views = V.views.filter((v) => !arg('only') || arg('only').split(',').includes(v.id));
const looks = ['main', ...arg('looks', 'base').split(',')];
const browser = attach ? await chromium.connectOverCDP(attach)
  : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
const save = (f, d) => writeFileSync(f, Buffer.from(d, 'base64'));

function install() {
  const g = window.__game, c = window.__crowds, H = c.host, sv = g.ctx.services;
  const quiet = (n) => {
    const pipe = sv.get('pipeline');
    if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
    try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
  };
  const redraw = () => H.draw(H.frame.time, 0);
  const arrive = async ({ at, cam, fov = 55, seed = 11, time = 14 }) => {
    if (Math.abs(g.ctx.env.timeOfDay - time) > 0.01) await g.setEnv({ timeScale: 0, timeOfDay: time, weather: 'clear' });
    at ??= cam[0] < -600 ? 'pagoda-street' : 'lau-pa-sat';
    g.clearCamera(); await H.goto(at); quiet(5); await g.settle();
    // Near detail streams around the focus, which follows the camera only once the hotspot's own camera is let go.
    g.ctx.game.setTraversal(null); await H.stream.ensure(cam[0], cam[2], 170);
    const l = Math.hypot(cam[3] - cam[0], cam[5] - cam[2]), dx = ((cam[3] - cam[0]) / l) * 8, dz = ((cam[5] - cam[2]) / l) * 8;
    await g.setCamera([cam[0] - dx, cam[1], cam[2] - dz, cam[3] - dx, cam[4], cam[5] - dz], true, fov); quiet(3); await g.settle();
    await H.warmAt(cam[0], cam[2]); quiet(3); await g.settle();
    c.sim.rng = new c.sim.rng.constructor(seed * 7919); H.syncEye();
    c.rewarm(); quiet(10);
    await g.setCamera(cam, true, fov); quiet(45); await g.settle();
    for (let i = 0; i < 20 && window.__pedfit && !window.__pedfit.stats().proven; i++) g.render(1);
    window.__pedfit?.reset?.(); quiet(5);
  };
  const show = async (look) => {
    const M = window.__market;
    M.set(look === 'main' ? null : look); window.__pedfit?.reset?.(); quiet(5);
    redraw();
    try { sv.get('render')?.pipeline?.post?.resetHistory?.(); } catch {}
    g.render(10);
    const s = H.renderer.stats();
    return { visible: s.visible, draws: s.draws, tris: s.triangles, pf: window.__pedfit?.stats(), mk: M.stats() };
  };
  const shot = () => g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.92).slice(23);
  window.P = { quiet, arrive, show, shot, redraw };
}

let code = 0;
try {
  let p = attach && browser.contexts()[0].pages().find((q) => q.url().includes('manual=1'));
  if (!p) {
    p = await (attach ? browser.contexts()[0] : browser).newPage();
    await p.setViewportSize({ width: 1280, height: 720 });
    await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=spectate&crowdAt=${views[0].at}&time=${V.time}&weather=clear&quality=${arg('quality', 'medium')}`);
    await p.waitForFunction(() => window.__game && window.__crowds?.host?.renderer, null, { timeout: 240000 });
    await p.evaluate(async () => { await window.__game.ready; await window.__game.settle(); });
  }
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  await p.setViewportSize({ width: 1280, height: 720 });
  await p.waitForFunction(() => window.__market, null, { timeout: 60000 });
  await p.evaluate(install);
  const M = {};
  if (!arg('cliponly')) {
    for (const l of looks) mkdirSync(`${out}/${l}`, { recursive: true });
    for (const v of views) {
      await p.evaluate((v) => window.P.arrive(v), v);
      M[v.id] = {};
      for (const l of looks) {
        const [r, d] = await p.evaluate(async (l) => [await window.P.show(l), window.P.shot()], l);
        save(`${out}/${l}/${v.id}.jpg`, d); M[v.id][l] = r;
        console.log(v.id, l, JSON.stringify(r.mk));
      }
      if (arg('cost')) {
        M[v.id].cost = await p.evaluate(([n, look]) => {
          const g = window.__game, H = window.__crowds.host, K = window.__market, gl = g.ctx.renderer.getContext(), px = new Uint8Array(4);
          const sync = () => { const fb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); };
          const set = (on) => { K.set(on ? look : null); window.P.redraw(); window.P.redraw(); };
          const frame = () => { g.render(2); sync(); const t = performance.now(); for (let i = 0; i < 8; i++) g.render(1); sync(); return (performance.now() - t) / 8; };
          const cpu = () => { const t = performance.now(); for (let i = 0; i < 30; i++) H.draw(H.frame.time, 1 / 60); return (performance.now() - t) / 30; };
          const med = (a) => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(3);
          const R = { false: { f: [], g: [], c: [] }, true: { f: [], g: [], c: [] } };
          for (let r = 0; r < n; r++) for (const on of r % 2 ? [true, false] : [false, true]) { set(on); R[on].f.push(frame()); R[on].g.push(H.renderer.debug.gpuMs()); R[on].c.push(cpu()); }
          return { frameMain: med(R.false.f), frameNew: med(R.true.f), crowdGpuMain: med(R.false.g), crowdGpuNew: med(R.true.g), cpuMain: med(R.false.c), cpuNew: med(R.true.c) };
        }, [+arg('cost'), looks[1]]);
        console.log(v.id, 'cost', JSON.stringify(M[v.id].cost));
      }
      writeFileSync(`${out}/metrics.json`, JSON.stringify(M, null, 1));
    }
  }
  const cv = V.views.find((v) => v.id === arg('clip'));
  if (cv) {
    mkdirSync(`${out}/motion`, { recursive: true });
    await p.evaluate(async ([v, l]) => { await window.P.arrive(v); await window.P.show(l); }, [cv, looks[1]]);
    const n = +arg('secs', '5') * 30, two = looks.slice(0, 2);
    const ff = two.map((l) => { const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '22', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${out}/motion/${l}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] }); return [f, new Promise((r) => f.on('close', r))]; });
    for (let i = 0; i < n; i += 5) {
      const rows = await p.evaluate((m) => {
        const g = window.__game, K = window.__market, o = [];
        for (let k = 0; k < m; k++) {
          window.P.quiet(1);
          const row = [];
          for (const hide of [true, false]) { K.hide(hide); window.P.redraw(); g.render(3); row.push(window.P.shot()); }
          o.push(row);
        }
        return o;
      }, Math.min(5, n - i));
      for (const row of rows) row.forEach((d, k) => ff[k][0].stdin.write(Buffer.from(d, 'base64')));
    }
    for (const [f, done] of ff) { f.stdin.end(); await done; }
  }
} catch (e) { console.error(e); code = 1; } finally { if (!attach) await browser.close(); process.exit(code); }
