// Keeps one game session open for quick iteration.
// node tools/eval/lib/node.mjs tools/vegetation-fit/live.ts '<query>' [port]
// POST JSON: { open }, { setup }, { eval: 'js' }, { save }, { video }, { errors: 1 }
import http from 'node:http';
import { withHarness, type Session } from '../eval/lib/browser';
import { gameErrors, recordVideo, setupCapture } from '../eval/capture/record';

export default async function (argv: string[]) {
  const base = 'quality=medium&hud=0&vegdebug=1&weather=clear&';
  await withHarness({ width: 1280, height: 720, unthrottled: true, timeoutMs: 600000 }, async (h) => {
    let s: Session = await h.open({ query: base + (argv[0] ?? '') });
    const run = async (c: any) => {
      const out: any = {};
      if (c.open !== undefined) { await s.close(); s = await h.open({ query: base + c.open }); }
      if (c.setup) out.state = await setupCapture(s, { at: 1, hud: false, warmup: 16, ...c.setup });
      if (c.eval) out.value = await s.page.evaluate(`(async () => { ${c.eval} })()`);
      if (c.save) out.file = await s.save(c.save, 92);
      if (c.video) out.video = await recordVideo(s, { hud: false, ...c.video });
      if (c.errors) out.errors = await gameErrors(s);
      return out;
    };
    await new Promise<void>((done) => {
      const srv = http.createServer((q, r) => {
        let b = ''; q.on('data', (d) => (b += d));
        q.on('end', async () => {
          try { const c = JSON.parse(b || '{}'); if (c.quit) { r.end('{}'); srv.close(); done(); return; } r.end(JSON.stringify(await run(c))); }
          catch (e) { r.end(JSON.stringify({ error: String((e as Error).stack ?? e) })); }
        });
      });
      srv.listen(+(argv[1] ?? 7788), '127.0.0.1', () => console.log('READY'));
    });
  });
}
