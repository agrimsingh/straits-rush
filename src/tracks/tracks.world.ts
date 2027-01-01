// Binds track compilation to the shared terrain and road decks.
import type { WorldData } from '../sim/world';
import { setTerrainSource } from '../sim/track/adapter';
import { deckReader } from '../sim/track/decks';
import type { DeckHeightFn } from '../sim/track/terrain';

const data: WorldData = {
  id: 'tracks',
  order: 1000,
  async load(w) {
    const geo = w.services.get('geo');
    let fromGeo: ((x: number, z: number) => number) | null = null;
    if (geo?.hasTerrain) {
      await geo.loadTerrain?.();
      fromGeo = (x, z) => geo.heightAt(x, z);
    }
    const water: number | undefined = typeof geo?.waterY === 'number' ? geo.waterY : undefined;
    let seen: unknown, reader: DeckHeightFn | undefined;
    let colKey: unknown, colReader: DeckHeightFn | undefined;
    let wetKey: unknown, wet: ((x: number, z: number) => boolean) | undefined;
    const decks = (): DeckHeightFn | undefined => {
      const svc = w.services.get('roads');
      if (svc !== seen) { seen = svc; reader = deckReader(svc); }
      if (reader) return reader;
      const col = [...w.colliders].find((c) => c.id.startsWith('roads') && c.groundAt);
      if (!col) return undefined;
      if (col !== colKey) {
        colKey = col;
        colReader = (x, z, y) => {
          const g = col.groundAt!({ x, y, z }, 2.5);
          return g && g.surface !== 'water' && g.surface !== 'grass' && !g.offroad ? g.y : null;
        };
      }
      return colReader;
    };
    // Geo water is streamed per tile, so an unloaded tile would read as dry. Use fully loaded road data only.
    const overWater = () => {
      const svc = w.services.get('roads');
      if (svc !== wetKey) {
        wetKey = svc;
        const city = svc?.city ?? svc;
        wet = typeof city?.isLandFast === 'function' && city.data?.land?.length ? (x, z) => !city.isLandFast(x, z) : undefined;
      }
      return wet;
    };
    const blds = w.services.get('buildings');
    const buildingAt = typeof blds?.buildingAt === 'function' ? (x: number, y: number, z: number): string | undefined => { const b = blds.buildingAt(x, z, y); return b && !b.excluded ? b.id : undefined; } : undefined;
    // Landmark solids, and any other world collider that stays active in races.
    const cols = [...w.colliders].filter((c) => c.wallAt && (c.id.startsWith('landmark:') || c.inRaces));
    const at = { x: 0, y: 0, z: 0 };
    const colliderAt = cols.length ? (x: number, y: number, z: number, r: number) => {
      at.x = x; at.y = y; at.z = z;
      for (const c of cols) { const h = c.wallAt!(at, r); if (h && h.depth > 0.05) return { id: c.id.replace(/^landmark:/, ''), part: h.kind }; }
      return undefined;
    } : undefined;
    // Bare geo terrain carries no kerb or median offsets.
    setTerrainSource(() => ({ ground: fromGeo ?? w.terrain, water, deck: decks(), overWater: overWater(), buildingAt, colliderAt }));
  },
};
export default data;
