// node tools/eval/lib/node.mjs tools/lookdev/flyer/cap.ts --shots FILE --out DIR [--pick a,b] [--measure] [--tunes JSON] [--extra]
// Captures the stretch's chase views with frame cost, in one session.
import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../../eval/lib/browser';
import { list, log, parseArgs, readJson, writeOut } from '../../eval/lib/args';
import { gameErrors, setupCapture } from '../../eval/capture/record';
import { Canvas } from '../../eval/match/canvas';
import { countInFrame, hourOf, snapToRoute, type ShotSet } from '../lib';
import { TONE_SIZE, measure, sceneAt } from '../tone';

function time() {
  const g: any = (window as any).__game, app = g.app, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  for (let i = 0; i < 12; i++) g.render(1);
  sync();
  const ms: number[] = [];
  for (let i = 0; i < 15; i++) { const t0 = performance.now(); g.render(4); sync(); ms.push((performance.now() - t0) / 4); }
  ms.sort((a, b) => a - b);
  return { ms: Math.round(ms[7] * 100) / 100, draws: app.perf.drawCalls, tris: app.perf.triangles };
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure', 'extra'], known: [...BROWSER_FLAGS, 'shots', 'out', 'pick', 'tunes'] });
  const set = readJson<ShotSet>(a.shots), pick = list(a.pick), out = path.resolve(a.out);
  const shots = set.shots.filter((s) => !pick.length || pick.includes(s.id));
  const rows: any[] = [];
  let bad = 0;
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    const cv = await Canvas.open(h);
    const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
    for (const [k, v] of Object.entries({ track: set.track, autoplay: '1', countdown: '0', karts: '1' })) q.set(k, v);
    const s = await h.open({ query: q });
    const line = await s.eval(() => (window as any).__game.outline(2)[0]);
    const live = await s.eval(() => { const g = (window as any).__game; return (g.app?.session?.track?.def?.env?.timeOfDay ?? g.ctx.env.timeOfDay) as number; });
    let clock = 0;
    for (const c of shots) {
      const common = { time: hourOf(set, c, live), weather: c.weather ?? 'clear', hud: false, warmup: 20 };
      const at = snapToRoute(line, c.near!, c.offset ?? 0);
      clock += c.drive ?? 1;
      const grab = async (id: string, st: any) => {
        const jpg = await s.shot('jpeg', 92);
        const tone = measure(await cv.decode(jpg, { long: TONE_SIZE }));
        if (tone.contrast < 3 && tone.local < 1) { bad++; log(`${id} blank`); return; }
        writeOut(path.join(out, `${id}.jpg`), jpg);
        const people = await s.eval(() => {
          const b = (window as any).__crowds?.sim?.buf; if (!b) return null;
          const o: number[] = [...((window as any).__generated?.people ?? [])];
          for (let i = 0; i < b.count; i++) if (b.fade[i] > 0.3) o.push(b.x[i], b.y[i], b.z[i]);
          return o;
        });
        const crowd = people && st?.camera ? countInFrame(st.camera, 16 / 9, people) : undefined;
        const stats = await s.eval(() => (window as any).__generated?.stats ?? null);
        const perf = a.measure ? await s.eval(time) : undefined;
        rows.push({ id, kind: 'chase', hour: common.time, weather: common.weather, scene: sceneAt(common.time), tone, crowd, stats, perf, camera: st?.camera });
        log(id, JSON.stringify({ tone, crowd, stats, perf }));
      };
      const st = await setupCapture(s, { ...common, at: clock, cam: null, teleport: at.pose });
      await grab(c.id, st);
      if (a.extra) {
        // Look back along the road and across at the crowd, to check the scene from other angles.
        const p = line.center[line.s.findIndex((v: number) => v >= at.s)], q = line.center[line.s.findIndex((v: number) => v >= at.s + 10)];
        const l = Math.hypot(q.x - p.x, q.z - p.z), fx = (q.x - p.x) / l, fz = (q.z - p.z) / l;
        await setupCapture(s, { ...common, at: clock, cam: [p.x, p.y + 2.2, p.z, p.x - fx * 20, p.y + 1.5, p.z - fz * 20], fov: 60 });
        await grab(`${c.id}-back`, null);
        await setupCapture(s, { ...common, at: clock, cam: [p.x + fz * 5, p.y + 1.8, p.z - fx * 5, p.x + fz * 12 + fx * 2, p.y + 1.4, p.z - fx * 12 + fz * 2], fov: 55 });
        await grab(`${c.id}-side`, null);
      }
      if (a.tunes) {
        const tunes = readJson<Record<string, unknown>>(a.tunes);
        for (const [k, v] of Object.entries(tunes)) {
          await s.eval((t) => { const w = window as any; w.__generated.tune(t); for (let i = 0; i < 16; i++) w.__game.render(1); }, v as any);
          await grab(`${c.id}-${k}`, null);
        }
        await s.eval(() => (window as any).__generated.tune({}));
      }
    }
    for (const e of await gameErrors(s)) log('ERR', e.slice(0, 2000));
    await s.close();
    await cv.close();
  });
  writeOut(path.join(out, 'cap.json'), rows);
  // The layout tools/lookdev/preflight.ts reads.
  const main = rows.filter((r) => shots.some((c) => c.id === r.id));
  fs.mkdirSync(path.join(out, 'pre', 'renders'), { recursive: true });
  for (const r of main) fs.copyFileSync(path.join(out, `${r.id}.jpg`), path.join(out, 'pre', 'renders', `${r.id}.jpg`));
  writeOut(path.join(out, 'pre', 'run.json'), { shots: main });
  return bad ? 1 : 0;
}
