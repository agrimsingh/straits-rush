import type { KartWorld, Pose } from './types';

/** Infinite flat plane, optionally boxed in by walls. For tests and bring-up. */
export function flatWorld(bounds = Infinity, spawn: Pose = { x: 0, y: 0, z: 0, heading: 0 }): KartWorld {
  return {
    killY: -50,
    ground(_x, _y, _z, _maxUp, out) {
      out.y = 0;
      out.normal.x = 0;
      out.normal.y = 1;
      out.normal.z = 0;
      out.surface = 'road';
      out.ramp = false;
      out.launch = 0;
      return out;
    },
    walls(x, _y, z, r, out) {
      if (!Number.isFinite(bounds)) return 0;
      let n = 0;
      const push = (nx: number, nz: number, depth: number) => {
        if (depth <= 0 || n >= out.length) return;
        const o = out[n++];
        o.nx = nx;
        o.nz = nz;
        o.depth = depth;
        o.rideable = false;
      };
      push(-1, 0, x + r - bounds);
      push(1, 0, -(x - r) - bounds);
      push(0, -1, z + r - bounds);
      push(0, 1, -(z - r) - bounds);
      return n;
    },
    respawn() {
      return { ...spawn };
    },
  };
}
