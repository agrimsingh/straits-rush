import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { setAssetReader } from "../../core/assets-io";
import { tileBounds, type Rect2 } from "../../core/geo";
import type { TileBuilder } from "../../core/world-types";
import {
  DEFAULT_BASE_URL, GROUND_Y, fromAssetLoader, hasGeoTile, isTileSeam, loadGeoData, setSharedGeoData,
  shapeArea, sharedGeoData, surfacesToMesh, type AreaShape, type GeoData, type GeoTile, type Vec2,
} from "./index";
import { dirFetch, loadGeoDir } from "./node";

const FIX = fileURLToPath(new URL("./fixture", import.meta.url));
const DIR = join(FIX, "baked");
const src = JSON.parse(readFileSync(join(FIX, "source.json"), "utf8"));
const shown = src.buildings.items.filter((b: any) => !b.hidden).length;
const TOL = 0.005 + 1e-9;
const terrain = (x: number, z: number) => 5 + 0.01 * x + 0.02 * z + (x < 0 ? 3 * Math.sin(x / 40) : 0);

function samePath(a: Vec2[], b: Vec2[]) {
  expect(a.length).toBe(b.length);
  a.forEach((p, i) => { expect(Math.abs(p[0] - b[i][0])).toBeLessThanOrEqual(TOL); expect(Math.abs(p[1] - b[i][1])).toBeLessThanOrEqual(TOL); });
}

/** Every source field survives, coordinates within quantization error. */
function sameRecord(dec: any, s: any) {
  for (const [k, v] of Object.entries<any>(s)) {
    if (k === "footprint" || k === "points") samePath(dec[k], v);
    else if (k === "holes") { expect(dec.holes.length).toBe(v.length); v.forEach((h: Vec2[], i: number) => samePath(dec.holes[i], h)); }
    else if (k === "x" || k === "z") expect(Math.abs(dec[k] - v)).toBeLessThanOrEqual(TOL);
    else if (k === "parts") { expect(dec.parts.length).toBe(v.length); v.forEach((p: any, i: number) => sameRecord(dec.parts[i], p)); }
    else if (k === "tilt") expect(dec[k]).toBeCloseTo(v, 6);
    else expect(dec[k] ?? null, k).toEqual(v ?? null);
  }
}

function triArea(s: AreaShape) {
  const v = [s.footprint, ...s.holes].flat();
  let a = 0;
  for (let i = 0; i < s.triangles.length; i += 3) {
    const [p, q, r] = [v[s.triangles[i]], v[s.triangles[i + 1]], v[s.triangles[i + 2]]];
    // y of the cross product in (x, 0, z): positive faces up
    const up = (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]);
    expect(up).toBeGreaterThan(0);
    a += up / 2;
  }
  return a;
}

let geo: GeoData, tiles: GeoTile[];
beforeAll(async () => { geo = await loadGeoDir(DIR); tiles = await geo.loadTiles(geo.tileIds); });
const tile = (id: string) => tiles.find((t) => t.id === id)!;

