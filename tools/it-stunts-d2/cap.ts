// Captures chase views the way tools/lookdev/run.ts does, switching variants inside one session per track.
// node tools/eval/lib/node.mjs tools/it-stunts-d2/cap.ts --pick river-0330@-20,marina:1340 --vars 0,truss --out DIR [--measure] [--clipAt view --clip 5]
// `<track>:<s>` starts the drive at s metres along the route and is named after the nearest shared view.
// `<track>/<branch>:<s>` starts on a shortcut.
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { gameErrors, recordVideo, setupCapture } from '../eval/capture/record';
import { hourOf, snapToRoute, type HeroShot, type ShotSet } from '../lookdev/lib';

/** Frame cost of each variant, interleaved in one call so drift affects them alike. */
function time(vars: string[]) {
  const w: any = window, g = w.__game, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const out: Record<string, { ms: number[]; draws: number; tris: number; programs: number }> = {};
  for (const k of vars) { w.__stuntsD2.show(k); g.render(30); sync(); out[k] = { ms: [], draws: g.app.perf.drawCalls, tris: g.app.perf.triangles, programs: r.info.programs.length }; }
  for (let rep = 0; rep < 14; rep++) for (const k of rep % 2 ? [...vars].reverse() : vars) {
    w.__stuntsD2.show(k); g.render(3); sync();
    const t0 = performance.now(); g.render(12); sync();
    out[k]!.ms.push(Math.round(((performance.now() - t0) / 12) * 100) / 100);
  }
  return out;
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure'], known: [...BROWSER_FLAGS, 'pick', 'out', 'vars', 'shots', 'clip', 'clipAt', 'probe'] });
  const out = path.resolve(a.out!), vars = list(a.vars ?? '0');
  const set = readJson<ShotSet>(a.shots ?? '/tmp/itkit1/shots.json');
  const by = new Map(set.shots.map((s) => [s.id, s]));
  const lap = set.shots.filter((s) => /^(marina|chinatown|supertree|river|glide)-\d+$/.test(s.id));
  const want = list(a.pick).map((id) => {
    const m = /^(\w+)(?:\/(\d+))?:(\d+)$/.exec(id);
    if (m) { const s = lap.find((x) => x.id.startsWith(m[1]! + '-'))!; return { id, s, at: Number(m[3]), br: Number(m[2] ?? 0) }; }
    const [b, off] = id.split('@'), s = by.get(id) ?? by.get(b!);
    if (!s) throw new Error(`unknown view ${id}`);
    return { id, s: by.has(id) ? s : { ...s, id, offset: (s.offset ?? 0) + Number(off) }, at: NaN, br: 0 };
  });
  const dir = (k: string) => path.join(out, k === '0' ? 'main' : k);
  const shots: HeroShot[] = [], rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    for (const track of new Set(want.map((w) => w.s.track ?? set.track))) {
      const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
      for (const [k, v] of Object.entries({ track, autoplay: '1', countdown: '0', karts: '1' })) q.set(k, v);
      if (!q.has('it.stunts-d2')) q.set('it.stunts-d2', 'dev');
      const s = await h.open({ query: q });
      const lines = await s.eval(() => (window as any).__game.outline(2)), line = lines[0];
      const mine = lap.filter((x) => x.track === track).map((x) => ({ x, s: snapToRoute(line, x.near!, x.offset ?? 0).s }));
      let t = 0;
      for (const w of want.filter((x) => (x.s.track ?? set.track) === track)) {
        let c = w.s, on: any = null;
        if (w.br) {
          const L = lines[w.br], i = Math.min(L.s.length - 2, L.s.findIndex((v: number) => v >= L.s[0] + w.at)), p = L.center[i], q = L.center[i + 1];
          const ms = snapToRoute(line, [p.x, p.z], 0).s, n = mine.reduce((a, k) => (Math.abs(k.s - ms) < Math.abs(a.s - ms) ? k : a));
          c = { ...n.x, id: `${n.x.id}@${Math.round(ms - n.s)}` };
          on = { s: ms, pose: { x: p.x, y: p.y + 0.3, z: p.z, heading: Math.atan2(p.x - q.x, p.z - q.z) } };
        } else if (!Number.isNaN(w.at)) {
          const n = mine.reduce((p, k) => (Math.abs(k.s - w.at) < Math.abs(p.s - w.at) ? k : p));
          const off = Math.round(w.at - n.s);
          c = { ...n.x, id: off ? `${n.x.id}@${off}` : n.x.id, offset: (n.x.offset ?? 0) + off };
        }
        shots.push(c);
        const at = on ?? snapToRoute(line, c.near!, c.offset ?? 0);
        t += c.drive ?? 1.2;
        const o = { teleport: at.pose, time: hourOf(set, c), weather: c.weather ?? 'clear', hud: false, warmup: 30 };
        await setupCapture(s, { ...o, at: t });
        const row: any = { id: c.id, s: Math.round(at.s) };
        row.k = await s.eval(() => { const g = (window as any).__game, k = g.app?.session?.sim?.karts?.[0]; return k ? [Math.round(k.s ?? -1), k.mode] : null; });
        if (a.probe) row.probe = await s.eval((src: string) => (0, eval)(src), a.probe);
        for (const k of vars) {
          row[k] = await s.eval((k: string) => { const w = window as any, r = w.__stuntsD2?.show(k); for (let i = 0; i < 10; i++) w.__game.render(1); return r; }, k);
          writeOut(path.join(dir(k), `${c.id}.jpg`), await s.shot('jpeg', 92));
        }
        if (a.measure) row.cost = await s.eval(time, vars);
        rows.push(row); log(JSON.stringify(row));
      }
      const ci = want.findIndex((x) => x.id === a.clipAt);
      const clip = ci >= 0 && (want[ci]!.s.track ?? set.track) === track ? shots[shots.length - want.filter((x) => (x.s.track ?? set.track) === track).length + want.filter((x) => (x.s.track ?? set.track) === track).indexOf(want[ci]!)] : undefined;
      if (clip) await s.eval(() => { const w = window as any; w.__clipSave = w.__game.save(); });
      if (clip) for (const k of vars) {
        const at = snapToRoute(line, clip.near!, clip.offset ?? 0);
        await s.eval(() => { const w = window as any; w.__game.load(w.__clipSave); });
        await recordVideo(s, { teleport: at.pose, time: hourOf(set, clip), weather: 'clear', hud: false, warmup: 30, out: path.join(out, 'motion', `${k === '0' ? 'main' : k}.mp4`), seconds: num(a.clip, 5), fps: 30, maxMb: 8, before: `window.__stuntsD2.show('${k}')` });
        log('clip', k);
      }
      for (const e of await gameErrors(s)) log('ERR', e.slice(0, 2500));
      await s.close();
    }
  });
  for (const k of vars) writeOut(path.join(dir(k), 'shots.json'), { ...set, shots });
  writeOut(path.join(out, 'rows.json'), rows);
  return 0;
}
