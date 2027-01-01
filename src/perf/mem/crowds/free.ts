/** Lets go of crowd body data and CPU copies of crowd textures once nothing reads them. */
import type * as THREE from 'three';
import { canRelease, releaseCopy } from '../../../core/releaseCopy';
import { memSave } from '../flags';

/** Whether the crowd memory savings are on. */
export const crowdSave = () => memSave('crowds');
/** Whether CPU copies of crowd data held on the GPU may go. */
export const crowdRelease = () => crowdSave() && canRelease();

/** Bytes let go so far, by owner, and how often a released texture was asked for again. */
export const freed = { bytes: 0, by: {} as Record<string, number>, again: 0 };
if (typeof window !== 'undefined' && crowdSave()) (globalThis as { __crowdMem?: unknown }).__crowdMem = freed;

export function note(owner: string, n: number) {
  if (n > 0) { freed.bytes += n; freed.by[owner] = (freed.by[owner] ?? 0) + n; }
  return n;
}

type View = ArrayBufferView & { constructor: new (n: number) => ArrayBufferView };

/** Detaches a buffer now, whoever still points at it. */
export function detach(b: ArrayBufferLike): boolean {
  if (!(b instanceof ArrayBuffer) || !b.byteLength) return false;
  try {
    const t = (b as ArrayBuffer & { transfer?: (n: number) => ArrayBuffer }).transfer;
    if (t) t.call(b, 0); else structuredClone(b, { transfer: [b] });
    return true;
  } catch { return false; }
}

/** Frees one array that nothing reads any more. */
export function freeArray(a: ArrayBufferView | ArrayBuffer | null | undefined, owner: string): number {
  if (!a || !crowdSave()) return 0;
  const b = a instanceof ArrayBuffer ? a : a.buffer, n = b.byteLength;
  return detach(b) ? note(owner, n) : 0;
}

/** Empties every typed array of a decoded mesh that has been copied into its GPU table. */
export function freeMesh(m: object | null | undefined, owner: string): number {
  if (!m || !crowdSave()) return 0;
  const o = m as Record<string, unknown>;
  let n = 0;
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (!ArrayBuffer.isView(v)) continue;
    o[k] = new (v as View).constructor(0);
    n += freeArray(v, owner);
  }
  return n;
}

/** Drops the bytes of an asset pack whose entries have all been read. A later read fetches them again. */
export function freePack(pk: { resident: number; unload(): void } | null | undefined, owner: string) {
  if (!pk || !crowdSave()) return;
  note(owner, pk.resident);
  const p = pk as { park?: () => void; unload(): void };
  if (p.park) p.park(); else p.unload();
}

function drop(t: THREE.Texture, owner: string) {
  const n = letGo(t, owner);
  // Owners never draw a released texture after disposing it; count it should one do so.
  if (n && !t.source.dataReady) t.onUpdate = () => { if (!t.source.dataReady) freed.again++; };
  return n;
}

function letGo(t: THREE.Texture, owner: string) {
  const a = t as THREE.Texture & { isCompressedTexture?: boolean }, img = t.image as { data?: unknown } | null;
  // A texture packer that already let go of its own levels may have left the original pixels behind.
  if (a.isCompressedTexture && !t.source.dataReady && img && ArrayBuffer.isView(img.data)) {
    const v = img.data as Uint8Array, n = v.byteLength;
    img.data = Object.freeze({ released: true, byteLength: n, length: v.length, BYTES_PER_ELEMENT: v.BYTES_PER_ELEMENT });
    return note(owner, n);
  }
  return note(owner, releaseCopy(t, 'crowds'));
}

/** Releases the CPU copy of a fixed texture once it is on the GPU. */
export function fixed<T extends THREE.Texture>(t: T, owner: string): T {
  if (!crowdRelease() || t.onUpdate) return t;
  t.onUpdate = () => {
    if (!t.source.dataReady) return;
    t.onUpdate = null;
    drop(t, owner);
  };
  return t;
}

/** Releases the CPU copy of a texture known to be on the GPU. */
export const dropNow = (t: THREE.Texture, owner: string) => (crowdRelease() ? drop(t, owner) : 0);

/** A disposer made outside its caller's scope, so it keeps only what it disposes. */
export function disposer(...all: { dispose(): void }[]) { return () => { for (const d of all) d.dispose(); }; }
