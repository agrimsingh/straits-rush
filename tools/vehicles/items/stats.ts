// npm run headless -- tools/vehicles/items/stats.ts
import { ALL_MODEL_KEYS, itemGeometry } from '../../../src/vehicles/items';

for (const key of [...ALL_MODEL_KEYS, 'kopi_boost#3', 'takraw_ball#3', 'homing_kite#3', 'durian_trap#3']) {
  const row = ([0, 1] as const).map((l) => { const t = performance.now(); const g = itemGeometry(key, l); return `${String(g.tris).padStart(5)} tris/${g.film ? 2 : 1} draw ${(performance.now() - t).toFixed(0)}ms`; });
  const g = itemGeometry(key, 0);
  console.log(key.padEnd(15), row.join('   '), '  ', g.size.toArray().map((x) => x.toFixed(2)).join('x'));
}
