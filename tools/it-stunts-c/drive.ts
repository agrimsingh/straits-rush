// Frame cost of the stunt set pieces while driving, with live-play render behaviour.
// node tools/eval/lib/node.mjs tools/it-stunts-c/drive.ts [--track skyline-glide] [--from 3240,3420] [--vars 0,stands] [--secs 6] [--out FILE]
// `stands:nocrowd` hides the spectators.
import { withHarness } from '../eval/lib/browser';
import { list, log, num, parseArgs, writeOut } from '../eval/lib/args';

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { known: ['track', 'from', 'vars', 'secs', 'out', 'query', 'reps'] });
  const from = list(a.from ?? '3240,3420').map(Number), vars = list(a.vars ?? '0,stands'), secs = num(a.secs, 6), reps = num(a.reps, 2);
  const rows: any[] = [];
  await withHarness({ width: 1280, height: 720, unthrottled: true }, async (h) => {
    const q = new URLSearchParams(a.query ?? '');
    for (const [k, v] of Object.entries({ track: a.track ?? 'skyline-glide', autoplay: '1', countdown: '0', karts: '1', quality: 'medium', hud: '0', 'it.stunts-c': 'dev', weather: 'clear' })) if (!q.has(k)) q.set(k, v);
    const s = await h.open({ query: q, manual: false });
    await s.eval(() => { (window as any).__game.app.held = true; });
    for (const s0 of from) for (let rep = -1; rep < reps; rep++) for (const v of rep < 0 ? vars.slice(-1) : rep % 2 ? [...vars].reverse() : vars) {
      const r = await s.eval(async ({ s0, v, secs }) => {
        const w = window as any, g = w.__game, app = g.app, R = g.renderer, gl = R.getContext(), px = new Uint8Array(4);
        const sync = () => { R.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
        const [b, opt] = v.split(':'); w.__stuntsC?.show(b); if (opt === 'nocrowd') w.__stuntsC?.crowd(false);
        await g.teleport({ s: s0 }); app.held = true;
        for (let i = 0; i < 40; i++) app.stepFrame(1 / 60, true);
        await g.settle(3000); app.held = true;
        sync();
        const ms: number[] = []; let draws = 0, tris = 0;
        const n = Math.round((secs * 60) / 8);
        for (let i = 0; i < n; i++) {
          const t0 = performance.now();
          for (let k = 0; k < 8; k++) app.stepFrame(1 / 60, true);
          sync(); ms.push((performance.now() - t0) / 8);
          draws += app.perf.drawCalls; tris += app.perf.triangles;
          if (i % 8 === 7) await new Promise((r) => setTimeout(r, 0));
        }
        const set = new Set(), f = R.renderBufferDirect;
        R.renderBufferDirect = function (...x: any[]) { f.apply(R, x); const p = R.properties.get(x[3]).currentProgram; if (p) set.add(p.id); };
        for (let k = 0; k < 8; k++) app.stepFrame(1 / 60, true);
        R.renderBufferDirect = f;
        const o = [...ms].sort((x, y) => x - y), r2 = (x: number) => Math.round(x * 100) / 100;
        const seg = [0, 1, 2].map((i) => r2(ms.slice(Math.floor((i * n) / 3), Math.floor(((i + 1) * n) / 3)).reduce((x, y) => x + y, 0) / (n / 3)));
        return { mean: r2(ms.reduce((x, y) => x + y, 0) / n), p50: r2(o[n >> 1]), p95: r2(o[Math.floor(n * 0.95)]), seg, draws: Math.round(draws / n), ktris: Math.round(tris / n / 1000), progs: set.size, crowd: g.ctx.services.get('crowds')?.stats?.()?.visible };
      }, { s0, v, secs });
      if (rep >= 0) { rows.push({ s0, v, ...r }); log(s0, v, JSON.stringify(r)); }
    }
    await s.close();
  });
  if (a.out) writeOut(a.out, rows);
  return 0;
}
