// Keeps one game page open for repeated captures.
//   node tools/eval/lib/node.mjs tools/characters/it/tracknight/drive.ts [port]
// POST a JSON body to http://127.0.0.1:<port>/:
//   { open: 'track=...' }                       load a page
//   { go: { s | near, offset, time, drive } }   stage a chase view
//   { cam: [x,y,z,tx,ty,tz], fov }              pin a camera (cam: null releases it)
//   { js: 'return ...' }                        evaluate in the page
//   { shot: '/path.jpg', warmup }               render and save
//   { clip: '/path.mp4', seconds }              record driving
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { launch, type Session } from '../../../eval/lib/browser';
import { setupCapture } from '../../../eval/capture/record';
import { snapToRoute } from '../../../lookdev/lib';

export default async function (argv: string[]) {
  const port = Number(argv[0] ?? 5299);
  const h = await launch({ width: 1280, height: 720, unthrottled: true, timeoutMs: 400000 });
  let s: Session | null = null, line: any = null, t = 0;
  const logs: string[] = [];
  const run = (js: string) => s!.page.evaluate(`(async () => { ${js} })()`);

  async function handle(c: any): Promise<any> {
    if (c.open !== undefined) {
      await s?.close(); s = null; logs.length = 0; t = 0;
      const q = new URLSearchParams('quality=medium&hud=0&autoplay=1&countdown=0&karts=1');
      for (const [k, v] of new URLSearchParams(c.open)) q.set(k, v);
      const init = `for (const k of ['warn','error']) { const f = console[k]; console[k] = (...a) => { const m = a.map(String).join(' '); if (/characters|Shader|tracknight/.test(m)) (window.__tnLog ??= []).push(m.slice(0, 3000)); f.apply(console, a); }; }`;
      s = await h.open({ query: q, init });
      line = await run('return window.__game.outline(2)[0]');
      return { renderer: h.renderer, len: Math.max(...line.s), hour: await run('const g = window.__game; return g.app?.session?.track?.def?.env?.timeOfDay ?? g.ctx.env.timeOfDay') };
    }
    if (!s) throw new Error('no page');
    if (c.go) {
      const g = c.go;
      let near = g.near;
      if (!near) { let i = line.s.findIndex((v: number) => v >= g.s); if (i < 0) i = 0; near = [line.center[i].x, line.center[i].z]; }
      const at = snapToRoute(line, near, g.offset ?? 0);
      t += g.drive ?? 1;
      const st = await setupCapture(s, { teleport: at.pose, at: t, time: g.time, weather: 'clear', hud: false, warmup: g.warmup ?? 30, cam: g.keep ? undefined : null });
      return { s: at.s, near, camera: st.camera };
    }
    if (c.cam !== undefined) { await setupCapture(s, { cam: c.cam, fov: c.fov, at: t, warmup: c.warmup ?? 10 }); return 1; }
    if (c.js) return run(c.js);
    if (c.shot) {
      await run(`const g = window.__game; g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); g.render(${c.warmup ?? 20});`);
      await s.save(c.shot, 92);
      return c.shot;
    }
    if (c.clip) {
      fs.mkdirSync(path.dirname(c.clip), { recursive: true });
      const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21', '-preset', 'fast', '-movflags', '+faststart', c.clip]);
      const done = new Promise((r) => ff.on('close', r));
      const n = Math.round((c.seconds ?? 6) * 30);
      for (let i = 0; i < n; i++) {
        await run(`window.__evalCapture.frames({ f: [{ k: 4 }], i: ${i}, fps: 30 })`);
        ff.stdin.write(await s.shot('jpeg', 90));
      }
      t += n / 30;
      ff.stdin.end(); await done;
      return c.clip;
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
