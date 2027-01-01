// Captures shared chase views on skyline-glide, switching builds of the rooftop and air-course kit inside one session.
// node tools/eval/lib/node.mjs tools/it-leapc/cap.ts --pick glide-1600,glide-1600@150 --vars 0,open --out DIR [--measure] [--clipAt view --clip 5] [--probe file.js]
import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { gameErrors, recordVideo, setupCapture } from '../eval/capture/record';
import { hourOf, snapToRoute, type HeroShot, type ShotSet } from '../lookdev/lib';

/** Frame cost of each build, interleaved so drift affects them alike. */
function time(vars: string[]) {
  const w: any = window, g = w.__game, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  // `event:one` draws a single triangle per mesh, `event:noshadow` drops cast shadows, `event:cut` keeps only the removals.
  const root = g.scene.getObjectByName('it-leap-c');
  const show = (k: string) => {
    const [v, how] = k.split(':'); w.__leapc.show(v);
    root.visible = how !== 'cut';
    root.traverse((o: any) => {
      if (!o.isMesh) return;
      const u = o.userData; u.cast ??= o.castShadow;
      if (u.was === 3) o.geometry.setDrawRange(0, u.range);
      u.range = o.geometry.drawRange.count;
      o.castShadow = how === 'noshadow' ? false : u.cast;
      o.geometry.setDrawRange(0, how === 'one' ? 3 : u.range); u.was = how === 'one' ? 3 : 0;
      if (how === 'noshade' && o.name.endsWith('shade')) o.visible = false; else if (o.name.endsWith('shade')) o.visible = true;
    });
  };
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const out: Record<string, { ms: number[]; draws: number; tris: number }> = {};
  for (const k of vars) { show(k); g.render(30); sync(); out[k] = { ms: [], draws: g.app.perf.drawCalls, tris: g.app.perf.triangles }; }
  for (let rep = 0; rep < 15; rep++) for (const k of rep % 2 ? [...vars].reverse() : vars) {
    show(k); g.render(3); sync();
    const t0 = performance.now(); g.render(12); sync();
    out[k]!.ms.push(Math.round(((performance.now() - t0) / 12) * 100) / 100);
  }
  return out;
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure', 'plain', 'settle'], known: [...BROWSER_FLAGS, 'pick', 'out', 'vars', 'shots', 'clip', 'clipAt', 'probe', 'cams'] });
  const out = path.resolve(a.out!), vars = list(a.vars ?? '0');
  const set = readJson<ShotSet>(a.shots ?? '/tmp/itkit1/shots.json');
  const by = new Map(set.shots.map((s) => [s.id, s]));
  const shots = list(a.pick).map((id): HeroShot => {
    // `s2400` is a chase view at that route distance, for inspection.
    if (/^s\d+$/.test(id)) return { ...by.get('glide-1600')!, id, offset: 0 };
    const [b, off] = id.split('@'), s = by.get(id) ?? by.get(b!);
    if (!s) throw new Error(`unknown view ${id}`);
    return by.has(id) ? s : { ...s, id, offset: (s.offset ?? 0) + Number(off) };
  });
  const dir = (k: string) => path.join(out, k === '0' ? 'main' : k);
  for (const k of vars) writeOut(path.join(dir(k), 'shots.json'), { ...set, shots });
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
    for (const [k, v] of Object.entries({ track: 'skyline-glide', autoplay: '1', countdown: '0', karts: '1' })) q.set(k, v);
    if (!a.plain) q.set('it.leap-c', 'dev');
    const s = await h.open({ query: q });
    const line = await s.eval(() => (window as any).__game.outline(2)[0]);
    if (a.probe) writeOut(path.join(out, 'probe.json'), await s.eval((src: string) => (0, eval)(src), fs.readFileSync(a.probe, 'utf8')));
    let t = 0;
    const find = (c: HeroShot) => {
      if (!/^s\d+$/.test(c.id)) return snapToRoute(line, c.near!, c.offset ?? 0);
      const want = Number(c.id.slice(1)), L = line as { center: { x: number; y: number; z: number }[]; s: number[] };
      let i = L.s.findIndex((v) => v >= want); if (i < 0 || i >= L.s.length - 1) i = L.s.length - 2;
      const p = L.center[i]!, q = L.center[i + 1]!;
      return { s: L.s[i]!, dist: 0, pose: { x: p.x, y: p.y + 0.3, z: p.z, heading: Math.atan2(p.x - q.x, p.z - q.z) } };
    };
    for (const c of shots) {
      const at = find(c);
      t += c.drive ?? 1.2;
      await setupCapture(s, { teleport: at.pose, at: t, time: hourOf(set, c), weather: c.weather ?? 'clear', hud: false, warmup: 30 });
      const row: any = { id: c.id, s: Math.round(at.s) };
      if (a.settle) await s.eval(() => (window as any).__game.settle());
      for (const k of vars) {
        if (k.includes(':')) continue;
        row[k] = await s.eval((k: string) => { const w = window as any, r = w.__leapc?.show(k); for (let i = 0; i < 12; i++) w.__game.render(1); return r ?? w.__itLeapC ?? 'missing'; }, k);
        writeOut(path.join(dir(k), `${c.id}.jpg`), await s.shot('jpeg', 92));
      }
      if (a.measure) row.cost = await s.eval(time, vars);
      rows.push(row); log(JSON.stringify(row));
    }
    if (a.cams) for (const [id, cam] of Object.entries<number[]>(readJson(a.cams))) {
      await s.eval((c: number[]) => (window as any).__game.setCamera(c, true, 60), cam);
      for (const k of vars) {
        await s.eval((k: string) => { const w = window as any; w.__leapc?.show(k); for (let i = 0; i < 10; i++) w.__game.render(1); }, k);
        writeOut(path.join(out, 'cams', `${id}-${k}.jpg`), await s.shot('jpeg', 88));
      }
    }
    if (a.cams) await s.eval(() => (window as any).__game.clearCamera());
    const clip = shots.find((x) => x.id === a.clipAt);
    if (clip) await s.eval(() => { const w = window as any; w.__leapcTake = w.__game.save(); });
    if (clip) for (const k of vars.filter((v) => !v.includes(':'))) {
      const at = find(clip);
      // Every take replays the same drive from one saved state.
      await s.eval((k: string) => { const w = window as any; w.__game.load(w.__leapcTake); w.__leapc.show(k); }, k);
      await recordVideo(s, { teleport: at.pose, time: hourOf(set, clip), weather: 'clear', hud: false, warmup: 30, out: path.join(out, 'motion', `${k === '0' ? 'main' : k}.mp4`), seconds: num(a.clip, 5), fps: 30, maxMb: 8 });
      log('clip', k, JSON.stringify(await s.eval(() => { const c = (window as any).__game.camera.position; return [c.x, c.y, c.z].map(Math.round); })));
    }
    for (const e of await gameErrors(s)) log('ERR', e.slice(0, 2500));
    await s.close();
  });
  writeOut(path.join(out, 'rows.json'), rows);
  return 0;
}
