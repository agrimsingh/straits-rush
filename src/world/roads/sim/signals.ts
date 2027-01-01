// Runtime signal queries. Shares signalState with the rendered signal heads.
import { signalRemaining, signalState, signalUntilGo } from '../kit/signal-timing';
import type { RoadData, SignalController, SignalState } from '../kit/types';
import type { LaneGraph } from './lanes';

export interface SignalStatus {
  state: SignalState;
  /** seconds until the state changes */
  remaining: number;
  /** seconds until the next green/walk (0 while go) */
  untilGo: number;
  go: boolean;
}

export class Signals {
  readonly controllers: readonly SignalController[];
  constructor(private data: RoadData, private graph: () => LaneGraph, private clock: () => number = () => 0) { this.controllers = data.signals; }

  get time() { return this.clock(); }
  setClock(fn: () => number) { this.clock = fn; }
  controller(id: number): SignalController | undefined { return this.controllers[id]; }
  forJunction(j: number): SignalController | undefined { return this.controllers[this.data.junctions[j]?.signal ?? -1]; }

  state(controller: number, group: number, t = this.clock()): SignalState {
    const c = this.controllers[controller];
    return c ? signalState(c, group, t) : 'green';
  }
  remaining(controller: number, group: number, t = this.clock()): number {
    const c = this.controllers[controller];
    return c ? signalRemaining(c, group, t) : Infinity;
  }
  untilGo(controller: number, group: number, t = this.clock()): number {
    const c = this.controllers[controller];
    return c ? signalUntilGo(c, group, t) : 0;
  }
  status(controller: number, group: number, t = this.clock()): SignalStatus {
    const state = this.state(controller, group, t);
    return { state, remaining: this.remaining(controller, group, t), untilGo: this.untilGo(controller, group, t), go: state === 'green' || state === 'walk' };
  }
  /** True when traffic or pedestrians may proceed. */
  canGo(controller: number, group: number, t = this.clock()) { const s = this.state(controller, group, t); return s === 'green' || s === 'walk'; }

  /**
   * Signal governing a lane. For a connector this is its own group (arrow groups included).
   * For a plain lane it is the next stop line at or after `s`, or the one at its end.
   * Pass `via` (a connector id) to ask about a specific movement. Null when uncontrolled.
   */
  forLane(lane: number, t = this.clock(), s = 0, via = -1): (SignalStatus & { controller: number; group: number; stopS: number }) | null {
    const g = this.graph(), l = g.lane(lane);
    if (!l) return null;
    if (l.kind === 'connector') return l.controller < 0 ? null : { ...this.status(l.controller, l.group, t), controller: l.controller, group: l.group, stopS: 0 };
    const st = l.stops.find((q) => q.s >= s - 0.5) ?? (l.controller >= 0 && !l.stops.length ? { s: l.length, controller: l.controller, group: l.group, crossing: -1 } : undefined);
    if (!st) return null;
    const c = via >= 0 ? g.lane(via) : undefined;
    const group = c && c.controller === st.controller && st.crossing < 0 ? c.group : st.group;
    return { ...this.status(st.controller, group, t), controller: st.controller, group, stopS: st.s };
  }
  /** Pedestrian signal for a crossing; null when it has none. */
  forCrossing(crossing: number, t = this.clock()) {
    const c = this.data.crossings[crossing];
    return c && c.signal >= 0 ? { ...this.status(c.signal, c.group, t), controller: c.signal, group: c.group } : null;
  }
  /** Controllers within r metres. */
  near(x: number, z: number, r: number) { return this.controllers.filter((c) => Math.hypot(c.x - x, c.z - z) <= r); }
}
