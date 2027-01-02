// Reports the cost of the generated phone track geometry. npm run headless -- tools/phone/track/stats.ts [id]
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildTrack, siteFor } from '../../../src/phone/track/build';
import { Surround, surroundPath } from '../../../src/phone/track/surround';
import { tracks } from '../../../src/sim/registry';
import { trackOf } from '../../../src/sim/track/adapter';
import { loadWorld } from '../../../src/sim/world';

export default async function (args: string[]) {
  await loadWorld();
  for (const def of tracks.values()) {
    if (args[0] && def.id !== args[0]) continue;
    const t = trackOf(def);
    if (!t) continue;
    const f = `public/__cursor/assets/${surroundPath(def.id)}`, site = siteFor(t);
    if (existsSync(f)) { const b = gunzipSync(readFileSync(f)); site.fit = Surround.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); }
    const b = buildTrack(t, site), s = b.stats;
    console.log(`${def.id}: ${s.tris} tris, ${(s.bytes / 1048576).toFixed(1)} MB, ${s.chunks}+${b.leaves.length}+${b.movers.length} draws, ${s.ms} ms`);
    console.log('  ', JSON.stringify(s.counts));
  }
}
