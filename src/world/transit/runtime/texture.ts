import * as THREE from 'three';
export function canvasTexture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Marks a dressing texture to be counted in the streaming lease. */
export function counted<T extends THREE.Texture>(t: T): T { t.userData.counted = true; return t; }

/** GPU bytes of a texture with its mipmaps. */
export function textureBytes(t: THREE.Texture | null | undefined): number {
  if (!t) return 0;
  if ((t as THREE.CompressedTexture).isCompressedTexture) return (t.mipmaps as { data: ArrayBufferView }[]).reduce((s, m) => s + m.data.byteLength, 0);
  const im = t.image as { width?: number; height?: number } | undefined;
  return im?.width && im.height ? im.width * im.height * 4 * (t.generateMipmaps ? 4 / 3 : 1) : 0;
}
