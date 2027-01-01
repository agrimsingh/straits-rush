// node tools/eval/lib/node.mjs src/world/vegetation/daytrace/tools/export.ts OUT
// Records the trees of the Bayfront stretch as built, the ground and buildings around them, the city
// trees nearby and the sun.
import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_BOOLS, browserOptsFromArgs, queryFromArgs, withHarness } from '../../../../../tools/eval/lib/browser';
import { parseArgs } from '../../../../../tools/eval/lib/args';
import { captureStill } from '../../../../../tools/eval/capture/record';
import { snapToRoute } from '../../../../../tools/lookdev/lib';

export default async function (argv: string[]) {
  const a = parseArgs(argv, { bools: BROWSER_BOOLS });
  const out = path.resolve(a._[0] ?? '.cache/daytrace/export');
  fs.mkdirSync(out, { recursive: true });
  await withHarness({ ...browserOptsFromArgs(a, '960x540'), unthrottled: true }, async (h) => {
    const q = queryFromArgs(a, { quality: 'medium', hud: '0', track: 'skyline-glide', autoplay: '1', countdown: '0', karts: '1', vegdebug: '1', daytrace: '0' });
    const s = await h.open({ query: q });
    const line = await s.eval(() => (window as any).__game.outline(2)[0]);
    const c0 = line.center[0];
    await captureStill(s, { teleport: snapToRoute(line, [c0.x, c0.z], 1660).pose, at: 1, time: 16.25, weather: 'clear', hud: false, warmup: 20 });
    const r: Record<string, string> = await s.eval(async () => {
      const w = window as any, ctx = w.__game.ctx;
      const load = new Function('p', 'return import(p)') as (p: string) => Promise<any>;
      const fl = await load('/src/world/vegetation/runtime/field.ts');
      const b64 = (u: Uint8Array) => { let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); };
      const bytes = (x: Float32Array | Uint32Array) => b64(new Uint8Array(x.buffer, x.byteOffset, x.byteLength));
      const files: Record<string, string> = {}, meshes: any[] = [];
      let U: any = null, lo = [1e9, 1e9], hi = [-1e9, -1e9], k = 0;
      for (const g of w.__baked.bayfront.root.getObjectByName('baked-foliage').children) {
        if (!g.isGroup) continue;
        const lod = k % 3, chunk = Math.floor(k++ / 3);
        for (const m of g.children) {
          const kind = m.name.replace('foliage-', '');
          if (kind !== 'leaves' && kind !== 'bark') continue;
          U = m.material.uniforms;
          const buf = m.geometry.attributes.position.data, A = new Float32Array(buf.array), n = buf.stride;
          for (let i = 0; i < A.length; i += n) {
            A[i] += g.position.x; A[i + 1] += g.position.y; A[i + 2] += g.position.z;
            if (kind === 'bark') { lo = [Math.min(lo[0], A[i]), Math.min(lo[1], A[i + 2])]; hi = [Math.max(hi[0], A[i]), Math.max(hi[1], A[i + 2])]; }
          }
          const id = `${kind}-${chunk}-${lod}`;
          files[`${id}.v`] = bytes(A); files[`${id}.i`] = bytes(new Uint32Array(m.geometry.index.array));
          meshes.push({ id, kind, chunk, lod, stride: n });
        }
      }
      const site = await ctx.services.get('trackside').site, roads = ctx.world.services.get('roads');
      const grid = (pad: number, c: number, f: (x: number, z: number) => number[]) => {
        const x0 = Math.floor(lo[0] - pad), z0 = Math.floor(lo[1] - pad), W = Math.ceil((hi[0] + pad - x0) / c), H = Math.ceil((hi[1] + pad - z0) / c), d: number[] = [];
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) d.push(...f(x0 + (i + 0.5) * c, z0 + (j + 0.5) * c));
        return { x0, z0, c, W, H, d: new Float32Array(d) };
      };
      const G = grid(60, 1, (x, z) => { const y = ctx.world.groundHeight(x, z); return [y, roads?.isOnRoad?.(x, z, y, 0) ? 1 : 0, roads?.isWater?.(x, z) ? 1 : 0]; });
      const B = grid(260, 4, (x, z) => [site.roofAt(x, z)]);
      files['ground.f'] = bytes(G.d); files['roofs.f'] = bytes(B.d);
      const t = ctx.race.track, route: number[][] = [];
      for (let d = 1450; d < 1950; d += 2) { const m = t.sampleAt(d); route.push([d, m.center.x, m.center.y, m.center.z, m.halfWidth]); }
      const v = w.__veg.view, f = w.__veg.field, D = f.d, trees: any[] = [];
      f.sync();
      for (let i = 0; i < D.n; i++) {
        if (!fl.IS_TALL[D.sp[i]] || !D.on[i] || f.hiddenBy(i)) continue;
        if (D.x[i] < lo[0] - 80 || D.x[i] > hi[0] + 80 || D.z[i] < lo[1] - 80 || D.z[i] > hi[1] + 80) continue;
        const si = v.slotOf(i);
        if (si < 0) continue;
        const m = v.slots[si].m, fit = v.fits.get(i);
        const sc = fit ? fit[0] : D.scale[i] * v.fitS[D.sp[i] * 2], sp = fit ? fit[1] : D.spread[i] * v.fitS[D.sp[i] * 2 + 1];
        trees.push({ kind: fl.INFO[D.sp[i]].kind, model: m.species, v: m.variant, grown: !!m.grown, x: D.x[i], y: D.y[i], z: D.z[i], h: m.height * sc, w: m.crown * sc * sp, clear: (m.clearHeight ?? 0) * sc, sc, spread: sp, cos: D.cos[i], sin: D.sin[i], seed: (D.seed[i] % 64) / 64 });
      }
      const meta = { meshes, route, trees, ground: { ...G, d: 0 }, roofs: { ...B, d: 0 }, sun: U.fSunDir.value.toArray(), sunE: U.fSun.value.toArray(), skyE: U.fSky.value.toArray() };
      files['scene.json'] = b64(new TextEncoder().encode(JSON.stringify(meta)));
      return files;
    });
    for (const [k, v] of Object.entries(r)) fs.writeFileSync(path.join(out, k), Buffer.from(v, 'base64'));
    await s.close();
  });
}
