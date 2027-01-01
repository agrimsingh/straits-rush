// Reads the container written by tools/build.py: three LODs and four baked maps in one file.
export type MapName = 'albedo' | 'normal' | 'data' | 'emit';
export interface PackHead {
  origin: [number, number, number]; lo: number[]; ext: number[]; emax: number; solids: number; density: number;
  lods: { nv: number; ni: number; off: number; wide: boolean }[];
  blobs: Record<MapName | 'geo', [number, number]>;
}
export interface LodData { pos: Float32Array; nrm: Int8Array; uv: Uint16Array; aux: Uint8Array; idx: Uint16Array | Uint32Array }

export function readPack(buf: ArrayBuffer) {
  const dv = new DataView(buf);
  if (buf.byteLength < 8 || dv.getUint32(0, true) !== 0x3142544e) throw new Error('not an ntuc-b pack');
  const n = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))) as PackHead;
  const blob = (k: MapName | 'geo') => { const [o, l] = head.blobs[k]; return buf.slice(8 + n + o, 8 + n + o + l); };
  return { head, blob };
}

export async function inflate(buf: ArrayBuffer): Promise<ArrayBuffer> {
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
}

export function readLods(head: PackHead, geo: ArrayBuffer): LodData[] {
  const pad = (b: number) => (b + 3) & ~3;
  return head.lods.map(({ nv, ni, off, wide }) => {
    let o = off;
    const q = new Uint16Array(geo, o, nv * 4); o += nv * 8;
    const nrm = new Int8Array(geo, o, nv * 4); o += nv * 4;
    const uv = new Uint16Array(geo, o, nv * 2); o += nv * 4;
    const aux = new Uint8Array(geo, o, nv * 4); o += nv * 4;
    const idx = wide ? new Uint32Array(geo, o, ni) : new Uint16Array(geo, o, ni); o += pad(ni * (wide ? 4 : 2));
    if (o > geo.byteLength + 3) throw new Error('truncated ntuc-b pack');
    const pos = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) for (let a = 0; a < 3; a++) pos[i * 3 + a] = head.lo[a] + (q[i * 4 + a] / 65535) * head.ext[a];
    return { pos, nrm, uv, aux, idx };
  });
}

/** Metres from the tower's centre at which each LOD ends, at medium. */
export const LOD_END = [230, 760];
export function pickLod(d: number, prev: number, scale = 1, low = false): number {
  let l = 0;
  while (l < LOD_END.length && d > LOD_END[l] * scale * (prev >= 0 && prev <= l ? 1.08 : 1)) l++;
  return low ? Math.max(1, l) : l;
}
