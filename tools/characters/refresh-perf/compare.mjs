// Same-frame A/B of the relief spectators against an earlier revision. Run baseline.sh first.
//   node tools/characters/refresh-perf/compare.mjs --out out/perf [--only name,name] [--kind stills|clips] [--cost 1] [--load 1] [--burst 1] [--close 1]
// Writes before/ and after/ and cost.json. Staging matches tools/characters/trial/capture.mjs.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const V = JSON.parse(readFileSync(new URL('./views.json', import.meta.url), 'utf8'));
const STILLS = V.stills, CLIPS = V.clips;

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('out', 'out/spectators')), only = arg('only')?.split(',');
const kinds = arg('kind', 'stills,clips').split(','), tier = arg('quality', 'medium');
const [W, H] = arg('size', '1280x720').split('x').map(Number), seconds = +arg('seconds', 7), extra = arg('query', '');
const pick = (v) => !only || only.includes(v[0]);
const stills = kinds.includes('stills') ? STILLS.filter((v) => pick(v, v[5])) : [];
const clips = kinds.includes('clips') ? CLIPS.filter((v) => pick(v, v[4])) : [];

let url = arg('url'), server;
if (!url) {
  const port = 5400 + Math.floor(Math.random() * 300);
  url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
  for (let i = 0; i < 200; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
for (const d of ['before', 'after']) mkdirSync(join(out, d), { recursive: true });
const H_ = '/tools/characters/refresh-perf/harness.js';
const call = (p, fn, ...a) => p.evaluate(async ([m, fn, a]) => (await import(m))[fn](...a), [H_, fn, a]);
const { chromium } = createRequire(join(process.cwd(), 'package.json'))('playwright-core');
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const file = join(out, 'cost.json');
const M = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};

const measure = () => {
  const g = window.__game, C = window.__crowds, b = C.sim.buf, cam = g.ctx.camera, v = cam.position.clone();
  let inFrame = 0, near = 0;
  for (let i = 0; i < b.count; i++) {
    if (b.fade[i] < 0.3) continue;
    const d = Math.hypot(b.x[i] - cam.position.x, b.z[i] - cam.position.z);
    v.set(b.x[i], b.y[i] + 1, b.z[i]).project(cam);
    if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1 && d < 300) { inFrame++; if (d < 40) near++; }
  }
  const r = C.host?.renderer, s = r?.stats?.() ?? {};
  return { people: b.count, inFrame, near40: near, visible: s.visible, draws: s.draws, triangles: s.triangles, perLod: s.perLod && [...s.perLod], };
};

