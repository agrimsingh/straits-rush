// Captures chase views on skyline-glide's bay, switching builds of the bay fix inside one session.
// node tools/eval/lib/node.mjs tools/it-bayfix/cap.ts --pick glide-3300,glide-3300@140 --vars 0,harbour --out DIR [--measure] [--clipAt view --clip 5] [--probe file.js]
import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { gameErrors, recordVideo, setupCapture } from '../eval/capture/record';
import { hourOf, snapToRoute, type HeroShot, type ShotSet } from '../lookdev/lib';

/** Frame cost of each build, interleaved so drift affects them alike. */
function time(vars: string[]) {
  const w: any = window, g = w.__game, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const out: Record<string, { ms: number[]; draws: number; tris: number }> = {};
  for (const k of vars) { w.__bayfix.show(k); g.render(40); sync(); out[k] = { ms: [], draws: g.app.perf.drawCalls, tris: g.app.perf.triangles }; }
  for (let rep = 0; rep < 15; rep++) for (const k of rep % 2 ? [...vars].reverse() : vars) {
    w.__bayfix.show(k); g.render(3); sync();
    const t0 = performance.now(); g.render(12); sync();
    out[k]!.ms.push(Math.round(((performance.now() - t0) / 12) * 100) / 100);
  }
  return out;
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure', 'plain'], known: [...BROWSER_FLAGS, 'pick', 'out', 'vars', 'shots', 'clip', 'clipAt', 'probe'] });
  const out = path.resolve(a.out!), vars = list(a.vars ?? '0');
  const set = readJson<ShotSet>(a.shots ?? '/tmp/itkit1/shots.json');
  const by = new Map(set.shots.map((s) => [s.id, s]));
  const shots = list(a.pick).map((id): HeroShot => {
    const [b, off] = id.split('@'), s = by.get(b!);
    if (!s) throw new Error(`unknown view ${id}`);
    return off ? { ...s, id, offset: (s.offset ?? 0) + Number(off) } : s;
  });
  const dir = (k: string) => path.join(out, k === '0' ? 'main' : k);
  for (const k of vars) writeOut(path.join(dir(k), 'shots.json'), { ...set, shots });
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
    for (const [k, v] of Object.entries({ track: 'skyline-glide', autoplay: '1', countdown: '0', karts: '1' })) q.set(k, v);
    if (!a.plain) q.set('it.bayfix', 'dev');
    const s = await h.open({ query: q });
    s.page.on('console', (m: any) => { if (/bayfix|stunts|Shader Error|ERROR:/.test(m.text())) log('ERR console', m.text().slice(0, 1500)); });
    const line = await s.eval(() => (window as any).__game.outline(2)[0]);
    if (a.probe) writeOut(path.join(out, 'probe.json'), await s.eval((src: string) => (0, eval)(src), fs.readFileSync(a.probe, 'utf8')));
    let t = 0;
    const find = (c: HeroShot) => snapToRoute(line, c.near!, c.offset ?? 0);
    for (const c of shots) {
      const at = find(c);
      t += c.drive ?? 1.2;
      await setupCapture(s, { teleport: at.pose, at: t, time: hourOf(set, c), weather: c.weather ?? 'clear', hud: false, warmup: 30 });
      const row: any = { id: c.id, s: Math.round(at.s) };
      for (const k of vars) {
        row[k] = await s.eval((k: string) => { const w = window as any, r = w.__bayfix?.show(k); for (let i = 0; i < 12; i++) w.__game.render(1); return r ?? w.__stuntsC ?? 'missing'; }, k);
        writeOut(path.join(dir(k), `${c.id}.jpg`), await s.shot('jpeg', 92));
      }
      if (a.measure) row.cost = await s.eval(time, vars);
      rows.push(row); log(JSON.stringify(row));
    }
    const clip = shots.find((x) => x.id === a.clipAt);
    if (clip) await s.eval(() => { const w = window as any; w.__bayfixTake = w.__game.save(); });
    if (clip) for (const k of vars) {
      const at = find(clip);
      // Every take replays the same drive from one saved state.
      await s.eval((k: string) => { const w = window as any; w.__game.load(w.__bayfixTake); w.__bayfix.show(k); }, k);
      await recordVideo(s, { teleport: at.pose, time: hourOf(set, clip), weather: 'clear', hud: false, warmup: 30, out: path.join(out, 'motion', `${k === '0' ? 'main' : k}.mp4`), seconds: num(a.clip, 5), fps: 30, maxMb: 8 });
      log('clip', k, JSON.stringify(await s.eval(() => { const c = (window as any).__game.camera.position; return [c.x, c.y, c.z].map(Math.round); })));
    }
    for (const e of await gameErrors(s)) log('ERR', e.slice(0, 2500));
    await s.close();
  });
  writeOut(path.join(out, 'rows.json'), rows);
  return 0;
}
