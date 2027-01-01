import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import type { Lod } from '../kit/layer';
import { mergeMeshes, type MeshData } from '../kit/mesh';
import type { Rect } from '../kit/types';
import { buildRace, groundBand, PAINT_BAND } from './build';
import { RaceField, type Band } from './field';
import { Retaining } from './retain';
import { raceOf, type RaceClearance } from './spec';

export interface RaceTile {
  /** True when this layer's output must be filtered. */
  filters(layer: string): boolean;
  filter(layer: string, channel: string, m: MeshData): MeshData;
  build(): MeshData | null;
}

/** Ground codes carry a depth lift in bits 32, 64 and 512. */
const unlift = (c: number) => c % 32 + (Math.floor(c / 128) % 4) * 128;

const pressBand = (lod: Lod): Band => { const sink = [0.25, 0.4, 0.8][lod]; return { below: sink, above: 1.6, sink }; };

/** Per-composer hook that lays the race surface into tiles. */
export class RacePass {
  private fill: RaceField | null;
  private cover: RaceField | null;
  private laid: RaceField | null;
  private retain: Retaining | null = null;
  private shelf: RaceField | null = null;

  constructor(private city: City, clear: Clearance) {
    const r = raceOf(clear), fill = r.filter((q) => !q.cover), cover = r.filter((q) => q.cover);
    this.fill = fill.length ? new RaceField(fill) : null;
    this.cover = cover.length ? new RaceField(cover) : null;
    if (this.cover && cover.some((q) => q.street)) {
      const walls = new Retaining(city, clear, cover, new RaceField(r));
      if (!walls.empty) { this.retain = walls; this.shelf = new RaceField(walls.widened); }
    }
    const laid = (clear as RaceClearance).covered ?? [];
    this.laid = laid.length ? new RaceField(laid) : null;
  }

  tile(rect: Rect, lod: Lod): RaceTile | null {
    // Layers own geometry by its midpoint, so neighbours can reach into this tile.
    const fill = this.fill?.touches(rect, 80) ? this.fill : null, cover = this.cover?.touches(rect, 80) ? this.cover : null;
    const laid = this.laid?.touches(rect, 80) ? this.laid : null;
    if (!fill && !cover && !laid) return null;
    const ground = groundBand(lod), press = pressBand(lod);
    const walls = lod < 2 && this.retain?.touches(rect) ? this.retain : null, held = walls ? this.shelf : cover;
    const deck: Band = { below: 0.06, above: 1.6, sink: 0.06 };
    const under = (l: string, ch: string, m: MeshData) => {
      if (!laid) return m;
      if (l === 'wear') return laid.cut(m, PAINT_BAND);
      if (l === 'structures') return laid.cut(m, deck);
      if (!ch.endsWith(':flat') && !ch.includes(':flat:kerb:')) return m;
      return laid.cut(m, l === 'ground' ? { ...press, code: unlift } : press);
    };
    return {
      filters: (l) => l === 'ground' || l === 'surface' || l === 'markings' || (!!(cover || laid) && l === 'structures') || (!!laid && l === 'wear'),
      filter: (l, ch, m) => {
        if (l === 'wear') return under(l, ch, m);
        if (ch.startsWith('markings')) {
          if (fill) m = fill.cut(m, PAINT_BAND);
          return cover ? cover.cut(m, PAINT_BAND) : m;
        }
        if (l === 'structures') return under(l, ch, cover ? cover.cut(m, deck) : m);
        if (!ch.endsWith(':flat') && !ch.includes(':flat:kerb:')) return m;
        if (fill) m = fill.cut(m, ground);
        return under(l, ch, held ? held.cut(m, l === 'ground' ? { ...press, code: unlift } : press) : m);
      },
      build: () => {
        let g = fill ? buildRace(fill, this.city, rect, lod) : null;
        if (g && laid) g = laid.cut(g, press);
        const w = walls?.build(rect, lod);
        return g && w ? mergeMeshes([g, w]) : g ?? w ?? null;
      },
    };
  }
}
