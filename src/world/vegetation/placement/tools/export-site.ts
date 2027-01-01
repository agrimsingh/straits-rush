/** What stands beside the race routes at runtime: track dressing, set pieces and the roads layers' own planting. */
import * as THREE from 'three';
import { TILE_SIZE } from '../../../../core/geo';
import { isExcluded } from '../../../../core/masks';
import type { Track } from '../../../../sim/track';
import { world } from '../../../../sim/world';
import { currentGeoData, sharedGeoData, type GeoData } from '../../../data';
import type { Splat } from '../../../roads/ground/cover';
import furniture from '../../../roads/furniture/gen';
import { outsideCorridor } from '../../../roads/furniture/outside';
import { planOf } from '../../../roads/furniture/plan';
import ground from '../../../roads/ground/gen';
import type { LayerDef } from '../../../roads/kit/layer';
import { RaceClearance } from '../../../roads/race/spec';
import { Composer } from '../../../roads/runtime/compose';
import { clearanceFromMasks } from '../../../roads/runtime/masks';
import signals from '../../../roads/signals/gen';
import type { Roads } from '../../../roads/sim/api';
import surface from '../../../roads/surface/gen';
import { buildTrackside } from '../../../trackside/build';
import { loadSite } from '../../../trackside/city';
import { THEMES, themeFor } from '../../../trackside/themes';
import type { DressingMeta, SiteInfo, ThemeId, Trackside } from '../../../trackside/types';
import { lineOf, type Clearance } from '../../core/api';
import { isSpecies, SPECIES } from '../../core/catalog';

const setPieces = import.meta.glob<{ buildSetPieces?: (...a: any[]) => any }>('../../../../tracks/*/setpieces.ts', { eager: true });

// Mirror src/tracks/<id>/view.ts, whose options are closed over.
const THEME: Record<string, ThemeId> = { 'marina-night': 'night-circuit', 'river-run': 'river', 'chinatown-sprint': 'heritage', 'supertree-loop': 'garden', 'skyline-glide': 'skyline' };
const DENSITY: Record<string, number> = { 'river-run': 0.6 };

const r1 = (v: number) => Math.round(v * 10) / 10;
const xz = (p: readonly number[]) => (p.length === 3 ? [r1(p[0]), r1(p[2])] : [r1(p[0]), r1(p[1])]);

/** Collects one point per metre cell of geometry standing near the ground. */
export class Footprint {
  pts: number[] = [];
  private seen = new Set<number>();
  add(x: number, y: number, z: number) {
    const k = (Math.round(x) + 8192) * 16384 + Math.round(z) + 8192;
    if (this.seen.has(k)) return;
    const g = world.groundHeight(x, z);
    if (y < g - 0.5 || y > g + 8) return;
    this.seen.add(k);
    this.pts.push(x, y, z);
  }
  /** Vertices plus samples along long edges, so fences and walls leave no gaps. */
  mesh(root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      const a = m.geometry?.attributes?.position;
      if (!m.isMesh || !a || (m as THREE.InstancedMesh).isInstancedMesh) return;
      const P = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld);
        P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
        this.add(v.x, v.y, v.z);
      }
      const idx = m.geometry.index, n = idx ? idx.count : a.count;
      for (let t = 0; t + 2 < n; t += 3) for (let e = 0; e < 3; e++) {
        const i = (idx ? idx.getX(t + e) : t + e) * 3, j = (idx ? idx.getX(t + ((e + 1) % 3)) : t + ((e + 1) % 3)) * 3;
        const dx = P[j] - P[i], dy = P[j + 1] - P[i + 1], dz = P[j + 2] - P[i + 2], len = Math.hypot(dx, dz);
        if (len < 1.5 || len > 60) continue;
        for (let s = 1; s < len; s++) this.add(P[i] + (dx * s) / len, P[i + 1] + (dy * s) / len, P[i + 2] + (dz * s) / len);
      }
    });
  }
}

/** Set pieces paint sign textures on a canvas; only their geometry matters here. */
function blankDocument() {
  const ctx: any = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' || k === 'createImageData' ? (...a: number[]) => ({ data: new Uint8ClampedArray(4 * (a[a.length - 2] | 0) * (a[a.length - 1] | 0)) }) : () => ctx), set: (o: any, k, v) => ((o[k] = v), true) });
  return { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ctx, addEventListener() {} }) };
}

