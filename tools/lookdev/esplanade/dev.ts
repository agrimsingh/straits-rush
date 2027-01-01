// node tools/eval/lib/node.mjs tools/lookdev/esplanade/dev.ts --shots FILE --out DIR [--pick a,b] [--measure] [--census]
// Captures chase and fixed views in one race session, logs the stretch's stats and optionally times frames or counts spectators.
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
  for (let i = 0; i < 11; i++) { const t0 = performance.now(); g.render(6); sync(); ms.push((performance.now() - t0) / 6); }
  ms.sort((a, b) => a - b);
  return { ms: Math.round(ms[5] * 100) / 100, draws: app.perf.drawCalls, tris: app.perf.triangles };
}

/** Spectators the kit and the crowds service hold along the stretch. */
function census(line: { center: { x: number; y: number; z: number }[]; s: number[] }) {
  const ctx: any = (window as any).__game.ctx, ts = ctx.services.get('trackside'), crowds = ctx.services.get('crowds');
  const kit = (ts?.spectators ?? []).filter((a: any) => a.s1 > 480 && a.s0 < 780)
    .map((a: any) => ({ id: a.id, kind: a.kind, s0: Math.round(a.s0), s1: Math.round(a.s1), count: a.rows.reduce((n: number, r: any) => n + r.count, 0) }));
  const seen = new Map<string, string>();
  line.center.forEach((c, i) => {
    if (line.s[i] < 480 || line.s[i] > 780 || i % 8) return;
    for (const q of crowds?.near?.(c.x, c.y, c.z, 24, 400) ?? []) seen.set(`${q.pos.x.toFixed(2)},${q.pos.z.toFixed(2)}`, String(q.group ?? 'ambient'));
  });
  const groups: Record<string, number> = {};
  for (const g of seen.values()) groups[g] = (groups[g] ?? 0) + 1;
  return { kit, kitTotal: kit.reduce((n: number, a: any) => n + a.count, 0), groups, stats: crowds?.stats?.() };
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure', 'census'], known: [...BROWSER_FLAGS, 'shots', 'out', 'pick'] });
  const set = readJson<ShotSet>(a.shots), pick = list(a.pick), out = path.resolve(a.out);
  const shots = set.shots.filter((s) => !pick.length || pick.includes(s.id));
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    const cv = await Canvas.open(h);
    const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
    for (const [k, v] of Object.entries({ track: set.track, autoplay: '1', countdown: '0', karts: '1' })) q.set(k, v);
    const s = await h.open({ query: q });
    const line = await s.eval(() => (window as any).__game.outline(2)[0]);
    let t = 0;
    for (const c of shots) {
      t += c.drive ?? 1;
      const common = { at: t, time: hourOf(set, c, 20), weather: c.weather, hud: false, warmup: 20 };
      if (c.kind === 'chase') await setupCapture(s, { ...common, cam: null, teleport: snapToRoute(line, c.near!, c.offset ?? 0).pose });
      else await setupCapture(s, { ...common, cam: [...c.eye!, ...c.at!], fov: (2 * Math.atan(Math.tan(((c.hfov ?? 80) * Math.PI) / 360) * 9 / 16) * 180) / Math.PI });
      const jpg = await s.shot('jpeg', 90);
      writeOut(path.join(out, `${c.id}.jpg`), jpg);
      const tone = measure(await cv.decode(jpg, { long: TONE_SIZE }));
      const stats = await s.eval(() => (window as any).__esplanade ?? null);
      const perf = a.measure ? await s.eval(time) : undefined;
      rows.push({ id: c.id, tone, stats, perf });
      log(c.id, JSON.stringify({ c: tone.contrast, stats, perf }));
    }
    if (a.census) { const c = await s.eval(census, line); writeOut(path.join(out, 'census.json'), c); log('census', JSON.stringify(c)); }
    for (const e of await gameErrors(s)) log('ERR', e.slice(0, 1500));
    await s.close();
    await cv.close();
  });
  writeOut(path.join(out, 'dev.json'), rows);
  return 0;
}
