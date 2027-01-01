/**
 * Bakes the phone city for each track.
 *   npm run headless -- tools/phone/city/bake.ts [track ...] [--tex=<dir for ground pngs>]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { loadWorld } from '../../../src/sim/world';
import { tracks } from '../../../src/sim/registry';
import { trackOf } from '../../../src/sim/track/adapter';
import { inMask, makeMask, maskApplies, type Exclusion } from '../../../src/core/masks';
import { sunPosition } from '../../../src/render/sky/astro';
import { inShape, tileIdAt, type GeoData, type Tree } from '../../../src/world/data';
import { applyMasks, type BuildingIndex } from '../../../src/world/buildings/api';
import { KITS } from '../../../src/world/buildings/registry';
import { skylineLook } from '../../../src/world/buildings/core/skyline-look';
import { Rng, bbox, clamp, hashStr, pointInPoly } from '../../../src/world/buildings/core/geom';
import type { Building, Vec2 } from '../../../src/world/buildings/core/types';
import { landmarkIndex } from '../../../src/world/landmarks/_kit/api';
import atlas from '../../../src/phone/city/atlas.json';
import { CITY_TRACKS, TREE_NEAR, TREE_STRIDE, VIEW_TRIS, chunkBytes, encodeChunk, packCity, type CityHeader } from '../../../src/phone/city/format';
import covered from './landmarks.json';
import { buildBuilding, dressArcade, type BuildEnv } from './buildings';
import { peakTris, views } from './view';
import { Corridor } from './corridor';
import { USE, bridges, finishGround, groundFn, landMesh, paintCover, shore, type Footprint, type PaintIn } from './ground';
import { dressStreet, greenVerge } from './street';
import { Sink, pack, sphere, type Packed, type V3 } from './mesh';
import { png, type Rect } from './raster';

const OUT = 'public/__cursor/assets/phone/city';
const TREE: Record<string, number> = Object.fromEntries(atlas.trees.map((n, i) => [n, i]));
const BUSH = new Set(['bush', 'bloom', 'tropic', 'tropic2'].map((n) => TREE[n]));

interface TreeInst { x: number; y: number; z: number; h: number; w: number; kind: number; yaw: number; tint: number; d: number; rich?: boolean }

/** Per-track reach of each detail level, in metres from the corridor. */
const REACH: Record<string, { near: number; deep: number; swap: number; mid: number; trees: number; maxTrees: number; maxBush: number; lush: number; soft?: boolean; urban?: boolean; garden?: 'park' | 'garden' }> = {
  'marina-night': { near: 220, deep: 160, swap: 300, mid: 900, trees: 600, maxTrees: 8000, maxBush: 3000, lush: 0.6 },
  'river-run': { near: 130, deep: 80, swap: 170, mid: 500, trees: 500, maxTrees: 6000, maxBush: 3000, lush: 0.5, urban: true },
  'skyline-glide': { near: 160, deep: 120, swap: 220, mid: 800, trees: 650, maxTrees: 12000, maxBush: 13000, lush: 0.9, garden: 'park' },
  'supertree-loop': { near: 220, deep: 160, swap: 300, mid: 900, trees: 700, maxTrees: 12000, maxBush: 20000, lush: 1, soft: true, garden: 'garden' },
  'chinatown-sprint': { near: 80, deep: 60, swap: 150, mid: 380, trees: 400, maxTrees: 5000, maxBush: 2500, lush: 0.3, urban: true },
};

class Chunks {
  m = new Map<string, Sink>();
  constructor(readonly size: number) {}
  at = (x: number, z: number) => {
    const k = `${Math.floor(x / this.size)},${Math.floor(z / this.size)}`;
    let s = this.m.get(k); if (!s) this.m.set(k, (s = new Sink())); return s;
  };
  get tris() { let n = 0; for (const s of this.m.values()) n += s.tris; return n; }
  pack(kind: 'solid' | 'ground', far?: number) { return [...this.m.values()].flatMap((s) => pack(s, kind, far)); }
}

