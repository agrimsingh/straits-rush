/** Optional link to the 'crowds' service. Structural until that team's api is on main. */
import type * as THREE from 'three';
import type { Vec3 } from '../../../core/math';
import type { Ring } from '../../../core/geo';
import type { Baker } from '../kit/bake';
import type { Group } from '../kit/build';
import type { V3 } from '../kit/mesh';
import type { Seat } from '../kit/train';
import type { Frame } from '../walk';

interface Spot { pos: Vec3; heading: number; pose?: string; seatHeight?: number }
export interface CrowdGroup {
  id: string; owner: string; count: number; style?: string; indoor?: boolean; spots?: Spot[];
  paths?: { points: Vec3[]; width?: number; both?: boolean; speed?: number; kind?: string }[];
  areas?: { ring: Ring; y: number }[]; seed?: number; radius?: number; parent?: THREE.Object3D;
  lighting?: { indoor?: number; irradiance?: [number, number, number] };
}
export interface CrowdHandle { setCount(n: number): void; release(): void; setVisible?(on: boolean): void }
export interface CrowdsService { place(g: CrowdGroup): CrowdHandle }
const lighting = { indoor: 1, irradiance: [1.4, 1.35, 1.3] as [number, number, number] };

/** Light for a group, sampled where its people stand. */
function groupLight(g: Group, bake?: Baker) {
  if (!bake) return lighting;
  const pts: V3[] = [...g.spots.map((s) => s.p), ...g.paths.flatMap((p) => p.pts), ...g.areas.map((a): V3 => [(a.r[0] + a.r[2]) / 2, a.y, (a.r[1] + a.r[3]) / 2])];
  const e = bake.sample(pts);
  if (!e) return lighting;
  const l = (e[0] + e[1] + e[2]) / 3;
  if (l < 0.05) return lighting;
  // Keep people readable in dim corners.
  const k = Math.min(1.8, Math.max(0.6, l * 0.8)) / l;
  return { indoor: 1, irradiance: [e[0] * k, e[1] * k, e[2] * k] as [number, number, number] };
}

export function stationGroup(id: string, g: Group, f: Frame, count: number, bake?: Baker): CrowdGroup {
  return {
    id: `transit:${id}:${g.id}`, owner: 'transit', count, style: g.style, indoor: true, lighting: groupLight(g, bake),
    spots: g.spots.map((s) => ({ pos: f.w(...s.p), heading: s.h + f.h, pose: s.pose, seatHeight: s.seat })),
    paths: g.paths.map((p) => ({ points: p.pts.map((q) => f.w(...q)), width: p.width, both: p.both, speed: p.speed, kind: p.kind ?? 'walk' })),
    areas: g.areas.map((a) => ({ ring: f.ring(...a.r), y: a.y + f.y })),
  };
}
export function trainGroup(id: string, seats: Seat[], parent: THREE.Object3D, count: number): CrowdGroup {
  return {
    id: `transit:${id}`, owner: 'transit', count, style: 'commuter', indoor: true, parent, lighting,
    spots: seats.map((s, i) => ({ pos: { x: s.x, y: 0, z: s.z }, heading: s.h, pose: s.seat ? (i % 3 ? 'sit' : 'sitphone') : 'hold', seatHeight: s.seat ? 0.45 : undefined })),
  };
}
