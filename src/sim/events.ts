/**
 * Typed simulation event stream. Add your own by declaration merging in your folder:
 *   declare module '../events' { interface SimEventMap { 'item:shatter': { kart: number } } }
 * and emit with sim.emit('item:shatter', { kart }).
 */
import type { Vec3 } from '../core/math';
import type { BoostSource, DriftLevel, HitKind, SurfaceType } from './types';

type K = { kart: number };

export interface SimEventMap {
  countdown: { count: number };
  raceStart: Record<string, never>;
  rocketStart: K & { quality: 'perfect' | 'good' | 'burnout' };
  hop: K;
  driftStart: K & { dir: -1 | 1 };
  driftLevel: K & { level: DriftLevel };
  driftEnd: K & { level: DriftLevel };
  boost: K & { source: BoostSource; duration: number; power: number; level?: DriftLevel };
  boostEnd: K;
  trick: K;
  takeoff: K;
  land: K & { impact: number; surface: SurfaceType; airTime: number };
  slipstream: K & { active: boolean };
  surfaceChange: K & { surface: SurfaceType; prev: SurfaceType };
  splash: K & { impact: number };
  glideStart: K & { zone?: string };
  glideEnd: K;
  railStart: K & { rail: string };
  railEnd: K & { rail: string };
  wallRideStart: K & { zone: string };
  wallRideEnd: K & { zone: string };
  wallHit: K & { impact: number; normal: Vec3 };
  bump: K & { other: number; impact: number };
  hit: K & { kind: HitKind; source: string; by?: number; blocked?: boolean };
  fall: K;
  stuck: K & { pos: Vec3 };
  respawn: K & { pos: Vec3 };
  coin: K & { total: number; delta: number };
  itemBox: K & { box: number };
  itemGet: K & { item: string; slot: number };
  itemUse: K & { item: string; backward?: boolean };
  entitySpawn: { entity: number; entityType: string };
  entityDestroy: { entity: number; entityType: string; pos: Vec3 };
  checkpoint: K & { index: number };
  shortcut: K & { shortcut: string };
  shortcutExit: K & { shortcut: string };
  lap: K & { lap: number; time: number; final: boolean };
  overtake: K & { place: number };
  finish: K & { place: number; time: number };
  raceEnd: { order: number[] };
  hazard: K & { hazard: string };
}

export type SimEventType = keyof SimEventMap & string;
export type SimEventOf<T extends SimEventType> = { type: T; tick: number; time: number } & SimEventMap[T];
export type TimedSimEvent = { [T in SimEventType]: SimEventOf<T> }[SimEventType];