/** The dressing the game builds for a race on this track. */
export async function dressingOf(id: string, track: Track, roads: Roads, into: Footprint, fallback?: DressingMeta): Promise<Trackside> {
  const masks = world.masks.all().filter((m) => m.appliesTo.includes('trackside') || (world.meta.has(m.owner) && m.appliesTo.includes('props')));
  const geo = (world.services.get('geo') as GeoData | undefined) ?? currentGeoData() ?? (await sharedGeoData());
  const found: SiteInfo = geo ? await loadSite(geo, track) : {};
  const deckAt = found.deckAt ?? ((x: number, z: number, y: number) => {
    const h = roads.surfaceAt(x, z, y);
    return h && (h.grade === 'elevated' || h.grade === 'ramp') && Math.abs(h.y - y) < 3 ? h.y : null;
  });
  const asked = THEME[id] ?? (track.data.meta?.dressing as DressingMeta | undefined)?.theme;
  const reskin = THEMES[asked && THEMES[asked] ? asked : themeFor(track.data)].resurface;
  const kit = buildTrackside(track, {
    theme: THEME[id], inCity: true, quality: 'high', propDensity: DENSITY[id] ?? 1, crowdDensity: 1, drawCrowd: false, dressing: fallback,
    groundHeight: (x, z) => world.groundHeight(x, z), roadOverlay: reskin ? 'full' : 'markings', cutGround: reskin ? true : undefined,
    canPlace: masks.length ? (x, z, r) => !(isExcluded(masks, x, z) || (r > 2 && (isExcluded(masks, x + r, z) || isExcluded(masks, x - r, z) || isExcluded(masks, x, z + r) || isExcluded(masks, x, z - r)))) : undefined,
    site: { ...found, deckAt },
  });
  for (const l of ['solid', 'detail', 'feature', 'sign', 'fence']) for (const o of kit.layers[l] ?? []) into.mesh(o);
  const build = setPieces[`../../../../tracks/${id}/setpieces.ts`]?.buildSetPieces;
  if (build) {
    const G = globalThis as any, hadDoc = 'document' in G;
    if (!hadDoc) G.document = blankDocument();
    try {
      const mat = new THREE.MeshBasicMaterial();
      const ctx = {
        world, quality: { shadows: false, level: 2 }, materials: { get: () => mat }, services: { get: () => undefined },
        streamer: { stats: () => ({ layers: ['roads'] }), setLayerEnabled() {} }, cityRoot: new THREE.Group(), camera: new THREE.PerspectiveCamera(),
        env: { night: 0, sunDir: { y: 1 }, exposure: 1, wetness: 0 }, params: { raw: new URLSearchParams() },
      };
      const race = { focus: 0, onType: () => () => {} };
      // Each track's builder takes its own mix of kit, race and context.
      const out = await (id === 'marina-night' ? build(track, kit) : build.length > 2 ? build(track, race, ctx) : build(track, ctx));
      const root = out?.object ?? out?.root ?? out;
      if (root?.isObject3D) into.mesh(root);
    } catch (err) { console.warn(`${id}: set pieces unavailable`, err); }
    finally { if (!hadDoc) delete G.document; }
  }
  return kit;
}

/** Where spectators stand or sit, as flat xz polylines. */
export function crowdRows(kit: Trackside): number[][] {
  const out: number[][] = [];
  for (const a of kit.spectators) for (const r of a.rows) {
    const p = r.points[0], q = r.points[r.points.length - 1];
    if (p && q) out.push([r1(p.x), r1(p.z), r1(q.x), r1(q.z)]);
  }
  return out;
}

