// Exports every tree whose shadow can reach Upper Hokien Street, with samples of its crown and its sun direction.
// node tools/eval/lib/node.mjs tools/lookdev/trials/canopy/export.ts --out trees.json [--hour 10]
import fs from 'node:fs';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../../../eval/lib/browser';
import { parseArgs } from '../../../eval/lib/args';
import { setupCapture } from '../../../eval/capture/record';
import { snapToRoute } from '../../lib';
import { AXIS_S, HOKIEN } from '../../../../src/world/lookdev/stretches/hokien/plan';

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS], known: [...BROWSER_FLAGS, 'out', 'hour'] });
  const hour = Number(a.hour ?? 10);
  await withHarness(browserOptsFromArgs(a, '640x360'), async (h) => {
    const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
    for (const [k, v] of Object.entries({ track: 'river-run', autoplay: '1', countdown: '0', karts: '1', vegdebug: '1', sunmask: '0' })) q.set(k, v);
    const s = await h.open({ query: q });
    const line = await s.eval(() => (window as any).__game.outline(2)[0]);
    const at = snapToRoute(line, [-742.65, -258.83], 0);
    await setupCapture(s, { teleport: at.pose, at: 1, time: hour, weather: 'clear', hud: false, warmup: 20 });
    const out = await s.eval(([A, S0]: any) => {
      const w = window as any, v = w.__veg.view, d = v.field.d;
      const sun = w.__game.ctx.scene.getObjectByName('sr-sun').position.clone().normalize();
      const trees: any[] = [], models: any = {};
      for (let i = 0; i < d.n; i++) {
        if (!d.on[i]) continue;
        const ex = d.x[i] - A.x, ez = d.z[i] - A.z, s = ex * A.fx + ez * A.fz + S0, l = ex * A.fz - ez * A.fx;
        if (s < 250 || s > 530 || Math.abs(l) > 45 || d.y[i] > 7) continue;
        const si = v.slotOf(i); if (si < 0) continue;
        const slot = v.slots[si]; if (slot.cls > 1 || !slot.caster) continue;
        const b = { n: 0, stride: 16, data: new Float32Array(16) }; v.write(b, i);
        const m = slot.m, key = `${m.species}:${m.variant}`;
        if (!models[key]) {
          const L = m.lods.find((x: any) => x.count > 0), leaf: number[] = [], wood: number[] = [];
          const step = Math.max(1, Math.floor(L.tris / 3000));
          for (let t = 0; t < L.tris; t += step) {
            const i0 = L.index[t * 3], i1 = L.index[t * 3 + 1], i2 = L.index[t * 3 + 2], P = L.position;
            const c = [0, 1, 2].map((k) => +((P[i0 * 3 + k] + P[i1 * 3 + k] + P[i2 * 3 + k]) / 3).toFixed(2));
            const ux = P[i1 * 3] - P[i0 * 3], uy = P[i1 * 3 + 1] - P[i0 * 3 + 1], uz = P[i1 * 3 + 2] - P[i0 * 3 + 2];
            const vx = P[i2 * 3] - P[i0 * 3], vy = P[i2 * 3 + 1] - P[i0 * 3 + 1], vz = P[i2 * 3 + 2] - P[i0 * 3 + 2];
            const area = 0.5 * step * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
            (L.part[i0 * 4 + 2] > 1 ? leaf : wood).push(...c, +area.toFixed(4));
          }
          models[key] = { species: m.species, palm: slot.cls === 1, hero: !!m.hero, height: m.height, crown: m.crown, clear: m.clearHeight, centre: m.centre, leaf, wood };
        }
        const D = b.data;
        trees.push({ model: key, pos: [D[0], D[1], D[2]], s, l, scale: D[3], rot: [D[4], D[5]], spread: D[6], seed: D[7] % 1, vary: !m.hero || D[7] % 2 > 0.99 });
      }
      return { sun: [sun.x, sun.y, sun.z], axis: A, axisS: S0, trees, models };
    }, [HOKIEN, AXIS_S]);
    fs.writeFileSync(a.out, JSON.stringify({ hour, ...out }));
    console.log(out.trees.length, 'trees', Object.keys(out.models), out.sun);
    await s.close();
  });
  return 0;
}
