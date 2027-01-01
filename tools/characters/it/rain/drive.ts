// Keeps one game page open for captures in the rain.
//   node tools/eval/lib/node.mjs tools/characters/it/rain/drive.ts [port]
// POST a JSON body to http://127.0.0.1:<port>/:
//   { open: 'track=...' }                       load a page
//   { go: { s | near, offset, time, drive, weather } }   stage a chase view
//   { walk: { cam, fov, time, weather } }       stage an eye-level view
//   { js: 'return ...' }                        evaluate in the page
//   { shot: '/path.jpg', warmup }               render and save
//   { clip: '/path.mp4', seconds }              record driving
//   { clips: { files: [...], steps: [...], seconds, cam, fov, push } }  record several looks of one eye-level view
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { launch, type Session } from '../../../eval/lib/browser';
import { setupCapture } from '../../../eval/capture/record';
import { snapToRoute } from '../../../lookdev/lib';

function encoder(file: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21', '-preset', 'fast', '-movflags', '+faststart', file]);
  const done = new Promise((r) => ff.on('close', r));
  return { put: (b: Buffer) => ff.stdin.write(b), end: () => { ff.stdin.end(); return done; } };
}

export default async function (argv: string[]) {
  const port = Number(argv[0] ?? 5299);
  const h = await launch({ width: 1280, height: 720, unthrottled: true, timeoutMs: 400000 });
  let s: Session | null = null, line: any = null, t = 0;
  const run = (js: string) => s!.page.evaluate(`(async () => { ${js} })()`);

  async function handle(c: any): Promise<any> {
    if (c.open !== undefined) {
      await s?.close(); s = null; t = 0; line = null;
      const q = new URLSearchParams('quality=medium&hud=0&seed=11&weather=rain');
      for (const [k, v] of new URLSearchParams(c.open)) q.set(k, v);
      const init = `window.__log=[];for (const k of ['warn','error']) { const f = console[k]; console[k] = (...a) => { const m = a.map(String).join(' '); if (/characters|Shader|ERROR: 0:/.test(m)) window.__log.push(m.slice(0, 3000)); f.apply(console, a); }; }`;
      s = await h.open({ query: q, init });
      if (q.has('track')) line = await run('return window.__game.outline(2)[0]');
      return { renderer: h.renderer, rain: await run('return window.__game.ctx.env.rain') };
    }
    if (!s) throw new Error('no page');
    if (c.go) {
      const g = c.go;
      let near = g.near;
      if (!near) { let i = line.s.findIndex((v: number) => v >= g.s); if (i < 0) i = 0; near = [line.center[i].x, line.center[i].z]; }
      const at = snapToRoute(line, near, g.offset ?? 0);
      t += g.drive ?? 1;
      const st = await setupCapture(s, { teleport: at.pose, at: t, time: g.time, weather: g.weather ?? 'rain', hud: false, warmup: g.warmup ?? 30, cam: null });
      return { s: at.s, near, camera: st.camera };
    }
    if (c.walk) {
      return s.eval(async (v: any) => {
        const g: any = (window as any).__game, C: any = (window as any).__crowds, H = C.host, sv = g.ctx.services;
        const quiet = (n: number) => {
          const pipe = sv.get('pipeline');
          if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
          try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
        };
        (window as any).__quiet = quiet;
        g.setHud(false);
        await g.setEnv({ timeScale: 0, timeOfDay: v.time ?? 14, weather: v.weather ?? 'rain' });
        const cam = v.cam, l = Math.hypot(cam[3] - cam[0], cam[5] - cam[2]), dx = ((cam[3] - cam[0]) / l) * 8, dz = ((cam[5] - cam[2]) / l) * 8;
        // The crowd keeps clear of the lens when it spawns, so it is warmed 8 m behind the camera.
        await H.stream.ensure(cam[0], cam[2], 170);
        await g.setCamera([cam[0] - dx, cam[1], cam[2] - dz, cam[3] - dx, cam[4], cam[5] - dz], true, v.fov); quiet(3); await g.settle();
        await H.warmAt(cam[0], cam[2]); quiet(3); await g.settle();
        C.sim.rng = new C.sim.rng.constructor((v.seed ?? 11) * 7919); H.syncEye();
        C.rewarm(); quiet(10);
        await g.setCamera(cam, true, v.fov); quiet(v.warmup ?? 45); await g.settle();
        (window as any).__pedfit?.reset(); quiet(5);
        return g.ctx.env.rain;
      }, c.walk);
    }
    if (c.js) return run(c.js);
    if (c.shot) {
      await run(`const g = window.__game; g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); g.render(${c.warmup ?? 12});`);
      await s.save(c.shot, 92);
      return c.shot;
    }
    if (c.clip) {
      const e = encoder(c.clip), n = Math.round((c.seconds ?? 5) * 30);
      for (let i = 0; i < n; i++) {
        await run(`window.__evalCapture.frames({ f: [{ k: 4 }], i: ${i}, fps: 30 })`);
        e.put(await s.shot('jpeg', 90));
      }
      t += n / 30;
      await e.end();
      return c.clip;
    }
    if (c.clips) {
      const { files, steps, cam, fov, push = 0.6, seconds = 5 } = c.clips;
      const E = files.map(encoder), n = Math.round(seconds * 30), k = push / Math.hypot(cam[3] - cam[0], cam[5] - cam[2]) / 30;
      for (let i = 0; i < n; i++) {
        const dx = (cam[3] - cam[0]) * k * i, dz = (cam[5] - cam[2]) * k * i;
        await run(`await window.__game.setCamera(${JSON.stringify([cam[0] + dx, cam[1], cam[2] + dz, cam[3] + dx, cam[4], cam[5] + dz])}, true, ${fov}); window.__quiet(1);`);
        for (let j = 0; j < steps.length; j++) {
          await run(`${steps[j]}; window.__game.render(3);`);
          E[j].put(await s.shot('jpeg', 90));
        }
      }
      await Promise.all(E.map((e: ReturnType<typeof encoder>) => e.end()));
      return files;
    }
    if (c.quit) { setTimeout(() => process.exit(0), 50); return 1; }
    throw new Error('unknown command');
  }
  http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => (b += d));
    req.on('end', async () => {
      try { res.end(JSON.stringify((await handle(JSON.parse(b))) ?? null)); }
      catch (e) { res.statusCode = 500; res.end(String((e as Error).stack ?? e)); }
    });
  }).listen(port, '127.0.0.1', () => console.log('ready', port));
  await new Promise(() => {});
}
