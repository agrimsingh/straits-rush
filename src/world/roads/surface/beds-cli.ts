// Writes the kerbside beds, medians and islands of the Fullerton stretch, with the planting roads adds there.
// npm run headless -- src/world/roads/surface/beds-cli.ts out.json
import fs from 'node:fs';
import { Clearance } from '../kit/clearance';
import { FULLERTON_FIT_RECT } from '../kit/fullerton';
import { Composer } from '../runtime/compose';
import { loadCity } from '../sim/data';
import { fullertonBeds } from './beds';
import layer from './gen';
import { fullertonTrees } from './trees';

export default async function main([out = 'fullerton-kerb-beds.json']: string[]) {
  const city = await loadCity(), clear = new Clearance(), R = FULLERTON_FIT_RECT, comp = new Composer(city, clear, [layer], 'medium');
  const r2 = (v: number) => Math.round(v * 100) / 100, P = (p: number[]) => p.map(r2);
  const inside = (x: number, z: number) => x > R.minX && x < R.maxX && z > R.minZ && z < R.maxZ;
  const hedges: { species: string; line: number[][] }[] = [];
  for (let tx = Math.floor(R.minX / 256); tx <= Math.floor(R.maxX / 256); tx++) for (let tz = Math.floor(R.minZ / 256); tz <= Math.floor(R.maxZ / 256); tz++)
    for (const g of comp.build(tx, tz, 0).planting ?? []) for (const l of g.lines ?? []) if (inside(l.points[0][0], l.points[0][2])) hedges.push({ species: l.species, line: l.points.map(P) });
  const data = {
    note: 'Points are [x, y, z] at soil level. Rings close implicitly; lines run south to north. Stand-in trees and hedges inside the authored vegetation zone are dropped once src/world/vegetation/placement/layouts/fullerton.json exists.',
    beds: fullertonBeds(city),
    standInTrees: fullertonTrees(city, clear).map((t) => ({ x: r2(t.x), y: r2(t.y), z: r2(t.z), species: t.species, height: t.height, crown: t.crown, pit: t.pit })),
    hedges,
  };
  fs.writeFileSync(out, JSON.stringify(data));
  console.log(`${data.beds.length} beds, ${data.standInTrees.length} trees, ${hedges.length} hedges -> ${out}`);
}
