/** Replay camera presets. Each is a pure function of recorded poses and time, so seeking never needs settling. */
import { forwardX, forwardZ, leftX, leftZ, type Vec3 } from '../../../core/math';
import type { CameraPose } from '../../../core/world-types';
import { emptyPose, samplePose, type PoseTrack } from './pose';

/** 'chase' is the game's own camera; the rest are computed here. */
export const CAMERAS = ['chase', 'follow', 'low', 'front', 'side', 'orbit', 'top', 'trackside'] as const;
export type ReplayCamera = (typeof CAMERAS)[number];
export const isCamera = (v: unknown): v is ReplayCamera => (CAMERAS as readonly unknown[]).includes(v);

const a = emptyPose();
const add = (p: Vec3, x: number, y: number, z: number): Vec3 => ({ x: p.x + x, y: p.y + y, z: p.z + z });

/** Heading averaged over a window, which smooths the camera without state. */
function smoothHeading(t: PoseTrack, time: number, half: number) {
  const here = { ...samplePose(t, time, a).pos };
  let x = 0, z = 0;
  for (let i = -4; i <= 4; i++) {
    const p = samplePose(t, time + (i / 4) * half, a);
    if (Math.abs(p.pos.x - here.x) + Math.abs(p.pos.z - here.z) > 150) continue;
    x += forwardX(p.heading); z += forwardZ(p.heading);
  }
  return Math.atan2(-x, -z);
}

export function cameraAt(kind: Exclude<ReplayCamera, 'chase'>, t: PoseTrack, time: number, fov?: number): CameraPose {
  const p = { ...samplePose(t, time, a).pos };
  const at = add(p, 0, 0.9, 0);
  const around = (h: number, back: number, left: number, up: number) =>
    add(p, -forwardX(h) * back + leftX(h) * left, up, -forwardZ(h) * back + leftZ(h) * left);
  const ahead = (h: number, d: number, up: number) => around(h, -d, 0, up);
  switch (kind) {
    case 'follow': { const h = smoothHeading(t, time - 0.1, 0.5); return { pos: around(h, 7, 0, 2.8), target: ahead(h, 4, 1.1), fov: fov ?? 60 }; }
    case 'low': { const h = smoothHeading(t, time - 0.05, 0.4); return { pos: around(h, 4.2, 1.4, 0.9), target: ahead(h, 5, 0.8), fov: fov ?? 70 }; }
    case 'front': { const h = smoothHeading(t, time, 0.6); return { pos: around(h, -7, 2.2, 2), target: at, fov: fov ?? 50 }; }
    case 'side': { const h = smoothHeading(t, time, 0.6); return { pos: around(h, 0.5, 8, 1.8), target: at, fov: fov ?? 50 }; }
    case 'orbit': {
      const h = smoothHeading(t, time, 1) + time * 0.35;
      return { pos: around(h, 9, 0, 3.2), target: at, fov: fov ?? 50 };
    }
    case 'top': { const h = smoothHeading(t, time, 1.5); return { pos: around(h, 14, 0, 55), target: ahead(h, 8, 0), fov: fov ?? 50 }; }
    case 'trackside': {
      // One fixed vantage per 3 s window, placed beside the middle of that stretch.
      const L = 3, w = Math.floor(time / L), mid = (w + 0.5) * L;
      const m = { ...samplePose(t, mid, a).pos }, h = smoothHeading(t, mid, 1), side = w % 2 ? 1 : -1;
      const pos = add(m, leftX(h) * 13 * side + forwardX(h) * 6, 3.5, leftZ(h) * 13 * side + forwardZ(h) * 6);
      const d = Math.hypot(pos.x - p.x, pos.y - p.y, pos.z - p.z);
      return { pos, target: at, fov: fov ?? Math.max(14, Math.min(60, (2 * Math.atan(6 / Math.max(d, 1)) * 180) / Math.PI)) };
    }
    default: { const never: never = kind; throw new Error(`unknown camera ${never}`); }
  }
}
