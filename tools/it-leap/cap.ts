// Captures shared chase views as tools/lookdev/run.ts does, switching variants inside one session.
// node tools/eval/lib/node.mjs tools/it-leap/cap.ts --pick glide-1600,glide-1600@150 --vars 0,rig --out DIR [--measure] [--clipAt view --clip 5]
import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { gameErrors, recordVideo, setupCapture } from '../eval/capture/record';
import { hourOf, snapToRoute, type HeroShot, type ShotSet } from '../lookdev/lib';

/** Frame cost of each variant, interleaved in one call so drift affects them alike. */
function time(vars: string[]) {
  const w: any = window, g = w.__game, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const out: Record<string, { ms: number[]; draws: number; tris: number; median?: number }> = {};
  for (const k of vars) { w.__itLeap.show(k); g.render(30); sync(); out[k] = { ms: [], draws: g.app.perf.drawCalls, tris: g.app.perf.triangles }; }
  for (let rep = 0; rep < 12; rep++) for (const k of rep % 2 ? [...vars].reverse() : vars) {
    w.__itLeap.show(k); g.render(3); sync();
    const t0 = performance.now(); g.render(10); sync();
    out[k]!.ms.push(Math.round(((performance.now() - t0) / 10) * 100) / 100);
  }
  for (const k of vars) out[k]!.median = [...out[k]!.ms].sort((a, b) => a - b)[6];
  return out;
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure', 'people'], known: [...BROWSER_FLAGS, 'pick', 'out', 'vars', 'shots', 'clip', 'clipAt', 'probe', 'cams', 'settle'] });
  const out = path.resolve(a.out!), vars = list(a.vars ?? '0');
  const set = readJson<ShotSet>(a.shots ?? '/tmp/itkit1/shots.json');
  const by = new Map(set.shots.map((s) => [s.id, s]));
  const shot = (id: string): HeroShot => {
    const [b, off] = id.split('@'), s = by.get(id) ?? by.get(b!);
    if (!s) throw new Error(`unknown view ${id}`);
    return by.has(id) ? s : { ...s, id, offset: (s.offset ?? 0) + Number(off) };
  };
  const shots = list(a.pick).map(shot);
  const dir = (k: string) => path.join(out, k === '0' ? 'main' : k);
  for (const k of vars) writeOut(path.join(dir(k), 'shots.json'), { ...set, shots });
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    log('gpu', h.renderer);
    const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
    for (const [k, v] of Object.entries({ track: 'skyline-glide', autoplay: '1', countdown: '0', karts: '1', 'it.leap': 'dev' })) q.set(k, v);
    const s = await h.open({ query: q });
    const line = await s.eval(() => (window as any).__game.outline(2)[0]);
    let t = 0;
    for (const c of shots) {
      const at = snapToRoute(line, c.near!, c.offset ?? 0);
      t += c.drive ?? 1.2;
      const o = { teleport: at.pose, time: hourOf(set, c), weather: c.weather ?? 'clear', hud: false, warmup: 30 };
      await s.eval((k: string) => (window as any).__itLeap?.show?.(k), vars[0]);
      const st = await setupCapture(s, { ...o, at: t });
      const row: any = { id: c.id, s: Math.round(at.s), cam: st.camera.pos.map(Math.round), perf: { d: st.perf.drawCalls, t: st.perf.triangles } };
      if (a.people) row.people = await s.eval(() => {
        const g = (window as any).__game, c = g.camera.position, sv = g.services.get('crowds');
        return (sv?.near?.(c.x, c.y, c.z, 150, 2000) ?? []).map((p: any) => [Math.round(p.pos.x), Math.round(p.pos.y), Math.round(p.pos.z), p.group]);
      });
      for (const k of vars) {
        row[k] = await s.eval(async ([k, n]: [string, number]) => {
          const w = window as any, r = w.__itLeap?.show?.(k);
          if (n) { w.__game.step(n); await w.__game.settle(); }
          for (let i = 0; i < 10; i++) w.__game.render(1);
          return r;
        }, [k, num(a.settle, 0)] as [string, number]);
        writeOut(path.join(dir(k), `${c.id}.jpg`), await s.shot('jpeg', 92));
      }
      if (a.measure) row.cost = await s.eval(time, vars);
      rows.push(row); log(JSON.stringify({ ...row, people: row.people?.length }));
    }
    if (a.probe) writeOut(path.join(out, 'probe.json'), await s.eval((src: string) => (0, eval)(src), fs.readFileSync(a.probe, 'utf8')));
    if (a.cams) for (const [id, cam] of Object.entries<number[]>(readJson(a.cams))) {
      await s.eval((c: number[]) => (window as any).__game.setCamera(c, true, 60), cam);
      for (const k of vars) {
        await s.eval((k: string) => { const w = window as any; w.__itLeap?.show?.(k); for (let i = 0; i < 10; i++) w.__game.render(1); }, k);
        writeOut(path.join(out, 'cams', `${id}-${k}.jpg`), await s.shot('jpeg', 88));
      }
    }
    if (a.cams) await s.eval(() => (window as any).__game.clearCamera());
    const clip = a.clipAt ? shot(a.clipAt) : undefined;
    if (clip) await s.eval(() => { const w = window as any; w.__clipSave = w.__game.save(); });
    if (clip) for (const k of vars) {
      const at = snapToRoute(line, clip.near!, clip.offset ?? 0);
      // A clip that ends inside the launch cannot be teleported out of, so every clip starts from the same saved state.
      await s.eval((k: string) => { const w = window as any; w.__game.load(w.__clipSave); w.__itLeap.show(k); }, k);
      await recordVideo(s, { teleport: at.pose, time: hourOf(set, clip), weather: 'clear', hud: false, warmup: 30, out: path.join(out, 'motion', `${k === '0' ? 'main' : k}.mp4`), seconds: num(a.clip, 5), fps: 30, maxMb: 8 });
      log('clip', k);
    }
    for (const e of await gameErrors(s)) log('ERR', e.slice(0, 2500));
    await s.close();
  });
  writeOut(path.join(out, 'rows.json'), rows);
  return 0;
}
