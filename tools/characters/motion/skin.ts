// How much of the walk's pelvis and chest yaw reaches the skinned surface of baked characters.
// node tools/eval/lib/node.mjs tools/characters/motion/skin.ts <set folder> [out.json] [lod]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { newDrive, POSE_SIZE, PoseSolver } from '../../../src/characters/runtime/pose';
import { decodeAnyMesh } from '../../../src/characters/shared/codec';
import type { CharMesh } from '../../../src/characters/shared/format';
import { gaitRows } from '../../../src/world/crowds/people/anim';
import { bakeAnim } from '../../../src/world/crowds/people/clips';
import { qrot, type Q4, type V3 } from '../../../src/world/crowds/people/rig';

const deg = (r: number) => Math.round((r * 1800) / Math.PI) / 10;
const NAMES: Record<number, string> = { 0: 'pelvis', 1: 'spine', 2: 'chest', 3: 'neck', 4: 'head', 5: 'arm', 8: 'arm', 11: 'thigh', 15: 'thigh', 22: 'clav', 23: 'clav', 35: 'hair' };
const BANDS: [string, number, number, number][] = [['hips', 0.9, 0.98, 0.2], ['waist', 1.05, 1.12, 0.16], ['chest', 1.24, 1.32, 0.13], ['shoulders', 1.36, 1.42, 0.16]];

function skin(m: CharMesh, i: number, P: Float32Array): V3 {
  const v: V3 = [m.position[i * 3]!, m.position[i * 3 + 1]!, m.position[i * 3 + 2]!], o: V3 = [0, 0, 0];
  for (let k = 0; k < 4; k++) {
    const w = m.weights[i * 4 + k]! / 255; if (!w) continue;
    const b = m.joints[i * 4 + k]! * 8, r = qrot([P[b]!, P[b + 1]!, P[b + 2]!, P[b + 3]!], v);
    for (let c = 0; c < 3; c++) o[c] += w * (r[c]! + P[b + 4 + c]!);
  }
  return o;
}
/** Best-fit yaw of the posed points against their bind positions. */
function fitYaw(m: CharMesh, ids: number[], P: Float32Array) {
  const A = ids.map((i) => [m.position[i * 3]!, m.position[i * 3 + 2]!]), B = ids.map((i) => { const p = skin(m, i, P); return [p[0], p[2]]; });
  const mean = (L: number[][], c: number) => L.reduce((s, p) => s + p[c]!, 0) / L.length;
  const ax = mean(A, 0), az = mean(A, 1), bx = mean(B, 0), bz = mean(B, 1);
  let d = 0, x = 0;
  A.forEach((a, i) => { const u = a[0]! - ax, w = a[1]! - az, p = B[i]![0]! - bx, q = B[i]![1]! - bz; d += u * p + w * q; x += w * p - u * q; });
  return Math.atan2(x, d);
}

export default async function main(args: string[]) {
  const dir = args[0]!, bank = bakeAnim(), solver = new PoseSolver(bank), P = new Float32Array(POSE_SIZE), A = new Float32Array(36);
  const set = JSON.parse(readFileSync(join(dir, 'set.json'), 'utf8'));
  const out: Record<string, unknown> = {};
  for (const c of set.characters) {
    const f = readFileSync(join(dir, `${c.id}_${args[2] ?? 'near'}.bin`));
    const m = await decodeAnyMesh(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer);
    const bands = BANDS.map(([name, y0, y1, xm]) => {
      const ids: number[] = [], mix: Record<string, number> = {};
      for (let i = 0; i < m.count; i++) {
        const x = m.position[i * 3]!, y = m.position[i * 3 + 1]!;
        if (y < y0 || y > y1 || Math.abs(x) > xm) continue;
        // Leave out the arms, which hang beside the torso in the bind pose.
        let arm = 0; for (let k = 0; k < 4; k++) { const j = m.joints[i * 4 + k]!; if ((j >= 5 && j <= 10) || (j >= 24 && j <= 29)) arm += m.weights[i * 4 + k]!; }
        if (arm > 60) continue;
        ids.push(i);
        for (let k = 0; k < 4; k++) { const w = m.weights[i * 4 + k]!; if (w) { const n = NAMES[m.joints[i * 4 + k]!] ?? 'other'; mix[n] = (mix[n] ?? 0) + w / 255; } }
      }
      return { name, ids, mix: Object.fromEntries(Object.entries(mix).map(([k, v]) => [k, Math.round((v / ids.length) * 100)]).filter(([, v]) => (v as number) > 1)) };
    });
    const yaw: Record<string, number[]> = {};
    for (let s = 0; s < 20; s++) {
      gaitRows(bank, 'walk', s / 20, 1.44, A, 8); A[11] = 1;
      solver.solve(A, 0, P); solver.helpers(P, 0x3fff, newDrive());
      for (const [n, b] of [['bonePelvis', 0], ['boneSpine', 1], ['boneChest', 2]] as const) { const f = qrot([P[b * 8]!, P[b * 8 + 1]!, P[b * 8 + 2]!, P[b * 8 + 3]!], [0, 0, -1]); (yaw[n] ??= []).push(Math.atan2(-f[0], -f[2])); }
      for (const b of bands) (yaw[b.name] ??= []).push(fitYaw(m, b.ids, P));
    }
    const range = Object.fromEntries(Object.entries(yaw).map(([k, v]) => [k, deg(Math.max(...v) - Math.min(...v))]));
    const rel = (a: string, b: string) => deg(Math.max(...yaw[a]!.map((v, i) => Math.abs(v - yaw[b]![i]!))));
    let clav = 0; for (let i = 0; i < m.count * 4; i++) if ((m.joints[i] === 22 || m.joints[i] === 23) && m.weights[i]! > 25) clav++;
    out[c.id] = { yawRange: range, maxTwistBones: rel('boneChest', 'bonePelvis'), maxTwistSkin: rel('chest', 'hips'), clavicleVerts: clav, weights: Object.fromEntries(bands.map((b) => [b.name, b.mix])) };
  }
  console.log(JSON.stringify(out, null, 1));
  if (args[1]) writeFileSync(args[1], JSON.stringify(out, null, 1));
}
