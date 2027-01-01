/**
 * Export the live road network and race clearance for the Python baker.
 * npm run headless -- src/world/vegetation/placement/tools/export-live.ts [outDir] [track|all] [specDir]
 *
 * `all` exports every in-city track in the registry, plus any `<specDir>/<id>.json` track spec not registered yet.
 * race.bin is the union of their clearances.
 *
 * Writes live.json, surface.bin (Uint8 class per cell centre), race.bin (Uint8, see RACE), dressing.bin (xyz float32), turf.bin (see export-site.ts).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeMask, type Exclusion } from '../../../../core/masks';
import { createTrackRuntime, getTrackDef, tracks } from '../../../../sim/registry';
import { defineTrack, specOf, trackOf } from '../../../../sim/track/adapter';
import { clearanceMask } from '../../../../sim/track/clearance';
import type { TrackDef } from '../../../../sim/trackTypes';
import { loadWorld, world } from '../../../../sim/world';
import { hash, hashStr } from '../../../roads/kit/geom';
import type { Roads } from '../../../roads/sim/api';
import { footwayAt, strips as visualStrips } from '../../../roads/surface/footway';
import { rankOf } from '../../../roads/surface/net';
import type { DressingLayer, DressingMeta } from '../../../trackside/types';
import { crowdRows, dressingOf, Footprint, roadSite } from './export-site';
import { ClearIndex, ROUTE_MARGIN, type ClearItem, maskEffect, maskItem, routeItems } from '../../runtime/clearing';

// The whole geo coverage, so streets seen from the edge of the play area are planted too.
const RECT = { minX: -2560, minZ: -2048, maxX: 2304, maxZ: 2560 };
const STEP = 0.5, RSTEP = 1;

/** Merged ground classes: the visible surface where roads draws one, else the sim surface. */
const CLASSES = ['none', 'open', 'grass', 'road', 'sidewalk', 'path', 'verge', 'median', 'hardmedian', 'plaza', 'parking', 'water'] as const;
const C = Object.fromEntries(CLASSES.map((k, i) => [k, i])) as Record<(typeof CLASSES)[number], number>;
const SOFT = new Set(['grass', 'foliageSoil', 'soil', 'grassDry']);
const SIM: Record<string, number> = { road: C.road, junction: C.road, sidewalk: C.sidewalk, median: C.median, walk: C.path, footbridge: C.road, grass: C.grass, plaza: C.plaza, parking: C.parking, sand: C.open, dirt: C.open, paved: C.open, water: C.water };

/** race.bin: 0 clear, else bits of what the race removes. */
const RACE = { trees: 1, under: 2, median: 4 };

const away: DressingLayer[] = ['stands', 'crowd', 'props'], wet: DressingLayer[] = [...away, 'flags', 'lights'];
// Mirrors src/tracks/marina-night/view.ts, whose options are closed over.
const DRESSING: Record<string, DressingMeta> = {
  'marina-night': {
    auto: { closures: false, props: false },
    styles: {
      'city-bridge': { structure: 'concrete', suppress: away },
      'plaza-deck': { structure: 'solid' },
      'landing-deck': { structure: 'solid', suppress: away },
      causeway: { surface: 'asphalt', structure: 'pontoon', barrier: 'balustrade', suppress: wet },
    },
    spans: [{ from: 'splash', to: 'splash-end', suppress: wet }],
    stands: [{ at: 70, side: 'right', length: 120, rows: 12, roof: true }],
  },
};

const r2 = (v: number) => Math.round(v * 100) / 100;
const flat = (a: ArrayLike<number>) => Array.from(a, r2);

export function groundClass(roads: Roads, x: number, z: number): number {
  const y = world.groundHeight(x, z);
  const k = roads.surfaceKind(x, z, y);
  if (k === 'road' || k === 'junction' || k === 'water') return SIM[k];
  const v = footwayAt(roads.city, x, z);
  if (v) {
    switch (v.kind) {
      case 'road': return C.road;
      case 'verge': return C.verge;
      case 'median': return SOFT.has(v.surface) ? C.median : C.hardmedian;
      case 'island': return SOFT.has(v.surface) ? C.median : C.hardmedian;
      case 'footway': case 'edging': return C.sidewalk;
      case 'path': return C.path;
    }
  }
  // The drawn footway is authoritative at grade; a sim sidewalk with nothing drawn is bare ground.
  if (k === 'sidewalk' || k === 'median') return C.open;
  return k ? SIM[k] ?? C.open : C.water;
}

