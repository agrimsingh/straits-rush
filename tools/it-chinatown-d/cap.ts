// Captures shared chase views on chinatown-sprint, switching variants of the Smith Street market inside one session.
// node tools/eval/lib/node.mjs tools/it-chinatown-d/cap.ts --pick chinatown-0740,chinatown-0740@40 --vars 0,bazaar --out DIR [--measure] [--clipAt view --clip 5] [--probe FILE]
import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { captureState, gameErrors, recordVideo, setupCapture } from '../eval/capture/record';
import { hourOf, snapToRoute, type HeroShot, type ShotSet } from '../lookdev/lib';

/** Frame cost of each variant, interleaved in one call so drift affects them alike. Frame counts stay even, since some passes run every other frame. */
function time(vars: string[]) {
  const w: any = window, g = w.__game, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const out: Record<string, { ms: number[]; draws: number; tris: number; median: number }> = {};
  // Replacing the crowd on every switch would swamp the reading.
  w.__itChinaD.hold = true;
  for (const k of vars) {
    w.__itChinaD.show(k); g.render(30);
    let draws = 0, tris = 0;
    for (let i = 0; i < 8; i++) { g.render(1); draws += g.app.perf.drawCalls / 8; tris += g.app.perf.triangles / 8; }
    sync(); out[k] = { ms: [], draws: Math.round(draws), tris: Math.round(tris), median: 0 };
  }
  for (let rep = 0; rep < 20; rep++) for (const k of rep % 2 ? [...vars].reverse() : vars) {
    w.__itChinaD.show(k); g.render(4); sync();
    const t0 = performance.now(); g.render(8); sync();
    out[k]!.ms.push(Math.round(((performance.now() - t0) / 8) * 100) / 100);
  }
  w.__itChinaD.hold = false;
  for (const k of vars) { const m = [...out[k]!.ms].sort((a, b) => a - b); out[k]!.median = (m[9]! + m[10]!) / 2; }
  return out;
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure', 'plain'], known: [...BROWSER_FLAGS, 'pick', 'out', 'vars', 'shots', 'clip', 'clipAt', 'probe', 'tune'] });
  const out = path.resolve(a.out!), vars = list(a.vars ?? '0');
  const set = readJson<ShotSet>(a.shots ?? '/tmp/itkit1/shots.json');
  const by = new Map(set.shots.map((s) => [s.id, s]));
  const shots = list(a.pick).map((id): HeroShot => {
    const [b, off] = id.split('@'), s = by.get(id) ?? by.get(b!);
    if (!s) throw new Error(`unknown view ${id}`);
    return by.has(id) ? s : { ...s, id, offset: (s.offset ?? 0) + Number(off) };
  });
  const dir = (k: string) => path.join(out, k === '0' ? 'main' : k);
  for (const k of vars) writeOut(path.join(dir(k), 'shots.json'), { ...set, shots });
  const probe = a.probe ? fs.readFileSync(a.probe, 'utf8') : '';
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    log(String(h.renderer));
    const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
    for (const [k, v] of Object.entries({ track: 'chinatown-sprint', autoplay: '1', countdown: '0', karts: '1' })) q.set(k, v);
    if (!a.plain) q.set('it.chinatown-d', 'dev');
    const s = await h.open({ query: q });
    const line = await s.eval(() => (window as any).__game.outline(2)[0]);
    log(JSON.stringify(await s.eval(() => (window as any).__itChinaD?.stats ?? null)));
    if (a.tune) await s.eval((t: string) => { (0, eval)(t); }, a.tune);
    let t = 0;
    for (const c of shots) {
      const at = snapToRoute(line, c.near!, c.offset ?? 0);
      t += c.drive ?? 1.2;
      await setupCapture(s, { teleport: at.pose, time: hourOf(set, c), weather: c.weather ?? 'clear', hud: false, warmup: 30, at: t });
      const row: any = { id: c.id, s: Math.round(at.s) };
      for (const k of vars) {
        row[k] = await s.eval((k: string) => { const w = window as any, r = w.__itChinaD?.show?.(k); for (let i = 0; i < 12; i++) w.__game.render(1); const p = w.__game.app.perf; return { r, draws: p.drawCalls, tris: p.triangles, programs: w.__game.renderer.info.programs.length }; }, k);
        writeOut(path.join(dir(k), `${c.id}.jpg`), await s.shot('jpeg', 92));
      }
      if (probe) writeOut(path.join(out, `${c.id}.probe.json`), await s.eval((p: string) => (0, eval)(p), probe));
      if (a.measure) row.cost = await s.eval(time, vars);
      row.env = (await captureState(s)).env;
      rows.push(row); log(JSON.stringify(row));
    }
    const clip = shots.find((x) => x.id === a.clipAt);
    if (clip) for (const k of vars) {
      const at = snapToRoute(line, clip.near!, clip.offset ?? 0);
      await recordVideo(s, { teleport: at.pose, time: hourOf(set, clip), weather: 'clear', hud: false, warmup: 30, out: path.join(out, 'motion', `${k === '0' ? 'main' : k}.mp4`), seconds: num(a.clip, 5), fps: 30, maxMb: 8, before: `window.__itChinaD.show('${k}')` });
      log('clip', k);
    }
    for (const e of await gameErrors(s)) log('ERR', e.slice(0, 2500));
    await s.close();
  });
  writeOut(path.join(out, 'rows.json'), rows);
  return 0;
}
