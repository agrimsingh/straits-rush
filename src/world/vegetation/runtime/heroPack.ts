/**
 * Compact baked plant models: quantised attributes in meshopt streams.
 * Positions keep 16 bits per axis over the model bounds, UVs 16 bits over each part's range.
 * `packHero` in heroEncode.ts is for offline tools; the runtime reads both this and core/pack.ts.
 */
import { MeshoptDecoder } from 'meshoptimizer';
import type { PlantGeometry, PlantModel } from '../core/model';
import { unpackModel } from '../core/pack';

export const MAGIC = 0x31485647;
export const STRIDE = 24;
export const pad = (n: number) => (n + 3) & ~3;

export interface PartHead { atlas: string; n: number; ni: number; uv: [number, number, number, number]; v: [number, number]; i: [number, number] }

export const bytes = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

/** Read a baked model in either format. */
export async function readModel(buf: ArrayBuffer): Promise<PlantModel> {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== MAGIC) return unpackModel(buf);
  await MeshoptDecoder.ready;
  const jl = dv.getUint32(4, true), start = 8 + pad(jl);
  const { lo, span, lods, ...head } = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl)));
  head.lods = (lods as PartHead[][]).map((parts) => ({
    parts: parts.map((p) => {
      const n = p.n, raw = new Uint8Array(n * STRIDE), idx = new Uint32Array(p.ni);
      MeshoptDecoder.decodeVertexBuffer(raw, n, STRIDE, new Uint8Array(buf, start + p.v[0], p.v[1]));
      MeshoptDecoder.decodeIndexBuffer(bytes(idx), p.ni, 4, new Uint8Array(buf, start + p.i[0], p.i[1]));
      const d = new DataView(raw.buffer);
      const g: PlantGeometry = { vertexCount: n, position: new Float32Array(n * 3), normal: new Float32Array(n * 3), uv: new Float32Array(n * 2), tint: new Uint8Array(n * 4), wind: new Uint8Array(n * 4), index: n > 65535 ? idx : Uint16Array.from(idx) };
      for (let i = 0; i < n; i++) {
        const o = i * STRIDE;
        for (let k = 0; k < 3; k++) {
          g.position[i * 3 + k] = lo[k] + (d.getUint16(o + k * 2, true) / 65535) * span[k];
          g.normal[i * 3 + k] = d.getInt8(o + 12 + k) / 127;
        }
        g.uv[i * 2] = p.uv[0] + (d.getUint16(o + 8, true) / 65535) * p.uv[2];
        g.uv[i * 2 + 1] = p.uv[1] + (d.getUint16(o + 10, true) / 65535) * p.uv[3];
        for (let k = 0; k < 4; k++) { g.tint[i * 4 + k] = raw[o + 16 + k]; g.wind[i * 4 + k] = raw[o + 20 + k]; }
      }
      return { atlas: p.atlas, geometry: g };
    }),
  }));
  return head as PlantModel;
}
