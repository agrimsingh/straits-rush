// Loads the Blender-built modules and merges placed copies into shared buffers.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import { ASSETS } from './plan';

export type Rect = [number, number, number, number];
export interface Lod { v: number; pos: Float32Array; nrm: Int8Array; uv: Float32Array; col: Uint8Array; mat: Uint8Array; idx: Uint16Array }
export interface Module { len: number; depth: number; min: number[]; max: number[]; lods: Lod[] }
export interface Kit { modules: Record<string, Module>; rects: Record<string, Rect>; atlas: THREE.Texture; bytes: number; dispose(): void }

interface Head { rects: Record<string, Rect>; modules: Record<string, Omit<Module, 'lods'> & { lods: { v: number; i: number; pos: number; nrm: number; uv: number; col: number; mat: number; idx: number }[] }> }

export async function parseKit(buf: ArrayBuffer): Promise<Pick<Kit, 'modules' | 'rects'>> {
  const b = new Uint8Array(buf);
  if (String.fromCharCode(...b.subarray(0, 4)) !== 'SKIT') throw new Error('not a kit file');
  const n = new DataView(buf).getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))) as Head;
  const raw = await new Response(new Blob([b.subarray(8 + n)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const modules: Record<string, Module> = {};
  for (const [k, m] of Object.entries(head.modules)) {
    modules[k] = { ...m, lods: m.lods.map((l) => ({
      v: l.v, pos: new Float32Array(raw, l.pos, l.v * 3), nrm: new Int8Array(raw, l.nrm, l.v * 4), uv: new Float32Array(raw, l.uv, l.v * 2),
      col: new Uint8Array(raw, l.col, l.v * 4), mat: new Uint8Array(raw, l.mat, l.v * 4), idx: new Uint16Array(raw, l.idx, l.i),
    })) };
  }
  return { modules, rects: head.rects };
}

export async function loadKit(aniso: number): Promise<Kit | null> {
  const [bin, img] = await Promise.all([assetIO.tryRead(ASSETS + 'kit.bin'), assetIO.tryRead(ASSETS + 'atlas.webp')]);
  if (!bin || !img) return null;
  const kit = await parseKit(bin);
  const bmp = await createImageBitmap(new Blob([img], { type: 'image/webp' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const atlas = new THREE.Texture(bmp);
  atlas.flipY = false; atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = aniso;
  atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.needsUpdate = true;
  return { ...kit, atlas, bytes: bin.byteLength + img.byteLength, dispose() { atlas.dispose(); bmp.close(); } };
}

/** One placed module. Local +z faces (fx, fz). */
export interface Item {
  m: string; x: number; y: number; z: number; fx: number; fz: number;
  /** Stretch along local x, and uniform or vertical scale. */
  sx?: number; sy?: number; s?: number;
  /** Rise per metre along local x. */
  tilt?: number;
  a?: number; b?: number; sign?: string;
  /** Brightness jitter and wear offset. */
  k?: number; seed?: number;
  /** Left out of the far level. */
  near?: boolean;
}

const srgb = (h: number): [number, number, number] => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

/** Merge items at one level of detail. */
export function merge(kit: Pick<Kit, 'modules' | 'rects'>, items: Item[], lod: number): THREE.BufferGeometry | null {
  let nv = 0, ni = 0;
  const use = items.filter((it) => kit.modules[it.m] && !(lod > 0 && it.near));
  for (const it of use) { const l = kit.modules[it.m]!.lods[lod]!; nv += l.v; ni += l.idx.length; }
  if (!nv) return null;
  const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), U = new Float32Array(nv * 2), C = new Uint8Array(nv * 4), M = new Uint8Array(nv * 4);
  const I = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni);
  let v0 = 0, i0 = 0;
  for (const it of use) {
    const l = kit.modules[it.m]!.lods[lod]!;
    const fl = Math.hypot(it.fx, it.fz) || 1, zx = it.fx / fl, zz = it.fz / fl, xx = zz, xz = -zx;
    const s = it.s ?? 1, sx = (it.sx ?? 1) * s, sy = (it.sy ?? 1) * s, tilt = it.tilt ?? 0;
    const A = srgb(it.a ?? 0xffffff), B = srgb(it.b ?? 0xffffff), k = it.k ?? 1, seed = it.seed ?? 0;
    const r = kit.rects[it.sign ?? 'b0'] ?? kit.rects.b0!;
    const ou = (seed * 7.31) % 5, ov = (seed * 3.17) % 5;
    for (let i = 0; i < l.v; i++) {
      const o = v0 + i, px = l.pos[i * 3]! * sx, py = l.pos[i * 3 + 1]! * sy + px * tilt, pz = l.pos[i * 3 + 2]! * s;
      P[o * 3] = it.x + xx * px + zx * pz; P[o * 3 + 1] = it.y + py; P[o * 3 + 2] = it.z + xz * px + zz * pz;
      const nx = l.nrm[i * 4]!, ny = l.nrm[i * 4 + 1]!, nz = l.nrm[i * 4 + 2]!;
      N[o * 4] = xx * nx + zx * nz; N[o * 4 + 1] = ny; N[o * 4 + 2] = xz * nx + zz * nz;
      const kind = l.mat[i * 4]!, slot = l.mat[i * 4 + 3]!, u = l.uv[i * 2]!, w = l.uv[i * 2 + 1]!;
      let cr = l.col[i * 4]! * k, cg = l.col[i * 4 + 1]! * k, cb = l.col[i * 4 + 2]! * k;
      if (slot >= 4) { U[o * 2] = r[0] + (r[2] - r[0]) * u; U[o * 2 + 1] = r[1] + (r[3] - r[1]) * w; }
      else {
        U[o * 2] = u * sx + ou; U[o * 2 + 1] = w + ov;
        if (slot === 1) { cr *= A[0]; cg *= A[1]; cb *= A[2]; } else if (slot === 2) { cr *= B[0]; cg *= B[1]; cb *= B[2]; }
      }
      C[o * 4] = Math.min(255, cr); C[o * 4 + 1] = Math.min(255, cg); C[o * 4 + 2] = Math.min(255, cb); C[o * 4 + 3] = l.col[i * 4 + 3]!;
      // Height above the module's foot in 2 cm steps, for grime.
      M[o * 4] = kind + (slot >= 4 ? 16 : 0); M[o * 4 + 1] = l.mat[i * 4 + 1]!; M[o * 4 + 2] = l.mat[i * 4 + 2]!;
      M[o * 4 + 3] = Math.max(0, Math.min(255, (l.pos[i * 3 + 1]! * sy + (it.m === 'wallboard' || it.m === 'gantryboard' || it.m === 'trussspan' ? 2 : 0)) * 50));
    }
    for (let i = 0; i < l.idx.length; i++) I[i0 + i] = l.idx[i]! + v0;
    v0 += l.v; i0 += l.idx.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
  g.setAttribute('kUv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('kCol', new THREE.BufferAttribute(C, 4, true));
  g.setAttribute('kMat', new THREE.BufferAttribute(M, 4, false));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
