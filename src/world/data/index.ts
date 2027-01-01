/**
 * Baked city data for src/sim, workers and the browser. No three.js or DOM dependency.
 *
 *   const geo = await sharedGeoData();          // also world.services.get('geo') after loadWorld()
 *   const tile = await geo.loadTile(tileInfo);  // tile.buildings, tile.water, tile.trees ...
 *   const y = geo.heightAt(x, z);
 */
export * from "./types";
export * from "./layers";
export { loadGeoData, GeoData, DEFAULT_BASE_URL, GROUND_Y, type GeoLoadOptions, type FetchLike, type TileKey } from "./loader";
export { sharedGeoData, currentGeoData, setSharedGeoData, hasGeoTile, fromAssetLoader, workerGeoData } from "./shared";
export { GeoTile } from "./tile";
export { Graph, type EdgeHit } from "./graph";
export { PointColumns, type Column } from "./points";
export { Raster } from "./raster";
export { tileIdAt, ringArea, shapeArea, inShape, surfacesToMesh, isTileSeam, nearestOnLine, featureBounds, featureDistance, distanceToBounds } from "./geometry";
