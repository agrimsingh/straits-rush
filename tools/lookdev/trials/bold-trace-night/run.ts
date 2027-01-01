// node tools/eval/lib/node.mjs tools/lookdev/trials/bold-trace-night/run.ts export <out dir> <s inside the run> ['k=v&k2=v2']
// node tools/eval/lib/node.mjs tools/lookdev/trials/bold-trace-night/run.ts cost <quality> [clip dir] [shots.json] [id] ['k=v']
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { withHarness } from '../../../eval/lib/browser';
import { captureStill, recordVideo } from '../../../eval/capture/record';
import { snapToRoute, type ShotSet } from '../../lib';

const HERE = 'tools/lookdev/trials/bold-trace-night';
const extra = (q = '') => Object.fromEntries(new URLSearchParams(q));
const base = { track: 'marina-night', autoplay: 1, countdown: 0, karts: 1, hud: 0 };

async function exportScene(out: string, at: number, q?: string) {
  fs.mkdirSync(out, { recursive: true });
  const srv = http.createServer((req, rsp) => {
    const parts: Buffer[] = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => { fs.writeFileSync(path.join(out, path.basename(req.url!)), Buffer.concat(parts)); rsp.setHeader('Access-Control-Allow-Origin', '*'); rsp.end(); });
  });
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  try {
    await withHarness({ width: 1280, height: 720, unthrottled: true }, async (h) => {
      const s = await h.open({ query: { ...base, ...extra(q), quality: 'medium', traceExport: 1 } });
      const line = await s.eval(() => (window as any).__game.outline(2)[0]);
      const i = Math.max(0, line.s.findIndex((v: number) => v >= at)), p = line.center[i];
      await captureStill(s, { teleport: snapToRoute(line, [p.x, p.z], 0).pose, at: 1, time: 20, weather: 'clear', hud: false, warmup: 12, harness: h } as any);
      await s.page.evaluate(`window.__tup = ${JSON.stringify(url)}`);
      console.log('triangles, kart triangles, lamps:', await s.page.evaluate(fs.readFileSync(`${HERE}/export.js`, 'utf8')));
      await s.close();
    });
  } finally { srv.close(); }
}

/** Frame time with and without the run, and optionally a short drive on each side. */
async function cost(quality: string, clips: string | undefined, shots: string, id: string, q?: string) {
  const set: ShotSet = JSON.parse(fs.readFileSync(shots, 'utf8'));
  await withHarness({ width: 1280, height: 720, unthrottled: true }, async (h) => {
    for (const on of [0, 1]) {
      const s = await h.open({ query: { ...base, ...extra(q), quality, [id]: on } });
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
          return { ms: +v[7].toFixed(2), lo: +v[0].toFixed(2), calls: g.perf().drawCalls, tris: g.perf().triangles, texMB: w.__trace?.root.userData.texMB };
        });
        console.log('AB', quality, on ? 'new' : 'main', c.id, JSON.stringify(m));
      }
      if (clips) {
        const at = snapToRoute(line, set.shots[0].near!, 0);
        await recordVideo(s, { teleport: at.pose, start: 1, seconds: 6, fps: 30, time: 20, weather: 'clear', hud: false, warmup: 12, harness: h, out: `${clips}/${on ? 'new' : 'main'}.mp4`, meta: false });
      }
      await s.close();
    }
  });
}

export default async function (argv: string[]) {
  if (argv[0] === 'export') return exportScene(argv[1], +argv[2], argv[3]);
  return cost(argv[1] ?? 'medium', argv[2] || undefined, argv[3] ?? `${HERE}/shots.json`, argv[4] ?? 'bold-trace-night', argv[5]);
}
