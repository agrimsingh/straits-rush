import type * as THREE from 'three';
import { canRelease } from '../../../core/releaseCopy';
import { decodeBC } from '../../../world/engine/assets/textures';
import { memSave } from '../flags';
import { repaint } from './lmpack';

/** Originals of block-compressed textures whose raw pixels were let go. */
export const shedStats = { textures: 0, bytes: 0, restored: 0 };

interface Level { data: Uint8Array; width: number; height: number }

const shed = new WeakSet<object>();
export const isShed = (t: THREE.Texture) => shed.has(t.source);
/** The texture has fresh pixels again. */
export const unshed = (t: THREE.Texture) => { shed.delete(t.source); };

function flipRows(px: Uint8Array, w: number, h: number) {
  const row = w * 4, out = new Uint8Array(px.length);
  for (let y = 0; y < h; y++) out.set(px.subarray(y * row, (y + 1) * row), (h - 1 - y) * row);
  return out;
}

/**
 * Free the raw pixels of `t`, which materials no longer use because a block-compressed copy replaced it.
 * The texture keeps its size, so memory counts stay the same. Should anything upload `t` again, its
 * pixels are rebuilt from the compressed copy just before the upload.
 */
export function shedOriginal(t: THREE.Texture, copy: THREE.Texture, alpha: boolean): boolean {
  if (!memSave('loaders') || !canRelease()) return false;
  const a = t as any, src = t.source as any, img = src.data;
  if (!img || shed.has(src) || !src.dataReady || t.onUpdate) return false;
  const { width, height } = img, level = () => (copy.mipmaps as unknown as Level[])[0], top = level();
  if (!top || top.width !== width || top.height !== height) return false;
  const raw = !!a.isDataTexture, flip = !!t.flipY;
  const clamped = raw && img.data instanceof Uint8ClampedArray;
  if (!raw && typeof ImageData === 'undefined') return false;

  let restored: unknown = null;
  const restore = () => {
    if (restored) return;
    shedStats.restored++;
    if (repaint(t)) { shed.delete(src); restored = src.data; return; }
    const blocks = level()?.data;
    if (!ArrayBuffer.isView(blocks)) { src.dataReady = false; restored = stub; return; }
    let px = decodeBC(blocks, width, height, alpha);
    if (flip) px = flipRows(px, width, height);
    const bytes = new Uint8ClampedArray(px.buffer as ArrayBuffer, px.byteOffset, px.byteLength);
    restored = raw ? { data: clamped ? bytes : px, width, height } : new ImageData(bytes, width, height);
    src.data = restored;
  };
  // three.js reads `complete` right before it uploads a texture.
  const stub = {
    width, height,
    ...(raw ? { data: Object.freeze({ released: true, byteLength: width * height * 4, length: width * height * 4, BYTES_PER_ELEMENT: 1 }) } : {}),
    get complete() { restore(); return true; },
  };

  if (raw) img.data = stub.data;
  else if (typeof img.close === 'function') img.close();
  else img.width = img.height = 0;
  src.data = stub;
  shed.add(src);
  shedStats.textures++; shedStats.bytes += width * height * 4;
  return true;
}

/** `shedOriginal` once the slots have swapped and uploads of the original already queued have run. */
export function shedLater(t: THREE.Texture, copy: THREE.Texture, alpha: boolean, ms = 2000, still: () => boolean = () => true) {
  if (!memSave('loaders') || !canRelease()) return;
  const v = t.version;
  const go = () => { if (t.version === v && still()) shedOriginal(t, copy, alpha); };
  setTimeout(go, ms);
}
