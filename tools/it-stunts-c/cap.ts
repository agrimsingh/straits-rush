// Captures shared chase views with each stunt set-piece build switched inside one session per track.
// node tools/eval/lib/node.mjs tools/it-stunts-c/cap.ts --views glide-3300,river-1550@-270 --vars 0,stands --out DIR [--shots FILE] [--measure] [--room 1000-1200] [--clip SECONDS]
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { gameErrors, recordVideo, setupCapture } from '../eval/capture/record';
import { snapToRoute } from '../lookdev/lib';

function time() {
  const g: any = (window as any).__game, app = g.app, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  for (let i = 0; i < 10; i++) g.render(1);
  sync();
  const ms: number[] = [];
  for (let i = 0; i < 11; i++) { const t0 = performance.now(); g.render(4); sync(); ms.push((performance.now() - t0) / 4); }
  ms.sort((a, b) => a - b);
  return { ms: Math.round(ms[5] * 100) / 100, draws: app.perf.drawCalls, tris: app.perf.triangles };
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure'], known: [...BROWSER_FLAGS, 'views', 'out', 'vars', 'shots', 'room', 'clip'] });
  const out = path.resolve(a.out!), vars = list(a.vars ?? '0,stands,fleet');
  const shots = new Map<string, any>(readJson(a.shots ?? '/tmp/itkit1/shots.json').shots.map((s: any) => [s.id, s]));
  const views = list(a.views).map((v) => { const [b, o] = v.split('@'); const s = shots.get(b); if (!s) throw new Error(`unknown view ${v}`); return { ...s, id: v, offset: (s.offset ?? 0) + Number(o ?? 0) }; });
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    const runs = [...new Set(views.map((v) => v.track))].flatMap((track) => (a.clip ? vars.map((k) => ({ track, only: [k] })) : [{ track, only: vars }]));
    // Clips get a session each, so every build drives the same line.
    for (const { track, only } of runs) {
      const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
      for (const [k, v] of Object.entries({ track, autoplay: '1', countdown: '0', karts: '1', 'it.stunts-c': 'dev' })) q.set(k, v);
      const s = await h.open({ query: q });
      s.page.on('console', (m: any) => { if (/stunts|Shader Error|ERROR:/.test(m.text())) log('console', m.text().slice(0, 1500)); });
      const line = await s.eval(() => (window as any).__game.outline(2)[0]);
      log(track, JSON.stringify(await s.eval(() => (window as any).__stuntsC ?? null)));
      if (a.room) { const [r0, r1] = a.room.split('-').map(Number); log(await s.eval(([x, y]: number[]) => (window as any).__stuntsC?.room(x, y), [r0, r1])); }
      let clock = 0;
      for (const v of views.filter((x) => x.track === track)) {
        const at = snapToRoute(line, v.near, v.offset);
        clock += v.drive ?? 1;
        if (!a.clip) await setupCapture(s, { time: v.time, weather: 'clear', hud: false, warmup: 30, at: clock, cam: null, teleport: at.pose });
        const row: any = { id: v.id, s: at.s };
        if (a.clip) {
          for (const k of only) {
            await s.eval((k: string) => { (window as any).__stuntsC?.show(k); }, k);
            const r = await recordVideo(s, { out: path.join(out, k === '0' ? 'main' : k, `${v.id}.mp4`), seconds: num(a.clip, 6), fps: 30, time: v.time, weather: 'clear', hud: false, warmup: 20, cam: null, teleport: at.pose, maxMb: 8 });
            log(v.id, k, r.file, r.bytes); clock += num(a.clip, 6);
          }
          continue;
        }
        for (let rep = 0; rep < (a.measure ? 5 : 1); rep++) for (const k of rep % 2 ? [...vars].reverse() : vars) {
          const st = await s.eval(async (k: string) => {
            const w = window as any, r = w.__stuntsC?.show(k);
            await w.__game.app.settle?.();
            for (let i = 0; i < 12; i++) w.__game.render(1);
            return r;
          }, k);
          if (!rep) writeOut(path.join(out, k === '0' ? 'main' : k, `${v.id}.jpg`), await s.shot('jpeg', 92));
          if (st) delete st.taken;
          row[k] = st;
          if (a.measure) (row['cost-' + k] ??= []).push(await s.eval(time));
        }
        rows.push(row); log(JSON.stringify(row));
      }
      for (const e of await gameErrors(s)) log('ERR', e.slice(0, 2000));
      await s.close();
    }
  });
  writeOut(path.join(out, 'rows.json'), rows);
  return 0;
}
