// Measures the cheaper drawing of table groups and saves each view drawn as before (main) and with the savings (lean).
//   node tools/eval/lib/node.mjs tools/characters/it/dinegroup2/drive.ts --out DIR --pick a,b [--rounds 12] [--url URL] [--time 18.5]
// Without --out it keeps one game page open:
//   node tools/eval/lib/node.mjs tools/characters/it/dinegroup2/drive.ts [port] [url]
// POST JSON to http://127.0.0.1:<port>/: { view: id } stages a view of dinegroup/shots.json, { js } evaluates, { shot: path } saves a frame.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { launch, type Session } from '../../../eval/lib/browser';
import { setupCapture } from '../../../eval/capture/record';

interface View { id: string; time: number; eye: number[]; at: number[]; fov?: number; place?: string; wait?: number; s?: number }

export default async function run(argv: string[]) {
  const opt = (k: string) => { const i = argv.indexOf('--' + k); return i < 0 ? undefined : argv[i + 1]; };
  const out = opt('out'), port = Number(argv[0] ?? 5298);
  const file = JSON.parse(fs.readFileSync('tools/characters/it/dinegroup/shots.json', 'utf8'));
  const views: View[] = Array.isArray(file) ? file : file.shots;
  const h = await launch({ width: 1280, height: 720, unthrottled: true, timeoutMs: 400000, url: out ? opt('url') : argv[1] });
  let s: Session | null = null, where: string | null = null, t = 0;
  const variants = {};
  async function open(v0: View, extra = '') {
    const place = v0.place ?? '';
    const q = new URLSearchParams({ quality: 'medium', hud: '0', time: String(v0.time), weather: 'clear', seed: '11', ...(place ? { mode: 'freeroam', walk: place, bob: '0' } : { mode: 'spectate' }) });
    for (const [k, v] of new URLSearchParams(extra)) q.set(k, v);
    const s = await h.open({ query: q, init: `window.__warn=[];const w0=console.warn;console.warn=(...a)=>{window.__warn.push(a.map(String).join(' ').slice(0,300));w0(...a)};` });
      await setupCapture(s, { ...(v0.eye ? { cam: [...v0.eye, ...v0.at] } : {}), time: v0.time, weather: 'clear', hud: false, warmup: 5 });
      await s.eval(async (v) => {
        const w = window as any, g = w.__game;
        await g.settle();
        for (let i = 0; i < 400 && !(w.__dinefit && w.__dinegroup); i++) { await new Promise((r) => setTimeout(r, 100)); if (i % 10 === 9) g.step(1 / 30); }
        const P = w.__dinefit, G = w.__dinegroup, C = w.__characters;
        if (!P || !G) throw new Error('diners missing ' + JSON.stringify([w.__crowds?.stats?.() ?? null, w.__warn]));
        await G.ready; await C?.ready;
        if (w.__pedfit) for (let i = 0; i < 100 && w.__pedfit.active !== false && !w.__pedfit.stats().proven; i++) { g.render(1); await new Promise((r) => setTimeout(r, 50)); }
        else for (let i = 0; i < 30 && !w.__pedfit && g.ctx.env.night < 0.45; i++) await new Promise((r) => setTimeout(r, 100));
        for (const [n, o] of Object.entries(v)) G.tunes[n] = { ...(G.tunes[n] ?? G.tunes.a), ...(o as object) };
        w.__side = async (name: string, n = 12) => {
          const H = w.__crowds.host;
          G.set(name === 'main' ? null : name);
          // Lets the diners' budget settle afresh for this side.
          P.set({});
          if (n > 4) {
            for (let i = 0; i < 4; i++) { if (C) C.snap = true; H.draw(H.frame.time, 0); if (C) C.snap = false; g.render(1); await C?.idle?.(); }
            try { g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
          }
          H.draw(H.frame.time, 0);
          g.render(n);
          const st = H.renderer.stats();
          return { ...(name === 'main' ? {} : G.info), peds: w.__pedfit?.active ? w.__pedfit.stats().figures : w.__nightwalk?.stats().visible ?? 0, fit: P.stats().figures, lods: P.stats().perLod, dishes: P.stats().dishes, allTris: st.triangles, allDraws: st.draws, warn: w.__warn.filter((x: string) => /dine/.test(x)) };
        };
      }, variants);
    where = place; t = 0;
    return s;
  }
  async function handle(c: any): Promise<any> {
    if (c.view) {
      const v: View = typeof c.view === 'string' ? views.find((x) => x.id === c.view)! : c.view;
      const place = v.place ?? '', track = undefined;
      if (!s || where !== place || c.fresh) { await s?.close(); s = null; s = await open(v, c.query); }
      const S = s;
      const stage = async (v: View, cam: number[]) => {
        await setupCapture(S, { cam, fov: v.fov ?? 55, at: t, time: v.time, weather: 'clear', hud: false, warmup: 30, ...(track ? { teleport: v.s ?? 0, focusCamera: true } : {}) });
        await S.eval(async ([inside, wait]) => {
          const w = window as any, g = w.__game;
          await g.settle();
          if (!inside) w.__crowds.rewarm();
          else for (let i = 0; i < 100 && w.__crowds.sim.buf.count < 100; i++) { await new Promise((r) => setTimeout(r, 200)); g.step(1 / 30); await g.settle(); }
          // The pedestrians gather the same way for every side.
          w.__dinegroup.set(null); w.__pedfit?.reset?.();
          // Night visitors load only once the camera is near them after dark.
          if (!inside && g.ctx.env.night > 0.6) for (let i = 0; i < 60 && !w.__nightwalk; i++) { g.step(1 / 30); await new Promise((r) => setTimeout(r, 100)); }
          for (let i = 0; i < 20 + wait * 30; i++) g.step(1 / 30);
          await g.settle();
        }, [!!place, v.wait ?? 0] as [boolean, number]);
      };
        const cam = [...v.eye, ...v.at];
        if (place) await s.eval(async ([place, c]) => {
          const sv = (window as any).__game.ctx.services, ex = sv.get('explore');
          ex?.debug?.hints?.(false);
          await sv.get('interiors')?.preload?.(place);
          const dx = c[3]! - c[0]!, dz = c[5]! - c[2]!, l = Math.hypot(dx, dz) || 1;
          await ex?.walk?.({ pos: { x: c[0]! - (dx / l) * 0.6, y: c[1]! - 1.6, z: c[2]! - (dz / l) * 0.6 }, heading: Math.atan2(-dx, -dz) }, { fade: false });
        }, [place, cam] as [string, number[]]);
        t += 2;
        await stage(v, cam);
      return v.id;
    }
    if (!s) throw new Error('no page');
    if (c.js) return s.page.evaluate(`(async () => { ${c.js} })()`);
    if (c.shot) {
      fs.mkdirSync(path.dirname(c.shot), { recursive: true });
      fs.writeFileSync(c.shot, await s.shot(/\.png$/.test(c.shot) ? 'png' : 'jpeg', 92));
      return c.shot;
    }
    if (c.quit) { setTimeout(() => process.exit(0), 50); return 1; }
    throw new Error('unknown command');
  }
  if (out) {
    const bench = fs.readFileSync('tools/characters/it/dinegroup2/bench.js', 'utf8'), rows: Record<string, unknown> = {}, rounds = Number(opt('rounds') ?? 12);
    try {
      for (const id of (opt('pick') ?? 'dine-maxwell').split(',')) {
        const v = views.find((x) => x.id === id)!;
        await handle({ view: opt('time') ? { ...v, time: Number(opt('time')) } : v });
        await handle({ js: `await ${bench.slice(bench.indexOf('(async')).trim().replace(/;$/, '')};` });
        if (rounds > 0) { rows[id] = await handle({ js: `return await __bench(${rounds});` }); console.log(id, JSON.stringify(rows[id])); }
        else await handle({ js: `await __side('a');` });
        for (const [side, on] of [['main', false], ['lean', true]] as const) {
          await handle({ js: `__flip(${on}); const g = __game; g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); g.render(12);` });
          await handle({ shot: path.join(out, side, `${id}.jpg`) });
        }
        fs.writeFileSync(path.join(out, 'bench.json'), JSON.stringify(rows, null, 1));
      }
    } finally { await h.close(); }
    return;
  }
  http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => (b += d));
    req.on('end', async () => {
      try { res.end(JSON.stringify((await handle(JSON.parse(b))) ?? null)); }
      catch (e) { res.statusCode = 500; res.end(String((e as Error).stack ?? e)); }
    });
  }).listen(port, '127.0.0.1', () => console.log('ready', port));
  await new Promise(() => {});
}
