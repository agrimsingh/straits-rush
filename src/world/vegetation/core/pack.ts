import type { PlantGeometry, PlantModel } from './model';

const KEYS = ['position', 'normal', 'uv', 'tint', 'wind', 'index'] as const;
const pad = (n: number) => (n + 3) & ~3;

/** Serialize a model to a compact binary. */
export function packModel(m: PlantModel): Uint8Array {
  const chunks: Uint8Array[] = [];
  let off = 0;
  const put = (a: ArrayBufferView) => {
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const o = off;
    chunks.push(b); off += pad(b.length);
    return [o, b.length];
  };
  const head = {
    ...m,
    lods: m.lods.map((l) => ({
      parts: l.parts.map(({ atlas, geometry: g }) => ({
        atlas, vertexCount: g.vertexCount, i32: g.index instanceof Uint32Array,
        bufs: KEYS.map((k) => put(g[k])),
      })),
    })),
  };
  const json = new TextEncoder().encode(JSON.stringify(head));
  const start = 8 + pad(json.length);
  const out = new Uint8Array(start + off);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x31564547, true);
  dv.setUint32(4, json.length, true);
  out.set(json, 8);
  let o = start;
  for (const c of chunks) { out.set(c, o); o += pad(c.length); }
  return out;
}

export function unpackModel(buf: ArrayBuffer): PlantModel {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x31564547) throw new Error('bad plant model');
  const jl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl)));
  const start = 8 + pad(jl);
  head.lods = head.lods.map((l: { parts: { atlas: string; vertexCount: number; i32: boolean; bufs: [number, number][] }[] }) => ({
    parts: l.parts.map((p) => {
      const r = (i: number): [ArrayBuffer, number, number] => [buf, start + p.bufs[i][0], p.bufs[i][1]];
      const f = (i: number) => { const [b, o, n] = r(i); return new Float32Array(b, o, n / 4); };
      const u = (i: number) => { const [b, o, n] = r(i); return new Uint8Array(b, o, n); };
      const [b, o, n] = r(5);
      const geometry: PlantGeometry = {
        vertexCount: p.vertexCount, position: f(0), normal: f(1), uv: f(2), tint: u(3), wind: u(4),
        index: p.i32 ? new Uint32Array(b, o, n / 4) : new Uint16Array(b, o, n / 2),
      };
      return { atlas: p.atlas, geometry };
    }),
  }));
  return head as PlantModel;
}
