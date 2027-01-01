// Merges placed kit parts into one mesh. Shared by the generator and the view.
import type { MeshData } from '../../kit/mesh';
import type { Placed } from './assemble';
import { part } from './parts';

/** Side of the cells that switch detail together. */
export const CELL = 32;

/** Coarse geometry of one tile, built in the worker. Cell `i` owns indices [end[i-1], end[i]). */
export interface KitData {
  /** centre of each cell's contents and whether it holds a tall structure */
  cells: { x: number; z: number; big: boolean; end: number }[];
  /** parts in cell order; cell `i` owns parts [first[i], first[i+1]) */
  parts: Placed[];
  first: number[];
  coarse: MeshData;
}

export function merge(list: { d: MeshData; p: Placed }[]): MeshData {
  let nv = 0, ni = 0;
  for (const { d } of list) { nv += d.position.length / 3; ni += d.index.length; }
  const o: MeshData = { position: new Float32Array(nv * 3), normal: new Float32Array(nv * 3), uv: new Float32Array(nv * 2), color: new Float32Array(nv * 4), surf: new Float32Array(nv * 2), index: new Uint32Array(ni) };
  let v = 0, i = 0;
  for (const { d, p } of list) {
    const c = Math.cos(p.h), s = Math.sin(p.h), n = d.position.length / 3, k = p.s, P = d.position, N = d.normal;
    // shift the texture per object so neighbours don't repeat
    const du = (p.x * 0.37) % 3, dv = (p.z * 0.61) % 3;
    for (let j = 0; j < n; j++) {
      const a = j * 3, b = (v + j) * 3, x = P[a] * k, z = P[a + 2] * k, nx = N[a], nz = N[a + 2];
      o.position[b] = p.x + x * c + z * s; o.position[b + 1] = p.y + P[a + 1] * k; o.position[b + 2] = p.z - x * s + z * c;
      o.normal[b] = nx * c + nz * s; o.normal[b + 1] = N[a + 1]; o.normal[b + 2] = -nx * s + nz * c;
      o.uv[(v + j) * 2] = d.uv[j * 2] + du; o.uv[(v + j) * 2 + 1] = d.uv[j * 2 + 1] + dv;
    }
    o.color.set(d.color, v * 4); o.surf.set(d.surf, v * 2);
    for (let j = 0; j < d.index.length; j++) o.index[i + j] = d.index[j] + v;
    v += n; i += d.index.length;
  }
  return o;
}

/** Group parts into cells by the foot of each object and build their coarse mesh. */
export function packKit(parts: Placed[]): KitData {
  const by = new Map<number, Placed[]>();
  let key = 0, g = -1;
  for (const p of parts) {
    if (p.g !== g) { g = p.g; key = (Math.floor(p.x / CELL) + 4096) * 8192 + Math.floor(p.z / CELL) + 4096; }
    const l = by.get(key); if (l) l.push(p); else by.set(key, [p]);
  }
  const out: Placed[] = [], first: number[] = [], cells: KitData['cells'] = [], list: { d: MeshData; p: Placed }[] = [];
  let end = 0;
  for (const l of by.values()) {
    first.push(out.length);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, big = false;
    for (const p of l) {
      const d = part(p.k, false);
      out.push(p); list.push({ d, p }); end += d.index.length;
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); big ||= !!p.big;
    }
    cells.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, big, end });
  }
  first.push(out.length);
  return { cells, parts: out, first, coarse: merge(list) };
}