describe("round trip", () => {
  it("keeps the fixture small", () => {
    const size = (d: string): number => readdirSync(d).reduce((n, f) => n + (statSync(join(d, f)).isDirectory() ? size(join(d, f)) : statSync(join(d, f)).size), 0);
    expect(size(FIX)).toBeLessThan(50_000);
  });

  it("buildings and unknown fields", async () => {
    const got = new Map(tiles.flatMap((t) => t.buildings).map((b) => [b.id, b]));
    expect(got.size).toBe(shown);
    expect(got.has("w999")).toBe(false);
    expect((await geo.loadHiddenBuildings()).map((b) => b.id)).toEqual(["w999"]);
    for (const b of src.buildings.items.filter((b: any) => !b.hidden)) {
      sameRecord(got.get(b.id), b);
      for (const p of got.get(b.id)!.parts) expect(triArea(p)).toBeCloseTo(shapeArea(p), 3);
    }
  });

  it("graphs", async () => {
    const g = await geo.loadRoads();
    expect(await geo.loadRoads()).toBe(g);
    src.roads.nodes.forEach((n: any, i: number) => sameRecord(g.nodes[i], n));
    src.roads.edges.forEach((e: any, i: number) => {
      sameRecord(g.edges[i], e);
      expect(g.nodes[g.fromIndex(i)].id).toBe(e.from);
      expect(g.nodes[g.toIndex(i)].id).toBe(e.to);
    });
    sameRecord(g.signals[0], src.roads.signals[0]);
    expect(g.restrictions[0]).toMatchObject(src.roads.restrictions[0]);
    expect(g.edge("w100:1")!.elevation).toMatchObject({ y: [5, 9, 6], kind: "bridge", maxGrade: 0.03, offset: 4 });
    expect(g.nearestEdge(1e5, 0, Infinity)!.edge.id).toBe("w100:1");
    const n2 = g.nodeIndex("n2");
    expect([...g.edgesAt(n2)].sort()).toEqual([0, 1, 2]);
    expect(g.canLeave(1, n2)).toBe(true);
    expect(g.canLeave(1, g.nodeIndex("n3"))).toBe(false);
    expect(g.nearestEdge(-100, -15)!.edge.id).toBe("w100:0");
    expect([...tile("0_-1").roadEdges].map((i) => g.edges[i].id)).toEqual(["w100:1"]);
    const w = (await geo.loadWalks())!;
    sameRecord(w.edges[0], src.walks.edges[0]);
  });

  it("trees as columns", () => {
    const got = new Map(tiles.flatMap((t) => t.trees.toArray<{ id: string }>()).map((t) => [t.id, t]));
    expect(got.size).toBe(30);
    for (const t of src.trees.items) sameRecord(got.get(t.id), t);
    const t = tiles[0].trees;
    expect(t.x).toBeInstanceOf(Float64Array);
    expect(t.numbers("height")[0]).toBeCloseTo(t.value("height", 0) as number, 4);
    expect(t.numbers("absent", 7)[0]).toBe(7);
  });

  it("clipped surfaces keep area and share seam edges", () => {
    for (const name of ["land", "water", "green"]) {
      const want = shapeArea(src[name].items[0]);
      const pieces = tiles.flatMap((t) => t.features<AreaShape>(name));
      expect(pieces.reduce((a, p) => a + shapeArea(p), 0) / want).toBeCloseTo(1, 3);
      const seams = new Map<string, number>();
      for (const t of tiles) for (const p of t.features<AreaShape>(name)) {
        expect(triArea(p)).toBeCloseTo(shapeArea(p), 2);
        p.footprint.forEach((a, i) => {
          expect(a[0] >= t.bounds.minX && a[0] <= t.bounds.maxX && a[1] >= t.bounds.minZ && a[1] <= t.bounds.maxZ).toBe(true);
          const b = p.footprint[(i + 1) % p.footprint.length];
          const axis = a[0] === b[0] ? 0 : 1;
          if (isTileSeam(a, b, t.bounds) && a[axis] === 0) {
            const k = `${axis}:${Math.min(a[1 - axis], b[1 - axis])}:${Math.max(a[1 - axis], b[1 - axis])}`;
            seams.set(k, (seams.get(k) ?? 0) + 1);
          }
        });
      }
      expect(seams.size).toBeGreaterThan(0);
      for (const n of seams.values()) expect(n).toBe(2);
    }
  });

  it("clipped lines keep direction", () => {
    const c = tiles.flatMap((t) => t.coast);
    expect(c.length).toBe(2);
    for (const l of c) expect(l.points[0][1]).toBeLessThan(l.points[l.points.length - 1][1]);
  });

  it("generic and global layers", async () => {
    const m = tiles.flatMap((t) => t.features("mystery"));
    sameRecord(m.find((f) => f.id === "m1"), src.mystery.items[0]);
    sameRecord(m.find((f) => f.id === "m2"), src.mystery.items[1]);
    expect((await geo.loadGlobal("mystery.unplaced"))!.items![0]).toMatchObject(src.mystery.items[2]);
    sameRecord((await geo.loadLandmarks())[0], src.landmarks.items[0]);
    const mrt = (await geo.loadGlobal("mrt"))!;
    sameRecord((mrt.stations as any[])[0], src.mrt.stations[0]);
    expect((mrt.lines as any[])[0]).toMatchObject(src.mrt.lines[0]);
    expect(mrt.version).toBe(3);
    expect(await geo.loadGlobal("schedules")).toEqual({ byLine: { XX: [300, 420] } });
    expect(await geo.loadGlobal("nope")).toBeNull();
    const ov = await geo.loadOverview();
    expect(ov.roads.length).toBe(2);
    expect(ov.landmarks[0].id).toBe("lm1");
  });
});

