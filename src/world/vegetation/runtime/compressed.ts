/** Index of offline-compressed atlases written by tools/ktx2.ts. Pure. */

export const KTX_INDEX = 'runtime/ktx2/index.json';
/** Optional per-family index, so several builders can ship without editing the shared one. */
export const ktxFamilyIndex = (family: string) => `runtime/ktx2/${family}/index.json`;
export const ktxPath = (id: string, map: 'albedo' | 'surface') => `runtime/ktx2/${id}.${map}.ktx2`;

export interface KtxEntry {
  /** Fingerprint of the atlas manifest the textures were made from; a regenerated atlas falls back to WebP. */
  src: string;
  albedo: number; surface: number;
}
export interface KtxIndex { version: 1; atlases: Record<string, KtxEntry> }

export function fingerprint(b: ArrayBuffer | Uint8Array): string {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let h = 0x811c9dc5, g = 0x01000193;
  for (let i = 0; i < u.length; i++) { h = Math.imul(h ^ u[i], 0x01000193); g = Math.imul(g + u[i], 0x5bd1e995) ^ (g >>> 15); }
  return `${u.length.toString(36)}-${(h >>> 0).toString(36)}-${(g >>> 0).toString(36)}`;
}
