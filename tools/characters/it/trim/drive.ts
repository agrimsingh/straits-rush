// Keeps one game page open for measuring and comparing crowd layers.
//   EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs tools/characters/it/trim/drive.ts [port] [url]
// POST a JSON body to http://127.0.0.1:<port>/:
//   { open: 'track=...' }            load a page
//   { go: { s | near, offset, time, drive } }  stage a chase view on the loaded track
//   { walk: { x, y, z, eye, bearing, pitch, hfov, time, back } }  stage an eye-level view as the layers' shoot.ts tools do
//   { js: 'return ...' }             evaluate in the page
//   { shot: '/path.jpg', warmup }    render and save
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { launch, type Session } from '../../../eval/lib/browser';
import { setupCapture } from '../../../eval/capture/record';
import { gameCamera } from '../../../eval/match/pose';
import { snapToRoute } from '../../../lookdev/lib';

export default async function (argv: string[]) {
  const port = Number(argv[0] ?? 5299);
  const h = await launch({ width: 1280, height: 720, unthrottled: true, timeoutMs: 400000, url: argv[1] });
  let s: Session | null = null, t = 0;
  const run = (js: string) => s!.page.evaluate(`(async () => { ${js} })()`);

  async function handle(c: any): Promise<any> {
    if (c.open !== undefined) {
      await s?.close(); s = null; t = 0;
      const q = new URLSearchParams('quality=medium&hud=0&seed=11');
      for (const [k, v] of new URLSearchParams(c.open)) q.set(k, v);
      const init = `window.__log=[];for (const k of ['warn','error']) { const f = console[k]; console[k] = (...a) => { const m = a.map(String).join(' '); if (/characters|Shader|stands|ERROR: 0:/.test(m)) window.__log.push(m.slice(0, 3000)); f.apply(console, a); }; }`;
      s = await h.open({ query: q, init });
      return { renderer: h.renderer };
    }
    if (!s) throw new Error('no page');
    if (c.prof) { const cdp = await s.page.context().newCDPSession(s.page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 100 }); await cdp.send('Profiler.start'); await run(c.prof); const r = await cdp.send('Profiler.stop'); fs.writeFileSync(c.out, JSON.stringify(r.profile)); await cdp.detach(); return 1; }
    if (c.go) {
      const g = c.go, line: any = await run('return window.__game.outline(2)[0]');
      let i = line.s.findIndex((v: number) => v >= g.s); if (i < 0) i = 0;
      const at = g.near ? snapToRoute(line, g.near, g.offset ?? 0) : snapToRoute(line, [line.center[i].x, line.center[i].z], 0);
      t += g.drive ?? 1;
      const st = await setupCapture(s, { teleport: at.pose, at: t, time: g.time, weather: 'clear', hud: false, warmup: g.warmup ?? 30, cam: null });
      return { s: at.s, camera: st.camera };
    }
    if (c.walk) {
      const v = c.walk, cam = gameCamera({ x: v.x, y: v.y ?? 6, z: v.z, bearingDeg: v.bearing, pitchDeg: v.pitch, rollDeg: 0, hfovDeg: v.hfov, shiftX: 0, shiftY: 0 }, 1280 / 720);
      return s.eval(async (o: any) => {
        const g: any = (window as any).__game, C: any = (window as any).__crowds;
        g.setHud(false);
        await g.setEnv({ timeScale: 0, timeOfDay: o.time, weather: 'clear' });
        g.camera.aspect = 1280 / 720; g.camera.fov = o.c.fov; g.camera.updateProjectionMatrix();
        const pose = { pos: { ...o.c.pos }, target: { ...o.c.target }, fov: o.c.fov };
        await g.setCamera(pose, false); await g.settle(30000);
        if (o.eye !== undefined) {
          await C.host.warmAt(pose.pos.x, pose.pos.z);
          const b = C.sim.buf, ys: number[] = [];
          for (let i = 0; i < b.count; i++) if (Math.hypot(b.x[i] - pose.pos.x, b.z[i] - pose.pos.z) < 12) ys.push(b.y[i]);
          ys.sort((m, n) => m - n);
          const fl = ys.length ? ys[ys.length >> 1]! : C.sim.city?.floor(pose.pos.x, pose.pos.z) ?? g.ctx.world.groundHeight(pose.pos.x, pose.pos.z);
          const d = fl + o.eye - pose.pos.y; pose.pos.y += d; pose.target.y += d;
          await g.setCamera(pose, false); await g.settle(30000);
        }
        if (o.back) {
          const dx = pose.target.x - pose.pos.x, dz = pose.target.z - pose.pos.z, k = 6 / (Math.hypot(dx, dz) || 1);
          await g.setCamera({ pos: { x: pose.pos.x - dx * k, y: pose.pos.y, z: pose.pos.z - dz * k }, target: { x: pose.target.x - dx * k, y: pose.target.y, z: pose.target.z - dz * k }, fov: pose.fov }, false);
          g.step(1 / 60); g.step(1 / 60); C.rewarm(); for (let i = 0; i < 5; i++) g.step(1 / 60);
          await g.setCamera(pose, false);
        }
        g.services?.get?.('render')?.pipeline?.post?.resetHistory?.();
        for (let i = 0; i < o.warm; i++) g.step(1 / 60);
        g.render(1);
        return pose.pos.y;
      }, { c: cam, eye: v.eye, time: v.time ?? 21, warm: v.warmup ?? 30, back: !!v.back });
    }
    if (c.js) return run(c.js);
    if (c.shot) {
      fs.mkdirSync(path.dirname(c.shot), { recursive: true });
      await run(`const g = window.__game; g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); g.render(${c.warmup ?? 12});`);
      fs.writeFileSync(c.shot, await s.shot(/\.png$/.test(c.shot) ? 'png' : 'jpeg', 93));
      return c.shot;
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
