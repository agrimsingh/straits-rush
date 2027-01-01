// Lists the bus shelters the roads furniture draws: node scripts/headless.mjs tools/characters/it/commuters/stops.ts src/characters/it/commuters/shelters.ts
import { writeFileSync } from 'node:fs';
import { offAsphalt } from '../../../../src/world/roads/furniture/asphalt';
import { planOf } from '../../../../src/world/roads/furniture/plan';
import { toWorld } from '../../../../src/world/roads/furniture/specs';
import { heroReplaces } from '../../../../src/world/roads/hero/region';
import { surfaceY } from '../../../../src/world/roads/kit/footway';
import { loadCity } from '../../../../src/world/roads/sim/data';

export default async function main([out]: string[]) {
  const city = await loadCity(), plan = planOf(city), list: string[] = [], STYLES = ['modern', 'tshape', 'pitched', 'timber'];
  const r = (v: number, k = 100) => Math.round(v * k) / k;
  for (const src of plan.items) {
    if (src.k !== 'shelter' || src.fixed || heroReplaces(src)) continue;
    const it = offAsphalt(plan, src);
    if (!it) continue;
    const len = it.len!, D = it.depth!;
    // Settled the way the furniture layer settles it.
    let y = surfaceY(city, it.x, it.z);
    for (const u of [-0.4, 0.4]) for (const v of [-0.5, 0.3]) {
      const [x, z] = toWorld(it.x, it.z, it.h, u * len, v * D), q = surfaceY(city, x, z);
      if (Math.abs(q - y) < 0.4) y = Math.max(y, q);
    }
    const tx = Math.floor(src.x / 256) * 256, tz = Math.floor(src.z / 256) * 256;
    const low = plan.index.query({ minX: tx, minZ: tz, maxX: tx + 256, maxZ: tz + 256 }).filter((o) => o.x >= tx && o.x < tx + 256 && o.z >= tz && o.z < tz + 256).length > 160;
    const sign = plan.signs[it.sign ?? -1];
    // Posts, bins and bollards around the shelter, in its own frame.
    const posts: number[] = [], c = Math.cos(it.h), s = Math.sin(it.h), R = len / 2 + 3;
    for (const o of plan.index.query({ minX: it.x - R, minZ: it.z - R, maxX: it.x + R, maxZ: it.z + R })) {
      if (o === src) continue;
      const dx = o.x - it.x, dz = o.z - it.z, u = dx * c - dz * s, v = dx * s + dz * c;
      if (Math.abs(u) < len / 2 + 0.5 && v > -D / 2 - 1.2 && v < D / 2) posts.push(r(u, 10), r(v, 10));
    }
    list.push(JSON.stringify([r(it.x), r(it.y), r(it.z), r(it.h, 1000), len, D, Math.max(0, STYLES.indexOf(it.style ?? 'modern')), sign?.services.length ?? 3, low ? 1 : 0, ...posts]));
  }
  writeFileSync(out!, `// Written by tools/characters/it/commuters/stops.ts.\n/** Bus shelters: x, y, z, heading, length, depth, style, services and low detail, then local x, z of the posts around each. */\nexport const SHELTERS: number[][] = [\n${list.join(',\n')},\n];\n`);
  console.log(list.length, 'shelters');
}
