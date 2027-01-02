/** Loads atlases and models off the main thread and packs foliage and bark into separate texture arrays. */
import { CompressedArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three';
import type { CompressedTexture, WebGLRenderer } from 'three';
import { KTX2Loader } from '../../../perf/mem/loaders/ktx2';
import { pretrimKtx } from '../../../perf/mem/loaders/trim';
import { fingerprint, KTX_INDEX, ktxFamilyIndex, ktxPath, type KtxEntry, type KtxIndex } from './compressed';
import { host } from '../core/env';
import { atlasPath, modelPath, type AtlasManifest, type SpeciesDef } from '../core/model';
import type { SpeciesId } from '../core/catalog';
import { runJob, type AtlasMips, type Job } from './jobs';
import { hasImpostor, type LayerInfo, type MergedLod, type PreparedModel } from './merge';
import { SPECIES, SPECIES_IDS } from '../core/catalog';
import type { Img } from './mips';
import { discoverSpecies, fallbackOf, resolveSpecies } from './species';
import { planAtlases, type AtlasGroup } from './atlasPlan';
import { bootSize, piecePath, pickTrim, readDerivedIndex, trimmedPath, type DerivedIndex } from './derived';
import { assetIO, isNotFound } from '../../../core/assets-io';
import { neededVariants } from './usage';
import { heroLook, isHeroAtlas } from './hero';
import { contactOf } from './trunkContact';
import { BIG_LAYER, GRADE_LAYERS, leafGrade, MAX_LAYERS } from './grade';
import { SPRAY_SOURCE } from '../nearleaf/clusters';
import { TEST_PREFIX, testManifests } from './testplants';
import * as site from '../sitetrees/models';
import type { SiteSet } from '../sitetrees/sets';

export { atlasSizes, splitTextures } from './atlasPlan';

export const tryBytes = (rel: string): Promise<ArrayBuffer | null> => host.load(rel).catch(() => null);
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

export class Pool {
  private workers: { w: Worker; busy: boolean; fail?: (e: Error) => void }[] = [];
  private queue: { job: Job; ok: (v: any) => void; no: (e: Error) => void; move: Transferable[] }[] = [];
  private n = 0;
  private dead = false;
  constructor() {
    const k = Math.max(1, Math.min(3, ((globalThis.navigator?.hardwareConcurrency ?? 4) >> 1)));
    try {
      for (let i = 0; i < k; i++) {
        const slot: { w: Worker; busy: boolean; fail?: (e: Error) => void } = { w: new Worker(new URL('./build.worker.ts', import.meta.url), { type: 'module' }), busy: false };
        slot.w.onerror = (e) => { e.preventDefault(); this.kill(); slot.fail?.(new Error('__worker')); };
        this.workers.push(slot);
      }
    } catch { this.kill(); }
  }
  run<T>(job: Job, move: Transferable[] = []): Promise<T> { return new Promise((ok, no) => { this.queue.push({ job, ok, no, move }); this.pump(); }); }
  private pump() {
    while (this.queue.length) {
      if (this.dead) { const t = this.queue.shift()!; void tick().then(() => runJob(t.job)).then((r) => t.ok(r.result), t.no); continue; }
      const s = this.workers.find((x) => !x.busy);
      if (!s) return;
      const t = this.queue.shift()!, n = ++this.n;
      s.busy = true;
      s.fail = () => { this.queue.unshift(t); this.pump(); };
      s.w.onmessage = (e: MessageEvent) => {
        s.busy = false; s.fail = undefined;
        if (e.data.error) t.no(new Error(e.data.error)); else t.ok(e.data.result);
        this.pump();
      };
      s.w.postMessage({ n, job: t.job }, t.move);
    }
  }
  private kill() { this.dead = true; for (const s of this.workers) { s.w.terminate(); const f = s.fail; s.fail = undefined; f?.(new Error('__worker')); } this.workers = []; }
  dispose() { this.kill(); }
}

/** Concatenate per-layer mip chains into one array texture. */
export function arrayTexture(chains: Img[][], srgb: boolean, aniso: number, format: number = RGBAFormat) {
  const levels = chains[0].length, depth = chains.length;
  const mips = Array.from({ length: levels }, (_, l) => {
    const { w, h, data: first } = chains[0][l], per = first.byteLength, data = new Uint8Array(per * depth);
    chains.forEach((c, i) => data.set(c[l].data, i * per));
    return { data, width: w, height: h };
  });
  const t = new CompressedArrayTexture(mips, mips[0].width, mips[0].height, depth, format as any);
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = aniso; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

export function uploadAndRelease(r: WebGLRenderer, t: CompressedArrayTexture) {
  r.initTexture(t);
  for (const m of t.mipmaps as { data: unknown }[]) m.data = null;
}

const nextFrame = () => new Promise<void>((ok) => { const id = setTimeout(ok, 50); requestAnimationFrame(() => { clearTimeout(id); ok(); }); });
/** Uploads from parallel groups take turns, so one frame carries one slice. */
let uploadQueue: Promise<unknown> = Promise.resolve();

/**
 * Build and upload an array a slice at a time, yielding between slices, so that tens of megabytes
 * arriving during boot don't stall one frame.
 */
export function uploadPaced(r: WebGLRenderer, chains: Img[][], srgb: boolean, aniso: number, format: number, slice = 4 << 20): Promise<CompressedArrayTexture> {
  const job = uploadQueue.then(async () => {
    if (format === (RGBAFormat as number)) return uploadSliced(r, chains, srgb, aniso, nextFrame, () => true, slice);
    const depth = chains.length, per = chains[0].reduce((n, m) => n + m.data.byteLength, 0);
    const t = arrayTexture(chains, srgb, aniso, format);
    if (per * depth > slice && depth > 1) {
      t.source.dataReady = false;
      r.initTexture(t);
      t.source.dataReady = true;
      const step = Math.max(1, Math.floor(slice / per));
      for (let i = 0; i < depth; i += step) {
        await nextFrame();
        for (let k = i; k < Math.min(depth, i + step); k++) t.addLayerUpdate(k);
        t.needsUpdate = true;
        r.initTexture(t);
        r.getContext().flush();
      }
    }
    uploadAndRelease(r, t);
    return t;
  });
  uploadQueue = job.catch(() => {});
  return job;
}

/**
 * Same result as `uploadAndRelease(r, arrayTexture(chains, ...))`, sent a few megabytes at a time
 * so that a large atlas arriving mid-race does not stall one frame. Each slice is flushed:
 * queued uploads otherwise block the main thread once the command buffer fills.
 */
export async function uploadSliced(r: WebGLRenderer, chains: Img[][], srgb: boolean, aniso: number, pause: () => Promise<unknown>, alive: () => boolean, slice = 3 << 20) {
  const levels = chains[0].length, depth = chains.length;
  const mips = chains[0].map((m) => ({ data: null as unknown as Uint8Array, width: m.w, height: m.h }));
  const t = new CompressedArrayTexture(mips, mips[0].width, mips[0].height, depth, RGBAFormat as any);
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = aniso; t.generateMipmaps = false; t.needsUpdate = true;
  t.source.dataReady = false;
  r.initTexture(t);
  const handle = (r.properties.get(t) as { __webglTexture?: WebGLTexture }).__webglTexture;
  if (!handle) { t.dispose(); const whole = arrayTexture(chains, srgb, aniso); uploadAndRelease(r, whole); return whole; }
  const gl = r.getContext() as WebGL2RenderingContext, st = r.state;
  let sent = 0;
  for (let i = 0; i < depth; i++) for (let l = 0; l < levels; l++) {
    const { w, h, data } = chains[i][l], row = w * 4, step = Math.max(1, Math.floor(slice / row));
    for (let y = 0; y < h; y += step) {
      if (sent >= slice) { sent = 0; gl.flush(); await pause(); if (!alive()) { t.dispose(); return t; } }
      const n = Math.min(step, h - y);
      st.bindTexture(gl.TEXTURE_2D_ARRAY, handle);
      st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      st.pixelStorei(gl.UNPACK_ALIGNMENT, t.unpackAlignment);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, y, i, w, n, 1, gl.RGBA, gl.UNSIGNED_BYTE, data, y * row);
      sent += n * row;
    }
  }
  return t;
}

export interface AtlasSet { albedo: CompressedArrayTexture; surface: CompressedArrayTexture }

export interface Library extends AtlasSet {
  models: PreparedModel[];
  bark: AtlasSet;
  /** Compressed foliage atlases larger than 2048, kept at full size in their own array. */
  big: AtlasSet | null;
  /** Albedo correction per foliage layer. */
  grades: [number, number, number][];
  /** Shading multipliers per layer of `big`. */
  looks?: number[][];
  /** Contact shade strength per species. */
  contact?: Record<string, number>;
  mipsMs: number; modelsMs: number; textureMB: number; atlasSize: number; atlases: number;
  /** Whether foliage is GPU-compressed. */
  compressed: boolean;
  failed: string[];
  /** Finer levels left for later, when `LibraryOpts.stream` was set. */
  later?: LaterModels;
  /** Full-size replacements for arrays that loaded with only their lower mips. */
  sharper?: SharperMap[];
}

export interface SharperMap {
  low: CompressedArrayTexture;
  order: number;
  load(): Promise<{ texture: CompressedArrayTexture; bytes: number }>;
}

export interface LaterModels {
  /** Model index, finest level held back, and bytes per held level. */
  list: { model: number; held: number; bytes: number[] }[];
  /** Fetch levels from `k` down to the ones already held. */
  load(model: number, k: number): Promise<{ lods: MergedLod[]; bytes: number }>;
  dispose(): void;
}

interface Chain { mips: Img[]; format: number }

async function decodeKtx(loader: KTX2Loader, buf: ArrayBuffer, size: number): Promise<Chain> {
  const t = await new Promise<CompressedTexture>((ok, no) => loader.parse(pretrimKtx(buf, size), ok, no));
  if (t.format === (RGBAFormat as number)) throw new Error('no compressed format');
  const all = (t.mipmaps as unknown as { data: Uint8Array; width: number; height: number }[]).map((m) => ({ w: m.width, h: m.height, data: m.data }));
  const k = all.findIndex((m) => m.w === size && m.h === size);
  if (k < 0 || all[all.length - 1].w !== 1) throw new Error('unexpected mip chain');
  return { mips: all.slice(k), format: t.format };
}

const sameFormat = (c: Chain[]) => c.every((x) => x.format === c[0].format);

export interface LibraryOpts {
  test: boolean; level: number; anisotropy: number; webp?: boolean; only?: (d: SpeciesDef) => boolean;
  /** Lower values load first. */
  priority?: (id: string) => number;
  /** Spread texture uploads over several frames. */
  paced?: boolean;
  /** Highest planted variant per catalog species; species and variants nothing needs are skipped. */
  planted?: ArrayLike<number>;
  /** The same where overrides give way to the models they replaced. */
  kept?: ArrayLike<number>;
  /** Load only the coarser levels of split models and the lower mips. */
  stream?: boolean;
  /** Also load the models made for single stretches. */
  site?: SiteSet[];
}

const REPLAN = Symbol('replan');
const firstPiece = (i: DerivedIndex | null, rel: string) => { const p = i?.models[rel]?.pieces; return p?.length ? piecePath(rel, p.length - 1) : null; };

/**
 * Serve an override family's files from `vegetation/<dir>.pack.bin`. Loose files win, so a fresh
 * bake can be tried in place. Without either, the family gives way to the models it replaced.
 */
async function mountBundle(dir: string) {
  const file = `vegetation/${dir}.pack.bin`;
  const files = (await assetIO.index().catch(() => null))?.files;
  if (files && (!(file in files) || Object.keys(files).some((f) => f.startsWith(`vegetation/models/${dir}/`)))) return;
  try { await assetIO.mount(file, 'vegetation/', { mode: 'whole' }); } catch (e) { if (!isNotFound(e)) console.debug(`[vegetation] ${file} unavailable`, e); }
}

export async function loadLibrary(r: WebGLRenderer, o: LibraryOpts): Promise<Library | null> {
  const depth = new Map<string, number>();
  let defs = [...(await discoverSpecies(o.test, false, o.level)).values()].filter((d) => !o.only || o.only(d));
  if (o.priority) { const p = o.priority; defs.sort((a, b) => p(a.id) - p(b.id)); }
  const derivedP = readDerivedIndex();
  await Promise.all([...new Set(defs.filter((d) => d.override && d.modelDir).map((d) => d.modelDir!))].map(mountBundle));
  const siteP = o.site?.length && o.level >= 1 && defs.some((d) => d.id === site.HOST && d.override)
    ? Promise.all(o.site.map((set) => mountBundle(set.dir).then(() => Promise.all(set.forms.map((_, v) => tryBytes(modelPath(site.HOST, v, set.dir))))).then((files) => ({ set, files })))) : null;
  const pre = new Map<string, Promise<ArrayBuffer | null>>();
  const bytes = (rel: string) => { let p = pre.get(rel); if (!p) pre.set(rel, (p = tryBytes(rel))); return p; };
  // Rebuilds whose assets are absent give way to the definition they replaced before atlases are chosen.
  defs = await Promise.all(defs.map(async (d) => {
    for (let old = fallbackOf(d); old; old = fallbackOf(d)) {
      const first = o.stream && d.baked ? firstPiece(await derivedP, modelPath(d.id, 0, d.modelDir)) : null;
      const have = await Promise.all([...d.atlases.map((a) => bytes(atlasPath(a, 'json'))), ...(d.baked ? [first ? bytes(first).then((b) => b ?? bytes(modelPath(d.id, 0, d.modelDir))) : bytes(modelPath(d.id, 0, d.modelDir))] : [])]);
      if (have.every(Boolean)) break;
      console.debug(`[vegetation] ${d.id}: rebuild assets missing, using the older model`);
      depth.set(d.id, (depth.get(d.id) ?? 0) + 1);
      d = old;
    }
    return d;
  }));
  const retry = new Set<string>(), broken = new Set<string>();
  const derived = await derivedP;
  const extra = (await siteP) ?? [];
  const run = async (list: SpeciesDef[], get: (rel: string) => Promise<ArrayBuffer | null>, again: Set<string>) => {
    // A hero KTX2 that fails to load is set aside and the arrays are planned again.
    for (let g = get; ; g = tryBytes) { const l = await build(r, o, list, g, again, depth, derived, broken, extra); if (l !== REPLAN) return l; }
  };
  const lib = await run(defs, bytes, retry);
  pre.clear();
  if (!retry.size) return lib;
  if (lib) for (const t of [lib.albedo, lib.surface, lib.bark.albedo, lib.bark.surface, lib.big?.albedo, lib.big?.surface]) t?.dispose();
  return run(defs.map((d) => { if (!retry.has(d.id)) return d; depth.set(d.id, (depth.get(d.id) ?? 0) + 1); return fallbackOf(d) ?? d; }), tryBytes, new Set());
}

/** Replaced definitions still needed inside reserved stretches, with the number of variants to load. */
function keptDefs(defs: SpeciesDef[], top: ArrayLike<number> | undefined, callers: string[] | undefined): Map<SpeciesDef, number> {
  const out = new Map<SpeciesDef, number>();
  if (!top) return out;
  const now = new Map(defs.map((d) => [d.id as string, d])), before = new Map<string, SpeciesDef>();
  for (const d of defs) { const b = d.override ? fallbackOf(d) : d; if (b) before.set(d.id, b); }
  if (callers) {
    // The same variants the city would load without overrides, including those planted later.
    for (const [id, n] of neededVariants([...before.values()], top, callers)) { const b = before.get(id)!; if (n > 0 && now.get(id) !== b) out.set(b, n); }
    return out;
  }
  SPECIES_IDS.forEach((id, i) => {
    if (top[i] < 0 || !now.get(id)?.override) return;
    const s = resolveSpecies(id, before), b = s && before.get(s);
    if (b && now.get(b.id) !== b) out.set(b, Math.max(out.get(b) ?? 0, Math.min(b.variantCount, top[i] + 1)));
  });
  return out;
}

async function build(r: WebGLRenderer, o: LibraryOpts, chosen: SpeciesDef[], bytes: (rel: string) => Promise<ArrayBuffer | null>, retry: Set<string>, depth: Map<string, number>, derived: DerivedIndex | null, broken: Set<string>, extra: { set: SiteSet; files: (ArrayBuffer | null)[] }[] = []): Promise<Library | null | typeof REPLAN> {
  if (!chosen.length) return null;
  const kept = keptDefs(chosen, o.kept, o.test ? undefined : derived?.callers), defs = kept.size ? [...chosen, ...kept.keys()] : chosen;
  const files = derived ? (await assetIO.index().catch(() => null))?.files : undefined;
  const known = (rel: string) => Number(files?.[`vegetation/${rel}`]) || 0;
  const cut = derived?.callers && o.planted && !o.test ? neededVariants(chosen, o.planted, derived.callers) : null;
  const count = (d: SpeciesDef) => kept.get(d) ?? cut?.get(d.id) ?? d.variantCount;
  /** Atlases the loaded models of `d` really use. */
  const uses = (d: SpeciesDef): string[] => {
    if (!derived || !d.baked) return d.atlases;
    const u = new Set<string>();
    for (let v = 0; v < count(d); v++) {
      const rel = modelPath(d.id, v, d.modelDir), e = derived.models[rel];
      if (!e || (known(rel) && known(rel) !== e.src)) return d.atlases;
      for (const a of e.atlases) u.add(a);
    }
    return d.atlases.filter((a) => u.has(a));
  };
  const ids = [...new Set(defs.flatMap((d) => d.atlases))];
  const manifests: Record<string, AtlasManifest> = {}, prints: Record<string, string> = {};
  const readIndex = (p: string): Promise<Record<string, KtxEntry>> => tryBytes(p).then((b) => {
    try { const i = b && (JSON.parse(new TextDecoder().decode(b)) as KtxIndex); return i && i.version === 1 ? i.atlases : {}; } catch { return {}; }
  });
  const families = [...new Set(ids.filter(isHeroAtlas).map((i) => i.split('/')[0]))];
  const indexP: Promise<Record<string, KtxEntry>> = o.webp ? Promise.resolve({}) : Promise.all([KTX_INDEX, ...families.map(ktxFamilyIndex)].map(readIndex)).then((l) => Object.assign({}, ...l));
  await Promise.all(ids.map(async (id) => {
    if (id.startsWith(TEST_PREFIX)) { manifests[id] = testManifests[id]; return; }
    const b = await bytes(atlasPath(id, 'json'));
    try { if (b) { manifests[id] = JSON.parse(new TextDecoder().decode(b)); prints[id] = fingerprint(b); } } catch { /* treated as missing */ }
  }));
  const present = ids.filter((i) => manifests[i]);
  if (!present.length) return null;
  const index = await indexP;
  const gpu = ['EXT_texture_compression_bptc', 'WEBGL_compressed_texture_s3tc', 'WEBGL_compressed_texture_etc', 'WEBGL_compressed_texture_astc'].some((e) => r.extensions.has(e));
  // Sizes come from the full set, so skipping unused atlases never changes how the others look.
  const plan = planAtlases(present, manifests, o.level, (i) => (gpu && index[i] && index[i].src === prints[i] && !broken.has(i) ? index[i] : undefined));
  if (derived) {
    const used = new Set(defs.filter((d) => count(d) > 0).flatMap(uses));
    for (const g of [plan.bark, plan.big, plan.leaf]) g.ids = g.ids.filter((i) => used.has(i));
  }
  let replan = false;
  const bigIds = plan.big.ids, leafIds = plan.leaf.ids, barkIds = plan.bark.ids;

  const pool = new Pool();
  const failed: string[] = [];
  let loader: KTX2Loader | null = null;
  let textureMB = 0;
  const aniso = Math.min(Math.max(2, o.anisotropy), o.level > 1 ? 8 : 4, r.capabilities.getMaxAnisotropy());
  const bad = new Set<string>();
  const sharper: SharperMap[] = [];

  /** One array pair for a group. Compressed only when every member is, since layers must share a format. */
  const loadGroup = async ({ ids: g, bark, cap, packed, plain }: AtlasGroup) => {
    if (!g.length) return null;
    let A: Chain[] | null = null, S: Chain[] | null = null, size = 0, compressed = false;
    const trim = (id: string, m: 'albedo' | 'surface', n: number) => { const rel = ktxPath(id, m); return pickTrim(derived?.ktx[rel], prints[id], known(rel), n); };
    // Start from the lower mips only when every layer has them.
    // An override's atlas ships whole; it must not hold the rest of its group back from starting small.
    const whole = new Set(chosen.filter((d) => d.override).flatMap((d) => d.atlases).filter((i) => !derived?.ktx[ktxPath(i, 'albedo')]));
    const early = (m: 'albedo' | 'surface', n: number) => {
      const lo = bootSize(m, n), cut = g.filter((i) => !whole.has(i));
      return o.stream && lo < n && cut.length && cut.every((i) => trim(i, m, lo) === lo) ? lo : n;
    };
    let spent = 0;
    const fetchKtx = async (l: KTX2Loader, id: string, m: 'albedo' | 'surface', n: number) => {
      const cut = trim(id, m, n);
      if (cut) {
        try { const t = await tryBytes(trimmedPath(id, m, cut)); if (t) { spent += t.byteLength; return await decodeKtx(l, t, n); } } catch { /* read the original */ }
      }
      const b = await tryBytes(ktxPath(id, m));
      if (!b) throw new Error('missing');
      spent += b.byteLength;
      return decodeKtx(l, b, n);
    };
    if (packed) {
      try {
        loader ??= new KTX2Loader().setWorkerLimit(2).detectSupport(r);
        const [a, s] = packed, a0 = early('albedo', a), s0 = early('surface', s);
        const get = async (id: string, m: 'albedo' | 'surface', n: number) => {
          try { return await fetchKtx(loader!, id, m, n); } catch (e) { if (cap) broken.add(id); throw e; }
        };
        const [ra, rs] = await Promise.all([Promise.allSettled(g.map((i) => get(i, 'albedo', a0))), Promise.allSettled(g.map((i) => get(i, 'surface', s0)))]);
        const take = (l: PromiseSettledResult<Chain>[]) => l.map((x) => { if (x.status === 'rejected') throw x.reason; return x.value; });
        A = take(ra); S = take(rs);
        if (!sameFormat(A) || !sameFormat(S)) throw new Error('mixed formats');
        size = a; compressed = true;
      } catch (e) { console.debug('[vegetation] compressed atlases unusable', e); A = S = null; }
    }
    if (!A || !S) {
      if (cap && g.some((i) => broken.has(i)) && !g.every((i) => broken.has(i))) { replan = true; return null; }
      const [a, s] = plain;
      const mips = await Promise.all(g.map(async (id) => {
        try {
          let albedo: ArrayBuffer | undefined, surface: ArrayBuffer | undefined;
          if (!id.startsWith(TEST_PREFIX)) {
            const [x, y] = await Promise.all([tryBytes(atlasPath(id, 'albedo.webp')), tryBytes(atlasPath(id, 'surface.webp'))]);
            if (!x || !y) throw new Error('missing');
            albedo = x; surface = y;
          }
          return await pool.run<AtlasMips>({ type: 'mips', id, leaf: !bark, size: a, surfSize: s, albedo, surface });
        } catch (e) { failed.push(`atlas ${id}: ${(e as Error).message}`); bad.add(id); return null; }
      }));
      const good = mips.find(Boolean);
      if (!good) return null;
      A = mips.map((m) => ({ mips: (m ?? good).albedo, format: RGBAFormat })); S = mips.map((m) => ({ mips: (m ?? good).surface, format: RGBAFormat }));
      size = a;
    }
    const make = async (c: Chain[], srgb: boolean, an: number) => {
      let mbNow = 0;
      for (const x of c) for (const m of x.mips) mbNow += m.data.byteLength / 1048576;
      const chains = c.map((x) => x.mips);
      let t: CompressedArrayTexture;
      if (o.paced) t = await uploadPaced(r, chains, srgb, an, c[0].format);
      else { t = arrayTexture(chains, srgb, an, c[0].format); uploadAndRelease(r, t); await tick(); }
      const map = srgb ? 'albedo' : 'surface', full = compressed ? packed![srgb ? 0 : 1] : 0, now = c[0].mips[0].w;
      // Budget for the final size from the start.
      textureMB += full > now ? mbNow * (full / now) ** 2 : mbNow;
      if (full > now) sharper.push({
        low: t, order: (srgb ? 0 : 3) + (cap ? 0 : bark ? 2 : 1),
        load: async () => {
          const l = new KTX2Loader().setWorkerLimit(1).detectSupport(r), b0 = spent;
          try {
            const hi = await Promise.all(g.map((i) => fetchKtx(l, i, map, full)));
            if (!sameFormat(hi)) throw new Error('mixed formats');
            return { texture: await uploadPaced(r, hi.map((x) => x.mips), srgb, an, hi[0].format, 2 << 20), bytes: spent - b0 };
          } finally { l.dispose(); }
        },
      });
      return t;
    };
    return { albedo: await make(A, true, cap && o.level >= 1 ? Math.min(8, r.capabilities.getMaxAnisotropy()) : aniso), surface: await make(S, false, 1), size, compressed };
  };

  try {
    const layers: Record<string, LayerInfo> = {};
    // Layer indexes are assigned up front so models build alongside texture work.
    for (const g of [leafIds, barkIds]) g.forEach((id, layer) => {
      const m = manifests[id];
      layers[id] = { layer, rough: m.roughness ?? 0.5, kind: m.kind === 'foliage' ? 2 : m.tiling === false ? 1 : 0 };
    });
    bigIds.forEach((id, i) => { layers[id] = { layer: BIG_LAYER + i, rough: manifests[id].roughness ?? 0.5, kind: 2 }; });
    const t0 = performance.now();
    let tModels = t0;
    const split = new Map<PreparedModel, { rel: string; job: Omit<Extract<Job, { type: 'model' }>, 'baked'>; sizes: number[]; stored: number[] }>();
    const modelJobs = defs.filter((d) => d.atlases.some((a) => layers[a])).flatMap((d) =>
      Array.from({ length: count(d) }, async (_, v) => {
        try {
          let baked: ArrayBuffer | undefined;
          const job = { type: 'model' as const, id: d.id, variant: v, test: o.test, layers, manifests, legacy: !d.hero, level: o.level, back: (depth.get(d.id) ?? 0) + (kept.has(d) ? 1 : 0) };
          const rel = modelPath(d.id as SpeciesId, v, d.modelDir), e = o.stream && d.baked ? derived?.models[rel] : undefined;
          const tag = (m: PreparedModel) => { if (kept.has(d)) m.kept = true; else if (d.override) { m.grown = true; m.sprays = d.atlases.includes(SPRAY_SOURCE); } return m; };
          if (e?.pieces?.length && (!known(rel) || known(rel) === e.src)) {
            const piece = await bytes(piecePath(rel, e.pieces.length - 1));
            if (piece) try {
              const m = await pool.run<PreparedModel>({ ...job, baked: piece }, [piece]);
              if (m.held === e.pieces.length - 1) {
                // Upper tiers bake impostors from the second level.
                if (m.held > 1 && o.level >= 2 && hasImpostor(SPECIES[d.id].kind)) {
                  const b = await bytes(piecePath(rel, 1));
                  if (!b) throw new Error('missing');
                  m.lods[1] = (await pool.run<PreparedModel>({ ...job, baked: b }, [b])).lods[1];
                  m.held = 1;
                }
                split.set(m, { rel, job, sizes: e.pieces.map((n, k) => n || (k ? 0 : e.src)), stored: e.pieces });
                return tag(m);
              }
            } catch { /* read the original */ }
          }
          if (d.baked) baked = (await bytes(rel)) ?? undefined;
          return tag(await pool.run<PreparedModel>({ ...job, baked }, baked ? [baked] : []));
        } catch (e) { failed.push(`${d.id}#${v}: ${(e as Error).message}`); return null; }
      }));
    // Site models join only as a whole set, on atlases the city has loaded anyway.
    const siteJobs = chosen.some((d) => d.id === site.HOST && d.override) ? extra.filter(({ set, files }) => files.every(Boolean) && set.atlases.every((a) => layers[a])).map(({ set, files }) => Promise.all(files.map(async (b, v) => {
      try {
        const baked = b!.slice(0);
        const m = await pool.run<PreparedModel>({ type: 'model', id: site.HOST, variant: set.base + v, test: o.test, layers, manifests, legacy: false, level: o.level, back: 0, baked }, [baked]);
        m.site = set.forms[v];
        if (set.sprays) m.sprays = true;
        return m;
      } catch (e) { failed.push(`${set.dir}#${v}: ${(e as Error).message}`); return null; }
    })).then((models) => ({ set, models }))) : [];
    const modelsP = Promise.all(modelJobs).then((m) => { tModels = performance.now(); return m; });
    const barkP = loadGroup(plan.bark);
    const bigP = loadGroup(plan.big);
    const leaf = await loadGroup(plan.leaf);
    const bark = await barkP, big = await bigP;
    if (replan) {
      for (const t of [leaf, bark, big]) { t?.albedo.dispose(); t?.surface.dispose(); }
      await modelsP;
      return REPLAN;
    }
    const mipsMs = performance.now() - t0;
    const built = (await modelsP).filter((m): m is PreparedModel => !!m);
    const main = leaf ?? bark ?? big;
    const key = (id: string, k: boolean) => (k ? `${id}!` : id);
    const badSpecies = new Set(defs.filter((d) => d.atlases.some((a) => bad.has(a) || !manifests[a])).map((d) => key(d.id, kept.has(d))));
    const models = built.filter((m) => !badSpecies.has(key(m.species, !!m.kept)));
    const sited = await Promise.all(siteJobs);
    const ok = new Set(models.filter((m) => !m.kept).map((m) => m.species));
    for (const d of chosen) if (count(d) > 0 && !ok.has(d.id) && fallbackOf(d)) retry.add(d.id);
    if (!main) return null;
    if (!models.length) for (const t of [leaf, bark, big]) { t?.albedo.dispose(); t?.surface.dispose(); }
    if (!models.length) return null;
    const other = bark ?? main;
    const grades: [number, number, number][] = [];
    leafIds.slice(0, GRADE_LAYERS / 2).forEach((i, k) => { grades[k] = leafGrade(manifests[i]); });
    bigIds.forEach((i, k) => { grades[GRADE_LAYERS / 2 + k] = isHeroAtlas(i) ? [1, 1, 1] : leafGrade(manifests[i]); });
    leafIds.slice(0, MAX_LAYERS).forEach((i, k) => { if (isHeroAtlas(i)) grades[k] = [1, 1, 1]; });
    const contact: Record<string, number> = {};
    for (const d of defs) { const c = Math.max(0, ...d.atlases.map((a) => contactOf(manifests[a]))); if (c > 0 && ok.has(d.id)) contact[d.id] = c; }
    if (models.length && !badSpecies.has(site.HOST)) for (const g of sited) if (!g.set.atlases.some((a) => bad.has(a)) && g.models.every(Boolean)) models.push(...(g.models as PreparedModel[]));
    const later = split.size ? laterModels(models, split) : undefined;
    return { later, sharper: sharper.length ? sharper : undefined, models, grades, contact, looks: bigIds.map((i) => heroLook(manifests[i])), big: big && { albedo: big.albedo, surface: big.surface }, albedo: main.albedo, surface: main.surface, bark: { albedo: other.albedo, surface: other.surface }, mipsMs, modelsMs: tModels - t0, textureMB, atlasSize: main.size, atlases: derived ? bigIds.length + leafIds.length + barkIds.length : present.length, compressed: main.compressed, failed };
  } finally { pool.dispose(); (loader as KTX2Loader | null)?.dispose(); }
}

function laterModels(models: PreparedModel[], split: Map<PreparedModel, { rel: string; job: Extract<Job, { type: 'model' }>; sizes: number[]; stored: number[] }>): LaterModels {
  let pool: Pool | null = null;
  const list = models.flatMap((m, model) => { const s = split.get(m); return s ? [{ model, held: m.held!, bytes: s.sizes.slice(0, m.held) }] : []; });
  return {
    list,
    async load(model, k) {
      const s = split.get(models[model])!;
      const get = async (rel: string) => {
        const b = await tryBytes(rel);
        if (!b) throw new Error(`${rel} missing`);
        const bytes = b.byteLength;
        const m = await (pool ??= new Pool()).run<PreparedModel>({ ...s.job, manifests: {}, baked: b }, [b]);
        return { lods: m.lods, bytes };
      };
      if (s.stored[k]) try { return await get(piecePath(s.rel, k)); } catch { /* read the original */ }
      return get(s.rel);
    },
    dispose() { pool?.dispose(); pool = null; },
  };
}
