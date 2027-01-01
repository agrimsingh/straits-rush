// Interleaved frame cost of the Robinson stretch against the kit dressing it replaces.
// node tools/eval/lib/node.mjs tools/lookdev/robinson/cost.ts [medium|ultra]
import { withHarness } from '../../eval/lib/browser';

const CAMS: [string, number[]][] = [
  ['mccallum', [-551.1, 6.5, 429, -532.5, 3.2, 422.3, 58]],
  ['robinson', [-434.3, 6.5, 407.6, -426.3, 3.2, 389.6, 58]],
  ['mid', [-410.2, 6.5, 368.5, -402.8, 3.2, 350.3, 58]],
];

export default async function (argv: string[]) {
  const quality = argv[0] ?? 'medium';
  await withHarness({ width: 1920, height: 1080, unthrottled: true }, async (h) => {
    const s = await h.open({ query: { track: 'chinatown-sprint', karts: 1, countdown: 0, weather: 'clear', time: 19.3, quality, hud: 0 } });
    for (const [name, cam] of CAMS) {
      const r = await s.eval(async (cam) => {
        const w = window as any, g = w.__game, st = w.__robinson;
        if (!st) return { error: 'stretch missing' };
        await g.setCamera(cam); await g.settle();
        const gl = g.ctx.renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const t: number[][] = [[], []], info: number[][] = [];
        for (const m of [0, 1]) { st.swap(!!m); g.render(4); sync(); info.push([g.perf().drawCalls, g.perf().triangles]); }
        for (let i = 0; i < 16; i++) for (const m of i % 2 ? [1, 0] : [0, 1]) {
          st.swap(!!m); g.render(1); sync();
          const a = performance.now(); g.render(8); sync(); t[m].push((performance.now() - a) / 8);
        }
        st.swap(true);
        const med = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
        const { swap, ...rest } = st;
        return { base: +med(t[0]).toFixed(2), net: +med(t[1].map((v, i) => v - t[0][i])).toFixed(2), info, stats: rest };
      }, cam);
      console.log(quality, name, JSON.stringify(r));
    }
  });
}
