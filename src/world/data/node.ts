// Node-only helpers. Not re-exported by index.ts.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { DEFAULT_BASE_URL, loadGeoData, type FetchLike, type GeoData, type GeoLoadOptions } from "./loader";

/** A fetch that serves files from `dir` for URLs under `baseUrl`. */
export function dirFetch(dir: string, baseUrl = DEFAULT_BASE_URL): FetchLike {
  return async (url) => {
    try {
      if (!url.startsWith(baseUrl)) throw new Error(url);
      const b = await readFile(join(dir, url.slice(baseUrl.length)));
      return new Response(new Uint8Array(b));
    } catch {
      return new Response(null, { status: 404 });
    }
  };
}

export function loadGeoDir(dir: string, opts: GeoLoadOptions = {}): Promise<GeoData> {
  const baseUrl = opts.baseUrl ?? DEFAULT_BASE_URL;
  return loadGeoData({ ...opts, baseUrl, fetch: dirFetch(dir, baseUrl) });
}