/** Splits items into at most `n` spatial groups of similar weight. */
function partition<T>(items: T[], pos: (t: T) => [number, number], weight: (t: T) => number, n: number): T[][] {
  if (n <= 1 || items.length < 2) return items.length ? [items] : [];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, tot = 0;
  for (const t of items) { const [x, z] = pos(t); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); tot += weight(t); }
  const ax = x1 - x0 > z1 - z0 ? 0 : 1, sorted = [...items].sort((a, b) => pos(a)[ax] - pos(b)[ax]);
  const left = Math.floor(n / 2); let acc = 0, k = 0;
  while (k < sorted.length - 1 && acc < (tot * left) / n) acc += weight(sorted[k++]);
  k = Math.max(1, k);
  return [...partition(sorted.slice(0, k), pos, weight, left), ...partition(sorted.slice(k), pos, weight, n - left)];
}

function packTrees(list: TreeInst[], far?: number, lod?: 'near' | 'bush'): Packed {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const t of list) { b[0] = Math.min(b[0], t.x - t.w / 2); b[1] = Math.min(b[1], t.y); b[2] = Math.min(b[2], t.z - t.w / 2); b[3] = Math.max(b[3], t.x + t.w / 2); b[4] = Math.max(b[4], t.y + t.h); b[5] = Math.max(b[5], t.z + t.w / 2); }
  const o: V3 = [Math.floor(b[0]), Math.floor(b[1]), Math.floor(b[2])];
  let q = 1 / 64; while (Math.max(b[3] - b[0], b[5] - b[2]) / q > 65000) q *= 2;
  const data = new ArrayBuffer(list.length * TREE_STRIDE), u16 = new Uint16Array(data), u8 = new Uint8Array(data);
  // nearest first, so a prefix of the instances is the most important part
  [...list].sort((a, c) => a.d - c.d).forEach((t, i) => {
    const w = i * 6, y = i * 12;
    u16[w] = Math.round((t.x - o[0]) / q); u16[w + 1] = Math.round((t.y - o[1]) / q); u16[w + 2] = Math.round((t.z - o[2]) / q); u16[w + 3] = Math.round(t.h * 100);
    u8[y + 8] = t.kind | (t.rich ? 64 : 0); u8[y + 9] = Math.round(t.yaw * 255); u8[y + 10] = clamp(Math.round((t.w / t.h) * 100), 20, 255); u8[y + 11] = Math.round(t.tint * 255);
  });
  return { info: { kind: 'trees', o, q, s: sphere(b), n: list.length, i: 0, at: 0, ...(far ? { far } : {}), ...(lod ? { lod } : {}) }, data, index: null };
}

