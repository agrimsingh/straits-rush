import type { City } from '../kit/city';
import { clamp, hash, hashStr } from '../kit/geom';
import type { RoadEdge } from '../kit/types';
import { WALK_SITES } from './sites';
import { rankOf, type Net, type Strip } from './net';
import { F_AIR, F_DECK, F_UNDER, K_DECK, K_PAINT } from './pieces';
import { M } from './verge';

export function roadMat(e: RoadEdge): number {
  switch (e.surface) {
    case 'concrete': return M.concreteWeathered;
    case 'paving': return M.pavers;
    case 'cobble': return M.cobble;
    default:
      if (rankOf(e) === 0) return M.asphaltWorn;
      return M.asphalt;
  }
}

/** Older estate streets that keep an open concrete drain behind the kerb. */
const ESTATE = /^(Eng Watt Street|Tiong Poh Road|Yong Siak Street|Guan Chuan Street|Moh Guan Terrace|Lim Liak Street|Chay Yan Street|Kim Pong Road|Seng Poh Road)$/;
export const hasOpenDrain = (e: RoadEdge) => !!e.name && e.grade === 'ground' && rankOf(e) === 1 && ESTATE.test(e.name);
/** Inner and outer lip of an open drain, in metres from the kerb. */
export const TRENCH = [0.32, 0.82];

export function roadFlags(e: RoadEdge) {
  return e.grade === 'ground' ? 0 : F_DECK | (e.grade === 'tunnel' || e.grade === 'trench' ? F_UNDER : 0) | (e.grade === 'elevated' ? F_AIR : 0);
}

/** Arterials where reference photos show plain kerbs along the outer side. */
const PLAIN = /^(Nicoll Highway|Stamford Road|Sheares Link|Sheares Avenue|Connaught Drive|St Andrew's Road|Raffles Quay|Collyer Quay)$/;
/** Roads photographed with striped kerbs on both sides, or on the median side only. */
const BOTH = /^(Bayfront Avenue|Raffles Boulevard|Central Boulevard|South Bridge Road|Havelock Road|Marina Gardens Drive|Anson Road|Kreta Ayer Road|Upper Cross Street|Robinson Road|Shenton Way|Cross Street)$/,
  MEDIAN_ONLY = /^(Esplanade Drive|Fullerton Road|Marina Boulevard|Maxwell Road|Raffles Avenue)$/;

/** Roads whose kerbs carry black and white paint along most of their length. */
export function paintedRun(e: RoadEdge): boolean {
  if (e.grade !== 'ground' && e.grade !== 'ramp') return false;
  const r = rankOf(e);
  if (e.name && BOTH.test(e.name)) return true;
  if (r < 3 || r > 5 || !e.name || PLAIN.test(e.name) || MEDIAN_ONLY.test(e.name)) return false;
  return hash(hashStr(e.name), 5) < (e.district === 'cbd' || e.district === 'marina-bay' ? 0.45 : 0.25);
}

/** `side` is +1 left of travel, -1 right, 0 unknown. */
export function kerbStyle(e: RoadEdge, nearJunction: boolean, side = 0): number {
  const median = !!e.name && MEDIAN_ONLY.test(e.name) && e.oneway && side === -1;
  if (e.grade === 'elevated' && median) return K_DECK | K_PAINT;
  if (e.grade === 'elevated' || e.grade === 'tunnel' || e.grade === 'trench') return K_DECK;
  if (side && WALK_SITES[e.geo[0]] === side) return K_PAINT;
  const r = rankOf(e);
  if (e.name && MEDIAN_ONLY.test(e.name) && !(nearJunction && !/^(Esplanade|Fullerton)/.test(e.name))) return median ? K_PAINT : 0;
  if (nearJunction && e.name && PLAIN.test(e.name) && !/Nicoll/.test(e.name)) return 0;
  return paintedRun(e) || (nearJunction && r >= 2 && r < 6) ? K_PAINT : 0;
}

/** Level of the roadside base `out` metres beyond the kerb at (x, z). */
export function baseOut(city: City, st: Strip, y: number, kx: number, kz: number, x: number, z: number, out: number) {
  if (st.e.grade !== 'ground' || out <= 0) return y;
  const t0 = city.ground(kx, kz), t = city.ground(x, z);
  if (t === t0 && Math.abs(t - y) < 0.01) return y;
  // follow the terrain gently and never dip under it
  const d = clamp(t - y, -0.05 - out * 0.05, 0.08 + out * 0.08);
  return y + d * Math.min(1, out / 2);
}

export const roadY = (net: Net, st: Strip, x: number, z: number, y: number) => (st.sloped ? net.height(x, z, y) : y);
