/**
 * App-level event bus. Modules add their own events by declaration merging:
 *   declare module '../../core/events' { interface AppEvents { 'traffic:honk': { x: number; z: number } } }
 * Simulation events arrive here wrapped as 'sim' (see SimEvents in src/sim/events.ts).
 */
import type { TimedSimEvent } from '../sim/events';

export interface AppEvents {
  sim: TimedSimEvent;
  'race:loaded': { trackId: string; mode: string };
  'race:unloaded': { trackId: string };
  'quality:changed': { tier: string };
  'env:changed': { timeOfDay: number; weather: string };
  'tile:loaded': { tile: string; layer: string; lod: number };
  'tile:unloaded': { tile: string; layer: string };
  'resize': { width: number; height: number };
  'pause': { paused: boolean };
  'surface:visibility': { visible: boolean };
  'error': { source: string; message: string };
}

export type Listener<T> = (payload: T) => void;

export class EventBus<E extends object = AppEvents> {
  private map = new Map<keyof E, Set<Listener<any>>>();
  on<K extends keyof E>(type: K, fn: Listener<E[K]>): () => void {
    let set = this.map.get(type);
    if (!set) this.map.set(type, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }
  once<K extends keyof E>(type: K, fn: Listener<E[K]>): () => void {
    const off = this.on(type, (p) => { off(); fn(p); });
    return off;
  }
  emit<K extends keyof E>(type: K, payload: E[K]): void {
    const set = this.map.get(type);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(payload); } catch (err) { console.error(`[events] listener for ${String(type)} failed`, err); }
    }
  }
  clear() { this.map.clear(); }
}
