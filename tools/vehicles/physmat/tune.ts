// Renders several looks of the physical kart shading on the same frame of each view.
//   EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs tools/vehicles/physmat/tune.ts <vite> <views.json> <out> [looks=a,b,c] [ids]
// Each look lands in <out>/<look>/<view>.jpg. A JSON file of { name: { uRlA: [...] } } may replace the list.
import fs from 'node:fs';
import path from 'node:path';
import { withHarness } from '../../eval/lib/browser';
import { captureStill, gameErrors } from '../../eval/capture/record';
import { snapToRoute } from '../../lookdev/lib';

type Looks = Record<string, Record<string, number[]> | string>;

export default async function ([url, file, out, which = 'a,b,c', ids]: string[]) {
  const all = JSON.parse(fs.readFileSync(file, 'utf8'));
  const shots = ((all.shots ?? all.karts) as any[]).filter((s, i) => (ids ? ids.split(',').includes(s.id) : i < 4));
  const looks: Looks = which.endsWith('.json') ? JSON.parse(fs.readFileSync(which, 'utf8')) : Object.fromEntries(which.split(',').map((k) => [k, k]));
  for (const k in looks) { fs.mkdirSync(path.join(out, k), { recursive: true }); fs.writeFileSync(path.join(out, k, 'shots.json'), JSON.stringify({ shots })); }
  await withHarness({ url, width: 1280, height: 720, unthrottled: true }, async (h: any) => {
    for (const c of shots) {
      const s = await h.open({ query: `quality=medium&hud=0&track=${c.track}&autoplay=1&countdown=0&karts=1&${c.query}` });
      const line = await s.eval(() => (window as any).__game.outline(2)[0]);
      const still = await captureStill(s, { teleport: snapToRoute(line, c.near, 0).pose, at: c.drive, time: c.time, weather: 'clear', hud: false, warmup: 30 });
      for (const [name, v] of Object.entries(looks)) {
        if (v === 'plain') { fs.writeFileSync(path.join(out, name, `${c.id}.jpg`), still.data); continue; }
        await s.eval((v: Record<string, number[]> | string) => {
          const w = window as any, { tune, looks } = w.__physmat;
          const set = typeof v === 'string' ? looks[v] : { ...looks.a, ...v };
          for (const k in tune) tune[k].value.fromArray(set[k]);
          w.__game.ctx.scene.traverse((o: any) => { if (o.material) o.material.uniformsNeedUpdate = true; });
          w.__game.render(4);
        }, v);
        await s.save(path.join(out, name, `${c.id}.jpg`), 92);
      }
      console.log(c.id, (await gameErrors(s)).slice(0, 3).join(' ').slice(0, 2000));
      await s.close();
    }
  });
}
