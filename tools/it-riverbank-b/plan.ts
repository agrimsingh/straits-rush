// Dumps a fleet layout for inspection: node tools/eval/lib/node.mjs tools/it-riverbank-b/plan.ts fleet.bin variant out.json
import { readFileSync, writeFileSync } from 'node:fs';
import { createTrackRuntime, getTrackDef } from '../../src/sim/registry';
import { trackOf } from '../../src/sim/track/adapter';
import { loadWorld, world } from '../../src/sim/world';
import { buildTrackside } from '../../src/world/trackside/build';
import { loadSite } from '../../src/world/trackside/city';
import { layout } from '../../src/world/trackside/it/riverbank-b/layout';
import { worldOf } from '../../src/world/trackside/it/riverbank-b/world';

export default async function ([bin, , out]: string[]) {
  await loadWorld();
  const t = trackOf(createTrackRuntime(getTrackDef('river-run')!, []))!;
  const site = await loadSite(world.services.get('geo') as any, t);
  const kit = buildTrackside(t, { inCity: true, quality: 'medium', theme: 'river', propDensity: 0.6, site, groundHeight: (x, z) => world.groundHeight(x, z) });
  const b = readFileSync(bin!), n = b.readUInt32LE(4), head = JSON.parse(b.subarray(8, 8 + n).toString());
  const W0 = worldOf(t, kit, (x, z) => world.groundHeight(x, z));
  if (process.env.DBG) for (const [x, z] of JSON.parse(process.env.DBG)) { const l = t.locate(x, 1, z); console.log(x, z, 'wet', W0.wet(x, z), 'taken', W0.taken(x, z, 0.8), 'out', l.outside.toFixed(1), l.path, l.s.toFixed(0), l.offset.toFixed(1), l.heading.toFixed(2), (kit.footprints ?? []).filter((f) => Math.hypot(f.x - x, f.z - z) < f.r + 8)); }
  const t0 = performance.now();
  // CELLS names a dump of another layer's moored platforms, taken from a live session.
  const W = worldOf(t, kit, (x, z) => world.groundHeight(x, z));
  if (process.env.CELLS) for (const [x, z] of JSON.parse(readFileSync(process.env.CELLS, 'utf8'))[0].cells) W.cells.add((x + 4096) * 8192 + z + 4096);
  writeFileSync('/tmp/cells.json', JSON.stringify([...W.cells].map((k) => [Math.floor(k / 8192) - 4096, (k % 8192) - 4096])));
  const L = layout(t, head.modules, W);
  console.log('ms', Math.round(performance.now() - t0), 'items', L.items.length, 'lines', L.lines.length);
  const c: Record<string, number> = {}; for (const i of L.items) c[i.m] = (c[i.m] ?? 0) + 1; console.log(c);
  writeFileSync(out!, JSON.stringify(L.items.filter((i) => i.hl > 0).map((i) => ({ ...i, tag: (() => { const l = t.locate(i.x, 1, i.z); return `${l.path}:${Math.round(l.s)}${l.offset > 0 ? 'L' : 'R'}`; })(), c: i.m === 'jetty' || i.m === 'shelter' ? [255, 255, 255] : [0, 0, 0] }))));
}
