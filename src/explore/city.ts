import { PLAY_AREA, rectsOverlap, type Rect2 } from '../core/geo';
import { headingFrom, type Vec3 } from '../core/math';
import type { GroundHit, TrackRuntime, WallHit } from '../sim/trackTypes';
import type { WorldShared } from '../sim/world';
import { distanceToBounds, featureBounds, featureDistance, inShape, nearestOnLine, type Feature, type GeoData, type GeoTile, type Graph, type GraphEdge } from '../world/data';
import type { LandmarkIndex } from '../world/landmarks/_kit/api';
import type { Floor, WalkPose, WalkWall } from './api';
import type { CityCollision } from './walkWorld';

interface Crossing { b: Rect2; f: Feature; half: number }
interface WetTile { wet: { b: Rect2; f: GeoTile['water'][number] }[]; cross: Crossing[] }

/** Adapts track runtime, world colliders and geo data to the walker. */
export class City implements CityCollision {
  private geo: GeoData | null;
  private roads: Graph<GraphEdge> | null = null;
  private walks: Graph<GraphEdge> | null = null;
  private tiles = new Map<string, Promise<void>>();
  private wet = new Map<number, WetTile>();
  private cache = new Map<number, boolean>();
  private floor: Floor = { y: 0, surface: 'concrete' };
  private wall: WalkWall = { nx: 0, nz: 0, depth: 0 };
  private stub: boolean;
  private bounds: Rect2;
  private graphs: Promise<void> | null = null;

  constructor(private world: WorldShared, private track: TrackRuntime | null) {
    this.geo = (world.services.get('geo') as GeoData | undefined) ?? null;
    this.stub = !track || (!!track.def.stub && !track.def.createRuntime);
    this.bounds = this.geo?.coverage ?? { minX: PLAY_AREA.minX - 300, minZ: PLAY_AREA.minZ - 300, maxX: PLAY_AREA.maxX + 300, maxZ: PLAY_AREA.maxZ + 300 };
  }

  /** Make sure geo data around p is resident. */
  prepare(p: Vec3, r = 120): Promise<unknown> {
    const geo = this.geo;
    if (!geo) return Promise.resolve();
    this.graphs ??= Promise.all([geo.loadRoads().catch(() => null), geo.loadWalks().catch(() => null)]).then(([a, b]) => {
      this.roads = a as Graph<GraphEdge> | null; this.walks = b as Graph<GraphEdge> | null;
    });
    const jobs = geo.tilesNear(p.x, p.z, r).map((id) => {
      let job = this.tiles.get(id);
      if (!job) { job = this.loadTile(id).catch(() => {}); this.tiles.set(id, job); }
      return job;
    });
    return Promise.all(jobs);
  }

  private async loadTile(id: string) {
    const geo = this.geo!;
    await this.graphs;
    const t = await geo.loadTile(id);
    if (!t) return;
    const rec: WetTile = { wet: [], cross: [] };
    for (const f of t.water) if (f.cutsLand !== false || f.navigable) { const b = featureBounds(f); if (b) rec.wet.push({ b, f }); }
    if (rec.wet.length) {
      const hits = (b: Rect2) => rec.wet.some((w) => rectsOverlap(w.b, b));
      const add = (f: Feature, half: number) => {
        const b0 = featureBounds(f); if (!b0 || f.form === 'point' || f.form === 'none') return;
        const b = { minX: b0.minX - half, minZ: b0.minZ - half, maxX: b0.maxX + half, maxZ: b0.maxZ + half };
        if (hits(b)) rec.cross.push({ b, f, half });
      };
      for (const layer of ['bridges', 'piers']) for (const f of await geo.featuresInTile(t, layer)) add(f, f.form === 'line' ? Math.max(2, (Number((f as any).width) || 6) / 2) : 0);
      for (const [g, list] of [[this.roads, t.roadEdges], [this.walks, t.walkEdges]] as const) {
        if (!g || !list) continue;
        for (const i of list) { const e = g.edges[i]; if (e && !e.tunnel) add(e, Math.max(1.5, (e.width || 4) / 2 + 1)); }
      }
    }
    this.wet.set(this.key(t.tx, t.tz), rec);
    this.cache.clear();
  }
  private key(tx: number, tz: number) { return (tx + 512) * 1024 + tz + 512; }

