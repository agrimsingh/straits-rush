// Top-down city backdrop from the baked geo data.
import type { Rect2 } from '../../../src/core/geo';
import { sharedGeoData, type AreaShape, type GeoData, type GeoTile, type Overview, type Vec2 } from '../../../src/world/data';

export interface View { x: number; z: number; /** pixels per metre */ k: number; w: number; h: number }
export const viewRect = (v: View): Rect2 => ({ minX: v.x - v.w / 2 / v.k, maxX: v.x + v.w / 2 / v.k, minZ: v.z - v.h / 2 / v.k, maxZ: v.z + v.h / 2 / v.k });
export function worldTransform(c: CanvasRenderingContext2D, v: View, dpr: number) {
  c.setTransform(v.k * dpr, 0, 0, v.k * dpr, (v.w / 2 - v.x * v.k) * dpr, (v.h / 2 - v.z * v.k) * dpr);
}

interface Item { p: Path2D; b: Rect2 }
const CELL = 512;
const DETAIL_TILES = 80;
const C = { sea: '#16303f', land: '#262b31', green: '#263a2e', water: '#16303f', road: '#3f464f', major: '#59616b', bld: ['#363c44', '#424953', '#525a66'] };

function bounds(pts: Vec2[]): Rect2 {
  const b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (const [x, z] of pts) { if (x < b.minX) b.minX = x; if (x > b.maxX) b.maxX = x; if (z < b.minZ) b.minZ = z; if (z > b.maxZ) b.maxZ = z; }
  return b;
}
function ring(p: Path2D, pts: Vec2[], close: boolean) {
  pts.forEach(([x, z], i) => (i ? p.lineTo(x, z) : p.moveTo(x, z)));
  if (close) p.closePath();
}
function area(a: Pick<AreaShape, 'footprint' | 'holes'>, p = new Path2D()) {
  ring(p, a.footprint, true);
  for (const h of a.holes ?? []) ring(p, h, true);
  return p;
}
const item = (a: Pick<AreaShape, 'footprint' | 'holes'>): Item => ({ p: area(a), b: bounds(a.footprint) });
const hit = (a: Rect2, b: Rect2) => a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ;
const band = (h: number) => (h > 80 ? 2 : h > 25 ? 1 : 0);

/** Shapes merged per grid cell so a frame draws a few hundred paths at most. */
class Cells {
  cells = new Map<string, Item>();
  at(x: number, z: number) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), key = `${i},${j}`;
    let c = this.cells.get(key);
    if (!c) this.cells.set(key, (c = { p: new Path2D(), b: { minX: i * CELL - 400, minZ: j * CELL - 400, maxX: (i + 1) * CELL + 400, maxZ: (j + 1) * CELL + 400 } }));
    return c.p;
  }
  each(r: Rect2, f: (p: Path2D) => void) { for (const c of this.cells.values()) if (hit(c.b, r)) f(c.p); }
}

export class City {
  private land: Item[]; private green: Item[]; private water: Item[];
  private bld = [new Cells(), new Cells(), new Cells()];
  private roads = new Map<number, Cells>();
  private detail = new Map<string, Path2D[]>();
  private loading = new Set<string>();

  static async load(onChange: () => void): Promise<City | null> {
    const geo = await sharedGeoData();
    if (!geo) return null;
    await geo.loadTerrain();
    return new City(geo, await geo.loadOverview(), onChange);
  }

  constructor(readonly geo: GeoData, readonly ov: Overview, private onChange: () => void) {
    this.land = ov.land.map(item); this.green = ov.green.map(item); this.water = ov.water.map(item);
    for (const b of ov.buildings) if (b.footprint.length) area(b, this.bld[band(b.height)].at(b.footprint[0][0], b.footprint[0][1]));
    for (const r of ov.roads) {
      if (r.points.length < 2) continue;
      const w = Math.max(4, Math.round((r.width || 6) / 4) * 4);
      let cells = this.roads.get(w);
      if (!cells) this.roads.set(w, (cells = new Cells()));
      ring(cells.at(r.points[0][0], r.points[0][1]), r.points, false);
    }
  }

  private fetch(ids: string[]) {
    const want = ids.filter((i) => !this.detail.has(i) && !this.loading.has(i));
    if (!want.length) return;
    want.forEach((i) => this.loading.add(i));
    this.geo.loadTiles(want).then((tiles: GeoTile[]) => {
      for (const t of tiles) {
        const ps = [new Path2D(), new Path2D(), new Path2D()];
        for (const b of t.buildings) {
          if (b.footprint?.length) area(b, ps[band(b.height)]);
          else for (const q of b.parts ?? []) area(q, ps[band(q.height)]);
        }
        this.detail.set(t.id, ps);
      }
      this.onChange();
    }).catch(() => want.forEach((i) => this.detail.set(i, [])));
  }

  /** Draws in world space; the caller has set the transform. */
  draw(c: CanvasRenderingContext2D, v: View) {
    const r = viewRect(v);
    const fill = (l: Item[], col: string) => { c.fillStyle = col; for (const i of l) if (hit(i.b, r)) c.fill(i.p, 'evenodd'); };
    c.fillStyle = this.land.length ? C.sea : C.land;
    c.fillRect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
    fill(this.land, C.land); fill(this.green, C.green); fill(this.water, C.water);

    const ids = v.k > 0.45 ? this.geo.tilesIn(r) : [];
    const fine = ids.length > 0 && ids.length <= DETAIL_TILES;
    if (fine) this.fetch(ids);
    const ready = fine && ids.every((i) => this.detail.has(i));
    for (let b = 0; b < 3; b++) {
      c.fillStyle = C.bld[b];
      if (ready) for (const i of ids) { const p = this.detail.get(i)![b]; if (p) c.fill(p); }
      else this.bld[b].each(r, (p) => c.fill(p));
    }
    c.lineJoin = 'round'; c.lineCap = 'round';
    for (const [w, cells] of [...this.roads].sort((a, b) => a[0] - b[0])) {
      c.strokeStyle = w >= 16 ? C.major : C.road;
      c.lineWidth = Math.max(w, 0.8 / v.k);
      cells.each(r, (p) => c.stroke(p));
    }
  }

  labels(c: CanvasRenderingContext2D, v: View) {
    const r = viewRect(v), taken: number[][] = [];
    c.font = '11px system-ui, sans-serif'; c.textAlign = 'center';
    for (const l of this.ov.landmarks) {
      if (!l.name || l.x < r.minX || l.x > r.maxX || l.z < r.minZ || l.z > r.maxZ) continue;
      const x = (l.x - v.x) * v.k + v.w / 2, y = (l.z - v.z) * v.k + v.h / 2, hw = c.measureText(l.name).width / 2 + 6;
      if (taken.some(([a, b, h]) => Math.abs(a - x) < h + hw && Math.abs(b - y) < 16)) continue;
      taken.push([x, y, hw]);
      c.fillStyle = 'rgba(160,175,190,.75)'; c.fillText(l.name, x, y);
    }
  }
}
