import { parseTileId, TILE_SIZE, tileBounds, type Rect2, type TileId } from "../../core/geo";
import { unreachable } from "./assert";
import type { Body, Chunk } from "./decode";
import type { Place, Planting } from "./layers";
import { EMPTY_POINTS, PointColumns } from "./points";
import type { Raster } from "./raster";
import type { Building, CoastLine, Feature, FeatureRef, GreenSurface, Structure, Surface, WaterSurface } from "./types";

const NONE: readonly never[] = Object.freeze([]);

/** Decoded contents of one 256 m tile. Layers decode on first access. Treat contents as read-only. */
export class GeoTile {
  readonly id: TileId;
  readonly tx: number;
  readonly tz: number;
  readonly size = TILE_SIZE;
  readonly bounds: Rect2;
  /** Features owned by neighbouring tiles that reach into this one; see `GeoData.resolveRefs`. */
  readonly refs: readonly FeatureRef[];
  /** Graph name -> indices of edges crossing this tile. */
  readonly graphEdges: Readonly<Record<string, Uint32Array>>;
  private readonly chunk: Chunk;
  private readonly cache = new Map<string, Body>();
  private readonly converted = new Map<string, Feature[] | PointColumns>();

  private readonly grid: Raster | null;

  constructor(chunk: Chunk, grid: Raster | null = null) {
    this.chunk = chunk; this.grid = grid;
    this.id = chunk.header.id!;
    [this.tx, this.tz] = parseTileId(this.id);
    this.bounds = tileBounds(this.tx, this.tz);
    this.refs = chunk.refs();
    this.graphEdges = chunk.edgeIndex();
  }

  get layerNames(): string[] {
    const n = Object.keys(this.chunk.header.layers ?? {});
    if (this.grid) n.push("terrain");
    return n;
  }

  private body(name: string): Body | undefined {
    let b = this.cache.get(name);
    if (!b) {
      if (name === "terrain" && this.grid) {
        this.cache.set(name, (b = { kind: "raster", raster: this.grid.crop(this.bounds.minX, this.bounds.minZ, this.size) }));
        return b;
      }
      const enc = this.chunk.header.layers?.[name];
      if (!enc) return undefined;
      this.cache.set(name, (b = this.chunk.body(enc)));
    }
    return b;
  }

  has(name: string): boolean { return (name === "terrain" && !!this.grid) || !!this.chunk.header.layers?.[name]; }

  /** Records of a layer; empty when absent. Columnar points are expanded into records. */
  features<T = Feature>(name: string): readonly T[] {
    const b = this.body(name);
    if (!b) return NONE;
    switch (b.kind) {
      case "features": return b.features as unknown as T[];
      case "points": {
        let f = this.converted.get(name) as Feature[] | undefined;
        if (!f) this.converted.set(name, (f = b.points.toArray().map((r) => ({ ...r, form: "point" }) as unknown as Feature)));
        return f as unknown as T[];
      }
      case "raster": case "group": case "graph": return NONE;
      default: return unreachable(b);
    }
  }

  feature<T = Feature>(name: string, id: string): T | undefined {
    return this.features<Feature>(name).find((f) => f.id === id) as T | undefined;
  }

  /** Columnar points of a bulk layer; empty when absent. */
  points(name: string): PointColumns {
    const b = this.body(name);
    if (b?.kind === "points") return b.points;
    if (b?.kind !== "features") return EMPTY_POINTS;
    let p = this.converted.get(name) as PointColumns | undefined;
    if (!p) this.converted.set(name, (p = PointColumns.fromRecords(b.features.filter((f) => f.form === "point") as unknown as ({ x: number; z: number } & Record<string, unknown>)[])));
    return p;
  }

  raster(name: string): Raster | undefined {
    const b = this.body(name) ?? (name === "canopy" ? this.body("canopy.cover") : undefined);
    return b?.kind === "raster" ? b.raster : undefined;
  }

  get buildings() { return this.features<Building>("buildings"); }
  get land() { return this.features<Surface>("land"); }
  get water() { return this.features<WaterSurface>("water"); }
  get green() { return this.features<GreenSurface>("green"); }
  get ground() { return this.features<Surface>("ground"); }
  get coast() { return this.features<CoastLine>("coast"); }
  get bridges() { return this.features<Structure>("bridges"); }
  get piers() { return this.features<Structure>("piers"); }
  get rail() { return this.features<Structure>("rail"); }
  /** Columns: id, height, crown, species, commonName, ... */
  get trees() { return this.points("trees"); }
  /** Places drawn on facades, including every storefront. Positioned in the tile holding `frontage`. */
  get places() { return this.features<Place>("places"); }
  get planting() { return this.features<Planting>("planting"); }
  /** 4 m canopy cells: `height` in metres, `cover` and `groundVeg` as 0..1. Undefined without canopy data. */
  get canopy(): { height: Raster; cover: Raster; groundVeg: Raster } | undefined {
    const height = this.raster("canopy.height"), cover = this.raster("canopy.cover"), groundVeg = this.raster("canopy.groundVeg");
    return height && cover && groundVeg ? { height, cover, groundVeg } : undefined;
  }
  get terrain() { return this.raster("terrain"); }
  get roadEdges(): Uint32Array { return this.graphEdges.roads ?? new Uint32Array(0); }
  get walkEdges(): Uint32Array { return this.graphEdges.walks ?? new Uint32Array(0); }
}
