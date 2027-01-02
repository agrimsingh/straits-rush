// CPU copies of streamed building tiles.
import type * as THREE from 'three';
import type { MeshData } from '../../../world/buildings/core/sink';
import { countShed, emptyLike, shedAttribute, shedBuildings } from './shed';

type Attrs = [string, THREE.BufferAttribute][];
const FIELD = { bUv: 'uv', bTint: 'tint', bKind: 'kind', bSlot: 'slot' } as const;

function shed(d: MeshData, a: THREE.BufferAttribute, f: 'uv' | 'tint' | 'kind' | 'slot') {
  // The tile's closures keep `d`, so it lets go too.
  shedAttribute(a, 'tile vertices', () => { (d as unknown as Record<string, THREE.TypedArray>)[f] = emptyLike(d[f]); });
}

/** After a streamed tile took its data. Positions, normals and indices stay for the code that reads them. */
export function shedTile(d: MeshData, attrs: Attrs, owned: boolean) {
  if (!owned || !shedBuildings()) return;
  countShed('tile build data', d.facades.byteLength + d.cutIdx.byteLength);
  d.facades = emptyLike(d.facades); d.cutIdx = emptyLike(d.cutIdx);
  for (const [n, a] of attrs) {
    const f = FIELD[n as keyof typeof FIELD];
    if (f && (f !== 'uv' || !d.texts.length)) shed(d, a, f);
  }
}

/** Once lettering has written its final UVs. */
export function shedTileUv(d: MeshData, a: THREE.BufferAttribute, owned: boolean) {
  if (owned && shedBuildings()) shed(d, a, 'uv');
}

/** A copy of just the vertices that cards drawn later need, with the cards renumbered. */
export function keepCardVertices<C extends { v: number }>(d: MeshData, cards: C[]): [MeshData, C[]] {
  if (!shedBuildings()) return [d, cards];
  const n = cards.length * 4, pos = new Float32Array(n * 3), nrm = new Int8Array(n * 4), uv = new Float32Array(n * 2);
  const out = cards.map((c, i) => {
    pos.set(d.pos.subarray(c.v * 3, c.v * 3 + 12), i * 12);
    nrm.set(d.nrm.subarray(c.v * 4, c.v * 4 + 16), i * 16);
    uv.set(d.uv.subarray(c.v * 2, c.v * 2 + 8), i * 8);
    return { ...c, v: i * 4 };
  });
  return [{ pos, nrm, uv } as MeshData, out];
}
