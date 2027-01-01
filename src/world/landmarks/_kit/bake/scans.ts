// Catalogue of the shared scanned surfaces. Order must match tool/pack-scans.py.

export interface ScanDef {
  /** Metres covered by one tile. */
  size: number;
  /** Default strength of large-scale variation. */
  macro: number;
  /** 'shift' offsets each region to hide repetition; 'fixed' keeps structured patterns aligned. */
  tile: 'shift' | 'fixed' | 'slide';
  source: string;
  url: string;
}

const acg = (id: string) => ({ source: `ambientCG ${id}`, url: `https://ambientcg.com/view?id=${id}` });
const ph = (id: string) => ({ source: `Poly Haven ${id}`, url: `https://polyhaven.com/a/${id}` });

export const SCANS = {
  /** Speckled Shanghai plaster and cast stone. */
  'shanghai-plaster': { size: 1.2, macro: 0.8, tile: 'shift', ...acg('Concrete049') },
  /** Smoother dressed stone and mouldings. */
  'cast-stone': { size: 2.5, macro: 0.9, tile: 'shift', ...acg('Concrete047A') },
  /** Painted render and plaster. */
  render: { size: 4, macro: 0.9, tile: 'shift', ...ph('plastered_wall_03') },
  concrete: { size: 2.5, macro: 1.1, tile: 'shift', ...acg('Concrete025') },
  'clay-tile': { size: 2.5, macro: 0.8, tile: 'fixed', ...ph('clay_roof_tiles_02') },
  granite: { size: 1.2, macro: 0.7, tile: 'shift', ...acg('Granite002A') },
  /** Granite paving slabs with joints. */
  paving: { size: 3, macro: 0.9, tile: 'fixed', ...ph('granite_tile_04') },
  membrane: { size: 10, macro: 1.2, tile: 'fixed', ...ph('bitumen') },
  'metal-brushed': { size: 1.5, macro: 0.5, tile: 'slide', ...acg('Metal009') },
  'metal-painted': { size: 2, macro: 0.5, tile: 'shift', ...acg('Metal050A') },
  timber: { size: 1.5, macro: 0.6, tile: 'slide', ...ph('sapele_veneer') },
  fabric: { size: 1, macro: 0.6, tile: 'shift', ...ph('rough_linen') },
} as const satisfies Record<string, ScanDef>;

export type ScanId = keyof typeof SCANS;
export const SCAN_IDS = Object.keys(SCANS) as ScanId[];
/** Sources of the shared large-scale variation layer. */
export const MACRO_SOURCES = [ph('plastered_wall_03'), ph('concrete'), acg('Concrete047A')];

/** Attribution entries for meta.sources. */
export const scanSources = (ids: readonly ScanId[] = SCAN_IDS) =>
  [...new Map([...ids.map((i) => SCANS[i]), ...MACRO_SOURCES].map((s) => [s.url, { title: s.source, url: s.url, license: 'CC0' }])).values()];

/** GLSL constant name, e.g. LM_SCAN_CAST_STONE. */
export const scanConst = (id: ScanId) => 'LM_SCAN_' + id.toUpperCase().replace(/-/g, '_');