  /** True over open water with no crossing. */
  isWet(x: number, z: number): boolean {
    if (!this.geo) return false;
    const t = this.wet.get(this.key(Math.floor(x / 256), Math.floor(z / 256)));
    if (!t || !t.wet.length) return false;
    // Quantised so repeated probes along a shore stay cheap.
    const qx = Math.round(x * 4), qz = Math.round(z * 4), k = (qx + 50000) * 100000 + qz + 50000;
    const hit = this.cache.get(k);
    if (hit !== undefined) return hit;
    const cx = qx / 4, cz = qz / 4;
    let wet = t.wet.some((w) => distanceToBounds(w.b, cx, cz) === 0 && inShape(w.f, cx, cz));
    if (wet) for (const c of t.cross) if (distanceToBounds(c.b, cx, cz) === 0 && featureDistance(c.f, cx, cz) <= c.half) { wet = false; break; }
    if (this.cache.size > 20000) this.cache.clear();
    this.cache.set(k, wet);
    return wet;
  }

  /** While the world is still the bare placeholder plane there is no visible shore. */
  private get real() { return this.world.services.has('roads') || !this.stub; }

  groundAt(p: Vec3, maxStep: number): Floor | null {
    const b = this.bounds;
    if (p.x < b.minX || p.x > b.maxX || p.z < b.minZ || p.z > b.maxZ) return null;
    const base = this.world.groundHeight(p.x, p.z);
    let hit: GroundHit | null = null;
    for (const c of this.world.colliders) {
      if (!c.exclusiveAt?.(p)) continue;
      hit = c.groundAt?.(p, maxStep) ?? null;
      if (!hit || hit.surface === 'water' || hit.surface === 'void') return null;
      this.floor.y = hit.y; this.floor.surface = hit.surface;
      return this.floor;
    }
    if (!this.stub) hit = this.track!.groundAt(p, maxStep);
    else for (const c of this.world.colliders) { const h = c.groundAt?.(p, maxStep); if (h && (!hit || h.y > hit.y)) hit = h; }
    if (hit && (hit.surface === 'void' || hit.surface === 'water')) return null;
    let y: number, surface: string;
    if (hit) { y = hit.y; surface = hit.surface; }
    else if (this.stub) { if (base > p.y + maxStep) return null; y = base; surface = 'concrete'; }
    else return null;
    if (!this.isDeckAbove(y, base) && this.real && this.isWet(p.x, p.z)) return null;
    if (this.track && !this.stub) {
      const w = this.track.waterAt?.(p);
      if (w && y <= w.y + 0.1) return null;
    }
    this.floor.y = y; this.floor.surface = surface;
    return this.floor;
  }
  /** Bridges above and tunnels below the shore-level terrain. */
  private isDeckAbove(y: number, base: number) { return y > base + 0.6 || y < base - 4; }

  wallAt(p: Vec3, r: number, _h?: number, pass?: readonly string[]): WalkWall | null {
    let best: WallHit | null = null;
    const hit = (c: { wallAt?(p: Vec3, r: number): WallHit | null }) => {
      const h = c.wallAt?.(p, r) ?? null;
      if (!h || !pass || !h.kind || !pass.includes(h.kind)) return h;
      let o: WallHit | null = null;
      for (const w of (c as { wallsAt?(p: Vec3, r: number): WallHit[] }).wallsAt?.(p, r) ?? []) if (!(w.kind && pass.includes(w.kind)) && (!o || w.depth > o.depth)) o = w;
      return o;
    };
    if (!this.stub) best = hit(this.track!);
    else {
      for (const c of this.world.colliders) if (c.exclusiveAt?.(p)) return this.toWall(c.wallAt?.(p, r) ?? null);
      for (const c of this.world.colliders) { const h = hit(c); if (h && (!best || h.depth > best.depth)) best = h; }
      if (!best && this.track) best = this.track.wallAt(p, r);
    }
    if (!best) {
      const idx = this.world.services.get('buildings');
      if (idx?.resolveCircle && this.stub) {
        const o = idx.resolveCircle(p.x, p.y, p.z, r, 1.7);
        if (o?.hit) { this.wall.nx = o.nx; this.wall.nz = o.nz; this.wall.depth = Math.hypot(o.x - p.x, o.z - p.z); return this.wall; }
      }
      return null;
    }
    return this.toWall(best);
  }
  private toWall(best: WallHit | null) {
    if (!best) return null;
    this.wall.nx = best.normal.x; this.wall.nz = best.normal.z; this.wall.depth = best.depth;
    return this.wall;
  }

