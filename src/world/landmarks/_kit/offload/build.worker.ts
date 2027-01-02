// Generates landmark geometry off the main thread.
import { firstBake } from '../bake/live';
import { deferHostLoads } from '../hostload';
import type { BakeSpec } from '../bake/spec';
import { importLandmark } from '../moduleload';
import { setShaderTier } from '../material';
import type { LandmarkMeta, Lod, QualityTier } from '../pure';
import { buildLod, type LandmarkBuild, type LandmarkDef, type LandmarkEnv } from '../runtime';
import { pack, recordSigns } from './pack';

export interface BuildJob { n: number; id: string; lod: Lod; quality: LandmarkEnv['quality']; tier: QualityTier; shaderTier: number; /** Started ahead of need: also refuse landmarks that must stay on the main thread. */ ahead?: boolean }

const builds = import.meta.glob<{ default: LandmarkBuild }>('../../[!_]*/build.ts');
const bakes = import.meta.glob<{ default: BakeSpec }>('../../[!_]*/bake.ts');
const metas = import.meta.glob<{ default: LandmarkMeta }>('../../[!_]*/meta.ts');
const defs = new Map<string, Promise<LandmarkDef>>();

deferHostLoads();
// Installed after the kit has loaded, so only landmark code sees a document.
if (typeof OffscreenCanvas !== 'undefined') {
  (globalThis as any).document = {
    createElement(tag: string) {
      if (tag !== 'canvas') throw new Error(`needs document.createElement('${tag}')`);
      return new OffscreenCanvas(300, 150);
    },
  };
  recordSigns();
}

function load(id: string): Promise<LandmarkDef> {
  let d = defs.get(id);
  if (!d) {
    d = (async () => {
      const at = (f: string) => `../../${id}/${f}.ts`;
      if (!metas[at('meta')] || !builds[at('build')]) throw new Error('no module');
      const [m, b, k] = await importLandmark(id, () => Promise.all([metas[at('meta')](), builds[at('build')](), bakes[at('bake')]?.()]));
      const def: LandmarkDef = { ...m.default, ...b.default };
      if (!def.bake && k) def.bake = k.default;
      return def;
    })();
    defs.set(id, d);
  }
  return d;
}

async function run(j: BuildJob) {
  try {
    setShaderTier(j.shaderTier);
    const def = await load(j.id);
    if (def.update || def.movers || def.worker === false) throw new Error('main thread');
    let glb: string | undefined;
    const built = await buildLod({ ...def, build: (b, l, ctx) => def.build(b, l, { ...ctx, loadGlb: (f) => { glb ??= f; return Promise.reject(new Error('loads a glb')); } }) }, j.lod, j.quality, j.tier)
      .catch((e) => { if (glb) return null; throw e; });
    if (glb || !built) { (self as any).postMessage({ n: j.n, error: 'loads a glb', glb }); return; }
    const { root, stats } = built;
    const { packed, transfer } = pack(root, j.lod);
    const parts: Record<string, BakeSpec | undefined> = { '': def.bake, ...root.userData.lmParts };
    const bakes = j.ahead ? Object.entries(parts).map(([p, s]) => firstBake(j.id, p, j.lod, s, j.tier)).filter(Boolean) : undefined;
    (self as any).postMessage({ n: j.n, packed, stats, bakes }, transfer);
  } catch (e) {
    (self as any).postMessage({ n: j.n, error: (e as Error)?.message ?? String(e) });
  }
}

let chain = Promise.resolve();
self.onmessage = (e: MessageEvent<BuildJob>) => {
  // Fetch the code of queued jobs while earlier ones build.
  load(e.data.id).catch(() => undefined);
  chain = chain.then(() => run(e.data));
};
