/** Who the relief renderer draws, and checks on its manifest. Node-safe. */
import { FLAG, STYLES, type CrowdBuffer, type CrowdRenderFrame } from '../../../world/crowds/shared/contract';
import type { FigureInfo } from './hooks';

export interface ViewInfo { yaw: number; r: number[]; o: number[]; sh: number[]; h: number; arms: number[][]; hand: number[] }
export interface Manifest { version: number; size: number[]; ppm: number; depth: number[]; people: FigureInfo[]; views: ViewInfo[]; rosters?: string[] }

const nums = (a: unknown, n: number) => Array.isArray(a) && a.length >= n && a.every((v) => Number.isFinite(v));

/** Whether every figure in a manifest can be drawn. */
export function validManifest(m: Manifest | null | undefined): m is Manifest {
  if (!m || m.version !== 2 || !nums(m.size, 2) || !nums(m.depth, 2) || !(m.ppm > 0 && m.size[0]! > 0 && m.size[1]! > 0)) return false;
  if (!Array.isArray(m.people) || !m.people.length || !Array.isArray(m.views)) return false;
  if (m.rosters !== undefined && !(Array.isArray(m.rosters) && m.rosters.every((r) => typeof r === 'string'))) return false;
  for (const v of m.views) {
    if (!v || !Number.isFinite(v.yaw) || !Number.isFinite(v.h) || !nums(v.r, 4) || !nums(v.o, 2) || !nums(v.sh, 2) || !nums(v.hand, 2)) return false;
    if (!Array.isArray(v.arms) || !nums(v.arms[0], 3) || !nums(v.arms[1], 3)) return false;
  }
  for (const f of m.people) {
    if (!f || (f.kind !== 'stand' && f.kind !== 'sit') || typeof f.calm !== 'string' || typeof f.hot !== 'string') return false;
    if (!Number.isInteger(f.n) || !Number.isInteger(f.v) || f.n < 1 || f.v < 0 || f.v + 2 * f.n > m.views.length) return false;
    if ((f.top && !nums(f.top, 3)) || (f.reach && !nums(f.reach, 2)) || (f.ppm !== undefined && !(f.ppm > 0))) return false;
  }
  return true;
}

const FAN = STYLES.indexOf('spectator'), STAFF = STYLES.indexOf('staff');
/** First uid of the simulation's own spectators (sim/spectators.ts). */
export const HOST_FAN_UID = 0x40000000;

/** Race mode follows the frame's flag; older hosts only lowered the budget. */
export const isRace = (f: CrowdRenderFrame) => f.race ?? f.budget < 1;

/** The floodlight zone the host appends during a race, or 0. */
export function floodZone(b: CrowdBuffer) {
  const z = b.zones.length - 1, Z = b.zones[z];
  return z > 0 && Z && Z.indoor === 0 && Z.skyVis === 1 ? z : 0;
}

/** Whether slot `i` is a race spectator, on any quality tier. */
export function isSpectator(b: CrowdBuffer, i: number, flood: number) {
  const st = b.style[i]!;
  if (st === STAFF) return false;
  // Small authored groups stay ordinary people in spectator dress.
  if (st === FAN) return true;
  // The host's spectators use the floodlight zone, or zone 0 when none is free. People at props use other zones.
  const z = b.zone[i]!;
  if (z > 0) return z === flood;
  return b.uid[i]! >= HOST_FAN_UID || (b.party?.[i] ?? 0) > 0 || (b.act?.[i] ?? 0) > 0 || (b.flags[i]! & FLAG.frontRow) !== 0;
}
