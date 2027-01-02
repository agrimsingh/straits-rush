import * as THREE from 'three';
import { KTX2Loader } from '../../../../perf/mem/loaders/ktx2';
import { pretrimKtx } from '../../../../perf/mem/loaders/trim';
import { assetIO } from '../../../../core/assets-io';
import type { WorldContext } from '../../../../core/world-types';
import { decodeImage } from '../../../vegetation/core/atlas';
import type { AtlasCell, AtlasManifest } from '../../../vegetation/core/model';
import { KTX_INDEX, fingerprint, ktxFamilyIndex, ktxPath, type KtxEntry, type KtxIndex } from '../../../vegetation/runtime/compressed';
import { arrayTexture, uploadAndRelease } from '../../../vegetation/runtime/library';
import { buildMips, resample, type Img } from '../../../vegetation/runtime/mips';
import { NATURE_ASSETS } from '../plan';
import { encodeBC1 } from './bc1';

export const LEAF_ATLASES = ['hero-a/fine', 'hero-a/leaves', 'hero-c/city', 'palms/leaves', 'hero-c/leaves'] as const;
export const Leaf = { Fine: 0, Broad: 1, Under: 2, Palm: 3, Hedge: 4 } as const;
export const Scan = { Paving: 0, Pavers: 1, Pebble: 2, Grass: 3, Bark: 4, Palm: 5, Rock: 6, Mulch: 7 } as const;

export interface Cell extends AtlasCell { layer: number }
export interface NatureAssets {
  leafA: THREE.Texture; leafS: THREE.Texture; scanA: THREE.Texture; scanD: THREE.Texture;
  cells: Record<string, Cell>[];
  bytes: number; compressed: boolean;
  dispose(): void;
}

interface Chain { mips: Img[]; format: number }

const json = <T>(b: ArrayBuffer) => JSON.parse(new TextDecoder().decode(b)) as T;
const fit = (im: Img, n: number): Img => (im.w === n ? im : { w: n, h: n, data: resample(im, n, n) });

/** Split a vertical strip of square tiles into layers. decodeImage flips, so the first tile is last. */
function split(im: Img, n: number): Img[] {
  const count = Math.round(im.h / im.w), per = im.w * im.w * 4, out: Img[] = [];
  for (let i = 0; i < count; i++) {
    const k = count - 1 - i;
    out.push(fit({ w: im.w, h: im.w, data: im.data.slice(k * per, (k + 1) * per) }, n));
  }
  return out;
}

/** The vegetation team's GPU-compressed copies of the atlases, or null when any is missing or stale. */
async function compressedLeaves(ctx: WorldContext, mans: ArrayBuffer[], a: number, s: number): Promise<[Chain[], Chain[]] | null> {
  const r = ctx.renderer;
  if (!['EXT_texture_compression_bptc', 'WEBGL_compressed_texture_s3tc', 'WEBGL_compressed_texture_etc', 'WEBGL_compressed_texture_astc'].some((e) => r.extensions.has(e))) return null;
  const get = (p: string) => assetIO.read(`vegetation/${p}`);
  let loader: KTX2Loader | null = null;
  try {
    const index: Record<string, KtxEntry> = {};
    for (const b of await Promise.all([KTX_INDEX, ktxFamilyIndex('hero-a'), ktxFamilyIndex('hero-c')].map(get))) Object.assign(index, json<KtxIndex>(b).atlases);
    if (!LEAF_ATLASES.every((id, i) => index[id]?.src === fingerprint(mans[i]))) return null;
    const L = (loader = new KTX2Loader().setWorkerLimit(2).detectSupport(r));
    const one = async (id: string, m: 'albedo' | 'surface', n: number): Promise<Chain> => {
      const buf = await get(ktxPath(id, m));
      const t = await new Promise<THREE.CompressedTexture>((ok, no) => L.parse(pretrimKtx(buf, n), ok, no));
      if ((t.format as number) === THREE.RGBAFormat) throw new Error('no compressed format');
      const all = (t.mipmaps as unknown as { data: Uint8Array; width: number; height: number }[]).map((q) => ({ w: q.width, h: q.height, data: q.data }));
      const k = all.findIndex((q) => q.w === n && q.h === n);
      if (k < 0) throw new Error('unexpected mip chain');
      return { mips: all.slice(k), format: t.format };
    };
    const [A, S] = await Promise.all([Promise.all(LEAF_ATLASES.map((id) => one(id, 'albedo', a))), Promise.all(LEAF_ATLASES.map((id) => one(id, 'surface', s)))]);
    return [A, S].every((c) => c.every((x) => x.format === c[0].format && x.mips.length === c[0].mips.length)) ? [A, S] : null;
  } catch (e) {
    console.debug('[nature] compressed atlases unusable, using WebP', e);
    return null;
  } finally { loader?.dispose(); }
}

