/**
 * Export the ground, buildings and dressing along each race route.
 * npm run headless -- tools/vegetation-fit/export-world.ts <outDir> [track,track]
 *
 * Per track: <track>.json (routes, dressing, stock plants) and <track>.bin, a 1 m raster of four planes:
 * ground class (Uint8), flags (Uint8), building height (Uint8), ground height (Int16, cm).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assetIO } from '../../src/core/assets-io';
import { makeMask } from '../../src/core/masks';
import { createTrackRuntime, getTrackDef } from '../../src/sim/registry';
import { trackOf } from '../../src/sim/track/adapter';
import { loadWorld, world } from '../../src/sim/world';
import { currentGeoData, sharedGeoData, type GeoData } from '../../src/world/data';
import type { Roads } from '../../src/world/roads/sim/api';
import { loadSite } from '../../src/world/trackside/city';
import type { DressingLayer, DressingMeta, SiteInfo } from '../../src/world/trackside/types';
import { SPECIES, SPECIES_IDS } from '../../src/world/vegetation/core/catalog';
import { decodePlants } from '../../src/world/vegetation/core/placement';
import { groundClass } from '../../src/world/vegetation/placement/tools/export-live';
import { dressingOf, Footprint } from '../../src/world/vegetation/placement/tools/export-site';
import { ClearIndex, maskItem, type ClearItem } from '../../src/world/vegetation/runtime/clearing';

const TRACKS = ['skyline-glide', 'river-run', 'chinatown-sprint', 'supertree-loop', 'marina-night'];
const CLASSES = ['none', 'open', 'grass', 'road', 'sidewalk', 'path', 'verge', 'median', 'hardmedian', 'plaza', 'parking', 'water'];
const PAD = 70;
const F = { noTrees: 1, noUnder: 2, water: 4, building: 8, dressing: 16, noMedian: 32, deck: 64, valid: 128 };

const away: DressingLayer[] = ['stands', 'crowd', 'props'], wet: DressingLayer[] = [...away, 'flags', 'lights'];
const MARINA: DressingMeta = {
  auto: { closures: false, props: false },
  styles: {
    'city-bridge': { structure: 'concrete', suppress: away },
    'plaza-deck': { structure: 'solid' },
    'landing-deck': { structure: 'solid', suppress: away },
    causeway: { surface: 'asphalt', structure: 'pontoon', barrier: 'balustrade', suppress: wet },
  },
  spans: [{ from: 'splash', to: 'splash-end', suppress: wet }],
  stands: [{ at: 70, side: 'right', length: 120, rows: 12, roof: true }],
};

const r2 = (v: number) => Math.round(v * 100) / 100;

export default async function main([outDir = 'out/dense-layout/world', which = TRACKS.join(',')]) {
  mkdirSync(outDir, { recursive: true });
  const t0 = Date.now(), log = (m: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
  await loadWorld();
  const roads = world.services.get('roads') as Roads | undefined;
  if (!roads) throw new Error('roads unavailable');
  const geo = (world.services.get('geo') as GeoData | undefined) ?? currentGeoData() ?? (await sharedGeoData());
  const plants = decodePlants(await assetIO.read('vegetation/placement/plants.bin'));
  log('world loaded');

  for (const id of which.split(',')) {
    const def = getTrackDef(id)!;
    const track = trackOf(def)!;
    const rt = createTrackRuntime(def);
    const sample = (route: string | undefined, s0: number, s1: number) => {
      const n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / 2)), rows: number[][] = [];
      for (let i = 0; i <= n; i++) {
        const s = s0 + ((s1 - s0) * i) / n;
        const m = rt.sampleAt(rt.loop && i === n && s >= rt.length && !route ? s - 1e-3 : s, route);
        rows.push([r2(s), r2(m.center.x), r2(m.center.y), r2(m.center.z), r2(m.left?.halfWidth ?? m.halfWidth), r2(m.right?.halfWidth ?? m.halfWidth)]);
      }
      return rows;
    };
    const main = sample(undefined, 0, rt.length);
    const branches = (def.shortcuts ?? []).map((b) => {
      let rows: number[][] = [];
      try { rows = sample(b.id, b.sStart, rt.loop && b.sEnd < b.sStart ? b.sEnd + rt.length : b.sEnd); } catch { /* authored */ }
      const mid = b.points[b.points.length >> 1];
      if (mid && !rows.some((p) => Math.hypot(p[1] - mid.x, p[3] - mid.z) < mid.width)) rows = b.points.map((q, i) => [i, q.x, q.y, q.z, q.width / 2, q.width / 2]);
      return { id: b.id, rows };
    });
    const strips = track.strips.map((st) => {
      const tags: [number, string][] = [];
      for (let i = 0; i < st.n; i++) {
        const k = `${st.kind[i]}|${st.style[i] ?? ''}`;
        if (!tags.length || tags[tags.length - 1][1] !== k) tags.push([r2(st.mainS[i]), k]);
      }
      return { id: st.id, tags };
    });

    const all = [main, ...branches.map((b) => b.rows)].flat();
    const x0 = Math.floor(Math.min(...all.map((p) => p[1])) - PAD - 10), z0 = Math.floor(Math.min(...all.map((p) => p[3])) - PAD - 10);
    const W = Math.ceil(Math.max(...all.map((p) => p[1])) + PAD + 10) - x0, H = Math.ceil(Math.max(...all.map((p) => p[3])) + PAD + 10) - z0;
    const N = W * H;
    const cls = new Uint8Array(N), flags = new Uint8Array(N), roof = new Uint8Array(N), hgt = new Int16Array(N);

    const items: ClearItem[] = [];
    for (const e of [...world.masks.all(), ...(def.masks ?? []).map((m) => makeMask('race', m, ['props']))]) {
      const it = maskItem(e); if (!it) continue; items.push(it);
    }
    const idx = new ClearIndex(items);

    const fp = new Footprint();
    let kit: Awaited<ReturnType<typeof dressingOf>> | null = null;
    try { kit = await dressingOf(id, track, roads, fp, id === 'marina-night' && !track.data.meta?.dressing ? MARINA : undefined); } catch (err) { console.warn('dressing', err); }
    const site: SiteInfo = kit?.site ?? (geo ? await loadSite(geo, track) : {});
    log(`${id}: dressing`);

    for (let k = 0; k < all.length; k += 2) {
      const [, px, , pz] = all[k];
      for (let j = Math.max(0, Math.floor(pz - PAD - z0)); j < Math.min(H, pz + PAD - z0); j++)
        for (let i = Math.max(0, Math.floor(px - PAD - x0)); i < Math.min(W, px + PAD - x0); i++)
          if ((i + x0 - px) ** 2 + (j + z0 - pz) ** 2 < PAD * PAD) flags[j * W + i] = F.valid;
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const c = j * W + i;
      if (!flags[c]) continue;
      const x = x0 + i + 0.5, z = z0 + j + 0.5, y = world.groundHeight(x, z);
      hgt[c] = Math.round(y * 100);
      cls[c] = groundClass(roads, x, z);
      let f = F.valid;
      if (idx.removes('tree', 0, x, y, z, 12, 0.4)) f |= F.noTrees;
      if (idx.removes('shrub', 0, x, y, z, 1, 0)) f |= F.noUnder;
      if (idx.removes('tree', 4, x, y, z, 12, 0.4)) f |= F.noMedian;
      if (site.waterAt?.(x, z) != null) f |= F.water;
      if (site.inBuilding?.(x, z, 0.5)) f |= F.building;
      if (site.onCityDeck?.(x, z)) f |= F.deck;
      roof[c] = Math.min(255, Math.round(site.roofAt?.(x, z) ?? 0));
      flags[c] = f;
    }
    for (let k = 0; k < fp.pts.length; k += 3) {
      const i = Math.floor(fp.pts[k] - x0), j = Math.floor(fp.pts[k + 2] - z0);
      if (i >= 0 && j >= 0 && i < W && j < H && flags[j * W + i]) flags[j * W + i] |= F.dressing;
    }
    writeFileSync(join(outDir, `${id}.bin`), Buffer.concat([Buffer.from(cls), Buffer.from(flags), Buffer.from(roof), Buffer.from(hgt.buffer)]));

    const inside = (x: number, z: number) => { const i = Math.floor(x - x0), j = Math.floor(z - z0); return i >= 0 && j >= 0 && i < W && j < H && flags[j * W + i] !== 0; };
    const stock: number[][] = [];
    for (const t of plants.tiles) for (let i = 0; i < t.count; i++) {
      if (!inside(t.x[i], t.z[i])) continue;
      const sp = SPECIES[SPECIES_IDS[t.species[i]]];
      stock.push([t.species[i], r2(t.x[i]), r2(t.y[i]), r2(t.z[i]), r2(sp.height * t.scale[i]), r2(sp.crown * t.scale[i] * t.spread[i]), t.flags[i], r2(t.heading[i])]);
    }
    const rect = { minX: x0, minZ: z0, maxX: x0 + W, maxZ: z0 + H };
    const features = roads.features(undefined, rect).filter((f) => !/arrow|laneMark|yellowBox|hump|kerbLine|bollard/.test(String(f.kind)) && inside(f.x, f.z))
      .map((f) => ({ kind: f.kind, x: r2(f.x), y: r2(f.y), z: r2(f.z) }));
    const D = roads.data;
    const doc = {
      id, length: rt.length, loop: rt.loop, rect: [x0, z0, W, H], classes: CLASSES, flags: F, main, branches, strips,
      species: SPECIES_IDS.map((s) => ({ id: s, kind: SPECIES[s].kind, family: SPECIES[s].family, length: SPECIES[s].length })),
      stock, features,
      junctions: D.junctions.filter((j) => inside(j.x, j.z)).map((j) => [r2(j.x), r2(j.z), j.arms.length]),
      busStops: roads.laneGraph.busStops.filter((b) => inside(b.kerb.x, b.kerb.z)).map((b) => [r2(b.kerb.x), r2(b.kerb.z), b.shelter ? 1 : 0]),
      structures: D.structures.filter((s) => inside(s.x, s.z)).map((s) => ({ kind: s.kind, x: s.x, z: s.z, deck: s.deck ? Array.from(s.deck.ring) : null })),
      overhead: D.edges.filter((e) => e.grade !== 'ground' && e.grade !== 'tunnel').map((e) => ({ width: e.width, grade: e.grade, pts: Array.from(e.pts, r2) }))
        .filter((e) => e.pts.some((v, i) => i % 3 === 0 && inside(v, e.pts[i + 2]))),
      spectators: (kit?.spectators ?? []).map((a) => ({ kind: a.kind, s0: a.s0, s1: a.s1, footprint: a.footprint, rows: a.rows.map((r) => r.points.map((p) => [r2(p.x), r2(p.y), r2(p.z)])) })),
      footprints: kit?.footprints ?? [],
      edge: kit?.edgeCover ?? null,
      clearings: kit?.clearings ?? [],
      cuts: kit?.groundCuts ?? [],
      planting: kit?.planting ?? [],
    };
    writeFileSync(join(outDir, `${id}.json`), JSON.stringify(doc));
    log(`${id}: ${W}x${H}, ${stock.length} plants`);
  }
}
