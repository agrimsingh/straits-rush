// Per-chunk detail inside LOD0 tiles. Pure, so packing runs in the tile workers.
import type { Quality } from '../kit/layer';
import { mergeMeshes, type MeshData } from '../kit/mesh';

export const CHUNK = 64;
/** ints per chunk record: x, z, kind, nearStart, nearCount, farStart, farCount */
export const REC = 7;
export const DETAIL = 0, SWAP = 1, KERB = 2;

export interface DetailBudget {
  /** metres to the chunk edge within which ':near' detail draws */
  detail: number;
  /** metres within which ':close' draws instead of ':far' */
  swap: number;
  /** metres within which ':kerb:close' draws instead of ':kerb:far'; kerb joints only read up close */
  kerb: number;
  /** props with at least this many triangles swap automatically; Infinity disables it */
  autoTris: number;
  /** props shorter than this cast no shadow */
  shadowMin: number;
}

export const DETAIL_BUDGET: Record<Quality, DetailBudget> = {
  low: { detail: 60, swap: 50, kerb: 12, autoTris: 60, shadowMin: 6 },
  medium: { detail: 70, swap: 56, kerb: 16, autoTris: 60, shadowMin: 6 },
  high: { detail: 130, swap: 130, kerb: 40, autoTris: 150, shadowMin: 0 },
  ultra: { detail: 160, swap: Infinity, kerb: 64, autoTris: Infinity, shadowMin: 0 },
};

/** One mesh whose index list is [always | per chunk near and far ranges]. */
export interface ChunkedMesh { channel: string; shadow: boolean; data: MeshData; fixed: number; table: Float64Array }

/** Split a channel name into its base and chunk role. */
export function chunkRole(ch: string): { base: string; role: 'near' | 'close' | 'far' } | null {
  const m = /^(.*):(near|close|far)$/.exec(ch);
  return m ? { base: m[1], role: m[2] as 'near' | 'close' | 'far' } : null;
}

function bucket(m: MeshData, x0: number, z0: number, into: Map<number, number[]>, off: number) {
  const P = m.position, I = m.index;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const i = Math.max(0, Math.min(3, Math.floor(((P[a] + P[b] + P[c]) / 3 - x0) / CHUNK)));
    const j = Math.max(0, Math.min(3, Math.floor(((P[a + 2] + P[b + 2] + P[c + 2]) / 3 - z0) / CHUNK)));
    let l = into.get(j * 4 + i);
    if (!l) into.set(j * 4 + i, (l = []));
    l.push(I[t] + off, I[t + 1] + off, I[t + 2] + off);
  }
}

/** Pack an always-drawn mesh and chunked near/far meshes into one. */
export function packChunks(channel: string, shadow: boolean, x0: number, z0: number, fixed: MeshData | undefined, parts: { kind: number; near?: MeshData; far?: MeshData }[]): ChunkedMesh {
  const list: MeshData[] = fixed ? [fixed] : [];
  let v = fixed ? fixed.position.length / 3 : 0;
  const groups = parts.map((p) => {
    const near = new Map<number, number[]>(), far = new Map<number, number[]>();
    for (const [m, into] of [[p.near, near], [p.far, far]] as const) if (m) { bucket(m, x0, z0, into, v); list.push(m); v += m.position.length / 3; }
    return { kind: p.kind, near, far };
  });
  const data = mergeMeshes(list), index = new Uint32Array(data.index.length), table: number[] = [];
  let n = fixed?.index.length ?? 0;
  if (fixed) index.set(fixed.index);
  const put = (l?: number[]) => { const s = n; if (l) { index.set(l, n); n += l.length; } table.push(s, n - s); };
  for (const g of groups) for (let k = 0; k < 16; k++) {
    if (!g.near.has(k) && !g.far.has(k)) continue;
    table.push(x0 + ((k % 4) + 0.5) * CHUNK, z0 + (Math.floor(k / 4) + 0.5) * CHUNK, g.kind);
    put(g.near.get(k)); put(g.far.get(k));
  }
  return { channel, shadow, data: { ...data, index }, fixed: fixed?.index.length ?? 0, table: Float64Array.from(table) };
}
