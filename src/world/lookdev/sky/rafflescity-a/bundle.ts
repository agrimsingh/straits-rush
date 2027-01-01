// One file holds every baked LOD of the cluster: u32 header length, JSON header, then the LOD blobs.
import type { HeroEntry } from '../../../buildings/hero/format';

export const BUNDLE_DIR = 'lookdev/sky/rafflescity-a/';
export const BUNDLE = 'rafflescity-lift2.bin';
/** Virtual folder under the hero asset root that the runtime reads LOD blobs from. */
export const MOUNT = 'sky-rafflescity-a/';

export interface BundleHead { entries: HeroEntry[]; blobs: Record<string, [number, number]> }

export function packBundle(entries: HeroEntry[], blobs: [string, Uint8Array][]): Uint8Array {
  const head: BundleHead = { entries, blobs: {} };
  let n = 0;
  for (const [k, b] of blobs) { head.blobs[k] = [n, b.length]; n += b.length; }
  const h = new TextEncoder().encode(JSON.stringify(head)), out = new Uint8Array(4 + h.length + n);
  new DataView(out.buffer).setUint32(0, h.length, true); out.set(h, 4);
  for (const [k, b] of blobs) out.set(b, 4 + h.length + head.blobs[k][0]);
  return out;
}

export function unpackBundle(buf: ArrayBuffer) {
  const len = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as BundleHead;
  return { entries: head.entries, blob: (k: string) => { const s = head.blobs[k]; return s ? buf.slice(4 + len + s[0], 4 + len + s[0] + s[1]) : null; } };
}
