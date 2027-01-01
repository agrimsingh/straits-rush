// The catalogue of baked heroes. Node-safe, so collision overrides apply wherever the world loads.
import { assetIO } from '../../../core/assets-io';
import type { BuildingIndex } from '../core/index-impl';
import { HERO_DIR, HERO_VERSION, mergeHeroes } from './format';
import type { HeroEntry, HeroIndex, HeroSite } from './format';

/** Published catalogue, sites it misses, and unpublished local bakes on top. */
async function read(): Promise<HeroEntry[]> {
  const [idx, files] = await Promise.all([assetIO.tryJson<HeroIndex>(HERO_DIR + 'index.json'), assetIO.list(HERO_DIR).catch(() => [] as string[])]);
  const known = new Set(idx?.version === HERO_VERSION ? idx.buildings?.map((e) => e.site) : []);
  const pick = (dir: string, skip?: Set<string | undefined>) => Promise.all(files.filter((f) => {
    const m = /^(sites|local)\/([^/]+)\/site\.json$/.exec(f.slice(HERO_DIR.length)); return !!m && m[1] === dir && !skip?.has(m[2]);
  }).map((f) => assetIO.tryJson<HeroSite>(f)));
  const [more, local] = await Promise.all([pick('sites', known), pick('local')]);
  return mergeHeroes([idx, ...more, ...local]).filter((e) => e.lods?.length);
}

let cached: Promise<HeroEntry[]> | null = null;
export const loadCatalogue = () => (cached ??= read().catch(() => []));

/** Install authored collision. Independent of streaming, so every peer simulates the same walls. */
export function applyHeroCollision(index: BuildingIndex, list: HeroEntry[]) {
  for (const e of list) {
    if (!e.collision) continue;
    const ids = e.replaces.filter((id) => index.entries.has(id)); if (!ids.length) return;
    const per = new Map(ids.map((id) => [id, { replace: e.collision!.replace, solids: [] as typeof e.collision.solids }]));
    for (const q of e.collision.solids) {
      const x = q.ring.reduce((s, p) => s + p[0], 0) / q.ring.length, z = q.ring.reduce((s, p) => s + p[1], 0) / q.ring.length;
      const d = (id: string) => { const c = index.entries.get(id)!.src.c; return Math.hypot(c[0] - x, c[1] - z); };
      per.get(ids.reduce((m, id) => (d(id) < d(m) ? id : m)))!.solids.push(q);
    }
    for (const [id, c] of per) index.setCustomCollision(id, c);
  }
}
