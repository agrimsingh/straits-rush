// Reads the models baked by build.py and merges placed copies into one geometry.
import * as THREE from 'three';
import { scanIndex } from '../../../../render/materials/pbr/catalog';

export const PACK = 'roads/iterate/cecil-bake.bin';
export const LEAVES = 'roads/iterate/cecil-leaves.webp';
const CARD = 8;
const STRIDE = 24;

/** [name, scan, srgb colour, roughness, metalness, kind] */
type MatRow = [string, string, number, number, number, number];
export interface Model { len: number; pos: Float32Array; nrm: Float32Array; mat: Uint8Array; aux: Uint8Array; uv: Float32Array; idx: Uint16Array; ext?: Float32Array }
export interface Pack { mats: { name: string; scan: number; col: [number, number, number]; rough: number; metal: number; kind: number }[]; models: Map<string, Model> }

export async function readPack(buf: ArrayBuffer): Promise<Pack> {
  let b = new Uint8Array(buf);
  if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint32(0, true) !== 0x424c4343) throw new Error('not a cecil-bake model pack');
  const n = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))) as { mats: MatRow[]; models: Record<string, { v: number; i: number; o: number; len: number }> };
  const body = b.slice(8 + n).buffer;
  const models = new Map<string, Model>();
  for (const [k, d] of Object.entries(head.models)) {
    const cnt = (d.v * STRIDE) / 4, f = new Float32Array(body, d.o, cnt), s8 = new Int8Array(body, d.o, cnt * 4), u8 = new Uint8Array(body, d.o, cnt * 4), h = new Uint16Array(body, d.o, cnt * 2);
    const m: Model = { len: d.len, pos: new Float32Array(d.v * 3), nrm: new Float32Array(d.v * 3), mat: new Uint8Array(d.v), aux: new Uint8Array(d.v * 3), uv: new Float32Array(d.v * 2), idx: new Uint16Array(body, d.o + d.v * STRIDE, d.i) };
    for (let i = 0; i < d.v; i++) {
      const o = i * STRIDE;
      for (let c = 0; c < 3; c++) { m.pos[i * 3 + c] = f[i * 6 + c]!; m.nrm[i * 3 + c] = s8[o + 12 + c]! / 127; m.aux[i * 3 + c] = u8[o + 16 + c]!; }
      m.mat[i] = u8[o + 15]!;
      m.uv[i * 2] = THREE.DataUtils.fromHalfFloat(h[i * 12 + 10]!); m.uv[i * 2 + 1] = THREE.DataUtils.fromHalfFloat(h[i * 12 + 11]!);
    }
    models.set(k, m);
  }
  const mats = head.mats.map(([name, scan, hex, rough, metal, kind]) => ({
    name, scan: Math.max(0, scanIndex(scan)), col: [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255] as [number, number, number], rough, metal, kind,
  }));
  return { mats, models };
}

/** Frame at one station: origin, unit direction of model +x and of model +z. */
export interface Frame { x: number; y: number; z: number; ax: number; az: number; ox: number; oz: number }

/** Maps model space into the world, either rigidly or bent along a path. */
export interface Placement {
  model: string;
  frame: Frame;
  /** Frame at `u` metres along model x, for copies that follow the kerb. */
  bend?: (u: number) => Frame;
  sx?: number; sy?: number; sz?: number;
  /** Metres along a run, so scans carry on across copies. */
  u0?: number;
  tone?: number;
}

/** `leaves` selects the leaf cards of each model; otherwise its solid faces. */
export function merge(pack: Pack, list: readonly Placement[], suffix = '', leaves = false): THREE.BufferGeometry | null {
  let nv = 0, ni = 0;
  const isCard = (m: Model, i: number) => pack.mats[m.mat[i]!]!.kind === CARD;
  const used = list.map((p) => ({ p, m: pack.models.get(p.model + suffix) })).filter((u): u is { p: Placement; m: Model } => !!u.m && u.m.mat.some((_, i) => isCard(u.m!, i) === leaves));
  for (const { m } of used) { nv += m.mat.length; ni += m.idx.length; }
  if (!nv) return null;
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Uint8Array(nv * 4), mat = new Uint8Array(nv * 4), uv = new Float32Array(nv * 4);
  const idx = new Uint32Array(ni);
  let v = 0, t = 0;
  for (const { p, m } of used) {
    const sx = p.sx ?? 1, sy = p.sy ?? 1, sz = p.sz ?? 1, tone = p.tone ?? 1, F = p.frame;
    const flip = F.ax * F.oz - F.az * F.ox < 0;
    const shift = p.u0 ?? ((((F.x * 0.37 + F.z * 0.61) % 7) + 7) % 7);
    for (let i = 0; i < m.mat.length; i++) {
      const o = (v + i) * 3, q = (v + i) * 4;
      const lx = m.pos[i * 3]! * sx, ly = m.pos[i * 3 + 1]! * sy, lz = m.pos[i * 3 + 2]! * sz;
      const f = p.bend ? p.bend(lx) : F, along = p.bend ? 0 : lx;
      pos[o] = f.x + f.ax * along + f.ox * lz; pos[o + 1] = f.y + ly; pos[o + 2] = f.z + f.az * along + f.oz * lz;
      const nx = m.nrm[i * 3]!, ny = m.nrm[i * 3 + 1]!, nz = m.nrm[i * 3 + 2]!;
      nrm[o] = f.ax * nx + f.ox * nz; nrm[o + 1] = ny; nrm[o + 2] = f.az * nx + f.oz * nz;
      const M = pack.mats[m.mat[i]!]!;
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      if (M.kind === 4 || M.kind === 5 || M.kind >= CARD) { uv[q] = m.uv[i * 2]!; uv[q + 1] = m.uv[i * 2 + 1]!; }
      else if (ay > ax && ay > az) { uv[q] = lx + shift; uv[q + 1] = lz; }
      else if (ax > az) { uv[q] = lz + shift; uv[q + 1] = ly; }
      else { uv[q] = lx + shift; uv[q + 1] = ly; }
      const e = m.ext?.[i]; uv[q + 2] = e !== undefined && e === e ? e : ay > 0.7 ? -1 : ly;
      uv[q + 3] = (m.aux[i * 3 + 1]! / 255) * 2;
      const k = M.kind >= 3 && M.kind <= 5 ? 1 : (tone * m.aux[i * 3 + 2]!) / 200;
      col[q] = Math.min(255, M.col[0] * k); col[q + 1] = Math.min(255, M.col[1] * k); col[q + 2] = Math.min(255, M.col[2] * k); col[q + 3] = m.aux[i * 3]!;
      mat[q] = M.scan; mat[q + 1] = M.rough * 255; mat[q + 2] = M.metal * 255; mat[q + 3] = M.kind;
    }
    for (let i = 0; i < m.idx.length; i += 3) {
      if (isCard(m, m.idx[i]!) !== leaves) continue;
      idx[t++] = v + m.idx[i]!; idx[t++] = v + m.idx[i + (flip ? 2 : 1)]!; idx[t++] = v + m.idx[i + (flip ? 1 : 2)]!;
    }
    v += m.mat.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('cbCol', new THREE.BufferAttribute(col, 4, true));
  g.setAttribute('cbMat', new THREE.BufferAttribute(mat, 4, false));
  g.setAttribute('cbUv', new THREE.BufferAttribute(uv, 4));
  g.setIndex(new THREE.BufferAttribute(idx.slice(0, t), 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
