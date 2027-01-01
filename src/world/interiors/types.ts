import type * as THREE from 'three';
import type { Vec3 } from '../../core/math';
import type { Ring } from '../../core/geo';
import type { FrameInfo, WorldContext } from '../../core/world-types';
import type { ExploreService, Interaction, WalkPose, WalkSpace } from '../../explore/api';

/** Structural subset of the optional 'crowds' service. */
export interface CrowdSpot { pos: Vec3; heading: number; pose?: string; seatHeight?: number; pinned?: boolean; style?: string }
export interface CrowdGroup {
  id: string; owner: string; count: number; style?: string; indoor?: boolean; seed?: number; radius?: number;
  areas?: { ring: Ring; y: number; holes?: Ring[] }[];
  spots?: CrowdSpot[]; paths?: { points: Vec3[]; width?: number; both?: boolean; loop?: boolean; speed?: number; kind?: 'walk' | 'stairs' | 'escalator' | 'run' }[];
  lighting?: { indoor?: number; skyVis?: number; irradiance?: [number, number, number] };
}
export interface CrowdHandle { setCount(n: number): void; release(): void }
export interface CrowdsLike { place(g: CrowdGroup): CrowdHandle; suppress?(id: string, zone: { ring: Ring; minY?: number; maxY?: number }): () => void }

/** Eager, lightweight description of a venue. */
export interface VenueDef {
  id: string;
  name: string;
  kind: string;
  center: { x: number; z: number };
  radius: number;
  loadDistance: number;
  /** Arrival point in world space, given the venue's floor height. */
  arrival(floorY: number): WalkPose;
  floorY(ground: (x: number, z: number) => number): number;
  /** Geo buildings this venue replaces outright, with a footprint for exclusion. */
  replaces?: { ids: string[]; ring: Ring };
  /** Outdoor massing kept while the interior is unloaded. */
  shell?(ctx: WorldContext, floorY: number): THREE.Object3D;
  /** Landmark volume this venue fills. Its doorway opens and `contents:<interior>` hides while loaded. */
  landmark?: { id: string; interior: string };
  exposure?: number;
  load(): Promise<{ build(ctx: WorldContext, floorY: number, signal: AbortSignal): Promise<VenueInstance> }>;
}

export interface VenueInstance {
  object: THREE.Object3D;
  spaces: WalkSpace[];
  crowds?: { group: CrowdGroup; occupancy?: (hour: number) => number }[];
  interactions?: (ex: ExploreService) => Interaction[];
  contains(p: Vec3): boolean;
  update?(f: FrameInfo, ctx: WorldContext, inside: boolean): void;
  dispose(): void;
}

declare module '../../core/events' {
  interface AppEvents {
    'interiors:enter': { id: string; kind: string };
    'interiors:leave': { id: string; kind: string };
  }
}
