// Eye-level captures of daytime pedestrians anywhere in the city. `main` and every look come from the same frame.
//   node tools/characters/it/footing/capture.mjs --url http://127.0.0.1:5173 --out DIR [--views file] [--only a,b]
//        [--looks base,full] [--base /src/.../layer.ts] [--clip view --secs 6 [--push m/s] [--cliponly 1]] [--cost N]
//        [--attach http://127.0.0.1:9333]
// `--base` draws an earlier copy of the layer, kept at the same depth under src/, as main. Without it main has no fitted pedestrians.
// Views: { time, views: [{ id, cam: [x, y, z, tx, ty, tz], fov, seed?, wait? }] }. `wait` lets the crowd walk on for that many seconds.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const url = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/footing'), attach = arg('attach'), base = arg('base');
const V = JSON.parse(readFileSync(arg('views', new URL('./views.json', import.meta.url).pathname), 'utf8'));
const views = V.views.filter((v) => !arg('only') || arg('only').split(',').includes(v.id));
const looks = arg('nomain') ? arg('looks', 'base').split(',') : ['main', ...arg('looks', 'base').split(',')];
const time = arg('time', V.time);
for (const l of looks) mkdirSync(`${out}/${l}`, { recursive: true });
const browser = attach ? await chromium.connectOverCDP(attach)
  : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
const save = (f, d) => writeFileSync(f, Buffer.from(d, 'base64'));

