// Bakes the photo glazing sheet and the per-slot style table.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HeroEntry } from '../format';
import { GLAZE_MAX, packGlaze, packGlazeOpts } from '../photoglaze-api';
import type { PhotoGlaze } from '../photoglaze-api';
import { buildAtlas } from './atlas';

export interface GlazeInfo { index: Map<string, number> }

export function buildGlaze(g: PhotoGlaze, out: string, site: string, safe: string): { info: GlazeInfo; entry: NonNullable<HeroEntry['photoGlaze']> } {
  const names = Object.keys(g.styles);
  if (names.length > GLAZE_MAX) throw new Error('too many photo glazing styles');
  const entry: NonNullable<HeroEntry['photoGlaze']> = { bytes: 0, styles: names.flatMap((n) => packGlaze(g.styles[n])), opts: packGlazeOpts(g) };
  if (g.image) {
    const f = buildAtlas({ albedo: g.image, maxSize: g.maxSize }).files.albedo!;
    entry.file = `local/${site}/${safe}.glaze.${createHash('sha1').update(f.data).digest('hex').slice(0, 10)}.${f.ext}`; entry.bytes = f.data.length;
    mkdirSync(join(out, 'local', site), { recursive: true }); writeFileSync(join(out, entry.file), f.data);
    console.log(`[hero] photo glazing ${(f.data.length / 1048576).toFixed(2)} MB`);
  }
  return { info: { index: new Map(names.map((n, i) => [n, i + 1])) }, entry };
}

export function glazeIndex(info: GlazeInfo | null, name: string | undefined) {
  if (!info || !name) return 0;
  const i = info.index.get(name);
  if (!i) throw new Error(`unknown photo glazing style '${name}'`);
  return i;
}

export function glazeRuns(ids: number[]) {
  if (!ids.some(Boolean)) return undefined;
  const r: number[] = [];
  for (const i of ids) { if (r.length && r[r.length - 2] === i) r[r.length - 1]++; else r.push(i, 1); }
  return r;
}
