// Switches, span and handover of the Smith Street market. Light enough for other systems to import.
import type * as THREE from 'three';
import type { Buf } from '../../../lookdev/stretch/dress/geo';
import type { Kit as DressKit } from '../../../lookdev/stretch/dress/material';
import type { Site } from '../../../lookdev/stretch/dress/site';
import type { Kit } from './kit';

export const SYSTEM = 'it-chinatown-d';
export const TRACK = 'chinatown-sprint';
export const ASSETS = 'tracks/it-chinatown-d/';
/** `bazaar`: steel-framed stalls of goods under canvas awnings. `mixed`: food stalls among them and some tent roofs. */
export type Variant = 'bazaar' | 'mixed';
export const VARIANTS: Variant[] = ['bazaar', 'mixed'];
export const DEFAULT: Variant = 'bazaar';

/** `?it.chinatown-d=0` turns the market off, a variant name picks a treatment and `dev` keeps every treatment switchable. */
export function modeOf(raw: URLSearchParams): Variant | 'dev' | null {
  const v = raw.get('it.chinatown-d');
  if (v === '0' || v === 'off') return null;
  if (v === 'dev') return v;
  return VARIANTS.includes(v as Variant) ? (v as Variant) : DEFAULT;
}

/** Where the market runs, in metres of the main route. It stops at Kreta Ayer Square, where the stretch keeps its own barriers. */
export const MARKET: [number, number] = [690, 856];

/** What the Smith Street dressing lends to the market stalls. */
export interface Market {
  site: Site;
  kit: DressKit;
  owner: string;
  /** Standing geometry of the stretch, by layer. */
  bufs: { layer: string; b: Buf }[];
  solid(x: number, z: number): boolean;
  ground(x: number, z: number): number;
  hero(id: string): number | undefined;
}

/** A second market that continues past MARKET up to `end`. It takes the barriers there and keeps the standing geometry. */
export interface Next { end: number; dev: boolean; stock: Buf[]; bufs: Market['bufs'] }

/**
 * While `kit` is set, the Smith Street dressing leaves its barriers inside MARKET out.
 * In dev mode it keeps them in `stock` so captures can switch back.
 */
export const handover = {
  dev: false,
  kit: null as Kit | null,
  market: null as Market | null,
  stock: [] as THREE.Object3D[],
  next: null as Next | null,
  reset(kit: Kit | null = null, dev = false) { this.dev = !!kit && dev; this.kit = kit; this.market = null; this.stock = []; },
};
