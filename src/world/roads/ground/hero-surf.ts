import { FULLERTON_RECT } from '../kit/fullerton';
import type { MeshBuilder } from '../kit/mesh';
import type { Rect } from '../kit/types';

/** Fullerton Road hero stretch. */
export const STRETCH: Rect = FULLERTON_RECT;
export const STRETCH_RING = [STRETCH.minX, STRETCH.minZ, STRETCH.maxX, STRETCH.minZ, STRETCH.maxX, STRETCH.maxZ, STRETCH.minX, STRETCH.maxZ];
export const inStretch = (x: number, z: number) => x >= STRETCH.minX && x < STRETCH.maxX && z >= STRETCH.minZ && z < STRETCH.maxZ;

export const HERO = 'ground:hero';
/** Ends in ':flat' so the race surface pass cuts it like other ground. */
export const HERO_FLOOR = 'ground:hero:flat';

/**
 * Vertex layout on HERO:
 *  uv      metres
 *  color   rgb tint * 0.5, a = fine occlusion
 *  surf.x  material id + 32 * lift + 256 when the face takes light from the site map + 512 for baked promenade light + 1024 for strip-lit quay wall
 *  surf.y  height above the foot of an upright face (grime), or light strength for `led`
 */
export const H = {
  // floor recipes
  forecourt: 0, // buff granite with charcoal bands
  promenade: 1, // pale granite, long courses
  square: 2, // Clifford Square: pale slabs, reddish band
  plaza: 3, // grey CBD granite
  path: 4, // garden path, uv = along, across
  lawn: 5,
  bed: 6, // mulch under planting
  gravel: 7,
  // built work
  stone: 8, // one dressed granite unit
  buff: 9,
  ashlar: 10, // one coursed block
  seawall: 11, // one seawall block, weathered by height
  render: 12,
  polished: 13, // dark polished granite
  steel: 14,
  iron: 15,
  water: 16,
  foam: 17,
  led: 18,
  timber: 19,
  mortar: 20,
  mortarWet: 21,
  grate: 22,
  courses: 23, // coursed wall drawn in the shader, for distance
  coursesWet: 24,
  rubber: 25,
  paint: 26,
  concrete: 27, // cast concrete
  concreteWet: 28, // cast concrete seawall, weathered by height
  brick: 29,
  rubble: 30, // rough random granite rubble, weathered by height
} as const;
export type HeroMat = (typeof H)[keyof typeof H];
export const H_LIFT = 32, H_SITE = 256;
/** Takes a fixed share of nearby promenade light. */
export const H_GLOW = 512;
/** Washed at night by a strip light under the coping. */
export const H_WASH = 1024;

export type Tint = number | readonly number[];
let washing = false;
/** While on, weathered stone takes the strip light's wash. */
export const setWash = (on: boolean) => { washing = on; };
export function use(m: MeshBuilder, id: number, tint: Tint = 1, ao = 1, extra = 0) {
  m.sid = washing && (id === H.seawall || id === H.coursesWet || id === H.mortarWet) ? id + H_WASH : id; m.ao = ao; m.glow = extra;
  if (typeof tint === 'number') m.r = m.g = m.b = Math.min(1, tint * 0.5);
  else { m.r = Math.min(1, tint[0] * 0.5); m.g = Math.min(1, tint[1] * 0.5); m.b = Math.min(1, tint[2] * 0.5); }
  return m;
}

/** Site map over the stretch: r = contact occlusion (1 open), g = grime, b = own night light, a = damp. */
export const SITE_PX = 0.5;
export const SITE_W = Math.round((STRETCH.maxX - STRETCH.minX) / SITE_PX), SITE_H = Math.round((STRETCH.maxZ - STRETCH.minZ) / SITE_PX);
