/**
 * Writes the smaller copies of vegetation assets that live play reads (see ../derived.ts).
 *
 *   node scripts/headless.mjs src/world/vegetation/runtime/tools/stream.ts \
 *     [--src=public/__cursor/assets/vegetation] [--out=<src>]
 *
 * Output goes to <out>/runtime/stream/. Originals are untouched. Publish that folder as
 * vegetation/runtime/stream and rerun after placement, atlases or models change.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { SPECIES_IDS } from '../../core/catalog';
import { atlasPath, modelPath, type AtlasManifest, type SpeciesDef } from '../../core/model';
import { groundPath, plantsPath } from '../../core/placement';
import { planAtlases } from '../atlasPlan';
import { fingerprint, KTX_INDEX, ktxFamilyIndex, ktxPath, type KtxEntry, type KtxIndex } from '../compressed';
import { bootSize, DERIVED, DERIVED_INDEX, packedPath, piecePath, trimmedPath, type DerivedIndex, type DerivedModel } from '../derived';
import { isHeroAtlas } from '../hero';
import { MAGIC } from '../heroPack';
import { inflate } from '../jobs';
import { ktxWidth, trimKtx } from '../ktxTrim';
import { discoverSpecies, fallbackOf } from '../species';
import { cutModel, levelCount } from '../split';
import { SPECIES } from '../../core/catalog';

const mb = (n: number) => (n / 1048576).toFixed(2);
const ab = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

function walk(dir: string, ok: (f: string) => boolean, skip: (d: string) => boolean = () => false): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const f = join(dir, e.name);
    return e.isDirectory() ? (skip(f) ? [] : walk(f, ok, skip)) : ok(f) ? [f] : [];
  });
}

/** Atlases named in a baked model's header. */
function modelAtlases(b: Uint8Array): string[] {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const h = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + d.getUint32(4, true))));
  const parts: { atlas: string }[] = d.getUint32(0, true) === MAGIC ? h.lods.flat() : h.lods.flatMap((l: { parts: unknown[] }) => l.parts);
  return [...new Set(parts.map((p) => p.atlas))];
}

/** Pieces of a hero model by finest level; null keeps a level inside the original file. */
function splitModel(raw: Uint8Array): (Uint8Array | null)[] | null {
  const sizes = levelCount(raw);
  // Every level must exist on its own, and small models aren't worth another request.
  if (!sizes || sizes.length < 3 || sizes.some((n) => !n) || sizes[0] < 16 << 10) return null;
  if (sizes[1] < 8 << 10) return [null, cutModel(raw, 1, sizes.length)];
  return [null, cutModel(raw, 1, 2), cutModel(raw, 2, sizes.length)];
}

