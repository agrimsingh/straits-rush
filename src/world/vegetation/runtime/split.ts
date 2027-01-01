/** Splits a compact baked model into pieces by LOD, copying the encoded streams untouched. Pure. */
import { MAGIC, pad, type PartHead } from './heroPack';

/** What the coarse piece remembers about the finer levels left out. */
export interface SplitHead {
  /** Index of the first level this piece holds. */
  from: number;
  /** Per left-out level: [atlas, triangles] of each part. */
  held: [string, number][][];
}

function head(b: Uint8Array) {
  if (b.length < 8) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (d.getUint32(0, true) !== MAGIC) return null;
  const jl = d.getUint32(4, true);
  return { h: JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + jl))), start: 8 + pad(jl) };
}

/** A model file holding levels [from, to). */
export function cutModel(b: Uint8Array, from: number, to: number): Uint8Array | null {
  const m = head(b);
  if (!m) return null;
  const lods = m.h.lods as PartHead[][];
  const chunks: Uint8Array[] = [];
  let off = 0;
  const put = ([o, n]: [number, number]): [number, number] => { const at = off; chunks.push(b.subarray(m.start + o, m.start + o + n)); off += pad(n); return [at, n]; };
  const kept = lods.slice(from, to).map((l) => l.map((p) => ({ ...p, v: put(p.v), i: put(p.i) })));
  const split: SplitHead = { from, held: lods.slice(0, from).map((l) => l.map((p) => [p.atlas, p.ni / 3])) };
  const json = new TextEncoder().encode(JSON.stringify({ ...m.h, lods: kept, split }));
  const start = 8 + pad(json.length), out = new Uint8Array(start + off), d = new DataView(out.buffer);
  d.setUint32(0, MAGIC, true); d.setUint32(4, json.length, true);
  out.set(json, 8);
  let o = start;
  for (const c of chunks) { out.set(c, o); o += pad(c.length); }
  return out;
}

export function levelCount(b: Uint8Array): number[] | null {
  const m = head(b);
  return m ? (m.h.lods as PartHead[][]).map((l) => l.reduce((n, p) => n + p.v[1] + p.i[1], 0)) : null;
}
