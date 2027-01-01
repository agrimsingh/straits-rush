import type { WorldData } from "../../sim/world";
import type { GeoData } from "./loader";
import { currentGeoData, onSharedGeoData, sharedGeoData } from "./shared";

// Opens the client (manifest and height grid) and publishes it as world.services.get('geo') before other contributors load.
export default {
  id: "geo",
  order: -100,
  async load(w) {
    if (import.meta.env.VITEST) return;
    const ready = (geo: GeoData, late = false) => {
      w.services.set("geo", geo);
      if (geo.hasTerrain && !(late && w.terrain)) w.terrain = (x, z) => geo.heightAt(x, z);
    };
    let failure: unknown = null;
    onSharedGeoData({ ready: (g) => ready(g, true), failed: (e) => { failure = e; } });
    const geo = currentGeoData() ?? (await sharedGeoData());
    if (geo) ready(geo);
    else if (failure) throw failure; // reported through loadWorld's onError
  },
} satisfies WorldData;
