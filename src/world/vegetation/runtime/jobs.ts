/** Load-time work shared by the worker and the main-thread fallback. */
import { decodeImage } from '../core/atlas';
import { SPECIES } from '../core/catalog';
import type { AtlasManifest, SpeciesDef } from '../core/model';
import { readModel } from './heroPack';
import type { SplitHead } from './split';
import { prepareModel, transferables, type LayerInfo, type PreparedModel } from './merge';
import { buildMips, impostorMips, resample, type Img } from './mips';
import { discoverSpecies, fallbackOf } from './species';
import { TEST_PREFIX, testTextures } from './testplants';

export type Job =
  | { type: 'mips'; id: string; leaf: boolean; size: number; surfSize: number; albedo?: ArrayBuffer; surface?: ArrayBuffer }
  | { type: 'model'; id: string; variant: number; test: boolean; layers: Record<string, LayerInfo>; manifests: Record<string, AtlasManifest>; baked?: ArrayBuffer; legacy?: boolean; level?: number; back?: number }
  | { type: 'imp'; a: Uint8Array; b: Uint8Array; w: number; h: number; tile: number; levels: number };

export interface AtlasMips { albedo: Img[]; surface: Img[] }

/** Baked models may be gzip-compressed inside the .bin. */
export async function inflate(b: ArrayBuffer): Promise<ArrayBuffer> {
  const u = new Uint8Array(b, 0, Math.min(2, b.byteLength));
  if (u[0] !== 0x1f || u[1] !== 0x8b) return b;
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

const found = new Map<number, Promise<Map<string, SpeciesDef>>>();

export async function runJob(j: Job): Promise<{ result: AtlasMips | PreparedModel; transfer: ArrayBuffer[] }> {
  if (j.type === 'mips') {
    let A: Img, S: Img;
    if (j.id.startsWith(TEST_PREFIX)) {
      const t = testTextures(j.id);
      A = { w: t.w, h: t.h, data: t.albedo }; S = { w: t.w, h: t.h, data: t.surface };
    } else [A, S] = await Promise.all([decodeImage(j.albedo!), decodeImage(j.surface!)]);
    const fit = (i: Img, n: number): Img => ({ w: n, h: n, data: resample(i, n, n) });
    const result = { albedo: buildMips(fit(A, j.size), j.leaf ? 'coverage' : 'opaque', j.size / 4), surface: buildMips(fit(S, j.surfSize), 'plain') };
    return { result, transfer: [...result.albedo, ...result.surface].map((m) => m.data.buffer as ArrayBuffer) };
  }
  if (j.type === 'imp') {
    const r = impostorMips(j.a, j.b, j.w, j.h, j.tile, j.levels);
    const result = { albedo: r.a, surface: r.b };
    return { result, transfer: [...r.a, ...r.b].map((m) => m.data.buffer as ArrayBuffer) };
  }
  const level = j.level ?? 1;
  if (!found.has(level)) found.set(level, discoverSpecies(j.test, false, level));
  let def = (await found.get(level)!).get(j.id);
  for (let k = j.back ?? (j.legacy ? 1 : 0); def && k > 0; k--) def = fallbackOf(def) ?? def;
  if (!def) throw new Error(`no species ${j.id}`);
  // `build` may be async, for families with a loader of their own.
  const model = await (j.baked ? readModel(await inflate(j.baked)) : def.build(j.variant, (a) => {
    const m = j.manifests[a];
    if (!m) throw new Error(`atlas ${a} missing`);
    return m;
  }));
  const hero = !!def.hero || SPECIES[def.id].family === 'hero', held = (model as { split?: SplitHead }).split?.held;
  if (held?.length && !hero) throw new Error('split models need the hero path');
  const result = prepareModel(model, SPECIES[def.id].kind, j.layers, hero, held);
  result.species = def.id; result.variant = j.variant;
  return { result, transfer: transferables(result) };
}
