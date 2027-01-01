// Dumps frames of the tai chi forms and stretches for ../pedfit/look.py. node tools/eval/lib/node.mjs tools/characters/it/parks/forms.ts out.json
import { writeFileSync } from 'node:fs';
import { sample } from '../../../../src/characters/it/pedfit/acts';
import { form, FORMS, stride, type FormName } from '../../../../src/characters/it/parks/forms';

const out: Record<string, number[][]> = {}, P = new Float32Array(22 * 8), tuck = [0, 0];
const dump = () => Array.from({ length: 19 }, (_, b) => Array.from(P.subarray(b * 8, b * 8 + 8)));
for (const n of Object.keys(FORMS) as FormName[]) for (const u of [0, 0.25, 0.5, 0.75]) { const b = form(n); sample(b, u * b.act.dur, P, tuck); out[`${n}${u * 100}`] = dump(); }
for (const u of [0.1, 0.35]) { sample(stride(2.9, 1).baked, u, P, tuck); out[`run${u * 100}`] = dump(); }
writeFileSync(process.argv.find((a) => a.endsWith('.json'))!, JSON.stringify(out));
console.log(Object.keys(out).join(','));
process.exit(0);
