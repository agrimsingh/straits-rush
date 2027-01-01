/**
 * Writes the Bayfront layout and the procedural geometry that stays around the baked hall.
 * node tools/eval/lib/node.mjs src/world/transit/tools/blender/export-layout.ts <outDir> [hall]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Atlas } from '../../kit/atlas';
import { LIGHT_MAX, P, srgbToLinear } from '../../kit/mesh';
import { Network } from '../../network';
import { buildBayfront } from '../../stations/bayfront';
import { marksOf } from '../../kit/baked/marks';

export default function main([out = 'out/bayfront-bake', hall = 'b2']: string[]) {
  const atlas = { add: () => [0, 0, 1, 1], slot: () => ({ uv: [0, 0, 1, 1], paint() {} }) } as unknown as Atlas;
  const g = buildBayfront(atlas, new Network(), 4, () => 0);
  let r = g.next(); while (!r.done) r = g.next();
  const B = r.value.build, X = marksOf(B).find((m) => m.id === hall)!;
  mkdirSync(out, { recursive: true });

  // Context triangles: 9 position floats, then r, g, b, emission.
  const tri: number[] = [];
  // Mean procedural irradiance per region, to calibrate the bake.
  const cal: Record<string, number[]> = {};
  const add = (k: string, v: number, w: number) => { const c = (cal[k] ??= [0, 0]); c[0] += v * w; c[1] += w; };
  for (const [name, c] of B.chunks) {
    if (name.startsWith('shaft')) continue;
    const a = c.o.build(), sp = X.splits.get(`${name}/o`);
    const bk = B.bakes.bake(a, 1e9); while (!bk.next().done);
    for (let i = 0; i < a.idx.length; i += 3) {
      const v = [a.idx[i], a.idx[i + 1], a.idx[i + 2]], q = v.map((k) => [a.pos[k * 3], a.pos[k * 3 + 1], a.pos[k * 3 + 2]]);
      const cx = (q[0][0] + q[1][0] + q[2][0]) / 3, cy = (q[0][1] + q[1][1] + q[2][1]) / 3, cz = (q[0][2] + q[1][2] + q[2][2]) / 3;
      if (cx < -20 || cx > 20 || Math.abs(cz) > 75) continue;
      const u = [0, 1, 2].map((k) => q[1][k] - q[0][k]), w = [0, 1, 2].map((k) => q[2][k] - q[0][k]);
      const area = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
      const k = v[0] * 4, pat = a.surf[k], e = (a.surf[k + 3] / 255) * 8;
      if (sp && i >= sp.from && i < sp.to) {
        if (pat === 64 || pat === 83) add(pat === 64 ? 'floor' : 'ceiling', ((a.light[k] + a.light[k + 1] + a.light[k + 2]) / 765) * LIGHT_MAX, area);
        continue;
      }
      if (area < 0.01) continue;
      let [cr, cg, cb] = srgbToLinear((a.col[k] << 16) | (a.col[k + 1] << 8) | a.col[k + 2]);
      let em = e;
      if (pat === P.sign) { cr *= 0.3; cg *= 0.32; cb *= 0.38; em = e * 0.5; }
      else if (pat === 66) { cr = 0.15; cg = 0.22; cb = 0.4; }
      else if (pat === 77) em = 0.3;
      tri.push(...q[0], ...q[1], ...q[2], cr, cg, cb, em);
    }
  }
  writeFileSync(join(out, 'context.bin'), new Float32Array(tri));
  const calib = Object.fromEntries(Object.entries(cal).map(([k, [s, w]]) => [k, s / w]));
  writeFileSync(join(out, 'layout.json'), JSON.stringify({ model: 'hall', ...X.layout, hall, parts: X.parts, calib, splits: Object.fromEntries(X.splits) }, null, 1));
  console.log(`layout: ${X.parts.length} parts, ${tri.length / 13} context triangles`, calib);
}
