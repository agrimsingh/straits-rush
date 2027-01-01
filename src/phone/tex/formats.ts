/** Which GPU format a Basis texture becomes. Shared by the page and the transcoder worker. */

export type TexFamily = 'astc' | 'etc2' | 'bc' | 'rgba';
export type GpuFormat = 'astc4x4' | 'etc2-rgb' | 'etc2-rgba' | 'bc7' | 'bc1' | 'bc3' | 'rgba8';

export interface TexCaps { astc: boolean; etc2: boolean; bc7: boolean; s3tc: boolean; rgtc: boolean }
export const NO_CAPS: TexCaps = { astc: false, etc2: false, bc7: false, s3tc: false, rgtc: false };

/** Basis transcoder target ids. */
export const BASIS_TARGET: Record<GpuFormat, number> = { 'etc2-rgb': 0, 'etc2-rgba': 1, bc1: 2, bc3: 3, bc7: 6, astc4x4: 10, rgba8: 13 };

export interface FormatChoice { caps: TexCaps; force?: TexFamily }

export function parseForce(v: string | null | undefined): TexFamily | undefined {
  const f = v?.toLowerCase();
  return f === 'astc' || f === 'etc2' || f === 'bc' || f === 'rgba' ? f : undefined;
}

/** The family this device prefers: ASTC, then ETC2, then BC, then RGBA. */
export function preferredFamily({ caps, force }: FormatChoice): TexFamily {
  if (force === 'rgba') return 'rgba';
  if (force === 'bc' && (caps.bc7 || caps.s3tc)) return 'bc';
  if (force === 'etc2' && caps.etc2) return 'etc2';
  if (caps.astc) return 'astc';
  if (caps.etc2) return 'etc2';
  if (caps.bc7 || caps.s3tc) return 'bc';
  return 'rgba';
}

/**
 * Target for one texture. Opaque ETC1S goes to ETC2 even where ASTC exists: ETC1S is ETC1 data,
 * so that copy is exact and takes half the memory of ASTC. `force: 'astc'` keeps ASTC throughout.
 */
export function pickFormat(c: FormatChoice, codec: 'etc1s' | 'uastc', alpha: boolean): GpuFormat {
  const fam = preferredFamily(c);
  switch (fam) {
    case 'astc': return codec === 'etc1s' && !alpha && c.caps.etc2 && c.force !== 'astc' ? 'etc2-rgb' : 'astc4x4';
    case 'etc2': return alpha ? 'etc2-rgba' : 'etc2-rgb';
    case 'bc':
      if (c.caps.s3tc && (!c.caps.bc7 || (codec === 'etc1s' && !alpha))) return alpha ? 'bc3' : 'bc1';
      return 'bc7';
    case 'rgba': return 'rgba8';
    default: { const never: never = fam; throw new Error(`unknown format ${never}`); }
  }
}

/** One format that suits every layer of an array. */
export function arrayFormat(c: FormatChoice): GpuFormat { return pickFormat(c, 'uastc', true); }

/** Leading mip levels to skip so the longest edge fits `max`. */
export function mipsToSkip(w: number, h: number, levels: number, max: number): number {
  let i = 0;
  while (i < levels - 1 && Math.max(w >> i, h >> i) > max) i++;
  return i;
}

export interface KtxHeader { vk: number; width: number; height: number; depth: number; layers: number; faces: number; levels: number; scheme: number }

export function ktxHeader(buf: ArrayBuffer): KtxHeader | null {
  if (buf.byteLength < 80) return null;
  const d = new DataView(buf);
  if (d.getUint32(0) !== 0xab4b5458 || d.getUint32(4) !== 0x203230bb) return null;
  const u = (o: number) => d.getUint32(o, true);
  return { vk: u(12), width: u(20), height: u(24), depth: u(28), layers: u(32), faces: u(36), levels: u(40), scheme: u(44) };
}
