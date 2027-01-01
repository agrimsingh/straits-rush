// Every folder hero/sites/<site>/ with an index.ts registers itself. Node and tooling only: the game never imports site code.
import type { HeroBuilding } from './api';

type SiteModule = { SITE?: HeroBuilding[]; default?: HeroBuilding | HeroBuilding[] };
const mods = import.meta.glob<SiteModule>('./sites/*/index.ts');
const siteOf = (k: string) => k.split('/')[2];

export const SITES: string[] = Object.keys(mods).map(siteOf).sort();

/** Load the named sites, or all of them. A broken site is reported and skipped. */
export async function loadSites(only?: (site: string) => boolean): Promise<{ site: string; h: HeroBuilding }[]> {
  const out: { site: string; h: HeroBuilding }[] = [];
  for (const k of Object.keys(mods).sort()) {
    const site = siteOf(k); if (only && !only(site)) continue;
    try { const m = await mods[k](); for (const h of [m.SITE ?? m.default ?? []].flat()) out.push({ site, h }); }
    catch (e) { console.error(`[hero] site ${site} failed to load:`, e); }
  }
  return out;
}
