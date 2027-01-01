// Reads the models baked by build.py and merges placed copies and generated ground into one geometry.
import * as THREE from 'three';
import { scanIndex } from '../../../../render/materials/pbr/catalog';

export const PACK = 'roads/iterate/central-bake.bin';
export type V3 = [number, number, number];

/** [name, scan, srgb colour, roughness, metalness, kind] */
type MatRow = [string, string, number, number, number, number];
export interface Mat { scan: number; col: [number, number, number]; rough: number; metal: number; kind: number }
/** Sign face: centre, reading direction, width, height. */
type Face = [number, number, number, number, number, number, number, number];
export interface Model { len: number; pos: Float32Array; nrm: Float32Array; mat: Uint8Array; ao: Uint8Array; idx: Uint16Array; faces: Face[] }
export interface Pack { mats: Mat[]; names: Map<string, Mat>; models: Map<string, Model> }
/** Atlas rectangle u0, v0, u1, v1. */
export type Cell = [number, number, number, number];

export const FACE = 2;

export async function readPack(buf: ArrayBuffer): Promise<Pack> {
  let b = new Uint8Array(buf);
  if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint32(0, true) !== 0x42544952) throw new Error('not a baked model pack');
  const n = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))) as { mats: MatRow[]; models: Record<string, { v: number; i: number; o: number; len: number; faces?: Face[] }> };
  const body = b.slice(8 + n).buffer;
  const models = new Map<string, Model>();
  for (const [k, d] of Object.entries(head.models)) {
    const f = new Float32Array(body, d.o, d.v * 4), s8 = new Int8Array(body, d.o, d.v * 16), u8 = new Uint8Array(body, d.o, d.v * 16);
    const pos = new Float32Array(d.v * 3), nrm = new Float32Array(d.v * 3), mat = new Uint8Array(d.v);
    for (let i = 0; i < d.v; i++) {
      for (let c = 0; c < 3; c++) { pos[i * 3 + c] = f[i * 4 + c]!; nrm[i * 3 + c] = s8[i * 16 + 12 + c]! / 127; }
      mat[i] = u8[i * 16 + 15]!;
    }
    const a = d.o + d.v * 16;
    models.set(k, { len: d.len, pos, nrm, mat, ao: new Uint8Array(body, a, d.v), idx: new Uint16Array(body, a + ((d.v + 3) & ~3), d.i), faces: d.faces ?? [] });
  }
  const mats = head.mats.map(([, scan, hex, rough, metal, kind]): Mat => ({
    scan: Math.max(0, scanIndex(scan)), col: [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255], rough, metal, kind,
  }));
  return { mats, names: new Map(head.mats.map((r, i) => [r[0], mats[i]!])), models };
}

/** Maps model space (x along, y up, z away from the road) into the world. */
export interface Placement {
  model: string;
  /** Origin in world space. */
  x: number; y: number; z: number;
  /** Unit direction of model +x. */
  ax: number; az: number;
  /** Unit direction of model +z. */
  ox: number; oz: number;
  /** Stretch along x and z. */
  sx?: number; sz?: number;
  tone?: number;
  /** What each sign face shows. */
  signs?: Cell[];
}

