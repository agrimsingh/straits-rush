// Further textures the packer may compress, and which of the known ones are fixed.
import * as THREE from 'three';
import { gpuMemOn } from '../../gpumem/flags';
import type { Rule } from '../../gpumem/rules';
import type { Codec } from './codecs';
import { gpuTexOn } from './on';
import { isPaintedOnce } from './once';

export interface LeanRule extends Rule {
  /** May be packed before its first upload. */ early?: boolean;
  /** Block format other than BC1/BC3. */ codec?: Codec;
  /** Fixed for good: the pixels may be read back from the GPU after the owner let them go. */ gpu?: boolean;
  /** The canvas or bitmap behind it is never used again and may be freed once packed. */ shed?: boolean;
}

/** Fixed data textures whose owners never touch the pixels, so packing need not wait for a draw. */
const EARLY = new Set(['bTiles', 'cbTex', 'cTex', 'nbMap']);
/**
 * Atlases painted once per build, private to one owner and freed with it. `rpAtlas` and the trackside signs are
 * repainted later. `dAtlas` covers many owners, some of which share or read their atlas, so only marked ones count.
 */
const FIXED = new Set(['edge-layer|uAtlas', 'edge-surface|uAtlas', 'river-run-surface|uAtlas', 'roads-it-bayfront-bake|bAtlas', 'sky-southbeach-b|map']);

const memo = new Map<string, LeanRule>();

export function leanRule(key: string, mat: string, rule: LeanRule, t?: THREE.Texture): LeanRule {
  if (!gpuTexOn()) return rule;
  const id = `${mat}|${key}`, early = EARLY.has(key) && !!(rule.drop || rule.final), shed = (key === 'dAtlas' && isPaintedOnce(t)) || FIXED.has(id);
  if (!early && !shed) return rule;
  let r = memo.get(id);
  if (!r) memo.set(id, (r = early ? { ...rule, early: true } : { ...rule, final: true, shed: true }));
  return r;
}

const PHOTO: LeanRule = { minDb: 33, opaque: true, final: true, shed: true };
const PAIR: LeanRule = { minDb: 40, codec: 'bc5', gpu: true };

// Relief and normal maps stay raw, `fTiles` among them, as do the marginal `stCloth`, `cAlb` and `fLeaves`.
const EXTRA: [RegExp, string, LeanRule][] = [
  [/^(flyer|fixtures2?)-/, 'fAtlas', PHOTO],
  [/^trace-/, 'tAtlas', PHOTO],
  [/^standrig-/, 'fnKitMap', PAIR],
  [/^lookdev-sky-square-7$/, 'qAtlas', PAIR],
  [/^veg-imp/, 'vegImpA', { minDb: 30, chain: true, gpu: true }],
];

type Lookup = (key: string, mat: string, t: THREE.Texture) => LeanRule | null;
const more = gpuMemOn('more');

/** Whether a texture under `rule` may stay packed for good once its source pixels are gone. */
export const fixedForGood = (r: LeanRule) => !!(r.gpu || r.shed || r.drop || r.final);

/** `base` widened by the rules here. Other systems that let go of pixels should ask this which textures to spare. */
export const withExtra = (base: Lookup): Lookup => (key, mat, t) => {
  const r = base(key, mat, t);
  if (!gpuTexOn()) return r;
  if (r) return leanRule(key, mat, r, t);
  return more && !mat.startsWith('landmark') && !t.userData?.shared ? extraRule(key, mat, t) : null;
};

const have = new Set<Codec>();
export const hasCodec = (c: Codec) => have.has(c);
/** Note which extra block formats this GPU reads. */
export function setCodecs(r: THREE.WebGLRenderer | null) {
  have.clear();
  if (r?.extensions.has('EXT_texture_compression_rgtc')) { have.add('bc4'); have.add('bc5'); }
  if (r?.extensions.has('EXT_texture_compression_bptc')) have.add('bc7');
}

const found = new Map<string, LeanRule | null>();

export function extraRule(key: string, mat: string, t: THREE.Texture): LeanRule | null {
  if (!gpuTexOn()) return null;
  const id = `${mat}|${key}`;
  let r = found.get(id);
  if (r === undefined) {
    r = EXTRA.find(([m, k]) => k === key && m.test(mat))?.[2] ?? null;
    found.set(id, r);
  }
  if (!r || (r.codec && !have.has(r.codec))) return null;
  // BC4 and BC5 have no sRGB form.
  if ((r.codec === 'bc4' || r.codec === 'bc5') && THREE.ColorManagement.getTransfer(t.colorSpace) === THREE.SRGBTransfer) return null;
  return r;
}

export function codecFormat(c: Codec, srgb: boolean): { three: THREE.CompressedPixelFormat; gl: number; block: number } {
  switch (c) {
    case 'bc4': return { three: THREE.RED_RGTC1_Format as THREE.CompressedPixelFormat, gl: 0x8dbb, block: 8 };
    case 'bc5': return { three: THREE.RED_GREEN_RGTC2_Format as THREE.CompressedPixelFormat, gl: 0x8dbd, block: 16 };
    case 'bc7': return { three: THREE.RGBA_BPTC_Format as THREE.CompressedPixelFormat, gl: srgb ? 0x8e8d : 0x8e8c, block: 16 };
    default: { const never: never = c; throw new Error(`unknown codec ${never}`); }
  }
}
