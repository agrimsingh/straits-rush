// Dumps a few frames of the crowd's animation for look.py. node tools/eval/lib/node.mjs tools/characters/it/pedfit/poses.ts out.json
import { writeFileSync } from 'node:fs';
import { AW, bakeAnim } from '../../../../src/world/crowds/people/clips';
import { GAITS } from '../../../../src/world/crowds/people/gait';
import { NB } from '../../../../src/world/crowds/people/rig';

const bank = bakeAnim();
const frame = (start: number, levels: number, l: number, f: number) => Array.from({ length: NB }, (_, b) => {
  const o = ((start + b * levels + l) * AW + f) * 4;
  return [...bank.quats.subarray(o, o + 4), ...bank.trans.subarray(o, o + 4)];
});
const g = GAITS.walk, out: Record<string, number[][]> = {};
out.walk = frame(bank.gaits.walk, g.levels, 3, 2);
out.walk2 = frame(bank.gaits.walk, g.levels, 3, Math.floor(g.frames * 0.3));
for (const [n, f] of [['stand', 5], ['stand3', 20], ['stand6', 10], ['phone', 10], ['talk', 10], ['photo', 10]] as const) {
  const c = bank.clips[n]; if (c) out[n] = frame(c.start, c.levels, 0, f);
}
writeFileSync(process.argv.find((a) => a.endsWith('.json')) ?? 'poses.json', JSON.stringify(out));
console.log(Object.keys(out).join(' '));
process.exit(0);