/** Accumulates vertices in the layout the baked material reads. */
export class Soup {
  private pos: number[] = []; private nrm: number[] = []; private col: number[] = []; private mat: number[] = []; private uv: number[] = []; private idx: number[] = [];
  get tris() { return this.idx.length / 3; }

  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, M: Mat, ao: number, u: number, w: number, h = -1, k = 1) {
    this.pos.push(x, y, z); this.nrm.push(nx, ny, nz); this.uv.push(u, w, h);
    this.col.push(Math.min(255, M.col[0] * k), Math.min(255, M.col[1] * k), Math.min(255, M.col[2] * k), Math.max(0, Math.min(255, ao * 255)));
    this.mat.push(M.scan, M.rough * 255, M.metal * 255, M.kind);
    return this.pos.length / 3 - 1;
  }
  /** Quad of four vertices in order around its edge, turned to face along the first vertex's normal. */
  quad(a: number, b: number, c: number, d: number) {
    const P = this.pos, N = this.nrm;
    const ux = P[b * 3]! - P[a * 3]!, uy = P[b * 3 + 1]! - P[a * 3 + 1]!, uz = P[b * 3 + 2]! - P[a * 3 + 2]!;
    const vx = P[c * 3]! - P[a * 3]!, vy = P[c * 3 + 1]! - P[a * 3 + 1]!, vz = P[c * 3 + 2]! - P[a * 3 + 2]!;
    const s = (uy * vz - uz * vy) * N[a * 3]! + (uz * vx - ux * vz) * N[a * 3 + 1]! + (ux * vy - uy * vx) * N[a * 3 + 2]!;
    if (s >= 0) this.idx.push(a, b, c, a, c, d); else this.idx.push(a, c, b, a, d, c);
  }

  add(pack: Pack, p: Placement, suffix = '') {
    const m = pack.models.get(p.model + suffix);
    if (!m) return;
    const sx = p.sx ?? 1, sz = p.sz ?? 1, tone = p.tone ?? 1;
    const flip = p.ax * p.oz - p.az * p.ox < 0;
    // Each copy reads another part of the scans.
    const shift = ((p.x * 0.37 + p.z * 0.61) % 7 + 7) % 7;
    const base = this.pos.length / 3;
    for (let i = 0; i < m.mat.length; i++) {
      const mx = m.pos[i * 3]!, ly = m.pos[i * 3 + 1]!, mz = m.pos[i * 3 + 2]!, lx = mx * sx, lz = mz * sz;
      const nx = m.nrm[i * 3]!, ny = m.nrm[i * 3 + 1]!, nz = m.nrm[i * 3 + 2]!;
      const M = pack.mats[m.mat[i]!]!;
      let u: number, w: number, h = ny > 0.7 ? -1 : ly;
      if (M.kind === FACE) {
        let f = 0, best = Infinity;
        m.faces.forEach((F, j) => { const d = Math.hypot(F[0] - mx, F[1] - ly, F[2] - mz) - (F[3] * nz - F[5] * nx) * 10; if (d < best) { best = d; f = j; } });
        const F = m.faces[f]!, C = p.signs?.[f] ?? p.signs?.[0] ?? [0, 0, 0, 0];
        const s = ((mx - F[0]) * F[3] + (mz - F[2]) * F[5]) / F[6] + 0.5, t = (ly - F[1]) / F[7] + 0.5;
        u = C[0] + (C[2] - C[0]) * s; w = C[1] + (C[3] - C[1]) * t; h = -1;
      } else {
        const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
        if (ay > ax && ay > az) { u = lx + shift; w = lz; }
        else if (ax > az) { u = lz + shift; w = ly; }
        else { u = lx + shift; w = ly; }
      }
      this.v(p.x + p.ax * lx + p.ox * lz, p.y + ly, p.z + p.az * lx + p.oz * lz, p.ax * nx + p.ox * nz, ny, p.az * nx + p.oz * nz, M, m.ao[i]! / 255, u, w, h, M.kind === 1 ? tone : 1);
    }
    for (let i = 0; i < m.idx.length; i += 3) this.idx.push(base + m.idx[i]!, base + m.idx[i + (flip ? 2 : 1)]!, base + m.idx[i + (flip ? 1 : 2)]!);
  }

  build(): THREE.BufferGeometry | null {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nrm), 3));
    g.setAttribute('bkCol', new THREE.BufferAttribute(new Uint8Array(this.col), 4, true));
    g.setAttribute('bkMat', new THREE.BufferAttribute(new Uint8Array(this.mat), 4, false));
    g.setAttribute('bkUv', new THREE.BufferAttribute(new Float32Array(this.uv), 3));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.idx), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

export function merge(pack: Pack, list: readonly Placement[], suffix = ''): THREE.BufferGeometry | null {
  const s = new Soup();
  for (const p of list) s.add(pack, p, suffix);
  return s.build();
}
