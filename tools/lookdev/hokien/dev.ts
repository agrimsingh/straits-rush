// node tools/eval/lib/node.mjs tools/lookdev/hokien/dev.ts --shots FILE --out DIR [--pick a,b] [--measure]
// Captures chase shots like run.ts, logs the hokien system's stats and optionally times frames.
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../../eval/lib/browser';
import { list, log, parseArgs, readJson, writeOut } from '../../eval/lib/args';
import { gameErrors, setupCapture } from '../../eval/capture/record';
import { Canvas } from '../../eval/match/canvas';
import { hourOf, snapToRoute, type ShotSet } from '../lib';
import { TONE_SIZE, measure } from '../tone';

function time() {
  const g: any = (window as any).__game, app = g.app, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  for (let i = 0; i < 20; i++) g.render(1);
  sync();
  const ms: number[] = [];
  for (let i = 0; i < 9; i++) { const t0 = performance.now(); g.render(6); sync(); ms.push((performance.now() - t0) / 6); }
  ms.sort((a, b) => a - b);
  const out: Record<string, number> = { ms: Math.round(ms[4] * 100) / 100, draws: app.perf.drawCalls, tris: app.perf.triangles };
  // Gross cost of the stretch's own meshes, toggled within the session to cancel drift.
  const root = g.ctx.scene.getObjectByName('lookdev-stretch-hokien');
  if (root) {
    const diff: number[] = [], kids = [...root.children], set = (on: boolean) => { root.children = on ? kids : []; }, run = (on: boolean) => { set(on); g.render(1); sync(); const t0 = performance.now(); g.render(5); sync(); return (performance.now() - t0) / 5; };
    for (let i = 0; i < 9; i++) { const a = run(i % 2 === 0), b = run(i % 2 !== 0); diff.push(i % 2 === 0 ? a - b : b - a); }
    set(true); diff.sort((a, b) => a - b); out.own = Math.round(diff[4] * 100) / 100;
  }
  return out;
}

/** People inside the view, within 100 m of the camera. */
function fans() {
  const w = window as any, cam = w.__game.ctx.camera, c = w.__crowds?.service ?? w.__game.ctx.services.get('crowds');
  if (!c) return null;
  const v = cam.position.clone(); let seen = 0, near = 0;
  for (const { pos } of c.near(v.x, v.y, v.z, 100, 5000)) {
    v.set(pos.x, pos.y + 1, pos.z).project(cam);
    if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1) { seen++; if (Math.hypot(pos.x - cam.position.x, pos.z - cam.position.z) < 50) near++; }
  }
  return { seen, near, ...c.stats() };
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure'], known: [...BROWSER_FLAGS, 'shots', 'out', 'pick'] });
  const set = readJson<ShotSet>(a.shots), pick = list(a.pick), out = path.resolve(a.out);
  const shots = set.shots.filter((s) => s.kind === 'chase' && (!pick.length || pick.includes(s.id)));
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    const cv = await Canvas.open(h);
    for (const track of new Set(shots.map((s) => s.track ?? set.track))) {
      const q = new URLSearchParams(queryFromArgs(a, { quality: 'ultra', hud: '0' }));
      for (const [k, v] of Object.entries({ track, autoplay: '1', countdown: '0', karts: '1' })) q.set(k, v);
      const s = await h.open({ query: q });
      const line = await s.eval(() => (window as any).__game.outline(2)[0]);
      let t = 0;
      for (const c of shots.filter((q) => (q.track ?? set.track) === track)) {
        t += c.drive ?? 1.2;
        await setupCapture(s, { teleport: snapToRoute(line, c.near!, c.offset ?? 0).pose, at: t, time: hourOf(set, c), weather: c.weather, hud: false, warmup: 20 });
        const jpg = await s.shot('jpeg', 90);
        writeOut(path.join(out, `${c.id}.jpg`), jpg);
        const tone = measure(await cv.decode(jpg, { long: TONE_SIZE }));
        const stats = await s.eval(() => (window as any).__hokien ?? null);
        const crowd = await s.eval(fans);
        const perf = a.measure ? await s.eval(time) : undefined;
        rows.push({ id: c.id, tone, stats, crowd, perf });
        log(c.id, JSON.stringify({ tone, stats, crowd, perf }));
      }
      log('samplers', await s.eval(() => {
        const g: any = (window as any).__game, gl = g.renderer.getContext(), out: Record<string, number> = {};
        for (const p of g.renderer.info.programs) {
          let n = 0;
          for (let i = 0; i < gl.getProgramParameter(p.program, gl.ACTIVE_UNIFORMS); i++) { const u = gl.getActiveUniform(p.program, i); if ([0x8b5e, 0x8b60, 0x8b62, 0x8dc1, 0x8dc5].includes(u.type)) n += u.size; }
          if (n > 14) out[p.name] = n;
        }
        return JSON.stringify(out);
      }));
      for (const e of await gameErrors(s)) log('ERR', e.slice(0, 600));
      await s.close();
    }
    await cv.close();
  });
  writeOut(path.join(out, 'dev.json'), rows);
  return 0;
}