describe("v1 layers", () => {
  it("splits places and seats them at their frontage", async () => {
    const t = tile("0_0");
    expect(t.places.length).toBe(18);
    const all = [...t.places, ...(await geo.loadPlacesDirectory())];
    expect(all.length).toBe(20);
    for (const p of all) sameRecord(p, { ...src.places.items.find((q: any) => q.id === p.id), tile: p.tile });
    expect((await geo.loadHotspots())[0].radius).toBe(50);
    expect(await geo.loadMeta("places")).toEqual({ categories: ["cafe"] });
    expect(await geo.loadBuses()).toBeNull();
    expect(geo.globalNames).toContain("mrt");
  });

  it("keeps canopy cells exact", async () => {
    const r = tile("-1_-1").raster("canopy.cover")!;
    expect([r.x0, r.cols, r.step]).toEqual([-248, 16, 16]);
    expect(r.nearest(-240, -250)).toBeCloseTo(0);
    expect(geo.sampleRaster("canopy.height", -256 + 16 * 3 + 1, -250)).toBeCloseTo(1.5);
    const ref = (await geo.loadCanopyReference())!;
    expect(ref.ndvi!.at(0, 0)).toBeCloseTo((Math.floor(2048 / 3) % 8) / 127 - 1, 5);
    expect(ref.ndvi!.at(16, 0)).toBeNaN;
  });
});

describe("terrain", () => {
  it("is loaded up front and independent of resident tiles", async () => {
    const cold = await loadGeoDir(DIR), warm = await loadGeoDir(DIR);
    await warm.loadAllTiles();
    expect(cold.hasTerrain).toBe(true);
    const g = cold.terrainGrid!;
    expect([g.cols, g.rows, g.step, cold.manifest.groundY]).toEqual([33, 33, 16, GROUND_Y]);
    for (let j = 0; j < g.rows; j++) for (let i = 0; i < g.cols; i++) {
      const x = g.x0 + i * 16, z = g.z0 + j * 16;
      expect(Math.abs(cold.heightAt(x, z) - terrain(x, z))).toBeLessThan(0.006);
      expect(warm.heightAt(x + 3.3, z - 7.1)).toBe(cold.heightAt(x + 3.3, z - 7.1));
    }
    expect(cold.heightAt(1e4, -1e4)).toBe(cold.heightAt(256, -256));
    const t = warm.peekTile("0_-1")!;
    expect(t.terrain!.sample(100, -100)).toBeCloseTo(cold.heightAt(100, -100), 5);
    expect(cold.normalAt(100, 10).x).toBeCloseTo(-0.01, 2);
  });

  it("exposes water levels, quay height and the bed", async () => {
    expect(geo.quayY).toBe(3.5);
    expect(geo.waterY).toBe(1);
    expect((await geo.loadWaterLevels())[0]).toMatchObject({ water: "sea", surfaceY: 1.25 });
    expect(geo.waterAt(220, 0)?.surfaceY).toBe(1.25);
    expect((await geo.loadTerrainBed())!.sample(64, 64)).toBeCloseTo(terrain(64, 64) - 3, 1);
  });

  it("falls back to flat ground without terrain", async () => {
    const f = dirFetch(DIR);
    const g = await loadGeoData({ fetch: async (u) => u.endsWith("manifest.json") ? Response.json({ ...geo.manifest, hasTerrain: false, groundY: 4 }) : f(u) });
    await g.loadTile("0_0");
    expect(g.hasTerrain).toBe(false);
    expect(g.heightAt(5, 5)).toBe(4);
  });
});

