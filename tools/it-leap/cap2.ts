// Chase views at chosen distances on any route or branch, switching variants inside one session.
// node tools/eval/lib/node.mjs tools/it-leap/cap2.ts --pick marina-1540,marina-1560d25,skyway-0080 --vars 0,rig --out DIR [--measure] [--clipAt view --clip 5]
// `dNN` after the distance drives NN tenths of a second before the shot.
import fs from 'node:fs';
import path from 'node:path';
import { trackOf, type Track } from '../../src/sim/track';
import marina from '../../src/tracks/marina-night/track';
import supertree from '../../src/tracks/supertree-loop/track';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { gameErrors, recordVideo, setupCapture } from '../eval/capture/record';

const ROUTES: Record<string, { track: string; def: unknown; path: string | null; time: number }> = {
  marina: { track: 'marina-night', def: marina, path: null, time: 20 },
  supertree: { track: 'supertree-loop', def: supertree, path: null, time: 19.6 },
  skyway: { track: 'supertree-loop', def: supertree, path: 'skyway', time: 19.6 },
};

function view(id: string) {
  const m = /^([a-z]+)-(\d+)(?:d(\d+))?$/.exec(id);
  const r = m && ROUTES[m[1]!];
  if (!m || !r) throw new Error(`unknown view ${id}`);
  const t = trackOf(r.def as any) as Track;
  const pi = r.path ? t.data.paths.findIndex((p) => p.id === r.path) : 0;
  const s = Number(m[2]), p = t.poseAt(pi, s, 0);
  return { id, ...r, s, drive: m[3] ? Number(m[3]) / 10 : 1, pose: { x: p.x, y: p.y + 0.3, z: p.z, heading: p.heading } };
}

function time(vars: string[]) {
  const w: any = window, g = w.__game, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const out: Record<string, { ms: number[]; draws: number; tris: number; median?: number }> = {};
  for (const k of vars) { w.__itLeap2.show(k); g.render(30); sync(); out[k] = { ms: [], draws: g.app.perf.drawCalls, tris: g.app.perf.triangles }; }
  for (let rep = 0; rep < 12; rep++) for (const k of rep % 2 ? [...vars].reverse() : vars) {
    w.__itLeap2.show(k); g.render(3); sync();
    const t0 = performance.now(); g.render(10); sync();
    out[k]!.ms.push(Math.round(((performance.now() - t0) / 10) * 100) / 100);
  }
  for (const k of vars) out[k]!.median = [...out[k]!.ms].sort((a, b) => a - b)[6];
  return out;
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure', 'stock'], known: [...BROWSER_FLAGS, 'pick', 'out', 'vars', 'clip', 'clipAt', 'probe', 'cams', 'settle'] });
  const out = path.resolve(a.out!), vars = list(a.vars ?? '0');
  const shots = list(a.pick).map(view), clips = a.clipAt ? list(a.clipAt).map(view) : [];
  const dir = (k: string) => path.join(out, k === '0' ? 'main' : k);
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    log('gpu', h.renderer);
    const rows: any[] = [];
    for (const track of [...new Set([...shots, ...clips].map((c) => c.track))]) {
      const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
      for (const [k, v] of Object.entries({ track, autoplay: '1', countdown: '0', karts: '1' })) q.set(k, v);
      if (!a.stock) q.set('it.leap2', 'dev');
      const s = await h.open({ query: q });
      let t = 0;
      for (const c of shots.filter((c) => c.track === track)) {
        t += c.drive;
        await s.eval((k: string) => (window as any).__itLeap2?.show?.(k), vars[0]);
        const st = await setupCapture(s, { teleport: c.pose, time: c.time, weather: 'clear', hud: false, warmup: 30, at: t });
        const row: any = { id: c.id, s: c.s, cam: st.camera.pos.map(Math.round), perf: { d: st.perf.drawCalls, t: st.perf.triangles } };
        for (const k of vars) {
          row[k] = await s.eval(async ([k, n]: [string, number]) => {
            const w = window as any, r = w.__itLeap2?.show?.(k);
            if (n) { w.__game.step(n); await w.__game.settle(); }
            for (let i = 0; i < 10; i++) w.__game.render(1);
            return r;
          }, [k, num(a.settle, 0)] as [string, number]);
          writeOut(path.join(dir(k), `${c.id}.jpg`), await s.shot('jpeg', 92));
        }
        if (a.measure) row.cost = await s.eval(time, vars);
        rows.push(row); log(JSON.stringify(row));
      }
      if (a.probe) writeOut(path.join(out, `probe-${track}.json`), await s.eval((src: string) => (0, eval)(src), fs.readFileSync(a.probe, 'utf8')));
      if (a.cams) for (const [id, cam] of Object.entries<number[]>(readJson(a.cams))) {
        if (ROUTES[id.split('_')[0]!]?.track !== track) continue;
        await s.eval((c: number[]) => (window as any).__game.setCamera(c, true, 60), cam);
        for (const k of vars) {
          await s.eval((k: string) => { const w = window as any; w.__itLeap2?.show?.(k); for (let i = 0; i < 10; i++) w.__game.render(1); }, k);
          writeOut(path.join(out, 'cams', `${id}-${k}.jpg`), await s.shot('jpeg', 88));
        }
      }
      if (a.cams) await s.eval(() => (window as any).__game.clearCamera());
      const mine = clips.filter((c) => c.track === track);
      if (mine.length) await s.eval(() => { const w = window as any; w.__clipSave = w.__game.save(); });
      for (const c of mine) for (const k of vars) {
        await s.eval((k: string) => { const w = window as any; w.__game.load(w.__clipSave); w.__itLeap2?.show?.(k); }, k);
        await recordVideo(s, { teleport: c.pose, time: c.time, weather: 'clear', hud: false, warmup: 30, out: path.join(out, 'clips', `${c.id}-${k === '0' ? 'main' : k}.mp4`), seconds: num(a.clip, 5), fps: 30, maxMb: 6 });
        log('clip', c.id, k);
      }
      for (const e of await gameErrors(s)) log('ERR', e.slice(0, 2500));
      await s.close();
      writeOut(path.join(out, 'rows.json'), rows);
    }
  });
  return 0;
}
