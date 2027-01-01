/** Handrails that divide wide landmark stairs, which the walkway data leaves out. */
import type { Edge, Rail } from './network';

/** Per walkway: a point on each stair, the lateral offsets of its rails and the stair's half width. */
const RAILS: Record<string, { x: number; z: number; at: number[]; half: number }[]> = {
  // landmarks/helix-bridge/works.ts: one rail down the 4 m south stair, two down the 6.4 m north stair.
  'lm:helix-bridge:helix-walk': [{ x: 787, z: -363.5, at: [0], half: 2 }, { x: 817, z: -645, at: [-1, 1], half: 3.2 }],
};

export function addRails(e: Edge, id: string) {
  const list = RAILS[id];
  if (!list) return;
  const rails: Rail[] = [];
  for (let k = 0; k < e.n - 1; k++) {
    const l = e.s[k + 1] - e.s[k];
    if (l <= 0 || Math.abs(e.y[k + 1] - e.y[k]) / l < 0.3) continue;
    const r = list.find((q) => Math.hypot(q.x - e.x[k], q.z - e.z[k]) < 30);
    if (!r) continue;
    const last = rails[rails.length - 1];
    // Landings between flights keep the same division.
    if (last && last.at === r.at && e.s[k] - last.s1 < 4) last.s1 = e.s[k + 1];
    else rails.push({ s0: e.s[k], s1: e.s[k + 1], at: r.at, half: r.half - 0.4 });
  }
  if (!rails.length) return;
  // The walkway data gives one width for the whole way; a wider stair offers its full width.
  for (const r of rails) for (let k = 0; k < e.n; k++) if (e.s[k] >= r.s0 && e.s[k] <= r.s1) e.wl[k] = e.wr[k] = Math.max(e.wl[k], r.half);
  e.rails = rails;
}

/** The divided stretch at or just ahead of station s. */
export function railNear(e: Edge, s: number, dir: number, ahead: number): Rail | null {
  const R = e.rails;
  if (!R) return null;
  for (let i = 0; i < R.length; i++) {
    const r = R[i];
    if (s > r.s0 - (dir > 0 ? ahead : 0.5) && s < r.s1 + (dir < 0 ? ahead : 0.5)) return r;
  }
  return null;
}

/** Lateral bounds of the lane between rails that holds `lat`, written to LANE. */
export const LANE = { lo: 0, hi: 0 };
export function laneOf(r: Rail, lat: number) {
  LANE.lo = -r.half; LANE.hi = r.half;
  for (const a of r.at) { if (a <= lat) LANE.lo = a + 0.42; else { LANE.hi = a - 0.42; break; } }
  return LANE;
}