describe("queries and caching", () => {
  it("resolves cross-tile references once", async () => {
    const owner = tiles.find((t) => t.feature("buildings", "w2"))!;
    const other = tiles.find((t) => t.refs.some((r) => r.id === "w2"))!;
    expect(other.refs[0].tile).toBe(owner.id);
    expect((await geo.featuresInTile(other, "buildings")).map((f) => f.id)).toContain("w2");
    expect((await geo.buildingsNear(0, 60, 30)).map((b) => b.id)).toEqual(["w2"]);
    expect((await geo.allBuildings()).length).toBe(shown);
    expect((await geo.findFeature("buildings", "w2"))!.id).toBe("w2");
    expect(tiles[0].features("trees")[0].form).toBe("point");
    expect(tile("0_-1").points("rail").count).toBe(1);
    expect((await geo.queryRect("w", tileBounds(0, 0)))).toEqual([]);
    expect(geo.waterAt(220, 0)?.id).toBe("sea");
    expect(geo.waterAt(-220, 0)).toBeUndefined();
  });

  it("selects tiles", () => {
    expect(geo.tilesIn(tileBounds(0, 0))).toEqual(["0_0"]);
    expect(geo.tilesIn({ minX: 10, minZ: 10, maxX: 10, maxZ: 10 })).toEqual(["0_0"]);
    expect(geo.tilesNear(10, 10, 5)).toEqual(["0_0"]);
    expect(geo.tilesNear(10, 10, 100)[0]).toBe("0_0");
    expect(geo.hasTile({ tx: 0, tz: 0 })).toBe(true);
    expect(geo.hasTile("9_9")).toBe(false);
    expect(geo.hasTile({ id: "-1_-1", tx: -1, tz: -1, size: 1024, bounds: tileBounds(-1, -1, 1024) })).toBe(true);
  });

  it("dedupes fetches, evicts and pins", async () => {
    const calls: string[] = [], f = dirFetch(DIR);
    const g = await loadGeoData({ maxCachedTiles: 1, fetch: (u) => { calls.push(u); return f(u); } });
    expect(calls).toEqual([DEFAULT_BASE_URL + "manifest.json", DEFAULT_BASE_URL + g.manifest.terrain!.file]);
    const [a, b] = await Promise.all([g.loadTile("0_0"), g.loadTile({ tx: 0, tz: 0 })]);
    expect(a).toBe(b);
    expect(await g.loadTile("0_0")).toBe(a);
    expect(calls.length).toBe(3); // manifest, terrain, one pack
    await g.loadTile("-1_-1");
    expect(g.peekTile("0_0")).toBeUndefined();
    const unpin = await g.pin(["0_0"]);
    await g.loadTile("0_-1");
    expect(g.peekTile("0_0")).toBeDefined();
    unpin();
    expect(g.peekTile("0_0")).toBeUndefined();
    expect(await g.loadTile("5_5")).toBeNull();
    expect((await g.queryRect("buildings", g.coverage)).length).toBe(shown);
  });

  it("warns on coarse tiles where one tile is expected", async () => {
    const big = { id: "0_0", tx: 0, tz: 0, size: 1024, bounds: tileBounds(0, 0, 1024) };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await geo.loadTile(big);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/loadTileInfo/));
    warn.mockRestore();
    expect((await geo.loadTileInfo(big)).length).toBe(1);
  });

  it("retries transient failures of the shared client", async () => {
    const f = dirFetch(DIR);
    let n = 0;
    setSharedGeoData(undefined);
    const g = await sharedGeoData({ fetch: (u) => (n++ ? f(u) : Promise.resolve(new Response(null, { status: 503 }))) });
    expect(g?.manifest.packs[0].file).toContain(g!.manifest.packs[0].hash);
    setSharedGeoData(undefined);
  });

  it("retries server errors from core asset IO", async () => {
    const f = dirFetch(DIR, "geo/");
    let n = 0;
    setAssetReader(async (u) => {
      if (!n++) throw Object.assign(new Error("asset not found: x"), { status: 502 });
      return (await f(u.replace("/__cursor/assets/", ""))).arrayBuffer();
    });
    setSharedGeoData(undefined);
    expect(await sharedGeoData()).not.toBeNull();
    setSharedGeoData(undefined);
  });

  it("reads through core asset IO and the asset loader", async () => {
    const bytes = async (p: string) => (await dirFetch(DIR, "geo/")(p)).arrayBuffer();
    setAssetReader((p) => bytes(p.replace("/__cursor/assets/", "")));
    expect((await loadGeoData()).tileIds.length).toBe(4);
    const g = await loadGeoData(fromAssetLoader({ binary: bytes }));
    setSharedGeoData(g);
    expect(await sharedGeoData()).toBe(g);
    expect(hasGeoTile({ id: "7_7", tx: 7, tz: 7, size: 256, bounds: tileBounds(7, 7) })).toBe(false);
    setSharedGeoData(undefined);
    await expect(loadGeoData({ baseUrl: "http://x/none", fetch: dirFetch(DIR) })).rejects.toThrow(/404/);
  });

  it("feeds a tile builder", async () => {
    const base = "http://host/__cursor/assets/";
    let g!: GeoData;
    const builder: TileBuilder = {
      async init(b) { g = await loadGeoData({ assetBase: b, fetch: dirFetch(DIR, base + "geo/") }); },
      async build({ tile }) {
        const t = (await g.loadTile(tile))!;
        return { meshes: [{ material: "grass", ...surfacesToMesh(t.land, tile.bounds, (x, z) => g.heightAt(x, z)) }] };
      },
    };
    await builder.init!(base);
    const bounds: Rect2 = tileBounds(-1, -1);
    const out = (await builder.build!({ tile: { id: "-1_-1", tx: -1, tz: -1, size: 256, bounds }, lod: 0, level: 1, exclusions: [], params: {}, assetBase: base }))!;
    const m = out.meshes[0];
    expect(m.indices!.length).toBe(6);
    expect(m.indices!.buffer).not.toBe(g.peekTile("-1_-1")!.land[0].triangles.buffer);
    for (let i = 0; i < m.positions.length; i += 3) expect(m.positions[i]).toBeGreaterThanOrEqual(0);
  });
});