try {
  for (const track of new Set([...stills, ...clips].map((v) => v[1]))) {
    const mine = stills.filter((v) => v[1] === track), drives = clips.filter((v) => v[1] === track);
    const p = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => console.error('[pageerror]', e.message));
    p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && /crowd|THREE.WebGLProgram|shader|spectator|trial/i.test(m.text())) console.error('[page]', m.text().slice(0, 1500)); });
    await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=race&track=${track}&autoplay=1&countdown=0&weather=clear&quality=${tier}&time=${(mine[0] ?? drives[0])[2]}${extra ? '&' + extra : ''}`);
    await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 180000 });
    await p.evaluate(async () => {
      const g = window.__game; await g.ready; await g.settle();
      // Advance without drawing.
      window.__quiet = (n) => {
        const sv = g.ctx.services, pipe = sv.get('pipeline');
        if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
        try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
      };
      window.__quiet(10);
    });
    await call(p, 'setup');
    for (const [name, , time, cam, fov, , close] of mine) {
      await p.evaluate(async ([time, cam, fov]) => {
        const g = window.__game, rt = g.ctx.race.track;
        g.clearCamera();
        await g.setEnv({ time, weather: 'clear' });
        const dx = cam[3] - cam[0], dz = cam[5] - cam[2], l = Math.hypot(dx, dz), fx = dx / l, fz = dz / l;
        const at = { x: cam[0] + fx * 6, y: cam[1] - 2.5, z: cam[2] + fz * 6 };
        const q = rt.project(at);
        await g.teleport({ x: at.x, y: q.center.y, z: at.z, heading: Math.atan2(-fx, -fz) });
        g.setInput({});
        // Keep the grid out of the foreground.
        const R = g.ctx.race;
        for (let k = 0; k < R.sim.karts.length; k++) if (k !== R.focus) {
          const back = q.s - 60 - k * 6;
          await g.teleport({ s: rt.loop ? (back + rt.length) % rt.length : Math.max(back, 0) < 5 ? Math.min(rt.length - 5, q.s + 400 + k * 6) : back }, k, false);
          g.setInput({}, k);
        }
        await g.setCamera(cam, true, fov);
        window.__quiet(2); await g.settle();
        window.__crowds.rewarm();
        window.__quiet(40); await g.settle();
        window.__quiet(20);
        for (let i = 0; i < 4; i++) g.step(1 / 30);
        try { g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
        g.render(12);
      }, [time, cam, fov]);
      const both = async (n) => { for (const k of ['before', 'after']) { await call(p, 'shot', k); await p.screenshot({ path: join(out, k, `${n}.jpg`), quality: 92 }); } };
      await both(name);
      M[name] = { track, time, cam, fov, ...(await p.evaluate(measure)), ...(await call(p, 'detail')), atlas: await call(p, 'info') };
      if (arg('load')) M[name].load = await call(p, 'loading');
      if (arg('burst')) M[name].burst = await call(p, 'burst', 7, 60);
      if (arg('cost')) { M[name].frame = await call(p, 'frames'); M[name].cost = await call(p, 'cost'); M[name].crossing = { before: await call(p, 'crossing', 'before'), after: await call(p, 'crossing', 'after') }; }
      console.log(name, JSON.stringify(M[name]));
      writeFileSync(file, JSON.stringify(M, null, 1));
      if (arg('close')) for (const [k, [cc, cf]] of Object.entries(close ?? {})) {
        await p.evaluate(async ([cc, cf]) => { await __game.setCamera(cc, true, cf); __game.render(1); await __game.settle(); }, [cc, cf]);
        await both(`${name}-${k}`);
      }
    }
    for (const [name, , time, s] of drives) {
      await p.evaluate(async ([time, s]) => {
        const g = window.__game;
        for (let k = 0; k < g.ctx.race.sim.karts.length; k++) g.setInput(null, k);
        g.clearCamera();
        await g.setEnv({ time, weather: 'clear' });
        await g.teleport({ s });
        try { g.ctx.services.get('cameraRig')?.setMode?.('reset'); } catch { /* optional */ }
        window.__quiet(2); await g.settle();
        window.__crowds.rewarm();
        window.__quiet(30); await g.settle();
        for (let i = 0; i < 6; i++) g.step(1 / 30);
      }, [time, s]);
      const enc = ['before', 'after'].map((side) => { const ff = spawn(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-preset', 'fast', '-movflags', '+faststart', join(out, side, `${name}.mp4`)]);
      return { ff, side, done: new Promise((r) => ff.on('close', r)) }; });
      const samples = [];
      for (let i = 0; i < seconds * 30; i++) {
        const fr = await p.evaluate(async (m) => {
          const h = await import(m), g = window.__game, grab = () => g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.92).slice(23);
          h.show('before'); g.step(1 / 30); const a = grab();
          h.show('after'); g.render(1); return [a, grab()];
        }, H_);
        for (let k = 0; k < 2; k++) if (!enc[k].ff.stdin.write(Buffer.from(fr[k], 'base64'))) await new Promise((r) => enc[k].ff.stdin.once('drain', r));
        if (i % 30 === 15) samples.push(await p.evaluate(measure));
      }
      for (const e of enc) e.ff.stdin.end(); await Promise.all(enc.map((e) => e.done));
      const avg = (k) => Math.round(samples.reduce((a, m) => a + (m[k] ?? 0), 0) / samples.length);
      M[name] = { track, time, s, seconds, people: avg('people'), inFrame: avg('inFrame'), near40: avg('near40'), visible: avg('visible'), draws: avg('draws'), triangles: avg('triangles') };
      console.log(name, JSON.stringify(M[name]));
    }
    writeFileSync(file, JSON.stringify(M, null, 1));
    await p.close();
  }
} finally {
  writeFileSync(file, JSON.stringify(M, null, 1));
  await browser.close(); server?.kill();
}