async function open() {
  const key = `${url}|${time}|${arg('quality', 'medium')}|${arg('query')}|${base}|footing`;
  if (attach) for (const q of browser.contexts()[0].pages()) {
    if (await q.evaluate(() => window.__key).catch(() => null) === key) { await q.setViewportSize({ width: 1280, height: 720 }); await q.waitForFunction(() => innerHeight === 720); await q.evaluate(() => window.__game.render(1)); return q; }
    await q.close();
  }
  const p = attach ? await browser.contexts()[0].newPage() : await browser.newPage();
  await p.setViewportSize({ width: 1280, height: 720 });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  p.on('console', (m) => { if (/\[characters\]|Shader Error|VALIDATE_STATUS/.test(m.text())) console.error('[page]', m.text().slice(0, 3000)); });
  await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=spectate&crowdAt=promenade&pedfitSwap=1&time=${time}&weather=clear&quality=${arg('quality', 'medium')}${arg('query') ? '&' + arg('query') : ''}`);
  await p.waitForFunction(() => window.__game && window.__crowds?.host?.renderer && window.__crowds.sim.city, null, { timeout: 240000 });
  const info = await p.evaluate(async ([key, base]) => {
    const g = window.__game, c = window.__crowds, H = c.host, sv = g.ctx.services;
    await g.ready; await g.settle();
    // Near detail streams around the focus, which follows the camera only once the hotspot's own camera is let go.
    g.ctx.game.setTraversal(null);
    const quiet = (n) => {
      const pipe = sv.get('pipeline');
      if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
      try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
    };
    const F = window.__pedfit, W = window.__pedfitSwap, redraw = () => H.draw(H.frame.time, 0);
    let old = null, O = null;
    if (base) {
      old = await (await import(base)).createPedfit(W.host, async () => null);
      O = window.__pedfit; window.__pedfit = F;
    }
    const use = (look) => {
      if (old) {
        const was = look === 'main';
        if (was) { F.enabled = false; W.use(null); redraw(); O.enabled = true; W.use(old); }
        else { O.enabled = false; W.use(old); redraw(); F.enabled = true; F.look(look); W.use(null); }
      } else { F.enabled = look !== 'main'; if (look !== 'main') F.look(look); }
      redraw();
    };
    // The crowd keeps clear of the lens when it spawns, so it is warmed 8 m behind the camera.
    const arrive = async ({ cam, fov, seed = 11, wait = 0 }) => {
      const l = Math.hypot(cam[3] - cam[0], cam[5] - cam[2]), dx = ((cam[3] - cam[0]) / l) * 8, dz = ((cam[5] - cam[2]) / l) * 8;
      use('base');
      await H.stream.ensure(cam[0], cam[2], 170);
      await g.setCamera([cam[0] - dx, cam[1], cam[2] - dz, cam[3] - dx, cam[4], cam[5] - dz], true, fov); quiet(3); await g.settle();
      await H.warmAt(cam[0], cam[2]); quiet(3); await g.settle();
      c.sim.rng = new c.sim.rng.constructor(seed * 7919); H.syncEye();
      c.rewarm(); quiet(10);
      await g.setCamera(cam, true, fov); quiet(45); await g.settle(); F.reset(); quiet(5);
      if (O) { use('main'); O.reset(); quiet(5); use('base'); }
      for (let i = 0; i < wait * 30; i++) { if (O) { use('main'); H.draw(H.frame.time, 1 / 30); use('base'); } quiet(1); }
    };
    const show = async (look) => {
      if (!old && look === 'main') {
        await F.fallback(); F.enabled = false;
        const L = window.__characters;
        if (L) { await L.ready; for (let i = 0; i < 5; i++) { L.snap = true; redraw(); g.render(1); await L.idle(); } }
      } else { use(look); g.render(1); }
      redraw();
      try { sv.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
      g.render(10);
    };
    const shot = () => g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.92).slice(23);
    const stats = (look) => (look === 'main' ? (O ? O.stats() : { layer: window.__characters?.stats().figures }) : F.stats());
    window.P = { quiet, arrive, show, shot, redraw, use, stats, O }; window.__key = key;
    const gl = g.ctx.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info');
    return { gpu: e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?', pedfit: !!F, base: !!old };
  }, [key, base]);
  console.log(JSON.stringify(info));
  return p;
}

let code = 0;
try {
  const p = await open(), M = {};
  for (const v of views) {
    if (arg('cliponly')) break;
    await p.evaluate((v) => window.P.arrive(v), v);
    M[v.id] = {};
    for (const l of looks) {
      save(`${out}/${l}/${v.id}.jpg`, await p.evaluate(async (l) => { await window.P.show(l); return window.P.shot(); }, l));
      M[v.id][l] = await p.evaluate((l) => { const s = window.__crowds.host.renderer.stats(); return { visible: s.visible, draws: s.draws, ...window.P.stats(l) }; }, l);
    }
    if (arg('cost')) M[v.id].cost = await p.evaluate(([n, look]) => {
      const g = window.__game, H = window.__crowds.host, L = window.__characters;
      const gl = g.ctx.renderer.getContext(), px = new Uint8Array(4);
      const sync = () => { const fb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); };
      const set = (on) => { if (L) L.snap = true; window.P.use(on ? look : 'main'); window.P.redraw(); };
      const frame = (on) => { set(on); g.render(2); sync(); const t = performance.now(); for (let i = 0; i < 8; i++) g.render(1); sync(); return (performance.now() - t) / 8; };
      const cpu = (on) => { set(on); const t = performance.now(); for (let i = 0; i < 30; i++) H.draw(H.frame.time, 1 / 60); return (performance.now() - t) / 30; };
      const med = (a) => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(3);
      const d = [], ga = [], gb = [], ca = [], cb = [];
      frame(false); frame(true);
      for (let r = 0; r < n; r++) { const a = frame(r % 2 === 0), b = frame(r % 2 === 1); d.push(r % 2 ? a - b : b - a); }
      for (let r = 0; r < 3; r++) { set(false); ga.push(H.renderer.debug.gpuMs()); set(true); gb.push(H.renderer.debug.gpuMs()); ca.push(cpu(false)); cb.push(cpu(true)); }
      return { frameDeltaMs: med(d), crowdGpuMain: med(ga), crowdGpuNew: med(gb), cpuMain: med(ca), cpuNew: med(cb) };
    }, [+arg('cost'), looks.at(-1)]);
    console.log(v.id, JSON.stringify(M[v.id]));
    writeFileSync(`${out}/metrics.json`, JSON.stringify(M, null, 1));
  }
  const cv = V.views.find((v) => v.id === arg('clip'));
  if (cv) {
    mkdirSync(`${out}/motion`, { recursive: true });
    await p.evaluate(async ([v, l]) => { await window.P.arrive(v); await window.P.show('main'); await window.P.show(l); window.__pedfit.snap = true; if (window.P.O) window.P.O.snap = true; }, [cv, looks.at(-1)]);
    const n = +arg('secs', '6') * 30;
    const ff = looks.map((l) => { const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '22', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${out}/motion/${l}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] }); return [f, new Promise((r) => f.on('close', r))]; });
    for (let i = 0; i < n; i += 5) {
      const arr = await p.evaluate(async ([i0, m, looks, { cam: c, fov }, push]) => {
        const g = window.__game, L = window.__characters, P = window.P, o = [];
        const k2 = (push / Math.hypot(c[3] - c[0], c[5] - c[2])) / 30;
        for (let k = 0; k < m; k++) {
          const i = i0 + k, dx = (c[3] - c[0]) * k2 * i, dz = (c[5] - c[2]) * k2 * i;
          await g.setCamera([c[0] + dx, c[1], c[2] + dz, c[3] + dx, c[4], c[5] + dz], true, fov);
          // Both layers follow the moving crowd.
          if (P.O) { P.use('main'); window.__crowds.host.draw(window.__crowds.host.frame.time, 1 / 30); }
          P.use(looks.at(-1)); P.quiet(1);
          const row = [];
          for (const l of looks) {
            P.use(l);
            if (L) L.snap = true;
            P.redraw();
            if (l === 'main' && L?.stats().pending) { await L.idle(); P.redraw(); }
            g.render(3); row.push(P.shot());
          }
          o.push(row);
        }
        return o;
      }, [i, Math.min(5, n - i), looks, cv, +arg('push', '0.6')]);
      for (const row of arr) row.forEach((d, k) => ff[k][0].stdin.write(Buffer.from(d, 'base64')));
    }
    for (const [f, done] of ff) { f.stdin.end(); await done; }
    await p.evaluate(() => { window.__pedfit.snap = false; if (window.P.O) window.P.O.snap = false; });
  }
} catch (e) { console.error(e); code = 1; } finally { await browser.close(); process.exit(code); }
