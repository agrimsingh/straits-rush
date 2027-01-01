import { makeLayout, touches } from './build';
import type { Layout, Mod, Registry } from './build';
import { decodeBuilding } from './data';
import type { CityFile } from './data';
import { bbox, clamp, distToRing, headingOf, obbCorners, offsetEdges, orient, pointInPoly, rayRing } from './geom';
import { adaptCalib } from './calib';
import { collectOverrides } from './overrides';
import { edgeActive, resolveBuilding } from './resolve';
import { restoreSupports } from './support';
import type { Adjust } from './resolve';
import type { Anchor, Building, BuildingId, Door, Frontage, FrontageId, FrontageKind, KitId, LightEmitter, Names, Override, OverrideFile, SrcBuilding, Vec2, Vec3 } from './types';

export type OpenMode = 'closed' | 'door' | 'full';
export type HideCollider = 'opening' | 'volume' | 'building';
export interface BuildingInfo {
  id: BuildingId; name: string | null; names: Names; kit: KitId; style: string; tile: string; fitted: boolean;
  footprint: Vec2[]; holes: Vec2[][]; centroid: Vec2; groundY: number; height: number; topY: number;
  levels: number; floorHeight: number; groundFloorHeight: number; use: string | null; address: string | null; district: string;
  parts: { id: string; footprint: Vec2[]; holes: Vec2[][]; minY: number; maxY: number }[];
  excluded: boolean;
}
export interface BuildingOverrideState { hideVisual?: boolean; hideGroundFloor?: boolean; collision?: 'default' | 'none' | 'hollow' }
export interface Clearance { id: string; polygon?: Vec2[]; path?: Vec2[]; halfWidth?: number; minY?: number; maxY?: number;
  /** 'arcade' widens the covered walkway of every building it touches to `width` metres, flush with the street */
  mode: 'hide' | 'cut' | 'arcade'; width?: number }
export interface ExclusionSpec { id: string; replaces?: string[]; polygons?: Vec2[][] }
export interface Collider { buildingId: BuildingId; footprint: Vec2[]; holes: Vec2[][]; minY: number; maxY: number; kind: 'solid' | 'arcade' | 'roof' }
export interface Arcade { buildingId: BuildingId; kind: 'arcade' | 'void-deck'; footprint: Vec2[]; path: Vec2[]; width: number; y: number; topY: number }
/** Authored collision for one building. `replace` drops the procedural colliders first. */
export interface CustomCollision { replace: boolean; solids: { ring: Vec2[]; minY: number; maxY: number }[] }
interface CBox extends Collider { bb: number[]; voids: { ring: Vec2[]; maxY: number }[] }

interface Entry { src: SrcBuilding; bb: number[]; b?: Building; layout?: Layout; cols?: CBox[]; excluded: boolean; adj?: Adjust; custom?: CustomCollision; voids?: { ring: Vec2[]; minY: number; maxY: number }[] }

export function corridorRing(path: Vec2[], hw: number): Vec2[] {
  const L: Vec2[] = [], R: Vec2[] = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    L.push([path[i][0] - (dz / l) * hw, path[i][1] + (dx / l) * hw]); R.push([path[i][0] + (dz / l) * hw, path[i][1] - (dx / l) * hw]);
  }
  return orient([...L, ...R.reverse()]);
}

export class BuildingIndex {
  readonly entries = new Map<BuildingId, Entry>();
  readonly tiles = new Map<string, Entry[]>();
  readonly overrides: Map<string, Override>;
  readonly bounds: [number, number, number, number];
  private grid = new Map<number, Entry[]>();
  private open = new Map<FrontageId, { mode: OpenMode; hide: HideCollider }>();
  private state = new Map<BuildingId, BuildingOverrideState>();
  private looks = new Map<BuildingId, { o: Override; key: string; b?: Building; layout?: Layout }>();
  private excl = new Map<string, ExclusionSpec[]>();
  private clear = new Map<string, Clearance>();
  private frontCbs = new Set<(id: FrontageId, m: OpenMode) => void>();
  private dirtyCbs = new Set<(tiles: Set<string>) => void>();

