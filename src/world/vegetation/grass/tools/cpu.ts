// CPU cost of grass along the roam-gardens benchmark route, against the live ground source.
// EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs src/world/vegetation/grass/tools/cpu.ts out.json [tier] [moduleDirs,comma,separated]
// Each module dir (relative to the repo root) must export createGrassField in index.ts and scatterCell in scatter.ts.
import { readFileSync, writeFileSync } from 'node:fs';
import { withHarness } from '../../../../../tools/eval/lib/browser';

export default async function main([out, tier = 'medium', dirs = 'src/world/vegetation/grass', reps = '3']: string[]) {
  const route = JSON.parse(readFileSync('tools/perf/bench/routes.json', 'utf8'))['supertree-loop'].points as number[][];
  await withHarness({ width: 640, height: 360, url: process.env.URL }, async (h) => {
    const p = route[0];
    const s = await h.open({ query: { hud: 0, mode: 'spectate', quality: tier, time: 16, weather: 'clear', vegdebug: 1, without: 'traffic,crowds,landmarks,buildings', cam: `${p[0]},8,${p[2]},${p[0]},7,${p[2] - 20}` } });
    const res = await s.eval(async ([pts, q, mods, n]: [number[][], string, string[], number]) => {
      const w = window as any, g = w.__game, v = w.__veg, src = v.field.source;
      // Built at run time so the Node loader leaves the import alone.
      const imp = new Function('u', 'return import(u)') as (u: string) => Promise<any>;
      const env = (await imp('/src/world/vegetation/core/env.ts')).vegEnv;
      // The runtime wraps the source in a lookup cache; give every run a fresh one.
      const cache = await imp('/src/world/vegetation/runtime/groundCache.ts').then((m) => m.cachedGround, () => (s: any) => s);
      const cum = [0];
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[2] - a[2])); }
      const L = cum[pts.length];
      const at = (d: number) => {
        d = ((d % L) + L) % L;
        let i = 0; while (cum[i + 1] < d) i++;
        const a = pts[i], b = pts[(i + 1) % pts.length], t = (d - cum[i]) / (cum[i + 1] - cum[i]);
        const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
        return [x, g.ctx.world.groundHeight(x, z) + 2.6, z];
      };
      // Same schedule as tools/perf: four segments of 3 s at 30 m/s and 60 fps.
      const path: number[][][] = [];
      for (let k = 0; k < 4; k++) {
        const seg: number[][] = [];
        for (let i = 0; i < 180; i++) { const d = (k / 4) * L + i * 0.5, a = at(d), b = at(d + 25); seg.push([a[0], a[1], a[2], b[0], b[1] - 0.6, b[2]]); }
        path.push(seg);
      }
      const cam = g.camera.clone(); cam.fov = 62; cam.aspect = 16 / 9; cam.updateProjectionMatrix();
      const put = (c: number[]) => { cam.position.set(c[0], c[1], c[2]); cam.lookAt(c[3], c[4], c[5]); cam.updateMatrixWorld(); };
      const impls = await Promise.all(mods.map(async (m) => ({ m, idx: await imp(`/${m}/index.ts`), sc: await imp(`/${m}/scatter.ts`), runs: [] as any[] })));
      // Cells touched by the route.
      const cells = new Map<string, [number, number]>();
      for (const seg of path) for (let i = 0; i < seg.length; i += 6) {
        const ci = Math.floor(seg[i][0] / 3), cj = Math.floor(seg[i][2] / 3);
        for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) cells.set(`${ci + a},${cj + b}`, [ci + a, cj + b]);
      }
      const list = [...cells.values()];
      const stat = (t: number[]) => {
        const o = t.slice().sort((x, y) => x - y), sum = t.reduce((x, y) => x + y, 0);
        return { meanMs: +(sum / t.length).toFixed(4), p95Ms: +o[Math.floor(o.length * 0.95)].toFixed(3), p99Ms: +o[Math.floor(o.length * 0.99)].toFixed(3), maxMs: +o[o.length - 1].toFixed(3) };
      };
      // Scatter through the shared sampler when the implementation has one, as the field does.
      const scatterer = (I: any, from: any) => { const T = I.idx.TIERS[q]; if (!I.sc.Sampler) return (a: number, b: number) => I.sc.scatterCell(from, a, b, T.per, T.scale); const S = new I.sc.Sampler(from); return (a: number, b: number) => I.sc.scatterWith(S, a, b, T.per, T.scale); };
      const was = env.capture;
      for (let r = 0; r <= n; r++) for (const I of r % 2 ? impls.slice().reverse() : impls) {
        const one = scatterer(I, cache(src));
        let t0 = performance.now(), clumps = 0;
        for (const [a, b] of list) clumps += one(a, b).n;
        const scatterMs = performance.now() - t0;
        const f = await I.idx.createGrassField(cache(src), g.renderer);
        f.setQuality(q);
        const times: number[] = []; let tris = 0, settle = 0;
        for (const seg of path) {
          put(seg[0]); env.capture = true;
          t0 = performance.now(); f.update(cam, 1 / 60); settle += performance.now() - t0;
          env.capture = false;
          for (let i = 1; i < seg.length; i++) {
            put(seg[i]);
            t0 = performance.now(); f.update(cam, 1 / 60); times.push(performance.now() - t0);
            tris += f.stats().triangles;
          }
        }
        f.dispose();
        if (r > 0) I.runs.push({ scatterUsPerCell: +((scatterMs * 1000) / list.length).toFixed(1), clumps, settleMs: +(settle / 4).toFixed(2), ...stat(times), meanTris: Math.round(tris / times.length) });
      }
      env.capture = was;
      // Cost and count of each source lookup.
      const calls: Record<string, any> = {};
      for (const I of impls) {
        const c = { cover: 0, height: 0, surface: 0 };
        const wrap = { cover: (x: number, z: number) => (c.cover++, src.cover(x, z)), height: (x: number, z: number) => (c.height++, src.height(x, z)), version: () => src.version(), surface: (x: number, z: number, y: number) => (c.surface++, src.surface(x, z, y)) };
        const one = scatterer(I, wrap);
        for (const [a, b] of list) one(a, b);
        calls[I.m] = { cover: +(c.cover / list.length).toFixed(1), height: +(c.height / list.length).toFixed(1), surface: +(c.surface / list.length).toFixed(1) };
      }
      const cost: Record<string, number> = {};
      for (const k of ['cover', 'height', 'surface']) {
        const t0 = performance.now();
        for (let i = 0; i < 20000; i++) { const [a, b] = list[i % list.length]; src[k](a * 3 + (i % 7) * 0.4, b * 3 + (i % 5) * 0.5, 4); }
        cost[k] = +(((performance.now() - t0) * 1000) / 20000).toFixed(3);
      }
      return { tier: q, cells: list.length, lookupUs: cost, impls: Object.fromEntries(impls.map((I) => [I.m, { callsPerCell: calls[I.m], runs: I.runs }])) };
    }, [route, tier, dirs.split(','), Number(reps)] as [number[][], string, string[], number], 400000);
    console.log(JSON.stringify(res, null, 1));
    writeFileSync(out, JSON.stringify(res, null, 1));
  });
}
