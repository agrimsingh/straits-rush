/** Everything the fleet computes once at startup. Runs in a worker or, in slices, on the main thread. */
import { DataUtils } from 'three';
import { Atlas } from './atlas';
import { bakeModel } from './bake';
import { buildModels } from './catalog';
import { facadeTexels } from './facade';
import { farMesh } from './far';
import { grainTexels } from './grain';
import type { Mesh } from './kit';
import { DATA_W, FAR_ROW0, FAR_ROWS, LIVERY_ROW0, LODS } from './layout';
import { LIVERIES } from './livery';
import { bakeNormals, NM_W, normalMaps } from './normals';
import { lin } from './paint';
import type { ModelDef } from './spec';

type Fn = (...a: any[]) => unknown;
/** The data left of T once its functions are removed. */
export type DataOnly<T> = T extends ArrayBufferView | Date | RegExp ? T
  : T extends Map<infer K, infer V> ? Map<K, DataOnly<V>>
  : T extends Set<infer V> ? Set<DataOnly<V>>
  : T extends readonly unknown[] ? { [K in keyof T]: DataOnly<T[K]> }
  : T extends object ? { [K in keyof T as T[K] extends Fn | undefined ? (T[K] extends Fn ? never : K) : K]: DataOnly<T[K]> }
  : T;
export type ModelData = DataOnly<ModelDef>;

export interface MeshData {
  pos: Float32Array; nrm: Int16Array; uv: Float32Array; col: Uint8Array; meta: Uint8Array; idx: Uint16Array | Uint32Array;
}
export interface Generated {
  models: { def: ModelData; lods: MeshData[] }[];
  far: MeshData;
  data: Float32Array; rows: number;
  normals: Uint16Array; normalRows: number;
  marks: Uint8Array; marksW: number; marksH: number;
  grain: Uint8Array; facade: Uint8Array;
}

/** Copy of any value without its functions, at every depth. Class instances keep their own fields. */
export function stripFunctions<T>(v: T, seen = new Map<object, unknown>()): DataOnly<T> {
  const walk = (x: any): any => {
    if (typeof x === 'function' || typeof x === 'symbol') return undefined;
    if (x === null || typeof x !== 'object' || ArrayBuffer.isView(x) || x instanceof Date || x instanceof RegExp) return x;
    if (seen.has(x)) return seen.get(x);
    if (Array.isArray(x)) { const a: any[] = []; seen.set(x, a); for (const e of x) a.push(walk(e)); return a; }
    if (x instanceof Map) { const m = new Map(); seen.set(x, m); for (const [k, e] of x) if (typeof e !== 'function') m.set(k, walk(e)); return m; }
    if (x instanceof Set) { const s = new Set(); seen.set(x, s); for (const e of x) if (typeof e !== 'function') s.add(walk(e)); return s; }
    const o: any = {}; seen.set(x, o);
    for (const k of Object.keys(x)) if (typeof x[k] !== 'function') o[k] = walk(x[k]);
    return o;
  };
  return walk(v);
}

function pack(m: Mesh): MeshData {
  const n = m.count, nrm = new Int16Array(n * 4);
  for (let i = 0; i < n; i++) { nrm[i * 4] = Math.round(m.nrm[i * 3] * 32767); nrm[i * 4 + 1] = Math.round(m.nrm[i * 3 + 1] * 32767); nrm[i * 4 + 2] = Math.round(m.nrm[i * 3 + 2] * 32767); }
  return {
    pos: new Float32Array(m.pos), nrm, uv: new Float32Array(m.uv), col: new Uint8Array(m.col), meta: new Uint8Array(m.meta),
    idx: n > 65535 ? new Uint32Array(m.idx) : new Uint16Array(m.idx),
  };
}