/** Clearances and planting that the roads layers add at runtime in the tiles around the given points. */
export function roadSite(roads: Roads, around: [number, number][], rect: { minX: number; minZ: number; maxX: number; maxZ: number }, pad = 60) {
  const idx = world.services.get('landmarks') as { list?(): { id: string }[] } | undefined;
  const clear = new RaceClearance(clearanceFromMasks(world.masks.all(), 'roads', idx?.list?.().map((l) => l.id) ?? []));
  const layers: LayerDef[] = [surface, ground, furniture, signals];
  const c = new Composer(roads.city, clear, layers, 'high');
  const tiles = new Set<string>();
  for (const [x, z] of around) for (const dx of [-pad, pad]) for (const dz of [-pad, pad]) tiles.add(`${Math.floor((x + dx) / TILE_SIZE)},${Math.floor((z + dz) / TILE_SIZE)}`);
  const clearances: object[] = [], plants: number[] = [];
  // turf.bin: 1 m cells; 0 unknown, else 1 + the share of lawn and soil the ground layer draws.
  const TW = Math.round(rect.maxX - rect.minX), turf = new Uint8Array(TW * Math.round(rect.maxZ - rect.minZ));
  const plant = (sp: string, x: number, y: number, z: number) => {
    if (!isSpecies(sp) || Math.abs(y - world.groundHeight(x, z)) > 3) return;
    const k = SPECIES[sp].kind;
    if (k !== 'drape') plants.push(r1(x), r1(z), k === 'tree' || k === 'palm' ? 1 : 0);
  };
  for (const t of tiles) {
    const [tx, tz] = t.split(',').map(Number);
    const b = c.build(tx, tz, 0);
    const sp = b.emitted.find((e) => e.layer === 'ground')?.data as Splat | undefined;
    const ox = tx * TILE_SIZE - rect.minX, oz = tz * TILE_SIZE - rect.minZ;
    if (sp?.near && ox >= 0 && oz >= 0 && ox + TILE_SIZE <= TW && (oz + TILE_SIZE) * TW <= turf.length) {
      for (let j = 0; j < TILE_SIZE; j++) for (let i = 0; i < TILE_SIZE; i++) {
        const k = (Math.floor((j * sp.nearN) / TILE_SIZE) * sp.nearN + Math.floor((i * sp.nearN) / TILE_SIZE)) * 4;
        turf[(oz + j) * TW + ox + i] = 1 + Math.round((Math.max(sp.near[k], sp.near[k + 1]) * 254) / 255);
      }
    }
    for (const p of b.planting ?? []) {
      for (const k of (p.clearances ?? []) as Clearance[]) {
        const at = k.polygon?.[0] ?? (k.corridor?.[0] && xz(k.corridor[0]));
        if (!at) continue;
        const g = world.groundHeight(at[0], at[1]);
        if ((k.yMin !== undefined && k.yMin > g + 14) || (k.yMax !== undefined && k.yMax < g)) continue;
        clearances.push({ affects: k.affects ?? 'all', ring: k.polygon?.map(xz), corridor: k.corridor && { path: k.corridor.map(xz), halfWidth: r1(k.halfWidth ?? 0) } });
      }
      for (const l of p.lines ?? []) for (const q of lineOf(l.species, l.points, l.opts)) plant(q.species, q.x, q.y, q.z);
      for (const q of p.plants ?? []) plant(q.species, q.position[0], q.position[1], q.position[2]);
    }
  }
  // Railings, barriers and posts that trunks must keep clear of.
  const plan = planOf(roads.city), moved = clear.empty ? null : outsideCorridor(clear, plan);
  const near = (x: number, z: number) => tiles.has(`${Math.floor(x / TILE_SIZE)},${Math.floor(z / TILE_SIZE)}`);
  const rails: number[][] = [], posts: number[] = [];
  for (const l of [...plan.lines, ...(moved?.lines ?? [])]) {
    if (l.pts.length < 6 || !near(l.pts[0], l.pts[2]) || (l.geo && clear.isReplaced(l.geo)) || Math.abs(l.pts[1] - world.groundHeight(l.pts[0], l.pts[2])) > 3) continue;
    const o: number[] = [];
    for (let i = 0; i < l.pts.length; i += 3) o.push(r1(l.pts[i]), r1(l.pts[i + 2]));
    rails.push(o);
  }
  for (const it of [...plan.items, ...(moved?.items ?? [])]) if (!it.fixed && near(it.x, it.z) && !(it.geo && clear.isReplaced(it.geo))) posts.push(r1(it.x), r1(it.z));
  return { clearances, plants, rails, posts, turf, tiles: tiles.size };
}
