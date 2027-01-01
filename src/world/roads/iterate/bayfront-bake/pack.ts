// Reads the models baked by build.py and merges placed copies, lit by the street around them, into one geometry.
import * as THREE from 'three';
import { scanIndex } from '../../../../render/materials/pbr/catalog';

export const DIR = 'roads/iterate/bayfront-bake/';
export const K = { plain: 0, worn: 1, lamp: 2, sign: 3, leaf: 4, mass: 5, lit: 6, glass: 7 } as const;
type V = [number, number, number];

/** [name, scan, srgb colour, roughness, metalness, kind, emission] */
type MatRow = [string, string, number, number, number, number, number];
interface Head { mats: MatRow[]; models: Record<string, { v: number; i: number; o: number; len: number; tint: number }> }
export interface Model { len: number; n: number; tint: V; pos: Float32Array; nrm: Float32Array; mat: Uint8Array; ao: Float32Array; lit: Float32Array; uv: Float32Array; idx: Uint16Array }
export interface Mat { scan: number; col: V; rough: number; metal: number; kind: number; emit: number }
export interface Pack { mats: Mat[]; models: Map<string, Model> }

const lin = (hex: number): V => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255].map((c) => c ** 2.2) as V;

export async function readPack(buf: ArrayBuffer): Promise<Pack> {
  let b = new Uint8Array(buf);
  if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint32(0, true) !== 0x4b424642) throw new Error('not a baked model pack');
  const n = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))) as Head;
  const body = b.slice(8 + n).buffer, view = new DataView(body);
  const models = new Map<string, Model>();
  for (const [k, d] of Object.entries(head.models)) {
    const m: Model = { len: d.len, n: d.v, tint: lin(d.tint), pos: new Float32Array(d.v * 3), nrm: new Float32Array(d.v * 3), mat: new Uint8Array(d.v), ao: new Float32Array(d.v), lit: new Float32Array(d.v), uv: new Float32Array(d.v * 2), idx: new Uint16Array(body, d.o + d.v * 24, d.i) };
    for (let i = 0; i < d.v; i++) {
      const o = d.o + i * 24;
      for (let c = 0; c < 3; c++) { m.pos[i * 3 + c] = view.getFloat32(o + c * 4, true); m.nrm[i * 3 + c] = view.getInt8(o + 12 + c) / 127; }
      m.mat[i] = view.getUint8(o + 15); m.ao[i] = view.getUint8(o + 16) / 255;
      const l = view.getUint8(o + 17) / 255; m.lit[i] = l * l * 16;
      m.uv[i * 2] = view.getUint16(o + 20, true) / 65535; m.uv[i * 2 + 1] = view.getUint16(o + 22, true) / 65535;
    }
    models.set(k, m);
  }
  return { models, mats: head.mats.map(([, scan, hex, rough, metal, kind, emit]) => ({ scan: Math.max(0, scanIndex(scan)), col: lin(hex), rough, metal, kind, emit })) };
}

/** Maps model space (x along, y up, z away from the road) into the world. */
export interface Placement {
  model: string;
  x: number; y: number; z: number;
  /** Unit direction of model +x. */
  ax: number; az: number;
  /** Unit direction of model +z. */
  ox: number; oz: number;
  sx?: number; sy?: number; sz?: number;
  /** Rise per metre along x. */
  slope?: number;
  tone?: number;
  /** Gain on the model's own baked light. */
  glow?: number;
  /** Share of the street light that reaches under a roof. */
  shade?: number;
  /** Height of the roof underside at the front edge, and its rise per metre of depth. */
  soffit?: [number, number];
}

/** Irradiance arriving at a world point, and the weighted direction it comes from. */
export type LightAt = (x: number, y: number, z: number, nx: number, ny: number, nz: number, leafy: boolean, out: V, dir: V) => void;

const atlas = (k: number) => k === K.sign || k === K.leaf || k === K.mass || k === K.lit;

/** For mirrored copies, signs keep reading the right way: mirror u inside each picture. */
function mirrored(pack: Pack, m: Model): Float32Array {
  const out = m.uv.slice(), seen = new Int32Array(m.n).fill(-1);
  const adj = new Map<number, number[]>();
  for (let i = 0; i < m.idx.length; i += 3) {
    const k = pack.mats[m.mat[m.idx[i]!]!]!.kind;
    if (k !== K.sign && k !== K.lit) continue;
    for (let j = 0; j < 3; j++) { const v = m.idx[i + j]!; (adj.get(v) ?? adj.set(v, []).get(v)!).push(i); }
  }
  for (const start of adj.keys()) {
    if (seen[start]! >= 0) continue;
    const group = [start]; seen[start] = start;
    for (let g = 0; g < group.length; g++) for (const t of adj.get(group[g]!)!) for (let j = 0; j < 3; j++) { const v = m.idx[t + j]!; if (seen[v]! < 0) { seen[v] = start; group.push(v); } }
    let lo = 1, hi = 0;
    for (const v of group) { lo = Math.min(lo, m.uv[v * 2]!); hi = Math.max(hi, m.uv[v * 2]!); }
    for (const v of group) out[v * 2] = lo + hi - m.uv[v * 2]!;
  }
  return out;
}
const flips = new WeakMap<Model, Float32Array>();

