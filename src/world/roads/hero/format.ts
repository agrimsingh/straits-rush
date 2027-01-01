// Reader for the packed models written by tools/build.py.

export interface HeroMesh {
  pos: Float32Array; uv: Float32Array;
  /** normal xyz and texture layer */
  nrm: Int8Array;
  /** sRGB tint and baked occlusion */
  col: Uint8Array;
  /** roughness offset, metalness, glow */
  mat: Uint8Array;
  idx: Uint16Array;
}
export type HeroModels = Record<string, HeroMesh[]>;

export function parseModels(buf: ArrayBuffer): HeroModels {
  const n = new DataView(buf).getUint32(0, true), base = 4 + n;
  const index = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Record<string, { v: number; i: number; o: number }[]>;
  const out: HeroModels = {};
  for (const [k, lods] of Object.entries(index)) out[k] = lods.map(({ v, i, o }) => {
    let p = base + o;
    const take = (len: number) => { const at = p; p += len; return at; };
    return {
      pos: new Float32Array(buf, take(v * 12), v * 3), uv: new Float32Array(buf, take(v * 8), v * 2),
      nrm: new Int8Array(buf, take(v * 4), v * 4), col: new Uint8Array(buf, take(v * 4), v * 4),
      mat: new Uint8Array(buf, take(v * 4), v * 4), idx: new Uint16Array(buf, take(i * 2), i),
    };
  });
  return out;
}
