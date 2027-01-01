// Decisions for query-based occlusion culling. Pure, so it can be tested without a GPU.

export const POLICY = {
  /** Consecutive hidden results before a mesh stops drawing. */
  hideAfter: 3,
  /** Frames between queries of a mesh that is visible. Hidden meshes are asked every frame. */
  visibleEvery: 4,
  /** Meshes nearer than this (metres to the box) always draw. */
  minDist: 60,
  /** Fixed growth of the tested box, in metres and as a share of distance. */
  pad: 1.5,
  padAngle: 0.012,
  /** Growth per metre the eye travels while a result is in flight. Covers parallax behind nearer occluders. */
  parallax: 6,
  /** Frames of travel the padding allows for, at least. */
  lookahead: 4,
  /** A hidden verdict lapses once the eye has moved this share of the padding it was taken with. */
  trust: 1 / 3,
  /** A hidden verdict lapses after this many frames without a fresh one. */
  maxAge: 12,
  /** Longer limit while the eye stands still and an answer is on its way, as when frames are drawn in bursts. */
  holdAge: 60,
  /** Radians the view may turn when the tested box crossed the edge of the screen. */
  edgeTurn: 0.03,
  /** Larger steps between frames count as a cut. */
  cutDist: 12,
  cutTurn: 0.5,
  /** Most queries issued in one frame. */
  maxQueries: 64,
};
export type Policy = typeof POLICY;

export interface Track {
  hidden: boolean;
  misses: number;
  /** Frame the latest verdict was asked in, and the eye at that time. */
  at: number;
  x: number; y: number; z: number;
  fx: number; fy: number; fz: number;
  zoom: number;
  pad: number;
  edge: boolean;
  /** Frame of the latest query issued. */
  asked: number;
  inflight: number;
}

export const newTrack = (): Track => ({ hidden: false, misses: 0, at: -1e9, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, zoom: 1, pad: 0, edge: false, asked: -1e9, inflight: 0 });

export function forget(t: Track) { t.hidden = false; t.misses = 0; t.at = -1e9; t.asked = -1e9; }

/** Metres added on every side of a box `dist` away when the eye moves `step` metres per frame. */
export function padding(dist: number, step: number, latency: number, P: Policy = POLICY) {
  return P.pad + dist * P.padAngle + step * Math.max(P.lookahead, latency + 2) * P.parallax;
}

/** `zoom` is the vertical scale of the projection. */
export interface Verdict { frame: number; x: number; y: number; z: number; fx: number; fy: number; fz: number; zoom: number; pad: number; edge: boolean }

export function record(t: Track, visible: boolean, v: Verdict, P: Policy = POLICY) {
  if (v.frame < t.at) return;
  if (visible) { t.hidden = false; t.misses = 0; }
  else if (++t.misses >= P.hideAfter) t.hidden = true;
  t.at = v.frame; t.x = v.x; t.y = v.y; t.z = v.z; t.fx = v.fx; t.fy = v.fy; t.fz = v.fz; t.zoom = v.zoom; t.pad = v.pad; t.edge = v.edge;
}

/** Whether the mesh may be skipped for an eye at (x, y, z) looking along f. */
export function mayHide(t: Track, frame: number, x: number, y: number, z: number, fx: number, fy: number, fz: number, zoom = t.zoom, P: Policy = POLICY) {
  if (!t.hidden) return false;
  const lim = t.pad * P.trust, dx = x - t.x, dy = y - t.y, dz = z - t.z, d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > lim * lim) return false;
  const age = frame - t.at;
  if (age > P.maxAge && (age > P.holdAge || !t.inflight || d2 > 0.01)) return false;
  // What lay past the edge was never tested.
  if (t.edge && (fx * t.fx + fy * t.fy + fz * t.fz < Math.cos(P.edgeTurn) || zoom < t.zoom * 0.97)) return false;
  return true;
}

export function wantsQuery(t: Track, frame: number, phase: number, P: Policy = POLICY) {
  if (t.hidden || t.misses > 0) return t.inflight < 3;
  if (t.inflight > 0) return false;
  return frame - t.asked >= P.visibleEvery || (t.asked < 0 && (frame + phase) % 2 === 0);
}
