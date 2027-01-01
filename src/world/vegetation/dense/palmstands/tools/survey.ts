// Survey the site beside marina-night's event plaza for layout.py: the route and the roads of Bayfront Link.
// EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs src/world/vegetation/dense/palmstands/tools/survey.ts out/site.json
import fs from 'node:fs';
import path from 'node:path';
import { withHarness } from '../../../../../../tools/eval/lib/browser';

export default async function (argv: string[]) {
  const out = argv[0] ?? 'out/site.json';
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await withHarness({ width: 640, height: 360, unthrottled: true, timeoutMs: 400000 }, async (h) => {
    const query = new URLSearchParams({ quality: 'medium', hud: '0', track: 'marina-night', autoplay: '1', countdown: '0', karts: '1', palmstands: '0' });
    const s = await h.open({ query });
    const site = await s.eval(async () => {
      const ctx = (window as any).__game.ctx;
      const { trackOf } = await (0, eval)(`import('/src/sim/track/index.ts')`);
      const t = trackOf(ctx.race.track), r2 = (v: number) => +v.toFixed(2);
      const route: number[][] = [];
      for (let d = 1800; d < 2800; d += 2) { const q = t.sampleAt(0, d), f = t.frameAt(0, d); route.push([d, r2(q.pos.x), r2(q.pos.y), r2(q.pos.z), r2(f.L), r2(f.R)]); }
      const edges = ctx.world.services.get('roads').edgesNamed('Bayfront Link').map((e: any) => ({ id: e.id, pts: Array.from(e.pts) }));
      return { route, edges };
    }, undefined, 200000);
    fs.writeFileSync(out, JSON.stringify(site));
    console.log(`wrote ${out}`);
    await s.close();
  });
}
