// Hit cost per tier and class on the linked controller, as s of time lost.
// Usage: npm run headless -- src/sim/items/tools/hits.ts [out.json]
import { writeFileSync } from 'node:fs';
import { CLASS_IDS } from '../../race/classes';
import { calibrateHits } from '../hit';
import { Lab } from '../testing/harness';
import { measureGain, measureHit } from '../testing/measure';
import { TIERS, defaultItemTuning } from '../tuning';

const r2 = (v: number) => Math.round(v * 100) / 100;

export default function main([out]: string[]) {
  const T = defaultItemTuning();
  const res: Record<string, unknown> = {};
  for (const classId of CLASS_IDS) {
    const L = new Lab(1, { classId });
    const table = calibrateHits(T, L.race, 1);
    const tiers = Object.fromEntries(TIERS.map((t) => [t, { target: table[t].loss, measured: r2(measureHit(t, classId)), stun: r2(table[t].stun), frac: r2(table[t].frac) }]));
    res[classId] = { topSpeed: r2(L.race.topSpeed), boostGain: r2(measureGain('kopi_boost', { classId })), showtimeGain: r2(measureGain('showtime', { classId })), tiers };
  }
  const json = JSON.stringify(res, null, 1);
  if (out) writeFileSync(out, json); else console.log(json);
}
