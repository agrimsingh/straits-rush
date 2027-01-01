import type * as THREE from 'three';
import { contextLoss } from './contextLoss';

/** What stands in for released pixels, so memory counts that read `byteLength` stay right. */
export interface Released { readonly released: true; readonly byteLength: number; readonly length: number; readonly BYTES_PER_ELEMENT: number }

export const releaseStats = { textures: 0, bytes: 0, by: {} as Record<string, number> };

/** Whether CPU copies may be dropped. */
export const canRelease = () => contextLoss.canRelease && !contextLoss.lost;

export const isReleased = (d: unknown): d is Released => (d as Released | null)?.released === true;

type Holder = { data?: unknown };

/**
 * Drop the CPU pixels of a texture that is on the GPU and will never be read, edited or uploaded again.
 * Does nothing outside live play. Returns the bytes let go.
 */
export function releaseCopy(t: THREE.Texture, owner: string): number {
  if (!canRelease()) return 0;
  const a = t as any, img = t.image as Holder | null;
  if (!img || Array.isArray(img) || a.isRenderTargetTexture || !t.source.dataReady) return 0;
  const seen = new Set<unknown>();
  let n = 0;
  const stubs = new Map<unknown, Released>();
  const stub = (d: unknown) => {
    if (!ArrayBuffer.isView(d)) return d;
    let s = stubs.get(d);
    if (!s) {
      const v = d as unknown as Uint8Array;
      s = Object.freeze({ released: true as const, byteLength: v.byteLength, length: v.length ?? v.byteLength, BYTES_PER_ELEMENT: v.BYTES_PER_ELEMENT ?? 1 });
      stubs.set(d, s);
      if (!seen.has(v.buffer)) { seen.add(v.buffer); n += v.buffer.byteLength; }
    }
    return s;
  };
  const mips = t.mipmaps as unknown as Holder[] | undefined;
  if (mips?.length) for (const m of mips) if (m && ArrayBuffer.isView(m.data)) m.data = stub(m.data);
  if (ArrayBuffer.isView(img.data)) img.data = stub(img.data);
  if (!n) return 0;
  // three then skips the contents should anything ask for another upload.
  t.source.dataReady = false;
  releaseStats.textures++; releaseStats.bytes += n; releaseStats.by[owner] = (releaseStats.by[owner] ?? 0) + n;
  return n;
}

/** Release the CPU pixels of `t` once three has uploaded it. */
export function releaseAfterUpload<T extends THREE.Texture>(t: T, owner: string): T {
  if (!canRelease() || t.onUpdate) return t;
  t.onUpdate = () => {
    if (!t.source.dataReady) return;
    t.onUpdate = null;
    releaseCopy(t, owner);
  };
  return t;
}
