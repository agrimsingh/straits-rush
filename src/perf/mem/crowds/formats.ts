/** Narrower texture formats that decode to the same texels. */
import * as THREE from 'three';
import { crowdSave } from './free';

interface Mip { data: Uint8Array; width: number; height: number }

/** Whether every block of a BC3 chain is fully opaque and its colours read the same as BC1. */
function opaqueChain(mips: Mip[]) {
  for (const { data: d } of mips) {
    if (d.length % 16) return false;
    for (let o = 0; o < d.length; o += 16) {
      if (d[o] !== 255 || d[o + 1] !== 255) return false;
      const c0 = d[o + 8]! | (d[o + 9]! << 8), c1 = d[o + 10]! | (d[o + 11]! << 8);
      // BC1 reads such blocks in its three-colour mode, where only index 0 is sure to match.
      if (c0 <= c1 && (c0 < c1 || (d[o + 12]! | d[o + 13]! | d[o + 14]! | d[o + 15]!))) return false;
    }
  }
  return mips.length > 0;
}

/** The colour halves of an opaque BC3 chain as BC1, or null when the chain should stay as it is. */
export function toBC1<M extends Mip>(mips: M[]): M[] | null {
  if (!crowdSave() || !opaqueChain(mips)) return null;
  return mips.map((m) => {
    const d = m.data, out = new Uint8Array(d.length / 2);
    for (let o = 0, p = 0; o < d.length; o += 16, p += 8) for (let k = 0; k < 8; k++) out[p + k] = d[o + 8 + k]!;
    return { ...m, data: out };
  });
}

/** A texture of a BC3 chain, in BC1 where that changes nothing. */
export function bc3(mips: Mip[]): { tex: THREE.CompressedTexture; mips: Mip[]; format: 'bc1' | 'bc3' } {
  const half = toBC1(mips), use = half ?? mips;
  const tex = new THREE.CompressedTexture(use as unknown as ImageData[], use[0]!.width, use[0]!.height, (half ? THREE.RGB_S3TC_DXT1_Format : THREE.RGBA_S3TC_DXT5_Format) as THREE.CompressedPixelFormat);
  return { tex, mips: use, format: half ? 'bc1' : 'bc3' };
}