  /** The landmark roof proxy or deck holding up a point, if any. */
  private landmarkFloor(p: Vec3) {
    for (const c of this.world.colliders) {
      if (!c.id.startsWith('landmark:')) continue;
      const h = c.groundAt?.(p, 0.15);
      if (h && Math.abs(h.y - p.y) < 0.1) {
        const id = c.id.slice(9);
        return { id, meta: (this.world.services.get('landmarks') as LandmarkIndex | undefined)?.get?.(id), proxy: h.route === id && !((this.world.services.get('landmarks') as LandmarkIndex | undefined)?.get?.(id)?.surfaces.some((s) => s.id === id)) };
      }
    }
    return null;
  }
  private onPath(meta: ReturnType<LandmarkIndex['get']>, p: Vec3, kinds: string[]) {
    return !!meta?.paths.some((r) => {
      if (!kinds.includes(r.kind)) return false;
      for (let i = 0; i + 1 < r.points.length; i++) {
        const a = r.points[i], b = r.points[i + 1];
        const dx = b[0] - a[0], dz = b[2] - a[2], t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(a[0] + dx * t - p.x, a[2] + dz * t - p.z) <= r.width / 2 + 0.5 && Math.abs(a[1] + (b[1] - a[1]) * t - p.y) < 1.5) return true;
      }
      return false;
    });
  }
  private onRoof(p: Vec3) {
    for (const c of this.world.colliders) if (c.id === 'buildings') { const h = c.groundAt?.(p, 0.15); return !!h && Math.abs(h.y - p.y) < 0.15; }
    return false;
  }
  private raised(p: Vec3) { return p.y - this.world.groundHeight(p.x, p.z); }

  /** Whether a kart can stand at this city floor point. */
  drivable(p: Vec3): boolean {
    const f = this.groundAt(p, 0.3);
    if (!f || Math.abs(f.y - p.y) > 0.25) return false;
    const up = this.raised(p);
    if (up < 1.2) return true;
    const l = this.landmarkFloor(p);
    if (!l) return up < 3 || !this.onRoof(p);
    return this.onPath(l.meta, p, ['drive', 'shortcut']) || (!l.proxy && up < 2.5);
  }

  /** Whether it is sensible to drop a walker here from the air. */
  landable(p: Vec3): boolean {
    const up = this.raised(p);
    if (up < 2) return true;
    const l = this.landmarkFloor(p);
    if (l) return !l.proxy ? !!this.onPath(l.meta, p, ['walk', 'drive', 'shortcut', 'interior']) || up < 8 : this.onPath(l.meta, p, ['walk', 'drive']);
    if (this.onRoof(p)) return false;
    // Raised floors elsewhere are bridges.
    const road = this.roads?.nearestEdge(p.x, p.z, 12) || this.walks?.nearestEdge(p.x, p.z, 6);
    return !!road || up < 4;
  }

  /** A drivable spot on the road network near p. */
  roadNear(p: Vec3, maxDist = 300): WalkPose | null {
    const cands: { d: number; pose: WalkPose }[] = [];
    for (const c of this.world.colliders) { const r = c.respawnNear?.(p); if (r) cands.push({ d: Math.hypot(r.pos.x - p.x, r.pos.z - p.z), pose: r }); }
    const h = this.roads?.nearestEdge(p.x, p.z, maxDist, (e) => !e.tunnel && !(e.layer > 0) && e.class !== 'motorway');
    if (h) {
      const pts = h.edge.points;
      let heading = 0, best = Infinity;
      for (let i = 0; i + 1 < pts.length; i++) {
        const s = nearestOnLine([pts[i], pts[i + 1]], h.x, h.z);
        if (s.dist < best) { best = s.dist; heading = headingFrom(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); }
      }
      cands.push({ d: h.dist + 5, pose: { pos: { x: h.x, y: this.world.groundHeight(h.x, h.z), z: h.z }, heading } });
    }
    cands.sort((a, b) => a.d - b.d);
    return cands[0] && cands[0].d <= maxDist ? cands[0].pose : null;
  }
}
