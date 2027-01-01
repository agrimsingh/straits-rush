import type { AssetLoader, TileInfo } from "../../core/world-types";
import { isMissingData, loadGeoData, type GeoData, type GeoLoadOptions } from "./loader";

let shared: Promise<GeoData | null> | null = null;
let current: GeoData | null = null;

/** Options for reading through the engine's AssetLoader (`ctx.assets`). */
export function fromAssetLoader(assets: Pick<AssetLoader, "binary">): GeoLoadOptions {
  return { read: (f) => assets.binary(`geo/${f}`) };
}

/** The shared instance for a tile worker; pass the `assetBase` from `TileBuilder.init`. */
export const workerGeoData = (assetBase: string): Promise<GeoData | null> => sharedGeoData({ assetBase });

interface Hook { ready(g: GeoData): void; failed(err: unknown): void }
let hook: Hook | null = null;

/** @internal Lets geo.world.ts adopt a client that only loads after startup. */
export function onSharedGeoData(h: Hook) { hook = h; }

/**
 * One GeoData per JS realm (page, worker or Node process). Resolves null when no geo assets are published
 * or loading failed. Only the first call's options apply.
 */
export function sharedGeoData(opts?: GeoLoadOptions): Promise<GeoData | null> {
  if (shared) return shared;
  const p: Promise<GeoData | null> = loadWithRetry(opts).then((g) => {
    if (g) { current = g; hook?.ready(g); }
    return g;
  }, (err) => {
    console.info(`[geo] no city data: ${err?.message ?? err}`);
    return null;
  });
  return (shared = p);
}

async function loadWithRetry(opts?: GeoLoadOptions): Promise<GeoData | null> {
  try { return await loadGeoData(opts); } catch (e) { if (isMissingData(e)) throw e; }
  await new Promise((r) => setTimeout(r, 300));
  try { return await loadGeoData(opts); } catch (err: any) {
    if (isMissingData(err)) throw err;
    console.warn(`[geo] city data failed to load: ${err?.message ?? err}`);
    shared = null; // a later call tries again
    hook?.failed(err);
    return null;
  }
}

/** The shared instance once loaded. */
export const currentGeoData = (): GeoData | null => current;

/** Replace the shared instance (tests, tools). */
export function setSharedGeoData(g: GeoData | null | undefined) {
  current = g ?? null;
  shared = g === undefined ? null : Promise.resolve(g);
}

/** Drop-in for `WorldLayer.hasTile`. Assumes data exists until the shared instance is loaded. */
export const hasGeoTile = (t: TileInfo): boolean => current?.hasTile(t) ?? true;
