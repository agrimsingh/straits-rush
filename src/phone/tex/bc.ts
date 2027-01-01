/** Software decoding of desktop block formats for GPUs that lack them. */
import * as THREE from 'three';
import { decodeBC } from '../../world/engine/assets/textures';
import type { TexCaps } from './formats';

type BcKind = 'bc1' | 'bc1a' | 'bc2' | 'bc3' | 'bc4' | 'bc5' | 'bc7' | 'bc6';
const KINDS = new Map<number, BcKind>([
  [THREE.RGB_S3TC_DXT1_Format, 'bc1'], [THREE.RGBA_S3TC_DXT1_Format, 'bc1a'], [THREE.RGBA_S3TC_DXT3_Format, 'bc2'], [THREE.RGBA_S3TC_DXT5_Format, 'bc3'],
  [THREE.RED_RGTC1_Format, 'bc4'], [THREE.SIGNED_RED_RGTC1_Format, 'bc4'], [THREE.RED_GREEN_RGTC2_Format, 'bc5'], [THREE.SIGNED_RED_GREEN_RGTC2_Format, 'bc5'],
  [THREE.RGBA_BPTC_Format, 'bc7'], [THREE.RGB_BPTC_SIGNED_Format, 'bc6'], [THREE.RGB_BPTC_UNSIGNED_Format, 'bc6'],
]);

export const isBC = (format: number) => KINDS.has(format);

/** Whether the GPU can take this three.js format as it is. */
export function gpuSupports(format: number, caps: TexCaps): boolean {
  const k = KINDS.get(format);
  if (k) return k === 'bc4' || k === 'bc5' ? caps.rgtc : k === 'bc7' || k === 'bc6' ? caps.bc7 : caps.s3tc;
  if (format >= THREE.RGBA_ASTC_4x4_Format && format <= THREE.RGBA_ASTC_12x12_Format) return caps.astc;
  if (format >= 0x9270 && format <= 0x9279) return caps.etc2;
  return true;
}

function channel(d: Uint8Array, o: number, pal: Uint8Array, out: Uint8Array, w: number, h: number, bx: number, by: number, c: number) {
  const a = d[o], b = d[o + 1];
  pal[0] = a; pal[1] = b;
  if (a > b) for (let i = 1; i < 7; i++) pal[i + 1] = ((7 - i) * a + i * b) / 7;
  else { for (let i = 1; i < 5; i++) pal[i + 1] = ((5 - i) * a + i * b) / 5; pal[6] = 0; pal[7] = 255; }
  for (let i = 0; i < 16; i++) {
    const x = bx + (i & 3), y = by + (i >> 2);
    if (x >= w || y >= h) continue;
    const bit = i * 3, p = o + 2 + (bit >> 3);
    out[(y * w + x) * 4 + c] = pal[((d[p] | (d[p + 1] << 8)) >> (bit & 7)) & 7];
  }
}

/** RGBA8 pixels for one image of BC data. BC6 and BC7, which no shipped asset uses, become flat grey. */
export function decodeBlocks(format: number, src: ArrayBufferView, w: number, h: number): Uint8Array {
  const d = new Uint8Array(src.buffer, src.byteOffset, src.byteLength), k = KINDS.get(format);
  if (k === 'bc1' || k === 'bc1a') return decodeBC(d, w, h, false, k === 'bc1a');
  if (k === 'bc3') return decodeBC(d, w, h, true);
  const out = new Uint8Array(w * h * 4), pal = new Uint8Array(8);
  if (k === 'bc2') {
    const n = d.length >> 4, col = new Uint8Array(n * 8);
    for (let i = 0; i < n; i++) col.set(d.subarray(i * 16 + 8, i * 16 + 16), i * 8);
    // BC2 colour blocks always use four colours.
    for (let i = 0; i < n; i++) {
      const o = i * 8, c0 = col[o] | (col[o + 1] << 8), c1 = col[o + 2] | (col[o + 3] << 8);
      if (c0 <= c1) {
        col[o] = c1 & 255; col[o + 1] = c1 >> 8; col[o + 2] = c0 & 255; col[o + 3] = c0 >> 8;
        if (c0 === c1) { col[o + 2] = 0; col[o + 3] = 0; col.fill(0, o + 4, o + 8); if (!c0) continue; }
        else for (let j = 4; j < 8; j++) col[o + j] ^= 0x55;
      }
    }
    out.set(decodeBC(col, w, h, false));
    let o = 0;
    for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4, o += 16) for (let i = 0; i < 16; i++) {
      const x = bx + (i & 3), y = by + (i >> 2);
      if (x < w && y < h) out[(y * w + x) * 4 + 3] = ((d[o + (i >> 1)] >> ((i & 1) * 4)) & 15) * 17;
    }
    return out;
  }
  if (k === 'bc4' || k === 'bc5') {
    for (let i = 3; i < out.length; i += 4) out[i] = 255;
    let o = 0;
    for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4) {
      channel(d, o, pal, out, w, h, bx, by, 0); o += 8;
      if (k === 'bc5') { channel(d, o, pal, out, w, h, bx, by, 1); o += 8; }
    }
    return out;
  }
  out.fill(128);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  return out;
}

/** Replace the blocks of a compressed texture with RGBA8 in place, keeping its identity. */
export function decodeInPlace(t: THREE.Texture): void {
  const a = t as any, format = t.format;
  const conv = (mips: any[], layers: number) => mips.map((m) => {
    const src: Uint8Array = m.data, per = src.byteLength / layers, one = m.width * m.height * 4;
    if (layers === 1) return { data: decodeBlocks(format, src, m.width, m.height), width: m.width, height: m.height };
    const data = new Uint8Array(one * layers), all = new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
    for (let i = 0; i < layers; i++) data.set(decodeBlocks(format, all.subarray(i * per, (i + 1) * per), m.width, m.height), i * one);
    return { data, width: m.width, height: m.height };
  });
  if (a.isCompressedCubeTexture) for (const f of t.image as any[]) { f.mipmaps = conv(f.mipmaps, 1); f.format = THREE.RGBAFormat; f.type = THREE.UnsignedByteType; }
  else a.mipmaps = conv(a.mipmaps, a.isCompressedArrayTexture ? a.image.depth : 1);
  a.format = THREE.RGBAFormat; a.type = THREE.UnsignedByteType;
}
