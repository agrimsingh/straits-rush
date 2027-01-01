// Dumps frames of the commuter acts, with what they carry, for look.py. node tools/eval/lib/node.mjs tools/characters/it/commuters/acts.ts <set dir> out.json [phase] [ids]
import fs from 'node:fs';
import path from 'node:path';
import { COMMUTE, commuteAct, type CommuteName } from '../../../../src/characters/it/commuters/acts';
import { Commuters } from '../../../../src/characters/it/commuters/dress';
import { commuterProps } from '../../../../src/characters/it/commuters/props';
import { decode, type Manifest } from '../../../../src/characters/it/pedfit/format';
import { tailor } from '../../../../src/characters/it/pedfit/posture';
import { props } from '../../../../src/characters/it/pedfit/props';
import { rnd } from '../../../../src/characters/it/pedfit/scenes';

const i = process.argv.findIndex((a) => a.endsWith('.json')), dir = process.argv[i - 1]!, phase = +(process.argv[i + 1] ?? 0.2), ids = (process.argv[i + 2] ?? 'busy01,ped10').split(',');
const man: Manifest = JSON.parse(fs.readFileSync(path.join(dir, 'pedfit.json'), 'utf8')), bin = fs.readFileSync(path.join(dir, 'pedfit.bin'));
const geo = await decode(man, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
tailor(man, geo);
let t0 = performance.now();
const C = new Commuters(man.people, geo), mine = commuterProps(C.trunks);
console.log(`${C.trunks.filter(Boolean).length} bodies fitted in ${(performance.now() - t0).toFixed(0)} ms, ${mine.reduce((a, [, m]) => a + m.ao.length, 0)} prop vertices`);
const meshes = new Map<string, unknown>([...props(), ...mine]);
const out: unknown[] = [], P = new Float32Array(22 * 8), tuck = [0, 0];
t0 = 0;
for (const n of Object.keys(COMMUTE) as CommuteName[]) {
  const a = commuteAct(n), id = a.carry === 'handbag' ? ids[1] ?? ids[0]! : ids[0]!, body = man.people.findIndex((p) => p.id === id);
  const s = performance.now(), c = C.make(n, false, 5, body, 0.45); t0 += performance.now() - s;
  // Undo the per-person clock so that `phase` is what shows.
  const want = phase * a.dur, time = a.sync ? want : (want + a.dur * 4 - rnd(5, 78) * 20) / (0.9 + 0.2 * rnd(5, 77));
  C.pose(c, time, P, tuck);
  out.push({ n, id, seat: !!a.seat, F: Array.from({ length: 22 }, (_, k) => Array.from(P.subarray(k * 8, k * 8 + 8))), props: [c.right, c.left, c.worn?.name, c.worn?.straps].filter((q) => q && meshes.has(q)), l: c.tintL, r: c.tintR });
}
console.log(`${out.length} acts baked in ${t0.toFixed(0)} ms`);
fs.writeFileSync(process.argv[i]!, JSON.stringify({ out, meshes: Object.fromEntries(meshes) }));
process.exit(0);
