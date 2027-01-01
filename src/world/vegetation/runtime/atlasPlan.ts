/** Which atlases share a texture array and at what size. Pure, so offline tools can plan the same way. */
import type { AtlasManifest } from '../core/model';
import { LIMITS } from './budget';
import type { KtxEntry } from './compressed';
import { MAX_LAYERS } from './grade';
import { isHeroAtlas } from './hero';

const mb = (size: number, layers: number, bpp = 4) => (size * size * bpp * 1.34 * layers) / 1048576;

/** Largest power-of-two layer sizes that fit `budget` MB. Surface maps give way before albedo. */
export function atlasSizes(want: number, layers: number, level: number, o: { compressed?: boolean; bark?: boolean; budget?: number; cap?: number } = {}): [number, number] {
  const L = LIMITS[level], bpp = o.compressed ? 1 : 4, budget = o.budget ?? L.atlasMB;
  let a = 256;
  const cap = o.cap ?? (o.bark ? L.barkCap : L.atlasCap);
  while (a < want && a < cap) a *= 2;
  let s = level <= 1 || o.bark || o.compressed ? Math.max(256, a / 2) : a;
  while (a > 256 && mb(a, layers, bpp) + mb(s, layers, bpp) > budget) {
    if (s > 512 || s === a) s /= 2;
    else { a /= 2; s = level > 1 ? a : Math.max(256, a / 2); }
  }
  return [a, s];
}

/**
 * Split texture memory between bark, hero foliage and the older foliage. Hero atlases are served
 * first; room is left for impostors. Returns MB for [bark, hero, older].
 */
export function splitTextures(level: number, need: [number, number, number]): [number, number, number] {
  const L = LIMITS[level], room = L.texMB - L.impMB * 0.4;
  const bark = Math.min(need[0], L.atlasMB * 0.2);
  const left = room - bark;
  const hero = Math.min(need[1], left - Math.min(need[2], left * 0.25));
  return [bark, Math.max(hero, 1), Math.max(left - hero, 1)];
}

export interface AtlasGroup { ids: string[]; bark: boolean; budget: number; cap?: number; want: number; packed: [number, number] | null; plain: [number, number] }
export interface AtlasPlan { bark: AtlasGroup; big: AtlasGroup; leaf: AtlasGroup }

/** `packed(id)` is the usable KTX2 entry of an atlas, or undefined. */
export function planAtlases(present: string[], manifests: Record<string, AtlasManifest>, level: number, packed: (id: string) => KtxEntry | undefined): AtlasPlan {
  const allLeaf = present.filter((i) => manifests[i].kind === 'foliage'), barkIds = present.filter((i) => manifests[i].kind !== 'foliage');
  const packable = (g: string[]) => g.length > 0 && g.every((i) => !!packed(i));
  // Hero and oversized atlases get their own array, so drafts don't change how the city's atlases load.
  const wantsBig = (i: string) => isHeroAtlas(i) || (level >= 1 && (packed(i)?.albedo ?? 0) > 2048);
  let bigIds = allLeaf.filter(wantsBig).slice(0, MAX_LAYERS);
  let leafIds = allLeaf.filter((i) => !bigIds.includes(i));
  // One atlas without usable KTX2 must not push the others back to WebP: it joins the other array.
  if (!packable(bigIds)) {
    const good = bigIds.filter((i) => !!packed(i));
    if (good.length) { leafIds = [...leafIds, ...bigIds.filter((i) => !packed(i))]; bigIds = good; }
  }
  const L = LIMITS[level];
  const wantOf = (g: string[]) => Math.max(...g.map((i) => Math.max(...(manifests[i].size ?? [1024]))));
  // Shares are fixed up front so the groups load in parallel.
  const need = (g: string[], bark: boolean, cap: number) => {
    if (!g.length) return 0;
    const c = packable(g), [a, s] = atlasSizes(wantOf(g), g.length, level, { compressed: c, bark, budget: Infinity, cap });
    return (mb(a, g.length, c ? 1 : 4) + mb(s, g.length, c ? 1 : 4)) * 1.01;
  };
  const bigCap = level >= 1 ? 4096 : L.atlasCap;
  const share = bigIds.length ? splitTextures(level, [need(barkIds, true, L.barkCap), need(bigIds, false, bigCap), need(leafIds, false, L.atlasCap)])
    : [L.atlasMB * 0.2, 0, L.atlasMB * (barkIds.length ? 0.8 : 1)];
  const group = (ids: string[], bark: boolean, budget: number, cap?: number): AtlasGroup => {
    const want = ids.length ? wantOf(ids) : 0;
    let sizes: [number, number] | null = null;
    if (packable(ids)) {
      const top = Math.min(...ids.map((i) => packed(i)!.albedo)), topS = Math.min(...ids.map((i) => packed(i)!.surface));
      const [a, s] = atlasSizes(want, ids.length, level, { compressed: true, bark, budget, cap });
      sizes = [Math.min(a, top), Math.min(s, topS)];
    }
    return { ids, bark, budget, cap, want, packed: sizes, plain: atlasSizes(want, ids.length, level, { bark, budget }) };
  };
  return { bark: group(barkIds, true, share[0]), big: group(bigIds, false, share[1], bigCap), leaf: group(leafIds, false, share[2]) };
}
