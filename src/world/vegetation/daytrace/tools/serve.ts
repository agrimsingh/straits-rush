// Keeps one game session open for tuning. POST JSON to http://127.0.0.1:5299:
//   { out, shots: [{ id, near, offset?, cam?, fov? }], variants: { name: 'off' | 'look' | { ...look } } }
//   { reload: 'query' } | { eval: 'js expression' } | { quit: true }
//   { save: DIR, eval: 'js returning { name: base64 }' } writes each entry to DIR/name.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { BROWSER_BOOLS, browserOptsFromArgs, queryFromArgs, withHarness, type Session } from '../../../../../tools/eval/lib/browser';
import { parseArgs } from '../../../../../tools/eval/lib/args';
import { captureStill, gameErrors } from '../../../../../tools/eval/capture/record';
import { snapToRoute } from '../../../../../tools/lookdev/lib';

export default async function (argv: string[]) {
  const a = parseArgs(argv, { bools: BROWSER_BOOLS });
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    let s: Session | null = null, line: any, t = 0;
    const open = async (extra = '') => {
      await s?.close();
      const q = queryFromArgs(a, { quality: 'medium', hud: '0', track: 'skyline-glide', autoplay: '1', countdown: '0', karts: '1', vegdebug: '1' });
      for (const [k, v] of new URLSearchParams(extra)) q.set(k, v);
      s = await h.open({ query: q });
      line = await s.eval(() => (window as any).__game.outline(2)[0]);
      t = 0;
    };
    await open();
    let quit!: () => void;
    const done = new Promise<void>((r) => (quit = r));
    const handle = async (j: any) => {
      if (j.quit) { setTimeout(quit, 50); return 'bye'; }
      if (j.reload !== undefined) { await open(j.reload); return { errors: await gameErrors(s!) }; }
      if (j.save) {
        const r = await s!.eval(new Function(`return (${j.eval})`) as any) as Record<string, string>;
        fs.mkdirSync(j.save, { recursive: true });
        for (const [k, v] of Object.entries(r)) fs.writeFileSync(path.join(j.save, k), Buffer.from(v, 'base64'));
        return Object.keys(r);
      }
      if (j.eval) return s!.eval(new Function(`return (${j.eval})`) as any);
      const res: any[] = [];
      for (const c of j.shots) {
        t += 1;
        const at = snapToRoute(line, c.near, c.offset ?? 0);
        await captureStill(s!, { teleport: at.pose, at: t, time: 16.25, weather: 'clear', hud: false, warmup: j.warmup ?? 20, cam: c.cam ?? null, fov: c.fov });
        for (const [name, v] of Object.entries<any>(j.variants ?? { on: 'base' })) {
          await s!.eval((v: any) => {
            const w = window as any, n = w.__daytrace;
            if (n) {
              n.setActive(v !== 'off');
              if (v !== 'off') { n.tune(typeof v === 'string' ? v : v.look ?? 'base'); if (typeof v === 'object') n.tune(v); }
            }
          }, v);
          const file = path.join(j.out, name, `${c.id}.jpg`);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          const still = await captureStill(s!, { at: t, warmup: j.again ?? 12, out: file, before: '0' });
          const info = await s!.eval(() => { const w = window as any; return { mine: w.__daytrace?.stats() ?? null, veg: w.__veg?.stats().triangles, vegDraws: w.__veg?.stats().drawCalls }; });
          res.push({ id: c.id, name, s: Math.round(at.s), ...info, perf: still.meta.perf, errors: still.errors.slice(0, 3) });
        }
      }
      return res;
    };
    let chain: Promise<unknown> = Promise.resolve();
    const srv = http.createServer((req, rsp) => {
      let body = '';
      req.on('data', (d) => (body += d));
      req.on('end', () => {
        chain = chain.then(() => handle(JSON.parse(body))).then((r) => rsp.end(JSON.stringify(r ?? null)), (e) => { rsp.statusCode = 500; rsp.end(String(e?.stack ?? e)); });
      });
    });
    srv.listen(5299, '127.0.0.1');
    console.error('ready', JSON.stringify(await gameErrors(s!)));
    await done;
    srv.close();
  });
}
