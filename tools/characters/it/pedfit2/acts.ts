// Dumps frames of the candid acts for ../pedfit/look.py. node tools/eval/lib/node.mjs tools/characters/it/pedfit2/acts.ts out.json [phase]
import { writeFileSync } from 'node:fs';
import { ACTS, bake, CARRY, carry, sample, type ActName, type CarryName } from '../../../../src/characters/it/pedfit/acts';
import { props } from '../../../../src/characters/it/pedfit/props';

const i = process.argv.findIndex((a) => a.endsWith('.json')), phase = +(process.argv[i + 1] ?? 0.3);
const out: Record<string, number[][]> = {}, P = new Float32Array(22 * 8), tuck = [0, 0];
const dump = () => Array.from({ length: 19 }, (_, b) => Array.from(P.subarray(b * 8, b * 8 + 8)));
const t0 = performance.now();
for (const n of Object.keys(ACTS) as ActName[]) { const b = bake(n, false, 0.35, 0.4); sample(b, phase * b.act.dur, P, tuck); out[n] = dump(); }
console.log(`${Object.keys(out).length} acts baked in ${(performance.now() - t0).toFixed(0)} ms`);
for (const c of Object.keys(CARRY) as CarryName[]) { const b = bake('gaze'); sample(b, 1, P, tuck); carry(c, P); out['carry-' + c] = dump(); }
writeFileSync(process.argv[i]!, JSON.stringify(out));
console.log(Object.keys(out).join(','));
console.log(props().map(([n, m]) => `${n}:${m.index.length / 3}`).join(' '));
process.exit(0);
