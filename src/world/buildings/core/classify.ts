import { hexToRgb, mixHex, rgbToHex, clamp } from './geom';
import { KIT_IDS } from './types';
import type { KitId, Params, Roofline, SrcBuilding, WallMat } from './types';

export const BASE_PARAMS: Params = {
  kit: 'concrete', style: 'default', floors: 4, floor: 3.8, gf: 4.5, bay: 3.6,
  win: [0.6, 0.5], sill: 0.25, pattern: 'punched', group: 1, split: [1, 1], fins: [0, 0], ledge: 0, recess: 0.2,
  mat: 'concrete', wall: '#a8a398', trim: '#bdb8ad', frame: '#4a4c4e', glass: '#4d5c63', roof: '#7d7b76', accent: '#8a5a44',
  wear: 0.4, roofline: 'parapet', roofH: 0, roofMat: 'membrane', top: 'auto', base: 'auto', arcade: 0,
  lit: 0.4, warm: 0.4, glow: '#ffd9a0', glowMode: 'none', interior: 'office', label: '', x: {},
};

const has = (s: string | undefined, re: RegExp) => !!s && re.test(s);

/** Pick the kit for a building that has no fitted override. */
export function classify(b: SrcBuilding): KitId {
  // Shenton Way MRT Exit 3 and Downtown MRT Exit E are hand-modelled sites of the concrete kit
  if (b.id === 'w1010902399' || b.id === 'w660596707') return 'concrete';
  if (b.kit && KIT_IDS.includes(b.kit)) return b.kit;
  const type = b.type, use = (b.use ?? '').toLowerCase(), name = `${b.name ?? ''} ${b.site ?? ''}`, h = b.h, A = b.area;
  const old = !!b.year && b.year < 1945;
  const tiled = b.roofMat === 'roof_tiles' || b.parts.some((p) => /gabled|hipped/.test(p.roofShape ?? ''));
  const heritage = b.district === 'chinatown' || b.district === 'tanjong-pagar' || b.district === 'river' || (b.district === 'bugis' && b.c[1] < -1850 && b.c[0] > 100);
  if (b.construction || /^(roof|carport|kiosk|toilets|train_station|transportation|bridge|pavilion|greenhouse)$/.test(type)) return 'utility';
  if (has(use, /shelter|toilets/) || A < 30) return 'utility';
  if (Math.min(...b.parts.map((p) => p.y0)) > 3 && A < 400) return type === 'commercial' || type === 'office' ? 'glass' : 'utility';
  if (use === 'residential:hdb' || has(name, /\bHDB\b|Tanjong Pagar Plaza|Everton Park|Kreta Ayer Heights|Tiong Bahru Estate|Spottiswoode|Bukit Ho Swee|Crawford|Jalan Kukoh|Selegie House|Rowell Court/i)) {
    if (!/parking|food_court|market/.test(use) && type !== 'parking' && !(A > 150 && h < 6)) return 'hdb';
  }
  if (/mall|marketplace|food_court|department_store/.test(use) || (has(name, /\b(mall|shopping|galleria|citylink|square|exchange)\b/i) && h < 50 && A > 2500)) return 'mall';
  if (old && A < 600 && h < 22) return 'shophouse';
  if (/shophouse|terrace/.test(type) || use === 'house:terraced') return 'shophouse';
  if (heritage && A < 420 && h < 20 && (tiled || /^(yes|retail|commercial|house|residential|hotel)$/.test(type))) return 'shophouse';
  if (heritage && A < 900 && h < 18 && !/office|condo|apartments/.test(type + use) && tiled) return 'shophouse';
  if (old || (tiled && A < 6000 && h < 30) || /church|cathedral|chapel|temple|synagogue|mosque|religious/.test(type) || /place_of_worship/.test(use)) return 'colonial';
  if ((b.district === 'civic' || heritage) && h < 25 && /museum|theatre|gallery|government|arts_centre|civic|public/.test(type + use) && A > 200 && !b.year) return heritage && b.district === 'river' ? 'shophouse' : 'colonial';
  if (b.district === 'river' && h <= 20 && A > 600 && has(name + (b.street ?? ''), /quay|cannery|warehouse|riverside|traders market|clarke/i)) return 'shophouse';
  if (b.landuse === 'industrial' || type === 'industrial' || type === 'warehouse') return h < 25 ? 'concrete' : 'glass';
  if (/condo|apartments/.test(use + type) || ((type === 'residential' || type === 'dormitory' || b.landuse === 'residential' || /residential|tourism:apartment/.test(use)) && !/office|hotel|commercial/.test(type))) {
    if (has(name, /Residence|Suites|Condo|Court|Loft|View|Heights/i) || h > 30 || A > 150) return 'condo';
    return h > 16 ? 'condo' : b.district === 'civic' ? 'colonial' : 'condo';
  }
  if (has(name, /Residences|Condominium|Residencia/i)) return 'condo';
  if (/house|detached|semidetached/.test(type)) return 'colonial';
  if (b.mat === 'glass' && (h > 30 || A > 300)) return h > 30 ? 'glass' : 'mall';
  if (type === 'parking' || /parking/.test(use)) return 'concrete';
  if (h > 90) return (b.mat === 'concrete' || b.mat === 'stone') && (b.year ?? 2000) < 1995 || (b.year ?? 2000) < 1982 ? 'concrete' : 'glass';
  if (h > 45) return (b.year && b.year >= 1995) || b.district === 'marina-bay' || (/office|commercial/.test(type) && !/concrete|stone/.test(b.mat ?? '')) ? 'glass' : 'concrete';
  if (A > 3500 && h < 45 && (/retail|commercial/.test(type + (b.landuse ?? '')) || type === 'yes')) {
    if (/university|school|hospital|fire|police/.test(type + use)) return 'concrete';
    return (type === 'retail' || b.landuse === 'retail' || b.district === 'marina-bay' || (b.district === 'cbd' && h < 30)) ? 'mall' : 'concrete';
  }
  return 'concrete';
}

export const OSM_MAT: Record<string, WallMat> = { concrete: 'concrete', glass: 'glass', metal: 'metal', stone: 'stone', plaster: 'plaster', brick: 'brick', wood: 'timber', steel: 'metal' };
export const OSM_ROOF: Record<string, Roofline> = { gabled: 'gable', hipped: 'hip', equal_hipped: 'hip', pyramidal: 'pyramidal', skillion: 'slanted', round: 'curved', side_hipped: 'hip', mansard: 'mansard', dome: 'dome', 'round hipped': 'curved', 'hipped-and-gabled': 'hip', gambrel: 'mansard' };

/** Pull raw OSM colours toward plausible albedo. */
export function tame(c: string, toward: string, k = 0.45): string {
  let [r, g, b] = hexToRgb(c);
  const l = 0.3 * r + 0.59 * g + 0.11 * b;
  r = l + (r - l) * 0.6; g = l + (g - l) * 0.6; b = l + (b - l) * 0.6;
  const s = l > 205 ? 205 / l : l < 45 ? 45 / Math.max(l, 1) : 1;
  return mixHex(rgbToHex(clamp(r * s, 30, 220), clamp(g * s, 30, 220), clamp(b * s, 30, 220)), toward, k);
}
