// Chase captures like tools/lookdev/run.ts, with `side` (metres left of the route) to put the kart in shade.
// node tools/eval/lib/node.mjs tools/lookdev/trials/canopy/shoot.ts --shots F --out DIR [--clip 6] [--query sunmask=0]
import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../../../eval/lib/browser';
import { parseArgs } from '../../../eval/lib/args';
import { captureState, captureStill, gameErrors, recordVideo, setupCapture } from '../../../eval/capture/record';
import { snapToRoute } from '../../lib';

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS], known: [...BROWSER_FLAGS, 'shots', 'out', 'clip', 'before'] });
  const set = JSON.parse(fs.readFileSync(a.shots, 'utf8'));
  fs.mkdirSync(a.out, { recursive: true });
  await withHarness(browserOptsFromArgs(a, '1280x720'), async (h) => {
    const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
    for (const [k, v] of Object.entries({ track: set.track, autoplay: '1', countdown: '0', karts: '1' })) q.set(k, v);
    const s = await h.open({ query: q });
    const line = await s.eval(() => (window as any).__game.outline(2)[0]);
    const pose = (c: any) => {
      const p = snapToRoute(line, c.near, c.offset ?? 0).pose, d = c.side ?? 0;
      return { ...p, x: p.x - Math.cos(p.heading) * d, z: p.z + Math.sin(p.heading) * d };
    };
    const before = a.before ? `(()=>{${a.before}})()` : undefined;
    let t = 0;
    for (const c of set.shots) {
      t += c.drive ?? 1;
      const st = await captureStill(s, { teleport: pose(c), at: t, time: c.time, weather: 'clear', hud: false, warmup: 20, before, out: path.join(a.out, `${c.id}.jpg`) } as any);
      const k = (await captureState(s)).race?.kart;
      console.log(c.id, JSON.stringify((st as any).meta?.camera?.pos), k ? `kart s ${k.s.toFixed(1)} l ${k.lateral.toFixed(1)}` : '', 'mask', await s.eval(() => !!(window as any).__canopy?.live()));
    }
    if (a.clip && set.clip) {
      await setupCapture(s, { teleport: pose(set.clip), at: t + 1, time: 10, weather: 'clear', hud: false, warmup: 20, before } as any);
      // Keep the staggered cascade refresh of live play.
      const step = "(()=>{window.__game.ctx.services.get('render').pipeline.systems.find(s=>s.name==='sun').shadow.fullRefresh=false;})()";
      console.log(JSON.stringify(await recordVideo(s, { out: path.join(a.out, 'clip.mp4'), seconds: Number(a.clip), fps: 30, time: 10, weather: 'clear', hud: false, step, crf: 21, maxMb: 15 } as any)));
    }
    for (const e of await gameErrors(s)) console.log('ERR', e.slice(0, 600));
    await s.close();
  });
  return 0;
}
