import type * as THREE from 'three';
import { releaseAfterUpload } from '../../../core/releaseCopy';
import { vehiclesSave } from './gate';

/** Drop the CPU pixels, once uploaded, of textures generated once and never read, edited or disposed while in use. */
export function releaseFixed(owner: string, textures: THREE.Texture[]) {
  if (vehiclesSave()) for (const t of textures) releaseAfterUpload(t, owner);
}

/** `releaseFixed` for one texture; images other than data textures pass through. */
export function fixed<T extends THREE.Texture>(t: T, owner: string): T {
  const d = t as { isDataTexture?: boolean; isDataArrayTexture?: boolean };
  if (d.isDataTexture || d.isDataArrayTexture) releaseFixed(owner, [t]);
  return t;
}
