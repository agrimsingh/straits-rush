// Eu Tong Sen Street on river-run, dressed after photos of the street: a low concrete divider for the grind rail,
// a planted bed on the left, a white median wall on the right and the footbridge's own planters and clearance sign.
// `?it.eutongsen-edges=0` restores the earlier look and `=dev` keeps it switchable.
import type * as THREE from 'three';
import type { Run } from '../../../lookdev/stretches/merchant/layout';
import type { Xf } from '../../../lookdev/stretch/dress/geo';
import type { Geo } from '../../geo';
import type { PlantSpec } from '../../../vegetation/core/api';
import type { RailRun } from '../stunts-d/rail';

export const SYSTEM = 'it-eutongsen-edges';
export const TRACK = 'river-run';
export const RAIL = 'bridge-rail';

export type Mode = 'on' | 'dev';

export function modeOf(track: string, q: { get(k: string): string | null } | null = typeof location === 'undefined' ? null : new URLSearchParams(location.search)): Mode | null {
  if (track !== TRACK || !q) return null;
  const v = q.get('it.eutongsen-edges');
  if (v === '0' || v === 'off') return null;
  return v === 'dev' ? 'dev' : 'on';
}

/** The footbridge over Eu Tong Sen Street as the Merchant Road stretch built it. */
export interface Span {
  f: Xf; L: number; under: number; top: number; hw: number;
  /** Stations of its piers along the span. */
  piers: number[];
  /** Where the span meets the race corridor, and whether drivers see the -z face. */
  mid: number; flip: boolean;
  /** Index range in the structures mesh. */
  range: [number, number];
}

export interface HeldRail {
  R: RailRun; parts: [number, number][];
  /** Meshes of the earlier rail. */
  solid: THREE.Mesh; shade: THREE.Mesh | null;
  root: THREE.Object3D;
  light(g: Geo): void;
  hide(on: boolean): void;
}

/** Stretches each side takes over from the street-race kit, and the planted bed on the left. */
export const LEFT: [number, number] = [560, 660], RIGHT: [number, number] = [560, 644], BED: [number, number] = [562, 646];

export interface HeldStreet {
  run: Run; span: Span; rich: boolean; mesh: THREE.Mesh; edges: THREE.Mesh[];
  /** The stretch's own hedges where the bed goes, and the switch that shows them. */
  hedges(on: boolean): void;
}

/** Whether one of the stretch's plants stands where the bed goes. */
export function inBed(run: Run, p: PlantSpec) {
  if (!p.species.includes('hedge')) return false;
  const l = run.track.locateOn(0, p.position[0], p.position[1], p.position[2], 600);
  return l.s > BED[0] && l.s < BED[1] && l.offset > 0 && l.offset - run.at(l.s).l < 3;
}

/** What the layers that built the earlier look hand over. */
export const held: { rail: HeldRail | null; street: HeldStreet | null } = { rail: null, street: null };
