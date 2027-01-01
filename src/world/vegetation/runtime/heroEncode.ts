/** Offline encoder for the compact model format read by heroPack.ts. */
import { MeshoptEncoder } from 'meshoptimizer';
import type { PlantModel } from '../core/model';
import { bytes, MAGIC, pad, STRIDE, type PartHead } from './heroPack';

const q16 = (v: number, lo: number, span: number) => Math.max(0, Math.min(65535, Math.round(((v - lo) / span) * 65535)));

export async function packHero(m: PlantModel): Promise<Uint8Array> {
  await MeshoptEncoder.ready;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  m.lods.forEach((l, lod) => { for (const { atlas, geometry: g } of l.parts) for (let i = 0; i < g.vertexCount * 3; i++) {
    const k = i % 3, v = g.position[i];
    // One bad value would poison the bounds and collapse every vertex.
    if (!Number.isFinite(v)) throw new Error(`packHero: ${m.species}-${m.variant} LOD${lod} ${atlas} has position ${v} at vertex ${Math.floor(i / 3)}`);
    lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v);
  } });
  const span = lo.map((v, k) => Math.max(hi[k] - v, 1e-3));
  const chunks: Uint8Array[] = [];
  let off = 0;
  const put = (c: Uint8Array): [number, number] => { const o = off; chunks.push(c.slice()); off += pad(c.length); return [o, c.length]; };
  const lods = m.lods.map((l) => l.parts.filter((p) => p.geometry.vertexCount && p.geometry.index.length).map(({ atlas, geometry: g }): PartHead => {
    const n = g.vertexCount;
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (let i = 0; i < n; i++) { const u = g.uv[i * 2], v = g.uv[i * 2 + 1]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const uv: PartHead['uv'] = [u0, v0, Math.max(u1 - u0, 1e-4), Math.max(v1 - v0, 1e-4)];
    const buf = new Uint8Array(n * STRIDE), dv = new DataView(buf.buffer);
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE;
      for (let k = 0; k < 3; k++) {
        dv.setUint16(o + k * 2, q16(g.position[i * 3 + k], lo[k], span[k]), true);
        dv.setInt8(o + 12 + k, Math.round(Math.max(-1, Math.min(1, g.normal[i * 3 + k])) * 127));
      }
      dv.setUint16(o + 8, q16(g.uv[i * 2], uv[0], uv[2]), true);
      dv.setUint16(o + 10, q16(g.uv[i * 2 + 1], uv[1], uv[3]), true);
      buf.set(g.tint.subarray(i * 4, i * 4 + 4), o + 16);
      buf.set(g.wind.subarray(i * 4, i * 4 + 4), o + 20);
    }
    const idx = Uint32Array.from(g.index);
    return { atlas, n, ni: idx.length, uv, v: put(MeshoptEncoder.encodeVertexBuffer(buf, n, STRIDE)), i: put(MeshoptEncoder.encodeIndexBuffer(bytes(idx), idx.length, 4)) };
  }));
  const json = new TextEncoder().encode(JSON.stringify({ ...m, lo, span, lods }));
  const start = 8 + pad(json.length), out = new Uint8Array(start + off), dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, json.length, true);
  out.set(json, 8);
  let o = start;
  for (const c of chunks) { out.set(c, o); o += pad(c.length); }
  return out;
}