  constructor(readonly file: CityFile, readonly reg: Registry, files: OverrideFile[], ground?: ((x: number, z: number) => number) | null) {
    this.bounds = file.bounds;
    const list = file.b.map((q) => decodeBuilding(file, q));
    this.overrides = adaptCalib(collectOverrides(files, list), list, reg.kits);
    restoreSupports(list, this.overrides);
    if (ground) for (const s of list) {
      let lo = ground(s.c[0], s.c[1]);
      const p = s.parts.length === 1 && s.kit === 'shophouse' ? s.parts[0] : null;
      let fi = -1, fs = -Infinity;
      p?.edges.forEach((c, i) => { if (c.abut >= 2 || !c.roadClass) return; const sc = (p.frontEdges?.includes(i) ? 100 : 0) + Math.min(c.roadClass, 4) * 20 - c.road; if (sc > fs) { fs = sc; fi = i; } });
      // terrace fronts sit on the pavement along their street edge
      if (p && fi >= 0) { const a = p.poly[fi], b = p.poly[(fi + 1) % p.poly.length]; lo = Math.min(ground(a[0], a[1]), ground(b[0], b[1]), ground((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)); }
      else for (let i = 0; i < s.poly.length; i += Math.ceil(s.poly.length / 8)) lo = Math.min(lo, ground(s.poly[i][0], s.poly[i][1])); if (Number.isFinite(lo)) s.ground = Math.round(lo * 20) / 20; }
    for (const src of list) {
      const all = src.parts.length > 1 ? src.parts.flatMap((p) => p.poly).concat(src.poly) : src.poly;
      const e: Entry = { src, bb: bbox(all), excluded: false };
      this.entries.set(src.id, e);
      const t = this.tiles.get(src.tile); if (t) t.push(e); else this.tiles.set(src.tile, [e]);
      this.cells(e.bb[0], e.bb[1], e.bb[2], e.bb[3], (k) => { const c = this.grid.get(k); if (c) c.push(e); else this.grid.set(k, [e]); });
    }
  }
  private cells(x0: number, z0: number, x1: number, z1: number, fn: (k: number) => void) {
    for (let i = Math.floor(x0 / 64); i <= Math.floor(x1 / 64); i++) for (let j = Math.floor(z0 / 64); j <= Math.floor(z1 / 64); j++) fn((i + 1024) * 4096 + j + 1024);
  }
  private near(x: number, z: number, r: number): Entry[] {
    if (r > 2000) r = 2000;
    const s = new Set<Entry>();
    this.cells(x - r, z - r, x + r, z + r, (k) => { for (const e of this.grid.get(k) ?? []) s.add(e); });
    return [...s];
  }

  // ---- internal accessors ----
  resolved(id: BuildingId): Building | undefined { const e = this.entries.get(id); return e && this.res(e); }
  layout(id: BuildingId): Layout | undefined { const e = this.entries.get(id); return e && this.lay(e); }
  private res(e: Entry) { return (e.b ??= resolveBuilding(e.src, this.reg.kits, this.overrides.get(e.src.id), e.adj)); }
  /** Worker side mirror of clearance-driven adjustments. */
  setAdjust(id: BuildingId, adj?: Adjust) { const e = this.entries.get(id); if (e && (e.adj || adj) && JSON.stringify(e.adj) !== JSON.stringify(adj)) { e.adj = adj; e.b = e.layout = e.cols = undefined; } }
  private lay(e: Entry) {
    if (e.layout) return e.layout;
    e.layout = makeLayout(this.res(e), this.reg);
    const posts = e.layout.plans.flatMap((p) => p?.posts ?? []);
    if (posts.length) {
      // grow the lookup bounds to cover posts outside the footprint
      const bb = bbox([[e.bb[0], e.bb[1]], [e.bb[2], e.bb[3]], ...posts.flatMap((q) => q.ring)]);
      e.bb = bb; this.cells(bb[0], bb[1], bb[2], bb[3], (k) => { const c = this.grid.get(k); if (!c) this.grid.set(k, [e]); else if (!c.includes(e)) c.push(e); });
    }
    return e.layout;
  }
  private live(e: Entry | undefined): e is Entry { return !!e && !e.excluded && !this.res(e).hidden; }
  setOverride(id: BuildingId, o: Override | null) {
    const e = this.entries.get(id); if (!e) return;
    if (o) this.overrides.set(id, o); else this.overrides.delete(id);
    e.b = e.layout = e.cols = undefined; this.dirty([e]);
  }
  tileIds(tile: string) { return (this.tiles.get(tile) ?? []).filter((e) => !e.excluded).map((e) => e.src.id); }
  modFor(id: BuildingId): Mod | undefined {
    const e = this.entries.get(id)!, s = this.state.get(id), look = this.looks.get(id)?.o;
    if (!s && !e.voids?.length && !e.adj && !look) return undefined;
    return { hide: s?.hideVisual, hideGround: s?.hideGroundFloor, cuts: e.voids, adj: e.adj, ...(look ? { look } : {}) };
  }
  /** Restyle a building's mesh only. Its colliders and frontages stay as they were. */
  setLook(id: BuildingId, o: Override | null) {
    const e = this.entries.get(id); if (!e) return;
    this.keepLook(id, o ?? undefined); this.dirty([e]);
  }
  private keepLook(id: BuildingId, o?: Override) {
    const key = o ? JSON.stringify(o) : '';
    if ((this.looks.get(id)?.key ?? '') === key) return;
    if (o) this.looks.set(id, { o, key }); else this.looks.delete(id);
  }
  /** What the mesh of a building is built from. */
  visual(id: BuildingId, look?: Override): { b: Building; layout: Layout } {
    const e = this.entries.get(id)!;
    this.keepLook(id, look);
    const l = this.looks.get(id);
    if (!l) return { b: this.res(e), layout: this.lay(e) };
    const base = this.overrides.get(id);
    l.b ??= resolveBuilding(e.src, this.reg.kits, { ...base, ...l.o, x: { ...base?.x, ...l.o.x } }, e.adj);
    return { b: l.b, layout: (l.layout ??= makeLayout(l.b, this.reg)) };
  }

  private info(e: Entry): BuildingInfo {
    const b = this.res(e), s = e.src;
    return {
      id: s.id, name: s.name ?? null, names: s.names ?? {}, kit: b.p.kit, style: b.p.style, tile: s.tile, fitted: b.fitted,
      footprint: s.poly, holes: s.holes, centroid: s.c, groundY: b.groundY, height: b.h, topY: b.groundY + b.h,
      levels: b.p.floors, floorHeight: b.p.floor, groundFloorHeight: this.lay(e).plans[b.main]?.height ?? b.p.gf,
      use: s.use ?? null, address: s.addr ?? (s.street ? `${s.num ?? ''} ${s.street}`.trim() : null), district: s.district,
      parts: b.parts.map((p) => ({ id: p.id, footprint: p.poly, holes: p.holes, minY: p.y0, maxY: p.y1 })), excluded: !this.live(e),
    };
  }

  // ---- queries ----
  getBuilding(id: BuildingId) { const e = this.entries.get(id); return e && this.info(e); }
  allIds() { return [...this.entries.keys()]; }
  buildingsInTile(tile: string) { return (this.tiles.get(tile) ?? []).filter((e) => this.live(e)).map((e) => this.info(e)); }
  buildingsNear(x: number, z: number, r: number) {
    return this.near(x, z, r).filter((e) => this.live(e) && (pointInPoly(x, z, e.src.poly) || distToRing(x, z, e.src.poly) <= r)).map((e) => this.info(e));
  }
  buildingAt(x: number, z: number, y?: number) {
    for (const e of this.near(x, z, 0)) if (this.live(e) && this.res(e).parts.some((p) => pointInPoly(x, z, p.poly, p.holes) && (y === undefined || (y >= p.y0 && y <= p.y1)))) return this.info(e);
    return undefined;
  }
  frontages(id: BuildingId): Frontage[] { const e = this.entries.get(id); return this.live(e) ? this.lay(e).frontages : []; }
  getFrontage(id: FrontageId) { const i = id.lastIndexOf('#'); return i < 0 ? undefined : this.frontages(id.slice(0, i))[Number(id.slice(i + 1))]; }
  frontagesNear(x: number, z: number, r: number, f: { kinds?: FrontageKind[]; mainStreet?: boolean; openable?: boolean } = {}) {
    const out: Frontage[] = [];
    for (const e of this.near(x, z, r)) if (this.live(e)) for (const q of this.lay(e).frontages) {
      if (Math.hypot(q.center[0] - x, q.center[2] - z) > r) continue;
      if ((f.kinds && !f.kinds.includes(q.kind)) || (f.mainStreet !== undefined && q.mainStreet !== f.mainStreet) || (f.openable !== undefined && q.openable !== f.openable)) continue;
      out.push(q);
    }
    return out.sort((a, b) => Math.hypot(a.center[0] - x, a.center[2] - z) - Math.hypot(b.center[0] - x, b.center[2] - z));
  }
  nearestFrontage(x: number, z: number, buildingId?: BuildingId) {
    const l = buildingId ? this.frontages(buildingId) : this.frontagesNear(x, z, 40);
    let best: Frontage | undefined, bd = Infinity;
    for (const f of l) { const d = Math.hypot(f.center[0] - x, f.center[2] - z); if (d < bd) { bd = d; best = f; } }
    return best;
  }
  doors(id: BuildingId): Door[] { return this.frontages(id).flatMap((f) => f.doors); }
  anchors(id: BuildingId): Anchor[] {
    const e = this.entries.get(id); if (!this.live(e)) return [];
    const b = this.res(e), L = this.lay(e), out: Anchor[] = [];
    const tall = b.parts.reduce((a, c) => (c.y1 > a.y1 ? c : a));
    out.push({ id: `${id}/roof`, buildingId: id, kind: 'roof', position: [tall.obb.c[0], tall.y1, tall.obb.c[1]], heading: headingOf(tall.obb.u[0], tall.obb.u[1]), radius: tall.obb.hv });
    const door = L.frontages.find((f) => f.kind === 'lobby') ?? L.frontages.find((f) => b.parts[f.part].edges[f.edge].front);
    if (door) out.push({ id: `${id}/entrance`, buildingId: id, kind: 'entrance', position: door.doors[0].position, heading: door.heading });
    for (const p of b.parts) { const pl = L.plans[p.index]; if (pl?.walkable) out.push({ id: `${id}/void${p.index}`, buildingId: id, kind: 'void-deck', position: [p.obb.c[0], b.groundY, p.obb.c[1]], heading: headingOf(p.obb.u[0], p.obb.u[1]), radius: p.obb.hv }); }
    for (const f of L.frontages) if (f.recess >= 1.5) out.push({ id: `${f.id}/arcade`, buildingId: id, kind: 'arcade', position: [f.center[0] - f.normal[0] * f.recess / 2, b.groundY, f.center[2] - f.normal[1] * f.recess / 2], heading: headingOf(f.t[0], f.t[1]), radius: f.recess / 2 });
    return out;
  }
  /** Walkable covered strips (five-foot ways, colonnades) and void decks. */
  arcadesInTile(tile: string): Arcade[] {
    const out: Arcade[] = [];
    for (const e of this.tiles.get(tile) ?? []) {
      if (!this.live(e)) continue;
      const b = this.res(e), L = this.lay(e);
      for (const p of b.parts) {
        const pl = L.plans[p.index]; if (!pl) continue;
        const topY = b.groundY + pl.height;
        if (pl.walkable) { const h = p.obb.hu * 0.8, c = p.obb.c, u = p.obb.u; out.push({ buildingId: b.id, kind: 'void-deck', footprint: p.poly, path: [[c[0] - u[0] * h, c[1] - u[1] * h], [c[0] + u[0] * h, c[1] + u[1] * h]], width: p.obb.hv * 1.6, y: b.groundY, topY }); continue; }
        if (pl.recess < 1.2) continue;
        for (const ed of p.edges) {
          if (!edgeActive(pl, ed)) continue;
          const P = (q: Vec2, k: number): Vec2 => [q[0] - ed.n[0] * k, q[1] - ed.n[1] * k], m = pl.recess / 2 + 0.2;
          out.push({ buildingId: b.id, kind: 'arcade', footprint: orient([ed.a, ed.b, P(ed.b, pl.recess), P(ed.a, pl.recess)]), path: [P(ed.a, m), P(ed.b, m)], width: pl.recess - 0.4, y: b.groundY, topY });
        }
      }
    }
    return out;
  }
  lightEmitters(tile: string): LightEmitter[] {
    const out: LightEmitter[] = [];
    for (const e of this.tiles.get(tile) ?? []) {
      if (!this.live(e)) continue;
      const b = this.res(e), L = this.lay(e);
      for (const f of L.frontages) {
        if (f.kind === 'residence' || f.kind === 'service' || (!f.name && f.index % 2)) continue;
        const d = f.recess - 0.8;
        out.push({ position: [f.center[0] - f.normal[0] * d, f.floorY + 2.6, f.center[2] - f.normal[1] * d], color: f.kind === 'lobby' ? '#ffe1b0' : '#ffd29a', intensity: f.kind === 'lobby' ? 1.2 : 0.8, radius: 9, kind: f.recess > 1 ? 'arcade' : f.kind === 'lobby' ? 'lobby' : 'shop' });
      }
      for (const p of b.parts) if (L.plans[p.index]?.walkable) out.push({ position: [p.obb.c[0], b.groundY + 3, p.obb.c[1]], color: '#e8f0ff', intensity: 1, radius: 14, kind: 'void-deck' });
    }
    return out;
  }

  // ---- opening ----
  setFrontageOpen(id: FrontageId, mode: OpenMode, opts: { hideCollider?: HideCollider } = {}): boolean {
    const f = this.getFrontage(id);
    if (!f || (!f.openable && mode !== 'closed')) return false;
    if (mode === 'closed') { if (!this.open.delete(id)) return true; } else this.open.set(id, { mode, hide: opts.hideCollider ?? 'volume' });
    this.entries.get(f.buildingId)!.cols = undefined;
    for (const cb of this.frontCbs) cb(id, mode);
    return true;
  }
  setFrontagesOpen(list: [FrontageId, OpenMode][]) { return list.map(([id, m]) => this.setFrontageOpen(id, m)); }
  getOpenMode(id: FrontageId): OpenMode { return this.open.get(id)?.mode ?? 'closed'; }
  openFrontages() { return [...this.open.keys()]; }
  clearOpenFrontages() { for (const id of [...this.open.keys()]) this.setFrontageOpen(id, 'closed'); }
  onFrontageChange(cb: (id: FrontageId, m: OpenMode) => void) { this.frontCbs.add(cb); return () => { this.frontCbs.delete(cb); }; }
  /** Fired when visuals of tiles must be rebuilt. */
  onDirty(cb: (tiles: Set<string>) => void) { this.dirtyCbs.add(cb); return () => { this.dirtyCbs.delete(cb); }; }
  private dirty(es: Iterable<Entry>) { const s = new Set<string>(); for (const e of es) s.add(e.src.tile); if (s.size) for (const cb of this.dirtyCbs) cb(s); }

  setBuildingOverride(id: BuildingId, s: BuildingOverrideState | null) {
    const e = this.entries.get(id); if (!e) return;
    const prev = this.state.get(id);
    if (s) this.state.set(id, s); else this.state.delete(id);
    e.cols = undefined;
    if (!!prev?.hideVisual !== !!s?.hideVisual) this.refresh();
    if (!!prev?.hideVisual !== !!s?.hideVisual || !!prev?.hideGroundFloor !== !!s?.hideGroundFloor) this.dirty([e]);
  }
  setExclusions(source: string, list: ExclusionSpec[]) { if (list.length) this.excl.set(source, list); else this.excl.delete(source); this.refresh(); }
  addClearance(c: Clearance) { this.clear.set(c.id, c); this.refresh(); }
  setClearances(prefix: string, list: Clearance[]) { for (const k of [...this.clear.keys()]) if (k.startsWith(prefix)) this.clear.delete(k); for (const c of list) this.clear.set(prefix + c.id, c); this.refresh(); }
  removeClearance(id: string) { if (this.clear.delete(id)) this.refresh(); }

  private refresh() {
    const adj = new Map<Entry, Adjust>(), ex = new Set<Entry>(), voids = new Map<Entry, NonNullable<Entry['voids']>>();
    const cover = (ring: Vec2[], fn: (e: Entry) => void) => {
      const bb = bbox(ring), c = new Set<Entry>();
      this.cells(bb[0], bb[1], bb[2], bb[3], (k) => { for (const e of this.grid.get(k) ?? []) c.add(e); });
      for (const e of c) if (e.bb[0] <= bb[2] && e.bb[2] >= bb[0] && e.bb[1] <= bb[3] && e.bb[3] >= bb[1]) fn(e);
    };
    const covered = (e: Entry, ring: Vec2[]) => pointInPoly(e.src.c[0], e.src.c[1], ring) || e.src.poly.filter((q) => pointInPoly(q[0], q[1], ring)).length > e.src.poly.length / 2;
    for (const list of this.excl.values()) for (const s of list) {
      for (const id of s.replaces ?? []) { const e = this.entries.get(id); if (e) ex.add(e); }
      for (const r of s.polygons ?? []) if (r.length > 2) cover(r, (e) => { if (covered(e, r)) ex.add(e); });
    }
    for (const c of this.clear.values()) {
      const ring = c.polygon ?? (c.path && c.path.length > 1 ? corridorRing(c.path, c.halfWidth ?? 6) : null);
      if (!ring || ring.length < 3) continue;
      cover(ring, (e) => {
        if (c.mode === 'arcade') { if (touches(e.src.poly, ring)) adj.set(e, { arcade: c.width ?? 5, step: 0 }); return; }
        if (c.mode === 'hide') { if (covered(e, ring) || (c.path && touches(e.src.poly, ring))) ex.add(e); return; }
        if (touches(e.src.poly, ring)) { const v = { ring, minY: c.minY ?? -100, maxY: c.maxY ?? e.src.ground + 8 }; const l = voids.get(e); if (l) l.push(v); else voids.set(e, [v]); }
      });
    }
    // tell surviving neighbours which of their party walls are now exposed
    const gone = new Set<Entry>(ex);
    for (const [id, s] of this.state) if (s.hideVisual) gone.add(this.entries.get(id)!);
    for (const g of gone) {
      const rings = g.src.parts.length > 1 ? g.src.parts.map((p) => p.poly) : [g.src.poly], bb = g.bb, c = new Set<Entry>();
      this.cells(bb[0] - 2, bb[1] - 2, bb[2] + 2, bb[3] + 2, (k) => { for (const e of this.grid.get(k) ?? []) c.add(e); });
      for (const e of c) {
        if (gone.has(e) || e.bb[0] > bb[2] + 2 || e.bb[2] < bb[0] - 2 || e.bb[1] > bb[3] + 2 || e.bb[3] < bb[1] - 2) continue;
        if (!e.src.parts.some((p) => p.edges.some((q) => q.abut >= 2))) continue;
        const a = adj.get(e) ?? {}; adj.set(e, { ...a, gone: [...(a.gone ?? []), ...rings] });
      }
    }
    const changed: Entry[] = [];
    for (const e of this.entries.values()) {
      const nx = ex.has(e), nv = voids.get(e), na = adj.get(e);
      if ((na || e.adj) && JSON.stringify(na) !== JSON.stringify(e.adj)) { e.adj = na; e.b = e.layout = e.cols = undefined; e.excluded = nx; e.voids = nv; changed.push(e); continue; }
      if (nx !== e.excluded || (nv || e.voids) && JSON.stringify(nv) !== JSON.stringify(e.voids)) { e.excluded = nx; e.voids = nv; e.cols = undefined; changed.push(e); }
    }
    this.dirty(changed);
  }

  // ---- collision ----
  /** Add to or replace a building's colliders. Exclusions, cuts and `collision: 'none'` still apply. */
  setCustomCollision(id: BuildingId, c: CustomCollision | null) {
    const e = this.entries.get(id); if (!e || (!c && !e.custom)) return;
    e.custom = c ?? undefined; e.cols = undefined;
    if (c?.solids.length) {
      const bb = bbox([[e.bb[0], e.bb[1]], [e.bb[2], e.bb[3]], ...c.solids.flatMap((q) => q.ring)]);
      e.bb = bb; this.cells(bb[0], bb[1], bb[2], bb[3], (k) => { const l = this.grid.get(k); if (!l) this.grid.set(k, [e]); else if (!l.includes(e)) l.push(e); });
    }
  }
  private cols(e: Entry): CBox[] {
    if (e.cols) return e.cols;
    const out: CBox[] = (e.cols = []);
    const st = this.state.get(e.src.id);
    if (!this.live(e) || st?.collision === 'none') return out;
    const b = this.res(e), L = this.lay(e);
    const add = (footprint: Vec2[], holes: Vec2[][], minY: number, maxY: number, kind: Collider['kind'] = 'solid', voids: CBox['voids'] = []) => {
      if (maxY - minY < 0.2 || footprint.length < 3) return;
      const c: CBox = { buildingId: b.id, footprint, holes, minY, maxY, kind, bb: bbox(footprint), voids };
      for (const v of e.voids ?? []) if (v.maxY > minY && v.minY < maxY && touches(footprint, v.ring)) {
        if (v.minY - minY > 1) out.push({ ...c, maxY: v.minY });
        if (maxY - v.maxY > 1) out.push({ ...c, minY: v.maxY, voids: [] });
        return;
      }
      out.push(c);
    };
    if (e.custom && st?.collision !== 'hollow') {
      for (const q of e.custom.solids) add(q.ring, [], q.minY, q.maxY, q.minY > b.groundY + 2 ? 'roof' : 'solid');
      if (e.custom.replace) return out;
    }
    for (const p of b.parts) {
      const plan = L.plans[p.index];
      if (p.p.kit === 'utility' && (p.p.style === 'canopy')) { for (const q of plan?.posts ?? []) add(q.ring, [], b.groundY - 3, b.groundY + q.top); add(p.poly, p.holes, Math.max(p.y0, p.y1 - 0.6), p.y1, 'roof'); continue; }
      if (!plan) { add(p.poly, p.holes, p.y0, p.y1); continue; }
      for (const q of plan.posts ?? []) add(q.ring, [], b.groundY - 3, b.groundY + q.top);
      let mode: string = st?.collision ?? 'default';
      const voids: CBox['voids'] = [];
      for (const f of L.frontages) {
        const o = f.part === p.index ? this.open.get(f.id) : undefined; if (!o) continue;
        if (o.hide === 'building') { mode = 'hollow'; continue; }
        const d = f.doors[0], full = o.hide === 'volume' || o.mode === 'full';
        const s0 = full ? (o.hide === 'volume' ? 0.1 : f.opening.from) : d.along - d.width / 2, s1 = full ? (o.hide === 'volume' ? f.width - 0.1 : f.opening.to) : d.along + d.width / 2;
        const P = (s: number, k: number): Vec2 => [f.a[0] + f.t[0] * s - f.normal[0] * k, f.a[2] + f.t[1] * s - f.normal[1] * k];
        const d0 = f.recess - 1.5, d1 = f.recess + (o.hide === 'volume' ? f.maxDepth : 1.5);
        voids.push({ ring: [P(s0, d0), P(s1, d0), P(s1, d1), P(s0, d1)], maxY: f.volume.maxY });
      }
      const split = b.groundY + plan.height;
      const upper = p.y1 - split > 0.5;
      if (plan.solid) { add(plan.solid, [], b.groundY - 3, p.y1); continue; }
      if (plan.walkable) { if (upper) { if (!plan.posts) add(obbCorners({ ...p.obb, hu: Math.min(3, p.obb.hu * 0.4), hv: Math.min(2.5, p.obb.hv * 0.5) }), [], b.groundY - 3, split); add(p.poly, p.holes, split, p.y1); } else add(p.poly, p.holes, p.y0 - 3, p.y1); continue; }
      const ring = plan.recess >= 0.05 ? offsetEdges(p.poly, p.edges.map((q) => (edgeActive(plan, q) ? plan.recess : 0))) : p.poly;
      if (mode === 'hollow') voids.push({ ring: offsetEdges(ring, ring.map(() => 0.6)), maxY: split });
      if (upper && (ring !== p.poly || voids.length)) { add(ring, p.holes, b.groundY - 3, split, ring !== p.poly ? 'arcade' : 'solid', voids); add(p.poly, p.holes, split, p.y1); }
      else add(ring, p.holes, b.groundY - 3, p.y1, 'solid', voids);
    }
    return out;
  }
  collidersInTile(tile: string): Collider[] {
    return (this.tiles.get(tile) ?? []).flatMap((e) => this.cols(e)).map(({ buildingId, footprint, holes, minY, maxY, kind }) => ({ buildingId, footprint, holes, minY, maxY, kind }));
  }
  /** Push a vertical cylinder out of building colliders. */
  resolveCircle(x: number, y: number, z: number, r: number, h = 1.5) {
    let hit = false, nx = 0, nz = 0, depth = 0, buildingId: BuildingId | undefined;
    for (const e of this.near(x, z, r)) {
      if (x < e.bb[0] - r || x > e.bb[2] + r || z < e.bb[1] - r || z > e.bb[3] + r) continue;
      for (const c of this.cols(e)) {
        if (y + h <= c.minY || y >= c.maxY - 0.3 || x < c.bb[0] - r || x > c.bb[2] + r || z < c.bb[1] - r || z > c.bb[3] + r) continue;
        if (c.voids.some((v) => y < v.maxY && pointInPoly(x, z, v.ring))) continue;
        const inside = pointInPoly(x, z, c.footprint, c.holes);
        let bd = Infinity, px = 0, pz = 0, ex = 0, ez = 0;
        for (const ring of [c.footprint, ...c.holes]) for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
          const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1), qx = a[0] + dx * t, qz = a[1] + dz * t, d = Math.hypot(x - qx, z - qz);
          if (d < bd) { bd = d; px = qx; pz = qz; const l = Math.sqrt(l2); ex = -dz / l; ez = dx / l; }
        }
        if (!inside && bd >= r) continue;
        let mx = ex, mz = ez;
        if (bd > 1e-6) { const s = inside ? -1 : 1; mx = ((x - px) / bd) * s; mz = ((z - pz) / bd) * s; }
        const push = inside ? bd + r : r - bd;
        x += mx * push; z += mz * push;
        if (push >= depth) { depth = push; nx = mx; nz = mz; buildingId = c.buildingId; }
        hit = true;
      }
    }
    return { x, z, hit, nx, nz, depth, buildingId };
  }
  raycast(o: Vec3, d: Vec3, maxDist: number) {
    const len = Math.hypot(...d) || 1, dx = d[0] / len, dy = d[1] / len, dz = d[2] / len, hl = Math.hypot(dx, dz);
    const seen = new Set<Entry>();
    for (let s = 0; s <= maxDist + 32; s += 32) { const k = Math.min(s, maxDist); for (const e of this.near(o[0] + dx * k, o[2] + dz * k, 1)) seen.add(e); }
    let best = maxDist, res: { dist: number; point: Vec3; normal: Vec3; buildingId: BuildingId } | null = null;
    for (const e of seen) for (const c of this.cols(e)) {
      if (hl > 1e-6) {
        const t = rayRing(o[0], o[2], dx / hl, dz / hl, c.footprint, 0) / hl, y = o[1] + dy * t;
        if (t < best && y >= c.minY && y <= c.maxY) {
          const px = o[0] + dx * t, pz = o[2] + dz * t; let n: Vec3 = [-dx / hl, 0, -dz / hl];
          for (let i = 0, r = c.footprint; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (Math.abs((b[0] - a[0]) * (pz - a[1]) - (b[1] - a[1]) * (px - a[0])) / (l || 1) < 1e-3 && distToRing(px, pz, [a, b]) < 1e-3) { n = [-(b[1] - a[1]) / l, 0, (b[0] - a[0]) / l]; break; } }
          best = t; res = { dist: t, point: [px, y, pz], normal: n, buildingId: c.buildingId };
        }
      }
      if (dy < -1e-6 && o[1] > c.maxY) {
        const t = (c.maxY - o[1]) / dy, px = o[0] + dx * t, pz = o[2] + dz * t;
        if (t < best && pointInPoly(px, pz, c.footprint, c.holes)) { best = t; res = { dist: t, point: [px, c.maxY, pz], normal: [0, 1, 0], buildingId: c.buildingId }; }
      }
    }
    return res;
  }
  roofHeightAt(x: number, z: number, below = Infinity): number | null {
    let top: number | null = null;
    for (const e of this.near(x, z, 0)) for (const c of this.cols(e)) if (c.maxY <= below && (top === null || c.maxY > top) && pointInPoly(x, z, c.footprint, c.holes)) top = c.maxY;
    return top;
  }
}