export function merge(pack: Pack, list: readonly Placement[], light: LightAt, suffix = ''): THREE.BufferGeometry | null {
  const used = list.map((p) => ({ p, m: pack.models.get(p.model + suffix) })).filter((u): u is { p: Placement; m: Model } => !!u.m);
  let nv = 0, ni = 0;
  for (const { m } of used) { nv += m.n; ni += m.idx.length; }
  if (!nv) return null;
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Float32Array(nv * 4), surf = new Float32Array(nv * 4);
  const uv = new Float32Array(nv * 3), lit = new Float32Array(nv * 4), own = new Float32Array(nv * 3), dir = new Float32Array(nv * 3);
  const idx = new Uint32Array(ni);
  const E: V = [0, 0, 0], D: V = [0, 0, 0];
  const cache = new Map<number, number>();
  let v = 0, t = 0;
  for (const { p, m } of used) {
    const sx = p.sx ?? 1, sy = p.sy ?? 1, sz = p.sz ?? 1, sl = p.slope ?? 0, tone = p.tone ?? 1, glow = p.glow ?? 1, shade = p.shade ?? 1;
    const flip = p.ax * p.oz - p.az * p.ox < 0;
    let src = m.uv;
    if (flip) { src = flips.get(m) ?? mirrored(pack, m); flips.set(m, src); }
    const shift = (((p.x * 0.37 + p.z * 0.61) % 7) + 7) % 7;
    for (let i = 0; i < m.n; i++) {
      const o = (v + i) * 3, q = (v + i) * 4;
      const lx = m.pos[i * 3]! * sx, ly = m.pos[i * 3 + 1]! * sy, lz = m.pos[i * 3 + 2]! * sz;
      const x = p.x + p.ax * lx + p.ox * lz, y = p.y + ly + sl * lx, z = p.z + p.az * lx + p.oz * lz;
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      const mx = m.nrm[i * 3]!, my = m.nrm[i * 3 + 1]!, mz = m.nrm[i * 3 + 2]!;
      const nx = p.ax * mx + p.ox * mz, nz = p.az * mx + p.oz * mz;
      nrm[o] = nx; nrm[o + 1] = my; nrm[o + 2] = nz;
      const M = pack.mats[m.mat[i]!]!, leafy = M.kind === K.leaf || M.kind === K.mass;
      const ax = Math.abs(mx), ay = Math.abs(my), az = Math.abs(mz);
      if (atlas(M.kind)) { uv[o] = src[i * 2]!; uv[o + 1] = src[i * 2 + 1]!; }
      else if (ay > ax && ay > az) { uv[o] = lx + shift; uv[o + 1] = lz; }
      else if (ax > az) { uv[o] = lz + shift; uv[o + 1] = ly; }
      else { uv[o] = lx + shift; uv[o + 1] = ly; }
      uv[o + 2] = ay > 0.7 ? -1 : Math.max(0, ly);
      const k = leafy || M.kind === K.worn ? tone : 1;
      col[q] = M.col[0] * k; col[q + 1] = M.col[1] * k; col[q + 2] = M.col[2] * k; col[q + 3] = m.ao[i]!;
      surf[q] = M.scan; surf[q + 1] = M.rough; surf[q + 2] = M.metal; surf[q + 3] = M.kind;
      lit[q + 3] = M.emit * (M.kind === K.lamp ? glow : 1);
      if (M.kind === K.lamp) continue;
      const e = m.lit[i]! * glow;
      own[o] = m.tint[0] * e; own[o + 1] = m.tint[1] * e; own[o + 2] = m.tint[2] * e;
      // Surfaces under the roof and inside its footprint sit in its shadow.
      const under = shade < 1 && (p.soffit ? lz > 0.06 && my < 0.5 && ly < p.soffit[0] + p.soffit[1] * lz + 0.05 : ly < 3.1 && lz > 0.3);
      // Nearby vertices that face alike share one evaluation.
      const key = ((Math.round(x * 2) * 73856093) ^ (Math.round(y * 2) * 19349663) ^ (Math.round(z * 2) * 83492791) ^ ((Math.round(nx * 1.5) * 31 + Math.round(my * 1.5) * 7 + Math.round(nz * 1.5)) * 1013 + (leafy ? 7 : 0) + (under ? 5003 : 0))) | 0;
      const hit = cache.get(key);
      if (hit !== undefined) {
        const h = hit * 4, g = hit * 3;
        lit[q] = lit[h]!; lit[q + 1] = lit[h + 1]!; lit[q + 2] = lit[h + 2]!;
        dir[o] = dir[g]!; dir[o + 1] = dir[g + 1]!; dir[o + 2] = dir[g + 2]!;
        continue;
      }
      cache.set(key, v + i);
      light(x, y, z, nx, my, nz, leafy, E, D);
      const sh = under ? shade : 1;
      lit[q] = E[0] * sh; lit[q + 1] = E[1] * sh; lit[q + 2] = E[2] * sh;
      dir[o] = D[0]; dir[o + 1] = D[1]; dir[o + 2] = D[2];
    }
    for (let i = 0; i < m.idx.length; i += 3) {
      idx[t++] = v + m.idx[i]!; idx[t++] = v + m.idx[i + (flip ? 2 : 1)]!; idx[t++] = v + m.idx[i + (flip ? 1 : 2)]!;
    }
    v += m.n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('bCol', new THREE.BufferAttribute(col, 4));
  g.setAttribute('bSurf', new THREE.BufferAttribute(surf, 4));
  g.setAttribute('bUv', new THREE.BufferAttribute(uv, 3));
  g.setAttribute('bLit', new THREE.BufferAttribute(lit, 4));
  g.setAttribute('bOwn', new THREE.BufferAttribute(own, 3));
  g.setAttribute('bDir', new THREE.BufferAttribute(dir, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
