import type { KartWorld } from '../../../src/sim/kart/types';
import { makeWorld } from './fixtures';

export type RoadEdge = 'verge' | 'drop' | 'wall';

/** Endless straight road down -Z with track probes. Offset + is left (-x). */
export function straightRoad(halfWidth: number, edge: RoadEdge = 'verge'): KartWorld {
  const L = 1e6;
  const w = makeWorld({
    ground: (x, _z, g) => {
      if (Math.abs(x) <= halfWidth || edge === 'wall') return;
      if (edge === 'drop') return false;
      g.surface = 'grass';
    },
    walls: edge === 'wall' ? [{ x: -halfWidth, z: 0, nx: 1, nz: 0 }, { x: halfWidth, z: 0, nx: -1, nz: 0 }] : [],
  });
  w.probe = (x, _y, z) => ({ s: 1000 - z, length: L, offset: -x, halfWidth, heading: 0, centre: { x: 0, y: 0, z } });
  w.poseAt = (s, off) => ({ x: -off, y: 0, z: 1000 - s, heading: 0 });
  return w;
}
