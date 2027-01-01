import * as THREE from 'three';
import type { SurfaceType } from '../../../sim/types';
import type { MarkLook } from './skids';

export type SurfaceKind = 'paved' | 'grass' | 'sand' | 'dirt' | 'water' | 'ice' | 'none';

export interface SurfaceLook {
  kind: SurfaceKind;
  loose: boolean;
  /** Albedo of smoke or dust, and of the heavier cloud. */
  dust: THREE.Color;
  /** Chips thrown up by tyres and impacts. */
  chips: THREE.Color[];
  mark: MarkLook | null;
  /** Dust per second at full effort and its opacity and size. */
  rate: number; alpha: number; size: number;
  chipRate: number;
}

const C = (h: number) => new THREE.Color(h);
const RUBBER: MarkLook = { color: new THREE.Color(0.012, 0.012, 0.013), alpha: 0.55, life: 10, loose: 0 };

export const SURFACES: Record<SurfaceKind, SurfaceLook> = {
  paved: { kind: 'paved', loose: false, dust: new THREE.Color(0.62, 0.63, 0.65), chips: [C(0x5a5752), C(0x2a2a2c)], mark: RUBBER, rate: 30, alpha: 0.24, size: 1.7, chipRate: 0 },
  grass: { kind: 'grass', loose: true, dust: C(0x8f9184), chips: [C(0x5f8a34), C(0x7f9a40), C(0x4a702c), C(0x5a4430)], mark: { color: C(0x3b3220), alpha: 0.55, life: 6, loose: 1 }, rate: 24, alpha: 0.18, size: 1.6, chipRate: 40 },
  sand: { kind: 'sand', loose: true, dust: C(0xd2bf9c), chips: [C(0xa48c66), C(0x86704e)], mark: { color: C(0x6b5638), alpha: 0.5, life: 7, loose: 1 }, rate: 30, alpha: 0.32, size: 2.0, chipRate: 18 },
  dirt: { kind: 'dirt', loose: true, dust: C(0xb09a80), chips: [C(0x4a3322), C(0x6b4c32), C(0x3a3a2a)], mark: { color: C(0x2e2016), alpha: 0.65, life: 7, loose: 1 }, rate: 30, alpha: 0.35, size: 2.0, chipRate: 18 },
  water: { kind: 'water', loose: false, dust: new THREE.Color(0.8, 0.82, 0.84), chips: [], mark: null, rate: 0, alpha: 0, size: 1, chipRate: 0 },
  ice: { kind: 'ice', loose: false, dust: new THREE.Color(0.75, 0.82, 0.88), chips: [C(0xcfe4f0)], mark: { color: new THREE.Color(0.7, 0.8, 0.9), alpha: 0.3, life: 4, loose: 1 }, rate: 20, alpha: 0.25, size: 1.1, chipRate: 0 },
  none: { kind: 'none', loose: false, dust: new THREE.Color(), chips: [], mark: null, rate: 0, alpha: 0, size: 1, chipRate: 0 },
};

const cache = new Map<string, SurfaceKind | null>();
function named(s: string): SurfaceKind | null {
  let k = cache.get(s);
  if (k !== undefined) return k;
  k = s === 'void' || s === 'none' ? 'none'
    : /water|river|pond/.test(s) ? 'water'
    : /grass|lawn|turf|meadow/.test(s) ? 'grass'
    : /sand|beach/.test(s) ? 'sand'
    : /dirt|soil|mud|gravel|earth|mulch/.test(s) ? 'dirt'
    : s === 'ice' || s === 'snow' ? 'ice' : null;
  cache.set(s, k);
  return k;
}

/** The look of a surface. Unknown off-road surfaces follow the handling team's reading of `offroad`. */
export function surfaceLook(s: SurfaceType | undefined, offroad = 0): SurfaceLook {
  const k = named(s ?? 'asphalt') ?? (offroad <= 0.05 ? 'paved' : offroad < 0.65 ? 'dirt' : offroad < 0.9 ? 'grass' : 'sand');
  return SURFACES[k];
}
