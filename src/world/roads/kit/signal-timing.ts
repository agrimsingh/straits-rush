import type { SignalController, SignalState } from './types';

const phase = (c: SignalController, start: number, t: number) => (((t + c.offset - start) % c.cycle) + c.cycle) % c.cycle;

/** State of a signal group at clock time t (seconds). Pure and deterministic. */
export function signalState(c: SignalController, group: number, t: number): SignalState {
  const g = c.groups[group];
  if (!g) return 'red';
  const len = g.end - g.start;
  const u = phase(c, g.start, t);
  if (g.kind === 'pedestrian') {
    if (u < len * (g.walkShare ?? 0.6)) return 'walk';
    return u < len ? 'flash' : 'red';
  }
  if (u < len) return 'green';
  if (u < len + c.amber) return 'amber';
  return u > c.cycle - c.redAmber ? 'redAmber' : 'red';
}

/** Seconds until the group's state changes. */
export function signalRemaining(c: SignalController, group: number, t: number): number {
  const g = c.groups[group];
  if (!g) return c.cycle;
  const len = g.end - g.start, u = phase(c, g.start, t);
  if (g.kind === 'pedestrian') {
    const w = len * (g.walkShare ?? 0.6);
    return u < w ? w - u : u < len ? len - u : c.cycle - u;
  }
  if (u < len) return len - u;
  if (u < len + c.amber) return Math.min(len + c.amber, c.cycle) - u;
  const ra = c.cycle - c.redAmber;
  return c.redAmber > 0 && u <= ra ? ra - u : c.cycle - u;
}

/** Seconds until the group next turns green (or walk); 0 while it is. */
export function signalUntilGo(c: SignalController, group: number, t: number): number {
  const g = c.groups[group];
  if (!g) return Infinity;
  const u = phase(c, g.start, t), len = (g.end - g.start) * (g.kind === 'pedestrian' ? g.walkShare ?? 0.6 : 1);
  return u < len ? 0 : c.cycle - u;
}
