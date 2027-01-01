// Captures promenade views without (main) and with the seated audience, in one page.
//   node tools/eval/lib/node.mjs tools/characters/it/audience/shoot.ts --out DIR [--pick a,b] [--levels 'audience=1'] [--cost 1] [--clip VIEW] [--seconds 5]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../../../eval/lib/browser';
import { list, log, num, parseArgs, writeOut } from '../../../eval/lib/args';
import { gameCamera } from '../../../eval/match/pose';

interface View { id: string; title: string; x: number; y: number; z: number; bearing: number; pitch: number; hfov: number }

const VIEWS: View[] = [
  {id: 'event-plaza', title: 'Event Plaza crowd looking along the waterfront', x: 600, y: 7.4, z: -112, bearing: 25.3, pitch: 0, hfov: 65},
  {id: 'plaza-upper', title: 'Event Plaza terraces from the upper steps', x: 622, y: 8.3, z: -128, bearing: 298.6, pitch: -4.1, hfov: 65},
  {id: 'plaza-north', title: 'Event Plaza terraces from the north end', x: 611.9, y: 7.1, z: -148.6, bearing: 211.9, pitch: -2.4, hfov: 65},
  {id: 'plaza-front', title: 'Event Plaza terraces seen from the waterfront below', x: 584.7, y: 5.9, z: -133.3, bearing: 98.4, pitch: 0.3, hfov: 65},
  {id: 'plaza-corner', title: 'Event Plaza terraces from the top south corner', x: 589.3, y: 8.3, z: -98.2, bearing: 14.7, pitch: -4.3, hfov: 65},
  {id: 'plaza-aisle', title: 'Event Plaza terraces from the middle aisle', x: 607.0, y: 7.7, z: -124.4, bearing: 346.7, pitch: -6.8, hfov: 65},
  {id: 'plaza-low', title: 'Event Plaza terraces along the lowest steps', x: 584.6, y: 6.5, z: -119.7, bearing: 38.4, pitch: -1.8, hfov: 65},
  {id: 'plaza-back', title: 'Event Plaza terraces from the top north corner', x: 625.6, y: 8.3, z: -148.1, bearing: 241.8, pitch: -4.7, hfov: 65},
];

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS], known: [...BROWSER_FLAGS, 'out', 'pick', 'levels', 'cost', 'clip', 'seconds'] });
  const only = list(a.pick), views = only.length ? only.map((i) => VIEWS.find((v) => v.id === i)!) : VIEWS;
  const out = path.resolve(a.out ?? 'out/audience');
  const levels: [string, number][] = [['main', 0], ...list(a.levels ?? 'audience=1').map((l): [string, number] => [l.split('=')[0]!, Number(l.split('=')[1])])];
  const W = 1280, H = 720;
  const cam = (v: View) => gameCamera({ x: v.x, y: v.y, z: v.z, bearingDeg: v.bearing, pitchDeg: v.pitch, rollDeg: 0, hfovDeg: v.hfov, shiftX: 0, shiftY: 0 }, W / H);
  const stats: Record<string, Record<string, unknown>> = {};
  await withHarness({ ...browserOptsFromArgs(a, `${W}x${H}`), unthrottled: true }, async (h) => {
    const q = queryFromArgs(a, { quality: 'medium', hud: '0', mode: 'spectate', weather: 'clear' });
    const c0 = cam(views[0]!);
    q.set('cam', [c0.pos.x, c0.pos.y, c0.pos.z, c0.target.x, c0.target.y, c0.target.z].map((n) => n.toFixed(3)).join(','));
    q.set('fov', c0.fov.toFixed(4)); q.set('time', '21'); q.set('audience', '1');
    const s = await h.open({ query: q, width: W, height: H });
    await s.page.waitForFunction(() => !!(window as any).__audience, null, { timeout: 60000 });
    for (const v of views) {
      await s.eval(async (o: any) => {
        const g: any = (window as any).__game, C: any = (window as any).__crowds;
        g.setHud(false);
        await g.setEnv({ timeScale: 0, timeOfDay: 21, weather: 'clear' });
        g.camera.aspect = o.aspect; g.camera.fov = o.c.fov; g.camera.updateProjectionMatrix();
        await g.setCamera({ pos: { ...o.c.pos }, target: { ...o.c.target }, fov: o.c.fov }, false); await g.settle(30000);
        C.rewarm();
        for (let i = 0; i < 30; i++) g.step(1 / 30);
      }, { c: cam(v), aspect: W / H });
      const st: Record<string, unknown> = (stats[v.id] = {});
      for (const [name, level] of levels) {
        st[name] = await s.eval((o: any) => {
          const g: any = (window as any).__game, C: any = (window as any).__crowds;
          (window as any).__audience.set(o.level); C.host.draw(C.host.time, 0);
          g.services?.get?.('render')?.pipeline?.post?.resetHistory?.();
          g.render(8);
          const r = C.host.renderer.stats(), L = (window as any).__promenade.stats();
          const res: Record<string, unknown> = { visible: r.visible, draws: r.draws, triangles: r.triangles, layer: L.visible };
          if (o.cost) {
            res.gpuMs = +[0, 1, 2].map(() => C.host.renderer.debug.gpuMs()).sort((m: number, n: number) => m - n)[1].toFixed(2);
            for (let i = 0; i < 60; i++) C.host.draw(C.host.time, 1 / 60);
            res.cpuMs = (window as any).__promenade.stats().cpuMs;
          }
          return res;
        }, { level, cost: !!a.cost });
        writeOut(path.join(out, name, `${v.id}.jpg`), await s.shot('jpeg', 92));
        log(v.id, name, JSON.stringify(st[name]));
      }
      if (a.clip === v.id) {
        fs.mkdirSync(path.join(out, 'motion'), { recursive: true });
        for (const [name, level] of levels) {
          await s.eval((l: number) => { const C: any = (window as any).__crowds; C.rewarm(); (window as any).__audience.set(l); }, level);
          const ff = spawn(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'fast', '-movflags', '+faststart', path.join(out, 'motion', name + '.mp4')]);
          const done = new Promise((r) => ff.on('close', r));
          for (let i = 0, n = num(a.seconds, 5) * 30; i < n; i += 10) {
            const fr = await s.eval(() => Array.from({ length: 10 }, () => { const g: any = (window as any).__game; g.step(1 / 30); return g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23) as string; }));
            for (const f of fr) ff.stdin.write(Buffer.from(f, 'base64'));
          }
          ff.stdin.end(); await done;
        }
      }
    }
    await s.close();
  });
  writeOut(path.join(out, 'stats.json'), stats);
  writeOut(path.join(out, 'shots.json'), { shots: views.map((v) => ({ id: v.id, title: v.title, track: 'marina-night', time: 21, weather: 'clear', kind: 'view' })) });
  return 0;
}
