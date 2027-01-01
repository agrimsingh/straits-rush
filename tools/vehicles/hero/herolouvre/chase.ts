// In-game chase views of Louvre, staged exactly as tools/lookdev/run.ts stages them.
//   EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs tools/vehicles/hero/herolouvre/chase.ts --url http://127.0.0.1:5173 --quality ultra --out out/lv/new- [--pick id,id]
// Writes <out>chase-<id>-<quality>.jpg. One browser per track, and the GPU is drained as it works.
import fs from 'node:fs';
import path from 'node:path';
import { captureStill } from '../../../eval/capture/record';
import { ROOT, list, parseArgs, readJson } from '../../../eval/lib/args';
import { withHarness } from '../../../eval/lib/browser';
import { hourOf, snapToRoute, type ShotSet } from '../../../lookdev/lib';

const DRAIN = `(() => {
  const P = WebGL2RenderingContext.prototype, px = new Uint8Array(4);
  let n = 0;
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const f = P[k];
    P[k] = function (...a) {
      f.apply(this, a);
      if (++n % 400 === 0) {
        const fb = this.getParameter(this.READ_FRAMEBUFFER_BINDING);
        this.bindFramebuffer(this.READ_FRAMEBUFFER, null);
        this.readPixels(0, 0, 1, 1, this.RGBA, this.UNSIGNED_BYTE, px);
        this.bindFramebuffer(this.READ_FRAMEBUFFER, fb);
      }
    };
  }
})()`;

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { known: ['url', 'quality', 'out', 'pick', 'query'] });
  const set = readJson<ShotSet>(path.join(ROOT, 'tools/vehicles/hero/herolouvre/chase.json'));
  const only = list(a.pick), quality = a.quality ?? 'medium', out = path.resolve(a.out ?? 'out/lv/new-');
  fs.mkdirSync(path.dirname(out + 'x'), { recursive: true });
  const shots = set.shots.filter((s) => !only.length || only.includes(s.id));
  let failed = 0;
  for (const track of new Set(shots.map((s) => s.track ?? set.track))) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await withHarness({ url: a.url, width: 1280, height: 720, timeoutMs: 240000 }, async (h) => {
          const q = new URLSearchParams({ quality, hud: '0', track, autoplay: '1', countdown: '0', karts: '1', kart: 'louvre', racer: 'kip' });
          for (const [k, v] of new URLSearchParams(a.query ?? '')) q.set(k, v);
          const s = await h.open({ query: q, init: DRAIN });
          const line = await s.eval(() => (window as any).__game.outline(2)[0]);
          const live = await s.eval(() => { const g = (window as any).__game; return (g.app?.session?.track?.def?.env?.timeOfDay ?? g.ctx.env.timeOfDay) as number; });
          let t = 0;
          for (const c of shots.filter((c) => (c.track ?? set.track) === track)) {
            t += c.drive ?? 1.2;
            const still = await captureStill(s, { teleport: snapToRoute(line, c.near!, c.offset ?? 0).pose, at: t, time: hourOf(set, c, live), weather: c.weather ?? 'clear', hud: false, warmup: 20, harness: h });
            if (await s.eval(() => !!(window as any).__game.ctx.renderer?.getContext().isContextLost())) throw new Error('context lost');
            if (still.data.length < 30000) throw new Error('blank frame');
            fs.writeFileSync(`${out}chase-${c.id}-${quality}.jpg`, still.data);
            console.log(c.id, quality, still.errors.join(' | ').slice(0, 400));
          }
          await s.close();
        });
        break;
      } catch (e) {
        console.error(track, String(e).slice(0, 600));
        if (attempt === 2) failed++;
      }
    }
  }
  return failed ? 1 : 0;
}
