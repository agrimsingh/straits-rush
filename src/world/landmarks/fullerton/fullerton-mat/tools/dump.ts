// Dumps One Fullerton's road-side triangles and fixtures for the offline elevation bake.
// node tools/eval/lib/node.mjs src/world/landmarks/fullerton/fullerton-mat/tools/dump.ts OUT
import fs from 'node:fs';
import * as THREE from 'three';
import { MeshBuilder } from '../../../_kit/kit';
import { inFrame, oneF } from '../../plan';
import { mats } from '../../one/mats';
import { oneFullerton, oneLights } from '../../one/one';

export default function (args: string[]) {
  const b = new MeshBuilder(0, 'one');
  oneFullerton(b);
  const root = b.finish();
  const names = new Map<number, string>();
  for (const [k, v] of Object.entries(mats(0))) (Array.isArray(v) ? v : [v]).forEach((s, i) => names.set(s.index, Array.isArray(v) ? k + i : k));
  const list = [...new Set(names.values())];
  const out: number[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
    const g = m.geometry, P = g.attributes.position, I = g.attributes.lmInfo, idx = g.index!;
    for (let t = 0; t < idx.count; t += 3) {
      const row: number[] = [];
      let keep = false;
      for (let k = 0; k < 3; k++) {
        const i = idx.getX(t + k), [s, d] = inFrame(oneF, [P.getX(i), P.getZ(i)]);
        row.push(s, P.getY(i), d);
        if (d < -6) keep = true;
      }
      if (keep) out.push(...row, list.indexOf(names.get(I.getX(idx.getX(t)))!));
    }
  });
  fs.writeFileSync(args[0] + '.bin', new Float32Array(out));
  const lights = oneLights(0).filter((l) => l.type !== 'strip').map((l: any) => { const [s, d] = inFrame(oneF, [l.pos[0], l.pos[2]]); return { type: l.type, s, y: l.pos[1], o: d, i: l.intensity, reach: l.reach }; });
  fs.writeFileSync(args[0] + '.json', JSON.stringify({ list, lights }));
  console.log(out.length / 10, lights.length);
}
