import type { Course } from './course';
/** Normalised, serialisable input of the game audio driver. */
import type { AmbienceZone } from '../ambience/types';
import type { Listener, V3 } from '../mix/commands';

export type KMode = 'ground' | 'air' | 'glide' | 'rail' | 'wall' | 'water' | 'recover';

export interface KFrame {
  id: number;
  kart: string;
  p: V3;
  v: V3;
  h: number;
  /** Signed speed m/s and nominal top speed. */
  s: number;
  top: number;
  /** Throttle and brake 0..1, steer -1..1. */
  th: number;
  br: number;
  st: number;
  m: KMode;
  surf: string;
  off: number;
  air: number;
  /** -1 not drifting, else charge level. */
  dr: number;
  hop: number;
  /** Boost time left. */
  bo: number;
  draft: number;
  /** Held on the grid. */
  grid: number;
  /** Computer driven. */
  ai?: number;
  wall: number;
  spin: number;
  slide: number;
  coins: number;
  place: number;
  wrong: number;
  fin: number;
  roll: number;
  /** Progress toward the next drift tier. */
  cf?: number;
  /** Active effect item families. */
  fx: string[];
  /** Most urgent threat: [item, eta, bearing]. */
  thr?: [string, number, number];
}

export interface EFrame { id: number; item: string; kind: string; ph: string; t: number; p: V3; v: V3; own: number; tgt: number }

/** Normalised event. `k` is the subject kart. */
export interface AEvent {
  e: string;
  k?: number;
  o?: number;
  v?: number;
  l?: number;
  s?: string;
  t?: string;
  u?: string;
  id?: number;
  p?: V3;
}

export interface AListener extends Listener {
  /** Kart heard as the local player, -1 for a free camera. */
  k: number;
}

/** A moving city source: [id, kind, x, y, z, heading, speed]. */
export type Mover = [string, string, number, number, number, number, number];

/** Snapshot of the living city around the listener. */
export interface CityFrame {
  /** Which live systems are present: bits 1 transit, 2 crowds, 4 road traffic, 8 boats. */
  has?: number;
  /** People per 100 m² and whether they are spectators. */
  crowd?: number;
  fans?: number;
  /** Road vehicles nearby. */
  flow?: number;
  mv?: Mover[];
  /** 'station' | 'train' while in MRT content. */
  mrt?: string;
  /** On a station level without platforms. */
  concourse?: number;
  /** Authored acoustic zone of the venue. */
  zone?: AmbienceZone;
  /** Speed of the train or ride carrying the listener, and the ride kind. */
  ride?: number;
  rideKind?: string;
  /** Interior venue category. */
  venue?: string;
  /** Explore mode when not driving. */
  mode?: string;
  /** Nearest signalised crossing: [x, y, z, walk]. */
  cross?: [number, number, number, number];
  /** Standing on an escalator or travellator. */
  esc?: number;
}

export interface AFrame {
  city?: CityFrame;
  dt: number;
  /** 'menu' | 'countdown' | 'racing' | 'finished' | 'free' */
  ph: string;
  L: AListener[];
  K: KFrame[];
  E: EFrame[];
  ev: AEvent[];
  /** Size of the field when K omits distant karts. */
  n?: number;
  hour?: number;
  rain?: number;
  indoor?: number;
  zone?: AmbienceZone;
}

export interface AScene {
  /** Track id, 'menu' or 'roam'. */
  track: string;
  mode?: string;
  seed?: number | string;
  laps?: number;
  coinCap?: number;
  music?: boolean;
  /** Summary of the track for fallback music and generated ambience. */
  course?: Course;
  /** Preload hints (live only). */
  items?: boolean;
  karts?: string[];
}

const FAMILY: Record<string, string> = { kopi: 'kopi_boost', boost: 'kopi_boost', invincible: 'showtime', takraw: 'takraw_ball', kite: 'homing_kite', durian: 'durian_trap' };
export const ITEM_TIER: Record<string, string> = {
  takraw_ball: 'heavy', homing_kite: 'heavy', durian_trap: 'medium', sky_toll: 'severe', showtime: 'light', ice_kacang: 'medium', tow_line: 'light',
};

/** Base item family for ids such as `kopi_x3`. */
export function itemFamily(id: string | null | undefined): string {
  if (!id || typeof id !== 'string') return '';
  const base = id.replace(/^(item|item:|items?\/)/, '').replace(/_x\d+$/, '');
  return FAMILY[base] ?? base;
}

const TIER: Record<string, string> = { nudge: 'light', spin: 'medium', spinout: 'medium', crash: 'heavy', tumble: 'heavy', slam: 'severe', launch: 'severe', squashed: 'severe', bump: 'light' };
export const hitTier = (t: string | undefined, item?: string): string => {
  if (t === 'light' || t === 'medium' || t === 'heavy' || t === 'severe') return t;
  return (item && ITEM_TIER[item]) || (t && TIER[t]) || 'medium';
};

export function kframe(id = 0, o: Partial<KFrame> = {}): KFrame {
  return {
    id, kart: 'quayside', p: [0, 0, 0], v: [0, 0, 0], h: 0, s: 0, top: 30, th: 0, br: 0, st: 0, m: 'ground', surf: 'asphalt',
    off: 0, air: 0, dr: -1, hop: 0, bo: 0, draft: 0, grid: 0, wall: 0, spin: 0, slide: 0, coins: 0, place: id + 1, wrong: 0, fin: 0, roll: 0, fx: [], ...o,
  };
}

/** Chase-camera style listener behind a kart. */
export function chaseListener(k: KFrame): AListener {
  const fx = -Math.sin(k.h), fz = -Math.cos(k.h);
  return { k: k.id, pos: [k.p[0] - fx * 2, k.p[1] + 1.2, k.p[2] - fz * 2], fwd: [fx, 0, fz], vel: [k.v[0], k.v[1], k.v[2]] };
}
