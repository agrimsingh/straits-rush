// Interleaved frame cost of the skyline layer against the far blocks it replaces.
// node tools/eval/lib/node.mjs tools/lookdev/skyline/cost.ts [shots.json]
import fs from 'node:fs';
import { withHarness } from '../../eval/lib/browser';

const DEFAULT = [
  { name: 'street-north', time: 15, cam: [257, 10, -143, 600, 80, -1080, 47] },
  { name: 'street-west-night', time: 20, cam: [790, 13, -376, -200, 60, -390, 50] },
  { name: 'aerial-northeast', time: 15, cam: [700, 200, -300, 1500, 100, -870, 43] },
  { name: 'aerial-northwest-night', time: 20, cam: [200, 200, -200, -500, 100, -900, 43] },
];

export default async function (argv: string[]) {
  const shots: typeof DEFAULT = argv[0] ? JSON.parse(fs.readFileSync(argv[0], 'utf8')) : DEFAULT;
  await withHarness({ width: 1920, height: 1080, unthrottled: true }, async (h) => {
    const s = await h.open({ query: { mode: 'spectate', weather: 'clear', quality: 'medium', hud: 0 } });
    for (const shot of shots) {
      const r = await s.eval(async (sh) => {
        const g = (window as any).__game, ctx = g.ctx;
        await g.setEnv({ time: sh.time }); await g.setCamera(sh.cam); await g.settle();
        const root = ctx.cityRoot.getObjectByName('lookdev-skyline');
        const old = ctx.services.get('buildingsRuntime').root.children.filter((o: any) => o.name === 'buildings:horizon');
        const gl = ctx.renderer.getContext(), px = new Uint8Array(4);
        const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const modes = ['old', 'new', 'none'];
        const set = (m: string) => { root.visible = m === 'new'; for (const o of old) o.visible = m === 'old'; };
        const t: Record<string, number[]> = { old: [], new: [], none: [] }, info: Record<string, unknown> = {};
        for (const m of modes) { set(m); let c = 0, n = 0; for (let i = 0; i < 4; i++) { g.render(1); c += g.perf().drawCalls / 4; n += g.perf().triangles / 4; } sync(); info[m] = [c, n]; }
        for (let i = 0; i < 30; i++) for (const m of i % 2 ? [...modes].reverse() : modes) {
          set(m); const a = performance.now(); g.render(8); sync(); t[m].push((performance.now() - a) / 8);
        }
        set('new');
        const med = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
        const d = (a: string, b: string) => +med(t[a].map((v, i) => v - t[b][i])).toFixed(3);
        return { name: sh.name, added: d('new', 'none'), net: d('new', 'old'), info, stats: root.userData.stats };
      }, shot);
      console.log(JSON.stringify(r));
    }
  });
}
