// Frame time of separate sessions with and without the fixtures2 trial, crowds included.
// node tools/eval/lib/node.mjs tools/lookdev/trials/fixtures2/cost.ts <medium|high> [rounds] [first round]
import fs from 'node:fs';
import { withHarness } from '../../../eval/lib/browser';
import { captureStill } from '../../../eval/capture/record';
import { snapToRoute, type ShotSet } from '../../lib';

export default async function (argv: string[]) {
  const quality = argv[0] ?? 'medium', rounds = Number(argv[1] ?? 1), first = Number(argv[2] ?? 0);
  const set: ShotSet = JSON.parse(fs.readFileSync('tools/lookdev/trials/fixtures2/shots.json', 'utf8'));
  await withHarness({ width: 1280, height: 720, unthrottled: true }, async (h) => {
    for (let r = first; r < first + rounds; r++) for (const on of r % 2 ? [1, 0] : [0, 1]) {
      const s = await h.open({ query: { track: 'marina-night', autoplay: 1, countdown: 0, karts: 1, hud: 0, quality, fixtures2: on } });
      const line = await s.eval(() => (window as any).__game.outline(2)[0]);
      let t = 0;
      for (const c of set.shots) {
        const at = snapToRoute(line, c.near!, c.offset ?? 0);
        await captureStill(s, { teleport: at.pose, at: ++t, time: 20, weather: 'clear', hud: false, warmup: 12, harness: h } as any);
        const m = await s.eval(async () => {
          const w = window as any, g = w.__game;
          await g.settle?.();
          const gl = g.ctx.renderer.getContext(), px = new Uint8Array(4);
          const sync = () => { const fb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); };
          g.render(30); sync();
          const v: number[] = [];
          for (let i = 0; i < 15; i++) { const a = performance.now(); g.render(10); sync(); v.push((performance.now() - a) / 10); }
          v.sort((a, b) => a - b);
          return { ms: +v[7].toFixed(2), lo: +v[0].toFixed(2), calls: g.perf().drawCalls, tris: g.perf().triangles };
        });
        console.log('AB', quality, on ? 'new' : 'main', c.id, JSON.stringify(m));
      }
      await s.close();
    }
  });
}
