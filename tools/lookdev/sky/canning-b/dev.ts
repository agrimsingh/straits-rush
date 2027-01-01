// Persistent capture session for tuning. POST JSON commands to 127.0.0.1:7791.
// node tools/eval/lib/node.mjs tools/lookdev/sky/canning-b/dev.ts --shots /tmp/itkit1/shots.json
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer } from 'vite';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness, type Session } from '../../../eval/lib/browser';
import { ROOT, parseArgs } from '../../../eval/lib/args';
import { captureState, gameErrors, recordVideo, setupCapture } from '../../../eval/capture/record';
import { snapToRoute } from '../../lib';

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS], known: [...BROWSER_FLAGS, 'shots'] });
  const shots: Record<string, any> = Object.fromEntries(JSON.parse(fs.readFileSync(a.shots, 'utf8')).shots.map((s: any) => [s.id, s]));
  const server = await createServer({ root: ROOT, server: { port: 7790, host: '127.0.0.1', hmr: false }, logLevel: 'error' });
  await server.listen();
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), url: 'http://127.0.0.1:7790', unthrottled: true, timeoutMs: 400000 }, async (h) => {
    let s: Session | null = null, track = '', line: any, t = 0, variant = '0', over: any = {};
    const warns: string[] = [];
    const apply = () => s!.eval(([v, o]: any) => {
      const w = window as any; w.__cbOver = o;
      const u = `/src/world/lookdev/sky/canning-b/build.ts?t=${Date.now()}`;
      return w.__canningB.set(v, () => new Function('u', 'return import(u)')(u));
    }, [variant, over]);
    const open = async (tr: string) => {
      if (s && tr === track) return;
      await s?.close();
      const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0', ...(variant === 'main' ? {} : { 'sky.canning-b': '0' }) }));
      for (const [k, v] of Object.entries({ track: tr, autoplay: '1', countdown: '0', karts: '1' })) q.set(k, v);
      s = await h.open({ query: q }); track = tr; t = 0;
      s.page.on('console', (m) => { const x = m.text(); if (/canning|\[cb\]|Shader Error/.test(x)) warns.push(x.slice(0, 3000)); });
      line = await s.eval(() => (window as any).__game.outline(2)[0]);
      if (variant !== '0' && variant !== 'main') await apply();
    };
    const view = (id: string) => { const [b, o] = id.split('@'); const c = shots[b]; if (!c) throw new Error(`unknown ${id}`); return { c, off: Number(o ?? 0) }; };
    const handle = async (c: any): Promise<any> => {
      if (c.cmd === 'set') { variant = c.v; over = c.over ?? {}; warns.length = 0; return s ? apply() : 'later'; }
      if (c.cmd === 'open') { await open(c.track); return track; }
      if (c.cmd === 'eval') return s!.eval((js: string) => new Function(`return (async()=>{${js}})()`)(), c.js);
      if (c.cmd === 'shoot') {
        fs.mkdirSync(c.out, { recursive: true });
        const res: any[] = [];
        for (const id of c.views as string[]) {
          const { c: v, off } = view(id); await open(v.track);
          t += 1;
          await setupCapture(s!, { cam: null, teleport: snapToRoute(line, v.near, off).pose, at: t, time: c.time ?? v.time, weather: 'clear', hud: false, warmup: c.warmup ?? 20 });
          // The chase camera drifts between runs, so later captures reuse the first pose recorded for a view.
          const pin = c.pins && path.join(c.pins, `${id}.json`);
          if (pin) {
            if (!fs.existsSync(pin)) { const k = (await captureState(s!)).camera; fs.mkdirSync(c.pins, { recursive: true }); fs.writeFileSync(pin, JSON.stringify({ cam: k.pos, dir: k.dir, fov: k.fov })); }
            const k = JSON.parse(fs.readFileSync(pin, 'utf8'));
            await setupCapture(s!, { cam: { pos: k.cam, target: k.cam.map((x: number, i: number) => x + k.dir[i] * 50), fov: k.fov }, at: t, time: c.time ?? v.time, weather: 'clear', hud: false, warmup: 10 });
          }
          fs.writeFileSync(path.join(c.out, `${id}.jpg`), await s!.shot('jpeg', 92));
          const st = await captureState(s!);
          const row = { id, cam: st.camera.pos, dir: st.camera.dir, fov: st.camera.fov, draws: st.perf.drawCalls, tris: st.perf.triangles };
          fs.writeFileSync(path.join(c.out, `${id}.json`), JSON.stringify(row));
          res.push(row);
        }
        return res;
      }
      if (c.cmd === 'cam') {
        fs.mkdirSync(path.dirname(c.out), { recursive: true });
        await setupCapture(s!, { cam: { pos: c.pos, target: c.target, fov: c.fov ?? 45 }, at: t, time: c.time ?? 10, weather: 'clear', hud: false, warmup: 15, focusCamera: true });
        fs.writeFileSync(c.out, await s!.shot('jpeg', 92)); return c.out;
      }
      if (c.cmd === 'clip') {
        const { c: v, off } = view(c.view); await open(v.track);
        t += 1;
        await setupCapture(s!, { cam: null, teleport: snapToRoute(line, v.near, off).pose, at: t, time: c.time ?? v.time, weather: 'clear', hud: false, warmup: 20 });
        const r = await recordVideo(s!, { out: c.out, seconds: c.seconds ?? 5, fps: 30, time: c.time ?? v.time, weather: 'clear', hud: false, crf: 26, maxMb: 2.8 } as any);
        t = (await captureState(s!)).time + 1;
        return r;
      }
      throw new Error('unknown cmd');
    };
    await new Promise<void>((done) => {
      let chain: Promise<unknown> = Promise.resolve();
      const srv = http.createServer((req, res) => {
        let body = ''; req.on('data', (d) => (body += d));
        req.on('end', () => {
          chain = chain.then(async () => {
            let out: any;
            try {
              const c = JSON.parse(body);
              if (c.cmd === 'quit') { res.end('{}'); srv.close(); done(); return; }
              out = { ok: await handle(c) };
            } catch (e) { out = { err: String((e as Error).stack ?? e) }; }
            out.errors = s ? (await gameErrors(s).catch(() => [])).slice(-5).map((e) => e.slice(0, 2000)) : [];
            out.warns = warns.slice(-5);
            res.end(JSON.stringify(out));
          });
        });
      });
      srv.listen(7791, '127.0.0.1', () => console.log('READY'));
    });
  });
  await server.close();
  return 0;
}
