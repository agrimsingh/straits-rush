// Captures shared chase views the way tools/lookdev/run.ts does, switching riverbank variants inside one session.
// node tools/eval/lib/node.mjs tools/it-riverbank/cap.ts --pick river-1100,river-1550@-120 --vars 0,fitted,landings --out DIR [--measure] [--clipAt view --clip 4]
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { gameErrors, recordVideo, setupCapture } from '../eval/capture/record';
import { hourOf, snapToRoute, type HeroShot, type ShotSet } from '../lookdev/lib';

/** Frame cost of each variant, interleaved in one call so drift affects them alike. */
function time(vars: string[]) {
  const w: any = window, g = w.__game, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const out: Record<string, { ms: number[]; draws: number; tris: number }> = {};
  for (const k of vars) { w.__riverbank.show(k); g.render(40); sync(); out[k] = { ms: [], draws: g.app.perf.drawCalls, tris: g.app.perf.triangles, progs: r.info.programs.length } as any; }
  // Switching rebuilds the crowds, so each variant settles first and is then timed in several runs.
  for (let rep = 0; rep < 6; rep++) for (const k of rep % 2 ? [...vars].reverse() : vars) {
    w.__riverbank.show(k); g.render(45); sync();
    for (let j = 0; j < 3; j++) {
      const t0 = performance.now(); g.render(12); sync();
      out[k]!.ms.push(Math.round(((performance.now() - t0) / 12) * 100) / 100);
    }
  }
  return out;
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure', 'clipOnly', 'crowd'], known: [...BROWSER_FLAGS, 'pick', 'out', 'vars', 'shots', 'clip', 'clipAt', 'cams', 'taken', 'kit', 'measureAt'] });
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
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    for (const track of new Set(shots.map((s) => s.track ?? set.track))) {
      const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
      for (const [k, v] of Object.entries({ track, autoplay: '1', countdown: '0', karts: '1', 'it.riverbank': '1' })) q.set(k, v);
      const s = await h.open({ query: q });
      const line = await s.eval(() => (window as any).__game.outline(2)[0]);
      let t = 0;
      if (a.kit) writeOut(a.kit, await s.eval(() => { const w = window as any, k = w.__game.ctx.services.get('trackside'); return { fix: w.__riverfix, stats: k?.stats, fp: (k?.footprints ?? []).filter((f: any) => f.x < -100 && f.z < -250), spec: k?.spectators }; }));
      if (a.taken) writeOut(a.taken, await s.eval(() => {
        const w = window as any, m = w.__game.ctx.scene.getObjectByName('it-stunts-c-body'), cells = new Set<string>();
        const a = m?.geometry.attributes.position;
        if (a) for (let i = 0; i < a.count; i++) cells.add(`${Math.round(a.getX(i))},${Math.round(a.getZ(i))}`);
        return { info: w.__stuntsC, cells: [...cells] };
      }));
      for (const c of a.clipOnly ? [] : shots.filter((x) => (x.track ?? set.track) === track)) {
        const at = snapToRoute(line, c.near!, c.offset ?? 0);
        t += c.drive ?? 1.2;
        const o = { teleport: at.pose, time: hourOf(set, c), weather: c.weather ?? 'clear', hud: false, warmup: 30 };
        const row: any = { id: c.id, s: Math.round(at.s) };
        for (const [i, k] of vars.entries()) {
          const before = `window.__riverbank?.show?.('${k}')`;
          await setupCapture(s, i ? { at: t, warmup: 30, before } : { ...o, at: t, before });
          row[k] = await s.eval(() => { const w = window as any; return w.__riverbank?.stats ?? w.__riverbank; });
          writeOut(path.join(dir(k), `${c.id}.jpg`), await s.shot('jpeg', 92));
          if (a.crowd) writeOut(path.join(out, 'crowd', `${c.id}-${k}.json`), await s.eval(() => { const g = (window as any).__game, c = g.ctx.services.get('crowds'), p = g.ctx.camera.position; return { stats: c.stats?.(), cam: [p.x, p.y, p.z], near: (c.near?.(p.x, 4, p.z, 250, 2000) ?? []).map((q: any) => [q.pos.x, q.pos.y, q.pos.z, q.group, q.pose]) }; }));
        }
        if (a.measure || list(a.measureAt).includes(c.id)) row.cost = await s.eval(time, vars);
        rows.push(row); log(JSON.stringify(row));
      }
      if (a.cams) for (const [name, c] of Object.entries(readJson<Record<string, number[]>>(a.cams))) {
        await s.eval(async (c) => { const g = (window as any).__game; await g.setCamera(c.slice(0, 6), true, c[6] ?? 60); g.render(5); }, c);
        for (const k of vars) {
          await s.eval((k: string) => { const w = window as any; w.__riverbank?.show(k); for (let i = 0; i < 6; i++) w.__game.render(1); }, k);
          writeOut(path.join(out, 'cams', `${name}-${k}.jpg`), await s.shot('jpeg', 88));
        }
      }
      if (a.cams) await s.eval(() => (window as any).__game.clearCamera());
      const clip = shots.find((x) => x.id === a.clipAt && (x.track ?? set.track) === track);
      for (const e of await gameErrors(s)) log('ERR', e.slice(0, 2500));
      await s.close();
      // Each clip gets a fresh session, so every build drives the same line.
      if (clip) for (const k of vars) {
        const at = snapToRoute(line, clip.near!, clip.offset ?? 0);
        const c = await h.open({ query: q });
        await recordVideo(c, { teleport: at.pose, time: hourOf(set, clip), weather: 'clear', hud: false, warmup: 30, out: path.join(out, 'motion', `${k === '0' ? 'main' : k}.mp4`), seconds: num(a.clip, 4), fps: 30, maxMb: 8, before: `window.__riverbank.show('${k}')` });
        log('clip', k);
        await c.close();
      }
    }
  });
  writeOut(path.join(out, 'rows.json'), rows);
  return 0;
}
