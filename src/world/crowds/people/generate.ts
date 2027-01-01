import { DataUtils } from 'three';
import { AW, bakeAnim, type AnimBank } from './clips';
import { bakeAtlas } from './atlas';
import { buildMesh, type MeshData } from './mesh';

export interface Generated { anim: AnimBank; meshes: MeshData[]; detail: Uint8Array; ms: number }

export function generate(): Generated {
  const t = performance.now();
  const anim = bakeAnim();
  anim.atlas = new Uint16Array(AW * 8 * anim.rows);
  const W = AW * 4;
  for (let y = 0; y < anim.rows; y++) for (let k = 0; k < W; k++) {
    anim.atlas[y * W * 2 + k] = DataUtils.toHalfFloat(anim.quats[y * W + k]!);
    anim.atlas[y * W * 2 + W + k] = DataUtils.toHalfFloat(anim.trans[y * W + k]!);
  }
  anim.quats = anim.trans = new Float32Array(0);
  const meshes = [0, 1, 2, 3].map(buildMesh);
  return { anim, meshes, detail: bakeAtlas(), ms: performance.now() - t };
}
