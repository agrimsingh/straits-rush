// npm run headless -- src/world/roads/ground/tools/beds-cli.ts out.json [clearance.json]
// Writes the outlines of the planted beds on the Fullerton stretch.
import { readFileSync, writeFileSync } from 'node:fs';
import { Clearance } from '../../kit/clearance';
import type { LayerDef } from '../../kit/layer';
import { LAYERS } from '../../runtime/layers';
import { loadCity } from '../../sim/data';
import { bedsOf } from '../hero';
import { layoutOf } from '../layout';

export default async function main([out, spec]: string[]) {
  const city = await loadCity(), clear = new Clearance(spec ? JSON.parse(readFileSync(spec, 'utf8')) : {});
  for (const l of Object.values(LAYERS) as LayerDef[]) l.init?.(city, clear);
  const b = bedsOf(city, clear, layoutOf(city));
  console.log(`${b.beds.length} beds, ${b.standInTrees.length} stand-in trees`);
  if (out) writeFileSync(out, JSON.stringify(b, null, 1));
}
