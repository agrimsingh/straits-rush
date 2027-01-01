// Loads the circuit modules modelled and baked offline in Blender (tools/circuit-b).
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { WorldContext } from '../../../../core/world-types';
import { earlyAtlas } from '../../../../perf/mem/dressing/atlas';

export const PACK = 'tracks/circuit-b3.pack.bin/';
/** Floats per vertex: position, normal, uv, role, occlusion. */
export const STRIDE = 10;
export interface Model { v: number; nv: number; i: number; ni: number; size: [number, number, number] }
export interface Pack { models: Record<string, Model>; verts: Float32Array; index: Uint32Array; tex: THREE.DataArrayTexture; bytes: number }

async function pixels(buf: ArrayBuffer, n: number) {
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const g = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, n, n); bmp.close();
  return g.getImageData(0, 0, n, n).data;
}

async function load(ctx?: WorldContext): Promise<Pack | null> {
  const m = await assetIO.tryJson<{ size: number; bytes: number; models: Record<string, Model> }>(PACK + 'props.json');
  if (!m) return null;
  const [mesh, ...imgs] = await Promise.all(['meshes.bin', 'albedo.webp', 'surface.webp', 'mask.webp', 'boards.webp'].map((f) => assetIO.read(PACK + f)));
  const h = new DataView(mesh!), nv = h.getUint32(4, true), ni = h.getUint32(8, true), n = m.size, L = n * n * 4;
  const early = await earlyAtlas(ctx, 'cbTex', 'circuit-b-solid', { kind: 'masked', files: imgs, size: n }, (t) => { t.anisotropy = 8; });
  if (early) return { models: m.models, verts: new Float32Array(mesh!, 12, nv * STRIDE), index: new Uint32Array(mesh!, 12 + nv * STRIDE * 4, ni), tex: early.tex, bytes: m.bytes };
  const [a, s, k, b] = await Promise.all(imgs.map((f) => pixels(f, n)));
  // Layers: colour and mask, normal roughness and occlusion, printed boards.
  const data = new Uint8Array(L * 3);
  data.set(a!); data.set(s!, L); data.set(b!, 2 * L);
  for (let i = 0; i < L; i += 4) { data[i + 3] = k![i]!; data[L + i + 3] = k![i + 1]!; }
  const tex = new THREE.DataArrayTexture(data, n, n, 3);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true;
  return { models: m.models, verts: new Float32Array(mesh!, 12, nv * STRIDE), index: new Uint32Array(mesh!, 12 + nv * STRIDE * 4, ni), tex, bytes: m.bytes };
}

let shared: Promise<Pack | null> | null = null;
export const loadPack = (ctx?: WorldContext) => (shared ??= load(ctx).catch((e) => { console.warn('[circuit-b] modules unavailable', e); return null; }));
