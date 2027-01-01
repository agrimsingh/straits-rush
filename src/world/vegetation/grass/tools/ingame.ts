// In-game cost of grass and vegetation at fixed cameras.
// EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs src/world/vegetation/grass/tools/ingame.ts shots.json outdir [bench|all] [root]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { withHarness } from '../../../../../tools/eval/lib/browser';

export default async function main([file, out, bench, root]: string[]) {
mkdirSync(out, { recursive: true });
const shots: { name: string; cam: number[] }[] = JSON.parse(readFileSync(file, 'utf8'));
const [width, height] = bench ? [1920, 1080] : [1600, 900];
await withHarness({ width, height, root }, async (h) => {
  const s = await h.open({ query: { hud: 0, mode: 'spectate', quality: 'medium', time: 14, weather: 'clear', vegdebug: 1, cam: shots[0].cam.slice(0, 6).join(',') } });
  await s.eval(async () => { for (let i = 0; i < 200 && !(window as any).__veg; i++) await new Promise((r) => setTimeout(r, 100)); });
  const res: Record<string, unknown> = {};
  for (const shot of shots) {
    const r = await s.eval(async ([cam, mode]: [number[], string]) => {
      const g = (window as any).__game, v = (window as any).__veg;
      await g.setCamera(cam.slice(0, 6), true, cam[6]);
      g.render(10);
      const st = v.stats();
      const o: any = { grassTris: st.grass?.triangles ?? 0, vegTris: st.triangles, perLod: st.perLod };
      if (!mode) return o;
      const gl = g.renderer.getContext(), px = new Uint8Array(4);
      const run = () => { const t = performance.now(); g.render(12); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (performance.now() - t) / 12; };
      const med = (a: number[]) => a.slice().sort((x, y) => x - y)[a.length >> 1];
      const meas = (obj: any) => {
        if (!obj || !obj.visible) return 0;
        const d: number[] = [];
        for (let i = 0; i < 21; i++) { obj.visible = i % 2 === 1; const a = run(); obj.visible = !obj.visible; const b = run(); d.push(i % 2 ? a - b : b - a); }
        obj.visible = true;
        return +med(d).toFixed(3);
      };
      const cv = document.createElement('canvas'); cv.width = 160; cv.height = 90; const x = cv.getContext('2d')!;
      const avg = () => { g.render(2); x.drawImage(g.renderer.domElement, 0, 0, 160, 90); const d = x.getImageData(0, 65, 160, 25).data, m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += d[i + k]; return m.map((q) => Math.round(q / 4000)); };
      run(); o.frameMs = +run().toFixed(2);
      o.grassMs = meas(v.grass?.object);
      if (mode === 'all') o.vegMs = meas(v.view?.root);
      if (v.grass?.object.visible) { o.colourOn = avg(); v.grass.object.visible = false; o.colourOff = avg(); v.grass.object.visible = true; }
      g.render(3);
      return o;
    }, [shot.cam, bench ?? ''] as [number[], string], 120000);
    res[shot.name] = r; console.log(shot.name, JSON.stringify(r));
    await s.save(`${out}/${shot.name}.jpg`, 90);
  }
  if (s.errors.length) console.log(s.errors.slice(0, 5));
  writeFileSync(`${out}/stats.json`, JSON.stringify(res, null, 1));
});
}
