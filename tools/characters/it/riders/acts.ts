// Dumps frames of the riders' acts for ../commuters/look.py. node tools/eval/lib/node.mjs tools/characters/it/riders/acts.ts out.json [phase] [id]
import fs from 'node:fs';
import { hold, sample } from '../../../../src/characters/it/pedfit/acts';
import { props } from '../../../../src/characters/it/pedfit/props';
import { bakeRide, ride, RIDES, type RideName } from '../../../../src/characters/it/riders/acts';

const i = process.argv.findIndex((a) => a.endsWith('.json')), phase = +(process.argv[i + 1] ?? 0.25), id = process.argv[i + 2] ?? 'ped37';
const out: unknown[] = [], P = new Float32Array(22 * 8), tuck = [0, 0], t0 = performance.now();
for (const n of Object.keys(RIDES) as RideName[]) {
  const a = ride(n);
  sample(bakeRide(n, false), phase * a.dur, P, tuck);
  hold(P, a.right, a.left);
  out.push({ n, id, seat: !!a.seat, F: Array.from({ length: 22 }, (_, k) => Array.from(P.subarray(k * 8, k * 8 + 8))), props: a.right ? [a.right.startsWith('phone') ? 'handset' : a.right] : [], l: 0x333333, r: 0x333333 });
}
console.log(`${out.length} acts baked in ${(performance.now() - t0).toFixed(0)} ms`);
fs.writeFileSync(process.argv[i]!, JSON.stringify({ out, meshes: Object.fromEntries(props()) }));
process.exit(0);