export async function loadAssets(ctx: WorldContext, leafPx: number, scanPx: number): Promise<NatureAssets> {
  const img = (p: string) => assetIO.read(p).then(decodeImage);
  const surfPx = Math.min(1024, leafPx / 2);
  const bc1 = ctx.renderer.extensions.has('WEBGL_compressed_texture_s3tc') && ctx.renderer.extensions.has('WEBGL_compressed_texture_s3tc_srgb');
  const [manBytes, ga, gd] = await Promise.all([
    Promise.all(LEAF_ATLASES.map((id) => assetIO.read(`vegetation/atlas/${id}.json`))),
    img(`${NATURE_ASSETS}ground-albedo.jpg`), img(`${NATURE_ASSETS}ground-data.jpg`),
  ]);
  const raw = (mips: Img[]): Chain => ({ mips, format: THREE.RGBAFormat });
  let leaves = await compressedLeaves(ctx, manBytes, leafPx, surfPx);
  const compressed = !!leaves;
  if (!leaves) {
    // Uncompressed fallback at half size keeps memory near the compressed budget.
    const n = Math.max(512, leafPx / 2);
    const [A, S] = await Promise.all((['albedo', 'surface'] as const).map((m) => Promise.all(LEAF_ATLASES.map((id) => img(`vegetation/atlas/${id}.${m}.webp`)))));
    leaves = [A.map((a) => raw(buildMips(fit(a, n), 'coverage', n / 4))), S.map((a) => raw(buildMips(fit(a, n / 2), 'plain')))];
  }
  const aniso = Math.min(8, ctx.quality.anisotropy || 4);
  let bytes = 0;
  const make = (c: Chain[], srgb: boolean, an: number) => {
    for (const x of c) for (const m of x.mips) bytes += m.data.byteLength;
    const t = arrayTexture(c.map((x) => x.mips), srgb, an, c[0].format);
    uploadAndRelease(ctx.renderer, t);
    return t;
  };
  const la = make(leaves[0], true, 4), ls = make(leaves[1], false, 1);
  la.wrapS = la.wrapT = ls.wrapS = ls.wrapT = THREE.ClampToEdgeWrapping;
  const G = split(ga, bc1 ? scanPx : Math.min(512, scanPx)).map((a) => buildMips(a, 'opaque'));
  const sa = make(G.map((m) => (bc1 ? { mips: m.map(encodeBC1), format: THREE.RGB_S3TC_DXT1_Format } : raw(m))), true, aniso);
  const sd = make(split(gd, Math.min(512, scanPx / 2)).map((a) => raw(buildMips(a, 'opaque'))), false, Math.min(4, aniso));
  const cells = manBytes.map((b, layer) => Object.fromEntries(Object.entries(json<AtlasManifest>(b).cells).map(([k, c]) => [k, { ...c, layer }])));
  return { leafA: la, leafS: ls, scanA: sa, scanD: sd, cells, bytes, compressed, dispose() { for (const t of [la, ls, sa, sd]) t.dispose(); } };
}

const shared = new Map<string, { p: Promise<NatureAssets>; n: number }>();
/** `loadAssets`, shared between the stretches of one route until the last of them disposes. */
export async function shareAssets(ctx: WorldContext, leafPx: number, scanPx: number): Promise<NatureAssets> {
  const key = `${leafPx}/${scanPx}`;
  let e = shared.get(key);
  if (!e) { shared.set(key, (e = { p: loadAssets(ctx, leafPx, scanPx), n: 0 })); e.p.catch(() => shared.delete(key)); }
  const entry = e;
  entry.n++;
  const a = await entry.p;
  let done = false;
  return { ...a, dispose() { if (done) return; done = true; if (--entry.n === 0) { shared.delete(key); a.dispose(); } } };
}
