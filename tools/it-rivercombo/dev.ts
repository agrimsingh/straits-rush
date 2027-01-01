// Keeps one capture session open for tuning. POST JSON {pick, vars, out, reload, cams, eval, measure} to :7788.
import http from 'node:http';
import { createServer } from 'vite';
import path from 'node:path';
import { withHarness } from '../eval/lib/browser';
import { readJson, writeOut } from '../eval/lib/args';
import { gameErrors, recordVideo, setupCapture } from '../eval/capture/record';
import { hourOf, snapToRoute, type HeroShot, type ShotSet } from '../lookdev/lib';

function time(vars: string[]) {
  const w: any = window, g = w.__game, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const out: Record<string, { ms: number[]; draws: number; tris: number }> = {};
  for (const k of vars) { w.__riverbankB.show(k); g.render(30); sync(); out[k] = { ms: [], draws: g.app.perf.drawCalls, tris: g.app.perf.triangles }; }
  for (let rep = 0; rep < 12; rep++) for (const k of rep % 2 ? [...vars].reverse() : vars) {
    w.__riverbankB.show(k); g.render(3); sync();
    const t0 = performance.now(); g.render(12); sync();
    out[k]!.ms.push(Math.round(((performance.now() - t0) / 12) * 100) / 100);
  }
  return Object.fromEntries(Object.entries(out).map(([k, o]) => { const m = o.ms.sort((a, b) => a - b); return [k, { ms: m[m.length >> 1], draws: o.draws, tris: o.tris }]; }));
}

export default async function run(argv: string[]) {
  const set = readJson<ShotSet>('/tmp/itkit1/shots.json'), by = new Map(set.shots.map((s) => [s.id, s]));
  const shot = (id: string): HeroShot => { const [b, off] = id.split('@'), s = by.get(id) ?? by.get(b!)!; return by.has(id) ? s : { ...s, id, offset: (s.offset ?? 0) + Number(off) }; };
  const vite = await createServer({ server: { hmr: false, watch: null, port: 7789, host: '127.0.0.1' }, logLevel: 'error' });
  await vite.listen();
  await withHarness({ url: 'http://127.0.0.1:7789', width: 1280, height: 720, unthrottled: true, timeoutMs: 300000 }, async (h) => {
    const q = new URLSearchParams({ quality: 'medium', hud: '0', track: 'river-run', autoplay: '1', countdown: '0', karts: '1', 'it.rivercombo': 'dev', ...Object.fromEntries(new URLSearchParams(argv[0] ?? '')) });
    const s = await h.open({ query: q });
    const line = await s.eval(() => (window as any).__game.outline(2)[0]);
    let t = 0;
    const handle = async (o: any) => {
      const res: any[] = [];
      if (o.reload) {
        const now = Date.now();
        for (const m of vite.moduleGraph.idToModuleMap.values()) if (m.file?.includes('/it/riverbank-b/')) vite.moduleGraph.invalidateModule(m, new Set(), now, true);
        await s.eval(async (u: string) => { await (window as any).__riverbankBReload(u); }, `/src/world/trackside/it/riverbank-b/build.ts?t=${now}`);
      }
      if (o.eval) res.push(await s.eval((c: string) => (0, eval)(c), o.eval as string));
      const shots = (o.pick ? String(o.pick).split(',') : []).map(shot), vars: string[] = (o.vars ?? 'combo').split(',');
      for (const k of vars) if (o.out) writeOut(path.join(o.out, k === '0' ? 'main' : k, 'shots.json'), { ...set, shots });
      const all = [...shots.map((c) => ({ id: c.id, c, cam: null as any })), ...(o.cams ?? []).map((c: any) => ({ id: c.id, c: shot(c.from ?? 'river-1100'), cam: c }))];
      for (const { id, c, cam } of all) {
        const at = snapToRoute(line, c.near!, c.offset ?? 0);
        t += c.drive ?? 1.2;
        const row: any = { id };
        for (const [i, k] of vars.entries()) {
          const before = `window.__rivercombo?.show('${k}')`;
          await setupCapture(s, i ? { at: t, warmup: 20, before } : { teleport: at.pose, time: cam?.time ?? hourOf(set, c), weather: c.weather ?? 'clear', hud: false, warmup: 30, at: t, before, ...(cam ? { cam: { pos: cam.pos, target: cam.at, fov: cam.fov ?? 50 }, focusCamera: true } : { cam: null }) });
          row[k] = await s.eval((k: string) => (window as any).__rivercombo?.show(k) ?? 'none', k);
          if (o.out) writeOut(path.join(o.out, k === '0' ? 'main' : k, `${id}.jpg`), await s.shot('jpeg', 92));
        }
        if (o.measure) row.cost = await s.eval(time, String(o.measure).split(','));
        res.push(row);
      }
      if (o.clip) for (const k of vars) {
        const c = shot(o.clip), at = snapToRoute(line, c.near!, c.offset ?? 0);
        await recordVideo(s, { teleport: at.pose, cam: null, time: hourOf(set, c), weather: 'clear', hud: false, warmup: 30, out: path.join(o.out, 'motion', `${k === '0' ? 'main' : k}.mp4`), seconds: o.secs ?? 5, fps: 30, maxMb: 8, before: `window.__riverbankB.show('${k}')` });
        res.push('clip ' + k);
      }
      for (const e of await gameErrors(s)) res.push('ERR ' + e.slice(0, 3000));
      s.errors.length = 0;
      return res;
    };
    let chain: Promise<unknown> = Promise.resolve();
    await new Promise<void>((done) => {
      http.createServer((req, rsp) => {
        let body = ''; req.on('data', (d) => (body += d));
        req.on('end', () => { chain = chain.then(async () => {
          try { const o = JSON.parse(body || '{}'); if (o.quit) { rsp.end('bye'); done(); return; } rsp.end(JSON.stringify(await handle(o), null, 0).replace(/\},\{"id"/g, '},\n{"id"') + '\n'); }
          catch (e) { rsp.end('FAIL ' + String((e as Error).stack ?? e) + '\n'); }
        }); });
      }).listen(7788, '127.0.0.1', () => console.log('READY'));
    });
    await s.close();
  });
  await vite.close();
  return 0;
}
