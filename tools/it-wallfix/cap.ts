// Captures shared chase views the way tools/lookdev/run.ts does, switching wall ride variants inside one session per track.
// node tools/eval/lib/node.mjs tools/it-wallfix/cap.ts --pick chinatown-1900,chinatown-1900@20 --vars 0,hoard,earlier --out DIR [--measure] [--clipAt view --clip 4] [--side view=metres,...] [--aim view=s,...] [--bare view] [--flag it.robinson-hoarding]
// --bare also saves that view with the stunt objects hidden, to show what they cover.
// --side moves the kart sideways (+left) and drives it straight on; --aim points it at the route centre that many metres on.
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
  const show = (k: string) => { w.__stunts.show(k); };
  for (const k of vars) { show(k); g.render(30); sync(); out[k] = { ms: [], draws: g.app.perf.drawCalls, tris: g.app.perf.triangles }; }
  for (let rep = 0; rep < 14; rep++) for (const k of rep % 2 ? [...vars].reverse() : vars) {
    show(k); g.render(3); sync();
    const t0 = performance.now(); g.render(12); sync();
    out[k]!.ms.push(Math.round(((performance.now() - t0) / 12) * 100) / 100);
  }

  return out;
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure'], known: [...BROWSER_FLAGS, 'pick', 'out', 'vars', 'shots', 'clip', 'clipAt', 'side', 'aim', 'bare', 'flag'] });
  const out = path.resolve(a.out!), vars = list(a.vars ?? '0');
  const set = readJson<ShotSet>(a.shots ?? '/tmp/itkit1/shots.json');
  const by = new Map(set.shots.map((s) => [s.id, s]));
  const shot = (id: string): HeroShot => {
    const [b, off] = id.split('@'), s = by.get(id) ?? by.get(b!);
    if (!s) throw new Error(`unknown view ${id}`);
    return by.has(id) ? s : { ...s, id, offset: (s.offset ?? 0) + Number(off) };
  };
  const shots = list(a.pick).map(shot), clip = a.clipAt ? shot(a.clipAt) : undefined;
  const table = (v?: string) => new Map(list(v ?? '').filter(Boolean).map((e) => { const [k, n] = e.split('='); return [k!, Number(n)] as const; }));
  const sides = table(a.side), aims = table(a.aim);
  const dir = (k: string) => path.join(out, k === '0' ? 'main' : k);
  for (const k of vars) writeOut(path.join(dir(k), 'shots.json'), { ...set, shots });
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    for (const track of new Set(shots.map((s) => s.track ?? set.track))) {
      const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
      for (const [k, v] of Object.entries({ track, autoplay: '1', countdown: '0', karts: '1', [a.flag ?? 'it.wallfix']: 'dev' })) q.set(k, v);
      const s = await h.open({ query: q });
      const line = await s.eval(() => (window as any).__game.outline(2)[0]);
      let t = 0;
      for (const c of shots.filter((x) => (x.track ?? set.track) === track)) {
        const at = snapToRoute(line, c.near!, c.offset ?? 0);
        if (sides.has(c.id) || aims.has(c.id)) at.pose = await s.eval(([s0, lat, aim]: number[]) => {
          const tr = (window as any).__game.app.session.track, m = tr.sampleAt(s0), p = tr.pointAt(s0, Math.max(2 - m.halfWidth, Math.min(m.halfWidth - 2, lat!)));
          const q = aim ? tr.pointAt(s0! + aim, 0) : tr.pointAt(s0! + 20, lat);
          return { x: p.x, y: p.y + 0.3, z: p.z, heading: q ? Math.atan2(p.x - q.x, p.z - q.z) : m.heading };
        }, [at.s, sides.get(c.id) ?? 0, aims.get(c.id) ?? 0]);
        t += c.drive ?? 1.2;
        const o = { teleport: at.pose, time: hourOf(set, c), weather: c.weather ?? 'clear', hud: false, warmup: 30 };
        await s.eval((on: boolean) => (window as any).__game.setInput(on ? { throttle: 1 } : null), sides.has(c.id));
        await setupCapture(s, { ...o, at: t });
        const kart = await s.eval((s0: number) => { const r = (window as any).__game.ctx.race, m = r.track.project(r.sim.karts[r.focus ?? 0].pos, s0); return [Math.round(m.s), Math.round(m.lateral * 10) / 10]; }, at.s);
        const row: any = { id: c.id, s: Math.round(at.s), kart };
        for (const k of vars) {
          row[k] = await s.eval((k: string) => { const w = window as any, r = w.__stunts?.show(k); for (let i = 0; i < 10; i++) w.__game.render(1); return r; }, k);
          writeOut(path.join(dir(k), `${c.id}.jpg`), await s.shot('jpeg', 92));
        }
        if (a.bare === c.id) {
          await s.eval(() => { const w = window as any, o = w.__game.ctx.scene.getObjectByName('trackside-stunts'); o.layers.disableAll(); o.traverse((m: any) => m.layers.disableAll()); for (let i = 0; i < 10; i++) w.__game.render(1); });
          writeOut(path.join(out, 'bare', `${c.id}.jpg`), await s.shot('jpeg', 92));
          await s.eval(() => { (window as any).__game.ctx.scene.getObjectByName('trackside-stunts').traverse((m: any) => m.layers.set(0)); });
        }
        if (a.measure) row.cost = await s.eval(time, vars);
        rows.push(row); log(JSON.stringify(row));
      }
      for (const e of await gameErrors(s)) log('ERR', e.slice(0, 2500));
      await s.close();
      // Each clip gets a fresh session so every variant drives the same line.
      if (clip && (clip.track ?? set.track) === track) for (const k of vars) {
        const at = snapToRoute(line, clip.near!, clip.offset ?? 0), c = await h.open({ query: q });
        await recordVideo(c, { teleport: at.pose, time: hourOf(set, clip), weather: 'clear', hud: false, warmup: 30, out: path.join(out, 'motion', `${k === '0' ? 'main' : k}.mp4`), seconds: num(a.clip, 4), fps: 30, maxMb: 8, before: `window.__stunts.show('${k}')` });
        log('clip', k);
        for (const e of await gameErrors(c)) log('ERR', e.slice(0, 2500));
        await c.close();
      }
    }
  });
  writeOut(path.join(out, 'rows.json'), rows);
  return 0;
}
