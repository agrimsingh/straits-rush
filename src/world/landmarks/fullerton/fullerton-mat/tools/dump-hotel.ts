// Dumps the hotel's east front, with its high-tier detail, for the offline relief bake.
// node tools/eval/lib/node.mjs src/world/landmarks/fullerton/fullerton-mat/tools/dump-hotel.ts OUT
import fs from 'node:fs';
import * as THREE from 'three';
import { MeshBuilder } from '../../../_kit/kit';
import { bodyDetail, bodyUltra } from '../../body/detail';
import { body } from '../../body/hotel';
import { K } from '../../body/palette';
import { eastF, inFrame } from '../../plan';
import { roofDetail } from '../../roof/detail';
import { facade } from '../../roof/facade';
import { lower } from '../../roof/lower';
import { R } from '../../roof/mat';

export default function (args: string[]) {
  const b = new MeshBuilder(0, 'hotel');
  body(b); bodyDetail(b); bodyUltra(b); lower(b); facade(b); roofDetail(b);
  const root = b.finish();
  const names = new Map<number, string>();
  for (const [k, v] of Object.entries(K)) names.set(v.index, 'b.' + k);
  for (const [k, v] of Object.entries(R)) names.set(v.index, 'r.' + k);
  const list = [...new Set(names.values()), 'other'];
  const out: number[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
    const g = m.geometry, P = g.attributes.position, I = g.attributes.lmInfo, idx = g.index;
    if (!I || !idx) return;
    for (let t = 0; t < idx.count; t += 3) {
      const row: number[] = [];
      let keep = true;
      for (let k = 0; k < 3; k++) {
        const i = idx.getX(t + k), [s, d] = inFrame(eastF, [P.getX(i), P.getZ(i)]);
        row.push(s, P.getY(i), d);
        if (d < -14 || d > 2.5) keep = false;
      }
      if (keep) out.push(...row, list.indexOf(names.get(I.getX(idx.getX(t))) ?? 'other'));
    }
  });
  fs.writeFileSync(args[0] + '.bin', new Float32Array(out));
  fs.writeFileSync(args[0] + '.json', JSON.stringify({ list }));
  console.log(out.length / 10);
}
