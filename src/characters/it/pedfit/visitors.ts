/** People another layer places and the fitted pedestrians draw. Node-safe. */
import type { Guest, Gather } from './gather';

export interface Visitor extends Guest { fade: number }

export interface Host {
  /** Whether visitors handed over now will be drawn. */
  ready(): boolean;
  /** Furthest distance visitors are drawn at. */
  reach(): number;
  /** Visitors for the coming frame. */
  list: Visitor[];
  /** The parties the pedestrians gather themselves. */
  gather: Gather | null;
}

export const hosts = new WeakMap<object, Host>();
