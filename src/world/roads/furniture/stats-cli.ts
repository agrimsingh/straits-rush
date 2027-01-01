// npm run headless -- src/world/roads/furniture/stats-cli.ts [quality] [tx_tz ...]
import { Clearance } from '../kit/clearance';
import type { Lod, Quality } from '../kit/layer';
import { Composer } from '../runtime/compose';
import { loadCity } from '../sim/data';
import gen from './gen';

export default async function main([q = 'medium', ...tiles]: string[]) {
  const city = await loadCity(), t0 = performance.now();
  const comp = new Composer(city, new Clearance(), [gen], q as Quality);
  comp.strict = true;
  gen.init?.(city, comp.clear);
  console.log('init ms', (performance.now() - t0).toFixed(0));
  const list: [number, number][] = tiles.map((t) => t.split('_').map(Number) as [number, number]);
  if (!list.length) {
    const cov = city.data.coverage;
    for (let x = Math.floor(cov.minX / 256); x < cov.maxX / 256; x++) for (let z = Math.floor(cov.minZ / 256); z < cov.maxZ / 256; z++) list.push([x, z]);
  }
  const all: { t: string; tris: number; ms: number; l1: number; l2: number }[] = [];
  for (const [x, z] of list) {
    const r = ([0, 1, 2] as Lod[]).map((l) => comp.build(x, z, l).stats.furniture ?? { tris: 0, ms: 0 });
    if (tiles.length) console.log(`${x}_${z}`, r.map((s) => `${s.tris} tris ${s.ms.toFixed(1)} ms`).join(' | '));
    if (r[0].tris) all.push({ t: `${x}_${z}`, tris: r[0].tris, ms: r[0].ms, l1: r[1].tris, l2: r[2].tris });
  }
  all.sort((a, b) => b.tris - a.tris);
  const sum = (k: 'tris' | 'ms' | 'l1' | 'l2') => all.reduce((s, a) => s + a[k], 0);
  console.log({ tiles: all.length, median: all[all.length >> 1]?.tris, p90: all[Math.floor(all.length / 10)]?.tris, max: all[0], avgMs: (sum('ms') / all.length).toFixed(1), maxMs: Math.max(...all.map((a) => a.ms)).toFixed(1), l1: (sum('l1') / sum('tris')).toFixed(2), l2: (sum('l2') / sum('tris')).toFixed(3) });
}