const maskOut = (e: Exclusion) => ({ owner: e.owner, ring: e.ring, corridor: e.corridor, minY: e.minY, maxY: e.maxY, ...maskEffect(e) });

export default async function main([outDir = 'out/placement/live', which = 'all', specDir = '']) {
  mkdirSync(outDir, { recursive: true });
  const t0 = Date.now(), log = (m: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
  await loadWorld();
  const roads = world.services.get('roads') as Roads | undefined;
  if (!roads) throw new Error('roads unavailable: run npm run sync-assets');
  const D = roads.data;

  // Surface raster. Cells far from any road keep the coarse land-cover answer on a 2 m lattice.
  const W = Math.round((RECT.maxX - RECT.minX) / STEP), H = Math.round((RECT.maxZ - RECT.minZ) / STEP);
  const surf = new Uint8Array(W * H);
  const B = 32, bw = Math.ceil(W / B), bh = Math.ceil(H / B), near = new Uint8Array(bw * bh), span = B * STEP;
  const mark = (ax: number, az: number, bx: number, bz: number, pad: number) => {
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - pad - RECT.minX) / span)), i1 = Math.min(bw - 1, Math.floor((Math.max(ax, bx) + pad - RECT.minX) / span));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - pad - RECT.minZ) / span)), j1 = Math.min(bh - 1, Math.floor((Math.max(az, bz) + pad - RECT.minZ) / span));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) near[j * bw + i] = 1;
  };
  const markLine = (p: ArrayLike<number>, pad: number) => { for (let i = 0; i + 5 < p.length; i += 3) mark(p[i], p[i + 2], p[i + 3], p[i + 5], pad); };
  for (const e of D.edges) if (e.grade !== 'tunnel') markLine(e.pts, e.width / 2 + 10);
  for (const j of D.junctions) mark(j.x, j.z, j.x, j.z, 45);
  for (const w of D.walks) if (w.owner !== 'none' && w.grade !== 'elevated') markLine(w.pts, w.width);
  for (let bj = 0; bj < bh; bj++) for (let bi = 0; bi < bw; bi++) {
    const fine = near[bj * bw + bi] === 1, s = fine ? 1 : 4;
    for (let j = bj * B; j < Math.min(H, (bj + 1) * B); j += s) for (let i = bi * B; i < Math.min(W, (bi + 1) * B); i += s) {
      const c = groundClass(roads, RECT.minX + (i + s / 2) * STEP, RECT.minZ + (j + s / 2) * STEP);
      for (let dj = 0; dj < s && j + dj < H; dj++) for (let di = 0; di < s && i + di < W; di++) surf[(j + dj) * W + i + di] = c;
    }
  }
  writeFileSync(join(outDir, 'surface.bin'), surf);
  log(`surface ${W}x${H}`);

  const edges = D.edges.map((e) => ({
    id: e.id, geo: e.geo, kind: e.kind, cls: e.cls, link: e.link, slip: !!e.slip, name: e.name, pts: flat(e.pts), width: e.width, oneway: e.oneway,
    lanes: e.fwd.length + e.bwd.length, grade: e.grade, layer: e.layer, trimA: r2(e.trimA), trimB: r2(e.trimB), walkL: e.walkL, walkR: e.walkR,
    twin: e.twin, median: r2(e.median), district: e.district, inner: roads.city.innerEdges.has(e.id), inBuilding: e.inBuilding, structure: e.structure,
    span: flat(roads.city.strip(e)),
    // Mirrors plant() in roads/surface/gen.ts.
    roadHedge: e.grade === 'ground' && rankOf(e) >= 3 && rankOf(e) <= 5 && !!e.name && hash(hashStr(e.name), 17) < 0.5,
  }));
  const beds = visualStrips(roads.city, RECT).map((s) => ({ ...s, width: r2(s.width), pts: flat(s.pts) }));
  const walks = D.walks.map((w) => ({ id: w.id, kind: w.kind, name: w.name, pts: flat(w.pts), width: w.width, grade: w.grade, covered: w.covered, owner: w.owner, edge: w.edge }));
  const structures = D.structures.map((s) => ({ id: s.id, kind: s.kind, name: s.name, form: s.form, edges: s.edges, walks: s.walks, deck: s.deck ? flat(s.deck.ring) : null, x: s.x, z: s.z }));
  const features = roads.features(undefined, RECT).filter((f) => !/arrow|laneMark|yellowBox|hump|kerbLine|bollard/.test(String(f.kind)))
    .map((f) => ({ kind: f.kind, x: r2(f.x), y: r2(f.y), z: r2(f.z), pts: f.pts && flat(f.pts), ring: f.ring && flat(f.ring) }));
  const busStops = roads.laneGraph.busStops.map((b) => ({ x: r2(b.kerb.x), z: r2(b.kerb.z), shelter: b.shelter }));
  log(`${edges.length} edges, ${beds.length} planting strips`);

  const defs: TrackDef[] = [];
  if (which === 'all') {
    const inCity = (d: TrackDef) => { const sp = specOf(d); return !!sp && sp.inCity !== false && d.layout !== 'open'; };
    for (const d of tracks.values()) if (inCity(d)) defs.push(d);
    if (specDir && existsSync(specDir)) for (const f of readdirSync(specDir).filter((f) => f.endsWith('.json')).sort()) {
      try {
        const d = defineTrack(JSON.parse(readFileSync(join(specDir, f), 'utf8')));
        if (!tracks.has(d.id) && inCity(d) && trackOf(d)) defs.push(d);
      } catch (err) { console.warn(`skipped track spec ${f}`, err); }
    }
    defs.sort((a, b) => Number(b.id === 'marina-night') - Number(a.id === 'marina-night'));
  } else {
    const def = getTrackDef(which);
    if (!def || !trackOf(def) || def.id !== which) throw new Error(`unknown track ${which}`);
    defs.push(def);
  }
  if (!defs.length) throw new Error('no tracks to export');
  const cityMasks = world.masks.all().filter((e) => maskItem(e));
  const items: ClearItem[] = [];
  const RW = Math.round((RECT.maxX - RECT.minX) / RSTEP), RH = Math.round((RECT.maxZ - RECT.minZ) / RSTEP), race = new Uint8Array(RW * RH);
  const dressing = new Footprint(), around: [number, number][] = [];
  const out = [];
  for (const def of defs) {
    const trackId = def.id, track = trackOf(def)!;
    const rt = createTrackRuntime(def);
    const raceMasks = (def.masks ?? []).map((m) => makeMask('race', m, ['props'])).filter((e) => maskItem(e));
    // Verge bands a track suppresses for vegetation only apply during its race. The runtime clears them then,
    // and the bake keeps that planting for the rest of the time.
    const verges = new Set(track.data.clearance.overrides.filter((o) => o.polygon && /^verge/.test(o.id ?? '') && o.layers?.length === 1 && o.layers[0] === 'vegetation').map((o) => JSON.stringify(o.polygon)));
    items.push(...routeItems(rt), ...raceMasks.filter((e) => !verges.has(JSON.stringify(e.ring))).map((e) => maskItem(e)!));
    if (verges.size) log(`${trackId}: ${verges.size} race-only verge bands left to the runtime`);
      const paths = track.strips.map((st) => {
        const rows: number[][] = [], kinds: string[] = [], st2 = Math.max(1, Math.round(4 / st.sp));
        for (let i = 0; i < st.n; i += st2) {
          const hit = roads.nearestEdge(st.x[i], st.z[i], { maxDist: 15, y: st.y[i], filter: (e) => !!e.name });
          around.push([st.x[i], st.z[i]]);
          rows.push([r2(i * st.sp), r2(st.x[i]), r2(st.y[i]), r2(st.z[i]), r2(st.hw[i] + st.shL[i]), r2(st.hw[i] + st.shR[i]), r2(st.mainS[i])]);
          kinds.push(`${st.kind[i]}|${st.style[i] ?? ''}|${hit?.edge.name ?? ''}`);
        }
        return { id: st.id, length: r2(st.length), closed: st.closed, anchors: st.anchors, rows, tags: kinds };
      });

      let stands: { kind: string; side: number; s0: number; s1: number; footprint: number[][] }[] = [];
      // A redesigned layout brings its own dressing or loses the anchors this copy names.
      const mirrored = track.data.meta?.dressing || !('splash' in (track.strips[0]?.anchors ?? {})) ? undefined : DRESSING[trackId];
      let cuts: number[][][] = [], crowd: number[][] = [];
      try {
        const kit = await dressingOf(trackId, track, roads, dressing, mirrored);
        stands = kit.spectators.map((a) => ({ kind: a.kind, side: a.side, s0: a.s0, s1: a.s1, footprint: a.footprint.map(flat) }));
        crowd = crowdRows(kit);
        cuts = kit.groundCuts.map((c) => c.ring.map(flat));
        log(`${trackId} trackside ${JSON.stringify(kit.stats.placed)}`);
      } catch (err) { console.warn('trackside unavailable', err); }

      out.push({ id: trackId, cuts, crowd, clearance: track.data.clearance, sections: track.data.sections, paths, masks: raceMasks.map(maskOut), zones: clearanceMask(track).chunks.length, stands });
  }
  const idx = new ClearIndex(items);
  for (let j = 0; j < RH; j += 16) for (let i = 0; i < RW; i += 16) {
    const x0 = RECT.minX + i, z0 = RECT.minZ + j;
    if (!idx.mayTouch(x0, z0, x0 + 16, z0 + 16)) continue;
    for (let jj = j; jj < Math.min(RH, j + 16); jj++) for (let ii = i; ii < Math.min(RW, i + 16); ii++) {
      const x = RECT.minX + ii + 0.5, z = RECT.minZ + jj + 0.5, y = world.groundHeight(x, z);
      let v = 0;
      if (idx.removes('tree', 0, x, y, z, 16, 0.4)) v = RACE.trees | RACE.under | RACE.median;
      else {
        if (idx.removes('shrub', 0, x, y, z, 1.2, 0)) v |= RACE.under;
        if (idx.removes('tree', 4, x, y, z, 16, 0.4)) v |= RACE.median;
      }
      race[jj * RW + ii] = v;
    }
  }
  writeFileSync(join(outDir, 'race.bin'), race);
  writeFileSync(join(outDir, 'dressing.bin'), new Float32Array(dressing.pts));

  const { tiles, turf, ...site } = roadSite(roads, around, RECT);
  writeFileSync(join(outDir, 'turf.bin'), turf);
  log(`roads site: ${tiles} tiles, ${site.clearances.length} clearances, ${site.plants.length / 3} plants`);

  const doc = {
    site,
    release: D.release, rect: [RECT.minX, RECT.minZ, RECT.maxX, RECT.maxZ], step: STEP, w: W, h: H, classes: CLASSES,
    edges, junctions: D.junctions.map((j) => ({ x: r2(j.x), y: r2(j.y), z: r2(j.z), arms: j.arms.length })), beds, walks, structures, features, busStops,
    cityMasks: cityMasks.map(maskOut),
    replaced: Object.fromEntries(world.masks.all().filter((e) => e.replaces?.length).map((e) => [e.owner, e.replaces])),
    track: { ...out[0], id: out.map((t) => t.id).join(','), step: RSTEP, w: RW, h: RH, bits: RACE, routeMargin: ROUTE_MARGIN,
      masks: out.flatMap((t) => t.masks), stands: out.flatMap((t) => t.stands) },
    tracks: out,
  };
  writeFileSync(join(outDir, 'live.json'), JSON.stringify(doc));
  log('done');
}
