// Releases CPU copies of fixed dressing and trackside textures.
import type * as THREE from 'three';
import { canRelease, releaseCopy } from '../../../core/releaseCopy';
import { dressingSave, noteFreed } from './stats';

export const canDrop = () => dressingSave() && canRelease();

/** Drop the levels of a compressed texture its owner never reads, edits or uploads again, once it is on the GPU. */
export function dropAfterUpload<T extends THREE.Texture>(t: T, what: string): T {
  if (!canDrop() || t.onUpdate) return t;
  t.onUpdate = () => {
    if (!t.source.dataReady) return;
    t.onUpdate = null;
    noteFreed(what, releaseCopy(t, what));
  };
  return t;
}
