// npm run headless -- src/world/roads/hero/dump-cli.ts [out.json]
import { writeFileSync } from 'node:fs';
import { loadCity } from '../sim/data';
import { layoutOf } from './layout';

export default async function main([out]: string[]) {
  const city = await loadCity(), t0 = performance.now(), list = layoutOf(city), n: Record<string, number> = {};
  for (const p of list) n[p.k] = (n[p.k] ?? 0) + 1;
  console.log(`${list.length} objects in ${(performance.now() - t0).toFixed(0)} ms`, n);
  if (out) writeFileSync(out, JSON.stringify(list));
}
