// Captures several coat variants on one staged chase frame, staged as tools/lookdev/run.ts does.
//   node tools/eval/lib/node.mjs tools/vehicles/coat/swap.ts --url URL --shots sets.json --pick a,b --variants 0,a,b --out DIR [--tune tune.json] [--zoom 3]
// Writes DIR/<variant>/<view>.jpg. With --zoom also DIR/zoom-<variant>/<view>.jpg.
import fs from 'node:fs';
import path from 'node:path';
import { captureStill } from '../../eval/capture/record';
import { list, parseArgs, readJson } from '../../eval/lib/args';
import { withHarness } from '../../eval/lib/browser';
import { snapToRoute } from '../../lookdev/lib';

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { known: ['url', 'shots', 'set', 'pick', 'variants', 'out', 'tune', 'zoom', 'quality', 'warmup', 'hold'] });
  const all = readJson<any>(a.shots);
  const shots: any[] = Array.isArray(all) ? all : all[a.set ?? 'creatures'];
  const only = list(a.pick), variants = list(a.variants ?? '0,a');
  const tune: Record<string, { v: string; u?: object }> = a.tune ? readJson(a.tune) : {};
  const sel = only.length ? shots.filter((s) => only.includes(s.id)) : shots.slice(0, 4);
  const warm = Number(a.warmup ?? 30);
  let failed = 0;
  await withHarness({ url: a.url, width: 1280, height: 720, timeoutMs: 240000 }, async (h) => {
    for (const c of sel) {
      const names: string[] = [...(c.variants ?? variants), ...Object.keys(tune)];
      for (let attempt = 0; attempt < 2; attempt++) {
        let s;
        try {
          const q = new URLSearchParams({ quality: a.quality ?? 'medium', hud: '0' });
          for (const [k, v] of new URLSearchParams(c.query)) q.set(k, v);
          q.set('coat', tune[names[0]]?.v ?? names[0]); q.set('coatswap', '1');
          q.set('track', c.track); q.set('autoplay', '1'); q.set('countdown', '0'); q.set('karts', '1');
          s = await h.open({ query: q });
          const line = await s.eval(() => (window as any).__game.outline(2)[0]);
          const at = c.drive ?? 1.2;
          const first = await captureStill(s, { teleport: snapToRoute(line, c.near, c.offset ?? 0).pose, at, time: c.time, weather: c.weather ?? 'clear', hud: false, warmup: warm, harness: h });
          const put = (d: string, b: Buffer) => { fs.mkdirSync(path.join(a.out, d), { recursive: true }); fs.writeFileSync(path.join(a.out, d, `${c.id}.jpg`), b); };
          const cam = (first.meta as any).camera;
          for (const n of names) {
            const t = tune[n] ?? { v: n };
            const js = `window.__coat(${JSON.stringify(t.v)}, ${JSON.stringify(t.u ?? null)})`;
            const st = await captureStill(s, { at, before: js, warmup: warm, harness: h });
            put(n, st.data);
            if (st.errors.length) console.log(c.id, n, st.errors.join(' | ').slice(0, 800));
            if (a.zoom && cam) {
              const z = await captureStill(s, { at, cam: cam.pos ? { pos: cam.pos, target: cam.target } : cam, fov: (cam.fov ?? 60) / Number(a.zoom), warmup: 10, harness: h } as any);
              put(`zoom-${n}`, z.data);
              await captureStill(s, { at, cam: null, warmup: 2 } as any);
            }
          }
          console.log(c.id, 'done', a.zoom ? JSON.stringify(cam) : '');
          // --hold FILE: keep the frame staged and render each request written to FILE.
          while (a.hold) {
            await new Promise((r) => setTimeout(r, 300));
            if (!fs.existsSync(a.hold)) continue;
            const req = readJson<any>(a.hold); fs.rmSync(a.hold);
            if (req.next) break;
            for (const [n, t] of Object.entries<any>(req)) {
              const st = await captureStill(s, { at, before: `window.__coat(${JSON.stringify(t.v)}, ${JSON.stringify(t.u ?? null)}, true)`, warmup: 12, harness: h });
              put(n, st.data);
            }
            fs.writeFileSync(a.hold + '.ok', '1');
          }
          await s.close();
          break;
        } catch (e) {
          console.error(c.id, String(e).slice(0, 800));
          await s?.close().catch(() => {});
          if (attempt) failed++;
        }
      }
    }
  });
  return failed ? 1 : 0;
}
