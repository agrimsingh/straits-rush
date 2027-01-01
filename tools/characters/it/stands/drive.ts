// Keeps one race session open and stages chase views the way tools/lookdev/run.ts does.
// node tools/eval/lib/node.mjs tools/characters/it/stands/drive.ts [--url URL] [--shots FILE] [--port 5199]
// POST JavaScript to the port; it runs with G, s, fs in scope.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, launch, type Session } from '../../../eval/lib/browser';
import { num, parseArgs } from '../../../eval/lib/args';
import { captureState, captureStill, recordVideo, setupCapture } from '../../../eval/capture/record';
import { snapToRoute } from '../../../lookdev/lib';

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: BROWSER_BOOLS, known: [...BROWSER_FLAGS, 'shots', 'port'] });
  const h = await launch({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true, timeoutMs: 400000 });
  const shots: Record<string, any> = a.shots ? Object.fromEntries(JSON.parse(fs.readFileSync(a.shots, 'utf8')).shots.map((s: any) => [s.id, s])) : {};
  let s: Session | null = null, line: any, t = 0;
  const G: any = { h, logs: [] as string[], shots };
  G.open = async (extra = '') => {
    await s?.close(); s = null; t = 0; G.logs = [];
    s = G.s = await h.open({ query: new URLSearchParams('quality=medium&hud=0&track=marina-night&autoplay=1&countdown=0&karts=1' + (extra ? '&' + extra : '')) });
    s.page.on('console', (m) => { const x = m.text(); if (/stands|Shader Error|ERROR: 0:/.test(x) && G.logs.length < 8) G.logs.push(x.slice(0, 3000)); });
    line = await s.eval(() => (window as any).__game.outline(2)[0]);
  };
  G.pose = (id: string) => {
    if (/^\d/.test(id) && !shots[id]) return { pose: { s: +id }, s: +id };
    const [b, off] = id.split('@');
    return snapToRoute(line, shots[b!].near, +(off ?? 0));
  };
  G.go = async (id: string, before?: string) => { t += 1; const at = G.pose(id); await setupCapture(s!, { teleport: at.pose, at: t, time: 20, weather: 'clear', hud: false, warmup: 30, before }); return at.s; };
  G.grab = async (file: string, before?: string, warmup = 12) => {
    const r = await captureStill(s!, { at: t, before, warmup });
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, r.data);
    return r.errors;
  };
  G.clip = async (id: string, out: string, seconds = 5, before?: string) => {
    await recordVideo(s!, { teleport: G.pose(id).pose, time: 20, weather: 'clear', hud: false, warmup: 30, before, out, seconds, fps: 30 });
    t = Math.ceil((await captureState(s!)).time);
  };
  const AF = Object.getPrototypeOf(async () => {}).constructor;
  http.createServer((req, res) => {
    let body = ''; req.on('data', (d) => (body += d)); req.on('end', async () => {
      try { const r = await new AF('G', 's', 'fs', body)(G, s, fs); res.end(JSON.stringify(r ?? null) + '\n'); } catch (e: any) { res.end('FAIL ' + e.stack + '\n'); }
    });
  }).listen(num(a.port, 5199), () => console.log('ready'));
  await new Promise(() => {});
}