export default async function main(args: string[]) {
  const texDir = args.find((a) => a.startsWith('--tex='))?.slice(6) ?? 'out/phone-city-tex';
  const want = args.filter((a) => !a.startsWith('--'));
  mkdirSync(OUT, { recursive: true }); mkdirSync(texDir, { recursive: true });
  const world = await loadWorld();
  const geo = world.services.get('geo') as GeoData, index = world.services.get('buildings') as BuildingIndex;
  if (!geo || !index) throw new Error('city data missing: run npm run sync-assets');
  const tiles = await geo.loadAllTiles();
  const roads = (await geo.loadRoads()).edges, walks = (await geo.loadWalks())?.edges ?? [];
  const tileMap = new Map(tiles.map((t) => [t.id as string, t]));
  const isLand = (x: number, z: number) => !!tileMap.get(tileIdAt(x, z))?.land.some((s) => inShape(s, x, z));

  const all: Building[] = [];
  for (const id of index.allIds()) { const b = index.resolved(id)!; if (!b.hidden) all.push(b); }
  const cv = geo.coverage, farRect: Rect = [cv.minX, cv.minZ, cv.maxX - cv.minX, cv.maxZ - cv.minZ];
  const feetAll: Footprint[] = all.map((b) => ({ poly: b.src.poly, h: b.h, y: b.groundY }));
  if (!args.includes('--nofar')) { const inp = { geo, tiles, roads, walks, feet: feetAll, trees: [] }; writeFileSync(`${texDir}/ground-far-atlas.png`, png(1024, 1024, finishGround(paintCover(farRect, 1024, 1024, inp, false), inp, false).color)); }

  const worldMasks = world.masks.all();
  for (const id of want.length ? want : CITY_TRACKS) {
    const t0 = Date.now();
    const def = tracks.get(id)!, track = trackOf(def)!, R = REACH[id];
    const cor = new Corridor(track);
    const clear = new Set<string>((covered as Record<string, string[]>)[id]);
    // Landmarks this race does not draw give their ground back to ordinary buildings.
    const masks: Exclusion[] = worldMasks.filter((m) => (landmarkIndex.get(m.owner) ? clear.has(m.owner) : false));
    const tmasks = [...(def.exclusions ?? []).map((ring) => makeMask('track', { ring, appliesTo: ['buildings', 'vegetation', 'props'] })), ...(def.masks ?? []).map((m) => makeMask('track', { appliesTo: ['props'], ...m }))];
    const own = tmasks.filter((m) => !m.flags?.some((f) => f.startsWith('zone:')));
    applyMasks(index, [...masks, ...own]);
    const replaced = new Set<string>(); for (const m of [...masks, ...own]) for (const r of m.replaces ?? []) replaced.add(r);
    const vegMasks = [...masks, ...own].filter((m) => maskApplies(m, 'vegetation') && (m.ring.length || m.corridor));
    const propMasks = [...masks, ...own].filter((m) => (maskApplies(m, 'props') || maskApplies(m, 'buildings')) && (m.ring.length || m.corridor));
    const stats: Record<string, number> = {};

    // ---- buildings
    interface Item { b: Building; lod: number; d: number }
    const items: Item[] = [];
    for (const b0 of all) {
      const e = index.entries.get(b0.id)!;
      if (e.excluded || replaced.has(b0.id)) continue;
      const b = index.resolved(b0.id)!;
      const d = cor.polyDist(b.src.poly, b.src.c);
      let lod = d < R.near ? 0 : d < R.mid ? 1 : 2;
      // whatever closes the view down a straight gets the full treatment
      if (lod === 1 && d < 160 && cor.vistas.some((v) => cor.vista(b.src.c[0], b.src.c[1], -v.dx, -v.dz, Math.sqrt(b.src.area) / 2))) lod = 0;
      if (lod === 2) {
        // keep what shapes the skyline
        const ang = b.h / Math.max(d, 1);
        if (ang < 0.018 && !(d < R.mid * 1.8 && b.src.area * b.h > 20000)) continue;
        if (b.h < 12 && d > 900) continue;
      }
      if (lod === 1 && b.h < 5 && b.src.area < 80) continue;
      if (lod === 1 && d > R.mid * 0.6 && b.h < 14 && b.src.area < 200) lod = 2;
      items.push({ b, lod, d });
    }
    const drawn = new Set(items.map((i) => i.b.id));
    const env: BuildEnv = {
      cor, stats, drawn: (i) => drawn.has(i),
      solidAt: (x, z, y, self) => { const o = index.buildingAt(x, z, y); return !!o && o.id !== self && drawn.has(o.id); },
    };
    const built: { s: Sink; c: Vec2; lod: number }[] = [];
    const sp = sunPosition(def.env?.timeOfDay ?? 14, 363);
    const sun: V3 | null = sp.y > 0.1 ? [sp.x, sp.y, sp.z] : null;
    env.sun = sun;
    const details: { s: Sink; p: Sink; c: Vec2 }[] = [];
    let left = 480000;
    // nearest first, so the allowance for modelled facades goes to the street front
    items.sort((a, b) => a.d - b.d);
    for (const it of items) {
      const s = new Sink();
      env.detail = { g: new Sink(), proxy: new Sink(), left, reach: R.deep };
      const look = skylineLook(it.b, KITS);
      const b = look ? look.b : it.b;
      try {
        if (buildBuilding(s, b, it.lod < 2 ? index.layout(it.b.id) : undefined, it.lod, env) && s.tris) { built.push({ s, c: b.src.c, lod: it.lod }); stats[`lod${it.lod}`] = (stats[`lod${it.lod}`] ?? 0) + 1; stats[`tris${it.lod}`] = (stats[`tris${it.lod}`] ?? 0) + s.tris; }
        if (env.detail.g.tris) { details.push({ s: env.detail.g, p: env.detail.proxy, c: b.src.c }); stats.deepTris = (stats.deepTris ?? 0) + env.detail.g.tris; }
        left = env.detail.left;
      } catch (err) { console.warn('building failed', it.b.id, err); stats.failed = (stats.failed ?? 0) + 1; }
    }

    if (id === 'chinatown-sprint') { const s = new Sink(); dressArcade(s, cor); if (s.tris) { built.push({ s, c: [s.v[0], s.v[2]], lod: 0 }); stats.arcadeTris = s.tris; } }

    // ---- ground
    const hAt = groundFn(geo, cor);
    const gch = new Chunks(512), sch = new Chunks(512);
    for (const t of tiles) {
      const cx = t.bounds.minX + 128, cz = t.bounds.minZ + 128, d = cor.far(cx, cz);
      landMesh(gch.at, geo, t, cor, hAt, d < 450);
      if (d < 2200) shore(sch.at, geo, t, cor, hAt, !!R.soft);
    }
    const shoreTris = sch.tris;
    bridges(sch.at, geo, tiles, roads, cor, (i, x, z) => replaced.has(i) || replaced.has(i.split(':')[0]) || propMasks.some((m) => inMask(m, x, z)), 900);
    stats.shoreTris = shoreTris; stats.bridgeTris = sch.tris - shoreTris; stats.groundTris = gch.tris;

    // ---- land cover
    const B = cor.bounds, pad = 240;
    const mpp = Math.max(B[2] - B[0] + pad * 2, B[3] - B[1] + pad * 2) / 2048;
    const W = Math.min(2048, Math.ceil((B[2] - B[0] + pad * 2) / mpp / 64) * 64), H = Math.min(2048, Math.ceil((B[3] - B[1] + pad * 2) / mpp / 64) * 64);
    const rect: Rect = [Math.round((B[0] + B[2]) / 2 - (W * mpp) / 2), Math.round((B[1] + B[3]) / 2 - (H * mpp) / 2), W * mpp, H * mpp];
    const feet: Footprint[] = [];
    for (const b of all) {
      if (b.p.kit === 'utility' || !(drawn.has(b.id) || index.entries.get(b.id)!.excluded)) continue;
      for (const p of b.parts) if (p.area > 20) feet.push({ poly: p.poly, h: p.top, y: b.groundY, base: p.base > 3 ? p.base : 0 });
    }
    const keep = masks.filter((m) => m.ring.length > 2 && maskApplies(m, 'buildings')).map((m) => m.ring as Vec2[]);
    const lamps: Vec2[] = [];
    const paint: PaintIn = { geo, tiles, roads, walks, feet, trees: [], cor, sun, keep, lamps, greenVerge: (s) => greenVerge(id, s.style) };
    const map = paintCover(rect, W, H, paint, true);

    // ---- trees
    const trees: TreeInst[] = [];
    const grid = new Map<number, TreeInst[]>();
    const cellK = (x: number, z: number, s: number) => Math.floor(x / s) * 100000 + Math.floor(z / s);
    const treeNear = (x: number, z: number, r: number) => {
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of grid.get(cellK(x + i * 16, z + j * 16, 16)) ?? []) if (Math.hypot(t.x - x, t.z - z) < r) return true;
      return false;
    };
    const masked = (x: number, z: number) => vegMasks.some((m) => inMask(m, x, z));
    const blocked = (x: number, z: number, y: number) => masked(x, z) || !!index.buildingAt(x, z, y + 2);
    const place = (x: number, z: number, h: number, w: number, kind: number, d: number, r: Rng, bush = false) => {
      const y = hAt(x, z) - 0.1;
      if (y < geo.waterY + 1) return false;
      if (d < 120) {
        if (cor.isReserved(x, z, bush ? 1 : w * 0.4)) return false;
        const n = cor.near(x, z, w / 2 + 6, y, y + h);
        if (n) {
          // crowns stay out of the corridor
          const gap = bush ? 1.2 : 2;
          const need = w * 0.5 + gap;
          if (n.d < need) {
            if (bush || n.d < 3) return false;
            const w2 = (n.d - gap) * 2;
            if (w2 < w * 0.6 || w2 < 3) return false;
            w = w2; h = Math.min(h, w * 2.2);
          }
        }
      }
      const t = { x, y, z, h, w, kind, yaw: r.next(), tint: r.next(), d };
      trees.push(t);
      if (!bush) { const k = cellK(x, z, 16), l = grid.get(k); if (l) l.push(t); else grid.set(k, [t]); }
      return true;
    };
    const occupied = new Set<number>();
    for (const t of tiles) {
      if (cor.far(t.bounds.minX + 128, t.bounds.minZ + 128) > R.trees + 200) continue;
      for (let i = 0; i < t.trees.count; i++) {
        const x = t.trees.x[i], z = t.trees.z[i], d = cor.far(x, z);
        if (d > R.trees) continue;
        const tr = t.trees.get<Tree>(i), r = new Rng(hashStr(String(tr.id ?? i)));
        if (replaced.has(tr.id)) continue;
        let h = clamp((tr.height || 9) * 1.1, 4, 26), w = clamp(tr.crown || h * 0.7, 3, 26);
        let kind: number;
        switch (tr.kind) {
          case 'palm': kind = TREE.palm; w = h * 0.75; break;
          case 'rain-tree': kind = r.chance(0.5) ? TREE.rain : TREE.rain2; w = Math.max(w, h * 1.2); break;
          case 'angsana': kind = TREE.angsana; w = Math.max(w, h * 0.95); break;
          case 'shrub-tree': case 'frangipani': kind = r.chance(0.5) ? TREE.ficus : TREE.broad; h = Math.max(h, 4.5); w = Math.max(w, h * 0.85); break;
          default: kind = r.pick([TREE.broad, TREE.ficus, TREE.angsana, TREE.broad, TREE.tall, TREE.rain2]); w = clamp(w, h * 0.75, h * 1.2);
        }
        if (d > 160) { const k = cellK(x, z, d > 350 ? 12 : 9); if (occupied.has(k)) continue; occupied.add(k); w *= 1.15; h *= 1.08; }
        if (blocked(x, z, geo.heightAt(x, z)) || !isLand(x, z)) continue;
        place(x, z, h, w, kind, d, r);
      }
    }
    for (const t of tiles) {
      if (cor.far(t.bounds.minX + 128, t.bounds.minZ + 128) > R.trees + 200) continue;
      const c = t.canopy, r = new Rng(hashStr(t.id));
      if (c) for (let x = t.bounds.minX + 6; x < t.bounds.maxX; x += 11) for (let z = t.bounds.minZ + 6; z < t.bounds.maxZ; z += 11) {
        const px = x + r.range(-4, 4), pz = z + r.range(-4, 4), d = cor.far(px, pz);
        if (d > R.trees || !(c.cover.nearest(px, pz) > 0.6) || treeNear(px, pz, d > 160 ? 13 : 8)) continue;
        const ch = c.height.nearest(px, pz); if (!(ch > 5)) continue;
        if (blocked(px, pz, geo.heightAt(px, pz)) || !isLand(px, pz)) continue;
        const h = clamp(ch, 7, 20);
        if (place(px, pz, h, d > 160 ? h * 1.3 : h, r.pick([TREE.broad, TREE.ficus, TREE.rain, TREE.angsana]), d + 20, r)) stats.fillTrees = (stats.fillTrees ?? 0) + 1;
      }
      for (const p of t.planting) {
        if ((p.height || 0) < 0.5) continue;
        const ph = clamp(p.height * 1.4, 0.9, 2.4);
        const kind = p.palette === 'tropical' || p.palette === 'natureway' ? (r.chance(0.6) ? TREE.tropic : TREE.tropic2) : r.chance(0.25) ? TREE.bloom : TREE.bush;
        const pts: Vec2[] = [];
        if (p.form === 'line') {
          if (cor.far(p.points[0][0], p.points[0][1]) > 150) continue;
          for (let i = 0; i + 1 < p.points.length; i++) { const a = p.points[i], b = p.points[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 1; s < L; s += 2.5) pts.push([a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L]); }
        } else {
          const bb = bbox(p.footprint as Vec2[]); if (cor.far(bb[0], bb[1]) > 120) continue;
          for (let x = bb[0] + 1; x < bb[2]; x += 3) for (let z = bb[1] + 1; z < bb[3]; z += 3) if (pointInPoly(x, z, p.footprint as Vec2[])) pts.push([x, z]);
        }
        for (const [x, z] of pts) {
          const d = cor.far(x, z); if (d > 90) continue;
          if (blocked(x, z, geo.heightAt(x, z))) continue;
          place(x, z, ph * r.range(0.9, 1.3), ph * 1.8, kind, d, r, true);
        }
      }
    }
    const before = sch.tris;
    const open = (x: number, z: number, r: number) => {
      const y = geo.heightAt(x, z) + 2;
      if (masked(x, z) || propMasks.some((m) => inMask(m, x, z)) || index.buildingAt(x, z, y)) return false;
      if (r > 1) for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (index.buildingAt(x + a, z + b, y)) return false;
      return true;
    };
    dressStreet({
      geo, track, cor, map, tiles, roads, hAt, sink: sch.at, open, treeNear, lamps, lush: R.lush, urban: !!R.urban, garden: R.garden, stats,
      tree: (x, z, h, w, k, r) => place(x, z, h, w, TREE[k], cor.far(x, z), r),
      bush: (x, z, h, k, r) => { const u = map.at(x, z); return u !== USE.road && u !== USE.water && u !== USE.built && place(x, z, h, h * 1.7, TREE[k], cor.far(x, z), r, true); },
    });
    stats.streetTris = sch.tris - before;

    for (const [k, s] of sch.m) { const [i, j] = k.split(',').map(Number); if (s.tris) built.push({ s, c: [i * 512 + 256, j * 512 + 256], lod: 1 }); }
    const merge = (g: { s: Sink }[]) => { const o = new Sink(); for (const { s } of g) { const base = o.count; for (let i = 0; i < s.v.length; i++) o.v.push(s.v[i]); for (let i = 0; i < s.idx.length; i++) o.idx.push(s.idx[i] + base); } return o; };
    const chunks: Packed[] = [];
    const nearB = built.filter((b) => b.lod < 2), farB = built.filter((b) => b.lod === 2);
    // modelled facades up close, flat stand-ins beyond
    const swaps: { near: Packed[]; far: Packed[] }[] = [];
    for (const g of partition(details, (b) => b.c, (b) => b.s.tris, 24)) {
      const near = pack(merge(g), 'solid', R.swap), far = pack(merge(g.map((d) => ({ s: d.p }))), 'solid');
      const [x, y, z] = near[0].info.s, all = [...near, ...far];
      const rad = Math.ceil(Math.max(...all.map(({ info: { s } }) => Math.hypot(s[0] - x, s[1] - y, s[2] - z) + s[3])));
      for (const c of all) c.info.s = [x, y, z, rad];
      for (const c of far) c.info.from = R.swap;
      chunks.push(...near, ...far);
      swaps.push({ near, far });
    }
    for (const g of partition(nearB, (b) => b.c, (b) => b.s.tris, 18)) chunks.push(...pack(merge(g), 'solid'));
    for (const g of partition(farB, (b) => b.c, (b) => b.s.tris, 6)) chunks.push(...pack(merge(g), 'solid'));
    const gl = [...gch.m].filter(([, s]) => s.tris).map(([k, s]) => ({ s, c: k.split(',').map(Number) as [number, number] }));
    for (const g of partition(gl, (b) => b.c, (b) => b.s.tris + 1500, 8)) chunks.push(...pack(merge(g), 'ground'));

    trees.sort((a, b) => a.d - b.d);
    const bushes = trees.filter((t) => BUSH.has(t.kind)), kept = trees.filter((t) => !BUSH.has(t.kind)).slice(0, R.maxTrees);
    const nb = Math.min(bushes.length, R.maxBush), step = bushes.length / Math.max(1, nb);
    const keptB = Array.from({ length: nb }, (_, i) => bushes[Math.floor(i * step)]);
    stats.trees = kept.length; stats.bushes = keptB.length;
    // Near trees carry a full crown; the same trees are also in the far set, and the shader shows one or the other.
    const rich = kept.filter((t) => t.d < 180).slice(0, 4000);
    for (const t of rich) t.rich = true;
    stats.richTrees = rich.length;
    for (const g of partition(rich, (t) => [t.x, t.z], () => 1, 14)) chunks.push(packTrees(g, TREE_NEAR, 'near'));
    for (const g of partition(kept, (t) => [t.x, t.z], () => 1, 8)) chunks.push(packTrees(g, 1100));
    for (const g of partition(keptB, (t) => [t.x, t.z], () => 1, 8)) chunks.push(packTrees(g, 220, 'bush'));

    // ---- shorten the range of modelled detail until the worst view fits
    const vs = views(track), infos = chunks.map((c) => c.info);
    let swap = R.swap, peak = peakTris(infos, vs);
    while (peak > VIEW_TRIS && swap > 70) {
      swap = Math.max(70, Math.round(swap * 0.85));
      for (const s of swaps) { for (const c of s.near) c.info.far = swap; for (const c of s.far) c.info.from = swap; }
      peak = peakTris(infos, vs);
    }
    stats.swap = swap; stats.viewTris = peak;
    stats.baseTris = peakTris(infos, vs, (c) => !(c.kind === 'solid' && c.far !== undefined));

    // ---- ground maps
    paint.trees = kept.map((t) => ({ x: t.x, z: t.z, r: t.w / 2, h: t.h }));
    paint.beds = keptB.map((t) => ({ x: t.x, z: t.z, r: t.w / 2, h: t.h }));
    const out = finishGround(map, paint, true);
    writeFileSync(`${texDir}/ground-${id}-atlas.png`, png(W, H, out.color));
    writeFileSync(`${texDir}/light-${id}-atlas_data.png`, png(W, H, out.light));

    // ---- write
    let at = 0; for (const c of chunks) { c.info.at = at; at += chunkBytes(c.info); }
    const body = new Uint8Array(at); for (const c of chunks) encodeChunk(body, c.info, c.data, c.index);
    stats.tris = chunks.reduce((n, c) => n + c.info.i / 3, 0); stats.chunks = chunks.length; stats.bytes = at;
    const header: CityHeader = { v: 1, track: id, ground: rect, far: farRect, waterY: geo.waterY, clear: [...clear], chunks: chunks.map((c) => c.info), stats, ...(sun ? { sun } : {}) };
    const file = gzipSync(packCity(header, body), { level: 9 });
    writeFileSync(`${OUT}/${id}.bin`, file);
    console.log(id, `${(file.length / 1048576).toFixed(2)} MB`, `${((Date.now() - t0) / 1000).toFixed(1)}s`, JSON.stringify(stats));
  }
}
