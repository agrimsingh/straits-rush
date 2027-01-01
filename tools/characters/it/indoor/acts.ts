// Dumps frames of the indoor acts for ../pedfit/look.py. node tools/eval/lib/node.mjs tools/characters/it/indoor/acts.ts out.json [phase]
import { writeFileSync } from 'node:fs';
import { bake, carry, INDOOR, type ActName, type CarryName } from '../../../../src/characters/it/indoor/acts';
import { things } from '../../../../src/characters/it/indoor/props';
import { sample } from '../../../../src/characters/it/pedfit/acts';

const i = process.argv.findIndex((a) => a.endsWith('.json')), phase = +(process.argv[i + 1] ?? 0.35);
const out: Record<string, number[][]> = {}, P = new Float32Array(22 * 8), tuck = [0, 0];
const dump = () => Array.from({ length: 19 }, (_, b) => Array.from(P.subarray(b * 8, b * 8 + 8)));
const t0 = performance.now();
for (const n of Object.keys(INDOOR) as ActName[]) { const b = bake(n); sample(b, phase * b.act.dur, P, tuck); out[n] = dump(); }
console.log(`${Object.keys(out).length} acts baked in ${(performance.now() - t0).toFixed(0)} ms`);
for (const c of [['bagL', 'bagR'], ['backL', 'backR'], ['frontL', 'frontR'], ['holdL', 'holdR'], ['parcelL', 'parcelR'], ['strapL', 'cup']] as CarryName[][]) { sample(bake('guard'), 1, P, tuck); for (const k of c) carry(k, P); out['carry-' + c[0]] = dump(); }
writeFileSync(process.argv[i]!, JSON.stringify(out));
console.log(Object.keys(out).join(','));
console.log(things().map(([n, m]) => `${n}:${m.index.length / 3}`).join(' '));
process.exit(0);
