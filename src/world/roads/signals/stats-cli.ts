// npm run headless -- src/world/roads/signals/stats-cli.ts [all] [list] [out.json]
import fs from 'node:fs';
import { Clearance } from '../kit/clearance';
import type { Lod } from '../kit/layer';
import { Composer } from '../runtime/compose';
import { loadCity } from '../sim/data';
import { bearingOf, gantries } from './gantries';
import gen from './gen';
import { LAMP_STRIDE, type TileFaces } from './lamps';
import { polesIn } from './layout';
import { signsIn } from './signs';

export default async function main(args: string[]) {
  const city = await loadCity();
  const c = new Composer(city, new Clearance(), [gen], 'medium');
  c.strict = true;
  const cov = city.data.coverage, all = args.includes('all');
  const list: number[][] = all ? [] : [[0, -4], [3, -3], [2, 0]];
  if (all) for (let x = Math.floor(cov.minX / 256); x < Math.ceil(cov.maxX / 256); x++) for (let z = Math.floor(cov.minZ / 256); z < Math.ceil(cov.maxZ / 256); z++) list.push([x, z]);
  const t0 = performance.now();
  const G = gantries(city);
  const counts: Record<string, number> = {};
  for (const g of G) { const k = `${g.kind}/${g.real ? 'real' : 'rule'}/${g.source}`; counts[k] = (counts[k] ?? 0) + 1; }
  console.log('gantries', G.length, Math.round(performance.now() - t0), 'ms', counts);
  if (args.includes('list')) for (const g of G) if (g.kind === 'dir') console.log(g.geo || "-", g.f.x | 0, g.f.z | 0, Math.round(bearingOf(g.f)) + "deg", Math.round(g.f.y), g.step.e.name, g.left && g.right ? 'full' : 'cant', g.source, g.plate!.face.k === 'dir' ? g.plate!.face.legs.map((l) => `${l.arrow}:${l.names.join('/')}${l.exit ? '#' + l.exit : ''}`).join(' | ') : '');
  const rows: { tile: string; lod: number; tris: number; ms: number }[] = [];
  const kinds: Record<string, number> = {};
  const bump = (k: string) => (kinds[k] = (kinds[k] ?? 0) + 1);
  for (const [x, z] of list) {
    for (const lod of [0, 1, 2] as Lod[]) {
      const b = c.build(x, z, lod), f = b.emitted[0]?.data as TileFaces | undefined, st = b.stats.signals;
      rows.push({ tile: `${x}_${z}`, lod, tris: st.tris + (f?.kit ? f.kit.coarse.index.length / 3 : 0) + (f ? (f.lamps.length / LAMP_STRIDE) * 4 + (f.faces?.length ?? 0) * 2 : 0), ms: +st.ms.toFixed(1) });
    }
    for (const p of polesIn(city, x, z)) { bump(p.kind); if (p.mast) bump('mast'); for (const h of p.heads) bump('head-' + h.kind); }
    for (const s of signsIn(city, x, z)) { bump('sign-' + s.kind); if (s.geo) bump('sign-real'); const f = s.plates[0]?.face; if (f) bump(f.k === 'sym' ? f.sym : f.k); }
  }
  console.log(kinds);
  if (!all) console.table(rows);
  else for (const lod of [0, 1, 2]) {
    const r = rows.filter((q) => q.lod === lod && q.tris > 0).sort((a, b) => a.tris - b.tris);
    if (r.length) console.log(lod, 'n', r.length, 'median', r[r.length >> 1].tris, 'p90', r[Math.floor(r.length * 0.9)].tris, 'max', r[r.length - 1], 'maxms', Math.max(...r.map((q) => q.ms)));
  }
  const out = args.find((a) => a.endsWith('.json'));
  if (out) fs.writeFileSync(out, JSON.stringify({ rows, counts, kinds }, null, 1));
}
