// Lets a whole-building bake (baked/runtime.ts) share a site with buildings the hero baker builds.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { HeroBuilding } from '../api';
import type { HeroEntry } from '../format';
import { findInput } from '../tools/atlas';

/** Copies a prebuilt entry's files into `<out>/local/<site>/` and returns the entry. */
export function copyPrebuilt(h: HeroBuilding, site: string, out: string): HeroEntry {
  const src = findInput(h.prebuilt!), dir = dirname(src), e = JSON.parse(readFileSync(src, 'utf8')) as HeroEntry;
  if (!e.baked || !e.lods?.length) throw new Error(`${src} is not a whole-building bake`);
  mkdirSync(join(out, 'local', site), { recursive: true });
  const move = (f: string) => { const rel = `local/${site}/${basename(f)}`; copyFileSync(join(dir, basename(f)), join(out, rel)); return rel; };
  for (const l of e.lods) l.file = move(l.file);
  if (e.shadow) e.shadow = move(e.shadow);
  const maps = e.baked.maps as Record<string, string>;
  for (const k of Object.keys(maps)) maps[k] = move(maps[k]);
  return { ...e, id: h.id, site, replaces: h.replaces };
}
