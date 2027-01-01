/** Shared state of the live dusk lighting. Free of imports so any team can reach it. */
type V3 = readonly [number, number, number];
export interface DuskRoute {
  paths: readonly { samples: readonly { x: number; y: number; z: number; heading: number; half: number }[] }[];
  fixtures: readonly { p: V3; to: V3; color: V3 }[];
}
export interface DuskLamp { p: V3; c: V3; k: number; r: number; dir?: V3 }

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
/** `?step=0` or `?dusklive=0` turns the live dusk lighting off. */
export const duskLiveOn = q?.get('step') !== '0' && q?.get('dusklive') !== '0';
export const DUSK_TRACK = 'chinatown-sprint';

export const duskLive = {
  /** 0..1 share of the live dusk lighting. */
  weight: 0,
  /** True once the renderer has installed it. */
  live: false,
  route: null as DuskRoute | null,
  /** Lamp lists of stretches that bake their own light. */
  lamps: new Set<readonly DuskLamp[]>(),
  version: 0,
  look: { strength: 0, lo: 0, hi: 0, trim: 0, pivot: -3.2, toe: 0.3, shoulder: 0.3, hold: 0, floor: 0, lift: 0, fit: 0, saturation: 1.08, tame: 0.9, warm: 1, cool: 1, shade: 1 } as Record<string, number>,
  glare: 0.5,
};

/** Baked light that takes over part of the dusk stage. Found in `*.dusk.ts` files as a default export. */
export interface DuskExtension {
  /** Extra rows of the city data texture. */
  rows: number;
  pars(base: number, width: number): string;
  late(src: string): string;
  /** `data` starts at `base` texels; call `upload` after writing. */
  attach(data: Float32Array, upload: () => void): void;
}

export function publishDuskRoute(r: DuskRoute): () => void {
  duskLive.route = r; duskLive.version++;
  return () => { if (duskLive.route === r) { duskLive.route = null; duskLive.lamps.clear(); duskLive.version++; } };
}

export function offerDuskLamps(list: readonly DuskLamp[]) {
  if (!duskLiveOn || !list.length) return;
  duskLive.lamps.add(list); duskLive.version++;
}

export function gradeDusk(L: object) {
  const w = duskLive.weight;
  if (w <= 0) return;
  const o = L as Record<string, number>;
  for (const k in duskLive.look) o[k] = o[k]! + (duskLive.look[k]! - o[k]!) * w;
}

/** Role markers read by the shared dusk stage. */
export function duskRole(ids: readonly string[], src: string): string {
  if (!duskLiveOn || !src) return '';
  let role = '', more = '';
  for (const id of ids) {
    if (id.startsWith('veh-contact')) return '#define SRD_OFF\n';
    if (/^(crowd-people|characters-|trial-fans|cast-volume)/.test(id)) role = 'PERSON';
    else if (/^(pickups|items|item-)/.test(id)) role = 'ITEM';
    else if (id.startsWith('dress-uber')) role = 'DRESS';
    else if (id.startsWith('stretch-ground-chinatown-paving')) role = 'PAVE';
  }
  if (src.includes('uniform vec4 iLook')) role = 'ITEM';
  if (src.includes('float vegLeaf = 1.0;')) role = 'LEAF';
  else if (src.includes('varying vec2 vGXZ')) role = 'GRASS';
  else if (src.includes('float tsGrit;')) role = 'STOCK';
  if (role === 'PERSON') {
    if (/\bfloat cAO\b|cRough = 0\.8, cAO/.test(src)) more = '#define SRD_AO cAO\n';
    else if (/\bfloat tAO;/.test(src)) more = '#define SRD_AO tAO\n';
  }
  return role ? `#define SRD_${role}\n${more}` : '';
}
