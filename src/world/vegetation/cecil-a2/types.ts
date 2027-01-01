import type { Plan, Spot, Tree } from '../cecil-a/types';
import type { Crown } from './crown';

/** A young tree drawn with the streetscape's own materials. */
export interface Sapling extends Spot {
  /** World position of the streetscape tree it copies. Grown trees join the nearest stretch. */
  of?: [number, number];
  /** Crown form of a tree grown for this spot. */
  form?: Crown;
  /** Height and crown width in metres. */
  h: number;
  c: number;
  /** Clear trunk of a grown tree, in metres. */
  clear?: number;
  /** Foliage fullness and brightness of a grown tree. Default 1. */
  fill?: number;
  tone?: number;
  /** Foliage tint of a grown tree. */
  tint?: 'card' | 'cardd' | 'cfdeep' | 'cfwarm' | 'cffresh' | 'cfolive' | 'cfgrass';
  /** Metres the top of a grown tree leans along its turn. */
  lean?: number;
  /** Turn in degrees. */
  turn?: number;
  /** Metres above the road surface the trunk stands. */
  up?: number;
}

export interface Plan2 extends Plan {
  /** World positions of streetscape trees taken out. */
  fell: [number, number][];
  /** World position of a streetscape tree that marks the layout this plan fits. Without it nothing changes. */
  fits?: [number, number];
  /** Trees that stand in place of a felled streetscape tree, only while that tree would. */
  over: (Tree & { fell: number })[];
  saplings: Sapling[];
}
