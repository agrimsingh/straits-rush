// Compares what item hits and blasts cost with and without the clearer effects.
//   npm run headless -- tools/vehicles/fxclear/cost.ts [medium|low] [repeats]
import { CASES, measure, rig, type Cost } from '../../../src/render/fx/items/clearProbe';
import type { QualityTier } from '../../../src/core/quality';

export default async function main(args: string[]) {
  const tier = (args[0] ?? 'medium') as QualityTier, reps = Number(args[1] ?? 3);
  const res: Record<string, Cost[]> = {};
  for (const on of [false, true]) { const r = await rig(tier, on); for (const n in CASES) measure(r, n, 1); r.done(); }
  for (let i = 0; i < reps; i++) for (const on of [false, true]) {
    const r = await rig(tier, on);
    for (const n in CASES) (res[`${n}:${on ? 1 : 0}`] ??= []).push(measure(r, n));
    r.done();
  }
  const med = (a: number[]) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  const keys = ['peak', 'particles', 'fill', 'ms', 'draws'] as const;
  const tot = [Object.fromEntries(keys.map((k) => [k, 0])), Object.fromEntries(keys.map((k) => [k, 0]))] as Record<string, number>[];
  console.log(`${tier}: before -> after\ncase\tpeak particles\tparticle-s\tfill m2-s\tcpu ms\tdraws`);
  const row = (n: string, a: Record<string, number>, b: Record<string, number>) => console.log([n, ...keys.map((k) => `${a[k].toFixed(k === 'ms' ? 2 : 0)} -> ${b[k].toFixed(k === 'ms' ? 2 : 0)}`)].join('\t'));
  for (const n in CASES) {
    const [a, b] = [0, 1].map((j) => Object.fromEntries(keys.map((k) => { const v = med(res[`${n}:${j}`].map((c) => c[k])); tot[j][k] += v; return [k, v]; })));
    row(n, a, b);
  }
  row('total', tot[0], tot[1]);
}
