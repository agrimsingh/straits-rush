// The two fixed chase views of the spectator trial, staged exactly as the shared spectator capture tool does.
//   node tools/characters/trial/capture.mjs --out out/trial [--only name,name] [--kind stills|clips] [--query trial=0]
//     [--demo 1] [--close 1] [--grey 1] [--perf 1] [--url http://127.0.0.1:5173]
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
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(join(process.cwd(), 'package.json'))('playwright-core');
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const file = join(out, 'views.json');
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
  return { people: b.count, inFrame, near40: near, visible: s.visible, draws: s.draws, triangles: s.triangles, perLod: s.perLod && [...s.perLod], ...(r?.debug?.detail?.() ?? {}) };
};

try {
  for (const track of new Set([...stills, ...clips].map((v) => v[1]))) {
    const mine = stills.filter((v) => v[1] === track), drives = clips.filter((v) => v[1] === track);
    const p = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => console.error('[pageerror]', e.message));
    p.on('console', (m) => { if (m.type() === 'error' && /crowd|THREE|shader|spectator/i.test(m.text())) console.error('[page]', m.text().slice(0, 1500)); });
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
      await p.screenshot({ path: join(out, `${name}.jpg`), quality: 92 });
      M[name] = { track, time, cam, fov, ...(await p.evaluate(measure)) };
      console.log(name, JSON.stringify(M[name]));
      if (arg('perf')) {
        M[name].gpuMs = await p.evaluate(() => { const d = __crowds.host.renderer.debug; return [0, 1, 2, 3, 4].map(() => d.gpuMs()).sort((a, b) => a - b)[2]; });
        M[name].frameMs = await p.evaluate(() => {
          const g = __game, gl = g.ctx.renderer.getContext(), px = new Uint8Array(4);
          const run = () => { const t = performance.now(); for (let i = 0; i < 10; i++) g.render(1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (performance.now() - t) / 10; };
          run(); return +[run(), run(), run(), run(), run()].sort((a, b) => a - b)[2].toFixed(2);
        });
        console.log('perf', name, M[name].gpuMs, M[name].frameMs);
      }
      if (arg('find')) console.log('find', name, JSON.stringify(await p.evaluate(() => {
        const b = __crowds.sim.buf, cam = __game.ctx.camera, c = cam.position, v = c.clone();
        let best = -1, bs = -1e9;
        for (let i = 0; i < b.count; i++) {
          const d = Math.hypot(b.x[i] - c.x, b.z[i] - c.z);
          v.set(b.x[i], b.y[i] + 1, b.z[i]).project(cam);
          if (Math.abs(v.x) > 0.9 || v.z > 1 || d > 50 || b.body[i] === 2 || b.style[i] === 12) continue;
          let n = 0; for (let j = 0; j < b.count; j++) if (Math.abs(b.x[i] - b.x[j]) < 2.5 && Math.abs(b.z[i] - b.z[j]) < 2.5) n++;
          const sc = Math.min(n, 8) - d * 0.3; if (sc > bs) { bs = sc; best = i; }
        }
        const x = b.x[best], y = b.y[best], z = b.z[best], l = Math.hypot(c.x - x, c.z - z), ux = (c.x - x) / l, uz = (c.z - z) / l;
        const r = (a) => a.map((n) => +n.toFixed(2));
        return { mid: [r([c.x, c.y, c.z, x, y + 1, z]), +(2 * Math.atan(2.6 / l) * 57.3).toFixed(1)], near: [r([x + ux * 6 - uz * 1.5, y + 1.9, z + uz * 6 + ux * 1.5, x, y + 1.1, z]), 40] };
      })));
      if (arg('close')) for (const [k, [cc, cf]] of Object.entries(close ?? {})) {
        const draw = (grey) => p.evaluate(async ([grey]) => {
          if (window.__trial) window.__trial.tune.y = grey;
          else if (grey && !window.__greyed) {
            // Untextured baseline: flatten the crowd materials' albedo for this shot.
            window.__greyed = true;
            const { extendMaterial, inject } = await import('/src/render/lighting/shared/index.ts');
            const seen = new Set();
            __crowds.host.renderer.object.traverse((o) => {
              const m = o.material;
              if (!m || seen.has(m) || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial)) return;
              seen.add(m);
              extendMaterial(m, { id: 'trial-grey-base', order: 100, apply(s) { s.fragmentShader = inject(s.fragmentShader, 'lights_fragment_begin', 'diffuseColor.rgb = vec3(0.3); material.diffuseColor = vec3(0.3);', 'before'); } });
              m.needsUpdate = true;
            });
          }
          try { __game.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
          __game.render(12);
        }, [grey]);
        await p.evaluate(async ([cc, cf]) => { await __game.setCamera(cc, true, cf); __game.render(1); await __game.settle(); }, [cc, cf]);
        await draw(0);
        await p.screenshot({ path: join(out, `${name}-${k}.jpg`), quality: 92 });
        if (k === 'near' && arg('demo')) {
          // Turn every body through a full circle, then move everyone from watching to cheering.
          const at = (spin, force) => p.evaluate(([spin, force]) => {
            const T = window.__trial; T.spin = spin; T.force = force;
            __crowds.host.draw(5, 2);
            try { __game.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
            __game.render(12);
          }, [spin, force]);
          for (let j = 0; j < 8; j++) { await at(j * Math.PI / 4, 0); await p.screenshot({ path: join(out, `${name}-turn${j}.jpg`), quality: 90 }); }
          for (let j = 0; j <= 6; j++) { await at(0, j / 6); await p.screenshot({ path: join(out, `${name}-pose${j}.jpg`), quality: 90 }); }
          await p.evaluate(() => { window.__trial.spin = 0; window.__trial.force = -1; __crowds.host.draw(5, 2); });
          await draw(0);
        }
        if (k === 'near' && arg('grey')) { await draw(1); await p.screenshot({ path: join(out, `${name}-grey.jpg`), quality: 92 }); await draw(0); }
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
      const ff = spawn(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-preset', 'fast', '-movflags', '+faststart', join(out, `${name}.mp4`)]);
      const done = new Promise((r) => ff.on('close', r));
      const samples = [];
      for (let i = 0; i < seconds * 30; i++) {
        const b64 = await p.evaluate(() => { window.__game.step(1 / 30); return window.__game.ctx.renderer.domElement.toDataURL('image/jpeg', 0.92).slice(23); });
        if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
        if (i % 30 === 15) samples.push(await p.evaluate(measure));
      }
      ff.stdin.end(); await done;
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