/** Species ids quoted anywhere outside the vegetation code, or in other teams' JSON. */
function callers(assets: string): string[] {
  const found = new Set<string>(), ids = new Set<string>(SPECIES_IDS);
  const veg = resolve('src/world/vegetation');
  const files = [
    ...walk(resolve('src'), (f) => /\.(ts|json)$/.test(f) && !f.endsWith('.test.ts'), (d) => d === veg),
    ...walk(assets, (f) => f.endsWith('.json') && !f.endsWith('asset-index.json') && statSync(f).size < 8 << 20, (d) => d === join(assets, 'vegetation')),
  ];
  for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/['"`]([a-z][a-z0-9-]+)['"`]/g)) if (ids.has(m[1])) found.add(m[1]);
  return [...found].sort();
}

export default async function (args: string[]) {
  const opt = (k: string, d: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
  const src = resolve(opt('src', 'public/__cursor/assets/vegetation')), out = resolve(opt('out', src));
  const has = (rel: string) => existsSync(join(src, rel));
  const read = (rel: string) => readFileSync(join(src, rel));
  const write = (rel: string, b: Uint8Array | string) => { const f = join(out, rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, b); };
  rmSync(join(out, DERIVED), { recursive: true, force: true });

  for (const rel of [plantsPath, groundPath]) {
    if (!has(rel)) continue;
    const b = read(rel), z = gzipSync(b, { level: 9 });
    write(packedPath(rel), z);
    console.log(`${rel}: ${mb(b.length)} -> ${mb(z.length)} MB`);
  }

  const index: DerivedIndex = { version: 1, ktx: {}, models: {}, callers: callers(dirname(src)) };
  // Size each KTX2 file is used at on medium. Other tiers read a copy only when it is large enough.
  const want = new Map<string, { id: string; map: 'albedo' | 'surface'; size: number; print: string }>();
  const level = 1;
  const defs: SpeciesDef[] = [];
  for (let d of (await discoverSpecies(false, false, level)).values()) {
    for (let old = fallbackOf(d); old; old = fallbackOf(d)) {
      if (d.atlases.every((a) => has(atlasPath(a, 'json'))) && (!d.baked || has(modelPath(d.id, 0, d.modelDir)))) break;
      d = old;
    }
    defs.push(d);
  }
  let whole = 0, coarse = 0;
  for (const d of defs) if (d.baked) for (let v = 0; v < d.variantCount; v++) {
    const rel = modelPath(d.id, v, d.modelDir);
    if (index.models[rel] || !has(rel)) continue;
    try {
      const b = read(rel), raw = new Uint8Array(await inflate(ab(b)));
      const e: DerivedModel = (index.models[rel] = { src: b.length, atlases: modelAtlases(raw) });
      whole += b.length;
      const pieces = d.hero || SPECIES[d.id].family === 'hero' ? splitModel(raw) : null;
      if (!pieces) { coarse += b.length; continue; }
      e.pieces = pieces.map((p, k) => { if (p) write(piecePath(rel, k), p); return p?.length ?? 0; });
      coarse += pieces[pieces.length - 1]!.length;
    } catch (e) { console.warn(`${rel}: skipped (${(e as Error).message})`); }
  }
  console.log(`models before play: ${mb(whole)} -> ${mb(coarse)} MB`);
  const ids = [...new Set(defs.flatMap((d) => d.atlases))].filter((i) => has(atlasPath(i, 'json')));
  const manifests: Record<string, AtlasManifest> = {}, prints: Record<string, string> = {}, ktx: Record<string, KtxEntry> = {};
  for (const i of ids) { const b = read(atlasPath(i, 'json')); manifests[i] = JSON.parse(b.toString()); prints[i] = fingerprint(new Uint8Array(b)); }
  for (const f of [KTX_INDEX, ...new Set(ids.filter(isHeroAtlas).map((i) => ktxFamilyIndex(i.split('/')[0])))]) {
    if (!has(f)) continue;
    const k = JSON.parse(read(f).toString()) as KtxIndex;
    if (k.version === 1) Object.assign(ktx, k.atlases);
  }
  const plan = planAtlases(ids, manifests, level, (i) => (ktx[i]?.src === prints[i] ? ktx[i] : undefined));
  for (const g of [plan.bark, plan.big, plan.leaf]) {
    console.log(`medium ${g.bark ? 'bark' : g.cap ? 'hero' : 'leaf'}: ${g.ids.length} atlases at ${(g.packed ?? g.plain).join('/')} ${g.packed ? 'KTX2' : 'WebP'}`);
    if (!g.packed) continue;
    (['albedo', 'surface'] as const).forEach((map, k) => {
      for (const id of g.ids) {
        const rel = ktxPath(id, map), size = g.packed![k];
        want.set(rel, { id, map, size, print: prints[id] });
      }
    });
  }
  let before = 0, after = 0, boot = 0;
  for (const [rel, w] of want) {
    if (!has(rel)) continue;
    const b = new Uint8Array(read(rel)), sizes: number[] = [];
    before += b.length;
    let full = b.length, first = b.length;
    for (const n of new Set([w.size, bootSize(w.map, w.size)])) {
      const t = ktxWidth(b) > n ? trimKtx(b, n) : null;
      if (!t) continue;
      write(trimmedPath(w.id, w.map, n), t);
      sizes.push(n);
      if (n === w.size) full = t.length;
      first = t.length;
    }
    if (sizes.length) index.ktx[rel] = { src: b.length, print: w.print, sizes };
    after += full; boot += first;
  }
  console.log(`KTX2 at medium: ${mb(before)} -> ${mb(after)} MB, ${mb(boot)} MB before play (${Object.keys(index.ktx).length} trimmed)`);
  write(DERIVED_INDEX, JSON.stringify(index));
}
