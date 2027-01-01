// Contact of the skinned soles of the live cast over one walk cycle: how far sole vertices slide while they touch
// the ground, and how high the swinging foot clears it.
// node tools/eval/lib/node.mjs tools/characters/motion/sole.ts [out.json] [pack] [gait]
import { readFileSync, writeFileSync } from 'node:fs';
import { readPack } from '../../../scripts/assets/pack.mjs';
import { POSE_SIZE, PoseSolver } from '../../../src/characters/runtime/pose';
import { decodeAnyMesh } from '../../../src/characters/shared/codec';
import type { CharMesh } from '../../../src/characters/shared/format';
import { gaitRows } from '../../../src/world/crowds/people/anim';
import { bakeAnim } from '../../../src/world/crowds/people/clips';
import { cycleLength, GAITS, type GaitName } from '../../../src/world/crowds/people/gait';
import { qrot, type Q4, type V3 } from '../../../src/world/crowds/people/rig';

function skin(m: CharMesh, i: number, P: Float32Array): V3 {
  const v: V3 = [m.position[i * 3]!, m.position[i * 3 + 1]!, m.position[i * 3 + 2]!], o: V3 = [0, 0, 0];
  for (let k = 0; k < 4; k++) {
    const w = m.weights[i * 4 + k]! / 255; if (!w) continue;
    const b = m.joints[i * 4 + k]! * 8, r = qrot([P[b]!, P[b + 1]!, P[b + 2]!, P[b + 3]!], v);
    for (let c = 0; c < 3; c++) o[c] += w * (r[c]! + P[b + 4 + c]!);
  }
  return o;
}
const r1 = (x: number) => Math.round(x * 10) / 10;

export default async function main(args: string[]) {
  const pk = readPack(readFileSync(args[1] && args[1] !== '-' ? args[1] : 'public/__cursor/assets/characters/live.pack.bin'));
  const kind = (args[2] ?? 'walk') as GaitName, g = GAITS[kind], L = cycleLength(kind, 1.3, 1, 1), N = 80;
  const bank = bakeAnim(), solver = new PoseSolver(bank), A = new Float32Array(36);
  const poses = Array.from({ length: N + 1 }, (_, s) => { const P = new Float32Array(POSE_SIZE); gaitRows(bank, kind, (s % N) / N, L, A, 8); A[11] = 1; solver.solve(A, 0, P); return P; });
  const set = JSON.parse(pk.get('set.json').toString());
  const out: Record<string, unknown> = {};
  for (const c of set.characters) {
    const meshes: { m: CharMesh; ids: number[] }[] = [];
    for (const id of c.parts) {
      const part = set.parts.find((p: { id: string }) => p.id === id), f = part?.lods?.near?.mesh;
      if (!f) continue;
      const b = pk.get(f), m = await decodeAnyMesh(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
      const ids: number[] = [];
      for (let i = 0; i < m.count; i++) {
        if (m.position[i * 3 + 1]! > 0.12 || m.position[i * 3]! > 0) continue;
        let w = 0; for (let k = 0; k < 4; k++) if (m.joints[i * 4 + k]! >= 12 && m.joints[i * 4 + k]! <= 14) w += m.weights[i * 4 + k]!;
        if (w > 200) ids.push(i);
      }
      if (ids.length > 20) meshes.push({ m, ids });
    }
    if (!meshes.length) continue;
    let floor = 9, z0 = 9, z1 = -9, shin = 0, cnt = 0;
    for (const { m, ids } of meshes) for (const i of ids) {
      floor = Math.min(floor, m.position[i * 3 + 1]!); z0 = Math.min(z0, m.position[i * 3 + 2]!); z1 = Math.max(z1, m.position[i * 3 + 2]!);
    }
    const track: V3[][] = [];
    for (const { m, ids } of meshes) for (const i of ids) {
      if (m.position[i * 3 + 1]! > floor + 0.025) continue;
      for (let k = 0; k < 4; k++) if (m.joints[i * 4 + k] === 12) shin += m.weights[i * 4 + k]! / 255;
      cnt++;
      track.push(poses.map((P, s) => { const p = skin(m, i, P); return [p[0], p[1], p[2] - (L * s) / N] as V3; }));
    }
    // Slide of the vertices that rest on the ground through stance: the median over touching vertices.
    let stance = 0, low = 0, clear = 9, lowest = 9, skim = 0;
    const clearance: number[] = [];
    for (let s = 0; s < N; s++) {
      const ph = s / N, u = (ph - g.duty) / (1 - g.duty);
      let lo = 9; for (const t of track) lo = Math.min(lo, t[s]![1]);
      clearance.push(r1(lo * 1000)); lowest = Math.min(lowest, lo);
      const d: number[] = [];
      for (const t of track) if (t[s]![1] < floor + 0.006 && t[s + 1]![1] < floor + 0.006) d.push(Math.hypot(t[s + 1]![0] - t[s]![0], t[s + 1]![2] - t[s]![2]));
      d.sort((a, b) => a - b);
      const med = d.length ? d[d.length >> 1]! : 0;
      if (ph < g.duty - 1 / N) stance += med; else low += med;
      if (u > 0.3 && u < 0.7) clear = Math.min(clear, lo);
      if (u > 0.1 && u < 0.9 && lo < 0.01) skim += 1 / N / (1 - g.duty);
    }
    out[c.id] = { stanceSlideMm: r1(stance * 1000), swingSlideMm: r1(low * 1000), midSwingClearMm: r1(clear * 1000), skimPctOfSwing: r1(skim * 100), lowestMm: r1(lowest * 1000), floorMm: r1(floor * 1000), heelCm: r1(z1 * 100), toeCm: r1(-z0 * 100), shinWeightPct: r1((100 * shin) / Math.max(1, cnt)) };
    if (args[3]) console.log(c.id, clearance.filter((_, i) => i % 2 === 0).join(' '));
  }
  for (const [k, v] of Object.entries(out)) console.log(k.padEnd(12), JSON.stringify(v));
  if (args[0] && args[0] !== '-') writeFileSync(args[0], JSON.stringify(out, null, 1));
}
