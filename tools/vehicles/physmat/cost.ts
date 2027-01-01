// Times the vehicles in a race at medium, and optionally records a clip of each race.
//   EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs tools/vehicles/physmat/cost.ts <vite> <out> [clip seconds=0]
import fs from 'node:fs';
import path from 'node:path';
import { withHarness } from '../../eval/lib/browser';
import { gameErrors, recordVideo, setupCapture } from '../../eval/capture/record';

const RACES: [string, number][] = [['river-run', 10], ['marina-night', 20], ['chinatown-sprint', 19.3]];

function time() {
  const g = (window as any).__game, R = g.ctx.renderer, gl = R.getContext(), px = new Uint8Array(4);
  const vs = g.ctx.services.get('vehicles'), roots: any[] = [];
  for (let i = 0; i < g.ctx.race.sim.karts.length; i++) { const v = vs.get(i); if (v?.root) roots.push(v.root); }
  const sync = () => { R.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  // The vehicle system resets visibility every frame, so the roots leave the scene instead.
  const homes = roots.map((r) => r.parent);
  const calls = [0, 0];
  const run = (on: boolean) => {
    roots.forEach((r, i) => (on ? homes[i].add(r) : homes[i].remove(r)));
    g.render(2); sync();
    const t = performance.now(); g.render(8); sync();
    calls[+on] = R.info.render.calls;
    return (performance.now() - t) / 8;
  };
  run(true); run(false);
  const on: number[] = [], off: number[] = [];
  for (let i = 0; i < 15; i++) {
    if (i % 2) { off.push(run(false)); on.push(run(true)); } else { on.push(run(true)); off.push(run(false)); }
  }
  run(true);
  const med = (a: number[]) => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(2);
  const cost = med(on.map((v, i) => v - off[i]));
  return { karts: roots.length, cost, frame: med(on), calls: calls[1] - calls[0], programs: R.info.programs.length };
}

export default async function ([url, out, clip = '0']: string[]) {
  fs.mkdirSync(out, { recursive: true });
  await withHarness({ url, width: 1280, height: 720, unthrottled: true }, async (h: any) => {
    for (const [track, t] of RACES) {
      const s = await h.open({ query: `quality=medium&hud=0&track=${track}&autoplay=1&countdown=0` });
      await setupCapture(s, { at: 4, time: t, weather: 'clear', hud: false, warmup: 30 });
      console.log(track, JSON.stringify(await s.eval(time, undefined, 120000)), (await gameErrors(s)).slice(0, 2).join(' '));
      if (+clip > 0) {
        await s.eval(() => { (window as any).__game.ctx.services.get('render').pipeline.ctx.env.capture = false; });
        await recordVideo(s, { out: path.join(out, `${track}.mp4`), fps: 30, seconds: +clip, crf: 18, hud: false, warmup: 2, harness: h });
      }
      await s.close();
    }
  });
}
