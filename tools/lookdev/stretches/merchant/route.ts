// Dump route frames for survey.py:
// node tools/eval/lib/node.mjs tools/lookdev/stretches/merchant/route.ts <from s> <to s> <out.json>
import fs from 'node:fs';
import { trackOf } from '../../../../src/sim/track';
import river from '../../../../src/tracks/river-run/track';

export default async function (argv: string[]) {
  const [from, to, out] = argv;
  const t = trackOf(river)!;
  const p = t.data.paths[0]!, L = p.length;
  const s0 = +from!, s1 = +to!;
  const rows = [];
  for (let s = Math.floor(s0) - 40; s <= s1 + 40; s += 1) {
    const w = ((s % L) + L) % L, f = t.frameAt(0, w), q = t.sampleAt(0, w);
    rows.push([s, f.x, f.z, f.fx, f.fz, f.hw, Math.max(0, q.shoulderL), Math.max(0, q.shoulderR), f.y, q.kind === 'road' ? 1 : 0]);
  }
  fs.writeFileSync(out!, JSON.stringify({ s0, len: s1 - s0, lap: L, rows }));
  return 0;
}