/** Yields between steps so a main-thread caller can pause. */
export function* generate(): Generator<void, Generated> {
  const gen = buildModels();
  const rows = FAR_ROW0 + FAR_ROWS * gen.length;
  const data = new Float32Array(DATA_W * rows * 4);
  const put = (row: number, i: number, a: number, b: number, c: number, d: number) => data.set([a, b, c, d], (row * DATA_W + i) * 4);
  const atlas = new Atlas(2048, 1536);
  let far: Mesh | null = null;
  const defs: ModelDef[] = [];
  for (const make of gen) { defs.push(make.def()); yield; }
  // tallest views first packs the atlas tighter
  const order = defs.map((_, i) => i).sort((a, b) => defs[b].H * (defs[b].ppm ?? 0) - defs[a].H * (defs[a].ppm ?? 0));
  for (const i of order) { bakeModel(defs[i], i, data, atlas); yield; }
  let nRows = 0;
  const maps = defs.map((d, i) => (d.hull ? normalMaps(d.hull) : []).map((nm) => {
    nm.row = nRows; nRows += nm.rows;
    const slot = nm.cab ? 50 : 48;
    put(i, slot, nm.z0, nm.z1, nm.y0, nm.y1); put(i, slot + 1, nm.lo, nm.row, nm.rows, 0);
    return nm;
  }));
  nRows = Math.max(1, nRows);
  const nrmF = new Float32Array(NM_W * nRows * 2);
  const models: Generated['models'] = [];
  for (const make of gen) {
    const mi = models.length, def = defs[mi];
    const lods: MeshData[] = [];
    for (let l = 0; l < LODS; l++) { lods.push(pack(make.mesh(def, l))); yield; }
    for (const nm of maps[mi]) { bakeNormals(def.hull!, nm, nrmF); yield; }
    const fm = (far = farMesh(def));
    for (let i = 0; i < fm.count; i++) {
      const o = ((FAR_ROW0 + FAR_ROWS * mi) * DATA_W + i * 3) * 4, g = fm.col[i * 4 + 1] / 255;
      data.set([fm.pos[i * 3], fm.pos[i * 3 + 1], fm.pos[i * 3 + 2], fm.meta[i * 4], fm.nrm[i * 3], fm.nrm[i * 3 + 1], fm.nrm[i * 3 + 2], fm.meta[i * 4 + 2],
        fm.uv[i * 2], fm.uv[i * 2 + 1], g * g, fm.col[i * 4 + 3] / 255], o);
    }
    models.push({ def: stripFunctions(def), lods });
  }
  LIVERIES.forEach((l, i) => {
    const a = lin(l.a, l.rich), b = lin(l.b ?? l.a), c = lin(l.c ?? l.a), d = lin(l.decalColor ?? 0xffffff), r = LIVERY_ROW0 + i;
    put(r, 0, a.r, a.g, a.b, l.metal); put(r, 1, b.r, b.g, b.b, l.rim ?? 0); put(r, 2, c.r, c.g, c.b, l.flags ?? 0); put(r, 3, d.r, d.g, d.b, l.decal ?? 0);
  });
  const normals = new Uint16Array(nrmF.length);
  for (let i = 0; i < nrmF.length; i++) normals[i] = DataUtils.toHalfFloat(nrmF[i]);
  yield;
  const grain = grainTexels();
  yield;
  const facade = facadeTexels();
  yield;
  const H = Math.min(atlas.h, Math.ceil(Math.max(8, atlas.used) / 16) * 16), one = atlas.w * H * 4;
  const marks = new Uint8Array(one * 2);
  marks.set(atlas.a.subarray(0, one), 0); marks.set(atlas.b.subarray(0, one), one);
  const fm = far!;
  for (let i = 0; i < fm.count; i++) { fm.pos[i * 3] = i >> 8; fm.meta[i * 4 + 3] = i & 255; fm.meta[i * 4 + 1] = fm.meta[i * 4 + 2] = 0; }
  return { models, far: pack(fm), data, rows, normals, normalRows: nRows, marks, marksW: atlas.w, marksH: H, grain, facade };
}

export function generateNow(): Generated {
  const it = generate();
  for (;;) { const s = it.next(); if (s.done) return s.value; }
}

/** Buffers to hand over from a worker. */
export function transferables(g: Generated): ArrayBuffer[] {
  const out = new Set<ArrayBuffer>();
  for (const m of [g.far, ...g.models.flatMap((x) => x.lods)]) for (const a of Object.values(m)) out.add(a.buffer as ArrayBuffer);
  for (const a of [g.data, g.normals, g.marks, g.grain, g.facade]) out.add(a.buffer as ArrayBuffer);
  return [...out];
}
