// Per-draw choice between a near and a far range of one mesh's indices. Described as data so worker builds can carry it.
import type * as THREE from 'three';
import { ENV_SLOTS, sharedSlotData } from '../../../render/lighting/shared/state';

export interface RangeSwitch {
  /** World origin the points are relative to. */
  origin: readonly [number, number, number];
  /** [x, z] points; distance is measured to the nearest. */
  points: readonly (readonly [number, number])[];
  /** Metres within which the near range draws. */
  reach: number;
  /** Camera height above the origin that counts as ground level. */
  lift?: number;
  /** Extra reach, as a fraction, once near. */
  hold?: number;
  /** Projection scale (matrix element 5) above which zoom extends the reach. */
  zoom?: number;
  /** [start, count] index ranges. A missing far range draws nothing. */
  near?: readonly [number, number];
  far?: readonly [number, number];
}

const SECONDARY = ENV_SLOTS.camera * 4 + 3;

function range(cam: THREE.Camera, s: RangeSwitch) {
  const m = cam.matrixWorld.elements, x = m[12] - s.origin[0], y = m[13] - s.origin[1], z = m[14] - s.origin[2];
  let d = Infinity;
  for (const p of s.points) d = Math.min(d, Math.hypot(p[0] - x, p[1] - z));
  const zoom = s.zoom ? Math.max(1, cam.projectionMatrix.elements[5] / s.zoom) : 1;
  return Math.hypot(d, Math.max(0, y - (s.lift ?? 0))) / zoom;
}

/** Draw the near range close to the camera and the far range elsewhere, in reflections and probes, and in shadows. */
export function setRangeSwitch(m: THREE.Mesh, s: RangeSwitch) {
  const g = m.geometry, [ns, nc] = s.near ?? [0, Infinity], [fs, fc] = s.far ?? [0, 0];
  m.userData.lmRange = s;
  let near = true;
  if (s.near) g.setDrawRange(ns, nc);
  m.onBeforeRender = (_r, _s, cam) => {
    if (sharedSlotData()[SECONDARY] > 0.5) { g.setDrawRange(fs, fc); return; }
    near = range(cam, s) < s.reach * (near ? 1 + (s.hold ?? 0) : 1);
    if (near) g.setDrawRange(ns, nc); else g.setDrawRange(fs, fc);
  };
  // Only used where the kit installs no shadow proxy.
  if (s.far) m.onBeforeShadow = () => g.setDrawRange(fs, fc);
}
