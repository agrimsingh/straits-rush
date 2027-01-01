import { bbox, Grid, inRect, inRing, rectsOverlap, ringDist } from './geom';
import type { Flat2, Rect, Structure } from './types';

/** One kind of street object. A zone of this kind removes matching objects outright. */
export type PropKind = 'lamps' | 'furniture' | 'signs' | 'signals';
export const PROP_KINDS: readonly PropKind[] = ['lamps', 'furniture', 'signs', 'signals'];

/**
 * What must stay out of a zone.
 *  props: furniture, signs, signal poles, shelters, railings
 *  edges: raised kerbs, medians, traffic islands (keep a flat surface)
 *  cut:   remove visual ground and road here (another team draws it)
 *  walks: footpaths and linkways
 *  paint: road markings and wear decals (also cleared by `cut`)
 *  lamps, furniture, signs, signals: only that kind of object (also cleared by `props`)
 */
export type ClearKind = 'props' | 'edges' | 'cut' | 'walks' | 'paint' | PropKind;

/** Whether a zone listing `kinds` removes an object of `kind`. */
function covers(kinds: ClearKind[], kind: ClearKind) {
  if (kinds.includes(kind)) return true;
  if (kind === 'paint') return kinds.includes('cut');
  return kinds.includes('props') && (PROP_KINDS as readonly string[]).includes(kind);
}

export interface ClearZone {
  id: string;
  source: 'track' | 'landmark' | 'transit' | 'other';
  kinds: ClearKind[];
  /** Either a closed ring or a centreline corridor with halfWidth. */
  ring?: Flat2;
  path?: Flat2;
  halfWidth?: number;
  /** world y range; omitted = unbounded. Objects fully above maxY (gantry beams, decks) survive. */
  minY?: number;
  maxY?: number;
}

/** Exclusions for one scene configuration. Adapters translate track masks and landmark metadata into this. */
export interface ClearanceSpec {
  zones: ClearZone[];
  /** geo ids (w123, r123, n123 or w123:4) replaced by another team */
  replaced: string[];
  /** landmark ids currently shipped; their structures are not drawn by roads */
  landmarks: string[];
}

export class Clearance {
  private grid = new Grid<ClearZone & { bb: Rect }>(128);
  private replaced: Set<string>;
  private landmarks: Set<string>;
  readonly zones: ClearZone[];
  /** True when some zone targets a single PropKind. */
  readonly selective: boolean;
  private only?: Clearance;
  constructor(spec: Partial<ClearanceSpec> = {}) {
    this.zones = spec.zones ?? [];
    this.selective = this.zones.some((z) => z.kinds.some((k) => (PROP_KINDS as readonly string[]).includes(k)));
    this.replaced = new Set(spec.replaced ?? []);
    this.landmarks = new Set(spec.landmarks ?? []);
    for (const z of this.zones) {
      const b = bbox(z.ring ?? z.path ?? []), h = z.halfWidth ?? 0;
      const bb = { minX: b.minX - h, minZ: b.minZ - h, maxX: b.maxX + h, maxZ: b.maxZ + h };
      this.grid.insert(bb, { ...z, bb });
    }
  }
  get empty() { return !this.zones.length && !this.replaced.size && !this.landmarks.size; }

  isReplaced(geo: string) { return this.replaced.has(geo) || this.replaced.has(geo.split(':')[0]); }
  hasLandmark(id: string | null) { return !!id && this.landmarks.has(id); }
  /** True when another team (a shipped landmark) draws this structure. */
  skipped(s: Structure) { return this.hasLandmark(s.landmark) || s.geo.some((g) => this.replaced.has(g)); }

  zonesIn(r: Rect, kind?: ClearKind): ClearZone[] {
    return this.grid.query(r).filter((z) => rectsOverlap(z.bb, r) && (!kind || covers(z.kinds, kind)));
  }

  /** True when a zone naming `kind` itself, ignoring the broader `props`, covers the object. */
  picked(kind: PropKind, x: number, z: number, r = 0, y0 = -Infinity, y1 = Infinity): boolean {
    if (!this.selective) return false;
    this.only ??= new Clearance({ zones: this.zones.filter((z) => !z.kinds.includes('props') && z.kinds.some((k) => (PROP_KINDS as readonly string[]).includes(k))) });
    return this.only.blocked(kind, x, z, r, y0, y1);
  }

  /** True if an object of `kind` at (x, z) with radius r and vertical extent [y0, y1] must be removed. */
  blocked(kind: ClearKind, x: number, z: number, r = 0, y0 = -Infinity, y1 = Infinity): boolean {
    const list = r > 0 ? this.grid.query({ minX: x - r, minZ: z - r, maxX: x + r, maxZ: z + r }) : this.grid.cell(x, z);
    for (const q of list) {
      if (!covers(q.kinds, kind) || !inRect(q.bb, x, z, r)) continue;
      if ((q.maxY !== undefined && y0 >= q.maxY) || (q.minY !== undefined && y1 <= q.minY)) continue;
      if (q.ring) { if (inRing(q.ring, x, z) || (r > 0 && ringDist(q.ring, x, z) < r)) return true; }
      else if (q.path && ringDist(q.path, x, z, false) < (q.halfWidth ?? 0) + r) return true;
    }
    return false;
  }
}
